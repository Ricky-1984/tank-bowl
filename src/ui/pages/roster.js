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

  const roles = Object.keys(ROLE_LABELS).filter((role) => team.roster.some((player) => player.role === role));
  let selectedRole = 'all';
  const filterWrap = el('fieldset', 'roster-filter');
  filterWrap.append(el('legend', null, 'Filtro per ruolo'));
  const chips = el('div', 'chip-group');
  chips.setAttribute('aria-label', 'Scegli un ruolo');
  const chipButtons = [];
  function addChip(value, text, label) {
    const button = el('button', 'chip', text);
    button.type = 'button';
    button.dataset.role = value;
    button.setAttribute('aria-pressed', String(value === selectedRole));
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => {
      selectedRole = value;
      for (const chip of chipButtons) chip.setAttribute('aria-pressed', String(chip.dataset.role === selectedRole));
      renderRows();
    });
    chipButtons.push(button);
    chips.append(button);
  }
  addChip('all', `Tutti (${team.roster.length})`, `Mostra tutti i ruoli, ${team.roster.length} giocatori`);
  for (const role of roles) {
    const count = team.roster.filter((player) => player.role === role).length;
    addChip(role, `${role} (${count})`, `Mostra ${ROLE_LABELS[role] ?? role}, ${count} giocatori`);
  }
  const status = el('p', 'muted roster-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  filterWrap.append(chips, status);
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
    const role = selectedRole;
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

  renderRows();
}
