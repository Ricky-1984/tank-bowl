// Salary cap obbligatorio 132,5 M€ (niente cap libero):
// riequilibrio cap +1,25%/anno, introiti +1,6%/anno, TV base 62,
// prezzi nuovi -15% poi +1%/anno,
// controlli firme/rinnovi/scambi/promozioni, rientro
// preseason, adattamento prezzi e massa breve.
// Esegui: node tests/salary-cap-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCareer, userTeam } from '../src/state/game-state.js';
import {
  addLedger, capPayroll, capSummary, checkSalaryCap, economyIndexFactor,
  economyStep, ensureEconomy, financeSummary, incomeMultiplier,
  extensionTermLimit, salaryCapForSeason, salaryFor, tvBaseAnnual,
} from '../src/engine/finances.js';
import {
  enforceSalaryCap, ensureMarket, evaluateTrade, freeAgentAskingPrice,
  freeAgentCapCheck, freeAgentWithinCap, promotePracticePlayer,
  proposeRenewal, repairOffseasonContracts, rookieContractSalary,
  signFreeAgent,
} from '../src/engine/market.js';
import { beginOffseason, ensureSeason, simulateSeason, startNextSeason } from '../src/engine/season.js';
import { validateNewCareerChoice } from '../src/ui/components/new-career-dialog.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

// Nessuna scelta in maschera: cap obbligatorio, salaryCapMode
// passato dai vecchi chiamanti ignorato/forzato a cap130.
let choice = validateNewCareerChoice({
  teamName: 'Cap Test', logo: '🦁', color: '#112233', accent: '#445566', colorsChosen: true,
});
assert.equal(choice.valid, true);
assert.equal(choice.value.salaryCapMode, 'cap130');
choice = validateNewCareerChoice({
  teamName: 'Cap Test', logo: '🦁', color: '#112233', accent: '#445566',
  colorsChosen: true, salaryCapMode: 'free',
});
assert.equal(choice.valid, true);
assert.equal(choice.value.salaryCapMode, 'cap130');
const capped = createCareer({ seed: 'salary-cap', salaryCapMode: 'cap130' });
assert.equal(capped.economy.salaryCapMode, 'cap130');
assert.equal(salaryCapForSeason(capped), 132.5);
const free = createCareer({ seed: 'salary-free', salaryCapMode: 'free' });
assert.equal(free.economy.salaryCapMode, 'cap130', 'cap libero non esiste più');
assert.equal(salaryCapForSeason(free), 132.5);

// Riequilibrio 2027-01-02, carriera nuova: cap +1,25% ogni anno,
// introiti +1,6% ogni anno, TV base 62 da subito, prezzi nuovi
// -15% poi +1% ogni anno.
assert.equal(economyStep(capped, 2028), 2);
assert.equal(economyStep(capped, 2029), 3);
assert.equal(salaryCapForSeason(capped, 2027), 134.16);
assert.equal(salaryCapForSeason(capped, 2029), 137.53);
assert.equal(salaryCapForSeason(capped, 2032), 142.75);
assert.ok(Math.abs(incomeMultiplier(capped, 2029) - Math.pow(1.016, 3)) < 1e-9);
assert.ok(Math.abs(incomeMultiplier(free, 2032) - Math.pow(1.016, 6)) < 1e-9);
assert.equal(tvBaseAnnual(capped, 2026), 62);
assert.equal(tvBaseAnnual(capped, 2035), 62);
// Estensioni: massimo 6 anni totali inclusi quelli rimasti.
assert.equal(extensionTermLimit({ age: 25, overall: 90, contract: { yearsLeft: 1 } }), 5);
assert.equal(extensionTermLimit({ age: 25, overall: 90, contract: { yearsLeft: 2 } }), 4);
assert.equal(extensionTermLimit({ age: 31, overall: 90, contract: { yearsLeft: 1 } }), 3,
  'tetto età resta vincolante');
assert.ok(Math.abs(economyIndexFactor(capped, 2026) - 0.85) < 1e-9);
assert.ok(Math.abs(economyIndexFactor(capped, 2029) - 0.85 * Math.pow(1.01, 3)) < 1e-9);

// Carriera già avviata (caso Riccardo 2032, regular season): la
// stagione in corso resta ai vecchi livelli, contratti invariati;
// la combinata parte dalla prossima ancorata alla precedente.
{
  const avviata = createCareer({ seed: 'combinata-avviata' });
  avviata.season = 2032;
  avviata.phase = 'regular';
  delete avviata.economy.combinedStartSeason;
  delete avviata.economy.announcedCapSeason;
  delete avviata.economy.balanceStartSeason;
  delete avviata.economy.balanceExistingCareer;
  const contractsBefore = JSON.stringify(avviata.teams[0].roster.map((player) => player.contract));
  ensureEconomy(avviata);
  assert.equal(avviata.economy.combinedStartSeason, 2033);
  assert.equal(avviata.economy.balanceStartSeason, 2033,
    'riequilibrio dalla prossima stagione');
  assert.equal(salaryCapForSeason(avviata, 2032), 143.31, 'cap stagione in corso invariato');
  assert.equal(salaryCapForSeason(avviata, 2033), 145.1, 'cap +1,25% dalla prossima');
  assert.ok(Math.abs(incomeMultiplier(avviata, 2032) - Math.pow(1.042, 2)) < 1e-9);
  assert.ok(Math.abs(incomeMultiplier(avviata, 2033) - Math.pow(1.042, 2)) < 1e-9,
    'introiti fermi nella stagione di adozione');
  assert.ok(Math.abs(incomeMultiplier(avviata, 2034) - Math.pow(1.042, 2) * 1.016) < 1e-9);
  assert.equal(tvBaseAnnual(avviata, 2032), 84);
  assert.equal(tvBaseAnnual(avviata, 2033), 78);
  assert.equal(tvBaseAnnual(avviata, 2034), 72);
  assert.equal(tvBaseAnnual(avviata, 2035), 66);
  assert.equal(tvBaseAnnual(avviata, 2036), 62);
  assert.equal(tvBaseAnnual(avviata, 2040), 62);
  assert.ok(Math.abs(economyIndexFactor(avviata, 2032) - Math.pow(1.04, 2)) < 1e-9);
  assert.ok(Math.abs(economyIndexFactor(avviata, 2033) - Math.pow(1.04, 2) * 0.85) < 1e-9,
    'prezzi nuovi -15% dalla prossima stagione');
  assert.ok(Math.abs(economyIndexFactor(avviata, 2034) - Math.pow(1.04, 2) * 0.85 * 1.01) < 1e-9);
  assert.equal(JSON.stringify(avviata.teams[0].roster.map((player) => player.contract)),
    contractsBefore, 'contratti firmati invariati');
  // Già in offseason: la combinata parte dalla stagione in corso.
  const offseason = createCareer({ seed: 'combinata-offseason' });
  offseason.season = 2033;
  offseason.phase = 'offseason-draft';
  delete offseason.economy.combinedStartSeason;
  delete offseason.economy.balanceStartSeason;
  delete offseason.economy.balanceExistingCareer;
  ensureEconomy(offseason);
  assert.equal(offseason.economy.combinedStartSeason, 2033);
  assert.equal(offseason.economy.balanceStartSeason, 2033,
    'già in offseason: riequilibrio dalla stagione in corso');
  assert.equal(salaryCapForSeason(offseason, 2033), 145.1);
  // In preseason la free agency è chiusa: adozione alla prossima.
  const preseason = createCareer({ seed: 'riequilibrio-preseason' });
  preseason.season = 2033;
  preseason.phase = 'preseason';
  delete preseason.economy.balanceStartSeason;
  delete preseason.economy.balanceExistingCareer;
  ensureEconomy(preseason);
  assert.equal(preseason.economy.balanceStartSeason, 2034);
}

// Riparazione contratti offseason 2033 (decisione Riccardo
// 2026-12-29 sera): draft/firme giocati con la versione precedente
// ai vecchi prezzi vengono riprezzati -15% per tutte le squadre,
// una tantum e senza toccare contratti più vecchi.
{
  const state = createCareer({ seed: 'riparazione-offseason' });
  state.season = 2033;
  state.phase = 'offseason-free-agency';
  delete state.economy.combinedStartSeason;
  delete state.economy.announcedCapSeason;
  delete state.economy.offseasonContractRepairVersion;
  const team = userTeam(state);
  const [rookie, freeAgent, renewal, oldRenewal, oldFreeAgent] = team.roster;
  rookie.contract = {
    salary: 7.64, baseSalary: 7.64, yearsLeft: 4, type: 'rookie',
    guaranteedPct: 0.65, bonusProration: [],
  };
  rookie.draftInfo = { year: 2033, round: 1, overallPick: 4, college: 'Test' };
  freeAgent.contract = {
    salary: 2, baseSalary: 2, yearsLeft: 2, type: 'veteran',
    guaranteedPct: 0.4,
    bonusProration: [{ season: 2033, amount: 0.16 }, { season: 2034, amount: 0.16 }],
  };
  renewal.contract = {
    salary: 2, baseSalary: 2, yearsLeft: 3, type: 'veteran',
    guaranteedPct: 0.5,
    bonusProration: [2033, 2034, 2035].map((season) => ({ season, amount: 0.1 })),
  };
  // Rinnovo firmato la stagione prima: quote su 3 anni, resta
  // 2 anni, la firma del bonus non combacia e non si tocca.
  oldRenewal.contract = {
    salary: 5, baseSalary: 5, yearsLeft: 2, type: 'veteran',
    guaranteedPct: 0.5,
    bonusProration: [{ season: 2033, amount: 0.25 }, { season: 2034, amount: 0.25 }],
  };
  // Firma free agency della scorsa offseason (2 anni, ne resta 1).
  oldFreeAgent.contract = {
    salary: 2, baseSalary: 2, yearsLeft: 1, type: 'veteran',
    guaranteedPct: 0.4, bonusProration: [{ season: 2033, amount: 0.16 }],
  };
  const cashBefore = team.finance.cash;
  ensureMarket(state);
  assert.equal(state.economy.combinedStartSeason, 2033);
  assert.equal(state.economy.combinedAdoptedMidOffseason, 2033);
  assert.equal(rookie.contract.salary, rookieContractSalary(1, 4, 32, state),
    'rookie riprezzato al nuovo indice');
  assert.equal(rookie.contract.salary, 7.46, 'rookie riparato con uplift scarsità graduale');
  assert.equal(freeAgent.contract.salary, 1.7, 'firma free agency -15%');
  assert.deepEqual(freeAgent.contract.bonusProration.map((entry) => entry.amount),
    [0.14, 0.14], 'quote bonus firma scalate');
  assert.equal(renewal.contract.salary, 1.7, 'rinnovo offseason -15%');
  assert.equal(oldRenewal.contract.salary, 5, 'rinnovo vecchio invariato');
  assert.equal(oldFreeAgent.contract.salary, 2, 'firma vecchia invariata');
  assert.ok(team.finance.cash > cashBefore, 'rimborso bonus in cassa');
  assert.ok(state.inbox.some((item) => item.id === 'riparazione-contratti-offseason-2033'),
    'news riparazione in inbox');
  // Una tantum: seconda passata senza doppi sconti.
  assert.equal(repairOffseasonContracts(state), 0);
  ensureMarket(state);
  assert.equal(freeAgent.contract.salary, 1.7, 'niente doppio sconto');
}

// Combinata già registrata da una versione precedente e firme
// miste: si riprezza solo chi è chiaramente ai vecchi prezzi.
{
  const state = createCareer({ seed: 'riparazione-mista' });
  state.season = 2033;
  state.phase = 'offseason-free-agency';
  state.economy.combinedStartSeason = 2033;
  delete state.economy.combinedAdoptedMidOffseason;
  delete state.economy.offseasonContractRepairVersion;
  const team = userTeam(state);
  const [rookie, freshFreeAgent] = team.roster;
  rookie.contract = {
    salary: 7.64, baseSalary: 7.64, yearsLeft: 4, type: 'rookie',
    guaranteedPct: 0.65, bonusProration: [],
  };
  rookie.draftInfo = { year: 2033, round: 1, overallPick: 4, college: 'Test' };
  const asking = freeAgentAskingPrice(freshFreeAgent, state, { years: 2 });
  freshFreeAgent.contract = {
    salary: asking, baseSalary: asking, yearsLeft: 2, type: 'veteran',
    guaranteedPct: 0.4,
    bonusProration: [2033, 2034].map((season) => ({
      season, amount: Math.round(asking * 0.16 / 2 * 100) / 100,
    })),
  };
  ensureMarket(state);
  assert.equal(rookie.contract.salary, 7.46, 'rookie vecchio prezzo riprezzato con uplift graduale');
  assert.equal(freshFreeAgent.contract.salary, asking,
    'firma già ai nuovi prezzi: niente doppio sconto');
}

// Fuori finestra (stagione regolare) nessuna riscrittura.
{
  const state = createCareer({ seed: 'riparazione-fuori-finestra' });
  state.season = 2033;
  state.phase = 'regular';
  state.economy.combinedStartSeason = 2033;
  delete state.economy.offseasonContractRepairVersion;
  const rookie = userTeam(state).roster[0];
  rookie.contract = {
    salary: 7.64, baseSalary: 7.64, yearsLeft: 4, type: 'rookie',
    guaranteedPct: 0.65, bonusProration: [],
  };
  rookie.draftInfo = { year: 2033, round: 1, overallPick: 4, college: 'Test' };
  assert.equal(repairOffseasonContracts(state), 0);
  assert.equal(rookie.contract.salary, 7.64, 'in stagione non si riscrive');
}

// Introiti generici scalati, trasferimenti e spese no.
const incomeState = createCareer({ seed: 'salary-income', salaryCapMode: 'free' });
incomeState.season = 2029;
const incomeTeam = userTeam(incomeState);
incomeTeam.finance.cash = 0;
incomeTeam.finance.seasonIncome = 0;
addLedger(incomeState, incomeTeam, 'Diritti TV', 100, 'tv');
addLedger(incomeState, incomeTeam, 'Indennizzo practice squad X', 100, 'mercato');
addLedger(incomeState, incomeTeam, 'Stipendi', -100, 'stipendi');
assert.equal(incomeTeam.finance.cash, 104.88);

// Stato senza economy (o con vecchia modalità libera): forzato a
// cap130, niente gradini retroattivi.
const legacy = createCareer({ seed: 'salary-legacy' });
legacy.season = 2031;
delete legacy.economy;
ensureSeason(legacy);
assert.equal(legacy.economy.salaryCapMode, 'cap130');
assert.equal(legacy.economy.baseSeason, 2031);
assert.equal(economyStep(legacy), 0);

// Cap sui 53 più cari, practice fuori.
const payrollState = createCareer({ seed: 'salary-payroll', salaryCapMode: 'cap130' });
const payrollTeam = userTeam(payrollState);
payrollTeam.roster.forEach((player, index) => { player.contract = { salary: index < 53 ? 2 : 50, baseSalary: index < 53 ? 2 : 50, yearsLeft: 2, type: 'veteran', bonusProration: [] }; });
payrollTeam.practiceSquad = [{ ...payrollTeam.roster[0], id: 'practice-cap', contract: { salary: 99, yearsLeft: 1, type: 'practice' } }];
assert.equal(capPayroll(payrollTeam), 106);
assert.equal(capSummary(payrollState, payrollTeam).capSpace, 26.5);

// Firma bloccata oltre cap, eccezione contratto minimo.
const signState = createCareer({ seed: 'salary-sign', salaryCapMode: 'cap130' });
signState.phase = 'offseason-free-agency';
const signTeam = userTeam(signState);
signTeam.roster.forEach((player) => { player.contract.salary = 2.5; delete player.contract.salarySchedule; });
const star = { ...signTeam.roster[0], id: 'fa-star-cap', name: 'Stella Cap', overall: 94, potential: 96, age: 26, contract: { salary: 20, yearsLeft: 0, type: 'veteran' } };
const cheap = { ...signTeam.roster[0], id: 'fa-cheap-cap', name: 'Minimo Cap', overall: 55, potential: 56, age: 29, contract: { salary: 0.5, yearsLeft: 0, type: 'veteran' } };
signState.freeAgents = [star, cheap];
assert.equal(signFreeAgent(signState, 'user', star.id, 2).ok, false);
assert.equal(signFreeAgent(signState, 'user', cheap.id, 1).ok, true);

// Badge/filtro Free agency sulla verifica reale, non asking <=
// spazio: rosa 53, monte 130,1 (spazio 2,4), contratto più
// economico 0,62. Asking 2,70 > spazio ma firmabile: il più
// economico esce dai 53 e il bonus firma spalmato aggiunge 0,24
// di cap hit, monte proiettato 132,4, spazio dopo +0,1.
const faCapState = createCareer({ seed: 'fa-cap-reale' });
faCapState.phase = 'offseason-free-agency';
const faCapTeam = userTeam(faCapState);
faCapTeam.roster = faCapTeam.roster.slice(0, 53);
faCapTeam.roster.forEach((player, index) => {
  player.contract.salary = index === 52 ? 0.62 : 2.49; delete player.contract.salarySchedule;
  player.contract.baseSalary = player.contract.salary;
  player.contract.bonusProration = [];
});
faCapTeam.finance.deadMoney = [];
assert.equal(capSummary(faCapState, faCapTeam).capPayroll, 130.1);
assert.equal(capSummary(faCapState, faCapTeam).capSpace, 2.4);
assert.ok(2.7 > capSummary(faCapState, faCapTeam).capSpace, 'asking sopra lo spazio');
assert.equal(freeAgentWithinCap(faCapState, faCapTeam, 2.7), true,
  'asking 2,70 con spazio 2,4 è entro cap reale (regola dei 53)');
assert.equal(freeAgentCapCheck(faCapState, faCapTeam, 2.7).projectedCapPayroll, 132.18);
assert.equal(freeAgentCapCheck(faCapState, faCapTeam, 2.7).projectedCapSpace, 0.32);
// Davvero oltre cap: resta oltre anche col più economico fuori.
assert.equal(freeAgentWithinCap(faCapState, faCapTeam, 9), false,
  'asking 9,0 resta oltre spazio cap');
// Minimo <= 1,2 sempre firmabile, anche a spazio negativo;
// appena sopra il minimo, sopra cap e in peggioramento: no.
faCapTeam.roster.forEach((player, index) => {
  player.contract.salary = index === 52 ? 0.62 : 2.56; delete player.contract.salarySchedule;
  player.contract.baseSalary = player.contract.salary;
});
assert.ok(capSummary(faCapState, faCapTeam).capSpace < 0, 'spazio negativo');
assert.equal(freeAgentWithinCap(faCapState, faCapTeam, 1.2), true,
  'contratto minimo firmabile a spazio negativo');
assert.equal(freeAgentCapCheck(faCapState, faCapTeam, 1.2).minimumException, true);
assert.equal(freeAgentWithinCap(faCapState, faCapTeam, 1.21), false,
  'sopra il minimo e sopra cap in peggioramento: oltre');
// Transizione già sopra cap: firma che non peggiora il monte ok.
faCapTeam.roster.forEach((player) => {
  player.contract.salary = 2.6; delete player.contract.salarySchedule;
  player.contract.baseSalary = 2.6;
});
assert.equal(freeAgentWithinCap(faCapState, faCapTeam, 1.3), true,
  'già sopra cap ma la firma abbassa il monte: entro');
assert.equal(freeAgentCapCheck(faCapState, faCapTeam, 1.3).transition, true);

// Rinnovo bloccato prima di tentativi/morale.
const renewalState = createCareer({ seed: 'salary-renewal', salaryCapMode: 'cap130' });
const renewalTeam = userTeam(renewalState);
renewalTeam.roster.forEach((player) => { player.contract.salary = 2.5; delete player.contract.salarySchedule; player.contract.yearsLeft = 3; });
const expiring = renewalTeam.roster[0];
expiring.contract.yearsLeft = 1;
const moraleBefore = expiring.morale;
const renewal = proposeRenewal(renewalState, 'user', expiring.id, { salary: 20, years: 3 });
assert.equal(renewal.ok, false);
assert.match(renewal.reason, /cap|Estensione oltre/);
assert.equal(expiring.renewalAttempts ?? 0, 0);
assert.equal(expiring.morale, moraleBefore);

// Scambio bloccato se una squadra sfonda il cap.
const tradeState = createCareer({ seed: 'salary-trade', salaryCapMode: 'cap130' });
const tradeUser = userTeam(tradeState);
const tradeCpu = tradeState.teams[1];
tradeUser.roster.forEach((player) => { player.contract.salary = 2.4; delete player.contract.salarySchedule; });
tradeCpu.roster.forEach((player) => { player.contract.salary = 2; delete player.contract.salarySchedule; });
const give = tradeUser.roster[0];
const receive = tradeCpu.roster.find((player) => player.role === give.role);
give.contract.salary = 0.5; delete give.contract.salarySchedule; delete give.contract.salarySchedule;
receive.contract.salary = 12; delete receive.contract.salarySchedule; delete receive.contract.salarySchedule;
const trade = evaluateTrade(tradeState, {
  fromTeamId: 'user', toTeamId: tradeCpu.id,
  givePlayerIds: [give.id], receivePlayerIds: [receive.id],
  givePickIds: [], receivePickIds: [],
});
assert.equal(trade.ok, false);
assert.match(trade.reason, /Salary cap superato/);

// Promozione bloccata, minimo ammesso.
const promotionState = createCareer({ seed: 'salary-promotion', salaryCapMode: 'cap130' });
const promotionTeam = userTeam(promotionState);
promotionTeam.roster = promotionTeam.roster.slice(0, 52);
promotionTeam.roster.forEach((player) => { player.contract.salary = 2.5; delete player.contract.salarySchedule; });
const practiceStar = { ...promotionTeam.roster[0], id: 'practice-star-cap', overall: 94, potential: 96, contract: { salary: 0.35, yearsLeft: 1, type: 'practice' } };
const practiceCheap = { ...promotionTeam.roster[0], id: 'practice-cheap-cap', overall: 55, potential: 56, contract: { salary: 0.35, yearsLeft: 1, type: 'practice' } };
promotionTeam.practiceSquad = [practiceStar, practiceCheap];
assert.equal(promotePracticePlayer(promotionState, 'user', practiceStar.id).ok, false);
assert.equal(promotePracticePlayer(promotionState, 'user', practiceCheap.id).ok, true);

// Rientro forzato a 53 sotto il cap.
const enforceState = createCareer({ seed: 'salary-enforce', salaryCapMode: 'cap130' });
const enforceTeam = userTeam(enforceState);
enforceTeam.roster.forEach((player) => { player.contract.salary = 3; delete player.contract.salarySchedule; });
enforceSalaryCap(enforceState, 'user');
assert.equal(enforceTeam.roster.length, 53);
assert.ok(capPayroll(enforceTeam, null, enforceState.season) <= 132.501, `capPayroll ${capPayroll(enforceTeam, null, enforceState.season)}`);

// Prezzi free agent adattati quando lo spazio cap in lega è poco.
const priceState = createCareer({ seed: 'salary-prices', salaryCapMode: 'cap130' });
for (const team of priceState.teams) team.roster.forEach((player) => { player.contract.salary = 2.55; delete player.contract.salarySchedule; });
const pricedStar = { role: 'QB', overall: 94, potential: 96, age: 27 };
assert.ok(freeAgentAskingPrice(pricedStar, priceState) < salaryFor(pricedStar));

// News cap annuale a inizio offseason, prima del draft.
const newsState = createCareer({ seed: 'salary-news', salaryCapMode: 'cap130' });
newsState.season = 2028;
newsState.phase = 'season-end';
assert.equal(beginOffseason(newsState), true);
assert.equal(newsState.season, 2029);
assert.equal(salaryCapForSeason(newsState), 137.53);
assert.ok(newsState.inbox.some((item) => item.id === 'economia-cap-2029'
  && /Salary cap aggiornato/.test(item.title) && /\+1,25% ogni anno/.test(item.body)
  && /137,5 M€/.test(item.body) && /diritti TV base 62/.test(item.body)));

// UI: spazio cap visibile dove si decide, cap obbligatorio in maschera.
const [dialog, finances, market, home, renewalDialog] = await Promise.all([
  read('../src/ui/components/new-career-dialog.js'),
  read('../src/ui/pages/finances.js'),
  read('../src/ui/pages/market.js'),
  read('../src/ui/pages/home.js'),
  read('../src/ui/components/renewal-dialog.js'),
]);
assert.doesNotMatch(dialog, /data-salary-cap-mode/);
assert.match(dialog, /Salary cap obbligatorio: 132,5 M€/);
assert.match(finances, /Spazio cap/);
assert.match(market, /Spazio cap/);
// Badge e filtro Free agency usano la verifica reale del motore
// (stessa di signFreeAgent), mai il confronto asking <= spazio.
assert.match(market, /freeAgentWithinCap\(state, team, costOf\(player\)\)/,
  'UI free agency: badge/filtro su freeAgentWithinCap');
assert.doesNotMatch(market, /asking <= capSpace|costOf\(player\) <= capSpace/,
  'UI free agency: niente confronto asking <= spazio cap');
const marketEngine = await read('../src/engine/market.js');
assert.match(marketEngine, /const capCheck = freeAgentCapCheck\(state, team, salary, term\)/,
  'signFreeAgent usa lo stesso helper di badge/filtro');
assert.match(home, /spazio cap/);
assert.match(renewalDialog, /stipendio corrente invariato/);
assert.equal(financeSummary(capped, userTeam(capped)).cap, 132.5);
assert.equal(checkSalaryCap(free, userTeam(free), [999]).ok, false, 'anche la ex-cap-libero è sotto cap');

// Massa breve: carriera completa resta a 53 e sotto il cap dopo
// ogni offseason, con 32 squadre.
{
  const state = createCareer({ seed: 'salary-massa-cap130' });
  assert.equal(state.teams.length, 32);
  const userSlot = { ...userTeam(state) };
  for (let season = 0; season < 4; season++) {
    simulateSeason(state);
    assert.equal(state.phase, 'season-end');
    assert.equal(startNextSeason(state), true, `stagione ${season}`);
    assert.ok(state.teams.every((team) => team.roster.length === 53), 'rose 53');
    const cap = salaryCapForSeason(state);
    assert.ok(state.teams.every((team) => capPayroll(team, null, state.season) <= cap + 0.001),
      `cap ${cap}, monte max ${Math.max(...state.teams.map((team) => capPayroll(team, null, state.season)))}`);
    // Slot casuale utente mai rimescolato a nuova stagione.
    assert.equal(userTeam(state).conference, userSlot.conference);
    assert.equal(userTeam(state).division, userSlot.division);
    assert.equal(userTeam(state).slot, userSlot.slot);
  }
}

console.log('salary-cap-test: PASS');
