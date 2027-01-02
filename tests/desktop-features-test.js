// Test funzioni desktop: tooltip info, ricerca globale in header,
// cronologia carriera. Esegui: node tests/desktop-features-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { searchGlobal, normalizeSearchText } from '../src/engine/global-search.js';
import { buildCareerTimeline, careerSummary, recordCareerEvent } from '../src/engine/career-history.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Ricerca globale: giocatore, squadra, notizia; accenti ignorati.
{
  const state = createCareer({ teamName: 'Riccardo Waves', seed: 'search-1' });
  const player = state.teams[0].roster[0];
  const byPlayer = searchGlobal(state, player.name.split(' ').at(-1));
  assert.ok(byPlayer.some((item) => item.kind === 'giocatore' && item.title === player.name
    && item.href.startsWith('#/giocatore/')), 'giocatore trovato con link scheda');
  const byTeam = searchGlobal(state, 'riccardo');
  assert.ok(byTeam.some((item) => item.kind === 'squadra' && item.href === '#/rosa'), 'squadra utente trovata');
  const cpu = state.teams[1];
  const byCpu = searchGlobal(state, cpu.name);
  assert.ok(byCpu.some((item) => item.kind === 'squadra' && item.href === `#/squadra/${cpu.id}`), 'squadra CPU trovata');
  const byNews = searchGlobal(state, 'stagione 2026');
  assert.ok(byNews.some((item) => item.kind === 'notizia'), 'notizia trovata');
  assert.deepEqual(searchGlobal(state, 'x'), [], 'query troppo corta: nessun risultato');
  assert.equal(normalizeSearchText('Città'), 'citta');
  assert.ok(searchGlobal(state, 'a'.repeat(2)).length <= 8, 'limite risultati');
}

// Cronologia: ricostruzione da archivio/draftInfo/inbox + eventi nuovi.
{
  const state = createCareer({ seed: 'cronologia-1' });
  state.history = [{
    season: 2025, championId: 'user', championName: state.teams[0].name,
    userPosition: 1, userRecord: { wins: 14, losses: 4 },
    final: { homeName: 'Noi', awayName: 'Loro', score: [23, 21] },
    leaders: { total: { passYards: [{ playerId: 'p1', playerName: 'QB Uno', teamId: 'user', value: 4500 }] } },
  }];
  const rookie = state.teams[0].roster[0];
  rookie.draftInfo = { year: 2026, round: 1, overallPick: 5, college: 'State U' };
  state.inbox.unshift({ id: 'sc1', season: 2026, title: 'Scambio con Waves concluso', body: 'Dettagli', read: true });
  recordCareerEvent(state, { id: 'rinnovo-x', kind: 'rinnovo', title: 'Rinnovo firmato: X', body: '1 M€/anno' });
  recordCareerEvent(state, { id: 'rinnovo-x', kind: 'rinnovo', title: 'Duplicato' });
  const timeline = buildCareerTimeline(state);
  assert.ok(timeline.some((e) => e.kind === 'titolo' && /Campione Tank Bowl 2025/.test(e.title)), 'titolo da archivio');
  assert.ok(timeline.some((e) => e.kind === 'draft' && e.title.includes(rookie.name)), 'scelta draft da draftInfo');
  assert.ok(timeline.some((e) => e.kind === 'scambio'), 'scambio da inbox');
  assert.equal(timeline.filter((e) => e.id === 'rinnovo-x').length, 1, 'eventi registrati senza duplicati');
  assert.ok(timeline.some((e) => e.kind === 'record' && /leader di lega/.test(e.title)), 'record leader da archivio');
  assert.ok(timeline[0].season >= timeline.at(-1).season, 'ordine dal più recente');
  const summary = careerSummary(state, timeline);
  assert.equal(summary.titles, 1);
  assert.deepEqual(summary.bestRecord, { wins: 14, losses: 4 });
}

// UI: header con ingranaggio unico subito prima della ricerca, menu
// Cronologia, tooltip info sui quattro controlli, scorciatoia Ctrl+K.
{
  const index = read('gioco.html');
  const headerText = index.indexOf('header-text');
  const palette = index.indexOf('id="settings-toggle"');
  const search = index.indexOf('id="global-search"');
  const actions = index.indexOf('header-actions');
  assert.ok(headerText < palette && palette < search && search < actions,
    'ingranaggio subito prima della ricerca');
  assert.match(index, /id="settings-toggle"[\s\S]*?<\/a>\s*<button id="search-toggle"/,
    'nessun controllo tra ingranaggio e ricerca');
  assert.match(index, /<div class="header-actions">\s*<button id="header-continue"[^>]*>Continua<\/button>/,
    'unico Continua in header dopo la ricerca');
  assert.match(index, /role="combobox"[^>]*aria-controls="global-search-results"/);
  const app = read('src/ui/app.js');
  assert.match(app, /\['cronologia', 'Cronologia'/, 'voce menu Cronologia');
  assert.match(app, /ctrlKey \|\| event\.metaKey/, 'scorciatoia Ctrl/Cmd+K');
  assert.match(index, /placeholder="Cerca giocatore, squadra, notizia…"/, 'placeholder ricerca pulito');
  assert.doesNotMatch(index, /placeholder="[^"]*Ctrl\+K/, 'niente Ctrl+K nel placeholder');
  assert.match(app, /ArrowDown/, 'navigazione frecce ricerca');
  const finances = read('src/ui/pages/finances.js');
  assert.match(finances, /labelWithInfo\('Prezzo biglietto/, 'tooltip biglietti');
  assert.match(finances, /infoTooltip\('Merchandising'/, 'tooltip merch');
  assert.match(read('src/ui/components/renewal-dialog.js'), /infoTooltip\('Estensioni'/, 'tooltip rinnovi');
  assert.match(read('src/ui/pages/market.js'), /infoTooltip\('Protezione scelte'/, 'tooltip protezione');
  // Lega: l'icona tiebreak accanto allo stato playoff è un pulsante
  // tooltip attivo, non un glifo ⓘ con solo title nativo.
  const league = read('src/ui/pages/league.js');
  assert.match(league, /import \{ infoTooltip \} from '\.\.\/components\/info-tooltip\.js'/,
    'Lega usa il componente info tooltip');
  assert.match(league, /cell\.append\(infoTooltip\(/, 'icona tiebreak attiva in Lega');
  assert.doesNotMatch(league, /\$\{label\} ⓘ/, 'niente glifo info inerte in Lega');
  const seasonCss = read('assets/css/season.css');
  assert.match(seasonCss, /\.conference-standings-wrap \{ overflow: visible; \}/,
    'tooltip tiebreak non tagliato dalla tabella Conference');
  // Il motivo tiebreak lungo non deve ereditare nowrap dallo stato
  // playoff: testo a capo in un riquadro contenuto. Le Division sono
  // in due colonne verticali larghe, stato a sinistra: il tooltip si
  // apre verso destra dentro la card.
  assert.match(seasonCss,
    /\.playoff-status \.info-tooltip-text \{[^}]*width: min\(240px, 72vw\); white-space: normal;/,
    'tooltip tiebreak a capo e contenuto');
  assert.match(seasonCss,
    /\.division-card-status \.playoff-status \.info-tooltip-text \{\s*left: 0;/,
    'tooltip Division dentro la card');
  assert.match(seasonCss, /\.divisions-columns \{/,
    'Division in due colonne verticali');
  const css = read('assets/css/style.css');
  assert.match(css, /\.global-search \{ display: none; \}/, 'ricerca nascosta fuori desktop');
  assert.match(css, /@media \(min-width: 860px\) \{[\s\S]*?\.global-search \{/, 'ricerca desktop');
  assert.match(css, /\.info-tooltip:hover \.info-tooltip-text/, 'tooltip hover/focus');
  assert.match(css, /\.info-tooltip-text \{[\s\S]*?white-space: normal; overflow-wrap: break-word;/,
    'tooltip mai nowrap ereditato dal contesto');
  // QA visiva 2026-12-18: in intestazione modale il tooltip si apre
  // sotto l'icona, altrimenti esce dal dialog e viene tagliato.
  assert.match(css, /\.management-dialog-header \.info-tooltip-text \{[\s\S]*?top: calc\(100%/, 'tooltip modale verso il basso');
  assert.match(read('service-worker.js'), /tank-bowl-v151/, 'cache PWA aggiornata');
}

// Cronologia ridisegnata: niente intro testuale né card evento,
// striscia riepilogo, filtri con conteggi, tabella tipo/evento/
// dettaglio con bande stagione e dettaglio inline su mobile.
{
  const page = read('src/ui/pages/career-history.js');
  assert.doesNotMatch(page, /La linea del tempo della tua gestione/,
    'niente paragrafo introduttivo in Cronologia');
  assert.match(page, /career-summary-stat/, 'striscia riepilogo compatta');
  assert.ok(page.includes('`${label} (${count})`'), 'filtri con conteggi');
  assert.match(page, /data-table career-table/, 'tabella unica eventi');
  assert.match(page, /career-season-band/, 'bande per stagione');
  assert.match(page, /career-season-title/, 'badge campione nella banda stagione');
  assert.match(page, /career-event-detail-inline/, 'dettaglio inline per mobile');
  assert.doesNotMatch(page, /career-timeline/, 'niente lista di card evento');
  const css = read('assets/css/style.css');
  assert.match(css, /\.career-summary \{[^}]*grid-template-columns: repeat\(4/,
    'riepilogo su una riga a desktop');
  assert.match(css, /@media \(max-width: 859px\) \{[\s\S]*?\.career-detail-col \{ display: none; \}/,
    'colonna dettaglio nascosta su mobile');
  assert.doesNotMatch(css, /\.career-timeline/, 'CSS vecchia timeline rimosso');
}

console.log('desktop-features-test: PASS');
