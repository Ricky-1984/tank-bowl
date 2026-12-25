// Argomenti allenamento per reparto: ogni colonna ha solo opzioni
// sensate, piano staff ruotato, migrazione vecchi focus generici,
// effetti rating piccoli e con rendimenti decrescenti.
// Esegui: node tests/training-focus-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { exportSave, importSave } from '../src/state/save-load.js';
import { nextUserFixture, simulateSeason } from '../src/engine/season.js';
import {
  TRAINING_UNIT_FOCUSES, TRAINING_UNITS, applyMatchConsequences,
  applyTrainingDay, applyTrainingTemplate, ensureManagement,
  generateTrainingPlan, isTrainingFocus, normalizeTrainingFocus,
  normalizeTrainingPlan,
  teamCondition, trainingFocusLabel, trainingFocusOptions,
  trainingLoadForecast, trainingRatingBonuses, trainingSummaryLabel,
  updateTrainingSession,
} from '../src/engine/management.js';
import { teamRatings } from '../src/engine/team-generator.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const labels = (unitId) => trainingFocusOptions(unitId).map((item) => item.label);

// Opzioni esatte richieste, niente focus generici nelle colonne.
assert.deepEqual(labels('offense'), ['Passaggio', 'Corsa', 'Protezione QB', 'Red zone']);
assert.deepEqual(labels('defense'), ['Copertura', 'Anti-corsa', 'Blitz', 'Placcaggi']);
assert.deepEqual(labels('special'), ['Calci', 'Punt', 'Ritorni']);
for (const unit of TRAINING_UNITS) {
  for (const option of TRAINING_UNIT_FOCUSES[unit.id]) {
    assert.ok(option.description.length > 12, `${unit.id}/${option.id}: effetto spiegato`);
    assert.ok(Object.keys(option.roles).length >= 3, `${unit.id}/${option.id}: ruoli coinvolti`);
  }
}
assert.equal(isTrainingFocus('offense', 'coverage'), false, 'niente Copertura in Attacco');
assert.equal(isTrainingFocus('defense', 'passing'), false, 'niente Passaggio in Difesa');
assert.equal(isTrainingFocus('special', 'blitz'), false, 'niente Blitz negli Speciali');

// Piano staff: tutte le squadre, solo argomenti validi per reparto,
// rotazione tra sedute principali e sintesi leggibile.
const state = createCareer({ seed: 'allenamento-reparti' });
for (const team of state.teams) {
  const trainingSessions = team.trainingPlan.sessions.filter((session) => session.type === 'training');
  assert.ok(trainingSessions.length >= 3, `${team.id}: sedute principali presenti`);
  for (const session of team.trainingPlan.sessions) {
    for (const unit of TRAINING_UNITS) {
      assert.ok(isTrainingFocus(unit.id, session.units[unit.id].focus),
        `${team.id} ${session.date} ${unit.id}: ${session.units[unit.id].focus} valido`);
      assert.ok(['light', 'normal', 'intense'].includes(session.units[unit.id].intensity));
      if (session.type !== 'training') assert.equal(session.units[unit.id].intensity, 'light');
    }
  }
  const offenseFocuses = new Set(trainingSessions.map((session) => session.units.offense.focus));
  const defenseFocuses = new Set(trainingSessions.map((session) => session.units.defense.focus));
  assert.ok(offenseFocuses.size >= 3, `${team.id}: attacco ruotato (${[...offenseFocuses]})`);
  assert.ok(defenseFocuses.size >= 3, `${team.id}: difesa ruotata (${[...defenseFocuses]})`);
  assert.match(trainingSummaryLabel(team), /intensità (leggera|normale|intensa)/);
}

// Correzione utente: valido accettato, argomento di altro reparto
// rifiutato con elenco delle scelte sensate, senza mutazioni.
const user = state.teams[0];
const future = user.trainingPlan.sessions.find((session) => session.type === 'training');
const beforeFocus = future.units.offense.focus;
const invalid = updateTrainingSession(user, future.date, 'offense', { focus: 'coverage' }, state.calendar.date);
assert.equal(invalid.ok, false);
assert.match(invalid.reason, /Passaggio, Corsa, Protezione QB, Red zone/);
assert.equal(future.units.offense.focus, beforeFocus, 'rifiuto senza mutazioni');
assert.equal(updateTrainingSession(user, future.date, 'offense', { focus: 'protection' }, state.calendar.date).ok, true);
assert.equal(future.units.offense.focus, 'protection');
assert.equal(updateTrainingSession(user, future.date, 'defense', { focus: 'tackling', intensity: 'light' }, state.calendar.date).ok, true);
assert.equal(future.units.defense.intensity, 'light', 'intensità separata dall’argomento');

// Modelli: argomenti sempre validi e ruotati, enfasi sul reparto.
for (const template of ['balanced', 'long', 'short', 'offense', 'defense', 'recovery', 'previous']) {
  applyTrainingTemplate(state, user, template, nextUserFixture(state));
  for (const session of user.trainingPlan.sessions) {
    for (const unit of TRAINING_UNITS) {
      assert.ok(isTrainingFocus(unit.id, session.units[unit.id].focus),
        `modello ${template}: ${unit.id} valido`);
    }
  }
}

// Migrazione vecchi piani generici, anche via export/import.
assert.equal(normalizeTrainingFocus('offense', 'defense'), 'protection');
assert.equal(normalizeTrainingFocus('defense', 'offense'), 'blitz');
assert.equal(normalizeTrainingFocus('special', 'special'), 'kicking');
const legacy = createCareer({ seed: 'allenamento-legacy' });
const legacyUser = legacy.teams[0];
for (const session of legacyUser.trainingPlan.sessions) {
  session.units = {
    offense: { focus: 'defense', intensity: 'intense' },
    defense: { focus: 'offense', intensity: 'normal' },
    special: { focus: 'balanced', intensity: 'light' },
  };
}
legacyUser.training = { focus: 'defense', intensity: 'intense' };
const loaded = importSave(exportSave(legacy));
const loadedSession = loaded.teams[0].trainingPlan.sessions.find((session) => session.type === 'training');
assert.equal(loadedSession.units.offense.focus, 'protection', 'legacy Attacco/Difesa → Protezione QB');
assert.equal(loadedSession.units.defense.focus, 'blitz', 'legacy Difesa/Attacco → Blitz');
assert.equal(loadedSession.units.special.focus, 'kicking');
assert.equal(loadedSession.units.offense.intensity, 'intense', 'intensità conservata in migrazione');
ensureManagement(loaded);
assert.ok(isTrainingFocus('offense', loaded.teams[0].training.units.offense.focus));

// Effetti rating: direzione giusta, tetto contenuto, ripetere lo
// stesso argomento rende meno che ruotare a parità di sedute.
function planWith(offenseFocuses) {
  const career = createCareer({ seed: 'allenamento-effetti' });
  const team = career.teams[0];
  const sessions = team.trainingPlan.sessions.filter((session) => session.type === 'training');
  sessions.forEach((session, index) => {
    session.units.offense = { focus: offenseFocuses[index % offenseFocuses.length], intensity: 'normal' };
    session.units.defense = { focus: 'coverage', intensity: 'normal' };
    session.units.special = { focus: 'kicking', intensity: 'normal' };
  });
  team.trainingPlan.sessions = team.trainingPlan.sessions.filter((session) => session.type === 'training');
  return team;
}
const passingTeam = planWith(['passing']);
const rushingTeam = planWith(['rushing']);
const rotatedTeam = planWith(['passing', 'rushing', 'protection', 'redZone']);
const passingBonus = trainingRatingBonuses(passingTeam);
const rushingBonus = trainingRatingBonuses(rushingTeam);
const rotatedBonus = trainingRatingBonuses(rotatedTeam);
assert.ok(passingBonus.passOffense > rushingBonus.passOffense, 'Passaggio spinge il rating passaggio');
assert.ok(rushingBonus.runOffense > passingBonus.runOffense, 'Corsa spinge il rating corsa');
assert.ok(passingBonus.passOffense <= 0.85 && rushingBonus.runOffense <= 0.85, 'bonus contenuti');
assert.ok(rotatedBonus.passOffense + rotatedBonus.runOffense
  > passingBonus.passOffense + passingBonus.runOffense,
'ruotare gli argomenti rende più che ripetere sempre lo stesso');
assert.ok(teamRatings(passingTeam).passOffense > teamRatings(rushingTeam).passOffense,
  'rating partita riflette l’argomento allenato');

// Seduta applicata: forma dei ruoli coinvolti sale più degli altri.
{
  const career = createCareer({ seed: 'allenamento-seduta' });
  const team = career.teams[0];
  const session = team.trainingPlan.sessions.find((item) => item.type === 'training');
  session.units.offense = { focus: 'passing', intensity: 'normal' };
  for (const player of team.roster) player.form = 20;
  applyTrainingDay(career, session.date);
  const qb = team.roster.find((player) => player.role === 'QB');
  const ol = team.roster.find((player) => player.role === 'OL');
  assert.ok(qb.form > ol.form, `Passaggio: QB forma ${qb.form} > OL ${ol.form}`);
  assert.equal(session.applied, true);
}

// Stagione intera con nuovi argomenti: nessun errore, valori in range.
{
  const career = createCareer({ seed: 'allenamento-stagione' });
  simulateSeason(career);
  assert.equal(career.phase, 'season-end');
  for (const team of career.teams) {
    for (const session of team.trainingPlan?.sessions ?? []) {
      for (const unit of TRAINING_UNITS) assert.ok(isTrainingFocus(unit.id, session.units[unit.id].focus));
    }
    for (const player of team.roster) {
      assert.ok(player.form >= 5 && player.form <= 99);
      assert.ok(player.condition >= 0 && player.condition <= 100);
    }
  }
}

// Ribilanciamento condizione 2026-12-24: intensa -2, fatica
// partita fissa -10, staff debole a carico normale, settimana
// protetta sotto 78 per tutti, previsione = formula reale.
{
  const career = createCareer({ seed: 'condizione-ribilanciamento' });
  const team = career.teams.find((candidate) => candidate.id === career.userTeamId);
  const opponent = career.teams.find((candidate) => candidate.id !== career.userTeamId);
  for (const player of team.roster) { player.condition = 90; player.personality = 'Professionista'; }
  const forecast = trainingLoadForecast(team);
  assert.equal(forecast.current, 90);
  assert.equal(forecast.afterMatch, forecast.projected - 10, 'fatica partita dichiarata -10');
  for (const session of [...team.trainingPlan.sessions]) applyTrainingDay(career, session.date);
  assert.equal(teamCondition(team), forecast.projected,
    'previsione condizione uguale al piano applicato davvero');

  // Fatica partita non dipende piu dall'intensita settimanale.
  for (const player of team.roster) player.condition = 90;
  team.training.intensity = 'intense';
  applyMatchConsequences(career,
    { season: 2026, stage: 'regular', round: 99, homeId: team.id, awayId: opponent.id,
      winnerId: team.id, date: '2026-09-07' },
    { score: [24, 17], injuries: [] });
  assert.equal(teamCondition(team), 80, 'titolare intenso: 90 - 10, niente doppia penalita');

  // Staff debole: piano generico normale, mai tutto intenso.
  const weakCareer = createCareer({ seed: 'condizione-staff-debole' });
  const weak = weakCareer.teams[0];
  for (const member of Object.values(weak.staff)) member.level = 1;
  for (const player of weak.roster) player.condition = 95;
  const weakPlan = generateTrainingPlan(weakCareer, weak, {
    fromDate: weakCareer.calendar.date,
    nextFixture: { id: 'weak-next', date: weak.trainingPlan.matchDate, homeId: weak.id, awayId: weakCareer.teams[1].id },
  });
  assert.ok(weakPlan.sessions.filter((session) => session.type === 'training')
    .every((session) => Object.values(session.units).every((unit) => unit.intensity === 'normal')),
  'staff debole: carico normale, non intenso');

  // Settimana protetta sotto 78 anche con staff debole.
  for (const player of weak.roster) player.condition = 77;
  const protectedPlan = generateTrainingPlan(weakCareer, weak, {
    fromDate: weakCareer.calendar.date,
    nextFixture: { id: 'weak-next-2', date: weakPlan.matchDate, homeId: weak.id, awayId: weakCareer.teams[1].id },
  });
  assert.match(protectedPlan.summary, /Settimana protetta/);
  assert.ok(protectedPlan.sessions.every((session) => Object.values(session.units)
    .every((unit) => unit.intensity !== 'intense')), 'protetta: niente intense');
}


// UI: opzioni per reparto, effetto sotto la scelta, niente lista
// generica condivisa tra colonne.
{
  const page = read('src/ui/pages/training.js');
  assert.match(page, /trainingFocusOptions\(unit\.id\)/, 'opzioni filtrate per reparto');
  assert.doesNotMatch(page, /for \(const focus of TRAINING_FOCUSES\)/, 'niente focus generici in tabella');
  assert.match(page, /training-focus-effect/, 'effetto in chiaro sotto la scelta');
  assert.match(page, /Attacco Passaggio, Corsa, Protezione QB o Red zone/);
  assert.match(page, /Difesa Copertura, Anti-corsa, Blitz o Placcaggi/);
  assert.match(page, /Speciali Calci, Punt o Ritorni/);
  assert.equal(trainingFocusLabel('offense', 'redZone'), 'Red zone');
  const css = read('assets/css/season.css');
  assert.match(css, /\.training-focus-effect/);
  assert.match(page, /trainingLoadForecast\(team\)/, 'previsione carico in Allenamento');
  assert.match(page, /Condizione titolari prevista prima della partita/);
  assert.match(css, /\.training-load-forecast/);
  assert.match(read('service-worker.js'), /tank-bowl-v122/);
}

console.log('training-focus-test: PASS');
