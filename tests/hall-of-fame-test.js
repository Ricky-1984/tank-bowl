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
  buildSeasonArchive, championCounts, hallOfFameSeasons, seasonLeaders,
} from '../src/engine/hall-of-fame.js';
import { STAT_CATEGORIES } from '../src/data/statistics.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Archivio lega32 sintetico: 14 seed, Conference/Division e
// record/classifica V-P-N anche con pareggi.
{
  const conferences = ['levante', 'ponente'];
  const divisions = ['est', 'nord', 'sud', 'ovest'];
  const teams = conferences.flatMap((conference) =>
    Array.from({ length: 16 }, (_, index) => ({
      id: `${conference}-${index + 1}`,
      city: conference,
      name: `Squadra ${index + 1}`,
      conference,
      division: divisions[index % 4],
      roster: [],
      practiceSquad: [],
    })));
  const seedsByConference = {
    levante: teams.filter((team) => team.conference === 'levante').slice(0, 7).map((team) => team.id),
    ponente: teams.filter((team) => team.conference === 'ponente').slice(0, 7).map((team) => team.id),
  };
  const archiveState = {
    season: 2026,
    phase: 'season-end',
    userTeamId: 'levante-2',
    teams,
    playoffs: {
      seedsByConference,
      seeds: [...seedsByConference.levante, ...seedsByConference.ponente],
      championId: 'levante-7',
    },
    schedule: [{
      id: 'tank-bowl', stage: 'final', conference: null,
      homeId: 'levante-7', awayId: 'ponente-2', homeSeed: 7, awaySeed: 2,
      played: true, score: [24, 21], winnerId: 'levante-7',
    }],
  };
  const standingsRows = teams.map((team, index) => ({
    team,
    teamId: team.id,
    conference: team.conference,
    division: team.division,
    position: index + 1,
    divisionRank: Math.floor((index % 16) / 4) + 1,
    conferenceRank: (index % 16) + 1,
    seed: (index % 16) < 7 ? (index % 16) + 1 : null,
    playoffStatus: (index % 16) === 0 ? 'bye' : (index % 16) < 7 ? 'playoff' : 'eliminated',
    tiebreakReason: team.id === 'levante-2' ? 'scontri diretti' : null,
    wins: 10, losses: 6, ties: 1, pct: 0.618,
    pointsFor: 400, pointsAgainst: 350, pointDiff: 50, streak: 2,
  }));
  const archive = buildSeasonArchive(archiveState, {
    standingsRows,
    computeRecords: () => new Map(teams.map((team) => [team.id, {
      wins: team.id === 'levante-7' ? 13 : 10,
      losses: team.id === 'levante-7' ? 6 : 7,
      ties: 1,
    }])),
  });
  assert.equal(archive.playoffTeams, 14);
  assert.deepEqual(archive.seedsByConference, seedsByConference);
  assert.equal(archive.seeds.length, 14);
  assert.equal(archive.championSeed, 7);
  assert.equal(archive.championConference, 'levante');
  assert.equal(archive.runnerUpSeed, 2);
  assert.equal(archive.runnerUpConference, 'ponente');
  assert.deepEqual(archive.championRecord, { wins: 13, losses: 6, ties: 1 });
  assert.equal(archive.final.neutral, true);
  assert.equal(archive.final.venue, 'Campo neutro');
  assert.equal(archive.userDivisionRank, 1);
  assert.equal(archive.userConferenceRank, 2);
  assert.equal(archive.userSeed, 2);
  assert.equal(archive.userTiebreakReason, 'scontri diretti');
  assert.equal(archive.standings.length, 32);
  assert.ok(archive.standings.every((row) => row.ties === 1 && row.conference && row.division));
}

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
assert.equal(seasons[0].playoffTeams, 14);
assert.equal(seasons[0].seedsByConference.levante.length, 7);
assert.equal(seasons[0].seedsByConference.ponente.length, 7);
assert.ok(seasons[0].championSeed >= 1 && seasons[0].championSeed <= 7);
assert.ok(['levante', 'ponente'].includes(seasons[0].championConference));
assert.equal(seasons[0].standings.length, 32);
assert.ok(seasons[0].standings.every((row) =>
  Number.isFinite(row.ties) && row.conference && row.division
  && Number.isFinite(row.divisionRank) && Number.isFinite(row.conferenceRank)));
assert.ok(seasons[0].final.score.length === 2);
assert.equal(seasons[0].final.neutral, true);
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
assert.match(page, /'Migliori'/);
assert.match(page, /STAT_SCOPES\.map/);
assert.match(page, /aria-live', 'polite'/);
assert.match(league, /href = '#\/albo'/);
assert.match(statistics, /Ambito statistiche/);
assert.match(player, /Ambito statistiche giocatore/);
assert.match(player, /comprende stagione regolare e playoff/);

// Grafica come Statistiche: tabelle e badge, niente pagina di testo
// (niente leader-list/result-list nella pagina albo).
const seasonCss = read('assets/css/season.css');
assert.doesNotMatch(page, /leader-list|result-list|el\('ol'|el\('ul'/);
assert.match(page, /import \{ el, teamBadge \}/);
assert.match(page, /teamLink\.append|link\.append\(teamBadge\(team\)\)/);
// Titoli a tabella #/Squadra/Titoli/Stagioni, utente evidenziato.
assert.match(page, /function titlesTable\(state, counts\)/);
assert.match(page, /'data-table leader-table hall-titles-table'/);
assert.match(page, /\['#', 'numeric'\], \['Squadra', null\], \['Titoli', 'numeric'\], \['Stagioni', null\]/);
assert.match(page, /row\.teamId === state\.userTeamId \? 'user-row'/);
assert.match(page, /hall-season-chip/);
// Leader a tabella identica in spirito a Statistiche, ruolo e link.
assert.match(page, /function leaderSnapshotTable\(state, rows, categoryLabel\)/);
assert.match(page, /'data-table leader-table hall-leader-table'/);
assert.match(page, /\['#', 'numeric'\], \['Giocatore', null\], \['Squadra', null\], \['Val\.', 'numeric'\]/);
assert.match(page, /leader-player-link/);
assert.match(page, /#\/giocatore\/\$\{row\.playerId\}/);
assert.match(page, /hall-player-meta/);
assert.match(page, /'leader-grid hall-leader-grid'/);
assert.match(page, /'card leader-card'/);
// Hero campione strutturato: badge grande, seed/record, finale
// mini-scoreboard Casa/Risultato/Ospite, box score, tua squadra.
assert.match(page, /hall-champion-link/);
assert.match(page, /statBox\('Testa di serie'/);
assert.match(page, /statBox\('Record finale'/);
assert.match(page, /function finalTable\(state, season\)/);
assert.match(page, /\['Casa', null\], \['Risultato', 'numeric'\], \['Ospite', null\]/);
assert.match(page, /hall-final-score/);
assert.match(page, /hall-final-winner/);
assert.match(page, /'Box score finale'/);
assert.match(page, /function userTable\(state, season\)/);
assert.match(page, /'Stagione in corso'/);
assert.match(page, /hall-empty/);
// CSS: tabelle albo dentro la card, badge campione grande, mobile.
assert.match(seasonCss, /\.hall-titles-table th:nth-child\(2\)/);
assert.match(seasonCss, /\.hall-champion-link \.team-badge \{[^}]*font-size: 1\.45rem/);
assert.match(seasonCss, /\.hall-final-table, \.hall-user-table \{\s*min-width: 0;/);
assert.match(seasonCss, /\.hall-leader-table \.user-row/);
assert.match(seasonCss, /@media \(max-width: 640px\) \{[^}]*\.hall-champion-main/);

console.log('hall-of-fame-test: PASS');
