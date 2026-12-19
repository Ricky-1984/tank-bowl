// Test fase 2 stagione: calendario, classifica, playoff, Continua,
// box score salvati, statistiche accumulate e nuova stagione.
// Esegui: node tests/season-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { exportSave, importSave } from '../src/state/save-load.js';
import {
  bestMatchPlayer, continueSeason, createSchedule, ensureSeason, fixtureBoxScore,
  nextAction, simulateFixture, simulateSeason, standings, startNextSeason,
} from '../src/engine/season.js';
import { formatWinPercentage } from '../src/ui/pages/league.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Calendario: 18 giornate, 5 partite a giornata, andata/ritorno.
const ids = Array.from({ length: 10 }, (_, i) => `t${i}`);
const schedule = createSchedule(ids, 2026);
assert.equal(schedule.length, 90);
for (let round = 1; round <= 18; round++) {
  const fixtures = schedule.filter((fixture) => fixture.round === round);
  assert.equal(fixtures.length, 5, `giornata ${round}`);
  assert.equal(new Set(fixtures.flatMap((f) => [f.homeId, f.awayId])).size, 10);
}
for (const id of ids) {
  assert.equal(schedule.filter((f) => f.homeId === id).length, 9, `${id} casa`);
  assert.equal(schedule.filter((f) => f.awayId === id).length, 9, `${id} trasferta`);
}
const pairCounts = new Map();
for (const fixture of schedule) {
  const key = [fixture.homeId, fixture.awayId].sort().join('-');
  pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
}
assert.equal(pairCounts.size, 45);
assert.ok([...pairCounts.values()].every((count) => count === 2));

// Continua non salta la partita utente; dopo averla giocata simula
// le altre quattro e avanza alla giornata successiva.
{
  const state = createCareer({ seed: 'continua' });
  assert.equal(state.schedule.length, 90);
  assert.equal(nextAction(state).type, 'advance-day');
  const action = continueSeason(state, { jump: true });
  assert.equal(action.type, 'user-match');
  assert.equal(state.schedule.filter((fixture) => fixture.played).length, 4, 'domenica CPU giocate prima del posticipo utente');
  simulateFixture(state, action.fixture);
  assert.equal(action.fixture.played, true);
  assert.ok(action.fixture.boxScore.teams.length === 2, 'box score salvato');
  assert.ok(fixtureBoxScore(action.fixture).playerStats[0][0].passAttempts >= 0);
  let advanced = null;
  for (let i = 0; i < 10 && state.week < 2; i++) advanced = continueSeason(state);
  assert.equal(advanced.type, 'advanced');
  assert.equal(state.week, 2);
  assert.equal(state.schedule.filter((fixture) => fixture.round === 1 && fixture.played).length, 5);
  assert.ok(state.inbox.some((message) => message.kind === 'result'));
  const roundMessage = state.inbox.find((message) => message.kind === 'round');
  assert.ok(roundMessage, 'messaggio altri risultati presente');
  // Una partita per riga, niente elenco unito con " · ".
  assert.doesNotMatch(roundMessage.body, / · /);
  assert.ok(roundMessage.body.split('\n').length >= 4,
    `una riga per partita: ${roundMessage.body}`);
  assert.ok(roundMessage.body.split('\n').every((line) => / \d+–\d+ /.test(line)),
    'ogni riga è una partita col punteggio');
  // Registrazione idempotente: niente doppie statistiche.
  const gamesBefore = state.teams[0].roster.reduce((sum, p) => sum + (p.seasonStats.games ?? 0), 0);
  assert.equal(simulateFixture(state, action.fixture), null);
  assert.equal(state.teams[0].roster.reduce((sum, p) => sum + (p.seasonStats.games ?? 0), 0), gamesBefore);
}

// Messaggi partita: recap e migliore in campo sempre; spettatori
// e dettaglio incassi solo quando l'utente gioca in casa.
{
  const homeState = createCareer({ seed: 'recap-casa' });
  const homeFixture = homeState.schedule.find((fixture) => fixture.homeId === homeState.userTeamId);
  const homeResult = simulateFixture(homeState, homeFixture);
  const homeMessage = homeState.inbox.find((message) => message.kind === 'result');
  const best = bestMatchPlayer(homeResult, homeFixture.winnerId);
  assert.ok(homeMessage.fixtureId, 'link box score conservato nel messaggio');
  assert.match(homeMessage.body, /Recap: (vittoria|sconfitta)/i);
  assert.match(homeMessage.body, /yard totali \(\d+ passate, \d+ corse\)/);
  assert.ok(homeMessage.body.includes(`Migliore in campo: ${best.name} (${best.role},`),
    'migliore in campo dal box score');
  assert.match(homeMessage.body, /Partita in casa: [\d.]+ spettatori su [\d.]+ posti \(\d+% di capienza\), biglietto a \d+ €/);
  assert.match(homeMessage.body, /Incassi partita:\n• Biglietti: [\d,]+ M€\n• Merchandising: [\d,]+ M€\n• Ristoranti e bar: [\d,]+ M€/);
  assert.match(homeMessage.body, /Totale entrate: [\d,]+ M€ · Costi organizzazione: −[\d,]+ M€ · Netto partita: [\d,]+ M€/);
  const userLedger = homeState.teams.find((team) => team.id === homeState.userTeamId).finance.ledger;
  const ticketEntry = userLedger.find((entry) => entry.kind === 'biglietti');
  assert.ok(homeMessage.body.includes(ticketEntry.label.match(/\(([\d.]+) spettatori\)/)[1]),
    'spettatori messaggio = ledger');
  assert.ok(homeMessage.body.includes(`Biglietti: ${ticketEntry.amount.toLocaleString('it-IT', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })} M€`), 'incasso biglietti messaggio = ledger');

  const awayState = createCareer({ seed: 'recap-trasferta' });
  const awayFixture = awayState.schedule.find((fixture) => fixture.awayId === awayState.userTeamId);
  simulateFixture(awayState, awayFixture);
  const awayMessage = awayState.inbox.find((message) => message.kind === 'result');
  assert.match(awayMessage.body, /Recap:/);
  assert.match(awayMessage.body, /Migliore in campo:/);
  assert.doesNotMatch(awayMessage.body, /Partita in casa:|Incassi partita:|spettatori su/);
}

// Migrazione salvataggio fase 1 senza calendario.
{
  const old = createCareer({ seed: 'vecchio' });
  delete old.schedule;
  delete old.playoffs;
  delete old.history;
  old.phase = 'preseason';
  old.teams[0].wins = 99;
  old.teams[0].roster[0].seasonStats = { games: 7, passYards: 999 };
  ensureSeason(old);
  assert.equal(old.schedule.length, 90);
  assert.equal(old.phase, 'regular');
  assert.equal(old.teams[0].wins, 0);
  assert.deepEqual(old.teams[0].roster[0].seasonStats, {});
}

// Stagioni complete simulate in massa.
let champions = new Map();
let userPlayoffs = 0;
let totalPoints = 0;
let totalGames = 0;
const seasons = 24;
for (let i = 0; i < seasons; i++) {
  const state = createCareer({ seed: `stagione-${i}` });
  simulateSeason(state);
  assert.equal(state.phase, 'season-end');
  assert.equal(state.schedule.length, 95, '90 regular + 2 wild card + 2 semifinali + finale');
  assert.ok(state.schedule.every((fixture) => fixture.played && fixture.boxScore));
  const table = standings(state);
  assert.equal(table.reduce((sum, row) => sum + row.wins, 0), 90);
  assert.equal(table.reduce((sum, row) => sum + row.losses, 0), 90);
  assert.ok(table.every((row) => row.played === 18));
  assert.deepEqual(state.playoffs.seeds, table.slice(0, 6).map((row) => row.teamId));
  const wildcard = state.schedule.filter((fixture) => fixture.stage === 'wildcard');
  assert.deepEqual(wildcard.map((f) => [f.homeSeed, f.awaySeed]), [[3, 6], [4, 5]]);
  const semifinals = state.schedule.filter((fixture) => fixture.stage === 'semifinal');
  assert.deepEqual(semifinals.map((f) => f.homeSeed), [1, 2], 'bye prime due');
  // Messaggi playoff con più partite: una partita per riga.
  const wildcardMessage = state.inbox.find((message) => message.id === `playoff-${state.season}`);
  assert.ok(wildcardMessage.body.endsWith(wildcard.map((fixture) => {
    const home = state.teams.find((team) => team.id === fixture.homeId);
    const away = state.teams.find((team) => team.id === fixture.awayId);
    return `${`${home.city} ${home.name}`.trim()} – ${`${away.city} ${away.name}`.trim()}`;
  }).join('\n')), `Wild Card una per riga: ${wildcardMessage.body}`);
  const semifinalMessage = state.inbox.find((message) => message.title === 'Semifinali pronte');
  assert.equal(semifinalMessage.body.split('\n').length, 2,
    `semifinali una per riga: ${semifinalMessage.body}`);
  assert.doesNotMatch(semifinalMessage.body, / · /);
  const final = state.schedule.find((fixture) => fixture.stage === 'final');
  assert.equal(final.winnerId, state.playoffs.championId);
  assert.equal(final.neutralVenue, true, 'finale in campo neutro');
  champions.set(final.winnerId, (champions.get(final.winnerId) ?? 0) + 1);
  if (state.playoffs.seeds.includes(state.userTeamId)) userPlayoffs++;
  for (const fixture of state.schedule) {
    totalPoints += fixture.score[0] + fixture.score[1];
    totalGames++;
  }
  // Statistiche stagionali accumulate: QB titolari con partite reali.
  // Fase 3: un QB titolare puo saltare partite per infortunio; il
  // reparto nel complesso copre comunque tutte le 18 giornate.
  assert.ok(state.teams.every((team) => team.roster
    .filter((p) => p.role === 'QB')
    .reduce((sum, p) => sum + (p.seasonStats.starts ?? 0), 0) >= 18));
  // Salvataggio completo ricaricabile con box score.
  const loaded = importSave(exportSave(state));
  assert.equal(loaded.schedule.filter((fixture) => fixture.boxScore).length, 95);
  // Nuova stagione base.
  const agesBefore = new Map(state.teams[0].roster.map((p) => [p.id, p.age]));
  assert.equal(startNextSeason(state), true);
  assert.equal(state.season, 2027);
  assert.equal(state.phase, 'regular');
  assert.equal(state.week, 1);
  assert.equal(state.schedule.length, 90);
  assert.ok(state.schedule.every((fixture) => !fixture.played));
  assert.equal(state.history.length, 1);
  // Fase 4: la rosa cambia in offseason; chi resta invecchia di 1 anno.
  assert.ok(state.teams[0].roster.some((p) => agesBefore.get(p.id) === p.age - 1));
  assert.deepEqual(state.teams[0].roster[0].seasonStats, {});
  assert.ok(Object.values(state.teams[0].roster[0].careerStats ?? {}).some((value) => value > 0)
    || state.teams[0].roster.some((p) => Object.values(p.careerStats ?? {}).some((value) => value > 0)));
}
const avgPoints = totalPoints / totalGames;
assert.ok(avgPoints > 36 && avgPoints < 50, `media punti ${avgPoints}`);

// UI stagione: Continua, inbox, classifica/calendario, box score salvato.
const home = read('src/ui/pages/home.js');
const league = read('src/ui/pages/league.js');
const match = read('src/ui/pages/match.js');
const app = read('src/ui/app.js');
const css = read('assets/css/season.css');
assert.doesNotMatch(home, /continueButton|runContinue/);
assert.match(app, /header-continue/);
assert.doesNotMatch(home, /Segna tutti|Segna come letto/);
assert.match(app, /\['inbox', 'Inbox'/);
assert.match(league, /Classifica stagione/);
assert.equal(formatWinPercentage(12, 6), '.667');
assert.equal(formatWinPercentage(18, 0), '1.000');
assert.equal(formatWinPercentage(0, 18), '.000');
assert.equal(formatWinPercentage(0, 0), '.000');
assert.match(league, /\{ label: 'PCT', description: 'Percentuale vittorie' \}/);
assert.match(league, /label: 'Calendario'/);
assert.match(league, /Playoff/);
assert.match(match, /recordFixtureResult/);
assert.match(match, /renderSavedBoxScore/);
assert.doesNotMatch(match, /Partita di prova|opponent/);
assert.match(app, /renderStatistics/);
assert.match(app, /id === 'partita' && param/);
assert.doesNotMatch(css, /\.continue-button|\.continue-actions/);
assert.match(css, /@media \(max-width: 640px\)/);

console.log(`OK stagione: ${seasons} stagioni simulate, ${totalGames} partite, media punti ${avgPoints.toFixed(1)}`);
console.log(`Campioni per squadra: ${[...champions.entries()].map(([id, n]) => `${id}:${n}`).join(' ')} · utente ai playoff ${userPlayoffs}/${seasons}`);
