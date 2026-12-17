// Albo d'oro e split statistiche regular/playoff/totale.
// Esegui: node tests/hall-of-fame-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { exportSave, importSave } from '../src/state/save-load.js';
import {
  computeRecords, ensureSeason, simulateSeason, standings, startNextSeason,
} from '../src/engine/season.js';
import {
  championCounts, hallOfFameSeasons, seasonLeaders,
} from '../src/engine/hall-of-fame.js';
import { STAT_CATEGORIES } from '../src/data/statistics.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Stagione completa: playoff inclusi nei totali, split coerenti.
const state = createCareer({ seed: 'albo-oro' });
simulateSeason(state);
assert.equal(state.phase, 'season-end');
assert.ok(state.playoffs.championId);
for (const team of state.teams) {
  for (const player of team.roster) {
    const fields = new Set([
      ...Object.keys(player.seasonStats ?? {}),
      ...Object.keys(player.regularSeasonStats ?? {}),
      ...Object.keys(player.playoffStats ?? {}),
    ]);
    for (const field of fields) {
      assert.equal(
        player.seasonStats?.[field] ?? 0,
        (player.regularSeasonStats?.[field] ?? 0) + (player.playoffStats?.[field] ?? 0),
        `${player.name} ${field}: totale = regular + playoff`,
      );
    }
  }
}
const playoffGames = state.teams.reduce((sum, team) =>
  sum + team.roster.reduce((inner, p) => inner + (p.playoffStats?.games ?? 0), 0), 0);
assert.ok(playoffGames > 0, 'partite playoff registrate nelle statistiche');
assert.ok(seasonLeaders(state, 'passYards', 5, 'playoffs').length > 0);
assert.ok(seasonLeaders(state, 'passYards', 5, 'regular')[0].value
  <= seasonLeaders(state, 'passYards', 5, 'total')[0].value + 10000);

// Albo stagione corrente: campione, finale, leader ogni categoria/scope.
let seasons = hallOfFameSeasons(state, {
  standingsRows: standings(state),
  computeRecords,
});
assert.equal(seasons.length, 1);
assert.equal(seasons[0].championId, state.playoffs.championId);
assert.ok(seasons[0].final.score.length === 2);
for (const scope of ['total', 'regular', 'playoffs']) {
  for (const { field } of STAT_CATEGORIES) {
    assert.ok(Array.isArray(seasons[0].leaders[scope][field]), `${scope} ${field}`);
    assert.ok(seasons[0].leaders[scope][field].length <= 5);
  }
}
assert.equal(championCounts(seasons)[0].titles, 1);

// Migrazione salvataggio precedente: totali invariati, split dai box score.
const legacy = importSave(exportSave(state));
const totalsBefore = legacy.teams[0].roster.map((p) => ({ ...p.seasonStats }));
delete legacy.statsSplitVersion;
for (const team of legacy.teams) {
  for (const player of team.roster) {
    delete player.regularSeasonStats;
    delete player.playoffStats;
  }
}
ensureSeason(legacy);
assert.equal(legacy.statsSplitVersion, 1);
assert.deepEqual(legacy.teams[0].roster.map((p) => p.seasonStats), totalsBefore);
assert.ok(legacy.teams.some((team) => team.roster.some((p) => (p.playoffStats?.games ?? 0) > 0)));

// Nuova stagione: archivio con leader, carriera playoff inclusi, split azzerati.
const careerGamesBefore = state.teams.reduce((sum, team) =>
  sum + team.roster.reduce((inner, p) => inner + (p.seasonStats?.games ?? 0), 0), 0);
assert.equal(startNextSeason(state), true);
assert.equal(state.history.length, 1);
assert.equal(state.history[0].championId, seasons[0].championId);
assert.ok(state.history[0].leaders.playoffs.passYards.length > 0);
assert.ok(state.teams.every((team) => team.roster.every((p) =>
  Object.keys(p.seasonStats).length === 0
  && Object.keys(p.regularSeasonStats).length === 0
  && Object.keys(p.playoffStats).length === 0)));
// Fase 4: rose cambiano in offseason (scadenze, ritiri, draft), quindi
// la carriera si somma su rosa + practice squad + free agent rimasti.
const careerGames = state.teams.reduce((sum, team) =>
  sum + [...team.roster, ...(team.practiceSquad ?? [])]
    .reduce((inner, p) => inner + (p.careerStats?.games ?? 0), 0), 0)
  + (state.freeAgents ?? []).reduce((sum, p) => sum + (p.careerStats?.games ?? 0), 0);
assert.ok(careerGames <= careerGamesBefore && careerGames > careerGamesBefore * 0.8,
  'carriera include regular + playoff (ritirati esclusi)');
seasons = hallOfFameSeasons(state, {
  standingsRows: standings(state),
  computeRecords,
});
assert.equal(seasons.length, 2, 'archivio + stagione corrente');
assert.equal(seasons[1].championId, state.history[0].championId);

// UI: menu, pagina, tab scope, link da Lega.
const app = read('src/ui/app.js');
const page = read('src/ui/pages/hall-of-fame.js');
const league = read('src/ui/pages/league.js');
const statistics = read('src/ui/pages/statistics.js');
const player = read('src/ui/pages/player.js');
assert.match(app, /\['albo', 'Albo d’oro', '🏅', renderHallOfFame\]/);
assert.match(page, /renderHallOfFame/);
assert.match(page, /Migliori giocatori per statistica/);
assert.match(page, /STAT_SCOPES\.map/);
assert.match(page, /aria-live', 'polite'/);
assert.match(league, /href = '#\/albo'/);
assert.match(statistics, /Ambito statistiche/);
assert.match(player, /Ambito statistiche giocatore/);
assert.match(player, /playoff inclusi/);

console.log('hall-of-fame-test: PASS');
