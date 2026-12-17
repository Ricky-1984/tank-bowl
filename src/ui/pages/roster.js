import { el } from '../components/team-badge.js';
import { playerAvatar, playerNumber } from '../components/player-avatar.js';
import { userTeam } from '../../state/game-state.js';

export const ROLE_LABELS = {
  QB: 'Quarterback', RB: 'Running back', WR: 'Wide receiver', TE: 'Tight end',
  OL: 'Linea offensiva', DL: 'Linea difensiva', LB: 'Linebacker', DB: 'Defensive back',
  K: 'Kicker', P: 'Punter', LS: 'Long snapper',
};

export function renderRoster(root, ctx) {
  const team = userTeam(ctx.state);
  root.append(el('h2', null, `Rosa — ${team.name} (${team.roster.length})`));
  root.append(el('p', 'muted', 'Filtra per ruolo e tocca un giocatore per aprire la sua pagina personale.'));

  const roles = [...new Set(team.roster.map((player) => player.role))];
  const filterWrap = el('div', 'roster-filter');
  const label = el('label', null, 'Filtro per ruolo');
  label.htmlFor = 'role-filter';
  const select = el('select');
  select.id = 'role-filter';
  const all = el('option', null, `Tutti i ruoli (${team.roster.length})`);
  all.value = 'all';
  select.append(all);
  for (const role of roles) {
    const count = team.roster.filter((player) => player.role === role).length;
    const option = el('option', null, `${role} — ${ROLE_LABELS[role] ?? role} (${count})`);
    option.value = role;
    select.append(option);
  }
  const status = el('p', 'muted roster-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  filterWrap.append(label, select, status);
  root.append(filterWrap);

  const table = el('table', 'data-table roster-table');
  table.innerHTML = `<caption class="visually-hidden">Giocatori della rosa</caption>
    <thead><tr><th scope="col">Giocatore</th><th scope="col">Ruolo</th><th scope="col">Età</th>
    <th scope="col">Overall</th><th scope="col">Morale</th><th scope="col">Personalità</th></tr></thead>`;
  const body = el('tbody');
  table.append(body);
  const wrap = el('div', 'table-wrap');
  wrap.append(table);
  root.append(wrap);

  function renderRows() {
    const role = select.value;
    const players = [...team.roster]
      .filter((player) => role === 'all' || player.role === role)
      .sort((a, b) => b.overall - a.overall);
    body.replaceChildren();
    for (const player of players) {
      const row = el('tr');
      const nameCell = el('td');
      const link = el('a', 'player-link');
      link.href = `#/giocatore/${encodeURIComponent(player.id)}`;
      link.setAttribute('aria-label', `Pagina personale di ${player.name}, ${player.role}, numero ${playerNumber(player)}`);
      link.append(playerAvatar(player, team), el('span', null, player.name), el('span', 'player-number', `#${playerNumber(player)}`));
      nameCell.append(link);
      row.append(nameCell);
      for (const value of [player.role, player.age, player.overall, player.morale, player.personality]) {
        row.append(el('td', null, String(value)));
      }
      body.append(row);
    }
    status.textContent = role === 'all'
      ? `Mostrati tutti i ${players.length} giocatori.`
      : `Mostrati ${players.length} giocatori con ruolo ${role}.`;
  }

  select.addEventListener('change', renderRows);
  renderRows();
}
