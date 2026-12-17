// Generazione squadre e rose da 53. Nessuna grafica: solo dati.
import { createRandom } from '../utils/random.js';
import { FIRST_NAMES, LAST_NAMES, PERSONALITIES } from '../data/names.js';

// Conteggio per ruolo: totale 53, come deciso.
export const ROSTER_TEMPLATE = [
  ['QB', 3], ['RB', 4], ['WR', 6], ['TE', 3], ['OL', 9],
  ['DL', 8], ['LB', 7], ['DB', 10], ['K', 1], ['P', 1], ['LS', 1],
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function generatePlayer(random, role, teamStrength = 0) {
  const base = 11 + teamStrength + random.normal() * 2.2;
  const overall = Math.round(clamp(base, 5, 19));
  return {
    id: `${role}-${Math.floor(random.next() * 1e9).toString(36)}`,
    name: `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)}`,
    role,
    age: random.int(21, 36),
    overall,
    potential: Math.round(clamp(overall + random.range(-1, 4), overall, 20)),
    morale: random.int(55, 85),
    form: random.int(45, 80),
    personality: random.pick(PERSONALITIES),
    injuredWeeks: 0,
  };
}

export function generateRoster(seed, teamStrength = 0) {
  const random = createRandom(seed);
  const roster = [];
  for (const [role, count] of ROSTER_TEMPLATE) {
    // I titolari (primi di ogni ruolo) sono in media piu forti delle riserve.
    for (let i = 0; i < count; i++) {
      roster.push(generatePlayer(random, role, teamStrength - i * 0.55));
    }
  }
  return roster;
}

function unitRating(roster, roles, starters) {
  const players = roster.filter((p) => roles.includes(p.role));
  const sorted = [...players].sort((a, b) => b.overall - a.overall).slice(0, starters);
  return sorted.reduce((sum, p) => sum + p.overall, 0) / Math.max(1, sorted.length);
}

export function teamRatings(team) {
  const roster = team.roster;
  return {
    passOffense: unitRating(roster, ['QB', 'WR', 'TE', 'OL'], 11),
    runOffense: unitRating(roster, ['RB', 'OL', 'TE'], 8),
    passDefense: unitRating(roster, ['DB', 'LB', 'DL'], 11),
    runDefense: unitRating(roster, ['DL', 'LB'], 9),
    kicking: unitRating(roster, ['K', 'P'], 2),
    overall: roster.reduce((sum, p) => sum + p.overall, 0) / roster.length,
  };
}

export function bestPlayer(team, roles) {
  return [...team.roster]
    .filter((p) => roles.includes(p.role))
    .sort((a, b) => b.overall - a.overall)[0];
}
