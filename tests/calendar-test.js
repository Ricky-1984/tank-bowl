// Bozza C: calendario domenica/lunedì, avanzamento giornaliero,
// piano staff, infortuni in giorni, deadline e offseason datata.
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import {
  advanceDay, beginOffseason, calendarInfo, continueSeason, ensureSeason,
  jumpToNextEvent, nextAction, nextUserFixture, simulateFixture, simulateSeason,
} from '../src/engine/season.js';
import {
  addDays, diffDays, finalDate, offseasonTimeline, playoffDate,
  roundSunday, tradeDeadlineDate, weekday,
} from '../src/engine/calendar.js';
import {
  applyTrainingTemplate, approveTrainingPlan, injuryDaysLeft,
  updateTrainingSession,
} from '../src/engine/management.js';
import { evaluateTrade, executeTrade, generateTradeOffers } from '../src/engine/market.js';

const state = createCareer({ seed: 'calendario-bozza-c' });
assert.equal(weekday(state.calendar.date), 2, 'si parte martedì di preparazione');
assert.equal(state.schedule.length, 272, '17 partite a squadra in 18 settimane');
for (let round = 1; round <= 18; round++) {
  const fixtures = state.schedule.filter((fixture) => fixture.round === round);
  assert.ok(fixtures.length >= 12 && fixtures.length <= 16, `settimana ${round}: ${fixtures.length} partite (bye)`);
  assert.equal(new Set(fixtures.flatMap((f) => [f.homeId, f.awayId])).size, fixtures.length * 2, `settimana ${round}: nessuno gioca due volte`);
  if (round < 18) {
    assert.equal(fixtures.filter((fixture) => fixture.slot === 'monday' && fixture.primeTime).length, 1, `settimana ${round}: 1 lunedì prima TV`);
    assert.equal(fixtures.filter((fixture) => fixture.slot === 'sunday').length, fixtures.length - 1, `settimana ${round}: resto domenica`);
    assert.equal(fixtures.filter((fixture) => fixture.primeTime).length, 2, `settimana ${round}: Sunday night + Monday night`);
  } else {
    assert.equal(fixtures.length, 16, 'settimana 18: tutte in campo');
    assert.equal(fixtures.filter((fixture) => fixture.slot === 'sunday').length, 16, 'ultima tutta domenica');
    assert.equal(fixtures.filter((fixture) => fixture.primeTime).length, 1, 'ultima: una prima TV domenica sera');
    const byId = new Map(state.teams.map((team) => [team.id, team]));
    assert.ok(fixtures.every((fixture) => {
      const home = byId.get(fixture.homeId); const away = byId.get(fixture.awayId);
      return home.conference === away.conference && home.division === away.division;
    }), 'settimana 18: sole sfide di Division');
  }
}
for (const team of state.teams) {
  const mondays = state.schedule.filter((fixture) => fixture.slot === 'monday'
    && (fixture.homeId === team.id || fixture.awayId === team.id)).length;
  assert.ok(mondays <= 3, `${team.id}: ${mondays} lunedì, rotazione contenuta`);
  const games = state.schedule.filter((fixture) => fixture.homeId === team.id || fixture.awayId === team.id);
  assert.equal(games.length, 17, '17 partite, una bye week');
  assert.ok([8, 9].includes(games.filter((fixture) => fixture.homeId === team.id).length), `${team.id}: 8/9 in casa`);
}

// Piano staff per giorno/reparto, revisione e correzione singolo giorno.
const user = state.teams[0];
assert.ok(user.trainingPlan?.sessions?.length >= 5, 'piano staff generato');
assert.ok(user.trainingPlan.sessions.every((session) => session.units.offense
  && session.units.defense && session.units.special), 'dettaglio per reparto');
const future = user.trainingPlan.sessions.find((session) => session.type === 'training');
assert.equal(updateTrainingSession(user, future.date, 'defense',
  { intensity: 'light' }, state.calendar.date).ok, true, 'correzione singolo giorno/reparto');
approveTrainingPlan(user);
assert.equal(user.trainingPlan.reviewed, true);
applyTrainingTemplate(state, user, 'recovery', nextUserFixture(state));
assert.ok(user.trainingPlan.sessions.some((session) => session.type === 'recovery'));

// Avanzamento giorno e salto: mai oltre la partita utente.
assert.equal(nextAction(state).type, 'advance-day');
const firstDate = state.calendar.date;
advanceDay(state);
assert.equal(state.calendar.date, addDays(firstDate, 1), 'un giorno alla volta');
const jump = jumpToNextEvent(state);
const userFixture = nextUserFixture(state);
assert.ok(diffDays(state.calendar.date, userFixture.date) >= 0, 'salto non oltre la partita');
if (jump.type === 'user-match') assert.equal(state.calendar.date, userFixture.date);

// Infortuni in giorni: rientro datato, lunedì può fare la differenza.
const hurt = user.roster[0];
hurt.injuryDays = 6;
hurt.injuredWeeks = 1;
hurt.injuryLabel = 'test';
hurt.injuryReturnDate = addDays(state.calendar.date, 6);
for (let i = 0; i < 5; i++) advanceDay(state);
assert.ok(injuryDaysLeft(hurt) > 0 || state.calendar.date >= hurt.injuryReturnDate);

// Offerte martedì-venerdì e trade deadline.
const offerState = createCareer({ seed: 'offerte-calendario' });
offerState.calendar.date = addDays(roundSunday(offerState.season, 3), -5); // martedì
offerState.week = 3;
const offers = generateTradeOffers(offerState);
for (const offer of offers) {
  assert.equal(weekday(offer.createdDate), 2, 'offerte il martedì');
  assert.equal(weekday(offer.expiresDate), 5, 'scadenza venerdì');
}
// Ultima tornata: offerte martedì settimana 10 accettabili fino a
// venerdì, giorno della deadline, come nelle settimane precedenti.
const lastOfferState = createCareer({ seed: 'deadline-0' });
lastOfferState.week = 10;
lastOfferState.calendar.date = addDays(roundSunday(lastOfferState.season, 9), 2);
const lastOffers = generateTradeOffers(lastOfferState);
assert.ok(lastOffers.length > 0, 'offerte ultima tornata generate il martedì');
assert.equal(lastOffers[0].expiresDate, tradeDeadlineDate(lastOfferState.season),
  'ultime offerte scadono il venerdì della deadline');
lastOfferState.calendar.date = lastOffers[0].expiresDate;
const acceptedLastOffer = executeTrade(lastOfferState, {
  fromTeamId: lastOfferState.userTeamId,
  toTeamId: lastOffers[0].fromTeamId,
  givePlayerIds: lastOffers[0].givePlayerIds,
  receivePlayerIds: lastOffers[0].receivePlayerIds,
  givePickIds: lastOffers[0].givePickIds,
  receivePickIds: lastOffers[0].receivePickIds,
  retainedReceivePct: lastOffers[0].retainedReceivePct ?? 0,
}, { force: true });
assert.equal(acceptedLastOffer.ok, true,
  `offerta ultima tornata accettabile venerdì: ${acceptedLastOffer.reason ?? ''}`);

offerState.calendar.date = addDays(tradeDeadlineDate(offerState.season), 1);
const cpu = offerState.teams[1];
const blocked = evaluateTrade(offerState, {
  fromTeamId: offerState.userTeamId, toTeamId: cpu.id,
  givePlayerIds: [offerState.teams[0].roster[0].id],
  receivePlayerIds: [cpu.roster[0].id],
});
assert.equal(blocked.ok, false, 'scambi bloccati dopo deadline');
assert.match(blocked.reason, /Trade deadline/);

// Playoff sabato/domenica, riposo, finale domenica.
assert.equal(weekday(playoffDate(2026, 'wildcard', 0)), 6);
assert.equal(weekday(playoffDate(2026, 'wildcard', 2)), 0);
assert.equal(weekday(playoffDate(2026, 'wildcard', 5)), 1);
assert.equal(weekday(playoffDate(2026, 'divisional', 0)), 6);
assert.equal(weekday(playoffDate(2026, 'divisional', 2)), 0);
assert.equal(weekday(playoffDate(2026, 'conference', 0)), 0);
assert.equal(weekday(finalDate(2026)), 0);
assert.equal(diffDays(playoffDate(2026, 'conference', 0), finalDate(2026)), 14, 'settimana di riposo prima finale');
assert.equal(weekday(tradeDeadlineDate(2026)), 5, 'deadline venerdì');
assert.equal(tradeDeadlineDate(2026), addDays(roundSunday(2026, 9), 5), 'deadline venerdì settimana 10');

// Stagione intera giorno per giorno + offseason datata con scadenze.
const career = createCareer({ seed: 'calendario-stagione' });
simulateSeason(career);
assert.equal(career.phase, 'season-end');
assert.equal(career.schedule.filter((fixture) => fixture.played).length, 285, '272 regular + 13 playoff');
assert.equal(beginOffseason(career), true);
const timeline = offseasonTimeline(career.season - 1);
assert.equal(career.calendar.date, timeline.closureDate);
assert.equal(calendarInfo(career).offseasonWindow.label, 'Draft');
let guard = 0;
while (career.phase !== 'regular' && guard++ < 80) continueSeason(career, { jump: true });
assert.equal(career.phase, 'regular', 'offseason chiusa dalle scadenze/salto eventi');
assert.equal(career.week, 1);
assert.ok(career.teams.every((team) => team.roster.length === 53));

// Migrazione vecchio salvataggio senza date: risultati intatti.
const legacy = createCareer({ seed: 'legacy-calendario' });
const fixture = legacy.schedule[0];
simulateFixture(legacy, fixture);
const score = [...fixture.score];
delete legacy.calendar;
for (const item of legacy.schedule) { delete item.date; delete item.time; delete item.slot; delete item.primeTime; }
for (const team of legacy.teams) delete team.trainingPlan;
ensureSeason(legacy);
assert.deepEqual(fixture.score, score, 'migrazione non cambia risultati');
assert.ok(legacy.calendar.date && legacy.schedule.every((item) => item.date), 'date assegnate in migrazione');

// Messaggi infortuni/rientri: ruolo accanto al nome, anche nel rientro.
const recoveryState = createCareer({ seed: 'rientro-ruolo' });
const returning = recoveryState.teams[0].roster[0];
returning.injuryDays = 1;
returning.injuredWeeks = 1;
returning.injuryLabel = 'test';
returning.injuryReturnDate = addDays(recoveryState.calendar.date, 1);
advanceDay(recoveryState);
const recoveryMessage = recoveryState.inbox.find((message) =>
  message.id.startsWith('rientro-'));
assert.ok(recoveryMessage, 'messaggio rientro presente');
assert.equal(recoveryMessage.title,
  `Rientro: ${returning.name} (${returning.role})`, 'ruolo nel titolo rientro');
assert.ok(recoveryMessage.body.startsWith(`${returning.name} (${returning.role})`),
  'ruolo nel corpo rientro');

// Più rientri lo stesso giorno: un solo messaggio, un giocatore per riga.
const multiRecoveryState = createCareer({ seed: 'rientri-multipli' });
const returningPlayers = multiRecoveryState.teams[0].roster.slice(0, 2);
for (const player of returningPlayers) {
  player.injuryDays = 1;
  player.injuredWeeks = 1;
  player.injuryLabel = 'test';
  player.injuryReturnDate = addDays(multiRecoveryState.calendar.date, 1);
}
advanceDay(multiRecoveryState);
const multiRecoveryMessage = multiRecoveryState.inbox.find((message) =>
  message.id.startsWith('rientri-'));
assert.ok(multiRecoveryMessage, 'messaggio rientri multipli presente');
assert.equal(multiRecoveryMessage.title, '2 giocatori di nuovo disponibili');
assert.deepEqual(multiRecoveryMessage.body.split('\n'),
  returningPlayers.map((player) => `${player.name} (${player.role}) è di nuovo disponibile da oggi.`),
  'un rientrato per riga');
assert.equal(multiRecoveryState.inbox.some((message) => message.id.startsWith('rientro-')), false,
  'niente messaggi rientro singoli quando sono più di uno');

// Più infortuni nella stessa partita: un infortunato per riga.
const multiInjuryState = createCareer({ seed: 'inj0' });
simulateFixture(multiInjuryState, nextUserFixture(multiInjuryState));
const multiInjuryMessage = multiInjuryState.inbox.find((message) =>
  message.id.startsWith('infortuni-'));
assert.ok(multiInjuryMessage, 'messaggio infortuni partita presente');
assert.match(multiInjuryMessage.title, /^2 infortuni/);
const injuryLines = multiInjuryMessage.body.split('\n');
assert.equal(injuryLines.length, 3, 'due infortunati più nota formazione, righe separate');
assert.match(injuryLines[0], /\([A-Z]{1,3}\): .*fuori circa \d+ giorni\.$/);
assert.match(injuryLines[1], /\([A-Z]{1,3}\): .*fuori circa \d+ giorni\.$/);
assert.equal(injuryLines[2], 'La formazione userà la migliore riserva disponibile.');

console.log('calendar-test: PASS');
