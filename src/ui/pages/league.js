import { el, teamBadge } from '../components/team-badge.js';
import { fixtureLabel } from '../components/continue-button.js';
import { renderTabs } from '../components/tabs.js';
import { STAGE_LABELS, standings } from '../../engine/season.js';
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
  item.append(el('span', 'muted', fixture.played ? ` · finale${seeds}` : ` · da giocare${seeds}`));
  return item;
}

export function renderLeague(root, ctx) {
  const state = ctx.state;
  root.append(el('h2', null, `Lega — stagione ${state.season}`));
  root.append(el('p', 'muted',
    '18 giornate andata/ritorno. Prime sei ai playoff, bye per le prime due. ' +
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

  const playoffFixtures = state.schedule.filter((fixture) => fixture.stage !== 'regular');
  if (playoffFixtures.length || state.playoffs.seeds.length) {
    const card = el('section', 'card');
    card.append(el('h3', null, 'Playoff'));
    if (state.playoffs.seeds.length) {
      const seedsLine = el('p', null, 'Teste di serie: ');
      state.playoffs.seeds.forEach((teamId, index) => {
        const team = state.teams.find((candidate) => candidate.id === teamId);
        if (index) seedsLine.append(document.createTextNode(' · '));
        seedsLine.append(document.createTextNode(`${index + 1}. `), teamRosterLink(team));
      });
      card.append(seedsLine);
    }
    for (const stage of ['wildcard', 'semifinal', 'final']) {
      const fixtures = playoffFixtures.filter((fixture) => fixture.stage === stage);
      if (!fixtures.length) continue;
      card.append(el('h4', null, STAGE_LABELS[stage]));
      const list = el('ul', 'fixture-list');
      fixtures.forEach((fixture) => list.append(fixtureItem(state, fixture)));
      card.append(list);
    }
    if (state.playoffs.championId) {
      const champion = state.teams.find((team) => team.id === state.playoffs.championId);
      card.append(el('p', 'champion-line', `🏆 Campione: ${champion.city} ${champion.name}`.trim()));
    }
    standingsPanel.append(card);
  }

  const calendar = el('section', 'card');
  calendar.append(el('h3', null, 'Calendario e risultati'));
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
    list.replaceChildren(...state.schedule
      .filter((fixture) => fixture.stage === 'regular' && fixture.round === Number(select.value))
      .map((fixture) => fixtureItem(state, fixture)));
  };
  select.addEventListener('change', renderRound);
  renderRound();
  calendar.append(selectLabel, list);
  calendar.append(el('p', 'muted', 'Tocca un risultato per aprire il box score salvato.'));

  if (state.history.length) {
    const history = el('section', 'card');
    history.append(el('h3', null, 'Albo d’oro'));
    const list = el('ul', 'result-list');
    for (const season of [...state.history].reverse()) {
      list.append(el('li', null,
        `${season.season}: ${season.championName} · tua posizione ${season.userPosition ?? '—'}°`));
    }
    history.append(list);
    standingsPanel.append(history);
  }
  root.append(renderTabs('Classifica e calendario', [
    { label: 'Classifica', content: standingsPanel },
    { label: 'Calendario', content: calendar },
  ], 'league-tabs'));
}
