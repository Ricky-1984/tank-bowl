// Menu telefono a 5 aree solo a schede (2026-12-26, decisione di
// Riccardo dopo la prova sul telefono): via switch Diretto/Schede e
// segmento in alto, hub sempre, Partita diretta, desktop invariato.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MOBILE_AREAS, areaForPage, areaHref, clearMobileMenuPreference,
  MOBILE_MENU_STORAGE_KEY,
} from '../src/ui/mobile-nav.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Cinque aree, tutte le pagine principali raggiungibili, niente Altro.
assert.deepEqual(MOBILE_AREAS.map((area) => area.label),
  ['Oggi', 'Squadra', 'Partita', 'Club', 'Lega']);
for (const page of ['home', 'inbox', 'rosa', 'tattiche', 'allenamento',
  'partita', 'mercato', 'finanze', 'stadio', 'lega', 'statistiche',
  'albo', 'cronologia']) {
  assert.ok(areaForPage(page), `${page} sta in un'area mobile`);
}
assert.equal(areaForPage('impostazioni'), null, 'Impostazioni fuori dalle aree: ingranaggio');

// Solo Schede: hub dell'area; Partita (sezione sola) va diretta.
assert.equal(areaHref('oggi'), '#/menu/oggi');
assert.equal(areaHref('squadra'), '#/menu/squadra');
assert.equal(areaHref('club'), '#/menu/club');
assert.equal(areaHref('lega'), '#/menu/lega');
assert.equal(areaHref('partita'), '#/partita');
assert.equal(areaHref('boh'), '#/home');

// La vecchia preferenza Diretto/Schede viene ripulita e ignorata.
const store = new Map([[MOBILE_MENU_STORAGE_KEY, 'diretto']]);
clearMobileMenuPreference({
  removeItem: (key) => store.delete(key),
});
assert.equal(store.has(MOBILE_MENU_STORAGE_KEY), false, 'vecchia preferenza ripulita');

// Shell: barra aree e hub; niente switch, segmento o voce Altro.
const app = read('src/ui/app.js');
const game = read('gioco.html');
const style = read('assets/css/style.css');
const settings = read('src/ui/pages/settings.js');
assert.match(game, /id="mobile-nav"/, 'barra aree in gioco.html');
assert.doesNotMatch(game, /id="mobile-segment"/, 'niente segmento sezioni');
assert.match(game, /id="settings-toggle"/, 'ingranaggio Impostazioni e aspetto');
assert.doesNotMatch(game, /palette-toggle|🎨/, 'niente pulsante colori in header');
assert.doesNotMatch(game, /Altro/, 'niente voce Altro');
assert.match(app, /renderMobileHub/, 'hub a schede renderizzato');
assert.match(app, /clearMobileMenuPreference/, 'vecchia preferenza ripulita all\'avvio');
assert.doesNotMatch(app, /<h3>Menu telefono|data-mobile-menu|syncMobileSegment/,
  'niente switch Diretto/Schede nel pannello Aspetto');
assert.doesNotMatch(settings, /name="mobileMenuMode"/, 'niente switch in Impostazioni');
// La scheda Divise dell'hub Squadra apre diretta la tab Divise,
// non Aspetto (niente secondo tocco); l'ingranaggio resta su Aspetto.
assert.match(app, /card\.href = '#\/impostazioni\/divise'/,
  'scheda Divise diretta sulla sua tab');
assert.match(app, /id === 'impostazioni' && param/,
  'rotta deep-link tab Impostazioni');
assert.match(settings, /SETTINGS_TABS = \['aspetto', 'squadra', 'divise'/,
  'tab iniziale Impostazioni da parametro');
assert.match(app, /has-unread/, 'Messaggi evidenziata nell\'hub Oggi con nuovi');
assert.match(app, /Leggili tutti scorrendo/, 'Messaggi per prima con nuovi da leggere');
assert.match(style, /\.mobile-nav \{ display: none !important; \}/,
  'barra aree nascosta su desktop, ingranaggio visibile');
assert.match(read('service-worker.js'), /mobile-nav\.js/, 'mobile-nav in precache offline');
assert.match(read('service-worker.js'), /tank-bowl-v131/, 'cache v131');

console.log('mobile-menu-test: ok');
