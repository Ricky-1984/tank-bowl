import { el, teamBadge } from '../components/team-badge.js';
import { fixtureLabel } from '../components/continue-button.js';
import { renderTabs } from '../components/tabs.js';
import { renderPlayoffBracket } from '../components/playoff-bracket.js';
import { infoTooltip } from '../components/info-tooltip.js';
import { standings } from '../../engine/season.js';
import { formatDate } from '../../engine/calendar.js';
import { teamRosterHref } from './roster.js';

// Lega a 32: due Conference da 16, quattro Division da quattro per
// Conference e sette qualificate playoff per Conference. La UI usa
// solo standings(state) e i campi conference/division delle squadre:
// eventuali export di raggruppamento del motore non sono un requisito.
export const LEAGUE_CONFERENCES = [
  { id: 'levante', label: 'East' },
  { id: 'ponente', label: 'West' },
];
export const LEAGUE_DIVISIONS = [
  { id: 'est', label: 'Atlantic' },
  { id: 'nord', label: 'Central' },
  { id: 'sud', label: 'Pacific' },
  { id: 'ovest', label: 'Mountain' },
];

const conferenceLabel = (id) =>
  LEAGUE_CONFERENCES.find((conference) => conference.id === id)?.label ?? id ?? '—';
const divisionLabel = (id) =>
  LEAGUE_DIVISIONS.find((division) => division.id === id)?.label ?? id ?? '—';

function teamRosterLink(team, row = null) {
  const link = el('a', 'team-roster-link');
  link.href = teamRosterHref(team.id);
  link.setAttribute('aria-label', `Vedi la rosa di ${team.city ?? ''} ${team.name ?? ''}`.replace(/\s+/g, ' ').trim());
  link.append(teamBadge(team));
  const marker = row?.clinchMarker ?? '';
  if (marker) {
    const meanings = [
      row.clinchedPlayoff ? 'playoff matematici' : '',
      row.clinchedDivision ? 'titolo di Division matematico' : '',
    ].filter(Boolean).join(', ');
    const span = el('span', 'clinch-marker', marker);
    span.title = meanings;
    span.setAttribute('aria-label', meanings);
    link.append(span);
  }
  return link;
}

export function formatWinPercentage(wins, losses, ties = 0) {
  const games = wins + losses + ties;
  const percentage = games ? (wins + ties / 2) / games : 0;
  return percentage.toFixed(3).replace(/^0/, '');
}

function formatPct(row) {
  if (Number.isFinite(row.pct)) {
    const value = row.pct > 1 ? row.pct / 100 : row.pct;
    return Math.max(0, Math.min(1, value)).toFixed(3).replace(/^0/, '');
  }
  return formatWinPercentage(row.wins ?? 0, row.losses ?? 0, row.ties ?? 0);
}

function recordLabel(row) {
  return `${row.wins ?? 0}-${row.losses ?? 0}-${row.ties ?? 0}`;
}

function streakLabel(row) {
  if (typeof row.streak === 'string' && row.streak.trim()) return row.streak.trim();
  if (row.streak > 0) return `V${row.streak}`;
  if (row.streak < 0) return `P${-row.streak}`;
  if (row.streakType && row.streakLength) return `${row.streakType}${row.streakLength}`;
  return '—';
}

function statusLabel(row) {
  const status = String(row.playoffStatus ?? '').toLowerCase();
  if (status.includes('bye')) return `Bye n. ${row.seed ?? 1}`;
  if (status.includes('elimin') || status === 'out' || status.includes('fuori')) {
    return row.seed ? `Fuori · n. ${row.seed}` : 'Fuori';
  }
  if (row.seed === 1) return 'Bye n. 1';
  if (row.seed && row.divisionRank === 1) return `Division n. ${row.seed}`;
  if (row.seed) return `Wild Card n. ${row.seed}`;
  if (status.includes('division')) return 'Division';
  if (status.includes('wild')) return 'Wild Card';
  if (status.includes('playoff') || status.includes('clinched') || status === 'in') return 'Playoff';
  return '—';
}

function statusCell(row, { tiebreakTooltip = true } = {}) {
  const label = statusLabel(row);
  const cell = el('span', 'playoff-status', label);
  if (tiebreakTooltip && row.tiebreakReason) {
    // Icona info attiva (hover, focus e click), non solo glifo con
    // title nativo: il motivo del tiebreak deve aprirsi davvero.
    const teamName = `${row.team?.city ?? ''} ${row.team?.name ?? ''}`.replace(/\s+/g, ' ').trim();
    cell.append(infoTooltip(
      teamName ? `Tiebreak ${teamName}` : 'Tiebreak',
      `Tiebreak: ${row.tiebreakReason}`,
    ));
  }
  return cell;
}

// Normalizza difensivamente la riga di standings(): il contratto
// prevede ties/pct/rank/seed/stato/tiebreak, ma la pagina resta
// leggibile anche mentre il motore viene integrato o con vecchi save.
function leagueRows(state) {
  const teamsById = new Map((state.teams ?? []).map((team) => [team.id, team]));
  const rows = standings(state).map((row, index) => {
    const team = row.team ?? teamsById.get(row.teamId) ?? {};
    return {
      ...row,
      team,
      teamId: row.teamId ?? team.id,
      conference: row.conference ?? team.conference ?? null,
      division: row.division ?? team.division ?? null,
      ties: row.ties ?? row.draws ?? team.ties ?? 0,
      wins: row.wins ?? 0,
      losses: row.losses ?? 0,
      pointsFor: row.pointsFor ?? 0,
      pointsAgainst: row.pointsAgainst ?? 0,
      pointDiff: row.pointDiff ?? ((row.pointsFor ?? 0) - (row.pointsAgainst ?? 0)),
      _standingsIndex: index,
    };
  });

  const assignMissingRanks = (key, rankKey) => {
    const counters = new Map();
    for (const row of rows) {
      const group = key(row);
      const next = (counters.get(group) ?? 0) + 1;
      counters.set(group, next);
      if (!Number.isFinite(row[rankKey])) row[rankKey] = next;
    }
  };
  assignMissingRanks((row) => `${row.conference}:${row.division}`, 'divisionRank');
  assignMissingRanks((row) => row.conference, 'conferenceRank');

  for (const row of rows) {
    if (!(row.seed >= 1 && row.seed <= 7) && row.conferenceRank <= 7) {
      row.seed = row.conferenceRank;
    }
    if (row.seed > 7) row.seed = null;
  }
  return rows;
}

function divisionRows(rows, conference, division) {
  return rows
    .filter((row) => row.conference === conference && row.division === division)
    .sort((a, b) => a.divisionRank - b.divisionRank
      || (a.seed ?? 99) - (b.seed ?? 99)
      || a._standingsIndex - b._standingsIndex);
}

function conferenceRows(rows, conference) {
  return rows
    .filter((row) => row.conference === conference)
    .sort((a, b) => a.conferenceRank - b.conferenceRank
      || (a.seed ?? 99) - (b.seed ?? 99)
      || a._standingsIndex - b._standingsIndex);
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
    if (row.title) tr.title = row.title;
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

function rowClass(state, row, extra = '') {
  return [
    row.teamId === state.userTeamId ? 'user-row' : '',
    row.seed ? 'playoff-row' : '',
    row.divisionRank === 1 ? 'division-winner-row' : '',
    row.conferenceRank === 7 ? 'playoff-cutline-row' : '',
    extra,
  ].join(' ').trim() || null;
}

function divisionsPanel(state, rows) {
  const panel = el('div', 'league-panel divisions-panel');
  panel.append(el('p', 'muted league-panel-note',
    'Otto Division da quattro: la prima è testa di serie 1–4 della sua Conference. Record V-P-N, pareggi compresi nella PCT. * playoff matematici · x titolo di Division matematico.'));
  // Due colonne verticali: una Conference per colonna, le sue
  // quattro Division impilate dall'alto in basso.
  const columns = el('div', 'divisions-columns');
  for (const conference of LEAGUE_CONFERENCES) {
    const section = el('section', 'league-conference-block');
    section.setAttribute('aria-label', `Division ${conference.label}`);
    section.append(el('h3', null, `Conference ${conference.label}`));
    const grid = el('div', 'division-grid');
    for (const division of LEAGUE_DIVISIONS) {
      const group = divisionRows(rows, conference.id, division.id);
      const card = el('article', 'card division-card');
      const caption = `${conference.label} ${division.label}`;
      card.append(table(
        caption,
        ['#', 'Squadra', { label: 'V-P-N', description: 'Vittorie, sconfitte e pareggi' },
          { label: 'PCT', description: 'Percentuale vittorie, pareggio vale mezza vittoria' }],
        group.map((row) => ({
          className: rowClass(state, row),
          cells: [
            row.divisionRank,
            teamRosterLink(row.team, row),
            recordLabel(row),
            formatPct(row),
          ],
        })),
        'standings-wrap division-standings-wrap',
      ));
      const winner = group[0];
      if (winner) {
        const status = el('p', 'division-card-status');
        status.append(statusCell(winner));
        card.append(status);
      }
      grid.append(card);
    }
    section.append(grid);
    columns.append(section);
  }
  panel.append(columns);
  return panel;
}

function conferencesPanel(state, rows) {
  const panel = el('div', 'league-panel conferences-panel');
  panel.append(el('p', 'muted league-panel-note',
    'Sette qualificate per Conference: bye alla n. 1, Wild Card 2–7, 3–6 e 4–5. La linea sotto la 7ª è il confine playoff. * playoff matematici · x titolo di Division matematico.'));
  const grid = el('div', 'conference-grid');
  for (const conference of LEAGUE_CONFERENCES) {
    const group = conferenceRows(rows, conference.id);
    const card = el('article', 'card conference-card');
    card.append(table(
      `Conference ${conference.label}`,
      ['#', 'Squadra', 'Div.',
        { label: 'V-P-N', description: 'Vittorie, sconfitte e pareggi' },
        { label: 'PCT', description: 'Percentuale vittorie, pareggio vale mezza vittoria' },
        'Diff.', 'Serie', 'Stato'],
      group.map((row) => ({
        className: rowClass(state, row),
        cells: [
          row.conferenceRank,
          teamRosterLink(row.team, row),
          divisionLabel(row.division),
          recordLabel(row),
          formatPct(row),
          row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff,
          streakLabel(row),
          // Niente icona ⓘ tiebreak in classifica Conference:
          // occupava spazio in ogni riga senza servire.
          statusCell(row, { tiebreakTooltip: false }),
        ],
      })),
      'standings-wrap conference-standings-wrap',
    ));
    grid.append(card);
  }
  panel.append(grid);
  return panel;
}

function fixtureContext(state, fixture) {
  const home = state.teams.find((team) => team.id === fixture.homeId);
  const away = state.teams.find((team) => team.id === fixture.awayId);
  if (!home || !away) return '';
  if (home.conference && home.conference === away.conference && home.division === away.division) {
    return `${conferenceLabel(home.conference)} ${divisionLabel(home.division)}`;
  }
  if (home.conference && away.conference) {
    return home.conference === away.conference
      ? `Conference ${conferenceLabel(home.conference)}`
      : `${conferenceLabel(home.conference)}–${conferenceLabel(away.conference)}`;
  }
  return '';
}

function fixtureTeamCell(state, fixture, side) {
  const teamId = side === 'home' ? fixture.homeId : fixture.awayId;
  const team = state.teams.find((candidate) => candidate.id === teamId);
  const cell = el('td', `league-calendar-team league-calendar-${side}`);
  if (!team) {
    cell.textContent = teamId ?? '—';
    return cell;
  }
  const link = teamRosterLink(team);
  const played = Boolean(fixture.played && Array.isArray(fixture.score));
  const winnerId = fixture.winnerId
    ?? (played && fixture.score[0] !== fixture.score[1]
      ? (fixture.score[0] > fixture.score[1] ? fixture.homeId : fixture.awayId)
      : null);
  if (winnerId === teamId) link.classList.add('fixture-winner');
  else if (winnerId) link.classList.add('fixture-loser');
  cell.append(link);
  return cell;
}

function fixtureResultCell(state, fixture) {
  const cell = el('td', 'league-calendar-result');
  if (!fixture.played) {
    cell.append(el('span', 'league-calendar-vs', 'vs'));
    return cell;
  }
  const score = Array.isArray(fixture.score)
    ? `${fixture.score[0]}–${fixture.score[1]}`
    : 'finale';
  const link = el('a', 'league-calendar-score', score);
  link.href = `#/partita/${fixture.id}`;
  link.setAttribute('aria-label', `${fixtureLabel(state, fixture)}: apri box score`);
  cell.append(link);
  return cell;
}

function fixtureContextLabel(state, fixture) {
  const parts = [];
  const context = fixtureContext(state, fixture);
  if (context) parts.push(context);
  if (fixture.primeTime) parts.push('📺 Prima TV');
  const tie = fixture.played && Array.isArray(fixture.score)
    && fixture.score[0] === fixture.score[1];
  parts.push(tie ? 'pareggio' : fixture.played ? 'finale' : 'da giocare');
  if (fixture.homeSeed) parts.push(`n. ${fixture.homeSeed} contro n. ${fixture.awaySeed}`);
  return parts.join(' · ');
}

function fixtureRow(state, fixture) {
  const isUser = fixture.homeId === state.userTeamId
    || fixture.awayId === state.userTeamId;
  const tie = fixture.played && Array.isArray(fixture.score)
    && fixture.score[0] === fixture.score[1];
  const classes = [
    isUser ? 'user-row user-fixture' : '',
    tie ? 'fixture-tie' : '',
    fixture.played ? 'fixture-played' : 'fixture-upcoming',
  ].join(' ').trim();
  const row = el('tr', classes || null);
  const time = el('td', 'league-calendar-time', fixture.time ?? '—');
  const context = el('td', 'league-calendar-context', fixtureContextLabel(state, fixture));
  row.append(
    time,
    fixtureTeamCell(state, fixture, 'home'),
    fixtureResultCell(state, fixture),
    fixtureTeamCell(state, fixture, 'away'),
    context,
  );
  return row;
}

// Una tabella per giornata, come le classifiche Division/Conference:
// stessa cornice .table-wrap/.data-table.season-table, badge squadra
// linkati alla rosa, punteggio linkato al box score.
function calendarDayTable(state, date, fixtures, week) {
  const monday = fixtures.some((fixture) => fixture.slot === 'monday');
  const caption = date
    ? `${formatDate(date)}${monday ? ' · posticipo in prima TV' : ''}`
    : `Settimana ${week}`;
  const wrap = el('div', 'table-wrap league-calendar-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', caption);
  const node = el('table', 'data-table season-table league-calendar-table');
  node.append(el('caption', null, caption));
  const thead = el('thead');
  const headRow = el('tr');
  for (const [label, className] of [
    ['Ora', 'league-calendar-time'],
    ['Casa', 'league-calendar-team league-calendar-home'],
    ['Risultato', 'league-calendar-result'],
    ['Ospite', 'league-calendar-team league-calendar-away'],
    ['Contesto', 'league-calendar-context'],
  ]) {
    const th = el('th', className, label);
    th.scope = 'col';
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = el('tbody');
  for (const fixture of fixtures) tbody.append(fixtureRow(state, fixture));
  node.append(thead, tbody);
  wrap.append(node);
  return wrap;
}

function calendarPanel(state) {
  const calendar = el('section', 'card league-calendar-card');
  calendar.append(el('h3', null, 'Calendario stagione regolare'));
  const user = state.teams.find((team) => team.id === state.userTeamId);
  const userDivision = user?.conference && user?.division
    ? `${conferenceLabel(user.conference)} ${divisionLabel(user.division)}`
    : 'la tua Division';

  const controls = el('div', 'league-calendar-controls');
  const weekLabel = el('label', 'round-select', 'Settimana');
  const weekSelect = document.createElement('select');
  weekSelect.name = 'week';
  for (let week = 1; week <= 18; week++) {
    const option = el('option', null, `Settimana ${week}${week === 18 ? ' · sole Division' : ''}`);
    option.value = String(week);
    weekSelect.append(option);
  }
  weekSelect.value = String(state.phase === 'regular'
    ? Math.max(1, Math.min(18, state.week ?? 1))
    : 18);
  weekLabel.append(weekSelect);

  const scopeLabel = el('label', 'round-select', 'Mostra');
  const scopeSelect = document.createElement('select');
  scopeSelect.name = 'calendar-scope';
  for (const [value, label] of [
    ['all', 'Tutte le partite'],
    ['user-division-teams', `Squadre ${userDivision}`],
    ['division-games', `Solo sfide ${userDivision}`],
    ['user-team', 'Solo la mia squadra'],
  ]) {
    const option = el('option', null, label);
    option.value = value;
    scopeSelect.append(option);
  }
  scopeLabel.append(scopeSelect);
  controls.append(weekLabel, scopeLabel);
  calendar.append(controls);

  const summary = el('p', 'muted league-calendar-summary');
  summary.setAttribute('aria-live', 'polite');
  const days = el('div', 'league-calendar-days');
  days.setAttribute('aria-live', 'polite');

  const inUserDivision = (teamId) => {
    const team = state.teams.find((candidate) => candidate.id === teamId);
    return Boolean(user && team
      && team.conference === user.conference
      && team.division === user.division);
  };
  const matchesScope = (fixture) => {
    if (scopeSelect.value === 'user-team') {
      return fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId;
    }
    if (scopeSelect.value === 'user-division-teams') {
      return inUserDivision(fixture.homeId) || inUserDivision(fixture.awayId);
    }
    if (scopeSelect.value === 'division-games') {
      return inUserDivision(fixture.homeId) && inUserDivision(fixture.awayId);
    }
    return true;
  };

  const renderWeek = () => {
    const week = Number(weekSelect.value);
    const fixtures = (state.schedule ?? [])
      .filter((fixture) => fixture.stage === 'regular'
        && (fixture.round ?? fixture.week) === week
        && matchesScope(fixture))
      .sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? ''))
        || String(a.time ?? '').localeCompare(String(b.time ?? ''))
        || String(a.id).localeCompare(String(b.id)));
    const nodes = [];
    const byDate = new Map();
    for (const fixture of fixtures) {
      const date = fixture.date ?? '';
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date).push(fixture);
    }
    for (const [date, dayFixtures] of byDate) {
      nodes.push(calendarDayTable(state, date || null, dayFixtures, week));
    }
    if (!fixtures.length) {
      nodes.push(el('p', 'fixture-empty league-calendar-empty',
        scopeSelect.value === 'user-team'
          ? `Settimana di bye per la tua squadra: nessuna partita in settimana ${week}.`
          : `Nessuna partita con questo filtro in settimana ${week}.`));
    }
    days.replaceChildren(...nodes);
    summary.textContent = `${fixtures.length} ${fixtures.length === 1 ? 'partita' : 'partite'} · settimana ${week}. Tocca un risultato per il box score.`;
  };
  weekSelect.addEventListener('change', renderWeek);
  scopeSelect.addEventListener('change', renderWeek);
  renderWeek();
  calendar.append(summary, days);
  return calendar;
}

export function renderLeague(root, ctx) {
  const state = ctx.state;
  const rows = leagueRows(state);
  root.append(el('h2', null, `Lega — stagione ${state.season}`));
  const intro = el('p', 'muted league-intro',
    '32 squadre: East e West, quattro Division ciascuna. 18 settimane con bye; ai playoff vanno 14 squadre, ' +
    'sette per Conference, con bye alla n. 1 e reseeding ai Divisional. Tank Bowl in campo neutro. ' +
    'Tocca una squadra per rosa e schede. ');
  const hallLink = el('a', null, 'Albo d’oro');
  hallLink.href = '#/albo';
  intro.append(hallLink, document.createTextNode('.'));
  root.append(intro);

  const playoffsStarted = ['wildcard', 'divisional', 'conference', 'final', 'season-end']
    .includes(state.phase);
  root.append(renderTabs('Division, Conference, calendario e playoff', [
    { label: 'Division', content: divisionsPanel(state, rows) },
    { label: 'Conference', content: conferencesPanel(state, rows) },
    { label: 'Calendario', content: calendarPanel(state) },
    {
      label: 'Playoff',
      ariaLabel: playoffsStarted ? 'Playoff in corso: apri il tabellone' : 'Playoff: anteprima teste di serie',
      content: renderPlayoffBracket(state, teamRosterHref),
    },
  ], 'league-tabs', { initialIndex: playoffsStarted ? 3 : 0 }));
}
