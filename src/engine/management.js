// Gestione base (fase 3): formazione, tattiche, allenamento, staff,
// morale, personalita, condizione e infortuni. Nessuna grafica: la UI
// modifica questi dati, il motore partita li legge tramite i rating
// effettivi e le scelte tattiche.
import { createRandom } from '../utils/random.js';
import { FIRST_NAMES, LAST_NAMES } from '../data/names.js';
import { migrateStateSecondaryRoles, migrateTeamSecondaryRoles } from './roles.js';
import { addDays, diffDays, formatDateShort } from './calendar.js';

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

// Focus legacy di sintesi settimanale: resta solo per compatibilità
// con vecchi salvataggi e rapporti. Le scelte vere in pagina sono
// quelle per reparto qui sotto: ogni colonna ha solo argomenti sensati
// per quel reparto (niente "Difesa" nella colonna Attacco).
// La practice squad si allena con la squadra ma a ritmo ridotto:
// crescita, forma, condizione, morale e rischio infortunio in
// allenamento valgono circa metà rispetto alla rosa.
export const PRACTICE_TRAINING_FACTOR = 0.5;

export const TRAINING_FOCUSES = [
  { id: 'balanced', label: 'Equilibrato', description: 'Forma e crescita distribuite su tutta la rosa.' },
  { id: 'offense', label: 'Attacco', description: 'Preparazione e crescita extra per QB, RB, WR, TE e OL.' },
  { id: 'defense', label: 'Difesa', description: 'Preparazione e crescita extra per DL, LB, CB e S.' },
  { id: 'special', label: 'Speciali', description: 'Calci e punt più curati: piccolo bonus ai reparti speciali.' },
  { id: 'conditioning', label: 'Condizione', description: 'Atletismo e resistenza: condizione su, rischio infortuni giù.' },
  { id: 'recovery', label: 'Recupero', description: 'Settimana leggera: condizione e morale risalgono, crescita minima.' },
];

// Argomenti di allenamento per reparto. `roles` dice chi ne trae
// forma/crescita (peso 0-1), `ratings` il piccolo effetto in partita
// accumulato dalle sedute della settimana, `risk` il moltiplicatore
// del rischio infortunio in allenamento (contatto = un po' più alto).
// Ogni scelta ha un vantaggio e un costo di opportunità: ripetere
// sempre lo stesso argomento rende meno (rendimenti decrescenti).
export const TRAINING_UNIT_FOCUSES = {
  offense: [
    { id: 'passing', label: 'Passaggio', description: 'QB, WR e TE: più efficacia nel passaggio.', roles: { QB: 1, WR: 1, TE: 0.8, OL: 0.35, RB: 0.3 }, ratings: { passOffense: 1, runOffense: -0.12 }, risk: 0.96 },
    { id: 'rushing', label: 'Corsa', description: 'RB, OL e TE: più efficacia nella corsa.', roles: { RB: 1, OL: 1, TE: 0.7, QB: 0.25, WR: 0.2 }, ratings: { runOffense: 1, passOffense: -0.12 }, risk: 1.08 },
    { id: 'protection', label: 'Protezione QB', description: 'OL e QB: tasca più pulita, meno sack subiti.', roles: { OL: 1, QB: 0.8, TE: 0.55, RB: 0.45, WR: 0.15 }, ratings: { passOffense: 0.8, runOffense: 0.2 }, risk: 0.94 },
    { id: 'redZone', label: 'Red zone', description: 'QB, RB, WR e TE vicino alla end zone avversaria.', roles: { QB: 0.85, RB: 0.85, WR: 0.85, TE: 0.85, OL: 0.5 }, ratings: { passOffense: 0.45, runOffense: 0.45 }, risk: 1 },
  ],
  defense: [
    { id: 'coverage', label: 'Copertura', description: 'CB, S e LB: più efficacia contro il passaggio.', roles: { CB: 1, S: 1, LB: 0.65, DL: 0.2 }, ratings: { passDefense: 1, runDefense: -0.12 }, risk: 0.96 },
    { id: 'runDefense', label: 'Anti-corsa', description: 'DL, LB e S: più efficacia contro la corsa.', roles: { DL: 1, LB: 1, S: 0.7, CB: 0.3 }, ratings: { runDefense: 1, passDefense: -0.12 }, risk: 1.08 },
    { id: 'blitz', label: 'Blitz', description: 'DL e LB: pressione sul QB avversario.', roles: { DL: 1, LB: 0.9, S: 0.45, CB: 0.35 }, ratings: { passDefense: 0.65, runDefense: 0.3 }, risk: 1.05 },
    { id: 'tackling', label: 'Placcaggi', description: 'LB, S, CB e DL: placcaggi più sicuri, meno yard dopo il contatto.', roles: { LB: 1, S: 0.9, CB: 0.8, DL: 0.7 }, ratings: { runDefense: 0.65, passDefense: 0.3 }, risk: 1.12 },
  ],
  special: [
    { id: 'kicking', label: 'Calci', description: 'K e LS: field goal ed extra point più precisi.', roles: { K: 1, LS: 0.8, P: 0.25 }, ratings: { kicking: 1 }, risk: 0.7 },
    { id: 'punting', label: 'Punt', description: 'P e LS: punt più lunghi e posizione di campo migliore.', roles: { P: 1, LS: 0.8, K: 0.25 }, ratings: { kicking: 0.55 }, risk: 0.7 },
    { id: 'returns', label: 'Ritorni', description: 'Ritorni e copertura dei calci: campo guadagnato sugli special team.', roles: { K: 0.55, P: 0.55, LS: 0.8 }, ratings: { kicking: 0.35 }, risk: 1.1 },
  ],
};

// Migrazione dai vecchi focus generici agli argomenti per reparto:
// si conserva l'intento (es. colonna Attacco con "Difesa" diventa
// Protezione QB, colonna Difesa con "Attacco" diventa Blitz).
const LEGACY_UNIT_FOCUS = {
  offense: { balanced: 'passing', offense: 'passing', defense: 'protection', special: 'redZone', conditioning: 'rushing', recovery: 'protection' },
  defense: { balanced: 'coverage', defense: 'coverage', offense: 'blitz', special: 'tackling', conditioning: 'tackling', recovery: 'coverage' },
  special: { balanced: 'kicking', special: 'kicking', offense: 'returns', defense: 'punting', conditioning: 'returns', recovery: 'kicking' },
};

export function trainingFocusOptions(unitId) {
  return TRAINING_UNIT_FOCUSES[unitId] ?? [];
}

export function isTrainingFocus(unitId, focusId) {
  return trainingFocusOptions(unitId).some((item) => item.id === focusId);
}

export function normalizeTrainingFocus(unitId, focusId) {
  if (isTrainingFocus(unitId, focusId)) return focusId;
  return LEGACY_UNIT_FOCUS[unitId]?.[focusId]
    ?? trainingFocusOptions(unitId)[0]?.id
    ?? 'passing';
}

export function trainingFocusLabel(unitId, focusId) {
  const normalized = normalizeTrainingFocus(unitId, focusId);
  return trainingFocusOptions(unitId).find((item) => item.id === normalized)?.label ?? normalized;
}

export function trainingFocusDescription(unitId, focusId) {
  const normalized = normalizeTrainingFocus(unitId, focusId);
  return trainingFocusOptions(unitId).find((item) => item.id === normalized)?.description ?? '';
}

function trainingFocusDefinition(unitId, focusId) {
  const normalized = normalizeTrainingFocus(unitId, focusId);
  return trainingFocusOptions(unitId).find((item) => item.id === normalized);
}

export function defaultTrainingUnits(legacyFocus = 'balanced', intensity = 'normal') {
  const safeIntensity = TRAINING_INTENSITIES.some((item) => item.id === intensity) ? intensity : 'normal';
  return Object.fromEntries(Object.keys(TRAINING_UNIT_FOCUSES).map((unitId) => [unitId, {
    focus: normalizeTrainingFocus(unitId, legacyFocus),
    intensity: safeIntensity,
  }]));
}

export function normalizeTrainingUnits(units, legacyFocus = 'balanced', intensity = 'normal') {
  const defaults = defaultTrainingUnits(legacyFocus, intensity);
  return Object.fromEntries(Object.keys(TRAINING_UNIT_FOCUSES).map((unitId) => {
    const unit = units?.[unitId] ?? {};
    return [unitId, {
      focus: normalizeTrainingFocus(unitId, unit.focus ?? defaults[unitId].focus),
      intensity: TRAINING_INTENSITIES.some((item) => item.id === unit.intensity)
        ? unit.intensity : defaults[unitId].intensity,
    }];
  }));
}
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

export function injuryDaysLeft(player) {
  const days = Math.max(0, Math.round(Number(player?.injuryDays) || 0));
  if (days > 0) return days;
  // Vecchi salvataggi/test: settimane senza giorni convertite.
  return Math.max(0, Math.round(Number(player?.injuredWeeks) || 0) * 7);
}

export function syncInjuryFields(player) {
  player.injuryDays = Number.isFinite(player.injuryDays)
    ? Math.max(0, Math.round(player.injuryDays)) : injuryDaysLeft(player);
  player.injuredWeeks = player.injuryDays > 0 ? Math.ceil(player.injuryDays / 7) : 0;
  if (!player.injuryDays) {
    delete player.injuryLabel;
    delete player.injuryReturnDate;
    delete player.injurySetKey;
  }
  return player;
}

export function injuryLabel(player) {
  const days = injuryDaysLeft(player);
  if (!days) return 'Disponibile';
  const when = player.injuryReturnDate ? ` · rientro ${formatDateShort(player.injuryReturnDate)}` : '';
  return `fuori ${days} ${days === 1 ? 'giorno' : 'giorni'}${when}`;
}

export function isAvailable(player) {
  return injuryDaysLeft(player) <= 0;
}

// Valore effettivo in campo: overall corretto da forma, morale e
// condizione. Gli infortunati non giocano: in formazione subentra la
// migliore riserva disponibile dello stesso ruolo.
// Scala forma (2026-12-21): 65 neutro, 75 buona, 80+ ottima,
// 85 eccezionale. Il coefficiente scende da 0,035 a 0,025 perche la
// scala si allarga: 4 punti forma = 0,1 overall (55=-0,25, 75=+0,25,
// 85=+0,50), cosi il vantaggio medio non si gonfia.
export function effectiveOverall(player) {
  if (!player) return 0;
  const form = Number.isFinite(player.form) ? player.form : 65;
  const morale = Number.isFinite(player.morale) ? player.morale : 65;
  const condition = Number.isFinite(player.condition) ? player.condition : 85;
  return round1(player.overall
    + (form - 65) * 0.025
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
  const byId = new Map((team.roster ?? []).map((player) => [player.id, player]));
  for (const [role, count] of STARTER_SLOTS) {
    const current = Array.isArray(team.depthChart[role]) ? team.depthChart[role] : [];
    const kept = onlyMissing
      ? current.filter((id) => {
        const player = byId.get(id);
        return player?.role === role && !used.has(id);
      }).slice(0, count)
      : [];
    kept.forEach((id) => used.add(id));
    if (kept.length >= count) { team.depthChart[role] = kept; continue; }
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

// Turnover automatico: manda a riposo i titolari che scenderebbero
// in campo, sostituendoli con la migliore riserva disponibile dello
// stesso ruolo. Serve prima dei playoff (o a qualificazione
// bloccata) per evitare infortuni e arrivare piu freschi: chi non
// ha una riserva disponibile resta titolare. Se le riserve non
// bastano per tutti gli slot di un ruolo (es. 5 OL con 4 riserve),
// riposa prima chi vale di piu in campo. Formazione automatica
// rimette i migliori disponibili.
export function turnoverDepthChart(team) {
  team.depthChart ??= {};
  const field = fieldStarters(team);
  const fieldIds = new Set(field.map((player) => player.id));
  const rested = [];
  const kept = [];
  const replacements = [];
  for (const [role] of STARTER_SLOTS) {
    const starters = field.filter((player) => player.role === role);
    const reserves = sortedByRole(team, role, { availableOnly: true })
      .filter((player) => !fieldIds.has(player.id));
    const next = [...starters];
    const order = starters
      .map((player, slot) => ({ player, slot }))
      .sort((a, b) => effectiveOverall(b.player) - effectiveOverall(a.player)
        || (a.player.condition ?? 85) - (b.player.condition ?? 85)
        || a.slot - b.slot);
    for (const { player, slot } of order) {
      const reserve = isAvailable(player) ? reserves.shift() : null;
      if (reserve) {
        next[slot] = reserve;
        rested.push(player);
        replacements.push(reserve);
      } else {
        kept.push(player);
      }
    }
    team.depthChart[role] = next.map((player) => player.id);
  }
  return { rested, kept, replacements };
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
  // Migrazione: piani e sintesi con vecchi focus generici vengono
  // riportati agli argomenti sensati di ogni reparto.
  normalizeTrainingPlan(team);
  team.staff = STAFF_ROLES.every((role) => team.staff?.[role.id]) ? team.staff : { ...generateStaff(team, seed), ...(team.staff ?? {}) };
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
    if (!player.injuryDays && player.injuredWeeks > 0) {
      player.injuryDays = player.injuredWeeks * 7;
    }
    syncInjuryFields(player);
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
  if (patch.focus && TRAINING_FOCUSES.some((item) => item.id === patch.focus)) {
    team.training.focus = patch.focus;
    team.training.units = defaultTrainingUnits(patch.focus, team.training.intensity);
  }
  if (patch.intensity && TRAINING_INTENSITIES.some((item) => item.id === patch.intensity)) {
    team.training.intensity = patch.intensity;
    for (const unit of Object.values(team.training.units)) unit.intensity = patch.intensity;
  }
  if (patch.units) {
    team.training.units = normalizeTrainingUnits(
      { ...team.training.units, ...patch.units }, team.training.focus, team.training.intensity);
  }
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
    .filter((player) => injuryDaysLeft(player) > 0)
    .sort((a, b) => injuryDaysLeft(b) - injuryDaysLeft(a) || b.overall - a.overall);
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
      // Giorni di recupero (livello 2): molti rientri a cavallo della
      // partita successiva, così domenica/lunedì fa la differenza.
      let days = random.chance(0.52) ? random.int(4, 8)
        : random.chance(0.62) ? random.int(9, 18) : random.int(22, 45);
      if (doctor >= 4 && days > 4 && random.chance(0.4)) days -= random.int(1, 3);
      if (doctor <= 2 && random.chance(0.2)) days += random.int(1, 4);
      if (player.personality === 'Fragile' && random.chance(0.3)) days += random.int(2, 6);
      if (player.personality === 'Instancabile' && days > 3 && random.chance(0.3)) days -= 2;
      const labels = INJURY_LABELS[player.role] ?? ['contusione'];
      injuries.push({
        teamId: team.id,
        playerId: player.id,
        name: player.name,
        role: player.role,
        days: clamp(days, 2, 56),
        weeks: Math.ceil(clamp(days, 2, 56) / 7),
        label: random.pick(labels),
      });
    }
  }
  return injuries;
}

function moraleDelta(player, { won, tied = false, starter, margin }) {
  let delta = tied ? 0 : won ? 3 : -3;
  if (!tied && Math.abs(margin) >= 17) delta += won ? 1 : -1;
  if (!starter) delta -= player.overall >= 82 ? 3 : 1;
  switch (player.personality) {
    case 'Emotivo': delta *= 1.7; break;
    case 'Freddo': delta *= 0.35; break;
    case 'Leader': delta += starter ? (tied ? 0.25 : won ? 1 : -0.5) : -2; break;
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
    const tied = !fixture.winnerId;
    const won = fixture.winnerId === teamId;
    const margin = Math.abs((result.score?.[0] ?? 0) - (result.score?.[1] ?? 0));
    const starters = new Set(fieldStarters(team).map((player) => player.id));
    const headCoach = team.staff.headCoach.level;
    const leaders = team.roster.filter((player) => starters.has(player.id)
      && ['Leader', 'Uomo spogliatoio'].includes(player.personality)).length;
    for (const player of team.roster) {
      const starter = starters.has(player.id);
      let delta = moraleDelta(player, { won, tied, starter, margin });
      delta += (headCoach - 3) * 0.35 + Math.min(1.2, leaders * 0.18) * (tied ? 0.7 : won ? 1 : 0.4);
      // Il morale tende lentamente verso 65: niente spirali infinite.
      delta += (65 - player.morale) * 0.035;
      player.morale = clamp(Math.round(player.morale + delta), 5, 99);
      player.moraleReason = tied
        ? (starter ? 'Pareggio da titolare' : 'Pareggio, ma dalla panchina')
        : won
          ? (starter ? 'Vittoria da titolare' : 'Vittoria, ma dalla panchina')
          : (starter ? 'Sconfitta da titolare' : 'Sconfitta e panchina');
      if (starter) {
        // Vittoria +3, sconfitta -2, con regressione verso il
        // neutro 65: vincere spinge sopra 80 solo insieme ad
        // allenamento intenso mirato, perdere fa scendere.
        player.form = clamp(Math.round(player.form + (tied ? 0 : won ? 3 : -2) + (65 - player.form) * 0.05), 5, 99);
        const fatigue = team.training.intensity === 'intense' ? 13 : team.training.intensity === 'light' ? 7 : 10;
        player.condition = clamp(player.condition - fatigue + (player.personality === 'Instancabile' ? 3 : 0), 0, 100);
      } else {
        // Panchina: la forma scende verso 48 (l'allenamento la
        // sostiene in parte: equilibrio tipico 57-65 secondo peso).
        player.form = clamp(Math.round(player.form + (48 - player.form) * 0.08), 5, 99);
        player.condition = clamp(player.condition + 4, 0, 100);
      }
    }
    summaries.push({ teamId, won, tied });
  }
  for (const injury of result.injuries ?? []) {
    const team = state.teams.find((candidate) => candidate.id === injury.teamId);
    const player = team?.roster.find((candidate) => candidate.id === injury.playerId);
    if (!player) continue;
    const days = Math.max(injuryDaysLeft(player), injury.days ?? (injury.weeks ?? 1) * 7);
    player.injuryDays = days;
    player.injuryLabel = injury.label;
    player.injurySetKey = key;
    if (fixture.date) player.injuryReturnDate = addDays(fixture.date, days);
    syncInjuryFields(player);
    player.condition = clamp((player.condition ?? 85) - 12, 0, 100);
    player.morale = clamp(player.morale - 4, 5, 99);
    player.moraleReason = `Infortunio: ${injury.label}`;
  }
  return summaries;
}


function cpuWeeklyChoices(state, team) {
  if (team.isUser) return;
  const random = createRandom(`${state.seed}-cpu-gestione-${state.season}-${state.week}-${team.id}`);
  const injured = injuredPlayers(team).length;
  if (injured >= 4) setTraining(team, { focus: 'recovery', intensity: 'light' });
  else if (random.chance(0.22)) {
    setTraining(team, {
      focus: random.pick(['balanced', 'offense', 'defense', 'conditioning']),
      intensity: random.pick(['light', 'normal', 'normal', 'intense']),
    });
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
    const weeklyPlayers = [
      ...team.roster.map((player) => ({ player, practice: false })),
      ...(team.practiceSquad ?? []).map((player) => ({ player, practice: true })),
    ];
    for (const { player, practice } of weeklyPlayers) {
      const trainingFactor = practice ? PRACTICE_TRAINING_FACTOR : 1;
      // Recupero: gli infortuni di questo turno iniziano a contare
      // dal prossimo, così "1 settimana" = salta la prossima partita.
      if (injuryDaysLeft(player) > 0 && player.injurySetKey !== key) {
        player.injuryDays = injuryDaysLeft(player) - 7;
        if (doctor >= 4 && player.injuryDays > 0 && random.chance(0.16)) player.injuryDays -= 2;
        if (player.personality === 'Fragile' && player.injuryDays > 0 && random.chance(0.12)) player.injuryDays += 2;
        syncInjuryFields(player);
        if (player.injuryDays <= 0) {
          recovered++;
          if (team.isUser) report.recoveries.push(player.name);
          player.morale = clamp(player.morale + 3, 5, 99);
          player.moraleReason = 'Rientrato dall’infortunio';
        }
      }
      const unitId = unitOfRole(player.role);
      const unitChoice = normalizeTrainingUnits(team.training.units, focus, intensity)[unitId];
      const focusWeight = trainingFocusDefinition(unitId, unitChoice.focus)?.roles[player.role] ?? 0.25;
      const intensityFactor = intensity === 'intense' ? 1.45 : intensity === 'light' ? 0.55 : 1;
      let conditionDelta = focus === 'recovery' ? 10 : focus === 'conditioning' ? 6 : 2;
      conditionDelta -= intensity === 'intense' ? 7 : intensity === 'light' ? -3 : 0;
      if (player.personality === 'Instancabile') conditionDelta += 3;
      player.condition = clamp(Math.round(player.condition
        + (conditionDelta + (82 - player.condition) * 0.08) * trainingFactor), 0, 100);
      // Stessa scala delle sedute giornaliere (vedi applyTrainingDay):
      // centrale normale 72, centrale intensa 84, secondario 63/75.
      const formTarget = 60 + focusWeight * 12 + (intensity === 'intense' ? 12 : 0)
        + (focus === 'recovery' ? -4 : 0);
      player.form = clamp(Math.round(player.form
        + (formTarget - player.form) * 0.16 * intensityFactor * trainingFactor), 5, 99);
      // Crescita verso il potenziale: giovani, focus giusto, staff e
      // personalita contano. Mai oltre il potenziale, mai in infermeria.
      if (isAvailable(player) && player.overall < player.potential) {
        let chance = 0.018 * intensityFactor;
        chance += focusWeight * 0.02;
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
        chance *= trainingFactor;
        if (random.chance(clamp(chance, 0.002 * trainingFactor, 0.14))) {
          player.overall += 1;
          grown++;
          if (team.isUser) report.growth.push(player.name);
        }
      }
      // Morale settimanale: panchina lunga e spogliatoio.
      let moraleDeltaWeek = (headCoach - 3) * 0.4 + (65 - player.morale) * 0.03;
      if (!practice && !starters.has(player.id) && player.overall >= 84 && isAvailable(player)) moraleDeltaWeek -= 1.4;
      if (focus === 'recovery') moraleDeltaWeek += 0.8;
      player.morale = clamp(Math.round(player.morale + moraleDeltaWeek * trainingFactor), 5, 99);
    }
    if (team.isUser) {
      report.user = {
        focus: trainingSummaryLabel(team), intensity, recovered, grown,
        morale: teamMorale(team),
        condition: teamCondition(team),
        injured: injuredPlayers(team).length,
      };
    }
  }
  state.management.lastWeeklyReport = report;
  return report;
}

// ---------- Allenamento giornaliero per reparto (Bozza C) ----------
// Lo staff prepara il piano della settimana di gara (dal giorno dopo
// una partita alla successiva); l'utente lo rivede il giorno dopo la
// gara e può correggere i singoli giorni/reparti. Se non interviene
// vale il piano dello staff: nessun click obbligatorio.
export const SESSION_TYPES = [
  { id: 'rest', label: 'Riposo' },
  { id: 'recovery', label: 'Recupero' },
  { id: 'training', label: 'Seduta' },
  { id: 'walkthrough', label: 'Rifinitura' },
];
export const TRAINING_UNITS = [
  { id: 'offense', label: 'Attacco', roles: ['QB', 'RB', 'WR', 'TE', 'OL'] },
  { id: 'defense', label: 'Difesa', roles: ['DL', 'LB', 'CB', 'S'] },
  { id: 'special', label: 'Speciali', roles: ['K', 'P', 'LS'] },
];

function mainTrainingSession(team) {
  const sessions = team.trainingPlan?.sessions ?? [];
  return sessions.find((session) => session.type === 'training' && !session.applied)
    ?? sessions.find((session) => session.type === 'training')
    ?? sessions[0]
    ?? null;
}

// La sintesi settimanale (team.training) riflette la seduta
// principale del piano: argomenti per reparto + intensità. Il focus
// legacy resta solo come enfasi di reparto per compatibilità.
export function syncTrainingSummary(team) {
  team.training = { focus: 'balanced', intensity: 'normal', ...(team.training ?? {}) };
  if (!TRAINING_FOCUSES.some((item) => item.id === team.training.focus)) team.training.focus = 'balanced';
  if (!TRAINING_INTENSITIES.some((item) => item.id === team.training.intensity)) team.training.intensity = 'normal';
  const main = mainTrainingSession(team);
  team.training.units = normalizeTrainingUnits(
    main?.units ?? team.training.units, team.training.focus, team.training.intensity);
  if (main?.type === 'training') team.training.intensity = main.units.offense.intensity;
  return team.training;
}

// Migrazione piani esistenti: ogni seduta/reparto viene riportato
// agli argomenti sensati del suo reparto, senza perdere tipo,
// intensità, note o sedute già svolte.
export function normalizeTrainingPlan(team) {
  const plan = team.trainingPlan;
  if (plan?.sessions?.length) {
    for (const session of plan.sessions) {
      session.units = normalizeTrainingUnits(
        session.units, team.training?.focus ?? 'balanced', team.training?.intensity ?? 'normal');
      if (session.type !== 'training') {
        for (const unit of Object.values(session.units)) unit.intensity = 'light';
      }
    }
  }
  syncTrainingSummary(team);
  return plan ?? null;
}

export function trainingSummaryLabel(team) {
  const units = normalizeTrainingUnits(
    mainTrainingSession(team)?.units ?? team.training?.units,
    team.training?.focus ?? 'balanced', team.training?.intensity ?? 'normal');
  const labels = TRAINING_UNITS.map((unit) => trainingFocusLabel(unit.id, units[unit.id].focus));
  const intensity = TRAINING_INTENSITIES.find((item) => item.id === units.offense.intensity)?.label
    ?? units.offense.intensity;
  return `${labels.join(' · ')} · intensità ${intensity.toLowerCase()}`;
}

// Piccolo effetto in partita delle sedute della settimana: ogni
// argomento spinge il suo rating, ripetere lo stesso rende meno e
// il totale resta sotto il vecchio bonus di focus generico.
export function trainingRatingBonuses(team) {
  const bonuses = { passOffense: 0, runOffense: 0, passDefense: 0, runDefense: 0, kicking: 0 };
  const sessions = team.trainingPlan?.sessions?.length
    ? team.trainingPlan.sessions
    : [{ type: 'training', units: normalizeTrainingUnits(
      team.training?.units, team.training?.focus ?? 'balanced', team.training?.intensity ?? 'normal') }];
  const repeats = {};
  let intensityWeight = 0;
  let intensityTotal = 0;
  // Normalizzazione: una settimana con più sedute (es. la prima)
  // non deve dare un bonus totale più grande di una normale.
  const sessionLoad = sessions.reduce((sum, session) => sum
    + (session.type === 'training' ? 1 : session.type === 'walkthrough' ? 0.3 : 0), 0);
  const sessionScale = 3 / Math.max(3, sessionLoad);
  for (const session of sessions) {
    if (session.type !== 'training' && session.type !== 'walkthrough') continue;
    const units = normalizeTrainingUnits(session.units, team.training?.focus ?? 'balanced');
    for (const unit of TRAINING_UNITS) {
      const choice = units[unit.id];
      const definition = trainingFocusDefinition(unit.id, choice.focus);
      if (!definition) continue;
      const intensityFactor = session.type === 'walkthrough' ? 0.3
        : choice.intensity === 'intense' ? 1.35 : choice.intensity === 'light' ? 0.55 : 1;
      const key = `${unit.id}:${choice.focus}`;
      const repeat = repeats[key] ?? 0;
      repeats[key] = repeat + 1;
      const diminishing = [1, 0.65, 0.45, 0.3][Math.min(repeat, 3)];
      const weight = 0.28 * sessionScale * intensityFactor * diminishing;
      for (const [rating, value] of Object.entries(definition.ratings)) {
        bonuses[rating] = (bonuses[rating] ?? 0) + value * weight;
      }
      if (session.type === 'training' && unit.id !== 'special') {
        intensityWeight += choice.intensity === 'intense' ? 1 : choice.intensity === 'light' ? -0.65 : 0;
        intensityTotal += 1;
      }
    }
  }
  const prep = intensityTotal
    ? clamp((intensityWeight / intensityTotal) * 0.3, -0.2, 0.3) : 0;
  for (const rating of ['passOffense', 'runOffense', 'passDefense', 'runDefense']) {
    bonuses[rating] = clamp(bonuses[rating] + prep, -0.25, 0.85);
  }
  bonuses.kicking = clamp(bonuses.kicking, -0.1, 0.85);
  return bonuses;
}
export const TRAINING_TEMPLATES = [
  { id: 'staff', label: 'Piano dello staff' },
  { id: 'balanced', label: 'Equilibrata' },
  { id: 'long', label: 'Settimana lunga' },
  { id: 'short', label: 'Settimana corta' },
  { id: 'recovery', label: 'Recupero' },
  { id: 'offense', label: 'Spinta offensiva' },
  { id: 'defense', label: 'Spinta difensiva' },
  { id: 'previous', label: 'Copia settimana precedente' },
];

const unitOfRole = (role) => TRAINING_UNITS.find((unit) => unit.roles.includes(role))?.id ?? 'offense';

function staffQuality(team) {
  const staff = team.staff ?? {};
  return ((staff.headCoach?.level ?? 3) + (staff.offensiveCoordinator?.level ?? 3)
    + (staff.defensiveCoordinator?.level ?? 3) + (staff.doctor?.level ?? 3)) / 4;
}

const INTENSITY_STEPS = ['light', 'normal', 'intense'];

function shiftIntensity(intensity, steps) {
  const index = Math.max(0, INTENSITY_STEPS.indexOf(intensity));
  return INTENSITY_STEPS[clamp(index + steps, 0, INTENSITY_STEPS.length - 1)];
}

// Priorità argomenti per reparto secondo identità, tattiche e
// avversaria: lo staff ruota le sedute principali su argomenti
// diversi, così la settimana non è monotona e gli effetti si
// distribuiscono. Staff debole = piano generico sempre uguale.
function staffFocusPriorities(team, opponent, protect) {
  if (protect) {
    return {
      offense: ['protection', 'passing', 'rushing', 'redZone'],
      defense: ['coverage', 'tackling', 'runDefense', 'blitz'],
      special: ['kicking', 'punting', 'returns'],
    };
  }
  let offense = ['passing', 'rushing', 'protection', 'redZone'];
  if (opponent?.tactics?.defense === 'blitz') offense = ['protection', 'passing', 'redZone', 'rushing'];
  else if (opponent?.tactics?.defense === 'runStop') offense = ['passing', 'redZone', 'protection', 'rushing'];
  else if (opponent?.tactics?.defense === 'coverage') offense = ['rushing', 'redZone', 'passing', 'protection'];
  else if (['pass', 'vertical'].includes(team.tactics?.offense)
    || ['passaggio', 'verticale', 'spendacciona'].includes(team.personality)) {
    offense = ['passing', 'redZone', 'protection', 'rushing'];
  } else if (['run', 'control'].includes(team.tactics?.offense)
    || ['corsa', 'fisica'].includes(team.personality)) {
    offense = ['rushing', 'protection', 'redZone', 'passing'];
  }
  let defense = ['coverage', 'runDefense', 'tackling', 'blitz'];
  if (['pass', 'vertical'].includes(opponent?.tactics?.offense)) {
    defense = ['coverage', 'blitz', 'tackling', 'runDefense'];
  } else if (opponent?.tactics?.offense === 'run') {
    defense = ['runDefense', 'tackling', 'coverage', 'blitz'];
  } else if (team.tactics?.defense === 'blitz' || team.personality === 'aggressiva') {
    defense = ['blitz', 'coverage', 'tackling', 'runDefense'];
  } else if (team.tactics?.defense === 'runStop' || team.personality === 'difensiva') {
    defense = ['runDefense', 'tackling', 'coverage', 'blitz'];
  } else if (team.tactics?.defense === 'coverage') {
    defense = ['coverage', 'tackling', 'blitz', 'runDefense'];
  }
  return { offense, defense, special: ['kicking', 'punting', 'returns'] };
}

function sessionUnits(type, {
  focuses = null, intensity = 'normal', weakStaff = false, emphasis = 'balanced',
} = {}) {
  const defaults = defaultTrainingUnits(emphasis, intensity);
  const chosen = normalizeTrainingUnits(focuses ?? defaults, emphasis, intensity);
  if (type !== 'training') {
    return Object.fromEntries(TRAINING_UNITS.map((unit) => [unit.id, {
      focus: chosen[unit.id].focus, intensity: 'light',
    }]));
  }
  if (weakStaff) {
    return {
      offense: { focus: 'passing', intensity: 'intense' },
      defense: { focus: 'coverage', intensity: 'intense' },
      special: { focus: 'kicking', intensity: 'intense' },
    };
  }
  return Object.fromEntries(TRAINING_UNITS.map((unit) => {
    let unitIntensity = intensity;
    // Enfasi su un reparto: quel reparto tiene il carico pieno,
    // gli altri scalano di un gradino. Speciali mai al massimo
    // quando la seduta principale è intensa.
    if (['offense', 'defense', 'special'].includes(emphasis) && emphasis !== unit.id) {
      unitIntensity = shiftIntensity(unitIntensity, -1);
    }
    if (unit.id === 'special' && unitIntensity === 'intense' && emphasis !== 'special') {
      unitIntensity = 'normal';
    }
    return [unit.id, { focus: chosen[unit.id].focus, intensity: unitIntensity }];
  }));
}

function rotatedFocuses(priorities, sessionIndex) {
  return Object.fromEntries(TRAINING_UNITS.map((unit) => {
    const list = priorities[unit.id];
    return [unit.id, { focus: list[sessionIndex % list.length] }];
  }));
}

export function generateTrainingPlan(state, team, { fromDate, nextFixture = null, previousFixture = null } = {}) {
  ensureTeamManagement(team, state?.seed ?? 'tank-bowl');
  const start = fromDate ?? state?.calendar?.date;
  if (!start) return null;
  const matchDate = nextFixture?.date ?? addDays(start, 7);
  const quality = staffQuality(team);
  const weakStaff = quality <= 2.4;
  const condition = teamCondition(team);
  const injured = injuredPlayers(team).length;
  const opponentId = nextFixture
    ? (nextFixture.homeId === team.id ? nextFixture.awayId : nextFixture.homeId) : null;
  const opponent = state?.teams?.find((candidate) => candidate.id === opponentId);
  let emphasis = team.training?.focus ?? 'balanced';
  if (!weakStaff && opponent) {
    if (['pass', 'vertical', 'run'].includes(opponent.tactics?.offense)) emphasis = 'defense';
    else if (opponent.tactics?.defense === 'blitz') emphasis = 'offense';
  }
  if (team.personality === 'difensiva') emphasis = 'defense';
  if (['passaggio', 'verticale', 'spendacciona'].includes(team.personality)) emphasis = 'offense';
  const protect = !weakStaff && (condition < 72 || injured >= 4);
  const priorities = staffFocusPriorities(team, opponent, protect);
  const sessions = [];
  let trainingIndex = 0;
  for (let date = start; diffDays(date, matchDate) > 0; date = addDays(date, 1)) {
    const toMatch = diffDays(date, matchDate);
    const sincePrevious = previousFixture?.date ? diffDays(previousFixture.date, date) : null;
    let type = 'training';
    let intensity = protect ? 'light' : (team.training?.intensity ?? 'normal');
    let note = '';
    if (sincePrevious === 1) { type = 'recovery'; note = 'Giorno dopo la gara: recupero e revisione piano.'; }
    else if (sincePrevious === 2 && toMatch >= 5) { type = 'rest'; note = 'Riposo programmato dallo staff.'; }
    else if (toMatch === 1) { type = 'walkthrough'; note = 'Rifinitura: niente carichi il giorno prima.'; }
    else if (toMatch === 2) { intensity = protect ? 'light' : 'normal'; note = 'Ultima seduta utile, carico controllato.'; }
    else if (toMatch >= 5) { intensity = protect ? 'normal' : 'intense'; note = 'Seduta principale della settimana.'; }
    else note = 'Seduta di preparazione per reparto.';
    if (weakStaff && type === 'training') note = 'Piano generico dello staff: controlla i carichi.';
    const focuses = rotatedFocuses(priorities, trainingIndex);
    if (type === 'training') trainingIndex++;
    sessions.push({
      date, type, note, applied: false,
      units: sessionUnits(type, { focuses, intensity, weakStaff, emphasis }),
    });
  }
  const main = sessions.find((session) => session.type === 'training') ?? sessions[0];
  const mainLabels = main
    ? TRAINING_UNITS.map((unit) => `${unit.label} ${trainingFocusLabel(unit.id, main.units[unit.id].focus)}`).join(', ')
    : '';
  const plan = {
    id: `piano-${team.id}-${start}-${nextFixture?.id ?? 'libero'}`,
    fromDate: start,
    matchDate,
    fixtureId: nextFixture?.id ?? null,
    preparedBy: team.staff.headCoach.name,
    staffQuality: Math.round(quality * 10) / 10,
    reviewDate: previousFixture?.date ? addDays(previousFixture.date, 1) : start,
    reviewed: !team.isUser,
    summary: protect
      ? `Settimana protetta: condizione ${condition} e ${injured} infortunati, carichi alleggeriti dal medico. Seduta principale: ${mainLabels}.`
      : weakStaff
        ? 'Piano generico: lo staff non ha adattato carichi e argomenti, la tua correzione vale di più.'
        : `Preparazione verso ${formatDateShort(matchDate)}: seduta principale ${mainLabels}; argomenti ruotati per reparto, walkthrough alla vigilia.`,
    sessions,
  };
  team.trainingPlan = plan;
  team.training.focus = emphasis;
  syncTrainingSummary(team);
  return plan;
}

export function ensureTrainingPlan(state, team, nextFixture = null, previousFixture = null) {
  const plan = team.trainingPlan;
  const fixtureId = nextFixture?.id ?? null;
  if (plan?.sessions?.length && plan.fixtureId === fixtureId
    && diffDays(state.calendar.date, plan.matchDate) > 0) {
    normalizeTrainingPlan(team);
    return plan;
  }
  return generateTrainingPlan(state, team, {
    fromDate: state.calendar.date, nextFixture, previousFixture,
  });
}

export function approveTrainingPlan(team) {
  normalizeTrainingPlan(team);
  if (team.trainingPlan) team.trainingPlan.reviewed = true;
  return team.trainingPlan;
}

export function updateTrainingSession(team, date, unitId, patch, currentDate) {
  normalizeTrainingPlan(team);
  const plan = team.trainingPlan;
  const session = plan?.sessions?.find((item) => item.date === date);
  if (!session || session.applied) return { ok: false, reason: 'Seduta già svolta o non trovata' };
  if (currentDate && diffDays(currentDate, date) < 0) return { ok: false, reason: 'Seduta passata non modificabile' };
  const unit = TRAINING_UNITS.find((item) => item.id === unitId);
  if ((patch.focus || patch.intensity) && !unit) {
    return { ok: false, reason: 'Reparto non riconosciuto' };
  }
  if (patch.type && !SESSION_TYPES.some((item) => item.id === patch.type)) {
    return { ok: false, reason: 'Tipo di seduta non riconosciuto' };
  }
  if (patch.type === 'training' && diffDays(date, plan.matchDate) === 1) {
    return { ok: false, reason: 'Il giorno prima della partita solo walkthrough, recupero o riposo' };
  }
  if (patch.focus && !isTrainingFocus(unitId, patch.focus)) {
    const options = trainingFocusOptions(unitId).map((item) => item.label).join(', ');
    return { ok: false, reason: `Per ${unit.label} puoi scegliere solo: ${options}` };
  }
  if (patch.intensity && !TRAINING_INTENSITIES.some((item) => item.id === patch.intensity)) {
    return { ok: false, reason: 'Intensità non riconosciuta' };
  }
  if (patch.intensity === 'intense' && diffDays(date, plan.matchDate) === 1) {
    return { ok: false, reason: 'Niente seduta intensa il giorno prima della partita' };
  }
  if (patch.type) {
    const previousFocuses = session.units;
    session.type = patch.type;
    session.units = sessionUnits(patch.type, {
      focuses: previousFocuses,
      intensity: team.training?.intensity ?? 'normal',
      emphasis: team.training?.focus ?? 'balanced',
    });
  }
  if (unit && patch.focus) session.units[unitId].focus = patch.focus;
  if (unit && patch.intensity) {
    session.units[unitId].intensity = session.type === 'training' ? patch.intensity : 'light';
  }
  plan.reviewed = true;
  syncTrainingSummary(team);
  return { ok: true, session };
}

const TEMPLATE_PRIORITIES = {
  balanced: {
    offense: ['passing', 'rushing', 'protection', 'redZone'],
    defense: ['coverage', 'runDefense', 'tackling', 'blitz'],
    special: ['kicking', 'punting', 'returns'],
  },
  offense: {
    offense: ['passing', 'redZone', 'rushing', 'protection'],
    defense: ['coverage', 'tackling', 'runDefense', 'blitz'],
    special: ['kicking', 'returns', 'punting'],
  },
  defense: {
    offense: ['protection', 'rushing', 'passing', 'redZone'],
    defense: ['coverage', 'blitz', 'runDefense', 'tackling'],
    special: ['punting', 'kicking', 'returns'],
  },
};

export function applyTrainingTemplate(state, team, templateId, nextFixture = null, previousFixture = null) {
  normalizeTrainingPlan(team);
  const previous = team.trainingPlan;
  if (templateId === 'staff' || templateId === 'previous' && !previous?.sessions?.length) {
    return generateTrainingPlan(state, team, {
      fromDate: state.calendar.date, nextFixture, previousFixture,
    });
  }
  if (templateId === 'previous' && previous?.sessions?.length) {
    const previousSessions = JSON.parse(JSON.stringify(previous.sessions));
    const plan = generateTrainingPlan(state, team, {
      fromDate: state.calendar.date, nextFixture, previousFixture,
    });
    plan.sessions.forEach((session, index) => {
      const old = previousSessions[Math.min(index, previousSessions.length - 1)];
      if (old && diffDays(session.date, plan.matchDate) > 1) {
        session.type = old.type;
        session.units = normalizeTrainingUnits(old.units, team.training?.focus ?? 'balanced');
        if (session.type !== 'training') {
          for (const unit of Object.values(session.units)) unit.intensity = 'light';
        }
      }
    });
    plan.summary = 'Copia della settimana precedente, adattata allo slot della prossima partita.';
    plan.reviewed = true;
    syncTrainingSummary(team);
    return plan;
  }
  const plan = generateTrainingPlan(state, team, {
    fromDate: state.calendar.date, nextFixture, previousFixture,
  });
  const priorities = TEMPLATE_PRIORITIES[templateId] ?? TEMPLATE_PRIORITIES.balanced;
  let trainingIndex = 0;
  for (const session of plan.sessions) {
    if (session.type !== 'training') continue;
    if (templateId === 'recovery') {
      session.type = 'recovery';
      session.units = sessionUnits('recovery', { focuses: session.units });
    } else {
      const intensity = templateId === 'short' ? 'light'
        : templateId === 'long' ? 'intense' : 'normal';
      const emphasis = templateId === 'offense' || templateId === 'defense' ? templateId : 'balanced';
      session.units = sessionUnits('training', {
        focuses: rotatedFocuses(priorities, trainingIndex), intensity, emphasis,
      });
    }
    trainingIndex++;
  }
  plan.summary = `Modello ${TRAINING_TEMPLATES.find((item) => item.id === templateId)?.label ?? templateId} applicato: argomenti ruotati per reparto.`;
  plan.reviewed = true;
  syncTrainingSummary(team);
  return plan;
}

// Recupero notturno entrando in una nuova data: gli infortuni contano
// in giorni, il rientro può cadere proprio per il lunedì sera.
export function applyDailyRecovery(state, date) {
  const recoveries = [];
  for (const team of state.teams) {
    for (const player of [...(team.roster ?? []), ...(team.practiceSquad ?? [])]) {
      if (!injuryDaysLeft(player)) continue;
      if (player.injuryReturnDate) player.injuryDays = Math.max(0, diffDays(date, player.injuryReturnDate));
      else player.injuryDays = Math.max(0, injuryDaysLeft(player) - 1);
      const wasInjured = injuryDaysLeft(player) > 0;
      syncInjuryFields(player);
      if (wasInjured && !player.injuryDays) {
        recoveries.push({ teamId: team.id, playerId: player.id, name: player.name, role: player.role });
        player.morale = clamp(player.morale + 3, 5, 99);
        player.moraleReason = 'Rientrato dall’infortunio';
      }
    }
  }
  return recoveries;
}

// Sedute del giorno per tutte le squadre: forma, condizione,
// crescita, morale e rischio infortunio in allenamento per reparto.
export function applyTrainingDay(state, date) {
  const report = { date, user: null, trainingInjuries: [] };
  for (const team of state.teams) {
    const plan = team.trainingPlan;
    const session = plan?.sessions?.find((item) => item.date === date && !item.applied);
    if (!session) continue;
    session.units = normalizeTrainingUnits(session.units, team.training?.focus ?? 'balanced');
    session.applied = true;
    const random = createRandom(`${state.seed}-seduta-${date}-${team.id}`);
    let grown = 0;
    let load = 0;
    const sessionPlayers = [
      ...team.roster.map((player) => ({ player, practice: false })),
      ...(team.practiceSquad ?? []).map((player) => ({ player, practice: true })),
    ];
    for (const { player, practice } of sessionPlayers) {
      const trainingFactor = practice ? PRACTICE_TRAINING_FACTOR : 1;
      const unitId = unitOfRole(player.role);
      const unit = session.units[unitId];
      const definition = trainingFocusDefinition(unitId, unit.focus);
      const focusWeight = definition?.roles[player.role] ?? 0.25;
      const intensityFactor = unit.intensity === 'intense' ? 1.45 : unit.intensity === 'light' ? 0.55 : 1;
      if (!practice && session.type === 'training') load += intensityFactor;
      let conditionDelta = session.type === 'rest' ? 5
        : session.type === 'recovery' ? 5
          : session.type === 'walkthrough' ? 2
            : unit.intensity === 'intense' ? -4 : unit.intensity === 'light' ? 2 : 0;
      if (player.personality === 'Instancabile') conditionDelta += 1;
      player.condition = clamp(Math.round(player.condition
        + (conditionDelta + (84 - player.condition) * 0.03) * trainingFactor), 0, 100);
      // Target forma seduta: 62 + peso ruolo * 12 (+14 se intensa).
      // Centrale normale 74, centrale intensa 88 (equilibrio reale
      // 83-85 con vittorie: riposo/rifinitura e regressione frenano),
      // secondario (peso 0,25) 65 normale / 79 intensa. Rifinitura
      // 66, riposo/recupero 58. Stessa formula per utente e CPU;
      // practice a fattore 0,5 invariato.
      const formTarget = session.type === 'training' ? 62 + focusWeight * 12 + (unit.intensity === 'intense' ? 14 : 0)
        : session.type === 'walkthrough' ? 66 : 58;
      const formRate = session.type === 'training' ? 0.07 * intensityFactor : 0.03;
      player.form = clamp(Math.round(player.form + (formTarget - player.form) * formRate * trainingFactor), 5, 99);
      if (session.type === 'training' && isAvailable(player) && player.overall < player.potential) {
        let chance = 0.008 * intensityFactor + focusWeight * 0.01;
        if (player.age <= 25) chance += 0.012;
        else if (player.age >= 31) chance *= 0.35;
        const coordinator = unitOfRole(player.role) === 'offense'
          ? team.staff.offensiveCoordinator.level
          : unitOfRole(player.role) === 'defense' ? team.staff.defensiveCoordinator.level : 3;
        chance += (coordinator - 3) * 0.003 + ((team.staff.scout.level ?? 3) - 3) * 0.002;
        if (player.personality === 'Professionista') chance += 0.005;
        chance *= trainingFactor;
        if (random.chance(clamp(chance, 0.001 * trainingFactor, 0.06))) {
          player.overall += 1;
          grown++;
        }
      }
      let moraleDelta = (team.staff.headCoach.level - 3) * 0.08 + (65 - player.morale) * 0.008;
      if (session.type === 'recovery' || session.type === 'rest') moraleDelta += 0.25;
      if (session.type === 'training' && unit.intensity === 'intense' && player.condition < 60) moraleDelta -= 0.5;
      player.morale = clamp(Math.round(player.morale + moraleDelta * trainingFactor), 5, 99);
      // Infortunio in allenamento: raro, legato a carico e condizione.
      if (session.type === 'training' && isAvailable(player)) {
        let risk = (unit.intensity === 'intense' ? 0.0011 : unit.intensity === 'normal' ? 0.00045 : 0.00015) * (definition?.risk ?? 1);
        if (player.condition < 65) risk *= 1.8;
        if (player.personality === 'Fragile') risk *= 2;
        if (player.personality === 'Instancabile') risk *= 0.5;
        risk *= 1 + (3 - team.staff.doctor.level) * 0.18;
        risk *= trainingFactor;
        if (random.chance(risk)) {
          const days = random.int(3, 16);
          player.injuryDays = days;
          player.injuryLabel = 'infortunio in allenamento';
          player.injuryReturnDate = addDays(date, days);
          syncInjuryFields(player);
          report.trainingInjuries.push({
            teamId: team.id, playerId: player.id, name: player.name,
            role: player.role, days, label: player.injuryLabel,
          });
        }
      }
    }
    team.trainingLoad = Math.round(((team.trainingLoad ?? 0) * 0.55 + load / Math.max(1, team.roster.length)) * 100) / 100;
    if (team.isUser) {
      report.user = {
        type: session.type, grown,
        morale: teamMorale(team), condition: teamCondition(team),
        injured: injuredPlayers(team).length,
      };
    }
  }
  return report;
}

export function preparationRating(team) {
  const sessions = team.trainingPlan?.sessions ?? [];
  if (!sessions.length) return 50;
  let score = 50;
  const distinctFocuses = new Set();
  for (const session of sessions) {
    if (session.type === 'training') {
      const units = normalizeTrainingUnits(session.units, team.training?.focus ?? 'balanced');
      for (const unit of TRAINING_UNITS) distinctFocuses.add(`${unit.id}:${units[unit.id].focus}`);
    }
    if (session.type === 'training') score += 5;
    else if (session.type === 'walkthrough') score += 3;
    else if (session.type === 'recovery') score += 2;
    const intense = Object.values(session.units ?? {}).filter((unit) => unit.intensity === 'intense').length;
    score -= intense * 1.5;
  }
  score += Math.min(3.5, Math.max(0, distinctFocuses.size - 3) * 0.35);
  return clamp(Math.round(score + (staffQuality(team) - 3) * 3), 20, 95);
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
