// Ristrutturazioni, buyout/dead money, salario trattenuto e
// crescita economica più forte. Esegui: node tests/contract-tools-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCareer, userTeam } from '../src/state/game-state.js';
import {
  deadMoneyBySeason, capPayroll, capSummary, contractCapHit, deadMoneyForSeason,
  guaranteedRemaining, retainedCashForSeason,
} from '../src/engine/finances.js';
import {
  beginOffseason as beginOffseasonMarket, buyoutQuote, cutPlayer, evaluateTrade, executeTrade,
  restructureContract, restructureQuote, restructureSuggestions, restructureTeamForCap,
  restructureUsage,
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
  assert.equal(standard.ok, false, 'spalmo minimo 3 anni: 2 anni standard bloccato');
  assert.match(standard.reason, /Spalmo minimo 3 anni/);
  assert.equal(voidQuote.ok, true);
  assert.equal(voidQuote.contractYears, 2);
  assert.equal(voidQuote.spreadYears, 3);
  assert.equal(voidQuote.voidSeason, state.season + 2);
  assert.ok(voidQuote.capSavings > standard.capSavings, 'void libera di più ora');
  assert.equal(voidQuote.schedule[1].quota, voidQuote.annualProration, 'quota futura dichiarata');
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
  assert.equal(voidQuote.ok, false, 'ultimo anno con void: spalmo 2 sotto il minimo 3');
  assert.match(voidQuote.reason, /Spalmo minimo 3 anni/);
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
  player.contract = { salary: 8, baseSalary: 8, yearsLeft: 2, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  const result = restructureContract(state, team.id, player.id, { voidYear: true });
  assert.equal(result.ok, true);
  const voidAmount = result.quote.voidDeadMoney;
  // Simula il passaggio all'ultimo anno prima dell'offseason.
  player.contract.yearsLeft = 1;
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
    player.contract = { salary: 2.55, baseSalary: 2.55, yearsLeft: 2, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  });
  assert.ok(capSummary(state, cpu).capSpace < 0);
  const moves = restructureTeamForCap(state, cpu, { targetSpace: 0 });
  assert.ok(moves.length >= 1);
  assert.ok(moves.some((move) => move.quote.voidYear), 'CPU usa anno void se serve');
  assert.ok(capSummary(state, cpu).capSpace >= 0);
}

// Riepilogo dead money per stagione: dead money registrato più la
// quota anno void oltre la scadenza, visibile subito negli anni
// successivi. Le quote bonus dentro la durata di chi è ancora in
// rosa NON compaiono (sono già nel cap hit): il totale della
// stagione corrente deve coincidere col dead money mostrato in
// sintesi (richiesta Riccardo 2026-12-21: solo dead money).
{
  const state = createCareer({ seed: 'dead-money-summary' });
  const team = userTeam(state);
  team.finance.cash = 100;
  team.finance.deadMoney = [
    { season: state.season, amount: 17.1, cashDue: 0, playerId: null, playerName: 'Ex A', kind: 'buyout' },
    { season: state.season + 1, amount: 1.5, cashDue: 0, playerId: null, playerName: 'Ex B', kind: 'buyout' },
    { season: state.season - 1, amount: 9, cashDue: 0, playerId: null, playerName: 'Vecchio', kind: 'buyout' },
  ];
  const [first, second] = team.roster.slice(0, 2);
  first.contract = { salary: 12, baseSalary: 12, yearsLeft: 4, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  second.contract = { salary: 6.5, baseSalary: 6.5, yearsLeft: 2, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  assert.equal(restructureContract(state, team.id, first.id).ok, true);
  assert.equal(restructureContract(state, team.id, second.id, { voidYear: true }).ok, true);
  const rows = deadMoneyBySeason(team, state.season);
  assert.deepEqual(rows.map(({ season, total }) => ({ season, total })), [
    { season: state.season, total: 17.1 },
    { season: state.season + 1, total: 1.5 },
    { season: state.season + 2, total: 1.41 },
  ], 'quota void futura subito visibile, niente quote standard in rosa');
  assert.equal(rows[0].total, deadMoneyForSeason(team, state.season),
    'totale stagione corrente coincide col dead money in sintesi');
  // Dettaglio per il tooltip: voci che formano ogni totale, con
  // giocatore e tipo; la somma delle voci coincide col totale.
  for (const row of rows) {
    assert.equal(
      Math.round(row.entries.reduce((sum, entry) => sum + entry.amount, 0) * 100) / 100,
      row.total, `dettaglio ${row.season}: somma voci = totale`);
  }
  assert.deepEqual(rows[0].entries,
    [{ playerName: 'Ex A', kind: 'buyout', amount: 17.1 }]);
  assert.deepEqual(rows[2].entries,
    [{ playerName: second.name, kind: 'anno-void', amount: 1.41 }],
    'quota void futura nel dettaglio con tipo anno void');
  const financesUi = await read('../src/ui/pages/finances.js');
  assert.match(financesUi, /deadMoneyTooltip\(current\)/,
    'tooltip dettaglio dead money in Panoramica');
  assert.match(financesUi, /deadMoneyTooltip\(row\)/,
    'tooltip dettaglio dead money per stagione in Contratti');
  assert.match(financesUi, /DEAD_MONEY_KIND_LABELS/,
    'tipi dead money tradotti nel tooltip');
  // Se rinnova e la quota void rientra nella durata del contratto,
  // torna nel cap hit e sparisce dal riepilogo dead money.
  second.contract.yearsLeft = 5;
  assert.deepEqual(
    deadMoneyBySeason(team, state.season).map(({ season, total }) => ({ season, total })), [
      { season: state.season, total: 17.1 },
      { season: state.season + 1, total: 1.5 },
    ], 'rinnovo: quota void riassorbita nel cap hit, niente doppio conteggio');
}

// Previsione taglio con regola dei primi 53: fuori dai 53 lo spazio
// cala del dead money, dentro entra il 54° contratto, a 53 esatti
// il guadagno è cap hit meno dead money. La previsione deve
// coincidere con lo spazio reale dopo il taglio.
{
  const state = createCareer({ seed: 'contract-cut-preview-53' });
  const team = userTeam(state);
  assert.equal(team.roster.length, 53);
  for (const player of team.roster) {
    player.contract = {
      salary: 2, baseSalary: 2, yearsLeft: 2, type: 'veteran',
      guaranteedPct: 0.4, bonusProration: [],
    };
  }
  const template = team.roster.find((player) => player.role === 'WR') ?? team.roster[0];
  const extras = [0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95].map((salary, index) => {
    const extra = structuredClone(template);
    extra.id = `extra-cap-${index}`;
    extra.name = `Esubero ${index + 1}`;
    extra.contract = {
      salary, baseSalary: salary, yearsLeft: 1,
      type: index % 2 ? 'veteran' : 'rookie',
      guaranteedPct: index % 2 ? 0.4 : 0.65, bonusProration: [],
    };
    return extra;
  });
  team.roster.push(...extras);
  assert.equal(team.roster.length, 60);
  assert.equal(capSummary(state, team).capSpace, 26.5, 'contano solo i 53 più cari');

  const outsideQuote = buyoutQuote(state, team, extras[0]);
  assert.equal(outsideQuote.countsInTop53, false);
  assert.equal(outsideQuote.currentDead, 0.42);
  assert.equal(outsideQuote.capSpaceDelta, -0.42,
    'esubero fuori dai 53: lo spazio diminuisce, non aumenta');
  assert.equal(outsideQuote.capSavings, -0.42);
  assert.equal(outsideQuote.capSpaceAfter, 26.08);
  assert.equal(cutPlayer(state, team.id, extras[0].id).ok, true);
  assert.equal(capSummary(state, team).capSpace, outsideQuote.capSpaceAfter,
    'previsione fuori dai 53 uguale allo spazio reale dopo il taglio');

  const inside = team.roster.find((player) => player.id === template.id);
  inside.contract = {
    salary: 3, baseSalary: 3, yearsLeft: 1, type: 'veteran',
    guaranteedPct: 0.4, bonusProration: [],
  };
  const insideQuote = buyoutQuote(state, team, inside);
  assert.equal(insideQuote.countsInTop53, true);
  assert.equal(insideQuote.replacementCapHit, 0.95, 'il 54° contratto entra nel conteggio');
  assert.equal(insideQuote.capSpaceDelta, 0.85, '3,00 − 0,95 − 1,20 dead money');
  assert.equal(cutPlayer(state, team.id, inside.id).ok, true);
  assert.equal(capSummary(state, team).capSpace, insideQuote.capSpaceAfter,
    'previsione dentro i 53 uguale allo spazio reale dopo il taglio');
}
{
  const state = createCareer({ seed: 'contract-cut-preview-53-exact' });
  const team = userTeam(state);
  for (const player of team.roster) {
    player.contract = {
      salary: 2, baseSalary: 2, yearsLeft: 2, type: 'veteran',
      guaranteedPct: 0.4, bonusProration: [],
    };
  }
  const player = team.roster.find((candidate) => candidate.role === 'WR') ?? team.roster[0];
  player.contract = {
    salary: 3, baseSalary: 3, yearsLeft: 1, type: 'veteran',
    guaranteedPct: 0.4, bonusProration: [],
  };
  const quote = buyoutQuote(state, team, player);
  assert.equal(quote.rosterSize, 53);
  assert.equal(quote.replacementCapHit, 0);
  assert.equal(quote.capSpaceDelta, 1.8, 'a 53 esatti: 3,00 − 1,20 dead money');
  assert.equal(cutPlayer(state, team.id, player.id).ok, true);
  assert.equal(capSummary(state, team).capSpace, quote.capSpaceAfter);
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
assert.match(finances, /openRestructurePlanner/);
assert.match(finances, /contracts-dead-money-season/);
assert.match(finances, /Dettaglio dead money/);
assert.doesNotMatch(finances, /Peso cap già impegnato/);
assert.doesNotMatch(finances, /quote bonus ristrutturazioni/);
assert.doesNotMatch(finances, /quota anno void/);
assert.match(market, /Stipendio che trattieni tu/);
assert.match(market, /Buyout in cassa/);
assert.match(market, /Variazione reale spazio cap/);
assert.match(market, /fuori dai 53 cap hit più cari/);
assert.match(market, /54° contratto/);
assert.doesNotMatch(market, /Cap hit liberato netto/);
assert.match(playerPage, /garantito residuo/);
assert.match(playerPage, /Variazione reale spazio cap/);
assert.doesNotMatch(playerPage, /cap liberato netto/);

console.log('contract-tools-test: PASS');


// Pianificatore + guardrail: importo parziale, proiezioni aggregate
// dalla stessa quote, tetto stagionale 10% del cap e spalmo >=3.
{
  const state = createCareer({ seed: 'contract-restructure-planner' });
  const team = userTeam(state);
  team.finance.cash = 80;
  const player = team.roster[0];
  player.contract = { salary: 12, baseSalary: 12, yearsLeft: 4, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  const usage = restructureUsage(state, team);
  assert.equal(usage.limit, Math.round(132.5 * 0.10 * 100) / 100);
  const partial = restructureQuote(state, team, player, 4);
  assert.equal(partial.ok, true);
  assert.equal(partial.amount, 4);
  assert.equal(partial.cashBefore, 80);
  assert.equal(partial.cashAfter, 76);
  assert.equal(partial.seasonConvertedAfter, 4);
  assert.equal(partial.seasonRemainingAfter, Math.round((usage.limit - 4) * 100) / 100);
  assert.ok(partial.capSpaceAfter > partial.capSpaceBefore);
  assert.equal(partial.future.length, 2);
  assert.equal(partial.future[0].committedAfter - partial.future[0].committedBefore, 1);
  assert.equal(partial.future[1].quota, 1);
  const result = restructureContract(state, team.id, player.id, { amount: 4 });
  assert.equal(result.ok, true);
  assert.equal(restructureUsage(state, team).converted, 4);
  assert.equal(restructureUsage(state, team).count, 1);
  // Tetto quasi raggiunto: il massimo si riduce al residuo e un
  // importo esplicito oltre viene rifiutato con motivo dichiarato.
  const other = team.roster[1];
  other.contract = { salary: 12, baseSalary: 12, yearsLeft: 5, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  team.finance.restructureUsage.converted = usage.limit - 1;
  const capped = restructureQuote(state, team, other);
  assert.equal(capped.ok, true);
  assert.equal(capped.maxAmount, 1);
  assert.equal(restructureQuote(state, team, other, 2).ok, false);
  assert.match(restructureQuote(state, team, other, 2).reason, /tetto stagionale/);
  assert.equal(restructureContract(state, team.id, other.id, { amount: 1 }).ok, true);
  const third = team.roster[2];
  third.contract = { salary: 12, baseSalary: 12, yearsLeft: 5, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  assert.equal(restructureQuote(state, team, third).ok, false);
  assert.match(restructureQuote(state, team, third).reason, /Tetto ristrutturazioni stagionale raggiunto/);
}
// Salvataggio precedente alla regola: le conversioni già fatte in
// stagione contano nel tetto, senza riscrivere i contratti.
{
  const state = createCareer({ seed: 'contract-restructure-legacy-usage' });
  const team = userTeam(state);
  team.finance.cash = 100;
  delete team.finance.restructureUsage;
  team.roster.slice(0, 3).forEach((player) => {
    player.contract = {
      salary: 2, baseSalary: 10, yearsLeft: 4, type: 'veteran', guaranteedPct: 0.4,
      restructuredSeason: state.season, bonusProration: [],
    };
  });
  const usage = restructureUsage(state, team);
  assert.equal(usage.converted, 24);
  assert.equal(usage.count, 3);
  assert.equal(usage.remaining, 0, 'già oltre il tetto: niente nuove conversioni');
  const candidate = team.roster[3];
  candidate.contract = { salary: 12, baseSalary: 12, yearsLeft: 5, type: 'veteran', guaranteedPct: 0.4, bonusProration: [] };
  assert.equal(restructureQuote(state, team, candidate).ok, false);
}
// Suggerimenti efficienti: spalmo lungo prima, una voce per giocatore.
{
  const state = createCareer({ seed: 'contract-restructure-suggestions' });
  const team = userTeam(state);
  team.finance.cash = 100;
  team.roster.forEach((player, index) => {
    player.contract = {
      salary: index < 3 ? 10 : 1, baseSalary: index < 3 ? 10 : 1,
      yearsLeft: index === 0 ? 5 : index === 1 ? 4 : 3,
      type: 'veteran', guaranteedPct: 0.4, bonusProration: [],
    };
  });
  const suggestions = restructureSuggestions(state, team, { limit: 3 });
  assert.equal(suggestions[0].player.id, team.roster[0].id);
  assert.equal(suggestions[0].quote.spreadYears, 5);
  assert.equal(new Set(suggestions.map((entry) => entry.player.id)).size, suggestions.length);
  const financesUi = await read('../src/ui/pages/finances.js');
  assert.match(financesUi, /Pianificatore ristrutturazioni/);
  assert.match(financesUi, /Solo necessario/);
  assert.match(financesUi, /Obiettivo spazio cap/);
  assert.match(financesUi, /Impegnato \$\{row\.season\}/);
  assert.match(financesUi, /Tetto stagionale/);
}
