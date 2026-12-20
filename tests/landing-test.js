// Pagina iniziale riepilogativa: scelta installa/gioca online, recupero
// salvataggi, colori neutri indipendenti dalle palette del gioco.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = read('index.html');
const gamePage = read('gioco.html');
const legacy = read('benvenuto.html');
const manifest = JSON.parse(read('manifest.webmanifest'));
const css = read('assets/css/landing.css');
const js = read('src/ui/landing.js');
const sw = read('service-worker.js');

// Struttura e scelte
assert.match(page, /<html lang="it">/);
assert.match(page, /Scarica e installa/);
assert.match(page, /Gioca online/);
assert.match(page, /href="gioco\.html"/, 'gioca online apre il gioco');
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
assert.match(js, /loadGameAsync\(\)/, 'rileva carriera esistente (IndexedDB)');
assert.match(js, /Continua la carriera/);
assert.match(js, /importSave\(/, 'import validato come nel gioco');
assert.match(js, /saveGameAsync\(state\)/);
assert.match(js, /display-mode: standalone/, 'riconosce app installata');

// Offline: pagina e CSS in precache
assert.ok(sw.includes("'./index.html'"), 'precache pagina iniziale (root)');
assert.ok(sw.includes("'./gioco.html'"), 'precache gioco');
assert.ok(sw.includes("'./assets/css/landing.css'"), 'precache css landing');
assert.match(sw, /tank-bowl-v63/);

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


// Root = landing, gioco separato, app installata dritta nel gioco
assert.match(page, /Scarica e installa/, 'la root è la vetrina');
assert.match(gamePage, /id="global-search"/, 'gioco.html è il gioco');
assert.equal(manifest.start_url, 'gioco.html', 'PWA installata apre il gioco');
assert.match(js, /location\.replace\('gioco\.html'\)/, 'standalone entra nel gioco');
assert.match(js, /vetrina/, 'vetrina rivedibile da Impostazioni');
assert.match(legacy, /url=\.\//, 'vecchio benvenuto.html rimanda alla root');


// Senza salvataggio completo Gioca online apre la maschera nuova
// carriera, non una squadra preimpostata già nel gioco.
assert.match(js, /isCareerSetupComplete\(loaded\) \? loaded : null/);
assert.match(js, /playLink\.href = 'gioco\.html\?nuova-carriera=1'/);
assert.match(js, /scegliere nome, logo e colori; la posizione nella lega viene assegnata a caso/);
assert.match(js, /playLink\.textContent = 'Continua la carriera'/);

console.log('landing-test: PASS');
