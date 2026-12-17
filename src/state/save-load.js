// Salvataggio locale base: localStorage + export/import JSON.
// Il salvataggio vive sul dispositivo: esporta il file per backup o cambio device.
const KEY = 'tank-bowl-save-v1';

export function saveGame(state, storage = globalThis.localStorage) {
  if (!storage) return false;
  storage.setItem(KEY, JSON.stringify(state));
  return true;
}

export function loadGame(storage = globalThis.localStorage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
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
  return state;
}
