// Ristrutturazioni, buyout/dead money, salario trattenuto e
// crescita economica più forte. Esegui: node tests/contract-tools-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCareer, userTeam } from '../src/state/game-state.js';
import {
  capPayroll, capSummary, contractCapHit, deadMoneyForSeason,
  guaranteedRemaining, retainedCashForSeason,
} from '../src/engine/finances.js';
import {
  buyoutQuote, cutPlayer, evaluateTrade, executeTrade,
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

// UI: controlli dove si decide, niente funzioni nascoste.
const [finances, market, playerPage] = await Promise.all([
  read('../src/ui/pages/finances.js'),
  read('../src/ui/pages/market.js'),
  read('../src/ui/pages/player.js'),
]);
assert.match(finances, /Ristruttura/);
assert.match(finances, /Dead money/);
assert.match(market, /Stipendio che trattieni tu/);
assert.match(market, /Buyout in cassa/);
assert.match(playerPage, /garantito residuo/);

console.log('contract-tools-test: PASS');
