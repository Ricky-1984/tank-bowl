// Esegui: node tests/ui-layout-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [match, league, home, css] = await Promise.all([
  read('../src/ui/pages/match.js'), read('../src/ui/pages/league.js'),
  read('../src/ui/pages/home.js'), read('../assets/css/season.css'),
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
assert.match(league, /renderTabs\('Classifica e calendario'/);
assert.match(league, /label: 'Classifica'/);
assert.match(league, /label: 'Calendario'/);
assert.doesNotMatch(league, /continueButton/);
// Home: card in griglia, due colonne desktop.
assert.match(home, /home-grid/);
assert.match(css, /@media \(min-width: 860px\) \{\s*\.home-grid \{ grid-template-columns: repeat\(2,/);
// Inbox: "Segna tutti come letti" a destra del titolo, non in basso.
assert.match(home, /inbox-header/);
assert.match(home, /button inbox-read-all/);
assert.match(home, /inboxHeader\.append\(readAll\)/);
assert.doesNotMatch(home, /inbox\.append\(readAll\)/);
assert.match(css, /\.inbox-header \{[^}]*justify-content: space-between/);
assert.match(css, /\.inbox-read-all \{[^}]*min-height: 44px/);
console.log('ui-layout-test: PASS');
