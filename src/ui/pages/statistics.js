import { el, teamBadge } from '../components/team-badge.js';
import { currentLocale } from '../../utils/language.js';
import { renderTabs } from '../components/tabs.js';
import { addMobileIndex } from '../components/mobile-index.js';
import { STAT_CATEGORIES, STAT_SCOPES } from '../../data/statistics.js';
import { seasonLeaders } from '../../engine/hall-of-fame.js';

export { seasonLeaders };

// Record carriera dei giocatori attualmente in rosa: solo careerStats
// (stagioni già archiviate), la stagione in corso entra in carriera
// quando viene archiviata in offseason, così niente doppi conteggi.
export function careerLeaders(state, field, limit = 5) {
  return (state?.teams ?? []).flatMap((team) => (team.roster ?? []).map((player) => ({
    player,
    team,
    value: player.careerStats?.[field] ?? 0,
  }))).filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value || a.player.name.localeCompare(b.player.name))
    .slice(0, limit);
}

// Aggregati squadra dai box score delle partite giocate (regular +
// playoff): punti dal punteggio, yard/TD/palle perse dal box score
// della squadra, sack fatti dai sack subiti dall'avversaria (il box
// score registra sacksTaken, non i sack difensivi di squadra).
export function teamStatistics(state) {
  const rows = new Map((state?.teams ?? []).map((team) => [team.id, {
    team,
    played: 0,
    boxScoreGames: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    totalYards: 0,
    passYards: 0,
    runYards: 0,
    touchdowns: 0,
    turnovers: 0,
    sacks: 0,
  }]));
  for (const fixture of state?.schedule ?? []) {
    if (!fixture.played || !Array.isArray(fixture.score)) continue;
    const sides = [
      { row: rows.get(fixture.homeId), scored: fixture.score[0], conceded: fixture.score[1], stats: fixture.boxScore?.teams?.[0], opponentStats: fixture.boxScore?.teams?.[1] },
      { row: rows.get(fixture.awayId), scored: fixture.score[1], conceded: fixture.score[0], stats: fixture.boxScore?.teams?.[1], opponentStats: fixture.boxScore?.teams?.[0] },
    ];
    for (const { row, scored, conceded, stats, opponentStats } of sides) {
      if (!row) continue;
      row.played++;
      row.pointsFor += scored;
      row.pointsAgainst += conceded;
      if (!stats) continue;
      row.boxScoreGames++;
      row.totalYards += stats.totalYards ?? (stats.passYards ?? 0) + (stats.runYards ?? 0);
      row.passYards += stats.passYards ?? 0;
      row.runYards += stats.runYards ?? 0;
      row.touchdowns += stats.touchdowns ?? 0;
      row.turnovers += stats.turnovers ?? 0;
      row.sacks += opponentStats?.sacksTaken ?? 0;
    }
  }
  return [...rows.values()].sort((a, b) =>
    b.pointsFor - a.pointsFor
    || b.totalYards - a.totalYards
    || `${a.team.city ?? ''} ${a.team.name ?? ''}`.localeCompare(`${b.team.city ?? ''} ${b.team.name ?? ''}`));
}

// Tabella leader (niente liste puntate/numerate): posizione,
// giocatore, squadra con logo e colori accanto al nome, valore.
function leaderTable(rows, categoryLabel) {
  const wrap = el('div', 'leader-table-wrap');
  const table = el('table', 'data-table leader-table');
  const caption = el('caption', 'visually-hidden', `Classifica ${categoryLabel}`);
  const head = el('thead');
  const headRow = el('tr');
  for (const [label, className] of [['#', 'numeric'], ['Giocatore', null], ['Squadra', null], ['Val.', 'numeric']]) {
    const th = el('th', className, label);
    th.scope = 'col';
    if (label === 'Val.') th.setAttribute('aria-label', 'Valore');
    headRow.append(th);
  }
  head.append(headRow);
  const body = el('tbody');
  const numberFormat = new Intl.NumberFormat(currentLocale());
  rows.forEach((row, index) => {
    const tr = el('tr');
    tr.append(el('td', 'numeric leader-rank', String(index + 1)));
    const playerCell = el('th');
    playerCell.scope = 'row';
    const playerLink = el('a', 'leader-player-link', row.player.name);
    playerLink.href = `#/giocatore/${row.player.id}`;
    playerCell.append(playerLink);
    tr.append(playerCell);
    const teamCell = el('td');
    const teamLink = el('a', 'team-roster-link leader-team-link');
    teamLink.href = `#/squadra/${encodeURIComponent(row.team.id)}`;
    teamLink.setAttribute('aria-label',
      `Vedi la rosa di ${`${row.team.city ?? ''} ${row.team.name ?? ''}`.trim()}`);
    teamLink.append(teamBadge(row.team));
    teamCell.append(teamLink);
    tr.append(teamCell);
    tr.append(el('td', 'numeric leader-value', numberFormat.format(row.value)));
    body.append(tr);
  });
  table.append(caption, head, body);
  wrap.append(table);
  return wrap;
}

// Modale dettaglio: lista completa della categoria. <dialog> nativo con
// showModal dà focus trap ed Esc; in più riportiamo il focus al pulsante
// che l'ha aperta e chiudiamo col clic sullo sfondo.
function createDetailDialog() {
  const dialog = el('dialog', 'leader-dialog');
  dialog.setAttribute('aria-labelledby', 'leader-dialog-title');
  const title = el('h3', null, '');
  title.id = 'leader-dialog-title';
  const close = el('button', 'button leader-dialog-close', 'Chiudi');
  close.type = 'button';
  const header = el('div', 'leader-dialog-header');
  header.append(title, close);
  const body = el('div', 'leader-dialog-body');
  dialog.append(header, body);

  let opener = null;
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => opener?.focus());
  // Focus trap esplicito (oltre a quello nativo di showModal): Tab resta
  // dentro la modale, Esc la chiude.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('a[href], button:not([disabled])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  return {
    element: dialog,
    open(label, rows, button) {
      opener = button;
      title.textContent = `${label} — classifica completa`;
      body.replaceChildren(rows.length
        ? leaderTable(rows, label)
        : el('p', 'muted', 'Nessuna statistica registrata.'));
      dialog.showModal();
      close.focus();
    },
  };
}

// Card leader top 5 riusata da Giocatori (per scope) e Record carriera:
// Dettaglio apre la stessa modale con la classifica completa.
function leaderCard({ categoryLabel, leaders, detail, detailLabel, detailRows, emptyMessage }) {
  const card = el('section', 'card leader-card');
  card.append(el('h3', null, categoryLabel));
  if (!leaders.length) {
    card.append(el('p', 'muted', emptyMessage));
  } else {
    card.append(leaderTable(leaders, categoryLabel));
  }
  const button = el('button', 'button leader-detail-button', 'Dettaglio');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-label', `Dettaglio ${detailLabel}: classifica completa`);
  button.disabled = !leaders.length;
  button.addEventListener('click', () => {
    detail.open(detailLabel, detailRows(), button);
  });
  card.append(button);
  return card;
}

function playersPanel(ctx, detail) {
  const wrap = el('div');
  wrap.append(el('p', 'muted',
    'Leader della lega dalle partite ufficiali giocate finora. ' +
    'Il totale comprende stagione regolare e playoff; usa le tab per separarli.'));
  const panels = STAT_SCOPES.map(({ id, label }) => {
    const grid = el('div', 'leader-grid');
    for (const { label: categoryLabel, field } of STAT_CATEGORIES) {
      grid.append(leaderCard({
        categoryLabel,
        leaders: seasonLeaders(ctx.state, field, 5, id),
        detail,
        detailLabel: `${categoryLabel} · ${label}`,
        detailRows: () => seasonLeaders(ctx.state, field, Number.POSITIVE_INFINITY, id),
        emptyMessage: 'Nessuna statistica registrata.',
      }));
    }
    return { label, content: grid };
  });
  wrap.append(renderTabs('Ambito statistiche', panels, 'statistics-tabs', { preserveKey: 'statistics-scopes' }));
  return wrap;
}

const TEAM_COLUMNS = [
  { key: 'team', label: 'Squadra', description: 'Squadra', value: (row) => `${row.team.city ?? ''} ${row.team.name ?? ''}`.trim() },
  { key: 'played', label: 'PG', description: 'Partite giocate' },
  { key: 'pointsFor', label: 'PF', description: 'Punti fatti' },
  { key: 'pointsAgainst', label: 'PS', description: 'Punti subiti' },
  { key: 'totalYards', label: 'Yard', description: 'Yard totali' },
  { key: 'passYards', label: 'Pass.', description: 'Yard passate' },
  { key: 'runYards', label: 'Corse', description: 'Yard corse' },
  { key: 'touchdowns', label: 'TD', description: 'Touchdown' },
  { key: 'turnovers', label: 'Palle perse', description: 'Palle perse' },
  { key: 'sacks', label: 'Sack', description: 'Sack fatti' },
];

function teamsPanel(ctx) {
  const wrap = el('div');
  const rows = teamStatistics(ctx.state);
  const playedGames = rows.reduce((sum, row) => sum + row.played, 0) / 2;
  wrap.append(el('p', 'muted',
    'Totali di squadra della stagione (regolare + playoff) dai box score delle partite giocate. ' +
    'PF punti fatti, PS punti subiti, PG partite giocate. ' +
    'Tocca un’intestazione per ordinare; tocca una squadra per la sua rosa.'));
  if (!playedGames) {
    const card = el('section', 'card leader-card');
    card.append(
      el('h3', null, 'Squadre'),
      el('p', 'muted', 'Nessuna partita giocata finora: le statistiche di squadra appariranno dopo la prima giornata.'),
    );
    wrap.append(card);
    return wrap;
  }
  if (rows.some((row) => row.boxScoreGames < row.played)) {
    wrap.append(el('p', 'muted',
      'Nota: alcune partite giocate non hanno box score salvato; yard, TD, palle perse e sack contano solo le partite con box score.'));
  }

  // Tabella compatta ordinabile (stesso pattern della rosa): aria-sort
  // solo sulla colonna attiva, ordinamento iniziale per punti fatti.
  let sortKey = 'pointsFor';
  let sortDirection = 'desc';
  const numberFormat = new Intl.NumberFormat(currentLocale());
  const caption = el('caption');
  const table = el('table', 'data-table season-table team-statistics-table');
  const head = el('thead');
  const headRow = el('tr');
  const headerCells = new Map();
  for (const column of TEAM_COLUMNS) {
    const th = el('th', column.key === 'team' ? null : 'numeric');
    th.scope = 'col';
    const button = el('button', 'sort-button');
    button.type = 'button';
    button.dataset.sortKey = column.key;
    const indicator = el('span', 'sort-indicator');
    indicator.setAttribute('aria-hidden', 'true');
    button.append(el('span', null, column.label), indicator);
    button.addEventListener('click', () => {
      if (sortKey === column.key) {
        sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
      } else {
        sortKey = column.key;
        sortDirection = column.key === 'team' ? 'asc' : 'desc';
      }
      updateHeaders();
      renderRows();
    });
    th.append(button);
    headerCells.set(column.key, { th, button, indicator, column });
    headRow.append(th);
  }
  head.append(headRow);
  const body = el('tbody');
  table.append(caption, head, body);

  function updateHeaders() {
    for (const { th, button, indicator, column } of headerCells.values()) {
      const active = column.key === sortKey;
      if (active) th.setAttribute('aria-sort', sortDirection === 'asc' ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
      indicator.textContent = active ? (sortDirection === 'asc' ? ' ▲' : ' ▼') : ' ↕';
      button.setAttribute('aria-label',
        `Ordina per ${column.description}${active ? `, attualmente ${sortDirection === 'asc' ? 'crescente' : 'decrescente'}` : ''}`);
    }
    const activeColumn = TEAM_COLUMNS.find((column) => column.key === sortKey);
    caption.textContent = `Statistiche squadre stagione ${ctx.state.season}, ordinate per ${activeColumn.description.toLowerCase()} ${sortDirection === 'asc' ? 'crescente' : 'decrescente'}`;
  }

  function renderRows() {
    const column = TEAM_COLUMNS.find((item) => item.key === sortKey);
    const sorted = [...rows].sort((a, b) => {
      const aValue = column.value ? column.value(a) : a[column.key];
      const bValue = column.value ? column.value(b) : b[column.key];
      const compared = typeof aValue === 'string'
        ? aValue.localeCompare(bValue)
        : aValue - bValue;
      // A pari valore resta l'ordine per punti fatti di teamStatistics.
      return (sortDirection === 'asc' ? compared : -compared)
        || b.pointsFor - a.pointsFor;
    });
    body.replaceChildren();
    for (const row of sorted) {
      const tr = el('tr', row.team.id === ctx.state.userTeamId ? 'user-row' : null);
      const teamCell = el('th');
      teamCell.scope = 'row';
      const link = el('a', 'team-roster-link');
      link.href = `#/squadra/${encodeURIComponent(row.team.id)}`;
      link.setAttribute('aria-label',
        `Vedi la rosa di ${`${row.team.city ?? ''} ${row.team.name ?? ''}`.trim()}`);
      link.append(teamBadge(row.team));
      teamCell.append(link);
      tr.append(teamCell);
      for (const { key } of TEAM_COLUMNS.slice(1)) {
        tr.append(el('td', 'numeric', numberFormat.format(row[key])));
      }
      body.append(tr);
    }
  }

  updateHeaders();
  renderRows();
  const tableWrap = el('div', 'table-wrap');
  tableWrap.tabIndex = 0;
  tableWrap.setAttribute('role', 'region');
  tableWrap.setAttribute('aria-label', `Statistiche squadre stagione ${ctx.state.season}`);
  tableWrap.append(table);
  wrap.append(tableWrap);
  return wrap;
}

function careerPanel(ctx, detail) {
  const wrap = el('div');
  wrap.append(el('p', 'muted',
    'Record in carriera dei giocatori attualmente in rosa, dalle stagioni già archiviate. ' +
    'La stagione in corso si aggiunge a fine stagione, in offseason.'));
  const hasCareerData = STAT_CATEGORIES.some(({ field }) =>
    careerLeaders(ctx.state, field, 1).length > 0);
  if (!hasCareerData) {
    const card = el('section', 'card leader-card');
    card.append(
      el('h3', null, 'Record carriera'),
      el('p', 'muted', 'Nessun record carriera ancora: i totali appariranno dopo la prima stagione archiviata.'),
    );
    wrap.append(card);
    return wrap;
  }
  const grid = el('div', 'leader-grid');
  for (const { label: categoryLabel, field } of STAT_CATEGORIES) {
    grid.append(leaderCard({
      categoryLabel,
      leaders: careerLeaders(ctx.state, field, 5),
      detail,
      detailLabel: `${categoryLabel} · Carriera`,
      detailRows: () => careerLeaders(ctx.state, field, Number.POSITIVE_INFINITY),
      emptyMessage: 'Nessun record carriera registrato.',
    }));
  }
  wrap.append(grid);
  return wrap;
}

export function renderStatistics(root, ctx) {
  root.append(el('h2', null, `Statistiche stagione ${ctx.state.season}`));
  root.append(el('p', 'muted',
    'Giocatori, squadre e record carriera in tab separate, senza scorrere tutto. ' +
    'Ogni nome apre la scheda personale o la rosa, Dettaglio mostra la classifica completa.'));
  const detail = createDetailDialog();
  root.append(renderTabs('Sezioni statistiche', [
    { label: 'Giocatori', content: playersPanel(ctx, detail) },
    { label: 'Squadre', content: teamsPanel(ctx) },
    { label: 'Record carriera', content: careerPanel(ctx, detail) },
  ], 'statistics-section-tabs', { preserveKey: 'statistics-sections' }));
  root.append(detail.element);
  addMobileIndex(root, '.leader-card > h3');
}
