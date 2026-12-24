// Test scheda riassuntiva: coerenza squadre/giocatori e accumulo stagione.
// Esegui: node tests/box-score-test.js
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { simulateMatch, applyPlayerMatchStats } from '../src/engine/match-engine.js';
import { readFileSync } from 'node:fs';

// Identità visiva sulle superfici partita/giocatore/mercato:
// regressioni statiche (kit/caschi/monogrammi, scelta divisa,
// banner nel kit di chi segna, presentazione draft/free agency).
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const boxScore = read('../src/ui/components/box-score.js');
assert.match(boxScore, /box-score-identity/);
assert.match(boxScore, /helmetSvg\(team, type\)/);
assert.match(boxScore, /monogramSvg\(team\)/);
assert.match(boxScore, /wordmarkHtml\(team\)/);
assert.match(boxScore, /ensureTeamIdentity\(team\)/);
const match = read('../src/ui/pages/match.js');
assert.match(match, /matchKits\(home, away, \{[\s\S]*neutral: fixture\.stage === 'final'/);
assert.match(match, /homeSeed: fixture\.homeSeed/);
assert.match(match, /forceAlternateTeamId: kitChoice === 'alternate' \? state\.userTeamId : null/);
assert.match(match, /name="kit-choice" value="auto"/);
assert.match(match, /name="kit-choice" value="alternate"/);
assert.match(match, /Automatica/);
assert.match(match, /Alternativa/);
assert.match(match, /match-matchup/);
assert.match(match, /score-helmet-art/);
assert.match(match, /score-banner-kit/);
assert.match(match, /kitColor\(sideKit\?\.colors/);
const market = read('../src/ui/pages/market.js');
assert.match(market, /presentSigning\(team, result\.player, state\.season/);
assert.match(market, /presentSigning\(team, player, state\.season/);
assert.match(market, /market-signing-dialog/);
assert.match(market, /kitSvg\(team, 'home', \{ \.\.\.kitOptions, view: 'back' \}\)/);
const player = read('../src/ui/pages/player.js');
assert.match(player, /player-kit-strip/);
assert.match(player, /view: 'front'/);
assert.match(player, /view: 'back'/);
assert.match(player, /championPatchSeason/);
assert.match(player, /isCaptain\(team, player\)/);
const compare = read('../src/ui/components/player-compare.js');
assert.match(compare, /compare-kit/);
assert.match(compare, /helmetSvg\(info\.team, 'home'\)/);

const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] ?? 0), 0);

let totalPoints = 0;
const matches = 300;
for (let i = 0; i < matches; i++) {
  const state = createCareer({ seed: `box-${i}` });
  const [home, away] = state.teams;
  const result = simulateMatch(home, away, { seed: `box-match-${i}` });
  totalPoints += result.score[0] + result.score[1];
  assert.equal(result.playerStats.length, 2);
  result.stats.forEach((teamStats, index) => {
    const rows = result.playerStats[index];
    assert.ok(rows.length >= 15, 'prestazioni individuali presenti');
    assert.equal(sum(rows, 'passAttempts'), teamStats.passAttempts);
    assert.equal(sum(rows, 'passCompletions'), teamStats.passCompletions);
    assert.equal(sum(rows, 'passYards'), teamStats.passYards);
    assert.equal(sum(rows, 'receivingYards'), teamStats.passYards);
    assert.equal(sum(rows, 'receptions'), teamStats.passCompletions);
    assert.equal(sum(rows, 'rushAttempts'), teamStats.rushAttempts);
    assert.equal(sum(rows, 'rushYards'), teamStats.runYards);
    assert.equal(sum(rows, 'interceptionsThrown'), teamStats.interceptionsThrown);
    assert.equal(sum(rows, 'fumblesLost'), teamStats.fumblesLost);
    assert.equal(sum(rows, 'fieldGoalsMade'), teamStats.fieldGoals);
    assert.equal(sum(rows, 'fieldGoalsAttempted'), teamStats.fieldGoalAttempts);
    assert.equal(sum(rows, 'extraPointsMade'), teamStats.extraPoints);
    assert.equal(sum(rows, 'punts'), teamStats.punts);
    assert.equal(sum(rows, 'puntYards'), teamStats.puntYards);
    assert.equal(sum(rows, 'defensiveTouchdowns'), teamStats.defensiveTouchdowns);
    assert.equal(sum(rows, 'safeties'), teamStats.safeties);
    // Touchdown offensivi = passati + corsi; totale con i difensivi.
    assert.equal(
      sum(rows, 'passTouchdowns') + sum(rows, 'rushTouchdowns') + sum(rows, 'defensiveTouchdowns'),
      teamStats.touchdowns,
    );
    assert.equal(sum(rows, 'receivingTouchdowns'), sum(rows, 'passTouchdowns'));
    // Sack difensivi = sack subiti dagli avversari.
    assert.equal(sum(rows, 'sacks'), result.stats[1 - index].sacksTaken);
    assert.equal(sum(rows, 'interceptions'), result.stats[1 - index].interceptionsThrown);
    assert.equal(teamStats.totalYards, teamStats.passYards + teamStats.runYards);
    // Ogni nome in cronaca/statistiche esiste in rosa.
    const rosterIds = new Set(state.teams[index].roster.map((player) => player.id));
    for (const row of rows) assert.ok(rosterIds.has(row.playerId));
  });

  if (i === 0) {
    const again = simulateMatch(home, away, { seed: `box-match-${i}` });
    assert.deepEqual(again.playerStats, result.playerStats, 'stesso seed, stesse prestazioni');
    applyPlayerMatchStats(state.teams, result);
    const qbRow = result.playerStats[0].find((row) => row.passAttempts > 0);
    const qb = home.roster.find((player) => player.id === qbRow.playerId);
    assert.equal(qb.seasonStats.games, 1);
    assert.equal(qb.seasonStats.passYards, qbRow.passYards);
    assert.equal(qb.seasonStats.passTouchdowns, qbRow.passTouchdowns);
  }
}
const average = totalPoints / matches;
assert.ok(average >= 36 && average <= 50, `bilanciamento invariato: ${average.toFixed(1)}`);
console.log(`OK box score coerente su ${matches} partite · media punti ${average.toFixed(1)}`);
