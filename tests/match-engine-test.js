// Test motore: determinismo, punteggi plausibili, tipi di punteggio.
// Esegui: node tests/match-engine-test.js
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { simulateMatch } from '../src/engine/match-engine.js';

const state = createCareer({ seed: 'test' });
assert.equal(state.teams.length, 32, 'lega da 32 squadre');
for (const team of state.teams) assert.equal(team.roster.length, 53, 'rosa da 53');

const [home, away] = state.teams;
const first = simulateMatch(home, away, { seed: 'determinismo' });
const second = simulateMatch(home, away, { seed: 'determinismo' });
assert.deepEqual(first.score, second.score, 'stesso seed, stesso punteggio');
assert.equal(first.events.length, second.events.length, 'stesso seed, stessa cronaca');
assert.ok(first.events.length > 80, 'cronaca play-by-play ricca');

const kinds = new Map();
let totalPoints = 0;
let homeWins = 0;
const matches = 600;
for (let i = 0; i < matches; i++) {
  const a = state.teams[i % 32];
  const b = state.teams[(i + 7) % 32];
  const result = simulateMatch(a, b, { seed: `sim-${i}` });
  // Senza stage ne allowTie il default resta niente pareggi.
  assert.notEqual(result.score[0], result.score[1], 'niente pareggi');
  assert.equal(result.tied, false, 'tied false senza allowTie/stage regular');
  assert.equal(typeof result.overtime, 'boolean', 'overtime booleano');
  assert.equal(result.overtime, result.events.some((event) => event.quarter === 5),
    'overtime coerente con gli eventi del quarto 5');
  assert.ok(result.score[0] >= 0 && result.score[0] <= 70, `punteggio casa plausibile: ${result.score[0]}`);
  assert.ok(result.score[1] >= 0 && result.score[1] <= 70, `punteggio ospiti plausibile: ${result.score[1]}`);
  totalPoints += result.score[0] + result.score[1];
  if (result.winnerId === a.id) homeWins++;
  for (const event of result.events) {
    if (event.scoring) kinds.set(event.scoring.kind, (kinds.get(event.scoring.kind) ?? 0) + 1);
  }
}
const averageTotal = totalPoints / matches;
assert.ok(averageTotal >= 36 && averageTotal <= 50, `media punti totali plausibile: ${averageTotal.toFixed(1)}`);
for (const kind of ['touchdown', 'field-goal', 'extra-point', 'safety', 'pick-six']) {
  assert.ok((kinds.get(kind) ?? 0) > 0, `tipo di punteggio presente: ${kind}`);
}
// Overtime e pareggi: ricerca deterministica di un seed che in
// stagione regolare finisce in parita dopo i due possessi di OT.
const clockSeconds = (clock) => {
  const [minutes, seconds] = clock.split(':').map(Number);
  return minutes * 60 + seconds;
};
const assertStatCoherence = (result) => {
  const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] ?? 0), 0);
  result.stats.forEach((teamStats, teamIndex) => {
    const rows = result.playerStats[teamIndex];
    assert.equal(sum(rows, 'fieldGoalsMade'), teamStats.fieldGoals, 'FG giocatori = FG squadra');
    assert.equal(sum(rows, 'fieldGoalsAttempted'), teamStats.fieldGoalAttempts, 'tentativi FG coerenti');
    assert.equal(
      sum(rows, 'passTouchdowns') + sum(rows, 'rushTouchdowns') + sum(rows, 'defensiveTouchdowns'),
      teamStats.touchdowns, 'touchdown giocatori = touchdown squadra');
    assert.equal(sum(rows, 'defensiveTouchdowns'), teamStats.defensiveTouchdowns, 'TD difensivi coerenti');
    assert.equal(sum(rows, 'safeties'), teamStats.safeties, 'safety coerenti');
    assert.equal(sum(rows, 'passYards'), teamStats.passYards, 'yard su passaggio coerenti');
    assert.equal(sum(rows, 'receivingYards'), teamStats.passYards, 'yard in ricezione coerenti');
    assert.equal(sum(rows, 'rushYards'), teamStats.runYards, 'yard su corsa coerenti');
  });
};
let tieCase = null;
for (let i = 0; i < 1500 && !tieCase; i++) {
  const a = state.teams[i % state.teams.length];
  const b = state.teams[(i + 3) % state.teams.length];
  const seed = `pareggio-${i}`;
  const result = simulateMatch(a, b, { seed, stage: 'regular' });
  if (result.tied) tieCase = { a, b, seed, result };
}
assert.ok(tieCase, 'seed con pareggio in stagione regolare trovato');
{
  const { a, b, seed, result } = tieCase;
  assert.equal(result.overtime, true, 'pareggio solo dopo overtime');
  assert.equal(result.winnerId, null, 'pareggio senza vincitore');
  assert.equal(result.score[0], result.score[1], 'punteggio in parita');
  const overtimeEvents = result.events.filter((event) => event.quarter === 5);
  assert.equal(overtimeEvents[0].clock, '10:00', 'overtime da 10 minuti');
  assert.ok(overtimeEvents.every((event) => clockSeconds(event.clock) <= 600),
    'cronometro overtime plausibile');
  const possessions = overtimeEvents.filter((event) => event.type === 'drive');
  assert.ok(possessions.length >= 2, 'entrambe le squadre hanno un possesso in OT');
  assert.deepEqual(new Set(possessions.map((event) => event.teamId)), new Set([a.id, b.id]),
    'possesso garantito a testa');
  assert.ok(!result.events.some((event) => event.quarter < 5 && event.text.startsWith('Fine partita')),
    'niente Fine partita prima dell overtime');
  assert.ok(result.events.some((event) => event.quarter === 4
    && event.text.startsWith('Fine dei tempi regolamentari')),
  'fine Q4 in parita: tempi regolamentari, non fine partita');
  const last = result.events[result.events.length - 1];
  assert.match(last.text, /pareggio/, 'evento finale di pareggio');
  assert.equal(last.clock, '0:00', 'pareggio allo scadere dell overtime');
  assertStatCoherence(result);

  // Stesso seed: allowTie esplicito pareggia, playoff e
  // allowTie:false vanno in sudden death e trovano un vincitore.
  const explicitTie = simulateMatch(a, b, { seed, allowTie: true });
  assert.equal(explicitTie.tied, true, 'allowTie:true consente il pareggio');
  assert.deepEqual(explicitTie.score, result.score, 'allowTie:true come stage regular');
  for (const options of [{ stage: 'wildcard' }, { stage: 'playoff' }, { allowTie: false }]) {
    const playoff = simulateMatch(a, b, { seed, ...options });
    assert.equal(playoff.overtime, true, 'stesso seed va in overtime anche ai playoff');
    assert.equal(playoff.tied, false, `niente pareggio con ${JSON.stringify(options)}`);
    assert.ok(playoff.winnerId === a.id || playoff.winnerId === b.id, 'playoff con vincitore');
    assert.ok(playoff.events.filter((event) => event.quarter === 5 && event.type === 'drive').length >= 2,
      'playoff: almeno i due possessi garantiti');
    assertStatCoherence(playoff);
  }
}

// Playoff mai in parita, in nessuno stage.
const playoffStages = ['wildcard', 'divisional', 'conference', 'final', 'playoff'];
for (let i = 0; i < 300; i++) {
  const a = state.teams[i % state.teams.length];
  const b = state.teams[(i + 3) % state.teams.length];
  const result = simulateMatch(a, b, { seed: `playoff-${i}`, stage: playoffStages[i % playoffStages.length] });
  assert.equal(result.tied, false, 'playoff mai in pareggio');
  assert.notEqual(result.score[0], result.score[1], 'playoff con punteggio decisivo');
  assert.equal(result.winnerId, result.score[0] > result.score[1] ? a.id : b.id,
    'vincitore playoff coerente col punteggio');
  assert.equal(result.overtime, result.events.some((event) => event.quarter === 5),
    'overtime playoff coerente con gli eventi');
  if (result.overtime) {
    assert.ok(result.events.filter((event) => event.quarter === 5 && event.type === 'drive').length >= 2,
      'overtime playoff: entrambe le opportunita prima del sudden death');
    assert.ok(!result.events.some((event) => event.quarter < 5 && event.text.startsWith('Fine partita')),
      'playoff: niente Fine partita prima dell overtime');
    assert.ok(result.events.filter((event) => event.quarter === 5)
      .every((event) => clockSeconds(event.clock) <= 600), 'cronometro OT playoff plausibile');
  }
}

console.log(`OK ${matches} partite simulate, pareggio trovato con seed ${tieCase.seed} (${tieCase.result.score.join('-')})`);
console.log(`Media punti totali: ${averageTotal.toFixed(1)} · vittorie casa: ${(homeWins / matches * 100).toFixed(0)}%`);
console.log('Punteggi per tipo:', Object.fromEntries(kinds));
