// Mercato: draft NFL 7 round (32 squadre) con scouting imperfetto,
// free agency unica dopo il draft, scambi con scelte future e
// protezione top-3, tagli preseason 60 -> 53 e practice squad.
// Nessuna grafica: la UI mostra tab/modali, qui restano le regole.
import { createRandom } from '../utils/random.js';
import { recordCareerEvent } from './career-history.js';
import { FIRST_NAMES, HAIR_COLORS, HAIR_STYLES, LAST_NAMES, PERSONALITIES, SKIN_TONES } from '../data/names.js';
import { STARTER_SLOTS, autoDepthChart, effectiveOverall, ensureManagement } from './management.js';
import { ROSTER_TEMPLATE } from './team-generator.js';
import {
  addDeadMoney, addLedger, capPayroll, capSummary, checkSalaryCap,
  contractCapHit, deadMoneyForSeason, ensureContract, ensureEconomy,
  ensureFinances, formatMoney, guaranteedRemaining, rookieSalary,
  roundMoney, salaryCapForSeason, salaryFor,
} from './finances.js';
import { addDays, diffDays, formatDateShort, tradeDeadlineDate, weekday } from './calendar.js';

export const DRAFT_ROUNDS = 7;
export const ROSTER_LIMIT = 53;
export const PRESEASON_LIMIT = 60;
export const PRACTICE_SQUAD_LIMIT = 10;
export const OFFSEASON_PHASES = ['offseason-draft', 'offseason-free-agency', 'preseason'];
export const IN_SEASON_PHASES = ['regular', 'wildcard', 'divisional', 'conference', 'final'];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = (value) => Math.round(value * 10) / 10;

export function teamLabel(state, teamId) {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  return team ? `${team.city} ${team.name}`.trim() : teamId;
}

// Inbox limitata: nelle carriere lunghe i messaggi settimanali
// crescerebbero senza fine (salvataggio e modale sempre più pesanti).
// Teniamo i più recenti, potando prima i già letti più vecchi.
export const INBOX_LIMIT = 160;
export function pruneInbox(state) {
  if (!Array.isArray(state.inbox) || state.inbox.length <= INBOX_LIMIT) return;
  let excess = state.inbox.length - INBOX_LIMIT;
  for (let i = state.inbox.length - 1; i >= 0 && excess > 0; i--) {
    if (state.inbox[i].read) { state.inbox.splice(i, 1); excess--; }
  }
  if (state.inbox.length > INBOX_LIMIT) state.inbox.length = INBOX_LIMIT;
}

function addInbox(state, message) {
  state.inbox ??= [];
  if (state.inbox.some((item) => item.id === message.id)) return;
  state.inbox.unshift({ read: false, season: state.season, date: state.calendar?.date ?? null, ...message });
  pruneInbox(state);
}

// ---------- Scelte draft: registro proprietà ----------

export function pickId(year, round, originalTeamId) {
  return `pick-${year}-${round}-${originalTeamId}`;
}

export function ensurePicks(state, years = null) {
  state.market ??= {};
  state.market.picks = Array.isArray(state.market.picks) ? state.market.picks : [];
  const wanted = years ?? [state.season + 1, state.season + 2];
  const memoKey = `${wanted.join(',')}|${state.teams.length}|${state.market.picks.length}`;
  if (state.market.picksEnsuredKey === memoKey) return state.market.picks;
  const existing = new Set(state.market.picks.map((pick) => pick.id));
  for (const year of wanted) {
    for (let round = 1; round <= DRAFT_ROUNDS; round++) {
      for (const team of state.teams) {
        const id = pickId(year, round, team.id);
        if (!existing.has(id)) {
          state.market.picks.push({
            id, year, round, originalTeamId: team.id, ownerTeamId: team.id,
            protection: null, resolved: false,
          });
        }
      }
    }
  }
  state.market.picksEnsuredKey =
    `${wanted.join(',')}|${state.teams.length}|${state.market.picks.length}`;
  return state.market.picks;
}

export function teamPicks(state, teamId, { futureOnly = true } = {}) {
  ensurePicks(state);
  return state.market.picks
    .filter((pick) => pick.ownerTeamId === teamId && !pick.resolved
      && (!futureOnly || pick.year > state.season
        || (pick.year === state.season && state.phase === 'offseason-draft')))
    .sort((a, b) => a.year - b.year || a.round - b.round);
}

export function pickLabel(state, pick) {
  const original = pick.originalTeamId !== pick.ownerTeamId
    ? ` (di ${teamLabel(state, pick.originalTeamId)})` : '';
  const protection = pick.protection === 'top3' ? ' · protetta top-3' : '';
  return `${pick.year} · ${pick.round}ª scelta${original}${protection}`;
}

// ---------- Valori di scambio ----------
// Scala comune giocatori/scelte, pensata sugli scambi veri: un
// giocatore di rotazione vale una scelta tarda, un titolare solido
// una 2ª/3ª, una stella giovane una 1ª (o più). Prima una 1ª valeva
// 100 contro una mediana giocatori di circa 15: le scelte erano
// sproporzionate e le offerte CPU diventavano regali.

function teamStrength(team) {
  // Media dei titolari per ruolo: serve a proiettare dove cadrà una
  // scelta (la 1ª della peggiore vale molto più di quella della
  // campione) e a capire se una CPU è da playoff o da ricostruzione.
  const starters = [];
  for (const [role, count] of STARTER_SLOTS) {
    starters.push(...team.roster.filter((player) => player.role === role)
      .sort((a, b) => b.overall - a.overall).slice(0, count));
  }
  return starters.length
    ? starters.reduce((sum, player) => sum + player.overall, 0) / starters.length : 70;
}

const strengthCache = new WeakMap();
function cachedStrengths(state) {
  const fingerprint = `${state.season}|${state.phase}|${state.week ?? 0}|${
    state.market?.tradeCounter ?? 0}|${state.teams.map((team) =>
      `${team.roster.length}:${team.wins ?? 0}-${team.losses ?? 0}`).join('|')}`;
  const cached = strengthCache.get(state);
  if (cached?.fingerprint === fingerprint) return cached;
  const strengths = new Map(state.teams.map((team) => [team.id, teamStrength(team)]));
  const ranked = [...state.teams].sort((a, b) =>
    (strengths.get(a.id) ?? 70) - (strengths.get(b.id) ?? 70)
    || String(a.id).localeCompare(String(b.id)));
  const rankById = new Map(ranked.map((team, index) => [
    team.id, index / Math.max(1, ranked.length - 1),
  ]));
  const entry = { fingerprint, strengths, rankById };
  strengthCache.set(state, entry);
  return entry;
}

// Posizione proiettata della scelta nel suo round: 0 = prima scelta
// del round (squadra originale peggiore), 1 = ultima (migliore).
// Forza rosa e, dopo qualche partita, record: con 32 squadre la
// differenza tra scelta n. 1 e n. 32 è il cuore del valore.
function projectedPickRank(state, pick) {
  const original = state.teams.find((team) => team.id === pick.originalTeamId);
  if (!original) return 0.5;
  if (Number.isFinite(pick.pickInRound)) {
    return clamp((pick.pickInRound - 1) / Math.max(1, state.teams.length - 1), 0, 1);
  }
  const strengthRank = cachedStrengths(state).rankById.get(original.id) ?? 0.5;
  const played = (original.wins ?? 0) + (original.losses ?? 0) + (original.ties ?? 0);
  if (played < 4) return strengthRank;
  const winPct = ((original.wins ?? 0) + (original.ties ?? 0) * 0.5) / played;
  const recordRank = clamp((winPct - 0.15) / 0.7, 0, 1);
  return strengthRank * 0.45 + recordRank * 0.55;
}

// Posizione stimata 1..32 nel round (per UI e ragionamenti di valore).
export function estimatedPickPosition(state, pick) {
  if (Number.isFinite(pick.pickInRound)) return pick.pickInRound;
  return Math.round(1 + projectedPickRank(state, pick) * Math.max(1, state.teams.length - 1));
}

// Valore scelta: round, posizione stimata nel round (curva ripida in
// testa al 1° round, piatta in coda), sconto per gli anni di attesa
// e protezione top-3. Fasce [prima, ultima] per round 1-7 sulla
// stessa scala dei giocatori: la n. 1 vale più di una stella, una 7ª
// tarda è un gettone da pacchetto. Round 2-7 alzati il 2026-12-20
// senza esagerare (decisione Riccardo): prima una 3ª valeva 9,5-15
// ma produceva in media un rookie valutato circa 33, quindi
// accumulare scelte alte costava troppo poco. Rialzo moderato
// (+15-40% circa) e continuo tra fine di un round e inizio del
// successivo; la 1ª resta invariata.
const PICK_VALUE_RANGES = [
  [72, 30], [30, 19], [18.5, 12.5], [12, 8], [7.8, 5.5], [5.3, 3.8], [3.6, 2.6],
];
export function pickValue(state, pick) {
  const round = clamp(Math.round(pick.round) || 1, 1, DRAFT_ROUNDS);
  const [early, late] = PICK_VALUE_RANGES[round - 1];
  const rank = projectedPickRank(state, pick);
  const curve = Math.pow(1 - rank, round === 1 ? 1.35 : 1.15);
  const yearsAway = Math.max(0, pick.year - (state.season + (state.phase === 'offseason-draft' ? 0 : 1)));
  let value = (late + (early - late) * curve) * Math.pow(0.78, yearsAway);
  if (pick.protection === 'top3') value *= 0.84;
  return round1(value);
}

const ROLE_TRADE_FACTOR = {
  QB: 1.35, WR: 1.08, CB: 1.08, DL: 1.05, OL: 1, TE: 0.92,
  RB: 0.88, LB: 0.95, S: 0.95, K: 0.35, P: 0.35, LS: 0.25,
};

export function playerTradeValue(player) {
  if (!player) return 0;
  // Base ancorata all'overall: 65≈5, 70≈10, 75≈18, 80≈28,
  // 85≈41, 90≈55 prima di ruolo/età/contratto.
  const base = 0.045 * Math.pow(Math.max(0, player.overall - 55), 2);
  // Potenziale: conta, ma con tetto e solo finché è sviluppabile.
  // Prima un 73 con potenziale 87 valeva più di un titolare 85.
  const youth = player.age <= 24 ? 1 : player.age <= 27 ? 0.6 : 0.25;
  const upside = Math.min(12, Math.max(0, (player.potential ?? player.overall) - player.overall) * 0.7) * youth;
  let ageFactor = player.age <= 24 ? 1.12 : player.age <= 27 ? 1.05
    : player.age <= 29 ? 1 : player.age === 30 ? 0.9 : player.age === 31 ? 0.8
      : player.age === 32 ? 0.68 : player.age === 33 ? 0.55 : 0.42;
  if (player.role === 'RB' && player.age >= 30) ageFactor *= 0.85;
  const salary = (player.contract?.salary ?? salaryFor(player))
    + Math.max(0, ...(player.contract?.bonusProration ?? []).map((entry) => entry.amount || 0));
  const salaryDrag = Math.min(12, Math.max(0, salary - 8) * 0.7);
  const cheapBonus = salary <= 2 && player.overall >= 75 ? 3 : 0;
  // Ultimo anno di contratto: è un affitto, vale meno.
  const rentalFactor = (player.contract?.yearsLeft ?? 2) <= 1 ? 0.88 : 1;
  const injuryDays = player.injuryDays ?? (player.injuredWeeks ?? 0) * 7;
  const injuryFactor = injuryDays > 0 ? clamp(1 - injuryDays / 180, 0.7, 0.95) : 1;
  const value = ((base + upside) * (ROLE_TRADE_FACTOR[player.role] ?? 1)
    * ageFactor * rentalFactor * injuryFactor) - salaryDrag + cheapBonus;
  return round1(clamp(value, 1, 110));
}

// ---------- Contratti, free agent, practice squad ----------

const ensuredMarketStates = new WeakMap();
export function ensureMarket(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  const fingerprint = `${state.teams.length}|${state.userTeamId}`;
  if (ensuredMarketStates.get(state) === fingerprint
    && Array.isArray(state.market?.picks) && Array.isArray(state.freeAgents)) {
    ensurePicks(state);
    return state;
  }
  ensureManagement(state);
  ensureFinances(state);
  state.market ??= {};
  state.market.version = 1;
  state.freeAgents = Array.isArray(state.freeAgents) ? state.freeAgents : [];
  for (const player of state.freeAgents) ensureContract(player);
  for (const team of state.teams) {
    team.practiceSquad = Array.isArray(team.practiceSquad) ? team.practiceSquad.slice(0, PRACTICE_SQUAD_LIMIT) : [];
    for (const player of team.practiceSquad) ensureContract(player);
  }
  ensurePicks(state);
  state.market.tradeOffers = Array.isArray(state.market.tradeOffers) ? state.market.tradeOffers : [];
  ensuredMarketStates.set(state, fingerprint);
  return state;
}

function uniqueName(random, usedLastNames) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const lastName = random.pick(LAST_NAMES);
    if (!usedLastNames.has(lastName)) {
      usedLastNames.add(lastName);
      return { firstName: random.pick(FIRST_NAMES), lastName };
    }
  }
  return { firstName: random.pick(FIRST_NAMES), lastName: random.pick(LAST_NAMES) };
}

const NUMBER_RANGES = {
  QB: [1, 19], RB: [20, 49], WR: [10, 89], TE: [40, 89], OL: [50, 79],
  DL: [50, 99], LB: [40, 59], CB: [20, 49], S: [20, 49], K: [1, 19], P: [1, 19], LS: [40, 59],
};

function appearance(random) {
  return {
    skin: random.int(0, SKIN_TONES.length - 1),
    hairColor: random.int(0, HAIR_COLORS.length - 1),
    hairStyle: random.pick(HAIR_STYLES),
    beard: random.chance(0.34),
  };
}

function makeProspect(random, index, usedLastNames, role, classSize) {
  const { firstName, lastName } = uniqueName(random, usedLastNames);
  // Talento vero nascosto: i primi prospetti sono in media migliori,
  // ma bust e steal sono dentro la generazione. Su ~280 prospetti e
  // 224 scelte (32x7) la coda drafted resta da rotazione, gli
  // undrafted da practice squad.
  const tier = index / Math.max(1, classSize);
  let trueOverall = Math.round(clamp(85 - tier * 24 + random.normal() * 6.5, 52, 92));
  // Specialisti mai in alto nella classe: tetto overall/potenziale.
  if (role === 'K' || role === 'P') trueOverall = Math.min(trueOverall, 78);
  let potential = Math.round(clamp(trueOverall + random.range(0, 16) - tier * 5, trueOverall, 99));
  if (role === 'K' || role === 'P') potential = Math.min(potential, 86);
  const [minNumber, maxNumber] = NUMBER_RANGES[role];
  return {
    id: `prospect-${Math.floor(random.next() * 1e9).toString(36)}-${index}`,
    name: `${firstName} ${lastName}`, firstName, lastName,
    number: random.int(minNumber, maxNumber), role,
    age: random.int(21, 24),
    overall: trueOverall, potential,
    morale: random.int(60, 85), form: random.int(50, 75), condition: random.int(82, 97),
    personality: random.pick(PERSONALITIES),
    injuredWeeks: 0, injuryDays: 0,
    appearance: appearance(random),
    college: random.pick(['Università del Nord', 'State College', 'Istituto Tecnico', 'Università Costiera', 'College di Valle', 'Accademia Sportiva']),
    // Scouting imperfetto: stima con errore, forchetta secondo scout.
    scoutNoise: round1(random.normal() * 4.2),
    scoutPotentialNoise: round1(random.normal() * 5),
    traitHint: random.pick(['esplosivo', 'tecnica pulita', 'fisico importante', 'lettura rapida', 'mani sicure', 'motore infinito', 'da verificare', 'leader in campo']),
  };
}

export function scoutEstimate(state, team, prospect) {
  const scoutLevel = team?.staff?.scout?.level ?? 3;
  const accuracy = 0.45 + scoutLevel * 0.11; // scout 5: errore quasi dimezzato
  const estimate = Math.round(clamp(prospect.overall + prospect.scoutNoise * (1 - accuracy), 45, 99));
  const width = Math.max(1, 6 - scoutLevel);
  const potential = Math.round(clamp(prospect.potential + prospect.scoutPotentialNoise * (1 - accuracy), estimate, 99));
  return {
    overall: estimate,
    min: clamp(estimate - width, 45, 99),
    max: clamp(estimate + width, 45, 99),
    potentialMin: clamp(potential - width, estimate, 99),
    potentialMax: clamp(potential + width, estimate, 99),
    grade: estimate >= 82 ? 'Talento da prima scelta'
      : estimate >= 76 ? 'Titolare potenziale'
        : estimate >= 70 ? 'Rotazione solida'
          : estimate >= 64 ? 'Progetto da sviluppare' : 'Scommessa tarda',
  };
}

// Quote ruolo di una classe da 280: proporzionali alle rose NFL
// (niente LS, pochi specialisti, QB scarsi come nella realtà).
const DRAFT_ROLE_QUOTAS = [
  ['QB', 14], ['RB', 24], ['WR', 40], ['TE', 20], ['OL', 44],
  ['DL', 38], ['LB', 32], ['CB', 34], ['S', 20], ['K', 7], ['P', 7],
];

// ~280 prospetti con 32 squadre (224 scelte + undrafted per practice
// squad e free agency); scala con la lega per non inondare salvataggi
// più piccoli.
export function draftClassSize(state) {
  const teams = state?.teams?.length ?? 32;
  return clamp(Math.round(teams * 8.75), 70, 280);
}

export function generateDraftClass(state, year) {
  const random = createRandom(`${state.seed}-draft-${year}`);
  const used = new Set(state.teams.flatMap((team) => team.roster.map((p) => p.lastName)));
  const classSize = draftClassSize(state);
  // Quote proporzionali alla dimensione classe (resti ai ruoli con
  // frazione più alta), poi mescolate: il tier di talento non deve
  // coincidere col ruolo.
  const quotaTotal = DRAFT_ROLE_QUOTAS.reduce((sum, [, quota]) => sum + quota, 0);
  const scaled = DRAFT_ROLE_QUOTAS.map(([role, quota]) => {
    const exact = quota * classSize / quotaTotal;
    return { role, count: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let assigned = scaled.reduce((sum, item) => sum + item.count, 0);
  for (const item of [...scaled].sort((a, b) => b.remainder - a.remainder)) {
    if (assigned >= classSize) break;
    item.count++;
    assigned++;
  }
  const roles = scaled.flatMap(({ role, count }) => Array.from({ length: count }, () => role));
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(random.next() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  const prospects = roles.map((role, index) => makeProspect(random, index, used, role, classSize));
  // Ordine di presentazione secondo stima media, non talento vero.
  return prospects.sort((a, b) =>
    (b.overall + b.scoutNoise) - (a.overall + a.scoutNoise));
}

// ---------- Offseason: apertura, draft, free agency, tagli ----------

// Risolve le protezioni top-3 dell'anno draft: se la scelta protetta
// cade nelle prime 3 (squadra originale tra le peggiori tre), resta
// a chi l'aveva ceduta e chi l'aveva ricevuta ottiene la 1ª dell'anno
// dopo senza protezione.
export function resolveProtections(state, draftYear, draftOrderTeamIds) {
  ensurePicks(state, [draftYear, draftYear + 1]);
  const top3 = new Set(draftOrderTeamIds.slice(0, 3));
  const notes = [];
  for (const pick of state.market.picks.filter((item) => item.year === draftYear && item.protection === 'top3' && !item.resolved)) {
    if (top3.has(pick.originalTeamId) && pick.ownerTeamId !== pick.originalTeamId) {
      const buyerId = pick.ownerTeamId;
      pick.ownerTeamId = pick.originalTeamId;
      pick.protection = null;
      const compensation = state.market.picks.find((item) =>
        item.year === draftYear + 1 && item.round === 1 && item.originalTeamId === pick.originalTeamId);
      if (compensation) {
        compensation.ownerTeamId = buyerId;
        compensation.protection = null;
      }
      notes.push(`${teamLabel(state, pick.originalTeamId)} tiene la sua 1ª ${draftYear} (protetta top-3); ${teamLabel(state, buyerId)} riceve la 1ª ${draftYear + 1} senza protezione.`);
    } else {
      pick.protection = null;
    }
  }
  return notes;
}

// Obiettivi pool free agent scalati sulla lega: con 32 squadre il
// pavimento è ~7 giocatori per squadra in offseason e ~5 in stagione
// (practice squad), distribuiti per peso del ruolo in rosa, con un
// minimo garantito anche per gli specialisti. Senza pavimento una
// squadra può restare senza K/P/LS e il motore si rompe.
export function freeAgentPoolTargets(state, { practicePool = false } = {}) {
  const teams = Math.max(1, state?.teams?.length ?? 32);
  const total = teams * (practicePool ? 5 : 7);
  const templateTotal = ROSTER_TEMPLATE.reduce((sum, [, count]) => sum + count, 0);
  return Object.fromEntries(ROSTER_TEMPLATE.map(([role, count]) => [
    role, Math.max(5, Math.round(total * count / templateTotal)),
  ]));
}

export function supplementFreeAgents(state, { minPerRole = null, practicePool = false } = {}) {
  const targets = freeAgentPoolTargets(state, { practicePool });
  const random = createRandom(
    `${state.seed}-fa-supplemento-${state.season}-${state.market?.faCounter ?? 0}-${state.freeAgents.length}`);
  const used = new Set([
    ...state.teams.flatMap((team) => team.roster.map((player) => player.lastName)),
    ...state.freeAgents.map((player) => player.lastName),
  ]);
  for (const [role] of ROSTER_TEMPLATE) {
    const target = minPerRole ?? targets[role] ?? 5;
    let count = state.freeAgents.filter((player) => player.role === role).length;
    while (count < target) {
      const { firstName, lastName } = uniqueName(random, used);
      const overall = practicePool
        ? Math.round(clamp(66 + random.normal() * 6, 56, 80))
        : Math.round(clamp(70 + random.normal() * 6, 58, 84));
      const [minNumber, maxNumber] = NUMBER_RANGES[role];
      state.market ??= {};
      state.market.faCounter = (state.market.faCounter ?? state.freeAgents.length) + 1;
      state.freeAgents.push({
        id: `fa-${role}-${Math.floor(random.next() * 1e9).toString(36)}-${state.market.faCounter}`,
        name: `${firstName} ${lastName}`, firstName, lastName,
        number: random.int(minNumber, maxNumber), role,
        age: practicePool ? random.int(21, 29) : random.int(24, 33), overall,
        potential: clamp(overall + random.int(0, 5), overall, 99),
        morale: random.int(55, 80), form: random.int(50, 75),
        condition: random.int(80, 96), personality: random.pick(PERSONALITIES),
        injuredWeeks: 0, appearance: appearance(random),
        contract: { salary: 0, yearsLeft: 0, type: 'veteran' },
      });
      count++;
    }
  }
  for (const player of state.freeAgents) {
    if (!player.contract?.salary) player.contract = { salary: salaryFor(player), yearsLeft: 0, type: 'veteran' };
  }
  return state.freeAgents;
}


// ---------- Ordine draft NFL ----------
// Prime 18 scelte alle non-playoff (peggiore -> migliore, a pari
// record chi ha avuto il calendario più debole sceglie prima), poi
// eliminate Wild Card, Divisional, Conference Finals, perdente
// della finale e campione per ultimo. Dentro ogni gruppo conta il
// record (e la strength of schedule se la riga la porta).
const PLAYOFF_ELIMINATION_ORDER = ['wildcard', 'divisional', 'conference', 'final'];

function rowRecord(row) {
  return {
    wins: row?.wins ?? row?.won ?? 0,
    losses: row?.losses ?? row?.lost ?? 0,
    ties: row?.ties ?? row?.draws ?? row?.drawn ?? 0,
  };
}

function rowWinPct(row) {
  if (Number.isFinite(row?.winPct)) return row.winPct;
  if (Number.isFinite(row?.pct)) return row.pct;
  const { wins, losses, ties } = rowRecord(row);
  const played = wins + losses + ties;
  if (!played) return null;
  return (wins + ties * 0.5) / played;
}

function normalizeEliminationStage(stage) {
  const aliases = {
    'wild-card': 'wildcard', 'wild_card': 'wildcard', wildcard: 'wildcard',
    divisional: 'divisional', semifinal: 'divisional', semifinals: 'divisional',
    conference: 'conference', 'conference-final': 'conference',
    'conference-finals': 'conference',
    final: 'final', 'tank-bowl': 'final', championship: 'final',
  };
  return aliases[String(stage ?? '').toLowerCase()] ?? null;
}

function rowStrengthOfSchedule(row) {
  for (const field of ['strengthOfSchedule', 'strengthSchedule', 'sos',
    'opponentWinPct', 'opponentsWinPct', 'scheduleStrength']) {
    if (Number.isFinite(row?.[field])) return row[field];
  }
  return null;
}

function draftOrderDetail(state, standingsRows = []) {
  const teamIds = state.teams.map((team) => team.id);
  const known = new Set(teamIds);
  const rows = new Map();
  (standingsRows ?? []).forEach((row, index) => {
    const teamId = row?.teamId ?? row?.id ?? row?.team?.id;
    if (teamId && known.has(teamId) && !rows.has(teamId)) {
      rows.set(teamId, { ...row, teamId, standingsIndex: index });
    }
  });
  const playoffs = state.playoffs ?? {};
  const eliminatedRound = playoffs.eliminatedRound ?? {};
  const eliminatedOf = (teamId) => (Array.isArray(eliminatedRound)
    ? eliminatedRound.find((item) => (item?.teamId ?? item?.id) === teamId)?.round
      ?? eliminatedRound.find((item) => (item?.teamId ?? item?.id) === teamId)?.stage
    : eliminatedRound[teamId]);
  const championId = playoffs.championId ?? playoffs.champion ?? null;
  const finalistIds = [
    playoffs.finalistId ?? playoffs.finalist ?? playoffs.runnerUpId ?? null,
    ...(Array.isArray(playoffs.finalistIds) ? playoffs.finalistIds : []),
    ...(Array.isArray(playoffs.finalists) ? playoffs.finalists : []),
  ].filter((id) => id && known.has(id));
  const finalLoserId = finalistIds.find((id) => id !== championId)
    ?? teamIds.find((id) => id !== championId
      && normalizeEliminationStage(eliminatedOf(id)) === 'final') ?? null;
  const seedIds = new Set([
    ...(Array.isArray(playoffs.seeds) ? playoffs.seeds : []),
    ...Object.values(playoffs.seedsByConference ?? {}).flat(),
  ].filter((id) => known.has(id)));
  const playoffIds = new Set([
    ...seedIds, ...finalistIds,
    ...(championId && known.has(championId) ? [championId] : []),
    ...teamIds.filter((id) => normalizeEliminationStage(eliminatedOf(id))),
  ]);
  // Gruppo di appartenenza: 0 non-playoff, 1-3 eliminate ai turni,
  // 4 perdente finale, 5 campione. Senza dati playoff (vecchi
  // salvataggi) tutti nel gruppo 0: ordine inverso alla classifica.
  const groupOf = (teamId) => {
    if (teamId === championId) return 5;
    if (teamId === finalLoserId) return 4;
    const stage = normalizeEliminationStage(eliminatedOf(teamId));
    const stageIndex = PLAYOFF_ELIMINATION_ORDER.indexOf(stage);
    if (stageIndex >= 0 && stageIndex < 3) return stageIndex + 1;
    if (playoffIds.has(teamId)) {
      // Qualificata senza turno di eliminazione registrato (dati
      // parziali): va dopo le non-playoff, prima delle eliminate
      // note più avanti possibile senza inventare un turno.
      return 1;
    }
    return 0;
  };
  const compare = (a, b) => {
    const groupDiff = groupOf(a) - groupOf(b);
    if (groupDiff) return groupDiff;
    const rowA = rows.get(a);
    const rowB = rows.get(b);
    const pctA = rowWinPct(rowA);
    const pctB = rowWinPct(rowB);
    if (pctA !== null && pctB !== null && pctA !== pctB) return pctA - pctB;
    const sosA = rowStrengthOfSchedule(rowA);
    const sosB = rowStrengthOfSchedule(rowB);
    if (sosA !== null && sosB !== null && sosA !== sosB) return sosA - sosB;
    // A pari tutto: chi stava sotto in classifica sceglie prima.
    const indexA = rowA?.standingsIndex ?? teamIds.indexOf(a);
    const indexB = rowB?.standingsIndex ?? teamIds.indexOf(b);
    return indexB - indexA || String(a).localeCompare(String(b));
  };
  const order = [...teamIds].sort(compare);
  // Chiave di parità per la rotazione tra round: stesso gruppo e
  // stesso record ruotano le posizioni nei round successivi (regola
  // NFL), anche se SOS/classifica hanno deciso il round 1.
  const tieKeys = Object.fromEntries(order.map((teamId) => {
    const row = rows.get(teamId);
    const { wins, losses, ties } = rowRecord(row);
    const record = row && (wins + losses + ties > 0)
      ? `${wins}-${losses}-${ties}` : 'n.d.';
    return [teamId, `${groupOf(teamId)}|${record}`];
  }));
  return { order, tieKeys };
}

export function computeDraftOrder(state, standingsRows = []) {
  return draftOrderDetail(state, standingsRows).order;
}

// Ordine di un round: i blocchi contigui a pari record ruotano a
// sinistra di (round-1) posizioni, così chi sceglie primo nel blocco
// al round 1 sceglie ultimo al round 2, ecc.
function draftOrderForRound(order, tieKeys, round) {
  if (round <= 1) return [...order];
  const result = [];
  let start = 0;
  while (start < order.length) {
    let end = start + 1;
    while (end < order.length && tieKeys[order[end]] === tieKeys[order[start]]) end++;
    const block = order.slice(start, end);
    const shift = block.length > 1 ? (round - 1) % block.length : 0;
    result.push(...block.slice(shift), ...block.slice(0, shift));
    start = end;
  }
  return result;
}

export function beginOffseason(state, { standingsRows, archiveSeason }) {
  ensureMarket(state);
  if (state.phase !== 'season-end') return false;
  const finishedSeason = state.season;
  archiveSeason();
  const draftYear = finishedSeason + 1;
  // Ordine draft NFL dai playoff appena conclusi: va letto prima di
  // azzerare state.playoffs qui sotto.
  const { order: draftOrder, tieKeys: draftTieKeys } = draftOrderDetail(state, standingsRows);
  ensurePicks(state, [draftYear, draftYear + 1, draftYear + 2]);
  const protectionNotes = resolveProtections(state, draftYear, draftOrder);
  const random = createRandom(`${state.seed}-offseason-${draftYear}`);
  const retired = [];
  const expired = [];
  for (const team of state.teams) {
    const staying = [];
    for (const player of team.roster) {
      player.age++;
      const contract = ensureContract(player);
      // La ristrutturazione abbassa solo lo stipendio cash della
      // stagione in cui è fatta: dalla successiva torna la base,
      // mentre la quota bonus resta sul cap via bonusProration.
      if (Number.isInteger(contract.restructuredSeason)
        && contract.restructuredSeason < draftYear) {
        contract.salary = contract.baseSalary;
        delete contract.restructuredSeason;
      }
      contract.bonusProration = contract.bonusProration
        .filter((entry) => entry.season >= draftYear);
      contract.yearsLeft -= 1;
      player.injuredWeeks = 0;
      player.injuryDays = 0;
      delete player.injuryLabel;
      delete player.injuryReturnDate;
      delete player.injurySetKey;
      player.condition = clamp(Math.round(86 + random.normal() * 6), 70, 98);
      player.form = clamp(Math.round(58 + random.normal() * 12), 35, 95);
      player.morale = clamp(Math.round(66 + random.normal() * 11), 40, 95);
      const drift = player.age <= 27
        ? Math.sign(player.potential - player.overall) * random.int(0, 2)
        : -random.int(0, player.age >= 34 ? 3 : 1);
      player.overall = clamp(player.overall + drift, 45, 99);
      const retireChance = player.age >= 39 ? 0.85 : player.age >= 37 ? 0.45 : player.age >= 35 ? 0.16 : 0;
      if (random.chance(retireChance)) {
        // Quote bonus residue (anno void compreso): il giocatore
        // esce, ma il peso cap resta alla squadra come dead money.
        addDeadMoney(state, team, contract.bonusProration
          .filter((entry) => entry.season >= draftYear)
          .map((entry) => ({
            season: entry.season, amount: entry.amount, cashDue: 0,
            playerId: player.id, playerName: player.name,
            kind: entry.season >= draftYear + Math.max(0, contract.yearsLeft)
              ? 'anno-void' : 'bonus-ristrutturato',
          })));
        retired.push({ player, teamId: team.id });
        continue;
      }
      if (player.contract.yearsLeft <= 0) {
        // Scadenza: le quote oltre il contratto (anno void) non
        // spariscono col giocatore, diventano dead money sul cap
        // della squadra che le ha create, anche se firma altrove.
        addDeadMoney(state, team, contract.bonusProration
          .filter((entry) => entry.season >= draftYear)
          .map((entry) => ({
            season: entry.season, amount: entry.amount, cashDue: 0,
            playerId: player.id, playerName: player.name, kind: 'anno-void',
          })));
        player.contract.salary = salaryFor(player);
        player.contract.baseSalary = player.contract.salary;
        player.contract.bonusProration = [];
        delete player.contract.restructuredSeason;
        player.contract.yearsLeft = 0;
        expired.push({ player, teamId: team.id });
        continue;
      }
      staying.push(player);
    }
    team.roster = staying;
    // Practice squad: contratti rinnovati a basso costo, restano.
    // Si allenano a ritmo ridotto (metà della rosa): in offseason
    // stessa variazione annuale ma attenuata, niente overall congelato.
    for (const player of team.practiceSquad ?? []) {
      player.age++;
      player.injuredWeeks = 0;
      player.injuryDays = 0;
      delete player.injuryLabel;
      delete player.injuryReturnDate;
      delete player.injurySetKey;
      player.condition = clamp(Math.round(86 + random.normal() * 6), 70, 98);
      player.form = clamp(Math.round(58 + random.normal() * 12), 35, 95);
      player.morale = clamp(Math.round(66 + random.normal() * 11), 40, 95);
      const drift = player.age <= 27
        ? Math.sign(player.potential - player.overall) * random.int(0, 1)
        : -random.int(0, player.age >= 34 ? 2 : 1);
      player.overall = clamp(player.overall + drift, 45, 99);
      player.contract = { salary: 0.35, yearsLeft: 1, type: 'practice' };
    }
    for (const member of Object.values(team.staff ?? {})) member.age = Math.min(75, (member.age ?? 45) + 1);
    autoDepthChart(team, { onlyMissing: true });
  }
  // Anche i free agent invecchiano: senza, il pool cresce a dismisura
  // con giocatori congelati a età/overall di anni prima.
  const agedFreeAgents = (state.freeAgents ?? [])
    .map((player) => ({ ...player, age: (player.age ?? 30) + 1 }))
    .filter((player) => player.age < 38 && !random.chance(player.age >= 37 ? 0.45 : player.age >= 35 ? 0.16 : 0));
  state.freeAgents = [
    ...expired.map(({ player }) => player),
    ...agedFreeAgents,
  ];
  supplementFreeAgents(state);
  state.season = draftYear;
  state.phase = 'offseason-draft';
  state.week = 0;
  state.schedule = [];
  state.playoffs = {
    seeds: [], seedsByConference: { levante: [], ponente: [] },
    championId: null, finalistId: null, eliminatedRound: {},
  };
  state.lastMatch = null;
  delete state.liveMatch;
  // Pick del draft in corso: ordine per round secondo draftOrder,
  // proprietario dal registro (scambi/protezioni già applicati).
  const draftPicks = [];
  for (let round = 1; round <= DRAFT_ROUNDS; round++) {
    // Rotazione NFL a pari record nei round successivi al primo.
    draftOrderForRound(draftOrder, draftTieKeys, round)
      .forEach((originalTeamId, index) => {
        const registered = state.market.picks.find((pick) =>
          pick.year === draftYear && pick.round === round && pick.originalTeamId === originalTeamId);
        draftPicks.push({
          pickId: registered?.id ?? pickId(draftYear, round, originalTeamId),
          round, pickInRound: index + 1,
          overallPick: (round - 1) * draftOrder.length + index + 1,
          originalTeamId, ownerTeamId: registered?.ownerTeamId ?? originalTeamId,
          prospectId: null,
        });
      });
  }
  state.draft = {
    year: draftYear,
    order: draftOrder,
    tieKeys: draftTieKeys,
    picks: draftPicks,
    currentPickIndex: 0,
    prospects: generateDraftClass(state, draftYear),
    finishedSeason,
  };
  if (state.management) {
    delete state.management.lastWeeklyKey;
    delete state.management.lastStaffChangeKey;
    delete state.management.lastWeeklyReport;
  }
  const userRetired = retired.filter((item) => item.teamId === state.userTeamId);
  const userExpired = expired.filter((item) => item.teamId === state.userTeamId);
  addInbox(state, {
    id: `offseason-${draftYear}`,
    kind: 'market',
    title: `Offseason ${draftYear}: si parte dal draft`,
    // Scaduti e ritiri tuoi: un giocatore per riga, come gli
    // infortunati in Inbox; le note protezioni sono paragrafi a sé.
    body: [
      `Archiviata la ${finishedSeason}. Ordine draft NFL (non-playoff, eliminate ai turni, finalista, campione): scegli in base alle tue scelte registrate.`,
      userExpired.length ? `Contratti scaduti tuoi (ora free agent):\n${userExpired.map((i) => i.player.name).join('\n')}` : '',
      userRetired.length ? `Ritiri tuoi:\n${userRetired.map((i) => i.player.name).join('\n')}` : '',
      ...protectionNotes,
    ].filter(Boolean).join('\n\n'),
  });
  return true;
}

export function currentDraftPick(state) {
  if (state.phase !== 'offseason-draft' || !state.draft) return null;
  return state.draft.picks[state.draft.currentPickIndex] ?? null;
}

function rosterNeeds(team) {
  const counts = {};
  for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
  const needs = {};
  for (const [role, target] of ROSTER_TEMPLATE) needs[role] = Math.max(0, target - (counts[role] ?? 0));
  return needs;
}

export function cpuDraftChoice(state, team) {
  const available = state.draft.prospects.filter((prospect) => !prospect.draftedBy);
  if (!available.length) return null;
  const needs = rosterNeeds(team);
  const scores = new Map(available.map((prospect) => {
    const estimate = scoutEstimate(state, team, prospect);
    return [prospect.id, estimate.overall + (needs[prospect.role] ? 3.2 : 0)
      + (prospect.potential - prospect.overall) * 0.12];
  }));
  return [...available].sort((a, b) => scores.get(b.id) - scores.get(a.id))[0];
}

// Stipendio rookie per round 1-7 e posizione nel round: finances
// copre i round 1-5 con posizione pensata per leghe piccole, qui
// riscaliamo la posizione su 1..32 e scontiamo 6ª/7ª scelta.
export function rookieContractSalary(round, pickInRound = 1, teamCount = 32) {
  const scaledPick = 1 + (clamp(pickInRound, 1, teamCount) - 1) * 9 / Math.max(1, teamCount - 1);
  const lateRoundFactor = round === 6 ? 0.92 : round >= 7 ? 0.85 : 1;
  return Math.round(rookieSalary(clamp(round, 1, 5), scaledPick) * lateRoundFactor * 100) / 100;
}

// Chi può essere tagliato per fare posto a una scelta draft a rosa
// piena: mai sotto il minimo titolare del ruolo, salvo che il
// prospetto scelto copra proprio quel ruolo.
export function draftCutCandidates(state, team, prospect) {
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const counts = {};
  for (const candidate of team.roster) counts[candidate.role] = (counts[candidate.role] ?? 0) + 1;
  return [...team.roster]
    .filter((candidate) => counts[candidate.role] - 1 + (prospect?.role === candidate.role ? 1 : 0)
      >= (minimums[candidate.role] ?? 1))
    .sort((a, b) => a.overall - b.overall || a.name.localeCompare(b.name));
}

export function makeDraftPick(state, prospectId, cutPlayerId = null) {
  ensureMarket(state);
  const pick = currentDraftPick(state);
  if (!pick) return { ok: false, reason: 'Draft non attivo' };
  const prospect = state.draft.prospects.find((item) => item.id === prospectId && !item.draftedBy);
  if (!prospect) return { ok: false, reason: 'Prospetto non disponibile' };
  const team = state.teams.find((candidate) => candidate.id === pick.ownerTeamId);
  if (!team) return { ok: false, reason: 'Squadra non trovata' };
  let cutPlayer = null;
  if (team.roster.length >= PRESEASON_LIMIT) {
    // Rosa piena al draft (più scelte che posti): le CPU tagliano
    // l'esubero più debole, ma per la squadra dell'utente il taglio
    // lo sceglie lui: senza cutPlayerId la scelta non parte e la UI
    // apre la modale con i candidati. Niente tagli silenziosi.
    const candidates = draftCutCandidates(state, team, prospect);
    if (!candidates.length) return { ok: false, reason: 'Rosa già a 60' };
    if (team.id === state.userTeamId && !cutPlayerId) {
      return {
        ok: false, needsCut: true,
        reason: 'Rosa a 60: scegli chi tagliare per fare posto alla scelta',
        candidates,
      };
    }
    cutPlayer = cutPlayerId
      ? candidates.find((candidate) => candidate.id === cutPlayerId)
      : candidates[0];
    if (!cutPlayer) {
      return {
        ok: false, needsCut: true,
        reason: 'Quel giocatore non può essere tagliato ora: scegli un altro',
        candidates,
      };
    }
    team.roster = team.roster.filter((candidate) => candidate.id !== cutPlayer.id);
    const buyout = applyContractExit(state, team, cutPlayer, 'buyout-draft');
    cutPlayer.contract = { salary: salaryFor(cutPlayer), yearsLeft: 0, type: 'veteran' };
    cutPlayer.buyout = buyout;
    state.freeAgents.push(cutPlayer);
  }
  const { scoutNoise, scoutPotentialNoise, college, traitHint, ...player } = prospect;
  player.contract = {
    salary: rookieContractSalary(pick.round, pick.pickInRound, state.teams.length),
    yearsLeft: 4,
    type: 'rookie',
  };
  player.draftInfo = { year: state.draft.year, round: pick.round, overallPick: pick.overallPick, college };
  team.roster.push(player);
  if (team.id === state.userTeamId) {
    recordCareerEvent(state, {
      id: `draft-${state.draft.year}-${player.id}`, kind: 'draft', season: state.draft.year, week: 0,
      title: `Draft ${state.draft.year}: ${player.name} (round ${pick.round}, scelta n. ${pick.overallPick})`,
      body: `${player.role} · overall ${player.overall}${college ? ` · ${college}` : ''}.`,
      href: `#/giocatore/${encodeURIComponent(player.id)}`,
    });
  }
  prospect.draftedBy = team.id;
  pick.prospectId = prospect.id;
  pick.prospectName = prospect.name;
  const registered = state.market.picks.find((item) => item.id === pick.pickId);
  if (registered) registered.resolved = true;
  state.draft.currentPickIndex++;
  autoDepthChart(team, { onlyMissing: true });
  if (state.draft.currentPickIndex >= state.draft.picks.length) {
    finishDraft(state);
  }
  return { ok: true, pick, player, team, cutPlayer };
}

function finishDraft(state) {
  // Undrafted: entrano nel pool free agent con contratto minimo.
  const undrafted = state.draft.prospects.filter((prospect) => !prospect.draftedBy);
  for (const prospect of undrafted) {
    const { scoutNoise, scoutPotentialNoise, college, traitHint, ...player } = prospect;
    player.contract = { salary: 0.45, yearsLeft: 0, type: 'rookie' };
    state.freeAgents.push(player);
  }
  state.phase = 'offseason-free-agency';
  addInbox(state, {
    id: `free-agency-${state.season}`,
    kind: 'market',
    title: 'Draft finito: free agency unica aperta',
    body: 'Firma chi ti serve fino a 60 giocatori, poi chiudi la finestra: le CPU completano le rose e si passa ai tagli preseason 60 → 53.',
  });
}

// Simula le scelte CPU fino alla prossima scelta utente (o fine draft).
export function simulateDraftUntilUser(state) {
  const made = [];
  let guard = 0;
  while (state.phase === 'offseason-draft' && guard++ < state.draft.picks.length + 5) {
    const pick = currentDraftPick(state);
    if (!pick || pick.ownerTeamId === state.userTeamId) break;
    const team = state.teams.find((candidate) => candidate.id === pick.ownerTeamId);
    const choice = cpuDraftChoice(state, team);
    if (!choice) break;
    const result = makeDraftPick(state, choice.id);
    if (!result.ok) break;
    made.push(result);
  }
  return made;
}

export function autoDraftUserPick(state) {
  const pick = currentDraftPick(state);
  if (!pick || pick.ownerTeamId !== state.userTeamId) return null;
  const team = state.teams.find((candidate) => candidate.id === state.userTeamId);
  const choice = cpuDraftChoice(state, team);
  if (!choice) return null;
  // Solo quando la finestra draft scade senza che l'utente abbia
  // scelto: la scelta automatica taglia l'esubero più debole.
  const cutPlayerId = team.roster.length >= PRESEASON_LIMIT
    ? draftCutCandidates(state, team, choice)[0]?.id ?? null
    : null;
  return makeDraftPick(state, choice.id, cutPlayerId);
}

// ---------- Free agency ----------

// Adattamento prezzi al cap: se in lega lo spazio cap è poco, le
// richieste calano (soprattutto quelle alte), così non si accumulano
// stelle senza squadra a prezzi impossibili. A cap libero nessun
// adattamento: prezzo di mercato pieno.
export function marketPriceFactor(state) {
  if (!state || !Array.isArray(state.teams)) return 1;
  ensureEconomy(state);
  const cap = salaryCapForSeason(state);
  if (cap === null) return 1;
  const ratios = state.teams.map((team) => (cap - capPayroll(team, null, state.season)) / cap);
  const average = ratios.reduce((sum, value) => sum + value, 0) / Math.max(1, ratios.length);
  return clamp(0.8 + average * 1.05, 0.74, 1.02);
}

function askingPriceWithFactor(player, factor) {
  const base = salaryFor(player);
  if (base <= 1.2) return base;
  const weight = clamp(base / 14, 0.25, 1);
  return Math.round(clamp(base * Math.pow(factor, weight), 0.3, 36) * 100) / 100;
}

export function freeAgentAskingPrice(player, state = null) {
  if (!state) return salaryFor(player);
  return askingPriceWithFactor(player, marketPriceFactor(state));
}

// Verifica cap reale di una firma free agency allo stipendio
// `asking`: stessa identica di signFreeAgent. Non basta confrontare
// asking con lo spazio cap: contano solo i 53 cap hit più cari,
// quindi firmando il contratto più economico esce dal conteggio e
// il costo reale può essere minore dell'asking; in più il contratto
// minimo (<= 1,2 M€) è sempre firmabile e chi è già sopra cap in
// transizione può firmare se non peggiora. Badge e filtro in UI
// devono usare questa, non asking <= spazio.
export function freeAgentCapCheck(state, team, asking) {
  return checkSalaryCap(state, team,
    [...team.roster.map((item) => contractCapHit(item, state.season)), asking],
    { incomingSalary: asking });
}

export function freeAgentWithinCap(state, team, asking) {
  return freeAgentCapCheck(state, team, asking).ok;
}

export function signFreeAgent(state, teamId, playerId, years = 2) {
  ensureMarket(state);
  if (state.phase !== 'offseason-free-agency') return { ok: false, reason: 'Free agency chiusa: la finestra è unica, dopo il draft' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const index = state.freeAgents.findIndex((player) => player.id === playerId);
  if (!team || index < 0) return { ok: false, reason: 'Giocatore non disponibile' };
  if (team.roster.length >= PRESEASON_LIMIT) return { ok: false, reason: 'Rosa già a 60: taglia qualcuno in preseason' };
  const player = state.freeAgents[index];
  const salary = freeAgentAskingPrice(player, state);
  const capCheck = freeAgentCapCheck(state, team, salary);
  if (!capCheck.ok) return { ok: false, reason: capCheck.reason, capCheck };
  const signingBonus = Math.round(salary * 0.18 * 100) / 100;
  // Contratti minimi sempre firmabili: una rosa incompleta è peggio
  // del rosso, il freno cassa vale per le firme care.
  if (salary > 1.2 && team.finance.cash - signingBonus < -25) {
    return { ok: false, reason: `Cassa insufficiente: bonus firma ${formatMoney(signingBonus)}` };
  }
  state.freeAgents.splice(index, 1);
  player.contract = { salary, yearsLeft: clamp(Math.round(years) || 2, 1, 4), type: 'veteran' };
  player.morale = clamp((player.morale ?? 65) + 4, 5, 99);
  player.moraleReason = 'Nuovo contratto firmato';
  team.roster.push(player);
  addLedger(state, team, `Bonus firma ${player.name}`, -signingBonus, 'mercato');
  autoDepthChart(team, { onlyMissing: true });
  return { ok: true, player, salary, signingBonus };
}

// ---------- Rinnovi a stagione in corso ----------
// Non serve aspettare la free agency: nell'ultimo anno di contratto
// puoi proporre il rinnovo subito, da scheda giocatore o da
// Finanze -> Contratti. Il giocatore valuta stipendio offerto
// rispetto alla sua richiesta, morale, età e overall: una stella
// giovane con morale basso vuole testare il mercato, un veterano
// apprezza la sicurezza di più anni. Bonus firma immediato in
// cassa; se rifiuta, morale giù e si riprova dopo 3 giorni
// (niente tentativi a raffica ricaricando la pagina).

export function renewalEligible(state, team, player) {
  if (!team || !player || !team.roster.includes(player)) return false;
  if (player.contract?.type === 'practice') return false;
  if ((player.contract?.yearsLeft ?? 0) > 1) return false;
  return IN_SEASON_PHASES.includes(state.phase) || state.phase === 'preseason';
}

// Richiesta annua del giocatore: valore di mercato corretto da
// overall (le stelle chiedono un premio), età (giovane in crescita
// chiede di più, veterano sconta) e morale (chi sta male chiede
// di più per restare). Mai troppo sotto lo stipendio attuale.
export function renewalDemand(player, state = null) {
  const market = state ? freeAgentAskingPrice(player, state) : salaryFor(player);
  const starPremium = player.overall >= 88 ? 1.18 : player.overall >= 84 ? 1.08 : 1;
  const ageFactor = player.age <= 25 ? 1.1 : player.age >= 34 ? 0.85 : player.age >= 31 ? 0.93 : 1;
  const morale = Number.isFinite(player.morale) ? player.morale : 65;
  const moraleFactor = morale < 50 ? 1.15 : morale < 60 ? 1.07 : morale > 80 ? 0.96 : 1;
  const current = player.contract?.salary ?? 0;
  const demand = Math.max(market * starPremium * ageFactor * moraleFactor, current * 0.92);
  return Math.round(clamp(demand, 0.3, 36) * 100) / 100;
}

// Probabilità di accettazione 0..1, mostrata in chiaro in modale
// come fascia (alta/media/bassa) prima di proporre.
export function renewalAcceptanceChance(player, { salary, years, state = null } = {}) {
  const demand = renewalDemand(player, state);
  const ratio = demand > 0 ? (Number(salary) || 0) / demand : 1;
  const term = clamp(Math.round(years) || 2, 1, 4);
  const morale = Number.isFinite(player.morale) ? player.morale : 65;
  let chance = 0.52 + (ratio - 1) * 1.5 + (morale - 65) / 220;
  // Età e durata: il veterano vuole sicurezza, il giovane forte
  // non si lega a lungo a sconto.
  if (player.age >= 32) chance += term >= 2 ? 0.1 : -0.04;
  if (player.age <= 26 && player.overall >= 84) chance -= term >= 3 ? 0.1 : 0.03;
  if (player.overall >= 88 && ratio < 1) chance -= 0.12;
  if (ratio >= 1.15) chance = Math.max(chance, 0.93);
  return clamp(chance, 0.05, 0.97);
}

export function proposeRenewal(state, teamId, playerId, { salary, years } = {}) {
  ensureMarket(state);
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: rinnovi bloccati fino a fine cronaca' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const player = team?.roster.find((candidate) => candidate.id === playerId);
  if (!team || !player) return { ok: false, reason: 'Giocatore non in rosa' };
  if (!renewalEligible(state, team, player)) {
    return { ok: false, reason: (player.contract?.yearsLeft ?? 0) > 1
      ? `Contratto non in scadenza: restano ${player.contract.yearsLeft} anni, il rinnovo si propone nell'ultimo anno`
      : 'Rinnovi disponibili a stagione in corso e in preseason, nell\'ultimo anno di contratto' };
  }
  const weekKey = `${state.season}-${state.phase}-${state.week ?? 0}`;
  const today = state.calendar?.date;
  if (today && player.renewalRetryDate && diffDays(today, player.renewalRetryDate) > 0) {
    return { ok: false, reason: `Ha appena rifiutato: riprova dal ${formatDateShort(player.renewalRetryDate)}` };
  }
  if (!today && player.renewalRejectedWeek === weekKey) {
    return { ok: false, reason: 'Ha appena rifiutato: riprova dalla prossima settimana' };
  }
  const term = clamp(Math.round(years) || 2, 1, 4);
  const offer = Math.round(clamp(Number(salary) || renewalDemand(player, state), 0.3, 40) * 100) / 100;
  const signingBonus = Math.round(offer * 0.15 * 100) / 100;
  if (offer > 1.2 && team.finance.cash - signingBonus < -25) {
    return { ok: false, reason: `Cassa insufficiente: bonus firma ${formatMoney(signingBonus)}` };
  }
  const capCheck = checkSalaryCap(state, team,
    team.roster.map((item) => item.id === player.id
      ? roundMoney(offer + (contractCapHit(player, state.season) - player.contract.salary))
      : contractCapHit(item, state.season)),
    { incomingSalary: offer });
  if (!capCheck.ok) return { ok: false, reason: capCheck.reason, capCheck };
  const demand = renewalDemand(player, state);
  const chance = renewalAcceptanceChance(player, { salary: offer, years: term, state });
  player.renewalAttempts = (player.renewalAttempts ?? 0) + 1;
  const random = createRandom(`${state.seed}-rinnovo-${player.id}-${state.season}-${player.renewalAttempts}`);
  if (!random.chance(chance)) {
    player.renewalRejectedWeek = weekKey;
    if (today) player.renewalRetryDate = addDays(today, 3);
    player.morale = clamp((player.morale ?? 65) - 3, 5, 99);
    player.moraleReason = 'Rinnovo rifiutato: vuole valutare il mercato';
    addInbox(state, {
      id: `rinnovo-rifiutato-${player.id}-${weekKey}-${player.renewalAttempts}`,
      title: `Rinnovo rifiutato: ${player.name}`,
      body: `${player.name} ha rifiutato ${formatMoney(offer)}/anno per ${term} ${term === 1 ? 'anno' : 'anni'} (richiesta circa ${formatMoney(demand)}/anno). Morale in calo: riprova tra tre giorni o lascialo andare in free agency.`,
    });
    return { ok: true, accepted: false, player, salary: offer, years: term, demand, chance };
  }
  // Accettato: la durata è in stagioni oltre quella corrente
  // (yearsLeft conta anche la stagione in corso e cala a ogni
  // offseason), stipendio nuovo da subito a rate settimanali,
  // bonus firma immediato in cassa.
  player.contract = {
    salary: offer, baseSalary: offer, yearsLeft: term + 1, type: 'veteran',
    guaranteedPct: 0.5,
    bonusProration: (player.contract.bonusProration ?? [])
      .filter((entry) => entry.season >= state.season),
    // L'anno void già usato resta usato anche col rinnovo: niente
    // catene di void per rimandare il conto all'infinito.
    ...(player.contract.voidYearUsed
      ? { voidYearUsed: true, voidYearSeason: player.contract.voidYearSeason }
      : {}),
  };
  delete player.renewalRejectedWeek;
  delete player.renewalRetryDate;
  player.morale = clamp((player.morale ?? 65) + 5, 5, 99);
  player.moraleReason = 'Rinnovo firmato a stagione in corso';
  addLedger(state, team, `Bonus rinnovo ${player.name}`, -signingBonus, 'mercato');
  if (teamId === state.userTeamId) {
    recordCareerEvent(state, {
      id: `rinnovo-${player.id}-${weekKey}-${player.renewalAttempts}`, kind: 'rinnovo',
      title: `Rinnovo firmato: ${player.name}`,
      body: `${formatMoney(offer)}/anno per ${term} ${term === 1 ? 'anno' : 'anni'} oltre questa stagione.`,
      href: `#/giocatore/${encodeURIComponent(player.id)}`,
    });
  }
  addInbox(state, {
    id: `rinnovo-firmato-${player.id}-${weekKey}-${player.renewalAttempts}`,
    title: `Rinnovo firmato: ${player.name}`,
    body: `${player.name} resta: ${formatMoney(offer)}/anno per ${term} ${term === 1 ? 'anno' : 'anni'}, bonus firma ${formatMoney(signingBonus)}. Niente free agency per lui.`,
  });
  return { ok: true, accepted: true, player, salary: offer, years: term, demand, chance, signingBonus };
}

// Pool svincolati disponibile anche a stagione in corso: senza,
// a inizio carriera la lista sarebbe vuota e la practice squad
// non si potrebbe riempire firmando free agent.
export function ensureInSeasonFreeAgents(state) {
  ensureMarket(state);
  if (IN_SEASON_PHASES.includes(state.phase) || state.phase === 'preseason') {
    supplementFreeAgents(state, { practicePool: true });
  }
  return state.freeAgents;
}

export function practiceContractSalary(player, state = null) {
  return Math.round(clamp(freeAgentAskingPrice(player, state) * 0.3, 0.35, 2.5) * 100) / 100;
}

// Firma un free agent direttamente in practice squad durante la
// stagione (e in preseason): max 10, contratto practice ridotto
// rispetto alla richiesta da rosa, piccolo bonus firma in cassa.
export function signFreeAgentToPracticeSquad(state, teamId, playerId) {
  ensureInSeasonFreeAgents(state);
  if (!IN_SEASON_PHASES.includes(state.phase) && state.phase !== 'preseason') {
    return { ok: false, reason: 'In offseason firma in rosa dalla free agency: la practice squad si riempie in stagione e preseason' };
  }
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: mercato bloccato fino a fine cronaca' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const index = state.freeAgents.findIndex((player) => player.id === playerId);
  if (!team || index < 0) return { ok: false, reason: 'Giocatore non disponibile' };
  if (team.practiceSquad.length >= PRACTICE_SQUAD_LIMIT) {
    return { ok: false, reason: `Practice squad piena (${PRACTICE_SQUAD_LIMIT}/${PRACTICE_SQUAD_LIMIT}): promuovi o taglia qualcuno prima` };
  }
  const player = state.freeAgents[index];
  const salary = practiceContractSalary(player, state);
  const signingBonus = Math.round(salary * 0.1 * 100) / 100;
  if (team.finance.cash - signingBonus < -25) {
    return { ok: false, reason: `Cassa insufficiente: bonus firma ${formatMoney(signingBonus)}` };
  }
  state.freeAgents.splice(index, 1);
  player.contract = { salary, yearsLeft: 1, type: 'practice' };
  player.morale = clamp((player.morale ?? 65) + 2, 5, 99);
  player.moraleReason = 'Firmato in practice squad';
  team.practiceSquad.push(player);
  addLedger(state, team, `Bonus firma practice ${player.name}`, -signingBonus, 'mercato');
  return { ok: true, player, salary, signingBonus };
}

function cpuFillRoster(state, team, target, { limit = Infinity } = {}) {
  const random = createRandom(`${state.seed}-fa-${state.season}-${team.id}`);
  const template = Object.fromEntries(ROSTER_TEMPLATE);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  let guard = 0;
  let signed = 0;
  let supplements = 0;
  const failed = new Set();
  while (team.roster.length < target && signed < limit && guard++ < 120) {
    const counts = {};
    for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
    const missingMinimum = Object.keys(minimums).filter((role) => (counts[role] ?? 0) < minimums[role]);
    const needs = rosterNeeds(team);
    // Prezzi e spazio cap calcolati una volta per giro: col cap il
    // pool è grande e ricalcolarli per candidato rallentava la
    // chiusura free agency.
    const factor = marketPriceFactor(state);
    const cap = salaryCapForSeason(state);
    const currentCapPayroll = capPayroll(team, null, state.season);
    const sortedSalaries = team.roster
      .map((player) => contractCapHit(player, state.season))
      .sort((a, b) => b - a);
    const threshold53 = sortedSalaries[52] ?? 0;
    const capSpace = cap === null ? null : cap - currentCapPayroll;
    const candidates = [...state.freeAgents]
      .filter((player) => !failed.has(player.id))
      .filter((player) => missingMinimum.length
        ? missingMinimum.includes(player.role)
        // Niente accumulo assurdo di specialisti: tetto template+1.
        : (counts[player.role] ?? 0) < (template[player.role] ?? 3) + 1)
      .map((player) => ({ player, asking: askingPriceWithFactor(player, factor) }))
      .filter(({ asking }) => {
        // Cassa bassa: niente firme care oltre i 53, salvo ruoli
        // scoperti; sotto i 53 la rosa va comunque completata.
        if (team.roster.length >= ROSTER_LIMIT && !missingMinimum.length
          && team.finance.cash < 25 && asking > 3.5) return false;
        if (team.roster.length >= ROSTER_LIMIT && !missingMinimum.length
          && team.finance.cash < 50 && asking > 7) return false;
        if (cap === null || asking <= 1.2) return true;
        const projected = team.roster.length >= ROSTER_LIMIT
          ? currentCapPayroll + Math.max(0, asking - threshold53)
          : currentCapPayroll + asking;
        return projected <= cap + 0.001
          || (currentCapPayroll > cap + 0.001 && projected <= currentCapPayroll + 0.001);
      })
      // Punteggio precalcolato una volta per candidato: nel
      // comparatore sort, con pool da centinaia e 32 squadre, la
      // chiusura free agency diventava lentissima.
      .map((candidate) => ({
        ...candidate,
        score: effectiveOverall(candidate.player)
          + (needs[candidate.player.role] ? 5 : 0)
          - Math.max(0, candidate.asking - 7) * (capSpace !== null && capSpace < 12 ? 1.5 : 0.7)
          + random.range(0, 2),
      }))
      .sort((a, b) => b.score - a.score);
    const choice = candidates[0]?.player;
    if (!choice) {
      // Pool esaurito o tutto fuori cap: supplementa al massimo due
      // volte, poi fermati invece di gonfiare il pool all'infinito.
      if (supplements++ >= 2) break;
      supplementFreeAgents(state);
      continue;
    }
    const result = signFreeAgent(state, team.id, choice.id, random.int(1, 3));
    if (result.ok) signed++;
    else failed.add(choice.id);
  }
}

// Firma consigliati per l'utente: copre i buchi di ruolo con il
// miglior rapporto valore/prezzo, senza superare 60.
export function signRecommendedFreeAgents(state, target = 58) {
  const team = state.teams.find((candidate) => candidate.id === state.userTeamId);
  const before = team.roster.length;
  cpuFillRoster(state, team, Math.min(target, PRESEASON_LIMIT));
  return team.roster.length - before;
}

export function closeFreeAgency(state) {
  ensureMarket(state);
  if (state.phase !== 'offseason-free-agency') return false;
  supplementFreeAgents(state);
  const user = state.teams.find((team) => team.id === state.userTeamId);
  if (user.roster.length < ROSTER_LIMIT) cpuFillRoster(state, user, ROSTER_LIMIT);
  // Firme CPU a turno, una per squadra, in ordine inverso alla
  // classifica (ordine draft): in ordine di lista la prima squadra
  // prendeva ogni anno i migliori free agent e l'ultima gli scarti,
  // creando una gerarchia permanente tra le identità CPU.
  const priorityIds = (state.draft?.order ?? state.teams.map((team) => team.id))
    .filter((id) => id !== state.userTeamId);
  const targets = new Map(priorityIds.map((id) => {
    const random = createRandom(`${state.seed}-fa-target-${state.season}-${id}`);
    return [id, PRESEASON_LIMIT - random.int(0, 2)];
  }));
  let progress = true;
  let rounds = 0;
  while (progress && rounds++ < 30) {
    progress = false;
    for (const id of priorityIds) {
      const team = state.teams.find((candidate) => candidate.id === id);
      if (!team || team.roster.length >= targets.get(id)) continue;
      const before = team.roster.length;
      cpuFillRoster(state, team, targets.get(id), { limit: 1 });
      if (team.roster.length > before) progress = true;
    }
  }
  state.phase = 'preseason';
  state.week = 0;
  addInbox(state, {
    id: `preseason-${state.season}`,
    kind: 'market',
    title: 'Preseason: tagli da 60 a 53',
    body: `La tua rosa è a ${user.roster.length}. Taglia fino a 53: i tagliati possono andare in practice squad a qualsiasi età (max ${PRACTICE_SQUAD_LIMIT}), gli altri diventano free agent.`,
  });
  return true;
}


// ---------- Ristrutturazioni, buyout, dead money ----------
// La cassa compra flessibilità cap, non spazio dal nulla:
// - ristrutturazione: converti stipendio di quest'anno in bonus
//   pagato subito in cassa e spalmato sul cap sugli anni rimasti,
//   con opzione anno void (+1 anno fittizio di spalmo, dead money
//   finale dichiarato, durata vera invariata);
// - buyout: tagli pagando il garantito residuo in cassa, dead cap
//   spalmato sugli anni rimasti più le quote bonus già spalmaate;
// - salario trattenuto (scambi, sotto): il cedente continua a
//   pagare una quota, l'acquirente eredita un cap hit ridotto.

export function buyoutQuote(state, team, player) {
  ensureMarket(state);
  const contract = ensureContract(player);
  const years = Math.max(1, contract.yearsLeft || 1);
  const cash = guaranteedRemaining(player);
  const entries = [];
  if (cash > 0) {
    let allocated = 0;
    for (let offset = 0; offset < years; offset++) {
      const amount = offset === years - 1
        ? roundMoney(cash - allocated)
        : roundMoney(cash / years);
      allocated = roundMoney(allocated + amount);
      if (amount > 0) {
        entries.push({
          season: state.season + offset, amount, cashDue: 0,
          playerId: player.id, playerName: player.name, kind: 'buyout',
        });
      }
    }
  }
  for (const entry of contract.bonusProration ?? []) {
    if (entry.season >= state.season && entry.amount > 0) {
      entries.push({
        season: entry.season, amount: entry.amount, cashDue: 0,
        playerId: player.id, playerName: player.name, kind: 'bonus-ristrutturato',
      });
    }
  }
  const currentDead = roundMoney(entries
    .filter((entry) => entry.season === state.season)
    .reduce((sum, entry) => sum + entry.amount, 0));
  const capHit = contractCapHit(player, state.season);
  // Variazione reale dello spazio cap, con la regola dei primi 53:
  // in preseason gli esuberi economici fuori dai 53 cap hit più cari
  // non occupano cap finché restano in rosa, ma il loro dead money
  // entra subito quando vengono tagliati; tagliando invece un
  // contratto dentro i 53, il 54° entra nel conteggio e riduce il
  // guadagno. La previsione mostrata prima del taglio deve quindi
  // ricalcolare il monte proiettato, non fare capHit - dead money.
  const ranked = [...(team?.roster ?? [])]
    .map((candidate) => ({
      candidate,
      hit: contractCapHit(candidate, state.season),
    }))
    .sort((a, b) => b.hit - a.hit);
  const rank = ranked.findIndex((entry) => entry.candidate === player
    || entry.candidate.id === player.id);
  const countsInTop53 = rank >= 0 && rank < ROSTER_LIMIT;
  const replacementCapHit = countsInTop53 && ranked.length > ROSTER_LIMIT
    ? ranked[ROSTER_LIMIT].hit
    : 0;
  const cap = salaryCapForSeason(state);
  const capPayrollBefore = capPayroll(team, null, state.season);
  const projectedSalaries = ranked
    .filter((entry) => entry.candidate !== player && entry.candidate.id !== player.id)
    .map((entry) => entry.hit);
  const capPayrollAfter = roundMoney(
    capPayroll(team, projectedSalaries, state.season) + currentDead);
  const capSpaceBefore = roundMoney(cap - capPayrollBefore);
  const capSpaceAfter = roundMoney(cap - capPayrollAfter);
  const capSpaceDelta = roundMoney(capSpaceAfter - capSpaceBefore);
  return {
    cash, entries, currentDead, capHit,
    // capSavings resta il nome storico del campo, ma ora è la
    // variazione reale dello spazio cap (può essere negativa).
    capSavings: capSpaceDelta,
    capSpaceDelta, capSpaceBefore, capSpaceAfter,
    capPayrollBefore, capPayrollAfter,
    countsInTop53, replacementCapHit: roundMoney(replacementCapHit),
    rosterSize: ranked.length,
    futureDead: roundMoney(entries
      .filter((entry) => entry.season > state.season)
      .reduce((sum, entry) => sum + entry.amount, 0)),
  };
}

// Registra dead money e paga il buyout in cassa. Va chiamata
// mentre il contratto è ancora quello vecchio, prima di
// resettarlo per free agency/practice.
export function applyContractExit(state, team, player, kind = 'buyout') {
  const quote = buyoutQuote(state, team, player);
  addDeadMoney(state, team, quote.entries.map((entry) => ({
    ...entry, kind: entry.kind === 'buyout' ? kind : entry.kind,
  })));
  if (quote.cash > 0) {
    addLedger(state, team, `Buyout ${player.name} (garantito residuo)`,
      -quote.cash, 'mercato');
  }
  return quote;
}

export function restructureQuote(state, team, player, amount = null, { voidYear = false } = {}) {
  ensureMarket(state);
  const contract = ensureContract(player);
  const maxAmount = roundMoney(Math.max(0,
    Math.min(contract.salary - 0.55, contract.salary * 0.75)));
  const converted = amount === null || amount === undefined
    ? maxAmount
    : roundMoney(clamp(Number(amount) || 0, 0, maxAmount));
  const contractYears = Math.max(1, contract.yearsLeft || 1);
  // Anno void: un anno fittizio oltre la scadenza, usato solo per
  // spalmare il bonus. Durata vera invariata; l'ultima quota resta
  // dead money sul cap anche se il giocatore non rinnova. Massimo
  // un void per contratto e spalmo complessivo entro 5 anni.
  const useVoidYear = Boolean(voidYear);
  const spreadYears = Math.min(5, contractYears + (useVoidYear ? 1 : 0));
  const annualProration = spreadYears ? roundMoney(converted / spreadYears) : 0;
  const capHitBefore = contractCapHit(player, state.season);
  const capHitAfter = roundMoney(capHitBefore - converted + annualProration);
  const voidSeason = useVoidYear ? state.season + contractYears : null;
  const schedule = [];
  let allocated = 0;
  for (let offset = 0; offset < spreadYears; offset++) {
    const season = state.season + offset;
    const quota = offset === spreadYears - 1
      ? roundMoney(converted - allocated)
      : annualProration;
    allocated = roundMoney(allocated + quota);
    const existingQuota = (contract.bonusProration ?? [])
      .filter((entry) => entry.season === season)
      .reduce((sum, entry) => sum + entry.amount, 0);
    const isVoidSeason = useVoidYear && offset >= contractYears;
    schedule.push({
      season,
      quota,
      voidYear: isVoidSeason,
      capHit: isVoidSeason
        ? roundMoney(existingQuota + quota)
        : roundMoney((offset === 0 ? contract.salary - converted
          : (contract.baseSalary || contract.salary)) + existingQuota + quota),
    });
  }
  let reason = null;
  if (state.liveMatch) reason = 'Partita in corso: ristrutturazioni bloccate fino a fine cronaca';
  else if (!team?.roster.includes(player)) reason = 'Giocatore non in rosa';
  else if (contract.type === 'practice') reason = 'Contratto practice: niente da ristrutturare';
  else if (useVoidYear && contract.voidYearUsed) reason = 'Anno void già usato su questo contratto';
  else if (useVoidYear && contractYears >= 5) reason = 'Spalmo già al massimo di 5 anni: anno void non disponibile';
  else if (!useVoidYear && contractYears < 2) reason = 'Serve almeno un altro anno di contratto per spalmare il bonus, oppure aggiungi un anno void';
  else if (contract.restructuredSeason === state.season) reason = 'Contratto già ristrutturato in questa stagione';
  else if (maxAmount < 0.5) reason = 'Stipendio troppo basso da ristrutturare';
  else if (team.finance.cash < converted) {
    reason = `Cassa insufficiente: bonus ${formatMoney(converted)}, cassa ${formatMoney(team.finance.cash)}`;
  }
  return {
    ok: !reason, reason, amount: converted, maxAmount,
    years: spreadYears, contractYears, spreadYears,
    voidYear: useVoidYear, voidSeason,
    voidDeadMoney: useVoidYear ? (schedule.at(-1)?.quota ?? 0) : 0,
    schedule, annualProration, capHitBefore, capHitAfter,
    capSavings: roundMoney(capHitBefore - capHitAfter),
    futureCapCost: roundMoney(schedule.slice(1)
      .reduce((sum, entry) => sum + entry.quota, 0)),
  };
}

export function restructureContract(state, teamId, playerId, { amount = null, voidYear = false } = {}) {
  ensureMarket(state);
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const player = team?.roster.find((candidate) => candidate.id === playerId);
  if (!team || !player) return { ok: false, reason: 'Giocatore non in rosa' };
  const quote = restructureQuote(state, team, player, amount, { voidYear });
  if (!quote.ok) return { ok: false, reason: quote.reason, quote };
  if (quote.amount < 0.5) return { ok: false, reason: 'Importo da convertire troppo basso (minimo 0,5 M€)', quote };
  const contract = ensureContract(player);
  contract.baseSalary = contract.baseSalary || contract.salary;
  contract.salary = roundMoney(contract.salary - quote.amount);
  contract.restructuredSeason = state.season;
  if (quote.voidYear) {
    contract.voidYearUsed = true;
    contract.voidYearSeason = quote.voidSeason;
  }
  for (const entry of quote.schedule) {
    if (entry.quota > 0) {
      contract.bonusProration.push({ season: entry.season, amount: entry.quota });
    }
  }
  addLedger(state, team, `Bonus ristrutturazione ${player.name}`,
    -quote.amount, 'mercato');
  player.morale = clamp((player.morale ?? 65) + 2, 5, 99);
  player.moraleReason = 'Contratto ristrutturato con bonus immediato';
  if (teamId === state.userTeamId) {
    addInbox(state, {
      id: `ristrutturazione-${player.id}-${state.season}`,
      kind: 'market',
      title: `Contratto ristrutturato: ${player.name}`,
      body: `Convertiti ${formatMoney(quote.amount)} di stipendio in bonus pagato subito. `
        + `Cap hit ${formatMoney(quote.capHitBefore)} → ${formatMoney(quote.capHitAfter)} `
        + `(liberi ${formatMoney(quote.capSavings)} quest'anno); `
        + `quota bonus ${formatMoney(quote.annualProration)}/anno sul cap per ${quote.spreadYears} anni.`
        + (quote.voidYear
          ? ` Anno void ${quote.voidSeason}: durata invariata, ${formatMoney(quote.voidDeadMoney)} di dead money sul cap anche se non rinnova.`
          : ''),
    });
  }
  return { ok: true, player, quote };
}

// Le CPU ricche di cassa ristrutturano prima di tagliare per il
// cap: stessa regola dell'utente, niente asimmetrie nascoste.
export function restructureTeamForCap(state, team, { targetSpace = 0 } = {}) {
  ensureMarket(state);
  const moves = [];
  let guard = 0;
  while (capSummary(state, team).capSpace < targetSpace && guard++ < 8) {
    const needed = targetSpace - capSummary(state, team).capSpace;
    const candidates = [...team.roster]
      .flatMap((player) => [false, true].map((voidYear) => ({
        player, voidYear,
        quote: restructureQuote(state, team, player, null, { voidYear }),
      })))
      .filter(({ quote }) => quote.ok && quote.capSavings >= 0.5)
      // Prima la formula normale se basta a rientrare; l'anno void
      // solo quando serve più spazio (o è l'unica via, ultimo anno).
      .sort((a, b) => {
        const aEnough = a.quote.capSavings >= needed;
        const bEnough = b.quote.capSavings >= needed;
        if (aEnough !== bEnough) return aEnough ? -1 : 1;
        if (aEnough && a.voidYear !== b.voidYear) return a.voidYear ? 1 : -1;
        return b.quote.capSavings - a.quote.capSavings;
      });
    if (!candidates.length) break;
    const result = restructureContract(state, team.id, candidates[0].player.id,
      { voidYear: candidates[0].voidYear });
    if (!result.ok) break;
    moves.push(result);
  }
  return moves;
}

// ---------- Rosa e practice ----------

export function cutPlayer(state, teamId, playerId, { practiceSquad = false } = {}) {
  ensureMarket(state);
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: mercato bloccato fino a fine cronaca' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const index = team?.roster.findIndex((player) => player.id === playerId) ?? -1;
  if (!team || index < 0) return { ok: false, reason: 'Giocatore non in rosa' };
  // Mai tagliare sotto il minimo da titolari di un ruolo (es. unico
  // punter): la formazione resterebbe scoperta.
  const candidate = team.roster[index];
  const minimum = Object.fromEntries(STARTER_SLOTS)[candidate.role] ?? 1;
  const roleCount = team.roster.filter((player) => player.role === candidate.role).length;
  if (roleCount <= minimum) {
    return { ok: false, reason: `Non puoi tagliare ${candidate.name}: resterebbe scoperto il ruolo ${candidate.role}` };
  }
  if (practiceSquad && team.practiceSquad.length >= PRACTICE_SQUAD_LIMIT) {
    return { ok: false, reason: `Practice squad piena (${PRACTICE_SQUAD_LIMIT}/${PRACTICE_SQUAD_LIMIT})` };
  }
  const [player] = team.roster.splice(index, 1);
  const buyout = applyContractExit(state, team, player,
    practiceSquad ? 'buyout-practice' : 'buyout');
  let destination = 'free-agent';
  if (practiceSquad && team.practiceSquad.length < PRACTICE_SQUAD_LIMIT) {
    player.contract = { salary: 0.35, yearsLeft: 1, type: 'practice' };
    team.practiceSquad.push(player);
    destination = 'practice-squad';
  } else {
    player.contract = { salary: salaryFor(player), yearsLeft: 0, type: 'veteran' };
    state.freeAgents.push(player);
  }
  player.morale = clamp((player.morale ?? 65) - 6, 5, 99);
  player.moraleReason = destination === 'practice-squad' ? 'Tagliato in practice squad' : 'Tagliato dalla rosa';
  autoDepthChart(team, { onlyMissing: true });
  return { ok: true, player, destination, buyout };
}

export function autoCutRoster(state, teamId) {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const cuts = [];
  let guard = 0;
  while (team.roster.length > ROSTER_LIMIT && guard++ < 20) {
    const needs = rosterNeeds(team);
    const counts = {};
    for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
    const minimums = Object.fromEntries(STARTER_SLOTS);
    const cuttable = team.roster.filter((player) => counts[player.role] > (minimums[player.role] ?? 1));
    const candidate = [...(cuttable.length ? cuttable : team.roster)]
      .sort((a, b) => {
        const score = (player) => effectiveOverall(player)
          + (needs[player.role] ? 6 : 0)
          + Math.max(0, player.potential - player.overall) * 0.35
          - Math.max(0, (player.contract?.salary ?? 0) - 5) * 0.5;
        return score(a) - score(b);
      })[0];
    let result = cutPlayer(state, teamId, candidate.id, { practiceSquad: true });
    // Practice squad piena: il tagliato diventa free agent,
    // non bloccare i tagli automatici sopra i 53.
    if (!result.ok) result = cutPlayer(state, teamId, candidate.id, { practiceSquad: false });
    if (!result.ok) break;
    cuts.push(result);
  }
  return [...cuts, ...enforceSalaryCap(state, teamId)];
}

// Rientro sotto il cap a rose finali: tagli per rapporto
// qualità/prezzo; a 53, se serve, scambio con un contratto minimo
// dello stesso ruolo. A cap libero non fa nulla. La prima stagione
// è di transizione: il rientro scatta in preseason, non a metà anno.
export function enforceSalaryCap(state, teamId) {
  ensureMarket(state);
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const cap = salaryCapForSeason(state);
  if (!team || cap === null) return [];
  const moves = [];
  if (!team.isUser && team.id !== state.userTeamId) {
    moves.push(...restructureTeamForCap(state, team, { targetSpace: 0 })
      .map((result) => ({ ok: true, player: result.player, destination: 'ristrutturazione', quote: result.quote })));
  }
  let guard = 0;
  while (capPayroll(team, null, state.season) > cap + 0.001 && guard++ < 40) {
    const counts = {};
    for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
    const minimums = Object.fromEntries(STARTER_SLOTS);
    const needs = rosterNeeds(team);
    const score = (player) => effectiveOverall(player)
      + (needs[player.role] ? 6 : 0)
      + Math.max(0, (player.potential ?? player.overall) - player.overall) * 0.35
      - contractCapHit(player, state.season) * 1.25;
    const cuttable = team.roster
      .filter((player) => counts[player.role] > (minimums[player.role] ?? 1))
      .sort((a, b) => score(a) - score(b));
    if (team.roster.length > ROSTER_LIMIT && cuttable.length) {
      const candidate = cuttable[0];
      let result = cutPlayer(state, teamId, candidate.id, { practiceSquad: true });
      if (!result.ok) result = cutPlayer(state, teamId, candidate.id, { practiceSquad: false });
      if (!result.ok) break;
      moves.push(result);
      continue;
    }
    // A 53 (o ruoli al minimo): esce il contratto peggiore per
    // qualità/prezzo ed entra un minimo dello stesso ruolo.
    const candidate = [...team.roster]
      .filter((player) => contractCapHit(player, state.season) > 1.2)
      .sort((a, b) => score(a) - score(b))[0];
    if (!candidate) break;
    supplementFreeAgents(state);
    const replacement = [...state.freeAgents]
      .filter((player) => player.role === candidate.role)
      .sort((a, b) => salaryFor(a) - salaryFor(b) || b.overall - a.overall)[0];
    if (!replacement) break;
    team.roster = team.roster.filter((player) => player.id !== candidate.id);
    const buyout = applyContractExit(state, team, candidate, 'buyout-cap');
    candidate.contract = { salary: salaryFor(candidate), yearsLeft: 0, type: 'veteran' };
    candidate.morale = clamp((candidate.morale ?? 65) - 6, 5, 99);
    candidate.moraleReason = 'Tagliato per rientrare nel salary cap';
    state.freeAgents.push(candidate);
    state.freeAgents = state.freeAgents.filter((player) => player.id !== replacement.id);
    replacement.contract = { salary: 0.55, yearsLeft: 1, type: 'veteran' };
    team.roster.push(replacement);
    moves.push({ ok: true, player: candidate, replacement, destination: 'salary-cap', buyout });
    autoDepthChart(team, { onlyMissing: true });
  }
  return moves;
}

// Taglia un giocatore dalla practice squad: torna free agent e
// libera un posto per una nuova firma in stagione.
export function releasePracticePlayer(state, teamId, playerId) {
  ensureMarket(state);
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: mercato bloccato fino a fine cronaca' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const index = team?.practiceSquad.findIndex((player) => player.id === playerId) ?? -1;
  if (!team || index < 0) return { ok: false, reason: 'Giocatore non in practice squad' };
  const [player] = team.practiceSquad.splice(index, 1);
  player.contract = { salary: salaryFor(player), yearsLeft: 0, type: 'veteran' };
  player.morale = clamp((player.morale ?? 65) - 4, 5, 99);
  player.moraleReason = 'Tagliato dalla practice squad';
  state.freeAgents.push(player);
  return { ok: true, player };
}

export function promotePracticePlayer(state, teamId, playerId) {
  ensureMarket(state);
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: mercato bloccato fino a fine cronaca' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const index = team?.practiceSquad.findIndex((player) => player.id === playerId) ?? -1;
  if (!team || index < 0) return { ok: false, reason: 'Giocatore non in practice squad' };
  const limit = state.phase === 'preseason' ? PRESEASON_LIMIT : ROSTER_LIMIT;
  if (team.roster.length >= limit) return { ok: false, reason: `Rosa già a ${limit}: taglia un giocatore per fare spazio` };
  const player = team.practiceSquad[index];
  const salary = Math.round(Math.max(0.55, salaryFor(player) * 0.55) * 100) / 100;
  const capCheck = checkSalaryCap(state, team,
    [...team.roster.map((item) => contractCapHit(item, state.season)), salary],
    { incomingSalary: salary });
  if (!capCheck.ok) return { ok: false, reason: capCheck.reason, capCheck };
  team.practiceSquad.splice(index, 1);
  player.contract = { salary, yearsLeft: 1, type: 'veteran' };
  team.roster.push(player);
  autoDepthChart(team, { onlyMissing: true });
  return { ok: true, player };
}

// Manutenzione rose CPU in stagione: scambi con taglio
// corrispondente e acquisti dalla practice utente possono lasciare
// una CPU sotto i 53; il martedì promuove dalla sua practice o
// firma un free agent a contratto annuale, rispettando cap e
// minimi di ruolo. La rosa utente non viene mai toccata: i buchi
// li riempie Riccardo da Mercato.
export function maintainCpuRosters(state) {
  ensureMarket(state);
  if (!IN_SEASON_PHASES.includes(state.phase) && state.phase !== 'preseason') return [];
  if (state.liveMatch) return [];
  ensureInSeasonFreeAgents(state);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const moves = [];
  for (const team of state.teams) {
    if (team.isUser || team.id === state.userTeamId) continue;
    let guard = 0;
    while (team.roster.length < ROSTER_LIMIT && guard++ < 8) {
      const counts = {};
      for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
      const missing = Object.keys(minimums).filter((role) => (counts[role] ?? 0) < minimums[role]);
      const needs = rosterNeeds(team);
      const template = Object.fromEntries(ROSTER_TEMPLATE);
      const practice = [...(team.practiceSquad ?? [])]
        .filter((player) => !missing.length || missing.includes(player.role))
        .sort((a, b) => (effectiveOverall(b) + (needs[b.role] ? 5 : 0))
          - (effectiveOverall(a) + (needs[a.role] ? 5 : 0)))[0];
      if (practice) {
        const promoted = promotePracticePlayer(state, team.id, practice.id);
        if (promoted.ok) {
          moves.push({ teamId: team.id, playerId: practice.id, kind: 'practice' });
          continue;
        }
      }
      const candidates = [...state.freeAgents]
        .filter((player) => missing.length
          ? missing.includes(player.role)
          : (counts[player.role] ?? 0) < (template[player.role] ?? 3) + 1)
        .map((player) => ({ player, salary: freeAgentAskingPrice(player, state) }))
        .filter(({ salary }) => checkSalaryCap(state, team,
          [...team.roster.map((item) => contractCapHit(item, state.season)), salary],
          { incomingSalary: salary }).ok)
        .sort((a, b) => (effectiveOverall(b.player) + (needs[b.player.role] ? 5 : 0) - b.salary * 0.7)
          - (effectiveOverall(a.player) + (needs[a.player.role] ? 5 : 0) - a.salary * 0.7));
      const choice = candidates[0];
      if (!choice) {
        supplementFreeAgents(state, { practicePool: true });
        if (guard >= 7) break;
        continue;
      }
      const { player, salary } = choice;
      state.freeAgents = state.freeAgents.filter((candidate) => candidate.id !== player.id);
      player.contract = { salary, yearsLeft: 1, type: 'veteran' };
      player.morale = clamp((player.morale ?? 65) + 3, 5, 99);
      player.moraleReason = 'Firmato in stagione per completare la rosa';
      team.roster.push(player);
      addLedger(state, team, `Bonus firma ${player.name}`,
        -Math.round(salary * 0.1 * 100) / 100, 'mercato');
      autoDepthChart(team, { onlyMissing: true });
      moves.push({ teamId: team.id, playerId: player.id, kind: 'free-agent' });
    }
  }
  return moves;
}

// Le CPU possono "rubare" dalla practice squad utente con un'offerta:
// se accettata, il giocatore va a loro e tu incassi un indennizzo.
export function practiceSquadOffers(state) {
  ensureMarket(state);
  const user = state.teams.find((team) => team.id === state.userTeamId);
  if (!user?.practiceSquad.length || !['regular', 'preseason'].includes(state.phase)) return [];
  const random = createRandom(`${state.seed}-ps-offerte-${state.season}-${state.week}`);
  const dismissed = new Set(state.market.dismissedPracticeOffers ?? []);
  return user.practiceSquad
    .filter((player) => player.overall >= 68 && random.chance(0.4))
    .slice(0, 2)
    .map((player) => {
      const cpu = random.pick(state.teams.filter((team) => !team.isUser));
      return {
        id: `ps-offerta-${state.season}-${state.week}-${player.id}-${cpu.id}`,
        playerId: player.id, playerName: player.name, role: player.role,
        overall: player.overall, fromTeamId: cpu.id,
        compensation: Math.round((0.6 + Math.max(0, player.overall - 65) * 0.12) * 100) / 100,
      };
    })
    .filter((offer) => !dismissed.has(offer.id));
}

export function dismissPracticeOffer(state, offer) {
  ensureMarket(state);
  if (!offer?.id) return { ok: false, reason: 'Offerta non valida' };
  state.market.dismissedPracticeOffers = [
    ...new Set([...(state.market.dismissedPracticeOffers ?? []), offer.id]),
  ].slice(-40);
  return { ok: true };
}

export function acceptPracticeOffer(state, offer) {
  ensureMarket(state);
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: mercato bloccato fino a fine cronaca' };
  const user = state.teams.find((team) => team.id === state.userTeamId);
  const cpu = state.teams.find((team) => team.id === offer.fromTeamId);
  const index = user?.practiceSquad.findIndex((player) => player.id === offer.playerId) ?? -1;
  if (!user || !cpu || index < 0) return { ok: false, reason: 'Offerta non più valida' };
  const player = user.practiceSquad[index];
  const salary = Math.round(Math.max(0.6, salaryFor(player) * 0.7) * 100) / 100;
  let worst = null;
  if (cpu.roster.length >= ROSTER_LIMIT) {
    const minimums = Object.fromEntries(STARTER_SLOTS);
    const counts = {};
    for (const candidate of cpu.roster) counts[candidate.role] = (counts[candidate.role] ?? 0) + 1;
    worst = [...cpu.roster]
      .filter((candidate) => counts[candidate.role] > (minimums[candidate.role] ?? 1))
      .sort((a, b) => effectiveOverall(a) - effectiveOverall(b))[0] ?? null;
  }
  const projected = cpu.roster
    .filter((candidate) => candidate.id !== worst?.id)
    .map((candidate) => contractCapHit(candidate, state.season));
  const capCheck = checkSalaryCap(state, cpu, [...projected, salary], { incomingSalary: salary });
  if (!capCheck.ok) return { ok: false, reason: capCheck.reason, capCheck };
  if (worst) cutPlayer(state, cpu.id, worst.id);
  user.practiceSquad.splice(index, 1);
  player.contract = { salary, yearsLeft: 2, type: 'veteran' };
  cpu.roster.push(player);
  addLedger(state, user, `Indennizzo practice squad ${player.name}`, offer.compensation, 'mercato');
  addLedger(state, cpu, `Acquisto practice squad ${player.name}`, -offer.compensation, 'mercato');
  dismissPracticeOffer(state, offer);
  autoDepthChart(cpu, { onlyMissing: true });
  return { ok: true, player };
}

// ---------- Scambi ----------

function firstRoundPicksGivenAway(state, teamId) {
  return state.market.picks.filter((pick) =>
    pick.round === 1 && pick.originalTeamId === teamId && pick.ownerTeamId !== teamId
    && pick.year >= state.season && pick.year <= state.season + 3).length;
}


// Salario trattenuto: il cedente paga una quota dello stipendio
// per tutti gli anni rimasti (cash a rate + dead cap), chi riceve
// eredita cap hit e stipendio ridotti. Le quote bonus già
// spalmate restano sempre al cedente come dead money.
export function retainedSalaryPlan(state, player, pct = 0) {
  const contract = ensureContract(player);
  const share = clamp(Math.round((Number(pct) || 0) * 20) / 20, 0, 0.75);
  const years = Math.max(1, contract.yearsLeft || 1);
  const entries = [];
  for (let offset = 0; offset < years; offset++) {
    const annualBase = offset === 0 ? contract.salary : (contract.baseSalary || contract.salary);
    const amount = roundMoney(annualBase * share);
    if (amount > 0) {
      entries.push({
        season: state.season + offset, amount, cashDue: amount,
        playerId: player.id, playerName: player.name, kind: 'salario-trattenuto',
      });
    }
  }
  const prorationEntries = (contract.bonusProration ?? [])
    .filter((entry) => entry.season >= state.season && entry.amount > 0)
    .map((entry) => ({
      season: entry.season, amount: entry.amount, cashDue: 0,
      playerId: player.id, playerName: player.name, kind: 'bonus-ristrutturato',
    }));
  const total = roundMoney(entries.reduce((sum, entry) => sum + entry.amount, 0));
  return {
    pct: share,
    entries,
    prorationEntries,
    total,
    annual: entries[0]?.amount ?? 0,
    currentDead: roundMoney([...entries, ...prorationEntries]
      .filter((entry) => entry.season === state.season)
      .reduce((sum, entry) => sum + entry.amount, 0)),
    incomingCapHit: roundMoney(contract.salary * (1 - share)),
    // Il contratto alleggerito vale punti di scambio: circa 1,1
    // punti per milione trattenuto complessivo, in entrambe le
    // direzioni (chi trattiene paga, chi riceve alleggerito chiede
    // di più). Niente regali: la cassa compra valore, non lo crea.
    valueBonus: round1(total * 1.1),
  };
}

function applyRetainedSalary(state, seller, player, pct = 0) {
  const plan = retainedSalaryPlan(state, player, pct);
  addDeadMoney(state, seller, [...plan.entries, ...plan.prorationEntries]);
  const contract = ensureContract(player);
  contract.salary = roundMoney(contract.salary * (1 - plan.pct));
  contract.baseSalary = roundMoney((contract.baseSalary || contract.salary) * (1 - plan.pct));
  contract.bonusProration = [];
  // Le quote restano dead money al cedente: chi riceve parte pulito
  // e può usare il proprio anno void su questo contratto.
  delete contract.voidYearUsed;
  delete contract.voidYearSeason;
  return plan;
}

export function evaluateTrade(state, proposal) {
  ensureMarket(state);
  const { fromTeamId, toTeamId, givePlayerIds = [], receivePlayerIds = [], givePickIds = [], receivePickIds = [] } = proposal;
  const from = state.teams.find((team) => team.id === fromTeamId);
  const to = state.teams.find((team) => team.id === toTeamId);
  if (!from || !to || from.id === to.id) return { ok: false, reason: 'Squadre non valide' };
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: scambi bloccati fino a fine cronaca' };
  if (IN_SEASON_PHASES.includes(state.phase) && state.calendar?.date
    && diffDays(tradeDeadlineDate(state.season), state.calendar.date) > 0) {
    return { ok: false, reason: `Trade deadline passata (${formatDateShort(tradeDeadlineDate(state.season))}): scambi riaperti in offseason` };
  }
  const givePlayers = givePlayerIds.map((id) => from.roster.find((p) => p.id === id));
  const receivePlayers = receivePlayerIds.map((id) => to.roster.find((p) => p.id === id));
  if (givePlayers.some((p) => !p) || receivePlayers.some((p) => !p)) {
    return { ok: false, reason: 'Giocatore non trovato in rosa' };
  }
  const givePicks = givePickIds.map((id) => state.market.picks.find((p) => p.id === id && p.ownerTeamId === from.id && !p.resolved));
  const receivePicks = receivePickIds.map((id) => state.market.picks.find((p) => p.id === id && p.ownerTeamId === to.id && !p.resolved));
  if (givePicks.some((p) => !p) || receivePicks.some((p) => !p)) {
    return { ok: false, reason: 'Scelta non disponibile' };
  }
  if (!givePlayers.length && !givePicks.length) return { ok: false, reason: 'Devi offrire almeno un giocatore o una scelta' };
  if (!receivePlayers.length && !receivePicks.length) return { ok: false, reason: 'Devi chiedere almeno un giocatore o una scelta' };
  const retainedGive = givePlayers.length
    ? retainedSalaryPlan(state, givePlayers[0], proposal.retainedGivePct) : null;
  const retainedReceive = receivePlayers.length
    ? retainedSalaryPlan(state, receivePlayers[0], proposal.retainedReceivePct) : null;
  const adjustedCapHit = (player) => {
    if (givePlayers[0]?.id === player.id && retainedGive) return retainedGive.incomingCapHit;
    if (receivePlayers[0]?.id === player.id && retainedReceive) return retainedReceive.incomingCapHit;
    return contractCapHit(player, state.season);
  };
  const outgoingDead = (team) => team.id === from.id
    ? (retainedGive?.currentDead ?? 0)
    : (retainedReceive?.currentDead ?? 0);
  const rosterLimit = state.phase === 'preseason' || OFFSEASON_PHASES.includes(state.phase) ? PRESEASON_LIMIT : ROSTER_LIMIT;
  // Giocatore per sole scelte (o viceversa): chi riceve un giocatore
  // in più a rosa piena deve fare posto. Le CPU tagliano il loro
  // esubero di minor valore (dichiarato in chiaro nella valutazione);
  // per la tua squadra il taglio non è mai silenzioso: lo fai tu in
  // Mercato → Rosa, oppure includi un giocatore nello scambio.
  const correspondingReleases = [];
  const releaseFor = (team, out, incoming) => {
    const counts = {};
    for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
    for (const player of out) counts[player.role]--;
    for (const player of incoming) counts[player.role] = (counts[player.role] ?? 0) + 1;
    const minimums = Object.fromEntries(STARTER_SLOTS);
    const candidates = team.roster
      .filter((player) => !out.includes(player) && !incoming.includes(player)
        && counts[player.role] > (minimums[player.role] ?? 1))
      .map((player) => ({ player, value: playerTradeValue(player) }))
      .sort((a, b) => a.value - b.value
        || effectiveOverall(a.player) - effectiveOverall(b.player));
    // Il taglio corrispondente deve fare posto in rosa e, se
    // possibile, anche sotto il salary cap: altrimenti una squadra
    // vicina al tetto non potrebbe mai ricevere un giocatore per
    // sole scelte pur avendo un veterano esubero da tagliare.
    const capFitting = candidates.find(({ player }) => {
      const salaries = [
        ...team.roster.filter((candidate) => !out.includes(candidate) && candidate.id !== player.id)
          .map((candidate) => contractCapHit(candidate, state.season)),
        ...incoming.map((candidate) => adjustedCapHit(candidate)),
      ];
      return checkSalaryCap(state, team, salaries, {
        projectedDeadMoney: roundMoney(deadMoneyForSeason(team, state.season)
          + outgoingDead(team) + buyoutQuote(state, team, player).currentDead),
      }).ok;
    });
    return (capFitting ?? candidates[0])?.player ?? null;
  };
  for (const [team, out, incoming] of [
    [from, givePlayers, receivePlayers],
    [to, receivePlayers, givePlayers],
  ]) {
    const excess = team.roster.length - out.length + incoming.length - rosterLimit;
    if (excess <= 0) continue;
    if (team.isUser || excess > 1) {
      return {
        ok: false,
        reason: team.isUser
          ? `La tua rosa è a ${rosterLimit}: taglia prima un giocatore in Mercato → Rosa, oppure includine uno nello scambio`
          : `Lo scambio supererebbe il limite rosa di ${rosterLimit} per ${teamLabel(state, team.id)}`,
      };
    }
    const release = releaseFor(team, out, incoming);
    if (!release) {
      return { ok: false, reason: `${teamLabel(state, team.id)} non ha un esubero da tagliare per fare posto` };
    }
    correspondingReleases.push({ teamId: team.id, player: release });
  }
  const releasedIds = new Set(correspondingReleases.map((item) => item.player.id));
  // Ruolo da titolare scoperto dallo scambio (es. cedi l'unico LS
  // per una scelta): non è più un blocco secco. Se esiste un
  // sostituto vero — in practice squad o tra i free agent, con
  // posto in rosa e spazio cap — lo scambio passa e il verdetto lo
  // dichiara: le CPU si riparano subito in esecuzione, l'utente
  // sceglie lui se promuovere/firmare (mai firme silenziose sulla
  // sua squadra). Senza alternativa, blocco con motivo chiaro:
  // squadra, ruolo e cosa fare prima.
  const roleCounts = (team, out, incoming) => {
    const counts = {};
    for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
    if (out) {
      for (const player of out) counts[player.role]--;
      for (const player of incoming) counts[player.role] = (counts[player.role] ?? 0) + 1;
      for (const item of correspondingReleases) {
        if (item.teamId === team.id) counts[item.player.role]--;
      }
    }
    return counts;
  };
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const projectedSalaries = (team, out, incoming) => [
    ...team.roster.filter((player) => !out.includes(player) && !releasedIds.has(player.id))
      .map((player) => contractCapHit(player, state.season)),
    ...incoming.map((player) => adjustedCapHit(player)),
  ];
  const projectedDeadMoney = (team) => roundMoney(
    deadMoneyForSeason(team, state.season) + outgoingDead(team)
    + correspondingReleases
      .filter((item) => item.teamId === team.id)
      .reduce((sum, item) => sum + buyoutQuote(state, team, item.player).currentDead, 0));
  const replacementMoves = [];
  const usedReplacementIds = new Set();
  for (const [team, out, incoming] of [
    [from, givePlayers, receivePlayers],
    [to, receivePlayers, givePlayers],
  ]) {
    const before = roleCounts(team);
    const after = roleCounts(team, out, incoming);
    const sizeAfter = team.roster.length - out.length + incoming.length
      - correspondingReleases.filter((item) => item.teamId === team.id).length;
    const baseSalaries = projectedSalaries(team, out, incoming);
    for (const [role, min] of Object.entries(minimums)) {
      const missing = min - (after[role] ?? 0);
      if (missing <= 0 || (after[role] ?? 0) >= (before[role] ?? 0)) continue;
      for (let unit = 0; unit < missing; unit++) {
        const planned = replacementMoves.filter((move) => move.teamId === team.id);
        const plannedSalaries = planned.map((move) => move.salary);
        const fits = (salary) => sizeAfter + planned.length < rosterLimit
          && checkSalaryCap(state, team, [...baseSalaries, ...plannedSalaries, salary],
            { incomingSalary: salary, projectedDeadMoney: projectedDeadMoney(team) }).ok;
        const practice = [...(team.practiceSquad ?? [])]
          .filter((player) => player.role === role && !usedReplacementIds.has(player.id))
          .sort((a, b) => effectiveOverall(b) - effectiveOverall(a))
          .map((player) => ({
            player, kind: 'practice',
            salary: Math.round(Math.max(0.55, salaryFor(player) * 0.55) * 100) / 100,
          }))
          .find((candidate) => fits(candidate.salary));
        const freeAgent = practice ?? [...(state.freeAgents ?? [])]
          .filter((player) => player.role === role && !usedReplacementIds.has(player.id)
            && !out.includes(player) && !incoming.includes(player))
          .sort((a, b) => effectiveOverall(b) - effectiveOverall(a))
          .map((player) => ({
            player, kind: 'free-agent',
            // In stagione si firma in practice e si promuove: il
            // costo in rosa è quello da promozione, come sopra.
            salary: Math.round(Math.max(0.55, salaryFor(player) * 0.55) * 100) / 100,
          }))
          .find((candidate) => fits(candidate.salary));
        if (!freeAgent) {
          const who = team.isUser ? 'La tua squadra' : teamLabel(state, team.id);
          const hint = sizeAfter + planned.length >= rosterLimit
            ? `rosa piena a ${rosterLimit}: taglia prima un esubero per fare posto a un sostituto`
            : `nessun ${role} disponibile in practice squad o tra i free agent entro il salary cap: firma prima un sostituto o includi un ${role} nello scambio`;
          return {
            ok: false,
            reason: `${who} resterebbe senza ${role} da titolare: ${hint}`,
          };
        }
        usedReplacementIds.add(freeAgent.player.id);
        replacementMoves.push({ teamId: team.id, role, ...freeAgent });
      }
    }
  }
  const replacementNote = replacementMoves.length
    ? ` ${replacementMoves.map((move) => {
      const team = state.teams.find((candidate) => candidate.id === move.teamId);
      const name = `${move.player.name} (${move.role} ${move.player.overall})`;
      if (team?.isUser) {
        return move.kind === 'practice'
          ? `Attenzione: resteresti senza ${move.role} da titolare, promuovi ${name} dalla practice squad prima della prossima partita`
          : `Attenzione: resteresti senza ${move.role} da titolare, firma ${name} dai free agent (Mercato → Practice) e promuovilo prima della prossima partita`;
      }
      return move.kind === 'practice'
        ? `${teamLabel(state, move.teamId)} promuoverebbe ${name} dalla practice squad per coprire il ruolo`
        : `${teamLabel(state, move.teamId)} firmerebbe il free agent ${name} per coprire il ruolo`;
    }).join('; ')}.`
    : '';
  // Salary cap: entrambe le squadre devono stare sotto il tetto
  // dopo lo scambio (o non peggiorare se già sopra in transizione).
  // Per le CPU conta anche il sostituto che firmano/promuovono in
  // esecuzione; per l'utente no, perché la firma la decide lui
  // (già verificato sopra che ci starebbe).
  const cpuReplacementSalaries = (team) => (team.isUser ? []
    : replacementMoves.filter((move) => move.teamId === team.id).map((move) => move.salary));
  const fromCap = checkSalaryCap(state, from,
    [...projectedSalaries(from, givePlayers, receivePlayers), ...cpuReplacementSalaries(from)],
    {
      incomingSalary: receivePlayers.length ? Math.max(...receivePlayers.map((p) => adjustedCapHit(p))) : null,
      projectedDeadMoney: projectedDeadMoney(from),
    });
  if (!fromCap.ok) return { ok: false, reason: `${teamLabel(state, from.id)}: ${fromCap.reason}`, capCheck: fromCap };
  const toCap = checkSalaryCap(state, to,
    [...projectedSalaries(to, receivePlayers, givePlayers), ...cpuReplacementSalaries(to)],
    {
      incomingSalary: givePlayers.length ? Math.max(...givePlayers.map((p) => adjustedCapHit(p))) : null,
      projectedDeadMoney: projectedDeadMoney(to),
    });
  if (!toCap.ok) return { ok: false, reason: `${teamLabel(state, to.id)}: ${toCap.reason}`, capCheck: toCap };
  // Freno anti-svendita: max 2 prime scelte cedute in 3 anni.
  const firstsGiven = givePicks.filter((pick) => pick.round === 1).length;
  if (firstsGiven && firstRoundPicksGivenAway(state, from.id) + firstsGiven > 2) {
    return { ok: false, reason: 'Limite raggiunto: massimo 2 prime scelte cedute in 3 anni' };
  }
  const firstsReceived = receivePicks.filter((pick) => pick.round === 1).length;
  if (firstsReceived && firstRoundPicksGivenAway(state, to.id) + firstsReceived > 2) {
    return { ok: false, reason: `${teamLabel(state, to.id)} ha già ceduto 2 prime scelte in 3 anni: non può cederne altre` };
  }
  // Protezione top-3: solo su una 1ª futura della squadra che la
  // cede (è la sua assicurazione). Chiederla sulla scelta altrui
  // scontava il valore senza concedere nulla: ora vale per entrambi
  // i lati e viene davvero registrata in esecuzione.
  const protectable = (pick, owner) => pick.round === 1
    && pick.year > state.season && pick.originalTeamId === owner.id;
  const effectiveProtection = (pick, owner, protectId) => (
    protectId === pick.id && protectable(pick, owner) ? 'top3' : pick.protection ?? null);
  const giveValue = round1((retainedGive?.valueBonus ?? 0)
    + givePlayers.reduce((sum, p) => sum + playerTradeValue(p), 0)
    + givePicks.reduce((sum, p) => sum + pickValue(state, {
      ...p, protection: effectiveProtection(p, from, proposal.protectGivePickId),
    }), 0));
  const receiveValue = round1((retainedReceive?.valueBonus ?? 0)
    + receivePlayers.reduce((sum, p) => sum + playerTradeValue(p), 0)
    + receivePicks.reduce((sum, p) => sum + pickValue(state, {
      ...p, protection: effectiveProtection(p, to, proposal.protectReceivePickId),
    }), 0));
  // Parità come base, in entrambe le direzioni: chi propone non
  // paga più un premio automatico del 3% (prima l'utente doveva
  // offrire 2-3 punti in più mentre le offerte CPU arrivavano pari
  // o sotto, e venivano forzate all'accettazione). Restano solo
  // premi/sconti dichiarati di personalità e contesto:
  // ricostruzione ama le scelte, spendacciona paga per il nome e
  // non svende la sua stella, difensiva si scalda per un difensore,
  // chi vince cerca il giocatore pronto, chi perde le scelte.
  let threshold = 1;
  let thresholdReason = 'parità: basta offrire il valore chiesto';
  if (to.personality === 'ricostruzione') {
    threshold = givePicks.length ? 0.96 : 1.08;
    thresholdReason = givePicks.length
      ? 'ricostruzione: sconto se riceve scelte'
      : 'ricostruzione: senza scelte chiede un premio';
  }
  if (to.personality === 'spendacciona') {
    if (givePlayers.some((p) => p.overall >= 84)) {
      threshold = 0.96;
      thresholdReason = 'spendacciona: paga un premio per il nome';
    } else if (receivePlayers.some((p) => p.overall >= 84)) {
      threshold = 1.08;
      thresholdReason = 'spendacciona: non svende la sua stella';
    }
  }
  if (to.personality === 'difensiva'
    && givePlayers.some((p) => ['DL', 'LB', 'CB', 'S'].includes(p.role))) {
    threshold = 0.98;
    thresholdReason = 'difensiva: sconto per un difensore';
  }
  const played = (to.wins ?? 0) + (to.losses ?? 0) + (to.ties ?? 0);
  if (played >= 6 && to.wins > to.losses && givePlayers.length) {
    threshold -= 0.02;
    thresholdReason += '; in corsa playoff cerca il giocatore pronto';
  }
  if (played >= 6 && to.losses > to.wins && givePicks.length) {
    threshold -= 0.02;
    thresholdReason += '; stagione storta, preferisce le scelte';
  }
  threshold = round1(threshold * 100) / 100;
  const requiredValue = round1(receiveValue * threshold);
  const accepted = giveValue >= requiredValue;
  const retainedNote = [
    retainedGive?.pct ? `${teamLabel(state, from.id)} trattiene il ${Math.round(retainedGive.pct * 100)}% dello stipendio di ${givePlayers[0].name} (${formatMoney(retainedGive.annual)}/anno, dead cap e cash a suo carico)` : '',
    retainedReceive?.pct ? `${teamLabel(state, to.id)} trattiene il ${Math.round(retainedReceive.pct * 100)}% dello stipendio di ${receivePlayers[0].name} (${formatMoney(retainedReceive.annual)}/anno, dead cap e cash a suo carico)` : '',
  ].filter(Boolean).join('; ');
  const releaseNote = correspondingReleases.length
    ? ` ${correspondingReleases.map((item) =>
      `${teamLabel(state, item.teamId)} taglierebbe ${item.player.name} (${item.player.role} ${item.player.overall}) per fare posto`).join('; ')}.`
    : '';
  return {
    ok: true, accepted, giveValue, receiveValue, threshold,
    requiredValue, thresholdReason,
    reason: (accepted
      ? `${teamLabel(state, to.id)} accetta: offri ${giveValue}, chiedeva ${requiredValue} (${thresholdReason}).`
      : `${teamLabel(state, to.id)} rifiuta: offri ${giveValue}, servono ${requiredValue} (${thresholdReason}). Mancano ${round1(requiredValue - giveValue)} punti di valore.`)
      + (retainedNote ? ` ${retainedNote}.` : '') + releaseNote + replacementNote,
    givePlayers, receivePlayers, givePicks, receivePicks,
    correspondingReleases, replacementMoves,
    retained: { give: retainedGive, receive: retainedReceive },
    capChecks: { from: fromCap, to: toCap },
  };
}

// Testo post-scambio per inbox e cronologia: distinto dalla
// valutazione preventiva. Accettando un'offerta CPU lo scambio è
// forzato anche se, letto come proposta dell'utente, starebbe sotto
// la soglia CPU: riusare evaluation.reason scriveva "rifiuta" in un
// messaggio intitolato "concluso".
function completedTradeBody(state, evaluation, from, to) {
  const list = (items) => items.length <= 1
    ? (items[0] ?? 'nulla')
    : `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`;
  const packageLabel = (players, picks) => list([
    ...players.map((player) => `${player.name} (${player.role} ${player.overall})`),
    ...picks.map((pick) => pickLabel(state, pick)),
  ]);
  const given = packageLabel(evaluation.givePlayers, evaluation.givePicks);
  const received = packageLabel(evaluation.receivePlayers, evaluation.receivePicks);
  const exchange = from.id === state.userTeamId
    ? `Hai ceduto ${given} e ricevuto ${received}.`
    : to.id === state.userTeamId
      ? `Hai ceduto ${received} e ricevuto ${given}.`
      : `${teamLabel(state, from.id)} cede ${given}; ${teamLabel(state, to.id)} cede ${received}.`;
  const values = `Valori dei pacchetti: ${evaluation.giveValue} contro ${evaluation.receiveValue}.`;
  const releases = evaluation.correspondingReleases?.length
    ? ` ${evaluation.correspondingReleases.map((item) =>
      `${teamLabel(state, item.teamId)} ha tagliato ${item.player.name} (${item.player.role} ${item.player.overall}) per fare posto`).join('; ')}.`
    : '';
  const replacements = evaluation.replacementMoves?.length
    ? ` ${evaluation.replacementMoves.map((move) => {
      const team = state.teams.find((candidate) => candidate.id === move.teamId);
      const name = `${move.player.name} (${move.role} ${move.player.overall})`;
      if (team?.isUser) {
        return move.kind === 'practice'
          ? `Resti senza ${move.role} da titolare: promuovi ${name} dalla practice squad prima della prossima partita`
          : `Resti senza ${move.role} da titolare: firma ${name} dai free agent (Mercato → Practice) e promuovilo prima della prossima partita`;
      }
      return move.kind === 'practice'
        ? `${teamLabel(state, move.teamId)} ha promosso ${name} dalla practice squad per coprire il ruolo`
        : `${teamLabel(state, move.teamId)} ha firmato il free agent ${name} per coprire il ruolo`;
    }).join('; ')}.`
    : '';
  const retained = [
    evaluation.retained?.give?.pct
      ? `${teamLabel(state, from.id)} trattiene il ${Math.round(evaluation.retained.give.pct * 100)}% dello stipendio di ${evaluation.givePlayers[0].name} (${formatMoney(evaluation.retained.give.annual)}/anno)` : '',
    evaluation.retained?.receive?.pct
      ? `${teamLabel(state, to.id)} trattiene il ${Math.round(evaluation.retained.receive.pct * 100)}% dello stipendio di ${evaluation.receivePlayers[0].name} (${formatMoney(evaluation.retained.receive.annual)}/anno)` : '',
  ].filter(Boolean).join('; ');
  return `Scambio concluso. ${exchange} ${values}${retained ? ` ${retained}.` : ''}${releases}${replacements}`;
}

export function executeTrade(state, proposal, { force = false } = {}) {
  const evaluation = evaluateTrade(state, proposal);
  if (!evaluation.ok || (!evaluation.accepted && !force)) return evaluation;
  const from = state.teams.find((team) => team.id === proposal.fromTeamId);
  const to = state.teams.find((team) => team.id === proposal.toTeamId);
  // Salario trattenuto e quote bonus restano al cedente come dead
  // money; il giocatore viaggia col contratto alleggerito.
  if (evaluation.givePlayers[0]) {
    applyRetainedSalary(state, from, evaluation.givePlayers[0], proposal.retainedGivePct);
  }
  if (evaluation.receivePlayers[0]) {
    applyRetainedSalary(state, to, evaluation.receivePlayers[0], proposal.retainedReceivePct);
  }
  for (const player of evaluation.givePlayers) {
    from.roster = from.roster.filter((candidate) => candidate.id !== player.id);
    to.roster.push(player);
    player.morale = clamp((player.morale ?? 65) - 2, 5, 99);
    player.moraleReason = `Scambiato a ${teamLabel(state, to.id)}`;
  }
  for (const player of evaluation.receivePlayers) {
    to.roster = to.roster.filter((candidate) => candidate.id !== player.id);
    from.roster.push(player);
    player.morale = clamp((player.morale ?? 65) + 2, 5, 99);
    player.moraleReason = `Arrivato via scambio da ${teamLabel(state, to.id)}`;
  }
  for (const pick of evaluation.givePicks) {
    pick.ownerTeamId = to.id;
    // Protezione nuova solo sulla propria 1ª futura; una protezione
    // già esistente viaggia con la scelta (è dell'originale).
    if (proposal.protectGivePickId === pick.id && pick.round === 1
      && pick.year > state.season && pick.originalTeamId === from.id) {
      pick.protection = 'top3';
    }
  }
  for (const pick of evaluation.receivePicks) {
    pick.ownerTeamId = from.id;
    if (proposal.protectReceivePickId === pick.id && pick.round === 1
      && pick.year > state.season && pick.originalTeamId === to.id) {
      pick.protection = 'top3';
    }
  }
  // Tagli corrispondenti CPU per fare posto a chi arriva.
  for (const item of evaluation.correspondingReleases ?? []) {
    cutPlayer(state, item.teamId, item.player.id);
  }
  // Sostituti per ruoli da titolare scoperti: le CPU si riparano
  // subito (promozione practice o firma free agent a contratto
  // annuale, bonus 10% come la manutenzione rose). Per l'utente
  // nessuna firma automatica: l'avviso è nel messaggio concluso.
  for (const move of evaluation.replacementMoves ?? []) {
    const team = state.teams.find((candidate) => candidate.id === move.teamId);
    if (!team || team.isUser) continue;
    if (move.kind === 'practice') {
      promotePracticePlayer(state, team.id, move.player.id);
    } else {
      state.freeAgents = state.freeAgents.filter((candidate) => candidate.id !== move.player.id);
      move.player.contract = { salary: move.salary, yearsLeft: 1, type: 'veteran' };
      move.player.morale = clamp((move.player.morale ?? 65) + 3, 5, 99);
      move.player.moraleReason = 'Firmato per coprire un ruolo scoperto da uno scambio';
      team.roster.push(move.player);
      addLedger(state, team, `Bonus firma ${move.player.name}`,
        -Math.round(move.salary * 0.1 * 100) / 100, 'mercato');
    }
  }
  autoDepthChart(from, { onlyMissing: true });
  autoDepthChart(to, { onlyMissing: true });
  const completedBody = completedTradeBody(state, evaluation, from, to);
  if (from.id === state.userTeamId || to.id === state.userTeamId) {
    recordCareerEvent(state, {
      id: `scambio-${state.season}-${state.week}-${state.careerEvents?.length ?? 0}`, kind: 'scambio',
      title: `Scambio con ${teamLabel(state, (from.id === state.userTeamId ? to : from).id)} concluso`,
      body: completedBody, href: '#/mercato',
    });
  }
  state.market.tradeCounter = (state.market.tradeCounter ?? 0) + 1;
  if (from.id === state.userTeamId || to.id === state.userTeamId) {
    addInbox(state, {
      id: `scambio-${state.season}-${state.week}-${state.market.tradeCounter}`,
      kind: 'market',
      title: `Scambio con ${teamLabel(state, (from.id === state.userTeamId ? to : from).id)} concluso`,
      body: completedBody,
    });
  } else {
    // Scambi tra CPU: notizia breve solo se tocca la tua Division o
    // Conference, oppure muove una stella / una 1ª scelta. Il resto
    // della lega non deve inondare l'inbox.
    const userTeam = state.teams.find((team) => team.id === state.userTeamId);
    const nearUser = Boolean(userTeam) && [from, to].some((team) =>
      (userTeam.division && team.division === userTeam.division
        && team.conference === userTeam.conference)
      || (userTeam.conference && team.conference === userTeam.conference));
    const notable = [...evaluation.givePlayers, ...evaluation.receivePlayers]
      .some((player) => player.overall >= 84)
      || [...evaluation.givePicks, ...evaluation.receivePicks]
        .some((pick) => pick.round === 1);
    if (nearUser || notable) {
      addInbox(state, {
        id: `scambio-cpu-${state.season}-${state.week}-${state.market.tradeCounter}`,
        kind: 'market',
        title: `Scambio: ${teamLabel(state, from.id)} ↔ ${teamLabel(state, to.id)}`,
        body: completedBody,
      });
    }
  }
  return { ...evaluation, ok: true };
}

// Offerte CPU in arrivo: proposte già valutate come accettabili per
// loro, sta a te decidere se il prezzo ti conviene. Le CPU guardano
// tutta la tua rosa (non solo i migliori): chi ha un bisogno vero in
// un reparto chiama per quel giocatore, e il pacchetto è costruito
// sul suo valore — sole scelte, giocatore contro giocatore o misto —
// senza mai diventare un regalo (rapporto valori tenuto in fascia).
function tradeTargetWeight(state, cpu, target, groups = null) {
  const sameRole = groups?.get(target.role)
    ?? cpu.roster.filter((player) => player.role === target.role)
      .sort((a, b) => b.overall - a.overall);
  const starterCount = Object.fromEntries(STARTER_SLOTS)[target.role] ?? 1;
  const weakestStarter = sameRole[starterCount - 1]?.overall ?? 55;
  const firstBackup = sameRole[starterCount]?.overall ?? 55;
  let weight = 1; // base: chiunque in rosa può ricevere una chiamata
  if (target.overall >= weakestStarter + 3) weight += 5;
  else if (target.overall >= weakestStarter) weight += 3;
  else if (target.overall >= firstBackup) weight += 1.5;
  else weight += 0.3;
  if (cpu.personality === 'ricostruzione') {
    if (target.age <= 26) weight += 2;
    if ((target.potential ?? target.overall) - target.overall >= 6) weight += 1.5;
    if (target.age >= 31) weight *= 0.45;
  }
  if (cpu.personality === 'spendacciona' && target.overall >= 84) weight += 4;
  if (cpu.personality === 'difensiva'
    && ['DL', 'LB', 'CB', 'S'].includes(target.role)) weight += 2;
  const played = (cpu.wins ?? 0) + (cpu.losses ?? 0) + (cpu.ties ?? 0);
  if (played >= 6 && cpu.wins > cpu.losses && target.overall >= weakestStarter) weight += 1.5;
  if (played >= 6 && cpu.losses > cpu.wins && target.age >= 30) weight *= 0.6;
  if ((target.injuryDays ?? 0) > 14) weight *= 0.4;
  // Le stelle si muovono di rado, la rotazione spesso, ma nessuno è
  // fuori dal mercato; i profili da fondo rosa attirano poche
  // chiamate, come nella realtà.
  weight *= clamp(26 / (playerTradeValue(target) + 12), 0.45, 1.4);
  weight *= clamp((target.overall - 54) / 18, 0.25, 1.6);
  return Math.max(0.05, weight);
}

function pickSubsets(picks, maxSize = 3) {
  const subsets = [];
  const walk = (start, chosen) => {
    if (chosen.length) subsets.push([...chosen]);
    if (chosen.length >= maxSize) return;
    for (let i = start; i < picks.length; i++) {
      chosen.push(picks[i]);
      walk(i + 1, chosen);
      chosen.pop();
    }
  };
  walk(0, []);
  return subsets;
}

// Costruisce il pacchetto CPU più vicino al valore desiderato.
// Tipi realistici: sole scelte (il caso classico per rotazione e
// veterani), giocatore contro giocatore, giocatore + scelte.
function buildOfferPackage(state, cpu, user, target, random) {
  const targetValue = playerTradeValue(target);
  // Prezzo che la CPU è disposta a pagare: dalla parità in su, come
  // per le proposte dell'utente. Piccolo premio se è spendacciona
  // davanti al nome; in ricostruzione un veterano vale un filo meno,
  // ma mai sotto il 98% del valore del giocatore chiesto.
  let ratio = random.range(1, 1.04);
  if (cpu.personality === 'spendacciona' && target.overall >= 84) ratio += 0.03;
  if (cpu.personality === 'ricostruzione' && target.age >= 30) ratio = Math.max(0.98, ratio - 0.02);
  const desired = targetValue * ratio;
  const cpuPicks = teamPicks(state, cpu.id);
  const pickValues = new Map(cpuPicks.map((pick) => [pick.id, pickValue(state, pick)]));
  const playerValues = new Map(cpu.roster.map((player) => [player.id, playerTradeValue(player)]));
  const pickOptions = pickSubsets(cpuPicks).map((picks) => ({
    player: null, picks,
    value: picks.reduce((sum, pick) => sum + pickValues.get(pick.id), 0),
    kind: 'scelte',
  }));
  // Giocatori cedibili dalla CPU: esuberi, veterani, contratti in
  // scadenza. La sua stella si muove solo per un'altra stella.
  const surplusById = surplusScores(cpu);
  const surplusScoreOf = (player) => surplusById.get(player.id)?.score ?? 0;
  const cpuPlayers = [...cpu.roster]
    .filter((player) => targetValue >= 34 || playerValues.get(player.id) <= targetValue * 1.35 + 4)
    .sort((a, b) => surplusScoreOf(b) - surplusScoreOf(a));
  const playerOptions = cpuPlayers.map((player) => ({
    player, picks: [], value: playerValues.get(player.id), kind: 'giocatore',
  }));
  const mixedOptions = [];
  const affordablePicks = cpuPicks.filter((pick) => pickValues.get(pick.id) <= desired * 1.1);
  const affordableSubsets = pickSubsets(affordablePicks, 2);
  for (const player of cpuPlayers.slice(0, 10)) {
    if (playerValues.get(player.id) >= desired * 1.1) continue;
    for (const picks of affordableSubsets) {
      mixedOptions.push({
        player, picks,
        value: playerValues.get(player.id)
          + picks.reduce((sum, pick) => sum + pickValues.get(pick.id), 0),
        kind: 'misto',
      });
    }
  }
  // Peso dei tipi secondo profilo: rotazione/veterano → scelte;
  // stella → misto; specialisti → scambio alla pari. Il bonus sulle
  // sole scelte le porta a circa il 65% delle offerte CPU (taratura
  // su simulazioni in massa, ritarata il 2026-12-20 dopo il rialzo
  // dei valori scelta 2ª-7ª, che da solo le faceva scendere al 54%).
  const specialist = ['K', 'P', 'LS'].includes(target.role);
  const kindBonus = specialist
    ? { scelte: 3.3, giocatore: 0, misto: 2.5 }
    : targetValue >= 34
      ? { scelte: 1.9, giocatore: 2.2, misto: 0 }
      : cpu.personality === 'ricostruzione' || target.age >= 29
        ? { scelte: 0.45, giocatore: 3.2, misto: 3.8 }
        : { scelte: 0.45, giocatore: 2.6, misto: 3.2 };
  const scored = [...pickOptions, ...playerOptions, ...mixedOptions]
    .map((option) => {
      // Guardrail anti-regalo e anti-svendita: fuori fascia, scartato.
      const offerRatio = option.value / targetValue;
      if (offerRatio < 0.95 || offerRatio > 1.08) return null;
      // Una 1ª scelta per un giocatore di rotazione non è realistica.
      if (targetValue < 26 && option.picks.some((pick) => pick.round === 1)) return null;
      let score = Math.abs(option.value - desired) + kindBonus[option.kind]
        + option.picks.length * 0.35;
      if (option.player) score -= surplusScoreOf(option.player) * 0.5;
      return { ...option, score };
    })
    .filter(Boolean)
    .sort((a, b) => a.score - b.score);
  // Tra i pacchetti quasi equivalenti la CPU sceglie con un po' di
  // varietà, poi si verifica che lo scambio sia davvero eseguibile
  // (rosa, ruoli, cap, freno prime scelte).
  for (const option of scored.slice(0, 8)) {
    const proposal = {
      fromTeamId: user.id, toTeamId: cpu.id,
      givePlayerIds: [target.id],
      receivePlayerIds: option.player ? [option.player.id] : [],
      givePickIds: [], receivePickIds: option.picks.map((pick) => pick.id),
    };
    const evaluation = evaluateTrade(state, proposal);
    if (!evaluation.ok) continue;
    return { ...option, proposal, evaluation };
  }
  return null;
}


// ---------- Scambi CPU-CPU ----------
// La lega si muove anche senza di te: 0-2 scambi per tornata
// settimanale, pacchetti equilibrati (rapporto valori 0.9-1.1,
// accettati dalla valutazione normale, mai forzati), niente regali.
// Chiamata dalla chiusura del martedì in stagione regolare: la
// chiave settimana/data la rende idempotente, richiami nella stessa
// tornata non generano altri scambi.

function normalizeTradeRandom(random, seedKey) {
  if (typeof random === 'function') {
    const next = () => clamp(Number(random()) || 0, 0, 0.999999);
    return {
      next,
      range: (min, max) => min + next() * (max - min),
      int: (min, max) => Math.floor(min + next() * (max - min + 1)),
      chance: (probability) => next() < probability,
      pick: (items) => items[Math.floor(next() * items.length)],
    };
  }
  if (random && typeof random.next === 'function') {
    const next = () => clamp(Number(random.next()) || 0, 0, 0.999999);
    return {
      next,
      range: random.range?.bind(random) ?? ((min, max) => min + next() * (max - min)),
      int: random.int?.bind(random) ?? ((min, max) => Math.floor(min + next() * (max - min + 1))),
      chance: random.chance?.bind(random) ?? ((probability) => next() < probability),
      pick: random.pick?.bind(random) ?? ((items) => items[Math.floor(next() * items.length)]),
    };
  }
  return createRandom(random ?? seedKey);
}

function roleGroups(team) {
  const groups = new Map();
  for (const player of team.roster) {
    if (!groups.has(player.role)) groups.set(player.role, []);
    groups.get(player.role).push(player);
  }
  for (const group of groups.values()) group.sort((a, b) => b.overall - a.overall);
  return groups;
}

function surplusScores(team) {
  const scores = new Map();
  const starterCounts = Object.fromEntries(STARTER_SLOTS);
  for (const [role, group] of roleGroups(team)) {
    const starterCount = starterCounts[role] ?? 1;
    group.forEach((player, rank) => {
      let score = rank >= starterCount ? 3 : rank === starterCount - 1 ? 1 : 0;
      if (player.age >= 30) score += 1;
      if ((player.contract?.yearsLeft ?? 2) <= 1) score += 1;
      scores.set(player.id, { score, rank, starterCount });
    });
  }
  return scores;
}

function weakestStarters(team) {
  const weakest = {};
  const groups = roleGroups(team);
  for (const [role, count] of STARTER_SLOTS) {
    weakest[role] = groups.get(role)?.[count - 1]?.overall ?? 55;
  }
  return weakest;
}

function pickSubsetOptions(state, teamId, cache) {
  if (!cache.has(teamId)) {
    const picks = teamPicks(state, teamId);
    const values = new Map(picks.map((pick) => [pick.id, pickValue(state, pick)]));
    cache.set(teamId, pickSubsets(picks).map((subset) => ({
      picks: subset,
      value: subset.reduce((sum, pick) => sum + values.get(pick.id), 0),
    })));
  }
  return cache.get(teamId);
}

// Un candidato equilibrato buyer->seller, o null. Il buyer cerca un
// miglioramento vero (titolare debole o buco in rosa), il seller
// cede un esubero/veterano/in scadenza o è in ricostruzione; il
// pacchetto (scelte, giocatore, misto) sta in rapporto 0.92-1.08.
function findCpuTradeCandidate(state, buyer, seller, random, pickCache) {
  const buyerWeakest = weakestStarters(buyer);
  const sellerWeakest = weakestStarters(seller);
  const buyerCounts = {};
  for (const player of buyer.roster) buyerCounts[player.role] = (buyerCounts[player.role] ?? 0) + 1;
  const template = Object.fromEntries(ROSTER_TEMPLATE);
  const sellerSurplus = surplusScores(seller);
  const buyerSurplus = surplusScores(buyer);
  const sellerPlayed = (seller.wins ?? 0) + (seller.losses ?? 0);
  const sellerLosing = sellerPlayed >= 4 && (seller.losses ?? 0) > (seller.wins ?? 0);
  const buyerPlayed = (buyer.wins ?? 0) + (buyer.losses ?? 0) + (buyer.ties ?? 0);
  const buyerWinning = buyerPlayed >= 4 && (buyer.wins ?? 0) > (buyer.losses ?? 0);
  const targets = seller.roster
    .filter((player) => !['K', 'P', 'LS'].includes(player.role)
      && player.overall >= 69 && player.overall < 86
      && (player.injuryDays ?? 0) <= 14)
    .map((player) => {
      const value = playerTradeValue(player);
      const improvement = player.overall - (buyerWeakest[player.role] ?? 55);
      const depthNeed = (buyerCounts[player.role] ?? 0) < (template[player.role] ?? 3);
      const surplus = sellerSurplus.get(player.id);
      const willing = surplus.score >= 2 || player.age >= 29
        || (player.contract?.yearsLeft ?? 2) <= 1
        || seller.personality === 'ricostruzione' || sellerLosing;
      const protectedStar = surplus.rank === 0 && player.overall >= 83 && !sellerLosing;
      const useful = improvement >= 2 || (depthNeed && improvement >= -2)
        || (surplus.score >= 3 && improvement >= 0);
      return { player, value, improvement, depthNeed, surplus, willing, protectedStar, useful };
    })
    .filter((item) => item.value >= 5 && item.value <= 46
      && item.willing && item.useful && !item.protectedStar)
    .sort((a, b) => (b.improvement + b.surplus.score + random.range(0, 3))
      - (a.improvement + a.surplus.score + random.range(0, 3)));
  for (const target of targets.slice(0, 3)) {
    const targetValue = target.value;
    const inBand = (value) => value / targetValue >= 0.92 && value / targetValue <= 1.08;
    const options = [];
    // Sole scelte: niente 1ª per un giocatore di rotazione.
    const pickOption = pickSubsetOptions(state, buyer.id, pickCache)
      .filter((option) => inBand(option.value)
        && (targetValue >= 28 || option.picks.every((pick) => pick.round !== 1)))
      .sort((a, b) => Math.abs(a.value - targetValue) + a.picks.length * 0.3
        - (Math.abs(b.value - targetValue) + b.picks.length * 0.3))[0];
    if (pickOption) options.push({ kind: 'scelte', players: [], picks: pickOption.picks, value: pickOption.value });
    // Giocatore contro giocatore: esubero del buyer che al seller
    // serve almeno quanto il ceduto (o lo rimpiazza nello stesso ruolo).
    const buyerPlayers = buyer.roster
      .filter((player) => !['K', 'P', 'LS'].includes(player.role)
        && (buyerSurplus.get(player.id).score >= 1 || player.age >= 29
          || (player.contract?.yearsLeft ?? 2) <= 1))
      .map((player) => ({ player, value: playerTradeValue(player) }));
    const playerOption = buyerPlayers
      .filter(({ player, value }) => inBand(value)
        && (player.role === target.player.role
          || player.overall >= (sellerWeakest[player.role] ?? 55)))
      .sort((a, b) => Math.abs(a.value - targetValue) - Math.abs(b.value - targetValue))[0];
    if (playerOption) {
      options.push({ kind: 'giocatore', players: [playerOption.player], picks: [], value: playerOption.value });
    }
    // Misto: esubero + una scelta a pareggio.
    let mixedOption = null;
    const buyerPicks = teamPicks(state, buyer.id)
      .map((pick) => ({ pick, value: pickValue(state, pick) }));
    for (const { player, value } of buyerPlayers) {
      if (value >= targetValue * 0.95) continue;
      for (const { pick, value: pickVal } of buyerPicks) {
        const total = value + pickVal;
        if (!inBand(total)) continue;
        if (targetValue < 28 && pick.round === 1) continue;
        if (!mixedOption || Math.abs(total - targetValue) < Math.abs(mixedOption.value - targetValue)) {
          mixedOption = { kind: 'misto', players: [player], picks: [pick], value: total };
        }
      }
    }
    if (mixedOption) options.push(mixedOption);
    if (!options.length) continue;
    // Peso dei tipi: chi ricostruisce/perde vuole scelte, chi ha un
    // buco vuole il giocatore; il contender paga volentieri in scelte.
    const weights = options.map((option) => {
      if (option.kind === 'scelte') {
        return 1.6 + (seller.personality === 'ricostruzione' || sellerLosing ? 1.6 : 0)
          + (buyerWinning ? 0.8 : 0);
      }
      if (option.kind === 'giocatore') return 1.4;
      return 1.2;
    });
    let roll = random.next() * weights.reduce((sum, weight) => sum + weight, 0);
    let chosen = options[options.length - 1];
    for (let i = 0; i < options.length; i++) {
      roll -= weights[i];
      if (roll <= 0) { chosen = options[i]; break; }
    }
    const packageLabel = [
      ...chosen.players.map((player) => `${player.name} (${player.role} ${player.overall})`),
      ...chosen.picks.map((pick) => pickLabel(state, pick)),
    ].join(' + ');
    return {
      proposal: {
        fromTeamId: buyer.id, toTeamId: seller.id,
        givePlayerIds: chosen.players.map((player) => player.id),
        givePickIds: chosen.picks.map((pick) => pick.id),
        receivePlayerIds: [target.player.id],
        receivePickIds: [],
      },
      kind: chosen.kind,
      summary: `${teamLabel(state, buyer.id)} acquisisce ${target.player.name} `
        + `(${target.player.role} ${target.player.overall}) da ${teamLabel(state, seller.id)} per ${packageLabel}.`,
    };
  }
  return null;
}

export function generateCpuCpuTrades(state, { random = null, force = false, maxTrades = 2 } = {}) {
  ensureMarket(state);
  if (!['regular', 'preseason'].includes(state.phase) || state.liveMatch) return [];
  const today = state.calendar?.date ?? null;
  // Trade deadline (martedì dopo la settimana 9): dopo, niente scambi
  // nemmeno tra CPU fino all'offseason.
  if (state.phase === 'regular' && today
    && diffDays(tradeDeadlineDate(state.season), today) > 0) return [];
  // Preseason: una sola tornata per stagione; regular: chiave sulla
  // data del martedì di chiusura (o settimana senza calendario).
  const key = state.phase === 'preseason'
    ? `${state.season}-preseason`
    : `${state.season}-${state.phase}-${today ?? state.week ?? 0}`;
  if (!force && state.market.cpuCpuTradesKey === key) return [];
  state.market.cpuCpuTradesKey = key;
  const rng = normalizeTradeRandom(random, `${state.seed}-cpu-cpu-${key}`);
  const cap = clamp(Math.round(maxTrades) || 0, 0, 2);
  if (!cap) return [];
  // 0-2 scambi a tornata; vicino alla deadline il mercato si scalda.
  const daysToDeadline = today && state.phase === 'regular'
    ? diffDays(today, tradeDeadlineDate(state.season)) : 99;
  const roll = rng.next();
  const quietBelow = state.phase === 'preseason' ? 0.5 : daysToDeadline <= 7 ? 0.18 : 0.35;
  const oneBelow = state.phase === 'preseason' ? 0.9 : daysToDeadline <= 7 ? 0.62 : 0.8;
  const target = Math.min(cap, roll < quietBelow ? 0 : roll < oneBelow ? 1 : 2);
  if (!target) return [];
  const cpuTeams = state.teams.filter((team) => !team.isUser && team.id !== state.userTeamId);
  if (cpuTeams.length < 2) return [];
  const pickCache = new Map();
  const involved = new Set();
  const trades = [];
  let attempts = 0;
  let evaluations = 0;
  while (trades.length < target && attempts < 160 && evaluations < 48) {
    attempts++;
    const available = cpuTeams.filter((team) => !involved.has(team.id));
    if (available.length < 2) break;
    const buyer = rng.pick(available);
    const seller = rng.pick(available.filter((team) => team.id !== buyer.id));
    const candidate = findCpuTradeCandidate(state, buyer, seller, rng, pickCache);
    if (!candidate) continue;
    evaluations++;
    let evaluation = evaluateTrade(state, candidate.proposal);
    // Contratto pesante che non entra nel cap del buyer: il seller
    // può trattenere metà stipendio, pagato in dead cap/cash e
    // conteggiato nel valore. Assorbire contratti in cambio di
    // scelte diventa una strategia vera anche tra CPU.
    if ((!evaluation.ok || !evaluation.accepted)
      && (candidate.proposal.receivePlayerIds?.length)) {
      const target = seller.roster.find((player) =>
        player.id === candidate.proposal.receivePlayerIds[0]);
      if (target && (target.contract?.salary ?? 0) >= 6) {
        const retainedProposal = { ...candidate.proposal, retainedReceivePct: 0.5 };
        const retainedEvaluation = evaluateTrade(state, retainedProposal);
        if (retainedEvaluation.ok && retainedEvaluation.accepted) {
          candidate.proposal = retainedProposal;
          evaluation = retainedEvaluation;
        }
      }
    }
    if (!evaluation.ok || !evaluation.accepted) continue;
    const ratio = evaluation.receiveValue > 0
      ? evaluation.giveValue / evaluation.receiveValue : 0;
    if (ratio < 0.9 || ratio > 1.1) continue;
    // Esecuzione senza force: cap, rose, ruoli e deadline sono già
    // stati verificati dalla valutazione e vengono riverificati qui.
    const result = executeTrade(state, candidate.proposal);
    if (!result.ok) continue;
    involved.add(buyer.id);
    involved.add(seller.id);
    trades.push({
      ...candidate.proposal,
      kind: candidate.kind,
      giveValue: evaluation.giveValue,
      receiveValue: evaluation.receiveValue,
      ratio: Math.round(ratio * 100) / 100,
      summary: candidate.summary,
    });
  }
  return trades;
}

export function generateTradeOffers(state, { force = false } = {}) {
  ensureMarket(state);
  // Offerte solo in stagione regolare (martedì, prima della deadline)
  // e in preseason: in playoff/offseason non devono comparire offerte
  // poi inaccettabili per deadline passata.
  if (!['regular', 'preseason'].includes(state.phase)) return state.market.tradeOffers;
  const today = state.calendar?.date;
  // Offerte scadute: via, senza avvisi silenziosi in pagina.
  if (today) {
    state.market.tradeOffers = state.market.tradeOffers.filter(
      (offer) => !offer.expiresDate || diffDays(today, offer.expiresDate) >= 0);
  }
  const key = state.phase === 'preseason'
    ? `${state.season}-preseason`
    : `${state.season}-${state.week}`;
  if (state.market.tradeOffersKey === key) return state.market.tradeOffers;
  // In stagione le offerte arrivano il martedì e scadono il venerdì;
  // dopo la trade deadline non ne arrivano più.
  if (!force && today && state.phase === 'regular') {
    if (weekday(today) !== 2) return state.market.tradeOffers;
    if (diffDays(tradeDeadlineDate(state.season), today) > 0) return state.market.tradeOffers;
  }
  state.market.tradeOffersKey = key;
  const user = state.teams.find((team) => team.id === state.userTeamId);
  const random = createRandom(`${state.seed}-offerte-${key}`);
  const offers = [];
  const targetedIds = new Set();
  const cpuOrder = [...state.teams.filter((team) => !team.isUser)]
    .sort(() => random.next() - 0.5);
  for (const cpu of cpuOrder) {
    if (offers.length >= 3 || !random.chance(0.5)) continue;
    // Tutta la rosa è sul mercato: scelta pesata per bisogno CPU,
    // età/personalità e rarità del profilo. Qualche tentativo per
    // trovare un pacchetto eseguibile, senza insistere sullo stesso.
    let built = null;
    let target = null;
    for (let attempt = 0; attempt < 6 && !built; attempt++) {
      const pool = user.roster.filter((player) => !targetedIds.has(player.id));
      if (!pool.length) break;
      const cpuGroups = roleGroups(cpu);
      const weights = pool.map((player) => tradeTargetWeight(state, cpu, player, cpuGroups));
      let roll = random.next() * weights.reduce((sum, weight) => sum + weight, 0);
      target = pool[pool.length - 1];
      for (let i = 0; i < pool.length; i++) {
        roll -= weights[i];
        if (roll <= 0) { target = pool[i]; break; }
      }
      built = buildOfferPackage(state, cpu, user, target, random);
      if (!built) targetedIds.add(target.id);
    }
    if (!built || !target) continue;
    targetedIds.add(target.id);
    let { proposal, evaluation } = built;
    // A volte la CPU trattiene un quarto dello stipendio del
    // giocatore che ti manda, se è pesante: lo paghi in valore
    // pacchetto, ma il cap hit che erediti è ridotto.
    if (built.player && (built.player.contract?.salary ?? 0) >= 7
      && random.chance(0.35)) {
      const retainedProposal = { ...proposal, retainedReceivePct: 0.25 };
      const retainedEvaluation = evaluateTrade(state, retainedProposal);
      if (retainedEvaluation.ok) {
        proposal = retainedProposal;
        evaluation = retainedEvaluation;
      }
    }
    const releaseNote = evaluation.correspondingReleases?.length
      ? ` (${evaluation.correspondingReleases.map((item) =>
        `${teamLabel(state, item.teamId)} taglierebbe ${item.player.name} per fare posto`).join('; ')})`
      : '';
    offers.push({
      id: `offerta-${key}-${cpu.id}`,
      fromTeamId: cpu.id,
      givePlayerIds: proposal.givePlayerIds,
      receivePlayerIds: proposal.receivePlayerIds,
      givePickIds: proposal.givePickIds,
      receivePickIds: proposal.receivePickIds,
      retainedReceivePct: proposal.retainedReceivePct ?? 0,
      kind: built.kind,
      offerValue: evaluation.receiveValue,
      targetValue: evaluation.giveValue,
      createdDate: today ?? null,
      expiresDate: today ? addDays(today, 3) : null,
      summary: `${teamLabel(state, cpu.id)} offre ${proposal.retainedReceivePct
        ? `(trattiene il ${Math.round(proposal.retainedReceivePct * 100)}% dello stipendio) ` : ''}${[
        built.player ? `${built.player.name} (${built.player.role} ${built.player.overall})` : '',
        ...built.picks.map((pick) => pickLabel(state, pick)),
      ].filter(Boolean).join(' + ')} per ${target.name} (${target.role} ${target.overall}).${releaseNote}`,
    });
  }
  state.market.tradeOffers = offers;
  return offers;
}

export function marketStatus(state) {
  ensureMarket(state);
  const user = state.teams.find((team) => team.id === state.userTeamId);
  return {
    phase: state.phase,
    rosterSize: user.roster.length,
    practiceSquadSize: user.practiceSquad.length,
    freeAgents: state.freeAgents.length,
    picks: teamPicks(state, state.userTeamId).length,
    draftPick: currentDraftPick(state),
    cash: user.finance.cash,
    ...capSummary(state, user),
  };
}

export { formatMoney };
