import { el, teamBadge } from '../components/team-badge.js';
import { playerAvatar, playerNumber } from '../components/player-avatar.js';
import { ROLE_LABELS } from './roster.js';

export function findPlayer(state, playerId) {
  for (const team of state.teams) {
    const player = team.roster.find((candidate) => candidate.id === playerId);
    if (player) return { player, team };
  }
  return null;
}

export function renderPlayer(root, ctx, playerId) {
  const found = findPlayer(ctx.state, playerId);
  const back = el('a', 'button', '← Torna alla rosa');
  back.href = '#/rosa';
  root.append(back);

  if (!found) {
    root.append(el('h2', null, 'Giocatore non trovato'));
    root.append(el('p', 'muted', 'Questo giocatore non è più nella rosa o il collegamento è vecchio.'));
    return;
  }

  const { player, team } = found;
  const card = el('section', 'card player-profile');
  card.setAttribute('aria-labelledby', 'player-name');
  const header = el('div', 'player-profile-header');
  header.append(playerAvatar(player, team, { decorative: false }));
  const titleWrap = el('div');
  const title = el('h2', null, player.name);
  title.id = 'player-name';
  titleWrap.append(
    title,
    el('p', 'player-profile-role', `#${playerNumber(player)} · ${player.role} — ${ROLE_LABELS[player.role] ?? player.role}`),
    teamBadge(team),
  );
  header.append(titleWrap);
  card.append(header);

  const facts = el('dl', 'player-facts');
  const rows = [
    ['Età', `${player.age} anni`],
    ['Overall', String(player.overall)],
    ['Potenziale', String(player.potential)],
    ['Forma', String(player.form)],
    ['Morale', String(player.morale)],
    ['Personalità', player.personality],
    ['Infortunio', player.injuredWeeks > 0 ? `Fuori circa ${player.injuredWeeks} settimane` : 'Disponibile'],
  ];
  for (const [term, value] of rows) {
    const item = el('div');
    item.append(el('dt', null, term), el('dd', null, value));
    facts.append(item);
  }
  card.append(facts);
  root.append(card);
}
