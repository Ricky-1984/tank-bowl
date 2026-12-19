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
  const team = (state.teams ?? []).find((candidate) => candidate.id === teamId);
  return team ? `${team.city ?? ''} ${team.name ?? ''}`.trim() || teamId : teamId;
}

function teamOf(state, teamId) {
  return (state.teams ?? []).find((candidate) => candidate.id === teamId) ?? null;
}

// Seed playoff a 14: sette per conferenza. seedsByConference è il
// contratto; la lista piatta resta un fallback raggruppato per team.
function seedsByConference(state) {
  const byConference = state.playoffs?.seedsByConference;
  if (byConference && ['levante', 'ponente'].every(
    (conference) => Array.isArray(byConference[conference]) && byConference[conference].length === 7,
  )) {
    return {
      levante: [...byConference.levante],
      ponente: [...byConference.ponente],
    };
  }
  const flat = state.playoffs?.seeds ?? [];
  if (flat.length !== 14) return { levante: [], ponente: [] };
  const grouped = { levante: [], ponente: [] };
  for (const teamId of flat) {
    const conference = teamOf(state, teamId)?.conference;
    if (grouped[conference]) grouped[conference].push(teamId);
  }
  return grouped.levante.length === 7 && grouped.ponente.length === 7
    ? grouped
    : { levante: flat.slice(0, 7), ponente: flat.slice(7, 14) };
}

function playoffSeedInfo(state, teamId, seeds) {
  if (!teamId) return { seed: null, conference: null, division: null };
  const conference = ['levante', 'ponente']
    .find((candidate) => seeds[candidate]?.includes(teamId))
    ?? teamOf(state, teamId)?.conference
    ?? null;
  const seed = conference && seeds[conference]?.includes(teamId)
    ? seeds[conference].indexOf(teamId) + 1
    : null;
  return {
    seed,
    conference,
    division: teamOf(state, teamId)?.division ?? null,
  };
}

function recordFor(state, teamId, computeRecords) {
  if (!teamId || !computeRecords) return null;
  const record = computeRecords(state, { includePlayoffs: true }).get(teamId);
  return record
    ? { wins: record.wins ?? 0, losses: record.losses ?? 0, ties: record.ties ?? record.draws ?? 0 }
    : null;
}

// Archivio completo di una stagione conclusa. standingsRows e
// computeRecords arrivano da season.js per evitare import circolari.
// Snapshot lega32: seed/conferenza/divisione di campione, finalista
// e utente, 14 qualificate e record/classifica con pareggi V-P-N.
export function buildSeasonArchive(state, { standingsRows = [], computeRecords = null } = {}) {
  const final = (state.schedule ?? []).find((fixture) => fixture.stage === 'final' && fixture.played) ?? null;
  const championId = state.playoffs?.championId ?? final?.winnerId ?? null;
  const runnerUpId = final
    ? (final.winnerId === final.homeId ? final.awayId : final.homeId)
    : null;
  const seeds = seedsByConference(state);
  const championInfo = playoffSeedInfo(state, championId, seeds);
  const runnerUpInfo = playoffSeedInfo(state, runnerUpId, seeds);
  const userRow = standingsRows.find((row) => row.teamId === state.userTeamId) ?? null;
  const userTeam = teamOf(state, state.userTeamId);
  const userInfo = playoffSeedInfo(state, state.userTeamId, seeds);
  return {
    season: state.season,
    championId,
    championName: championId ? teamLabel(state, championId) : null,
    championSeed: championInfo.seed,
    championConference: championInfo.conference,
    championDivision: championInfo.division,
    championRecord: recordFor(state, championId, computeRecords),
    runnerUpId,
    runnerUpName: runnerUpId ? teamLabel(state, runnerUpId) : null,
    runnerUpSeed: runnerUpInfo.seed,
    runnerUpConference: runnerUpInfo.conference,
    runnerUpDivision: runnerUpInfo.division,
    runnerUpRecord: recordFor(state, runnerUpId, computeRecords),
    playoffTeams: seeds.levante.length + seeds.ponente.length,
    seedsByConference: seeds,
    seeds: [...seeds.levante, ...seeds.ponente],
    final: final ? {
      fixtureId: final.id,
      homeId: final.homeId,
      awayId: final.awayId,
      homeName: teamLabel(state, final.homeId),
      awayName: teamLabel(state, final.awayId),
      homeSeed: final.homeSeed ?? playoffSeedInfo(state, final.homeId, seeds).seed,
      awaySeed: final.awaySeed ?? playoffSeedInfo(state, final.awayId, seeds).seed,
      homeConference: teamOf(state, final.homeId)?.conference ?? null,
      awayConference: teamOf(state, final.awayId)?.conference ?? null,
      neutral: true,
      venue: 'Campo neutro',
      score: [...final.score],
      winnerId: final.winnerId,
    } : null,
    userPosition: userRow?.position ?? userRow?.conferenceRank ?? null,
    userConference: userRow?.conference ?? userTeam?.conference ?? userInfo.conference,
    userDivision: userRow?.division ?? userTeam?.division ?? userInfo.division,
    userDivisionRank: userRow?.divisionRank ?? null,
    userConferenceRank: userRow?.conferenceRank ?? null,
    userSeed: userRow?.seed ?? userInfo.seed,
    userPlayoffStatus: userRow?.playoffStatus ?? null,
    userTiebreakReason: userRow?.tiebreakReason ?? null,
    userRecord: recordFor(state, state.userTeamId, computeRecords),
    standings: standingsRows.map((row) => {
      const team = row.team ?? teamOf(state, row.teamId);
      return {
        teamId: row.teamId,
        teamName: team ? teamLabel(state, row.teamId) : row.teamId,
        conference: row.conference ?? team?.conference ?? null,
        division: row.division ?? team?.division ?? null,
        position: row.position ?? null,
        divisionRank: row.divisionRank ?? null,
        conferenceRank: row.conferenceRank ?? null,
        seed: row.seed ?? playoffSeedInfo(state, row.teamId, seeds).seed,
        playoffStatus: row.playoffStatus ?? null,
        tiebreakReason: row.tiebreakReason ?? null,
        wins: row.wins ?? 0,
        losses: row.losses ?? 0,
        ties: row.ties ?? row.draws ?? team?.ties ?? 0,
        pct: row.pct ?? null,
        pointsFor: row.pointsFor ?? 0,
        pointsAgainst: row.pointsAgainst ?? 0,
        pointDiff: row.pointDiff ?? ((row.pointsFor ?? 0) - (row.pointsAgainst ?? 0)),
        streak: row.streak ?? null,
      };
    }),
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
