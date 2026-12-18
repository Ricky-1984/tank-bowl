// Motore stagione: calendario, classifica, playoff e avanzamento
// manuale. Nessuna grafica: la UI mostra stato, inbox e pulsante
// Continua; qui restano solo regole e simulazioni.
import { simulateMatch, applyPlayerMatchStats, PLAYER_STAT_FIELDS } from './match-engine.js';
import { createRandom } from '../utils/random.js';
import { buildSeasonArchive } from './hall-of-fame.js';
import { recordCareerEvent } from './career-history.js';
import {
  STARTER_SLOTS, applyMatchConsequences, applyWeeklyManagement, autoDepthChart, ensureManagement,
} from './management.js';
import {
  OFFSEASON_PHASES, autoCutRoster, autoDraftUserPick, beginOffseason as beginMarketOffseason,
  closeFreeAgency, ensureMarket, ensurePicks, generateTradeOffers, pruneInbox,
  practiceSquadOffers, promotePracticePlayer, signRecommendedFreeAgents, simulateDraftUntilUser, supplementFreeAgents,
} from './market.js';
import { advanceStadiumProjects, ensureStadiums, stadiumEffects } from './stadium.js';
import {
  applyMatchFinances, applySeasonPrizes, applyWeeklyFinances, ensureFinances,
  financeSummary, formatMoney, resetSeasonFinances,
} from './finances.js';

export const REGULAR_ROUNDS = 18;
export const PLAYOFF_TEAMS = 6;

const STAGE_ORDER = ['regular', 'wildcard', 'semifinal', 'final'];
export const STAGE_LABELS = {
  regular: 'Stagione regolare',
  wildcard: 'Playoff · Wild Card',
  semifinal: 'Playoff · Semifinali',
  final: 'Tank Bowl · Finale',
};

function fixtureId(season, stage, round, index) {
  return `${season}-${stage}-${round}-${index + 1}`;
}

function makeFixture(season, stage, round, index, homeId, awayId, extra = {}) {
  return {
    id: fixtureId(season, stage, round, index),
    season,
    stage,
    round,
    homeId,
    awayId,
    played: false,
    score: null,
    winnerId: null,
    seed: `${season}-${stage}-${round}-${homeId}-${awayId}`,
    boxScore: null,
    ...extra,
  };
}

// Calendario andata/ritorno per 10 squadre: metodo del cerchio,
// 9 giornate di andata e ritorno speculare con casa/trasferta
// invertite. Ogni coppia si incontra due volte, ogni squadra gioca
// 9 partite in casa e 9 fuori.
export function createSchedule(teamIds, season = 2026) {
  if (teamIds.length !== 10) throw new Error('Il calendario richiede 10 squadre');
  const teams = [...teamIds];
  const firstLeg = [];
  let ring = [...teams];
  for (let round = 1; round <= 9; round++) {
    const fixtures = [];
    for (let i = 0; i < 5; i++) {
      const a = ring[i];
      const b = ring[9 - i];
      // Alterna casa/trasferta per non dare serie lunghe uguali.
      const homeFirst = (round + i) % 2 === 0;
      fixtures.push(makeFixture(
        season, 'regular', round, i,
        homeFirst ? a : b,
        homeFirst ? b : a,
      ));
    }
    firstLeg.push(...fixtures);
    ring = [ring[0], ring[9], ...ring.slice(1, 9)];
  }
  const secondLeg = firstLeg.map((fixture, index) => makeFixture(
    season,
    'regular',
    fixture.round + 9,
    index % 5,
    fixture.awayId,
    fixture.homeId,
  ));
  return [...firstLeg, ...secondLeg];
}

export function teamById(state, teamId) {
  return state.teams.find((team) => team.id === teamId) ?? null;
}

function emptyRecord(teamId) {
  return {
    teamId, played: 0, wins: 0, losses: 0,
    pointsFor: 0, pointsAgainst: 0, pointDiff: 0,
    homeWins: 0, homeLosses: 0, awayWins: 0, awayLosses: 0,
    streak: 0, lastResults: [],
  };
}

// Record calcolato dai risultati salvati: niente contatori separati
// che possono divergere dal calendario.
export function computeRecords(state, { includePlayoffs = false } = {}) {
  const records = new Map(state.teams.map((team) => [team.id, emptyRecord(team.id)]));
  const fixtures = [...(state.schedule ?? [])]
    .filter((fixture) => fixture.played && (includePlayoffs || fixture.stage === 'regular'))
    .sort((a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage) || a.round - b.round);
  for (const fixture of fixtures) {
    const home = records.get(fixture.homeId);
    const away = records.get(fixture.awayId);
    if (!home || !away || !fixture.score) continue;
    home.played++; away.played++;
    home.pointsFor += fixture.score[0]; home.pointsAgainst += fixture.score[1];
    away.pointsFor += fixture.score[1]; away.pointsAgainst += fixture.score[0];
    const homeWon = fixture.winnerId === fixture.homeId;
    if (homeWon) {
      home.wins++; home.homeWins++; away.losses++; away.awayLosses++;
    } else {
      away.wins++; away.awayWins++; home.losses++; home.homeLosses++;
    }
    home.lastResults.push(homeWon ? 'V' : 'P');
    away.lastResults.push(homeWon ? 'P' : 'V');
  }
  for (const record of records.values()) {
    record.pointDiff = record.pointsFor - record.pointsAgainst;
    let streak = 0;
    const last = record.lastResults.at(-1);
    for (let i = record.lastResults.length - 1; i >= 0 && record.lastResults[i] === last; i--) streak++;
    record.streak = last ? (last === 'V' ? streak : -streak) : 0;
  }
  return records;
}

function headToHeadWins(state, teamId, tiedIds) {
  return (state.schedule ?? []).filter((fixture) =>
    fixture.stage === 'regular' && fixture.played
    && fixture.winnerId === teamId
    && tiedIds.has(fixture.homeId === teamId ? fixture.awayId : fixture.homeId)
    && (fixture.homeId === teamId || fixture.awayId === teamId)).length;
}

// Classifica: vittorie, scontri diretti tra squadre a pari vittorie,
// differenza punti, punti segnati, nome. Criteri dichiarati in UI.
export function standings(state) {
  const records = computeRecords(state);
  const rows = state.teams.map((team) => ({ team, ...records.get(team.id) }));
  const winsGroups = new Map();
  for (const row of rows) {
    if (!winsGroups.has(row.wins)) winsGroups.set(row.wins, new Set());
    winsGroups.get(row.wins).add(row.teamId);
  }
  for (const row of rows) {
    row.headToHeadWins = headToHeadWins(state, row.teamId, winsGroups.get(row.wins));
  }
  return rows.sort((a, b) =>
    b.wins - a.wins
    || b.headToHeadWins - a.headToHeadWins
    || b.pointDiff - a.pointDiff
    || b.pointsFor - a.pointsFor
    || `${a.team.city} ${a.team.name}`.localeCompare(`${b.team.city} ${b.team.name}`))
    .map((row, index) => ({ ...row, position: index + 1, seed: index < PLAYOFF_TEAMS ? index + 1 : null }));
}

export function syncTeamRecords(state) {
  const records = computeRecords(state, { includePlayoffs: true });
  for (const team of state.teams) {
    const record = records.get(team.id);
    team.wins = record.wins;
    team.losses = record.losses;
    team.pointsFor = record.pointsFor;
    team.pointsAgainst = record.pointsAgainst;
  }
}

function compactPlayerRows(rows = []) {
  return rows.map((row) => {
    const compact = {
      playerId: row.playerId, teamId: row.teamId, name: row.name,
      role: row.role, number: row.number ?? null,
    };
    for (const field of PLAYER_STAT_FIELDS) {
      if (row[field]) compact[field] = row[field];
    }
    return compact;
  });
}

export function expandPlayerRows(rows = []) {
  return rows.map((row) => ({
    ...Object.fromEntries(PLAYER_STAT_FIELDS.map((field) => [field, 0])),
    ...row,
  }));
}

export function fixtureBoxScore(fixture) {
  if (!fixture?.boxScore) return null;
  return {
    seed: fixture.seed,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
    score: fixture.score,
    winnerId: fixture.winnerId,
    stats: fixture.boxScore.teams,
    playerStats: fixture.boxScore.players.map(expandPlayerRows),
  };
}

function addInbox(state, message) {
  state.inbox ??= [];
  if (state.inbox.some((item) => item.id === message.id)) return;
  state.inbox.unshift({ read: false, season: state.season, ...message });
  pruneInbox(state);
}

function teamLabel(state, teamId) {
  const team = teamById(state, teamId);
  return team ? `${team.city} ${team.name}`.trim() : teamId;
}

// Registra un risultato una sola volta: box score compatto salvato,
// statistiche stagionali accumulate, record ricalcolati.
export function recordFixtureResult(state, fixture, result) {
  if (!fixture || fixture.played) return false;
  fixture.played = true;
  fixture.score = [...result.score];
  fixture.winnerId = result.winnerId;
  fixture.boxScore = {
    teams: result.stats,
    players: result.playerStats.map(compactPlayerRows),
  };
  fixture.injuries = result.injuries ?? [];
  applyPlayerMatchStats(state.teams, result, { stage: fixture.stage });
  applyMatchConsequences(state, fixture, result);
  applyMatchFinances(state, fixture);
  syncTeamRecords(state);
  state.lastMatch = {
    fixtureId: fixture.id,
    seed: fixture.seed,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
    score: [...result.score],
  };
  const userInjuries = (result.injuries ?? []).filter((injury) => injury.teamId === state.userTeamId);
  if (userInjuries.length) {
    addInbox(state, {
      id: `infortuni-${fixture.id}`,
      kind: 'injuries',
      fixtureId: fixture.id,
      title: userInjuries.length === 1 ? 'Un infortunio nella tua squadra' : `${userInjuries.length} infortuni nella tua squadra`,
      body: userInjuries.map((injury) => `${injury.name} (${injury.role}): ${injury.label}, fuori circa ${injury.weeks} ${injury.weeks === 1 ? 'settimana' : 'settimane'}. La formazione userà la migliore riserva disponibile.`).join(' '),
    });
  }
  if (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId) {
    const won = fixture.winnerId === state.userTeamId;
    addInbox(state, {
      id: `risultato-${fixture.id}`,
      kind: 'result',
      fixtureId: fixture.id,
      title: `${won ? 'Vittoria' : 'Sconfitta'}: ${teamLabel(state, fixture.homeId)} ${result.score[0]}–${result.score[1]} ${teamLabel(state, fixture.awayId)}`,
      body: `${STAGE_LABELS[fixture.stage]}${fixture.stage === 'regular' ? `, giornata ${fixture.round}` : ''}. Box score salvato in Lega e Partita.`,
    });
  }
  return true;
}

export function simulateFixture(state, fixture) {
  if (!fixture || fixture.played) return null;
  const home = teamById(state, fixture.homeId);
  const away = teamById(state, fixture.awayId);
  const result = simulateMatch(home, away, { seed: fixture.seed, homeAdvantage: stadiumEffects(state, home).homeAdvantage });
  recordFixtureResult(state, fixture, result);
  return result;
}

export function currentStage(state) {
  return state.phase === 'regular' ? 'regular'
    : ['wildcard', 'semifinal', 'final'].includes(state.phase) ? state.phase
      : null;
}

export function currentFixtures(state) {
  const stage = currentStage(state);
  if (!stage) return [];
  return (state.schedule ?? []).filter((fixture) =>
    fixture.stage === stage && (stage !== 'regular' || fixture.round === state.week));
}

export function nextUserFixture(state) {
  return currentFixtures(state).find((fixture) =>
    !fixture.played
    && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId)) ?? null;
}

export function nextAction(state) {
  ensureSeason(state);
  if (state.phase === 'season-end') {
    return { type: 'new-season', label: 'Apri offseason: draft e mercato' };
  }
  if (OFFSEASON_PHASES.includes(state.phase)) {
    const labels = {
      'offseason-draft': 'Vai al draft',
      'offseason-free-agency': 'Vai alla free agency',
      preseason: 'Vai ai tagli preseason',
    };
    return { type: 'offseason', label: labels[state.phase] };
  }
  const userFixture = nextUserFixture(state);
  if (userFixture) {
    return {
      type: 'user-match',
      fixture: userFixture,
      label: `Gioca: ${teamLabel(state, userFixture.homeId)} – ${teamLabel(state, userFixture.awayId)}`,
    };
  }
  const pending = currentFixtures(state).filter((fixture) => !fixture.played);
  if (pending.length) {
    return {
      type: 'simulate-round',
      fixtures: pending,
      label: state.phase === 'regular'
        ? `Continua: simula la giornata ${state.week} e avanza`
        : `Continua: simula ${STAGE_LABELS[state.phase]}`,
    };
  }
  return { type: 'advance', label: 'Continua' };
}

function setupPlayoffs(state) {
  const table = standings(state);
  const seeds = table.slice(0, PLAYOFF_TEAMS).map((row) => row.teamId);
  state.playoffs = { seeds, championId: null };
  state.phase = 'wildcard';
  state.week = 19;
  state.schedule.push(
    makeFixture(state.season, 'wildcard', 19, 0, seeds[2], seeds[5], { homeSeed: 3, awaySeed: 6 }),
    makeFixture(state.season, 'wildcard', 19, 1, seeds[3], seeds[4], { homeSeed: 4, awaySeed: 5 }),
  );
  const userSeed = seeds.indexOf(state.userTeamId) + 1;
  addInbox(state, {
    id: `playoff-${state.season}`,
    kind: 'playoffs',
    title: userSeed ? `Playoff: sei testa di serie n. ${userSeed}` : 'Playoff: sei fuori dalle prime sei',
    body: userSeed && userSeed <= 2
      ? 'Hai il bye al primo turno: Continua simula le Wild Card e poi giochi la semifinale in casa.'
      : userSeed
        ? 'Si parte dalle Wild Card: partita secca, chi perde va a casa.'
        : 'La tua stagione è finita: Continua simula i playoff fino al Tank Bowl.',
  });
}

function setupSemifinals(state) {
  const seeds = state.playoffs.seeds;
  const winners = state.schedule
    .filter((fixture) => fixture.stage === 'wildcard')
    .map((fixture) => fixture.winnerId);
  const winnerSeeds = winners
    .map((teamId) => ({ teamId, seed: seeds.indexOf(teamId) + 1 }))
    .sort((a, b) => a.seed - b.seed);
  // Reseeding: n.1 contro la peggiore testa di serie rimasta.
  const pairings = [
    { homeId: seeds[0], homeSeed: 1, away: winnerSeeds.at(-1) },
    { homeId: seeds[1], homeSeed: 2, away: winnerSeeds[0] },
  ];
  state.phase = 'semifinal';
  state.week = 20;
  pairings.forEach((pairing, index) => {
    state.schedule.push(makeFixture(
      state.season, 'semifinal', 20, index,
      pairing.homeId, pairing.away.teamId,
      { homeSeed: pairing.homeSeed, awaySeed: pairing.away.seed },
    ));
  });
  addInbox(state, {
    id: `semifinali-${state.season}`,
    kind: 'playoffs',
    title: 'Semifinali pronte',
    body: pairings.map((pairing) =>
      `${teamLabel(state, pairing.homeId)} – ${teamLabel(state, pairing.away.teamId)}`).join(' · '),
  });
}

function setupFinal(state) {
  const seeds = state.playoffs.seeds;
  const finalists = state.schedule
    .filter((fixture) => fixture.stage === 'semifinal')
    .map((fixture) => ({ teamId: fixture.winnerId, seed: seeds.indexOf(fixture.winnerId) + 1 }))
    .sort((a, b) => a.seed - b.seed);
  state.phase = 'final';
  state.week = 21;
  state.schedule.push(makeFixture(
    state.season, 'final', 21, 0,
    finalists[0].teamId, finalists[1].teamId,
    { homeSeed: finalists[0].seed, awaySeed: finalists[1].seed },
  ));
  addInbox(state, {
    id: `finale-${state.season}`,
    kind: 'playoffs',
    title: `Tank Bowl: ${teamLabel(state, finalists[0].teamId)} – ${teamLabel(state, finalists[1].teamId)}`,
    body: 'Finale secca: chi vince alza il trofeo.',
  });
}

function finishSeason(state) {
  const final = state.schedule.find((fixture) => fixture.stage === 'final');
  state.playoffs.championId = final.winnerId;
  state.phase = 'season-end';
  if (final.winnerId === state.userTeamId) {
    recordCareerEvent(state, {
      id: `titolo-${state.season}`, kind: 'titolo', week: 21,
      title: `Campione Tank Bowl ${state.season}`,
      body: 'Trofeo in bacheca: guarda la finale nel box score.',
      href: `#/partita/${encodeURIComponent(final.id)}`,
    });
  }
  applySeasonPrizes(state, standings(state));
  addInbox(state, {
    id: `campione-${state.season}`,
    kind: 'champion',
    fixtureId: final.id,
    title: `${teamLabel(state, final.winnerId)} vince il Tank Bowl ${state.season}`,
    body: final.winnerId === state.userTeamId
      ? 'Campione! Premi e bonus incassati. Quando sei pronto, Continua apre l’offseason: draft, free agency e tagli.'
      : 'Stagione chiusa, premi incassati. Quando sei pronto, Continua apre l’offseason: draft, free agency e tagli.',
  });
}

function advanceAfterRound(state) {
  if (state.phase === 'regular') {
    if (state.week < REGULAR_ROUNDS) {
      state.week++;
      addInbox(state, {
        id: `giornata-${state.season}-${state.week}`,
        kind: 'week',
        title: `Giornata ${state.week} pronta`,
        body: 'Controlla classifica e prossima avversaria, poi gioca quando sei pronto.',
      });
    } else {
      setupPlayoffs(state);
    }
  } else if (state.phase === 'wildcard') setupSemifinals(state);
  else if (state.phase === 'semifinal') setupFinal(state);
  else if (state.phase === 'final') finishSeason(state);
}

// Pulsante Continua: non salta mai la partita dell'utente. Se la sua
// partita è da giocare restituisce l'azione; altrimenti simula le
// altre partite del turno e avanza di un passo.
export function continueSeason(state) {
  ensureSeason(state);
  if (state.phase === 'season-end') return { type: 'new-season' };
  if (OFFSEASON_PHASES.includes(state.phase)) return { type: 'offseason', phase: state.phase };
  const userFixture = nextUserFixture(state);
  if (userFixture) return { type: 'user-match', fixture: userFixture };
  const pending = currentFixtures(state).filter((fixture) => !fixture.played);
  const results = pending.map((fixture) => {
    simulateFixture(state, fixture);
    return fixture;
  });
  if (results.length) {
    addInbox(state, {
      id: `turno-${state.season}-${state.phase}-${state.week}`,
      kind: 'round',
      title: state.phase === 'regular'
        ? `Risultati giornata ${state.week}`
        : `Risultati ${STAGE_LABELS[state.phase]}`,
      body: results.map((fixture) =>
        `${teamLabel(state, fixture.homeId)} ${fixture.score[0]}–${fixture.score[1]} ${teamLabel(state, fixture.awayId)}`).join(' · '),
    });
  }
  const weeklyKey = `${state.season}-${state.phase}-${state.week}`;
  const completedProjects = advanceStadiumProjects(state);
  for (const done of completedProjects) {
    if (done.teamId === state.userTeamId) addInbox(state, {
      id: `stadio-completato-${weeklyKey}`, kind: 'stadium',
      title: 'Lavori stadio completati', body: `${done.label}: il nuovo stadio è pronto. Dettagli in Stadio.`,
    });
  }
  const weekly = applyWeeklyManagement(state, weeklyKey);
  const financeReport = applyWeeklyFinances(state, weeklyKey);
  generateTradeOffers(state);
  if (financeReport?.[state.userTeamId]) {
    const userFinance = financeReport[state.userTeamId];
    const summary = financeSummary(state, teamById(state, state.userTeamId));
    addInbox(state, {
      id: `finanze-${weeklyKey}`,
      kind: 'finance',
      title: 'Rapporto finanziario settimanale',
      body: `Entrate rate ${formatMoney(userFinance.income)}, uscite ${formatMoney(userFinance.expenses)} (stipendi, staff, manutenzione${summary.cash < 0 ? ', interessi sul rosso' : ''}). Cassa: ${formatMoney(summary.cash)}. Dettagli in Finanze.`,
    });
  }
  if (weekly?.user) {
    const bits = [
      `Allenamento ${weekly.user.focus}/${weekly.user.intensity}`,
      `morale medio ${weekly.user.morale}`,
      `condizione titolari ${weekly.user.condition}`,
      weekly.user.injured ? `${weekly.user.injured} infortunati` : 'nessun infortunato',
    ];
    if (weekly.recoveries.length) bits.push(`rientri: ${weekly.recoveries.join(', ')}`);
    if (weekly.growth.length) bits.push(`crescita overall: ${weekly.growth.join(', ')}`);
    addInbox(state, {
      id: `gestione-${weeklyKey}`,
      kind: 'management',
      title: 'Rapporto settimanale gestione',
      body: `${bits.join(' · ')}. Dettagli in Tattiche e Allenamento.`,
    });
  }
  advanceAfterRound(state);
  // Offerte CPU sulla tua practice squad: avviso in inbox, decisione
  // in Mercato → Rosa e practice (accetta indennizzo o rifiuta).
  for (const offer of practiceSquadOffers(state)) {
    addInbox(state, {
      id: `inbox-${offer.id}`,
      kind: 'market',
      title: `Practice squad: ${teamLabel(state, offer.fromTeamId)} vuole ${offer.playerName}`,
      body: `${offer.playerName} (${offer.role} ${offer.overall}) è nella tua practice squad: ${teamLabel(state, offer.fromTeamId)} offre un indennizzo di ${formatMoney(offer.compensation)} per prenderlo in rosa. Decidi in Mercato → Rosa e practice: se rifiuti, resta tuo.`,
    });
  }
  return { type: 'advanced', results, phase: state.phase, week: state.week };
}

function resetSeasonStats(state, { archiveCareer = false } = {}) {
  for (const team of state.teams) {
    team.wins = 0; team.losses = 0; team.pointsFor = 0; team.pointsAgainst = 0;
    for (const player of team.roster) {
      if (archiveCareer && player.seasonStats) {
        player.careerStats ??= {};
        for (const [field, value] of Object.entries(player.seasonStats)) {
          if (Number.isFinite(value)) player.careerStats[field] = (player.careerStats[field] ?? 0) + value;
        }
      }
      player.seasonStats = {};
      player.regularSeasonStats = {};
      player.playoffStats = {};
    }
  }
}

export function startSeason(state, { rotate = false } = {}) {
  const ids = state.teams.map((team) => team.id);
  const order = rotate
    ? [...ids.slice(state.season % ids.length), ...ids.slice(0, state.season % ids.length)]
    : ids;
  state.schedule = createSchedule(order, state.season);
  state.playoffs = { seeds: [], championId: null };
  state.phase = 'regular';
  state.week = 1;
  state.lastMatch = null;
  resetSeasonStats(state);
  ensureManagement(state);
  ensureMarket(state);
  ensurePicks(state, [state.season + 1, state.season + 2]);
  resetSeasonFinances(state);
  for (const team of state.teams) autoDepthChart(team, { onlyMissing: true });
  addInbox(state, {
    id: `inizio-${state.season}`,
    kind: 'season',
    title: `Stagione ${state.season} al via`,
    body: '18 giornate andata/ritorno, prime sei ai playoff, bye per le prime due. Avanzamento manuale con Continua.',
  });
  return state;
}

// Migrazione salvataggi fase 1: crea calendario e azzera record e
// statistiche delle partite di prova, senza perdere squadre e rosa.
export function ensureSeason(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  state.inbox ??= [];
  pruneInbox(state);
  state.history ??= [];
  ensureManagement(state);
  ensureMarket(state);
  ensureFinances(state);
  ensureStadiums(state);
  // Offseason vera ha draft/mercato; un vecchio salvataggio in
  // "preseason" senza calendario va migrato alla stagione regolare.
  const inOffseason = OFFSEASON_PHASES.includes(state.phase) && Boolean(state.draft);
  if (!inOffseason && (!Array.isArray(state.schedule) || !state.schedule.length)) {
    state.season ??= 2026;
    startSeason(state);
    addInbox(state, {
      id: `migrazione-fase2-${state.season}`,
      kind: 'season',
      title: 'Fase 2: stagione avviata',
      body: 'Calendario, classifica e playoff sono attivi. Record e statistiche delle partite di prova sono stati azzerati.',
    });
  }
  state.playoffs ??= { seeds: [], championId: null };
  // Salvataggi precedenti: le statistiche playoff erano gia nei totali
  // stagionali e in carriera, ma senza split. Lo ricostruiamo dai box
  // score salvati senza toccare i totali, cosi niente doppi conteggi.
  if (state.statsSplitVersion !== 1) {
    for (const team of state.teams) {
      for (const player of team.roster ?? []) {
        player.regularSeasonStats = {};
        player.playoffStats = {};
      }
    }
    for (const fixture of state.schedule ?? []) {
      if (!fixture.played || !fixture.boxScore) continue;
      applyPlayerMatchStats(state.teams, fixtureBoxScore(fixture), {
        stage: fixture.stage,
        totals: false,
      });
    }
    state.statsSplitVersion = 1;
  }
  state.week ??= 1;
  syncTeamRecords(state);
  return state;
}

// Apertura offseason interattiva: archivio stagione, contratti,
// ritiri, ordine draft e protezioni risolte. Poi l'utente gioca
// draft, free agency unica e tagli in pagina Mercato.
export function beginOffseason(state) {
  ensureSeason(state);
  if (state.phase !== 'season-end') return false;
  const table = standings(state);
  return beginMarketOffseason(state, {
    standingsRows: table,
    archiveSeason: () => {
      state.history.push(buildSeasonArchive(state, {
        standingsRows: table,
        computeRecords,
      }));
      for (const team of state.teams) {
        for (const player of team.roster) {
          if (player.seasonStats) {
            player.careerStats ??= {};
            for (const [field, value] of Object.entries(player.seasonStats)) {
              if (Number.isFinite(value)) player.careerStats[field] = (player.careerStats[field] ?? 0) + value;
            }
          }
        }
      }
    },
  });
}

// Dai tagli preseason alla stagione regolare: rose a 53 (promozioni
// practice squad o firme minime se sotto), calendario nuovo.
export function startRegularSeason(state) {
  ensureSeason(state);
  if (state.phase !== 'preseason') return false;
  const user = teamById(state, state.userTeamId);
  if (user.roster.length > 53) return false;
  // Due passaggi: prima tutti i tagli CPU (i tagliati tornano nel
  // pool), poi i riempimenti. In un passaggio solo chi era corto e
  // veniva prima in lista restava sotto i 53 a pool esaurito.
  for (const team of state.teams) {
    if (!team.isUser) autoCutRoster(state, team.id);
  }
  // Riempimenti in ordine inverso alla classifica (ordine draft),
  // non in ordine di lista: chi è in fondo alla lista non deve
  // prendere ogni anno gli scarti del pool.
  const fillOrder = [...state.teams].sort((a, b) => {
    const order = state.draft?.order ?? [];
    const ai = order.indexOf(a.id); const bi = order.indexOf(b.id);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  for (const team of fillOrder) {
    let guard = 0;
    while (team.roster.length < 53 && guard++ < 40) {
      supplementFreeAgents(state);
      const practice = team.practiceSquad?.[0];
      if (practice && promotePracticePlayer(state, team.id, practice.id).ok) continue;
      const freeAgent = [...(state.freeAgents ?? [])]
        .sort((a, b) => b.overall - a.overall)[0];
      if (!freeAgent) break;
      state.freeAgents = state.freeAgents.filter((player) => player.id !== freeAgent.id);
      freeAgent.contract = { salary: 0.55, yearsLeft: 1, type: 'veteran' };
      team.roster.push(freeAgent);
    }
    // Riparazione ruoli scoperti: mai iniziare sotto i minimi da
    // titolari (2 CB e 2 S compresi), anche se draft/free agency
    // hanno riempito la rosa trascurando un ruolo. Se la rosa e gia
    // a 53 esce il peggior esubero sopra il minimo del suo ruolo.
    const minimums = Object.fromEntries(STARTER_SLOTS);
    for (const [role, minimum] of STARTER_SLOTS) {
      while (team.roster.filter((player) => player.role === role).length < minimum) {
        supplementFreeAgents(state);
        const candidate = [...state.freeAgents].filter((player) => player.role === role)
          .sort((a, b) => b.overall - a.overall)[0];
        if (!candidate) break;
        if (team.roster.length >= 53) {
          const counts = {};
          for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
          const surplus = [...team.roster]
            .filter((player) => counts[player.role] > (minimums[player.role] ?? 1))
            .sort((a, b) => a.overall - b.overall)[0];
          if (!surplus) break;
          team.roster = team.roster.filter((player) => player.id !== surplus.id);
          state.freeAgents.push(surplus);
        }
        state.freeAgents = state.freeAgents.filter((player) => player.id !== candidate.id);
        candidate.contract = { salary: 0.55, yearsLeft: 1, type: 'veteran' };
        team.roster.push(candidate);
      }
    }
    autoDepthChart(team, { onlyMissing: true });
  }
  if (state.management) {
    delete state.management.lastWeeklyKey;
    delete state.management.lastStaffChangeKey;
    delete state.management.lastWeeklyReport;
  }
  startSeason(state, { rotate: true });
  addInbox(state, {
    id: `nuova-stagione-${state.season}`,
    kind: 'season',
    title: `Stagione ${state.season} al via`,
    body: 'Offseason chiusa: draft, free agency e tagli completati. Rose a 53, calendario nuovo, finanze azzerate per la stagione.',
  });
  return true;
}

// Nuova stagione automatica completa (test, simulazioni in massa):
// offseason giocata dalla CPU anche per l'utente, poi regolare.
export function startNextSeason(state) {
  ensureSeason(state);
  if (state.phase !== 'season-end') return false;
  if (!beginOffseason(state)) return false;
  let guard = 0;
  while (state.phase === 'offseason-draft' && guard++ < 80) {
    simulateDraftUntilUser(state);
    if (state.phase === 'offseason-draft') autoDraftUserPick(state);
  }
  if (state.phase === 'offseason-free-agency') {
    signRecommendedFreeAgents(state, 58);
    closeFreeAgency(state);
  }
  if (state.phase === 'preseason') {
    autoCutRoster(state, state.userTeamId);
    return startRegularSeason(state);
  }
  return false;
}

// Simulazione completa per test e bilanciamento: gioca anche la
// partita dell'utente, un turno alla volta tramite Continua.
export function simulateSeason(state) {
  ensureSeason(state);
  let guard = 0;
  while (state.phase !== 'season-end' && guard++ < 100) {
    const action = continueSeason(state);
    if (action.type === 'user-match') simulateFixture(state, action.fixture);
  }
  return state;
}
