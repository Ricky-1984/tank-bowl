// Test salvataggio lega a 32 squadre: sync localStorage, async
// IndexedDB con fallback, mirror settings, vecchi save scartati.
// Esegui: node tests/save-load-test.js
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import {
  SAVE_BACKUP_KEY, SAVE_CORRUPT_KEY, SAVE_KEY, SETTINGS_KEY,
  backupCurrentSave, backupCurrentSaveAsync, clearSaveAsync,
  exportSave, hasCorruptSave, hasCorruptSaveAsync, importSave,
  loadGame, loadGameAsync, loadSettingsMirror, saveGame,
  saveGameAsync, validateSave,
} from '../src/state/save-load.js';

const fakeStorage = () => {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    map,
  };
};

// IndexedDB finto minimale: open/transaction/get/put/delete con
// callback asincrone, come quello vero.
const fakeIndexedDB = () => {
  const data = new Map();
  const request = (result) => {
    const req = { result, error: null };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  return {
    data,
    open() {
      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore() {},
        transaction() {
          const tx = { error: null };
          tx.objectStore = () => ({
            get: (key) => request(data.get(key)),
            put: (value, key) => { data.set(key, value); return request(key); },
            delete: (key) => { data.delete(key); return request(undefined); },
          });
          queueMicrotask(() => queueMicrotask(() => tx.oncomplete?.()));
          return tx;
        },
        close() {},
      };
      return request(db);
    },
  };
};

assert.equal(SAVE_KEY, 'tank-bowl-save-v2-32');
assert.equal(SETTINGS_KEY, 'tank-bowl-settings-v2');

const state = createCareer({ teamName: 'Prova', seed: 'save-test' });
assert.equal(state.version, 5);
assert.equal(state.leagueFormat, 32);
assert.equal(state.teams.length, 32);
assert.equal(validateSave(state), true);

// Sync: save/load/export/import sul nuovo formato + mirror tema.
const storage = fakeStorage();
assert.equal(saveGame(state, storage), true);
assert.ok(storage.map.has(SAVE_KEY));
assert.equal(loadGame(storage).teams[0].name, 'Prova');
assert.equal(loadSettingsMirror(storage).theme, state.settings.theme);
assert.equal(importSave(exportSave(state)).teams.length, 32);
// Colori CPU riallineati alla palette corrente al caricamento,
// colori utente intatti.
const recolored = JSON.parse(JSON.stringify(state));
const cpuBefore = recolored.teams.find((team) => !team.isUser);
const cpuColors = { color: cpuBefore.color, accent: cpuBefore.accent };
cpuBefore.color = '#111111';
cpuBefore.accent = '#222222';
const recoloredStorage = fakeStorage();
assert.equal(saveGame(recolored, recoloredStorage), true);
const recoloredLoaded = loadGame(recoloredStorage);
const cpuAfter = recoloredLoaded.teams.find((team) => team.id === cpuBefore.id);
assert.deepEqual({ color: cpuAfter.color, accent: cpuAfter.accent }, cpuColors);
assert.equal(recoloredLoaded.teams[0].color, state.teams[0].color);
assert.equal(recoloredLoaded.teams[0].accent, state.teams[0].accent);

// Vecchio salvataggio (chiave e formato precedenti): ignorato.
const oldStorage = fakeStorage();
oldStorage.setItem('tank-bowl-save-v1', JSON.stringify({ ...state, version: 4, teams: state.teams.slice(0, 10) }));
assert.equal(loadGame(oldStorage), null);
assert.equal(hasCorruptSave(oldStorage), false, 'vecchia chiave mai letta');
assert.throws(() => importSave(JSON.stringify({ ...state, version: 4 })), /non valido/);
assert.throws(() => importSave(JSON.stringify({ ...state, leagueFormat: 10 })), /non valido/);
assert.throws(() => importSave('{"teams":[]}'), /non valido/);
assert.throws(() => exportSave({ ...state, version: 4 }), /non valido/);
assert.equal(saveGame({ ...state, version: 4 }, fakeStorage()), false);

// Struttura: conference/divisione sbilanciate o assenti rifiutate.
const unbalanced = JSON.parse(JSON.stringify(state));
unbalanced.teams[1].division = unbalanced.teams[1].division === 'est' ? 'nord' : 'est';
assert.equal(validateSave(unbalanced), false);
const noDivision = JSON.parse(JSON.stringify(state));
delete noDivision.teams[3].conference;
assert.equal(validateSave(noDivision), false);

// Async senza IndexedDB: fallback localStorage completo.
const fallbackStorage = fakeStorage();
assert.equal(await saveGameAsync(state, { storage: fallbackStorage, indexedDB: null }), true);
assert.equal((await loadGameAsync({ storage: fallbackStorage, indexedDB: null })).teams.length, 32);
assert.equal(await backupCurrentSaveAsync({ storage: fallbackStorage, indexedDB: null }), true);
assert.ok(fallbackStorage.map.has(SAVE_BACKUP_KEY));
assert.equal(loadSettingsMirror(fallbackStorage).theme, state.settings.theme);
assert.equal(await clearSaveAsync({ storage: fallbackStorage, indexedDB: null }), true);
assert.equal(await loadGameAsync({ storage: fallbackStorage, indexedDB: null }), null);
assert.ok(fallbackStorage.map.has(SETTINGS_KEY), 'mirror tema resta dopo clear');

// Async con IndexedDB: il salvataggio vive in IDB, in localStorage
// resta solo il mirror settings.
const idb = fakeIndexedDB();
const idbStorage = fakeStorage();
assert.equal(await saveGameAsync(state, { storage: idbStorage, indexedDB: idb }), true);
assert.ok(idb.data.has(SAVE_KEY));
assert.equal(idbStorage.map.has(SAVE_KEY), false);
assert.equal(loadSettingsMirror(idbStorage).theme, state.settings.theme);
const loaded = await loadGameAsync({ storage: idbStorage, indexedDB: idb });
assert.equal(loaded.teams.length, 32);
assert.equal(loaded.teams[0].conference, state.teams[0].conference, 'slot casuale invariato al reload');
assert.equal(loaded.teams[0].division, state.teams[0].division);
assert.equal(loaded.teams[0].slot, state.teams[0].slot);
assert.equal(await backupCurrentSaveAsync({ storage: idbStorage, indexedDB: idb }), true);
assert.ok(idb.data.has(SAVE_BACKUP_KEY));
assert.equal(await hasCorruptSaveAsync({ storage: idbStorage, indexedDB: idb }), false);
assert.equal(await clearSaveAsync({ storage: idbStorage, indexedDB: idb }), true);
assert.equal(idb.data.has(SAVE_KEY), false);
assert.equal(await loadGameAsync({ storage: idbStorage, indexedDB: idb }), null);

// Migrazione fallback → IDB: save solo in localStorage caricato e
// copiato in IndexedDB.
const legacyNewStorage = fakeStorage();
assert.equal(saveGame(state, legacyNewStorage), true);
const idb2 = fakeIndexedDB();
assert.equal((await loadGameAsync({ storage: legacyNewStorage, indexedDB: idb2 })).teams.length, 32);
assert.ok(idb2.data.has(SAVE_KEY), 'migrato in IndexedDB');

// Corrupt in IDB: conservato a parte, load null.
const idb3 = fakeIndexedDB();
idb3.data.set(SAVE_KEY, '{rotto');
assert.equal(await loadGameAsync({ storage: fakeStorage(), indexedDB: idb3 }), null);
assert.equal(idb3.data.get(SAVE_CORRUPT_KEY), '{rotto');
assert.equal(await hasCorruptSaveAsync({ storage: fakeStorage(), indexedDB: idb3 }), true);

// Backup sync resta disponibile.
assert.equal(backupCurrentSave(storage), true);
assert.ok(storage.map.has(SAVE_BACKUP_KEY));

console.log('OK salvataggio 32 squadre: sync, IndexedDB async, fallback, mirror settings, vecchi scartati');
