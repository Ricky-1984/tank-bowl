import { el, teamBadge } from '../components/team-badge.js';
import { continueButton, fixtureLabel } from '../components/continue-button.js';
import { renderTabs } from '../components/tabs.js';
import { userTeam } from '../../state/game-state.js';
import { STAGE_LABELS, calendarInfo, nextAction, standings } from '../../engine/season.js';
import { managementSummary, trainingSummaryLabel } from '../../engine/management.js';
import { financeSummary, formatMoney } from '../../engine/finances.js';
import { generateLeagueNews } from '../../engine/news.js';
import { stadiumEffects } from '../../engine/stadium.js';
import { formatDate } from '../../engine/calendar.js';

function phaseLabel(state) {
  if (state.phase === 'regular') return `Giornata ${state.week} di 18`;
  if (state.phase === 'season-end') return 'Stagione conclusa: offseason pronta';
  if (state.phase === 'offseason-draft') return `Offseason · Draft ${state.season}`;
  if (state.phase === 'offseason-free-agency') return 'Offseason · Free agency unica';
  if (state.phase === 'preseason') return 'Preseason · Tagli 60 → 53';
  return STAGE_LABELS[state.phase];
}

export function renderHome(root, ctx) {
  const state = ctx.state;
  const team = userTeam(state);
  const table = standings(state);
  const userRow = table.find((row) => row.teamId === state.userTeamId);
  const action = nextAction(state);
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
    `Stagione ${state.season} · ${phaseLabel(state)} · ${userRow.wins} vittorie, ${userRow.losses} sconfitte · ` +
    `${userRow.position}° posto${userRow.seed ? ` (testa di serie n. ${userRow.seed})` : ''}.`));
  if (state.phase === 'season-end') {
    const champion = state.teams.find((candidate) => candidate.id === state.playoffs.championId);
    card.append(el('p', 'champion-line',
      champion?.id === state.userTeamId
        ? '🏆 Hai vinto il Tank Bowl!'
        : `🏆 Campione: ${champion ? `${champion.city} ${champion.name}`.trim() : '—'}`));
  } else if (calendar.userFixture) {
    card.append(el('p', null,
      `Prossima partita: ${fixtureLabel(state, calendar.userFixture)} · ${calendar.userFixtureLabel}.`));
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
  actions.append(continueButton(ctx));
  const leagueLink = el('a', 'button', 'Lega');
  leagueLink.href = '#/lega';
  actions.append(leagueLink);
  card.append(actions);
  overviewCards.push(card);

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
    `${finance.cap === null ? 'cap libero' : `spazio cap ${formatMoney(finance.capSpace)}`} · ` +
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
    `${team.stadium?.name ?? 'Stadio'} · capienza ${effects.capacity.toLocaleString('it-IT')} · atmosfera ${Math.round(effects.atmosphere)}/100` +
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
      li.append(el('strong', null, item.title), el('span', 'muted', ` — ${item.body}`));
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
        fixture.stage === 'regular' ? ` · giornata ${fixture.round}` : ` · ${STAGE_LABELS[fixture.stage]}`));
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
