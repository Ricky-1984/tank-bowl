// Motore partita play-by-play deterministico con seed.
// Input: due squadre con roster. Output: eventi di cronaca + box score.
// Nessuna grafica qui dentro: la UI decide come mostrare gli eventi.
import { createRandom } from '../utils/random.js';
import { teamRatings } from './team-generator.js';
import { effectiveOverall, ensureTeamManagement, fieldStarters, generateMatchInjuries, isAvailable, matchupCorner, matchupTarget, returnerFor, returnerValue, starterIds, trainingRatingBonuses } from './management.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const PLAYER_STAT_FIELDS = [
  'passAttempts', 'passCompletions', 'passYards', 'passTouchdowns',
  'interceptionsThrown', 'sacksTaken', 'rushAttempts', 'rushYards',
  'rushTouchdowns', 'fumblesLost', 'targets', 'receptions',
  'receivingYards', 'receivingTouchdowns', 'tackles', 'sacks',
  'interceptions', 'forcedFumbles', 'fumbleRecoveries',
  'defensiveTouchdowns', 'safeties', 'fieldGoalsMade',
  'fieldGoalsAttempted', 'extraPointsMade', 'extraPointsAttempted',
  'twoPointConversions', 'punts', 'puntYards', 'kickoffReturns',
  'kickoffReturnYards', 'puntReturns', 'puntReturnYards', 'puntFairCatches',
  'onsideAttempts', 'onsideRecoveries',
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
    defensiveTouchdowns: 0, punts: 0, puntYards: 0, kickoffReturns: 0,
    kickoffReturnYards: 0, puntReturns: 0, puntReturnYards: 0,
    puntFairCatches: 0, onsideAttempts: 0, onsideRecoveries: 0,
    firstDowns: 0, plays: 0,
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

  // In overtime niente conversione: il touchdown vale 6 punti e
  // l'esito si decide con i possessi (vedi sotto).
  const touchdown = (quarter, clock, teamIndex, kind, text, { attemptConversion = true } = {}) => {
    stats[teamIndex].touchdowns++;
    if (kind === 'pick-six' || kind === 'fumble-return') stats[teamIndex].defensiveTouchdowns++;
    addScore(quarter, clock, teamIndex, kind, 6, text);
    if (attemptConversion) conversion(quarter, clock, teamIndex);
  };


  // Ritorni kickoff/punt: RNG separato, medie di partenza quasi
  // invariate (kickoff ~30, punt ~28), varianza ed effetto piccolo
  // del returner (+-1 yard circa per 10 punti di valore ritorno).
  const returnRandom = createRandom(`${seed}-ritorni`);
  const returnEffect = (teamIndex, slot) => {
    const player = returnerFor(teams[teamIndex], slot);
    const valueEffect = player
      ? clamp((returnerValue(player, slot) - 78) * 0.1, -1.5, 1.5) : 0;
    const trainingEffect = clamp(trainingRatingBonuses(teams[teamIndex]).returns, 0, 0.85) * 0.5;
    return { player, yards: valueEffect + trainingEffect };
  };
  let pendingDriveText = null;
  // Kickoff pendente: si risolve solo quando il drive successivo
  // inizia davvero. Se il punteggio chiude il primo tempo o la
  // partita, nessun ritorno viene accreditato a vuoto (ritorni
  // fantasma) e il secondo tempo parte dal suo kickoff.
  let pendingKickoff = null;
  const resolveKickoff = (receiving, { base = 28.6, label = 'Kickoff', onsideBy = null } = {}) => {
    if (onsideBy !== null) {
      const kicker = pickPlayer(onsideBy, ['K'], 6);
      stats[onsideBy].onsideAttempts++;
      credit(onsideBy, kicker, 'onsideAttempts');
      if (returnRandom.chance(0.08)) {
        const start = Math.round(clamp(45 + returnRandom.normal() * 3, 38, 52));
        stats[onsideBy].onsideRecoveries++;
        credit(onsideBy, kicker, 'onsideRecoveries');
        pendingDriveText = `Onside kick di ${kicker.name}: RECUPERATO da ${teams[onsideBy].name}! Palla a ${teams[onsideBy].name} sulle proprie ${start}.`;
        return { offense: onsideBy, yardLine: start };
      }
      const start = Math.round(clamp(55 + returnRandom.normal() * 3, 48, 62));
      pendingDriveText = `Onside kick di ${kicker.name}: recuperato da ${teams[receiving].name}, palla sulle ${100 - start} avversarie.`;
      return { offense: receiving, yardLine: start };
    }
    const { player, yards } = returnEffect(receiving, 'kickoff');
    if (returnRandom.chance(0.22)) {
      pendingDriveText = `${label} in end zone: palla a ${teams[receiving].name} sulle proprie 35.`;
      return { offense: receiving, yardLine: 35 };
    }
    const start = Math.round(clamp(base + returnRandom.normal() * 5.5 + yards, 12, 55));
    const catchYard = Math.round(clamp(4 + returnRandom.normal() * 2, 0, 10));
    const returnYards = Math.max(0, start - catchYard);
    if (player) {
      stats[receiving].kickoffReturns++;
      stats[receiving].kickoffReturnYards += returnYards;
      credit(receiving, player, 'kickoffReturns');
      credit(receiving, player, 'kickoffReturnYards', returnYards);
    }
    pendingDriveText = player
      ? `${label}: ritorno di ${player.name} per ${returnYards} yard, palla a ${teams[receiving].name} sulle proprie ${start}.`
      : `${label}: palla a ${teams[receiving].name} sulle proprie ${start}.`;
    return { offense: receiving, yardLine: start };
  };
  const scheduleKickoff = (receiving, options = {}) => {
    pendingKickoff = { receiving, ...options };
    return 30;
  };
  // Onside solo in svantaggio nel quarto quarto, dopo touchdown o
  // field goal di chi calcia (mai free kick, overtime o a
  // sorpresa). Soglie dal pacchetto Playbook "Kickoff in
  // svantaggio": automatico finale vero, aggressivo prima,
  // normale mai. Stessa regola utente e CPU.
  const kickoffAfterScore = (kicking, receiving, quarter, clock) => {
    const mode = teams[kicking].playbook?.packages?.onsideKick ?? 'auto';
    const deficit = score[receiving] - score[kicking];
    let onside = false;
    if (quarter === 4 && clock > 0 && deficit >= 1 && deficit <= 16) {
      if (mode === 'auto') {
        onside = (deficit <= 8 && clock <= 120) || (deficit >= 9 && clock <= 60);
      } else if (mode === 'aggressive') {
        onside = (deficit <= 8 && clock <= 300) || (deficit >= 9 && clock <= 180);
      }
    }
    return scheduleKickoff(receiving, onside ? { onsideBy: kicking } : {});
  };
  const puntOutcome = (punting, receiving, fromYardLine) => {
    const punter = pickPlayer(punting, ['P'], 6);
    const { player, yards } = returnEffect(receiving, 'punt');
    const punterEffect = punter
      ? clamp((effectiveOverall(punter) - 78) * -0.07, -1, 1) : 0;
    const start = Math.round(clamp(28 + returnRandom.normal() * 5.5 + yards + punterEffect, 5, 48));
    const fairCatch = returnRandom.chance(0.25);
    let returnYards = 0;
    let catchYard = start;
    if (fairCatch) {
      stats[receiving].puntFairCatches++;
      if (player) credit(receiving, player, 'puntFairCatches');
    } else {
      returnYards = Math.round(clamp(13 + returnRandom.normal() * 6 + yards, 0, 32));
      returnYards = Math.min(returnYards, Math.max(0, start - 1));
      catchYard = start - returnYards;
      stats[receiving].puntReturns++;
      stats[receiving].puntReturnYards += returnYards;
      if (player) {
        credit(receiving, player, 'puntReturns');
        credit(receiving, player, 'puntReturnYards', returnYards);
      }
    }
    // Yard del punt coerenti con posizione, ricezione e partenza.
    const puntYards = Math.max(12, Math.round((100 - catchYard) - fromYardLine));
    stats[punting].punts++;
    stats[punting].puntYards += puntYards;
    credit(punting, punter, 'punts');
    credit(punting, punter, 'puntYards', puntYards);
    const detail = !player
      ? `palla a ${teams[receiving].name} sulle proprie ${start}`
      : fairCatch
        ? `fair catch di ${player.name} sulle proprie ${start}`
        : `ritorno di ${player.name} per ${returnYards} yard, palla sulle proprie ${start}`;
    return { punter, puntYards, start, detail };
  };

  push(1, 900, null, 'info',
    `Kickoff! ${home.city} ${home.name} ospitano ${away.city} ${away.name}.`);

  let offense = random.chance(0.5) ? 0 : 1;
  // Chi riceve il kickoff iniziale lascia quello del secondo tempo
  // all'altra squadra, come in NFL: non dipende da chi aveva palla
  // alla fine del secondo quarto.
  const openingReceiver = offense;
  let yardLine = scheduleKickoff(offense);

  for (let quarter = 1; quarter <= 4; quarter++) {
    let clock = 900;
    if (quarter === 3) {
      offense = 1 - openingReceiver;
      push(quarter, clock, null, 'info', 'Inizia il secondo tempo.');
      yardLine = scheduleKickoff(offense);
    }
    while (clock > 0) {
      if (pendingKickoff) {
        const resolved = resolveKickoff(pendingKickoff.receiving, pendingKickoff);
        offense = resolved.offense;
        yardLine = resolved.yardLine;
        pendingKickoff = null;
      }
      const defense = 1 - offense;
      const off = teams[offense];
      const def = teams[defense];
      const rOff = ratings[offense];
      const rDef = ratings[defense];
      let down = 1;
      let toGo = Math.min(10, 100 - yardLine);
      let driveOver = false;

      push(quarter, clock, offense, 'drive',
        pendingDriveText ?? `Palla a ${off.name}, ${fieldLabel(yardLine, off, def)}.`);
      pendingDriveText = null;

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
            const fgMade = random.chance(makeProb);
            if (fgMade) {
              stats[offense].fieldGoals++;
              credit(offense, kicker, 'fieldGoalsMade');
              addScore(quarter, clock, offense, 'field-goal', 3,
                `Field goal da ${distance + 17} yard di ${kicker.name}: dentro!`);
            } else {
              push(quarter, clock, offense, 'play',
                `Field goal da ${distance + 17} yard sbagliato da ${kicker.name}.`);
            }
            yardLine = fgMade ? kickoffAfterScore(offense, defense, quarter, clock) : 30;
            offense = defense;
            driveOver = true; break;
          }
          const aggression = tactics[offense].fourthDown;
          const goForIt = aggression === 'conservative'
            ? toGo <= 2 || (lateAndBehind && toGo <= 4)
            : aggression === 'aggressive'
              ? toGo <= 3 || lateAndBehind || (quarter >= 3 && score[offense] < score[defense] && toGo <= 5)
              : toGo <= 2 || lateAndBehind || (quarter === 4 && clock < 420 && score[offense] < score[defense]);
          if (!goForIt) {
            clock -= random.int(8, 15);
            const punt = puntOutcome(offense, defense, yardLine);
            push(quarter, clock, offense, 'play',
              `Punt di ${punt.punter.name} da ${punt.puntYards} yard: ${punt.detail}.`);
            offense = defense;
            yardLine = punt.start;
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
              yardLine = kickoffAfterScore(defense, offense, quarter, clock);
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
              offense = defense; yardLine = scheduleKickoff(offense, { base: 33.6, label: 'Free kick' });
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
              yardLine = kickoffAfterScore(offense, defense, quarter, clock);
              offense = defense; driveOver = true; break;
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
              yardLine = kickoffAfterScore(defense, offense, quarter, clock);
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
            yardLine = kickoffAfterScore(offense, defense, quarter, clock);
            offense = defense; driveOver = true; break;
          }
          if (yardLine <= 0) {
            const defender = tackler(defense);
            stats[defense].safeties++;
            credit(defense, defender, 'tackles'); credit(defense, defender, 'safeties');
            addScore(quarter, clock, defense, 'safety', 2,
              `${downLabel}: ${runner.name} placcato in end zone da ${defender.name}! SAFETY per ${def.name}.`);
            offense = defense; yardLine = scheduleKickoff(offense, { base: 33.6, label: 'Free kick' }); driveOver = true; break;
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
        : score[0] === score[1]
          ? `Fine dei tempi regolamentari: ${home.name} ${score[0]} – ${score[1]} ${away.name}. Parità: si va all'overtime.`
          : `Fine partita: ${home.name} ${score[0]} – ${score[1]} ${away.name}.`);
  }

  // Overtime in caso di parita dopo il Q4: 10 minuti, un possesso a
  // testa (entrambe le squadre hanno la loro opportunita, anche se
  // la prima segna). Dopo i due possessi chi e avanti vince; se e
  // ancora parita, in stagione regolare (allowTie) e pareggio, nei
  // playoff si continua in sudden death con possessi alternati
  // finche qualcuno segna. allowTie esplicito vince sullo stage;
  // senza allowTie vale lo stage: 'regular' pareggio possibile,
  // qualsiasi altro stage (wildcard, divisional, conference, final,
  // playoff) no. Senza stage ne allowTie niente pareggio, come prima.
  const allowTie = typeof options.allowTie === 'boolean'
    ? options.allowTie
    : options.stage === 'regular';
  const overtime = score[0] === score[1];
  if (overtime) {
    let clock = 600;
    let possessions = 0;
    const firstPossession = random.chance(0.5) ? 0 : 1;
    push(5, clock, null, 'info',
      `Overtime da 10 minuti: entrambe le squadre avranno un possesso. `
      + (allowTie
        ? 'Se resta la parità si gioca fino allo scadere: chi segna vince, altrimenti pareggio. '
        : 'Se dopo i due possessi resta la parità si continua in sudden death: chi segna vince. ')
      + `Palla a ${teams[firstPossession].name}.`);

    // Divide le yard di un drive in giocate plausibili che sommano
    // esattamente al totale, cosi statistiche di squadra e giocatori
    // restano coerenti anche in overtime.
    const splitYards = (total, parts) => {
      if (parts <= 1) return [total];
      const weights = Array.from({ length: parts }, () => aux.range(0.5, 1.5));
      const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
      const chunks = weights.map((weight) => Math.max(1, Math.floor((total - parts) * weight / weightSum) + 1));
      chunks[parts - 1] += total - chunks.reduce((sum, chunk) => sum + chunk, 0);
      return chunks;
    };

    // Statistiche di un drive di overtime: tentativi, completi,
    // corse e yard distribuiti tra i giocatori coinvolti. Con
    // tdKind 'pass'/'rush' accredita anche il touchdown a chi lo
    // segna (QB e ricevitore, oppure il corridore).
    const creditDrive = (offense, totalYards, tdKind = null) => {
      const defense = 1 - offense;
      const identity = tactics[offense].offense;
      const identityPass = { balanced: 0.60, pass: 0.72, run: 0.38, vertical: 0.75, control: 0.55 }[identity] ?? 0.60;
      let passYards = Math.round(totalYards * clamp(identityPass + aux.range(-0.12, 0.12), 0.25, 0.85));
      if (tdKind === 'pass') passYards = Math.max(passYards, Math.round(totalYards * 0.55));
      if (tdKind === 'rush') passYards = Math.min(passYards, Math.round(totalYards * 0.45));
      const runYards = totalYards - passYards;
      const qb = pickPlayer(offense, ['QB'], 6);
      let receiver = null;
      let runner = null;
      if (passYards > 0) {
        const completions = clamp(Math.round(passYards / 11), 1, 6);
        const attempts = completions + aux.int(0, 3);
        stats[offense].passAttempts += attempts;
        stats[offense].passCompletions += completions;
        stats[offense].passYards += passYards;
        stats[offense].plays += attempts;
        credit(offense, qb, 'passAttempts', attempts);
        credit(offense, qb, 'passCompletions', completions);
        credit(offense, qb, 'passYards', passYards);
        splitYards(passYards, completions).forEach((chunk, index) => {
          receiver = pickPlayer(offense, ['WR', 'TE', 'RB'], 2.2, { WR: 1.5, TE: 0.9, RB: 0.55 });
          credit(offense, receiver, 'targets');
          credit(offense, receiver, 'receptions');
          credit(offense, receiver, 'receivingYards', chunk);
          if (!(tdKind === 'pass' && index === completions - 1)) credit(defense, tackler(defense), 'tackles');
        });
        for (let i = completions; i < attempts; i++) {
          credit(offense, pickPlayer(offense, ['WR', 'TE', 'RB'], 2.2, { WR: 1.5, TE: 0.9, RB: 0.55 }), 'targets');
        }
        if (tdKind === 'pass') {
          credit(offense, qb, 'passTouchdowns');
          credit(offense, receiver, 'receivingTouchdowns');
        }
      }
      if (runYards > 0) {
        const rushes = clamp(Math.round(runYards / 5), 1, 7);
        stats[offense].rushAttempts += rushes;
        stats[offense].runYards += runYards;
        stats[offense].plays += rushes;
        splitYards(runYards, rushes).forEach((chunk, index) => {
          runner = pickPlayer(offense, ['RB', 'QB'], 2.8, { RB: 1.7, QB: 0.5 });
          credit(offense, runner, 'rushAttempts');
          credit(offense, runner, 'rushYards', chunk);
          if (!(tdKind === 'rush' && index === rushes - 1)) credit(defense, tackler(defense), 'tackles');
        });
        if (tdKind === 'rush') credit(offense, runner, 'rushTouchdowns');
      }
      stats[offense].firstDowns += Math.max(0, Math.floor(totalYards / 20));
      return { qb, receiver, runner };
    };

    // Un possesso di overtime semplificato: esito unico tra
    // touchdown, field goal, safety, touchdown difensivo, turnover
    // o nessun punto, con probabilita basate sui rating. La durata
    // puo dipendere dall'esito (durationForOutcome) per tenere il
    // cronometro plausibile, es. pareggio allo scadere.
    const runPossession = (offense, label, durationForOutcome, { suddenDeath = false, forceScore = false, targetAware = false } = {}) => {
      const defense = 1 - offense;
      const rOff = ratings[offense];
      const rDef = ratings[defense];
      const edge = (rOff.passOffense + rOff.runOffense) / 2
        - (rDef.passDefense + rDef.runDefense) / 2;
      // In sudden death le difese calano: segnare diventa via via
      // piu probabile, cosi la partita si chiude in tempi ragionevoli.
      // Probabilita tarate sulla massa lega a 32 (4.000 partite):
      // pareggi circa 2,2 a stagione, rari ma possibili.
      const fatigue = suddenDeath ? Math.min(0.16, Math.max(0, possessions - 2) * 0.02) : 0;
      let pTouchdown = clamp(0.30 + edge * 0.007 + fatigue * 0.6, 0.10, 0.48);
      let pFieldGoal = clamp(0.23 + edge * 0.003 + (rOff.kicking - 76) * 0.004 + fatigue * 0.4, 0.06, 0.38);
      if (targetAware) {
        // Il secondo possesso sa cosa serve: in parità un field goal
        // basta, sotto di 3 si gioca per il touchdown, sotto di 6 il
        // field goal non serve. Questo rende il pareggio raro ma
        // possibile, come nelle regole reali.
        const diff = score[offense] - score[defense];
        if (diff === 0) { pTouchdown += 0.05; pFieldGoal += 0.14; }
        else if (diff === -3) { pTouchdown += 0.17; pFieldGoal -= 0.08; }
        else if (diff <= -6) { pTouchdown += 0.20; pFieldGoal = 0.01; }
        else if (diff < 0) { pTouchdown += 0.07; pFieldGoal += 0.09; }
        else { pTouchdown -= 0.03; pFieldGoal += 0.02; }
        pTouchdown = clamp(pTouchdown, 0.08, 0.58);
        pFieldGoal = clamp(pFieldGoal, 0.01, 0.45);
      }
      const pSafety = clamp(0.009 - edge * 0.0006, 0.003, 0.02);
      const pDefensiveTouchdown = clamp(0.012 - edge * 0.0008, 0.004, 0.025);
      const pTurnover = clamp(0.11 - edge * 0.004, 0.05, 0.18);
      let outcome = 'no-score';
      if (forceScore) {
        outcome = 'field-goal';
      } else {
        const roll = random.next();
        if (roll < pTouchdown) outcome = 'touchdown';
        else if (roll < pTouchdown + pFieldGoal) outcome = 'field-goal';
        else if (roll < pTouchdown + pFieldGoal + pSafety) outcome = 'safety';
        else if (roll < pTouchdown + pFieldGoal + pSafety + pDefensiveTouchdown) outcome = 'defensive-touchdown';
        else if (roll < pTouchdown + pFieldGoal + pSafety + pDefensiveTouchdown + pTurnover) outcome = 'turnover';
      }
      const projected = [...score];
      if (outcome === 'touchdown' || outcome === 'defensive-touchdown') projected[outcome === 'touchdown' ? offense : defense] += 6;
      else if (outcome === 'field-goal') projected[offense] += 3;
      else if (outcome === 'safety') projected[defense] += 2;
      const duration = typeof durationForOutcome === 'function'
        ? durationForOutcome({ outcome, projected })
        : durationForOutcome;
      const startClock = clock;
      clock = Math.max(0, clock - duration);
      possessions++;
      const startYard = resolveKickoff(offense, { base: 26.1, label: 'Kickoff overtime' }).yardLine;
      push(5, startClock, offense, 'drive',
        `Overtime, ${label}: ${pendingDriveText}`);
      pendingDriveText = null;

      if (outcome === 'touchdown') {
        const identity = tactics[offense].offense;
        const tdKind = aux.chance(identity === 'run' ? 0.42 : identity === 'pass' || identity === 'vertical' ? 0.78 : 0.66)
          ? 'pass' : 'rush';
        const driveYards = 100 - startYard;
        const { qb, receiver, runner } = creditDrive(offense, driveYards, tdKind);
        touchdown(5, clock, offense, 'touchdown',
          tdKind === 'pass'
            ? `Overtime: drive di ${driveYards} yard chiuso dal TOUCHDOWN di ${receiver.name} su lancio di ${qb.name} per ${teams[offense].name}!`
            : `Overtime: drive di ${driveYards} yard chiuso dalla corsa in end zone di ${runner.name}: TOUCHDOWN ${teams[offense].name}!`,
          { attemptConversion: false });
      } else if (outcome === 'field-goal') {
        const driveYards = aux.int(35, 58);
        creditDrive(offense, driveYards);
        const distance = clamp(100 - (startYard + driveYards) + 17, 20, 60);
        const kicker = pickPlayer(offense, ['K'], 6);
        stats[offense].fieldGoalAttempts++;
        stats[offense].fieldGoals++;
        credit(offense, kicker, 'fieldGoalsAttempted');
        credit(offense, kicker, 'fieldGoalsMade');
        addScore(5, clock, offense, 'field-goal', 3,
          `Overtime: field goal da ${distance} yard di ${kicker.name} per ${teams[offense].name}: dentro!`);
      } else if (outcome === 'safety') {
        const qb = pickPlayer(offense, ['QB'], 6);
        const defender = pickPlayer(defense, ['DL', 'LB'], 2.2, { DL: 1.6, LB: 1 });
        stats[offense].plays += aux.int(2, 4);
        stats[offense].sacksTaken++;
        credit(offense, qb, 'sacksTaken');
        credit(defense, defender, 'sacks');
        credit(defense, defender, 'tackles');
        credit(defense, defender, 'safeties');
        stats[defense].safeties++;
        addScore(5, clock, defense, 'safety', 2,
          `Overtime: drive respinto fino alla propria end zone, SACK di ${defender.name} su ${qb.name}! SAFETY per ${teams[defense].name}.`);
      } else if (outcome === 'defensive-touchdown' || outcome === 'turnover') {
        const { qb } = creditDrive(offense, aux.int(10, 38));
        if (aux.chance(0.65)) {
          const receiver = pickPlayer(offense, ['WR', 'TE', 'RB'], 2.2, { WR: 1.5, TE: 0.9, RB: 0.55 });
          const defender = pickPlayer(defense, ['CB', 'S', 'LB'], 2.2, { CB: 1.9, S: 1.3, LB: 0.45 });
          stats[offense].plays++;
          stats[offense].passAttempts++;
          stats[offense].interceptionsThrown++;
          stats[offense].turnovers++;
          credit(offense, qb, 'passAttempts');
          credit(offense, qb, 'interceptionsThrown');
          credit(offense, receiver, 'targets');
          credit(defense, defender, 'interceptions');
          if (outcome === 'defensive-touchdown') {
            credit(defense, defender, 'defensiveTouchdowns');
            touchdown(5, clock, defense, 'pick-six',
              `Overtime: INTERCETTO di ${defender.name} ritornato in TOUCHDOWN! PICK-SIX ${teams[defense].name}!`,
              { attemptConversion: false });
          } else {
            push(5, clock, defense, 'turnover',
              `Overtime: INTERCETTO di ${defender.name}! Possesso di ${teams[offense].name} chiuso senza punti.`);
          }
        } else {
          const runner = pickPlayer(offense, ['RB', 'QB'], 2.8, { RB: 1.7, QB: 0.5 });
          const defender = pickPlayer(defense, ['DL', 'LB', 'S', 'CB'], 2.2, { DL: 1.1, LB: 1.2, S: 1.15, CB: 0.5 });
          stats[offense].plays++;
          stats[offense].rushAttempts++;
          stats[offense].fumblesLost++;
          stats[offense].turnovers++;
          credit(offense, runner, 'rushAttempts');
          credit(offense, runner, 'fumblesLost');
          credit(defense, defender, 'forcedFumbles');
          credit(defense, defender, 'fumbleRecoveries');
          credit(defense, defender, 'tackles');
          if (outcome === 'defensive-touchdown') {
            credit(defense, defender, 'defensiveTouchdowns');
            touchdown(5, clock, defense, 'fumble-return',
              `Overtime: FUMBLE di ${runner.name}! ${defender.name} raccoglie e corre in end zone: TOUCHDOWN difensivo ${teams[defense].name}!`,
              { attemptConversion: false });
          } else {
            push(5, clock, defense, 'turnover',
              `Overtime: FUMBLE di ${runner.name} recuperato da ${defender.name}! Possesso di ${teams[offense].name} chiuso senza punti.`);
          }
        }
      } else {
        // Nel secondo possesso chi e sotto o in parita con pareggio
        // possibile non calcia il punt: tenta il field goal o il
        // quarto down fino allo scadere.
        // possessions include il possesso corrente: 2 = il secondo.
        const desperate = possessions >= 2 && !suddenDeath
          && projected[offense] <= projected[defense];
        const sub = aux.next();
        if (sub < (desperate ? 0.45 : 0.22)) {
          const driveYards = aux.int(34, 55);
          creditDrive(offense, driveYards);
          const distance = clamp(100 - (startYard + driveYards) + 17, 20, 62);
          const kicker = pickPlayer(offense, ['K'], 6);
          stats[offense].fieldGoalAttempts++;
          credit(offense, kicker, 'fieldGoalsAttempted');
          push(5, clock, offense, 'play',
            `Overtime: field goal da ${distance} yard sbagliato da ${kicker.name}: nessun punto per ${teams[offense].name}.`);
        } else if (!desperate && sub < 0.77) {
          const puntDriveYards = aux.int(4, 34);
          creditDrive(offense, puntDriveYards);
          const punt = puntOutcome(offense, defense,
            clamp(startYard + puntDriveYards, 5, 85));
          push(5, clock, offense, 'play',
            `Overtime: punt di ${punt.punter.name} da ${punt.puntYards} yard: ${punt.detail}. Possesso di ${teams[offense].name} chiuso senza punti.`);
        } else {
          creditDrive(offense, aux.int(12, 42));
          push(5, clock, defense, 'turnover',
            `Overtime: quarto down fallito da ${teams[offense].name}: nessun punto.`);
        }
      }
      return outcome;
    };

    // I due possessi garantiti: il secondo si gioca sempre, anche
    // se il primo ha segnato o la difesa ha fatto punti.
    runPossession(firstPossession, 'primo possesso', random.int(190, 320));
    runPossession(1 - firstPossession, 'secondo possesso', ({ projected }) => {
      // Se il secondo possesso lascia la parità, a volte resta tempo
      // per un'ultima chance: il pareggio arriva solo allo scadere.
      if (allowTie && projected[0] === projected[1]) {
        return Math.min(clock, random.int(190, 360));
      }
      return random.int(120, 280);
    }, { targetAware: true });

    if (score[0] === score[1] && allowTie) {
      // Tempo rimasto dopo i due possessi garantiti: chi segna vince.
      // Se nessuno segna prima dello scadere, è pareggio.
      let nextPossession = firstPossession;
      while (score[0] === score[1] && clock >= 35) {
        runPossession(nextPossession, 'ultima chance',
          () => Math.min(clock, random.int(70, 180)),
          { suddenDeath: true, targetAware: true });
        nextPossession = 1 - nextPossession;
      }
      if (score[0] === score[1]) clock = 0;
    }

    if (score[0] === score[1] && !allowTie) {
      // Playoff: sudden death a possessi alternati finche qualcuno
      // segna (anche con safety o touchdown difensivo). Se il
      // cronometro si esaurisce si riparte con un nuovo periodo.
      let nextPossession = firstPossession;
      let suddenDeathPossessions = 0;
      while (score[0] === score[1]) {
        if (clock <= 90) {
          clock = 600;
          push(5, clock, null, 'info',
            'Overtime ancora in parità: nuovo periodo da 10 minuti, chi segna vince.');
        }
        runPossession(nextPossession, 'sudden death',
          () => random.int(70, Math.max(70, Math.min(200, clock - 20))),
          // Valvola di sicurezza deterministica: dopo 24 possessi
          // senza punti il field goal entra, la partita si chiude.
          { suddenDeath: true, forceScore: suddenDeathPossessions >= 24 });
        suddenDeathPossessions++;
        nextPossession = 1 - nextPossession;
      }
    }

    if (score[0] === score[1]) {
      push(5, 0, null, 'info',
        `Fine partita: pareggio ${home.name} ${score[0]} – ${score[1]} ${away.name} dopo l'overtime.`);
    } else {
      const winner = score[0] > score[1] ? 0 : 1;
      push(5, clock, null, 'info',
        `Fine partita: vincono i ${teams[winner].name} ${score[0]} – ${score[1]} dopo l'overtime.`);
    }
  }

  for (const teamStats of stats) teamStats.totalYards = teamStats.passYards + teamStats.runYards;
  const playerRows = playerStats.map((map) => [...map.values()]
    .filter((row) => PLAYER_STAT_FIELDS.some((field) => row[field] !== 0))
    .sort((a, b) => (b.passYards + b.rushYards + b.receivingYards) - (a.passYards + a.rushYards + a.receivingYards)));
  const injuries = generateMatchInjuries(teams, aux);
  const tied = score[0] === score[1];
  return {
    seed, homeId: home.id, awayId: away.id,
    score: [...score], events, stats, playerStats: playerRows, injuries,
    boxScore: { teams: stats, players: playerRows },
    tied, overtime,
    winnerId: tied ? null : score[0] > score[1] ? home.id : away.id,
  };
}
