// Pagina Albo d'oro: campione, finale e migliori giocatori per
// categoria di ogni stagione. Le stagioni concluse arrivano dallo
// snapshot archiviato; la corrente e calcolata in tempo reale.
import { el } from '../components/team-badge.js';
import { addMobileIndex } from '../components/mobile-index.js';
import { captureTabSelections, clearPreservedTabSelections, renderTabs } from '../components/tabs.js';
import { STAT_CATEGORIES, STAT_SCOPES } from '../../data/statistics.js';
import { championCounts, hallOfFameSeasons } from '../../engine/hall-of-fame.js';
import { computeRecords, standings } from '../../engine/season.js';

function recordText(record) {
  return record ? `${record.wins}-${record.losses}-${record.ties ?? 0}` : '—';
}

function leaderSnapshotList(rows) {
  const list = el('ol', 'leader-list');
  for (const row of rows) {
    const item = el('li');
    const link = el('a', null, row.playerName);
    link.href = `#/giocatore/${row.playerId}`;
    item.append(
      link,
      el('span', 'muted', ` · ${row.teamName} · `),
      el('strong', null, String(row.value)),
    );
    list.append(item);
  }
  return list;
}

function leadersPanel(season, scope) {
  const grid = el('div', 'leader-grid hall-leader-grid');
  const leaders = season.leaders?.[scope] ?? null;
  for (const { label, field } of STAT_CATEGORIES) {
    const card = el('section', 'card leader-card');
    card.append(el('h4', null, label));
    const rows = leaders?.[field] ?? [];
    card.append(rows.length
      ? leaderSnapshotList(rows)
      : el('p', 'muted', leaders
        ? 'Nessuna statistica registrata.'
        : 'Leader non archiviati per questa stagione.'));
    grid.append(card);
  }
  return grid;
}

function seasonDetail(state, season) {
  const wrap = el('div', 'hall-season');
  const hero = el('section', 'card hall-champion');
  hero.setAttribute('aria-labelledby', 'hall-season-title');
  const title = el('h3', null, `Stagione ${season.season}`);
  title.id = 'hall-season-title';
  hero.append(title);
  if (season.championName) {
    hero.append(el('p', 'hall-trophy', '🏆'));
    hero.append(el('p', 'champion-line', `Campione: ${season.championName}`));
    const details = [];
    if (season.championSeed) details.push(`testa di serie n. ${season.championSeed}`);
    if (season.championRecord) details.push(`record finale ${recordText(season.championRecord)}`);
    if (details.length) hero.append(el('p', 'muted', details.join(' · ')));
    if (season.final) {
      const finalLine = el('p', null,
        `Finale: ${season.final.homeName} ${season.final.score[0]}–${season.final.score[1]} ${season.final.awayName}`);
      hero.append(finalLine);
      const fixtureStillSaved = state.season === season.season
        && state.schedule?.some((fixture) => fixture.id === season.final.fixtureId && fixture.played);
      if (fixtureStillSaved) {
        const link = el('a', 'button hall-final-link', 'Box score finale');
        link.href = `#/partita/${season.final.fixtureId}`;
        hero.append(link);
      }
    }
  } else {
    hero.append(el('p', 'champion-line', 'Stagione in corso'));
    hero.append(el('p', 'muted',
      'Il campione sarà iscritto qui dopo la finale. I leader sotto sono provvisori e si aggiornano a ogni partita, playoff inclusi nel totale.'));
  }
  if (season.userPosition || season.userRecord) {
    hero.append(el('p', 'muted',
      `La tua squadra: ${season.userPosition ? `${season.userPosition}° posto in stagione regolare` : 'posizione da definire'}` +
      `${season.userRecord ? ` · record finale ${recordText(season.userRecord)}` : ''}.`));
  }
  wrap.append(hero);

  wrap.append(el('h3', null, 'Migliori'));
  wrap.append(el('p', 'muted',
    'Prime cinque posizioni per categoria. Il totale comprende stagione regolare e playoff.'));
  wrap.append(renderTabs(
    `Leader stagione ${season.season}`,
    STAT_SCOPES.map(({ id, label }) => ({ label, content: leadersPanel(season, id) })),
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
  if (counts.length) {
    const titles = el('section', 'card hall-titles');
    titles.append(el('h3', null, 'Titoli'));
    const list = el('ul', 'result-list');
    for (const row of counts) {
      list.append(el('li', null,
        `${row.teamName}: ${row.titles} ${row.titles === 1 ? 'titolo' : 'titoli'} (${row.seasons.join(', ')})`));
    }
    titles.append(list);
    root.append(titles);
  }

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
