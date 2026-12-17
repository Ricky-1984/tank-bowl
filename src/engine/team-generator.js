// Generazione squadre e rose da 53. Nessuna grafica: solo dati.
import { createRandom } from '../utils/random.js';
import { FIRST_NAMES, HAIR_COLORS, HAIR_STYLES, LAST_NAMES, PERSONALITIES, SKIN_TONES } from '../data/names.js';

// Conteggio per ruolo: totale 53, come deciso.
export const ROSTER_TEMPLATE = [
  ['QB', 3], ['RB', 4], ['WR', 6], ['TE', 3], ['OL', 9],
  ['DL', 8], ['LB', 7], ['DB', 10], ['K', 1], ['P', 1], ['LS', 1],
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Fasce numero maglia per ruolo, come nel football vero.
const NUMBER_RANGES = {
  QB: [1, 19], RB: [20, 49], WR: [10, 89], TE: [40, 89], OL: [50, 79],
  DL: [50, 99], LB: [40, 59], DB: [20, 49], K: [1, 19], P: [1, 19], LS: [40, 59],
};

function uniquePick(random, values, used) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const value = random.pick(values);
    if (!used.has(value)) return value;
  }
  return values.find((value) => !used.has(value)) ?? random.pick(values);
}

function uniqueNumber(random, role, used) {
  const [min, max] = NUMBER_RANGES[role] ?? [1, 99];
  for (let attempt = 0; attempt < 80; attempt++) {
    const value = random.int(min, max);
    if (!used.has(value)) return value;
  }
  for (let value = 1; value <= 99; value++) if (!used.has(value)) return value;
  return random.int(1, 99);
}

export function generatePlayer(random, role, teamStrength = 0, used = {}) {
  // Overall su scala 1-100: media ~72, titolari piu alti, riserve piu basse.
  const base = 76 + teamStrength * 4 + random.normal() * 8.8;
  const overall = Math.round(clamp(base, 50, 97));
  const firstName = random.pick(FIRST_NAMES);
  // Cognome unico nella rosa: niente più tanti omonimi di cognome.
  const lastName = uniquePick(random, LAST_NAMES, used.lastNames ?? new Set());
  const number = uniqueNumber(random, role, used.numbers ?? new Set());
  return {
    id: `${role}-${Math.floor(random.next() * 1e9).toString(36)}`,
    name: `${firstName} ${lastName}`,
    firstName,
    lastName,
    number,
    role,
    age: random.int(21, 36),
    overall,
    potential: Math.round(clamp(overall + random.range(-4, 16), overall, 99)),
    morale: random.int(55, 85),
    form: random.int(45, 80),
    personality: random.pick(PERSONALITIES),
    injuredWeeks: 0,
    appearance: {
      skin: random.int(0, SKIN_TONES.length - 1),
      hairColor: random.int(0, HAIR_COLORS.length - 1),
      hairStyle: random.pick(HAIR_STYLES),
      beard: random.chance(0.34),
    },
  };
}

export function generateRoster(seed, teamStrength = 0) {
  const random = createRandom(seed);
  const roster = [];
  const used = { lastNames: new Set(), numbers: new Set() };
  for (const [role, count] of ROSTER_TEMPLATE) {
    // I titolari (primi di ogni ruolo) sono in media piu forti delle riserve.
    for (let i = 0; i < count; i++) {
      const player = generatePlayer(random, role, teamStrength - i * 0.55, used);
      used.lastNames.add(player.lastName);
      used.numbers.add(player.number);
      roster.push(player);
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
