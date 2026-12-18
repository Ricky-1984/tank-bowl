// Motore partita play-by-play deterministico con seed.
// Input: due squadre con roster. Output: eventi di cronaca + box score.
// Nessuna grafica qui dentro: la UI decide come mostrare gli eventi.
import { createRandom } from '../utils/random.js';
import { teamRatings } from './team-generator.js';
import { effectiveOverall, ensureTeamManagement, fieldStarters, generateMatchInjuries, isAvailable, matchupCorner, matchupTarget, starterIds } from './management.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const PLAYER_STAT_FIELDS = [
  'passAttempts', 'passCompletions', 'passYards', 'passTouchdowns',
  'interceptionsThrown', 'sacksTaken', 'rushAttempts', 'rushYards',
  'rushTouchdowns', 'fumblesLost', 'targets', 'receptions',
  'receivingYards', 'receivingTouchdowns', 'tackles', 'sacks',
  'interceptions', 'forcedFumbles', 'fumbleRecoveries',
  'defensiveTouchdowns', 'safeties', 'fieldGoalsMade',
  'fieldGoalsAttempted', 'extraPointsMade', 'extraPointsAttempted',
  'twoPointConversions', 'punts', 'puntYards',
];

function emptyPlayerStats(player, team) {
  return {
    playerId: player.id, teamId: team.id, name: player.name,
    role: player.role, number: player.number ?? null,
    ...Object.fromEntries(PLAYER_STAT_FIELDS.map((field) => [field, 0])),
  };
}

const STARTER_COUNTS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 4, LB: 3, CB: 2, S: 2, K: 1, P: 1, LS: 1 };

// Accumula le statistiche di una partita nei totali stagionali e,
// separatamente, in stagione regolare o playoff. Da chiamare una
// sola volta a fine partita: games/starts ai titolari e a chi ha
// registrato una prestazione, poi somma tutte le voci individuali.
// Con totals:false ricostruisce solo lo split dai box score salvati
// (migrazione salvataggi precedenti alla distinzione).
export function applyPlayerMatchStats(teams, result, { stage = 'regular', totals = true } = {}) {
  const splitField = stage === 'regular' ? 'regularSeasonStats' : 'playoffStats';
  const byId = new Map(teams.map((team) => [team.id, team]));
  [result.homeId, result.awayId].forEach((teamId, teamIndex) => {
    const team = byId.get(teamId);
    if (!team) return;
    const matchStats = new Map((result.playerStats?.[teamIndex] ?? []).map((row) => [row.playerId, row]));
    const starterIds = new Set(fieldStarters(team).map((player) => player.id));
    for (const player of team.roster) {
      const row = matchStats.get(player.id);
      if (!row && !starterIds.has(player.id)) continue;
      const targets = [];
      if (totals) targets.push(player.seasonStats ??= {});
      targets.push(player[splitField] ??= {});
      for (const target of targets) {
        target.games = (target.games ?? 0) + 1;
        if (starterIds.has(player.id)) target.starts = (target.starts ?? 0) + 1;
        if (row) {
          for (const field of PLAYER_STAT_FIELDS) {
            if (row[field]) target[field] = (target[field] ?? 0) + row[field];
          }
        }
      }
    }
  });
}

// Punti segnati in ciascun quarto dagli eventi gia mostrati:
// [casa Q1..Q4, OT], [ospite Q1..Q4, OT]. L'overtime e il quarto 5
// del motore. Usato dal tabellone live, in pausa e a fine partita.
export function scoringByQuarter(events, homeId, awayId) {
  const quarters = [Array(5).fill(0), Array(5).fill(0)];
  for (const item of events ?? []) {
    if (!item?.scoring) continue;
    const teamIndex = item.scoring.teamId === homeId ? 0
      : item.scoring.teamId === awayId ? 1 : -1;
    const quarterIndex = Math.min(5, Math.max(1, Number(item.quarter) || 1)) - 1;
    if (teamIndex >= 0) quarters[teamIndex][quarterIndex] += Number(item.scoring.points) || 0;
  }
  return quarters;
}

function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fieldLabel(yardLine, offense, defense) {
  // yardLine: 0 = propria end zone, 100 = end zone avversaria.
  if (yardLine === 50) return 'a metà campo';
  if (yardLine < 50) return `sulle proprie ${Math.round(yardLine)}`;
  return `sulle ${Math.round(100 - yardLine)} avversarie`;
}

export function simulateMatch(home, away, options = {}) {
  const seed = options.seed ?? `${home.id}-${away.id}`;
  const random = createRandom(seed);
  const teams = [home, away];
  teams.forEach((team) => ensureTeamManagement(team));
  const tactics = teams.map((team) => team.tactics);
  const fieldIds = teams.map((team) => starterIds(team));
  const ratings = teams.map(teamRatings);
  // Piccolo vantaggio campo per la squadra di casa.
  const homeAdvantage = Number.isFinite(options.homeAdvantage) ? options.homeAdvantage : 1.9;
  ratings[0] = { ...ratings[0], passOffense: ratings[0].passOffense + homeAdvantage, runOffense: ratings[0].runOffense + homeAdvantage };
  // Preparazione settimanale (piano staff, riposo, prima TV): effetto
  // pieno ma contenuto, circa +-0,7 rating.
  if (Array.isArray(options.preparation)) {
    ratings.forEach((rating, index) => {
      const bonus = clamp(((options.preparation[index] ?? 60) - 60) * 0.02, -0.8, 0.8);
      ratings[index] = Object.fromEntries(Object.entries(rating).map(([key, value]) => [key, value + bonus]));
    });
  }

  // Matchup uomo a uomo per difesa: CB assegnato al miglior WR
  // avversario. Effetto netto contenuto e con trade-off: quel WR
  // viene cercato meno e coperto meglio, gli altri trovano spazio.
  const matchups = teams.map((team, index) => {
    const cb = matchupCorner(team);
    const wr = cb ? matchupTarget(teams[1 - index]) : null;
    if (!cb || !wr) return null;
    const edge = clamp((effectiveOverall(cb) - effectiveOverall(wr)) * 0.0016, -0.016, 0.016);
    return { cb, wr, edge };
  });

  const score = [0, 0];
  const stats = teams.map(() => ({
    passAttempts: 0, passCompletions: 0, passYards: 0,
    rushAttempts: 0, runYards: 0, totalYards: 0,
    touchdowns: 0, fieldGoals: 0, fieldGoalAttempts: 0,
    extraPoints: 0, extraPointAttempts: 0, twoPointConversions: 0,
    interceptionsThrown: 0, fumblesLost: 0, sacksTaken: 0, safeties: 0,
    defensiveTouchdowns: 0, punts: 0, puntYards: 0, firstDowns: 0, plays: 0,
    turnovers: 0,
  }));
  // Attribuzione individuale con RNG separato: scegliere chi fa la
  // giocata non deve consumare numeri del motore, cosi punteggi e
  // bilanciamento restano identici a prima.
  const aux = createRandom(`${seed}-giocatori`);
  const playerStats = teams.map(() => new Map());
  const credit = (teamIndex, player, field, amount = 1) => {
    if (!player) return;
    const map = playerStats[teamIndex];
    if (!map.has(player.id)) map.set(player.id, emptyPlayerStats(player, teams[teamIndex]));
    map.get(player.id)[field] += amount;
  };
  // Scelta pesata per overall: i titolari giocano di piu, ma ruotano.
  const pickPlayer = (teamIndex, roles, sharpness = 2.2, roleWeights = {}, playerWeights = null) => {
    let candidates = teams[teamIndex].roster.filter((player) => roles.includes(player.role) && isAvailable(player));
    if (!candidates.length) candidates = teams[teamIndex].roster.filter((player) => roles.includes(player.role));
    if (!candidates.length) return null;
    const weights = candidates.map((player) => Math.exp((effectiveOverall(player) - 72) / 9 * sharpness / 2.2)
      * (fieldIds[teamIndex].has(player.id) ? 3.2 : 0.55)
      * (roleWeights[player.role] ?? 1) * (playerWeights?.(player) ?? 1));
    let roll = aux.next() * weights.reduce((sum, weight) => sum + weight, 0);
    for (let i = 0; i < candidates.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  };
  const tackler = (teamIndex) => pickPlayer(teamIndex, ['DL', 'LB', 'S', 'CB'], 1.4, { DL: 0.8, LB: 1.3, S: 1.2, CB: 0.75 });
  const events = [];
  let eventId = 0;

  const push = (quarter, clock, teamIndex, type, text, scoring = null) => {
    events.push({
      id: eventId++, quarter, clock: formatClock(Math.max(0, clock)),
      teamId: teamIndex === null ? null : teams[teamIndex].id,
      type, text, score: [...score], scoring,
    });
  };

  const addScore = (quarter, clock, teamIndex, kind, points, text) => {
    score[teamIndex] += points;
    push(quarter, clock, teamIndex, 'score', text, {
      kind, points, teamId: teams[teamIndex].id,
      teamName: teams[teamIndex].name, color: teams[teamIndex].color,
      accent: teams[teamIndex].accent,
    });
  };

  const conversion = (quarter, clock, teamIndex) => {
    const diff = score[teamIndex] - score[1 - teamIndex];
    const goForTwo = (([-5, -2, 1, 5].includes(diff) && quarter >= 4) || (tactics[teamIndex].fourthDown === 'aggressive' && quarter >= 3 && [-8, -5, -2, 1, 5].includes(diff))) && tactics[teamIndex].fourthDown !== 'conservative';
    if (goForTwo) {
      if (random.chance(0.47)) {
        stats[teamIndex].twoPointConversions++;
        credit(teamIndex, pickPlayer(teamIndex, ['QB'], 6), 'twoPointConversions');
        addScore(quarter, clock, teamIndex, 'two-point', 2,
          `Conversione da due punti riuscita per ${teams[teamIndex].name}!`);
      } else {
        push(quarter, clock, teamIndex, 'play', 'Conversione da due punti fallita.');
      }
    } else {
      const kicker = pickPlayer(teamIndex, ['K'], 6);
      stats[teamIndex].extraPointAttempts++;
      credit(teamIndex, kicker, 'extraPointsAttempted');
      if (random.chance(0.955)) {
        stats[teamIndex].extraPoints++;
        credit(teamIndex, kicker, 'extraPointsMade');
        addScore(quarter, clock, teamIndex, 'extra-point', 1, `Extra point buono di ${kicker.name}.`);
      } else {
        push(quarter, clock, teamIndex, 'play', `Extra point sbagliato da ${kicker.name}!`);
      }
    }
  };

  const touchdown = (quarter, clock, teamIndex, kind, text) => {
    stats[teamIndex].touchdowns++;
    if (kind === 'pick-six' || kind === 'fumble-return') stats[teamIndex].defensiveTouchdowns++;
    addScore(quarter, clock, teamIndex, kind, 6, text);
    conversion(quarter, clock, teamIndex);
  };

  push(1, 900, null, 'info',
    `Kickoff! ${home.city} ${home.name} ospitano ${away.city} ${away.name}.`);

  let offense = random.chance(0.5) ? 0 : 1;
  let yardLine = 30;

  for (let quarter = 1; quarter <= 4; quarter++) {
    let clock = 900;
    if (quarter === 3) {
      offense = 1 - offense;
      yardLine = 30;
      push(quarter, clock, null, 'info', 'Inizia il secondo tempo.');
    }
    while (clock > 0) {
      const defense = 1 - offense;
      const off = teams[offense];
      const def = teams[defense];
      const rOff = ratings[offense];
      const rDef = ratings[defense];
      let down = 1;
      let toGo = Math.min(10, 100 - yardLine);
      let driveOver = false;

      push(quarter, clock, offense, 'drive',
        `Palla a ${off.name}, ${fieldLabel(yardLine, off, def)}.`);

      while (!driveOver && clock > 0) {
        const lateAndBehind = quarter === 4 && clock < 240 && score[offense] < score[defense];
        // Quarto down: punt, field goal o si gioca.
        if (down === 4) {
          const distance = 100 - yardLine;
          const fgBias = tactics[offense].fourthDown === 'conservative' ? 0.95 : tactics[offense].fourthDown === 'aggressive' ? 0.84 : 0.90;
          if (distance <= 42 && random.chance(fgBias)) {
            const makeProb = clamp(0.985 - distance * 0.0055 + (rOff.kicking - 76) * 0.0025, 0.5, 0.98);
            clock -= random.int(6, 12);
            const kicker = pickPlayer(offense, ['K'], 6);
            stats[offense].fieldGoalAttempts++;
            credit(offense, kicker, 'fieldGoalsAttempted');
            if (random.chance(makeProb)) {
              stats[offense].fieldGoals++;
              credit(offense, kicker, 'fieldGoalsMade');
              addScore(quarter, clock, offense, 'field-goal', 3,
                `Field goal da ${distance + 17} yard di ${kicker.name}: dentro!`);
            } else {
              push(quarter, clock, offense, 'play',
                `Field goal da ${distance + 17} yard sbagliato da ${kicker.name}.`);
            }
            offense = defense; yardLine = 30; driveOver = true; break;
          }
          const aggression = tactics[offense].fourthDown;
          const goForIt = aggression === 'conservative'
            ? toGo <= 2 || (lateAndBehind && toGo <= 4)
            : aggression === 'aggressive'
              ? toGo <= 3 || lateAndBehind || (quarter >= 3 && score[offense] < score[defense] && toGo <= 5)
              : toGo <= 2 || lateAndBehind || (quarter === 4 && clock < 420 && score[offense] < score[defense]);
          if (!goForIt) {
            clock -= random.int(8, 15);
            const punter = pickPlayer(offense, ['P'], 6);
            const puntYards = aux.int(38, 56);
            stats[offense].punts++;
            stats[offense].puntYards += puntYards;
            credit(offense, punter, 'punts');
            credit(offense, punter, 'puntYards', puntYards);
            push(quarter, clock, offense, 'play',
              `Punt di ${punter.name} da ${puntYards} yard: palla a ${def.name}.`);
            offense = defense;
            yardLine = random.int(18, 38);
            driveOver = true; break;
          }
        }

        stats[offense].plays++;
        const offenseIdentity = tactics[offense].offense;
        // Pacchetti situazionali del playbook: default 'auto' = zero
        // effetti, ogni scelta ha un vantaggio e un costo.
        const packages = teams[offense].playbook?.packages ?? {};
        let pkgPass = 0; let pkgEdge = 0; let pkgRunEdge = 0;
        let pkgClock = 0; let pkgInt = 0; let pkgGain = 0;
        if (down === 3 && toGo >= 7) {
          if (packages.thirdLong === 'air') { pkgPass += 0.18; pkgEdge -= 0.02; pkgInt += 0.024; pkgGain += 0.8; }
          if (packages.thirdLong === 'safe') { pkgPass -= 0.10; pkgEdge += 0.014; pkgInt -= 0.004; pkgGain -= 1.4; }
        }
        if (yardLine >= 80) {
          if (packages.redZone === 'run') { pkgPass -= 0.15; pkgRunEdge += 0.012; }
          if (packages.redZone === 'pass') { pkgPass += 0.15; pkgInt += 0.02; }
        }
        if (quarter === 4 && clock < 120 && score[offense] < score[defense]) {
          if (packages.twoMinuteBehind === 'hurry') { pkgClock -= 8; pkgPass += 0.12; pkgInt += 0.02; pkgEdge -= 0.014; }
          if (packages.twoMinuteBehind === 'calm') { pkgClock += 4; pkgInt -= 0.005; pkgEdge += 0.004; }
        }
        if (quarter === 4 && clock < 120 && score[offense] > score[defense]) {
          if (packages.twoMinuteAhead === 'clock') { pkgClock += 10; pkgPass -= 0.20; pkgRunEdge += 0.002; }
          if (packages.twoMinuteAhead === 'attack') { pkgPass += 0.10; pkgInt += 0.016; }
        }
        const matchup = matchups[defense];
        const identityPass = { balanced: 0, pass: 0.12, run: -0.12, vertical: 0.08, control: 0.04 }[offenseIdentity] ?? 0;
        const passShare = clamp(
          0.455 + identityPass + pkgPass + (rOff.passOffense - rOff.runOffense) * 0.005 + (toGo >= 8 ? 0.15 : 0)
          - (toGo <= 2 ? 0.15 : 0) + (lateAndBehind ? 0.2 : 0), 0.18, 0.88);
        const isPass = random.chance(passShare);
        const tempoShift = tactics[offense].tempo === 'fast' ? -4 : tactics[offense].tempo === 'slow' ? 5 : 0;
        const identityClock = offenseIdentity === 'run' || offenseIdentity === 'control' ? 2 : offenseIdentity === 'vertical' ? -1 : 0;
        const playClock = Math.max(8, (lateAndBehind ? random.int(14, 26) : random.int(22, 36)) + tempoShift + identityClock + pkgClock);
        clock -= playClock;
        const downLabel = `${down}° e ${Math.max(1, Math.round(toGo))}`;

        if (isPass) {
          const defenseIdentity = tactics[defense].defense;
          let edge = (rOff.passOffense - rDef.passDefense) * 0.00165;
          if (offenseIdentity === 'vertical') edge += 0.007;
          if (offenseIdentity === 'pass') edge += 0.004;
          if (offenseIdentity === 'control') edge += 0.006;
          if (defenseIdentity === 'coverage') edge -= 0.010;
          if (defenseIdentity === 'blitz') edge += 0.004;
          if (defenseIdentity === 'runStop') edge += 0.011;
          edge += pkgEdge - (matchup ? 0.004 + matchup.edge * 0.9 : 0);
          const roll = random.next();
          const qb = pickPlayer(offense, ['QB'], 6);
          if (roll < 0.0165 + pkgInt + (matchup ? matchup.edge * 0.5 : 0) - edge * 0.4 + (offenseIdentity === 'vertical' ? 0.010 : offenseIdentity === 'control' ? -0.003 : offenseIdentity === 'pass' ? 0.001 : 0) + (defenseIdentity === 'blitz' ? 0.010 : defenseIdentity === 'coverage' ? 0.005 : 0)) {
            // Intercetto, a volte ritornato in touchdown.
            const receiver = pickPlayer(offense, ['WR', 'TE', 'RB'], 2.2, { WR: 1.5, TE: 0.9, RB: 0.55 }, matchup ? (player) => (player.id === matchup.wr.id ? 0.5 : 1.05) : null);
            const defender = pickPlayer(defense, ['CB', 'S', 'LB', 'DL'], 2.2, { CB: 1.9, S: 1.3, LB: 0.45, DL: 0.15 }, matchup ? (player) => (player.id === matchup.cb.id ? 2 : 1) : null);
            stats[offense].passAttempts++; stats[offense].interceptionsThrown++; stats[offense].turnovers++;
            credit(offense, qb, 'passAttempts'); credit(offense, qb, 'interceptionsThrown');
            credit(offense, receiver, 'targets'); credit(defense, defender, 'interceptions');
            if (random.chance(0.05)) {
              credit(defense, defender, 'defensiveTouchdowns');
              touchdown(quarter, clock, defense, 'pick-six',
                `${downLabel}: INTERCETTO di ${defender.name}… ritornato in TOUCHDOWN! PICK-SIX ${def.name}!`);
              offense = offense; yardLine = 30;
            } else {
              push(quarter, clock, defense, 'turnover',
                `${downLabel}: INTERCETTO di ${defender.name}! Palla a ${def.name}.`);
              offense = defense; yardLine = clamp(100 - yardLine + random.int(-8, 12), 5, 95);
            }
            driveOver = true; break;
          }
          if (roll < (yardLine <= 15 ? 0.20 : 0.086) + (defenseIdentity === 'blitz' ? 0.020 : defenseIdentity === 'coverage' ? -0.006 : 0) + (offenseIdentity === 'vertical' ? 0.012 : offenseIdentity === 'control' ? -0.005 : 0)) {
            // Sack: se sei nella tua end zone e safety. Non e un tentativo di passaggio.
            const defender = pickPlayer(defense, ['DL', 'LB', 'S', 'CB'], 2.2, { DL: 2.2, LB: 1.1, S: 0.35, CB: 0.18 });
            stats[offense].sacksTaken++;
            credit(offense, qb, 'sacksTaken');
            credit(defense, defender, 'sacks'); credit(defense, defender, 'tackles');
            const loss = random.int(4, 10);
            yardLine -= loss;
            if (yardLine <= 0) {
              stats[defense].safeties++;
              credit(defense, defender, 'safeties');
              addScore(quarter, clock, defense, 'safety', 2,
                `${downLabel}: SACK di ${defender.name} in end zone! SAFETY per ${def.name}: due punti alla difesa e palla che torna a loro col free kick.`);
              offense = defense; yardLine = 35;
              driveOver = true; break;
            }
            toGo += loss;
            push(quarter, clock, offense, 'play',
              `${downLabel}: sack di ${defender.name}! ${qb.name} placcato, perdita di ${loss} yard.`);
          } else if (roll < 0.395 - edge + (offenseIdentity === 'vertical' ? 0.045 : offenseIdentity === 'control' ? -0.030 : 0)) {
            const receiver = pickPlayer(offense, ['WR', 'TE', 'RB'], 2.2, { WR: 1.5, TE: 0.9, RB: 0.55 }, matchup ? (player) => (player.id === matchup.wr.id ? 0.5 : 1.05) : null);
            stats[offense].passAttempts++;
            credit(offense, qb, 'passAttempts'); credit(offense, receiver, 'targets');
            push(quarter, clock, offense, 'play',
              `${downLabel}: lancio di ${qb.name} per ${receiver.name} incompleto.`);
          } else {
            const rawGain = Math.max(0, Math.round((offenseIdentity === 'vertical' ? 11.6 : offenseIdentity === 'control' ? 9.1 : 10.5) + random.normal() * (offenseIdentity === 'vertical' ? 8.2 : offenseIdentity === 'control' ? 6.0 : 7.4) + edge * 38 + pkgGain));
            const gain = Math.min(rawGain, 100 - yardLine);
            const receiver = pickPlayer(offense, ['WR', 'TE', 'RB'], 2.2, { WR: 1.5, TE: 0.9, RB: 0.55 }, matchup ? (player) => (player.id === matchup.wr.id ? 0.5 : 1.05) : null);
            stats[offense].passAttempts++; stats[offense].passCompletions++; stats[offense].passYards += gain;
            credit(offense, qb, 'passAttempts'); credit(offense, qb, 'passCompletions'); credit(offense, qb, 'passYards', gain);
            credit(offense, receiver, 'targets'); credit(offense, receiver, 'receptions'); credit(offense, receiver, 'receivingYards', gain);
            yardLine += rawGain; toGo -= rawGain;
            if (yardLine >= 100) {
              credit(offense, qb, 'passTouchdowns'); credit(offense, receiver, 'receivingTouchdowns');
              touchdown(quarter, clock, offense, 'touchdown',
                `${downLabel}: lancio di ${qb.name} per ${receiver.name}… TOUCHDOWN ${off.name}!`);
              offense = defense; yardLine = 30; driveOver = true; break;
            }
            credit(defense, tackler(defense), 'tackles');
            push(quarter, clock, offense, 'play',
              `${downLabel}: completo di ${qb.name} per ${receiver.name}, guadagno di ${gain} yard.`);
          }
        } else {
          let edge = (rOff.runOffense - rDef.runDefense) * 0.00165;
          if (tactics[defense].defense === 'runStop') edge -= 0.014;
          if (tactics[defense].defense === 'coverage') edge += 0.017;
          if (tactics[defense].defense === 'blitz') edge += 0.009;
          if (offenseIdentity === 'run') edge += 0.002;
          edge += pkgRunEdge;
          const runner = pickPlayer(offense, ['RB', 'QB'], 2.8, { RB: 1.7, QB: 0.5 });
          stats[offense].rushAttempts++; credit(offense, runner, 'rushAttempts');
          if (random.chance(0.020 + (tactics[defense].defense === 'blitz' ? 0.004 : 0))) {
            const defender = pickPlayer(defense, ['DL', 'LB', 'S', 'CB'], 2.2, { DL: 1.1, LB: 1.2, S: 1.15, CB: 0.5 });
            stats[offense].fumblesLost++; stats[offense].turnovers++;
            credit(offense, runner, 'fumblesLost');
            credit(defense, defender, 'forcedFumbles'); credit(defense, defender, 'fumbleRecoveries'); credit(defense, defender, 'tackles');
            if (random.chance(0.04)) {
              credit(defense, defender, 'defensiveTouchdowns');
              touchdown(quarter, clock, defense, 'fumble-return',
                `${downLabel}: FUMBLE di ${runner.name}! ${defender.name} raccoglie e corre in end zone: TOUCHDOWN difensivo ${def.name}!`);
              yardLine = 30;
            } else {
              push(quarter, clock, defense, 'turnover',
                `${downLabel}: FUMBLE di ${runner.name} recuperato da ${defender.name}! Palla a ${def.name}.`);
              offense = defense; yardLine = clamp(100 - yardLine, 5, 95);
            }
            driveOver = true; break;
          }
          const rawGain = Math.round(4.55 + random.normal() * 4.2 + edge * 34);
          const gain = rawGain > 0 ? Math.min(rawGain, 100 - yardLine) : rawGain;
          stats[offense].runYards += gain;
          credit(offense, runner, 'rushYards', gain);
          yardLine += rawGain; toGo -= rawGain;
          if (yardLine >= 100) {
            credit(offense, runner, 'rushTouchdowns');
            touchdown(quarter, clock, offense, 'touchdown',
              `${downLabel}: corsa di ${runner.name} in end zone: TOUCHDOWN ${off.name}!`);
            offense = defense; yardLine = 30; driveOver = true; break;
          }
          if (yardLine <= 0) {
            const defender = tackler(defense);
            stats[defense].safeties++;
            credit(defense, defender, 'tackles'); credit(defense, defender, 'safeties');
            addScore(quarter, clock, defense, 'safety', 2,
              `${downLabel}: ${runner.name} placcato in end zone da ${defender.name}! SAFETY per ${def.name}.`);
            offense = defense; yardLine = 35; driveOver = true; break;
          }
          credit(defense, tackler(defense), 'tackles');
          push(quarter, clock, offense, 'play',
            gain > 0
              ? `${downLabel}: corsa di ${runner.name}, ${gain} yard.`
              : `${downLabel}: corsa di ${runner.name} fermata dalla difesa di ${def.name}.`);
        }
        if (toGo <= 0) {
          stats[offense].firstDowns++;
          down = 1;
          toGo = Math.min(10, 100 - yardLine);
        } else {
          down++;
          if (down > 4) {
            push(quarter, clock, defense, 'turnover',
              `Quarto down fallito: palla a ${def.name}.`);
            offense = defense;
            yardLine = clamp(100 - yardLine, 5, 95);
            driveOver = true;
          }
        }
      }
    }
    push(quarter, 0, null, 'info',
      quarter < 4
        ? `Fine ${quarter}° quarto: ${home.name} ${score[0]} – ${score[1]} ${away.name}.`
        : `Fine partita: ${home.name} ${score[0]} – ${score[1]} ${away.name}.`);
  }

  // Overtime secco in caso di parita: chi segna per primo vince.
  if (score[0] === score[1]) {
    const winner = random.chance(0.5 + (ratings[0].overall - ratings[1].overall) * 0.005) ? 0 : 1;
    if (random.chance(0.55)) {
      const kicker = pickPlayer(winner, ['K'], 6);
      stats[winner].fieldGoals++; stats[winner].fieldGoalAttempts++;
      credit(winner, kicker, 'fieldGoalsMade'); credit(winner, kicker, 'fieldGoalsAttempted');
      addScore(5, 420, winner, 'field-goal', 3,
        `Overtime: field goal decisivo di ${kicker.name}, vincono i ${teams[winner].name}!`);
    } else {
      const qb = pickPlayer(winner, ['QB'], 6);
      const receiver = pickPlayer(winner, ['WR', 'TE', 'RB'], 2.2, { WR: 1.5, TE: 0.9, RB: 0.55 });
      stats[winner].passAttempts++; stats[winner].passCompletions++;
      credit(winner, qb, 'passAttempts'); credit(winner, qb, 'passCompletions'); credit(winner, qb, 'passTouchdowns');
      credit(winner, receiver, 'targets'); credit(winner, receiver, 'receptions'); credit(winner, receiver, 'receivingTouchdowns');
      touchdown(5, 420, winner, 'touchdown',
        `Overtime: TOUCHDOWN decisivo di ${receiver.name} su lancio di ${qb.name}, vincono i ${teams[winner].name}!`);
    }
  }

  for (const teamStats of stats) teamStats.totalYards = teamStats.passYards + teamStats.runYards;
  const playerRows = playerStats.map((map) => [...map.values()]
    .filter((row) => PLAYER_STAT_FIELDS.some((field) => row[field] !== 0))
    .sort((a, b) => (b.passYards + b.rushYards + b.receivingYards) - (a.passYards + a.rushYards + a.receivingYards)));
  const injuries = generateMatchInjuries(teams, aux);
  return {
    seed, homeId: home.id, awayId: away.id,
    score: [...score], events, stats, playerStats: playerRows, injuries,
    boxScore: { teams: stats, players: playerRows },
    winnerId: score[0] > score[1] ? home.id : away.id,
  };
}
