import { el, teamBadge } from '../components/team-badge.js';
import { fixtureLabel } from '../components/continue-button.js';
import { renderTabs } from '../components/tabs.js';
import { renderPlayoffBracket } from '../components/playoff-bracket.js';
import { standings } from '../../engine/season.js';
import { formatDate } from '../../engine/calendar.js';
import { teamRosterHref } from './roster.js';

function teamRosterLink(team) {
  const link = el('a', 'team-roster-link');
  link.href = teamRosterHref(team.id);
  link.setAttribute('aria-label', `Vedi la rosa di ${team.city} ${team.name}`.replace(/\s+/g, ' ').trim());
  link.append(teamBadge(team));
  return link;
}

export function formatWinPercentage(wins, losses) {
  const games = wins + losses;
  const percentage = games ? wins / games : 0;
  return percentage.toFixed(3).replace(/^0/, '');
}

function table(caption, headers, rows, className = '') {
  const wrap = el('div', `table-wrap ${className}`.trim());
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', caption);
  const node = el('table', 'data-table season-table');
  node.append(el('caption', null, caption));
  const thead = el('thead');
  const headRow = el('tr');
  headers.forEach((header, index) => {
    const label = typeof header === 'string' ? header : header.label;
    const th = el('th', index > 1 ? 'numeric' : null);
    if (typeof header === 'string') th.textContent = label;
    else {
      const abbreviation = el('abbr', null, label);
      abbreviation.title = header.description;
      th.append(abbreviation);
      th.setAttribute('aria-label', header.description);
    }
    th.scope = 'col';
    headRow.append(th);
  });
  thead.append(headRow);
  const tbody = el('tbody');
  for (const row of rows) {
    const tr = el('tr', row.className ?? null);
    row.cells.forEach((cell, index) => {
      const td = el(index === 1 ? 'th' : 'td', index > 1 ? 'numeric' : null);
      if (index === 1) td.scope = 'row';
      if (cell instanceof Node) td.append(cell);
      else td.textContent = String(cell);
      tr.append(td);
    });
    tbody.append(tr);
  }
  node.append(thead, tbody);
  wrap.append(node);
  return wrap;
}

function fixtureItem(state, fixture) {
  const item = el('li', fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId
    ? 'fixture-item user-fixture' : 'fixture-item');
  const label = fixtureLabel(state, fixture);
  if (fixture.played) {
    const link = el('a', null, label);
    link.href = `#/partita/${fixture.id}`;
    link.setAttribute('aria-label', `${label}: apri box score`);
    item.append(link);
  } else {
    item.append(el('span', null, label));
  }
  const seeds = fixture.homeSeed ? ` · n. ${fixture.homeSeed} contro n. ${fixture.awaySeed}` : '';
  const when = fixture.date ? ` · ${formatDate(fixture.date)} ${fixture.time}${fixture.primeTime ? ' · 📺 Prima TV' : ''}` : '';
  item.append(el('span', 'muted', `${when}${fixture.played ? ' · finale' : ' · da giocare'}${seeds}`));
  return item;
}

export function renderLeague(root, ctx) {
  const state = ctx.state;
  root.append(el('h2', null, `Lega — stagione ${state.season}`));
  root.append(el('p', 'muted',
    '18 giornate senza bye: 4 partite la domenica, posticipo lunedì in prima TV, ultima tutta domenica. Prime sei ai playoff, bye per le prime due, finale dopo una settimana di riposo, in campo neutro con incassi e costi divisi a metà. ' +
    'A pari vittorie decidono scontri diretti, differenza punti e punti segnati. ' +
    'Tocca una squadra in classifica per vedere la sua rosa e le schede dei giocatori.'));
  const rows = standings(state).map((row) => ({
    className: [
      row.teamId === state.userTeamId ? 'user-row' : '',
      row.seed ? 'playoff-row' : '',
    ].join(' ').trim() || null,
    cells: [
      row.position,
      teamRosterLink(row.team),
      row.wins,
      row.losses,
      formatWinPercentage(row.wins, row.losses),
      row.pointsFor,
      row.pointsAgainst,
      row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff,
      row.streak > 0 ? `V${row.streak}` : row.streak < 0 ? `P${-row.streak}` : '—',
      row.seed ? `Playoff n. ${row.seed}${row.seed <= 2 ? ' · bye' : ''}` : '—',
    ],
  }));
  const standingsPanel = el('div', 'league-panel');
  standingsPanel.append(table(
    `Classifica stagione ${state.season}`,
    ['#', 'Squadra', 'V', 'P', { label: 'PCT', description: 'Percentuale vittorie' }, 'PF', 'PS', 'Diff.', 'Serie', 'Playoff'],
    rows,
    'standings-wrap',
  ));

  const calendar = el('section', 'card');
  calendar.append(el('h3', null, 'Calendario'));
  const selectLabel = el('label', 'round-select', 'Giornata');
  const select = document.createElement('select');
  select.name = 'round';
  for (let round = 1; round <= 18; round++) {
    const option = el('option', null, `Giornata ${round}${round <= 9 ? ' · andata' : ' · ritorno'}`);
    option.value = String(round);
    select.append(option);
  }
  select.value = String(state.phase === 'regular' ? state.week : 18);
  selectLabel.append(select);
  const list = el('ul', 'fixture-list');
  list.setAttribute('aria-live', 'polite');
  const renderRound = () => {
    const fixtures = state.schedule
      .filter((fixture) => fixture.stage === 'regular' && fixture.round === Number(select.value))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time).localeCompare(String(b.time)));
    const nodes = [];
    let currentDate = null;
    for (const fixture of fixtures) {
      if (fixture.date !== currentDate) {
        currentDate = fixture.date;
        nodes.push(el('li', 'fixture-day-heading',
          `${formatDate(fixture.date)}${fixture.slot === 'monday' ? ' · posticipo in prima TV' : ''}`));
      }
      nodes.push(fixtureItem(state, fixture));
    }
    list.replaceChildren(...nodes);
  };
  select.addEventListener('change', renderRound);
  renderRound();
  calendar.append(selectLabel, list);
  calendar.append(el('p', 'muted', 'Tocca un risultato per aprire il box score salvato.'));

  const hall = el('section', 'card');
  hall.append(el('h3', null, 'Albo d’oro'));
  hall.append(el('p', 'muted', 'Campioni e migliori giocatori per statistica di ogni stagione.'));
  const hallLink = el('a', 'button', 'Apri Albo d’oro');
  hallLink.href = '#/albo';
  hall.append(hallLink);
  standingsPanel.append(hall);
  const playoffsStarted = ['wildcard', 'semifinal', 'final', 'season-end'].includes(state.phase);
  root.append(renderTabs('Classifica, calendario e playoff', [
    { label: 'Classifica', content: standingsPanel },
    { label: 'Calendario', content: calendar },
    {
      label: 'Playoff',
      ariaLabel: playoffsStarted ? 'Playoff in corso: apri il tabellone' : 'Playoff: anteprima teste di serie',
      content: renderPlayoffBracket(state, teamRosterHref),
    },
  ], 'league-tabs', { initialIndex: playoffsStarted ? 2 : 0 }));
}
