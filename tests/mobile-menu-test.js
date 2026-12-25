// Menu telefono a 5 aree con switch Diretto/Schede (2026-12-25):
// stesse pagine e rotte, cambia solo l'ingresso nelle aree.
// Preferenza del dispositivo, default Diretto, desktop invariato.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MOBILE_AREAS, areaForPage, areaHref, loadMobileMenuMode,
  normalizeMobileMenuMode, saveMobileMenuMode, sectionForPage,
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
assert.equal(sectionForPage('albo'), 'storia', 'Albo sotto Storia');
assert.equal(sectionForPage('cronologia'), 'storia', 'Cronologia sotto Storia');

// Diretto: ultima sezione usata, altrimenti la prima dell'area.
assert.equal(areaHref('squadra', 'diretto', {}), '#/rosa');
assert.equal(areaHref('squadra', 'diretto', { squadra: 'tattiche' }), '#/tattiche');
assert.equal(areaHref('club', 'diretto', { club: 'stadio' }), '#/stadio');
assert.equal(areaHref('lega', 'diretto', { lega: 'storia' }), '#/storia');
assert.equal(areaHref('oggi', 'diretto', { oggi: 'inbox' }), '#/inbox');
// Schede: hub dell'area; Partita (sezione sola) va diretta.
assert.equal(areaHref('squadra', 'schede', { squadra: 'tattiche' }), '#/menu/squadra');
assert.equal(areaHref('club', 'schede', {}), '#/menu/club');
assert.equal(areaHref('partita', 'schede', {}), '#/partita');
// Valori ignoti: default Diretto, nessuna modalità Automatico.
assert.equal(normalizeMobileMenuMode('auto'), 'diretto');
assert.equal(areaHref('club', 'auto', {}), '#/mercato');

// Preferenza sul dispositivo, non nella carriera.
const store = new Map();
const storage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
};
assert.equal(loadMobileMenuMode(storage), 'diretto', 'default Diretto');
assert.equal(saveMobileMenuMode('schede', storage), 'schede');
assert.equal(loadMobileMenuMode(storage), 'schede', 'scelta ricordata sul dispositivo');
assert.equal(saveMobileMenuMode('boh', storage), 'diretto');

// Shell: barra aree, segmento Diretto, hub Schede, switch 🎨 e Impostazioni.
const app = read('src/ui/app.js');
const game = read('gioco.html');
const style = read('assets/css/style.css');
const settings = read('src/ui/pages/settings.js');
assert.match(game, /id="mobile-nav"/, 'barra aree in gioco.html');
assert.match(game, /id="mobile-segment"/, 'segmento sezioni in gioco.html');
assert.match(game, /id="settings-toggle"/, 'ingranaggio Impostazioni mobile');
assert.doesNotMatch(game, /Altro/, 'niente voce Altro');
assert.match(app, /renderMobileHub/, 'hub Schede renderizzato');
assert.match(app, /syncMobileSegment/, 'segmento Diretto sincronizzato');
assert.match(app, /Menu telefono/, 'switch nel pannello Aspetto e menu');
assert.match(app, /data-mobile-menu="diretto"/, 'opzione Diretto');
assert.match(app, /data-mobile-menu="schede"/, 'opzione Schede');
assert.match(settings, /name="mobileMenuMode"/, 'switch sincronizzato in Impostazioni');
assert.match(style, /\.mobile-nav, \.mobile-segment, \.settings-toggle \{ display: none !important; \}/,
  'shell mobile nascosta su desktop');
assert.match(read('service-worker.js'), /mobile-nav\.js/, 'mobile-nav in precache offline');
assert.match(read('service-worker.js'), /tank-bowl-v123/, 'cache v123');

console.log('mobile-menu-test: ok');
