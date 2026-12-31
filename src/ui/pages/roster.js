import { el } from '../components/team-badge.js';
import { currentLocale } from '../../utils/language.js';
import { playerNumber } from '../components/player-avatar.js';
import { userTeam } from '../../state/game-state.js';
import { managementSummary, potentialEstimate, starterIds } from '../../engine/management.js';
import { potentialTooltip } from '../components/info-tooltip.js';
import { compareButton } from '../components/player-compare.js';
import { formatMoney } from '../../engine/finances.js';
import { opponentStadiumCard } from './stadium.js';

export const ROLE_LABELS = {
  QB: 'Quarterback', RB: 'Running back', WR: 'Wide receiver', TE: 'Tight end',
  OL: 'Linea offensiva', DL: 'Linea difensiva', LB: 'Linebacker',
  CB: 'Cornerback', S: 'Safety',
  K: 'Kicker', P: 'Punter', LS: 'Long snapper',
};

export const ROSTER_COLUMNS = [
  { key: 'name', label: 'Giocatore', type: 'text' },
  { key: 'role', label: 'Ruolo', type: 'text' },
  { key: 'age', label: 'Età', type: 'number' },
  { key: 'overall', label: 'Overall', shortLabel: 'OVR', type: 'number' },
  { key: 'potential', label: 'Potenziale', shortLabel: 'Pot.', type: 'number', value: (player) => player.potential ?? player.overall },
  { key: 'salary', label: 'Salario', type: 'number', value: (player) => player.contract?.salary ?? 0 },
  { key: 'morale', label: 'Morale', type: 'number' },
  { key: 'form', label: 'Forma', type: 'number' },
  { key: 'condition', label: 'Condizione', type: 'number' },
  { key: 'personality', label: 'Personalità', type: 'text' },
];

// Ordinamento stabile: a parità di valore decide il nome, così
// l'ordine non salta tra un click e l'altro.
export function sortPlayers(players, key, direction) {
  const column = ROSTER_COLUMNS.find((c) => c.key === key) ?? ROSTER_COLUMNS[3];
  const sign = direction === 'desc' ? -1 : 1;
  return [...players].sort((a, b) => {
    const va = column.value ? column.value(a) : a[column.key];
    const vb = column.value ? column.value(b) : b[column.key];
    const cmp = column.type === 'number'
      ? (Number(va) || 0) - (Number(vb) || 0)
      : String(va ?? '').localeCompare(String(vb ?? ''), 'it');
    return cmp !== 0 ? cmp * sign : String(a.name).localeCompare(String(b.name), 'it');
  });
}

export function teamRosterHref(teamId) {
  return `#/squadra/${encodeURIComponent(teamId)}`;
}

export function renderRoster(root, ctx, teamId = null) {
  const team = teamId
    ? ctx.state.teams.find((candidate) => candidate.id === teamId)
    : userTeam(ctx.state);
  if (!team) {
    const back = el('a', 'button', '← Torna alla Lega');
    back.href = '#/lega';
    root.append(back, el('h2', null, 'Squadra non trovata'));
    root.append(el('p', 'muted', 'Questa squadra non esiste più o il collegamento è vecchio.'));
    return;
  }
  const isUserTeam = team.id === ctx.state.userTeamId;
  if (!isUserTeam) {
    const back = el('a', 'button', '← Torna alla Lega');
    back.href = '#/lega';
    root.append(back);
  }
  root.append(el('h2', null, `Rosa — ${team.city} ${team.name} (${team.roster.length})`.replace(/\s+/g, ' ').trim()));
  root.append(el('p', 'muted', isUserTeam
    ? 'Filtra per ruolo, ordina toccando le intestazioni delle colonne e tocca un giocatore per aprire la sua pagina personale. 📈 = potenziale stimato: tocca l’icona per la forchetta dello scout.'
    : 'Rosa avversaria: filtra per ruolo, ordina toccando le intestazioni delle colonne e tocca un giocatore per aprire la sua pagina personale con le statistiche. 📈 = potenziale stimato: tocca l’icona per la forchetta dello scout.'));

  const summary = managementSummary(team);
  const starters = starterIds(team);
  const summaryCard = el('section', 'card roster-management-summary');
  summaryCard.append(el('p', null,
    `Morale medio ${summary.morale} · condizione titolari ${summary.condition} · valore titolari ${summary.starterRating.toFixed(1)} · ` +
    `${summary.injured.length ? `${summary.injured.length} infortunati` : 'nessun infortunato'} · ★ = titolare scelto.`));
  const row = el('div', 'action-row');
  if (isUserTeam) {
    const tactics = el('a', 'button', 'Cambia formazione');
    tactics.href = '#/tattiche';
    const training = el('a', 'button', 'Allenamento');
    training.href = '#/allenamento';
    row.append(tactics, training);
  }
  const best = [...team.roster].sort((a, b) => b.overall - a.overall)[0];
  if (best) row.append(compareButton(ctx, best.id, null, 'Confronta giocatori'));
  summaryCard.append(row);
  root.append(summaryCard);
  // Stadio avversaria in sola lettura (3D/Pianta) sulla sua pagina:
  // un tocco per aprirlo, senza lasciare la rosa.
  if (!isUserTeam) root.append(opponentStadiumCard(ctx.state, team));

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
  // Controlli mobile: ricerca nome e menu ordinamento (le
  // intestazioni tabella restano per il desktop). Nascosti su
  // desktop da mobile.css.
  let rosterQuery = '';
  const mobileControls = el('div', 'roster-mobile-controls');
  const searchLabel = el('label', 'roster-mobile-search');
  searchLabel.append(el('span', null, 'Cerca giocatore'));
  const searchInput = el('input');
  searchInput.type = 'search';
  searchInput.placeholder = 'Nome o ruolo…';
  searchInput.setAttribute('aria-label', 'Cerca giocatore per nome o ruolo');
  searchInput.addEventListener('input', () => { rosterQuery = searchInput.value; renderRows(); });
  searchLabel.append(searchInput);
  const sortLabel = el('label', 'roster-mobile-sort');
  sortLabel.append(el('span', null, 'Ordina per'));
  const sortSelect = el('select');
  sortSelect.setAttribute('aria-label', 'Ordina giocatori');
  for (const column of ROSTER_COLUMNS) {
    const option = el('option', null, column.label);
    option.value = column.key;
    sortSelect.append(option);
  }
  sortSelect.value = 'overall';
  sortLabel.append(sortSelect);
  mobileControls.append(searchLabel, sortLabel);
  const status = el('p', 'muted roster-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  filterWrap.append(chips, mobileControls, status);
  root.append(filterWrap);

  // Colonne ordinabili: click/tocco o Invio/Spazio sull'intestazione
  // alterna crescente/decrescente; aria-sort sta solo sulla colonna attiva.
  let sortKey = 'overall';
  let sortDirection = 'desc';
  sortSelect.addEventListener('change', () => {
    sortKey = sortSelect.value;
    sortDirection = ['overall', 'potential', 'salary', 'morale', 'form', 'condition'].includes(sortKey) ? 'desc' : 'asc';
    updateHeaders();
    renderRows();
  });
  const table = el('table', 'data-table roster-table');
  const caption = el('caption', 'visually-hidden', `Giocatori della rosa ${team.city} ${team.name}, colonne ordinabili`);
  const head = el('thead');
  const headRow = el('tr');
  const headerCells = new Map();
  for (const column of ROSTER_COLUMNS) {
    const th = el('th', column.shortLabel ? 'has-short-label' : null);
    th.scope = 'col';
    const button = el('button', 'sort-button');
    button.type = 'button';
    button.dataset.sortKey = column.key;
    const label = el('span', 'sort-label-full', column.label);
    const shortLabel = column.shortLabel ? el('span', 'sort-label-short', column.shortLabel) : null;
    const indicator = el('span', 'sort-indicator');
    indicator.setAttribute('aria-hidden', 'true');
    button.append(label, ...(shortLabel ? [shortLabel] : []), indicator);
    button.addEventListener('click', () => {
      if (sortKey === column.key) {
        sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
      } else {
        sortKey = column.key;
        sortDirection = ['overall', 'potential', 'salary', 'morale', 'form', 'condition'].includes(column.key) ? 'desc' : 'asc';
      }
      updateHeaders();
      renderRows();
    });
    th.append(button);
    headerCells.set(column.key, { th, button, indicator, column });
    headRow.append(th);
  }
  head.append(headRow);
  table.append(caption, head);
  function updateHeaders() {
    for (const { th, button, indicator, column } of headerCells.values()) {
      const active = column.key === sortKey;
      if (active) th.setAttribute('aria-sort', sortDirection === 'asc' ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
      indicator.textContent = active ? (sortDirection === 'asc' ? ' ▲' : ' ▼') : ' ↕';
      button.setAttribute('aria-label',
        `Ordina per ${column.label}${active ? `, attualmente ${sortDirection === 'asc' ? 'crescente' : 'decrescente'}` : ''}`);
    }
  }
  updateHeaders();
  const body = el('tbody');
  table.append(body);
  const wrap = el('div', 'table-wrap roster-table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', `Tabella rosa ${team.city} ${team.name}: scorri lateralmente per le altre colonne`);
  wrap.append(table);
  root.append(wrap);

  function renderRows() {
    const role = selectedRole;
    const query = rosterQuery.trim().toLocaleLowerCase(currentLocale());
    const players = sortPlayers(
      team.roster.filter((player) => (role === 'all' || player.role === role)
        && (!query || `${player.name} ${player.role}`.toLocaleLowerCase(currentLocale()).includes(query))),
      sortKey, sortDirection);
    body.replaceChildren();
    for (const player of players) {
      const row = el('tr');
      const nameCell = el('td');
      const link = el('a', 'player-link');
      link.href = `#/giocatore/${encodeURIComponent(player.id)}`;
      link.setAttribute('aria-label', `Pagina personale di ${player.name}, ${player.role}, numero ${playerNumber(player)}`);
      link.append(el('span', 'player-name', `${starters.has(player.id) ? '★ ' : ''}${player.name}${player.injuryDays ? ` 🤕 ${player.injuryDays} gg` : ''}`),
        el('span', 'player-number', `#${playerNumber(player)}`));
      nameCell.append(link);
      row.append(nameCell);
      const potentialCell = el('td', 'potential-cell');
      potentialCell.append(potentialTooltip(
        player, potentialEstimate(team, player), team.staff?.scout?.level ?? 3));
      row.append(
        el('td', null, player.role),
        el('td', null, String(player.age)),
        el('td', null, String(player.overall)),
        potentialCell,
        el('td', null, formatMoney(player.contract?.salary ?? 0)),
        el('td', null, String(player.morale)),
        el('td', null, String(player.form)),
        el('td', null, String(player.condition)),
        el('td', null, player.personality),
      );
      body.append(row);
    }
    const columnLabel = ROSTER_COLUMNS.find((c) => c.key === sortKey)?.label ?? sortKey;
    const order = sortDirection === 'asc' ? 'crescente' : 'decrescente';
    status.textContent = (role === 'all'
      ? `Mostrati tutti i ${players.length} giocatori`
      : `Mostrati ${players.length} giocatori con ruolo ${role}`)
      + `, ordinati per ${columnLabel} ${order}.`;
  }

  renderRows();

  // Practice squad visibile anche per le avversarie, una riga per
  // giocatore: le offerte con indennizzo si fanno da Mercato →
  // Rosa e practice → Avversarie, con la stessa formula delle
  // offerte CPU per la practice utente.
  const practice = [...(team.practiceSquad ?? [])]
    .sort((a, b) => b.overall - a.overall || a.name.localeCompare(b.name, 'it'));
  const practiceCard = el('section', 'card roster-practice-card');
  practiceCard.append(el('h3', null, `Practice squad (${practice.length})`));
  if (!practice.length) {
    practiceCard.append(el('p', 'muted', 'Practice squad vuota.'));
  } else {
    if (!isUserTeam) {
      practiceCard.append(el('p', 'muted',
        'Puoi offrire l’indennizzo per questi giocatori da Mercato → Rosa e practice → Avversarie (overall da 68, entra nella tua rosa).'));
    }
    const list = el('div', 'market-list');
    for (const player of practice) {
      const row = el('article', 'card market-row');
      const text = el('div', 'market-row-text');
      const link = el('a', 'player-link', `${player.name} · ${player.role} ${player.overall} · ${player.age} anni`);
      link.href = `#/giocatore/${encodeURIComponent(player.id)}`;
      text.append(link,
        el('small', null, `Potenziale ${player.potential} · contratto practice ${formatMoney(player.contract?.salary ?? 0)}/anno`));
      row.append(text);
      list.append(row);
    }
    practiceCard.append(list);
  }
  root.append(practiceCard);
}
