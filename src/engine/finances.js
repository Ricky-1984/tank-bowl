// Finanze (fase 4): budget libero, niente salary cap rigido.
// Il freno è la cassa: entrate da biglietti, merchandising, sponsor,
// diritti TV, premi e servizi stadio; uscite stipendi giocatori e
// staff, manutenzione e interessi se si va in rosso.
import { createRandom } from '../utils/random.js';
import { ensureStadium, stadiumEffects } from './stadium.js';

export const SPONSOR_OFFERS = [
  { id: 'locale', name: 'Banca Locale', annual: 26, winBonus: 0.25, playoffBonus: 4, description: 'Sicuro e senza pretese: base solida, bonus piccoli.' },
  { id: 'sportivo', name: 'Sport&Co', annual: 33, winBonus: 0.7, playoffBonus: 8, description: 'Paga bene se vinci: bonus vittoria e playoff generosi.' },
  { id: 'tecnologico', name: 'NovaTech', annual: 40, winBonus: 0.15, playoffBonus: 2, description: 'La base più alta, quasi nessun bonus: soldi certi subito.' },
  { id: 'bevande', name: 'Fizz Drinks', annual: 29, winBonus: 0.45, playoffBonus: 12, description: 'Premio playoff enorme: scommetti sulla post-season.' },
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const roundMoney = (value) => Math.round(value * 100) / 100;

export function formatMoney(value) {
  const amount = Number(value) || 0;
  const sign = amount < 0 ? '−' : '';
  return `${sign}${Math.abs(amount).toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M€`;
}

// Stipendio annuo in milioni: overall, età, ruolo (QB premium) e
// potenziale. Scala pensata per una lega da 10 squadre: monte
// stipendi tipico 90–130 M€, entrate annue comparabili.
export function salaryFor(player) {
  const roleFactor = { QB: 2.4, WR: 1.25, DL: 1.2, CB: 1.18, S: 1.02, OL: 1.05, LB: 1.0, RB: 0.9, TE: 0.85, K: 0.35, P: 0.3, LS: 0.22 }[player.role] ?? 1;
  const base = Math.pow(Math.max(0, player.overall - 52), 1.72) / 118;
  const potentialBonus = Math.max(0, (player.potential ?? player.overall) - player.overall) * 0.03;
  const ageFactor = player.age <= 26 ? 1.05 : player.age >= 33 ? 0.78 : 1;
  return roundMoney(clamp((0.35 + base + potentialBonus) * roleFactor * ageFactor, 0.3, 32));
}

export function rookieSalary(round, pickInRound = 5) {
  const base = [3.2, 1.9, 1.25, 0.9, 0.7][clamp(round, 1, 5) - 1] ?? 0.7;
  return roundMoney(base * (1.12 - pickInRound * 0.025));
}

export function ensureContract(player, random = null) {
  player.contract ??= {};
  if (!Number.isFinite(player.contract.salary)) player.contract.salary = salaryFor(player);
  if (!Number.isInteger(player.contract.yearsLeft) || player.contract.yearsLeft < 1) {
    player.contract.yearsLeft = random ? random.int(1, 4) : 2;
  }
  player.contract.type ??= player.age <= 23 ? 'rookie' : 'veteran';
  return player.contract;
}

export function staffSalary(member, roleId) {
  const roleBase = { headCoach: 2.6, offensiveCoordinator: 1.5, defensiveCoordinator: 1.5, scout: 0.8, doctor: 0.9 }[roleId] ?? 1;
  return roundMoney(roleBase * (0.45 + (member?.level ?? 3) * 0.34));
}

export function payroll(team) {
  // Rosa + practice squad: anche i contratti practice si pagano.
  return roundMoney([...(team.roster ?? []), ...(team.practiceSquad ?? [])]
    .reduce((sum, player) => sum + (ensureContract(player).salary || 0), 0));
}

export function staffPayroll(team) {
  return roundMoney(Object.entries(team.staff ?? {})
    .reduce((sum, [roleId, member]) => sum + staffSalary(member, roleId), 0));
}

function defaultSponsor(team, seed) {
  const random = createRandom(`${seed}-sponsor-${team.id}`);
  return { ...random.pick(SPONSOR_OFFERS) };
}

export function ensureTeamFinances(state, team) {
  const random = createRandom(`${state.seed ?? 'tank-bowl'}-finanze-${team.id}`);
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
  for (const player of team.roster ?? []) ensureContract(player, random);
  for (const player of team.practiceSquad ?? []) ensureContract(player, random);
  return finance;
}

export function ensureFinances(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  for (const team of state.teams) { ensureTeamFinances(state, team); ensureStadium(state, team); }
  return state;
}

export function addLedger(state, team, label, amount, kind = 'varie') {
  ensureTeamFinances(state, team);
  const value = roundMoney(amount);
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
  const played = (team.wins ?? 0) + (team.losses ?? 0);
  const winPct = played ? team.wins / played : 0.5;
  const priceFactor = clamp(1.28 - team.finance.ticketPrice / 95, 0.42, 1.08);
  const formFactor = 0.82 + winPct * 0.34;
  const effects = stadiumEffects(state, team);
  const capacity = effects.capacity;
  return Math.round(clamp(capacity * priceFactor * formFactor * effects.demandFactor * (playoff ? 1.12 : 1) * (primeTime ? 1.16 : 1), Math.min(9000, capacity), capacity));
}

export function applyMatchFinances(state, fixture) {
  if (!fixture?.played || fixture.financeApplied) return null;
  fixture.financeApplied = true;
  const home = state.teams.find((team) => team.id === fixture.homeId);
  const away = state.teams.find((team) => team.id === fixture.awayId);
  if (!home) return null;
  ensureFinances(state);
  const playoff = fixture.stage !== 'regular';
  const attendance = expectedAttendance(state, home, { playoff, primeTime: Boolean(fixture.primeTime) });
  const tickets = attendance * home.finance.ticketPrice / 1e6;
  const effects = stadiumEffects(state, home);
  const merch = attendance * (4 + home.finance.merchLevel * 2.4) * effects.merchMultiplier / 1e6;
  const food = attendance * 7.5 * effects.foodMultiplier / 1e6;
  const matchCosts = playoff ? 1.5 : 1.1;
  home.finance.attendance += attendance;
  home.finance.homeGames += 1;
  addLedger(state, home, `Biglietti (${attendance.toLocaleString('it-IT')} spettatori)`, tickets, 'biglietti');
  addLedger(state, home, 'Merchandising partita', merch, 'merch');
  addLedger(state, home, 'Ristoranti e bar stadio', food, 'servizi');
  addLedger(state, home, 'Costi organizzazione partita', -matchCosts, 'stadio');
  // Prima TV (livello 2): bonus televisivo a entrambe, domanda
  // biglietti già maggiorata in expectedAttendance.
  if (fixture.primeTime) {
    addLedger(state, home, 'Bonus prima TV', 1.2, 'tv');
    if (away) addLedger(state, away, 'Bonus prima TV', 1.2, 'tv');
  }
  // Bonus vittoria sponsor per chi ha vinto.
  const winner = fixture.winnerId === home.id ? home : away;
  if (winner) {
    const bonus = (winner.finance.sponsor.winBonus ?? 0) * (fixture.primeTime ? 1.5 : 1);
    if (bonus) addLedger(state, winner, `Bonus vittoria ${winner.finance.sponsor.name}`, bonus, 'sponsor');
  }
  return { attendance, tickets: roundMoney(tickets), merch: roundMoney(merch), food: roundMoney(food) };
}

// Settimana finanziaria a turno completato: rata TV+sponsor,
// stipendi giocatori/staff, manutenzione, interessi sul rosso.
// Idempotente per chiave turno.
export function applyWeeklyFinances(state, key) {
  ensureFinances(state);
  state.financeState ??= {};
  if (state.financeState.lastWeeklyKey === key) return null;
  state.financeState.lastWeeklyKey = key;
  const weeks = 22; // 18 giornate + Wild Card, semifinali, riposo finale, finale
  const report = {};
  for (const team of state.teams) {
    // Diritti TV ritoccati dopo le masse lunghe: a 68 metà lega
    // in rosso entro la 6ª stagione, a 76 cassa mediana quasi a
    // zero dopo 8 (40 carriere x 8). 84 tiene il freno cassa
    // senza strangolare le carriere lunghe.
    const tv = 84 / weeks;
    const sponsor = (team.finance.sponsor.annual ?? 20) / weeks;
    const salaries = payroll(team) / weeks;
    const staff = staffPayroll(team) / weeks;
    const effects = stadiumEffects(state, team);
    const maintenance = effects.weeklyMaintenance;
    const naming = effects.namingWeekly;
    const construction = effects.constructionWeekly;
    const interest = team.finance.cash < 0 ? Math.abs(team.finance.cash) * 0.004 : 0;
    addLedger(state, team, 'Diritti TV (rata settimanale)', tv, 'tv');
    addLedger(state, team, `Sponsor ${team.finance.sponsor.name} (rata)`, sponsor, 'sponsor');
    addLedger(state, team, 'Stipendi giocatori (rata)', -salaries, 'stipendi');
    addLedger(state, team, 'Stipendi staff (rata)', -staff, 'staff');
    addLedger(state, team, 'Manutenzione stadio e strutture', -maintenance, 'stadio');
    if (naming) addLedger(state, team, 'Naming rights stadio (rata)', naming, 'stadio');
    if (construction) addLedger(state, team, 'Lavori stadio (rata cantiere)', -construction, 'stadio');
    if (interest) addLedger(state, team, 'Interessi sul rosso', -interest, 'interessi');
    report[team.id] = {
      income: roundMoney(tv + sponsor + naming),
      expenses: roundMoney(salaries + staff + maintenance + construction + interest),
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
    const prize = Math.max(2, 16 - index * 1.6);
    addLedger(state, team, `Premio piazzamento ${index + 1}°`, prize, 'premi');
    if (index < 6) {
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
  const salaries = payroll(team);
  const staff = staffPayroll(team);
  const effects = stadiumEffects(state, team);
  const weeklyIncome = roundMoney((84 + (team.finance.sponsor.annual ?? 29)) / 22 + effects.namingWeekly);
  const weeklyExpenses = roundMoney((salaries + staff) / 22 + effects.weeklyMaintenance + effects.constructionWeekly);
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
  };
}

export function setTicketPrice(state, team, price) {
  ensureTeamFinances(state, team);
  team.finance.ticketPrice = clamp(Math.round(Number(price) || 55), 20, 120);
  return team.finance.ticketPrice;
}

export function setMerchLevel(state, team, level) {
  ensureTeamFinances(state, team);
  team.finance.merchLevel = clamp(Math.round(Number(level) || 2), 1, 3);
  return team.finance.merchLevel;
}

export function chooseSponsor(state, team, sponsorId) {
  ensureTeamFinances(state, team);
  const offer = SPONSOR_OFFERS.find((item) => item.id === sponsorId);
  if (!offer || team.finance.sponsor.id === sponsorId) return false;
  // Cambio sponsor solo in offseason/preseason: niente giri a stagione
  // in corso per incassare due volte le rate.
  if (!['offseason-draft', 'offseason-free-agency', 'preseason', 'season-end'].includes(state.phase)) return false;
  team.finance.sponsor = { ...offer };
  addLedger(state, team, `Firma sponsor ${offer.name} (anticipo)`, offer.annual * 0.15, 'sponsor');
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
