import { el } from '../components/team-badge.js';
import { userTeam } from '../../state/game-state.js';

export function renderRoster(root, ctx) {
  const team = userTeam(ctx.state);
  root.append(el('h2', null, `Rosa — ${team.name} (${team.roster.length})`));
  root.append(el('p', 'muted', 'Vista base fase 1: ruoli, età, overall, morale e personalità. Tagli e practice squad arrivano con la gestione.'));

  const table = el('table', 'data-table');
  table.innerHTML = `<caption class="visually-hidden">Rosa completa, ${team.roster.length} giocatori</caption>
    <thead><tr><th scope="col">Giocatore</th><th scope="col">Ruolo</th><th scope="col">Età</th>
    <th scope="col">Overall</th><th scope="col">Morale</th><th scope="col">Personalità</th></tr></thead>`;
  const body = el('tbody');
  const sorted = [...team.roster].sort((a, b) => b.overall - a.overall);
  for (const player of sorted) {
    const row = el('tr');
    for (const value of [player.name, player.role, player.age, player.overall, player.morale, player.personality]) {
      row.append(el('td', null, String(value)));
    }
    body.append(row);
  }
  table.append(body);
  const wrap = el('div', 'table-wrap');
  wrap.append(table);
  root.append(wrap);
}
