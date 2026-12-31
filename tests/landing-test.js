// Pagina iniziale riepilogativa: gioco online e app installabile
// offline, recupero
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
assert.match(page, /Scarica e installa/, 'card download in landing');
assert.match(page, /id="install-button"/, 'pulsante installa in landing');
assert.match(page, /anche senza connessione/, 'offline dichiarato');
assert.match(page, /Gioca online/);
assert.doesNotMatch(page, /solo online/, 'niente piu solo online');
assert.match(page, /href="gioco\.html"/, 'gioca online apre il gioco');
assert.match(page, /id="import-input"[^>]*type="file"/, 'recupero salvataggio da file');
assert.match(page, /Recupera un salvataggio/);
assert.match(page, /rel="manifest"/, 'manifest collegato in landing');
assert.match(gamePage, /rel="manifest"/, 'manifest collegato nel gioco');
assert.match(page, /assets\/css\/landing\.css/);
assert.match(page, /src\/ui\/landing\.js/);

// Informazioni base sul gioco
for (const info of ['32 squadre', '53 giocatori', 'draft', 'prima TV', 'playoff', 'senza account', 'offline', 'Conference East', 'Atlantic']) {
  assert.ok(page.toLowerCase().includes(info.toLowerCase()), `info presente: ${info}`);
}

// Colori neutri: niente palette squadra, solo grigi + chiaro/scuro sistema
assert.doesNotMatch(css, /#008e97|#f26a21|#006d77/i, 'niente colori squadra');
assert.match(css, /prefers-color-scheme: dark/);
assert.match(css, /gap: 1rem/, 'margine tra card');
assert.match(css, /min-height: 48px/, 'pulsanti grandi');
assert.match(css, /:focus-visible/, 'focus tastiera visibile');

// Logica: installazione, salvataggio esistente, import validato
assert.match(js, /setupInstallButton/, 'pulsante installa collegato');
assert.match(js, /registerServiceWorker\(\)/, 'SW registrato anche dalla landing');
const installApp = read('src/ui/components/install-app.js');
assert.match(installApp, /beforeinstallprompt/, 'prompt installazione catturato');
assert.match(installApp, /Aggiungi a schermata Home/, 'istruzioni iOS');
assert.match(installApp, /Nuova versione/, 'avviso aggiornamento senza ricarica automatica');
assert.match(installApp, /navigator\.brave\?\.isBrave/, 'Brave rilevato da navigator.brave');
assert.match(installApp, /Su Brave Android l’installazione crea[\s\S]*una scorciatoia e l’offline non è garantito/, 'avviso Brave Android');
assert.match(installApp, /connessione apri Tank Bowl in Chrome e scegli Installa app/, 'avviso Brave indica Chrome');
assert.match(installApp, /Offline pronto in questo browser/, 'indicatore offline pronto');
assert.match(installApp, /tank-bowl-offline-status/, 'stato offline chiesto al service worker');
assert.match(page, /id="offline-status"/, 'stato offline in landing');
// Variante solo-testo: apple-touch-icon torna a icon.svg come su
// main (Safari recente usa l'SVG per la schermata Home, gli iOS più
// vecchi lo ignorano e ricadono sul fallback, come senza tag; il PNG
// 180 resta l'unica cosa che darebbe un'icona vera anche lì) e
// niente PNG in precache; restano le icone SVG del manifest.
assert.match(page, /apple-touch-icon" href="assets\/icon\.svg"/, 'apple-touch-icon SVG in landing');
assert.match(gamePage, /apple-touch-icon" href="assets\/icon\.svg"/, 'apple-touch-icon SVG nel gioco');
assert.doesNotMatch(sw, /icon-(192|512|maskable-512|180)\.png/, 'niente icone PNG in precache');
assert.ok(sw.includes("'./assets/icon.svg'"), 'precache icona SVG');
assert.ok(manifest.icons.every((icon) => icon.type === 'image/svg+xml'), 'solo icone SVG nel manifest');
assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.purpose === 'any'), 'icona SVG 192 any');
assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any'), 'icona SVG 512 any');
assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && /maskable/.test(icon.purpose)), 'icona SVG maskable 512');
assert.match(sw, /tank-bowl-offline-status/, 'SW risponde sullo stato offline');
assert.match(js, /loadGameAsync\(\)/, 'rileva carriera esistente (IndexedDB)');
assert.match(js, /Continua la carriera/);
assert.match(js, /importSave\(/, 'import validato come nel gioco');
assert.match(js, /saveGameAsync\(state\)/);
assert.match(js, /display-mode: standalone/, 'riconosce app installata');

// Offline: pagina e CSS in precache
assert.ok(sw.includes("'./index.html'"), 'precache pagina iniziale (root)');
assert.ok(sw.includes("'./gioco.html'"), 'precache gioco');
assert.ok(sw.includes("'./assets/css/landing.css'"), 'precache css landing');
assert.match(sw, /tank-bowl-v147/);
assert.ok(sw.includes("'./assets/vendor/three.module.min.js'"), 'Three.js in precache per stadio offline');
assert.ok(sw.includes("'./assets/vendor/three.core.min.js'"), 'Three core in precache');
assert.ok(sw.includes("'./src/ui/components/install-app.js'"), 'modulo installa in precache');

// Immagini reali del gioco e grafica neutra palla/pali
for (const shot of ['screenshot-home', 'screenshot-lega', 'screenshot-stadio']) {
  assert.ok(page.includes(`assets/img/${shot}.svg`), `screenshot in pagina: ${shot}`);
  assert.ok(sw.includes(`'./assets/img/${shot}.svg'`), `precache screenshot: ${shot}`);
  const img = read(`assets/img/${shot}.svg`);
  assert.match(img, /data:image\/webp;base64,/, `screenshot reale incorporato: ${shot}`);
  assert.ok(img.length < 120000, `screenshot leggero: ${shot}`);
}
// Screenshot anche in inglese e spagnolo: file reali 828x644,
// precache offline e swap al cambio lingua senza ricaricare;
// l'italiano resta il default in pagina.
for (const shot of ['screenshot-home', 'screenshot-lega', 'screenshot-stadio']) {
  assert.ok(page.includes(`data-shot="${shot.replace('screenshot-', '')}"`),
    `data-shot per swap lingua: ${shot}`);
  for (const lang of ['en', 'es']) {
    assert.ok(sw.includes(`'./assets/img/${shot}-${lang}.svg'`),
      `precache screenshot ${lang}: ${shot}`);
    const img = read(`assets/img/${shot}-${lang}.svg`);
    assert.match(img, /width="828" height="644"/, `dimensioni 828x644: ${shot}-${lang}`);
    assert.match(img, /data:image\/webp;base64,/, `screenshot reale incorporato: ${shot}-${lang}`);
    assert.ok(img.length < 120000, `screenshot leggero: ${shot}-${lang}`);
  }
}
assert.match(js, /applyLandingScreenshots\(loadLanguage\(\)\)/,
  'screenshot nella lingua salvata all’apertura');
assert.match(js, /applyLandingScreenshots\(languageSelect\.value\)/,
  'screenshot aggiornati al cambio lingua senza ricaricare');
assert.match(js, /screenshot-\$\{img\.dataset\.shot\}\$\{suffix\}\.svg/,
  'src screenshot per lingua it/en/es');
assert.match(page, /Uno sguardo al gioco/);
assert.match(page, /Lo stadio 3D/, 'screenshot stadio aggiornato al 3D');
assert.match(page, /124\.000 posti con box VIP e dirigibile sponsor/);
assert.match(page, /class="hero-decor"[^>]*aria-hidden="true"/, 'decorazione hero nascosta a screen reader');
assert.match(css, /\.decor-ball::after/, 'palla sullo sfondo card');
assert.match(css, /\.decor-posts::after/, 'pali sullo sfondo card');
assert.match(css, /\.shot-grid/, 'griglia screenshot');
assert.doesNotMatch(css, /#008e97|#f26a21/i, 'grafica resta neutra');


// Root = landing, gioco separato, app installata dritta nel gioco
assert.match(page, /Gioca online o scarica/, 'la root è la vetrina');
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

const settings = read('src/ui/pages/settings.js');
const app = read('src/ui/app.js');
assert.match(settings, /App e offline/, 'tab App in Impostazioni');
assert.match(settings, /setupInstallButton/, 'pulsante installa in Impostazioni');
assert.match(app, /registerServiceWorker\(\)/, 'SW registrato nel gioco');

console.log('landing-test: PASS');

// Niente residui del vecchio campionato a 10 squadre
assert.doesNotMatch(page, /Levante|Ponente|10 squadre|prossimo evento/, 'landing allineata alla lega a 32');
