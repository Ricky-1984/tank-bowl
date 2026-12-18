// Pagina iniziale riepilogativa: scelta installa/gioca online, recupero
// salvataggi, colori neutri indipendenti dalle palette del gioco.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = read('benvenuto.html');
const css = read('assets/css/landing.css');
const js = read('src/ui/landing.js');
const sw = read('service-worker.js');

// Struttura e scelte
assert.match(page, /<html lang="it">/);
assert.match(page, /Scarica e installa/);
assert.match(page, /Gioca online/);
assert.match(page, /href="index\.html"/, 'gioca online apre il gioco');
assert.match(page, /id="install-button"/);
assert.match(page, /id="import-input"[^>]*type="file"/, 'recupero salvataggio da file');
assert.match(page, /Recupera un salvataggio/);
assert.match(page, /rel="manifest" href="manifest\.webmanifest"/, 'manifest per installazione');
assert.match(page, /assets\/css\/landing\.css/);
assert.match(page, /src\/ui\/landing\.js/);

// Informazioni base sul gioco
for (const info of ['53 giocatori', 'draft', 'prima TV', 'playoff', 'senza account', 'offline']) {
  assert.ok(page.toLowerCase().includes(info.toLowerCase()), `info presente: ${info}`);
}

// Colori neutri: niente palette squadra, solo grigi + chiaro/scuro sistema
assert.doesNotMatch(css, /#008e97|#f26a21|#006d77/i, 'niente colori squadra');
assert.match(css, /prefers-color-scheme: dark/);
assert.match(css, /gap: 1rem/, 'margine tra card');
assert.match(css, /min-height: 48px/, 'pulsanti grandi');
assert.match(css, /:focus-visible/, 'focus tastiera visibile');

// Logica: installazione, salvataggio esistente, import validato
assert.match(js, /beforeinstallprompt/);
assert.match(js, /serviceWorker\.register\('service-worker\.js'\)/);
assert.match(js, /loadGame\(\)/, 'rileva carriera esistente');
assert.match(js, /Continua la carriera/);
assert.match(js, /importSave\(/, 'import validato come nel gioco');
assert.match(js, /saveGame\(state\)/);
assert.match(js, /display-mode: standalone/, 'riconosce app installata');

// Offline: pagina e CSS in precache
assert.ok(sw.includes("'./benvenuto.html'"), 'precache pagina iniziale');
assert.ok(sw.includes("'./assets/css/landing.css'"), 'precache css landing');
assert.match(sw, /tank-bowl-v13/);

// Immagini reali del gioco e grafica neutra palla/pali
for (const shot of ['screenshot-home', 'screenshot-lega', 'screenshot-stadio']) {
  assert.ok(page.includes(`assets/img/${shot}.svg`), `screenshot in pagina: ${shot}`);
  assert.ok(sw.includes(`'./assets/img/${shot}.svg'`), `precache screenshot: ${shot}`);
  const img = read(`assets/img/${shot}.svg`);
  assert.match(img, /data:image\/webp;base64,/, `screenshot reale incorporato: ${shot}`);
  assert.ok(img.length < 120000, `screenshot leggero: ${shot}`);
}
assert.match(page, /Uno sguardo al gioco/);
assert.match(page, /class="hero-decor"[^>]*aria-hidden="true"/, 'decorazione hero nascosta a screen reader');
assert.match(css, /\.decor-ball::after/, 'palla sullo sfondo card');
assert.match(css, /\.decor-posts::after/, 'pali sullo sfondo card');
assert.match(css, /\.shot-grid/, 'griglia screenshot');
assert.doesNotMatch(css, /#008e97|#f26a21/i, 'grafica resta neutra');

console.log('landing-test: PASS');
