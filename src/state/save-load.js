// Salvataggio locale base: localStorage + export/import JSON.
// Il salvataggio vive sul dispositivo: esporta il file per backup o cambio device.
const KEY = 'tank-bowl-save-v1';
import { ensureSeason } from '../engine/season.js';

// Vecchi salvataggi: overall/potenziale erano su scala 1-20, ora 1-100.
export function migrateRatings(state) {
  for (const team of state?.teams ?? []) {
    for (const player of team.roster ?? []) {
      if (player.overall <= 20) player.overall = Math.round(76 + (player.overall - 11) * 4);
      if (player.potential <= 20) player.potential = Math.max(player.overall, Math.round(76 + (player.potential - 11) * 4));
    }
  }
  return state;
}

export function saveGame(state, storage = globalThis.localStorage) {
  if (!storage) return false;
  storage.setItem(KEY, JSON.stringify(state));
  return true;
}

export function loadGame(storage = globalThis.localStorage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEY);
    return raw ? ensureSeason(migrateRatings(JSON.parse(raw))) : null;
  } catch {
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
  if (!state || !Array.isArray(state.teams) || state.teams.length !== 10) {
    throw new Error('File di salvataggio non valido');
  }
  return ensureSeason(migrateRatings(state));
}
