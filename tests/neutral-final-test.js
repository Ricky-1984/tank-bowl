// Finale Tank Bowl in campo neutro: niente vantaggio casa,
// incassi e costi organizzazione divisi a metà tra le finaliste.
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { fixtureHomeAdvantage, simulateFixture } from '../src/engine/season.js';
import { applyWeeklyFinances } from '../src/engine/finances.js';

const roundMoney = (value) => Math.round(value * 100) / 100;

// Utente nominalmente in trasferta: deve ricevere comunque la sua
// quota e il dettaglio nel messaggio partita.
{
  const state = createCareer({ seed: 'finale-neutra' });
  const user = state.teams.find((team) => team.id === state.userTeamId);
  const rival = state.teams.find((team) => team.id !== state.userTeamId);
  // Parametri volutamente diversi: il pool neutro usa la media,
  // non lo stadio/prezzo della squadra nominalmente in casa.
  rival.finance.ticketPrice = 120;
  user.finance.ticketPrice = 20;
  const fixture = {
    id: '2026-final-22-1', season: state.season, stage: 'final', round: 22,
    homeId: rival.id, awayId: user.id, homeSeed: 1, awaySeed: 2,
    neutralVenue: true, primeTime: true, played: false, score: null,
    winnerId: null, seed: 'finale-neutra-test', boxScore: null,
    date: '2027-02-14', time: '20:30',
  };
  state.schedule.push(fixture);
  state.phase = 'final';

  assert.equal(fixtureHomeAdvantage(state, fixture), 0, 'finale senza vantaggio casa');
  const regular = state.schedule.find((item) => item.stage === 'regular');
  assert.ok(fixtureHomeAdvantage(state, regular) > 0, 'vantaggio casa resta nelle altre partite');

  const homeGamesBefore = new Map(state.teams.map((team) => [team.id, team.finance.homeGames]));
  simulateFixture(state, fixture);
  assert.equal(fixture.played, true);
  for (const team of [rival, user]) {
    assert.equal(team.finance.homeGames, homeGamesBefore.get(team.id),
      'finale neutra non conta come partita in casa');
    assert.equal(team.finance.pendingStadiumReport.neutralGames, 1);
    assert.equal(team.finance.pendingStadiumReport.homeGames, 0);
    const costs = team.finance.ledger.filter((entry) =>
      /Quota costi organizzazione finale campo neutro/.test(entry.label));
    assert.equal(costs.length, 1);
    assert.equal(costs[0].amount, -0.75, 'costi organizzazione 1,5 divisi a metà');
    for (const kind of ['biglietti', 'merch', 'servizi']) {
      assert.ok(team.finance.ledger.some((entry) =>
        entry.kind === kind && /Quota finale campo neutro/.test(entry.label)),
      `${team.id} quota ${kind} in ledger`);
    }
  }
  for (const kind of ['biglietti', 'merch', 'servizi']) {
    const amounts = [rival, user].map((team) => team.finance.ledger
      .find((entry) => entry.kind === kind && /Quota finale campo neutro/.test(entry.label)).amount);
    assert.ok(Math.abs(amounts[0] - amounts[1]) <= 0.01,
      `${kind} divisi a metà: ${amounts.join(' / ')}`);
  }
  assert.equal(rival.finance.pendingStadiumReport.income,
    user.finance.pendingStadiumReport.income, 'quota introiti uguale');
  assert.equal(rival.finance.pendingStadiumReport.costs, 0.75);
  assert.equal(user.finance.pendingStadiumReport.costs, 0.75);

  const message = state.inbox.find((item) => item.kind === 'result');
  assert.ok(message, 'messaggio risultato finale');
  assert.match(message.body, /Finale in campo neutro: [\d.]+ spettatori su [\d.]+ posti/);
  assert.match(message.body, /biglietto medio a 70 €/);
  assert.match(message.body, /Incassi e costi organizzazione divisi a metà tra le finaliste; tua quota:/);
  assert.match(message.body, /Costi organizzazione: −0,75 M€/);
  assert.doesNotMatch(message.body, /Partita in casa:/);

  const expectedIncome = user.finance.pendingStadiumReport.income;
  const report = applyWeeklyFinances(state, 'test-finale-neutra')[state.userTeamId];
  assert.equal(report.stadiumNeutralGames, 1);
  assert.equal(report.stadiumHomeGames, 0);
  assert.equal(report.stadiumIncome, expectedIncome);
  assert.equal(report.stadiumCosts, 0.75);
  assert.equal(report.stadiumNet, roundMoney(expectedIncome - 0.75));
  assert.deepEqual(user.finance.pendingStadiumReport,
    { income: 0, costs: 0, homeGames: 0, neutralGames: 0 });
}

// Finale già programmata in un vecchio salvataggio, senza flag:
// lo stage basta a renderla neutra.
{
  const state = createCareer({ seed: 'finale-neutra-vecchio-save' });
  const fixture = {
    stage: 'final', homeId: state.teams[0].id, awayId: state.teams[1].id,
  };
  assert.equal(fixtureHomeAdvantage(state, fixture), 0);
}

console.log('neutral-final-test: OK');
