// Motore partita play-by-play deterministico con seed.
// Input: due squadre con roster. Output: eventi di cronaca + box score.
// Nessuna grafica qui dentro: la UI decide come mostrare gli eventi.
import { createRandom } from '../utils/random.js';
import { teamRatings, bestPlayer } from './team-generator.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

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
  const ratings = teams.map(teamRatings);
  // Piccolo vantaggio campo per la squadra di casa.
  ratings[0] = { ...ratings[0], passOffense: ratings[0].passOffense + 1, runOffense: ratings[0].runOffense + 1 };

  const score = [0, 0];
  const stats = teams.map(() => ({
    passYards: 0, runYards: 0, touchdowns: 0, fieldGoals: 0,
    interceptionsThrown: 0, fumblesLost: 0, sacksTaken: 0, safeties: 0,
    defensiveTouchdowns: 0, punts: 0, firstDowns: 0, plays: 0,
  }));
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
    const goForTwo = [-5, -2, 1, 5].includes(diff) && quarter >= 4;
    if (goForTwo) {
      if (random.chance(0.47)) {
        addScore(quarter, clock, teamIndex, 'two-point', 2,
          `Conversione da due punti riuscita per ${teams[teamIndex].name}!`);
      } else {
        push(quarter, clock, teamIndex, 'play', 'Conversione da due punti fallita.');
      }
    } else if (random.chance(0.94)) {
      addScore(quarter, clock, teamIndex, 'extra-point', 1, 'Extra point buono.');
    } else {
      push(quarter, clock, teamIndex, 'play', 'Extra point sbagliato!');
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
          if (distance <= 38 && random.chance(0.80)) {
            const makeProb = clamp(0.95 - distance * 0.012 + (rOff.kicking - 76) * 0.0025, 0.45, 0.98);
            clock -= random.int(6, 12);
            if (random.chance(makeProb)) {
              stats[offense].fieldGoals++;
              addScore(quarter, clock, offense, 'field-goal', 3,
                `Field goal da ${distance + 17} yard di ${bestPlayer(off, ['K']).name}: dentro!`);
            } else {
              push(quarter, clock, offense, 'play',
                `Field goal da ${distance + 17} yard sbagliato da ${bestPlayer(off, ['K']).name}.`);
            }
            offense = defense; yardLine = 30; driveOver = true; break;
          }
          const goForIt = toGo <= 2 || lateAndBehind || (quarter === 4 && clock < 420 && score[offense] < score[defense]);
          if (!goForIt) {
            clock -= random.int(8, 15);
            stats[offense].punts++;
            push(quarter, clock, offense, 'play',
              `Punt di ${bestPlayer(off, ['P']).name}: palla a ${def.name}.`);
            offense = defense;
            yardLine = random.int(18, 38);
            driveOver = true; break;
          }
        }

        stats[offense].plays++;
        const passShare = clamp(
          0.56 + (rOff.passOffense - rOff.runOffense) * 0.005 + (toGo >= 8 ? 0.18 : 0)
          - (toGo <= 2 ? 0.18 : 0) + (lateAndBehind ? 0.2 : 0), 0.25, 0.85);
        const isPass = random.chance(passShare);
        const playClock = lateAndBehind ? random.int(14, 26) : random.int(22, 36);
        clock -= playClock;
        const downLabel = `${down}° e ${Math.max(1, Math.round(toGo))}`;

        if (isPass) {
          const edge = (rOff.passOffense - rDef.passDefense) * 0.00225;
          const roll = random.next();
          if (roll < 0.024 - edge * 0.4) {
            // Intercetto, a volte ritornato in touchdown.
            stats[offense].interceptionsThrown++;
            const defender = bestPlayer(def, ['DB', 'LB']);
            if (random.chance(0.09)) {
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
          if (roll < (yardLine <= 15 ? 0.19 : 0.075)) {
            // Sack: se sei nella tua end zone e safety.
            stats[offense].sacksTaken++;
            const loss = random.int(4, 10);
            yardLine -= loss;
            if (yardLine <= 0) {
              stats[defense].safeties++;
              addScore(quarter, clock, defense, 'safety', 2,
                `${downLabel}: SACK in end zone! SAFETY per ${def.name}: due punti alla difesa e palla che torna a loro col free kick.`);
              offense = defense; yardLine = 35;
              driveOver = true; break;
            }
            toGo += loss;
            push(quarter, clock, offense, 'play',
              `${downLabel}: sack! ${bestPlayer(off, ['QB']).name} placcato, perdita di ${loss} yard.`);
          } else if (roll < 0.345 - edge) {
            push(quarter, clock, offense, 'play',
              `${downLabel}: lancio di ${bestPlayer(off, ['QB']).name} incompleto.`);
          } else {
            const gain = Math.max(0, Math.round(8.55 + random.normal() * 7.0 + edge * 45));
            stats[offense].passYards += gain;
            yardLine += gain; toGo -= gain;
            const receiver = bestPlayer(off, ['WR', 'TE', 'RB']);
            if (yardLine >= 100) {
              touchdown(quarter, clock, offense, 'touchdown',
                `${downLabel}: lancio per ${receiver.name}… TOUCHDOWN ${off.name}!`);
              offense = defense; yardLine = 30; driveOver = true; break;
            }
            push(quarter, clock, offense, 'play',
              `${downLabel}: completo per ${receiver.name}, guadagno di ${gain} yard.`);
          }
        } else {
          const edge = (rOff.runOffense - rDef.runDefense) * 0.00225;
          if (random.chance(0.018)) {
            stats[offense].fumblesLost++;
            const defender = bestPlayer(def, ['DL', 'LB', 'DB']);
            if (random.chance(0.12)) {
              touchdown(quarter, clock, defense, 'fumble-return',
                `${downLabel}: FUMBLE! ${defender.name} raccoglie e corre in end zone: TOUCHDOWN difensivo ${def.name}!`);
              yardLine = 30;
            } else {
              push(quarter, clock, defense, 'turnover',
                `${downLabel}: FUMBLE recuperato da ${defender.name}! Palla a ${def.name}.`);
              offense = defense; yardLine = clamp(100 - yardLine, 5, 95);
            }
            driveOver = true; break;
          }
          const gain = Math.round(4.9 + random.normal() * 4.4 + edge * 38);
          stats[offense].runYards += Math.max(0, gain);
          yardLine += gain; toGo -= gain;
          const runner = bestPlayer(off, ['RB']);
          if (yardLine >= 100) {
            touchdown(quarter, clock, offense, 'touchdown',
              `${downLabel}: corsa di ${runner.name} in end zone: TOUCHDOWN ${off.name}!`);
            offense = defense; yardLine = 30; driveOver = true; break;
          }
          if (yardLine <= 0) {
            stats[defense].safeties++;
            addScore(quarter, clock, defense, 'safety', 2,
              `${downLabel}: placcato in end zone! SAFETY per ${def.name}.`);
            offense = defense; yardLine = 35; driveOver = true; break;
          }
          push(quarter, clock, offense, 'play',
            gain > 0
              ? `${downLabel}: corsa di ${runner.name}, ${gain} yard.`
              : `${downLabel}: corsa fermata dalla difesa di ${def.name}.`);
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
      stats[winner].fieldGoals++;
      addScore(5, 420, winner, 'field-goal', 3,
        `Overtime: field goal decisivo, vincono i ${teams[winner].name}!`);
    } else {
      touchdown(5, 420, winner, 'touchdown',
        `Overtime: TOUCHDOWN decisivo dei ${teams[winner].name}!`);
    }
  }

  return {
    seed, homeId: home.id, awayId: away.id,
    score: [...score], events, stats,
    winnerId: score[0] > score[1] ? home.id : away.id,
  };
}
