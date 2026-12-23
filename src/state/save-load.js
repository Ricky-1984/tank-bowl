// Salvataggio locale: IndexedDB (async) con fallback localStorage,
// più export/import JSON. Formato lega a 32 squadre (version 5):
// i salvataggi precedenti (lega da 10) sono ignorati/scartati, non
// migrati. La chiave è distinta da quella vecchia, così un
// salvataggio precedente non viene mai caricato né sovrascritto.
//
// API sync (saveGame/loadGame/clearSave/backupCurrentSave/
// hasCorruptSave) restano per test e ambienti senza IndexedDB.
// API async (saveGameAsync/loadGameAsync/clearSaveAsync/
// backupCurrentSaveAsync/hasCorruptSaveAsync) usano IndexedDB se
// disponibile e ricadono su localStorage altrimenti o in caso di
// errore IDB. Le impostazioni (tema) sono specchiate in
// localStorage sotto SETTINGS_KEY a ogni salvataggio, così il
// bootstrap del tema le legge in sincrono senza aprire IndexedDB.
import { CONFERENCES, DIVISIONS, CPU_TEAMS } from '../data/names.js';
import { ensureSeason } from '../engine/season.js';
import { ensureTeamIdentity } from '../engine/team-identity.js';
import { pruneCareerEvents } from '../engine/career-history.js';

export const SAVE_KEY = 'tank-bowl-save-v2-32';
export const SAVE_BACKUP_KEY = 'tank-bowl-save-backup-v2-32';
export const SAVE_CORRUPT_KEY = 'tank-bowl-save-corrupt-v2-32';
export const SETTINGS_KEY = 'tank-bowl-settings-v2';
const KEY = SAVE_KEY;
const BACKUP_KEY = SAVE_BACKUP_KEY;
const CORRUPT_KEY = SAVE_CORRUPT_KEY;

const clampRating = (value) => Math.max(45, Math.min(99, Math.round(value)));

// Compatibilità: la migrazione rating 1-20 → 1-100 serviva ai
// vecchi salvataggi, ora scartati. Resta esportata per i chiamanti
// esistenti, ma load/import non la usano più.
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

// I colori CPU sono identità di lega, non scelte dell'utente:
// riallineali ai template a ogni caricamento/import, così anche
// una carriera già iniziata riceve subito la palette corrente.
// La squadra utente conserva sempre i colori scelti da lui.
export function refreshCpuTeamColors(state) {
  for (const team of state?.teams ?? []) {
    if (team.isUser || team.id === state.userTeamId) continue;
    const match = /^cpu-(\d+)$/.exec(team.id ?? '');
    const template = match ? CPU_TEAMS[Number(match[1]) - 1] : null;
    if (template) {
      team.color = template.color;
      team.accent = template.accent;
    }
  }
  return state;
}

// Vecchi salvataggi senza identità (o con identità parziale):
// completa divise/capitano/patch/numeri ritirati a ogni load/import,
// preservando le scelte valide già salvate.
export function ensureTeamIdentities(state) {
  for (const team of state?.teams ?? []) ensureTeamIdentity(team);
  return state;
}

// Validazione strutturale del solo formato corrente: version 5,
// leagueFormat 32, 32 squadre con conference/Division valide e
// bilanciate (16 per conference, 4 per Division), una sola
// squadra utente. Tutto il resto (vecchi salvataggi inclusi) è
// rifiutato.
export function validateSave(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
  if (state.version !== 5 || state.leagueFormat !== 32) return false;
  if (!Number.isFinite(state.season) || !Array.isArray(state.teams)
    || state.teams.length !== 32) return false;
  const ids = new Set();
  const divisionCounts = new Map();
  let userCount = 0;
  for (const team of state.teams) {
    if (!team || typeof team.id !== 'string' || !team.id || ids.has(team.id)) return false;
    if (typeof team.name !== 'string' || !Array.isArray(team.roster)) return false;
    if (!CONFERENCES.includes(team.conference) || !DIVISIONS.includes(team.division)) return false;
    const key = `${team.conference}-${team.division}`;
    divisionCounts.set(key, (divisionCounts.get(key) ?? 0) + 1);
    if (team.isUser) userCount += 1;
    ids.add(team.id);
  }
  if (divisionCounts.size !== CONFERENCES.length * DIVISIONS.length) return false;
  if ([...divisionCounts.values()].some((count) => count !== 4)) return false;
  const user = state.teams.find((team) => team.id === state.userTeamId);
  return Boolean(user) && userCount === 1 && user.isUser === true;
}

// Una carriera esiste solo dopo la maschera iniziale (nome, logo,
// colori, conference/Division). Lo stato provvisorio ha
// setupComplete=false e non deve essere salvato come carriera.
export function isCareerSetupComplete(state) {
  return Boolean(state) && state.setupComplete !== false;
}

// Mirror sincrono delle impostazioni (tema) in localStorage:
// piccolo, leggibile dal bootstrap prima che IndexedDB risponda.
export function saveSettingsMirror(state, storage = globalThis.localStorage) {
  try {
    if (!storage || !state?.settings || typeof state.settings !== 'object') return false;
    storage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    return true;
  } catch {
    return false;
  }
}

export function loadSettingsMirror(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    const settings = raw ? JSON.parse(raw) : null;
    return settings && typeof settings === 'object' && !Array.isArray(settings)
      ? settings : null;
  } catch {
    return null;
  }
}


// ---------- Pulizia salvataggio (Fase 0, invisibile) ----------
// Nessun effetto gameplay: scelte draft risolte degli anni passati,
// prospetti duplicati del draft concluso (restano stub nome/ruolo
// per il riepilogo 224 righe), ledger CPU a 20 voci (utente 80),
// statistiche stagionali stantie sui free agent, eventi Cronologia
// potati per priorità a 600, settimane chiuse vecchie. Idempotente,
// nessun cambio versione: campi nuovi opzionali.
export const SAVE_CLEANUP_VERSION = 1;

export function cleanupSaveData(state) {
  if (!state || typeof state !== 'object') return { state, changed: false };
  let changed = false;
  const season = Number.isInteger(state.season) ? state.season : null;
  // Scelte risolte di anni passati: le future e quelle dell'anno in
  // corso restano (scambi/protezioni le leggono).
  if (Array.isArray(state.market?.picks) && season !== null) {
    const before = state.market.picks.length;
    state.market.picks = state.market.picks.filter((pick) =>
      !(pick?.resolved && Number.isInteger(pick.year) && pick.year < season));
    if (state.market.picks.length !== before) {
      changed = true;
      delete state.market.picksEnsuredKey;
    }
    if (Array.isArray(state.market.dismissedPracticeOffers)
      && state.market.dismissedPracticeOffers.length > 40) {
      state.market.dismissedPracticeOffers =
        state.market.dismissedPracticeOffers.slice(-40);
      changed = true;
    }
  }
  // Draft concluso: i prospetti draftati sono già in rosa/practice/
  // free agency; tenere solo stub {id,name,role,overall,draftedBy}
  // così il riepilogo draft precedente resta a 224 righe con
  // nome e ruolo anche se il giocatore è ritirato. In fase draft
  // attiva non si tocca nulla.
  if (state.draft && state.phase !== 'offseason-draft'
    && Array.isArray(state.draft.prospects) && state.draft.prospects.length) {
    const draftedIds = new Set((state.draft.picks ?? [])
      .map((pick) => pick.prospectId).filter(Boolean));
    const alreadyStub = state.draft.prospects.every((prospect) =>
      prospect && !prospect.appearance && !prospect.scoutNoise
      && draftedIds.has(prospect.id));
    if (!alreadyStub) {
      const byId = new Map(state.draft.prospects.map((prospect) => [prospect.id, prospect]));
      state.draft.prospects = [...draftedIds].map((id) => {
        const prospect = byId.get(id);
        return prospect ? {
          id: prospect.id, name: prospect.name, role: prospect.role,
          overall: prospect.overall, draftedBy: prospect.draftedBy ?? null,
        } : { id, name: 'Giocatore', role: '—', overall: null, draftedBy: null };
      });
      for (const pick of state.draft.picks ?? []) {
        const prospect = byId.get(pick.prospectId);
        if (prospect) {
          pick.prospectName ??= prospect.name;
          pick.prospectRole ??= prospect.role;
        }
      }
      changed = true;
    }
  }
  for (const team of state.teams ?? []) {
    const ledger = team.finance?.ledger;
    const limit = (team.isUser || team.id === state.userTeamId) ? 80 : 20;
    if (Array.isArray(ledger) && ledger.length > limit) {
      team.finance.ledger = ledger.slice(-limit);
      changed = true;
    }
    const dead = team.finance?.deadMoney;
    if (Array.isArray(dead) && season !== null
      && dead.some((entry) => entry.season < season)) {
      team.finance.deadMoney = dead.filter((entry) => entry.season >= season);
      changed = true;
    }
  }
  // Statistiche stagionali stantie sui free agent (la carriera resta).
  for (const player of state.freeAgents ?? []) {
    for (const field of ['seasonStats', 'regularSeasonStats', 'playoffStats']) {
      if (player[field] && Object.keys(player[field]).length) {
        player[field] = {};
        changed = true;
      }
    }
  }
  if (Array.isArray(state.careerEvents) && state.careerEvents.length > 600) {
    state.careerEvents = pruneCareerEvents(state.careerEvents, 600);
    changed = true;
  }
  if (Array.isArray(state.inbox) && state.inbox.length > 160) {
    state.inbox = state.inbox.slice(0, 160);
    changed = true;
  }
  if (Array.isArray(state.calendar?.closedWeeks) && season !== null) {
    const before = state.calendar.closedWeeks.length;
    state.calendar.closedWeeks = state.calendar.closedWeeks.filter((key) => {
      const year = Number.parseInt(String(key).split('-')[0], 10);
      return !Number.isInteger(year) || year >= season - 1;
    });
    if (state.calendar.closedWeeks.length !== before) changed = true;
  }
  // Storico oltre ~25 stagioni: le più vecchie tengono campione,
  // finalista, finale e record utente; via leader/tendenze/classifica
  // dettagliata, che sono la parte pesante e meno consultata.
  if (Array.isArray(state.history) && state.history.length > 25 && season !== null) {
    for (const entry of state.history) {
      if (entry.season < season - 25 && (entry.leaders || entry.teamTendencies || entry.standings)) {
        delete entry.leaders;
        delete entry.teamTendencies;
        delete entry.standings;
        entry.compacted = true;
        changed = true;
      }
    }
  }
  if (changed && state.saveCleanupVersion !== SAVE_CLEANUP_VERSION) {
    // Prima scrittura migrata: chi salva deve fare backup del raw
    // precedente (vedi saveGame/saveGameAsync).
    state.pendingSaveBackup = true;
  }
  state.saveCleanupVersion = SAVE_CLEANUP_VERSION;
  return { state, changed };
}

// Copia pulita e compatta per export/scrittura: lo stato live non
// viene mutato dalla serializzazione.
export function compactSaveCopy(state) {
  const copy = JSON.parse(JSON.stringify(state));
  cleanupSaveData(copy);
  delete copy.pendingSaveBackup;
  return copy;
}

function prepareLoadedState(state) {
  const prepared = ensureSeason(ensureTeamIdentities(refreshCpuTeamColors(state)));
  cleanupSaveData(prepared);
  return prepared;
}

// ---------- API sync (localStorage) ----------

export function saveGame(state, storage = globalThis.localStorage) {
  if (!storage || !validateSave(state)) return false;
  try {
    if (state.pendingSaveBackup) {
      backupCurrentSave(storage);
      delete state.pendingSaveBackup;
    }
    storage.setItem(KEY, JSON.stringify(compactSaveCopy(state)));
    saveSettingsMirror(state, storage);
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
    return prepareLoadedState(state);
  } catch {
    // Salvataggio illeggibile o di formato vecchio: conservalo a
    // parte invece di trattarlo come "nessuna carriera" e farlo
    // sovrascrivere in silenzio.
    try {
      if (raw) storage.setItem(CORRUPT_KEY, raw);
    } catch { /* storage negato: niente da conservare */ }
    return null;
  }
}

export function clearSave(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(KEY);
  } catch { /* storage negato: niente da cancellare */ }
}

// Export/import solo del formato corrente: un vecchio file non
// deve rientrare da questa porta.
export function exportSave(state) {
  if (!validateSave(state)) {
    throw new Error('File di salvataggio non valido');
  }
  // Export compatto (niente indentazione) e già pulito: import
  // invariato, legge sia il formato compatto sia quello vecchio.
  return JSON.stringify(compactSaveCopy(state));
}

export function importSave(json) {
  const state = JSON.parse(json);
  if (!validateSave(state)) {
    throw new Error('File di salvataggio non valido');
  }
  return prepareLoadedState(state);
}

// ---------- API async (IndexedDB + fallback localStorage) ----------
//
// Opzioni accettate da tutte le API async: uno storage
// localStorage-like (test), oppure { storage, indexedDB }.
// indexedDB: null forza il fallback; storage: null disattiva il
// fallback. Senza opzioni: globalThis.indexedDB/localStorage.

const IDB_NAME = 'tank-bowl-db-v2-32';
const IDB_STORE = 'kv';

function resolveAsyncOptions(options) {
  if (options && typeof options.getItem === 'function') {
    return { storage: options, indexedDB: globalThis.indexedDB ?? null };
  }
  const opts = options && typeof options === 'object' ? options : {};
  return {
    storage: 'storage' in opts ? opts.storage : (globalThis.localStorage ?? null),
    indexedDB: 'indexedDB' in opts ? opts.indexedDB : (globalThis.indexedDB ?? null),
  };
}

function idbOpen(indexedDB) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB non disponibile'));
    request.onblocked = () => reject(new Error('IndexedDB bloccato'));
  });
}

// Una operazione per connessione, chiusa subito dopo: niente
// connessioni appese che bloccano altre schede/aggiornamenti.
async function idbRequest(indexedDB, mode, run) {
  const db = await idbOpen(indexedDB);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode);
      const request = run(tx.objectStore(IDB_STORE));
      let result;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error ?? new Error('IndexedDB: operazione fallita'));
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB: transazione fallita'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB: transazione annullata'));
    });
  } finally {
    db.close();
  }
}

const idbGet = (indexedDB, key) => idbRequest(indexedDB, 'readonly', (store) => store.get(key));
const idbPut = (indexedDB, key, value) => idbRequest(indexedDB, 'readwrite', (store) => store.put(value, key));
const idbDelete = (indexedDB, key) => idbRequest(indexedDB, 'readwrite', (store) => store.delete(key));

// In IndexedDB salviamo la stessa stringa JSON dell'export:
// validazione e gestione "corrupt" identiche al percorso sync.
function parseStoredSave(raw) {
  const state = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!validateSave(state)) throw new Error('Salvataggio non valido');
  return prepareLoadedState(state);
}

async function saveGameAsyncNow(state, options) {
  const { storage, indexedDB } = resolveAsyncOptions(options);
  if (!validateSave(state)) return false;
  if (state.pendingSaveBackup) {
    await backupCurrentSaveAsyncNow(options);
    delete state.pendingSaveBackup;
  }
  if (indexedDB) {
    try {
      await idbPut(indexedDB, KEY, JSON.stringify(compactSaveCopy(state)));
      saveSettingsMirror(state, storage);
      return true;
    } catch { /* ricadi su localStorage */ }
  }
  return saveGame(state, storage);
}

async function loadGameAsyncNow(options) {
  const { storage, indexedDB } = resolveAsyncOptions(options);
  if (indexedDB) {
    let raw = null;
    try {
      raw = await idbGet(indexedDB, KEY);
    } catch {
      raw = null; // IDB illeggibile: prova il fallback sotto
    }
    if (raw != null) {
      try {
        return parseStoredSave(raw);
      } catch {
        // Illeggibile/formato vecchio: conserva a parte, come sync.
        try {
          await idbPut(indexedDB, CORRUPT_KEY,
            typeof raw === 'string' ? raw : JSON.stringify(raw));
        } catch { /* niente da conservare */ }
        return null;
      }
    }
    // IDB vuoto: un salvataggio scritto dal fallback localStorage
    // (o da una sessione senza IDB) viene caricato e migrato in IDB.
    const fallback = loadGame(storage);
    if (fallback) {
      try {
        await idbPut(indexedDB, KEY, JSON.stringify(compactSaveCopy(fallback)));
      } catch { /* resta in localStorage, si riprova al prossimo load */ }
    }
    return fallback;
  }
  return loadGame(storage);
}

async function clearSaveAsyncNow(options) {
  const { storage, indexedDB } = resolveAsyncOptions(options);
  let cleared = false;
  if (indexedDB) {
    try {
      await idbDelete(indexedDB, KEY);
      cleared = true;
    } catch { /* prova comunque il fallback */ }
  }
  if (storage) {
    clearSave(storage);
    cleared = true;
  }
  // Il mirror settings resta: il tema sopravvive alla cancellazione
  // della carriera.
  return cleared;
}

async function backupCurrentSaveAsyncNow(options) {
  const { storage, indexedDB } = resolveAsyncOptions(options);
  if (indexedDB) {
    try {
      const raw = await idbGet(indexedDB, KEY);
      if (raw != null) {
        await idbPut(indexedDB, BACKUP_KEY, raw);
        return true;
      }
    } catch { /* ricadi su localStorage */ }
  }
  const backedUp = backupCurrentSave(storage);
  if (backedUp && indexedDB) {
    // Allinea anche il backup IDB, best effort.
    try {
      await idbPut(indexedDB, BACKUP_KEY, storage.getItem(BACKUP_KEY));
    } catch { /* backup localStorage già fatto */ }
  }
  return backedUp;
}

async function hasCorruptSaveAsyncNow(options) {
  const { storage, indexedDB } = resolveAsyncOptions(options);
  if (indexedDB) {
    try {
      if (await idbGet(indexedDB, CORRUPT_KEY) != null) return true;
    } catch { /* ricadi su localStorage */ }
  }
  return hasCorruptSave(storage);
}

// Operazioni async serializzate in ordine di chiamata: salvataggi
// frequenti e ravvicinati non devono completarsi fuori ordine e
// far vincere uno stato più vecchio.
let asyncQueue = Promise.resolve();
function enqueueAsync(operation) {
  const run = asyncQueue.then(operation, operation);
  asyncQueue = run.catch(() => {});
  return run;
}

export const saveGameAsync = (state, options) => enqueueAsync(() => saveGameAsyncNow(state, options));
export const loadGameAsync = (options) => enqueueAsync(() => loadGameAsyncNow(options));
export const clearSaveAsync = (options) => enqueueAsync(() => clearSaveAsyncNow(options));
export const backupCurrentSaveAsync = (options) => enqueueAsync(() => backupCurrentSaveAsyncNow(options));
export const hasCorruptSaveAsync = (options) => enqueueAsync(() => hasCorruptSaveAsyncNow(options));
