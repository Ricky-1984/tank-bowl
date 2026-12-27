// Scheda riassuntiva di fine partita in tab: confronto squadre e una
// tab per squadra, con sottotab per reparto, così non serve scorrere
// tutte le tabelle. Tab accessibili (pattern ARIA tabs: frecce,
// Home/Fine, attivazione automatica) e tabelle semantiche.
import { el } from './team-badge.js';
import { renderTabs as tabs, tabIndexForKey } from './tabs.js';
import { ensureTeamIdentity } from '../../engine/team-identity.js';
import { helmetSvg, monogramSvg, wordmarkHtml } from './team-kit.js';

// Mini identità in testa al box score: casco, monogramma e wordmark
// delle due squadre. Piccoli e con wrap, tabelle e tab invariati.
// Solo presentazione, chiamate difensive per i vecchi salvataggi.
function boxScoreTeamArt(team, type) {
  try { ensureTeamIdentity(team); } catch { /* identità opzionale */ }
  const safe = (build) => { try { return build() || ''; } catch { return ''; } };
  const wrap = el('span', 'box-score-team-art');
  wrap.style.cssText = 'display:inline-flex;flex-wrap:wrap;align-items:center;gap:.4rem;min-width:0;max-width:100%';
  for (const [svg, size, className] of [
    [safe(() => helmetSvg(team, type)), 36, 'box-score-helmet-art'],
    [safe(() => monogramSvg(team)), 28, 'box-score-monogram-art'],
  ]) {
    if (!svg) continue;
    const box = el('span', className);
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText = `display:inline-flex;flex:0 0 auto;width:${size}px;height:${size}px;max-width:100%;pointer-events:none`;
    box.innerHTML = svg;
    const node = box.querySelector('svg');
    if (node) node.style.cssText = 'width:100%;height:100%;display:block';
    wrap.append(box);
  }
  const wordmark = safe(() => wordmarkHtml(team));
  if (wordmark) {
    const mark = el('span', 'box-score-wordmark');
    mark.style.cssText = 'min-width:0;max-width:100%;overflow-wrap:anywhere;font-weight:900';
    mark.innerHTML = wordmark;
    wrap.append(mark);
  } else {
    wrap.append(el('strong', null, `${team.city ?? ''} ${team.name}`.trim()));
  }
  return wrap;
}

export { tabIndexForKey };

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
    ['Ritorni kickoff (numero/yard)', `${h.kickoffReturns ?? 0}/${h.kickoffReturnYards ?? 0}`, `${a.kickoffReturns ?? 0}/${a.kickoffReturnYards ?? 0}`],
    ['Ritorni punt (numero/yard)', `${h.puntReturns ?? 0}/${h.puntReturnYards ?? 0}`, `${a.puntReturns ?? 0}/${a.puntReturnYards ?? 0}`],
    ['Fair catch su punt', h.puntFairCatches ?? 0, a.puntFairCatches ?? 0],
    ['Onside kick (recuperati/tentati)', `${h.onsideRecoveries ?? 0}/${h.onsideAttempts ?? 0}`, `${a.onsideRecoveries ?? 0}/${a.onsideAttempts ?? 0}`],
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
    title: 'Special team',
    headers: ['Giocatore', 'FG', 'Extra point', 'Punt', 'Yard punt', 'KR', 'PR', 'Fair catch', 'Onside'],
    filter: (row) => row.fieldGoalsAttempted > 0 || row.extraPointsAttempted > 0 || row.punts > 0
      || (row.kickoffReturns ?? 0) > 0 || (row.puntReturns ?? 0) > 0 || (row.puntFairCatches ?? 0) > 0
      || (row.onsideAttempts ?? 0) > 0,
    sort: (a, b) => (b.kickoffReturnYards ?? 0) + (b.puntReturnYards ?? 0)
      - ((a.kickoffReturnYards ?? 0) + (a.puntReturnYards ?? 0))
      || b.fieldGoalsMade - a.fieldGoalsMade,
    cells: (row) => [playerLink(row), `${row.fieldGoalsMade}/${row.fieldGoalsAttempted}`,
      `${row.extraPointsMade}/${row.extraPointsAttempted}`, row.punts, row.puntYards,
      `${row.kickoffReturns ?? 0}/${row.kickoffReturnYards ?? 0}`,
      `${row.puntReturns ?? 0}/${row.puntReturnYards ?? 0}`,
      row.puntFairCatches ?? 0,
      `${row.onsideRecoveries ?? 0}/${row.onsideAttempts ?? 0}`],
  },
];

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
  const identityStrip = el('div', 'box-score-identity');
  identityStrip.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:.4rem 1rem;margin:.2rem 0 .8rem;max-width:100%';
  const vs = el('span', 'compare-vs', 'VS');
  vs.setAttribute('aria-hidden', 'true');
  identityStrip.append(boxScoreTeamArt(home, 'home'), vs, boxScoreTeamArt(away, 'away'));
  section.append(identityStrip);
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
