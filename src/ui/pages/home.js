import { el, teamBadge } from '../components/team-badge.js';
import { userTeam } from '../../state/game-state.js';

export function renderHome(root, ctx) {
  const team = userTeam(ctx.state);
  root.append(el('h2', null, 'Home'));
  const card = el('section', 'card');
  card.setAttribute('aria-labelledby', 'home-team');
  const title = el('h3', null, 'La tua squadra');
  title.id = 'home-team';
  card.append(title, teamBadge(team));
  card.append(el('p', null,
    `Stagione ${ctx.state.season}, settimana ${ctx.state.week}. Rosa di ${team.roster.length} giocatori. Fase 1: motore partita e cronaca da testare.`));
  const link = el('a', 'button', 'Vai alla partita di prova');
  link.href = '#/partita';
  card.append(link);
  root.append(card);

  const inbox = el('section', 'card');
  inbox.append(el('h3', null, 'Inbox'));
  const list = el('ul');
  for (const message of ctx.state.inbox) {
    const item = el('li');
    item.append(el('strong', null, message.title), document.createTextNode(` — ${message.body}`));
    list.append(item);
  }
  inbox.append(list);
  root.append(inbox);
}
