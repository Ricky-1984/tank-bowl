// Pagina Albo d'oro: campione, finale e migliori giocatori per
// categoria di ogni stagione. Le stagioni concluse arrivano dallo
// snapshot archiviato; la corrente e calcolata in tempo reale.
// Grafica come Statistiche: card e tabelle leader (#/Giocatore/
// Squadra con badge/Val.), niente liste di testo.
import { el, teamBadge } from '../components/team-badge.js';
import { currentLocale } from '../../utils/language.js';
import { addMobileIndex } from '../components/mobile-index.js';
import { captureTabSelections, clearPreservedTabSelections, renderTabs } from '../components/tabs.js';
import { STAT_CATEGORIES, STAT_SCOPES } from '../../data/statistics.js';
import { championCounts, hallOfFameSeasons } from '../../engine/hall-of-fame.js';
import { computeRecords, standings } from '../../engine/season.js';

const numberFormat = new Intl.NumberFormat(currentLocale());

function recordText(record) {
  return record ? `${record.wins}-${record.losses}-${record.ties ?? 0}` : '—';
}

function teamById(state, teamId) {
  return (state.teams ?? []).find((team) => team.id === teamId) ?? null;
}

function teamName(team) {
  return `${team.city ?? ''} ${team.name ?? ''}`.trim();
}

// Squadra con badge/logo e link alla rosa se la squadra esiste
// ancora nello stato; altrimenti il nome salvato nello snapshot.
function teamLink(state, teamId, fallbackName, className = 'team-roster-link leader-team-link') {
  const team = teamId ? teamById(state, teamId) : null;
  if (!team) return el('span', 'hall-team-fallback', fallbackName ?? teamId ?? '—');
  const link = el('a', className);
  link.href = `#/squadra/${encodeURIComponent(team.id)}`;
  link.setAttribute('aria-label', `Vedi la rosa di ${teamName(team)}`);
  link.append(teamBadge(team));
  return link;
}

function tableHead(labels) {
  const head = el('thead');
  const headRow = el('tr');
  for (const [label, className] of labels) {
    const th = el('th', className, label);
    th.scope = 'col';
    if (label === 'Val.') th.setAttribute('aria-label', 'Valore');
    headRow.append(th);
  }
  head.append(headRow);
  return head;
}

// Titoli: una riga per squadra, come una classifica (#, squadra con
// badge, titoli, stagioni). A pari titoli la posizione e condivisa.
function titlesTable(state, counts) {
  const wrap = el('div', 'leader-table-wrap');
  const table = el('table', 'data-table leader-table hall-titles-table');
  table.append(
    el('caption', 'visually-hidden', 'Titoli Tank Bowl per squadra'),
    tableHead([['#', 'numeric'], ['Squadra', null], ['Titoli', 'numeric'], ['Stagioni', null]]),
  );
  const body = el('tbody');
  let rank = 0;
  counts.forEach((row, index) => {
    if (index === 0 || row.titles !== counts[index - 1].titles) rank = index + 1;
    const tr = el('tr', row.teamId === state.userTeamId ? 'user-row' : null);
    tr.append(el('td', 'numeric leader-rank', String(rank)));
    const teamCell = el('th');
    teamCell.scope = 'row';
    teamCell.append(teamLink(state, row.teamId, row.teamName));
    tr.append(teamCell);
    const titlesCell = el('td', 'numeric hall-titles-count');
    titlesCell.append(
      el('strong', null, String(row.titles)),
      el('span', 'hall-titles-trophy', ' 🏆'),
    );
    tr.append(titlesCell);
    const seasonsCell = el('td', 'hall-title-seasons');
    for (const season of row.seasons) {
      seasonsCell.append(el('span', 'hall-season-chip', String(season)));
    }
    tr.append(seasonsCell);
    body.append(tr);
  });
  table.append(body);
  wrap.append(table);
  return wrap;
}

// Leader di categoria dallo snapshot: stessa tabella di Statistiche
// (#/Giocatore/Squadra con badge/Val.), ruolo sotto il nome.
function leaderSnapshotTable(state, rows, categoryLabel) {
  const wrap = el('div', 'leader-table-wrap');
  const table = el('table', 'data-table leader-table hall-leader-table');
  table.append(
    el('caption', 'visually-hidden', `Classifica ${categoryLabel}`),
    tableHead([['#', 'numeric'], ['Giocatore', null], ['Squadra', null], ['Val.', 'numeric']]),
  );
  const body = el('tbody');
  rows.forEach((row, index) => {
    const tr = el('tr', row.teamId === state.userTeamId ? 'user-row' : null);
    tr.append(el('td', 'numeric leader-rank', String(index + 1)));
    const playerCell = el('th');
    playerCell.scope = 'row';
    const playerLink = el('a', 'leader-player-link', row.playerName);
    playerLink.href = `#/giocatore/${row.playerId}`;
    playerCell.append(playerLink);
    const meta = [row.number != null ? `#${row.number}` : null, row.role]
      .filter(Boolean).join(' · ');
    if (meta) playerCell.append(el('span', 'hall-player-meta', meta));
    tr.append(playerCell);
    const teamCell = el('td');
    teamCell.append(teamLink(state, row.teamId, row.teamName));
    tr.append(teamCell);
    tr.append(el('td', 'numeric leader-value', numberFormat.format(row.value)));
    body.append(tr);
  });
  table.append(body);
  wrap.append(table);
  return wrap;
}

function leadersPanel(state, season, scope) {
  const grid = el('div', 'leader-grid hall-leader-grid');
  const leaders = season.leaders?.[scope] ?? null;
  for (const { label, field } of STAT_CATEGORIES) {
    const card = el('section', 'card leader-card');
    card.append(el('h4', null, label));
    const rows = leaders?.[field] ?? [];
    card.append(rows.length
      ? leaderSnapshotTable(state, rows, label)
      : el('p', 'muted hall-empty', leaders
        ? 'Nessuna statistica registrata.'
        : 'Leader non archiviati per questa stagione.'));
    grid.append(card);
  }
  return grid;
}

// Riquadro dato (etichetta sopra, valore sotto) per seed/record.
function statBox(label, value) {
  const box = el('div', 'hall-stat-box');
  box.append(el('span', 'hall-stat-label', label), el('strong', 'hall-stat-value', value));
  return box;
}

// Finale come mini-scoreboard a tabella: Casa | punteggio | Ospite,
// badge per entrambe, vincitore evidenziato.
function finalTable(state, season) {
  const final = season.final;
  const wrap = el('div', 'leader-table-wrap hall-final-wrap');
  const table = el('table', 'data-table hall-final-table');
  table.append(
    el('caption', 'visually-hidden',
      `Finale stagione ${season.season}: ${final.homeName} ${final.score[0]}–${final.score[1]} ${final.awayName}`),
    tableHead([['Casa', null], ['Risultato', 'numeric'], ['Ospite', null]]),
  );
  const body = el('tbody');
  const tr = el('tr');
  const sides = [
    { id: final.homeId, name: final.homeName, score: final.score[0] },
    { id: final.awayId, name: final.awayName, score: final.score[1] },
  ];
  const winnerScore = Math.max(final.score[0], final.score[1]);
  const homeCell = el('th', sides[0].score === winnerScore ? 'hall-final-winner' : null);
  homeCell.scope = 'row';
  homeCell.append(teamLink(state, sides[0].id, sides[0].name, 'team-roster-link hall-team-link'));
  const scoreCell = el('td', 'numeric hall-final-score', `${final.score[0]}–${final.score[1]}`);
  const awayCell = el('td', sides[1].score === winnerScore ? 'hall-final-winner' : null);
  awayCell.append(teamLink(state, sides[1].id, sides[1].name, 'team-roster-link hall-team-link'));
  tr.append(homeCell, scoreCell, awayCell);
  body.append(tr);
  table.append(body);
  wrap.append(table);
  return wrap;
}

// La tua squadra in tabella (squadra/posizione/record), non in frase.
function userTable(state, season) {
  const wrap = el('div', 'leader-table-wrap hall-user-wrap');
  const table = el('table', 'data-table hall-user-table');
  table.append(
    el('caption', 'visually-hidden', `La tua squadra nella stagione ${season.season}`),
    tableHead([['La tua squadra', null], ['Posizione regolare', 'numeric'], ['Record finale', 'numeric']]),
  );
  const body = el('tbody');
  const tr = el('tr', 'user-row');
  const teamCell = el('th');
  teamCell.scope = 'row';
  teamCell.append(teamLink(state, state.userTeamId, null, 'team-roster-link hall-team-link'));
  tr.append(
    teamCell,
    el('td', 'numeric', season.userPosition ? `${season.userPosition}°` : 'da definire'),
    el('td', 'numeric', recordText(season.userRecord)),
  );
  body.append(tr);
  table.append(body);
  wrap.append(table);
  return wrap;
}

function championHero(state, season) {
  const hero = el('section', 'card hall-champion');
  hero.setAttribute('aria-labelledby', 'hall-season-title');
  const head = el('div', 'hall-champion-head');
  const title = el('h3', null, `Stagione ${season.season}`);
  title.id = 'hall-season-title';
  head.append(
    title,
    el('span', `hall-status-chip${season.championName ? ' hall-status-champion' : ''}`,
      season.championName ? '🏆 Campione' : 'In corso'),
  );
  hero.append(head);

  if (season.championName) {
    const main = el('div', 'hall-champion-main');
    const championTeam = season.championId ? teamById(state, season.championId) : null;
    if (championTeam) {
      main.append(teamLink(state, season.championId, season.championName,
        'team-roster-link hall-champion-link'));
    } else {
      main.append(el('p', 'champion-line', season.championName));
    }
    const meta = el('div', 'hall-champion-meta');
    meta.append(
      statBox('Testa di serie', season.championSeed ? `n. ${season.championSeed}` : '—'),
      statBox('Record finale', recordText(season.championRecord)),
    );
    main.append(meta);
    hero.append(main);
    if (season.final) {
      hero.append(el('h4', 'hall-final-title', 'Finale'));
      hero.append(finalTable(state, season));
      const fixtureStillSaved = state.season === season.season
        && state.schedule?.some((fixture) => fixture.id === season.final.fixtureId && fixture.played);
      if (fixtureStillSaved) {
        const link = el('a', 'button hall-final-link', 'Box score finale');
        link.href = `#/partita/${season.final.fixtureId}`;
        hero.append(link);
      }
    }
  } else {
    const main = el('div', 'hall-champion-main hall-in-progress');
    main.append(el('p', 'champion-line', 'Stagione in corso'));
    const meta = el('div', 'hall-champion-meta');
    meta.append(
      statBox('Campione', 'Da assegnare'),
      statBox('Leader sotto', 'Provvisori'),
    );
    main.append(meta);
    hero.append(main);
    hero.append(el('p', 'muted hall-in-progress-note',
      'Il campione sarà iscritto qui dopo la finale. I leader si aggiornano a ogni partita, playoff inclusi nel totale.'));
  }

  if (season.userPosition || season.userRecord) {
    hero.append(userTable(state, season));
  }
  return hero;
}

function seasonDetail(state, season) {
  const wrap = el('div', 'hall-season');
  wrap.append(championHero(state, season));

  wrap.append(el('h3', null, 'Migliori'));
  wrap.append(el('p', 'muted',
    'Prime cinque posizioni per categoria. Il totale comprende stagione regolare e playoff.'));
  wrap.append(renderTabs(
    `Leader stagione ${season.season}`,
    STAT_SCOPES.map(({ id, label }) => ({ label, content: leadersPanel(state, season, id) })),
    'hall-tabs',
    // Chiave stabile tra stagioni: cambiando stagione dal selettore
    // si resta sull'ambito scelto (Totale/Regolare/Playoff).
    { preserveKey: 'hall-leaders' },
  ));
  return wrap;
}

export function renderHallOfFame(root, ctx) {
  const state = ctx.state;
  const seasons = hallOfFameSeasons(state, {
    standingsRows: standings(state),
    computeRecords,
  });
  root.append(el('h2', null, 'Albo d’oro'));
  root.append(el('p', 'muted',
    'Campioni Tank Bowl e migliori giocatori di ogni stagione, categoria per categoria.'));

  const counts = championCounts(seasons);
  const titles = el('section', 'card hall-titles');
  titles.append(el('h3', null, 'Titoli'));
  titles.append(counts.length
    ? titlesTable(state, counts)
    : el('p', 'muted hall-empty',
      'Nessun titolo assegnato: il primo campione entrerà in questa tabella dopo la finale.'));
  root.append(titles);

  const selectorCard = el('section', 'card hall-selector');
  const label = el('label', 'round-select', 'Stagione');
  const select = document.createElement('select');
  select.name = 'hall-season';
  for (const season of seasons) {
    const option = el('option', null,
      `${season.season}${season.championName ? ` · campione ${season.championName}` : ' · in corso'}`);
    option.value = String(season.season);
    select.append(option);
  }
  // In offseason la stagione nuova non è ancora iniziata: apri
  // sull'ultima conclusa, non su un "in corso" con record 0-0.
  const defaultSeason = seasons.find((season) => season.championName) ?? seasons[0];
  select.value = String(defaultSeason?.season ?? state.season);
  label.append(select);
  selectorCard.append(label);
  root.append(selectorCard);

  const detail = el('div', 'hall-detail');
  detail.setAttribute('aria-live', 'polite');
  const renderSelected = () => {
    const season = seasons.find((entry) => entry.season === Number(select.value)) ?? seasons[0];
    captureTabSelections(detail);
    detail.replaceChildren(seasonDetail(state, season));
    clearPreservedTabSelections();
  };
  select.addEventListener('change', renderSelected);
  renderSelected();
  root.append(detail);
  addMobileIndex(root, '.hall-titles > h3, .hall-detail h3');
}
