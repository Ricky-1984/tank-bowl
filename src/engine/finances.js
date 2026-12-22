// Finanze: salary cap obbligatorio di 132,5 M€ per ogni carriera,
// senza scelta a inizio carriera. Gli introiti generici crescono
// del 4,2% ogni 3 stagioni e il tetto sale del 4% ogni 3 stagioni
// (parametri decisi da Riccardo il 2026-12-22 dopo simulazioni
// appaiate: prima cap 130 M€, introiti +5% e cap +4%).
// Il freno resta anche la cassa: entrate da biglietti,
// merchandising, sponsor, diritti TV, premi e servizi stadio;
// uscite stipendi giocatori e staff, manutenzione e interessi se
// si va in rosso.
import { createRandom } from '../utils/random.js';
import { ensureStadium, stadiumEffects } from './stadium.js';
import {
  ALTERNATE_LAUNCH_COST, alternateLaunchMultiplier, bestSellingJersey,
  ensureTeamIdentity,
} from './team-identity.js';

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
export const INCOME_GROWTH_STEP = 1.042;
export const SALARY_CAP_GROWTH_STEP = 1.04;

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
  return economy;
}

export function economyStep(state, season = state?.season) {
  const baseSeason = Number.isInteger(state?.economy?.baseSeason)
    ? state.economy.baseSeason
    : (Number.isInteger(season) ? season : 2026);
  const currentSeason = Number.isInteger(season) ? season : baseSeason;
  return Math.max(0, Math.floor((currentSeason - baseSeason) / 3));
}

export function incomeMultiplier(state, season = state?.season) {
  ensureEconomy(state);
  return Math.pow(INCOME_GROWTH_STEP, economyStep(state, season));
}

export function salaryCapForSeason(state, season = state?.season) {
  ensureEconomy(state);
  return roundMoney(SALARY_CAP_BASE * Math.pow(SALARY_CAP_GROWTH_STEP, economyStep(state, season)));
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
  const proration = Number.isInteger(season)
    ? (contract.bonusProration ?? [])
      .filter((entry) => entry.season === season)
      .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0)
    : 0;
  const cashSalary = Number.isInteger(season)
    && Number.isInteger(contract.restructuredSeason)
    && season > contract.restructuredSeason
    ? (contract.baseSalary || contract.salary || 0)
    : (contract.salary || 0);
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
        || a.playerName.localeCompare(b.playerName, 'it-IT'));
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
  if (incomingSalary !== null && incomingSalary <= SALARY_CAP_MINIMUM_EXCEPTION) {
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
  return `${sign}${Math.abs(amount).toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M€`;
}

// Variazioni con segno esplicito (+/−): per le previsioni cap un
// guadagno e una perdita devono distinguersi a colpo d'occhio.
export function formatSignedMoney(value) {
  const amount = Number(value) || 0;
  return amount > 0 ? `+${formatMoney(amount)}` : formatMoney(amount);
}

// Stipendio annuo in milioni: overall, età, ruolo (QB premium) e
// potenziale. Scala pensata per la lega a 32 squadre: monte
// stipendi tipico 90–130 M€, entrate annue comparabili.
export function salaryFor(player) {
  const roleFactor = { QB: 2.4, WR: 1.25, DL: 1.2, CB: 1.18, S: 1.02, OL: 1.05, LB: 1.0, RB: 0.9, TE: 0.85, K: 0.35, P: 0.3, LS: 0.22 }[player.role] ?? 1;
  const base = Math.pow(Math.max(0, player.overall - 52), 1.72) / 118;
  const potentialBonus = Math.max(0, (player.potential ?? player.overall) - player.overall) * 0.03;
  const ageFactor = player.age <= 26 ? 1.05 : player.age >= 33 ? 0.78 : 1;
  return roundMoney(clamp((0.35 + base + potentialBonus) * roleFactor * ageFactor, 0.3, 32));
}

export function rookieSalary(round, pickInRound = 16) {
  const base = [3.4, 2.0, 1.3, 0.95, 0.75, 0.6, 0.5][clamp(round, 1, 7) - 1] ?? 0.5;
  const position = clamp(Math.round(pickInRound) || 16, 1, 32);
  return roundMoney(base * (1.18 - ((position - 1) / 31) * 0.36));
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
    player.contract.guaranteedPct = player.contract.type === 'rookie' ? 0.65
      : player.contract.type === 'practice' ? 0 : 0.4;
  }
  player.contract.guaranteedPct = clamp(player.contract.guaranteedPct, 0, 1);
  if (!Array.isArray(player.contract.bonusProration)) player.contract.bonusProration = [];
  player.contract.bonusProration = player.contract.bonusProration
    .filter((entry) => Number.isInteger(entry?.season) && Number.isFinite(entry?.amount) && entry.amount > 0)
    .map((entry) => ({ season: entry.season, amount: roundMoney(entry.amount) }));
  if (!Number.isFinite(player.contract.baseSalary)) {
    player.contract.baseSalary = player.contract.salary;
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
  const base = Math.max(0,
    (contract.baseSalary || 0) * Math.max(0, contract.yearsLeft || 0) - converted);
  return roundMoney(base * (contract.guaranteedPct || 0));
}

export function staffSalary(member, roleId) {
  const roleBase = { headCoach: 2.6, offensiveCoordinator: 1.5, defensiveCoordinator: 1.5, scout: 0.8, doctor: 0.9 }[roleId] ?? 1;
  return roundMoney(roleBase * (0.45 + (member?.level ?? 3) * 0.34));
}

export function payroll(team, season = null) {
  // Rosa + practice squad + salario trattenuto per giocatori
  // ceduti: tutto cash a rate settimanali.
  const rosterCash = [...(team.roster ?? []), ...(team.practiceSquad ?? [])]
    .reduce((sum, player) => sum + (ensureContract(player).salary || 0), 0);
  return roundMoney(rosterCash + (Number.isInteger(season)
    ? retainedCashForSeason(team, season) : 0));
}

export function staffPayroll(team) {
  return roundMoney(Object.entries(team.staff ?? {})
    .reduce((sum, [roleId, member]) => sum + staffSalary(member, roleId), 0));
}

function defaultSponsor(team, seed) {
  const random = createRandom(`${seed}-sponsor-${team.id}`);
  return { ...random.pick(SPONSOR_OFFERS) };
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
  finance.sponsor = finance.sponsor?.id ? finance.sponsor : { ...defaultSponsor(team, state.seed ?? 'tank-bowl'), ...(finance.sponsor ?? {}) };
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

// Patch campione: la squadra che ha vinto il titolo nella stagione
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
  return state;
}

const GENERIC_REVENUE_KINDS = new Set(['biglietti', 'merch', 'servizi', 'tv', 'sponsor', 'premi']);

export function addLedger(state, team, label, amount, kind = 'varie') {
  ensureTeamFinances(state, team);
  ensureEconomy(state);
  // Aumento generico degli introiti: +4,2% ogni 3 stagioni su tutte
  // le entrate di lega/stadio. I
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
    `${prefix}Biglietti (${attendance.toLocaleString('it-IT')} spettatori)`,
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
    // Diritti TV ritoccati dopo le masse lunghe: a 68 metà lega
    // in rosso entro la 6ª stagione, a 76 cassa mediana quasi a
    // zero dopo 8 (40 carriere x 8). 84 tiene il freno cassa
    // senza strangolare le carriere lunghe.
    const tv = 84 / weeks;
    const sponsor = (team.finance.sponsor.annual ?? 20) / weeks;
    const salaries = payroll(team, state.season) / weeks;
    const staff = staffPayroll(team) / weeks;
    const effects = stadiumEffects(state, team);
    const maintenance = effects.weeklyMaintenance;
    const naming = effects.namingWeekly;
    const blimp = effects.blimpWeekly;
    const construction = effects.constructionWeekly;
    const interest = team.finance.cash < 0 ? Math.abs(team.finance.cash) * 0.004 : 0;
    const tvIncome = addLedger(state, team, 'Diritti TV (rata settimanale)', tv, 'tv');
    const sponsorIncome = addLedger(state, team, `Sponsor ${team.finance.sponsor.name} (rata)`, sponsor, 'sponsor');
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
        + constructionExpenses + interestExpenses),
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
  const staff = staffPayroll(team);
  const effects = stadiumEffects(state, team);
  const revenueFactor = incomeMultiplier(state);
  const weeklyIncome = roundMoney(((84 + (team.finance.sponsor.annual ?? 29)) / 23 + effects.namingWeekly + effects.blimpWeekly) * revenueFactor);
  const weeklyExpenses = roundMoney((salaries + staff) / 23 + effects.weeklyMaintenance + effects.constructionWeekly);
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
    sponsor: team.finance.sponsor,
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

export function chooseSponsor(state, team, sponsorId) {
  ensureTeamFinances(state, team);
  const offer = SPONSOR_OFFERS.find((item) => item.id === sponsorId);
  if (state.liveMatch) return false;
  if (!offer || team.finance.sponsor.id === sponsorId) return false;
  // Cambio sponsor solo in offseason/preseason: niente giri a stagione
  // in corso per incassare due volte le rate.
  if (!['offseason-draft', 'offseason-free-agency', 'preseason', 'season-end'].includes(state.phase)) return false;
  team.finance.sponsor = { ...offer };
  // Anticipo una sola volta a stagione: alternare sponsor in
  // offseason non deve diventare una macchina per stampare soldi.
  if (team.finance.sponsorAdvanceSeason !== state.season) {
    team.finance.sponsorAdvanceSeason = state.season;
    addLedger(state, team, `Firma sponsor ${offer.name} (anticipo)`, offer.annual * 0.15, 'sponsor');
  }
  return true;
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
