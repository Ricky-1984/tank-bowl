import { el, teamBadge } from '../components/team-badge.js';
import { currentLocale } from '../../utils/language.js';
import { fixtureLabel } from '../components/continue-button.js';
import { renderTabs } from '../components/tabs.js';
import { userTeam } from '../../state/game-state.js';
import { STAGE_LABELS, calendarInfo, standings } from '../../engine/season.js';
import { managementSummary, trainingSummaryLabel } from '../../engine/management.js';
import { financeSummary, formatMoney } from '../../engine/finances.js';
import { generateLeagueNews } from '../../engine/news.js';
import { stadiumEffects } from '../../engine/stadium.js';
import { formatDate } from '../../engine/calendar.js';

const CONFERENCE_LABELS = { levante: 'East', ponente: 'West' };
const DIVISION_LABELS = { est: 'Atlantic', nord: 'Central', sud: 'Pacific', ovest: 'Mountain' };
const PLAYOFF_STAGE_LABELS = {
  wildcard: 'Playoff · Wild Card',
  divisional: 'Playoff · Divisional',
  conference: 'Playoff · Conference Finals',
  final: 'Tank Bowl · Finale',
};

function stageLabel(stage) {
  return PLAYOFF_STAGE_LABELS[stage] ?? STAGE_LABELS[stage] ?? stage;
}

function phaseLabel(state) {
  if (state.phase === 'regular') return `Settimana ${state.week} di 18`;
  if (state.phase === 'season-end') return 'Stagione conclusa: offseason pronta';
  if (state.phase === 'offseason-draft') return `Offseason · Draft ${state.season}`;
  if (state.phase === 'offseason-free-agency') return 'Offseason · Free agency unica';
  if (state.phase === 'preseason') return 'Preseason · Tagli 60 → 53';
  return stageLabel(state.phase);
}

function recordLabel(row) {
  return `${row?.wins ?? 0}-${row?.losses ?? 0}-${row?.ties ?? row?.draws ?? 0}`;
}

function pctLabel(row) {
  const wins = row?.wins ?? 0;
  const losses = row?.losses ?? 0;
  const ties = row?.ties ?? row?.draws ?? 0;
  const pct = Number.isFinite(row?.pct)
    ? (row.pct > 1 ? row.pct / 100 : row.pct)
    : (wins + losses + ties ? (wins + ties / 2) / (wins + losses + ties) : 0);
  return Math.max(0, Math.min(1, pct)).toFixed(3).replace(/^0/, '');
}

// Normalizza le sole informazioni di lega necessarie alla Home dai
// campi squadra + standings(state), senza export di raggruppamento.
function leagueSummary(state, table) {
  const teamsById = new Map((state.teams ?? []).map((team) => [team.id, team]));
  const rows = table.map((row, index) => {
    const team = row.team ?? teamsById.get(row.teamId) ?? {};
    return {
      ...row,
      team,
      teamId: row.teamId ?? team.id,
      conference: row.conference ?? team.conference ?? null,
      division: row.division ?? team.division ?? null,
      ties: row.ties ?? row.draws ?? team.ties ?? 0,
      _standingsIndex: index,
    };
  });
  const assignMissingRanks = (key, rankKey) => {
    const counters = new Map();
    for (const row of rows) {
      const group = key(row);
      const next = (counters.get(group) ?? 0) + 1;
      counters.set(group, next);
      if (!Number.isFinite(row[rankKey])) row[rankKey] = next;
    }
  };
  assignMissingRanks((row) => `${row.conference}:${row.division}`, 'divisionRank');
  assignMissingRanks((row) => row.conference, 'conferenceRank');
  for (const row of rows) {
    if (!(row.seed >= 1 && row.seed <= 7) && row.conferenceRank <= 7) {
      row.seed = row.conferenceRank;
    }
    if (row.seed > 7) row.seed = null;
  }
  const userRow = rows.find((row) => row.teamId === state.userTeamId) ?? null;
  const divisionRows = userRow
    ? rows
      .filter((row) => row.conference === userRow.conference && row.division === userRow.division)
      .sort((a, b) => a.divisionRank - b.divisionRank || a._standingsIndex - b._standingsIndex)
    : [];
  const conferenceRows = userRow
    ? rows
      .filter((row) => row.conference === userRow.conference)
      .sort((a, b) => a.conferenceRank - b.conferenceRank || a._standingsIndex - b._standingsIndex)
    : [];
  return { rows, userRow, divisionRows, conferenceRows };
}

function playoffPathLabel(state, userRow, conferenceRows) {
  if (!userRow) return 'Classifica non disponibile.';
  const official = ['wildcard', 'divisional', 'conference', 'final', 'season-end']
    .includes(state.phase);
  const seedWord = official ? 'testa di serie' : 'seed provvisorio';
  if (userRow.seed === 1) {
    return `${seedWord} n. 1 ${CONFERENCE_LABELS[userRow.conference] ?? ''}: bye Wild Card, poi Divisional in casa contro la peggiore vincente rimasta.`;
  }
  if (userRow.seed) {
    const opponentSeed = { 2: 7, 3: 6, 4: 5, 5: 4, 6: 3, 7: 2 }[userRow.seed];
    const opponent = conferenceRows.find((row) => row.seed === opponentSeed);
    const venue = userRow.seed <= 4 ? 'in casa' : 'in trasferta';
    return `${seedWord} n. ${userRow.seed} ${CONFERENCE_LABELS[userRow.conference] ?? ''}: Wild Card ${venue} contro la n. ${opponentSeed}${opponent ? ` (${`${opponent.team.city ?? ''} ${opponent.team.name ?? ''}`.trim()})` : ''}.`;
  }
  const cutline = conferenceRows.find((row) => row.conferenceRank === 7);
  return `Fuori dai playoff ora: ${userRow.conferenceRank}° in Conference${cutline ? `, confine alla n. 7 ${`${cutline.team.city ?? ''} ${cutline.team.name ?? ''}`.trim()} (${recordLabel(cutline)})` : ''}.`;
}

function nextLeagueStep(state, calendar) {
  if (state.phase === 'wildcard' && !calendar.userFixture) {
    const seeded = state.playoffs?.seedsByConference
      ? Object.values(state.playoffs.seedsByConference).some((seeds) => seeds?.[0] === state.userTeamId)
      : false;
    if (seeded) return 'Settimana Wild Card di bye: prossima partita ai Divisional.';
  }
  if (state.phase === 'regular') {
    const currentWeek = state.week ?? 1;
    const userRounds = new Set((state.schedule ?? [])
      .filter((fixture) => fixture.stage === 'regular'
        && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId))
      .map((fixture) => fixture.round ?? fixture.week));
    if (userRounds.size && !userRounds.has(currentWeek)) {
      return `Settimana ${currentWeek} di bye per la tua squadra.`;
    }
    const byeWeek = Array.from({ length: 18 }, (_, index) => index + 1)
      .find((week) => week > currentWeek && userRounds.size && !userRounds.has(week));
    if (byeWeek) return `Bye in settimana ${byeWeek}.`;
  }
  return null;
}

export function renderHome(root, ctx) {
  const state = ctx.state;
  const team = userTeam(state);
  const table = standings(state);
  const league = leagueSummary(state, table);
  const userRow = league.userRow;
  const calendar = calendarInfo(state);
  root.append(el('h2', null, 'Home'));
  // Una cosa alla volta anche in Home: tab Panoramica / Gestione /
  // Lega, card affiancate dentro ogni tab su desktop.
  const overviewCards = [];
  const managementCards = [];
  const leagueCards = [];
  const card = el('section', 'card season-hero');
  card.setAttribute('aria-labelledby', 'home-team');
  const title = el('h3', null, 'Squadra');
  title.id = 'home-team';
  card.append(title, teamBadge(team));
  card.append(el('p', 'calendar-date-line',
    `📅 ${calendar.dateLabel} · ${calendar.theme.title} — ${calendar.theme.body}`));
  card.append(el('p', null,
    `Stagione ${state.season} · ${phaseLabel(state)} · record ${recordLabel(userRow)} (V-P-N) · ` +
    `${userRow.divisionRank}° ${CONFERENCE_LABELS[userRow.conference] ?? ''} ${DIVISION_LABELS[userRow.division] ?? ''} · ` +
    `${userRow.conferenceRank}° in Conference${userRow.seed ? ` · seed ${state.phase === 'regular' ? 'provvisorio ' : ''}n. ${userRow.seed}` : ''}.`));
  card.append(el('p', 'home-playoff-path',
    playoffPathLabel(state, userRow, league.conferenceRows)));
  if (state.phase === 'season-end') {
    const champion = state.teams.find((candidate) => candidate.id === state.playoffs.championId);
    card.append(el('p', 'champion-line',
      champion?.id === state.userTeamId
        ? '🏆 Hai vinto il Tank Bowl!'
        : `🏆 Campione: ${champion ? `${champion.city} ${champion.name}`.trim() : '—'}`));
  } else if (calendar.userFixture) {
    card.append(el('p', null,
      `Prossima partita: ${fixtureLabel(state, calendar.userFixture)} · ${calendar.userFixtureLabel}.`));
    const leagueStep = nextLeagueStep(state, calendar);
    if (leagueStep) card.append(el('p', 'muted home-bye-line', leagueStep));
  } else if (nextLeagueStep(state, calendar)) {
    card.append(el('p', null, nextLeagueStep(state, calendar)));
  } else if (calendar.offseasonWindow) {
    card.append(el('p', null,
      `${calendar.offseasonWindow.label}: finestra fino a ${formatDate(calendar.offseasonWindow.end)}. Alla scadenza si chiude da sola.`));
  } else {
    card.append(el('p', 'muted', 'Nessuna tua partita in programma: avanza giorno per giorno.'));
  }
  const agendaBits = [];
  if (calendar.planReviewPending) agendaBits.push('piano allenamenti da rivedere in Allenamento');
  if (calendar.offersExpire && calendar.offersExpire >= state.calendar.date) agendaBits.push(`offerte in scadenza ${formatDate(calendar.offersExpire)}`);
  if (state.phase === 'regular') agendaBits.push(`trade deadline ${calendar.tradeDeadlineLabel}`);
  if (agendaBits.length) card.append(el('p', 'muted agenda-line', `Agenda: ${agendaBits.join(' · ')}.`));
  const actions = el('div', 'action-row');
  const leagueLink = el('a', 'button', 'Lega');
  leagueLink.href = '#/lega';
  actions.append(leagueLink);
  card.append(actions);
  overviewCards.push(card);

  // Sintesi Division utente: quattro righe compatte, seed e stato
  // playoff senza aprire Lega. Dettagli e tiebreak nella pagina Lega.
  const divisionCard = el('section', 'card home-division-card');
  divisionCard.append(el('h3', null,
    `Division ${CONFERENCE_LABELS[userRow.conference] ?? ''} ${DIVISION_LABELS[userRow.division] ?? ''}`.trim()));
  const divisionList = el('ol', 'home-division-list');
  for (const row of league.divisionRows) {
    const item = el('li', [
      row.teamId === state.userTeamId ? 'home-division-user' : '',
      row.seed ? 'home-division-playoff' : '',
    ].join(' ').trim() || null);
    const badgeWrap = el('span', 'home-division-team');
    badgeWrap.append(teamBadge(row.team));
    if (row.clinchMarker) {
      const meanings = [
        row.clinchedPlayoff ? 'playoff matematici' : '',
        row.clinchedDivision ? 'titolo di Division matematico' : '',
      ].filter(Boolean).join(', ');
      const marker = el('span', 'clinch-marker', row.clinchMarker);
      marker.title = meanings;
      marker.setAttribute('aria-label', meanings);
      badgeWrap.append(marker);
    }
    item.append(
      el('span', 'home-division-rank', `${row.divisionRank}.`),
      badgeWrap,
      el('span', 'home-division-record', `${recordLabel(row)} · ${pctLabel(row)}`),
      el('span', 'home-division-seed', row.seed ? `n. ${row.seed}${row.seed === 1 ? ' · bye' : ''}` : '—'),
    );
    if (row.tiebreakReason) item.title = `Tiebreak: ${row.tiebreakReason}`;
    divisionList.append(item);
  }
  divisionCard.append(divisionList);
  divisionCard.append(el('p', 'muted',
    `${userRow.divisionRank}° in Division · ${userRow.conferenceRank}° in Conference · ${playoffPathLabel(state, userRow, league.conferenceRows)}`));
  const divisionActions = el('div', 'action-row');
  const divisionLink = el('a', 'button', 'Classifiche');
  divisionLink.href = '#/lega';
  divisionActions.append(divisionLink);
  divisionCard.append(divisionActions);
  overviewCards.push(divisionCard);

  // Card gestione compatta: le scelte frequenti a un tocco dalla Home,
  // dettagli nelle pagine dedicate in tab.
  const management = el('section', 'card management-home-card');
  management.append(el('h3', null, 'Gestione'));
  const summary = managementSummary(team);
  management.append(el('p', null,
    `Morale ${summary.morale} · condizione titolari ${summary.condition} · ` +
    `${summary.injured.length ? `${summary.injured.length} infortunati` : 'nessun infortunato'} · allenamento ${trainingSummaryLabel(team)}.`));
  const managementActions = el('div', 'action-row');
  const tacticsLink = el('a', 'button', 'Tattiche');
  tacticsLink.href = '#/tattiche';
  const trainingLink = el('a', 'button', 'Allenamento');
  trainingLink.href = '#/allenamento';
  managementActions.append(tacticsLink, trainingLink);
  management.append(managementActions);
  managementCards.push(management);

  // Card mercato/finanze compatta: cassa e prossima decisione.
  const marketCard = el('section', 'card market-home-card');
  marketCard.append(el('h3', null, 'Mercato'));
  const finance = financeSummary(state, team);
  marketCard.append(el('p', null,
    `Cassa ${formatMoney(finance.cash)} · monte stipendi ${formatMoney(finance.payroll)} · ` +
    `spazio cap ${formatMoney(finance.capSpace ?? 0)} · ` +
    `rosa ${team.roster.length} · sponsor ${finance.sponsor.name}.`));
  const marketActions = el('div', 'action-row');
  const marketLink = el('a', 'button', state.phase.startsWith('offseason') || state.phase === 'preseason'
    ? 'Offseason' : 'Mercato');
  marketLink.href = '#/mercato';
  const financeLink = el('a', 'button', 'Finanze');
  financeLink.href = '#/finanze';
  marketActions.append(marketLink, financeLink);
  marketCard.append(marketActions);
  managementCards.push(marketCard);

  // Card stadio compatta + notizie lega (fasi 5-6): sintesi e link,
  // dettagli nelle pagine dedicate. Notizie solo da dati veri.
  const stadiumCard = el('section', 'card stadium-home-card');
  const effects = stadiumEffects(state, team);
  stadiumCard.append(el('h3', null, 'Stadio'));
  stadiumCard.append(el('p', null,
    `${team.stadium?.name ?? 'Stadio'} · capienza ${effects.capacity.toLocaleString(currentLocale())} · atmosfera ${Math.round(effects.atmosphere)}/100` +
    `${team.stadium?.project ? ` · lavori in corso (${team.stadium.project.weeksLeft} settimane)` : ''}.`));
  const stadiumActions = el('div', 'action-row');
  const stadiumLink = el('a', 'button', 'Stadio');
  stadiumLink.href = '#/stadio';
  stadiumActions.append(stadiumLink);
  stadiumCard.append(stadiumActions);
  managementCards.push(stadiumCard);

  const newsItems = generateLeagueNews(state, { limit: 4 });
  if (newsItems.length) {
    const newsCard = el('section', 'card news-card');
    newsCard.append(el('h3', null, 'Notizie'));
    const newsList = el('ul', 'result-list news-list');
    for (const item of newsItems) {
      const li = el('li');
      li.append(el('strong', null, item.title), el('span', 'muted news-body', ` — ${item.body}`));
      if (item.fixtureId) {
        const link = el('a', null, ' Box score');
        link.href = `#/partita/${item.fixtureId}`;
        li.append(link);
      }
      newsList.append(li);
    }
    newsCard.append(newsList);
    leagueCards.push(newsCard);
  }

  const recent = [...state.schedule].filter((fixture) => fixture.played).slice(-5).reverse();
  if (recent.length) {
    const results = el('section', 'card');
    results.append(el('h3', null, 'Risultati'));
    const list = el('ul', 'result-list');
    for (const fixture of recent) {
      const item = el('li');
      const link = el('a', null, fixtureLabel(state, fixture));
      link.href = `#/partita/${fixture.id}`;
      link.setAttribute('aria-label', `${fixtureLabel(state, fixture)}: apri box score`);
      item.append(link, el('span', 'muted',
        fixture.stage === 'regular' ? ` · settimana ${fixture.round ?? fixture.week}` : ` · ${stageLabel(fixture.stage)}`));
      list.append(item);
    }
    results.append(list);
    leagueCards.push(results);
  }

  const panel = (cards) => {
    const grid = el('div', 'home-grid');
    if (cards.length) grid.append(...cards);
    else grid.append(el('p', 'muted', 'Ancora niente da mostrare qui: gioca la prima partita.'));
    return grid;
  };
  root.append(renderTabs('Sezioni home', [
    { label: 'Panoramica', content: panel(overviewCards) },
    { label: 'Gestione', content: panel(managementCards) },
    { label: 'Lega', content: panel(leagueCards) },
  ], 'management-tabs home-tabs'));
}
