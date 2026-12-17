// Test salvataggio locale base. Esegui: node tests/save-load-test.js
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { saveGame, loadGame, exportSave, importSave } from '../src/state/save-load.js';

const memory = new Map();
const storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key),
};
const state = createCareer({ teamName: 'Prova', seed: 'save-test' });
assert.equal(saveGame(state, storage), true);
assert.equal(loadGame(storage).teams[0].name, 'Prova');
assert.equal(importSave(exportSave(state)).teams.length, 10);
assert.throws(() => importSave('{"teams":[]}'), /non valido/);
console.log('OK salvataggio, caricamento, export e import');
