// Motore stagione: calendario, classifica, playoff e avanzamento
// manuale. Nessuna grafica: la UI mostra stato, inbox e pulsante
// Continua; qui restano solo regole e simulazioni.
import { simulateMatch, applyPlayerMatchStats, PLAYER_STAT_FIELDS } from './match-engine.js';
import { currentLocale } from '../utils/language.js';
import {
  CONFERENCES, createLeagueSchedule, leagueStandings, conferenceStandings,
  rankDivision, playoffSeeds, conferenceLabel, divisionLabel,
} from './league.js';
import { createRandom } from '../utils/random.js';
import { buildSeasonArchive } from './hall-of-fame.js';
import { recordCareerEvent, recordCareerMilestone } from './career-history.js';
import {
  STARTER_SLOTS, applyDailyRecovery, applyMatchConsequences, applyTrainingDay,
  autoDepthChart, ensureManagement, ensureTrainingPlan, generateTrainingPlan,
  injuredPlayers, injuryLabel, preparationRating,
} from './management.js';
import {
  addDays, assignPlayoffSlot, assignRegularSlots, dayTheme, diffDays, finalDate,
  formatDate, formatDateShort, offseasonTimeline, phaseWindow, playoffDate,
  roundSunday, seasonStartSunday, tradeDeadlineDate, weekday,
} from './calendar.js';
import {
  OFFSEASON_PHASES, autoCutRoster, autoDraftUserPick, beginOffseason as beginMarketOffseason,
  closeFreeAgency, ensureMarket, ensurePicks, generateCpuCpuTrades, generateTradeOffers, pruneInbox,
  enforceSalaryCap, fillCpuPracticeSquads, finalRosterGate, maintainCpuRosters, practiceSquadOffers,
  remindUserPracticeSquad, renewCpuContracts, signRecommendedFreeAgents, simulateDraftUntilUser,
} from './market.js';
import { advanceStadiumProjects, ensureStadiums, stadiumEffects } from './stadium.js';
import {
  applyMatchFinances, applySeasonPrizes, applyWeeklyFinances, capSummary,
  economyGrowthRates, ensureEconomy, ensureFinances, financeSummary, formatMoney,
  resetSeasonFinances, salaryCapForSeason, salaryFor, tvBaseAnnual,
} from './finances.js';

export const REGULAR_ROUNDS = 18;
export const PLAYOFF_TEAMS = 14;
export const PLAYOFF_TEAMS_PER_CONFERENCE = 7;

const STAGE_ORDER = ['regular', 'wildcard', 'divisional', 'conference', 'final'];
export const STAGE_LABELS = {
  regular: 'Stagione regolare',
  wildcard: 'Playoff · Wild Card',
  divisional: 'Playoff · Divisional',
  conference: 'Playoff · Conference Finals',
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

// Calendario NFL a 32 squadre: formula avversari, rotazioni, bye e
// settimana 18 di Division da league.js; qui assegniamo ID e slot.
export function createSchedule(teams, season = 2026, options = {}) {
  const base = createLeagueSchedule(teams, season, options);
  const fixtures = base.map((fixture, index) => makeFixture(
    season, 'regular', fixture.round, index,
    fixture.homeId, fixture.awayId,
    {
      category: fixture.category,
      conference: fixture.conference ?? null,
      division: fixture.division ?? null,
    },
  ));
  return assignRegularSlots(fixtures, season);
}

export function byeWeekForTeam(state, teamId) {
  const playedWeeks = new Set((state.schedule ?? [])
    .filter((fixture) => fixture.stage === 'regular'
      && (fixture.homeId === teamId || fixture.awayId === teamId))
    .map((fixture) => fixture.round));
  for (let week = 1; week <= 18; week++) if (!playedWeeks.has(week)) return week;
  return null;
}

export function teamById(state, teamId) {
  return state.teams.find((team) => team.id === teamId) ?? null;
}

function emptyRecord(teamId) {
  return {
    teamId, played: 0, wins: 0, losses: 0, ties: 0,
    pointsFor: 0, pointsAgainst: 0, pointDiff: 0,
    homeWins: 0, homeLosses: 0, homeTies: 0, awayWins: 0, awayLosses: 0, awayTies: 0,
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
    const tied = !fixture.winnerId || fixture.score[0] === fixture.score[1];
    const homeWon = !tied && fixture.winnerId === fixture.homeId;
    if (tied) {
      home.ties++; home.homeTies++; away.ties++; away.awayTies++;
    } else if (homeWon) {
      home.wins++; home.homeWins++; away.losses++; away.awayLosses++;
    } else {
      away.wins++; away.awayWins++; home.losses++; home.homeLosses++;
    }
    home.lastResults.push(tied ? 'N' : homeWon ? 'V' : 'P');
    away.lastResults.push(tied ? 'N' : homeWon ? 'P' : 'V');
  }
  for (const record of records.values()) {
    record.pointDiff = record.pointsFor - record.pointsAgainst;
    let streak = 0;
    const last = record.lastResults.at(-1);
    for (let i = record.lastResults.length - 1; i >= 0 && record.lastResults[i] === last; i--) streak++;
    record.streak = last === 'V' ? streak : last === 'P' ? -streak : 0;
  }
  return records;
}

// Classifiche NFL: Division, Conference, seed e tiebreaker
// integrali sono in league.js. standings() resta la vista lega
// usata da premi, archivio e UI esistenti.
export function standings(state) {
  return leagueStandings(state);
}

export function divisionStandings(state) {
  return CONFERENCES.flatMap((conference) =>
    ['est', 'nord', 'sud', 'ovest'].map((division) => ({
      conference,
      division,
      label: `${conferenceLabel(conference)} · ${divisionLabel(division)}`,
      rows: rankDivision(state, conference, division),
    })));
}

export { conferenceStandings };

export function syncTeamRecords(state) {
  const records = computeRecords(state, { includePlayoffs: true });
  for (const team of state.teams) {
    const record = records.get(team.id);
    team.wins = record.wins;
    team.losses = record.losses;
    team.ties = record.ties;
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
  state.inbox.unshift({ read: false, season: state.season, date: state.calendar?.date ?? null, ...message });
  pruneInbox(state);
}

function teamLabel(state, teamId) {
  const team = teamById(state, teamId);
  return team ? `${team.city} ${team.name}`.trim() : teamId;
}

function playerPerformanceScore(row, winnerId) {
  const value = (field) => Number(row?.[field]) || 0;
  return value('passYards') * 0.04
    + value('passCompletions') * 0.08
    + value('passTouchdowns') * 4
    - value('interceptionsThrown') * 3
    - value('sacksTaken') * 0.5
    + value('rushYards') * 0.1
    + value('rushTouchdowns') * 6
    + value('receptions') * 0.45
    + value('receivingYards') * 0.1
    + value('receivingTouchdowns') * 6
    + value('tackles') * 0.9
    + value('sacks') * 4
    + value('interceptions') * 6
    + value('forcedFumbles') * 3
    + value('fumbleRecoveries') * 3
    + value('defensiveTouchdowns') * 8
    + value('safeties') * 5
    + value('fieldGoalsMade') * 3
    + value('extraPointsMade')
    + value('twoPointConversions') * 2
    + value('puntYards') * 0.01
    + (value('kickoffReturnYards') + value('puntReturnYards')) * 0.06
    - value('fumblesLost') * 3
    // A parità di prestazione pesa chi ha portato a casa la gara,
    // senza impedire a un giocatore sconfitto di essere il migliore.
    + (row?.teamId === winnerId ? 2 : 0);
}

export function bestMatchPlayer(result, winnerId = result?.winnerId) {
  const rows = (result?.playerStats ?? []).flat().filter(Boolean);
  if (!rows.length) return null;
  return [...rows].sort((a, b) =>
    playerPerformanceScore(b, winnerId) - playerPerformanceScore(a, winnerId)
    || String(a.name).localeCompare(String(b.name)))[0];
}

function playerPerformanceSummary(row) {
  const value = (field) => Number(row?.[field]) || 0;
  const parts = [];
  if (value('passAttempts')) {
    parts.push(`${value('passCompletions')}/${value('passAttempts')} passaggi per ${value('passYards')} yard`
      + `${value('passTouchdowns') ? ` e ${value('passTouchdowns')} TD` : ''}`
      + `${value('interceptionsThrown') ? `, ${value('interceptionsThrown')} intercett${value('interceptionsThrown') === 1 ? 'o' : 'i'}` : ''}`);
  }
  if (value('rushAttempts') || value('rushYards') || value('rushTouchdowns')) {
    parts.push(`${value('rushYards')} yard corse${value('rushTouchdowns') ? ` e ${value('rushTouchdowns')} TD` : ''}`);
  }
  if (value('receptions') || value('receivingYards') || value('receivingTouchdowns')) {
    parts.push(`${value('receptions')} ricezioni per ${value('receivingYards')} yard`
      + `${value('receivingTouchdowns') ? ` e ${value('receivingTouchdowns')} TD` : ''}`);
  }
  const defensive = [];
  if (value('tackles')) defensive.push(`${value('tackles')} placcaggi`);
  if (value('sacks')) defensive.push(`${value('sacks')} sack`);
  if (value('interceptions')) defensive.push(`${value('interceptions')} intercett${value('interceptions') === 1 ? 'o' : 'i'}`);
  if (value('forcedFumbles')) defensive.push(`${value('forcedFumbles')} fumble forzati`);
  if (value('fumbleRecoveries')) defensive.push(`${value('fumbleRecoveries')} fumble recuperati`);
  if (value('defensiveTouchdowns')) defensive.push(`${value('defensiveTouchdowns')} TD difensivi`);
  if (value('safeties')) defensive.push(`${value('safeties')} safety`);
  if (defensive.length) parts.push(defensive.join(', '));
  if (value('fieldGoalsAttempted') || value('extraPointsAttempted')) {
    const kicking = [];
    if (value('fieldGoalsAttempted')) kicking.push(`${value('fieldGoalsMade')}/${value('fieldGoalsAttempted')} field goal`);
    if (value('extraPointsAttempted')) kicking.push(`${value('extraPointsMade')}/${value('extraPointsAttempted')} extra point`);
    parts.push(kicking.join(', '));
  }
  if (value('punts')) {
    parts.push(`${value('punts')} punt, media ${(value('puntYards') / value('punts')).toLocaleString(currentLocale(), { maximumFractionDigits: 1 })} yard`);
  }
  const returnYards = value('kickoffReturnYards') + value('puntReturnYards');
  if (returnYards) parts.push(`${returnYards} yard su ritorno`);
  if (value('twoPointConversions')) parts.push(`${value('twoPointConversions')} conversioni da 2`);
  return parts.slice(0, 4).join('; ');
}

function formatMatchMoney(value) {
  const amount = Number(value) || 0;
  return `${amount < 0 ? '−' : ''}${Math.abs(amount).toLocaleString(currentLocale(), {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })} M€`;
}

function turnoversLabel(count) {
  return `${count} ${count === 1 ? 'palla persa' : 'palle perse'}`;
}

function matchMessageBody(state, fixture, result, matchFinances) {
  const userIndex = fixture.homeId === state.userTeamId ? 0 : 1;
  const opponentIndex = 1 - userIndex;
  const userStats = result.stats?.[userIndex] ?? {};
  const opponentStats = result.stats?.[opponentIndex] ?? {};
  const opponentId = userIndex === 0 ? fixture.awayId : fixture.homeId;
  const margin = Math.abs(result.score[0] - result.score[1]);
  const outcome = !fixture.winnerId
    ? 'Pareggio dopo overtime'
    : fixture.winnerId === state.userTeamId
      ? (margin <= 3 ? 'Vittoria di misura' : margin >= 21 ? 'Vittoria netta' : 'Vittoria')
      : (margin <= 3 ? 'Sconfitta di misura' : margin >= 21 ? 'Sconfitta netta' : 'Sconfitta');
  const paragraphs = [
    `${STAGE_LABELS[fixture.stage]}${fixture.stage === 'regular' ? `, giornata ${fixture.round}` : ''}. `
      + `Recap: ${outcome.toLowerCase()} con ${userStats.totalYards ?? 0} yard totali `
      + `(${userStats.passYards ?? 0} passate, ${userStats.runYards ?? 0} corse), `
      + `${userStats.firstDowns ?? 0} primi down e ${turnoversLabel(userStats.turnovers ?? 0)}. `
      + `${teamLabel(state, opponentId)}: ${opponentStats.totalYards ?? 0} yard totali e `
      + `${turnoversLabel(opponentStats.turnovers ?? 0)}.`,
  ];

  const best = bestMatchPlayer(result, fixture.winnerId);
  if (best) {
    const summary = playerPerformanceSummary(best);
    paragraphs.push(`Migliore in campo: ${best.name} (${best.role}, ${teamLabel(state, best.teamId)})`
      + `${summary ? ` — ${summary}.` : '.'}`);
  }

  const userShare = matchFinances?.shares?.[state.userTeamId];
  if (userShare && (fixture.homeId === state.userTeamId || matchFinances.neutralVenue)) {
    const occupancy = matchFinances.capacity
      ? Math.round(matchFinances.attendance / matchFinances.capacity * 100)
      : null;
    const incomeLines = [
      `Biglietti: ${formatMatchMoney(userShare.tickets)}`,
      `Merchandising: ${formatMatchMoney(userShare.merch)}`,
      `Ristoranti e bar: ${formatMatchMoney(userShare.food)}`,
    ];
    if (userShare.primeTimeBonus) incomeLines.push(`Bonus prima TV: ${formatMatchMoney(userShare.primeTimeBonus)}`);
    if (userShare.winBonus) incomeLines.push(`Bonus vittoria sponsor: ${formatMatchMoney(userShare.winBonus)}`);
    paragraphs.push(
      `${matchFinances.neutralVenue ? 'Finale in campo neutro' : 'Partita in casa'}: `
        + `${matchFinances.attendance.toLocaleString(currentLocale())} spettatori`
        + `${matchFinances.capacity ? ` su ${matchFinances.capacity.toLocaleString(currentLocale())} posti${occupancy === null ? '' : ` (${occupancy}% di capienza)`}` : ''}, `
        + `biglietto ${matchFinances.neutralVenue ? 'medio ' : ''}a ${matchFinances.ticketPrice.toLocaleString(currentLocale())} €.\n`
        + `${matchFinances.neutralVenue
          ? 'Incassi e costi organizzazione divisi a metà tra le finaliste; tua quota:\n'
          : 'Incassi partita:\n'}${incomeLines.map((line) => `• ${line}`).join('\n')}\n`
        + `Totale entrate: ${formatMatchMoney(userShare.grossIncome)} · `
        + `Costi organizzazione: ${formatMatchMoney(userShare.organizationCosts)} · `
        + `Netto partita: ${formatMatchMoney(userShare.netIncome)}.`,
    );
  }

  return paragraphs.join('\n\n');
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
  const matchFinances = applyMatchFinances(state, fixture);
  for (const teamId of [fixture.homeId, fixture.awayId]) {
    const team = teamById(state, teamId);
    if (team) {
      team.lastMatchDate = fixture.date ?? state.calendar?.date ?? null;
      generateTrainingPlan(state, team, {
        fromDate: fixture.date ? addDays(fixture.date, 1) : state.calendar?.date,
        nextFixture: nextFixtureForTeam(state, teamId, fixture),
        previousFixture: fixture,
      });
    }
  }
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
      // Un infortunato per riga: l'Inbox rende i \n con pre-line.
      body: `${userInjuries.map((injury) => `${injury.name} (${injury.role}): ${injury.label}, fuori circa ${injury.days ?? injury.weeks * 7} giorni.`).join('\n')}\nLa formazione userà la migliore riserva disponibile.`,
    });
  }
  if (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId) {
    const won = fixture.winnerId === state.userTeamId;
    const tied = !fixture.winnerId;
    addInbox(state, {
      id: `risultato-${fixture.id}`,
      kind: 'result',
      fixtureId: fixture.id,
      title: `${tied ? 'Pareggio' : won ? 'Vittoria' : 'Sconfitta'}: ${teamLabel(state, fixture.homeId)} ${result.score[0]}–${result.score[1]} ${teamLabel(state, fixture.awayId)}`,
      body: matchMessageBody(state, fixture, result, matchFinances),
    });
  }
  return true;
}

export function nextFixtureForTeam(state, teamId, afterFixture = null) {
  return [...(state.schedule ?? [])]
    .filter((fixture) => !fixture.played && fixture.id !== afterFixture?.id
      && (fixture.homeId === teamId || fixture.awayId === teamId))
    .sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')))[0] ?? null;
}

export function fixturePreparation(state, fixture) {
  return [fixture.homeId, fixture.awayId].map((teamId) => {
    const team = teamById(state, teamId);
    if (!team) return 50;
    const rest = team.lastMatchDate && fixture.date
      ? diffDays(team.lastMatchDate, fixture.date) : 7;
    return Math.max(20, Math.min(95,
      preparationRating(team) + (rest - 7) * 2 + (fixture.primeTime ? 2 : 0)));
  });
}

// Vantaggio campo della singola gara: la finale Tank Bowl è in
// campo neutro, quindi zero per entrambe anche se il tabellone
// conserva un ordine nominale casa/trasferta.
export function fixtureHomeAdvantage(state, fixture) {
  if (fixture?.stage === 'final') return 0;
  const home = teamById(state, fixture?.homeId);
  return home ? stadiumEffects(state, home).homeAdvantage : 0;
}

export function simulateFixture(state, fixture) {
  if (!fixture || fixture.played) return null;
  const home = teamById(state, fixture.homeId);
  const away = teamById(state, fixture.awayId);
  const result = simulateMatch(home, away, {
    seed: fixture.seed,
    stage: fixture.stage,
    allowTie: fixture.stage === 'regular',
    homeAdvantage: fixtureHomeAdvantage(state, fixture),
    preparation: fixturePreparation(state, fixture),
  });
  recordFixtureResult(state, fixture, result);
  return result;
}

export function currentStage(state) {
  return state.phase === 'regular' ? 'regular'
    : ['wildcard', 'divisional', 'conference', 'final'].includes(state.phase) ? state.phase
      : null;
}

export function currentFixtures(state) {
  const stage = currentStage(state);
  if (!stage) return [];
  return (state.schedule ?? []).filter((fixture) =>
    fixture.stage === stage && (stage !== 'regular' || fixture.round === state.week));
}

export function nextUserFixture(state) {
  return [...(state.schedule ?? [])]
    .filter((fixture) => !fixture.played
      && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId))
    .sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')))[0] ?? null;
}

export function calendarInfo(state) {
  ensureSeason(state);
  const date = state.calendar?.date;
  const userFixture = nextUserFixture(state);
  const theme = dayTheme(date, { phase: state.phase });
  const offers = state.market?.tradeOffers ?? [];
  const user = teamById(state, state.userTeamId);
  return {
    date,
    dateLabel: formatDate(date, { year: true }),
    theme,
    week: state.week,
    phase: state.phase,
    userFixture,
    userFixtureLabel: userFixture
      ? `${formatDate(userFixture.date)} ${userFixture.time}${userFixture.primeTime ? ' · Prima TV' : ''}`
      : null,
    tradeDeadline: tradeDeadlineDate(state.season),
    tradeDeadlineLabel: formatDate(tradeDeadlineDate(state.season)),
    offersExpire: offers[0]?.expiresDate ?? null,
    planReviewPending: Boolean(user?.trainingPlan && !user.trainingPlan.reviewed
      && diffDays(user.trainingPlan.reviewDate, date) >= 0),
    offseasonWindow: phaseWindow(state.calendar?.offseason, state.phase),
  };
}

export function nextAction(state) {
  ensureSeason(state);
  if (state.phase === 'season-end') {
    return { type: 'new-season', label: 'Apri offseason: draft e mercato' };
  }
  if (OFFSEASON_PHASES.includes(state.phase)) {
    const window = phaseWindow(state.calendar?.offseason, state.phase);
    const labels = {
      'offseason-draft': 'Vai al draft',
      'offseason-free-agency': 'Vai alla free agency',
      preseason: 'Vai ai tagli preseason',
    };
    return {
      type: 'offseason', label: labels[state.phase], window,
      advanceLabel: `Continua a domani (${formatDateShort(addDays(state.calendar.date, 1))})`,
    };
  }
  const userFixture = nextUserFixture(state);
  if (userFixture && diffDays(userFixture.date, state.calendar.date) >= 0) {
    return {
      type: 'user-match',
      fixture: userFixture,
      label: `Gioca: ${teamLabel(state, userFixture.homeId)} – ${teamLabel(state, userFixture.awayId)}`,
    };
  }
  const tomorrow = addDays(state.calendar.date, 1);
  return {
    type: 'advance-day',
    fixture: userFixture,
    label: `Continua a domani — ${formatDateShort(tomorrow)}`,
    jumpLabel: 'Vai al prossimo evento',
  };
}

function seedOf(state, teamId) {
  for (const conference of CONFERENCES) {
    const index = state.playoffs?.seedsByConference?.[conference]?.indexOf(teamId) ?? -1;
    if (index >= 0) return index + 1;
  }
  return null;
}

function conferenceOf(state, teamId) {
  return teamById(state, teamId)?.conference ?? null;
}

function markEliminated(state, fixture) {
  if (!fixture?.winnerId) return;
  const loserId = fixture.winnerId === fixture.homeId ? fixture.awayId : fixture.homeId;
  state.playoffs.eliminatedRound ??= {};
  state.playoffs.eliminatedRound[loserId] = fixture.stage;
}

function setupPlayoffs(state) {
  const table = standings(state);
  const seedsByConference = playoffSeeds(state);
  const seeds = CONFERENCES.flatMap((conference) => seedsByConference[conference]);
  state.playoffs = {
    seeds,
    seedsByConference,
    championId: null,
    finalistId: null,
    eliminatedRound: {},
  };
  state.previousDivisionPositions = Object.fromEntries(
    table.map((row) => [row.teamId, row.divisionRank]),
  );
  state.phase = 'wildcard';
  state.week = 19;
  const pairings = [];
  // Ordine slot: sab 2 gare, dom 3, lun 1.
  const order = [
    ['levante', 1, 6], ['ponente', 1, 6],
    ['levante', 2, 5], ['ponente', 2, 5], ['levante', 3, 4],
    ['ponente', 3, 4],
  ];
  order.forEach(([conference, homeIndex, awayIndex], index) => {
    const conferenceSeeds = seedsByConference[conference];
    const fixture = makeFixture(
      state.season, 'wildcard', 19, index,
      conferenceSeeds[homeIndex], conferenceSeeds[awayIndex],
      { conference, homeSeed: homeIndex + 1, awaySeed: awayIndex + 1 },
    );
    assignPlayoffSlot(fixture, state.season, index);
    pairings.push(fixture);
  });
  state.schedule.push(...pairings);
  const userSeed = seedOf(state, state.userTeamId);
  const userConference = conferenceOf(state, state.userTeamId);
  addInbox(state, {
    id: `playoff-${state.season}`,
    kind: 'playoffs',
    title: userSeed
      ? `Playoff: sei testa di serie n. ${userSeed} ${conferenceLabel(userConference)}`
      : 'Playoff: sei fuori dalle 14 qualificate',
    body: `${userSeed === 1
      ? 'Hai il bye Wild Card: ospiti la peggiore testa di serie rimasta nel Divisional.'
      : userSeed
        ? 'Si parte dalle Wild Card: partita secca, chi perde va a casa.'
        : 'La tua stagione è finita: avanza giorno per giorno fino al Tank Bowl.'}\n\nWild Card:\n${pairings.map((fixture) =>
      `${conferenceLabel(fixture.conference)} · n. ${fixture.homeSeed} ${teamLabel(state, fixture.homeId)} – n. ${fixture.awaySeed} ${teamLabel(state, fixture.awayId)}`).join('\n')}`,
  });
  refreshTrainingPlans(state);
}

function setupDivisional(state) {
  state.schedule.filter((fixture) => fixture.stage === 'wildcard')
    .forEach((fixture) => markEliminated(state, fixture));
  state.phase = 'divisional';
  state.week = 20;
  const fixtures = [];
  CONFERENCES.forEach((conference, conferenceIndex) => {
    const seeds = state.playoffs.seedsByConference[conference];
    const winners = state.schedule
      .filter((fixture) => fixture.stage === 'wildcard' && fixture.conference === conference)
      .map((fixture) => ({ teamId: fixture.winnerId, seed: seedOf(state, fixture.winnerId) }))
      .sort((a, b) => a.seed - b.seed);
    const pairings = [
      { homeId: seeds[0], homeSeed: 1, away: winners.at(-1) },
      { homeId: winners[0].teamId, homeSeed: winners[0].seed, away: winners[1] },
    ];
    pairings.forEach((pairing, pairingIndex) => {
      const index = conferenceIndex * 2 + pairingIndex;
      const fixture = makeFixture(
        state.season, 'divisional', 20, index,
        pairing.homeId, pairing.away.teamId,
        { conference, homeSeed: pairing.homeSeed, awaySeed: pairing.away.seed },
      );
      assignPlayoffSlot(fixture, state.season, index);
      fixtures.push(fixture);
    });
  });
  state.schedule.push(...fixtures);
  addInbox(state, {
    id: `divisional-${state.season}`,
    kind: 'playoffs',
    title: 'Divisional pronti',
    body: fixtures.map((fixture) =>
      `${conferenceLabel(fixture.conference)} · n. ${fixture.homeSeed} ${teamLabel(state, fixture.homeId)} – n. ${fixture.awaySeed} ${teamLabel(state, fixture.awayId)}`).join('\n'),
  });
  refreshTrainingPlans(state);
}

function setupConferenceFinals(state) {
  state.schedule.filter((fixture) => fixture.stage === 'divisional')
    .forEach((fixture) => markEliminated(state, fixture));
  state.phase = 'conference';
  state.week = 21;
  const fixtures = CONFERENCES.map((conference, index) => {
    const finalists = state.schedule
      .filter((fixture) => fixture.stage === 'divisional' && fixture.conference === conference)
      .map((fixture) => ({ teamId: fixture.winnerId, seed: seedOf(state, fixture.winnerId) }))
      .sort((a, b) => a.seed - b.seed);
    const fixture = makeFixture(
      state.season, 'conference', 21, index,
      finalists[0].teamId, finalists[1].teamId,
      { conference, homeSeed: finalists[0].seed, awaySeed: finalists[1].seed },
    );
    assignPlayoffSlot(fixture, state.season, index);
    return fixture;
  });
  state.schedule.push(...fixtures);
  addInbox(state, {
    id: `finali-Conference-${state.season}`,
    kind: 'playoffs',
    title: 'Conference Finals pronte',
    body: fixtures.map((fixture) =>
      `${conferenceLabel(fixture.conference)} · n. ${fixture.homeSeed} ${teamLabel(state, fixture.homeId)} – n. ${fixture.awaySeed} ${teamLabel(state, fixture.awayId)}`).join('\n'),
  });
  refreshTrainingPlans(state);
}

function setupFinal(state) {
  state.schedule.filter((fixture) => fixture.stage === 'conference')
    .forEach((fixture) => markEliminated(state, fixture));
  const finalists = CONFERENCES.map((conference) => {
    const fixture = state.schedule.find((item) =>
      item.stage === 'conference' && item.conference === conference);
    return {
      teamId: fixture.winnerId,
      seed: seedOf(state, fixture.winnerId),
      conference,
    };
  }).sort((a, b) => a.seed - b.seed
    || CONFERENCES.indexOf(a.conference) - CONFERENCES.indexOf(b.conference));
  state.phase = 'final';
  state.week = 22; // settimana di riposo prima della finale
  const fixture = makeFixture(
    state.season, 'final', 23, 0,
    finalists[0].teamId, finalists[1].teamId,
    {
      homeSeed: finalists[0].seed,
      awaySeed: finalists[1].seed,
      homeConference: finalists[0].conference,
      awayConference: finalists[1].conference,
      neutralVenue: true,
    },
  );
  assignPlayoffSlot(fixture, state.season, 0);
  state.schedule.push(fixture);
  addInbox(state, {
    id: `finale-${state.season}`,
    kind: 'playoffs',
    title: `Tank Bowl: ${teamLabel(state, finalists[0].teamId)} – ${teamLabel(state, finalists[1].teamId)}`,
    body: `Settimana di riposo, poi finale domenica sera in prima TV (${formatDate(fixture.date)}), in campo neutro: nessun vantaggio casa, incassi e costi organizzazione divisi a metà tra le finaliste.`,
  });
  refreshTrainingPlans(state);
}

function finishSeason(state) {
  const final = state.schedule.find((fixture) => fixture.stage === 'final');
  state.playoffs.championId = final.winnerId;
  state.playoffs.finalistId = final.winnerId === final.homeId ? final.awayId : final.homeId;
  state.playoffs.eliminatedRound ??= {};
  state.playoffs.eliminatedRound[state.playoffs.finalistId] = 'final';
  state.phase = 'season-end';
  state.week = 23;
  if (final.winnerId === state.userTeamId) {
    recordCareerEvent(state, {
      id: `titolo-${state.season}`, kind: 'titolo', week: 23,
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
      ? 'Campione! Premi e bonus incassati. Martedì chiusura, poi offseason datata: draft, free agency e tagli.'
      : 'Stagione chiusa, premi incassati. Martedì chiusura, poi offseason datata: draft, free agency e tagli.',
  });
}

function refreshTrainingPlans(state) {
  for (const team of state.teams) {
    const next = nextFixtureForTeam(state, team.id);
    if (next) ensureTrainingPlan(state, team, next);
  }
}

// Chiusura del martedì: finanze, cantiere, offerte (arrivano martedì,
// scadono venerdì), practice squad e rapporto gestione. Idempotente.
function closeWeek(state, key, label) {
  state.calendar.closedWeeks ??= [];
  if (state.calendar.closedWeeks.includes(key)) return null;
  state.calendar.closedWeeks.push(key);
  const completedProjects = advanceStadiumProjects(state);
  for (const done of completedProjects) {
    if (done.teamId === state.userTeamId) {
      recordCareerMilestone(state, {
        id: `stadio-${key}-${done.label}`, kind: 'stadio',
        title: 'Lavori stadio completati',
        body: `${done.label}: il nuovo stadio è pronto.`,
        href: '#/stadio',
      });
    }
    if (done.teamId === state.userTeamId) addInbox(state, {
      id: `stadio-completato-${key}`, kind: 'stadium',
      title: 'Lavori stadio completati', body: `${done.label}: il nuovo stadio è pronto. Dettagli in Stadio.`,
    });
  }
  const financeReport = applyWeeklyFinances(state, key);
  if (financeReport?.[state.userTeamId]) {
    const userFinance = financeReport[state.userTeamId];
    const summary = financeSummary(state, teamById(state, state.userTeamId));
    const expenseLabels = ['stipendi', 'staff', 'manutenzione'];
    if (userFinance.constructionExpenses > 0) expenseLabels.push('lavori stadio');
    if (userFinance.interestExpenses > 0) expenseLabels.push('interessi sul rosso');
    const stadiumGames = userFinance.stadiumHomeGames + (userFinance.stadiumNeutralGames ?? 0);
    const stadiumContext = userFinance.stadiumNeutralGames > 0 && userFinance.stadiumHomeGames > 0
      ? `${userFinance.stadiumHomeGames} ${userFinance.stadiumHomeGames === 1 ? 'partita' : 'partite'} in casa e finale in campo neutro`
      : userFinance.stadiumNeutralGames > 0
        ? 'finale in campo neutro, tua quota'
        : `${userFinance.stadiumHomeGames} ${userFinance.stadiumHomeGames === 1 ? 'partita' : 'partite'} in casa`;
    const stadiumLine = stadiumGames > 0
      ? `Stadio (${stadiumContext}): `
        + `introiti partita ${formatMoney(userFinance.stadiumIncome)} `
        + `(biglietti, merchandising e servizi), costi organizzazione ${formatMoney(userFinance.stadiumCosts)}, `
        + `netto ${formatMoney(userFinance.stadiumNet)}.`
      : 'Stadio: nessuna partita in casa o finale in campo neutro questa settimana, introiti partita '
        + `${formatMoney(userFinance.stadiumIncome)}, costi organizzazione ${formatMoney(userFinance.stadiumCosts)}.`;
    addInbox(state, {
      id: `finanze-${key}`,
      kind: 'finance',
      title: 'Rapporto finanziario settimanale',
      body: `Entrate rate ${formatMoney(userFinance.income)} `
        + `(TV, sponsor${userFinance.namingIncome > 0 ? ', naming rights' : ''}), `
        + `uscite rate ${formatMoney(userFinance.expenses)} (${expenseLabels.join(', ')}).\n`
        + `${stadiumLine}\n`
        + `Cassa: ${formatMoney(summary.cash)}. Dettagli in Finanze.`,
    });
  }
  const user = teamById(state, state.userTeamId);
  if (user) {
    const injured = injuredPlayers(user);
    addInbox(state, {
      id: `gestione-${key}`,
      kind: 'management',
      title: `Rapporto gestione · ${label}`,
      // Un infortunato per riga anche nel rapporto settimanale.
      body: `Morale medio ${Math.round(user.roster.reduce((sum, p) => sum + (p.morale ?? 65), 0) / Math.max(1, user.roster.length))}\n`
        + `${injured.length
          ? `Infortunati:\n${injured.slice(0, 4).map((p) => `${p.name} (${p.role}, ${injuryLabel(p)})`).join('\n')}${injured.length > 4 ? `\ne altri ${injured.length - 4}` : ''}`
          : 'Nessun infortunato.'}\n`
        + `Piano staff: ${user.trainingPlan?.summary ?? 'da preparare'}`,
    });
  }
  if (state.phase === 'regular') {
    const cpuTrades = generateCpuCpuTrades(state);
    maintainCpuRosters(state);
    // Rinnovi CPU del nucleo in stagione, con budget (bucket
    // interno: non più di un tentativo ogni ~6 settimane).
    renewCpuContracts(state);
    const divisionTrades = cpuTrades.filter((trade) => [trade.fromTeamId, trade.toTeamId]
      .some((teamId) => {
        const team = teamById(state, teamId);
        return team && user && team.conference === user.conference && team.division === user.division;
      }));
    if (divisionTrades.length) {
      addInbox(state, {
        id: `scambi-cpu-${key}`,
        kind: 'market',
        title: 'Movimenti nella tua Division',
        body: divisionTrades.map((trade) => trade.summary).join('\n'),
      });
    }
    const offers = generateTradeOffers(state);
    if (offers.length) {
      addInbox(state, {
        id: `offerte-${key}`,
        kind: 'market',
        title: `${offers.length} offerte di scambio in arrivo`,
        body: `Arrivate martedì, scadono venerdì ${formatDateShort(offers[0].expiresDate)}: decidile in Mercato → Scambi → Offerte. Trade deadline: ${formatDateShort(tradeDeadlineDate(state.season))}.`,
      });
    }
    for (const offer of practiceSquadOffers(state)) {
      addInbox(state, {
        id: `inbox-${offer.id}`,
        kind: 'market',
        title: `Practice squad: ${teamLabel(state, offer.fromTeamId)} vuole ${offer.playerName}`,
        body: `${offer.playerName} (${offer.role} ${offer.overall}) è nella tua practice squad: ${teamLabel(state, offer.fromTeamId)} offre un indennizzo di ${formatMoney(offer.compensation)}. Decidi in Mercato → Rosa e practice.`,
      });
    }
  } else if (state.phase !== 'season-end') {
    maintainCpuRosters(state);
    renewCpuContracts(state);
  }
  return { key };
}

function stageComplete(state, stage, round = null) {
  const fixtures = (state.schedule ?? []).filter((fixture) => fixture.stage === stage
    && (round === null || fixture.round === round));
  return fixtures.length > 0 && fixtures.every((fixture) => fixture.played);
}

// Transizioni di fase quando la data supera l'ultimo slot giocato.
function syncPhaseTransitions(state) {
  const date = state.calendar.date;
  if (state.phase === 'regular' && state.week === 18 && stageComplete(state, 'regular', 18)
    && diffDays(roundSunday(state.season, 18), date) > 0) {
    setupPlayoffs(state);
  } else if (state.phase === 'wildcard' && stageComplete(state, 'wildcard')
    && diffDays(playoffDate(state.season, 'wildcard', 5), date) > 0) {
    setupDivisional(state);
  } else if (state.phase === 'divisional' && stageComplete(state, 'divisional')
    && diffDays(playoffDate(state.season, 'divisional', 3), date) > 0) {
    setupConferenceFinals(state);
  } else if (state.phase === 'conference' && stageComplete(state, 'conference')
    && diffDays(playoffDate(state.season, 'conference', 1), date) > 0) {
    setupFinal(state);
  } else if (state.phase === 'final' && stageComplete(state, 'final')
    && diffDays(finalDate(state.season), date) > 0) {
    finishSeason(state);
  }
  // Settimana di riposo finale: week 21, poi 22 la settimana della finale.
  if (state.phase === 'final') {
    state.week = diffDays(addDays(finalDate(state.season), -6), date) >= 0 ? 23 : 22;
  }
}

function morningReports(state) {
  const date = state.calendar.date;
  const day = weekday(date);
  const user = teamById(state, state.userTeamId);
  // Revisione piano il giorno dopo la gara.
  if (user?.trainingPlan && !user.trainingPlan.reviewed
    && user.trainingPlan.reviewDate === date) {
    addInbox(state, {
      id: `piano-${user.trainingPlan.id}`,
      kind: 'management',
      title: 'Piano allenamenti pronto',
      body: `${user.staff.headCoach.name} ha preparato la settimana: ${user.trainingPlan.summary} Rivedilo in Allenamento → Settimana: se non tocchi nulla, vale il piano dello staff.`,
    });
  }
  if (state.phase === 'regular' && day === 3) {
    const next = nextUserFixture(state);
    if (next) {
      const opponent = teamById(state, next.homeId === state.userTeamId ? next.awayId : next.homeId);
      addInbox(state, {
        id: `scouting-${state.season}-${state.week}`,
        kind: 'scouting',
        title: `Scouting: ${teamLabel(state, opponent.id)}`,
        body: `Prossima partita ${formatDate(next.date)} ${next.time}${next.primeTime ? ' in prima TV' : ''}. Tendenze e assenze in Tattiche → Avversaria.`,
      });
    }
  }
  if (day === 5 && state.market?.tradeOffers?.length) {
    addInbox(state, {
      id: `scadenza-offerte-${state.season}-${state.week}`,
      kind: 'market',
      title: 'Offerte in scadenza oggi',
      body: 'Le offerte arrivate martedì scadono stasera: decidile in Mercato → Scambi → Offerte.',
    });
  }
  if (date === tradeDeadlineDate(state.season)) {
    addInbox(state, {
      id: `trade-deadline-${state.season}`,
      kind: 'market',
      title: 'Trade deadline oggi',
      body: 'Ultimo giorno per gli scambi in stagione: da domani mercato chiuso fino all’offseason.',
    });
  }
  if (day === 6 && user) {
    const injured = injuredPlayers(user);
    addInbox(state, {
      id: `disponibilita-${state.season}-${state.week}-${date}`,
      kind: 'management',
      title: 'Rapporto disponibilità',
      // Un infortunato per riga anche nel rapporto disponibilità.
      body: injured.length
        ? injured.map((p) => `${p.name}: ${injuryLabel(p)}`).join('\n')
        : 'Tutti disponibili per il programma del weekend.',
    });
  }
}

// Un giorno alla volta: partite CPU di oggi, seduta di oggi, poi
// domani mattina con recuperi, chiusura martedì e rapporti.
export function advanceDay(state) {
  ensureSeason(state);
  if (state.phase === 'season-end') return { type: 'new-season' };
  if (OFFSEASON_PHASES.includes(state.phase)) return advanceOffseasonDay(state);
  const today = state.calendar.date;
  const userFixture = nextUserFixture(state);
  if (userFixture && diffDays(userFixture.date, today) >= 0) {
    return { type: 'user-match', fixture: userFixture };
  }
  const results = [];
  for (const fixture of [...(state.schedule ?? [])]
    .filter((item) => !item.played && item.date === today)
    .sort((a, b) => String(a.time).localeCompare(String(b.time)))) {
    simulateFixture(state, fixture);
    results.push(fixture);
  }
  if (results.length) {
    addInbox(state, {
      id: `risultati-${today}`,
      kind: 'round',
      title: `Risultati ${formatDateShort(today)}`,
      // Una partita per riga: l'Inbox rende i \n con white-space: pre-line.
      body: results.map((fixture) =>
        `${teamLabel(state, fixture.homeId)} ${fixture.score[0]}–${fixture.score[1]} ${teamLabel(state, fixture.awayId)}${fixture.primeTime ? ' (prima TV)' : ''}`).join('\n'),
    });
  }
  refreshTrainingPlans(state);
  const training = applyTrainingDay(state, today);
  const userTrainingInjuries = training.trainingInjuries
    .filter((item) => item.teamId === state.userTeamId);
  if (userTrainingInjuries.length === 1) {
    const injury = userTrainingInjuries[0];
    addInbox(state, {
      id: `infortunio-allenamento-${today}-${injury.playerId}`,
      kind: 'injuries',
      title: `Infortunio in allenamento: ${injury.name} (${injury.role})`,
      body: `${injury.name} (${injury.role}): fuori circa ${injury.days} giorni. Controlla il piano in Allenamento.`,
    });
  } else if (userTrainingInjuries.length > 1) {
    addInbox(state, {
      id: `infortuni-allenamento-${today}`,
      kind: 'injuries',
      title: `${userTrainingInjuries.length} infortuni in allenamento`,
      // Un infortunato per riga.
      body: `${userTrainingInjuries.map((injury) =>
        `${injury.name} (${injury.role}): fuori circa ${injury.days} giorni.`).join('\n')}\nControlla il piano in Allenamento.`,
    });
  }
  state.calendar.date = addDays(today, 1);
  const recoveries = applyDailyRecovery(state, state.calendar.date);
  const userRecoveries = recoveries.filter((item) => item.teamId === state.userTeamId);
  if (userRecoveries.length === 1) {
    const recovery = userRecoveries[0];
    addInbox(state, {
      id: `rientro-${state.calendar.date}-${recovery.playerId}`,
      kind: 'management',
      title: `Rientro: ${recovery.name} (${recovery.role})`,
      body: `${recovery.name} (${recovery.role}) è di nuovo disponibile da oggi.`,
    });
  } else if (userRecoveries.length > 1) {
    addInbox(state, {
      id: `rientri-${state.calendar.date}`,
      kind: 'management',
      title: `${userRecoveries.length} giocatori di nuovo disponibili`,
      // Un giocatore rientrato per riga.
      body: userRecoveries.map((recovery) =>
        `${recovery.name} (${recovery.role}) è di nuovo disponibile da oggi.`).join('\n'),
    });
  }
  syncPhaseTransitions(state);
  // Chiusura martedì della settimana appena finita.
  if (weekday(state.calendar.date) === 2) {
    const closedWeek = state.phase === 'regular' ? state.week
      : state.phase === 'wildcard' ? 18
        : state.phase === 'divisional' ? 19
          : state.phase === 'conference' ? 20
            : state.phase === 'final' ? (state.week === 23 ? 22 : 21)
              : state.phase === 'season-end' ? 23 : state.week;
    closeWeek(state, `${state.season}-settimana-${closedWeek}`, `settimana ${closedWeek}`);
    if (state.phase === 'regular' && state.week < 18
      && stageComplete(state, 'regular', state.week)) {
      state.week++;
      addInbox(state, {
        id: `giornata-${state.season}-${state.week}`,
        kind: 'week',
        title: `Giornata ${state.week} pronta`,
        body: 'Partite domenica e posticipo lunedì in prima TV. Controlla piano, Division e avversaria.',
      });
    }
  }
  refreshTrainingPlans(state);
  morningReports(state);
  return {
    type: 'advanced', results, date: state.calendar.date,
    phase: state.phase, week: state.week,
  };
}

function isEventDay(state) {
  const date = state.calendar.date;
  const userFixture = nextUserFixture(state);
  if (userFixture && userFixture.date === date) return true;
  if (OFFSEASON_PHASES.includes(state.phase)) {
    const window = phaseWindow(state.calendar.offseason, state.phase);
    return window && (date === window.start || date === window.end);
  }
  if (date === tradeDeadlineDate(state.season)) return true;
  const user = teamById(state, state.userTeamId);
  if (user?.trainingPlan && !user.trainingPlan.reviewed
    && user.trainingPlan.reviewDate === date) return true;
  if (weekday(date) === 5 && state.market?.tradeOffers?.length) return true;
  return false;
}

// Salto intelligente: attraversa i giorni vuoti, si ferma a partita
// utente, revisione piano, scadenza offerte, deadline e finestre
// offseason. Mai oltre la partita dell'utente.
export function jumpToNextEvent(state) {
  ensureSeason(state);
  let guard = 0;
  let last = null;
  while (guard++ < 220) {
    const action = nextAction(state);
    if (action.type === 'user-match' || action.type === 'new-season') return action;
    last = advanceDay(state);
    if (last.type === 'user-match') return last;
    const next = nextAction(state);
    if (next.type === 'user-match' || next.type === 'new-season') return next;
    if (isEventDay(state)) break;
    if (state.phase === 'season-end') break;
  }
  return { type: 'advanced', date: state.calendar.date, phase: state.phase, week: state.week, last };
}

// Pulsante Continua: un giorno alla volta (o salto agli eventi).
// Non salta mai la partita dell'utente nel suo giorno.
export function continueSeason(state, { jump = false } = {}) {
  ensureSeason(state);
  if (state.phase === 'season-end') return { type: 'new-season' };
  if (jump) return jumpToNextEvent(state);
  return advanceDay(state);
}


function resetSeasonStats(state, { archiveCareer = false } = {}) {
  for (const team of state.teams) {
    team.wins = 0; team.losses = 0; team.ties = 0; team.pointsFor = 0; team.pointsAgainst = 0;
    // Anche practice squad e free agent: chi inizia in practice e
    // viene promosso non deve portarsi dietro le statistiche della
    // stagione precedente (leader gonfiati, 2026-12-28).
    for (const player of [...team.roster, ...(team.practiceSquad ?? [])]) {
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
  for (const player of state.freeAgents ?? []) {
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

// Migrazione calendario datato: assegna slot alle partite esistenti
// senza cambiare risultati, inferisce la data corrente e prepara
// piani/infortuni in giorni. Idempotente.
export function ensureCalendar(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  state.calendar ??= {};
  const fixtures = state.schedule ?? [];
  if (fixtures.some((fixture) => fixture.stage === 'regular' && !fixture.date)) {
    assignRegularSlots(fixtures, state.season);
  }
  for (const stage of ['wildcard', 'divisional', 'conference', 'final']) {
    fixtures.filter((fixture) => fixture.stage === stage)
      .forEach((fixture, index) => { if (!fixture.date) assignPlayoffSlot(fixture, state.season, index); });
  }
  if (OFFSEASON_PHASES.includes(state.phase)) {
    state.calendar.offseason ??= offseasonTimeline(state.season - 1);
  }
  if (!state.calendar.date) {
    if (OFFSEASON_PHASES.includes(state.phase)) {
      const window = phaseWindow(state.calendar.offseason, state.phase);
      state.calendar.date = window?.start ?? state.calendar.offseason.closureDate;
    } else if (state.phase === 'season-end') {
      state.calendar.date = addDays(finalDate(state.season), 1);
    } else if (state.phase === 'regular') {
      const roundFixtures = fixtures.filter((fixture) => fixture.stage === 'regular' && fixture.round === state.week);
      const played = roundFixtures.filter((fixture) => fixture.played);
      state.calendar.date = played.length
        ? addDays(played.map((fixture) => fixture.date).sort().at(-1), 1)
        : addDays(roundSunday(state.season, state.week || 1), -5);
    } else {
      const stageFixtures = fixtures.filter((fixture) => fixture.stage === state.phase);
      const played = stageFixtures.filter((fixture) => fixture.played);
      const firstDate = stageFixtures.map((fixture) => fixture.date).sort()[0]
        ?? playoffDate(state.season, state.phase, 0);
      state.calendar.date = played.length
        ? addDays(played.map((fixture) => fixture.date).sort().at(-1), 1)
        : addDays(firstDate, -4);
    }
    state.calendar.closedWeeks ??= [];
    const closedThrough = state.phase === 'regular' ? (state.week || 1) - 1
      : state.phase === 'wildcard' ? 18
        : state.phase === 'divisional' ? 19
          : state.phase === 'conference' ? 20
            : state.phase === 'final' ? 21
              : state.phase === 'season-end' ? 23 : 0;
    for (let week = 1; week <= closedThrough; week++) {
      const key = `${state.season}-settimana-${week}`;
      if (!state.calendar.closedWeeks.includes(key)) state.calendar.closedWeeks.push(key);
    }
  }
  state.calendar.closedWeeks ??= [];
  state.calendar.version = 1;
  for (const team of state.teams) {
    for (const player of team.roster ?? []) {
      if ((player.injuryDays ?? 0) > 0 && !player.injuryReturnDate) {
        player.injuryReturnDate = addDays(state.calendar.date, player.injuryDays);
      }
    }
  }
  if (!OFFSEASON_PHASES.includes(state.phase) && state.phase !== 'season-end') {
    refreshTrainingPlans(state);
  }
  return state;
}

// Offseason datata: un giorno alla volta, scadenze vere. Alla fine
// della finestra la fase si chiude da sola (draft automatico per le
// scelte rimaste, firme consigliate, tagli automatici).
export function advanceOffseasonDay(state) {
  ensureSeason(state);
  if (!OFFSEASON_PHASES.includes(state.phase)) return { type: 'advanced', date: state.calendar?.date };
  const today = state.calendar.date;
  applyTrainingDay(state, today);
  state.calendar.date = addDays(today, 1);
  // I cantieri stadio avanzano anche in offseason (ogni martedì):
  // un progetto "a settimane" non resta fermo per tutto il calendario.
  if (weekday(state.calendar.date) === 2) advanceStadiumProjects(state);
  applyDailyRecovery(state, state.calendar.date);
  // Rinnovi CPU anche in offseason (draft/free agency): un
  // tentativo per fase, budget dal pianificatore.
  if (state.phase === 'offseason-draft' || state.phase === 'offseason-free-agency') {
    renewCpuContracts(state);
  }
  const window = phaseWindow(state.calendar.offseason, state.phase);
  if (window && diffDays(window.end, state.calendar.date) > 0) {
    if (state.phase === 'offseason-draft') {
      let guard = 0;
      while (state.phase === 'offseason-draft' && guard++ < 80) {
        simulateDraftUntilUser(state);
        if (state.phase === 'offseason-draft') autoDraftUserPick(state);
      }
      addInbox(state, {
        id: `draft-scadenza-${state.season}`, kind: 'market',
        title: 'Draft chiuso alla scadenza',
        body: 'Le scelte rimaste sono state completate dallo staff. Free agency unica aperta.',
      });
    } else if (state.phase === 'offseason-free-agency') {
      signRecommendedFreeAgents(state, 58);
      closeFreeAgency(state);
      addInbox(state, {
        id: `fa-scadenza-${state.season}`, kind: 'market',
        title: 'Free agency chiusa alla scadenza',
        body: 'Firme consigliate completate dallo staff: ora tagli preseason 60 → 53.',
      });
    } else if (state.phase === 'preseason') {
      autoCutRoster(state, state.userTeamId);
      addInbox(state, {
        id: `tagli-scadenza-${state.season}`, kind: 'market',
        title: 'Tagli preseason chiusi alla scadenza',
        body: 'Rosa portata a 53 dallo staff. Pausa estiva e preparazione a settembre.',
      });
      startRegularSeason(state);
      return { type: 'advanced', date: state.calendar.date, phase: state.phase, week: state.week };
    }
  }
  return { type: 'advanced', date: state.calendar.date, phase: state.phase, week: state.week };
}


export function startSeason(state) {
  state.leagueFormat = 32;
  state.schedule = createSchedule(state.teams, state.season, {
    previousDivisionPositions: state.previousDivisionPositions ?? null,
  });
  state.byeWeeks = Object.fromEntries(state.teams.map((team) => [
    team.id, byeWeekForTeam(state, team.id),
  ]));
  state.playoffs = {
    seeds: [], seedsByConference: { levante: [], ponente: [] },
    championId: null, finalistId: null, eliminatedRound: {},
  };
  state.phase = 'regular';
  state.week = 1;
  state.calendar = {
    version: 1,
    date: addDays(seasonStartSunday(state.season), -5),
    closedWeeks: [],
    offseason: null,
  };
  state.lastMatch = null;
  resetSeasonStats(state);
  ensureManagement(state);
  ensureMarket(state);
  ensurePicks(state, [state.season + 1, state.season + 2]);
  resetSeasonFinances(state);
  for (const team of state.teams) {
    autoDepthChart(team, { onlyMissing: true });
    team.lastMatchDate = null;
    delete team.trainingPlan;
  }
  refreshTrainingPlans(state);
  addInbox(state, {
    id: `inizio-${state.season}`,
    kind: 'season',
    title: `Stagione ${state.season} al via`,
    body: `Preparazione da ${formatDate(state.calendar.date)}: 32 squadre, 17 partite in 18 settimane con bye (il tuo alla settimana ${state.byeWeeks[state.userTeamId]}), playoff a 14 con 7 qualificate per Conference. Avanzamento un giorno alla volta.`,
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
  ensureEconomy(state); // salary cap obbligatorio, gradini programmati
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
  state.playoffs ??= { seeds: [], seedsByConference: { levante: [], ponente: [] }, championId: null, finalistId: null, eliminatedRound: {} };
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
  // Riparazione statistiche sporche dalla practice (2026-12-28): chi
  // era in practice squad a inizio stagione si portava dietro i
  // numeri dell'anno prima. Se i totali salvati superano la somma
  // dei box score della stagione corrente, li ricostruiamo da lì.
  // Solo i giocatori incoerenti vengono toccati.
  if (state.statsRepairVersion !== 1) {
    const played = (state.schedule ?? []).filter((fixture) =>
      fixture.played && fixture.boxScore && fixture.season === state.season);
    if (played.length || !OFFSEASON_PHASES.includes(state.phase)) {
      const sums = new Map();
      for (const fixture of played) {
        const splitField = fixture.stage === 'regular' ? 'regularSeasonStats' : 'playoffStats';
        for (const rows of fixture.boxScore.players ?? []) {
          for (const row of expandPlayerRows(rows)) {
            const entry = sums.get(row.playerId)
              ?? { seasonStats: { games: 0 }, regularSeasonStats: { games: 0 }, playoffStats: { games: 0 } };
            for (const target of [entry.seasonStats, entry[splitField]]) {
              target.games++;
              for (const field of PLAYER_STAT_FIELDS) {
                if (row[field]) target[field] = (target[field] ?? 0) + row[field];
              }
            }
            sums.set(row.playerId, entry);
          }
        }
      }
      const allPlayers = [
        ...state.teams.flatMap((team) => [...(team.roster ?? []), ...(team.practiceSquad ?? [])]),
        ...(state.freeAgents ?? []),
      ];
      for (const player of allPlayers) {
        const entry = sums.get(player.id);
        const saved = player.seasonStats ?? {};
        const dirty = PLAYER_STAT_FIELDS.some((field) =>
          (saved[field] ?? 0) > (entry?.seasonStats[field] ?? 0) + 0.001)
          || (saved.games ?? 0) > played.length;
        if (!dirty) continue;
        const starts = Math.min(saved.starts ?? 0, entry?.seasonStats.games ?? 0);
        player.seasonStats = { ...(entry?.seasonStats ?? { games: 0 }), starts };
        player.regularSeasonStats = {
          ...(entry?.regularSeasonStats ?? { games: 0 }),
          starts: Math.min(player.regularSeasonStats?.starts ?? starts,
            entry?.regularSeasonStats.games ?? 0),
        };
        player.playoffStats = {
          ...(entry?.playoffStats ?? { games: 0 }),
          starts: Math.min(player.playoffStats?.starts ?? 0,
            entry?.playoffStats.games ?? 0),
        };
      }
      state.statsRepairVersion = 1;
    }
  }
  state.week ??= 1;
  ensureCalendar(state);
  syncTeamRecords(state);
  return state;
}

// Apertura offseason interattiva: archivio stagione, contratti,
// ritiri, ordine draft e protezioni risolte. Poi l'utente gioca
// draft, free agency unica e tagli in pagina Mercato.
export function beginOffseason(state) {
  ensureSeason(state);
  if (state.phase !== 'season-end') return false;
  // Ultima chiusura martedì (settimana 23, dopo la finale): se
  // l'utente era finalista è già avvenuta avanzando di giorno,
  // altrimenti la applichiamo ora, prima di archiviare e
  // azzerare: 23 rate finanziarie per tutti, sempre.
  closeWeek(state, `${state.season}-settimana-23`, 'settimana 23');
  const table = standings(state);
  const timeline = offseasonTimeline(state.season);
  const opened = beginMarketOffseason(state, {
    standingsRows: table,
    archiveSeason: () => {
      state.history.push(buildSeasonArchive(state, {
        standingsRows: table,
        computeRecords,
      }));
      const archivePlayers = [
        ...state.teams.flatMap((team) => [...team.roster, ...(team.practiceSquad ?? [])]),
        ...(state.freeAgents ?? []),
      ];
      for (const player of archivePlayers) {
        if (player.seasonStats) {
          player.careerStats ??= {};
          for (const [field, value] of Object.entries(player.seasonStats)) {
            if (Number.isFinite(value)) player.careerStats[field] = (player.careerStats[field] ?? 0) + value;
          }
        }
      }
    },
  });
  if (opened) {
    state.calendar = {
      ...(state.calendar ?? {}),
      date: timeline.closureDate,
      offseason: timeline,
      closedWeeks: state.calendar?.closedWeeks ?? [],
    };
    // Economia annunciata come news a inizio offseason, prima di
    // draft e free agency: combinata (cap +2%, introiti +2,1%)
    // prima del riequilibrio 2027-01-02, poi cap +1,25% e
    // introiti +1,6% con diritti TV base in discesa graduale.
    // Alla prima adozione in una carriera esistente si spiega il
    // cambio; contratti già firmati sempre invariati.
    ensureEconomy(state);
    if (state.season >= state.economy.combinedStartSeason
      && state.season > (state.economy.announcedCapSeason ?? 0)) {
      const firstCombined = state.season === state.economy.combinedStartSeason;
      const rates = economyGrowthRates(state);
      const firstBalance = rates.balanced && state.economy.balanceExistingCareer
        && !Number.isInteger(state.economy.announcedBalanceSeason);
      if (firstBalance) state.economy.announcedBalanceSeason = state.season;
      state.economy.announcedCapSeason = state.season;
      const cap = salaryCapForSeason(state);
      addInbox(state, {
        id: `economia-cap-${state.season}`,
        kind: 'news',
        title: 'Salary cap aggiornato',
        body: `Salary cap obbligatorio ${formatMoney(cap)} da questa stagione (cap ${rates.cap} ogni anno, introiti generici ${rates.income} ogni anno, diritti TV base ${formatMoney(tvBaseAnnual(state))} all'anno prima del moltiplicatore introiti).`
          + (firstCombined
            ? ' I prezzi dei nuovi contratti scendono del 15% rispetto alla curva precedente e poi salgono dell’1% ogni anno; i contratti già firmati restano invariati.'
            : '')
          + (firstBalance
            ? ' Riequilibrio economico: i diritti TV base scendono gradualmente 78 → 72 → 66 → 62 M€ in quattro stagioni e le estensioni valgono al massimo 6 anni totali inclusi quelli rimasti. Nessun salto retroattivo: contratti già firmati invariati.'
            : '')
          + ' Controlla lo spazio cap in Finanze e Mercato prima di firmare.',
      });
    }
    addInbox(state, {
      id: `offseason-date-${state.season}`, kind: 'market',
      title: 'Offseason datata',
      // Una fase per riga: è un elenco di scadenze, non una frase.
      body: `Chiusura ${formatDateShort(timeline.closureDate)}\nDraft ${formatDateShort(timeline.draftStart)}–${formatDateShort(timeline.draftEnd)}\nFree agency ${formatDateShort(timeline.freeAgencyStart)}–${formatDateShort(timeline.freeAgencyEnd)}\nTagli ${formatDateShort(timeline.preseasonStart)}–${formatDateShort(timeline.preseasonEnd)}\n\nAlla scadenza ogni fase si chiude da sola.`,
    });
  }
  return opened;
}

// Dai tagli preseason alla stagione regolare: rose a 53 (promozioni
// practice squad o firme minime se sotto), calendario nuovo.
export function startRegularSeason(state) {
  ensureSeason(state);
  if (state.phase !== 'preseason') return false;
  const user = teamById(state, state.userTeamId);
  if (user.roster.length > 53) return false;
  if (capSummary(state, user).overCap) return false;
  // Cancello finale (market.js): tagli CPU per densità, rientro
  // cap, riempimento a 53 e minimi di ruolo a prezzi reali.
  // Riempimenti in ordine inverso alla classifica (ordine draft). Poi practice CPU di sviluppo e promemoria
  // practice utente (solo informazione, nessuna automazione).
  const gateReport = finalRosterGate(state);
  fillCpuPracticeSquads(state, { target: 9 });
  remindUserPracticeSquad(state);
  const cpuIncomplete = gateReport.filter((row) =>
    row.teamId !== state.userTeamId
    && (row.rosterSize !== 53 || row.missingMinimums.length || row.overCap));
  if (cpuIncomplete.length) {
    // Non bloccare l'utente per un difetto CPU: il rapporto resta
    // in state.market.finalGateReport per diagnosi/simulazioni.
    addInbox(state, {
      id: `cancello-finale-${state.season}`, kind: 'market',
      title: 'Rose CPU completate al cancello finale',
      body: `${cpuIncomplete.length} squadre CPU hanno richiesto riparazioni straordinarie a inizio stagione.`,
    });
  }
  if (capSummary(state, user).overCap) return false;
  if (state.management) {
    delete state.management.lastWeeklyKey;
    delete state.management.lastStaffChangeKey;
    delete state.management.lastWeeklyReport;
  }
  startSeason(state);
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
  while (state.phase !== 'season-end' && guard++ < 500) {
    const action = continueSeason(state);
    if (action.type === 'user-match') simulateFixture(state, action.fixture);
  }
  return state;
}
