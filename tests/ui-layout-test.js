// Esegui: node tests/ui-layout-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [match, league, home, css, matchCss] = await Promise.all([
  read('../src/ui/pages/match.js'), read('../src/ui/pages/league.js'),
  read('../src/ui/pages/home.js'), read('../assets/css/season.css'),
  read('../assets/css/match.css'),
]);
// Fine partita: completa giornata sostituisce Gioca partita in alto.
assert.match(match, /match-play-button/);
assert.match(match, /replaceWith\(completeRow\)/);
assert.match(match, /match-complete-button/);
assert.doesNotMatch(match, /afterSlot\.replaceChildren\(continueButton/);
// Tabellone: record vinte-perse in piccolo sotto i nomi squadra.
assert.match(match, /score-record/);
assert.match(match, /computeRecords\(state\)/);
assert.match(match, /vittorie e .* sconfitte in stagione/);
// Lega: tab Classifica/Calendario, niente pulsante gioca/continua.
assert.match(league, /renderTabs\('Classifica, calendario e playoff'/);
assert.match(league, /label: 'Classifica'/);
assert.match(league, /label: 'Calendario'/);
assert.match(league, /label: 'Playoff'/);
assert.doesNotMatch(league, /continueButton/);
// Home: card in griglia, due colonne desktop.
assert.match(home, /home-grid/);
assert.match(css, /@media \(min-width: 860px\) \{\s*\.home-grid \{ grid-template-columns: repeat\(2,/);
// Inbox semplificata: titolo, sotto Segna tutti + Visualizza; messaggi
// solo nella modale, niente lista lunga nella card Home.
assert.match(home, /action-row inbox-actions/);
assert.match(home, /button inbox-read-all/);
assert.match(home, /inboxActions\.append\(readAll\)/);
assert.match(home, /button inbox-view', 'Visualizza'/);
assert.match(home, /inboxActions\.append\(viewButton\)/);
assert.doesNotMatch(home, /inbox-header/);
assert.doesNotMatch(home, /state\.inbox\.slice\(0, 12\)/);
assert.match(home, /dialog', 'inbox-dialog'/);
assert.match(home, /dialog\.showModal\(\)/);
assert.match(home, /aria-haspopup', 'dialog'/);
assert.match(home, /event\.key === 'Escape'/);
assert.match(home, /viewButton\.focus\(\)/);
assert.match(css, /\.inbox-read-all, \.inbox-view \{ min-height: 44px; \}/);
assert.match(css, /\.inbox-dialog-body \{ overflow-y: auto;/);
// Partita: in cima solo titolo fixture, niente testo esplicativo x1.
assert.doesNotMatch(match, /La cronaca parte sempre a x1/);
// Partita: preparazione e velocità nella stessa card, pulsanti
// Continua/Classifica/Pausa compatti affiancati (target >=44px).
assert.match(match, /match-prep-grid/);
assert.match(match, /prepGrid\.append\(prepInfo, controls\)/);
assert.doesNotMatch(match, /'card controls match-controls'/);
assert.match(match, /match-pause-button" aria-label="Metti in pausa la cronaca"/);
assert.match(match, /'Classifica'\);\s*\n\s*league\.setAttribute\('aria-label', 'Classifica e calendario'\)/);
assert.match(matchCss, /\.match-actions \.button, \.match-play-row \.button \{\s*min-height: 44px;/);
assert.match(matchCss, /\.match-actions \.button, \.match-play-row \.button \{ flex: 1 1 0; \}/);
assert.match(matchCss, /grid-template-columns: minmax\(0, 1\.25fr\) minmax\(0, \.95fr\)/);
console.log('ui-layout-test: PASS');
