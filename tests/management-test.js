// Fase 3 gestione: formazione, tattiche, allenamento, staff,
// morale/personalita, infortuni, migrazione salvataggi e UI in tab.
// Esegui: node tests/management-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { exportSave, importSave } from '../src/state/save-load.js';
import { simulateMatch } from '../src/engine/match-engine.js';
import { teamRatings } from '../src/engine/team-generator.js';
import {
  continueSeason, ensureSeason, simulateFixture, simulateSeason,
} from '../src/engine/season.js';
import {
  applyWeeklyManagement, autoDepthChart, effectiveOverall,
  ensureManagement, fieldStarters, hireStaff, injuredPlayers,
  potentialEstimate, setStarter, setTactic, setTraining,
  staffCandidates, starterIds, turnoverDepthChart,
} from '../src/engine/management.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Nuova carriera: ogni squadra ha gestione completa e 25 titolari.
{
  const state = createCareer({ seed: 'gestione-base' });
  for (const team of state.teams) {
    assert.ok(team.tactics && team.training && team.staff, 'gestione presente');
    assert.equal(Object.keys(team.staff).length, 5, 'cinque ruoli staff');
    assert.equal(fieldStarters(team).length, 25, '25 titolari in campo');
    assert.equal(starterIds(team).size, 25, 'titolari senza duplicati');
    assert.ok(team.roster.every((p) => Number.isFinite(p.condition)), 'condizione presente');
  }
}

// Migrazione salvataggio fase 2: niente gestione salvata, viene
// creata senza perdere stagione e rosa.
{
  const state = createCareer({ seed: 'gestione-migrazione' });
  for (const team of state.teams) {
    delete team.tactics; delete team.training; delete team.staff; delete team.depthChart;
    for (const player of team.roster) delete player.condition;
  }
  delete state.management;
  const loaded = importSave(exportSave(state));
  assert.ok(loaded.teams.every((team) => team.tactics && team.staff && team.depthChart));
  assert.equal(loaded.schedule.length, 272, 'calendario conservato');
}

// Formazione: scelta utente rispettata, scambio pulito, infortunato
// sostituito in campo ma titolare nominale conservato.
{
  const state = createCareer({ seed: 'gestione-formazione' });
  const team = state.teams[0];
  const qbs = team.roster.filter((p) => p.role === 'QB')
    .sort((a, b) => a.overall - b.overall);
  const weakest = qbs[0];
  assert.equal(setStarter(team, 'QB', 0, weakest.id), true);
  assert.equal(team.depthChart.QB[0], weakest.id, 'scelta utente salvata');
  const ratingWeak = teamRatings(team).passOffense;
  autoDepthChart(team);
  const ratingAuto = teamRatings(team).passOffense;
  assert.ok(ratingAuto >= ratingWeak, 'formazione automatica non peggiora il passaggio');
  const starterQb = team.roster.find((p) => p.id === team.depthChart.QB[0]);
  starterQb.injuredWeeks = 2;
  starterQb.injuryLabel = 'spalla contusa';
  const fieldQb = fieldStarters(team).find((p) => p.role === 'QB');
  assert.notEqual(fieldQb.id, starterQb.id, 'riserva in campo se titolare infortunato');
  assert.equal(team.depthChart.QB[0], starterQb.id, 'titolare nominale conservato al rientro');
  assert.ok(!simulateMatch(team, state.teams[1], { seed: 'qb-infortunato' })
    .playerStats[0].some((row) => row.playerId === starterQb.id), 'infortunato non registra prestazioni');
}

// Turnover automatico: riposano i titolari in campo con riserva
// disponibile, resta chi non ha riserva (specialisti unici e, con
// 9 OL per 5 slot, l'OL titolare che vale meno). Formazione
// automatica rimette i migliori disponibili.
{
  const state = createCareer({ seed: 'gestione-turnover' });
  const team = state.teams[0];
  autoDepthChart(team);
  const before = fieldStarters(team);
  const beforeIds = new Set(before.map((p) => p.id));
  const result = turnoverDepthChart(team);
  const after = fieldStarters(team);
  assert.equal(after.length, 25, 'turnover: sempre 25 in campo');
  assert.equal(new Set(after.map((p) => p.id)).size, 25, 'turnover: niente duplicati');
  assert.ok(result.rested.length >= 18, `turnover ampio: ${result.rested.length} a riposo`);
  assert.equal(result.rested.length + result.kept.length, 25, 'riposo + restano = 25');
  for (const player of result.rested) {
    assert.ok(!after.some((p) => p.id === player.id), `${player.name} a riposo fuori dal campo`);
  }
  for (const player of result.kept) {
    assert.ok(after.some((p) => p.id === player.id), `${player.name} senza riserva resta in campo`);
  }
  for (const player of result.replacements) {
    assert.ok(!beforeIds.has(player.id), 'sostituto era una riserva');
    assert.ok(after.some((p) => p.id === player.id), 'sostituto in campo');
  }
  // Specialisti unici in rosa tipo: restano, non c'e riserva.
  for (const role of ['K', 'P', 'LS']) {
    if (team.roster.filter((p) => p.role === role).length === 1) {
      assert.ok(result.kept.some((p) => p.role === role), `${role} unico resta in campo`);
    }
  }
  // Titolare nominale infortunato: riposa chi scenderebbe in campo
  // al suo posto, non il nome in depth chart.
  autoDepthChart(team);
  const qbStarter = team.roster.find((p) => p.id === team.depthChart.QB[0]);
  qbStarter.injuredWeeks = 2;
  qbStarter.injuryLabel = 'spalla contusa';
  const fieldQb = fieldStarters(team).find((p) => p.role === 'QB');
  const second = turnoverDepthChart(team);
  assert.ok(second.rested.some((p) => p.id === fieldQb.id),
    'turnover riposa il QB che giocherebbe, non l\'infortunato nominale');
  assert.notEqual(fieldStarters(team).find((p) => p.role === 'QB').id, fieldQb.id);
  // Formazione automatica rimette il miglior QB disponibile.
  autoDepthChart(team);
  assert.equal(fieldStarters(team).find((p) => p.role === 'QB').id, fieldQb.id,
    'formazione automatica ripristina il migliore disponibile');
}

// Tattiche: passaggio/corsa cambiano davvero il mix di giocate.
{
  let passAttempts = { pass: 0, run: 0 };
  let rushAttempts = { pass: 0, run: 0 };
  for (const identity of ['pass', 'run']) {
    for (let i = 0; i < 160; i++) {
      const state = createCareer({ seed: `tattica-${identity}-${i}` });
      const [home, away] = state.teams;
      setTactic(home, 'offense', identity);
      setTactic(away, 'offense', 'balanced');
      const result = simulateMatch(home, away, { seed: `tattica-match-${i}` });
      passAttempts[identity] += result.stats[0].passAttempts;
      rushAttempts[identity] += result.stats[0].rushAttempts;
    }
  }
  assert.ok(passAttempts.pass > passAttempts.run * 1.25, 'identita passaggio: piu lanci');
  assert.ok(rushAttempts.run > rushAttempts.pass * 1.2, 'identita corsa: piu corse');
}

// Staff: candidati deterministici, un cambio a settimana, scout
// migliore = stima potenziale piu stretta.
{
  const state = createCareer({ seed: 'gestione-staff' });
  const team = state.teams[0];
  const candidates = staffCandidates(state, 'doctor');
  assert.equal(candidates.length, 3);
  assert.deepEqual(candidates, staffCandidates(state, 'doctor'), 'candidati deterministici');
  assert.equal(hireStaff(state, team, 'doctor', candidates[0]), true);
  assert.equal(team.staff.doctor.name, candidates[0].name);
  assert.equal(hireStaff(state, team, 'scout', staffCandidates(state, 'scout')[0]), false,
    'un solo cambio staff a settimana');
  const player = team.roster[0];
  team.staff.scout.level = 1;
  const wide = potentialEstimate(team, player);
  team.staff.scout.level = 5;
  const exact = potentialEstimate(team, player);
  assert.ok(wide.max - wide.min > exact.max - exact.min, 'scout forte restringe la stima');
  assert.equal(exact.exact, true);
}

// Allenamento settimanale idempotente, recupero infortuni e morale.
{
  const state = createCareer({ seed: 'gestione-settimana' });
  const team = state.teams[0];
  setTraining(team, { focus: 'recovery', intensity: 'light' });
  const hurt = team.roster[0];
  hurt.injuredWeeks = 1;
  hurt.injuryLabel = 'contusione';
  hurt.injurySetKey = 'vecchio-turno';
  const conditionBefore = team.roster.reduce((sum, p) => sum + p.condition, 0);
  const report = applyWeeklyManagement(state, '2026-regular-1');
  assert.ok(report?.user, 'rapporto settimanale utente');
  assert.equal(hurt.injuredWeeks, 0, 'infortunio da una settimana recuperato');
  assert.ok(team.roster.reduce((sum, p) => sum + p.condition, 0) >= conditionBefore,
    'recupero non peggiora la condizione complessiva');
  assert.equal(applyWeeklyManagement(state, '2026-regular-1'), null, 'settimana idempotente');
}

// Stagione completa: infortuni reali ma contenuti, morale/condizione
// nei limiti, conseguenze registrate una sola volta.
{
  let totalInjuries = 0;
  let seasons = 0;
  for (let i = 0; i < 12; i++) {
    const state = createCareer({ seed: `gestione-stagione-${i}` });
    simulateSeason(state);
    seasons++;
    assert.equal(state.phase, 'season-end');
    totalInjuries += state.schedule.reduce((sum, fixture) => sum + (fixture.injuries?.length ?? 0), 0);
    for (const team of state.teams) {
      for (const player of team.roster) {
        assert.ok(player.morale >= 5 && player.morale <= 99, 'morale nei limiti');
        assert.ok(player.condition >= 0 && player.condition <= 100, 'condizione nei limiti');
        assert.ok(player.form >= 5 && player.form <= 99, 'forma nei limiti');
      }
    }
    assert.ok(state.inbox.some((message) => message.kind === 'management'),
      'rapporto gestione in inbox');
  }
  const perTeamSeason = totalInjuries / (seasons * 32);
  assert.ok(perTeamSeason > 1 && perTeamSeason < 14,
    `infortuni per squadra/stagione plausibili: ${perTeamSeason.toFixed(1)}`);
  console.log(`Infortuni medi per squadra/stagione: ${perTeamSeason.toFixed(1)}`);
}

// Continua applica la settimana una volta e avanza.
{
  const state = createCareer({ seed: 'gestione-continua' });
  ensureSeason(state);
  const userFixture = state.schedule.find((fixture) =>
    fixture.round === 1 && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId));
  simulateFixture(state, userFixture);
  const before = state.week;
  for (let i = 0; i < 14 && state.week === before; i++) continueSeason(state);
  assert.equal(state.week, before + 1);
  assert.ok(state.calendar.closedWeeks.includes(`2026-settimana-${before}`),
    'chiusura martedì registrata una volta');
}

// UI anti-scrolling: tab, azioni in alto, modali, card affiancate.
{
  const tactics = read('src/ui/pages/tactics.js');
  const training = read('src/ui/pages/training.js');
  const css = read('assets/css/management.css');
  const app = read('src/ui/app.js');
  const index = read('gioco.html');
  assert.match(tactics, /renderTabs\('Tattiche'/);
  assert.match(tactics, /'Formazione automatica'/, 'pulsante formazione automatica');
  assert.match(tactics, /'Turnover automatico'/, 'pulsante turnover vicino a formazione automatica');
  assert.match(tactics, /actions\.append\(auto, turnover\)/, 'turnover subito accanto a formazione automatica');
  assert.match(tactics, /turnoverDepthChart\(team\)/, 'turnover applica il motore');
  assert.match(tactics, /titolari a riposo/, 'esito turnover dichiarato in pagina');
  assert.match(tactics, /label: 'Formazione'/);
  assert.match(tactics, /label: 'Piano gara'/);
  assert.match(tactics, /label: 'Avversaria'/);
  assert.match(training, /renderTabs\('Allenamento'/);
  assert.match(training, /label: 'Settimana'/);
  assert.match(training, /label: 'Staff'/);
  assert.match(training, /label: 'Squadra'/);
  assert.match(training, /management-dialog/, 'liste lunghe e candidati in modale');
  assert.match(app, /renderTactics/);
  assert.match(app, /renderTraining/);
  assert.doesNotMatch(app, /placeholderPage\('Tattiche|placeholderPage\('Allenamento/);
  assert.match(index, /management\.css/);
  assert.match(css, /@media \(min-width: 1100px\)/);
  assert.match(css, /grid-template-columns: repeat\(3/);
  // Regressione desktop: la card Avversaria è larga metà griglia, quindi
  // le sue piccole card metriche restano su 2 colonne e non ereditano
  // le 6 colonne della sintesi a tutta larghezza (venivano tagliate).
  assert.match(tactics, /management-metrics opponent-metrics/);
  assert.match(css,
    /\.management-metrics\.opponent-metrics \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(css, /min-height: 34px; padding: .24rem .65rem; font-size: .88rem;/);
  // Regressione spacing: la card "Consigliata" segue la
  // griglia focus/intensità (card con margin 0) e restava attaccata
  // alla precedente su mobile e desktop. Le card a tutta larghezza
  // nei pannelli gestione hanno margin-top coerente col gap griglia.
  assert.match(training, /Piano di/);
  assert.match(css, /\.management-panel > \.card \{ margin-top: 1rem; \}/);
  // Formazione mix chip+modale: slot come pulsante ovale col titolare
  // scelto, click apre la modale elenco ruolo. Niente select in Tattiche.
  assert.doesNotMatch(tactics, /el\('select'\)|createElement\('select'\)|<select/);
  assert.match(tactics, /formation-player-button/);
  assert.match(tactics, /aria-haspopup', 'dialog'/);
  assert.match(tactics, /aria-controls', dialog\.id/);
  assert.match(tactics, /Scegli titolare \$\{label\}/);
  assert.match(tactics, /sortedByRole\(team, role\)/);
  assert.match(tactics, /setStarter\(team, role, slot, player\.id\)/);
  assert.match(tactics, /aria-current', 'true'/);
  assert.match(tactics, /Titolare attuale/);
  assert.match(tactics, /si scambiano/);
  assert.match(tactics, /dialog\.addEventListener\('close', \(\) => opener\?\.focus\(\)\)/);
  assert.match(tactics, /event\.key === 'Escape'/);
  assert.match(tactics, /event\.key !== 'Tab'/);
  assert.match(tactics, /ArrowDown/);
  assert.match(css, /\.formation-player-button \{[^}]*border-radius: 18px;/s);
  assert.match(css, /\.formation-player-button \{[^}]*min-height: 56px;/s);
  assert.match(css, /\.formation-player-option \{[^}]*min-height: 64px;/s);
  assert.doesNotMatch(css, /\.formation-slot select/);
}

console.log('OK fase 3 gestione: formazione, tattiche, staff, allenamento, morale e infortuni');
