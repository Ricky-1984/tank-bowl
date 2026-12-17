// Scheda riassuntiva di fine partita in tab: confronto squadre e una
// tab per squadra, con sottotab per reparto, così non serve scorrere
// tutte le tabelle. Tab accessibili (pattern ARIA tabs: frecce,
// Home/Fine, attivazione automatica) e tabelle semantiche.
import { el } from './team-badge.js';

function table(caption, headers, rows) {
  const wrap = el('div', 'table-wrap box-score-table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', caption);
  const node = el('table', 'data-table box-score-table');
  const cap = el('caption', null, caption);
  node.append(cap);
  const thead = el('thead');
  const headRow = el('tr');
  headers.forEach((header, index) => {
    const th = el('th', null, header);
    th.scope = 'col';
    if (index > 0) th.className = 'numeric';
    headRow.append(th);
  });
  thead.append(headRow);
  node.append(thead);
  const tbody = el('tbody');
  for (const row of rows) {
    const tr = el('tr');
    row.forEach((cell, index) => {
      const td = el(index === 0 ? 'th' : 'td');
      if (index === 0) td.scope = 'row';
      else td.className = 'numeric';
      if (cell instanceof Node) td.append(cell);
      else td.textContent = String(cell);
      tr.append(td);
    });
    tbody.append(tr);
  }
  node.append(tbody);
  wrap.append(node);
  return wrap;
}

function playerLink(row) {
  const link = el('a', 'box-score-player', `${row.name} (${row.role})`);
  link.href = `#/giocatore/${row.playerId}`;
  return link;
}

function teamRows(home, away, result) {
  const [h, a] = result.stats;
  const pct = (made, attempted) => attempted ? `${Math.round(made / attempted * 100)}%` : '—';
  const rows = [
    ['Punteggio', result.score[0], result.score[1]],
    ['Yard totali', h.totalYards, a.totalYards],
    ['Passaggi (completati/tentati)', `${h.passCompletions}/${h.passAttempts}`, `${a.passCompletions}/${a.passAttempts}`],
    ['Percentuale completamenti', pct(h.passCompletions, h.passAttempts), pct(a.passCompletions, a.passAttempts)],
    ['Yard passate', h.passYards, a.passYards],
    ['Corse', h.rushAttempts, a.rushAttempts],
    ['Yard corse', h.runYards, a.runYards],
    ['Primi down', h.firstDowns, a.firstDowns],
    ['Giocate offensive', h.plays, a.plays],
    ['Touchdown', h.touchdowns, a.touchdowns],
    ['Touchdown difensivi', h.defensiveTouchdowns, a.defensiveTouchdowns],
    ['Field goal (realizzati/tentati)', `${h.fieldGoals}/${h.fieldGoalAttempts}`, `${a.fieldGoals}/${a.fieldGoalAttempts}`],
    ['Extra point (realizzati/tentati)', `${h.extraPoints}/${h.extraPointAttempts}`, `${a.extraPoints}/${a.extraPointAttempts}`],
    ['Conversioni da due punti', h.twoPointConversions, a.twoPointConversions],
    ['Palle perse', h.turnovers, a.turnovers],
    ['Intercetti subiti', h.interceptionsThrown, a.interceptionsThrown],
    ['Fumble persi', h.fumblesLost, a.fumblesLost],
    ['Sack subiti', h.sacksTaken, a.sacksTaken],
    ['Safety', h.safeties, a.safeties],
    ['Punt', h.punts, a.punts],
    ['Yard su punt', h.puntYards, a.puntYards],
  ];
  return table(`Statistiche squadre: ${home.name} contro ${away.name}`,
    ['Statistica', home.name, away.name], rows);
}

const GROUPS = [
  {
    title: 'Passaggio',
    headers: ['Giocatore', 'Comp/Tent', 'Yard', 'TD', 'INT', 'Sack subiti'],
    filter: (row) => row.passAttempts > 0 || row.sacksTaken > 0,
    sort: (a, b) => b.passYards - a.passYards,
    cells: (row) => [playerLink(row), `${row.passCompletions}/${row.passAttempts}`, row.passYards, row.passTouchdowns, row.interceptionsThrown, row.sacksTaken],
  },
  {
    title: 'Corsa',
    headers: ['Giocatore', 'Corse', 'Yard', 'Media', 'TD', 'Fumble persi'],
    filter: (row) => row.rushAttempts > 0,
    sort: (a, b) => b.rushYards - a.rushYards,
    cells: (row) => [playerLink(row), row.rushAttempts, row.rushYards,
      row.rushAttempts ? (row.rushYards / row.rushAttempts).toFixed(1) : '—', row.rushTouchdowns, row.fumblesLost],
  },
  {
    title: 'Ricezione',
    headers: ['Giocatore', 'Ricezioni', 'Target', 'Yard', 'TD'],
    filter: (row) => row.targets > 0,
    sort: (a, b) => b.receivingYards - a.receivingYards,
    cells: (row) => [playerLink(row), row.receptions, row.targets, row.receivingYards, row.receivingTouchdowns],
  },
  {
    title: 'Difesa',
    headers: ['Giocatore', 'Placcaggi', 'Sack', 'Intercetti', 'Fumble forzati', 'Recuperi', 'TD difensivi', 'Safety'],
    filter: (row) => row.tackles > 0 || row.sacks > 0 || row.interceptions > 0 || row.forcedFumbles > 0,
    sort: (a, b) => (b.tackles + b.sacks * 3 + b.interceptions * 4) - (a.tackles + a.sacks * 3 + a.interceptions * 4),
    cells: (row) => [playerLink(row), row.tackles, row.sacks, row.interceptions, row.forcedFumbles, row.fumbleRecoveries, row.defensiveTouchdowns, row.safeties],
  },
  {
    title: 'Calci',
    headers: ['Giocatore', 'FG', 'Extra point', 'Punt', 'Yard punt'],
    filter: (row) => row.fieldGoalsAttempted > 0 || row.extraPointsAttempted > 0 || row.punts > 0,
    sort: (a, b) => b.fieldGoalsMade - a.fieldGoalsMade,
    cells: (row) => [playerLink(row), `${row.fieldGoalsMade}/${row.fieldGoalsAttempted}`,
      `${row.extraPointsMade}/${row.extraPointsAttempted}`, row.punts, row.puntYards],
  },
];

let tabsInstance = 0;

// Indice della tab successiva per i tasti di navigazione ARIA tabs.
export function tabIndexForKey(key, current, count) {
  if (!count) return current;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (current + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

// Gruppo di tab accessibile: una sola tab nel percorso di tabulazione,
// frecce/Home/Fine spostano e attivano, pannelli nascosti con hidden.
function tabs(label, items, className = '') {
  tabsInstance += 1;
  const base = `box-score-tabs-${tabsInstance}`;
  const wrap = el('div', `box-tabs ${className}`.trim());
  const list = el('div', 'box-tab-list');
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', label);
  const buttons = [];
  const panels = [];

  function activate(index, focus = false) {
    buttons.forEach((button, i) => {
      const selected = i === index;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      panels[i].hidden = !selected;
    });
    if (focus) buttons[index].focus();
  }

  items.forEach((item, index) => {
    const button = el('button', 'box-tab', item.label);
    button.type = 'button';
    button.id = `${base}-tab-${index}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `${base}-panel-${index}`);
    if (item.ariaLabel) button.setAttribute('aria-label', item.ariaLabel);
    button.addEventListener('click', () => activate(index));
    button.addEventListener('keydown', (event) => {
      const next = tabIndexForKey(event.key, index, items.length);
      if (next === null) return;
      event.preventDefault();
      activate(next, true);
    });
    buttons.push(button);
    list.append(button);

    const panel = el('div', 'box-tab-panel');
    panel.id = `${base}-panel-${index}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    panel.tabIndex = 0;
    panel.append(item.content);
    panels.push(panel);
  });

  wrap.append(list, ...panels);
  activate(0);
  return wrap;
}

function teamPanel(team, rows) {
  const items = GROUPS.map((group) => {
    const groupRows = rows.filter(group.filter).sort(group.sort);
    const content = groupRows.length
      ? table(`${group.title} ${team.name}`, group.headers, groupRows.map(group.cells))
      : el('p', 'muted', `Nessuna statistica di ${group.title.toLowerCase()} per ${team.name} in questa partita.`);
    return {
      label: group.title,
      ariaLabel: `${group.title} ${team.name}`,
      content,
    };
  });
  return tabs(`Statistiche giocatori ${team.name} per reparto`, items, 'box-tabs-inner');
}

export function renderBoxScore(home, away, result) {
  const section = el('section', 'card box-score');
  section.setAttribute('aria-labelledby', 'box-score-title');
  const title = el('h3', null, 'Scheda riassuntiva della partita');
  title.id = 'box-score-title';
  title.tabIndex = -1;
  section.append(title);
  section.append(el('p', 'muted',
    `Risultato finale: ${home.name} ${result.score[0]} – ${result.score[1]} ${away.name}. ` +
    'Le prestazioni individuali sono state aggiunte alle statistiche stagionali nelle schede dei giocatori.'));
  section.append(tabs('Statistiche della partita', [
    {
      label: 'Confronto squadre',
      content: teamRows(home, away, result),
    },
    ...[home, away].map((team, teamIndex) => ({
      label: team.name,
      ariaLabel: `Prestazioni ${team.name}`,
      content: teamPanel(team, result.playerStats?.[teamIndex] ?? []),
    })),
  ], 'box-tabs-outer'));
  return section;
}
