// Rapporto finanziario settimanale: la voce stadio è separata
// dalle rate TV/sponsor e usa gli importi reali del ledger.
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { beginOffseason, continueSeason, simulateFixture, simulateSeason } from '../src/engine/season.js';
import {
  alternateLaunchStatus, applyMatchFinances, applyWeeklyFinances,
  ensureFinances, financeSummary, formatMoney, launchAlternateKit,
} from '../src/engine/finances.js';
import { readFileSync } from 'node:fs';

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
// + Wild Card, Divisional, Conference Finals, riposo, finale),
// anche se l'utente non era finalista: l'ultima chiusura avviene
// aprendo l'offseason. Totale TV annuo nuova carriera = 62 M€
// (riequilibrio 2027-01-02), non 62 x 23/22.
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
    assert.equal(tvEntries.at(-1).amount, 2.7, 'rata TV = 62/23');
  }
}

console.log('finance-report-test: OK');

// Identità in finanza: maglia più venduta, lancio alternativa
// (costo/ledger/blocchi/decadimento), merch simmetrico, CPU e patch.
{
  const state = createCareer({ seed: 'identita-finanze' });
  const team = userTeam(state);
  ensureFinances(state);
  const summary = financeSummary(state, team);
  assert.ok(summary.bestSellingJersey, 'maglia più venduta presente');
  assert.ok(summary.bestSellingJersey.playerName);
  assert.ok(Number.isInteger(summary.bestSellingJersey.number));
  assert.ok(summary.bestSellingJersey.score > 0);

  // Blocchi: cassa insufficiente e partita live, senza addebito.
  team.finance.cash = 5;
  const poor = launchAlternateKit(state, team);
  assert.equal(poor.ok, false);
  assert.match(poor.reason, /Cassa insufficiente/);
  assert.equal(team.finance.cash, 5);
  team.finance.cash = 50;
  state.liveMatch = { fixtureId: 'live' };
  const live = launchAlternateKit(state, team);
  assert.equal(live.ok, false);
  assert.match(live.reason, /Partita in corso/);
  assert.equal(team.finance.cash, 50);
  delete state.liveMatch;

  // Lancio: -6 M€ in cassa e ledger, campagna attiva, niente stacking.
  const launched = launchAlternateKit(state, team);
  assert.equal(launched.ok, true);
  assert.equal(launched.cost, 6);
  assert.equal(team.finance.cash, 44);
  assert.equal(team.identity.alternateLaunch.season, state.season);
  const launchEntries = team.finance.ledger
    .filter((entry) => entry.label === 'Lancio divisa alternativa');
  assert.equal(launchEntries.length, 1);
  assert.equal(launchEntries[0].amount, -6);
  const again = launchAlternateKit(state, team);
  assert.equal(again.ok, false);
  assert.match(again.reason, /già attiva/);
  assert.equal(team.finance.cash, 44, 'secondo lancio non addebita');

  // Decadimento dichiarato +18/+12/+6, poi rilanciabile.
  const launchSeason = state.season;
  assert.deepEqual(
    [0, 1, 2, 3].map((offset) => {
      state.season = launchSeason + offset;
      const status = alternateLaunchStatus(state, team);
      return [status.active, status.bonusPct, status.multiplier];
    }),
    [[true, 18, 1.18], [true, 12, 1.12], [true, 6, 1.06], [false, 0, 1]],
  );
  state.season = launchSeason;
}

// Merch partita: casa moltiplicata dalla campagna; in finale
// neutra le quote restano identiche per entrambe le finaliste.
{
  const merchFor = (launch) => {
    const state = createCareer({ seed: 'merch-lancio' });
    const team = userTeam(state);
    ensureFinances(state);
    if (launch) {
      team.finance.cash = 50;
      assert.equal(launchAlternateKit(state, team).ok, true);
    }
    const fixture = state.schedule.find((item) => item.homeId === state.userTeamId);
    fixture.played = true;
    fixture.score = [21, 14];
    fixture.winnerId = state.userTeamId;
    return applyMatchFinances(state, fixture).merch;
  };
  const base = merchFor(false);
  const boosted = merchFor(true);
  assert.ok(Math.abs(boosted - base * 1.18) <= 0.011,
    `merch lancio +18% (arrotondamento al centesimo di M€): ${base} -> ${boosted}`);

  const state = createCareer({ seed: 'merch-finale-neutra' });
  ensureFinances(state);
  const home = userTeam(state);
  const away = state.teams.find((team) => team.id !== state.userTeamId);
  home.finance.cash = 50;
  assert.equal(launchAlternateKit(state, home).ok, true);
  const final = {
    id: 'finale-test', stage: 'final', played: true,
    homeId: home.id, awayId: away.id, score: [24, 20], winnerId: home.id,
  };
  const result = applyMatchFinances(state, final);
  assert.equal(result.shares[home.id].merch, result.shares[away.id].merch,
    'finale neutra: quota merch identica per le due venueTeams');
}

// CPU ricche in preseason: alcune lanciano con stessa spesa,
// utente mai automatico, ricaricare non fa spendere due volte.
{
  const state = createCareer({ seed: 'identita-finanze' });
  ensureFinances(state);
  for (const team of state.teams) {
    team.identity.alternateLaunch = { season: null };
    team.finance.cash = 90;
    team.finance.ledger = [];
  }
  state.phase = 'preseason';
  ensureFinances(state);
  const launched = state.teams
    .filter((team) => team.identity.alternateLaunch.season === state.season);
  assert.ok(launched.length >= 1 && launched.length < 31,
    `alcune CPU lanciano: ${launched.length}`);
  assert.ok(launched.every((team) => !team.isUser), 'utente mai lanciato in automatico');
  for (const team of launched) {
    assert.ok(team.finance.cash <= 84, 'CPU paga gli stessi 6 M€ di lancio (planner può spendere altro)');
    assert.equal(team.finance.ledger.find((entry) => entry.label === 'Lancio divisa alternativa').amount, -6);
    assert.equal(team.finance.ledger
      .filter((entry) => entry.label === 'Lancio divisa alternativa').length, 1);
  }
  const cashAfter = state.teams.map((team) => team.finance.cash);
  ensureFinances(state);
  ensureFinances(state);
  assert.deepEqual(state.teams.map((team) => team.finance.cash), cashAfter,
    'ensure ripetuto: nessuna doppia spesa CPU');
  // Fuori offseason/preseason nessuna nuova campagna CPU.
  const state2 = createCareer({ seed: 'identita-finanze' });
  ensureFinances(state2);
  for (const team of state2.teams) {
    team.identity.alternateLaunch = { season: null };
    team.finance.cash = 90;
  }
  state2.phase = 'regular';
  ensureFinances(state2);
  assert.equal(state2.teams
    .filter((team) => team.identity.alternateLaunch.season === state2.season).length, 0);
}

// Patch campione dalla history: campione precedente la indossa
// la stagione successiva, poi scade. CPU incluse, idempotente.
{
  const state = createCareer({ seed: 'patch-campione' });
  const champion = state.teams.find((team) => !team.isUser);
  state.history = [{ season: state.season - 1, championId: champion.id, final: null }];
  ensureFinances(state);
  assert.equal(champion.identity.championPatchSeason, state.season);
  assert.equal(userTeam(state).identity.championPatchSeason, null);
  ensureFinances(state);
  assert.equal(champion.identity.championPatchSeason, state.season, 'idempotente');
  state.season += 1;
  ensureFinances(state);
  assert.equal(champion.identity.championPatchSeason, null, 'patch scaduta dopo un anno');
}

// UI finanze identità: card maglia, mini-kit, lancio dichiarato.
{
  const page = readFileSync(new URL('../src/ui/pages/finances.js', import.meta.url), 'utf8');
  for (const marker of ['Maglia più venduta', 'bestSellingJersey', 'kitSvg',
    'Lancio divisa alternativa', 'alternateLaunchRow', 'launchAlternateKit',
    '+18% stagione del lancio', '+12% la stagione successiva', '+6% la terza',
    'market-row-action', 'showConfirmDialog']) {
    assert.ok(page.includes(marker), `UI finanze identità contiene ${marker}`);
  }
  console.log('finance identity/alternate-launch PASS');
}
