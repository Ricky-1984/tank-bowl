import { el, teamBadge } from '../components/team-badge.js';
import { continueButton, fixtureLabel } from '../components/continue-button.js';
import { userTeam } from '../../state/game-state.js';
import { STAGE_LABELS, nextAction, standings } from '../../engine/season.js';

function phaseLabel(state) {
  if (state.phase === 'regular') return `Giornata ${state.week} di 18`;
  if (state.phase === 'season-end') return 'Stagione conclusa';
  return STAGE_LABELS[state.phase];
}

export function renderHome(root, ctx) {
  const state = ctx.state;
  const team = userTeam(state);
  const table = standings(state);
  const userRow = table.find((row) => row.teamId === state.userTeamId);
  const action = nextAction(state);
  root.append(el('h2', null, 'Home'));
  const grid = el('div', 'home-grid');
  root.append(grid);
  const card = el('section', 'card season-hero');
  card.setAttribute('aria-labelledby', 'home-team');
  const title = el('h3', null, 'La tua squadra');
  title.id = 'home-team';
  card.append(title, teamBadge(team));
  card.append(el('p', null,
    `Stagione ${state.season} · ${phaseLabel(state)} · ${userRow.wins} vittorie, ${userRow.losses} sconfitte · ` +
    `${userRow.position}° posto${userRow.seed ? ` (testa di serie n. ${userRow.seed})` : ''}.`));
  if (state.phase === 'season-end') {
    const champion = state.teams.find((candidate) => candidate.id === state.playoffs.championId);
    card.append(el('p', 'champion-line',
      champion?.id === state.userTeamId
        ? '🏆 Hai vinto il Tank Bowl!'
        : `🏆 Campione: ${champion ? `${champion.city} ${champion.name}`.trim() : '—'}`));
  } else if (action.fixture) {
    card.append(el('p', null, `Prossima partita: ${fixtureLabel(state, action.fixture)}`));
  } else {
    card.append(el('p', 'muted', 'Nessuna tua partita in questo turno: Continua simula le altre e avanza.'));
  }
  const actions = el('div', 'action-row');
  actions.append(continueButton(ctx));
  const leagueLink = el('a', 'button', 'Classifica e calendario');
  leagueLink.href = '#/lega';
  actions.append(leagueLink);
  card.append(actions);
  grid.append(card);

  const recent = [...state.schedule].filter((fixture) => fixture.played).slice(-5).reverse();
  if (recent.length) {
    const results = el('section', 'card');
    results.append(el('h3', null, 'Ultimi risultati'));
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
    grid.append(results);
  }

  const inbox = el('section', 'card inbox-card');
  const unread = state.inbox.filter((message) => !message.read).length;
  const inboxHeader = el('div', 'inbox-header');
  inboxHeader.append(el('h3', null, unread ? `Inbox (${unread} da leggere)` : 'Inbox'));
  if (unread) {
    const readAll = el('button', 'button inbox-read-all', 'Segna tutti come letti');
    readAll.type = 'button';
    readAll.setAttribute('aria-label', `Segna tutti i ${unread} messaggi inbox come letti`);
    readAll.addEventListener('click', () => {
      for (const message of state.inbox) message.read = true;
      ctx.save();
      ctx.refresh?.();
    });
    inboxHeader.append(readAll);
  }
  inbox.append(inboxHeader);
  if (!state.inbox.length) inbox.append(el('p', 'muted', 'Nessun messaggio.'));
  const list = el('ul', 'inbox-list');
  for (const message of state.inbox.slice(0, 12)) {
    const item = el('li', message.read ? 'inbox-item read' : 'inbox-item unread');
    item.append(el('strong', null, message.read ? message.title : `● ${message.title}`), el('p', null, message.body));
    const row = el('div', 'action-row');
    if (message.fixtureId) {
      const link = el('a', 'button', 'Apri box score');
      link.href = `#/partita/${message.fixtureId}`;
      row.append(link);
    }
    if (!message.read) {
      const readButton = el('button', 'button', 'Segna come letto');
      readButton.type = 'button';
      readButton.setAttribute('aria-label', `Segna come letto: ${message.title}`);
      readButton.addEventListener('click', () => {
        message.read = true;
        ctx.save();
        ctx.refresh?.();
      });
      row.append(readButton);
    }
    if (row.children.length) item.append(row);
    list.append(item);
  }
  inbox.append(list);
  grid.append(inbox);
}
