// Tabellone playoff lega32: 14 qualificate, sette per Conference,
// bye alla n. 1, Wild Card 2-7/3-6/4-5, Divisional con reseeding,
// Conference Finals e Tank Bowl neutro.
// Esegui: node tests/playoff-bracket-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { playoffBracket } from '../src/ui/components/playoff-bracket.js';

const CONFERENCES = ['levante', 'ponente'];
const DIVISIONS = ['est', 'nord', 'sud', 'ovest'];

function makeTeams() {
  return CONFERENCES.flatMap((conference) =>
    Array.from({ length: 16 }, (_, index) => ({
      id: `${conference}-${index + 1}`,
      city: conference === 'levante' ? 'Levante' : 'Ponente',
      name: `Squadra ${index + 1}`,
      conference,
      division: DIVISIONS[index % 4],
      color: '#008e97',
      accent: '#f26a21',
      logo: '🏈',
      roster: [],
    })));
}

function fixture(id, stage, conference, homeSeed, awaySeed, winnerSeed = null) {
  const homeId = `${conference}-${homeSeed}`;
  const awayId = `${conference}-${awaySeed}`;
  return {
    id,
    stage,
    conference,
    homeId,
    awayId,
    homeSeed,
    awaySeed,
    played: winnerSeed !== null,
    score: winnerSeed === null ? null : winnerSeed === homeSeed ? [27, 20] : [17, 24],
    winnerId: winnerSeed === null ? null : `${conference}-${winnerSeed}`,
  };
}

function baseState() {
  return {
    season: 2026,
    phase: 'regular',
    week: 18,
    userTeamId: 'levante-1',
    teams: makeTeams(),
    schedule: [],
    playoffs: { seedsByConference: { levante: [], ponente: [] }, seeds: [], championId: null },
  };
}

const seedsByConference = {
  levante: Array.from({ length: 7 }, (_, index) => `levante-${index + 1}`),
  ponente: Array.from({ length: 7 }, (_, index) => `ponente-${index + 1}`),
};

// Anteprima: sette provvisorie per Conference dai soli standings +
// campi squadra, bye e accoppiamenti Wild Card corretti.
{
  const state = baseState();
  const bracket = playoffBracket(state);
  assert.equal(bracket.projected, true);
  assert.equal(bracket.seeds.length, 14);
  assert.equal(bracket.seedsByConference.levante.length, 7);
  assert.equal(bracket.seedsByConference.ponente.length, 7);
  assert.ok(bracket.seedsByConference.levante.every((id) => id.startsWith('levante-')));
  assert.ok(bracket.seedsByConference.ponente.every((id) => id.startsWith('ponente-')));
  assert.deepEqual(
    bracket.columns.map((column) => column.stage),
    ['wildcard', 'divisional', 'conference', 'final'],
  );
  for (const conference of bracket.conferences) {
    assert.equal(conference.bye.seed, 1);
    assert.deepEqual(
      conference.wildcard.map((match) => [match.home.seed, match.away.seed]),
      [[2, 7], [3, 6], [4, 5]],
    );
    assert.deepEqual(
      conference.divisional.map((match) => match.home.seed),
      [1, null],
      'bye n. 1 ai Divisional, altra vincente da decidere',
    );
    assert.match(conference.divisional[0].away.label, /Peggiore vincente WC/);
  }
  assert.equal(bracket.final.neutral, true);
  assert.equal(bracket.champion.team, null);
}

// Ufficiale + reseeding: Levante vincono 7, 3 e 5, quindi
// Divisional 1-7 e 3-5. Ponente vincono 2, 6 e 4: 1-6 e 2-4.
{
  const state = baseState();
  state.phase = 'divisional';
  state.playoffs = {
    seedsByConference,
    seeds: [...seedsByConference.levante, ...seedsByConference.ponente],
    championId: null,
  };
  state.schedule = [
    fixture('l-wc-1', 'wildcard', 'levante', 2, 7, 7),
    fixture('l-wc-2', 'wildcard', 'levante', 3, 6, 3),
    fixture('l-wc-3', 'wildcard', 'levante', 4, 5, 5),
    fixture('p-wc-1', 'wildcard', 'ponente', 2, 7, 2),
    fixture('p-wc-2', 'wildcard', 'ponente', 3, 6, 6),
    fixture('p-wc-3', 'wildcard', 'ponente', 4, 5, 4),
  ];
  let bracket = playoffBracket(state);
  assert.equal(bracket.projected, false);
  assert.deepEqual(bracket.seedsByConference, seedsByConference);
  assert.deepEqual(
    bracket.conferences[0].divisional.map((match) => [match.home.seed, match.away.seed]),
    [[1, 7], [3, 5]],
    'reseeding Levante: n.1 contro peggiore rimasta',
  );
  assert.deepEqual(
    bracket.conferences[1].divisional.map((match) => [match.home.seed, match.away.seed]),
    [[1, 6], [2, 4]],
    'reseeding Ponente',
  );

  // Divisional e Conference Finals giocate: finale neutra tra
  // campione Levante n. 7 e campione Ponente n. 2.
  state.phase = 'final';
  state.schedule.push(
    fixture('l-div-1', 'divisional', 'levante', 1, 7, 7),
    fixture('l-div-2', 'divisional', 'levante', 3, 5, 3),
    fixture('p-div-1', 'divisional', 'ponente', 1, 6, 1),
    fixture('p-div-2', 'divisional', 'ponente', 2, 4, 2),
    fixture('l-conf', 'conference', 'levante', 3, 7, 7),
    fixture('p-conf', 'conference', 'ponente', 1, 2, 2),
  );
  bracket = playoffBracket(state);
  assert.deepEqual(
    [bracket.final.home.seed, bracket.final.away.seed],
    [7, 2],
  );
  assert.equal(bracket.final.home.conference, 'levante');
  assert.equal(bracket.final.away.conference, 'ponente');
  assert.equal(bracket.final.neutral, true);

  state.phase = 'season-end';
  state.playoffs.championId = 'levante-7';
  state.schedule.push({
    id: 'tank-bowl',
    stage: 'final',
    conference: null,
    homeId: 'levante-7',
    awayId: 'ponente-2',
    homeSeed: 7,
    awaySeed: 2,
    played: true,
    score: [31, 28],
    winnerId: 'levante-7',
  });
  bracket = playoffBracket(state);
  assert.equal(bracket.final.winnerId, 'levante-7');
  assert.equal(bracket.champion.teamId, 'levante-7');
  assert.equal(bracket.champion.seed, 7);
  assert.equal(bracket.champion.conference, 'levante');
}

// Fallback lista piatta da 14, raggruppata per conference squadra.
{
  const state = baseState();
  state.phase = 'wildcard';
  state.playoffs = {
    seeds: [...seedsByConference.ponente, ...seedsByConference.levante],
    championId: null,
  };
  const bracket = playoffBracket(state);
  assert.equal(bracket.projected, false);
  assert.deepEqual(bracket.seedsByConference, seedsByConference);
}

// UI: tab Lega Division/Conference/Calendario/Playoff, Playoff
// aperto a playoff iniziati; bracket accessibile e CSS anti-scroll.
const [league, home, component, css] = await Promise.all([
  readFile(new URL('../src/ui/pages/league.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/ui/pages/home.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/ui/components/playoff-bracket.js', import.meta.url), 'utf8'),
  readFile(new URL('../assets/css/season.css', import.meta.url), 'utf8'),
]);
for (const label of ['Division', 'Conference', 'Calendario', 'Playoff']) {
  assert.match(league, new RegExp(`label: '${label}'`));
}
assert.match(league, /initialIndex: playoffsStarted \? 3 : 0/);
assert.match(league, /\['wildcard', 'divisional', 'conference', 'final', 'season-end'\]/);
assert.match(league, /Squadre \$\{userDivision\}/);
assert.match(league, /Solo sfide \$\{userDivision\}/);
assert.match(league, /playoff-cutline-row/);
assert.match(home, /seed provvisorio/);
assert.match(home, /bye Wild Card/);
assert.match(home, /home-division-list/);
assert.match(component, /14 qualificate, sette per Conference/);
assert.match(component, /Tank Bowl · campo neutro/);
assert.match(component, /#\/partita\/\$\{match\.fixtureId\}/);
assert.match(component, /aria-label', 'Tabellone playoff scorrevole'/);
assert.match(css, /\.divisions-columns \{[^}]*grid-template-columns: repeat\(2,/);
assert.match(css, /\.division-grid \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
assert.match(css, /\.conference-grid \{[^}]*grid-template-columns: repeat\(2,/);
assert.match(css, /\.playoff-cutline-row td/);
assert.match(css, /\.bracket-wrap \{[^}]*overflow-x: auto;[^}]*scroll-snap-type: x proximity/);
console.log('playoff-bracket-test: PASS');
