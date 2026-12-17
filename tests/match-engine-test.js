// Test motore: determinismo, punteggi plausibili, tipi di punteggio.
// Esegui: node tests/match-engine-test.js
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { simulateMatch } from '../src/engine/match-engine.js';

const state = createCareer({ seed: 'test' });
assert.equal(state.teams.length, 10, 'lega da 10 squadre');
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
  const a = state.teams[i % 10];
  const b = state.teams[(i + 3) % 10];
  const result = simulateMatch(a, b, { seed: `sim-${i}` });
  assert.notEqual(result.score[0], result.score[1], 'niente pareggi');
  assert.ok(result.score[0] >= 0 && result.score[0] <= 70, `punteggio casa plausibile: ${result.score[0]}`);
  assert.ok(result.score[1] >= 0 && result.score[1] <= 70, `punteggio ospiti plausibile: ${result.score[1]}`);
  totalPoints += result.score[0] + result.score[1];
  if (result.winnerId === a.id) homeWins++;
  for (const event of result.events) {
    if (event.scoring) kinds.set(event.scoring.kind, (kinds.get(event.scoring.kind) ?? 0) + 1);
  }
}
const averageTotal = totalPoints / matches;
assert.ok(averageTotal >= 32 && averageTotal <= 58, `media punti totali plausibile: ${averageTotal.toFixed(1)}`);
for (const kind of ['touchdown', 'field-goal', 'extra-point', 'safety', 'pick-six']) {
  assert.ok((kinds.get(kind) ?? 0) > 0, `tipo di punteggio presente: ${kind}`);
}
console.log(`OK ${matches} partite simulate`);
console.log(`Media punti totali: ${averageTotal.toFixed(1)} · vittorie casa: ${(homeWins / matches * 100).toFixed(0)}%`);
console.log('Punteggi per tipo:', Object.fromEntries(kinds));
