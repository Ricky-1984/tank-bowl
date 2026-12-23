// Ritest completo 2026-12-19: regressioni dei bug evidenti corretti.
// Esegui: node tests/ritest-fixes-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCareer, userTeam } from '../src/state/game-state.js';
import {
  backupCurrentSave, hasCorruptSave, importSave, loadGame, migrateRatings, saveGame, validateSave,
} from '../src/state/save-load.js';
import { chooseSponsor, SPONSOR_OFFERS } from '../src/engine/finances.js';
import {
  beginOffseason, generateTradeOffers, makeDraftPick, practiceSquadOffers,
} from '../src/engine/market.js';
import { findPlayer } from '../src/ui/pages/player.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const fakeStorage = () => {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    map,
  };
};

// Import: file mattone rifiutato, salvataggio valido accettato.
const state = createCareer({ seed: 'ritest', salaryCapMode: 'cap130' });
assert.equal(validateSave(state), true);
assert.throws(() => importSave(JSON.stringify({ ...state, version: 99 })), /non valido/);
assert.throws(() => importSave(JSON.stringify({ ...state, userTeamId: 'inesistente' })), /non valido/);
assert.equal(importSave(JSON.stringify(state)).userTeamId, state.userTeamId);

// Save corrotto: conservato a parte, non trattato come assente.
const storage = fakeStorage();
storage.setItem('tank-bowl-save-v2-32', '{rotto');
assert.equal(loadGame(storage), null);
assert.equal(hasCorruptSave(storage), true);
assert.equal(storage.map.get('tank-bowl-save-corrupt-v2-32'), '{rotto');
// Backup prima di sovrascrivere + quota piena senza eccezioni.
assert.equal(saveGame(state, storage), true);
assert.equal(backupCurrentSave(storage), true);
assert.ok(storage.map.get('tank-bowl-save-backup-v2-32').includes(state.userTeamId));
const full = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
assert.equal(saveGame(state, full), false);

// Migrazione scala: clamp 99 e pool practice/free agent inclusi.
const legacy = createCareer({ seed: 'ritest-legacy' });
legacy.teams[0].roster[0].overall = 20;
legacy.teams[0].practiceSquad = [{ id: 'ps', overall: 10, potential: 20 }];
legacy.freeAgents = [{ id: 'fa', overall: 10, potential: 10 }];
migrateRatings(legacy);
assert.equal(legacy.teams[0].roster[0].overall, 99);
assert.ok(legacy.teams[0].practiceSquad[0].overall > 20);
assert.ok(legacy.freeAgents[0].overall > 20);

// Exploit sponsor: anticipo una sola volta a stagione.
const sponsorState = createCareer({ seed: 'ritest-sponsor' });
sponsorState.phase = 'preseason';
const sponsorTeam = userTeam(sponsorState);
const cashBefore = sponsorTeam.finance.cash;
for (let i = 0; i < 6; i++) {
  chooseSponsor(sponsorState, sponsorTeam, SPONSOR_OFFERS[i % SPONSOR_OFFERS.length].id);
}
const advances = sponsorTeam.finance.ledger.filter((row) => /anticipo/.test(row.label));
const penalties = sponsorTeam.finance.ledger.filter((row) => /Penale uscita/.test(row.label));
assert.ok(penalties.length >= 1, 'uscire dal contratto sponsor costa la penale dichiarata');
assert.ok(sponsorTeam.finance.cash - cashBefore <= Math.max(...SPONSOR_OFFERS.map((o) => o.annual)) * 0.15 + 0.01,
  'alternare sponsor non crea cassa: anticipi compensati da penali');

// Offerte: niente in playoff/offseason, practice solo regular/preseason.
const offersState = createCareer({ seed: 'ritest-offerte' });
offersState.phase = 'playoffs';
assert.deepEqual(generateTradeOffers(offersState), offersState.market.tradeOffers);
offersState.phase = 'offseason-draft';
userTeam(offersState).practiceSquad = [{ id: 'ps1', name: 'Prova', role: 'WR', overall: 80 }];
assert.deepEqual(practiceSquadOffers(offersState), []);

// Ricerca/scheda: practice squad e free agent trovati.
const foundState = createCareer({ seed: 'ritest-find' });
userTeam(foundState).practiceSquad = [{ id: 'ps-find', name: 'Practice Prova', role: 'CB', overall: 70 }];
foundState.freeAgents = [{ id: 'fa-find', name: 'Free Prova', role: 'WR', overall: 72 }];
assert.equal(findPlayer(foundState, 'ps-find').practice, true);
assert.equal(findPlayer(foundState, 'fa-find').freeAgent, true);

// Precache PWA: tutti i moduli JS presenti, versione alzata.
const sw = await read('../service-worker.js');
assert.match(sw, /tank-bowl-v\d+/);
for (const path of ['src/ui/app.js', 'src/ui/landing.js', 'src/engine/market.js', 'src/state/save-load.js']) {
  assert.ok(sw.includes(`./${path}`), `precache manca ${path}`);
}

// UI: tagli automatici attivi sopra cap, skip-link non è una rotta,
// conferme sulle azioni distruttive principali.
const marketPage = await read('../src/ui/pages/market.js');
assert.match(marketPage, /autoCut\.disabled = team\.roster\.length <= ROSTER_LIMIT && !overCap/);
assert.match(marketPage, /Chiudere la free agency\?/);
const app = await read('../src/ui/app.js');
assert.match(app, /location\.hash === '#page'/);
assert.match(app, /state\.week > 0 \? ` · Settimana/);

console.log('ritest-fixes-test: PASS');
