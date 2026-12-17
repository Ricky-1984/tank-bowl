import { el, teamBadge } from '../components/team-badge.js';
import { teamRatings } from '../../engine/team-generator.js';

export function renderLeague(root, ctx) {
  root.append(el('h2', null, 'Lega — 10 squadre'));
  root.append(el('p', 'muted', 'Classifica e calendario completi arrivano con la gestione stagione. Qui le squadre generate e la loro forza media.'));
  const list = el('ul', 'team-list');
  for (const team of ctx.state.teams) {
    const item = el('li', 'card team-row');
    item.append(teamBadge(team));
    item.append(el('span', 'muted', `${team.personality} · overall medio ${teamRatings(team).overall.toFixed(1)}`));
    list.append(item);
  }
  root.append(list);
}
