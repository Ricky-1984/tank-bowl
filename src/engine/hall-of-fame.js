// Albo d'oro: campioni e migliori giocatori per categoria e scope.
// Nessuna grafica: snapshot salvabile a fine stagione, cosi i leader
// restano consultabili anche dopo l'azzeramento delle statistiche.
import { STAT_CATEGORIES, STAT_SCOPES, normalizeStatScope, playerStatsForScope } from '../data/statistics.js';
import { snapshotSeasonTendencies } from './scouting.js';

export function seasonLeaders(state, field, limit = 5, scope = 'total') {
  const normalized = normalizeStatScope(scope);
  return (state?.teams ?? []).flatMap((team) => (team.roster ?? []).map((player) => ({
    player,
    team,
    value: playerStatsForScope(player, normalized)?.[field] ?? 0,
  }))).filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value || a.player.name.localeCompare(b.player.name))
    .slice(0, limit);
}

function snapshotRow(row) {
  return {
    playerId: row.player.id,
    playerName: row.player.name,
    role: row.player.role,
    number: row.player.number ?? null,
    teamId: row.team.id,
    teamName: `${row.team.city ?? ''} ${row.team.name ?? ''}`.trim(),
    value: row.value,
  };
}

export function snapshotSeasonLeaders(state, limit = 5) {
  return Object.fromEntries(STAT_SCOPES.map(({ id }) => [
    id,
    Object.fromEntries(STAT_CATEGORIES.map(({ field }) => [
      field,
      seasonLeaders(state, field, limit, id).map(snapshotRow),
    ])),
  ]));
}

function teamLabel(state, teamId) {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  return team ? `${team.city} ${team.name}`.trim() : teamId;
}

function recordFor(state, teamId, computeRecords) {
  if (!teamId || !computeRecords) return null;
  const record = computeRecords(state, { includePlayoffs: true }).get(teamId);
  return record ? { wins: record.wins, losses: record.losses } : null;
}

// Archivio completo di una stagione conclusa. standingsRows e
// computeRecords arrivano da season.js per evitare import circolari.
export function buildSeasonArchive(state, { standingsRows = [], computeRecords = null } = {}) {
  const final = (state.schedule ?? []).find((fixture) => fixture.stage === 'final' && fixture.played) ?? null;
  const championId = state.playoffs?.championId ?? final?.winnerId ?? null;
  const runnerUpId = final
    ? (final.winnerId === final.homeId ? final.awayId : final.homeId)
    : null;
  const userRow = standingsRows.find((row) => row.teamId === state.userTeamId) ?? null;
  return {
    season: state.season,
    championId,
    championName: championId ? teamLabel(state, championId) : null,
    championSeed: championId ? (state.playoffs?.seeds?.indexOf(championId) ?? -1) + 1 || null : null,
    championRecord: recordFor(state, championId, computeRecords),
    runnerUpId,
    runnerUpName: runnerUpId ? teamLabel(state, runnerUpId) : null,
    final: final ? {
      fixtureId: final.id,
      homeId: final.homeId,
      awayId: final.awayId,
      homeName: teamLabel(state, final.homeId),
      awayName: teamLabel(state, final.awayId),
      score: [...final.score],
      winnerId: final.winnerId,
    } : null,
    userPosition: userRow?.position ?? null,
    userRecord: recordFor(state, state.userTeamId, computeRecords),
    standings: standingsRows.map((row) => ({
      teamId: row.teamId, wins: row.wins, losses: row.losses,
      pointsFor: row.pointsFor, pointsAgainst: row.pointsAgainst,
    })),
    leaders: snapshotSeasonLeaders(state),
    // Tendenze di squadra per lo scouting storico avversarie.
    teamTendencies: snapshotSeasonTendencies(state),
  };
}

// Voce della stagione corrente per la pagina Albo d'oro: campione se
// la finale e giocata, altrimenti stagione in corso con leader
// provvisori aggiornati in tempo reale.
export function currentSeasonArchive(state, options = {}) {
  return {
    ...buildSeasonArchive(state, options),
    inProgress: state.phase !== 'season-end',
  };
}

export function hallOfFameSeasons(state, options = {}) {
  const archived = [...(state.history ?? [])];
  const currentAlreadyArchived = archived.some((entry) => entry.season === state.season);
  const seasons = currentAlreadyArchived ? archived : [...archived, currentSeasonArchive(state, options)];
  return seasons.sort((a, b) => b.season - a.season);
}

export function championCounts(seasons) {
  const counts = new Map();
  for (const season of seasons ?? []) {
    if (!season.championId) continue;
    const current = counts.get(season.championId) ?? {
      teamId: season.championId,
      teamName: season.championName ?? season.championId,
      titles: 0,
      seasons: [],
    };
    current.titles++;
    current.seasons.push(season.season);
    counts.set(season.championId, current);
  }
  return [...counts.values()].sort((a, b) =>
    b.titles - a.titles || a.teamName.localeCompare(b.teamName));
}
