// Mobile ≤859px: shell, tabelle in 360px, flussi densi, landing.
// Desktop intatto: le regole vivono in mobile.css (caricato per
// ultimo) e gli elementi mobile sono nascosti fuori dal breakpoint.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('assets/css/mobile.css');
const game = read('gioco.html');
const app = read('src/ui/app.js');
const sw = read('service-worker.js');
const landing = read('index.html');
const landingCss = read('assets/css/landing.css');

// Caricamento e cache
assert.ok(game.indexOf('assets/css/mobile.css') > game.indexOf('assets/css/stadium.css'),
  'mobile.css caricato per ultimo, vince sulla cascata desktop');
assert.match(game, /id="search-toggle"/, 'icona ricerca mobile in header');
assert.match(sw, /tank-bowl-v121/, 'cache aggiornata');
assert.match(sw, /assets\/css\/mobile\.css/, 'mobile.css in precache');
assert.match(sw, /mobile-index\.js/, 'mobile-index in precache');

// Breakpoint unico e desktop intatto
assert.match(css, /@media \(max-width: 859px\)/, 'breakpoint mobile unico 859px');
assert.match(css, /\.search-toggle, \.roster-mobile-controls, \.inbox-back,\s*\.trade-step-nav, \.mobile-index \{ display: none; \}/,
  'elementi mobile nascosti su desktop');

// Fase 1 shell
assert.match(app, /MOBILE_MAIN = \['home', 'inbox', 'rosa', 'partita'\]/,
  'Inbox nella barra inferiore, Lega in Altro');
assert.match(css, /\.main-nav a\[data-page="inbox"\] \{ display: flex; \}/);
assert.match(css, /\.main-nav a\[data-page="lega"\] \{ display: none; \}/);
assert.match(css, /body\.search-open \.global-search/, 'ricerca mobile a tutto schermo');
assert.match(app, /setMobileSearch/, 'toggle ricerca mobile');
assert.match(css, /\.box-tab[^{]*\{[^}]*min-height: 44px/, 'tab touch 44px');
// Regressione verifica 2026-12-20: le tab management restavano a
// 34px e su due righe per specificità di management.css.
assert.match(css,
  /\.management-tabs > \.box-tab-list \.box-tab,\s*\.management-subtabs > \.box-tab-list \.box-tab \{[^}]*min-height: 44px/,
  'tab management touch 44px (specificità ribattuta)');
assert.match(css,
  /\.management-tabs > \.box-tab-list,\s*\.management-subtabs > \.box-tab-list \{[^}]*flex-wrap: nowrap/,
  'tab management in una riga scorrevole');
assert.match(css, /\.score-main \.team-badge \{[^}]*overflow-wrap: normal/,
  'nomi squadra nel tabellone mai spezzati a metà parola');
assert.match(css, /\.more-menu \{[^}]*grid-template-columns: repeat\(2/, 'Altro a griglia 2 colonne');
assert.match(app, /closeMoreMenu/, 'Altro si chiude fuori/Esc');

// Fase 2 tabelle
assert.match(css, /\.roster-table th:nth-child\(n\+7\)/, 'Rosa: potenziale e salario visibili, colonne secondarie nascoste');
assert.match(read('src/ui/pages/roster.js'), /roster-mobile-controls/, 'Rosa: ricerca e ordinamento mobile');
assert.match(css, /\.conference-standings-wrap \.season-table th:nth-child\(3\)/,
  'Lega Conference: colonne secondarie nascoste');
assert.match(css, /\.playoff-bracket \{[^}]*grid-template-columns: minmax\(0, 1fr\) !important/,
  'bracket impilato');
assert.match(css, /\.contracts-table \{ min-width: 0/, 'Contratti in 360px');
assert.match(css, /\.box-score-table \{ min-width: 0/, 'box score compatto');
assert.match(css, /\.training-plan-table thead \{ display: none; \}/,
  'piano allenamento a giorni impilati');
assert.doesNotMatch(css, /min-width: (5[2-9]\d|[6-9]\d\d|\d{4,})px/,
  'nessuna tabella mobile sopra i 520px di min-width');

// Fase 3 flussi
assert.match(css, /\.inbox-layout\.inbox-open \.inbox-list-card \{ display: none; \}/,
  'Inbox messaggio a tutto schermo');
assert.match(read('src/ui/pages/inbox.js'), /inbox-back/, 'Inbox con Indietro');
assert.doesNotMatch(read('src/ui/pages/inbox.js'), /elenco a sinistra/,
  'niente testo desktop in Inbox');
assert.match(read('src/ui/pages/market.js'), /trade-step-nav/, 'Proponi a passi');
assert.match(css, /\.trade-builder\[data-step="2"\]/, 'passi Proponi in CSS');
assert.match(css, /\.trade-sticky-bar \{[^}]*bottom: calc\(4\.3rem/,
  'barra bilancio sopra la nav');
assert.match(read('src/ui/pages/statistics.js'), /addMobileIndex/, 'indice Statistiche');
assert.match(read('src/ui/pages/hall-of-fame.js'), /addMobileIndex/, 'indice Albo');
assert.match(css, /\.score-main \{[^}]*display: grid/, 'tabellone Partita allineato');
assert.match(read('src/ui/components/stadium-3d.js'), /pizzica o rotella/,
  'hint stadio touch');

// Fase 4 landing, testi, safe-area
assert.match(landing, /Desktop e mobile/, 'landing dichiara desktop e mobile');
assert.doesNotMatch(landing, /Ottimizzato per desktop/, 'niente badge solo desktop');
assert.match(landingCss, /@media \(max-width: 859px\)/, 'landing mobile');
assert.match(css, /env\(safe-area-inset-bottom\)/, 'safe-area su barra e modali');
assert.match(css, /max-height: 500px/, 'landscape telefono gestito');

// Audit 2026-12-24: target touch pieni, card download landing.
assert.match(css, /\.contracts-action \.renewal-control \.button,[\s\S]*?min-height: 44px/, 'Rinnova touch 44px');
assert.match(css, /\.playoff-status \.info-tooltip-button \{[\s\S]*?min-height: 44px/, 'tooltip playoff touch 44px');
assert.match(css, /input\[type="checkbox"\], input\[type="radio"\] \{[\s\S]*?width: 28px/, 'checkbox/radio grandi');
assert.match(landing, /id="install-button"/, 'card Scarica e installa in landing mobile');
assert.match(landingCss, /@media \(max-width: 760px\)[\s\S]*?\.choice-grid/, 'card scelta impilate su telefono');

assert.match(app, /function closeMoreMenu\(\) \{\s*moreMenu\.hidden = true;/, 'menu Altro si chiude senza ricorsione');
assert.doesNotMatch(app, /function closeMoreMenu\(\) \{\s*closeMoreMenu\(\);/, 'niente closeMoreMenu ricorsivo');

assert.match(css, /\.contracts-actions dialog \.button \{ width: auto; \}/, 'modale Rinnovo non schiacciata');
assert.match(read('gioco.html'), /id="search-close"/, 'ricerca mobile con uscita visibile');
assert.match(app, /hashchange.*setMobileSearch\(false\)/, 'ricerca si chiude cambiando pagina');
assert.match(read('src/ui/components/tabs.js'), /scrollIntoView/, 'tab attiva portata in vista');
assert.match(css, /\.trade-sticky-verdict \{[\s\S]*?-webkit-line-clamp: 2/, 'verdict scambi leggibile');

console.log('mobile-layout-test: ok');
