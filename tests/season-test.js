// Test fase 2 stagione: calendario, classifica, playoff, Continua,
// box score salvati, statistiche accumulate e nuova stagione.
// Esegui: node tests/season-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer, userSlotForSeed } from '../src/state/game-state.js';
import { exportSave, importSave } from '../src/state/save-load.js';
import {
  bestMatchPlayer, continueSeason, createSchedule, ensureSeason, fixtureBoxScore,
  nextAction, simulateFixture, simulateSeason, standings, startNextSeason,
} from '../src/engine/season.js';
import { formatWinPercentage } from '../src/ui/pages/league.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Calendario NFL: 32 squadre, 272 partite, 17 a squadra in 18
// settimane con bye, 8/9 in casa, settimana 18 di divisione.
{
  const state = createCareer({ seed: 'calendario-32' });
  const schedule = state.schedule;
  assert.equal(state.teams.length, 32);
  assert.equal(schedule.length, 272);
  for (let round = 1; round <= 18; round++) {
    const fixtures = schedule.filter((fixture) => fixture.round === round);
    assert.ok(fixtures.length >= 12 && fixtures.length <= 16, `settimana ${round}`);
    assert.equal(new Set(fixtures.flatMap((f) => [f.homeId, f.awayId])).size, fixtures.length * 2);
  }
  for (const team of state.teams) {
    const games = schedule.filter((f) => f.homeId === team.id || f.awayId === team.id);
    assert.equal(games.length, 17, `${team.id} partite`);
    assert.ok([8, 9].includes(games.filter((f) => f.homeId === team.id).length), `${team.id} casa`);
    assert.equal(new Set(games.map((f) => f.round)).size, 17, `${team.id} una bye`);
  }
  const byId = new Map(state.teams.map((team) => [team.id, team]));
  assert.ok(schedule.filter((f) => f.round === 18).every((f) => {
    const home = byId.get(f.homeId); const away = byId.get(f.awayId);
    return home.conference === away.conference && home.division === away.division;
  }), 'settimana 18 sole divisioni');
  // Posizione utente casuale all'avvio e fissa: stesso seed stesso
  // slot, seed diversi coprono più slot.
  const slots = new Set();
  for (let i = 0; i < 200; i++) slots.add(userSlotForSeed(`slot-${i}`).slot);
  assert.ok(slots.size >= 24, `slot utente variati: ${slots.size}`);
  assert.equal(createCareer({ seed: 'slot-fisso' }).teams[0].slot,
    userSlotForSeed('slot-fisso').slot);
}

// Continua non salta la partita utente; dopo averla giocata simula
// le altre quattro e avanza alla giornata successiva.
{
  const state = createCareer({ seed: 'continua' });
  assert.equal(state.schedule.length, 272);
  assert.equal(nextAction(state).type, 'advance-day');
  const action = continueSeason(state, { jump: true });
  assert.equal(action.type, 'user-match');
  assert.equal(state.schedule.filter((fixture) => fixture.played).length,
    state.schedule.filter((fixture) => fixture.date < action.fixture.date).length,
    'CPU dei giorni precedenti giocate, mai oltre la partita utente');
  simulateFixture(state, action.fixture);
  assert.equal(action.fixture.played, true);
  assert.ok(action.fixture.boxScore.teams.length === 2, 'box score salvato');
  assert.ok(fixtureBoxScore(action.fixture).playerStats[0][0].passAttempts >= 0);
  let advanced = null;
  for (let i = 0; i < 14 && state.week <= action.fixture.round; i++) advanced = continueSeason(state);
  assert.equal(advanced.type, 'advanced');
  assert.ok(state.week > action.fixture.round, 'settimana chiusa e avanzata');
  assert.ok(state.schedule.filter((fixture) => fixture.round === action.fixture.round).every((fixture) => fixture.played));
  assert.ok(state.inbox.some((message) => message.kind === 'result'));
  const roundMessage = state.inbox
    .filter((message) => message.kind === 'round')
    .sort((a, b) => b.body.split('\n').length - a.body.split('\n').length)[0];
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
  assert.match(homeMessage.body, /Recap: (vittoria|sconfitta|pareggio)/i);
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
  assert.equal(old.schedule.length, 272);
  assert.equal(old.phase, 'regular');
  assert.equal(old.teams[0].wins, 0);
  assert.deepEqual(old.teams[0].roster[0].seasonStats, {});
}

// Stagioni complete simulate in massa.
let champions = new Map();
let userPlayoffs = 0;
let totalPoints = 0;
let totalGames = 0;
const seasons = 6;
for (let i = 0; i < seasons; i++) {
  const state = createCareer({ seed: `stagione-${i}` });
  simulateSeason(state);
  assert.equal(state.phase, 'season-end');
  assert.equal(state.schedule.length, 285, '272 regular + 6 Wild Card + 4 Divisional + 2 finali conferenza + finale');
  assert.ok(state.schedule.every((fixture) => fixture.played && fixture.boxScore));
  const table = standings(state);
  const tiedGames = state.schedule.filter((f) => f.stage === 'regular' && !f.winnerId).length;
  assert.equal(table.reduce((sum, row) => sum + row.wins, 0), 272 - tiedGames);
  assert.equal(table.reduce((sum, row) => sum + row.losses, 0), 272 - tiedGames);
  assert.equal(table.reduce((sum, row) => sum + (row.ties ?? 0), 0), tiedGames * 2);
  assert.ok(table.every((row) => row.played === 17));
  assert.equal(state.playoffs.seeds.length, 14);
  assert.equal(new Set(state.playoffs.seeds).size, 14);
  for (const conference of ['levante', 'ponente']) {
    assert.equal(state.playoffs.seedsByConference[conference].length, 7);
    const divisionWinners = table.filter((row) => row.conference === conference && row.divisionRank === 1).map((row) => row.teamId);
    assert.deepEqual(new Set(state.playoffs.seedsByConference[conference].slice(0, 4)), new Set(divisionWinners),
      `${conference}: seed 1-4 vincitrici divisione`);
  }
  const wildcard = state.schedule.filter((fixture) => fixture.stage === 'wildcard');
  assert.deepEqual(wildcard.map((f) => [f.conference, f.homeSeed, f.awaySeed]), [
    ['levante', 2, 7], ['ponente', 2, 7], ['levante', 3, 6],
    ['ponente', 3, 6], ['levante', 4, 5], ['ponente', 4, 5],
  ]);
  const divisional = state.schedule.filter((fixture) => fixture.stage === 'divisional');
  assert.equal(divisional.length, 4);
  assert.deepEqual(divisional.filter((f) => f.homeSeed === 1).map((f) => f.conference).sort(), ['levante', 'ponente'], 'bye solo n.1, reseeding');
  assert.equal(state.schedule.filter((fixture) => fixture.stage === 'conference').length, 2);
  assert.ok(state.schedule.filter((fixture) => fixture.stage !== 'regular').every((fixture) => fixture.winnerId), 'playoff mai pareggio');
  // Messaggi playoff con più partite: una partita per riga.
  const wildcardMessage = state.inbox.find((message) => message.id === `playoff-${state.season}`);
  assert.equal(wildcardMessage.body.split('\n').filter((line) => /n\. \d/.test(line)).length, 6,
    `Wild Card una per riga: ${wildcardMessage.body}`);
  const divisionalMessage = state.inbox.find((message) => message.title === 'Divisional pronti');
  assert.equal(divisionalMessage.body.split('\n').length, 4,
    `Divisional una per riga: ${divisionalMessage.body}`);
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
  // reparto nel complesso copre comunque tutte le 17 partite.
  // Dai box score, non dalla rosa finale: un QB titolare scambiato
  // a metà stagione porta le sue presenze nella nuova squadra.
  assert.ok(state.schedule.filter((fixture) => fixture.stage === 'regular')
    .every((fixture) => fixtureBoxScore(fixture).playerStats
      .every((rows) => rows.filter((row) => row.role === 'QB')
        .reduce((sum, row) => sum + (row.passAttempts ?? 0), 0) > 0)),
  'ogni partita regular ha un QB che lancia per squadra');
  // Salvataggio completo ricaricabile con box score.
  const loaded = importSave(exportSave(state));
  assert.equal(loaded.schedule.filter((fixture) => fixture.boxScore).length, 285);
  // Nuova stagione base.
  const agesBefore = new Map(state.teams[0].roster.map((p) => [p.id, p.age]));
  const userSlotBefore = { ...state.teams[0], roster: undefined };
  assert.equal(startNextSeason(state), true);
  assert.equal(state.season, 2027);
  assert.equal(state.phase, 'regular');
  assert.equal(state.week, 1);
  assert.equal(state.schedule.length, 272);
  assert.ok(state.schedule.every((fixture) => !fixture.played));
  assert.equal(state.history.length, 1);
  assert.equal(state.teams[0].slot, userSlotBefore.slot, 'posizione utente fissa tra stagioni');
  assert.equal(state.teams[0].conference, userSlotBefore.conference);
  assert.equal(state.teams[0].division, userSlotBefore.division);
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
assert.match(league, /Divisioni, conferenze, calendario e playoff/);
assert.equal(formatWinPercentage(12, 5), '.706');
assert.equal(formatWinPercentage(17, 0), '1.000');
assert.equal(formatWinPercentage(0, 17), '.000');
assert.equal(formatWinPercentage(8, 8, 1), '.500', 'pareggio mezza vittoria');
assert.equal(formatWinPercentage(0, 0), '.000');
assert.match(league, /label: 'PCT', description: 'Percentuale vittorie, pareggio vale mezza vittoria'/);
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
