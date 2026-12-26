// Audit layout desktop/mobile: protezioni anti-overflow su tutte le
// pagine e inbox limitata nelle carriere lunghe.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { INBOX_LIMIT, pruneInbox } from '../src/engine/market.js';

const cssFiles = readdirSync(new URL('../assets/css/', import.meta.url))
  .filter((name) => name.endsWith('.css'));
assert.ok(cssFiles.length >= 5, 'fogli di stile presenti');
const css = Object.fromEntries(cssFiles.map((name) => [
  name, readFileSync(new URL(`../assets/css/${name}`, import.meta.url), 'utf8'),
]));
const all = Object.values(css).join('\n');

// Pagina senza scroll orizzontale; tabelle/tab/bracket scorrono
// solo dentro i loro contenitori.
assert.match(css['style.css'], /body \{ overflow-x: clip; \}/);
assert.match(css['style.css'], /\.table-wrap \{[^}]*overflow-x: auto/);
assert.match(css['match.css'], /\.box-tab-list \{[^}]*overflow-x: auto/);
assert.match(css['season.css'], /\.bracket-wrap \{[^}]*overflow-x: auto/);

// Griglie che non possono superare il contenitore su schermi stretti.
assert.match(all, /minmax\(min\(210px, 100%\), 1fr\)/, 'palette');
assert.match(all, /minmax\(min\(220px, 100%\), 1fr\)/, 'controlli');
assert.match(all, /minmax\(min\(84px, 100%\), 1fr\)/, 'loghi');
assert.match(all, /minmax\(min\(76px, 100%\), 1fr\)/, 'loghi mobile');

// Campi, pulsanti e modali contenuti nelle card/pagina.
assert.match(all, /input, select, textarea \{ max-width: 100%; min-width: 0; \}/);
assert.match(all, /\.button, .chip \{[^}]*max-width: 100%/);
assert.match(all, /dialog \{ max-width: calc\(100vw - 2rem\); \}/);
assert.match(all, /\.mobile-hub-card \{[^}]*min-height: 76px/, 'schede hub mobile contenute');

// Testi lunghi (nomi squadra/giocatore, importi) vanno a capo.
for (const selector of [
  '.team-badge', '.market-row-text small', '.leader-list li',
  '.management-metric strong', '.score-quarters th', '.inbox-title-text',
]) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(all, new RegExp(`${escaped}[^{]*\\{[^}]*overflow-wrap: anywhere`),
    `${selector} va a capo`);
}

// Ogni pagina del menu esiste e usa card/tab/modali già protette:
// nessuna larghezza fissa in px fuori da contenitori scorrevoli.
const pages = readdirSync(new URL('../src/ui/pages/', import.meta.url))
  .filter((name) => name.endsWith('.js'));
assert.ok(pages.length >= 12, `pagine presenti: ${pages.length}`);
for (const name of pages) {
  const source = readFileSync(new URL(`../src/ui/pages/${name}`, import.meta.url), 'utf8');
  assert.doesNotMatch(source, /style\.width\s*=\s*['"]\d+px/,
    `${name}: niente larghezze fisse inline`);
}

// Inbox: potatura oltre il limite, prima i letti più vecchi.
const state = {
  inbox: Array.from({ length: INBOX_LIMIT + 40 }, (_, i) => ({
    id: `m${i}`, read: i >= INBOX_LIMIT,
  })),
};
pruneInbox(state);
assert.equal(state.inbox.length, INBOX_LIMIT);
assert.equal(state.inbox[0].id, 'm0', 'messaggi recenti conservati');
assert.ok(state.inbox.every((item) => !item.read),
  'potati prima i già letti più vecchi');

// Checkbox/radio normali (24px), label cliccabile da 44px: la regola
// che allarga i campi nei controlli non deve ingigantire i check.
assert.match(css['style.css'],
  /input\[type="checkbox"\], input\[type="radio"\] \{[^}]*width: 24px; height: 24px; min-height: 24px; padding: 0;/,
  'checkbox/radio 24px');
assert.match(css['style.css'],
  /\.check \{ display: flex; align-items: center; gap: \.6rem; min-height: 44px;/,
  'label check target 44px');
assert.match(css['style.css'],
  /\.controls input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/,
  'campi larghi esclusi checkbox/radio');
assert.doesNotMatch(css['style.css'],
  /\.controls input, \.controls select/,
  'niente width 100% indiscriminata sugli input dei controlli');

// Spacing: card e bottoni mai attaccati tra loro.
assert.match(css['style.css'], /\.card \{[^}]*margin: 0 0 1rem/,
  'card impilate con margine');
for (const grid of ['.home-grid', '.leader-grid', '.management-grid',
  '.stadium-facilities-grid']) {
  const escaped = grid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(all, new RegExp(`${escaped}[^{]*\\{[^}]*gap: 1rem`),
    `${grid} gap 1rem tra card`);
}
assert.match(all, /\.action-row \{[^}]*gap: \.7rem/, 'bottoni azione con gap');
assert.match(all, /\.chip-group \{[^}]*gap: \.5rem/, 'chip con gap');
assert.match(css['style.css'], /\.card > \.button, \.card > \.chip-group \{ margin-top: \.7rem; \}/,
  'bottone in card mai attaccato al contenuto sopra');
assert.match(css['style.css'], /\.button \+ \.button \{ margin-inline-start: \.5rem; \}/,
  'bottoni inline affiancati mai attaccati');

// Rosa mobile: nomi orizzontali, mai lettera per lettera. La colonna
// nome ha larghezza minima e resta sticky; il resto scorre nel wrap.
assert.match(css['style.css'], /\.roster-table \{ min-width: 0; width: 100%; \}/, 'roster scroll interno');
assert.match(css['style.css'], /\.roster-table th:first-child, \.roster-table td:first-child \{[^}]*min-width: 190px; position: sticky;/, 'colonna nome larga e sticky');
assert.match(css['style.css'], /\.player-name \{[^}]*overflow-wrap: normal; word-break: normal;/, 'nome non spezzato ovunque');
assert.doesNotMatch(css['style.css'], /\.player-link[^}]*overflow-wrap: anywhere/, 'player-link senza anywhere');
assert.match(css['style.css'], /\.season-table th:nth-child\(2\)[\s\S]*?min-width: 150px;/, 'altre tabelle nome minimo');

console.log(`layout-audit-test PASS · ${pages.length} pagine, ${cssFiles.length} css, inbox max ${INBOX_LIMIT}`);

// Margine minimo card/pulsanti e focus: gap tab >= .5rem, metriche
// adattive con etichetta sopra il valore (niente parole spezzate),
// bordo focus solo da tastiera (:focus-visible), mai col mouse.
assert.match(css['match.css'], /\.box-tab-list \{[^}]*gap: \.3rem;/, 'gap tab compatto');
assert.match(css['management.css'],
  /\.management-metrics \{[^}]*repeat\(auto-fit, minmax\(min\(140px, 100%\), 1fr\)\)/,
  'metriche adattive al contenitore');
assert.doesNotMatch(css['management.css'], /repeat\(6, minmax\(0, 1fr\)\)/,
  'niente 6 colonne metriche forzate nelle card strette');
assert.match(css['style.css'], /:focus:not\(:focus-visible\) \{ outline: none; \}/,
  'niente bordo focus col mouse');
assert.match(css['style.css'], /:focus-visible \{ outline: 3px solid var\(--focus\)/,
  'focus tastiera visibile');
assert.match(css['style.css'], /#page:focus \{ outline: none; \}/,
  'niente bordo attorno alla pagina Home');


// Rifinitura grafica desktop: pulsanti allineati e Rosa compatta.
assert.match(css['style.css'], /\.button, \.chip \{[^}]*min-height: 44px;[^}]*font-size: \.98rem;/,
  'pulsanti desktop stessa misura leggibile');
assert.match(css['style.css'], /\.header-continue\{min-height:44px;/,
  'unico Continua in header a misura leggibile');
assert.match(css['style.css'], /\.page \.action-row > \.button \{[^}]*flex: 1 1 10rem;[^}]*max-width: 15rem;/,
  'pulsanti azione colonne uguali non enormi');
assert.match(css['style.css'], /\.roster-table \{[^}]*table-layout: fixed;[^}]*font-size: \.94rem;/,
  'tabella Rosa compatta');
assert.match(css['style.css'], /\.roster-table th, \.roster-table td \{[^}]*padding: \.22rem \.5rem;/,
  'righe Rosa basse');
assert.match(css['style.css'], /\.roster-table \.player-link \{[^}]*min-height: 28px;/,
  'link giocatore compatto senza icona');

// Rifinitura grafica: menu visibilmente compatto, tab ancora più
// piccoli per recuperare spazio, coppie Practice/Taglia e
// Promuovi/Taglia sulla stessa riga.
assert.match(css['style.css'], /\.main-nav \{[\s\S]*?flex-direction: column; gap: \.02rem;/,
  'menu desktop voci quasi attaccate');
assert.match(css['style.css'], /\.main-nav a \{ display: flex !important;[^}]*min-height: 34px; padding: \.22rem \.6rem;[^}]*font-size: \.92rem;/,
  'voci menu desktop visibilmente ridotte');
assert.match(css['style.css'], /\.box-tab \{[^}]*min-width: 0;[^}]*min-height: 34px;[^}]*font-size: \.88rem;/,
  'tab desktop piccoli senza larghezza minima forzata');
// style.css si carica per primo: le misure vere stanno nelle sorgenti.
assert.match(css['match.css'], /\.box-tab \{[\s\S]*?min-height: 34px; padding: \.24rem \.65rem;[\s\S]*?font-size: \.88rem;/,
  'tab base ridotti alla sorgente');
assert.match(css['match.css'], /\.box-tabs-inner > \.box-tab-list \.box-tab \{ min-height: 30px;/,
  'sottotab box score ancora più piccoli');
assert.match(css['management.css'], /\.management-tabs > \.box-tab-list \.box-tab,[\s\S]*?min-height: 34px; padding: \.24rem \.65rem; font-size: \.88rem;/,
  'tab gestione ridotti');
assert.match(css['season.css'], /\.league-tabs > \.box-tab-list \.box-tab \{ font-size: \.88rem; padding: \.24rem \.65rem; \}/,
  'tab Lega ridotti');
assert.match(css['market.css'], /\.market-row-actions,\s*\.market-offer \.action-row \{[^}]*flex-wrap: nowrap;/,
  'coppie Practice/Taglia e Promuovi/Taglia una riga sola');
assert.match(css['market.css'], /\.page \.market-row-actions > \.button,[\s\S]*?flex: 1 1 5\.6rem;[\s\S]*?min-width: 5\.6rem;[\s\S]*?white-space: nowrap;/,
  'pulsanti coppia uguali e stretti, etichette non spezzate');
assert.match(css['market.css'], /\.page \.market-row-actions > \.button \+ \.button \{ margin-inline-start: 0; \}/,
  'secondo pulsante coppia senza margine extra');

// Rifinitura grafica: righe classifica visibilmente compatte su
// desktop (link squadra 28px, padding cella ridotto), senza toccare
// il target 44px dei link squadra fuori dalla classifica.
assert.match(css['season.css'],
  /\.standings-wrap \.season-table \{[^}]*table-layout: fixed;[^}]*font-size: \.94rem;/,
  'classifica compatta colonne regolari');
assert.match(css['season.css'],
  /\.standings-wrap \.season-table th,\s*\.standings-wrap \.season-table td \{[^}]*padding: \.28rem \.55rem;/,
  'righe classifica basse');
assert.match(css['season.css'],
  /\.standings-wrap \.team-roster-link \{ min-height: 28px; \}/,
  'link squadra in classifica compatto');
assert.match(css['season.css'],
  /\.team-roster-link \{ display: inline-flex; align-items: center; min-height: 44px;/,
  'link squadra fuori classifica resta 44px');

// Rifinitura partita: niente pulsanti Allenamento o Tattiche in
// nessun stato; a fine gara Pausa rimossa dal DOM e Classifica resta.
const matchPage = readFileSync(new URL('../src/ui/pages/match.js', import.meta.url), 'utf8');
assert.doesNotMatch(matchPage, /trainingLink|#\/allenamento';\n  prepActions/,
  'niente pulsante Allenamento in pagina partita');
assert.doesNotMatch(matchPage, /tacticsLink|Tattiche \(bloccate\)|#\/tattiche/,
  'niente pulsante Tattiche in pagina partita, sempre');
assert.match(matchPage, /pauseButton\.remove\(\);/,
  'a partita finita Pausa rimossa, non solo nascosta');
assert.match(matchPage, /prepActions\.append\(league\);\n        prepInfo\.append\(prepActions\);/,
  'a fine gara Classifica resta nella card Preparazione');
assert.equal((matchPage.match(/el\('a', 'button', 'Classifica'\)/g) ?? []).length, 2,
  'Classifica resta sia senza partita oggi sia a fine gara');
assert.doesNotMatch(matchPage, /completeRow\.append\(complete, league\)/,
  'Classifica non più affiancata a Continua');
assert.match(css['style.css'], /\.button\[hidden\] \{ display: none; \}/,
  'hidden vince su display inline-flex dei pulsanti');

// Rifinitura: un solo Continua giornaliero in header, etichetta secca,
// niente copie in Home/Partita e niente salto al prossimo evento in UI.
{
  const gamePage = readFileSync(new URL('../gioco.html', import.meta.url), 'utf8');
  const appPage = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
  const homePage = readFileSync(new URL('../src/ui/pages/home.js', import.meta.url), 'utf8');
  const continueComponent = readFileSync(new URL('../src/ui/components/continue-button.js', import.meta.url), 'utf8');
  assert.match(gamePage, /<button id="header-continue"[^>]*>Continua<\/button>/,
    'header: pulsante con sola etichetta Continua');
  assert.equal((gamePage.match(/id="header-continue"/g) ?? []).length, 1,
    'un solo Continua in header');
  assert.doesNotMatch(homePage, /continueButton|runContinue/,
    'niente Continua in Home');
  assert.doesNotMatch(matchPage, /continueButton|runContinue|match-complete/,
    'niente Continua in Partita');
  assert.doesNotMatch(continueComponent, /Vai al prossimo evento|jump:\s*true/,
    'niente salto al prossimo evento dall interfaccia');
  assert.match(continueComponent, /continueSeason\(ctx\.state\);/,
    'avanzamento giornaliero');
  assert.match(appPage, /headerContinue\?\.addEventListener\('click'/,
    'click Continua collegato in header');
  assert.match(matchPage, /playButton\.remove\(\);/,
    'a fine gara Gioca partita rimosso, si avanza dall header');
}

// Rifinitura partita: niente check Animazioni punti, animazioni
// sempre visibili (anche da Impostazioni non si spengono).
{
  const settingsPage = readFileSync(new URL('../src/ui/pages/settings.js', import.meta.url), 'utf8');
  const appPage = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(matchPage, /name="animations"/,
    'niente check animazioni in pagina partita');
  assert.doesNotMatch(settingsPage, /name="animations"/,
    'niente check animazioni in Impostazioni');
  assert.match(matchPage, /function celebrate\(scoring, speed\) \{\n    if \(!scoring\) return;/,
    'celebrazione punti sempre attiva');
  assert.equal((appPage.match(/animations: true \}/g) ?? []).length, 2,
    'vecchi salvataggi con animazioni spente tornano attive');
}

// Rifinitura header/pagine: ingranaggio unico subito prima della ricerca;
// Home resta voce di menu, ma niente pulsanti Home dentro le pagine.
{
  const gamePage = readFileSync(new URL('../gioco.html', import.meta.url), 'utf8');
  const appPage = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
  const trainingPage = readFileSync(new URL('../src/ui/pages/training.js', import.meta.url), 'utf8');
  const tacticsPage = readFileSync(new URL('../src/ui/pages/tactics.js', import.meta.url), 'utf8');
  assert.match(gamePage, /id="settings-toggle"[\s\S]*?<\/a>\s*<button id="search-toggle"[\s\S]*?<form id="global-search"/,
    'ingranaggio immediatamente prima della ricerca');
  const stylePage = readFileSync(new URL('../assets/css/style.css', import.meta.url), 'utf8');
  assert.match(stylePage, /\.settings-toggle \{ margin-left: auto; margin-right: -\.875rem; \}/,
    'solo 2px tra ingranaggio e ricerca desktop');
  assert.match(appPage, /\['home', 'Home', '🏠', renderHome\]/,
    'Home resta nel menu');
  assert.doesNotMatch(trainingPage, /el\('a', 'button', 'Home'\)|#\/home/,
    'niente pulsante Home in Allenamento');
  assert.doesNotMatch(tacticsPage, /Vai alla Home|#\/home/,
    'niente pulsante Home in Tattiche');
}
