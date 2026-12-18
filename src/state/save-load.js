// Salvataggio locale base: localStorage + export/import JSON.
// Il salvataggio vive sul dispositivo: esporta il file per backup o cambio device.
const KEY = 'tank-bowl-save-v1';
const BACKUP_KEY = 'tank-bowl-save-backup-v1';
const CORRUPT_KEY = 'tank-bowl-save-corrupt-v1';
import { ensureSeason } from '../engine/season.js';

const clampRating = (value) => Math.max(45, Math.min(99, Math.round(value)));

// Vecchi salvataggi: overall/potenziale erano su scala 1-20, ora 1-100.
// Migra rose, practice squad, free agent e prospetti, con tetto 99.
export function migrateRatings(state) {
  const pools = [];
  for (const team of state?.teams ?? []) {
    pools.push(team.roster ?? [], team.practiceSquad ?? []);
  }
  pools.push(state?.freeAgents ?? [], state?.draft?.prospects ?? []);
  for (const pool of pools) {
    for (const player of pool) {
      if (player.overall <= 20) player.overall = clampRating(76 + (player.overall - 11) * 4);
      if (player.potential <= 20) {
        player.potential = clampRating(Math.max(player.overall, 76 + (player.potential - 11) * 4));
      }
      if (player.overall > 99) player.overall = 99;
      if (player.potential > 99) player.potential = 99;
    }
  }
  return state;
}

// Validazione strutturale: un file con 10 "squadre" ma senza utente
// o rose valide non deve diventare un salvataggio mattone.
export function validateSave(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
  if (state.version !== undefined
    && (!Number.isFinite(state.version) || state.version < 1 || state.version > 4)) return false;
  if (!Number.isFinite(state.season) || !Array.isArray(state.teams) || state.teams.length !== 10) return false;
  const ids = new Set();
  for (const team of state.teams) {
    if (!team || typeof team.id !== 'string' || !team.id || ids.has(team.id)) return false;
    if (typeof team.name !== 'string' || !Array.isArray(team.roster)) return false;
    ids.add(team.id);
  }
  return ids.has(state.userTeamId);
}

// Una carriera esiste solo dopo la maschera iniziale (nome, logo,
// colori, cap). I salvataggi vecchi non hanno il campo: sono carriere
// vere già create, quindi setupComplete assente vale come completo.
export function isCareerSetupComplete(state) {
  return Boolean(state) && state.setupComplete !== false;
}

export function saveGame(state, storage = globalThis.localStorage) {
  if (!storage) return false;
  try {
    storage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    // Quota piena o storage negato: non far esplodere i click handler.
    return false;
  }
}

// Copia di sicurezza del salvataggio corrente prima di sovrascriverlo
// (import o nuova carriera): un solo slot di rotazione.
export function backupCurrentSave(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(KEY);
    if (raw) storage.setItem(BACKUP_KEY, raw);
    return Boolean(raw);
  } catch {
    return false;
  }
}

export function hasCorruptSave(storage = globalThis.localStorage) {
  try {
    return Boolean(storage?.getItem(CORRUPT_KEY));
  } catch {
    return false;
  }
}

export function loadGame(storage = globalThis.localStorage) {
  if (!storage) return null;
  let raw = null;
  try {
    raw = storage.getItem(KEY);
    if (!raw) return null;
    const state = JSON.parse(raw);
    if (!validateSave(state)) throw new Error('Salvataggio non valido');
    return ensureSeason(migrateRatings(state));
  } catch {
    // Salvataggio illeggibile: conservalo a parte invece di trattarlo
    // come "nessuna carriera" e farlo sovrascrivere in silenzio.
    try {
      if (raw) storage.setItem(CORRUPT_KEY, raw);
    } catch { /* storage negato: niente da conservare */ }
    return null;
  }
}

export function clearSave(storage = globalThis.localStorage) {
  storage?.removeItem(KEY);
}

export function exportSave(state) {
  return JSON.stringify(state, null, 2);
}

export function importSave(json) {
  const state = JSON.parse(json);
  if (!validateSave(state)) {
    throw new Error('File di salvataggio non valido');
  }
  return ensureSeason(migrateRatings(state));
}
