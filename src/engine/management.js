// Gestione base (fase 3): formazione, tattiche, allenamento, staff,
// morale, personalita, condizione e infortuni. Nessuna grafica: la UI
// modifica questi dati, il motore partita li legge tramite i rating
// effettivi e le scelte tattiche.
import { createRandom } from '../utils/random.js';
import { FIRST_NAMES, LAST_NAMES } from '../data/names.js';
import { migrateStateSecondaryRoles, migrateTeamSecondaryRoles } from './roles.js';

export const STARTER_SLOTS = [
  ['QB', 1], ['RB', 1], ['WR', 3], ['TE', 1], ['OL', 5],
  ['DL', 4], ['LB', 3], ['CB', 2], ['S', 2], ['K', 1], ['P', 1], ['LS', 1],
];
export const SLOT_UNITS = {
  attacco: ['QB', 'RB', 'WR', 'TE', 'OL'],
  difesa: ['DL', 'LB', 'CB', 'S'],
  speciali: ['K', 'P', 'LS'],
};

export const STAFF_ROLES = [
  { id: 'headCoach', label: 'Head coach', icon: '🧠', effect: 'Morale, disciplina e gestione della settimana' },
  { id: 'offensiveCoordinator', label: 'Coordinatore offensivo', icon: '🎯', effect: 'Passaggio, corsa e crescita dell’attacco' },
  { id: 'defensiveCoordinator', label: 'Coordinatore difensivo', icon: '🛡️', effect: 'Difesa su passaggio/corsa e crescita difensiva' },
  { id: 'scout', label: 'Scout', icon: '🔎', effect: 'Stima del potenziale e crescita mirata' },
  { id: 'doctor', label: 'Medico', icon: '🩺', effect: 'Prevenzione e tempi di recupero dagli infortuni' },
];

export const TACTIC_OPTIONS = {
  offense: [
    { id: 'balanced', label: 'Equilibrata', description: 'Passaggio e corsa senza forzare: pochi estremi, massima flessibilità.' },
    { id: 'pass', label: 'Passaggio', description: 'Più lanci e yard aeree, ma anche più intercetti e sack.' },
    { id: 'run', label: 'Corsa', description: 'Controllo del cronometro e meno rischi, guadagni più corti.' },
    { id: 'vertical', label: 'Verticale', description: 'Giocate lunghe e spettacolo: più touchdown, più palle perse.' },
    { id: 'control', label: 'Controllo', description: 'Passaggi corti e sicuri: meno errori, drive più lunghi.' },
  ],
  defense: [
    { id: 'balanced', label: 'Equilibrata', description: 'Nessuna scommessa: copertura e pressione nella media.' },
    { id: 'blitz', label: 'Blitz', description: 'Pressione sul QB: più sack e turnover, ma rischi sulle giocate lunghe.' },
    { id: 'coverage', label: 'Copertura', description: 'Difesa del passaggio prudente: meno giocate lunghe, meno sack.' },
    { id: 'runStop', label: 'Anti-corsa', description: 'Scatola carica contro la corsa, più spazio per i ricevitori.' },
  ],
  tempo: [
    { id: 'slow', label: 'Lento', description: 'Meno giocate totali: partite più corte e margini compressi.' },
    { id: 'normal', label: 'Normale', description: 'Ritmo standard della lega.' },
    { id: 'fast', label: 'Veloce', description: 'Più giocate e più punti potenziali, anche per l’avversaria.' },
  ],
  fourthDown: [
    { id: 'conservative', label: 'Prudente', description: 'Punt e field goal quasi sempre: niente rischi sul quarto down.' },
    { id: 'normal', label: 'Normale', description: 'Si gioca il quarto down corto o quando la partita lo richiede.' },
    { id: 'aggressive', label: 'Aggressiva', description: 'Quarto down giocato spesso e conversioni da due più frequenti.' },
  ],
};

// Playbook profondo: formazioni nominate salvate dall'utente,
// pacchetti per situazione e matchup uomo a uomo (CB sul miglior WR
// avversario). Le scelte di default sono neutre ('auto'): il
// bilanciamento di base non cambia finche non si sceglie altro.
// Le CPU hanno pacchetti coerenti con la loro identita.
export const SITUATION_PACKAGES = {
  thirdLong: {
    label: 'Terzo down lungo',
    description: 'Terzo down con 7+ yard da guadagnare.',
    options: [
      { id: 'auto', label: 'Automatico', description: 'Nessuna forzatura: decide il piano gara.' },
      { id: 'air', label: 'Aria', description: 'Lancio profondo per convertire: più conversioni, più intercetti.' },
      { id: 'safe', label: 'Sicuro', description: 'Passaggio corto o corsa: pochi rischi, conversione più difficile.' },
    ],
  },
  redZone: {
    label: 'Red zone',
    description: 'Ultime 20 yard prima della end zone avversaria.',
    options: [
      { id: 'auto', label: 'Automatico', description: 'Nessuna forzatura: decide il piano gara.' },
      { id: 'run', label: 'Corsa', description: 'Spingi con la corsa: meno intercetti in area affollata, guadagni corti.' },
      { id: 'pass', label: 'Passaggio', description: 'Cerca il touchdown in aria: più premi, più rischi.' },
    ],
  },
  twoMinuteBehind: {
    label: 'Ultimi 2 minuti in svantaggio',
    description: 'Quarto quarto, sotto nel punteggio e palla a te.',
    options: [
      { id: 'auto', label: 'Automatico', description: 'Ritmo già più rapido, senza forzare.' },
      { id: 'hurry', label: 'Hurry-up', description: 'No-huddle: molte più giocate, ma più errori e intercetti.' },
      { id: 'calm', label: 'Calmo', description: 'Niente panico: drive ordinato, rischi minimi, tempo che scorre.' },
    ],
  },
  twoMinuteAhead: {
    label: 'Ultimi 2 minuti in vantaggio',
    description: 'Quarto quarto, avanti nel punteggio e palla a te.',
    options: [
      { id: 'auto', label: 'Automatico', description: 'Gestione standard del cronometro.' },
      { id: 'clock', label: 'Mangia il clock', description: 'Corse e snap tardi: l’avversaria resta senza tempo, ma guadagni poco.' },
      { id: 'attack', label: 'Chiudi la partita', description: 'Continua ad attaccare per il touchdown che la chiude: più rischio.' },
    ],
  },
};
export const MAX_SAVED_FORMATIONS = 6;

function defaultPlaybook(team) {
  const byPersonality = {
    aggressiva: { thirdLong: 'air', redZone: 'pass', twoMinuteBehind: 'hurry', twoMinuteAhead: 'attack' },
    spendacciona: { thirdLong: 'air', redZone: 'pass', twoMinuteBehind: 'hurry', twoMinuteAhead: 'auto' },
    verticale: { thirdLong: 'air', redZone: 'auto', twoMinuteBehind: 'hurry', twoMinuteAhead: 'auto' },
    passaggio: { thirdLong: 'auto', redZone: 'pass', twoMinuteBehind: 'hurry', twoMinuteAhead: 'auto' },
    difensiva: { thirdLong: 'safe', redZone: 'run', twoMinuteBehind: 'calm', twoMinuteAhead: 'clock' },
    corsa: { thirdLong: 'safe', redZone: 'run', twoMinuteBehind: 'auto', twoMinuteAhead: 'clock' },
    fisica: { thirdLong: 'safe', redZone: 'run', twoMinuteBehind: 'auto', twoMinuteAhead: 'clock' },
    ricostruzione: { thirdLong: 'auto', redZone: 'auto', twoMinuteBehind: 'auto', twoMinuteAhead: 'auto' },
  };
  return {
    packages: {
      thirdLong: 'auto', redZone: 'auto',
      twoMinuteBehind: 'auto', twoMinuteAhead: 'auto',
      ...(team.isUser ? {} : byPersonality[team.personality] ?? {}),
    },
    matchup: { mode: 'off', cbId: null },
    saved: [],
  };
}

export function ensurePlaybook(team) {
  const defaults = defaultPlaybook(team);
  const current = (team.playbook && typeof team.playbook === 'object') ? team.playbook : {};
  team.playbook = {
    packages: { ...defaults.packages, ...(current.packages ?? {}) },
    matchup: { ...defaults.matchup, ...(current.matchup ?? {}) },
    saved: Array.isArray(current.saved) ? current.saved.slice(0, MAX_SAVED_FORMATIONS) : [],
  };
  for (const [group, definition] of Object.entries(SITUATION_PACKAGES)) {
    if (!definition.options.some((option) => option.id === team.playbook.packages[group])) {
      team.playbook.packages[group] = 'auto';
    }
  }
  if (!['off', 'auto', 'player'].includes(team.playbook.matchup.mode)) {
    team.playbook.matchup = { mode: 'off', cbId: null };
  }
  if (team.playbook.matchup.mode === 'player'
    && !team.roster?.some((player) => player.id === team.playbook.matchup.cbId && player.role === 'CB')) {
    team.playbook.matchup = { mode: 'off', cbId: null };
  }
  team.playbook.saved = team.playbook.saved.filter((formation) => formation
    && typeof formation.name === 'string' && formation.name.trim()
    && formation.tactics && formation.packages);
  return team.playbook;
}

export function setSituationPackage(team, group, value) {
  ensurePlaybook(team);
  if (!SITUATION_PACKAGES[group]?.options.some((option) => option.id === value)) return false;
  team.playbook.packages[group] = value;
  return true;
}

// Matchup uomo a uomo: il CB scelto (o il migliore disponibile con
// 'auto') segue il miglior WR avversario. Vedi match-engine per gli
// effetti: quel WR riceve meno e peggio, gli altri trovano spazio.
export function setMatchup(team, mode, cbId = null) {
  ensurePlaybook(team);
  if (mode === 'off' || mode === 'auto') {
    team.playbook.matchup = { mode, cbId: null };
    return true;
  }
  if (mode === 'player'
    && team.roster.some((player) => player.id === cbId && player.role === 'CB')) {
    team.playbook.matchup = { mode, cbId };
    return true;
  }
  return false;
}

export function matchupCorner(team) {
  ensurePlaybook(team);
  const { mode, cbId } = team.playbook.matchup;
  if (mode === 'off') return null;
  const field = fieldStarters(team).filter((player) => player.role === 'CB' && isAvailable(player));
  if (mode === 'player') {
    return field.find((player) => player.id === cbId)
      ?? team.roster.find((player) => player.id === cbId && isAvailable(player))
      ?? null;
  }
  return field.sort((a, b) => effectiveOverall(b) - effectiveOverall(a))[0] ?? null;
}

export function matchupTarget(team) {
  const receivers = fieldStarters(team)
    .filter((player) => player.role === 'WR' && isAvailable(player));
  return receivers.sort((a, b) => effectiveOverall(b) - effectiveOverall(a))[0] ?? null;
}

// Formazioni nominate: fotografia di piano gara + pacchetti +
// matchup, richiamabile con un click. Massimo MAX_SAVED_FORMATIONS.
export function saveFormation(team, name) {
  ensureTeamManagement(team);
  const clean = String(name ?? '').trim().slice(0, 32);
  if (clean.length < 2) return { ok: false, reason: 'Nome troppo corto: servono almeno 2 caratteri.' };
  if (team.playbook.saved.some((formation) => formation.name.toLowerCase() === clean.toLowerCase())) {
    return { ok: false, reason: `Esiste già una formazione “${clean}”.` };
  }
  if (team.playbook.saved.length >= MAX_SAVED_FORMATIONS) {
    return { ok: false, reason: `Massimo ${MAX_SAVED_FORMATIONS} formazioni salvate: eliminane una.` };
  }
  const formation = {
    id: `formazione-${Date.now().toString(36)}-${team.playbook.saved.length}`,
    name: clean,
    tactics: { ...team.tactics },
    packages: { ...team.playbook.packages },
    matchup: { ...team.playbook.matchup },
  };
  team.playbook.saved.push(formation);
  return { ok: true, formation };
}

export function applyFormation(team, formationId) {
  ensureTeamManagement(team);
  const formation = team.playbook.saved.find((item) => item.id === formationId);
  if (!formation) return false;
  for (const group of Object.keys(TACTIC_OPTIONS)) {
    if (TACTIC_OPTIONS[group].some((option) => option.id === formation.tactics[group])) {
      team.tactics[group] = formation.tactics[group];
    }
  }
  for (const group of Object.keys(SITUATION_PACKAGES)) {
    setSituationPackage(team, group, formation.packages[group] ?? 'auto');
  }
  setMatchup(team, formation.matchup?.mode ?? 'off', formation.matchup?.cbId ?? null);
  return true;
}

export function deleteFormation(team, formationId) {
  ensurePlaybook(team);
  const before = team.playbook.saved.length;
  team.playbook.saved = team.playbook.saved.filter((item) => item.id !== formationId);
  return team.playbook.saved.length < before;
}

export const TRAINING_FOCUSES = [
  { id: 'balanced', label: 'Equilibrato', description: 'Forma e crescita distribuite su tutta la rosa.' },
  { id: 'offense', label: 'Attacco', description: 'Preparazione e crescita extra per QB, RB, WR, TE e OL.' },
  { id: 'defense', label: 'Difesa', description: 'Preparazione e crescita extra per DL, LB, CB e S.' },
  { id: 'special', label: 'Speciali', description: 'Calci e punt più curati: piccolo bonus ai reparti speciali.' },
  { id: 'conditioning', label: 'Condizione', description: 'Atletismo e resistenza: condizione su, rischio infortuni giù.' },
  { id: 'recovery', label: 'Recupero', description: 'Settimana leggera: condizione e morale risalgono, crescita minima.' },
];
export const TRAINING_INTENSITIES = [
  { id: 'light', label: 'Leggera', description: 'Poco carico: recupera condizione, crescita lenta.' },
  { id: 'normal', label: 'Normale', description: 'Equilibrio tra crescita, forma e rischio.' },
  { id: 'intense', label: 'Intensa', description: 'Crescita e forma più rapide, ma condizione e infortuni peggiorano.' },
];

export const PERSONALITY_EFFECTS = {
  Leader: 'Alza il morale dei compagni quando è titolare; soffre se resta fuori.',
  Professionista: 'Cresce e si allena con costanza, morale stabile.',
  'Talento ribelle': 'Crescita alta se gioca, morale volatile se resta in panchina.',
  Freddo: 'Morale quasi insensibile a vittorie, sconfitte e panchina.',
  Emotivo: 'Morale a montagne russe: vola dopo le vittorie, crolla dopo le sconfitte.',
  Instancabile: 'Recupera condizione in fretta e si infortuna meno.',
  Fragile: 'Rischio infortuni più alto e recuperi più lenti.',
  'Uomo spogliatoio': 'Tiene unito il gruppo: morale di squadra più stabile.',
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = (value) => Math.round(value * 10) / 10;

export function isAvailable(player) {
  return !(Number(player?.injuredWeeks) > 0);
}

// Valore effettivo in campo: overall corretto da forma, morale e
// condizione. Gli infortunati non giocano: in formazione subentra la
// migliore riserva disponibile dello stesso ruolo.
export function effectiveOverall(player) {
  if (!player) return 0;
  const form = Number.isFinite(player.form) ? player.form : 65;
  const morale = Number.isFinite(player.morale) ? player.morale : 65;
  const condition = Number.isFinite(player.condition) ? player.condition : 85;
  return round1(player.overall
    + (form - 65) * 0.035
    + (morale - 65) * 0.03
    + (condition - 85) * 0.025);
}

function defaultTactics(team) {
  const byPersonality = {
    difensiva: { offense: 'control', defense: 'coverage', tempo: 'slow', fourthDown: 'conservative' },
    corsa: { offense: 'run', defense: 'runStop', tempo: 'slow', fourthDown: 'normal' },
    passaggio: { offense: 'pass', defense: 'balanced', tempo: 'fast', fourthDown: 'normal' },
    aggressiva: { offense: 'vertical', defense: 'blitz', tempo: 'fast', fourthDown: 'aggressive' },
    fisica: { offense: 'run', defense: 'runStop', tempo: 'normal', fourthDown: 'aggressive' },
    ricostruzione: { offense: 'balanced', defense: 'balanced', tempo: 'normal', fourthDown: 'conservative' },
    spendacciona: { offense: 'pass', defense: 'blitz', tempo: 'fast', fourthDown: 'aggressive' },
    verticale: { offense: 'vertical', defense: 'coverage', tempo: 'fast', fourthDown: 'normal' },
  };
  return { offense: 'balanced', defense: 'balanced', tempo: 'normal', fourthDown: 'normal', ...(byPersonality[team.personality] ?? {}) };
}

function staffName(random, used) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const name = `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)}`;
    if (!used.has(name)) { used.add(name); return name; }
  }
  return `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)}`;
}

function generateStaff(team, seed) {
  const random = createRandom(`${seed}-staff-${team.id}`);
  const used = new Set();
  const staff = {};
  for (const role of STAFF_ROLES) {
    staff[role.id] = {
      id: `${team.id}-${role.id}`,
      name: staffName(random, used),
      level: clamp(Math.round(3 + random.normal() * 0.9), 1, 5),
      age: random.int(34, 63),
    };
  }
  return staff;
}

export function sortedByRole(team, role, { availableOnly = false } = {}) {
  return [...(team.roster ?? [])]
    .filter((player) => player.role === role && (!availableOnly || isAvailable(player)))
    .sort((a, b) => effectiveOverall(b) - effectiveOverall(a) || b.overall - a.overall || a.name.localeCompare(b.name, 'it'));
}

// Formazione automatica: migliori disponibili per ruolo. Con
// onlyMissing conserva le scelte dell'utente e ripara solo slot
// vuoti, duplicati o giocatori non più in rosa.
export function autoDepthChart(team, { onlyMissing = false } = {}) {
  team.depthChart ??= {};
  const used = new Set();
  for (const [role, count] of STARTER_SLOTS) {
    const current = Array.isArray(team.depthChart[role]) ? team.depthChart[role] : [];
    const kept = onlyMissing
      ? current.filter((id) => {
        const player = team.roster.find((candidate) => candidate.id === id);
        return player?.role === role && !used.has(id);
      }).slice(0, count)
      : [];
    kept.forEach((id) => used.add(id));
    const fillers = sortedByRole(team, role, { availableOnly: true })
      .filter((player) => !used.has(player.id));
    const fallback = sortedByRole(team, role).filter((player) => !used.has(player.id));
    while (kept.length < count) {
      const next = fillers.shift() ?? fallback.shift();
      if (!next) break;
      kept.push(next.id);
      used.add(next.id);
    }
    team.depthChart[role] = kept;
  }
  return team.depthChart;
}

export function starterPlayers(team) {
  autoDepthChart(team, { onlyMissing: true });
  const byId = new Map(team.roster.map((player) => [player.id, player]));
  const starters = [];
  for (const [role] of STARTER_SLOTS) {
    for (const id of team.depthChart[role] ?? []) {
      const player = byId.get(id);
      if (player) starters.push(player);
    }
  }
  return starters;
}

export function starterIds(team) {
  return new Set(starterPlayers(team).map((player) => player.id));
}

// Titolari effettivi in campo: se un titolare è infortunato entra la
// migliore riserva disponibile (senza riscrivere la scelta salvata,
// così al rientro il titolare torna al suo posto).
export function fieldStarters(team) {
  const chosen = starterPlayers(team);
  const used = new Set();
  const result = [];
  for (const [role, count] of STARTER_SLOTS) {
    const slots = chosen.filter((player) => player.role === role);
    for (let i = 0; i < count; i++) {
      let player = slots[i];
      if (!player || !isAvailable(player) || used.has(player.id)) {
        player = sortedByRole(team, role, { availableOnly: true })
          .find((candidate) => !used.has(candidate.id))
          ?? sortedByRole(team, role).find((candidate) => !used.has(candidate.id));
      }
      if (player) { result.push(player); used.add(player.id); }
    }
  }
  return result;
}

export function setStarter(team, role, slotIndex, playerId) {
  autoDepthChart(team, { onlyMissing: true });
  const player = team.roster.find((candidate) => candidate.id === playerId);
  if (!player || player.role !== role) return false;
  const slots = team.depthChart[role] ?? [];
  if (slotIndex < 0 || slotIndex >= slots.length) return false;
  const previous = slots[slotIndex];
  const existingIndex = slots.indexOf(playerId);
  slots[slotIndex] = playerId;
  // Scambio pulito: chi era titolare prende il posto lasciato libero.
  if (existingIndex >= 0 && existingIndex !== slotIndex) slots[existingIndex] = previous;
  team.depthChart[role] = slots;
  return true;
}

function validOption(group, value, fallback) {
  return TACTIC_OPTIONS[group].some((option) => option.id === value) ? value : fallback;
}

export function ensureTeamManagement(team, seed = 'tank-bowl') {
  migrateTeamSecondaryRoles(team);
  team.tactics = {
    ...defaultTactics(team),
    ...(team.tactics ?? {}),
  };
  team.tactics.offense = validOption('offense', team.tactics.offense, 'balanced');
  team.tactics.defense = validOption('defense', team.tactics.defense, 'balanced');
  team.tactics.tempo = validOption('tempo', team.tactics.tempo, 'normal');
  team.tactics.fourthDown = validOption('fourthDown', team.tactics.fourthDown, 'normal');
  team.training = { focus: 'balanced', intensity: 'normal', ...(team.training ?? {}) };
  if (!TRAINING_FOCUSES.some((item) => item.id === team.training.focus)) team.training.focus = 'balanced';
  if (!TRAINING_INTENSITIES.some((item) => item.id === team.training.intensity)) team.training.intensity = 'normal';
  team.staff = { ...generateStaff(team, seed), ...(team.staff ?? {}) };
  for (const role of STAFF_ROLES) {
    const member = team.staff[role.id];
    member.level = clamp(Math.round(Number(member.level) || 3), 1, 5);
    member.name ||= 'Staff da nominare';
    member.age = clamp(Math.round(Number(member.age) || 45), 25, 75);
  }
  for (const player of team.roster ?? []) {
    player.condition = clamp(Math.round(Number.isFinite(player.condition) ? player.condition : 85), 0, 100);
    player.form = clamp(Math.round(Number.isFinite(player.form) ? player.form : 65), 0, 100);
    player.morale = clamp(Math.round(Number.isFinite(player.morale) ? player.morale : 65), 0, 100);
    player.injuredWeeks = Math.max(0, Math.round(Number(player.injuredWeeks) || 0));
    if (!player.injuredWeeks) delete player.injuryLabel;
  }
  autoDepthChart(team, { onlyMissing: true });
  ensurePlaybook(team);
  return team;
}

export function ensureManagement(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  migrateStateSecondaryRoles(state);
  for (const team of state.teams) ensureTeamManagement(team, state.seed ?? 'tank-bowl');
  state.management ??= {};
  state.management.version = 1;
  return state;
}

export function setTactic(team, group, value) {
  ensureTeamManagement(team);
  if (!TACTIC_OPTIONS[group]?.some((option) => option.id === value)) return false;
  team.tactics[group] = value;
  return true;
}

export function setTraining(team, patch) {
  ensureTeamManagement(team);
  if (patch.focus && TRAINING_FOCUSES.some((item) => item.id === patch.focus)) team.training.focus = patch.focus;
  if (patch.intensity && TRAINING_INTENSITIES.some((item) => item.id === patch.intensity)) team.training.intensity = patch.intensity;
  return team.training;
}

// Candidati staff della settimana: deterministici, cambiano a ogni
// giornata. Fase 4: stipendio secondo livello/ruolo, addebitato a
// rate settimanali in Finanze; un solo cambio a settimana.
export function staffCandidates(state, roleId) {
  const random = createRandom(`${state.seed}-candidati-${state.season}-${state.week}-${roleId}`);
  const used = new Set();
  return Array.from({ length: 3 }, (_, index) => ({
    id: `candidato-${state.season}-${state.week}-${roleId}-${index}`,
    name: staffName(random, used),
    level: clamp(Math.round(3 + random.normal() * 1.05), 1, 5),
    age: random.int(32, 64),
  }));
}

export function hireStaff(state, team, roleId, candidate) {
  ensureManagement(state);
  if (!STAFF_ROLES.some((role) => role.id === roleId) || !candidate?.name) return false;
  const key = `${state.season}-${state.phase}-${state.week}`;
  if (state.management.lastStaffChangeKey === key) return false;
  team.staff[roleId] = {
    id: candidate.id ?? `${team.id}-${roleId}-${key}`,
    name: candidate.name,
    level: clamp(Math.round(Number(candidate.level) || 3), 1, 5),
    age: clamp(Math.round(Number(candidate.age) || 45), 25, 75),
  };
  state.management.lastStaffChangeKey = key;
  return true;
}

export function teamMorale(team) {
  const players = team.roster ?? [];
  if (!players.length) return 0;
  return Math.round(players.reduce((sum, player) => sum + (player.morale ?? 65), 0) / players.length);
}

export function teamCondition(team) {
  const players = fieldStarters(team);
  if (!players.length) return 0;
  return Math.round(players.reduce((sum, player) => sum + (player.condition ?? 85), 0) / players.length);
}

export function injuredPlayers(team) {
  return [...(team.roster ?? [])]
    .filter((player) => player.injuredWeeks > 0)
    .sort((a, b) => b.injuredWeeks - a.injuredWeeks || b.overall - a.overall);
}

// Stima potenziale secondo lo scout: livello alto = forchetta stretta.
export function potentialEstimate(team, player) {
  const scout = team.staff?.scout?.level ?? 3;
  const width = Math.max(0, 5 - scout);
  return {
    min: clamp(player.potential - width, player.overall, 99),
    max: clamp(player.potential + width, player.overall, 99),
    exact: width === 0,
  };
}

const INJURY_LABELS = {
  QB: ['spalla contusa', 'costole incrinate', 'caviglia slogata'],
  RB: ['ginocchio contuso', 'stiramento al bicipite femorale', 'caviglia slogata'],
  WR: ['stiramento muscolare', 'spalla contusa', 'dito fratturato'],
  TE: ['spalla contusa', 'ginocchio contuso', 'costole incrinate'],
  OL: ['ginocchio contuso', 'schiena bloccata', 'caviglia slogata'],
  DL: ['spalla contusa', 'ginocchio contuso', 'stiramento muscolare'],
  LB: ['spalla contusa', 'stiramento muscolare', 'costole incrinate'],
  CB: ['stiramento al bicipite femorale', 'caviglia slogata', 'spalla contusa'],
  S: ['spalla contusa', 'stiramento al bicipite femorale', 'costole incrinate'],
  K: ['stiramento alla gamba', 'anca contusa'],
  P: ['stiramento alla gamba', 'anca contusa'],
  LS: ['schiena bloccata', 'spalla contusa'],
};

function injuryRisk(team, player) {
  const doctor = team.staff?.doctor?.level ?? 3;
  let risk = 0.0135 + Math.max(0, player.age - 29) * 0.0016;
  risk += (3 - doctor) * 0.0018;
  if (team.training?.intensity === 'intense') risk += 0.006;
  if (team.training?.intensity === 'light' || team.training?.focus === 'recovery') risk -= 0.004;
  if (team.training?.focus === 'conditioning') risk -= 0.003;
  if (player.personality === 'Fragile') risk += 0.010;
  if (player.personality === 'Instancabile') risk -= 0.006;
  risk += Math.max(0, 70 - (player.condition ?? 85)) * 0.00035;
  return clamp(risk, 0.003, 0.055);
}

// Infortuni generati a fine partita con RNG ausiliario: non toccano
// punteggio e cronaca, ma restano deterministici col seed.
export function generateMatchInjuries(teams, random) {
  const injuries = [];
  for (const team of teams) {
    ensureTeamManagement(team);
    const exposed = fieldStarters(team).filter(isAvailable);
    for (const player of exposed) {
      if (!random.chance(injuryRisk(team, player))) continue;
      const doctor = team.staff.doctor.level;
      let weeks = random.chance(0.55) ? 1 : random.chance(0.62) ? random.int(2, 3) : random.int(4, 7);
      if (doctor >= 4 && weeks > 1 && random.chance(0.35)) weeks -= 1;
      if (doctor <= 2 && random.chance(0.18)) weeks += 1;
      if (player.personality === 'Fragile' && random.chance(0.3)) weeks += 1;
      const labels = INJURY_LABELS[player.role] ?? ['contusione'];
      injuries.push({
        teamId: team.id,
        playerId: player.id,
        name: player.name,
        role: player.role,
        weeks: clamp(weeks, 1, 8),
        label: random.pick(labels),
      });
    }
  }
  return injuries;
}

function moraleDelta(player, { won, starter, margin }) {
  let delta = won ? 3 : -3;
  if (Math.abs(margin) >= 17) delta += won ? 1 : -1;
  if (!starter) delta -= player.overall >= 82 ? 3 : 1;
  switch (player.personality) {
    case 'Emotivo': delta *= 1.7; break;
    case 'Freddo': delta *= 0.35; break;
    case 'Leader': delta += starter ? (won ? 1 : -0.5) : -2; break;
    case 'Talento ribelle': delta += starter ? 1 : -3; break;
    case 'Professionista': delta = delta * 0.7 + (starter ? 0.5 : 0); break;
    case 'Uomo spogliatoio': delta *= 0.8; break;
    default: break;
  }
  return delta;
}

// Conseguenze immediate di una partita registrata: infortuni nuovi,
// morale/forma/condizione. Chiamata una sola volta da
// recordFixtureResult, quindi niente doppi conteggi.
export function applyMatchConsequences(state, fixture, result) {
  ensureManagement(state);
  const key = `${fixture.season}-${fixture.stage}-${fixture.round}`;
  const summaries = [];
  for (const teamId of [fixture.homeId, fixture.awayId]) {
    const team = state.teams.find((candidate) => candidate.id === teamId);
    if (!team) continue;
    const won = fixture.winnerId === teamId;
    const margin = Math.abs((result.score?.[0] ?? 0) - (result.score?.[1] ?? 0));
    const starters = new Set(fieldStarters(team).map((player) => player.id));
    const headCoach = team.staff.headCoach.level;
    const leaders = team.roster.filter((player) => starters.has(player.id)
      && ['Leader', 'Uomo spogliatoio'].includes(player.personality)).length;
    for (const player of team.roster) {
      const starter = starters.has(player.id);
      let delta = moraleDelta(player, { won, starter, margin });
      delta += (headCoach - 3) * 0.35 + Math.min(1.2, leaders * 0.18) * (won ? 1 : 0.4);
      // Il morale tende lentamente verso 65: niente spirali infinite.
      delta += (65 - player.morale) * 0.035;
      player.morale = clamp(Math.round(player.morale + delta), 5, 99);
      player.moraleReason = won
        ? (starter ? 'Vittoria da titolare' : 'Vittoria, ma dalla panchina')
        : (starter ? 'Sconfitta da titolare' : 'Sconfitta e panchina');
      if (starter) {
        player.form = clamp(Math.round(player.form + (won ? 2 : -1) + (65 - player.form) * 0.05), 5, 99);
        const fatigue = team.training.intensity === 'intense' ? 13 : team.training.intensity === 'light' ? 7 : 10;
        player.condition = clamp(player.condition - fatigue + (player.personality === 'Instancabile' ? 3 : 0), 0, 100);
      } else {
        player.form = clamp(Math.round(player.form + (60 - player.form) * 0.04), 5, 99);
        player.condition = clamp(player.condition + 4, 0, 100);
      }
    }
    summaries.push({ teamId, won });
  }
  for (const injury of result.injuries ?? []) {
    const team = state.teams.find((candidate) => candidate.id === injury.teamId);
    const player = team?.roster.find((candidate) => candidate.id === injury.playerId);
    if (!player) continue;
    player.injuredWeeks = Math.max(player.injuredWeeks ?? 0, injury.weeks);
    player.injuryLabel = injury.label;
    player.injurySetKey = key;
    player.condition = clamp((player.condition ?? 85) - 12, 0, 100);
    player.morale = clamp(player.morale - 4, 5, 99);
    player.moraleReason = `Infortunio: ${injury.label}`;
  }
  return summaries;
}

const FOCUS_ROLES = {
  offense: ['QB', 'RB', 'WR', 'TE', 'OL'],
  defense: ['DL', 'LB', 'CB', 'S'],
  special: ['K', 'P', 'LS'],
  conditioning: [],
  recovery: [],
  balanced: [],
};

function cpuWeeklyChoices(state, team) {
  if (team.isUser) return;
  const random = createRandom(`${state.seed}-cpu-gestione-${state.season}-${state.week}-${team.id}`);
  const injured = injuredPlayers(team).length;
  if (injured >= 4) team.training = { focus: 'recovery', intensity: 'light' };
  else if (random.chance(0.22)) {
    team.training = {
      focus: random.pick(['balanced', 'offense', 'defense', 'conditioning']),
      intensity: random.pick(['light', 'normal', 'normal', 'intense']),
    };
  }
  // Le CPU rimettono in campo i migliori disponibili ogni settimana.
  autoDepthChart(team);
}

// Aggiornamento settimanale a turno completato: recupero infortuni
// preesistenti, allenamento (forma/condizione/crescita), morale.
// Idempotente per chiave turno: Continua ripetuto non raddoppia.
export function applyWeeklyManagement(state, key) {
  ensureManagement(state);
  if (state.management.lastWeeklyKey === key) return null;
  state.management.lastWeeklyKey = key;
  const report = { key, user: null, recoveries: [], growth: [] };
  for (const team of state.teams) {
    cpuWeeklyChoices(state, team);
    const random = createRandom(`${state.seed}-settimana-${key}-${team.id}`);
    const { focus, intensity } = team.training;
    const starters = starterIds(team);
    const doctor = team.staff.doctor.level;
    const scout = team.staff.scout.level;
    const headCoach = team.staff.headCoach.level;
    let recovered = 0;
    let grown = 0;
    for (const player of team.roster) {
      // Recupero: gli infortuni di questo turno iniziano a contare
      // dal prossimo, cosi "1 settimana" = salta la prossima partita.
      if (player.injuredWeeks > 0 && player.injurySetKey !== key) {
        player.injuredWeeks -= 1;
        if (doctor >= 4 && player.injuredWeeks > 0 && random.chance(0.16)) player.injuredWeeks -= 1;
        if (player.personality === 'Fragile' && player.injuredWeeks > 0 && random.chance(0.12)) player.injuredWeeks += 1;
        if (player.injuredWeeks <= 0) {
          player.injuredWeeks = 0;
          delete player.injuryLabel;
          delete player.injurySetKey;
          recovered++;
          if (team.isUser) report.recoveries.push(player.name);
          player.morale = clamp(player.morale + 3, 5, 99);
          player.moraleReason = 'Rientrato dall’infortunio';
        }
      }
      const focusRoles = FOCUS_ROLES[focus] ?? [];
      const inFocus = focus === 'balanced' || focusRoles.includes(player.role);
      const intensityFactor = intensity === 'intense' ? 1.45 : intensity === 'light' ? 0.55 : 1;
      let conditionDelta = focus === 'recovery' ? 10 : focus === 'conditioning' ? 6 : 2;
      conditionDelta -= intensity === 'intense' ? 7 : intensity === 'light' ? -3 : 0;
      if (player.personality === 'Instancabile') conditionDelta += 3;
      player.condition = clamp(Math.round(player.condition + conditionDelta + (82 - player.condition) * 0.08), 0, 100);
      const formTarget = 62 + (inFocus ? 7 : 0) + (intensity === 'intense' ? 3 : 0)
        + (focus === 'recovery' ? -2 : 0);
      player.form = clamp(Math.round(player.form + (formTarget - player.form) * 0.16 * intensityFactor), 5, 99);
      // Crescita verso il potenziale: giovani, focus giusto, staff e
      // personalita contano. Mai oltre il potenziale, mai in infermeria.
      if (isAvailable(player) && player.overall < player.potential) {
        let chance = 0.018 * intensityFactor;
        if (inFocus) chance += 0.02;
        if (player.age <= 25) chance += 0.025;
        else if (player.age >= 31) chance *= 0.35;
        chance += (scout - 3) * 0.006;
        const coordinator = ['QB', 'RB', 'WR', 'TE', 'OL'].includes(player.role)
          ? team.staff.offensiveCoordinator.level
          : ['DL', 'LB', 'CB', 'S'].includes(player.role)
            ? team.staff.defensiveCoordinator.level : 3;
        chance += (coordinator - 3) * 0.007;
        if (player.personality === 'Professionista') chance += 0.012;
        if (player.personality === 'Talento ribelle') chance += starters.has(player.id) ? 0.014 : -0.008;
        if (focus === 'recovery') chance *= 0.3;
        if (random.chance(clamp(chance, 0.002, 0.14))) {
          player.overall += 1;
          grown++;
          if (team.isUser) report.growth.push(player.name);
        }
      }
      // Morale settimanale: panchina lunga e spogliatoio.
      let moraleDeltaWeek = (headCoach - 3) * 0.4 + (65 - player.morale) * 0.03;
      if (!starters.has(player.id) && player.overall >= 84 && isAvailable(player)) moraleDeltaWeek -= 1.4;
      if (focus === 'recovery') moraleDeltaWeek += 0.8;
      player.morale = clamp(Math.round(player.morale + moraleDeltaWeek), 5, 99);
    }
    if (team.isUser) {
      report.user = {
        focus, intensity, recovered, grown,
        morale: teamMorale(team),
        condition: teamCondition(team),
        injured: injuredPlayers(team).length,
      };
    }
  }
  state.management.lastWeeklyReport = report;
  return report;
}

export function managementSummary(team) {
  ensureTeamManagement(team);
  const starters = fieldStarters(team);
  return {
    morale: teamMorale(team),
    condition: teamCondition(team),
    injured: injuredPlayers(team),
    unhappy: [...team.roster].filter((player) => player.morale < 45)
      .sort((a, b) => a.morale - b.morale),
    leaders: starters.filter((player) => ['Leader', 'Uomo spogliatoio'].includes(player.personality)),
    starterRating: starters.length
      ? round1(starters.reduce((sum, player) => sum + effectiveOverall(player), 0) / starters.length)
      : 0,
  };
}
