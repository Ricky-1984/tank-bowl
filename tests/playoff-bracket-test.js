// Tabellone playoff: anteprima teste di serie, avanzamento,
// reseeding semifinali, finale, campione e link box score.
// Esegui: node tests/playoff-bracket-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCareer } from '../src/state/game-state.js';
import { continueSeason, simulateFixture, simulateSeason, standings } from '../src/engine/season.js';
import { playoffBracket } from '../src/ui/components/playoff-bracket.js';

// Prima dei playoff: anteprima dalla classifica attuale.
{
  const state = createCareer({ seed: 'bracket-anteprima' });
  const bracket = playoffBracket(state);
  assert.equal(bracket.projected, true);
  assert.deepEqual(bracket.seeds, standings(state).slice(0, 6).map((row) => row.teamId));
  assert.deepEqual(
    bracket.columns.map((column) => column.title),
    ['Wild Card', 'Semifinali', 'Tank Bowl · Finale'],
  );
  assert.deepEqual(
    bracket.columns[0].matches.map((match) => [match.home.seed, match.away.seed]),
    [[3, 6], [4, 5]],
  );
  assert.deepEqual(
    bracket.columns[1].matches.map((match) => match.home.seed),
    [1, 2],
    'bye per le prime due',
  );
  assert.match(bracket.columns[1].matches[0].away.label, /peggiore rimasta/);
  assert.equal(bracket.champion.team, null);
}

// Playoff in corso e conclusi: risultati, reseeding e campione.
{
  const state = createCareer({ seed: 'bracket-live' });
  let guard = 0;
  while (state.phase === 'regular' && guard++ < 300) {
    const action = continueSeason(state);
    if (action.type === 'user-match') simulateFixture(state, action.fixture);
  }
  assert.equal(state.phase, 'wildcard');
  let bracket = playoffBracket(state);
  assert.equal(bracket.projected, false);
  assert.deepEqual(bracket.seeds, state.playoffs.seeds);
  assert.ok(bracket.columns[0].matches.every((match) => match.fixtureId && !match.played));

  guard = 0;
  while (state.phase === 'wildcard' && guard++ < 40) {
    const action = continueSeason(state);
    if (action.type === 'user-match') simulateFixture(state, action.fixture);
  }
  assert.equal(state.phase, 'semifinal');
  bracket = playoffBracket(state);
  assert.ok(bracket.columns[0].matches.every((match) => match.played && match.score && match.winnerId));
  const semifinalSeeds = bracket.columns[1].matches.map((match) => [match.home.seed, match.away.seed]);
  assert.deepEqual(semifinalSeeds.map(([home]) => home), [1, 2]);
  assert.ok(semifinalSeeds[0][1] > semifinalSeeds[1][1], 'n.1 contro peggiore rimasta');

  simulateSeason(state);
  bracket = playoffBracket(state);
  assert.equal(state.phase, 'season-end');
  assert.ok(bracket.columns.every((column) => column.matches.every((match) => match.played)));
  assert.equal(bracket.columns[2].matches[0].winnerId, state.playoffs.championId);
  assert.equal(bracket.champion.teamId, state.playoffs.championId);
}

// UI: terzo tab Playoff, aperto quando i playoff sono iniziati;
// bracket accessibile, scorrevole su mobile, link box score.
const [league, component, tabs, css] = await Promise.all([
  readFile(new URL('../src/ui/pages/league.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/ui/components/playoff-bracket.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/ui/components/tabs.js', import.meta.url), 'utf8'),
  readFile(new URL('../assets/css/season.css', import.meta.url), 'utf8'),
]);
assert.match(league, /label: 'Playoff'/);
assert.match(league, /initialIndex: playoffsStarted \? 2 : 0/);
assert.match(league, /renderPlayoffBracket\(state, teamRosterHref\)/);
assert.match(component, /Anteprima in base alla classifica attuale/);
assert.match(component, /#\/partita\/\$\{match\.fixtureId\}/);
assert.match(component, /aria-label', 'Tabellone playoff scorrevole'/);
assert.match(component, /bracket-winner/);
assert.match(component, /bracket-user/);
assert.match(tabs, /initialIndex = 0/);
assert.match(css, /\.playoff-bracket \{[^}]*grid-template-columns: repeat\(4,/);
assert.match(css, /\.bracket-wrap \{[^}]*overflow-x: auto;[^}]*scroll-snap-type: x proximity/);
assert.match(css, /@media \(max-width: 700px\)/);
assert.match(css, /\.bracket-box-link \{[^}]*min-height: 44px/);
console.log('playoff-bracket-test: PASS');
