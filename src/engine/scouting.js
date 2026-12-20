// Scouting avversarie storico: tendenze di squadra ricavate dai box
// score veri (stagione corrente) e dallo snapshot salvato in archivio
// a fine stagione. Nessun dato inventato: le stagioni archiviate
// prima di questa funzione non hanno tendenze e vengono segnalate.
const round1 = (value) => Math.round(value * 10) / 10;

// Tendenze di una squadra da un elenco di fixture giocate con box score.
export function tendenciesFromFixtures(fixtures, teamId) {
  const totals = {
    games: 0, passAttempts: 0, rushAttempts: 0, passYards: 0, runYards: 0,
    pointsFor: 0, pointsAgainst: 0, turnovers: 0, takeaways: 0,
    sacksMade: 0, sacksTaken: 0, firstDowns: 0, plays: 0,
    oppPassYards: 0, oppRunYards: 0, wins: 0, losses: 0, ties: 0,
  };
  for (const fixture of fixtures ?? []) {
    if (!fixture?.played || !fixture.boxScore?.teams) continue;
    const index = fixture.homeId === teamId ? 0 : fixture.awayId === teamId ? 1 : -1;
    if (index < 0) continue;
    const own = fixture.boxScore.teams[index] ?? {};
    const opp = fixture.boxScore.teams[1 - index] ?? {};
    totals.games++;
    totals.passAttempts += own.passAttempts ?? 0;
    totals.rushAttempts += own.rushAttempts ?? 0;
    totals.passYards += own.passYards ?? 0;
    totals.runYards += own.runYards ?? 0;
    totals.pointsFor += fixture.score?.[index] ?? 0;
    totals.pointsAgainst += fixture.score?.[1 - index] ?? 0;
    totals.turnovers += own.turnovers ?? 0;
    totals.takeaways += opp.turnovers ?? 0;
    totals.sacksMade += opp.sacksTaken ?? 0;
    totals.sacksTaken += own.sacksTaken ?? 0;
    totals.firstDowns += own.firstDowns ?? 0;
    totals.plays += own.plays ?? ((own.passAttempts ?? 0) + (own.rushAttempts ?? 0));
    totals.oppPassYards += opp.passYards ?? 0;
    totals.oppRunYards += opp.runYards ?? 0;
    if (fixture.winnerId === teamId) totals.wins++;
    else if (fixture.winnerId) totals.losses++;
    else totals.ties++;
  }
  if (!totals.games) return null;
  const per = (value) => round1(value / totals.games);
  const attempts = totals.passAttempts + totals.rushAttempts;
  return {
    games: totals.games,
    wins: totals.wins,
    losses: totals.losses,
    ties: totals.ties,
    passShare: attempts ? Math.round((totals.passAttempts / attempts) * 100) : 0,
    passAttemptsPerGame: per(totals.passAttempts),
    rushAttemptsPerGame: per(totals.rushAttempts),
    passYardsPerGame: per(totals.passYards),
    runYardsPerGame: per(totals.runYards),
    pointsForPerGame: per(totals.pointsFor),
    pointsAgainstPerGame: per(totals.pointsAgainst),
    turnoversPerGame: per(totals.turnovers),
    takeawaysPerGame: per(totals.takeaways),
    sacksMadePerGame: per(totals.sacksMade),
    sacksTakenPerGame: per(totals.sacksTaken),
    firstDownsPerGame: per(totals.firstDowns),
    playsPerGame: per(totals.plays),
    oppPassYardsPerGame: per(totals.oppPassYards),
    oppRunYardsPerGame: per(totals.oppRunYards),
  };
}

// Snapshot da salvare nell'archivio di fine stagione: tendenze di
// tutte le squadre piu le tattiche con cui hanno chiuso la stagione.
export function snapshotSeasonTendencies(state) {
  const snapshot = {};
  for (const team of state?.teams ?? []) {
    const tendencies = tendenciesFromFixtures(state.schedule, team.id);
    if (!tendencies) continue;
    snapshot[team.id] = {
      ...tendencies,
      tactics: team.tactics ? { ...team.tactics } : null,
    };
  }
  return snapshot;
}

export function tendencyIdentity(row) {
  if (!row) return '—';
  if (row.passShare >= 58) return 'Passaggio';
  if (row.passShare <= 45) return 'Corsa e controllo';
  return 'Equilibrata';
}

// Storico completo di una squadra: stagione corrente dai box score
// gia giocati, stagioni passate dall'archivio. Righe piu recenti
// prima; missingSeasons elenca le stagioni archiviate senza dati.
export function opponentScoutingHistory(state, teamId) {
  const team = (state?.teams ?? []).find((candidate) => candidate.id === teamId) ?? null;
  const rows = [];
  const current = tendenciesFromFixtures(state?.schedule, teamId);
  const currentArchived = (state?.history ?? []).some((entry) => entry.season === state?.season);
  if (current && !currentArchived) {
    rows.push({
      season: state.season, inProgress: true, ...current,
      tactics: team?.tactics ? { ...team.tactics } : null,
    });
  }
  const missingSeasons = [];
  for (const entry of state?.history ?? []) {
    const saved = entry.teamTendencies?.[teamId];
    if (saved) rows.push({ season: entry.season, inProgress: false, ...saved });
    else missingSeasons.push(entry.season);
  }
  rows.sort((a, b) => b.season - a.season);

  // Media pesata sulle partite di tutte le stagioni con dati.
  let summary = null;
  if (rows.length) {
    const games = rows.reduce((sum, row) => sum + row.games, 0);
    const weighted = (field) => round1(
      rows.reduce((sum, row) => sum + (row[field] ?? 0) * row.games, 0) / games);
    summary = {
      seasons: rows.length,
      games,
      identity: tendencyIdentity(rows[0]),
      passShare: Math.round(weighted('passShare')),
      pointsForPerGame: weighted('pointsForPerGame'),
      pointsAgainstPerGame: weighted('pointsAgainstPerGame'),
      takeawaysPerGame: weighted('takeawaysPerGame'),
      sacksMadePerGame: weighted('sacksMadePerGame'),
    };
    if (rows.length >= 2) {
      summary.passShareTrend = rows[0].passShare - rows[1].passShare;
      summary.pointsTrend = round1(rows[0].pointsForPerGame - rows[1].pointsForPerGame);
      summary.defenseTrend = round1(rows[1].pointsAgainstPerGame - rows[0].pointsAgainstPerGame);
    }
  }
  return { team, rows, missingSeasons: missingSeasons.sort((a, b) => b - a), summary };
}
