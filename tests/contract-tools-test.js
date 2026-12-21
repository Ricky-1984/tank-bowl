// Ristrutturazioni, buyout/dead money, salario trattenuto e
// crescita economica più forte. Esegui: node tests/contract-tools-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCareer, userTeam } from '../src/state/game-state.js';
import {
  capCommitmentsBySeason, capPayroll, capSummary, contractCapHit, deadMoneyForSeason,
  guaranteedRemaining, retainedCashForSeason,
} from '../src/engine/finances.js';
import {
  beginOffseason as beginOffseasonMarket, buyoutQuote, cutPlayer, evaluateTrade, executeTrade,
  restructureContract, restructureQuote, restructureTeamForCap,
} from '../src/engine/market.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

// Ristrutturazione: bonus cash subito, cap hit giù quest'anno,
// quota bonus sul cap negli anni rimasti, una volta a stagione.
{
  const state = createCareer({ seed: 'contract-restructure' });
  const team = userTeam(state);
  team.finance.cash = 80;
  const player = team.roster.find((item) => item.role === 'WR') ?? team.roster[0];
  player.contract = { salary: 12, baseSalary: 12, yearsLeft: 4, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  const capBefore = capSummary(state, team).capPayroll;
  const quote = restructureQuote(state, team, player);
  assert.equal(quote.ok, true);
  assert.equal(quote.amount, 9);
  assert.equal(quote.annualProration, 2.25);
  assert.equal(quote.capHitAfter, 5.25);
  assert.equal(quote.capSavings, 6.75);
  const result = restructureContract(state, team.id, player.id);
  assert.equal(result.ok, true);
  assert.equal(team.finance.cash, 71);
  assert.equal(player.contract.salary, 3);
  assert.equal(contractCapHit(player, state.season), 5.25);
  assert.equal(contractCapHit(player, state.season + 1), 14.25, 'base ripristinata fuori stagione + quota bonus');
  assert.ok(Math.abs((capBefore - capSummary(state, team).capPayroll) - 6.75) < 0.02);
  assert.equal(restructureContract(state, team.id, player.id).ok, false, 'una volta a stagione');
  // Senza cassa niente ristrutturazione: la cassa è il vincolo vero.
  const poor = team.roster.find((item) => item.id !== player.id && item.role !== player.role);
  poor.contract = { salary: 10, baseSalary: 10, yearsLeft: 3, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  team.finance.cash = 2;
  assert.equal(restructureQuote(state, team, poor).ok, false);
  assert.match(restructureQuote(state, team, poor).reason, /Cassa insufficiente/);
}

// Buyout: garantito pagato in cassa, dead cap spalmato, risparmio
// netto positivo; quote bonus ristrutturate restano dead.
{
  const state = createCareer({ seed: 'contract-buyout' });
  const team = userTeam(state);
  team.finance.cash = 50;
  const player = team.roster.find((item) => item.role === 'WR') ?? team.roster[0];
  player.contract = {
    salary: 3, baseSalary: 12, yearsLeft: 4, type: 'veteran', guaranteedPct: 0.4,
    restructuredSeason: state.season,
    bonusProration: [0, 1, 2, 3].map((offset) => ({ season: state.season + offset, amount: 2.25 })),
  };
  const quote = buyoutQuote(state, team, player);
  assert.equal(guaranteedRemaining(player), 15.6);
  assert.equal(quote.cash, 15.6);
  assert.equal(quote.currentDead, 6.15);
  assert.equal(quote.capHit, 5.25);
  const result = cutPlayer(state, team.id, player.id);
  assert.equal(result.ok, true);
  assert.equal(team.finance.cash, 34.4);
  assert.equal(deadMoneyForSeason(team, state.season), 6.15);
  assert.equal(deadMoneyForSeason(team, state.season + 1), 6.15);
  assert.equal(capSummary(state, team).deadMoney, 6.15);
  assert.ok(state.freeAgents.some((item) => item.id === player.id));
}

// Salario trattenuto in entrambe le direzioni: cap hit ridotto a
// chi riceve, dead cap + cash a chi trattiene, valore conteggiato.
{
  const state = createCareer({ seed: 'contract-retained' });
  const user = userTeam(state);
  const cpu = state.teams[1];
  user.finance.cash = 90;
  cpu.finance.cash = 90;
  const give = user.roster.find((item) => item.role === 'WR');
  const receive = cpu.roster.find((item) => item.role === 'WR');
  give.contract = { salary: 10, baseSalary: 10, yearsLeft: 3, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  receive.contract = { salary: 10, baseSalary: 10, yearsLeft: 3, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  const plain = evaluateTrade(state, {
    fromTeamId: user.id, toTeamId: cpu.id,
    givePlayerIds: [give.id], receivePlayerIds: [receive.id], givePickIds: [], receivePickIds: [],
  });
  const retained = evaluateTrade(state, {
    fromTeamId: user.id, toTeamId: cpu.id,
    givePlayerIds: [give.id], receivePlayerIds: [receive.id], givePickIds: [], receivePickIds: [],
    retainedGivePct: 0.5, retainedReceivePct: 0.25,
  });
  assert.equal(plain.ok, true, plain.reason);
  assert.equal(retained.ok, true, retained.reason);
  assert.equal(retained.retained.give.annual, 5);
  assert.equal(retained.retained.receive.annual, 2.5);
  assert.ok(retained.giveValue > plain.giveValue, 'trattenere vale punti');
  assert.ok(retained.receiveValue > plain.receiveValue, 'ricevere alleggerito vale di più');
  assert.match(retained.reason, /trattiene il 50%/);
  const executed = executeTrade(state, {
    fromTeamId: user.id, toTeamId: cpu.id,
    givePlayerIds: [give.id], receivePlayerIds: [receive.id], givePickIds: [], receivePickIds: [],
    retainedGivePct: 0.5, retainedReceivePct: 0.25,
  }, { force: true });
  assert.equal(executed.ok, true);
  assert.equal(give.contract.salary, 5);
  assert.equal(receive.contract.salary, 7.5);
  assert.equal(deadMoneyForSeason(user, state.season), 5);
  assert.equal(retainedCashForSeason(user, state.season), 5);
  assert.equal(deadMoneyForSeason(cpu, state.season + 2), 2.5);
  assert.equal(retainedCashForSeason(cpu, state.season + 2), 2.5);
  assert.ok(capPayroll(user, null, state.season) >= 5);
}

// CPU ricca sopra cap: ristruttura prima di tagliare.
{
  const state = createCareer({ seed: 'contract-cpu-restructure' });
  const cpu = state.teams[1];
  cpu.finance.cash = 100;
  cpu.roster.forEach((player) => {
    player.contract = { salary: 2.6, baseSalary: 2.6, yearsLeft: 3, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  });
  assert.ok(capSummary(state, cpu).capSpace < 0);
  const moves = restructureTeamForCap(state, cpu, { targetSpace: 0 });
  assert.ok(moves.length >= 1);
  assert.ok(capSummary(state, cpu).capSpace >= 0, `spazio ${capSummary(state, cpu).capSpace}`);
  assert.ok(cpu.finance.cash < 100, 'bonus pagati in cassa');
}


// Anno void: spalmo su anni rimasti +1, durata vera invariata,
// dead money finale dichiarato; ultimo anno ristrutturabile solo così.
{
  const state = createCareer({ seed: 'contract-void-year' });
  const team = userTeam(state);
  team.finance.cash = 80;
  const player = team.roster.find((item) => item.role === 'WR') ?? team.roster[0];
  player.contract = { salary: 6.5, baseSalary: 6.5, yearsLeft: 2, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  const standard = restructureQuote(state, team, player);
  const voidQuote = restructureQuote(state, team, player, null, { voidYear: true });
  assert.equal(standard.ok, true);
  assert.equal(voidQuote.ok, true);
  assert.equal(voidQuote.contractYears, 2);
  assert.equal(voidQuote.spreadYears, 3);
  assert.equal(voidQuote.voidSeason, state.season + 2);
  assert.ok(voidQuote.capSavings > standard.capSavings, 'void libera di più ora');
  assert.ok(voidQuote.schedule[1].capHit < standard.schedule[1].capHit, 'void abbassa il picco');
  assert.equal(voidQuote.schedule.at(-1).voidYear, true);
  assert.equal(voidQuote.voidDeadMoney, voidQuote.schedule.at(-1).quota);
  const totalQuota = voidQuote.schedule.reduce((sum, entry) => sum + entry.quota, 0);
  assert.ok(Math.abs(totalQuota - voidQuote.amount) < 0.02, 'totale cap invariato');
  const result = restructureContract(state, team.id, player.id, { voidYear: true });
  assert.equal(result.ok, true);
  assert.equal(player.contract.yearsLeft, 2, 'durata vera invariata');
  assert.equal(player.contract.voidYearUsed, true);
  assert.equal(player.contract.bonusProration.length, 3);
  assert.equal(contractCapHit(player, state.season), voidQuote.capHitAfter);
  // Un solo void per contratto, anche la stagione dopo.
  player.contract.restructuredSeason = state.season - 1;
  const again = restructureQuote(state, team, player, null, { voidYear: true });
  assert.equal(again.ok, false);
  assert.match(again.reason, /già usato/);
  // Taglio: anche la quota void diventa dead money.
  const cut = cutPlayer(state, team.id, player.id);
  assert.equal(cut.ok, true);
  assert.ok(deadMoneyForSeason(team, state.season + 2) >= voidQuote.voidDeadMoney - 0.01);
}
{
  const state = createCareer({ seed: 'contract-void-last-year' });
  const team = userTeam(state);
  team.finance.cash = 80;
  const player = team.roster.find((item) => item.role === 'WR') ?? team.roster[0];
  player.contract = { salary: 8, baseSalary: 8, yearsLeft: 1, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  assert.equal(restructureQuote(state, team, player).ok, false, 'ultimo anno senza void: no');
  const voidQuote = restructureQuote(state, team, player, null, { voidYear: true });
  assert.equal(voidQuote.ok, true, 'ultimo anno con void: sì');
  assert.equal(voidQuote.spreadYears, 2);
  // Spalmo massimo 5 anni: niente void su contratto da 5.
  player.contract = { salary: 8, baseSalary: 8, yearsLeft: 5, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  assert.equal(restructureQuote(state, team, player, null, { voidYear: true }).ok, false);
}
// Scadenza con anno void: il giocatore va in free agency, la quota
// void resta dead money sul cap della squadra che l'ha creata.
{
  const state = createCareer({ seed: 'contract-void-expiry' });
  const team = userTeam(state);
  team.finance.cash = 80;
  const player = team.roster.find((item) => item.role === 'WR') ?? team.roster[0];
  player.age = 27;
  player.contract = { salary: 8, baseSalary: 8, yearsLeft: 1, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  const result = restructureContract(state, team.id, player.id, { voidYear: true });
  assert.equal(result.ok, true);
  const voidAmount = result.quote.voidDeadMoney;
  state.phase = 'season-end';
  const started = beginOffseasonMarket(state, {
    standingsRows: [], archiveSeason: () => {},
  });
  assert.equal(started, true);
  assert.ok(!team.roster.some((item) => item.id === player.id), 'scaduto fuori rosa');
  assert.equal(deadMoneyForSeason(team, state.season), voidAmount,
    'quota void resta dead money nella stagione void');
  assert.ok(capSummary(state, team).deadMoney >= voidAmount - 0.01);
}
// CPU sopra cap con contratti all'ultimo anno: usa l'anno void,
// stessa regola dell'utente.
{
  const state = createCareer({ seed: 'contract-cpu-void' });
  const cpu = state.teams[1];
  cpu.finance.cash = 200;
  cpu.roster.forEach((player) => {
    player.contract = { salary: 2.55, baseSalary: 2.55, yearsLeft: 1, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  });
  assert.ok(capSummary(state, cpu).capSpace < 0);
  const moves = restructureTeamForCap(state, cpu, { targetSpace: 0 });
  assert.ok(moves.length >= 1);
  assert.ok(moves.some((move) => move.quote.voidYear), 'CPU usa anno void se serve');
  assert.ok(capSummary(state, cpu).capSpace >= 0);
}

// Riepilogo anni successivi: due ristrutturazioni appena fatte
// devono comparire subito nei totali futuri, anche se le quote
// bonus non sono ancora dead money. Un unico totale per stagione,
// senza scomposizione (richiesta Riccardo 2026-12-21).
{
  const state = createCareer({ seed: 'contract-commitments-summary' });
  const team = userTeam(state);
  team.finance.cash = 100;
  team.finance.deadMoney = [{
    season: state.season + 1, amount: 1.5, cashDue: 0,
    playerId: null, playerName: 'Ex giocatore', kind: 'buyout',
  }];
  const [first, second] = team.roster.slice(0, 2);
  first.contract = { salary: 12, baseSalary: 12, yearsLeft: 4, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  second.contract = { salary: 6.5, baseSalary: 6.5, yearsLeft: 2, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  assert.equal(restructureContract(state, team.id, first.id).ok, true);
  assert.equal(restructureContract(state, team.id, second.id, { voidYear: true }).ok, true);
  const rows = capCommitmentsBySeason(team, state.season);
  // Totale atteso ricalcolato in modo indipendente: dead money
  // registrato + tutte le quote bonus in rosa, void inclusa.
  const expected = new Map();
  const addExpected = (season, amount) => {
    if (season >= state.season && amount) {
      expected.set(season, Math.round(((expected.get(season) ?? 0) + amount) * 100) / 100);
    }
  };
  for (const entry of team.finance.deadMoney) addExpected(entry.season, entry.amount);
  for (const player of team.roster) {
    for (const entry of player.contract?.bonusProration ?? []) {
      addExpected(entry.season, entry.amount);
    }
  }
  assert.deepEqual(
    rows,
    [...expected.entries()].sort(([a], [b]) => a - b)
      .map(([season, total]) => ({ season, total })),
    'totali per stagione corretti e aggiornati subito');
  const next = rows.find((row) => row.season === state.season + 1);
  assert.ok(next && next.total > 1.5 + 2.25,
    'anno successivo include dead money e quote delle due ristrutturazioni');
  assert.ok(rows.some((row) => row.season === state.season + 2),
    'quota anno void inclusa nel totale futuro');
}

// UI: controlli dove si decide, niente funzioni nascoste.
const [finances, market, playerPage] = await Promise.all([
  read('../src/ui/pages/finances.js'),
  read('../src/ui/pages/market.js'),
  read('../src/ui/pages/player.js'),
]);
assert.match(finances, /Ristruttura/);
assert.match(finances, /Aggiungi anno void/);
assert.match(finances, /dead money sul cap anche se non rinnova/);
assert.match(finances, /showChoiceDialog/);
assert.match(finances, /Peso cap già impegnato/);
assert.doesNotMatch(finances, /quote bonus ristrutturazioni/);
assert.doesNotMatch(finances, /quota anno void/);
assert.match(market, /Stipendio che trattieni tu/);
assert.match(market, /Buyout in cassa/);
assert.match(playerPage, /garantito residuo/);

console.log('contract-tools-test: PASS');
