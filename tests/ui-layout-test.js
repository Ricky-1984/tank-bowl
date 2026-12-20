// Esegui: node tests/ui-layout-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [match, league, home, css, matchCss] = await Promise.all([
  read('../src/ui/pages/match.js'), read('../src/ui/pages/league.js'),
  read('../src/ui/pages/home.js'), read('../assets/css/season.css'),
  read('../assets/css/match.css'),
]);
// Fine partita: niente Continua in pagina, Gioca partita rimosso e
// focus sull'unico Continua in header.
assert.match(match, /match-play-button/);
assert.match(match, /playButton\.remove\(\);/);
assert.match(match, /headerContinue\?\.focus/);
assert.doesNotMatch(match, /continueButton|match-complete/);
// Tabellone: record V-P(-N) in piccolo sotto i nomi squadra.
assert.match(match, /score-record/);
assert.match(match, /computeRecords\(state\)/);
assert.match(match, /vittorie, .* sconfitte.*pareggi.* in stagione/);
// Lega: tab Division/Conference/Calendario/Playoff, niente gioca/continua.
assert.match(league, /renderTabs\('Division, Conference, calendario e playoff'/);
assert.match(league, /label: 'Division'/);
assert.match(league, /label: 'Conference'/);
assert.match(league, /label: 'Calendario'/);
assert.match(league, /label: 'Playoff'/);
assert.doesNotMatch(league, /continueButton|runContinue/);
// Termini inglesizzati: niente conferenza/divisione in Lega e Home.
assert.doesNotMatch(league + home, /conferenz|divisione|divisioni/i);
// Conference inglesizzate East/West, niente Levante/Ponente in Lega/Home.
assert.match(league, /label: 'East'/);
assert.match(league, /label: 'West'/);
assert.doesNotMatch(league + home, /Levante|Ponente/);
// Division rinominate Atlantic/Central/Pacific/Mountain, niente Est/Nord/Sud/Ovest come label.
for (const label of ['Atlantic','Central','Pacific','Mountain']) assert.match(league, new RegExp(`label: '${label}'`));
assert.doesNotMatch(league + home, /label: '(Est|Nord|Sud|Ovest)'|est: 'Est'|nord: 'Nord'|sud: 'Sud'|ovest: 'Ovest'/);
// Division in due colonne verticali: una Conference per colonna,
// quattro Division impilate; tab Conference invariato (griglia 2x16).
assert.match(league, /'divisions-columns'/);
assert.match(css, /\.divisions-columns \{\s*display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
assert.match(css, /\.division-grid \{\s*display: grid; grid-template-columns: minmax\(0, 1fr\);/);
assert.match(css, /\.conference-grid \{\s*display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
// Classifica Conference senza icona ⓘ tiebreak accanto alle squadre
// (occupava spazio in ogni riga); resta sotto la vincitrice Division.
assert.match(league, /statusCell\(row, \{ tiebreakTooltip: false \}\)/,
  'niente tooltip tiebreak in classifica Conference');
assert.doesNotMatch(league, /ⓘ spiega il tiebreak/,
  'nota Conference senza riferimento alla ⓘ rimossa');
assert.match(league, /status\.append\(statusCell\(winner\)\)/,
  'tooltip tiebreak resta per la vincitrice di Division');
assert.doesNotMatch(css, /\.conference-standings-wrap \.playoff-status \.info-tooltip/,
  'niente CSS tooltip tiebreak per la tabella Conference');
// Home: card in griglia, due colonne desktop.
assert.match(home, /home-grid/);
assert.match(css, /@media \(min-width: 860px\) \{\s*\.home-grid \{ grid-template-columns: repeat\(2,/);
// Inbox dedicata fuori dalla Home: niente modale né segna-tutti.
assert.doesNotMatch(home, /inbox-dialog|Segna tutti|Segna come letto/);
assert.match(css, /\.inbox-layout \{/);
assert.match(css, /\.inbox-title-button \{/);
// Partita: in cima solo titolo fixture, niente testo esplicativo x1.
assert.doesNotMatch(match, /La cronaca parte sempre a x1/);
// Partita: preparazione e velocità nella stessa card, pulsanti
// Classifica/Pausa compatti affiancati (target >=44px).
assert.match(match, /match-prep-grid/);
assert.match(match, /prepGrid\.append\(prepInfo, controls\)/);
assert.doesNotMatch(match, /'card controls match-controls'/);
assert.match(match, /match-pause-button" aria-label="Metti in pausa la cronaca"/);
assert.match(match, /'Classifica'\);\s*\n\s*league\.setAttribute\('aria-label', 'Lega'\)/);
assert.match(matchCss, /\.match-actions \.button, \.match-play-row \.button \{\s*min-height: 44px;/);
assert.match(matchCss, /\.match-actions \.button, \.match-play-row \.button \{ flex: 1 1 0; \}/);
assert.match(matchCss, /grid-template-columns: minmax\(0, 1\.25fr\) minmax\(0, \.95fr\)/);
console.log('ui-layout-test: PASS');
