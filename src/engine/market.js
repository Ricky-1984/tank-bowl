// Mercato (fase 4): draft 5 round con scouting imperfetto, free
// agency unica dopo il draft, scambi con scelte future e protezione
// top-3, tagli preseason 60 -> 53 e practice squad.
// Nessuna grafica: la UI mostra tab/modali, qui restano le regole.
import { createRandom } from '../utils/random.js';
import { recordCareerEvent } from './career-history.js';
import { FIRST_NAMES, HAIR_COLORS, HAIR_STYLES, LAST_NAMES, PERSONALITIES, SKIN_TONES } from '../data/names.js';
import { STARTER_SLOTS, autoDepthChart, effectiveOverall, ensureManagement } from './management.js';
import { ROSTER_TEMPLATE } from './team-generator.js';
import {
  addLedger, capPayroll, capSummary, checkSalaryCap, ensureContract,
  ensureEconomy, ensureFinances, formatMoney, rookieSalary, salaryCapForSeason,
  salaryFor,
} from './finances.js';
import { addDays, diffDays, formatDateShort, tradeDeadlineDate, weekday } from './calendar.js';

export const DRAFT_ROUNDS = 5;
export const ROSTER_LIMIT = 53;
export const PRESEASON_LIMIT = 60;
export const PRACTICE_SQUAD_LIMIT = 8;
export const OFFSEASON_PHASES = ['offseason-draft', 'offseason-free-agency', 'preseason'];
export const IN_SEASON_PHASES = ['regular', 'wildcard', 'semifinal', 'final'];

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
  const fingerprint = state.teams.map((team) =>
    `${team.roster.length}:${team.wins ?? 0}-${team.losses ?? 0}:${
      team.roster.reduce((sum, player) => sum + player.overall, 0)}`).join('|');
  const cached = strengthCache.get(state);
  if (cached?.fingerprint === fingerprint) return cached.strengths;
  const strengths = new Map(state.teams.map((team) => [team.id, teamStrength(team)]));
  strengthCache.set(state, { fingerprint, strengths });
  return strengths;
}

function projectedPickFactor(state, pick) {
  const original = state.teams.find((team) => team.id === pick.originalTeamId);
  if (!original) return 1;
  // Posizione proiettata 0 = peggiore (scelta altissima), 1 = migliore.
  const byTeam = cachedStrengths(state);
  const strengths = [...byTeam.values()].sort((a, b) => a - b);
  const strengthRank = strengths.indexOf(byTeam.get(original.id)) / Math.max(1, strengths.length - 1);
  const played = (original.wins ?? 0) + (original.losses ?? 0);
  const recordRank = played >= 4
    ? clamp(((original.wins ?? 0) / played - 0.2) / 0.6, 0, 1) : strengthRank;
  const rank = played >= 4 ? strengthRank * 0.45 + recordRank * 0.55 : strengthRank;
  // L'effetto posizione conta soprattutto nei primi due round.
  const spread = pick.round === 1 ? 0.34 : pick.round === 2 ? 0.22 : 0.12;
  return 1 + spread - rank * spread * 2;
}

// Valore scelta: round, posizione proiettata della squadra
// originale, sconto per gli anni di attesa e protezione top-3.
export function pickValue(state, pick) {
  const roundBase = [46, 30, 20, 13, 8][clamp(pick.round, 1, 5) - 1];
  const yearsAway = Math.max(0, pick.year - (state.season + (state.phase === 'offseason-draft' ? 0 : 1)));
  let value = roundBase * projectedPickFactor(state, pick) * Math.pow(0.78, yearsAway);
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
  const salary = player.contract?.salary ?? salaryFor(player);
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

export function ensureMarket(state) {
  if (!state || !Array.isArray(state.teams)) return state;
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

function makeProspect(random, index, usedLastNames) {
  // Ruoli pesati come una vera classe draft: niente LS/K/P in alto.
  const rolePool = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'OL', 'OL', 'OL',
    'DL', 'DL', 'LB', 'LB', 'CB', 'CB', 'S', 'K', 'P'];
  const role = random.pick(rolePool);
  const { firstName, lastName } = uniqueName(random, usedLastNames);
  // Talento vero nascosto: i primi prospetti sono in media migliori,
  // ma bust e steal sono dentro la generazione.
  const tier = index / 70;
  const trueOverall = Math.round(clamp(84 - tier * 22 + random.normal() * 6.5, 54, 92));
  const potential = Math.round(clamp(trueOverall + random.range(0, 17) - tier * 4, trueOverall, 99));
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

export function generateDraftClass(state, year) {
  const random = createRandom(`${state.seed}-draft-${year}`);
  const used = new Set(state.teams.flatMap((team) => team.roster.map((p) => p.lastName)));
  const prospects = Array.from({ length: 70 }, (_, index) => makeProspect(random, index, used));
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

// Pool free agent sempre coperto per ruolo: senza, una squadra può
// restare senza K/P/LS dopo scadenze e draft e il motore si rompe.
export function supplementFreeAgents(state, { minPerRole = 14, practicePool = false } = {}) {
  const random = createRandom(`${state.seed}-fa-supplemento-${state.season}`);
  const used = new Set([
    ...state.teams.flatMap((team) => team.roster.map((player) => player.lastName)),
    ...state.freeAgents.map((player) => player.lastName),
  ]);
  for (const [role] of ROSTER_TEMPLATE) {
    let count = state.freeAgents.filter((player) => player.role === role).length;
    while (count < minPerRole) {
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

export function beginOffseason(state, { standingsRows, archiveSeason }) {
  ensureMarket(state);
  if (state.phase !== 'season-end') return false;
  const finishedSeason = state.season;
  archiveSeason();
  const draftYear = finishedSeason + 1;
  // Ordine draft inverso alla classifica: peggiore sceglie per prima.
  const draftOrder = [...standingsRows].reverse().map((row) => row.teamId);
  ensurePicks(state, [draftYear, draftYear + 1, draftYear + 2]);
  const protectionNotes = resolveProtections(state, draftYear, draftOrder);
  const random = createRandom(`${state.seed}-offseason-${draftYear}`);
  const retired = [];
  const expired = [];
  for (const team of state.teams) {
    const staying = [];
    for (const player of team.roster) {
      player.age++;
      ensureContract(player).yearsLeft -= 1;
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
        retired.push({ player, teamId: team.id });
        continue;
      }
      if (player.contract.yearsLeft <= 0) {
        player.contract.salary = salaryFor(player);
        player.contract.yearsLeft = 0;
        expired.push({ player, teamId: team.id });
        continue;
      }
      staying.push(player);
    }
    team.roster = staying;
    // Practice squad: contratti rinnovati a basso costo, restano.
    for (const player of team.practiceSquad ?? []) {
      player.age++;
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
  state.playoffs = { seeds: [], championId: null };
  state.lastMatch = null;
  delete state.liveMatch;
  // Pick del draft in corso: ordine per round secondo draftOrder,
  // proprietario dal registro (scambi/protezioni già applicati).
  const draftPicks = [];
  for (let round = 1; round <= DRAFT_ROUNDS; round++) {
    draftOrder.forEach((originalTeamId, index) => {
      const registered = state.market.picks.find((pick) =>
        pick.year === draftYear && pick.round === round && pick.originalTeamId === originalTeamId);
      draftPicks.push({
        pickId: registered?.id ?? pickId(draftYear, round, originalTeamId),
        round, pickInRound: index + 1, overallPick: (round - 1) * 10 + index + 1,
        originalTeamId, ownerTeamId: registered?.ownerTeamId ?? originalTeamId,
        prospectId: null,
      });
    });
  }
  state.draft = {
    year: draftYear,
    order: draftOrder,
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
    body: [
      `Archiviata la ${finishedSeason}. Ordine draft inverso alla classifica: scegli in base alle tue scelte registrate.`,
      userExpired.length ? `Contratti scaduti tuoi: ${userExpired.map((i) => i.player.name).join(', ')} (ora free agent).` : '',
      userRetired.length ? `Ritiri tuoi: ${userRetired.map((i) => i.player.name).join(', ')}.` : '',
      ...protectionNotes,
    ].filter(Boolean).join(' '),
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
  return [...available].sort((a, b) => {
    const score = (prospect) => {
      const estimate = scoutEstimate(state, team, prospect);
      return estimate.overall + (needs[prospect.role] ? 3.2 : 0)
        + (prospect.potential - prospect.overall) * 0.12;
    };
    return score(b) - score(a);
  })[0];
}

export function makeDraftPick(state, prospectId) {
  ensureMarket(state);
  const pick = currentDraftPick(state);
  if (!pick) return { ok: false, reason: 'Draft non attivo' };
  const prospect = state.draft.prospects.find((item) => item.id === prospectId && !item.draftedBy);
  if (!prospect) return { ok: false, reason: 'Prospetto non disponibile' };
  const team = state.teams.find((candidate) => candidate.id === pick.ownerTeamId);
  if (!team) return { ok: false, reason: 'Squadra non trovata' };
  if (team.roster.length >= PRESEASON_LIMIT) {
    // Rosa piena al draft: senza tagli possibili in questa fase sarebbe
    // un vicolo cieco. Taglia il giocatore più debole non indispensabile
    // (mai l'unico di un ruolo da titolare) per fare spazio alla scelta.
    const minimums = Object.fromEntries(STARTER_SLOTS);
    const counts = {};
    for (const candidate of team.roster) counts[candidate.role] = (counts[candidate.role] ?? 0) + 1;
    const expendable = [...team.roster]
      .filter((candidate) => counts[candidate.role] > (minimums[candidate.role] ?? 1))
      .sort((a, b) => a.overall - b.overall)[0];
    if (!expendable) return { ok: false, reason: 'Rosa già a 60' };
    team.roster = team.roster.filter((candidate) => candidate.id !== expendable.id);
    expendable.contract = { salary: salaryFor(expendable), yearsLeft: 0, type: 'veteran' };
    state.freeAgents.push(expendable);
  }
  const { scoutNoise, scoutPotentialNoise, college, traitHint, ...player } = prospect;
  player.contract = {
    salary: rookieSalary(pick.round, pick.pickInRound),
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
  return { ok: true, pick, player, team };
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
  while (state.phase === 'offseason-draft' && guard++ < 60) {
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
  return choice ? makeDraftPick(state, choice.id) : null;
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
  const ratios = state.teams.map((team) => (cap - capPayroll(team)) / cap);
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

export function signFreeAgent(state, teamId, playerId, years = 2) {
  ensureMarket(state);
  if (state.phase !== 'offseason-free-agency') return { ok: false, reason: 'Free agency chiusa: la finestra è unica, dopo il draft' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const index = state.freeAgents.findIndex((player) => player.id === playerId);
  if (!team || index < 0) return { ok: false, reason: 'Giocatore non disponibile' };
  if (team.roster.length >= PRESEASON_LIMIT) return { ok: false, reason: 'Rosa già a 60: taglia qualcuno in preseason' };
  const player = state.freeAgents[index];
  const salary = freeAgentAskingPrice(player, state);
  const capCheck = checkSalaryCap(state, team,
    [...team.roster.map((item) => item.contract?.salary ?? salaryFor(item)), salary],
    { incomingSalary: salary });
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
    team.roster.map((item) => item.id === player.id ? offer : (item.contract?.salary ?? salaryFor(item))),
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
  player.contract = { salary: offer, yearsLeft: term + 1, type: 'veteran' };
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
    supplementFreeAgents(state, { minPerRole: 5, practicePool: true });
  }
  return state.freeAgents;
}

export function practiceContractSalary(player, state = null) {
  return Math.round(clamp(freeAgentAskingPrice(player, state) * 0.3, 0.35, 2.5) * 100) / 100;
}

// Firma un free agent direttamente in practice squad durante la
// stagione (e in preseason): max 8, contratto practice ridotto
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
    const currentCapPayroll = capPayroll(team);
    const sortedSalaries = team.roster
      .map((player) => player.contract?.salary ?? salaryFor(player))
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
      .sort((a, b) => {
        const score = ({ player, asking }) => effectiveOverall(player)
          + (needs[player.role] ? 5 : 0)
          - Math.max(0, asking - 7) * (capSpace !== null && capSpace < 12 ? 1.5 : 0.7)
          + random.range(0, 2);
        return score(b) - score(a);
      });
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
    body: `La tua rosa è a ${user.roster.length}. Taglia fino a 53: i giovani tagliati possono andare in practice squad (max ${PRACTICE_SQUAD_LIMIT}), gli altri diventano free agent.`,
  });
  return true;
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
  if (practiceSquad && candidate.age > 26) {
    return { ok: false, reason: 'In practice squad dai tagli vanno solo i giovani (max 26 anni): taglialo da free agent' };
  }
  if (practiceSquad && team.practiceSquad.length >= PRACTICE_SQUAD_LIMIT) {
    return { ok: false, reason: `Practice squad piena (${PRACTICE_SQUAD_LIMIT}/${PRACTICE_SQUAD_LIMIT})` };
  }
  const [player] = team.roster.splice(index, 1);
  let destination = 'free-agent';
  if (practiceSquad && player.age <= 26 && team.practiceSquad.length < PRACTICE_SQUAD_LIMIT) {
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
  return { ok: true, player, destination };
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
    let result = cutPlayer(state, teamId, candidate.id, { practiceSquad: candidate.age <= 26 });
    // Practice squad piena: il giovane tagliato diventa free agent,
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
  let guard = 0;
  while (capPayroll(team) > cap + 0.001 && guard++ < 40) {
    const counts = {};
    for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
    const minimums = Object.fromEntries(STARTER_SLOTS);
    const needs = rosterNeeds(team);
    const score = (player) => effectiveOverall(player)
      + (needs[player.role] ? 6 : 0)
      + Math.max(0, (player.potential ?? player.overall) - player.overall) * 0.35
      - (player.contract?.salary ?? salaryFor(player)) * 1.25;
    const cuttable = team.roster
      .filter((player) => counts[player.role] > (minimums[player.role] ?? 1))
      .sort((a, b) => score(a) - score(b));
    if (team.roster.length > ROSTER_LIMIT && cuttable.length) {
      const candidate = cuttable[0];
      let result = cutPlayer(state, teamId, candidate.id, { practiceSquad: candidate.age <= 26 });
      if (!result.ok) result = cutPlayer(state, teamId, candidate.id, { practiceSquad: false });
      if (!result.ok) break;
      moves.push(result);
      continue;
    }
    // A 53 (o ruoli al minimo): esce il contratto peggiore per
    // qualità/prezzo ed entra un minimo dello stesso ruolo.
    const candidate = [...team.roster]
      .filter((player) => (player.contract?.salary ?? 0) > 1.2)
      .sort((a, b) => score(a) - score(b))[0];
    if (!candidate) break;
    supplementFreeAgents(state);
    const replacement = [...state.freeAgents]
      .filter((player) => player.role === candidate.role)
      .sort((a, b) => salaryFor(a) - salaryFor(b) || b.overall - a.overall)[0];
    if (!replacement) break;
    team.roster = team.roster.filter((player) => player.id !== candidate.id);
    candidate.contract = { salary: salaryFor(candidate), yearsLeft: 0, type: 'veteran' };
    candidate.morale = clamp((candidate.morale ?? 65) - 6, 5, 99);
    candidate.moraleReason = 'Tagliato per rientrare nel salary cap';
    state.freeAgents.push(candidate);
    state.freeAgents = state.freeAgents.filter((player) => player.id !== replacement.id);
    replacement.contract = { salary: 0.55, yearsLeft: 1, type: 'veteran' };
    team.roster.push(replacement);
    moves.push({ ok: true, player: candidate, replacement, destination: 'salary-cap' });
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
    [...team.roster.map((item) => item.contract?.salary ?? salaryFor(item)), salary],
    { incomingSalary: salary });
  if (!capCheck.ok) return { ok: false, reason: capCheck.reason, capCheck };
  team.practiceSquad.splice(index, 1);
  player.contract = { salary, yearsLeft: 1, type: 'veteran' };
  team.roster.push(player);
  autoDepthChart(team, { onlyMissing: true });
  return { ok: true, player };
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
    .map((candidate) => candidate.contract?.salary ?? salaryFor(candidate));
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
    return [...team.roster]
      .filter((player) => !out.includes(player) && !incoming.includes(player)
        && counts[player.role] > (minimums[player.role] ?? 1))
      .sort((a, b) => playerTradeValue(a) - playerTradeValue(b)
        || effectiveOverall(a) - effectiveOverall(b))[0] ?? null;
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
  // Mai lasciare una squadra senza un ruolo da titolare (es. punter).
  const roleCountsAfter = (team, out, incoming) => {
    const counts = {};
    for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
    for (const player of out) counts[player.role]--;
    for (const player of incoming) counts[player.role] = (counts[player.role] ?? 0) + 1;
    for (const item of correspondingReleases) {
      if (item.teamId === team.id) counts[item.player.role]--;
    }
    return counts;
  };
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const fromCounts = roleCountsAfter(from, givePlayers, receivePlayers);
  const toCounts = roleCountsAfter(to, receivePlayers, givePlayers);
  if (Object.entries(minimums).some(([role, min]) => (fromCounts[role] ?? 0) < min || (toCounts[role] ?? 0) < min)) {
    return { ok: false, reason: 'Lo scambio lascerebbe una squadra senza un ruolo da titolare' };
  }
  // Salary cap: entrambe le squadre devono stare sotto il tetto
  // dopo lo scambio (o non peggiorare se già sopra in transizione).
  const projectedSalaries = (team, out, incoming) => [
    ...team.roster.filter((player) => !out.includes(player) && !releasedIds.has(player.id))
      .map((player) => player.contract?.salary ?? salaryFor(player)),
    ...incoming.map((player) => player.contract?.salary ?? salaryFor(player)),
  ];
  const fromCap = checkSalaryCap(state, from, projectedSalaries(from, givePlayers, receivePlayers),
    { incomingSalary: receivePlayers.length ? Math.max(...receivePlayers.map((p) => p.contract?.salary ?? salaryFor(p))) : null });
  if (!fromCap.ok) return { ok: false, reason: `${teamLabel(state, from.id)}: ${fromCap.reason}`, capCheck: fromCap };
  const toCap = checkSalaryCap(state, to, projectedSalaries(to, receivePlayers, givePlayers),
    { incomingSalary: givePlayers.length ? Math.max(...givePlayers.map((p) => p.contract?.salary ?? salaryFor(p))) : null });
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
  const giveValue = round1(givePlayers.reduce((sum, p) => sum + playerTradeValue(p), 0)
    + givePicks.reduce((sum, p) => sum + pickValue(state, {
      ...p, protection: effectiveProtection(p, from, proposal.protectGivePickId),
    }), 0));
  const receiveValue = round1(receivePlayers.reduce((sum, p) => sum + playerTradeValue(p), 0)
    + receivePicks.reduce((sum, p) => sum + pickValue(state, {
      ...p, protection: effectiveProtection(p, to, proposal.protectReceivePickId),
    }), 0));
  // La CPU accetta se riceve almeno il valore che cede, con soglia
  // secondo personalità e momento: ricostruzione ama le scelte,
  // spendacciona paga un premio per prendersi il nome (prima la
  // soglia era invertita: scontava quando cedeva lei la stella),
  // difensiva si scalda per un difensore. Chi vince paga un po' di
  // più per il giocatore pronto, chi perde preferisce le scelte.
  let threshold = 1.03;
  if (to.personality === 'ricostruzione') threshold = givePicks.length ? 0.96 : 1.08;
  if (to.personality === 'spendacciona') {
    threshold = givePlayers.some((p) => p.overall >= 84) ? 0.96
      : receivePlayers.some((p) => p.overall >= 84) ? 1.08 : 1.04;
  }
  if (to.personality === 'difensiva'
    && givePlayers.some((p) => ['DL', 'LB', 'CB', 'S'].includes(p.role))) threshold = 0.98;
  const played = (to.wins ?? 0) + (to.losses ?? 0);
  if (played >= 6 && to.wins > to.losses && givePlayers.length) threshold -= 0.02;
  if (played >= 6 && to.losses > to.wins && givePicks.length) threshold -= 0.02;
  threshold = round1(threshold * 100) / 100;
  const accepted = giveValue >= receiveValue * threshold;
  const releaseNote = correspondingReleases.length
    ? ` ${correspondingReleases.map((item) =>
      `${teamLabel(state, item.teamId)} taglierebbe ${item.player.name} (${item.player.role} ${item.player.overall}) per fare posto`).join('; ')}.`
    : '';
  return {
    ok: true, accepted, giveValue, receiveValue, threshold,
    reason: (accepted
      ? `${teamLabel(state, to.id)} accetta: valore offerto ${giveValue} contro ${receiveValue}.`
      : `${teamLabel(state, to.id)} rifiuta: offri ${giveValue}, chiedi ${receiveValue}. Aggiungi una scelta o un giocatore.`)
      + releaseNote,
    givePlayers, receivePlayers, givePicks, receivePicks,
    correspondingReleases, capChecks: { from: fromCap, to: toCap },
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
  return `Scambio concluso. ${exchange} ${values}${releases}`;
}

export function executeTrade(state, proposal, { force = false } = {}) {
  const evaluation = evaluateTrade(state, proposal);
  if (!evaluation.ok || (!evaluation.accepted && !force)) return evaluation;
  const from = state.teams.find((team) => team.id === proposal.fromTeamId);
  const to = state.teams.find((team) => team.id === proposal.toTeamId);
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
  addInbox(state, {
    id: `scambio-${state.season}-${state.week}-${Date.now() % 100000}`,
    kind: 'market',
    title: `Scambio con ${teamLabel(state, (from.id === state.userTeamId ? to : from).id)} concluso`,
    body: completedBody,
  });
  return { ...evaluation, ok: true };
}

// Offerte CPU in arrivo: proposte già valutate come accettabili per
// loro, sta a te decidere se il prezzo ti conviene. Le CPU guardano
// tutta la tua rosa (non solo i migliori): chi ha un bisogno vero in
// un reparto chiama per quel giocatore, e il pacchetto è costruito
// sul suo valore — sole scelte, giocatore contro giocatore o misto —
// senza mai diventare un regalo (rapporto valori tenuto in fascia).
function tradeTargetWeight(state, cpu, target) {
  const sameRole = cpu.roster.filter((player) => player.role === target.role)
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
  const played = (cpu.wins ?? 0) + (cpu.losses ?? 0);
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
  // Prezzo che la CPU è disposta a pagare: equo, con un piccolo
  // premio se ha un bisogno vero o è spendacciona davanti al nome.
  let ratio = random.range(0.94, 1.03);
  if (cpu.personality === 'spendacciona' && target.overall >= 84) ratio += 0.04;
  if (cpu.personality === 'ricostruzione' && target.age >= 30) ratio -= 0.03;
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
  const surplusScore = (player) => {
    const sameRole = cpu.roster.filter((item) => item.role === player.role)
      .sort((a, b) => b.overall - a.overall);
    const starterCount = Object.fromEntries(STARTER_SLOTS)[player.role] ?? 1;
    const rank = sameRole.findIndex((item) => item.id === player.id);
    let score = rank >= starterCount ? 3 : rank === starterCount - 1 ? 1 : 0;
    if (player.age >= 30) score += 1;
    if ((player.contract?.yearsLeft ?? 2) <= 1) score += 1;
    return score;
  };
  const surplusScores = new Map(cpu.roster.map((player) => [player.id, surplusScore(player)]));
  const cpuPlayers = [...cpu.roster]
    .filter((player) => targetValue >= 34 || playerValues.get(player.id) <= targetValue * 1.35 + 4)
    .sort((a, b) => surplusScores.get(b.id) - surplusScores.get(a.id));
  const playerOptions = cpuPlayers.map((player) => ({
    player, picks: [], value: playerValues.get(player.id), kind: 'giocatore',
  }));
  const mixedOptions = [];
  const affordablePicks = cpuPicks.filter((pick) => pickValues.get(pick.id) <= desired * 1.1);
  for (const player of cpuPlayers.slice(0, 14)) {
    if (playerValues.get(player.id) >= desired * 1.1) continue;
    for (const picks of pickSubsets(affordablePicks, 2)) {
      mixedOptions.push({
        player, picks,
        value: playerValues.get(player.id)
          + picks.reduce((sum, pick) => sum + pickValues.get(pick.id), 0),
        kind: 'misto',
      });
    }
  }
  // Peso dei tipi secondo profilo: rotazione/veterano → scelte;
  // stella → misto; specialisti → scambio alla pari. La piccola
  // penalità uniforme sulle sole scelte le porta a circa il 65%
  // delle offerte CPU (taratura su simulazioni in massa).
  const specialist = ['K', 'P', 'LS'].includes(target.role);
  const kindBonus = specialist
    ? { scelte: 3.1, giocatore: 0, misto: 2.5 }
    : targetValue >= 34
      ? { scelte: 1.6, giocatore: 2.2, misto: 0 }
      : cpu.personality === 'ricostruzione' || target.age >= 29
        ? { scelte: 0.1, giocatore: 3.2, misto: 3.8 }
        : { scelte: 0.1, giocatore: 2.6, misto: 3.2 };
  const scored = [...pickOptions, ...playerOptions, ...mixedOptions]
    .map((option) => {
      // Guardrail anti-regalo e anti-svendita: fuori fascia, scartato.
      const offerRatio = option.value / targetValue;
      if (offerRatio < 0.86 || offerRatio > 1.1) return null;
      // Una 1ª scelta per un giocatore di rotazione non è realistica.
      if (targetValue < 26 && option.picks.some((pick) => pick.round === 1)) return null;
      let score = Math.abs(option.value - desired) + kindBonus[option.kind]
        + option.picks.length * 0.35;
      if (option.player) score -= surplusScores.get(option.player.id) * 0.5;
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
      const weights = pool.map((player) => tradeTargetWeight(state, cpu, player));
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
    const { proposal, evaluation } = built;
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
      kind: built.kind,
      offerValue: evaluation.receiveValue,
      targetValue: evaluation.giveValue,
      createdDate: today ?? null,
      expiresDate: today ? addDays(today, 3) : null,
      summary: `${teamLabel(state, cpu.id)} offre ${[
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
