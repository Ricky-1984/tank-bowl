// Finanze: salary cap obbligatorio di 132,5 M€ per ogni carriera,
// senza scelta a inizio carriera. Combinata decisa da Riccardo il
// 2026-12-29 dopo l'analisi dei liberi 90+ impiccati dal cap:
// tetto +1,25% ogni anno, introiti generici +1,6% ogni anno e prezzi
// dei nuovi contratti -15% rispetto alla curva precedente, poi
// +1% ogni anno. Nelle carriere già avviate niente salti
// retroattivi: stagione in corso, partite giocate e contratti
// firmati restano come sono; la combinata parte dalla stagione
// successiva (o da quella in corso se si è già in offseason) e i
// nuovi livelli si ancorano a quelli della stagione precedente.
// Il freno resta anche la cassa: entrate da biglietti,
// merchandising, sponsor, diritti TV, premi e servizi stadio;
// uscite stipendi giocatori e staff, manutenzione e interessi se
// si va in rosso.
import { createRandom } from '../utils/random.js';
import { currentLocale } from '../utils/language.js';
import {
  BLIMP, FACILITIES, SECTORS, chooseNaming, constructionCreditLimit,
  ensureStadium, estimateProject, namingOffers, stadiumCapacity, startStadiumProject,
  stadiumEffects,
} from './stadium.js';
import {
  ensureManagement, planCpuStaff, processStaffOffseason,
  staffContractSalary, staffMarketSalary,
} from './management.js';
import {
  ALTERNATE_LAUNCH_COST, alternateLaunchMultiplier, bestSellingJersey,
  ensureTeamIdentity,
} from './team-identity.js';

// Merchandising a pagamento: costo annuo dichiarato per livello
// (rate settimanali /23). Il livello 3 conviene solo sopra una
// certa presenza media; le CPU lo scelgono col planner.
export const MERCH_LEVELS = [
  { level: 1, label: 'Merch base', annualCost: 0.2 },
  { level: 2, label: 'Merch curato', annualCost: 0.5 },
  { level: 3, label: 'Merch spinto', annualCost: 1.2 },
];
export function merchAnnualCost(level) {
  return MERCH_LEVELS.find((item) => item.level === level)?.annualCost ?? 0.5;
}

// Contratto sponsor: durata sfasata 2-4 anni a seconda di
// squadra, offerta e stagione (dichiarata nella carta offerta,
// stessa regola utente e CPU), offerte scalate su vittorie/playoff
// attesi, anticipo 15% come acconto detratto dalle rate della
// prima stagione (non extra), penale uscita 30% del residuo.
// Prima era 3 anni per tutti: le scadenze di tutta la lega
// cadevano nella stessa stagione (2026-12-29).
export const SPONSOR_CONTRACT_YEARS = 3;
export function sponsorContractYears(state, team, offerId) {
  return createRandom(
    `${state?.seed ?? 'tank-bowl'}-sponsor-durata-${team?.id}-${offerId}-${seasonOfFin(state)}`,
  ).int(2, 4);
}
export const SPONSOR_ADVANCE_RATE = 0.15;
export const SPONSOR_PENALTY_RATE = 0.3;

export const SPONSOR_OFFERS = [
  { id: 'locale', name: 'Banca Locale', annual: 26, winBonus: 0.25, playoffBonus: 4, description: 'Sicuro e senza pretese: base solida, bonus piccoli.' },
  { id: 'sportivo', name: 'Sport&Co', annual: 33, winBonus: 0.7, playoffBonus: 8, description: 'Paga bene se vinci: bonus vittoria e playoff generosi.' },
  { id: 'tecnologico', name: 'NovaTech', annual: 40, winBonus: 0.15, playoffBonus: 2, description: 'La base più alta, quasi nessun bonus: soldi certi subito.' },
  { id: 'bevande', name: 'Fizz Drinks', annual: 29, winBonus: 0.45, playoffBonus: 12, description: 'Premio playoff enorme: scommetti sulla post-season.' },
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const roundMoney = (value) => Math.round(value * 100) / 100;

export const SALARY_CAP_MODES = ['cap130'];
export const SALARY_CAP_BASE = 132.5;
export const SALARY_CAP_MINIMUM_EXCEPTION = 1.2;
// Gradini storici (cap +4% e introiti +4,2% ogni 3 stagioni):
// servono solo ad ancorare la transizione dei salvataggi esistenti.
export const INCOME_GROWTH_STEP = 1.042;
export const SALARY_CAP_GROWTH_STEP = 1.04;
// Combinata 2026-12-29 (cap +2%, introiti +2,1%): resta solo
// come serie precedente all'adozione del riequilibrio 2027-01-02.
export const COMBINED_CAP_ANNUAL_GROWTH = 1.02;
export const COMBINED_INCOME_ANNUAL_GROWTH = 1.021;
// Riequilibrio economico 2027-01-02 (consigliata simulata):
// cap +1,25%/anno, introiti generici +1,6%/anno, diritti TV
// base 62 M€ nelle nuove carriere e discesa graduale
// 78 -> 72 -> 66 -> 62 in quelle esistenti. Prezzi dei nuovi
// contratti invariati (-15% poi +1%/anno).
export const SALARY_CAP_ANNUAL_GROWTH = 1.0125;
export const INCOME_ANNUAL_GROWTH = 1.016;
export const TV_BASE_NEW_CAREER = 62;
export const TV_BASE_LEGACY = 84;
export const TV_BASE_TRANSITION = [78, 72, 66, 62];
export const NEW_CONTRACT_PRICE_CUT = 0.85;
export const NEW_CONTRACT_ANNUAL_GROWTH = 1.01;

// Economia di carriera: salary cap obbligatorio, nessuna scelta
// e nessuna modalità libera. defaultMode resta in firma per
// compatibilità con i vecchi chiamanti, ma è ignorato: anche uno
// stato con salaryCapMode='free' viene forzato a cap130. I
// gradini partono da baseSeason così nessun aumento arriva
// retroattivo o senza annuncio.
export function ensureEconomy(state, { defaultMode = 'cap130', baseSeason = null } = {}) {
  void defaultMode;
  if (!state || typeof state !== 'object') return null;
  state.economy ??= {};
  const economy = state.economy;
  economy.salaryCapMode = 'cap130';
  if (!Number.isInteger(economy.baseSeason)) {
    economy.baseSeason = Number.isInteger(baseSeason)
      ? baseSeason
      : (Number.isInteger(state.season) ? state.season : 2026);
  }
  if (!Number.isInteger(economy.announcedStep) || economy.announcedStep < 0) {
    economy.announcedStep = economyStep(state);
  }
  // Combinata cap/stipendi (2026-12-29): le carriere nuove la
  // registrano alla creazione (combinedStartSeason = baseSeason).
  // Un salvataggio esistente senza registro la adotta senza salti
  // retroattivi: dalla stagione in corso se è già offseason o
  // preseason (prima di draft/free agency), altrimenti dalla
  // prossima, così stagione e partite in corso non cambiano.
  if (!Number.isInteger(economy.combinedStartSeason)) {
    const season = Number.isInteger(state.season) ? state.season : economy.baseSeason;
    const phase = String(state.phase ?? '');
    const midOffseason = phase.startsWith('offseason') || phase === 'preseason';
    economy.combinedStartSeason = midOffseason ? season : season + 1;
    // Adozione a offseason già in corso in una carriera avviata:
    // draft e firme di questa offseason possono essere stati
    // giocati con la versione precedente ai vecchi prezzi. La
    // riparazione una tantum in market.js li riprezza del -15%
    // in modo simmetrico (decisione Riccardo 2026-12-29 sera).
    if (midOffseason && season > economy.baseSeason) {
      economy.combinedAdoptedMidOffseason = season;
    }
  }
  if (!Number.isInteger(economy.announcedCapSeason)) {
    economy.announcedCapSeason = Number.isInteger(state.season)
      ? state.season
      : economy.baseSeason;
  }
  // Riforma contratti+talento (2026-12-30): carriere nuove a
  // regime pieno da subito; salvataggi esistenti adottano alla
  // prima offseason (o subito se già in offseason/preseason),
  // con premio di scarsità graduale in 5 stagioni e conversione
  // legacy simmetrica in market.js. Nessun nerf agli overall.
  if (!Number.isInteger(economy.reformStartSeason)) {
    const season = Number.isInteger(state.season) ? state.season : economy.baseSeason;
    const phase = String(state.phase ?? '');
    const midOffseason = phase.startsWith('offseason') || phase === 'preseason';
    const existingCareer = Array.isArray(state.teams) && state.teams.length
      && (season > economy.baseSeason
        || state.teams.some((team) => team?.finance));
    economy.reformStartSeason = existingCareer
      ? (midOffseason ? season : season + 1)
      : economy.baseSeason;
    economy.scarcityPhaseStart = economy.reformStartSeason;
    economy.reformExistingCareer = Boolean(existingCareer);
    economy.reformTransitionVersion = existingCareer ? 0 : 1;
  }
  // Riequilibrio economico (2027-01-02): carriere nuove a regime
  // pieno dalla base (TV 62 da subito). Un salvataggio esistente
  // adotta senza salti retroattivi: stagione in corso se già in
  // offseason (prima che la stagione parta), altrimenti dalla
  // prossima; in preseason la free agency è già chiusa, quindi
  // l'adozione slitta alla stagione successiva per non cambiare
  // cap e TV dopo le firme. Contratti firmati mai riscritti.
  if (!Number.isInteger(economy.balanceStartSeason)) {
    const season = Number.isInteger(state.season) ? state.season : economy.baseSeason;
    const phase = String(state.phase ?? '');
    const existingCareer = Array.isArray(state.teams) && state.teams.length
      && (season > economy.baseSeason
        || state.teams.some((team) => team?.finance));
    economy.balanceExistingCareer = Boolean(existingCareer);
    economy.balanceStartSeason = existingCareer
      ? (phase.startsWith('offseason') ? season : season + 1)
      : economy.baseSeason;
  }
  // Regime prezzi (Fase 3 scarsità/prezzi veri): una carriera nuova
  // parte subito a prezzi pieni; un salvataggio esistente (prima
  // chiamata con stagione oltre la base e nessun regime registrato)
  // entra in transizione graduale, contratti firmati invariati.
  // Il regime viene registrato una volta sola e persiste nel save.
  if (!economy.priceRegime) {
    const season = Number.isInteger(state.season) ? state.season : economy.baseSeason;
    if (season > economy.baseSeason && Array.isArray(state.teams) && state.teams.length) {
      economy.priceRegime = 'transition';
      economy.priceTransitionStart = season;
      compressMaturePotential(state);
    } else {
      economy.priceRegime = 'full';
    }
  }
  return economy;
}

// Compressione invisibile una tantum del potenziale residuo dei
// giocatori già maturi in un salvataggio pre-Fase 3: chi ha 28+ anni
// e un gap enorme non esplode più, i giovani restano intatti.
// Overall e contratti non si toccano.
function compressMaturePotential(state) {
  const compress = (player) => {
    if (!player || !Number.isFinite(player.overall) || !Number.isFinite(player.potential)) return;
    const gap = player.potential - player.overall;
    if (gap <= 0) return;
    if (player.age >= 30) player.potential = player.overall + Math.round(gap * 0.2);
    else if (player.age >= 28) player.potential = player.overall + Math.round(gap * 0.4);
    else if (player.age >= 26) player.potential = player.overall + Math.round(gap * 0.7);
  };
  for (const team of state.teams ?? []) {
    for (const player of team.roster ?? []) compress(player);
    for (const player of team.practiceSquad ?? []) compress(player);
  }
  for (const player of state.freeAgents ?? []) compress(player);
}

export function economyStep(state, season = state?.season) {
  const baseSeason = Number.isInteger(state?.economy?.baseSeason)
    ? state.economy.baseSeason
    : (Number.isInteger(season) ? season : 2026);
  const currentSeason = Number.isInteger(season) ? season : baseSeason;
  return Math.max(0, currentSeason - baseSeason);
}

export function combinedStartSeason(state) {
  if (!state || typeof state !== 'object') return null;
  ensureEconomy(state);
  return state.economy.combinedStartSeason;
}

// Livelli storici a gradini triennali, usati prima della combinata
// e come ancora di transizione per i salvataggi esistenti.
function legacyStep(state, season) {
  const baseSeason = state.economy.baseSeason;
  return Math.max(0, Math.floor((season - baseSeason) / 3));
}
function legacyCap(state, season) {
  return SALARY_CAP_BASE * Math.pow(SALARY_CAP_GROWTH_STEP, legacyStep(state, season));
}
function legacyIncome(state, season) {
  return Math.pow(INCOME_GROWTH_STEP, legacyStep(state, season));
}
function legacyPriceIndex(state, season) {
  return Math.pow(SALARY_CAP_GROWTH_STEP, legacyStep(state, season));
}

// Serie annuale ancorata: carriera nuova (combinata dalla base)
// parte dai valori base; salvataggio esistente parte dai livelli
// della stagione precedente all'adozione, senza salti retroattivi.
function annualSeries(state, season, { baseValue, legacyValue, annualGrowth, cut = 1 }) {
  ensureEconomy(state);
  const baseSeason = state.economy.baseSeason;
  const start = state.economy.combinedStartSeason;
  const currentSeason = Number.isInteger(season) ? season : baseSeason;
  if (start <= baseSeason) {
    return baseValue * cut * Math.pow(annualGrowth, Math.max(0, currentSeason - baseSeason));
  }
  if (currentSeason < start) return legacyValue(state, currentSeason);
  return legacyValue(state, start - 1) * cut
    * Math.pow(annualGrowth, currentSeason - (start - 1) - (cut === 1 ? 0 : 1));
}

export function balanceStartSeason(state) {
  if (!state || typeof state !== 'object') return null;
  ensureEconomy(state);
  return state.economy.balanceStartSeason;
}

// Serie cap/introiti con riequilibrio: prima dell'adozione vale
// la combinata (+2% / +2,1%); dall'adozione il cap cresce
// dell'1,25% dal livello della stagione precedente (nessun salto
// retroattivo) e gli introiti restano al livello precedente nella
// stagione di adozione, poi +1,6%/anno. Nelle carriere nuove
// (adozione alla base) le serie partono dai valori base.
function balancedSeries(state, season, { baseValue, legacyValue, combinedGrowth, balanceGrowth, freezeAdoptionYear }) {
  ensureEconomy(state);
  const baseSeason = state.economy.baseSeason;
  const balanceStart = state.economy.balanceStartSeason;
  const currentSeason = Number.isInteger(season) ? season : baseSeason;
  const combined = (value) => annualSeries(state, value, {
    baseValue, legacyValue, annualGrowth: combinedGrowth,
  });
  if (balanceStart <= baseSeason) {
    return baseValue * Math.pow(balanceGrowth, Math.max(0, currentSeason - baseSeason));
  }
  if (currentSeason < balanceStart) return combined(currentSeason);
  const anchorSeason = freezeAdoptionYear ? balanceStart : balanceStart - 1;
  return combined(balanceStart - 1)
    * Math.pow(balanceGrowth, Math.max(0, currentSeason - anchorSeason));
}

export function incomeMultiplier(state, season = state?.season) {
  if (!state || typeof state !== 'object') return 1;
  return balancedSeries(state, season, {
    baseValue: 1, legacyValue: legacyIncome,
    combinedGrowth: COMBINED_INCOME_ANNUAL_GROWTH,
    balanceGrowth: INCOME_ANNUAL_GROWTH,
    freezeAdoptionYear: true,
  });
}

export function salaryCapForSeason(state, season = state?.season) {
  return roundMoney(balancedSeries(state, season, {
    baseValue: SALARY_CAP_BASE, legacyValue: legacyCap,
    combinedGrowth: COMBINED_CAP_ANNUAL_GROWTH,
    balanceGrowth: SALARY_CAP_ANNUAL_GROWTH,
    freezeAdoptionYear: false,
  }));
}

// Diritti TV base annui (prima del moltiplicatore introiti):
// 62 M€ nelle nuove carriere; nei salvataggi esistenti 84 fino
// all'adozione, poi discesa graduale 78 -> 72 -> 66 -> 62.
export function tvBaseAnnual(state, season = state?.season) {
  if (!state || typeof state !== 'object') return TV_BASE_LEGACY;
  ensureEconomy(state);
  const baseSeason = state.economy.baseSeason;
  const balanceStart = state.economy.balanceStartSeason;
  const currentSeason = Number.isInteger(season) ? season : baseSeason;
  if (balanceStart <= baseSeason) return TV_BASE_NEW_CAREER;
  if (currentSeason < balanceStart) return TV_BASE_LEGACY;
  return TV_BASE_TRANSITION[Math.min(
    TV_BASE_TRANSITION.length - 1, currentSeason - balanceStart,
  )];
}

// Tassi dichiarati della stagione: combinata prima dell'adozione,
// riequilibrio dall'adozione in poi (testi Finanze/news).
export function economyGrowthRates(state, season = state?.season) {
  if (!state || typeof state !== 'object') {
    return { cap: '+1,25%', income: '+1,6%', balanced: true };
  }
  ensureEconomy(state);
  const currentSeason = Number.isInteger(season) ? season : state.economy.baseSeason;
  const balanced = currentSeason >= state.economy.balanceStartSeason;
  return balanced
    ? { cap: '+1,25%', income: '+1,6%', balanced: true }
    : { cap: '+2%', income: '+2,1%', balanced: false };
}

// Indice prezzi dei nuovi contratti (mercato, rookie scale, minimo
// ed eccezione minimo): -15% rispetto alla curva precedente dal
// via della combinata, poi +1% ogni anno, mentre il cap sale
// dell'1,25% dal riequilibrio 2027-01-02. I contratti già firmati
// non vengono mai riscritti.
export function economyIndexFactor(state, season = state?.season) {
  if (!state || typeof state !== 'object') return 1;
  return annualSeries(state, season, {
    baseValue: 1, legacyValue: legacyPriceIndex,
    annualGrowth: NEW_CONTRACT_ANNUAL_GROWTH, cut: NEW_CONTRACT_PRICE_CUT,
  });
}

// Moltiplicatore di fase per i prezzi nuovi (free agency e rinnovi)
// in un salvataggio pre-Fase 3: 0,78 la prima offseason, 0,90 la
// seconda, 1,0 dalla terza. I contratti già firmati non cambiano.
export function pricePhaseMultiplier(state, season = state?.season) {
  if (!state || typeof state !== 'object') return 1;
  ensureEconomy(state);
  if (state.economy.priceRegime !== 'transition') return 1;
  const elapsed = (Number.isInteger(season) ? season : state.economy.priceTransitionStart)
    - state.economy.priceTransitionStart;
  return elapsed <= 0 ? 0.78 : elapsed === 1 ? 0.9 : 1;
}

// Rookie scale in transizione: 0,9 la prima offseason, poi piena.
export function rookiePhaseMultiplier(state, season = state?.season) {
  if (!state || typeof state !== 'object') return 1;
  ensureEconomy(state);
  if (state.economy.priceRegime !== 'transition') return 1;
  const elapsed = (Number.isInteger(season) ? season : state.economy.priceTransitionStart)
    - state.economy.priceTransitionStart;
  return elapsed <= 0 ? 0.9 : 1;
}

// Minimo veterano indicizzato ai prezzi nuovi; eccezione minimo
// agganciata al cap (non al taglio prezzi), così completare la
// rosa resta sempre possibile anche sopra il tetto.
export function minimumSalary(state = null) {
  return roundMoney(0.75 * economyIndexFactor(state));
}

export function minimumException(state = null) {
  if (!state || typeof state !== 'object') return SALARY_CAP_MINIMUM_EXCEPTION;
  return roundMoney(SALARY_CAP_MINIMUM_EXCEPTION
    * salaryCapForSeason(state) / SALARY_CAP_BASE);
}

export function salaryCapModeLabel(state) {
  ensureEconomy(state);
  return `Salary cap ${formatMoney(salaryCapForSeason(state))}`;
}

// Cap hit di un contratto in una stagione: stipendio cash a
// carico della squadra più la quota annua dei bonus ristrutturati
// (spalmati). Senza stagione conta solo lo stipendio: i chiamanti
// che decidono sul cap passano sempre state.season.
export function contractCapHit(player, season = null) {
  const contract = ensureContract(player);
  let proration = 0;
  if (Number.isInteger(season)) {
    for (const entry of contract.bonusProration ?? []) {
      if (entry.season === season) proration += Number(entry.amount) || 0;
    }
  }
  const scheduled = Number.isInteger(season)
    ? (contract.salarySchedule ?? []).find((entry) => entry.season === season)
    : null;
  const cashSalary = scheduled
    ? scheduled.salary
    : (Number.isInteger(season)
      && Number.isInteger(contract.restructuredSeason)
      && season > contract.restructuredSeason
      ? (contract.baseSalary || contract.salary || 0)
      : (contract.salary || 0));
  return roundMoney(cashSalary + proration);
}

// Dead money: peso cap di chi non è più in rosa (buyout, bonus
// ristrutturati di un ceduto/tagliato, salario trattenuto in uno
// scambio). Sta in team.finance.deadMoney per stagione; le voci
// con cashDue si pagano anche in cassa a rate (salario trattenuto),
// le altre sono solo cap (bonus/buyout già pagati in anticipo).
export function deadMoneyEntries(team, season = null) {
  const entries = Array.isArray(team?.finance?.deadMoney) ? team.finance.deadMoney : [];
  return Number.isInteger(season)
    ? entries.filter((entry) => entry.season === season)
    : entries;
}

export function deadMoneyForSeason(team, season) {
  return roundMoney(deadMoneyEntries(team, season)
    .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0));
}

export function retainedCashForSeason(team, season) {
  return roundMoney(deadMoneyEntries(team, season)
    .reduce((sum, entry) => sum + (Number(entry.cashDue) || 0), 0));
}

// Riepilogo dead money per stagione: dead money già registrato
// (buyout, bonus di chi è uscito, salario trattenuto) più la quota
// dell'anno void oltre la scadenza del contratto, che è dead money
// futuro già dichiarato in ristrutturazione e deve comparire subito
// negli anni successivi, non solo quando a scadenza viene convertita
// in voce registrata. Le quote bonus dentro la durata di chi è
// ancora in rosa non compaiono: sono già dentro il suo cap hit, e
// sommarle qui farebbe divergere il totale dal dead money della
// stagione mostrato in sintesi (richiesta Riccardo 2026-12-21: solo
// dead money, niente cose superflue). Se il giocatore rinnova e la
// quota void rientra nella durata, torna nel cap hit e sparisce da
// questo riepilogo; a scadenza/taglio/scambio la conversione in voce
// registrata azzera la proration, quindi niente doppi conteggi.
export function deadMoneyBySeason(team, currentSeason) {
  const bySeason = new Map();
  const add = (season, detail) => {
    if (!bySeason.has(season)) bySeason.set(season, []);
    bySeason.get(season).push(detail);
  };
  const registered = deadMoneyEntries(team);
  for (const entry of registered) {
    const amount = Number(entry.amount) || 0;
    if (!Number.isInteger(entry.season) || entry.season < currentSeason || !amount) continue;
    add(entry.season, {
      playerName: entry.playerName ?? '',
      kind: entry.kind ?? 'dead-money',
      amount: roundMoney(amount),
    });
  }
  for (const player of team?.roster ?? []) {
    const contract = player.contract ?? {};
    const yearsLeft = Math.max(0, Math.trunc(Number(contract.yearsLeft) || 0));
    const expirySeason = currentSeason + yearsLeft;
    for (const entry of contract.bonusProration ?? []) {
      const amount = Number(entry.amount) || 0;
      if (!Number.isInteger(entry.season) || !amount) continue;
      if (entry.season <= currentSeason || entry.season < expirySeason) continue;
      const alreadyRegistered = registered.some((dead) => dead.playerId === player.id
        && dead.season === entry.season
        && Math.abs((Number(dead.amount) || 0) - amount) < 0.005);
      if (alreadyRegistered) continue;
      add(entry.season, {
        playerName: player.name ?? '',
        kind: 'anno-void',
        amount: roundMoney(amount),
      });
    }
  }
  // Ogni riga porta anche il dettaglio delle voci che formano il
  // totale (giocatore, tipo, importo, dalla più pesante): è quello
  // che il tooltip in Finanze mostra, e la somma delle voci deve
  // coincidere col totale dichiarato.
  return [...bySeason.entries()]
    .sort(([a], [b]) => a - b)
    .map(([season, entries]) => {
      const sorted = entries.sort((a, b) => b.amount - a.amount
        || a.playerName.localeCompare(b.playerName, currentLocale()));
      return {
        season,
        total: roundMoney(sorted.reduce((sum, entry) => sum + entry.amount, 0)),
        entries: sorted,
      };
    })
    .filter((row) => row.total > 0);
}

export function addDeadMoney(state, team, entries) {
  ensureTeamFinances(state, team);
  const added = [];
  for (const entry of entries ?? []) {
    const amount = roundMoney(Number(entry.amount) || 0);
    if (!amount || !Number.isInteger(entry.season)) continue;
    const clean = {
      season: entry.season,
      amount,
      cashDue: roundMoney(Number(entry.cashDue) || 0),
      playerId: entry.playerId ?? null,
      playerName: entry.playerName ?? '',
      kind: entry.kind ?? 'dead-money',
    };
    team.finance.deadMoney.push(clean);
    added.push(clean);
  }
  team.finance.deadMoney.sort((a, b) => a.season - b.season);
  return added;
}

// Monte rilevante per il cap: i 53 cap hit di rosa più cari più
// tutto il dead money della stagione. Practice squad e staff sono
// fuori. In preseason (rosa fino a 60) contano solo i primi 53.
export function capPayroll(team, salaries = null, season = null) {
  const values = salaries ?? (team?.roster ?? [])
    .map((player) => contractCapHit(player, season));
  const rosterCap = [...values].sort((a, b) => b - a).slice(0, 53)
    .reduce((sum, salary) => sum + (Number(salary) || 0), 0);
  return roundMoney(rosterCap + (Number.isInteger(season)
    ? deadMoneyForSeason(team, season) : 0));
}

export function capSummary(state, team) {
  ensureEconomy(state);
  const cap = salaryCapForSeason(state);
  const payrollCap = capPayroll(team, null, state.season);
  return {
    mode: state.economy.salaryCapMode,
    cap,
    capPayroll: payrollCap,
    capSpace: cap === null ? null : roundMoney(cap - payrollCap),
    overCap: cap !== null && payrollCap > cap + 0.001,
    deadMoney: deadMoneyForSeason(team, state.season),
    retainedCash: retainedCashForSeason(team, state.season),
    incomeMultiplier: incomeMultiplier(state),
    step: economyStep(state),
  };
}

// Controllo cap per un'operazione che porta la rosa ai contratti
// `projectedSalaries`. Regole:
// - contratto minimo (<= 1,2 M€): sempre ok, per completare la rosa;
// - se il monte proiettato sta sotto il cap: ok;
// - se la squadra è già sopra (transizione prima stagione o
//   contratti ereditati) è ok solo se l'operazione non peggiora.
export function checkSalaryCap(state, team, projectedSalaries, { incomingSalary = null, projectedDeadMoney = null } = {}) {
  ensureEconomy(state);
  const cap = salaryCapForSeason(state);
  const current = capPayroll(team, null, state.season);
  const projectedRoster = [...projectedSalaries].sort((a, b) => b - a).slice(0, 53)
    .reduce((sum, salary) => sum + (Number(salary) || 0), 0);
  const projected = roundMoney(projectedRoster + (projectedDeadMoney === null
    ? deadMoneyForSeason(team, state.season)
    : Number(projectedDeadMoney) || 0));
  const result = {
    cap,
    capPayroll: current,
    projectedCapPayroll: projected,
    capSpace: roundMoney(cap - current),
    projectedCapSpace: roundMoney(cap - projected),
  };
  if (incomingSalary !== null && incomingSalary <= minimumException(state)) {
    return { ...result, ok: true, minimumException: true };
  }
  if (projected <= cap + 0.001) return { ...result, ok: true };
  if (current > cap + 0.001 && projected <= current + 0.001) {
    return { ...result, ok: true, transition: true };
  }
  return {
    ...result,
    ok: false,
    reason: `Salary cap superato: monte ${formatMoney(projected)} contro cap ${formatMoney(cap)} `
      + `(spazio attuale ${formatMoney(result.capSpace)}). Libera spazio ristrutturando, tagliando (buyout) o scambiando un contratto pesante.`,
  };
}

export function formatMoney(value) {
  const amount = Number(value) || 0;
  const sign = amount < 0 ? '−' : '';
  return `${sign}${Math.abs(amount).toLocaleString(currentLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M€`;
}

// Variazioni con segno esplicito (+/−): per le previsioni cap un
// guadagno e una perdita devono distinguersi a colpo d'occhio.
export function formatSignedMoney(value) {
  const amount = Number(value) || 0;
  return amount > 0 ? `+${formatMoney(amount)}` : formatMoney(amount);
}

// Curva stipendi Fase 3 (scarsità e prezzi veri): ancore di mercato
// a cap base 132,5 M€, fattore ruolo 1, età 27–29, potenziale =
// overall. Ripida in alto: un 95 costa ~4,3 volte un 85 (prima
// ~1,5), così una stella è una decisione di bilancio, non un'abitudine.
// Interpolazione log-lineare tra le ancore.
const SALARY_ANCHORS = [
  [50, 0.35], [55, 0.45], [60, 0.55], [65, 0.7], [70, 0.9], [75, 1.2],
  [80, 2.0], [83, 2.75], [85, 3.5], [87, 4.6], [88, 5.4], [90, 7.4],
  [92, 10.0], [94, 13.2], [95, 15.0], [97, 19.0], [99, 24.0],
];

// QB con curva propria: 85 ≈ 7,3 M€, 88 ≈ 11,6, 91 ≈ 17,8,
// 95 ≈ 29 (circa 22% del cap): il QB élite torna la decisione
// centrale di bilancio.
const QB_SALARY_ANCHORS = [
  [50, 0.5], [60, 0.8], [65, 1.0], [70, 1.4], [75, 2.2], [80, 3.9],
  [83, 5.4], [85, 7.3], [87, 9.6], [88, 11.6], [90, 15.2], [91, 17.8],
  [92, 20.6], [94, 26.0], [95, 29.0], [97, 35.0], [99, 42.0],
];

const ROLE_SALARY_FACTOR = {
  WR: 1.12, CB: 1.1, DL: 1.12, OL: 1.05, LB: 0.92, S: 0.95,
  TE: 0.88, RB: 0.82, K: 0.28, P: 0.25, LS: 0.18,
};

// Età fino alla quale il prezzo è pieno, per ruolo (picco di ruolo
// meno circa un anno; RB anticipato, QB/OL/specialisti posticipati).
const ROLE_FULL_PRICE_AGE = {
  RB: 27, WR: 29, CB: 29, TE: 29, LB: 29, S: 29,
  DL: 30, OL: 30, LS: 30, QB: 31, K: 33, P: 33,
};

function anchorValue(anchors, overall) {
  const value = clamp(Number(overall) || 50, anchors[0][0], anchors.at(-1)[0]);
  for (let i = 1; i < anchors.length; i++) {
    if (value <= anchors[i][0]) {
      const [x0, y0] = anchors[i - 1];
      const [x1, y1] = anchors[i];
      const t = (value - x0) / (x1 - x0);
      return Math.exp(Math.log(y0) + (Math.log(y1) - Math.log(y0)) * t);
    }
  }
  return anchors.at(-1)[1];
}

// Fattore età continuo: pieno fino all'età di picco del ruolo, poi
// sconto crescente (quadratico leggero, pavimento 0,45).
export function salaryAgeFactor(player) {
  const fullUntil = ROLE_FULL_PRICE_AGE[player.role] ?? 29;
  const past = Math.max(0, (player.age ?? 28) - fullUntil);
  return clamp(1 - 0.045 * past - 0.004 * past * past, 0.45, 1);
}

// Premio potenziale solo per giovani: +3% per punto di gap, tetto
// +18%, con attenuazione dai 25 ai 27 anni.
export function salaryPotentialFactor(player) {
  const gap = Math.max(0, (player.potential ?? player.overall) - player.overall);
  if (!gap || player.age > 27) return 1;
  const youth = player.age <= 24 ? 1 : player.age === 25 ? 0.75
    : player.age === 26 ? 0.5 : 0.25;
  return 1 + Math.min(0.18, gap * 0.03) * youth;
}

// Durata prezzata: bloccare a lungo un giovane forte costa di più
// all'anno; un veterano concede sconto in cambio di sicurezza.
export function contractTermFactor(player, years = 2) {
  const term = clamp(Math.round(years) || 2, 1, 6);
  if (player.age <= 27 && player.overall >= 80) {
    return 1 + 0.025 * Math.max(0, term - 2);
  }
  if (player.age >= 31) return 1 - 0.02 * Math.max(0, term - 2);
  return 1;
}

// Stipendio annuo di mercato in milioni. Senza opzioni è il prezzo
// a cap base (contratti iniziali, valutazioni); con { state } viene
// indicizzato al gradino cap corrente, con { years } la durata è
// prezzata. Il moltiplicatore di transizione NON sta qui: lo
// applicano free agency e rinnovi, non le valutazioni.
// Premio di scarsità riforma talento: con meno stelle lo stesso
// cap paga di più chi resta forte. Nei salvataggi esistenti entra
// in 5 stagioni (20/40/60/80/100%), nelle carriere nuove è pieno.
export function scarcityPremiumFactor(player, state = null) {
  const overall = Number(player?.overall) || 0;
  const anchors = [[75, 1], [80, 1.12], [83, 1.2], [85, 1.28],
    [88, 1.35], [90, 1.4]];
  let full = 1;
  if (overall > 75) {
    full = 1.4;
    for (let i = 1; i < anchors.length; i++) {
      if (overall <= anchors[i][0]) {
        const [x0, y0] = anchors[i - 1];
        const [x1, y1] = anchors[i];
        full = y0 + (y1 - y0) * ((overall - x0) / (x1 - x0));
        break;
      }
    }
  }
  if (player?.role === 'QB') full = 1 + (full - 1) / 2;
  if (!state || typeof state !== 'object') return full;
  ensureEconomy(state);
  if (!state.economy.reformExistingCareer) return full;
  const season = Number.isInteger(state.season)
    ? state.season : state.economy.scarcityPhaseStart;
  const elapsed = season - state.economy.scarcityPhaseStart;
  const phase = clamp((elapsed + 1) / 5, 0.2, 1);
  return 1 + (full - 1) * phase;
}

export function salaryFor(player, { state = null, years = null } = {}) {
  const base = player.role === 'QB'
    ? anchorValue(QB_SALARY_ANCHORS, player.overall)
    : anchorValue(SALARY_ANCHORS, player.overall)
      * (ROLE_SALARY_FACTOR[player.role] ?? 1);
  const term = years === null ? 1 : contractTermFactor(player, years);
  const value = base * salaryAgeFactor(player) * salaryPotentialFactor(player)
    * term * economyIndexFactor(state) * scarcityPremiumFactor(player, state);
  return roundMoney(clamp(value, 0.3 * economyIndexFactor(state), 55));
}

// Durata massima riforma: giovani/nucleo lunghi, veterani corti.
export function contractTermLimit(player) {
  const age = Number(player?.age) || 28;
  const overall = Number(player?.overall) || 0;
  if (age >= 33) return 2;
  if (age >= 30) return 3;
  if (age >= 27) return overall >= 84 ? 5 : 4;
  return 6;
}

// Estensioni (riequilibrio 2027-01-02): massimo 6 anni totali
// inclusi quelli rimasti sul contratto corrente (restano 1 anno
// -> estensione max 5; restano 2 -> max 4), sempre entro il tetto
// per età. I contratti esistenti da 7-8 anni restano invariati.
export function extensionTermLimit(player) {
  const yearsLeft = Math.max(0, Math.round(Number(player?.contract?.yearsLeft) || 0));
  return Math.max(1, Math.min(contractTermLimit(player), 6 - yearsLeft));
}

export function guaranteedPctFor(player, years, { renewal = false } = {}) {
  const term = clamp(Math.round(years) || 1, 1, 6);
  if (renewal) return 0.5;
  if (term >= 4 && (player?.overall ?? 0) >= 84) return 0.55;
  if (term >= 4) return 0.45;
  return 0.35;
}

// Stipendi annuali indicizzati al cap (+1,25%/anno): quota cap quasi
// costante per tutta la durata, prezzo dichiarato = cap hit.
export function contractSalarySchedule(startSeason, firstSalary, years) {
  const term = clamp(Math.round(years) || 1, 1, 6);
  return Array.from({ length: term }, (_, offset) => ({
    season: startSeason + offset,
    salary: roundMoney(firstSalary * Math.pow(SALARY_CAP_ANNUAL_GROWTH, offset)),
  }));
}

export function contractSalaryForSeason(player, season) {
  const contract = ensureContract(player);
  const scheduled = (contract.salarySchedule ?? [])
    .find((entry) => entry.season === season);
  return scheduled ? scheduled.salary : contract.salary;
}

// Rookie scale ripida in testa, quasi invariata dalla terza scelta
// in giù: ancore [scelta 1, scelta 16, scelta 32] per round, a cap
// base. Con { state }: indicizzazione e moltiplicatore transizione.
const ROOKIE_SCALE_ANCHORS = [
  [7.6, 4.9, 3.5], [2.7, 2.15, 1.75], [1.6, 1.38, 1.22],
  [1.18, 1.05, 0.95], [0.96, 0.87, 0.8], [0.86, 0.79, 0.73],
  [0.78, 0.72, 0.67],
];

export function rookieSalary(round, pickInRound = 16, { state = null } = {}) {
  const [first, middle, last] = ROOKIE_SCALE_ANCHORS[clamp(Math.round(round) || 1, 1, 7) - 1];
  const position = clamp(Math.round(pickInRound) || 16, 1, 32);
  const value = position <= 16
    ? first + (middle - first) * ((position - 1) / 15)
    : middle + (last - middle) * ((position - 16) / 16);
  const scarcityUplift = round <= 1 ? 1.15 : round === 2 ? 1.08 : 1;
  let phase = 1;
  if (state && typeof state === 'object') {
    ensureEconomy(state);
    if (state.economy.reformExistingCareer) {
      const season = Number.isInteger(state.season)
        ? state.season : state.economy.scarcityPhaseStart;
      phase = clamp((season - state.economy.scarcityPhaseStart + 1) / 5, 0.2, 1);
    }
  }
  return roundMoney(value * economyIndexFactor(state) * rookiePhaseMultiplier(state)
    * (1 + (scarcityUplift - 1) * phase));
}

// Bonus firma spalmato sul cap come i bonus da ristrutturazione:
// quote annue uguali nelle stagioni del contratto, da registrare in
// contract.bonusProration. contractCapHit le somma allo stipendio e
// buyoutQuote le converte in dead money all'uscita, quindi il bonus
// non è più cassa fuori cap.
export function signingBonusProration(state, bonus, years) {
  const total = roundMoney(Number(bonus) || 0);
  const term = clamp(Math.round(years) || 1, 1, 6);
  if (total <= 0 || !Number.isInteger(state?.season)) return [];
  const entries = [];
  let allocated = 0;
  for (let offset = 0; offset < term; offset++) {
    const amount = offset === term - 1
      ? roundMoney(total - allocated)
      : roundMoney(total / term);
    allocated = roundMoney(allocated + amount);
    if (amount > 0) entries.push({ season: state.season + offset, amount });
  }
  return entries;
}

export function ensureContract(player, random = null) {
  player.contract ??= {};
  if (!Number.isFinite(player.contract.salary)) player.contract.salary = salaryFor(player);
  if (!Number.isInteger(player.contract.yearsLeft) || player.contract.yearsLeft < 1) {
    player.contract.yearsLeft = random ? random.int(1, 4) : 2;
  }
  player.contract.type ??= player.age <= 23 ? 'rookie' : 'veteran';
  // Quota garantita dello stipendio residuo: è il buyout da pagare
  // in cassa se tagli, spalmato sul cap sugli anni rimasti. I
  // vecchi salvataggi ricevono la quota standard del tipo.
  if (!Number.isFinite(player.contract.guaranteedPct)) {
    player.contract.guaranteedPct = player.contract.type === 'practice' ? 0
      : guaranteedPctFor(player, player.contract.yearsLeft);
  }
  player.contract.guaranteedPct = clamp(player.contract.guaranteedPct, 0, 1);
  if (!Array.isArray(player.contract.bonusProration)) player.contract.bonusProration = [];
  else if (player.contract.bonusProration.some((entry) => !Number.isInteger(entry?.season)
    || !Number.isFinite(entry?.amount) || entry.amount <= 0
    || entry.amount !== roundMoney(entry.amount))) {
    player.contract.bonusProration = player.contract.bonusProration
      .filter((entry) => Number.isInteger(entry?.season) && Number.isFinite(entry?.amount) && entry.amount > 0)
      .map((entry) => ({ season: entry.season, amount: roundMoney(entry.amount) }));
  }
  if (!Number.isFinite(player.contract.baseSalary)) {
    player.contract.baseSalary = player.contract.salary;
  }
  if (Array.isArray(player.contract.salarySchedule)) {
    player.contract.salarySchedule = player.contract.salarySchedule
      .filter((entry) => Number.isInteger(entry?.season)
        && Number.isFinite(entry?.salary) && entry.salary > 0)
      .map((entry) => ({ season: entry.season, salary: roundMoney(entry.salary) }))
      .sort((a, b) => a.season - b.season);
    if (!player.contract.salarySchedule.length) delete player.contract.salarySchedule;
  }
  return player.contract;
}

// Garantito residuo in cassa: quota dello stipendio base sugli
// anni rimasti, meno la parte già convertita in bonus quest'anno
// (quella è già stata pagata e resta come dead cap via proration).
export function guaranteedRemaining(player) {
  const contract = ensureContract(player);
  const converted = Number.isInteger(contract.restructuredSeason)
    ? Math.max(0, (contract.baseSalary || 0) - (contract.salary || 0)) : 0;
  const scheduled = [...(contract.salarySchedule ?? [])]
    .sort((a, b) => a.season - b.season)
    .slice(-Math.max(0, contract.yearsLeft || 0));
  const scheduledTotal = scheduled.length
    ? scheduled.reduce((sum, entry) => sum + entry.salary, 0)
    : (contract.baseSalary || 0) * Math.max(0, contract.yearsLeft || 0);
  const base = Math.max(0, scheduledTotal - converted);
  return roundMoney(base * (contract.guaranteedPct || 0));
}

// Stipendio staff: bloccato in contratto se presente, altrimenti
// prezzo di mercato indicizzato (candidati). Fuori dal salary cap.
export function staffSalary(member, roleId, state = null) {
  if (Number.isFinite(member?.contract?.salary)) return member.contract.salary;
  return staffMarketSalary(state, member, roleId, 2);
}

export function payroll(team, season = null) {
  // Rosa + practice squad + salario trattenuto per giocatori
  // ceduti: tutto cash a rate settimanali.
  const rosterCash = [...(team.roster ?? []), ...(team.practiceSquad ?? [])]
    .reduce((sum, player) => {
      const contract = ensureContract(player);
      const scheduled = Number.isInteger(season)
        ? contractSalaryForSeason(player, season) : contract.salary;
      const advance = Number.isInteger(season)
        && contract.advanceSeason === season
        ? (contract.cashAdvance || 0) : 0;
      return sum + Math.max(0, (scheduled || 0) - advance);
    }, 0);
  return roundMoney(rosterCash + (Number.isInteger(season)
    ? retainedCashForSeason(team, season) : 0));
}

export function staffPayroll(team, state = null) {
  void state;
  return roundMoney(Object.entries(team.staff ?? {})
    .reduce((sum, [roleId, member]) => sum + staffContractSalary(member, roleId), 0));
}

function defaultSponsor(team, seed) {
  const random = createRandom(`${seed}-sponsor-${team.id}`);
  return { ...random.pick(SPONSOR_OFFERS) };
}

const seasonOfFin = (state) => (Number.isInteger(state?.season) ? state.season : 2026);
export function emptySponsor() {
  return {
    id: null, name: 'Nessuno sponsor', annual: 0, winBonus: 0,
    playoffBonus: 0, description: 'Contratto scaduto: firmane uno nuovo in offseason.',
    contract: null, expired: true,
  };
}
// Vittorie attese da record/playoff/titolo: scala le offerte.
export function expectedWins(state, team) {
  const played = (team.wins ?? 0) + (team.losses ?? 0) + (team.ties ?? 0);
  const winPct = played >= 5
    ? ((team.wins ?? 0) + (team.ties ?? 0) / 2) / played : 0.5;
  let wins = 4 + winPct * 10;
  if ((state?.playoffs?.seeds ?? []).includes(team.id)) wins += 1.5;
  if (state?.playoffs?.championId === team.id) wins += 1.5;
  return clamp(wins, 3, 15);
}
// Offerte sponsor generate per questa squadra (base × fattore
// risultati 0,82–1,28), con durata/anticipo/penale dichiarati.
export function sponsorOffers(state, team) {
  const wins = expectedWins(state, team);
  const factor = clamp(0.82 + (wins - 3) * 0.038, 0.82, 1.28);
  const playoffProb = clamp((wins - 6) / 10, 0.05, 0.9);
  return SPONSOR_OFFERS.map((offer) => {
    const annual = roundMoney(offer.annual * factor);
    const winBonus = roundMoney(offer.winBonus * factor);
    const playoffBonus = roundMoney(offer.playoffBonus * factor);
    return {
      ...offer, annual, winBonus, playoffBonus,
      years: sponsorContractYears(state, team, offer.id),
      advance: roundMoney(annual * SPONSOR_ADVANCE_RATE),
      penaltyRate: SPONSOR_PENALTY_RATE,
      expectedValue: roundMoney(annual + winBonus * wins + playoffBonus * playoffProb),
      expectedWins: roundMoney(wins),
    };
  });
}
export function sponsorExitPenalty(state, team) {
  const sponsor = team?.finance?.sponsor;
  const contract = sponsor?.contract;
  if (!sponsor?.id || !contract) return 0;
  const remaining = Math.max(0, contract.endSeason - seasonOfFin(state) + 1);
  return roundMoney((sponsor.annual || 0) * remaining * (contract.penaltyRate || 0));
}
// Rata settimanale sponsor: nella stagione dell'anticipo le rate
// sono ridotte dell'acconto già incassato (totale = annuale).
export function sponsorWeeklyAmount(state, team) {
  const sponsor = team?.finance?.sponsor;
  if (!sponsor?.id) return 0;
  const advance = sponsor.contract?.advanceSeason === seasonOfFin(state)
    ? (sponsor.contract.advance || 0) : 0;
  return Math.max(0, ((sponsor.annual || 0) - advance) / 23);
}

function normalizeSponsorContract(state, team, isNewFinance) {
  const finance = team.finance;
  const season = seasonOfFin(state);
  const sponsor = finance.sponsor;
  if (!sponsor?.id) { finance.sponsor = emptySponsor(); return finance.sponsor; }
  if (!sponsor.contract || typeof sponsor.contract !== 'object') {
    // Nuova carriera: contratto iniziale 2-4 anni sfasato, senza anticipo.
    // Salvataggio esistente: grazia fino a fine stagione corrente,
    // uscita senza penale, poi si rifirma alle nuove regole.
    const initialYears = sponsorContractYears(state, team, sponsor.id);
    sponsor.contract = isNewFinance
      ? { startSeason: season, endSeason: season + initialYears - 1,
        years: initialYears, advance: 0, advanceSeason: null,
        penaltyRate: SPONSOR_PENALTY_RATE, grace: false }
      : { startSeason: season, endSeason: season, years: 1,
        advance: 0, advanceSeason: null, penaltyRate: 0, grace: true };
  }
  if (season > sponsor.contract.endSeason) {
    finance.sponsor = emptySponsor();
    return finance.sponsor;
  }
  sponsor.expired = false;
  return sponsor;
}

function emptyStadiumReport() {
  return { income: 0, costs: 0, homeGames: 0, neutralGames: 0 };
}

function initialStadiumReport(finance) {
  // Migrazione vecchi salvataggi: se una partita in casa è già stata
  // giocata dopo l'ultima chiusura settimanale ma prima di questa
  // versione, recuperala dal ledger invece di perderla nel rapporto.
  const ledger = Array.isArray(finance.ledger) ? finance.ledger : [];
  let start = 0;
  ledger.forEach((entry, index) => {
    if (entry.kind === 'tv' && /Diritti TV \(rata settimanale\)/.test(entry.label ?? '')) {
      start = index + 1;
    }
  });
  const report = emptyStadiumReport();
  for (const entry of ledger.slice(start)) {
    if (['biglietti', 'merch', 'servizi'].includes(entry.kind) && entry.amount > 0) {
      report.income = roundMoney(report.income + entry.amount);
      if (entry.kind === 'biglietti') {
        if (/campo neutro/i.test(entry.label ?? '')) report.neutralGames += 1;
        else report.homeGames += 1;
      }
    } else if (entry.kind === 'stadio' && /Costi organizzazione/.test(entry.label ?? '')) {
      report.costs = roundMoney(report.costs + Math.abs(entry.amount));
    }
  }
  return report;
}

function ensureStadiumReport(finance) {
  if (!finance.pendingStadiumReport || typeof finance.pendingStadiumReport !== 'object') {
    finance.pendingStadiumReport = initialStadiumReport(finance);
  }
  const report = finance.pendingStadiumReport;
  report.income = Number.isFinite(report.income) ? roundMoney(Math.max(0, report.income)) : 0;
  report.costs = Number.isFinite(report.costs) ? roundMoney(Math.max(0, report.costs)) : 0;
  report.homeGames = Number.isInteger(report.homeGames) ? Math.max(0, report.homeGames) : 0;
  report.neutralGames = Number.isInteger(report.neutralGames) ? Math.max(0, report.neutralGames) : 0;
  return report;
}

export function ensureTeamFinances(state, team) {
  const random = createRandom(`${state.seed ?? 'tank-bowl'}-finanze-${team.id}`);
  const isNewFinance = !team.finance;
  team.finance ??= {};
  const finance = team.finance;
  if (!Number.isFinite(finance.cash)) finance.cash = roundMoney(random.range(45, 85));
  finance.ticketPrice = clamp(Number(finance.ticketPrice) || 55, 20, 120);
  finance.merchLevel = clamp(Math.round(Number(finance.merchLevel) || 2), 1, 3);
  finance.sponsor = finance.sponsor?.id ? finance.sponsor
    : (finance.sponsor?.expired ? finance.sponsor
      : { ...defaultSponsor(team, state.seed ?? 'tank-bowl'), ...(finance.sponsor ?? {}) });
  normalizeSponsorContract(state, team, isNewFinance);
  finance.ledger = Array.isArray(finance.ledger) ? finance.ledger.slice(-80) : [];
  finance.seasonIncome = Number.isFinite(finance.seasonIncome) ? finance.seasonIncome : 0;
  finance.seasonExpenses = Number.isFinite(finance.seasonExpenses) ? finance.seasonExpenses : 0;
  finance.attendance = Number.isFinite(finance.attendance) ? finance.attendance : 0;
  finance.homeGames = Number.isFinite(finance.homeGames) ? finance.homeGames : 0;
  finance.deadMoney = (Array.isArray(finance.deadMoney) ? finance.deadMoney : [])
    .filter((entry) => Number.isInteger(entry?.season)
      && entry.season >= (Number.isInteger(state.season) ? state.season : entry.season)
      && Number.isFinite(entry?.amount) && entry.amount > 0)
    .map((entry) => ({
      season: entry.season,
      amount: roundMoney(entry.amount),
      cashDue: roundMoney(Number(entry.cashDue) || 0),
      playerId: entry.playerId ?? null,
      playerName: entry.playerName ?? '',
      kind: entry.kind ?? 'dead-money',
    }));
  ensureStadiumReport(finance);
  for (const player of team.roster ?? []) ensureContract(player, random);
  for (const player of team.practiceSquad ?? []) ensureContract(player, random);
  if (isNewFinance) {
    // Contratti iniziali riforma: scadenze distribuite 1-6 anni
    // [7,8,9,10,10,9], più lunghi a giovani/nucleo, stipendi
    // indicizzati al cap e garantiti a fasce.
    const buckets = [7, 8, 9, 10, 10, 9];
    const ranked = [...(team.roster ?? [])].sort((a, b) =>
      (b.overall + Math.max(0, 29 - b.age) * 0.7)
      - (a.overall + Math.max(0, 29 - a.age) * 0.7));
    const yearsById = new Map();
    const longFirst = [];
    buckets.forEach((count, index) => {
      for (let i = 0; i < count; i++) longFirst.push(index + 1);
    });
    longFirst.sort((a, b) => b - a);
    const remaining = [...ranked];
    for (const years of longFirst) {
      let index = remaining.findIndex((player) => contractTermLimit(player) >= years);
      if (index < 0) index = 0;
      const [player] = remaining.splice(index, 1);
      if (player) yearsById.set(player.id, years);
    }
    for (const player of team.roster ?? []) {
      const years = Math.min(yearsById.get(player.id) ?? 2, contractTermLimit(player));
      player.contract.yearsLeft = years;
      player.contract.salarySchedule = contractSalarySchedule(
        state.season, player.contract.salary, years);
      player.contract.guaranteedPct = guaranteedPctFor(player, years);
      player.contract.reformContract = true;
    }
    // Lega a 32 con cap obbligatorio: nessuna squadra nasce sopra
    // il tetto. Le rose generate più forti (estremi su 32) vengono
    // riportate appena sotto il cap scalando i contratti iniziali;
    // le altre restano come generate. Solo alla nascita della
    // finanza: mai ritocchi silenziosi a carriera in corso.
    const cap = salaryCapForSeason(state);
    const payrollCap = capPayroll(team, null, state.season);
    const target = team.personality === 'spendacciona' ? cap - 1.5 : cap - 4;
    if (payrollCap > target) {
      const factor = target / payrollCap;
      for (const player of team.roster ?? []) {
        player.contract.salary = roundMoney(Math.max(0.3, player.contract.salary * factor));
        player.contract.baseSalary = player.contract.salary;
        player.contract.salarySchedule = contractSalarySchedule(
          state.season, player.contract.salary, player.contract.yearsLeft);
      }
    }
  }
  return finance;
}

// --- Identità in finanza: lancio divisa alternativa e patch ---
// Costo una tantum in cassa, spinta merchandising dichiarata e
// decrescente: +18% stagione del lancio, +12% la successiva,
// +6% la terza, poi normale. Una campagna attiva per volta: finché
// la spinta non è esaurita non si può rilanciare (niente stacking).
export const ALTERNATE_LAUNCH_BONUSES = [0.18, 0.12, 0.06];
const CPU_LAUNCH_PHASES = ['offseason-draft', 'offseason-free-agency', 'preseason'];
const CPU_LAUNCH_MIN_CASH = 75; // M€: solo CPU con cassa ricca
const CPU_LAUNCH_PROBABILITY = 0.35;

export function alternateLaunchStatus(state, team) {
  const identity = team ? ensureTeamIdentity(team) : null;
  const launchSeason = Number.isInteger(identity?.alternateLaunch?.season)
    ? identity.alternateLaunch.season : null;
  const season = Number.isInteger(state?.season) ? state.season : null;
  const age = launchSeason !== null && season !== null ? season - launchSeason : null;
  const multiplier = team && season !== null
    ? alternateLaunchMultiplier(team, season) : 1;
  const active = age !== null && age >= 0 && age < ALTERNATE_LAUNCH_BONUSES.length;
  return {
    cost: ALTERNATE_LAUNCH_COST,
    launchSeason,
    season,
    age,
    active,
    multiplier,
    bonusPct: active ? Math.round(ALTERNATE_LAUNCH_BONUSES[age] * 100) : 0,
    bonuses: [...ALTERNATE_LAUNCH_BONUSES],
    // Prima stagione in cui si può rilanciare (campagna esaurita).
    nextAvailableSeason: launchSeason === null ? season
      : launchSeason + ALTERNATE_LAUNCH_BONUSES.length,
  };
}

// Lancio a pagamento, uguale per utente e CPU: stessa spesa in
// cassa, stesso ledger, stesso effetto merch. Blocchi dichiarati:
// partita live, campagna già attiva, cassa insufficiente.
export function launchAlternateKit(state, team) {
  if (!state || !team) return { ok: false, reason: 'Squadra non valida.' };
  ensureTeamFinances(state, team);
  ensureTeamIdentity(team);
  const status = alternateLaunchStatus(state, team);
  if (state.liveMatch) {
    return { ok: false, reason: 'Partita in corso: il lancio si fa fuori dal live.', ...status };
  }
  if (status.active || (status.launchSeason !== null
    && Number.isInteger(state.season) && status.launchSeason > state.season)) {
    return {
      ok: false,
      reason: `Campagna alternativa già attiva dal ${status.launchSeason}: `
        + `spinta merch +${status.bonusPct}% questa stagione, rilancio dal ${status.nextAvailableSeason}.`,
      ...status,
    };
  }
  if (team.finance.cash < ALTERNATE_LAUNCH_COST) {
    return {
      ok: false,
      reason: `Cassa insufficiente: servono ${formatMoney(ALTERNATE_LAUNCH_COST)}, `
        + `in cassa ci sono ${formatMoney(team.finance.cash)}.`,
      ...status,
    };
  }
  team.identity.alternateLaunch = { season: state.season };
  const recorded = addLedger(
    state, team, 'Lancio divisa alternativa', -ALTERNATE_LAUNCH_COST, 'merch',
  );
  return {
    ok: true,
    cost: Math.abs(recorded),
    cash: team.finance.cash,
    ...alternateLaunchStatus(state, team),
  };
}

// CPU: in offseason/preseason alcune squadre ricche lanciano la
// loro alternativa con la stessa spesa ed effetto dell'utente.
// Deterministico da seed+stagione+squadra e marcato dalla stagione
// in identity.alternateLaunch: ricaricare non fa spendere due volte.
export function ensureCpuAlternateLaunches(state) {
  if (!state || !Array.isArray(state.teams)) return [];
  if (!CPU_LAUNCH_PHASES.includes(state.phase) || state.liveMatch) return [];
  const launched = [];
  for (const team of state.teams) {
    if (team.isUser || team.id === state.userTeamId) continue;
    ensureTeamFinances(state, team);
    ensureTeamIdentity(team);
    if (team.finance.cash < CPU_LAUNCH_MIN_CASH) continue;
    if (alternateLaunchStatus(state, team).active) continue;
    const roll = createRandom(
      `${state.seed ?? 'tank-bowl'}-lancio-alternativa-${state.season}-${team.id}`,
    ).next();
    if (roll >= CPU_LAUNCH_PROBABILITY) continue;
    const result = launchAlternateKit(state, team);
    if (result.ok) launched.push(team.id);
  }
  return launched;
}

// Titolo campione: la squadra che ha vinto il titolo nella stagione
// precedente archiviata in history la indossa per tutta la stagione
// successiva (CPU incluse). Idempotente a ogni ensure: deriva solo
// da history, nessuna stagione.js da toccare.
export function syncChampionPatches(state) {
  if (!state || !Array.isArray(state.teams) || !Number.isInteger(state.season)) return;
  const previous = (Array.isArray(state.history) ? state.history : [])
    .find((entry) => entry?.season === state.season - 1);
  for (const team of state.teams) {
    const identity = ensureTeamIdentity(team);
    if (!identity) continue;
    if (previous?.championId === team.id) {
      identity.championPatchSeason = state.season;
    } else if (Number.isInteger(identity.championPatchSeason)
      && identity.championPatchSeason < state.season) {
      identity.championPatchSeason = null;
    }
  }
}

export function ensureFinances(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  ensureEconomy(state);
  for (const team of state.teams) {
    ensureTeamFinances(state, team);
    ensureStadium(state, team);
    ensureTeamIdentity(team);
  }
  syncChampionPatches(state);
  ensureCpuAlternateLaunches(state);
  // Planner CPU investimenti/commerciale/staff: idempotente per
  // stagione e fase, mai sull'utente (vedi planCpuInvestments).
  planCpuInvestments(state);
  return state;
}

const GENERIC_REVENUE_KINDS = new Set(['biglietti', 'merch', 'servizi', 'tv', 'sponsor', 'premi']);

export function addLedger(state, team, label, amount, kind = 'varie') {
  ensureTeamFinances(state, team);
  ensureEconomy(state);
  // Aumento generico degli introiti: +1,6% ogni anno dal
  // riequilibrio (+2,1% prima dell'adozione) su tutte le entrate
  // di lega/stadio. I
  // trasferimenti tra squadre (kind mercato) non sono introiti.
  const scaled = amount > 0 && (GENERIC_REVENUE_KINDS.has(kind)
    || (kind === 'stadio' && /naming/i.test(label)))
    ? amount * incomeMultiplier(state)
    : amount;
  const value = roundMoney(scaled);
  if (!value) return 0;
  team.finance.cash = roundMoney(team.finance.cash + value);
  if (value > 0) team.finance.seasonIncome = roundMoney(team.finance.seasonIncome + value);
  else team.finance.seasonExpenses = roundMoney(team.finance.seasonExpenses - value);
  team.finance.ledger.push({
    season: state.season, week: state.week ?? 0, phase: state.phase,
    label, amount: value, kind, cashAfter: team.finance.cash,
  });
  team.finance.ledger = team.finance.ledger.slice(-80);
  return value;
}

// Presenze: prezzo biglietto, record, morale tifosi implicito e
// importanza partita, capienza e domanda dallo stadio (fase 5).
export function expectedAttendance(state, team, { playoff = false, primeTime = false } = {}) {
  ensureTeamFinances(state, team);
  const played = (team.wins ?? 0) + (team.losses ?? 0) + (team.ties ?? 0);
  const winPct = played ? ((team.wins ?? 0) + (team.ties ?? 0) / 2) / played : 0.5;
  const priceFactor = clamp(1.28 - team.finance.ticketPrice / 95, 0.42, 1.08);
  const formFactor = 0.82 + winPct * 0.34;
  const effects = stadiumEffects(state, team);
  const capacity = effects.capacity;
  return Math.round(clamp(capacity * priceFactor * formFactor * effects.demandFactor * (playoff ? 1.12 : 1) * (primeTime ? 1.16 : 1), Math.min(9000, capacity), capacity));
}

// Registra un importo di partita su una squadra, oppure lo divide
// in parti uguali tra le due finaliste. La divisione avviene sugli
// importi realmente registrati (già scalati e arrotondati).
function recordMatchAmount(state, teams, label, amount, kind) {
  if (teams.length === 1) return [addLedger(state, teams[0], label, amount, kind)];
  const multiplier = amount > 0 && GENERIC_REVENUE_KINDS.has(kind)
    ? incomeMultiplier(state) : 1;
  const total = roundMoney(amount * multiplier);
  // Quote identiche al centesimo: su un totale con centesimo
  // dispari il pool registrato può differire di 0,01 dal totale
  // teorico, ma nessuna finalista riceve più dell'altra.
  const share = roundMoney(total / 2);
  const shares = [share, share];
  return teams.map((team, index) => addLedger(
    state, team, label, shares[index] / multiplier, kind,
  ));
}

export function applyMatchFinances(state, fixture) {
  if (!fixture?.played || fixture.financeApplied) return null;
  fixture.financeApplied = true;
  const home = state.teams.find((team) => team.id === fixture.homeId);
  const away = state.teams.find((team) => team.id === fixture.awayId);
  // Finale Tank Bowl in campo neutro: homeId/awayId restano solo
  // l'ordine nominale del tabellone. Nessuno dei due stadi ospita
  // la gara, quindi capienza, presenze, prezzo e servizi sono la
  // media delle due finaliste e pool/costi si dividono a metà.
  const neutralVenue = fixture.stage === 'final';
  if (!home || (neutralVenue && !away)) return null;
  ensureFinances(state);
  const playoff = fixture.stage !== 'regular';
  const venueTeams = neutralVenue ? [home, away] : [home];
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const attendance = Math.round(average(venueTeams.map((team) =>
    expectedAttendance(state, team, { playoff, primeTime: Boolean(fixture.primeTime) }))));
  const capacity = Math.round(average(venueTeams.map((team) =>
    stadiumEffects(state, team).capacity)));
  const ticketPrice = average(venueTeams.map((team) => team.finance.ticketPrice));
  const tickets = attendance * ticketPrice / 1e6;
  // Lancio alternativa: ogni venueTeam moltiplica il proprio merch
  // per la sua spinta (in finale neutra la media è simmetrica e le
  // quote restano identiche, nessuna finalista avvantaggiata).
  const merchPerSpectator = average(venueTeams.map((team) =>
    (4 + team.finance.merchLevel * 2.4) * stadiumEffects(state, team).merchMultiplier
    * alternateLaunchMultiplier(team, state.season)));
  const foodPerSpectator = average(venueTeams.map((team) =>
    7.5 * stadiumEffects(state, team).foodMultiplier));
  const merch = attendance * merchPerSpectator / 1e6;
  const food = attendance * foodPerSpectator / 1e6;
  const matchCosts = playoff ? 1.5 : 1.1;
  if (!neutralVenue) {
    home.finance.attendance += attendance;
    home.finance.homeGames += 1;
  }
  // I valori restituiti sono quelli realmente registrati nel
  // ledger (già scalati e arrotondati), così il recap in inbox
  // coincide con la cassa e non è una seconda stima.
  const prefix = neutralVenue ? 'Quota finale campo neutro · ' : '';
  const ticketShares = recordMatchAmount(
    state, venueTeams,
    `${prefix}Biglietti (${attendance.toLocaleString(currentLocale())} spettatori)`,
    tickets, 'biglietti',
  );
  const merchShares = recordMatchAmount(
    state, venueTeams, `${prefix}Merchandising partita`, merch, 'merch',
  );
  const foodShares = recordMatchAmount(
    state, venueTeams, `${prefix}Ristoranti e bar stadio`, food, 'servizi',
  );
  const costShares = recordMatchAmount(
    state, venueTeams,
    neutralVenue ? 'Quota costi organizzazione finale campo neutro' : 'Costi organizzazione partita',
    -matchCosts, 'stadio',
  );
  const shares = {};
  for (const team of [home, away].filter(Boolean)) {
    shares[team.id] = {
      tickets: 0, merch: 0, food: 0, primeTimeBonus: 0, winBonus: 0,
      organizationCosts: 0, grossIncome: 0, netIncome: 0,
    };
  }
  venueTeams.forEach((team, index) => {
    const share = shares[team.id];
    share.tickets = ticketShares[index];
    share.merch = merchShares[index];
    share.food = foodShares[index];
    share.organizationCosts = costShares[index];
    const stadiumReport = ensureStadiumReport(team.finance);
    stadiumReport.income = roundMoney(
      stadiumReport.income + share.tickets + share.merch + share.food,
    );
    stadiumReport.costs = roundMoney(stadiumReport.costs + Math.abs(share.organizationCosts));
    if (neutralVenue) stadiumReport.neutralGames += 1;
    else stadiumReport.homeGames += 1;
  });
  // Prima TV (livello 2): bonus televisivo a entrambe, domanda
  // biglietti già maggiorata in expectedAttendance.
  let primeTimeBonus = 0;
  if (fixture.primeTime) {
    primeTimeBonus = addLedger(state, home, 'Bonus prima TV', 1.2, 'tv');
    shares[home.id].primeTimeBonus = primeTimeBonus;
    if (away) shares[away.id].primeTimeBonus = addLedger(state, away, 'Bonus prima TV', 1.2, 'tv');
  }
  // Bonus vittoria sponsor per chi ha vinto.
  const winner = fixture.winnerId === home.id ? home
    : fixture.winnerId && away && fixture.winnerId === away.id ? away : null;
  let winBonus = 0;
  if (winner) {
    const bonus = (winner.finance.sponsor.winBonus ?? 0) * (fixture.primeTime ? 1.5 : 1);
    if (bonus) {
      const recordedBonus = addLedger(state, winner, `Bonus vittoria ${winner.finance.sponsor.name}`, bonus, 'sponsor');
      shares[winner.id].winBonus = recordedBonus;
      if (winner === home) winBonus = recordedBonus;
    }
  }
  for (const share of Object.values(shares)) {
    share.grossIncome = roundMoney(
      share.tickets + share.merch + share.food + share.primeTimeBonus + share.winBonus,
    );
    share.netIncome = roundMoney(share.grossIncome + share.organizationCosts);
  }
  const ticketIncome = roundMoney(ticketShares.reduce((sum, value) => sum + value, 0));
  const merchIncome = roundMoney(merchShares.reduce((sum, value) => sum + value, 0));
  const foodIncome = roundMoney(foodShares.reduce((sum, value) => sum + value, 0));
  const organizationCosts = roundMoney(costShares.reduce((sum, value) => sum + value, 0));
  const grossIncome = roundMoney(Object.values(shares)
    .reduce((sum, share) => sum + share.grossIncome, 0));
  return {
    neutralVenue,
    attendance,
    capacity,
    ticketPrice,
    tickets: ticketIncome,
    merch: merchIncome,
    food: foodIncome,
    primeTimeBonus,
    winBonus,
    grossIncome,
    organizationCosts,
    netIncome: roundMoney(grossIncome + organizationCosts),
    shares,
  };
}

// Settimana finanziaria a turno completato: rata TV+sponsor,
// stipendi giocatori/staff, manutenzione, interessi sul rosso.
// Idempotente per chiave turno.
export function applyWeeklyFinances(state, key) {
  ensureFinances(state);
  state.financeState ??= {};
  if (state.financeState.lastWeeklyKey === key) return null;
  state.financeState.lastWeeklyKey = key;
  const weeks = 23; // 18 regular + Wild Card, Divisional, finali conf., riposo, finale
  const report = {};
  for (const team of state.teams) {
    // Diritti TV base dal riequilibrio 2027-01-02: 62 M€ nelle
    // nuove carriere, discesa 78 -> 72 -> 66 -> 62 in quelle
    // esistenti; il ledger applica il moltiplicatore introiti.
    const tv = tvBaseAnnual(state) / weeks;
    const sponsor = sponsorWeeklyAmount(state, team);
    const salaries = payroll(team, state.season) / weeks;
    const staff = staffPayroll(team, state) / weeks;
    const merchCost = merchAnnualCost(team.finance.merchLevel) / weeks;
    const effects = stadiumEffects(state, team);
    const maintenance = effects.weeklyMaintenance;
    const naming = effects.namingWeekly;
    const blimp = effects.blimpWeekly;
    const construction = effects.constructionWeekly;
    const interest = team.finance.cash < 0 ? Math.abs(team.finance.cash) * 0.004 : 0;
    const tvIncome = addLedger(state, team, 'Diritti TV (rata settimanale)', tv, 'tv');
    const sponsorIncome = sponsor
      ? addLedger(state, team, `Sponsor ${team.finance.sponsor.name} (rata)`, sponsor, 'sponsor') : 0;
    const merchExpenses = Math.abs(addLedger(state, team,
      `Costo merchandising livello ${team.finance.merchLevel}`, -merchCost, 'merch-costi'));
    const salaryExpenses = Math.abs(addLedger(state, team, 'Stipendi giocatori (rata)', -salaries, 'stipendi'));
    const staffExpenses = Math.abs(addLedger(state, team, 'Stipendi staff (rata)', -staff, 'staff'));
    const maintenanceExpenses = Math.abs(addLedger(state, team, 'Manutenzione stadio e strutture', -maintenance, 'stadio'));
    const namingIncome = naming
      ? addLedger(state, team, 'Naming rights stadio (rata)', naming, 'stadio')
      : 0;
    const blimpIncome = blimp
      ? addLedger(state, team, 'Sponsor dirigibile (rata)', blimp, 'sponsor')
      : 0;
    const constructionExpenses = construction
      ? Math.abs(addLedger(state, team, 'Lavori stadio (rata cantiere)', -construction, 'stadio'))
      : 0;
    const interestExpenses = interest
      ? Math.abs(addLedger(state, team, 'Interessi sul rosso', -interest, 'interessi'))
      : 0;
    const stadium = { ...ensureStadiumReport(team.finance) };
    team.finance.pendingStadiumReport = emptyStadiumReport();
    report[team.id] = {
      income: roundMoney(tvIncome + sponsorIncome + namingIncome + blimpIncome),
      expenses: roundMoney(salaryExpenses + staffExpenses + maintenanceExpenses
        + constructionExpenses + interestExpenses + merchExpenses),
      merchExpenses,
      tvIncome,
      sponsorIncome,
      namingIncome,
      blimpIncome,
      salaryExpenses,
      staffExpenses,
      maintenanceExpenses,
      constructionExpenses,
      interestExpenses,
      stadiumIncome: stadium.income,
      stadiumCosts: stadium.costs,
      stadiumNet: roundMoney(stadium.income - stadium.costs),
      stadiumHomeGames: stadium.homeGames,
      stadiumNeutralGames: stadium.neutralGames,
      cash: team.finance.cash,
    };
  }
  return report;
}

export function applySeasonPrizes(state, standingsRows) {
  ensureFinances(state);
  if (state.financeState?.prizesSeason === state.season) return false;
  state.financeState ??= {};
  state.financeState.prizesSeason = state.season;
  standingsRows.forEach((row, index) => {
    const team = state.teams.find((candidate) => candidate.id === row.teamId);
    if (!team) return;
    // Premio piazzamento scalato sulla classifica: 16 M€ al primo,
    // 2 M€ all'ultimo (32 squadre), lineare in mezzo.
    const prize = roundMoney(16 - index * (14 / Math.max(1, standingsRows.length - 1)));
    addLedger(state, team, `Premio piazzamento ${index + 1}°`, prize, 'premi');
    // Bonus sponsor playoff per le 14 squadre qualificate vere
    // (seed per Conference), non per le prime 14 della classifica
    // lega: una vincitrice di Division può stare sotto una wild card.
    if ((state.playoffs?.seeds ?? []).includes(team.id)) {
      addLedger(state, team, `Bonus playoff ${team.finance.sponsor.name}`,
        team.finance.sponsor.playoffBonus ?? 0, 'sponsor');
    }
    if (state.playoffs?.championId === team.id) {
      addLedger(state, team, 'Premio campione Tank Bowl', 14, 'premi');
    }
  });
  return true;
}

export function financeSummary(state, team) {
  ensureTeamFinances(state, team);
  const salaries = payroll(team, state.season);
  const staff = staffPayroll(team, state);
  const effects = stadiumEffects(state, team);
  const revenueFactor = incomeMultiplier(state);
  const weeklyIncome = roundMoney((tvBaseAnnual(state) / 23 + sponsorWeeklyAmount(state, team) + effects.namingWeekly + effects.blimpWeekly) * revenueFactor);
  const weeklyExpenses = roundMoney((salaries + staff + merchAnnualCost(team.finance.merchLevel)) / 23 + effects.weeklyMaintenance + effects.constructionWeekly);
  const bestJersey = bestSellingJersey(team);
  return {
    cash: team.finance.cash,
    payroll: salaries,
    staffPayroll: staff,
    weeklyIncome,
    weeklyExpenses,
    weeklyBalance: roundMoney(weeklyIncome - weeklyExpenses),
    seasonIncome: team.finance.seasonIncome,
    seasonExpenses: team.finance.seasonExpenses,
    seasonBalance: roundMoney(team.finance.seasonIncome - team.finance.seasonExpenses),
    ticketPrice: team.finance.ticketPrice,
    merchLevel: team.finance.merchLevel,
    merchAnnualCost: merchAnnualCost(team.finance.merchLevel),
    sponsor: team.finance.sponsor,
    sponsorExitPenalty: sponsorExitPenalty(state, team),
    incomeMultiplier: revenueFactor,
    tvBaseAnnual: tvBaseAnnual(state),
    growthRates: economyGrowthRates(state),
    attendance: team.finance.attendance,
    homeGames: team.finance.homeGames,
    averageAttendance: team.finance.homeGames
      ? Math.round(team.finance.attendance / team.finance.homeGames) : 0,
    expiring: (team.roster ?? []).filter((player) => ensureContract(player).yearsLeft <= 1).length,
    bestSellingJersey: bestJersey ? {
      playerId: bestJersey.player?.id ?? null,
      playerName: bestJersey.player?.name ?? '',
      role: bestJersey.player?.role ?? '',
      overall: bestJersey.player?.overall ?? null,
      number: bestJersey.number ?? bestJersey.player?.number ?? null,
      score: bestJersey.score,
    } : null,
    alternateLaunch: alternateLaunchStatus(state, team),
    championPatchSeason: ensureTeamIdentity(team)?.championPatchSeason ?? null,
    ...capSummary(state, team),
    salaryCapMode: state.economy.salaryCapMode,
  };
}

export function setTicketPrice(state, team, price) {
  ensureTeamFinances(state, team);
  if (state.liveMatch) return team.finance.ticketPrice;
  team.finance.ticketPrice = clamp(Math.round(Number(price) || 55), 20, 120);
  return team.finance.ticketPrice;
}

export function setMerchLevel(state, team, level) {
  ensureTeamFinances(state, team);
  if (state.liveMatch) return team.finance.merchLevel;
  team.finance.merchLevel = clamp(Math.round(Number(level) || 2), 1, 3);
  return team.finance.merchLevel;
}

// Firma sponsor a contratto (2-4 anni sfasati) alle offerte scalate per la
// squadra. Anticipo 15% come acconto: incassato subito e detratto
// dalle rate della prima stagione. Uscita anticipata: penale 30%
// del residuo dichiarata. Solo offseason/preseason/season-end.
export function chooseSponsor(state, team, sponsorId) {
  ensureTeamFinances(state, team);
  if (state.liveMatch) return false;
  if (!['offseason-draft', 'offseason-free-agency', 'preseason', 'season-end'].includes(state.phase)) return false;
  const offer = sponsorOffers(state, team).find((item) => item.id === sponsorId);
  if (!offer) return false;
  const current = team.finance.sponsor;
  const season = seasonOfFin(state);
  if (current?.id === sponsorId && current.contract
    && current.contract.endSeason >= season) return false;
  const penalty = sponsorExitPenalty(state, team);
  if (penalty > 0) {
    addLedger(state, team, `Penale uscita anticipata sponsor ${current.name}`,
      -penalty, 'sponsor');
  }
  team.finance.sponsor = {
    id: offer.id, name: offer.name, annual: offer.annual,
    winBonus: offer.winBonus, playoffBonus: offer.playoffBonus,
    description: offer.description, expired: false,
    contract: {
      startSeason: season, endSeason: season + offer.years - 1,
      years: offer.years, advance: offer.advance, advanceSeason: season,
      penaltyRate: offer.penaltyRate, grace: false,
    },
  };
  if (offer.advance > 0) {
    addLedger(state, team,
      `Firma sponsor ${offer.name} (anticipo-acconto, detratto dalle rate)`,
      offer.advance, 'sponsor');
  }
  return true;
}

// ---------- Planner CPU investimenti (Fase 2) ----------
// Due passaggi idempotenti e deterministici, mai sull'utente:
// 1) chiusura stagione/offseason: naming e sponsor in scadenza,
//    prezzo biglietti (max incasso atteso, ±10 €/anno), merch a
//    pagamento, vacanze staff;
// 2) preseason (dopo free agency, monte stipendi noto): un solo
//    cantiere scelto per NPV a 10 anni, upgrade/rinnovi staff.
// Riserva di cassa e tetto annuo per personalità, occupazione
// minima per espandere, niente cantieri in rosso.
export function cpuPlannerProfile(team) {
  const profiles = {
    spendacciona: { reserve: 18, annualCap: 70 },
    aggressiva: { reserve: 20, annualCap: 60 },
    verticale: { reserve: 22, annualCap: 55 },
    passaggio: { reserve: 22, annualCap: 55 },
    fisica: { reserve: 26, annualCap: 48 },
    corsa: { reserve: 28, annualCap: 45 },
    difensiva: { reserve: 30, annualCap: 42 },
    ricostruzione: { reserve: 35, annualCap: 35 },
  };
  return profiles[team?.personality] ?? { reserve: 26, annualCap: 50 };
}

// Saldo operativo annuo previsto (stima dichiarata del planner).
export function projectedOperatingBalance(state, team) {
  ensureTeamFinances(state, team);
  const effects = stadiumEffects(state, team);
  const attendance = expectedAttendance(state, team);
  const perSpectator = team.finance.ticketPrice
    + (4 + team.finance.merchLevel * 2.4) * effects.merchMultiplier
    + 7.5 * effects.foodMultiplier;
  const homeIncome = attendance * perSpectator / 1e6 * 8.5;
  const sponsorBonuses = (team.finance.sponsor.winBonus || 0) * expectedWins(state, team)
    + (team.finance.sponsor.playoffBonus || 0) * 0.4;
  const contractual = tvBaseAnnual(state) + 9 /* premio piazzamento atteso */
    + (team.finance.sponsor.annual || 0) + sponsorBonuses
    + effects.namingEffectiveAnnual + effects.blimpAnnual;
  const costs = payroll(team, state.season) + staffPayroll(team, state)
    + effects.weeklyMaintenance * 23 + merchAnnualCost(team.finance.merchLevel)
    + 8.5 * 1.1;
  return roundMoney((homeIncome + contractual) * incomeMultiplier(state) - costs);
}

function attendanceAtPrice(state, team, price) {
  const current = team.finance.ticketPrice;
  team.finance.ticketPrice = price;
  const attendance = expectedAttendance(state, team);
  team.finance.ticketPrice = current;
  return attendance;
}
// Prezzo che massimizza l'incasso atteso a partita in casa
// (biglietti + merch + servizi), variazione max ±10 €/anno.
export function optimalTicketPrice(state, team) {
  ensureTeamFinances(state, team);
  const effects = stadiumEffects(state, team);
  const extraPerSpectator = (4 + team.finance.merchLevel * 2.4) * effects.merchMultiplier
    + 7.5 * effects.foodMultiplier;
  const current = team.finance.ticketPrice;
  let best = { price: current, revenue: -1 };
  // Tetto ricerca 80 €: oltre, il fattore prezzo della domanda
  // è clampato e l'incasso salirebbe artificialmente svuotando
  // lo stadio (e bloccando il gate occupazione dei cantieri).
  for (let price = 30; price <= 80; price += 5) {
    const revenue = attendanceAtPrice(state, team, price) * (price + extraPerSpectator);
    if (revenue > best.revenue) best = { price, revenue };
  }
  return clamp(best.price, current - 10, current + 10);
}
// Livello merch che massimizza incasso stagionale − costo annuo.
export function optimalMerchLevel(state, team) {
  ensureTeamFinances(state, team);
  const effects = stadiumEffects(state, team);
  const attendance = expectedAttendance(state, team);
  let best = { level: team.finance.merchLevel, net: -Infinity };
  for (const item of MERCH_LEVELS) {
    const gross = attendance * (4 + item.level * 2.4) * effects.merchMultiplier / 1e6 * 8.5;
    const net = gross * incomeMultiplier(state) - item.annualCost;
    if (net > best.net) best = { level: item.level, net };
  }
  return best.level;
}

const TYPE_ORDER = ['none', 'open', 'covered', 'double', 'triple'];
function cloneSectors(sectors) {
  return Object.fromEntries(Object.entries(sectors)
    .map(([id, sector]) => [id, { type: sector.type, services: [...sector.services] }]));
}
// Candidati cantiere: angoli, upgrade lati/angoli, box VIP,
// servizi, strutture, dirigibile. Competono per NPV, non a scala.
function constructionCandidates(state, team, base = null) {
  const stadium = ensureStadium(state, team);
  const baseSectors = base?.sectors ?? stadium.sectors;
  const baseFacilities = base?.facilities ?? stadium.facilities;
  const baseExtras = base?.extras ?? stadium.extras;
  const candidates = [];
  const add = (label, kind, mutate) => {
    const sectors = cloneSectors(baseSectors);
    const facilities = { ...baseFacilities };
    const extras = { ...baseExtras };
    if (mutate(sectors, facilities, extras) === false) return;
    candidates.push({ label, kind, draft: { sectors, facilities, extras, label } });
  };
  add('Angoli scoperti', 'sector-corners-open', (sectors) => {
    let changed = false;
    for (const sector of SECTORS) {
      if (sector.kind === 'corner' && sectors[sector.id].type === 'none') {
        sectors[sector.id].type = 'open'; changed = true;
      }
    }
    return changed;
  });
  for (const kind of ['side', 'corner']) {
    add(kind === 'side' ? 'Upgrade tribune laterali' : 'Upgrade angoli',
      kind === 'side' ? 'sector-sides-all' : 'sector-corners-all', (sectors) => {
        let changed = false;
        for (const sector of SECTORS) {
          if (sector.kind !== kind) continue;
          const index = TYPE_ORDER.indexOf(sectors[sector.id].type);
          if (index > 0 && index < TYPE_ORDER.length - 1) {
            sectors[sector.id].type = TYPE_ORDER[index + 1]; changed = true;
          }
        }
        return changed;
      });
  }
  for (const kind of ['side', 'corner']) {
    add(kind === 'side' ? 'Upgrade una tribuna laterale' : 'Upgrade un angolo',
      kind === 'side' ? 'sector-side-one' : 'sector-corner-one', (sectors) => {
        // La tribuna meno sviluppata per prima: il catino cresce
        // equilibrato invece di alzare sempre lo stesso settore.
        const targets = SECTORS.filter((sector) => sector.kind === kind)
          .sort((a, b) => TYPE_ORDER.indexOf(sectors[a.id].type)
            - TYPE_ORDER.indexOf(sectors[b.id].type));
        for (const sector of targets) {
          const index = TYPE_ORDER.indexOf(sectors[sector.id].type);
          if (index > 0 && index < TYPE_ORDER.length - 1) {
            sectors[sector.id].type = TYPE_ORDER[index + 1];
            return true;
          }
        }
        return false;
      });
  }
  add('Box VIP', 'vip', (sectors) => {
    let changed = false;
    for (const sector of SECTORS) {
      if (['double', 'triple'].includes(sectors[sector.id].type)
        && !sectors[sector.id].services.includes('vip')) {
        sectors[sector.id].services.push('vip'); changed = true;
      }
    }
    return changed;
  });
  for (const service of ['bar', 'shop', 'restaurant']) {
    add(`Servizi: ${service}`, `service-${service}`, (sectors) => {
      let changed = false;
      for (const sector of SECTORS) {
        if (sectors[sector.id].type !== 'none'
          && !sectors[sector.id].services.includes(service)) {
          sectors[sector.id].services.push(service); changed = true;
        }
      }
      return changed;
    });
  }
  for (const facility of FACILITIES) {
    add(`${facility.label} +1`, `facility-${facility.id}`, (sectors, facilities) => {
      if (facilities[facility.id] >= 5) return false;
      facilities[facility.id] += 1;
      return true;
    });
  }
  add('Dirigibile sponsor', 'blimp', (sectors, facilities, extras) => {
    if (extras.blimp) return false;
    extras.blimp = true;
    return true;
  });
  return candidates;
}

// NPV a 10 anni di un candidato: delta incassi casa (presenze
// marginali riempite al 72%), naming indotto, dirigibile,
// servizi/strutture via moltiplicatori, manutenzione extra.
export function constructionCandidateValue(state, team, candidate, base = null) {
  const stadium = ensureStadium(state, team);
  const baseStadium = base
    ? { ...stadium, sectors: base.sectors, facilities: base.facilities, extras: base.extras, project: null }
    : stadium;
  const estimate = estimateProject(baseStadium, candidate.draft.sectors,
    candidate.draft.facilities, candidate.draft.extras);
  if (!estimate.valid || !estimate.changed || estimate.cost <= 0) return null;
  const before = stadiumEffects(state, { ...team, stadium: baseStadium });
  const fakeTeam = {
    ...team,
    stadium: {
      ...stadium, sectors: candidate.draft.sectors,
      facilities: candidate.draft.facilities, extras: candidate.draft.extras,
      project: null,
    },
  };
  const after = stadiumEffects(state, fakeTeam);
  const attendance = expectedAttendance(state, team);
  const perSpectator = team.finance.ticketPrice
    + (4 + team.finance.merchLevel * 2.4) * before.merchMultiplier
    + 7.5 * before.foodMultiplier;
  const deltaAttendance = Math.min(
    Math.max(0, estimate.capacityDelta) * 0.72,
    Math.max(0, after.capacity - attendance),
  );
  let deltaAnnual = deltaAttendance * perSpectator / 1e6 * 8.5;
  // Domanda indotta da atmosfera/comfort: presenze extra anche
  // sui posti esistenti.
  deltaAnnual += attendance * Math.max(0,
    after.demandFactor / Math.max(0.01, before.demandFactor) - 1)
    * perSpectator / 1e6 * 8.5;
  deltaAnnual += attendance * 8.5 / 1e6 * (
    (4 + team.finance.merchLevel * 2.4) * (after.merchMultiplier - before.merchMultiplier)
    + 7.5 * (after.foodMultiplier - before.foodMultiplier));
  // Naming indotto dalla capienza maggiore + dirigibile dedicato.
  deltaAnnual += Math.max(0, estimate.capacityDelta) / 10000 * 0.55;
  if (candidate.draft.extras.blimp && !baseStadium.extras.blimp) {
    deltaAnnual += BLIMP.annualSponsor;
  }
  // Settori: valore dichiarato di atmosfera, vantaggio casa e
  // prestigio oltre ai biglietti marginali (2027-01-02: senza,
  // il NPV dei settori restava sempre negativo e le CPU non
  // coprivano mai una tribuna in dieci anni).
  if (estimate.capacityDelta > 0) {
    deltaAnnual += Math.max(0, after.atmosphere - before.atmosphere) * 0.12
      + Math.max(0, after.homeAdvantage - before.homeAdvantage) * 1.5;
  }
  // Strutture: valore dichiarato prudente (crescita/recuperi per
  // allenamento/medico, atmosfera/domanda/vantaggio casa per
  // comfort/parcheggi/maxischermo) così non vengono sempre
  // saltate dal planner a favore dei soli posti (2026-12-29:
  // comfort/parcheggi/maxischermo a livello 1 per tutte le CPU).
  for (const id of ['training', 'medical']) {
    const delta = candidate.draft.facilities[id] - baseStadium.facilities[id];
    if (delta > 0) deltaAnnual += delta * 0.9;
  }
  for (const id of ['comfort', 'parking', 'screen']) {
    const delta = candidate.draft.facilities[id] - baseStadium.facilities[id];
    if (delta > 0) deltaAnnual += delta * 0.7;
  }
  // Servizi nuovi per settore: valore dichiarato oltre ai
  // moltiplicatori, altrimenti il NPV resta negativo a presenze
  // basse e i servizi non vengono mai costruiti.
  for (const sector of SECTORS) {
    const beforeServices = baseStadium.sectors[sector.id].services.length;
    const afterServices = candidate.draft.sectors[sector.id].services.length;
    if (afterServices > beforeServices) {
      deltaAnnual += (afterServices - beforeServices) * 0.15;
    }
  }
  deltaAnnual -= (after.weeklyMaintenance - before.weeklyMaintenance) * 23;
  deltaAnnual = roundMoney(deltaAnnual * incomeMultiplier(state));
  const npv = roundMoney(-estimate.cost + deltaAnnual * 7.5);
  return { ...candidate, estimate, deltaAnnual, npv };
}

function planCpuCommercial(state, team, actions) {
  const profile = cpuPlannerProfile(team);
  const cash = team.finance.cash;
  const projected = projectedOperatingBalance(state, team);
  const tight = cash < 0 || projected < -10;
  // Naming: firma se assente/scaduto. Cassa stretta = variante
  // sicura; vincenti/ricche = aggressiva; altrimenti standard.
  ensureStadium(state, team);
  if (!team.stadium.naming.offerId) {
    const variant = tight ? 'safe'
      : (expectedWins(state, team) >= 10 || cash > profile.reserve + 60)
        ? 'aggressive' : 'standard';
    const offers = namingOffers(state, team)
      .filter((offer) => offer.variant === variant && offer.eligible)
      .sort((a, b) => b.annual - a.annual);
    if (offers[0] && chooseNaming(state, team, offers[0].offerId, { variant })) {
      actions.push({ teamId: team.id, type: 'naming', name: offers[0].name, annual: offers[0].annual, variant });
    }
  }
  // Sponsor: firma se assente/scaduto, miglior valore atteso
  // (cassa stretta: base annua massima sicura).
  if (!team.finance.sponsor?.id) {
    const offers = sponsorOffers(state, team).sort((a, b) => tight
      ? b.annual - a.annual : b.expectedValue - a.expectedValue);
    if (offers[0] && chooseSponsor(state, team, offers[0].id)) {
      actions.push({ teamId: team.id, type: 'sponsor', name: offers[0].name, annual: offers[0].annual });
    }
  }
  const price = optimalTicketPrice(state, team);
  if (price !== team.finance.ticketPrice) {
    setTicketPrice(state, team, price);
    actions.push({ teamId: team.id, type: 'ticket-price', price });
  }
  const merch = optimalMerchLevel(state, team);
  if (merch !== team.finance.merchLevel) {
    setMerchLevel(state, team, merch);
    actions.push({ teamId: team.id, type: 'merch-level', level: merch });
  }
}

// Preferenze stadio per personalità (2027-01-02): prima la
// personalità cambiava solo riserva/tetto e tutte le CPU
// costruivano la stessa sequenza. Pesi dichiarati sul punteggio,
// più una variazione deterministica per squadra/stagione/tipo di
// lavoro: gli stadi divergono, le regole restano uguali per tutti.
const STADIUM_PERSONALITY_WEIGHTS = {
  spendacciona: { sector: 8, 'sector-sides-all': 18, 'sector-corners-all': 12, service: 8, vip: 7, blimp: 6, facility: 1 },
  aggressiva: { sector: 7, 'sector-sides-all': 15, 'sector-corners-all': 10, service: 7, vip: 5, blimp: 4, facility: 2 },
  verticale: { sector: 3, 'sector-sides-all': 8, service: 6, vip: 4, blimp: 3, facility: 3, 'facility-screen': 7, 'facility-comfort': 4 },
  passaggio: { sector: 3, 'sector-sides-all': 8, service: 6, vip: 4, blimp: 3, facility: 3, 'facility-screen': 7, 'facility-comfort': 4 },
  fisica: { sector: 2, service: 2, vip: 2, blimp: 2, facility: 5, 'facility-training': 8, 'facility-medical': 6 },
  corsa: { sector: 2, service: 2, vip: 2, blimp: 2, facility: 5, 'facility-training': 8, 'facility-parking': 4 },
  difensiva: { sector: 3, service: 2, vip: 3, blimp: 2, facility: 5, 'facility-medical': 6, 'facility-comfort': 4 },
  ricostruzione: { sector: 1, service: 3, vip: 1, blimp: 3, facility: 6 },
  equilibrata: { sector: 4, 'sector-sides-all': 10, service: 5, vip: 4, blimp: 3, facility: 3 },
};
// Quota del budget annuo che le personalità orientate ai settori
// riservano all'espansione quando il riempimento la consente.
const STADIUM_SECTOR_SHARE = {
  spendacciona: 0.55, aggressiva: 0.5, verticale: 0.35, passaggio: 0.35,
  fisica: 0.25, corsa: 0.25, difensiva: 0.3, ricostruzione: 0.15, equilibrata: 0.4,
};
function stadiumKindCategory(kind) {
  if (kind.startsWith('sector-')) return 'sector';
  if (kind.startsWith('service-')) return 'service';
  if (kind.startsWith('facility-')) return 'facility';
  return kind;
}
function stadiumPreferenceJitter(state, team, kind) {
  const text = `${state.seed}-${team.id}-${state.season}-${kind}`;
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (hash % 41) / 10 - 2; // -2..+2 deterministico
}

function planCpuConstruction(state, team, actions) {
  const profile = cpuPlannerProfile(team);
  const cash = team.finance.cash;
  const stadium = ensureStadium(state, team);
  if (stadium.project || cash < 0) return;
  const projected = projectedOperatingBalance(state, team);
  if (projected < -10) return;
  const investible = cash - profile.reserve + Math.max(0, projected) * 0.5;
  if (investible <= 0) return;
  const capacity = stadiumCapacity(stadium);
  const occupancy = capacity ? expectedAttendance(state, team) / capacity : 0;
  // Strutture e servizi prima dei nuovi anelli (2026-12-29: CPU
  // con stadi da 88.500 riempiti al 56% e strutture a livello 1).
  // Sotto il 65% di riempimento niente espansione (78% sopra
  // 98.000 posti), nessun bypass per cassa ricca: i posti che
  // non si riempiono non si comprano.
  const facilitiesBehind = FACILITIES.some(
    (facility) => (stadium.facilities[facility.id] ?? 1) < 3);
  const occupancyGate = capacity > 98000 ? 0.78 : 0.65;
  const creditLimit = constructionCreditLimit(state, team);
  // Progetto composto annuale (2027-01-02): più lavori in un unico
  // cantiere fino al tetto annuo per personalità (35-70 M€),
  // ricalcolando candidati e valori sulla bozza aggiornata. Prima
  // un solo micro-cantiere/anno (anche da 3 M€) con bonus +12 alle
  // strutture: in 4 stagioni ogni CPU aveva solo angoli scoperti,
  // dirigibile e parcheggi +1, zero settori coperti/servizi.
  // Il tetto annuo non ha più il bypass da cassa ricca (+75): con
  // casse sopra 160 M€ un composto non calibrato costruiva troppo
  // in un anno. Restano riserva, investibile e credito cantieri.
  const budget = Math.min(profile.annualCap, investible + creditLimit);
  if (budget <= 0) return;
  const weights = STADIUM_PERSONALITY_WEIGHTS[team.personality]
    ?? { sector: 3, service: 3, vip: 3, blimp: 3, facility: 3 };
  const sectorShare = STADIUM_SECTOR_SHARE[team.personality] ?? 0.3;
  const prestigeSurplus = cash - profile.reserve > 40;
  let draft = {
    sectors: cloneSectors(stadium.sectors),
    facilities: { ...stadium.facilities },
    extras: { ...stadium.extras },
  };
  const chosenItems = [];
  const kindCounts = new Map();
  let spent = 0;
  let sectorSpent = 0;
  let totalNpv = 0;
  for (let step = 0; step < 7; step++) {
    const remaining = budget - spent;
    if (remaining <= 0.5) break;
    const valued = constructionCandidates(state, team, draft)
      .map((candidate) => constructionCandidateValue(state, team, candidate, draft))
      .filter(Boolean)
      .filter((item) => item.estimate.cost <= remaining)
      .filter((item) => cash - (spent + item.estimate.cost) >= -creditLimit)
      .filter((item) => item.estimate.capacityDelta <= 0 || occupancy >= occupancyGate)
      // Al massimo +2 livelli per struttura e 2 upgrade singoli
      // di settore nello stesso cantiere composto.
      .filter((item) => (kindCounts.get(item.kind) ?? 0)
        < (item.kind.startsWith('facility-') ? 2
          : item.kind.endsWith('-one') ? 2 : 1))
      .filter((item) => item.npv > 0
        // Budget prestigio dichiarato: squadre con cassa ben sopra
        // la riserva possono costruire anche a NPV negativo
        // contenuto (atmosfera/prestigio, come l'utente che
        // costruisce col surplus), entro il tetto annuo.
        || (prestigeSurplus
          && item.npv > -item.estimate.cost * 0.85))
      .map((item) => {
        const category = stadiumKindCategory(item.kind);
        let score = item.npv
          + (weights[item.kind] ?? weights[category] ?? 0)
          + stadiumPreferenceJitter(state, team, item.kind)
          // Bonus strutture ridotto (era +12 e bloccava i settori
          // per un decennio): con il composto le strutture entrano
          // comunque nello stesso cantiere dei settori.
          + (facilitiesBehind && item.estimate.capacityDelta <= 0 ? 3 : 0);
        // Quota settori riservata: finché la spesa in espansione è
        // sotto la quota di personalità, i settori hanno la
        // precedenza sul riempimento con micro-lavori.
        if (category === 'sector' && occupancy >= occupancyGate
          && sectorSpent < budget * sectorShare) score += 18;
        return { ...item, score };
      })
      .sort((a, b) => b.score - a.score);
    const chosen = valued[0];
    if (!chosen) break;
    chosenItems.push(chosen);
    kindCounts.set(chosen.kind, (kindCounts.get(chosen.kind) ?? 0) + 1);
    spent = roundMoney(spent + chosen.estimate.cost);
    if (stadiumKindCategory(chosen.kind) === 'sector') {
      sectorSpent = roundMoney(sectorSpent + chosen.estimate.cost);
    }
    totalNpv = roundMoney(totalNpv + chosen.npv);
    draft = {
      sectors: chosen.draft.sectors,
      facilities: chosen.draft.facilities,
      extras: chosen.draft.extras,
    };
  }
  if (!chosenItems.length) return;
  const labels = chosenItems.map((item) => item.label);
  const label = labels.length <= 3
    ? labels.join(' + ')
    : `${labels.slice(0, 2).join(' + ')} + altri ${labels.length - 2} lavori`;
  const result = startStadiumProject(state, team, { ...draft, label });
  if (result.ok) {
    actions.push({
      teamId: team.id, type: 'construction', label,
      items: labels,
      cost: result.cost, npv: totalNpv, occupancy: roundMoney(occupancy),
    });
  }
}

// Planner annuale CPU completo. Idempotente per stagione/fase;
// l'utente non viene mai toccato. Ritorna le azioni compiute.
export function planCpuInvestments(state) {
  if (!state || !Array.isArray(state.teams) || state.liveMatch) return [];
  const phase = state.phase;
  if (!['season-end', 'offseason-draft', 'offseason-free-agency', 'preseason']
    .includes(phase)) return [];
  if (state._cpuPlannerRunning) return [];
  const season = seasonOfFin(state);
  state.cpuPlanner ??= {};
  const planner = state.cpuPlanner;
  const doCommercial = planner.commercialSeason !== season;
  const doStaffVacancy = phase !== 'season-end'
    && planner.staffVacancySeason !== season;
  const doConstruction = phase === 'preseason'
    && planner.constructionSeason !== season;
  if (!doCommercial && !doStaffVacancy && !doConstruction) return [];
  state._cpuPlannerRunning = true;
  const actions = [];
  try {
    if (doStaffVacancy || doConstruction) {
      ensureManagement(state);
      processStaffOffseason(state);
    }
    for (const team of state.teams) {
      if (team.isUser || team.id === state.userTeamId) continue;
      ensureTeamFinances(state, team);
      ensureStadium(state, team);
      const profile = cpuPlannerProfile(team);
      if (doCommercial) planCpuCommercial(state, team, actions);
      if (doStaffVacancy) {
        actions.push(...planCpuStaff(state, team,
          { reserve: profile.reserve, mode: 'vacancy' }));
      }
      if (doConstruction) {
        actions.push(...planCpuStaff(state, team,
          { reserve: profile.reserve, mode: 'upgrade' }));
        planCpuConstruction(state, team, actions);
      }
    }
    if (doCommercial) planner.commercialSeason = season;
    if (doStaffVacancy) planner.staffVacancySeason = season;
    if (doConstruction) planner.constructionSeason = season;
    planner.log = [...(planner.log ?? []),
      ...actions.map((action) => ({ season, phase, ...action }))].slice(-120);
  } finally {
    delete state._cpuPlannerRunning;
  }
  return actions;
}

export function resetSeasonFinances(state) {
  ensureFinances(state);
  for (const team of state.teams) {
    team.finance.seasonIncome = 0;
    team.finance.seasonExpenses = 0;
    team.finance.attendance = 0;
    team.finance.homeGames = 0;
  }
  if (state.financeState) delete state.financeState.lastWeeklyKey;
}
