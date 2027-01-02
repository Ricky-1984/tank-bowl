// Mercato: draft NFL 7 round (32 squadre) con scouting imperfetto,
// free agency unica dopo il draft, scambi con scelte future e
// protezione top-3, tagli preseason 60 -> 53 e practice squad.
// Nessuna grafica: la UI mostra tab/modali, qui restano le regole.
import { createRandom } from '../utils/random.js';
import { currentLocale } from '../utils/language.js';
import { recordCareerEvent } from './career-history.js';
import { FIRST_NAMES, HAIR_COLORS, HAIR_STYLES, LAST_NAMES, PERSONALITIES, SKIN_TONES } from '../data/names.js';
import {
  STARTER_SLOTS, applyAnnualDevelopment, autoDepthChart, effectiveOverall,
  ensureManagement, rollHiddenTraits,
} from './management.js';
import { ROSTER_TEMPLATE } from './team-generator.js';
import {
  addDeadMoney, addLedger, capPayroll, capSummary, checkSalaryCap,
  contractCapHit, contractSalaryForSeason, contractSalarySchedule,
  contractTermLimit, deadMoneyForSeason, economyIndexFactor, ensureContract, extensionTermLimit,
  ensureEconomy, ensureFinances, formatMoney, guaranteedPctFor,
  guaranteedRemaining,
  incomeMultiplier, minimumException, minimumSalary, payroll,
  pricePhaseMultiplier, rookieSalary, roundMoney, salaryCapForSeason, tvBaseAnnual,
  salaryFor, signingBonusProration, staffPayroll,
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

// Valore scelta Fase 3, ricalibrato sul nuovo valore atteso con
// generazione deflazionata e rookie scale ripida in testa: fasce
// [prima, ultima] per round 1-7 sulla stessa scala dei giocatori,
// continue tra fine di un round e inizio del successivo. Alleggerimento
// 2026-12-24: scelte 2ª-7ª −4% e sconto future 0,87/anno, così
// comprare un giocatore pagando scelte non è più così punitivo.
const PICK_VALUE_RANGES = [
  [58, 34], [27.8, 20.2], [18.2, 13.4], [13, 9.6], [9.1, 7.3], [7.1, 5.4], [5.2, 3.6],
];
export function pickValue(state, pick) {
  const round = clamp(Math.round(pick.round) || 1, 1, DRAFT_ROUNDS);
  const [early, late] = PICK_VALUE_RANGES[round - 1];
  const rank = projectedPickRank(state, pick);
  const curve = Math.pow(1 - rank, round === 1 ? 1.35 : 1.15);
  const yearsAway = Math.max(0, pick.year - (state.season + (state.phase === 'offseason-draft' ? 0 : 1)));
  let value = (late + (early - late) * curve) * Math.pow(0.87, yearsAway);
  if (pick.protection === 'top3') value *= 0.84;
  return round1(value);
}

const ROLE_TRADE_FACTOR = {
  QB: 1.25, WR: 1.04, CB: 1.04, DL: 1.02, OL: 1, TE: 0.92,
  RB: 0.88, LB: 0.95, S: 0.95, K: 0.35, P: 0.35, LS: 0.25,
};

// Valore in campo da overall (ancore, interpolazione lineare):
// 75≈16, 80≈26, 85≈40, 90≈50, 95≈88 prima di ruolo/età/contratto.
const TRADE_VALUE_ANCHORS = [
  [55, 2], [60, 4], [65, 7], [70, 11], [75, 16], [80, 26],
  [83, 34], [85, 40], [87, 45], [88, 47], [90, 50], [92, 60],
  [94, 74], [95, 88], [97, 104], [99, 124],
];

function tradeBaseValue(overall) {
  const value = clamp(Number(overall) || 55, 55, 99);
  for (let i = 1; i < TRADE_VALUE_ANCHORS.length; i++) {
    if (value <= TRADE_VALUE_ANCHORS[i][0]) {
      const [x0, y0] = TRADE_VALUE_ANCHORS[i - 1];
      const [x1, y1] = TRADE_VALUE_ANCHORS[i];
      return y0 + (y1 - y0) * ((value - x0) / (x1 - x0));
    }
  }
  return TRADE_VALUE_ANCHORS.at(-1)[1];
}

// Valore di scambio Fase 3: valore in campo (overall, ruolo, età,
// potenziale con tetto) più surplus di controllo — differenza annua
// tra prezzo di mercato e cap hit per gli anni residui, scontata e
// con tetto; un contratto sopra mercato è un passivo vero. Premio
// scarsità per stelle e QB forti. Esempio: WR 90 di 26 anni a prezzo
// di mercato ≈ 52, con contratto rookie economico ≈ 72, in
// scadenza ≈ 47; un QB 91 rookie vale più della scelta n. 1.
export function playerTradeValue(player, state = null) {
  if (!player) return 0;
  const base = tradeBaseValue(player.overall);
  const youth = player.age <= 24 ? 1 : player.age <= 27 ? 0.6 : 0.25;
  const upside = Math.min(12, Math.max(0, (player.potential ?? player.overall) - player.overall) * 0.7) * youth;
  let ageFactor = player.age <= 24 ? 1.06 : player.age <= 27 ? 1
    : player.age <= 29 ? 0.97 : player.age === 30 ? 0.88 : player.age === 31 ? 0.78
      : player.age === 32 ? 0.66 : player.age === 33 ? 0.54 : 0.42;
  if (player.role === 'RB' && player.age >= 29) ageFactor *= 0.85;
  if (player.role === 'QB' && player.age >= 30) ageFactor = Math.min(1, ageFactor + 0.12);
  // Premio scarsità: le stelle vere sono poche, chi le cede le fa pagare.
  let scarcity = player.overall >= 93 ? 1.08 : player.overall >= 90 ? 1.03 : 1;
  if (player.role === 'QB' && player.overall >= 88) scarcity *= 1.08;
  const yearsLeft = Math.max(0, Math.trunc(player.contract?.yearsLeft ?? 2));
  const rentalFactor = yearsLeft <= 1 ? 0.9 : 1;
  const injuryDays = player.injuryDays ?? (player.injuredWeeks ?? 0) * 7;
  const injuryFactor = injuryDays > 0 ? clamp(1 - injuryDays / 180, 0.7, 0.95) : 1;
  const fieldValue = (base + upside) * (ROLE_TRADE_FACTOR[player.role] ?? 1)
    * ageFactor * scarcity * rentalFactor * injuryFactor;
  // Surplus di controllo: circa 1,1 punti per milione annuo di
  // risparmio (o passivo) rispetto al mercato, anni futuri scontati.
  const marketSalary = salaryFor(player, { state });
  const capHit = state
    ? contractCapHit(player, state.season)
    : (player.contract?.salary ?? marketSalary)
      + Math.max(0, ...(player.contract?.bonusProration ?? []).map((entry) => entry.amount || 0));
  const annuity = Array.from({ length: Math.max(1, yearsLeft) },
    (_, offset) => Math.pow(0.85, offset)).reduce((sum, item) => sum + item, 0);
  const surplus = clamp((marketSalary - capHit) * annuity * 1.1, -32, 26);
  return round1(clamp(fieldValue + surplus, 1, 140));
}

// Sconto consolidamento: un pacchetto di molti asset vale meno della
// somma piena, perché ogni posto in rosa e ogni scelta tarda ha un
// costo opportunità. Dieci scelte tarde non comprano una stella a
// somma piena. Il primo asset conta pieno, i successivi scontati in
// misura crescente. Alleggerimento 2026-12-24: decremento marginale
// 0,04 e pavimento 0,65 (prima 0,06/0,55): i pacchetti restano
// scontati, ma comprare con più scelte torna normalmente possibile.
export function packageTradeValue(values) {
  const sorted = [...values].sort((a, b) => b - a);
  return round1(sorted.reduce((sum, value, index) =>
    sum + value * Math.max(0.65, 1 - 0.04 * index), 0));
}

// Bonus firma free agency: 16% dello stipendio (alleggerito dal 18%
// il 2026-12-24), pagato in cassa e spalmato sul cap.
export const FREE_AGENT_SIGNING_BONUS_RATE = 0.16;

// Contratto riforma: stipendio dichiarato = cap hit, indicizzato
// +1,25%/anno come il cap; bonus solo anticipo dentro lo stipendio
// (cashAdvance detratto dal cash della stagione di anticipo in
// payroll), niente quota bonus sopra il cap per i nuovi contratti.
export function reformContract(state, player, salary, years, {
  type = 'veteran', renewal = false, advanceRate = 0,
} = {}) {
  const term = clamp(Math.round(years) || 1, 1, contractTermLimit(player));
  const advance = roundMoney(salary * advanceRate);
  return {
    salary, baseSalary: salary, yearsLeft: term, type,
    guaranteedPct: guaranteedPctFor(player, term, { renewal }),
    bonusProration: [],
    salarySchedule: contractSalarySchedule(state.season, salary, term),
    signedSeason: state.season,
    reformContract: true,
    ...(advance > 0 ? { cashAdvance: advance, advanceSeason: state.season } : {}),
  };
}

function expiryBucketYears(state, team, player, preferred, allowed) {
  const counts = new Map();
  for (const member of team?.roster ?? []) {
    if (member.id === player.id) continue;
    const expiry = state.season + Math.max(0, (member.contract?.yearsLeft ?? 1) - 1);
    counts.set(expiry, (counts.get(expiry) ?? 0) + 1);
  }
  return [...allowed].sort((a, b) => {
    const loadA = counts.get(state.season + a - 1) ?? 0;
    const loadB = counts.get(state.season + b - 1) ?? 0;
    return loadA - loadB || Math.abs(a - preferred) - Math.abs(b - preferred);
  })[0] ?? preferred;
}

// ---------- Contratti, free agent, practice squad ----------

// Deduplica difensiva (migrazione salvataggi con cloni, 2026-12-28):
// lo stesso ID non può stare in due posti. Vince la copia in rosa,
// poi quella in practice, poi il free agent; a parità di posto vince
// il contratto più lungo e poi più partite stagionali registrate.
// Le copie perdenti escono senza buyout/dead money: non sono mai
// esistite davvero.
export function dedupePlayers(state) {
  const places = [];
  for (const team of state.teams) {
    for (const player of team.roster ?? []) places.push({ player, tier: 0, team, list: 'roster' });
    for (const player of team.practiceSquad ?? []) places.push({ player, tier: 1, team, list: 'practiceSquad' });
  }
  for (const player of state.freeAgents ?? []) places.push({ player, tier: 2, team: null, list: 'freeAgents' });
  const byId = new Map();
  for (const place of places) {
    if (!place.player?.id) continue;
    const group = byId.get(place.player.id) ?? [];
    group.push(place);
    byId.set(place.player.id, group);
  }
  let removed = 0;
  // Rimozioni per occorrenza: lo stesso oggetto può essere stato
  // inserito due volte in memoria, non solo clonato nel salvataggio.
  const removals = new Map();
  for (const group of byId.values()) {
    if (group.length < 2) continue;
    const ranked = [...group].sort((a, b) =>
      a.tier - b.tier
      || (b.player.contract?.yearsLeft ?? 0) - (a.player.contract?.yearsLeft ?? 0)
      || (b.player.seasonStats?.games ?? 0) - (a.player.seasonStats?.games ?? 0));
    for (const loser of ranked.slice(1)) {
      const key = `${loser.team?.id ?? 'pool'}|${loser.list}`;
      const byPlayer = removals.get(key) ?? new Map();
      byPlayer.set(loser.player, (byPlayer.get(loser.player) ?? 0) + 1);
      removals.set(key, byPlayer);
      removed++;
    }
  }
  if (!removed) return 0;
  const prune = (list, teamId, listName) => (list ?? []).filter((player) => {
    const byPlayer = removals.get(`${teamId}|${listName}`);
    const count = byPlayer?.get(player) ?? 0;
    if (!count) return true;
    byPlayer.set(player, count - 1);
    return false;
  });
  for (const team of state.teams) {
    team.roster = prune(team.roster, team.id, 'roster');
    team.practiceSquad = prune(team.practiceSquad, team.id, 'practiceSquad');
  }
  state.freeAgents = prune(state.freeAgents, 'pool', 'freeAgents');
  return removed;
}

// Riparazione una tantum (2026-12-29): nei salvataggi esistenti
// le stelle 85+ parcheggiate in practice CPU a stipendio scontato
// (fuori dal mercato e dal campo) tornano free agent firmabili da
// chiunque. Resta solo per i salvataggi precedenti a quella
// versione: dal 2026-12-30 una stella libera può firmare in
// practice, ma a fine stagione torna libera se è ancora lì
// (releasePracticeStarsAtSeasonEnd).
export function releaseParkedPracticeStars(state) {
  if (!state || state.market?.practiceStarRepairVersion === 1) return 0;
  state.market ??= {};
  state.market.practiceStarRepairVersion = 1;
  let released = 0;
  for (const team of state.teams ?? []) {
    team.practiceSquad = (team.practiceSquad ?? []).filter((player) => {
      if ((player.overall ?? 0) < PRACTICE_STAR_OVERALL) return true;
      player.contract = { salary: salaryFor(player), yearsLeft: 0, type: 'veteran' };
      player.faWeeksUnsigned = 0;
      player.faDiscount = 0;
      delete player.practiceSeasons;
      state.freeAgents.push(player);
      released++;
      return false;
    });
  }
  return released;
}

// Riparazione una tantum contratti offseason (2026-12-29 sera,
// decisione Riccardo): chi ha giocato draft/free agency della
// stagione di adozione della combinata con la versione precedente
// dell'app ha firmato ai vecchi prezzi, mentre cap e richieste
// nuove sono già ai nuovi livelli. I contratti firmati in questa
// offseason vengono riprezzati del -15% per tutte le squadre:
// rookie del draft in corso (verifica sul prezzo rookie atteso),
// firme free agency e rinnovi firmati in questa offseason
// (riconosciuti dalla firma del bonus: quota annua = stipendio
// base × 16% / anni per le firme, × 15% / anni per i rinnovi,
// una quota per stagione del contratto; le firme delle offseason
// precedenti hanno quote calcolate su più anni e non combaciano).
// Contratti più vecchi, practice squad e staff non si toccano.
// Se la combinata era già registrata da una versione precedente
// (firme miste vecchi/nuovi prezzi nella stessa offseason), si
// riprezza solo chi è chiaramente sopra il prezzo nuovo atteso
// (+8%), così niente doppi sconti. Bonus firma/rinnovo e bonus
// da ristrutturazione di questa offseason scalano allo stesso
// modo, con rimborso in cassa della differenza già pagata.
export function repairOffseasonContracts(state) {
  if (!state || !Array.isArray(state.teams) || !state.teams.length) return 0;
  ensureEconomy(state);
  const economy = state.economy;
  if (economy.offseasonContractRepairVersion === 1) return 0;
  const season = state.season;
  const start = economy.combinedStartSeason;
  if (!Number.isInteger(season) || !Number.isInteger(start)) return 0;
  if (season < start) return 0; // adozione futura: niente da riparare ora
  const phase = String(state.phase ?? '');
  const inWindow = season === start && season > economy.baseSeason
    && (phase.startsWith('offseason') || phase === 'preseason');
  if (!inWindow) {
    // Carriera nuova o finestra passata: la riparazione non
    // deve mai partire in ritardo su contratti già in stagione.
    if (season > start || season <= economy.baseSeason) {
      economy.offseasonContractRepairVersion = 1;
    }
    return 0;
  }
  economy.offseasonContractRepairVersion = 1;
  const adoptedMidOffseason = economy.combinedAdoptedMidOffseason === season;
  const teamCount = state.teams.length;
  const counts = { rookie: 0, freeAgent: 0, renewal: 0 };
  let userCapSaving = 0;
  for (const team of state.teams) {
    let cashRefund = 0;
    for (const player of team.roster ?? []) {
      const contract = player.contract;
      if (!contract || !Number.isFinite(contract.salary)) continue;
      const yearsLeft = Math.trunc(Number(contract.yearsLeft) || 0);
      const baseSalary = Number.isFinite(contract.baseSalary)
        ? contract.baseSalary : contract.salary;
      if (!(baseSalary > 0) || yearsLeft < 1) continue;
      let kind = null;
      let factor = 0.85;
      let bonusEntries = [];
      if (contract.type === 'rookie' && yearsLeft === 4
        && player.draftInfo?.year === season) {
        const pickInRound = player.draftInfo.overallPick
          - (player.draftInfo.round - 1) * teamCount;
        const expected = rookieContractSalary(
          player.draftInfo.round, pickInRound, teamCount, state);
        if (!(expected > 0) || baseSalary <= expected * 1.02) continue;
        kind = 'rookie';
        factor = expected / baseSalary;
      } else if (contract.type === 'veteran'
        && (contract.guaranteedPct === 0.4 || contract.guaranteedPct === 0.5)) {
        const isFreeAgent = contract.guaranteedPct === 0.4;
        if (!isFreeAgent && yearsLeft < 2) continue;
        const quota = baseSalary * (isFreeAgent ? 0.16 : 0.15) / yearsLeft;
        bonusEntries = (contract.bonusProration ?? []).filter((entry) =>
          entry.season >= season && entry.season < season + yearsLeft
          && Math.abs(entry.amount - quota) <= 0.02);
        if (new Set(bonusEntries.map((entry) => entry.season)).size !== yearsLeft) continue;
        if (!adoptedMidOffseason) {
          const expected = isFreeAgent
            ? freeAgentAskingPrice(player, state, { years: yearsLeft })
            : renewalDemand(player, state, yearsLeft - 1);
          if (!(expected > 0) || baseSalary <= expected * 1.08) continue;
        }
        kind = isFreeAgent ? 'freeAgent' : 'renewal';
      } else {
        continue;
      }
      const capHitBefore = contractCapHit(player, season);
      const converted = contract.restructuredSeason === season
        ? Math.max(0, baseSalary - contract.salary) : 0;
      const bonusTotal = bonusEntries.reduce((sum, entry) => sum + entry.amount, 0);
      cashRefund += (bonusTotal + converted) * (1 - factor);
      contract.salary = roundMoney(contract.salary * factor);
      contract.baseSalary = roundMoney(baseSalary * factor);
      if (contract.salarySchedule?.length) {
        contract.salarySchedule = contract.salarySchedule.map((entry) =>
          entry.season >= season
            ? { ...entry, salary: roundMoney(entry.salary * factor) } : entry);
      }
      for (const entry of contract.bonusProration ?? []) {
        if (entry.season < season) continue;
        if (bonusEntries.includes(entry) || kind === 'rookie'
          || contract.restructuredSeason === season) {
          entry.amount = roundMoney(entry.amount * factor);
        }
      }
      contract.bonusProration = (contract.bonusProration ?? [])
        .filter((entry) => entry.amount > 0);
      counts[kind]++;
      if (team.id === state.userTeamId) {
        userCapSaving = roundMoney(userCapSaving + capHitBefore - contractCapHit(player, season));
      }
    }
    if (cashRefund >= 0.01) {
      addLedger(state, team,
        'Riparazione contratti offseason: rimborso bonus -15%',
        roundMoney(cashRefund), 'mercato');
    }
  }
  const total = counts.rookie + counts.freeAgent + counts.renewal;
  economy.offseasonContractRepair = {
    season, ...counts, total, userCapSaving,
  };
  if (total > 0) {
    addInbox(state, {
      id: `riparazione-contratti-offseason-${season}`,
      kind: 'news',
      title: 'Contratti offseason riprezzati -15%',
      body: 'Draft e firme di questa offseason erano ai vecchi prezzi: '
        + 'riprezzati del 15% per tutte le squadre, come i nuovi contratti.\n'
        + `Rookie del draft: ${counts.rookie}\n`
        + `Firme free agency: ${counts.freeAgent}\n`
        + `Rinnovi di questa offseason: ${counts.renewal}\n`
        + `Risparmio cap ${season} per la tua squadra: ${formatMoney(userCapSaving)}`,
      href: '#/finanze',
    });
  }
  return total;
}


// Transizione riforma contratti+talento nei salvataggi esistenti
// (2026-12-30), simmetrica utente/CPU alla prima offseason:
// cap hit legacy congelati anno per anno come unico stipendio
// (quote bonus dentro la durata assorbite, void resta dead),
// dead money spalmato in 3 rate, potenziale compresso senza
// toccare overall, finestra estensioni nucleo max 6 a squadra
// (utente sceglie, CPU stessa regola in renewCpuContracts).
export function applyContractReformTransition(state) {
  if (!state || !Array.isArray(state.teams) || !state.teams.length) return 0;
  ensureEconomy(state);
  const economy = state.economy;
  if (economy.reformTransitionVersion === 1) return 0;
  const phase = String(state.phase ?? '');
  const effectiveSeason = phase === 'season-end' ? state.season + 1 : state.season;
  const inWindow = effectiveSeason >= economy.reformStartSeason
    && ['season-end', 'offseason-draft', 'offseason-free-agency', 'preseason'].includes(phase);
  if (!inWindow) return 0;
  economy.reformTransitionVersion = 1;
  state.market ??= {};
  state.market.reformExtensionWindow = {
    season: effectiveSeason, maxPerTeam: 6, usedByTeam: {},
  };
  const user = state.teams.find((team) => team.id === state.userTeamId);
  const userSpaceBefore = user && phase !== 'season-end'
    ? capSummary(state, user).capSpace : null;
  let converted = 0;
  const compressPotential = (player) => {
    if (!player || !Number.isFinite(player.overall)) return;
    const gap = Math.max(0, (player.potential ?? player.overall) - player.overall);
    const maxGap = player.age >= 31 ? 0 : player.age === 30 ? 1
      : player.age === 29 ? 2 : player.age === 28 ? 3
        : player.age === 27 ? 4 : Math.floor(gap * 0.8);
    player.potential = Math.min(97, player.overall + Math.min(gap, maxGap));
  };
  for (const team of state.teams) {
    ensureFinances(state);
    // Dead money esistente in 3 rate uguali, totale/cash preservati.
    const entries = (team.finance?.deadMoney ?? [])
      .filter((entry) => entry.season >= effectiveSeason);
    const past = (team.finance?.deadMoney ?? [])
      .filter((entry) => entry.season < effectiveSeason);
    const spread = [];
    for (const entry of entries) {
      let allocated = 0;
      let allocatedCash = 0;
      for (let offset = 0; offset < 3; offset++) {
        const amount = offset === 2
          ? roundMoney(entry.amount - allocated)
          : roundMoney(entry.amount / 3);
        const cashDue = offset === 2
          ? roundMoney((entry.cashDue || 0) - allocatedCash)
          : roundMoney((entry.cashDue || 0) / 3);
        allocated = roundMoney(allocated + amount);
        allocatedCash = roundMoney(allocatedCash + cashDue);
        if (amount > 0) {
          spread.push({
            ...entry, season: effectiveSeason + offset, amount, cashDue,
          });
        }
      }
    }
    if (team.finance) team.finance.deadMoney = [...past, ...spread]
      .sort((a, b) => a.season - b.season);
    for (const player of team.roster ?? []) {
      compressPotential(player);
      const contract = ensureContract(player);
      if (contract.reformContract) continue;
      const remaining = Math.max(0, (contract.yearsLeft ?? 0)
        - (effectiveSeason - state.season));
      if (remaining < 1) continue;
      const schedule = Array.from({ length: remaining }, (_, offset) => {
        const season = effectiveSeason + offset;
        const base = season === state.season
          ? contract.salary : (contract.baseSalary || contract.salary);
        const bonus = (contract.bonusProration ?? [])
          .filter((entry) => entry.season === season)
          .reduce((sum, entry) => sum + entry.amount, 0);
        return { season, salary: roundMoney(base + bonus) };
      });
      contract.salarySchedule = schedule;
      if (phase !== 'season-end') {
        contract.salary = schedule[0].salary;
        contract.baseSalary = schedule[0].salary;
      }
      contract.bonusProration = (contract.bonusProration ?? [])
        .filter((entry) => entry.season >= effectiveSeason + remaining);
      contract.legacyFrozen = true;
      converted++;
    }
    for (const player of team.practiceSquad ?? []) compressPotential(player);
  }
  for (const player of state.freeAgents ?? []) compressPotential(player);
  const userSpaceAfter = user && phase !== 'season-end'
    ? capSummary(state, user).capSpace : null;
  addInbox(state, {
    id: `riforma-contratti-talento-${effectiveSeason}`,
    kind: 'news',
    title: 'Riforma contratti e talento',
    body: 'Contratti nuovi 1-6 anni indicizzati al cap, bonus dentro lo stipendio dichiarato, rinnovi come estensioni dalla stagione successiva. '
      + 'Draft e sviluppo più scarsi: le stelle tornano rare e costano di più (premio graduale in 5 stagioni). '
      + 'Contratti esistenti congelati anno per anno senza amnistie, dead money spalmato in 3 rate, overall invariati. '
      + `Finestra estensioni: fino a 6 giocatori nucleo in scadenza (80+, max 30 anni) estendibili di 2 anni dalla prossima stagione, in Finanze → Contratti → Rinnova.`
      + (userSpaceBefore !== null
        ? `\nSpazio cap tua squadra: ${formatMoney(userSpaceBefore)} → ${formatMoney(userSpaceAfter)}`
        : ''),
    href: '#/finanze',
  });
  return converted;
}

const ensuredMarketStates = new WeakMap();
export function ensureMarket(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  repairOffseasonContracts(state);
  applyContractReformTransition(state);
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
  for (const team of state.teams) {
    team.practiceSquad = Array.isArray(team.practiceSquad) ? team.practiceSquad.slice(0, PRACTICE_SQUAD_LIMIT) : [];
  }
  dedupePlayers(state);
  releaseParkedPracticeStars(state);
  for (const player of state.freeAgents) ensureContract(player);
  for (const team of state.teams) {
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
  // Generazione deflazionata Fase 3: overall iniziale più basso e
  // gap potenziale a miscela (25% 0–2 bust di ceiling, 45% 3–7,
  // 22% 8–12, 8% 13–16), attenuato in coda alla classe. Target per
  // classe da 280: potenziali 90+ circa 18–21 (prima ~43), 95+
  // circa 5–7 (prima ~18), 85+ circa 45–50 (prima ~84). Lo scout
  // vede il bust solo attraverso il rumore delle stime.
  let trueOverall = Math.round(clamp(80.8 - tier * 23 + random.normal() * 5.5, 52, 88));
  // Specialisti mai in alto nella classe: tetto overall/potenziale.
  if (role === 'K' || role === 'P') trueOverall = Math.min(trueOverall, 76);
  const gapRoll = random.next();
  let gap = gapRoll < 0.3 ? random.int(0, 2)
    : gapRoll < 0.73 ? random.int(3, 6)
      : gapRoll < 0.94 ? random.int(7, 11)
        : random.int(12, 14);
  gap = Math.round(gap * (1 - tier * 0.2));
  let potential = Math.round(clamp(trueOverall + gap, trueOverall, 97));
  if (role === 'K' || role === 'P') potential = Math.min(potential, 84);
  const [minNumber, maxNumber] = NUMBER_RANGES[role];
  return {
    id: `prospect-${Math.floor(random.next() * 1e9).toString(36)}-${index}`,
    name: `${firstName} ${lastName}`, firstName, lastName,
    number: random.int(minNumber, maxNumber), role,
    age: random.int(21, 24),
    overall: trueOverall, potential,
    ...rollHiddenTraits(random),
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
      // Supplemento Fase 3, alleggerito il 2026-12-24: free agent
      // overall medio ~68,25 tetto 81, practice ~64,25 tetto 77.
      const overall = practicePool
        ? Math.round(clamp(62.5 + random.normal() * 5.5, 52, 75))
        : Math.round(clamp(66.5 + random.normal() * 5.5, 54, 79));
      const [minNumber, maxNumber] = NUMBER_RANGES[role];
      state.market ??= {};
      state.market.faCounter = (state.market.faCounter ?? state.freeAgents.length) + 1;
      state.freeAgents.push({
        id: `fa-${role}-${Math.floor(random.next() * 1e9).toString(36)}-${state.market.faCounter}`,
        name: `${firstName} ${lastName}`, firstName, lastName,
        number: random.int(minNumber, maxNumber), role,
        age: practicePool ? random.int(21, 29) : random.int(24, 33), overall,
        potential: clamp(overall + random.int(0, 3), overall, 82),
        ...rollHiddenTraits(random),
        morale: random.int(55, 80), form: random.int(50, 75),
        condition: random.int(80, 96), personality: random.pick(PERSONALITIES),
        injuredWeeks: 0, appearance: appearance(random),
        contract: { salary: 0, yearsLeft: 0, type: 'veteran' },
      });
      count++;
    }
  }
  // Coda veterani + specialisti, una volta per ciclo offseason e
  // solo prima della finestra free agency (fine stagione/draft):
  // 6-10 veterani 78-83 danno alternative vere senza ricreare il
  // pool saturo di stelle; almeno 2 K/P/LS da 74-78 per ruolo.
  if (!practicePool && ['season-end', 'offseason-draft'].includes(state.phase)) {
    const cycleSeason = state.phase === 'season-end' ? state.season + 1 : state.season;
    state.market ??= {};
    if (state.market.faSupplementCycle !== cycleSeason) {
      state.market.faSupplementCycle = cycleSeason;
      const addSupplementPlayer = (role, overall, age) => {
        const { firstName, lastName } = uniqueName(random, used);
        const [minNumber, maxNumber] = NUMBER_RANGES[role];
        state.market.faCounter = (state.market.faCounter ?? state.freeAgents.length) + 1;
        state.freeAgents.push({
          id: `fa-${role}-${Math.floor(random.next() * 1e9).toString(36)}-${state.market.faCounter}`,
          name: `${firstName} ${lastName}`, firstName, lastName,
          number: random.int(minNumber, maxNumber), role,
          age, overall,
          potential: clamp(overall + random.int(0, 2), overall, 84),
          ...rollHiddenTraits(random),
          morale: random.int(55, 80), form: random.int(50, 75),
          condition: random.int(80, 96), personality: random.pick(PERSONALITIES),
          injuredWeeks: 0, appearance: appearance(random),
          contract: { salary: 0, yearsLeft: 0, type: 'veteran' },
        });
      };
      const strongCount = state.freeAgents.filter((player) => player.overall >= 78).length;
      const veteranTail = Math.max(0, Math.min(random.int(6, 10), 10 - strongCount));
      const tailRoles = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S'];
      for (let i = 0; i < veteranTail; i++) {
        addSupplementPlayer(random.pick(tailRoles), random.int(76, 81), random.int(27, 33));
      }
      for (const role of ['K', 'P', 'LS']) {
        let strongSpecialists = state.freeAgents
          .filter((player) => player.role === role && player.overall >= 74).length;
        while (strongSpecialists < 2) {
          addSupplementPlayer(role, random.int(74, 78), random.int(24, 33));
          strongSpecialists++;
        }
      }
    }
  }
  for (const player of state.freeAgents) {
    if (!player.contract?.salary) player.contract = { salary: salaryFor(player, { state }), yearsLeft: 0, type: 'veteran' };
  }
  return state.freeAgents;
}



// ---------- Pianificatore offseason CPU (Fase 1) ----------
// Budget interni più stretti delle regole di gioco, che restano
// identiche per utente e CPU: riserva cap, pavimento cassa, riserve
// per rookie/rinnovi/completamento. La CPU è solo più disciplinata,
// mai avvantaggiata: stessi prezzi, stessa domanda rinnovi, stessi
// controlli cap/cassa di signFreeAgent/proposeRenewal/cutPlayer.

const SCARCE_ROLES = new Set(['QB', 'OL', 'CB', 'K', 'P', 'LS']);

function roleCounts(team) {
  const counts = {};
  for (const player of team?.roster ?? []) {
    counts[player.role] = (counts[player.role] ?? 0) + 1;
  }
  return counts;
}

function isCpuTeam(state, team) {
  return Boolean(team) && !team.isUser && team.id !== state.userTeamId;
}

function projectedCommitted(state, team, offset) {
  const season = state.season + offset;
  let total = deadMoneyForSeason(team, season);
  for (const player of team.roster ?? []) {
    const contract = ensureContract(player);
    if ((contract.yearsLeft ?? 0) > offset) {
      total += contractCapHit(player, season);
    } else {
      total += (contract.bonusProration ?? [])
        .filter((entry) => entry.season === season)
        .reduce((sum, entry) => sum + entry.amount, 0);
    }
  }
  return roundMoney(total);
}

export function cpuOffseasonPlan(state, team) {
  ensureMarket(state);
  const summary = capSummary(state, team);
  const counts = roleCounts(team);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const template = Object.fromEntries(ROSTER_TEMPLATE);
  const minimumDeficits = {};
  const templateDeficits = {};
  for (const [role] of ROSTER_TEMPLATE) {
    minimumDeficits[role] = Math.max(0, (minimums[role] ?? 1) - (counts[role] ?? 0));
    templateDeficits[role] = Math.max(0, (template[role] ?? 0) - (counts[role] ?? 0));
  }
  const cash = team.finance?.cash ?? 0;
  const payrollCash = payroll(team, state.season);
  const staffCash = staffPayroll(team);
  // Introiti attesi approssimati (TV+sponsor indicizzati + stadio):
  // serve solo a non impegnare un monte cash insostenibile.
  const expectedRevenue = roundMoney(
    (tvBaseAnnual(state) + (team.finance?.sponsor?.annual ?? 29)) * incomeMultiplier(state) + 55);
  const cashPayrollBudget = roundMoney(expectedRevenue - staffCash - 16);
  const struggling = cash < 0 || (summary.capSpace ?? 0) < 2
    || payrollCash > cashPayrollBudget + 15;
  const reserveCap = struggling ? 0.5 : 2;
  const capSpaceNext = roundMoney(
    salaryCapForSeason(state, state.season + 1) - projectedCommitted(state, team, 1));
  const capSpaceNext2 = roundMoney(
    salaryCapForSeason(state, state.season + 2) - projectedCommitted(state, team, 2));
  const expiring = (team.roster ?? [])
    .filter((player) => (player.contract?.yearsLeft ?? 0) <= 1);
  const spotsTo53 = Math.max(0, ROSTER_LIMIT - (team.roster?.length ?? 0));
  const rookieReserve = 5.5;
  const fillReserve = roundMoney(spotsTo53 * 0.7);
  return {
    teamId: team.id,
    cash,
    cap: summary.cap,
    capSpace: summary.capSpace,
    capSpaceNext,
    capSpaceNext2,
    deadMoney: summary.deadMoney,
    deadMoneyFuture: roundMoney([1, 2, 3]
      .reduce((sum, offset) => sum + deadMoneyForSeason(team, state.season + offset), 0)),
    reserveCap,
    cashFloor: cash < 0 ? -25 : 0,
    struggling,
    rosterSize: team.roster?.length ?? 0,
    spotsTo53,
    minimumDeficits,
    templateDeficits,
    missingMinimums: Object.values(minimumDeficits).reduce((a, b) => a + b, 0),
    expiringCount: expiring.length,
    expiringCore: expiring
      .filter((player) => player.overall >= 80 || SCARCE_ROLES.has(player.role))
      .map((player) => player.id),
    payrollCash,
    staffCash,
    expectedRevenue,
    cashPayrollBudget,
    rookieReserve,
    fillReserve,
    renewalBudget: Math.max(0, roundMoney(
      capSpaceNext - reserveCap - rookieReserve - fillReserve)),
    faTarget: struggling ? 53 : cash < 25 ? 54
      : cash > 80 && (summary.capSpace ?? 0) > 15 ? 56 : 55,
  };
}

// Densità di valore per tagli/rientro: punteggio di "tenuta".
// Basso = primo candidato al taglio. Include overall effettivo,
// bisogno, potenziale sviluppabile, età, cap hit, dead money futuro
// generato, buyout cash e spazio cap reale liberato dal taglio.
export function playerKeepScore(state, team, player, context = null) {
  const counts = context?.counts ?? roleCounts(team);
  const needs = context?.needs ?? rosterNeeds(team);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const roleRank = context?.ranks?.get(player.id) ?? [...team.roster]
    .filter((candidate) => candidate.role === player.role)
    .sort((a, b) => effectiveOverall(b) - effectiveOverall(a))
    .findIndex((candidate) => candidate.id === player.id);
  const isStarter = roleRank >= 0 && roleRank < (minimums[player.role] ?? 1);
  const gap = Math.max(0, (player.potential ?? player.overall) - player.overall);
  const youthFactor = player.age <= 25 ? 0.55 : player.age <= 28 ? 0.25 : 0.05;
  const agePenalty = Math.max(0, player.age - 29) * 1.2
    + (player.role === 'RB' ? Math.max(0, player.age - 27) * 0.8 : 0);
  // Approssimazione leggera del buyout (stesse voci di buyoutQuote:
  // garantito residuo + quote bonus), senza ricalcolare il monte.
  const contract = ensureContract(player);
  const years = Math.max(1, contract.yearsLeft || 1);
  const guaranteed = guaranteedRemaining(player);
  const bonusNow = (contract.bonusProration ?? [])
    .filter((entry) => entry.season === state.season)
    .reduce((sum, entry) => sum + entry.amount, 0);
  const bonusFuture = (contract.bonusProration ?? [])
    .filter((entry) => entry.season > state.season)
    .reduce((sum, entry) => sum + entry.amount, 0);
  const quote = {
    cash: guaranteed,
    currentDead: guaranteed / years + bonusNow,
    futureDead: guaranteed - guaranteed / years + bonusFuture,
  };
  quote.capSpaceDelta = contractCapHit(player, state.season) - quote.currentDead;
  const cheapControl = (player.contract?.salary ?? 9) <= 2
    && (player.contract?.yearsLeft ?? 0) >= 2 ? 3 : 0;
  return roundMoney(effectiveOverall(player)
    + Math.min(12, gap) * youthFactor
    + (needs[player.role] ? 5 : 0)
    + (isStarter ? 7 : 0)
    + (SCARCE_ROLES.has(player.role) && (counts[player.role] ?? 0) <= (minimums[player.role] ?? 1) + 1 ? 3 : 0)
    - agePenalty
    - contractCapHit(player, state.season) * 1.05
    // In rosso il buyout cash e il dead money futuro pesano di più:
    // tagliare chi costa tanto da tagliare alimenta la spirale
    // (caso Foxes 2029: cassa -101 M€, dead money 50 M€).
    - quote.futureDead * ((team.finance?.cash ?? 0) < 0 ? 0.6 : 0.35)
    + quote.cash * ((team.finance?.cash ?? 0) < 0 ? 0.35 : 0.1)
    - Math.max(0, quote.capSpaceDelta) * 0.55
    + cheapControl);
}

export function cutCandidatesByDensity(state, team) {
  const counts = roleCounts(team);
  const needs = rosterNeeds(team);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const ranks = new Map();
  for (const [role] of ROSTER_TEMPLATE) {
    [...team.roster].filter((player) => player.role === role)
      .sort((a, b) => effectiveOverall(b) - effectiveOverall(a))
      .forEach((player, index) => ranks.set(player.id, index));
  }
  const context = { counts, needs, ranks };
  return [...team.roster]
    .filter((player) => (counts[player.role] ?? 0) > (minimums[player.role] ?? 1))
    .map((player) => ({
      player, keepScore: playerKeepScore(state, team, player, context),
    }))
    .sort((a, b) => a.keepScore - b.keepScore
      || a.player.overall - b.player.overall);
}

// ---------- Pool free agent: declino, sconto, tetto (Fase 0/1) ----------
// Il prezzo base resta freeAgentAskingPrice (sezione prezzi); qui si
// applica solo lo sconto da invenduto, con pavimento dichiarato:
// giovani con potenziale alto scontano poco, veterani di più.
export const FREE_AGENT_POOL_CAP = 420;

export function effectiveFreeAgentAskingPrice(player, state = null, years = 2) {
  const base = freeAgentAskingPrice(player, state, { years });
  // Lo sconto si ricalcola dalle settimane da svincolato, non solo
  // dal valore salvato: nei salvataggi precedenti il tetto per i
  // giovani forti era 20% e una stella invenduta da 40 settimane
  // restava bloccata a quel prezzo (caso Kellen Gao, 2026-12-30).
  const discount = clamp(Math.max(Number(player.faDiscount) || 0,
    faDiscountFor(player)), 0, 0.6);
  if (!discount) return base;
  const floorFactor = (player.overall ?? 0) >= 88 ? 0.4
    : (player.overall ?? 0) >= 85 ? 0.45
      : player.age <= 26 && (player.potential ?? 0) >= 82 ? 0.8
        : player.age >= 33 ? 0.55 : 0.65;
  return roundMoney(Math.max(base * (1 - discount), base * floorFactor, 0.3));
}

// Sconto da invenduto: i forti (85+) che restano liberi a lungo
// devono poter scendere oltre il vecchio tetto del 20% riservato
// ai giovani con potenziale, altrimenti un QB 94 resta fuori
// mentre squadre con QB 77-84 non possono prenderlo. 2% a
// settimana, tetto 55% (85-87) / 60% (88+): serve circa mezza
// stagione da svincolato per arrivare in fondo, niente svendita
// immediata. Stessa regola per utente e CPU.
function faDiscountFor(player) {
  const weeks = player.faWeeksUnsigned ?? 0;
  if ((player.overall ?? 0) >= 85) {
    const cap = player.overall >= 88 ? 0.6 : 0.55;
    return roundMoney(clamp(weeks * 0.02, 0, cap));
  }
  const cap = player.age <= 26 && (player.potential ?? 0) >= 82 ? 0.2
    : player.age >= 33 ? 0.45 : 0.35;
  return roundMoney(clamp(weeks * 0.015, 0, cap));
}

// Invecchiamento settimanale del pool: sconto da invenduto.
// Idempotente per settimana tramite chiave in state.market.
export function ageFreeAgentPoolWeekly(state) {
  ensureMarket(state);
  const key = `${state.season}-${state.phase}-${state.week ?? 0}`;
  if (state.market.faAgingKey === key) return 0;
  state.market.faAgingKey = key;
  for (const player of state.freeAgents) {
    player.faWeeksUnsigned = (player.faWeeksUnsigned ?? 0) + 1;
    player.faDiscount = faDiscountFor(player);
  }
  return state.freeAgents.length;
}

// Offseason: età +1, declino overall anche da svincolato (lento
// sotto i 28), ritiri dai 33 senza squadra, sconto più profondo.
function ageFreeAgentPoolOffseason(state, random) {
  const kept = [];
  const retired = [];
  for (const player of state.freeAgents ?? []) {
    player.age = (player.age ?? 30) + 1;
    player.faWeeksUnsigned = (player.faWeeksUnsigned ?? 0) + 18;
    const decline = player.age >= 35 ? random.int(1, 3)
      : player.age >= 33 ? random.int(0, 2)
        : player.age >= 30 ? (random.chance(0.6) ? 1 : 0)
          : player.age >= 28 ? (random.chance(0.25) ? 1 : 0)
            : (player.faWeeksUnsigned > 40 && random.chance(0.2) ? 1 : 0);
    player.overall = clamp(player.overall - decline, 45, 99);
    if (player.age >= 30) {
      player.potential = Math.max(player.overall, (player.potential ?? player.overall) - 1);
    }
    player.faDiscount = faDiscountFor(player);
    player.seasonStats = {};
    player.regularSeasonStats = {};
    player.playoffStats = {};
    let retireChance = player.age >= 39 ? 0.85 : player.age >= 37 ? 0.5
      : player.age >= 35 ? 0.22 : player.age >= 33 ? 0.1 : 0;
    if (player.overall >= 85) retireChance *= 0.5;
    if (player.age >= 40 || random.chance(retireChance)) retired.push(player);
    else kept.push(player);
  }
  state.freeAgents = kept;
  return retired;
}

function freeAgentKeepScore(state, player) {
  const gap = Math.max(0, (player.potential ?? player.overall) - player.overall);
  return player.overall * 2 + (player.age <= 25 ? gap * 1.2 : gap * 0.3)
    - Math.max(0, player.age - 29) * 2.2
    + (SCARCE_ROLES.has(player.role) ? 4 : 0)
    - Math.min(10, (player.faWeeksUnsigned ?? 0) * 0.1);
}

// Tetto pool ~420 con quote per ruolo e protezioni: migliori 85+
// per ruolo, giovani con potenziale alto, draftati recenti.
export function pruneFreeAgentPool(state, { cap = FREE_AGENT_POOL_CAP } = {}) {
  ensureMarket(state);
  const pool = state.freeAgents ?? [];
  if (pool.length <= cap) return { kept: pool.length, removed: 0, protectedCount: 0 };
  const templateTotal = ROSTER_TEMPLATE.reduce((sum, [, count]) => sum + count, 0);
  const quotas = Object.fromEntries(ROSTER_TEMPLATE.map(([role, count]) => [
    role, Math.max(['K', 'P', 'LS'].includes(role) ? 10 : 8,
      Math.round(cap * count / templateTotal)),
  ]));
  const protectedIds = new Set();
  for (const [role] of ROSTER_TEMPLATE) {
    pool.filter((player) => player.role === role && player.overall >= 85)
      .sort((a, b) => b.overall - a.overall).slice(0, 2)
      .forEach((player) => protectedIds.add(player.id));
  }
  for (const player of pool) {
    if (player.age <= 24 && (player.potential ?? 0) >= 85) protectedIds.add(player.id);
    if (player.age <= 24 && player.draftInfo?.year >= state.season - 1) {
      protectedIds.add(player.id);
    }
    if (player.overall >= 90) protectedIds.add(player.id);
  }
  const sorted = [...pool].sort((a, b) =>
    freeAgentKeepScore(state, b) - freeAgentKeepScore(state, a));
  const keep = new Set(protectedIds);
  const roleKept = {};
  for (const player of sorted) {
    if (keep.has(player.id)) {
      roleKept[player.role] = (roleKept[player.role] ?? 0) + 1;
    }
  }
  for (const player of sorted) {
    if (keep.size >= cap) break;
    if (keep.has(player.id)) continue;
    if ((roleKept[player.role] ?? 0) >= (quotas[player.role] ?? 8)) continue;
    keep.add(player.id);
    roleKept[player.role] = (roleKept[player.role] ?? 0) + 1;
  }
  // Quote non riempite (ruoli scarsi nel pool): completa coi migliori restanti.
  for (const player of sorted) {
    if (keep.size >= cap) break;
    keep.add(player.id);
  }
  const before = pool.length;
  state.freeAgents = pool.filter((player) => keep.has(player.id));
  return {
    kept: state.freeAgents.length,
    removed: before - state.freeAgents.length,
    protectedCount: protectedIds.size,
  };
}

// Giocatori di livello minimo generati nel pool comune (utente
// compreso) quando un ruolo non ha candidati accessibili: prezzo
// reale da salaryFor, mai firme inventate a 0,55.
export function ensureMinimumFreeAgents(state, role, { count = 2 } = {}) {
  ensureMarket(state);
  const accessible = state.freeAgents.filter((player) =>
    player.role === role && effectiveFreeAgentAskingPrice(player, state) <= 1.2);
  if (accessible.length >= count) return [];
  const random = createRandom(
    `${state.seed}-fa-minimo-${state.season}-${role}-${state.market.faCounter ?? 0}-${state.freeAgents.length}`);
  const used = new Set(state.freeAgents.map((player) => player.lastName));
  const [minNumber, maxNumber] = NUMBER_RANGES[role] ?? [1, 99];
  const created = [];
  while (accessible.length + created.length < count) {
    const { firstName, lastName } = uniqueName(random, used);
    const overall = role === 'QB' ? random.int(52, 55) : random.int(58, 65);
    state.market.faCounter = (state.market.faCounter ?? state.freeAgents.length) + 1;
    const player = {
      id: `fa-minimo-${role}-${state.market.faCounter}`,
      name: `${firstName} ${lastName}`, firstName, lastName,
      number: random.int(minNumber, maxNumber), role,
      age: random.int(21, 27), overall,
      potential: clamp(overall + random.int(0, role === 'QB' ? 2 : 7), overall, 86),
      morale: random.int(55, 75), form: random.int(50, 70),
      condition: random.int(82, 96), personality: random.pick(PERSONALITIES),
      injuredWeeks: 0, injuryDays: 0, appearance: appearance(random),
      faWeeksUnsigned: 0, faDiscount: 0,
      contract: { salary: 0, yearsLeft: 0, type: 'veteran' },
    };
    player.contract.salary = salaryFor(player);
    state.freeAgents.push(player);
    created.push(player);
  }
  return created;
}

// Prospetti practice generati nel pool comune quando undrafted e
// giovani free agent non bastano per 31 practice squad: stessa
// firma practice per tutti, utente compreso se li firma lui.
export function ensurePracticeProspects(state, { count = 3, insurance = false } = {}) {
  ensureMarket(state);
  const random = createRandom(
    `${state.seed}-practice-prospetti-${state.season}-${state.market.faCounter ?? 0}-${state.freeAgents.length}`);
  const used = new Set(state.freeAgents.map((player) => player.lastName));
  const roles = insurance ? ['QB', 'OL', 'CB', 'K', 'P', 'LS']
    : ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S'];
  const created = [];
  for (let i = 0; i < count; i++) {
    const role = roles[random.int(0, roles.length - 1)];
    const { firstName, lastName } = uniqueName(random, used);
    const overall = insurance ? random.int(68, 73) : random.int(62, 69);
    const [minNumber, maxNumber] = NUMBER_RANGES[role];
    state.market.faCounter = (state.market.faCounter ?? state.freeAgents.length) + 1;
    const player = {
      id: `fa-prospetto-${role}-${state.market.faCounter}`,
      name: `${firstName} ${lastName}`, firstName, lastName,
      number: random.int(minNumber, maxNumber), role,
      age: insurance ? random.int(26, 29) : random.int(21, 24), overall,
      potential: insurance
        ? clamp(overall + random.int(0, 4), overall, 88)
        : clamp(Math.max(78, overall + random.int(6, 14)), overall, 88),
      morale: random.int(55, 80), form: random.int(50, 75),
      condition: random.int(82, 97), personality: random.pick(PERSONALITIES),
      injuredWeeks: 0, injuryDays: 0, appearance: appearance(random),
      faWeeksUnsigned: 0, faDiscount: 0,
      contract: { salary: 0, yearsLeft: 0, type: 'rookie' },
    };
    player.contract.salary = salaryFor(player);
    state.freeAgents.push(player);
    created.push(player);
  }
  return created;
}

// ---------- Practice squad di sviluppo (Fase 1) ----------
// Stelle in practice (2026-12-30, decisione Riccardo): un free
// agent da overall 85 in su può firmare in practice squad, ma se
// a fine stagione è ancora lì torna free agent: niente parcheggi
// oltre la stagione. Il taglio dalla propria rosa verso practice
// resta vietato da 85 in su. Stessa eleggibilità utente e CPU;
// la CPU continua a riempire la practice con candidati di
// sviluppo (practicePlayerKind), non con stelle.
export const PRACTICE_STAR_OVERALL = 85;
export function practicePlayerKind(player) {
  if ((player.overall ?? 0) >= PRACTICE_STAR_OVERALL) return null;
  const gap = (player.potential ?? player.overall) - player.overall;
  const prospectAge = ['QB', 'OL'].includes(player.role) ? 26 : 25;
  if (player.age <= prospectAge && player.overall >= 62
    && ((player.potential ?? 0) >= 78 || gap >= 6)) return 'prospetto';
  if (player.age <= 29 && player.overall >= 68 && SCARCE_ROLES.has(player.role)) {
    return 'assicurazione';
  }
  if (player.age > 29 && player.overall >= 72 && SCARCE_ROLES.has(player.role)) {
    return 'veterano';
  }
  return null;
}

export function isPracticeDevelopmentCandidate(player) {
  return practicePlayerKind(player) !== null;
}

function practiceSlotAvailable(team, player) {
  const squad = team.practiceSquad ?? [];
  if (squad.length >= PRACTICE_SQUAD_LIMIT) return false;
  const kind = practicePlayerKind(player);
  if (!kind) return false;
  const counts = { prospetto: 0, assicurazione: 0, veterano: 0 };
  for (const member of squad) {
    const memberKind = practicePlayerKind(member);
    if (memberKind) counts[memberKind]++;
  }
  if (kind === 'prospetto') return counts.prospetto < 7;
  if (kind === 'assicurazione') return counts.assicurazione < 3;
  return counts.veterano < 1;
}

// Rotazione CPU a inizio offseason/prima dei tagli: fuori anziani
// senza potenziale e prospetti fermi da due stagioni sotto i 68.
// La practice utente non viene mai toccata.
export function rotateCpuPracticeSquad(state, team) {
  if (!isCpuTeam(state, team)) return [];
  const released = [];
  team.practiceSquad = (team.practiceSquad ?? []).filter((player) => {
    const stale = (player.overall ?? 0) >= PRACTICE_STAR_OVERALL
      || (player.age >= 30
        && ((player.potential ?? player.overall) - player.overall) < 4
        && !(player.overall >= 72 && SCARCE_ROLES.has(player.role)))
      || ((player.practiceSeasons ?? 0) >= 2 && player.overall < 68)
      || player.age >= 34
      || (player.age > 29 && player.overall < 72);
    if (!stale) return true;
    player.contract = { salary: salaryFor(player), yearsLeft: 0, type: 'veteran' };
    player.faWeeksUnsigned = 0;
    player.faDiscount = 0;
    delete player.practiceSeasons;
    delete player.practiceStarReturnSeason;
    state.freeAgents.push(player);
    released.push(player);
    return false;
  });
  return released;
}

export function fillCpuPracticeSquad(state, team, { target = 9 } = {}) {
  if (!isCpuTeam(state, team)) return [];
  if (!IN_SEASON_PHASES.includes(state.phase) && state.phase !== 'preseason') return [];
  team.practiceEstablished = true;
  const signed = [];
  const failed = new Set();
  let guard = 0;
  while ((team.practiceSquad?.length ?? 0) < Math.min(target, PRACTICE_SQUAD_LIMIT)
    && guard++ < 30) {
    const counts = roleCounts(team);
    const template = Object.fromEntries(ROSTER_TEMPLATE);
    const candidates = [...state.freeAgents]
      .filter((player) => !failed.has(player.id) && practiceSlotAvailable(team, player))
      .filter((player) => team.finance.cash >= 0
        || practiceContractSalary(player, state) <= 0.8)
      .map((player) => ({
        player,
        score: (player.potential ?? player.overall) * 0.55
          + effectiveOverall(player) * 0.45
          - Math.max(0, player.age - 24) * 1.4
          + ((counts[player.role] ?? 0) < (template[player.role] ?? 0) ? 4 : 0)
          + (practicePlayerKind(player) === 'prospetto' ? 5 : 0),
      }))
      .sort((a, b) => b.score - a.score);
    const choice = candidates[0]?.player;
    if (!choice) {
      // Offerta giovani esaurita: prospetti/assicurazioni nel pool comune.
      const prospectCount = (team.practiceSquad ?? [])
        .filter((player) => practicePlayerKind(player) === 'prospetto').length;
      ensurePracticeProspects(state,
        { count: 3, insurance: prospectCount >= 7 });
      continue;
    }
    const result = signFreeAgentToPracticeSquad(state, team.id, choice.id);
    if (result.ok) signed.push(result.player);
    else failed.add(choice.id);
  }
  return signed;
}

export function fillCpuPracticeSquads(state, { target = 9 } = {}) {
  ensureMarket(state);
  const order = state.draft?.order ?? [];
  return [...state.teams]
    .sort((a, b) => {
      const ai = order.indexOf(a.id);
      const bi = order.indexOf(b.id);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    })
    .filter((team) => isCpuTeam(state, team))
    .flatMap((team) => fillCpuPracticeSquad(state, team, { target })
      .map((player) => ({ teamId: team.id, playerId: player.id, kind: 'practice-fill' })));
}

// Promemoria practice utente: solo informazione, nessuna automazione.
export function remindUserPracticeSquad(state) {
  const user = state.teams.find((team) => team.id === state.userTeamId);
  if (!user || (user.practiceSquad?.length ?? 0) >= 5) return false;
  const before = state.inbox?.length ?? 0;
  addInbox(state, {
    id: `practice-promemoria-${state.season}`,
    kind: 'market',
    title: 'Practice squad quasi vuota',
    body: `La tua practice squad ha ${user.practiceSquad?.length ?? 0} giocatori: `
      + 'è il posto dove far crescere giovani a metà ritmo di allenamento. '
      + 'Se vuoi riempirla, firma free agent giovani in Mercato → Rosa e practice. '
      + 'Nessuna firma automatica: la scelta è tua.',
    href: '#/mercato',
  });
  return (state.inbox?.length ?? 0) > before;
}

// ---------- Rinnovi CPU con budget (Fase 1) ----------
// Stessa domanda e probabilità dell'utente (proposeRenewal).
// Priorità nucleo: titolari forti, ruoli scarsi, età fino a 29,
// potenziale residuo. Budget cap anno prossimo + pavimento cassa.
export function renewCpuContracts(state, { maxPerTeam = 4 } = {}) {
  ensureMarket(state);
  if (state.liveMatch) return [];
  const bucket = IN_SEASON_PHASES.includes(state.phase)
    ? `${state.season}-${state.phase}-${Math.floor((state.week ?? 0) / 6)}`
    : `${state.season}-${state.phase}`;
  // Un passaggio per bucket: le chiamate settimanali successive
  // non devono ricalcolare domande per tutta la lega.
  if (state.market.cpuRenewalBucket === bucket) return [];
  state.market.cpuRenewalBucket = bucket;
  const moves = [];
  for (const team of state.teams) {
    if (!isCpuTeam(state, team)) continue;
    const plan = cpuOffseasonPlan(state, team);
    let budget = plan.renewalBudget;
    let attempted = 0;
    const minimums = Object.fromEntries(STARTER_SLOTS);
    const ranks = new Map();
    for (const [role] of ROSTER_TEMPLATE) {
      [...team.roster].filter((player) => player.role === role)
        .sort((a, b) => b.overall - a.overall)
        .forEach((player, index) => ranks.set(player.id, index));
    }
    const candidates = [...team.roster]
      .filter((player) => ((player.contract?.yearsLeft ?? 0) <= 1
          || ((player.contract?.yearsLeft ?? 0) === 2
            && player.overall >= 82 && player.age <= 28))
        && player.contract?.type !== 'practice'
        && player.cpuRenewalBucket !== bucket)
      .map((player) => {
        const roleRank = ranks.get(player.id) ?? 99;
        const starter = roleRank < (minimums[player.role] ?? 1);
        const score = player.overall
          + (starter ? 8 : 0)
          + (SCARCE_ROLES.has(player.role) ? 3 : 0)
          + Math.min(8, Math.max(0, (player.potential ?? player.overall) - player.overall)) * 0.5
          - Math.max(0, player.age - 29) * 2.5;
        return { player, score, starter };
      })
      .filter(({ player, starter }) =>
        (starter && player.overall >= 76) || player.overall >= 84
        || (SCARCE_ROLES.has(player.role) && player.overall >= 78))
      .map((entry) => {
        const demand = renewalDemand(entry.player, state);
        return { ...entry, demand, score: entry.score - demand * 0.55 };
      })
      .sort((a, b) => b.score - a.score);
    for (const { player, demand } of candidates) {
      const reformWindow = state.market?.reformExtensionWindow;
      const inReformWindow = reformWindow
        && (state.season === reformWindow.season
          || (state.phase === 'season-end' && state.season + 1 === reformWindow.season))
        && player.overall >= 80 && player.age <= 30
        && (player.contract?.yearsLeft ?? 0) <= 1;
      if (attempted >= (inReformWindow ? 6 : maxPerTeam)) break;
      const preferredYears = player.age <= 26
        ? (player.overall >= 82 ? 6 : 4)
        : player.age <= 29 ? (player.overall >= 84 ? 5 : 4)
          : player.age <= 31 ? 3 : 2;
      const allowedYears = Array.from(
        { length: extensionTermLimit(player) }, (_, index) => index + 1)
        .filter((value) => value >= Math.max(1, preferredYears - 2));
      const years = inReformWindow ? Math.min(2, extensionTermLimit(player))
        : expiryBucketYears(state, team, player,
          Math.min(preferredYears, extensionTermLimit(player)), allowedYears);
      // Offerta vicina alla domanda: sconto solo se budget/cassa
      // stringono, premio se il nucleo è giovane e forte.
      const factor = inReformWindow ? 1.02
        : plan.struggling ? 0.97
          : player.age <= 27 && player.overall >= 86 ? 1.04 : 1.0;
      const offer = roundMoney(demand * factor);
      const signingBonus = roundMoney(offer * 0.15);
      if (offer > budget && player.age > 27) continue;
      if (offer > budget * 1.6) continue;
      if (team.finance.cash - signingBonus < plan.cashFloor
        && offer > 1.2) continue;
      // Estensione futura: non blocca sul cap corrente.
      player.cpuRenewalBucket = bucket;
      attempted++;
      const result = proposeRenewal(state, team.id, player.id,
        { salary: offer, years });
      if (result.ok && result.accepted) {
        budget = roundMoney(budget - offer);
        moves.push({
          teamId: team.id, playerId: player.id, kind: 'rinnovo-cpu',
          salary: offer, years,
        });
      }
    }
  }
  return moves;
}

// ---------- Rientro cap anticipato (Fase 1) ----------
// Prima ristrutturazioni minime necessarie (cassa sufficiente,
// anno void solo per nucleo con contratto lungo e tetto dead
// money futuro), poi tagli a bassa densità mai sotto i minimi.
export function cpuCapReentry(state, team, { targetSpace = null } = {}) {
  ensureMarket(state);
  const moves = [];
  if (!isCpuTeam(state, team)) return moves;
  const plan = cpuOffseasonPlan(state, team);
  const target = targetSpace ?? plan.reserveCap;
  let guard = 0;
  while ((capSummary(state, team).capSpace ?? 0) < target && guard++ < 10) {
    const needed = roundMoney(target - (capSummary(state, team).capSpace ?? 0));
    const futureDead = [1, 2, 3]
      .reduce((sum, offset) => sum + deadMoneyForSeason(team, state.season + offset), 0);
    const restructures = [...team.roster]
      .flatMap((player) => [false, true].map((voidYear) => {
        // Importo minimo necessario, non il massimo convertibile.
        const probe = restructureQuote(state, team, player, null, { voidYear });
        if (!probe.ok || probe.capSavings < 0.5) return null;
        const amount = probe.capSavings <= needed
          ? probe.amount
          : roundMoney(Math.min(probe.maxAmount,
            Math.max(0.5, probe.amount * (needed / probe.capSavings) * 1.05)));
        const quote = restructureQuote(state, team, player, amount, { voidYear });
        return { player, voidYear, quote };
      }))
      .filter(Boolean)
      .filter(({ player, voidYear, quote }) => quote.ok && quote.capSavings >= 0.1
        // Cassa sufficiente sopra il pavimento interno.
        && team.finance.cash - quote.amount >= plan.cashFloor
        // Anno void solo nucleo, contratto lungo, dead futuro contenuto.
        && (!voidYear || (player.overall >= 82 && player.age <= 30
          && (player.contract?.yearsLeft ?? 0) >= 2 && futureDead <= 12)))
      .sort((a, b) => {
        const aEnough = a.quote.capSavings >= needed;
        const bEnough = b.quote.capSavings >= needed;
        if (aEnough !== bEnough) return aEnough ? -1 : 1;
        if (a.voidYear !== b.voidYear) return a.voidYear ? 1 : -1;
        if (a.quote.spreadYears !== b.quote.spreadYears) {
          return b.quote.spreadYears - a.quote.spreadYears;
        }
        return b.quote.capSavings - a.quote.capSavings;
      });
    if (restructures.length) {
      const choice = restructures[0];
      const result = restructureContract(state, team.id, choice.player.id,
        { amount: choice.quote.amount, voidYear: choice.voidYear });
      if (result.ok) {
        moves.push({ teamId: team.id, playerId: choice.player.id, kind: 'ristrutturazione' });
        continue;
      }
    }
    // Tagli a bassa densità con risparmio cap reale positivo e
    // senza alimentare la spirale: niente buyout cash oltre il
    // pavimento cassa e dead money futuro proporzionato al
    // risparmio immediato. Se nessun taglio è sano, si aspetta:
    // meglio sopra la riserva che distrutti in cassa.
    const candidates = cutCandidatesByDensity(state, team)
      .map((entry) => ({ ...entry, quote: buyoutQuote(state, team, entry.player) }))
      .filter(({ quote }) => quote.capSpaceDelta >= 0.4
        && (quote.cash <= 1 || team.finance.cash - quote.cash >= plan.cashFloor)
        && quote.futureDead <= Math.max(3, quote.capSpaceDelta * 1.5));
    if (!candidates.length) break;
    const candidate = candidates[0].player;
    const result = cutPlayer(state, team.id, candidate.id,
      { practiceSquad: practiceSlotAvailable(team, candidate) });
    if (!result.ok) break;
    moves.push({ teamId: team.id, playerId: candidate.id, kind: 'taglio-cap' });
  }
  return moves;
}

export function cpuCapReentryAll(state) {
  ensureMarket(state);
  return state.teams
    .filter((team) => isCpuTeam(state, team)
      && (capSummary(state, team).capSpace ?? 0) < cpuOffseasonPlan(state, team).reserveCap)
    .flatMap((team) => cpuCapReentry(state, team));
}

// ---------- Cancello finale rose (Fase 0/1) ----------
// A inizio regular season ogni CPU a 53, minimi coperti, sotto cap,
// a prezzi reali. Deve essere un controllo che non scatta quasi mai:
// la pianificazione vera è avvenuta prima (rinnovi/FA/tagli).
export function finalRosterGate(state) {
  ensureMarket(state);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const report = [];
  // Prima tagli/rientro di tutti (i tagliati tornano nel pool).
  for (const team of state.teams) {
    if (!isCpuTeam(state, team)) continue;
    rotateCpuPracticeSquad(state, team);
    autoCutRoster(state, team.id);
    enforceSalaryCap(state, team.id);
  }
  const fillOrder = [...state.teams].sort((a, b) => {
    const order = state.draft?.order ?? [];
    const ai = order.indexOf(a.id);
    const bi = order.indexOf(b.id);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  for (const team of fillOrder) {
    let guard = 0;
    while (guard++ < 60) {
      const counts = roleCounts(team);
      const missingRole = STARTER_SLOTS
        .find(([role, minimum]) => (counts[role] ?? 0) < minimum)?.[0] ?? null;
      if (team.roster.length >= ROSTER_LIMIT && !missingRole) break;
      const role = missingRole;
      // 1) Promozione practice migliore per il ruolo scoperto.
      const practice = [...(team.practiceSquad ?? [])]
        .filter((player) => !role || player.role === role)
        .sort((a, b) => effectiveOverall(b) - effectiveOverall(a))[0];
      if (practice && team.roster.length < ROSTER_LIMIT
        && promotePracticePlayer(state, team.id, practice.id).ok) continue;
      // 2) Free agent accessibile a prezzo reale (sconto invenduto
      // incluso), migliore valore tra gli economici se cassa/cap stretti.
      const plan = isCpuTeam(state, team) ? cpuOffseasonPlan(state, team) : null;
      const candidates = [...state.freeAgents]
        .filter((player) => !role || player.role === role)
        .map((player) => ({
          player, asking: effectiveFreeAgentAskingPrice(player, state),
        }))
        .filter(({ asking }) => freeAgentCapCheck(state, team, asking).ok
          && (asking <= 1.2 || team.finance.cash - asking * FREE_AGENT_SIGNING_BONUS_RATE >= -25))
        .sort((a, b) => {
          const score = ({ player, asking }) => effectiveOverall(player)
            - asking * (plan?.struggling ? 2.2 : 0.8)
            + (player.age <= 25 ? 2 : 0);
          return score(b) - score(a);
        });
      let choice = candidates[0];
      if (!choice) {
        const created = ensureMinimumFreeAgents(state, role ?? 'WR', { count: 3 });
        if (!created.length) break;
        continue;
      }
      if (team.roster.length >= ROSTER_LIMIT) {
        // Ruolo scoperto a 53: esce l'esubero a densità più bassa.
        const surplus = cutCandidatesByDensity(state, team)
          .find(({ player }) => player.role !== role)?.player;
        if (!surplus) break;
        const cut = cutPlayer(state, team.id, surplus.id,
          { practiceSquad: practiceSlotAvailable(team, surplus) });
        if (!cut.ok) break;
        continue;
      }
      const { player, asking } = choice;
      state.freeAgents = state.freeAgents.filter((item) => item.id !== player.id);
      player.contract = reformContract(state, player, asking, 1, { advanceRate: FREE_AGENT_SIGNING_BONUS_RATE });
      delete player.faDiscount;
      delete player.faWeeksUnsigned;
      player.morale = clamp((player.morale ?? 65) + 3, 5, 99);
      player.moraleReason = 'Firmato per completare la rosa';
      team.roster.push(player);
      addLedger(state, team, `Bonus firma ${player.name}`,
        -roundMoney(asking * FREE_AGENT_SIGNING_BONUS_RATE), 'mercato');
      autoDepthChart(team, { onlyMissing: true });
    }
    if (isCpuTeam(state, team)) enforceSalaryCap(state, team.id);
    const counts = roleCounts(team);
    report.push({
      teamId: team.id,
      rosterSize: team.roster.length,
      missingMinimums: STARTER_SLOTS
        .filter(([role, minimum]) => (counts[role] ?? 0) < minimum)
        .map(([role]) => role),
      overCap: capSummary(state, team).overCap,
      capSpace: capSummary(state, team).capSpace,
    });
  }
  state.market.finalGateReport = report;
  return report;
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
  // Rinnovi CPU del nucleo in scadenza prima che i contratti
  // scadano: stessa domanda/probabilità dell'utente, con budget.
  // Chi non rientra nel budget viene lasciato scadere consapevolmente.
  renewCpuContracts(state);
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
        contract.salary = contractSalaryForSeason(player, draftYear);
        contract.baseSalary = contract.salary;
        delete contract.restructuredSeason;
      } else if (contract.salarySchedule?.length) {
        contract.salary = contractSalaryForSeason(player, draftYear);
        contract.baseSalary = contract.salary;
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
      applyAnnualDevelopment(player, random);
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
        delete player.contract.salarySchedule;
        delete player.contract.reformContract;
        delete player.contract.legacyFrozen;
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
      applyAnnualDevelopment(player, random, { practice: true });
      player.practiceSeasons = (player.practiceSeasons ?? 0) + 1;
      // Lo sconto da invenduto vale per la stagione di firma in
      // practice; chi resta in practice oltre non è più un
      // free agent invenduto (le stelle 85+ tornano libere sotto).
      delete player.faDiscount;
      delete player.faWeeksUnsigned;
      player.contract = {
        salary: practiceContractSalary(player, state), yearsLeft: 1, type: 'practice',
      };
    }
    // Rotazione practice CPU: anziani senza potenziale e prospetti
    // fermi escono nel pool; la practice utente resta intatta.
    if (team.id !== state.userTeamId && !team.isUser) {
      // rotateCpuPracticeSquad inserisce già i rilasciati nel pool:
      // riaggiungerli qui creava i cloni (2026-12-28).
      rotateCpuPracticeSquad(state, team);
    }
    for (const member of Object.values(team.staff ?? {})) member.age = Math.min(75, (member.age ?? 45) + 1);
    autoDepthChart(team, { onlyMissing: true });
  }
  // Anche i free agent invecchiano e calano da svincolati, con
  // sconto da invenduto e ritiri dai 33 anni senza squadra.
  ageFreeAgentPoolOffseason(state, random);
  // Stelle firmate in practice da free agent e mai promosse:
  // a fine stagione tornano libere (2026-12-30). L'invecchiamento
  // annuale è già avvenuto nel giro practice qui sopra.
  const practiceStarsReleased = releasePracticeStarsAtSeasonEnd(state);
  for (const { player } of expired) {
    player.faWeeksUnsigned = 0;
    player.faDiscount = 0;
    player.seasonStats = {};
    player.regularSeasonStats = {};
    player.playoffStats = {};
  }
  state.freeAgents = [
    ...expired.map(({ player }) => player),
    ...state.freeAgents,
  ];
  supplementFreeAgents(state);
  state.season = draftYear;
  state.phase = 'offseason-draft';
  state.week = 0;
  // Rientro cap anticipato a inizio offseason (prima del draft) e
  // tetto pool free agent con protezioni: niente sorprese in
  // preseason, l'avviso va in inbox qui sotto.
  cpuCapReentryAll(state);
  const poolPrune = pruneFreeAgentPool(state);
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
  for (const { player } of userRetired) {
    if (player.overall >= 85) {
      recordCareerEvent(state, {
        id: `ritiro-${player.id}-${draftYear}`, kind: 'ritiro',
        season: draftYear, week: 0,
        title: `Ritiro: ${player.name}`,
        body: `${player.role} · overall ${player.overall} · ${player.age} anni.`,
        href: `#/giocatore/${encodeURIComponent(player.id)}`,
      });
    }
  }
  const userExpired = expired.filter((item) => item.teamId === state.userTeamId);
  const userPracticeStars = practiceStarsReleased
    .filter((item) => item.teamId === state.userTeamId);
  addInbox(state, {
    id: `offseason-${draftYear}`,
    kind: 'market',
    title: `Offseason ${draftYear}: si parte dal draft`,
    // Scaduti e ritiri tuoi: un giocatore per riga, come gli
    // infortunati in Inbox; le note protezioni sono paragrafi a sé.
    body: [
      `Archiviata la ${finishedSeason}. Ordine draft NFL (non-playoff, eliminate ai turni, finalista, campione): scegli in base alle tue scelte registrate.`,
      userExpired.length ? `Contratti scaduti tuoi (ora free agent):\n${userExpired.map((i) => i.player.name).join('\n')}` : '',
      userPracticeStars.length ? `Stelle practice tornate free agent a fine stagione (85+ non promosse):\n${userPracticeStars.map((i) => i.player.name).join('\n')}` : '',
      userRetired.length ? `Ritiri tuoi:\n${userRetired.map((i) => i.player.name).join('\n')}` : '',
      ...protectionNotes,
      poolPrune.removed > 0
        ? `Pool free agent riordinato: ${poolPrune.removed} svincolati senza squadra da tempo sono usciti dal mercato (restano i migliori per ruolo, i giovani con potenziale e i draftati recenti). Pool attuale: ${poolPrune.kept} giocatori.`
        : '',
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
  const counts = roleCounts(team);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  // Budget-aware e solo stima scout, come l'utente: cap hit rookie
  // della scelta corrente contro spazio cap e riserva per le scelte
  // restanti; il gap potenziale stimato conta, così un bust di
  // ceiling inganna anche le CPU.
  const pick = currentDraftPick(state);
  const rookieCost = pick
    ? rookieContractSalary(pick.round, pick.pickInRound, state.teams.length, state) : 1;
  const capSpace = capSummary(state, team).capSpace ?? 0;
  const remainingPicks = (state.draft.picks ?? [])
    .filter((item) => !item.prospectId && item.ownerTeamId === team.id).length;
  const reserve = Math.max(0, remainingPicks - 1) * 0.9;
  const budgetPenalty = Math.max(0, rookieCost - Math.max(0, capSpace - reserve)) * 1.6
    + (team.finance?.cash < 0 ? rookieCost * 0.35 : 0);
  const scores = new Map(available.map((prospect) => {
    const estimate = scoutEstimate(state, team, prospect);
    const estimatedPotential = (estimate.potentialMin + estimate.potentialMax) / 2;
    const scarceBonus = SCARCE_ROLES.has(prospect.role)
      && (counts[prospect.role] ?? 0) <= (minimums[prospect.role] ?? 1) ? 1.6 : 0;
    return [prospect.id, estimate.overall + (needs[prospect.role] ? 3.2 : 0)
      + scarceBonus
      + Math.max(0, estimatedPotential - estimate.overall) * 0.35
      - budgetPenalty];
  }));
  return [...available].sort((a, b) => scores.get(b.id) - scores.get(a.id))[0];
}

// Stipendio rookie per round 1-7 e posizione nel round (scala
// ripida in testa in finances): la posizione viene riscalata su
// 1..32 per leghe più piccole; con state, indicizzazione ai gradini
// cap e moltiplicatore di transizione dei salvataggi esistenti.
export function rookieContractSalary(round, pickInRound = 1, teamCount = 32, state = null) {
  const scaledPick = teamCount >= 32
    ? clamp(pickInRound, 1, 32)
    : 1 + (clamp(pickInRound, 1, teamCount) - 1) * 31 / Math.max(1, teamCount - 1);
  return rookieSalary(round, scaledPick, { state });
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
    cutPlayer.contract = { salary: salaryFor(cutPlayer, { state }), yearsLeft: 0, type: 'veteran' };
    cutPlayer.buyout = buyout;
    state.freeAgents.push(cutPlayer);
  }
  const { scoutNoise, scoutPotentialNoise, college, traitHint, ...player } = prospect;
  const rookieYears = pick.round === 1 ? 5 : pick.round <= 3 ? 4
    : pick.round <= 5 ? 3 : 2;
  player.contract = reformContract(state, player,
    rookieContractSalary(pick.round, pick.pickInRound, state.teams.length, state),
    rookieYears, { type: 'rookie' });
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
    player.contract = { salary: Math.round(rookieSalary(7, 32, { state }) * 0.85 * 100) / 100, yearsLeft: 0, type: 'rookie' };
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

// Fattore domanda Fase 3: niente più sconto automatico quando il
// cap di lega stringe (le stelle si scontavano da sole proprio
// quando la lega ne era satura). Al suo posto la domanda vera:
// squadre con bisogno nel ruolo e spazio cap. Stelle contese fino a
// +20%, ruoli non cercati giù solo fino a −6%.
const demandCache = new WeakMap();
export function freeAgentDemandFactor(state, player) {
  if (!state || !Array.isArray(state.teams) || !player) return 1;
  ensureEconomy(state);
  // Cache per stato: la UI chiede il prezzo di tutto il pool, il
  // bisogno/spazio di lega cambia solo con firme, scambi e stagione.
  // Domanda stabile dentro la finestra: ricalcolarla a ogni firma
  // rendeva la chiusura free agency quadratica sul pool.
  const fingerprint = `${state.season}|${state.phase}`;
  let cache = demandCache.get(state);
  if (cache?.fingerprint !== fingerprint) {
    cache = { fingerprint, values: new Map() };
    demandCache.set(state, cache);
  }
  const cacheKey = `${player.role}|${player.overall}|${player.age}`;
  if (cache.values.has(cacheKey)) return cache.values.get(cacheKey);
  const cap = salaryCapForSeason(state);
  const market = salaryFor(player, { state });
  const target = Object.fromEntries(ROSTER_TEMPLATE)[player.role] ?? 2;
  let interested = 0;
  for (const team of state.teams) {
    const sameRole = (team.roster ?? []).filter((item) => item.role === player.role);
    const best = sameRole.reduce((max, item) => Math.max(max, item.overall), 0);
    const need = sameRole.length < target || best < player.overall - 4;
    if (!need) continue;
    const space = cap - capPayroll(team, null, state.season);
    if (space > Math.max(2, market * 0.8)) interested++;
  }
  const ratio = interested / Math.max(1, state.teams.length);
  const ceiling = player.overall >= 85 ? 1.18 : player.overall >= 80 ? 1.1 : 1.03;
  const factor = clamp(0.93 + ratio * 0.32, 0.93, ceiling);
  cache.values.set(cacheKey, factor);
  return factor;
}

// Compatibilità: prima era lo sconto da cap stretto, ora è il
// fattore domanda (senza giocatore, neutro).
export function marketPriceFactor(state, player = null) {
  return player ? freeAgentDemandFactor(state, player) : 1;
}

// Prezzo richiesto in free agency: mercato indicizzato, durata
// prezzata, domanda, moltiplicatore di transizione per i
// salvataggi esistenti. Dopo la chiusura della finestra chi resta
// invenduto scende di prezzo, con pavimento più basso per i
// veterani in prova e più alto per i giovani.
export function freeAgentAskingPrice(player, state = null, { years = 2 } = {}) {
  if (!state) return salaryFor(player, { years });
  ensureEconomy(state);
  // Alleggerimento 2026-12-24: richieste free agency −4%.
  let price = salaryFor(player, { state, years }) * 0.96
    * freeAgentDemandFactor(state, player)
    * pricePhaseMultiplier(state);
  if (state.phase !== 'offseason-free-agency') {
    price *= player.age >= 30 ? 0.82 : player.age >= 27 ? 0.88 : 0.94;
  }
  const floor = player.age >= 30
    ? minimumSalary(state)
    : Math.max(minimumSalary(state), 0.55 * economyIndexFactor(state));
  return Math.round(clamp(price, floor, 48) * 100) / 100;
}

// Verifica cap reale di una firma free agency allo stipendio
// `asking`: stessa identica di signFreeAgent. Non basta confrontare
// asking con lo spazio cap: contano solo i 53 cap hit più cari,
// quindi firmando il contratto più economico esce dal conteggio e
// il costo reale può essere minore dell'asking; in più il contratto
// minimo (<= 1,2 M€) è sempre firmabile e chi è già sopra cap in
// transizione può firmare se non peggiora. Badge e filtro in UI
// devono usare questa, non asking <= spazio.
export function freeAgentCapCheck(state, team, asking, years = 2) {
  void years;
  // Bonus dentro lo stipendio dichiarato: cap hit = asking.
  const capHit = roundMoney(asking);
  return checkSalaryCap(state, team,
    [...team.roster.map((item) => contractCapHit(item, state.season)), capHit],
    { incomingSalary: asking });
}

export function freeAgentWithinCap(state, team, asking, years = 2) {
  return freeAgentCapCheck(state, team, asking, years).ok;
}

export function signFreeAgent(state, teamId, playerId, years = 2) {
  ensureMarket(state);
  if (state.phase !== 'offseason-free-agency') return { ok: false, reason: 'Free agency chiusa: la finestra è unica, dopo il draft' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const index = state.freeAgents.findIndex((player) => player.id === playerId);
  if (!team || index < 0) return { ok: false, reason: 'Giocatore non disponibile' };
  if (team.roster.length >= PRESEASON_LIMIT) return { ok: false, reason: 'Rosa già a 60: taglia qualcuno in preseason' };
  const player = state.freeAgents[index];
  const term = clamp(Math.round(years) || 2, 1, contractTermLimit(player));
  const salary = effectiveFreeAgentAskingPrice(player, state, term);
  const capCheck = freeAgentCapCheck(state, team, salary, term);
  if (!capCheck.ok) return { ok: false, reason: capCheck.reason, capCheck };
  const signingBonus = Math.round(salary * FREE_AGENT_SIGNING_BONUS_RATE * 100) / 100;
  // Contratti minimi sempre firmabili: una rosa incompleta è peggio
  // del rosso, il freno cassa vale per le firme care.
  if (salary > minimumException(state) && team.finance.cash - signingBonus < -25) {
    return { ok: false, reason: `Cassa insufficiente: bonus firma ${formatMoney(signingBonus)}` };
  }
  state.freeAgents.splice(index, 1);
  delete player.faDiscount;
  delete player.faWeeksUnsigned;
  player.contract = reformContract(state, player, salary, term,
    { advanceRate: FREE_AGENT_SIGNING_BONUS_RATE });
  player.morale = clamp((player.morale ?? 65) + 4, 5, 99);
  player.moraleReason = 'Nuovo contratto firmato';
  team.roster.push(player);
  addLedger(state, team, `Bonus firma ${player.name}`, -signingBonus, 'mercato');
  autoDepthChart(team, { onlyMissing: true });
  if (teamId === state.userTeamId && (player.overall >= 82 || salary >= 8)) {
    recordCareerEvent(state, {
      id: `firma-${player.id}-${state.season}`, kind: 'firma',
      season: state.season, week: 0,
      title: `Firma free agent: ${player.name}`,
      body: `${player.role} · overall ${player.overall} · ${formatMoney(salary)}/anno per ${player.contract.yearsLeft} anni.`,
      href: `#/giocatore/${encodeURIComponent(player.id)}`,
    });
  }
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
  const yearsLeft = player.contract?.yearsLeft ?? 0;
  const earlyCore = yearsLeft === 2 && player.overall >= 82 && player.age <= 28;
  if (yearsLeft > 1 && !earlyCore) return false;
  return IN_SEASON_PHASES.includes(state.phase) || state.phase === 'preseason'
    || state.phase === 'season-end'
    || state.phase === 'offseason-draft'
    || state.phase === 'offseason-free-agency';
}

// Richiesta annua del giocatore Fase 3: vicino al mercato vero
// (curva ripida, domanda, durata prezzata, transizione), piccolo
// premio per le stelle, morale con peso ridotto. Pavimento più
// basso per i veterani in declino: chi cala può anche scendere di
// prezzo rispetto al contratto attuale.
export function renewalDemand(player, state = null, years = 2) {
  const term = clamp(Math.round(years) || 2, 1, extensionTermLimit(player));
  const market = state
    ? salaryFor(player, { state, years: term })
      * (1 + (freeAgentDemandFactor(state, player) - 1) * 0.5)
      * pricePhaseMultiplier(state)
    : salaryFor(player, { years: term });
  const starPremium = player.overall >= 88 ? 1.05 : player.overall >= 84 ? 1.02 : 1;
  const morale = Number.isFinite(player.morale) ? player.morale : 65;
  const moraleFactor = morale < 50 ? 1.08 : morale < 60 ? 1.04 : morale > 80 ? 0.98 : 1;
  const current = player.contract?.salary ?? 0;
  const floorFactor = player.age >= 32 ? 0.6 : player.age >= 30 ? 0.72 : 0.85;
  const demand = Math.max(market * starPremium * moraleFactor, current * floorFactor);
  return Math.round(clamp(demand, minimumSalary(state), 48) * 100) / 100;
}

// Probabilità di accettazione 0..1, mostrata in chiaro in modale
// come fascia (alta/media/bassa) prima di proporre.
export function renewalAcceptanceChance(player, { salary, years, state = null } = {}) {
  const demand = renewalDemand(player, state, years);
  const ratio = demand > 0 ? (Number(salary) || 0) / demand : 1;
  const term = clamp(Math.round(years) || 2, 1, extensionTermLimit(player));
  const morale = Number.isFinite(player.morale) ? player.morale : 65;
  let chance = 0.78 + (ratio - 1) * 1.8 + (morale - 65) / 220;
  // Età e durata: il veterano vuole sicurezza, il giovane forte
  // non si lega a lungo a sconto.
  if (player.age >= 32) chance += term >= 2 ? 0.1 : -0.04;
  if (player.age <= 26 && player.overall >= 84) chance -= term >= 3 ? 0.1 : 0.03;
  if (player.overall >= 88 && ratio < 1) chance -= 0.12;
  if (ratio >= 1.15) chance = Math.max(chance, 0.93);
  return clamp(chance, 0.02, 0.97);
}

export function proposeRenewal(state, teamId, playerId, { salary, years } = {}) {
  ensureMarket(state);
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: rinnovi bloccati fino a fine cronaca' };
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const player = team?.roster.find((candidate) => candidate.id === playerId);
  if (!team || !player) return { ok: false, reason: 'Giocatore non in rosa' };
  if (!renewalEligible(state, team, player)) {
    return { ok: false, reason: (player.contract?.yearsLeft ?? 0) > 1
      ? `Contratto non in scadenza: restano ${player.contract.yearsLeft} anni, estensione anticipata solo per nucleo 82+ fino a 28 anni a 2 anni dalla scadenza`
      : 'Estensioni disponibili a stagione in corso e in preseason, nell\'ultimo anno di contratto' };
  }
  const weekKey = `${state.season}-${state.phase}-${state.week ?? 0}`;
  const today = state.calendar?.date;
  if (today && player.renewalRetryDate && diffDays(today, player.renewalRetryDate) > 0) {
    return { ok: false, reason: `Ha appena rifiutato: riprova dal ${formatDateShort(player.renewalRetryDate)}` };
  }
  if (!today && player.renewalRejectedWeek === weekKey) {
    return { ok: false, reason: 'Ha appena rifiutato: riprova dalla prossima settimana' };
  }
  const term = clamp(Math.round(years) || 2, 1, extensionTermLimit(player));
  const offer = Math.round(clamp(Number(salary) || renewalDemand(player, state, term), 0.3, 48) * 100) / 100;
  const signingBonus = Math.round(offer * 0.15 * 100) / 100;
  if (offer > minimumException(state) && team.finance.cash - signingBonus < -25) {
    return { ok: false, reason: `Cassa insufficiente: anticipo rinnovo ${formatMoney(signingBonus)}` };
  }
  // Estensione dalla stagione successiva alla scadenza corrente:
  // stipendio in corso invariato, controllo sul monte impegnato
  // della prima stagione di estensione.
  const yearsLeft = Math.max(1, player.contract?.yearsLeft ?? 1);
  const extensionStartSeason = state.season + yearsLeft;
  const offset = extensionStartSeason - state.season;
  const futureCap = salaryCapForSeason(state, extensionStartSeason);
  const committedOthers = deadMoneyForSeason(team, extensionStartSeason)
    + team.roster.filter((item) => item.id !== player.id
      && (item.contract?.yearsLeft ?? 0) > offset)
      .reduce((sum, item) => sum + contractCapHit(item, extensionStartSeason), 0);
  const projectedFuture = roundMoney(committedOthers + offer);
  if (offer > minimumException(state) && projectedFuture > futureCap + 0.001) {
    return {
      ok: false,
      reason: `Estensione oltre il cap ${extensionStartSeason}: impegnati ${formatMoney(projectedFuture)} su cap ${formatMoney(futureCap)}. Libera spazio futuro o offri meno.`,
    };
  }
  // Finestra estensioni transizione: max 6 nucleo a squadra.
  const reformWindow = state.market?.reformExtensionWindow;
  const inReformWindow = reformWindow
    && (state.season === reformWindow.season
      || (state.phase === 'season-end' && state.season + 1 === reformWindow.season))
    && ['season-end', 'offseason-draft', 'offseason-free-agency', 'preseason'].includes(state.phase)
    && player.overall >= 80 && player.age <= 30 && yearsLeft <= 1;
  if (inReformWindow
    && (reformWindow.usedByTeam?.[team.id] ?? 0) >= reformWindow.maxPerTeam) {
    return { ok: false, reason: `Finestra estensioni riforma: già usate ${reformWindow.maxPerTeam} estensioni nucleo` };
  }
  const demand = renewalDemand(player, state, term);
  const chance = renewalAcceptanceChance(player, { salary: offer, years: term, state });
  player.renewalAttempts = (player.renewalAttempts ?? 0) + 1;
  const random = createRandom(`${state.seed}-rinnovo-${player.id}-${state.season}-${player.renewalAttempts}`);
  if (!random.chance(chance)) {
    player.renewalRejectedWeek = weekKey;
    if (today) player.renewalRetryDate = addDays(today, 3);
    player.morale = clamp((player.morale ?? 65) - 3, 5, 99);
    player.moraleReason = 'Rinnovo rifiutato: vuole valutare il mercato';
    if (teamId === state.userTeamId) addInbox(state, {
      id: `rinnovo-rifiutato-${player.id}-${weekKey}-${player.renewalAttempts}`,
      title: `Rinnovo rifiutato: ${player.name}`,
      body: `${player.name} ha rifiutato ${formatMoney(offer)}/anno per ${term} ${term === 1 ? 'anno' : 'anni'} (richiesta circa ${formatMoney(demand)}/anno). Morale in calo: riprova tra tre giorni o lascialo andare in free agency.`,
    });
    return { ok: true, accepted: false, player, salary: offer, years: term, demand, chance };
  }
  // Accettato: estensione appesa dopo la scadenza corrente.
  const oldContract = ensureContract(player);
  const existingSchedule = oldContract.salarySchedule?.length
    ? oldContract.salarySchedule.filter((entry) => entry.season < extensionStartSeason)
    : Array.from({ length: yearsLeft }, (_, index) => ({
      season: state.season + index,
      salary: roundMoney(index === 0 ? oldContract.salary
        : (oldContract.baseSalary || oldContract.salary)
          + (oldContract.bonusProration ?? [])
            .filter((entry) => entry.season === state.season + index)
            .reduce((sum, entry) => sum + entry.amount, 0)),
    }));
  player.contract = {
    ...oldContract,
    yearsLeft: yearsLeft + term,
    type: 'veteran',
    guaranteedPct: 0.5,
    salarySchedule: [
      ...existingSchedule,
      ...contractSalarySchedule(extensionStartSeason, offer, term),
    ],
    bonusProration: (oldContract.bonusProration ?? [])
      .filter((entry) => entry.season >= extensionStartSeason + term),
    cashAdvance: signingBonus,
    advanceSeason: extensionStartSeason,
    extensionStartSeason,
    reformContract: true,
  };
  if (inReformWindow) {
    reformWindow.usedByTeam ??= {};
    reformWindow.usedByTeam[team.id] = (reformWindow.usedByTeam[team.id] ?? 0) + 1;
  }
  delete player.renewalRejectedWeek;
  delete player.renewalRetryDate;
  player.morale = clamp((player.morale ?? 65) + 5, 5, 99);
  player.moraleReason = 'Rinnovo firmato a stagione in corso';
  addLedger(state, team, `Anticipo estensione ${player.name}`, -signingBonus, 'mercato');
  delete player.cpuRenewalBucket;
  if (teamId === state.userTeamId) {
    recordCareerEvent(state, {
      id: `rinnovo-${player.id}-${weekKey}-${player.renewalAttempts}`, kind: 'rinnovo',
      title: `Rinnovo firmato: ${player.name}`,
      body: `${formatMoney(offer)}/anno per ${term} ${term === 1 ? 'anno' : 'anni'} dal ${extensionStartSeason}.`,
      href: `#/giocatore/${encodeURIComponent(player.id)}`,
    });
  }
  if (teamId === state.userTeamId) addInbox(state, {
    id: `rinnovo-firmato-${player.id}-${weekKey}-${player.renewalAttempts}`,
    title: `Rinnovo firmato: ${player.name}`,
    body: `${player.name} resta: estensione dal ${extensionStartSeason} a ${formatMoney(offer)}/anno per ${term} ${term === 1 ? 'anno' : 'anni'} indicizzati al cap, anticipo ${formatMoney(signingBonus)} dentro lo stipendio. Stipendio corrente invariato.`,
  });
  return { ok: true, accepted: true, player, salary: offer, years: term, demand, chance, signingBonus, extensionStartSeason };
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
  return Math.round(clamp(effectiveFreeAgentAskingPrice(player, state) * 0.3, 0.35, 2.5) * 100) / 100;
}

// Fine stagione: le stelle 85+ firmate in practice da free agent
// e mai promosse tornano libere, per tutte le squadre. Chi è
// cresciuto fino a 85 in practice (mai firmato da stella) resta:
// la regola colpisce il parcheggio, non lo sviluppo.
export function releasePracticeStarsAtSeasonEnd(state) {
  const released = [];
  for (const team of state.teams ?? []) {
    team.practiceSquad = (team.practiceSquad ?? []).filter((player) => {
      if (player.practiceStarReturnSeason == null) return true;
      player.contract = { salary: salaryFor(player), yearsLeft: 0, type: 'veteran' };
      player.faWeeksUnsigned = 0;
      player.faDiscount = 0;
      player.seasonStats = {};
      player.regularSeasonStats = {};
      player.playoffStats = {};
      delete player.practiceSeasons;
      delete player.practiceStarReturnSeason;
      state.freeAgents.push(player);
      released.push({ player, teamId: team.id });
      return false;
    });
  }
  return released;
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
  // Emergenza cassa: la practice economica (bonus minimo) resta
  // firmabile anche in rosso profondo, altrimenti la practice
  // crolla e lo sviluppo si ferma (caso Foxes 2029).
  if (team.finance.cash - signingBonus < -25 && salary > 0.8) {
    return { ok: false, reason: `Cassa insufficiente: bonus firma ${formatMoney(signingBonus)}` };
  }
  state.freeAgents.splice(index, 1);
  // Sconto da invenduto conservato in practice: la promozione si
  // prezza sulla richiesta effettiva, sconto incluso, non sulla
  // curva piena. Viene azzerato a promozione/taglio/rilascio.
  player.practiceSeasons = 0;
  // Stella 85+ firmata da libera: se a fine stagione è ancora in
  // practice torna free agent (promuovila prima per tenerla).
  if ((player.overall ?? 0) >= PRACTICE_STAR_OVERALL) {
    player.practiceStarReturnSeason = state.season;
  } else {
    delete player.practiceStarReturnSeason;
  }
  player.contract = { salary, yearsLeft: 1, type: 'practice' };
  player.morale = clamp((player.morale ?? 65) + 2, 5, 99);
  player.moraleReason = 'Firmato in practice squad';
  team.practiceSquad.push(player);
  addLedger(state, team, `Bonus firma practice ${player.name}`, -signingBonus, 'mercato');
  return {
    ok: true, player, salary, signingBonus,
    returnsFreeAgentAtSeasonEnd: player.practiceStarReturnSeason != null,
  };
}

// Free agency CPU a fasce (Fase 1): 1) minimi/ruoli scarsi,
// 2) upgrade titolari, 3) profondità fino a template, 4) giovani
// economici da camp oltre i 53. Pre-filtro accessibilità cap/cassa
// PRIMA dell'ordinamento, falliti persistenti per tutta la chiusura,
// ripiego ordinato per prezzo crescente, prezzi reali (sconto
// invenduto incluso), durata per età/profilo, budget del pianificatore.
function faContractYears(player, random, state = null, team = null) {
  let preferred;
  if (player.age >= 33) preferred = random.int(1, 2);
  else if (player.age >= 30) preferred = random.int(2, 3);
  else if (player.age >= 27) preferred = player.overall >= 84 ? 5 : player.overall >= 82 ? 4 : 3;
  else preferred = player.overall >= 82 ? random.int(5, 6)
    : player.overall >= 80 ? random.int(4, 5) : random.int(2, 4);
  preferred = Math.min(preferred, contractTermLimit(player));
  if (!state || !team) return preferred;
  const allowed = Array.from({ length: contractTermLimit(player) },
    (_, index) => index + 1)
    .filter((value) => value >= Math.max(1, preferred - 2));
  return expiryBucketYears(state, team, player, preferred, allowed);
}

// Falliti persistenti della chiusura free agency in corso:
// una mappa per squadra, condivisa tra i giri a turno.
let activeFaFailedByTeam = null;

function cpuFillRoster(state, team, target, { limit = Infinity, failed = null } = {}) {
  failed ??= activeFaFailedByTeam?.get(team.id) ?? new Set();
  const random = createRandom(`${state.seed}-fa-${state.season}-${team.id}`);
  const template = Object.fromEntries(ROSTER_TEMPLATE);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const budgeted = isCpuTeam(state, team);
  let signed = 0;
  let supplements = 0;
  let guard = 0;
  while (team.roster.length < target && signed < limit && guard++ < 160) {
    const plan = budgeted ? cpuOffseasonPlan(state, team) : null;
    const counts = roleCounts(team);
    const missingMinimum = Object.keys(minimums)
      .filter((role) => (counts[role] ?? 0) < minimums[role]);
    const needs = rosterNeeds(team);
    const factor = marketPriceFactor(state);
    const cap = salaryCapForSeason(state);
    const currentCapPayroll = capPayroll(team, null, state.season);
    const sortedSalaries = team.roster
      .map((player) => contractCapHit(player, state.season))
      .sort((a, b) => b - a);
    const threshold53 = sortedSalaries[52] ?? 0;
    const capSpace = cap === null ? null : cap - currentCapPayroll;
    // Fascia corrente in base allo stato della rosa.
    const weakestStarter = {};
    for (const [role, slots] of STARTER_SLOTS) {
      const inRole = team.roster.filter((player) => player.role === role)
        .sort((a, b) => effectiveOverall(b) - effectiveOverall(a));
      weakestStarter[role] = inRole[slots - 1]
        ? effectiveOverall(inRole[slots - 1]) : 0;
    }
    const tierOf = (player) => {
      if (missingMinimum.includes(player.role)) return 1;
      if ((counts[player.role] ?? 0) < (template[player.role] ?? 3)
        && effectiveOverall(player) > (weakestStarter[player.role] ?? 0) + 2) return 2;
      if ((counts[player.role] ?? 0) < (template[player.role] ?? 3)) return 3;
      return 4;
    };
    const accessible = (player, asking) => {
      // Regole reali di signFreeAgent, verificate prima di ordinare:
      // niente tentativi sprecati sui candidati cari inaccessibili.
      const signingBonus = asking * FREE_AGENT_SIGNING_BONUS_RATE;
      if (asking > 1.2 && team.finance.cash - signingBonus < -25) return false;
      if (budgeted) {
        const completing = team.roster.length < ROSTER_LIMIT
          || missingMinimum.includes(player.role);
        // Squadre in difficoltà: solo minimi/scontati, niente bonus
        // che sfondino il pavimento cassa (completamento esentato).
        if (!completing && team.finance.cash - signingBonus < plan.cashFloor) return false;
        if (plan.struggling && !completing && asking > 1.2) return false;
        if (team.finance.cash < 0 && asking > 1.2
          && !missingMinimum.includes(player.role)) return false;
        // Riserva cap oltre i 53: la profondità non mangia il margine.
        if (!completing && asking > 1.2 && capSpace !== null
          && capSpace - Math.max(0, asking - threshold53) < plan.reserveCap) return false;
        // Monte cash annuo compatibile con gli introiti previsti.
        if (!completing && plan.payrollCash + asking > plan.cashPayrollBudget + 10) {
          return false;
        }
      }
      if (cap === null || asking <= 1.2) return true;
      const projected = team.roster.length >= ROSTER_LIMIT
        ? currentCapPayroll + Math.max(0, asking - threshold53)
        : currentCapPayroll + asking;
      return projected <= cap + 0.001
        || (currentCapPayroll > cap + 0.001 && projected <= currentCapPayroll + 0.001);
    };
    const candidates = [...state.freeAgents]
      .filter((player) => !failed.has(player.id))
      .filter((player) => missingMinimum.length
        ? missingMinimum.includes(player.role)
        : (counts[player.role] ?? 0) < (template[player.role] ?? 3) + 1)
      .map((player) => ({
        player,
        asking: effectiveFreeAgentAskingPrice(player, state),
      }))
      .filter(({ player, asking }) => accessible(player, asking))
      .map((candidate) => {
        const { player, asking } = candidate;
        const years = faContractYears(player, random, state, team);
        const gap = Math.max(0, (player.potential ?? player.overall) - player.overall);
        const score = effectiveOverall(player)
          + (needs[player.role] ? 5 : 0)
          + (SCARCE_ROLES.has(player.role) ? 1.5 : 0)
          + (player.age <= 25 ? Math.min(10, gap) * 0.45 : gap * 0.1)
          - Math.max(0, player.age - 29) * 1.1
          - asking * (capSpace !== null && capSpace < 12 ? 1.15 : 0.55)
          - asking * years * 0.06
          + random.range(0, 1.5);
        return { ...candidate, years, tier: tierOf(player), score };
      })
      .sort((a, b) => a.tier - b.tier || b.score - a.score);
    // Prova in ordine di fascia/punteggio; se il migliore fallisce
    // il controllo esatto, resta nei falliti persistenti e si passa
    // al successivo senza ricominciare da capo.
    let progressed = false;
    for (const candidate of candidates.slice(0, 12)) {
      const result = signFreeAgent(state, team.id, candidate.player.id, candidate.years);
      if (result.ok) {
        signed++;
        progressed = true;
        break;
      }
      failed.add(candidate.player.id);
    }
    if (progressed) continue;
    // Ripiego economico: prezzo crescente tra gli accessibili.
    const cheap = [...state.freeAgents]
      .filter((player) => !failed.has(player.id))
      .filter((player) => missingMinimum.length
        ? missingMinimum.includes(player.role)
        : (counts[player.role] ?? 0) < (template[player.role] ?? 3) + 1)
      .map((player) => ({ player, asking: effectiveFreeAgentAskingPrice(player, state) }))
      .filter(({ player, asking }) => accessible(player, asking))
      .sort((a, b) => a.asking - b.asking || b.player.overall - a.player.overall);
    let cheapProgress = false;
    for (const candidate of cheap.slice(0, 12)) {
      const result = signFreeAgent(state, team.id, candidate.player.id, 1);
      if (result.ok) {
        signed++;
        cheapProgress = true;
        break;
      }
      failed.add(candidate.player.id);
    }
    if (cheapProgress) continue;
    if (supplements++ >= 2) break;
    // Pool senza candidati accessibili per i ruoli scoperti:
    // minimi generati nel pool comune, a prezzo reale.
    if (missingMinimum.length) {
      for (const role of missingMinimum) ensureMinimumFreeAgents(state, role, { count: 3 });
    } else {
      supplementFreeAgents(state);
    }
  }
  return signed;
}

// Firma consigliati per l'utente: copre i buchi di ruolo con il
// miglior rapporto valore/prezzo, senza superare 60.
export function signRecommendedFreeAgents(state, target = 53) {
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
  // Rinnovi nucleo e rientro cap prima di spendere in free agency.
  renewCpuContracts(state);
  cpuCapReentryAll(state);
  // Firme CPU a turno, una per squadra, in ordine inverso alla
  // classifica (ordine draft). Obiettivo dal pianificatore (cap,
  // cassa, bisogni), falliti persistenti per tutta la chiusura.
  const priorityIds = (state.draft?.order ?? state.teams.map((team) => team.id))
    .filter((id) => id !== state.userTeamId);
  const targets = new Map(priorityIds.map((id) => {
    const team = state.teams.find((candidate) => candidate.id === id);
    return [id, cpuOffseasonPlan(state, team).faTarget];
  }));
  const failedByTeam = new Map(priorityIds.map((id) => [id, new Set()]));
  activeFaFailedByTeam = failedByTeam;
  state.market.faFailedByTeam = {};
  let progress = true;
  let rounds = 0;
  while (progress && rounds++ < 40) {
    progress = false;
    for (const id of priorityIds) {
      const team = state.teams.find((candidate) => candidate.id === id);
      if (!team || team.roster.length >= targets.get(id)) continue;
      const before = team.roster.length;
      cpuFillRoster(state, team, targets.get(id), { limit: 1 });
      if (team.roster.length > before) progress = true;
    }
  }
  // Nessuna CPU sotto i 53 in preseason: ripiego economico finale
  // con minimi generati nel pool comune se serve.
  for (const id of priorityIds) {
    const team = state.teams.find((candidate) => candidate.id === id);
    let guard = 0;
    while (team.roster.length < ROSTER_LIMIT && guard++ < 6) {
      const before = team.roster.length;
      cpuFillRoster(state, team, ROSTER_LIMIT,
        { failed: failedByTeam.get(id) });
      if (team.roster.length > before) continue;
      const counts = roleCounts(team);
      const minimums = Object.fromEntries(STARTER_SLOTS);
      const missing = STARTER_SLOTS
        .find(([role, minimum]) => (counts[role] ?? 0) < minimum)?.[0] ?? 'WR';
      ensureMinimumFreeAgents(state, missing, { count: 4 });
      failedByTeam.get(id).clear();
    }
  }
  for (const [id, failed] of failedByTeam) {
    state.market.faFailedByTeam[id] = [...failed];
  }
  activeFaFailedByTeam = null;
  state.phase = 'preseason';
  state.week = 0;
  // Practice CPU: prime firme giovani già in preseason (il resto
  // dopo i tagli, al cancello finale), rotazione inclusa.
  for (const team of state.teams) {
    if (!isCpuTeam(state, team)) continue;
    rotateCpuPracticeSquad(state, team);
    fillCpuPracticeSquad(state, team, { target: 7 });
  }
  remindUserPracticeSquad(state);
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
  let cash = guaranteedRemaining(player);
  // Anti-churn: garanzia matura a inizio regular season; tagliare
  // in preseason un appena firmato costa max 10% dello stipendio.
  if (contract.reformContract && contract.signedSeason === state.season
    && ['offseason-free-agency', 'preseason'].includes(state.phase)) {
    cash = Math.min(cash, roundMoney(contractSalaryForSeason(player, state.season) * 0.1));
  }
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

export const RESTRUCTURE_SEASON_LIMIT_PCT = 0.10;
export const RESTRUCTURE_MIN_SPREAD_YEARS = 3;

// Guardrail anti-ipoteca, identico per utente e CPU: in una
// stagione una squadra può convertire in bonus al massimo il 10%
// del salary cap. L'uso è persistito in finance, così resta
// conteggiato anche se il giocatore viene poi tagliato o scambiato.
// Nei salvataggi precedenti alla regola viene ricostruito dai
// contratti già ristrutturati in questa stagione ancora in rosa:
// nessuna riscrittura retroattiva, ma niente nuove conversioni
// oltre il tetto nella stessa stagione.
export function restructureUsage(state, team) {
  ensureMarket(state);
  team.finance ??= {};
  const limit = roundMoney(salaryCapForSeason(state) * RESTRUCTURE_SEASON_LIMIT_PCT);
  let usage = team.finance.restructureUsage;
  if (!usage || usage.season !== state.season) {
    const seeded = !usage
      ? (team.roster ?? []).filter((player) => player.contract?.restructuredSeason === state.season)
      : [];
    usage = {
      season: state.season,
      converted: roundMoney(seeded.reduce((sum, player) => sum
        + Math.max(0, (player.contract.baseSalary || 0) - (player.contract.salary || 0)), 0)),
      count: seeded.length,
    };
    team.finance.restructureUsage = usage;
  }
  usage.converted = roundMoney(Math.max(0, Number(usage.converted) || 0));
  usage.count = Math.max(0, Math.trunc(Number(usage.count) || 0));
  return {
    season: state.season,
    converted: usage.converted,
    count: usage.count,
    limit,
    remaining: roundMoney(Math.max(0, limit - usage.converted)),
  };
}

function restructureCommitted(state, team, offset) {
  const season = state.season + offset;
  let total = deadMoneyForSeason(team, season);
  for (const player of team.roster ?? []) {
    const contract = ensureContract(player);
    if ((contract.yearsLeft ?? 0) > offset) {
      total += contractCapHit(player, season);
    } else {
      total += (contract.bonusProration ?? [])
        .filter((entry) => entry.season === season)
        .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);
    }
  }
  return roundMoney(total);
}

// Contratti più efficienti da ristrutturare: spalmo lungo = più
// cap liberato per euro di bonus e quota futura più bassa. È lo
// stesso criterio suggerito all'utente e usato dal rientro CPU.
export function restructureSuggestions(state, team, { limit = 3 } = {}) {
  ensureMarket(state);
  return [...(team?.roster ?? [])]
    .flatMap((player) => [false, true].map((voidYear) => ({
      player, voidYear,
      quote: restructureQuote(state, team, player, null, { voidYear }),
    })))
    .filter(({ quote }) => quote.ok && quote.capSavings >= 0.5)
    .sort((a, b) => (a.voidYear === b.voidYear ? 0 : a.voidYear ? 1 : -1)
      || b.quote.spreadYears - a.quote.spreadYears
      || b.quote.capSavings - a.quote.capSavings
      || a.player.name.localeCompare(b.player.name, currentLocale()))
    .filter((entry, index, entries) => entries.findIndex((other) => other.player.id === entry.player.id) === index)
    .sort((a, b) => b.quote.spreadYears - a.quote.spreadYears
      || b.quote.capSavings - a.quote.capSavings
      || a.player.name.localeCompare(b.player.name, currentLocale()))
    .slice(0, limit);
}

export function restructureQuote(state, team, player, amount = null, { voidYear = false } = {}) {
  ensureMarket(state);
  const contract = ensureContract(player);
  const usage = team ? restructureUsage(state, team) : null;
  const contractMaxAmount = roundMoney(Math.max(0,
    Math.min(contract.salary - 0.55, contract.salary * 0.75)));
  const maxAmount = roundMoney(Math.min(contractMaxAmount, usage?.remaining ?? contractMaxAmount));
  const requestedAmount = amount === null || amount === undefined
    ? null
    : roundMoney(Math.max(0, Number(amount) || 0));
  const converted = requestedAmount === null
    ? maxAmount
    : roundMoney(clamp(requestedAmount, 0, maxAmount));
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
        : roundMoney(contractSalaryForSeason(player, season)
          - (offset === 0 ? converted : 0) + existingQuota + quota),
    });
  }
  let reason = null;
  if (state.liveMatch) reason = 'Partita in corso: ristrutturazioni bloccate fino a fine cronaca';
  else if (!team?.roster.includes(player)) reason = 'Giocatore non in rosa';
  else if (contract.type === 'practice') reason = 'Contratto practice: niente da ristrutturare';
  else if (useVoidYear && contract.voidYearUsed) reason = 'Anno void già usato su questo contratto';
  else if (useVoidYear && contractYears >= 5) reason = 'Spalmo già al massimo di 5 anni: anno void non disponibile';
  else if (spreadYears < RESTRUCTURE_MIN_SPREAD_YEARS) {
    reason = contractYears < 2
      ? `Spalmo minimo ${RESTRUCTURE_MIN_SPREAD_YEARS} anni: un contratto all'ultimo anno non si può più ristrutturare, nemmeno con anno void`
      : `Spalmo minimo ${RESTRUCTURE_MIN_SPREAD_YEARS} anni: aggiungi un anno void per ristrutturare questo contratto`;
  }
  else if (contract.restructuredSeason === state.season) reason = 'Contratto già ristrutturato in questa stagione';
  else if (usage && usage.remaining < 0.5) {
    reason = `Tetto ristrutturazioni stagionale raggiunto: convertiti ${formatMoney(usage.converted)} su ${formatMoney(usage.limit)} (10% del cap)`;
  }
  else if (requestedAmount !== null && requestedAmount > maxAmount + 0.001) {
    reason = contractMaxAmount > maxAmount
      ? `Importo oltre il tetto stagionale: restano ${formatMoney(usage.remaining)} convertibili su ${formatMoney(usage.limit)}`
      : `Importo oltre il massimo convertibile di questo contratto (${formatMoney(contractMaxAmount)})`;
  }
  else if (maxAmount < 0.5) reason = 'Stipendio troppo basso da ristrutturare';
  else if (team.finance.cash < converted) {
    reason = `Cassa insufficiente: bonus ${formatMoney(converted)}, cassa ${formatMoney(team.finance.cash)}`;
  }
  const cap = salaryCapForSeason(state);
  const projectedSalaries = (team?.roster ?? []).map((candidate) => (
    candidate.id === player.id ? capHitAfter : contractCapHit(candidate, state.season)));
  const capPayrollBefore = team ? capPayroll(team, null, state.season) : 0;
  const capPayrollAfter = team ? capPayroll(team, projectedSalaries, state.season) : 0;
  const future = [1, 2].map((offset) => {
    const committedBefore = team ? restructureCommitted(state, team, offset) : 0;
    const quota = schedule[offset]?.quota ?? 0;
    const committedAfter = roundMoney(committedBefore + quota);
    const futureCap = salaryCapForSeason(state, state.season + offset);
    return {
      season: state.season + offset, offset, quota,
      committedBefore, committedAfter, cap: futureCap,
      capSpaceBefore: roundMoney(futureCap - committedBefore),
      capSpaceAfter: roundMoney(futureCap - committedAfter),
    };
  });
  const warnings = [];
  if (team && team.finance.cash - converted < 5) {
    warnings.push(`Cassa dopo il bonus sotto 5,0 M€: ${formatMoney(team.finance.cash - converted)}`);
  }
  for (const row of future) {
    if (row.committedAfter > row.cap + 0.001) {
      warnings.push(`${row.season} già sopra il cap prima del riempimento rosa: impegnati ${formatMoney(row.committedAfter)} su cap ${formatMoney(row.cap)}`);
    }
  }
  return {
    ok: !reason, reason, amount: converted, maxAmount, contractMaxAmount,
    usage, seasonLimit: usage?.limit ?? null,
    seasonConvertedBefore: usage?.converted ?? 0,
    seasonConvertedAfter: roundMoney((usage?.converted ?? 0) + converted),
    seasonRemainingBefore: usage?.remaining ?? null,
    seasonRemainingAfter: usage ? roundMoney(Math.max(0, usage.remaining - converted)) : null,
    cashBefore: team?.finance.cash ?? null,
    cashAfter: team ? roundMoney(team.finance.cash - converted) : null,
    cap, capPayrollBefore, capPayrollAfter,
    capSpaceBefore: roundMoney(cap - capPayrollBefore),
    capSpaceAfter: roundMoney(cap - capPayrollAfter),
    capSpaceDelta: roundMoney(capPayrollBefore - capPayrollAfter),
    future, warnings,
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
  if (contract.salarySchedule?.length) {
    contract.salarySchedule = contract.salarySchedule.map((entry) =>
      entry.season === state.season
        ? { ...entry, salary: roundMoney(entry.salary - quote.amount) }
        : entry);
  }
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
  const usage = restructureUsage(state, team);
  team.finance.restructureUsage = {
    season: state.season,
    converted: roundMoney(usage.converted + quote.amount),
    count: usage.count + 1,
  };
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
      .flatMap((player) => [false, true].map((voidYear) => {
        const probe = restructureQuote(state, team, player, null, { voidYear });
        if (!probe.ok || probe.capSavings < 0.5) return null;
        const amount = probe.capSavings <= needed
          ? probe.amount
          : roundMoney(Math.min(probe.maxAmount,
            Math.max(0.5, probe.amount * (needed / probe.capSavings) * 1.05)));
        return {
          player, voidYear,
          quote: restructureQuote(state, team, player, amount, { voidYear }),
        };
      }))
      .filter(Boolean)
      .filter(({ quote }) => quote.ok && quote.capSavings >= 0.1)
      // Importo minimo necessario e spalmo più efficiente prima;
      // formula normale preferita a parità di spalmo.
      .sort((a, b) => {
        const aEnough = a.quote.capSavings >= needed;
        const bEnough = b.quote.capSavings >= needed;
        if (aEnough !== bEnough) return aEnough ? -1 : 1;
        if (a.voidYear !== b.voidYear) return a.voidYear ? 1 : -1;
        if (a.quote.spreadYears !== b.quote.spreadYears) {
          return b.quote.spreadYears - a.quote.spreadYears;
        }
        return b.quote.capSavings - a.quote.capSavings;
      });
    if (!candidates.length) break;
    const result = restructureContract(state, team.id, candidates[0].player.id,
      { amount: candidates[0].quote.amount, voidYear: candidates[0].voidYear });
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
  if (practiceSquad && (candidate.overall ?? 0) >= PRACTICE_STAR_OVERALL) {
    return { ok: false, reason: `Overall ${candidate.overall}: da ${PRACTICE_STAR_OVERALL} in su niente practice squad, resta in rosa o diventa free agent` };
  }
  const [player] = team.roster.splice(index, 1);
  const buyout = applyContractExit(state, team, player,
    practiceSquad ? 'buyout-practice' : 'buyout');
  let destination = 'free-agent';
  if (practiceSquad && team.practiceSquad.length < PRACTICE_SQUAD_LIMIT) {
    player.contract = {
      salary: practiceContractSalary(player, state), yearsLeft: 1, type: 'practice',
    };
    player.practiceSeasons = 0;
    delete player.practiceStarReturnSeason;
    team.practiceSquad.push(player);
    destination = 'practice-squad';
  } else {
    player.contract = { salary: salaryFor(player), yearsLeft: 0, type: 'veteran' };
    player.faWeeksUnsigned = 0;
    player.faDiscount = 0;
    state.freeAgents.push(player);
  }
  if (teamId === state.userTeamId
    && (player.overall >= 84 || (buyout.currentDead ?? 0) >= 3
      || (buyout.futureDead ?? 0) >= 3)) {
    recordCareerEvent(state, {
      id: `taglio-${player.id}-${state.season}-${state.week ?? 0}`, kind: 'taglio',
      season: state.season, week: state.week ?? 0,
      title: `Taglio: ${player.name}`,
      body: `${player.role} · overall ${player.overall}`
        + `${destination === 'practice-squad' ? ' · in practice squad' : ''}`
        + ` · dead money ${formatMoney((buyout.currentDead ?? 0) + (buyout.futureDead ?? 0))}.`,
      href: `#/giocatore/${encodeURIComponent(player.id)}`,
    });
  }
  player.morale = clamp((player.morale ?? 65) - 6, 5, 99);
  player.moraleReason = destination === 'practice-squad' ? 'Tagliato in practice squad' : 'Tagliato dalla rosa';
  autoDepthChart(team, { onlyMissing: true });
  return { ok: true, player, destination, buyout };
}

export function autoCutRoster(state, teamId) {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const cuts = [];
  if (isCpuTeam(state, team)) rotateCpuPracticeSquad(state, team);
  let guard = 0;
  while (team.roster.length > ROSTER_LIMIT && guard++ < 20) {
    // Scelta dei 53 per densità di valore (età, potenziale, anni
    // residui, dead money e buyout inclusi), mai sotto i minimi.
    const byDensity = cutCandidatesByDensity(state, team);
    const candidate = byDensity[0]?.player
      ?? [...team.roster].sort((a, b) => effectiveOverall(a) - effectiveOverall(b))[0];
    if (!candidate) break;
    // In practice solo chi supera la soglia di sviluppo (CPU);
    // gli altri diventano free agent.
    const toPractice = isCpuTeam(state, team)
      ? practiceSlotAvailable(team, candidate)
      : team.practiceSquad.length < PRACTICE_SQUAD_LIMIT;
    let result = cutPlayer(state, teamId, candidate.id, { practiceSquad: toPractice });
    if (!result.ok && toPractice) {
      result = cutPlayer(state, teamId, candidate.id, { practiceSquad: false });
    }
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
    const density = new Map(cutCandidatesByDensity(state, team)
      .map(({ player, keepScore }) => [player.id, keepScore]));
    const score = (player) => density.get(player.id)
      ?? playerKeepScore(state, team, player);
    const cuttable = team.roster
      .filter((player) => counts[player.role] > (minimums[player.role] ?? 1))
      .sort((a, b) => score(a) - score(b));
    if (team.roster.length > ROSTER_LIMIT && cuttable.length) {
      const candidate = cuttable[0];
      const toPractice = isCpuTeam(state, team)
        ? practiceSlotAvailable(team, candidate) : true;
      let result = cutPlayer(state, teamId, candidate.id, { practiceSquad: toPractice });
      if (!result.ok && toPractice) {
        result = cutPlayer(state, teamId, candidate.id, { practiceSquad: false });
      }
      if (!result.ok) break;
      moves.push(result);
      continue;
    }
    // A 53 (o ruoli al minimo): esce un contratto costoso ed entra
    // un minimo dello stesso ruolo. Il rientro è obbligatorio, ma
    // la scelta guarda l'effetto netto reale: risparmio cap dopo
    // dead money corrente e rimpiazzo, contro dead money futuro e
    // buyout cash generati. Tagliare il peggiore per densità senza
    // guardare il buyout creava la spirale Foxes (2026-12-28).
    const evaluated = [...team.roster]
      .filter((player) => contractCapHit(player, state.season) > 1.2)
      .sort((a, b) => score(a) - score(b))
      .slice(0, 14)
      .map((player) => {
        const quote = buyoutQuote(state, team, player);
        const cheapest = [...state.freeAgents]
          .filter((fa) => fa.role === player.role)
          .map((fa) => effectiveFreeAgentAskingPrice(fa, state))
          .sort((a, b) => a - b)[0] ?? 0.7;
        const net = roundMoney(quote.capHit - quote.currentDead - cheapest);
        const cost = roundMoney(quote.futureDead + quote.cash * 0.5);
        return { player, quote, net, cost, keep: score(player) };
      });
    if (!evaluated.length) break;
    const healthy = evaluated.filter((entry) => entry.net >= 0.3);
    const chosen = healthy.length
      ? healthy.sort((a, b) => (a.cost / a.net) - (b.cost / b.net) || a.keep - b.keep)[0]
      : evaluated.sort((a, b) => b.net - a.net || a.cost - b.cost)[0];
    const candidate = chosen.player;
    // Rimpiazzo a prezzo reale (sconto invenduto incluso): mai
    // firme d'emergenza a 0,55 inventate. Se il pool non ha un
    // candidato economico del ruolo, minimi generati nel pool comune.
    let replacementEntry = [...state.freeAgents]
      .filter((player) => player.role === candidate.role)
      .map((player) => ({
        player, asking: effectiveFreeAgentAskingPrice(player, state),
      }))
      .filter(({ asking }) => asking < contractCapHit(candidate, state.season))
      .sort((a, b) => a.asking - b.asking || b.player.overall - a.player.overall)[0];
    if (!replacementEntry) {
      ensureMinimumFreeAgents(state, candidate.role, { count: 3 });
      replacementEntry = [...state.freeAgents]
        .filter((player) => player.role === candidate.role)
        .map((player) => ({
          player, asking: effectiveFreeAgentAskingPrice(player, state),
        }))
        .sort((a, b) => a.asking - b.asking || b.player.overall - a.player.overall)[0];
    }
    if (!replacementEntry) break;
    const replacement = replacementEntry.player;
    const replacementSalary = replacementEntry.asking;
    team.roster = team.roster.filter((player) => player.id !== candidate.id);
    const buyout = applyContractExit(state, team, candidate, 'buyout-cap');
    candidate.contract = { salary: salaryFor(candidate), yearsLeft: 0, type: 'veteran' };
    candidate.faWeeksUnsigned = 0;
    candidate.faDiscount = 0;
    candidate.morale = clamp((candidate.morale ?? 65) - 6, 5, 99);
    candidate.moraleReason = 'Tagliato per rientrare nel salary cap';
    state.freeAgents.push(candidate);
    state.freeAgents = state.freeAgents.filter((player) => player.id !== replacement.id);
    delete replacement.faDiscount;
    delete replacement.faWeeksUnsigned;
    replacement.contract = { salary: replacementSalary, yearsLeft: 1, type: 'veteran' };
    team.roster.push(replacement);
    addLedger(state, team, `Bonus firma ${replacement.name}`,
      -roundMoney(replacementSalary * FREE_AGENT_SIGNING_BONUS_RATE), 'mercato');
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
  player.faWeeksUnsigned = 0;
  player.faDiscount = 0;
  delete player.practiceSeasons;
  delete player.practiceStarReturnSeason;
  player.morale = clamp((player.morale ?? 65) - 4, 5, 99);
  player.moraleReason = 'Tagliato dalla practice squad';
  state.freeAgents.push(player);
  return { ok: true, player };
}

// Costo annuo di promozione in rosa: 55% della richiesta
// effettiva corrente (combinata, domanda e sconto da invenduto
// inclusi), non 55% della curva base senza stato. Prima un QB 94
// invenduto da 40 settimane costava 14,94 M€ in promozione pur
// chiedendo 16,94 da libero; ora il prezzo segue il mercato vero
// e la UI lo dichiara prima del clic con questa stessa funzione.
export function practicePromotionSalary(player, state = null) {
  return Math.round(Math.max(0.55,
    effectiveFreeAgentAskingPrice(player, state, 1) * 0.55) * 100) / 100;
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
  const salary = practicePromotionSalary(player, state);
  const capCheck = checkSalaryCap(state, team,
    [...team.roster.map((item) => contractCapHit(item, state.season)), salary],
    { incomingSalary: salary });
  if (!capCheck.ok) return { ok: false, reason: capCheck.reason, capCheck };
  team.practiceSquad.splice(index, 1);
  delete player.practiceStarReturnSeason;
  delete player.practiceSeasons;
  delete player.faDiscount;
  delete player.faWeeksUnsigned;
  player.contract = reformContract(state, player, salary, 1);
  team.roster.push(player);
  autoDepthChart(team, { onlyMissing: true });
  return { ok: true, player };
}

// Manutenzione rose CPU in stagione: completamento a 53, promozione
// practice per ruolo scoperto/infortunio titolare o per merito
// (giovane forte contro esubero debole, buyout consapevole),
// rimpiazzo practice la settimana successiva, sconto invenduto
// settimanale del pool. La rosa utente non viene mai toccata.
export function maintainCpuRosters(state) {
  ensureMarket(state);
  if (!IN_SEASON_PHASES.includes(state.phase) && state.phase !== 'preseason') return [];
  if (state.liveMatch) return [];
  ensureInSeasonFreeAgents(state);
  ageFreeAgentPoolWeekly(state);
  const minimums = Object.fromEntries(STARTER_SLOTS);
  const template = Object.fromEntries(ROSTER_TEMPLATE);
  const moves = [];
  const weekKey = `${state.season}-${state.phase}-${state.week ?? 0}`;
  state.market.practiceRefillDue ??= {};
  for (const team of state.teams) {
    if (!isCpuTeam(state, team)) continue;
    // Dead money da tagli/scambi in stagione non lascia la CPU
    // sopra cap fino all'offseason: rientro settimanale dichiarato.
    if (capPayroll(team, null, state.season) > salaryCapForSeason(state) + 0.001) {
      enforceSalaryCap(state, team.id);
    }
    // Rimpiazzo practice dovuto da una promozione della settimana
    // precedente (o practice stabilita scesa sotto le 6 unità).
    const refillDue = state.market.practiceRefillDue[team.id];
    if (team.practiceEstablished
      && ((refillDue && refillDue !== weekKey)
        || (team.practiceSquad?.length ?? 0) < 6)) {
      fillCpuPracticeSquad(state, team, { target: 9 });
      delete state.market.practiceRefillDue[team.id];
    }
    let guard = 0;
    while (team.roster.length < ROSTER_LIMIT && guard++ < 8) {
      const counts = roleCounts(team);
      const missing = Object.keys(minimums)
        .filter((role) => (counts[role] ?? 0) < minimums[role]);
      const needs = rosterNeeds(team);
      const practiceCandidates = [...(team.practiceSquad ?? [])]
        .filter((player) => !missing.length || missing.includes(player.role))
        .sort((a, b) => (effectiveOverall(b) + (needs[b.role] ? 5 : 0))
          - (effectiveOverall(a) + (needs[a.role] ? 5 : 0)));
      let promotedPractice = false;
      for (const practice of practiceCandidates) {
        const promoted = promotePracticePlayer(state, team.id, practice.id);
        if (promoted.ok) {
          moves.push({ teamId: team.id, playerId: practice.id, kind: 'practice' });
          state.market.practiceRefillDue[team.id] = weekKey;
          promotedPractice = true;
          break;
        }
      }
      if (promotedPractice) continue;
      const candidates = [...state.freeAgents]
        .filter((player) => missing.length
          ? missing.includes(player.role)
          : (counts[player.role] ?? 0) < (template[player.role] ?? 3) + 1)
        .map((player) => ({
          player, salary: effectiveFreeAgentAskingPrice(player, state),
        }))
        .filter(({ salary }) => checkSalaryCap(state, team,
          [...team.roster.map((item) => contractCapHit(item, state.season)), salary],
          { incomingSalary: salary }).ok
          && (salary <= 1.2 || team.finance.cash - salary * FREE_AGENT_SIGNING_BONUS_RATE >= -25))
        .sort((a, b) => (effectiveOverall(b.player) + (needs[b.player.role] ? 5 : 0) - b.salary * 0.7)
          - (effectiveOverall(a.player) + (needs[a.player.role] ? 5 : 0) - a.salary * 0.7));
      const choice = candidates[0];
      if (!choice) {
        ensureMinimumFreeAgents(state, missing[0] ?? 'WR', { count: 3 });
        if (guard >= 7) break;
        continue;
      }
      const { player, salary } = choice;
      state.freeAgents = state.freeAgents.filter((candidate) => candidate.id !== player.id);
      delete player.faDiscount;
      delete player.faWeeksUnsigned;
      player.contract = reformContract(state, player, salary, 1, { advanceRate: FREE_AGENT_SIGNING_BONUS_RATE });
      player.morale = clamp((player.morale ?? 65) + 3, 5, 99);
      player.moraleReason = 'Firmato in stagione per completare la rosa';
      team.roster.push(player);
      addLedger(state, team, `Bonus firma ${player.name}`,
        -roundMoney(salary * FREE_AGENT_SIGNING_BONUS_RATE), 'mercato');
      autoDepthChart(team, { onlyMissing: true });
      moves.push({ teamId: team.id, playerId: player.id, kind: 'free-agent' });
    }
    // Promozione per copertura/merito a rosa piena, max una a
    // settimana per squadra: titolare infortunato o giovane practice
    // vicino all'esubero più debole con potenziale superiore.
    if (team.roster.length >= ROSTER_LIMIT && team.practiceSquad?.length
      && team.practiceMeritKey !== weekKey) {
      const counts = roleCounts(team);
      const injuredStarterRoles = new Set(team.roster
        .filter((player) => (player.injuryDays ?? 0) > 0
          || (player.injuredWeeks ?? 0) > 0)
        .filter((player) => {
          const rank = [...team.roster]
            .filter((candidate) => candidate.role === player.role)
            .sort((a, b) => effectiveOverall(b) - effectiveOverall(a))
            .findIndex((candidate) => candidate.id === player.id);
          return rank < (minimums[player.role] ?? 1);
        })
        .map((player) => player.role));
      const surplus = cutCandidatesByDensity(state, team)[0]?.player ?? null;
      const candidate = [...team.practiceSquad]
        .map((player) => ({
          player,
          injuryCover: injuredStarterRoles.has(player.role),
          merit: surplus && ((player.age <= 26
            && effectiveOverall(player) >= effectiveOverall(surplus) - 2
            && (player.potential ?? 0) >= (surplus.potential ?? 0) + 4)
            || effectiveOverall(player) >= effectiveOverall(surplus) + 5),
        }))
        .filter(({ injuryCover, merit }) => injuryCover || merit)
        .sort((a, b) => Number(b.injuryCover) - Number(a.injuryCover)
          || effectiveOverall(b.player) - effectiveOverall(a.player))[0];
      if (candidate && surplus && candidate.player.role !== surplus.role
        || (candidate && surplus && (counts[surplus.role] ?? 0) > (minimums[surplus.role] ?? 1))) {
        const cut = cutPlayer(state, team.id, surplus.id,
          { practiceSquad: false });
        if (cut.ok) {
          const promoted = promotePracticePlayer(state, team.id, candidate.player.id);
          if (promoted.ok) {
            team.practiceMeritKey = weekKey;
            state.market.practiceRefillDue[team.id] = weekKey;
            moves.push({
              teamId: team.id, playerId: candidate.player.id,
              kind: candidate.injuryCover ? 'practice-infortunio' : 'practice-merito',
            });
          }
        }
      }
    }
  }
  return moves;
}
// Offerte practice squad in entrambe le direzioni, con la stessa
// formula: le CPU possono "rubare" dalla practice utente con un
// indennizzo (l'utente accetta o rifiuta) e l'utente può offrire
// lo stesso indennizzo per un giocatore della practice CPU, che
// entra direttamente nella sua rosa. Massimo due movimenti a
// settimana per direzione, overall minimo 68, solo preseason e
// stagione regolare. Chi compra paga l'indennizzo in cassa e un
// contratto da rosa di 2 anni al 70% dello stipendio di mercato.
export const PRACTICE_OFFER_MIN_OVERALL = 68;
export const PRACTICE_OFFER_WEEKLY_LIMIT = 2;

export function practiceOfferCompensation(player) {
  return Math.round((0.6 + Math.max(0, player.overall - 65) * 0.12) * 100) / 100;
}

export function practiceOfferSalary(player, state = null) {
  return Math.round(Math.max(0.6,
    effectiveFreeAgentAskingPrice(player, state, 2) * 0.7) * 100) / 100;
}

function practiceOfferWeekKey(state) {
  return `${state.season}-${state.phase}-${state.week ?? 0}`;
}

export function practiceSquadOffers(state) {
  ensureMarket(state);
  const user = state.teams.find((team) => team.id === state.userTeamId);
  if (!user?.practiceSquad.length || !['regular', 'preseason'].includes(state.phase)) return [];
  const random = createRandom(`${state.seed}-ps-offerte-${state.season}-${state.week}`);
  const dismissed = new Set(state.market.dismissedPracticeOffers ?? []);
  return user.practiceSquad
    .filter((player) => player.overall >= PRACTICE_OFFER_MIN_OVERALL && random.chance(0.4))
    .slice(0, PRACTICE_OFFER_WEEKLY_LIMIT)
    .map((player) => {
      const cpu = random.pick(state.teams.filter((team) => !team.isUser));
      return {
        id: `ps-offerta-${state.season}-${state.week}-${player.id}-${cpu.id}`,
        playerId: player.id, playerName: player.name, role: player.role,
        overall: player.overall, fromTeamId: cpu.id,
        compensation: practiceOfferCompensation(player),
        salary: practiceOfferSalary(player, state),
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

// Trasferimento practice -> rosa dell'altra squadra: stessa
// contabilità in entrambe le direzioni (indennizzo in cassa,
// contratto 2 anni al 70% del mercato, depth chart aggiornata).
function transferPracticePlayer(state, fromTeam, toTeam, player, compensation) {
  const index = fromTeam.practiceSquad.findIndex((candidate) => candidate.id === player.id);
  if (index < 0) return null;
  fromTeam.practiceSquad.splice(index, 1);
  const salary = practiceOfferSalary(player, state);
  delete player.practiceSeasons;
  delete player.practiceStarReturnSeason;
  delete player.faDiscount;
  delete player.faWeeksUnsigned;
  player.contract = reformContract(state, player, salary, 2);
  player.morale = clamp((player.morale ?? 65) + 3, 5, 99);
  player.moraleReason = 'Promosso in rosa dalla practice squad avversaria';
  toTeam.roster.push(player);
  addLedger(state, fromTeam, `Indennizzo practice squad ${player.name}`, compensation, 'mercato');
  addLedger(state, toTeam, `Acquisto practice squad ${player.name}`, -compensation, 'mercato');
  autoDepthChart(toTeam, { onlyMissing: true });
  return { player, salary, compensation };
}

export function acceptPracticeOffer(state, offer) {
  ensureMarket(state);
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: mercato bloccato fino a fine cronaca' };
  const user = state.teams.find((team) => team.id === state.userTeamId);
  const cpu = state.teams.find((team) => team.id === offer.fromTeamId);
  const index = user?.practiceSquad.findIndex((player) => player.id === offer.playerId) ?? -1;
  if (!user || !cpu || index < 0) return { ok: false, reason: 'Offerta non più valida' };
  const player = user.practiceSquad[index];
  const salary = practiceOfferSalary(player, state);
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
  const moved = transferPracticePlayer(state, user, cpu, player, offer.compensation);
  dismissPracticeOffer(state, offer);
  return { ok: true, player, salary: moved.salary };
}

// Practice squad avversarie sfogliabili dall'utente: stessa
// visibilità che le CPU hanno sulla sua, ordinate per overall.
export function cpuPracticeSquadPlayers(state) {
  ensureMarket(state);
  return state.teams
    .filter((team) => team.id !== state.userTeamId)
    .flatMap((team) => (team.practiceSquad ?? []).map((player) => ({
      teamId: team.id,
      teamName: teamLabel(state, team.id),
      player,
      compensation: practiceOfferCompensation(player),
      salary: practiceOfferSalary(player, state),
      eligible: player.overall >= PRACTICE_OFFER_MIN_OVERALL,
    })))
    .sort((a, b) => b.player.overall - a.player.overall
      || (b.player.potential ?? 0) - (a.player.potential ?? 0)
      || a.player.name.localeCompare(b.player.name, 'it'));
}

export function userPracticeOfferStatus(state) {
  ensureMarket(state);
  const key = practiceOfferWeekKey(state);
  const used = (state.market.userPracticeAcquisitions ?? [])
    .filter((entry) => entry.key === key).length;
  return {
    used,
    remaining: Math.max(0, PRACTICE_OFFER_WEEKLY_LIMIT - used),
    limit: PRACTICE_OFFER_WEEKLY_LIMIT,
  };
}

// Offerta dell'utente per un giocatore della practice CPU: entra
// subito nella sua rosa (nessun taglio automatico: se la rosa è
// piena deve fare posto lui, come per le promozioni).
export function offerForCpuPracticePlayer(state, fromTeamId, playerId) {
  ensureMarket(state);
  if (!['regular', 'preseason'].includes(state.phase)) {
    return { ok: false, reason: 'Le offerte practice si fanno in preseason e stagione regolare' };
  }
  if (state.liveMatch) return { ok: false, reason: 'Partita in corso: mercato bloccato fino a fine cronaca' };
  const user = state.teams.find((team) => team.id === state.userTeamId);
  const cpu = state.teams.find((team) => team.id === fromTeamId && team.id !== state.userTeamId);
  const player = cpu?.practiceSquad.find((candidate) => candidate.id === playerId) ?? null;
  if (!user || !cpu || !player) return { ok: false, reason: 'Giocatore non più nella practice avversaria' };
  if (player.overall < PRACTICE_OFFER_MIN_OVERALL) {
    return { ok: false, reason: `Overall ${player.overall}: le offerte practice partono da ${PRACTICE_OFFER_MIN_OVERALL}` };
  }
  if (userPracticeOfferStatus(state).remaining <= 0) {
    return { ok: false, reason: `Hai già preso ${PRACTICE_OFFER_WEEKLY_LIMIT} giocatori dalle practice avversarie questa settimana` };
  }
  const limit = state.phase === 'preseason' ? PRESEASON_LIMIT : ROSTER_LIMIT;
  if (user.roster.length >= limit) {
    return { ok: false, reason: `Rosa già a ${limit}: taglia un giocatore per fare spazio` };
  }
  const compensation = practiceOfferCompensation(player);
  if (user.finance.cash - compensation < -25) {
    return { ok: false, reason: `Cassa insufficiente: indennizzo ${formatMoney(compensation)}` };
  }
  const salary = practiceOfferSalary(player, state);
  const capCheck = checkSalaryCap(state, user,
    [...user.roster.map((item) => contractCapHit(item, state.season)), salary],
    { incomingSalary: salary });
  if (!capCheck.ok) return { ok: false, reason: capCheck.reason, capCheck };
  const moved = transferPracticePlayer(state, cpu, user, player, compensation);
  state.market.userPracticeAcquisitions = [
    ...(state.market.userPracticeAcquisitions ?? []),
    { key: practiceOfferWeekKey(state), playerId: player.id, fromTeamId: cpu.id },
  ].slice(-40);
  // La CPU rimpiazza il posto practice la settimana successiva,
  // come dopo una sua promozione per merito/infortunio.
  state.market.practiceRefillDue ??= {};
  state.market.practiceRefillDue[cpu.id] = practiceOfferWeekKey(state);
  return { ok: true, player, salary: moved.salary, compensation };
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
    const annualBase = contractSalaryForSeason(player, state.season + offset);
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
  if (contract.salarySchedule?.length) {
    contract.salarySchedule = contract.salarySchedule.map((entry) =>
      entry.season >= state.season
        ? { ...entry, salary: roundMoney(entry.salary * (1 - plan.pct)) }
        : entry);
  }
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
      .map((player) => ({ player, value: playerTradeValue(player, state) }))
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
            salary: practicePromotionSalary(player, state),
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
            salary: practicePromotionSalary(player, state),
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
  // Pacchetti con sconto consolidamento su entrambi i lati: molti
  // asset valgono meno della somma piena (packageTradeValue). Il
  // salario trattenuto è cassa, non un asset: resta a valore pieno.
  const giveAssets = [
    ...givePlayers.map((p) => playerTradeValue(p, state)),
    ...givePicks.map((p) => pickValue(state, {
      ...p, protection: effectiveProtection(p, from, proposal.protectGivePickId),
    })),
  ];
  const receiveAssets = [
    ...receivePlayers.map((p) => playerTradeValue(p, state)),
    ...receivePicks.map((p) => pickValue(state, {
      ...p, protection: effectiveProtection(p, to, proposal.protectReceivePickId),
    })),
  ];
  const giveValue = round1((retainedGive?.valueBonus ?? 0) + packageTradeValue(giveAssets));
  const receiveValue = round1((retainedReceive?.valueBonus ?? 0) + packageTradeValue(receiveAssets));
  const consolidationDiscount = round1(
    (giveAssets.reduce((sum, value) => sum + value, 0) - packageTradeValue(giveAssets))
    + (receiveAssets.reduce((sum, value) => sum + value, 0) - packageTradeValue(receiveAssets)));
  // Parità come base, in entrambe le direzioni: chi propone non
  // paga più un premio automatico del 3% (prima l'utente doveva
  // offrire 2-3 punti in più mentre le offerte CPU arrivavano pari
  // o sotto, e venivano forzate all'accettazione). Restano solo
  // premi/sconti dichiarati di personalità e contesto:
  // ricostruzione ama le scelte, spendacciona paga per il nome e
  // non svende la sua stella, difensiva si scalda per un difensore,
  // chi vince cerca il giocatore pronto, chi perde le scelte.
  let threshold = 0.99;
  let thresholdReason = 'quasi parità: basta offrire il 99% del valore chiesto';
  if (to.personality === 'ricostruzione') {
    threshold = givePicks.length ? 0.95 : 1.06;
    thresholdReason = givePicks.length
      ? 'ricostruzione: sconto se riceve scelte'
      : 'ricostruzione: senza scelte chiede un premio';
  }
  if (to.personality === 'spendacciona') {
    if (givePlayers.some((p) => p.overall >= 84)) {
      threshold = 0.96;
      thresholdReason = 'spendacciona: paga un premio per il nome';
    } else if (receivePlayers.some((p) => p.overall >= 84)) {
      threshold = 1.06;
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
    requiredValue, thresholdReason, consolidationDiscount,
    reason: (accepted
      ? `${teamLabel(state, to.id)} accetta: offri ${giveValue}, chiedeva ${requiredValue} (${thresholdReason}).`
      : `${teamLabel(state, to.id)} rifiuta: offri ${giveValue}, servono ${requiredValue} (${thresholdReason}). Mancano ${round1(requiredValue - giveValue)} punti di valore.`)
      + (consolidationDiscount >= 0.5
        ? ` Sconto consolidamento pacchetti: −${consolidationDiscount} punti sulla somma piena.`
        : '')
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
  let weight = 2.2; // base: chiunque in rosa può ricevere una chiamata
  if (target.overall >= weakestStarter + 3) weight += 2.4;
  else if (target.overall >= weakestStarter) weight += 1.4;
  else if (target.overall >= firstBackup) weight += 0.8;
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
  weight *= clamp(26 / (playerTradeValue(target, state) + 12), 0.45, 1.4);
  weight *= clamp((target.overall - 54) / 26, 0.3, 1.25);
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
  const targetValue = playerTradeValue(target, state);
  // Prezzo che la CPU è disposta a pagare: dalla parità in su, come
  // per le proposte dell'utente. Piccolo premio se è spendacciona
  // davanti al nome; in ricostruzione un veterano vale un filo meno,
  // ma mai sotto il 98% del valore del giocatore chiesto.
  let ratio = random.range(1.01, 1.05);
  if (cpu.personality === 'spendacciona' && target.overall >= 84) ratio += 0.03;
  if (cpu.personality === 'ricostruzione' && target.age >= 30) ratio = Math.max(0.99, ratio - 0.02);
  const desired = targetValue * ratio;
  const cpuPicks = teamPicks(state, cpu.id);
  const pickValues = new Map(cpuPicks.map((pick) => [pick.id, pickValue(state, pick)]));
  const playerValues = new Map(cpu.roster.map((player) => [player.id, playerTradeValue(player, state)]));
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
  // Nei misti entrano gli esuberi principali più tutti i pari ruolo
  // cedibili: lo scambio pari ruolo con scelte di conguaglio deve
  // esistere come opzione anche se quel giocatore non è un esubero.
  const mixedPlayers = [...new Map([
    ...cpuPlayers.slice(0, 10),
    ...cpuPlayers.filter((player) => player.role === target.role),
  ].map((player) => [player.id, player])).values()];
  for (const player of mixedPlayers) {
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
  // stella → misto; specialisti → scambio alla pari. Con il bonus
  // pari ruolo sotto (2026-12-31) le sole scelte scendono a circa
  // il 47% delle offerte CPU e il pari ruolo sale a circa un
  // terzo (480 offerte simulate: prima 62% scelte, 7% pari ruolo).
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
      // Pari ruolo preferito (richiesta Riccardo 2026-12-31): chi ti
      // chiede un giocatore tende a mandarti un sostituto dello
      // stesso ruolo, con scelte di conguaglio se serve, invece di
      // sole scelte o di un ruolo a caso. Bonus di punteggio, non
      // obbligo: fascia valori e guardrail restano gli stessi.
      // Taratura 0,5 su 480 offerte: pari ruolo 7% → 34%, sole
      // scelte 62% → 47%, rapporto valori mediano invariato.
      if (option.player?.role === target.role) score -= 0.5;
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
      const value = playerTradeValue(player, state);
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
      .map((player) => ({ player, value: playerTradeValue(player, state) }));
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
  // Trade deadline (venerdì settimana 10): dopo, niente scambi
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
