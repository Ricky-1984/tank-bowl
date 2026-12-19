// Rapporto finanziario settimanale: la voce stadio è separata
// dalle rate TV/sponsor e usa gli importi reali del ledger.
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { beginOffseason, continueSeason, simulateFixture, simulateSeason } from '../src/engine/season.js';
import { applyWeeklyFinances, formatMoney } from '../src/engine/finances.js';

const roundMoney = (value) => Math.round(value * 100) / 100;
const userTeam = (state) => state.teams.find((team) => team.id === state.userTeamId);

// Partita in casa: introiti stadio e costi organizzazione separati,
// poi azzerati per non essere riportati due volte.
{
  const state = createCareer({ seed: 'rapporto-stadio-casa' });
  const fixture = state.schedule.find((item) => item.homeId === state.userTeamId);
  simulateFixture(state, fixture);
  const team = userTeam(state);
  const ledgerIncome = roundMoney(team.finance.ledger
    .filter((entry) => ['biglietti', 'merch', 'servizi'].includes(entry.kind))
    .reduce((sum, entry) => sum + entry.amount, 0));
  const ledgerCosts = roundMoney(Math.abs(team.finance.ledger
    .filter((entry) => entry.kind === 'stadio' && /Costi organizzazione/.test(entry.label))
    .reduce((sum, entry) => sum + entry.amount, 0)));

  const report = applyWeeklyFinances(state, 'test-casa-1')[state.userTeamId];
  assert.equal(report.stadiumHomeGames, 1);
  assert.equal(report.stadiumNeutralGames, 0);
  assert.equal(report.stadiumIncome, ledgerIncome, 'introiti stadio = ledger');
  assert.equal(report.stadiumCosts, ledgerCosts, 'costi organizzazione = ledger');
  assert.equal(report.stadiumNet, roundMoney(ledgerIncome - ledgerCosts));
  assert.ok(report.income > 0 && report.expenses > 0, 'rate settimanali presenti');
  assert.deepEqual(team.finance.pendingStadiumReport, { income: 0, costs: 0, homeGames: 0, neutralGames: 0 });

  const nextReport = applyWeeklyFinances(state, 'test-casa-2')[state.userTeamId];
  assert.equal(nextReport.stadiumHomeGames, 0, 'niente doppio conteggio');
  assert.equal(nextReport.stadiumIncome, 0);
  assert.equal(nextReport.stadiumCosts, 0);
}

// Nessuna partita in casa: la voce stadio resta esplicita a zero.
{
  const state = createCareer({ seed: 'rapporto-stadio-trasferta' });
  const fixture = state.schedule.find((item) => item.awayId === state.userTeamId);
  simulateFixture(state, fixture);
  const report = applyWeeklyFinances(state, 'test-trasferta')[state.userTeamId];
  assert.equal(report.stadiumHomeGames, 0);
  assert.equal(report.stadiumIncome, 0);
  assert.equal(report.stadiumCosts, 0);
  assert.equal(report.stadiumNet, 0);
}

// Vecchio salvataggio senza accumulatore: una partita già giocata
// dopo l'ultima chiusura viene recuperata dal ledger; quella già
// chiusa nella settimana precedente non viene contata di nuovo.
{
  const state = createCareer({ seed: 'rapporto-stadio-migrazione' });
  const fixture = state.schedule.find((item) => item.homeId === state.userTeamId);
  simulateFixture(state, fixture);
  const team = userTeam(state);
  const expectedIncome = team.finance.pendingStadiumReport.income;
  delete team.finance.pendingStadiumReport;
  const migrated = applyWeeklyFinances(state, 'test-migrazione')[state.userTeamId];
  assert.equal(migrated.stadiumIncome, expectedIncome, 'partita non ancora riportata recuperata');
  assert.equal(migrated.stadiumHomeGames, 1);

  delete team.finance.pendingStadiumReport;
  const alreadyReported = applyWeeklyFinances(state, 'test-migrazione-2')[state.userTeamId];
  assert.equal(alreadyReported.stadiumIncome, 0, 'partita già chiusa non ricontata');
  assert.equal(alreadyReported.stadiumHomeGames, 0);
  assert.match(formatMoney(migrated.stadiumIncome), /M€$/);
}

// Messaggio Inbox reale alla chiusura settimanale: rate e stadio
// sono righe separate e leggibili.
{
  const state = createCareer({ seed: 'rapporto-stadio-inbox' });
  for (let step = 0; step < 40 && !state.inbox.some((message) => message.kind === 'finance'); step++) {
    const action = continueSeason(state);
    if (action.type === 'user-match') simulateFixture(state, action.fixture);
  }
  const message = state.inbox.find((item) => item.kind === 'finance');
  assert.ok(message, 'rapporto finanziario in inbox');
  assert.match(message.body, /Entrate rate [\d,]+ M€ \(TV, sponsor\)/);
  assert.match(message.body, /uscite rate [\d,]+ M€ \(stipendi, staff, manutenzione\)\./);
  assert.match(message.body, /\nStadio(?: \(\d+ partit[ae] in casa\): introiti partita [\d,]+ M€ \(biglietti, merchandising e servizi\), costi organizzazione [\d,]+ M€, netto −?[\d,]+ M€\.|: nessuna partita in casa o finale in campo neutro questa settimana, introiti partita 0,0 M€, costi organizzazione 0,0 M€\.)/);
  assert.match(message.body, /\nCassa: −?[\d,]+ M€\. Dettagli in Finanze\./);
}

// Stagione completa: 23 chiusure settimanali e 23 rate (18 regular
// + Wild Card, Divisional, finali di conferenza, riposo, finale),
// anche se l'utente non era finalista: l'ultima chiusura avviene
// aprendo l'offseason. Totale TV annuo = 84 M€, non 84 x 23/22.
{
  const state = createCareer({ seed: 'finanze-23-rate' });
  simulateSeason(state);
  assert.equal(state.phase, 'season-end');
  assert.equal(beginOffseason(state), true);
  assert.equal(state.calendar.closedWeeks.length, 23, '23 chiusure settimanali');
  assert.ok(state.calendar.closedWeeks.includes('2026-settimana-23'));
  for (const team of state.teams) {
    const tvEntries = team.finance.ledger.filter((entry) =>
      entry.kind === 'tv' && /Diritti TV \(rata settimanale\)/.test(entry.label));
    assert.ok(tvEntries.length > 0);
    assert.equal(tvEntries.at(-1).amount, 3.65, 'rata TV = 84/23');
  }
}

console.log('finance-report-test: OK');
