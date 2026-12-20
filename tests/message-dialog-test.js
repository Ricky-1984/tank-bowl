// Regressione rifinitura: niente alert/confirm/prompt nativi brutti.
// Le conferme del gioco e della landing passano dalla modale Tank Bowl.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

function filesUnder(relative) {
  const base = new URL(`../${relative}`, import.meta.url);
  return readdirSync(base, { recursive: true })
    .filter((name) => /\.(?:js|html)$/.test(name))
    .map((name) => `${relative}${name}`);
}

const sources = [
  ...filesUnder('src/'),
  'index.html',
  'gioco.html',
];
for (const path of sources) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.doesNotMatch(
    source,
    /(?:^|[^\w.])(?:window\s*\.\s*)?(?:alert|confirm|prompt)\s*\(/m,
    `${path}: niente dialoghi nativi del browser`,
  );
}

const component = readFileSync(
  new URL('../src/ui/components/message-dialog.js', import.meta.url), 'utf8');
assert.match(component, /role', 'alertdialog'/, 'semantica alertdialog');
assert.match(component, /aria-modal', 'true'/, 'modale accessibile');
assert.match(component, /showModal\(\)/, 'dialog nativo stilizzato, non alert browser');
assert.match(component, /request\.danger && request\.showCancel \? cancelButton/,
  'azioni irreversibili con focus iniziale su Annulla');
assert.match(component, /queue\.push/, 'modali in coda, mai sovrapposte');
assert.match(component, /confirmButton\.classList\.remove\('danger'\)/,
  'conferma mai rossa nelle nuove modali');
assert.match(component, /confirmButton\.classList\.add\('primary'\)/,
  'conferma sempre azione primaria');

const dialogCss = readFileSync(
  new URL('../assets/css/dialogs.css', import.meta.url), 'utf8');
assert.match(dialogCss,
  /\.message-dialog-cancel\s*\{[^}]*border-color:\s*var\(--border\);[^}]*background:\s*var\(--surface\);[^}]*color:\s*var\(--text\);/s,
  'Annulla neutro, senza colore accent della palette');
assert.doesNotMatch(dialogCss, /\.message-dialog-actions \.button\.danger/,
  'niente conferma rossa danger nelle nuove modali');

for (const path of [
  'src/ui/landing.js',
  'src/ui/pages/settings.js',
  'src/ui/pages/market.js',
  'src/ui/pages/stadium.js',
]) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(source, /showConfirmDialog/, `${path}: usa la modale del gioco`);
}

for (const path of ['index.html', 'gioco.html']) {
  const html = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(html, /assets\/css\/dialogs\.css/, `${path}: stile modale caricato`);
}
const worker = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
assert.match(worker, /assets\/css\/dialogs\.css/, 'CSS modale in precache');
assert.match(worker, /components\/message-dialog\.js/, 'componente modale in precache');

console.log('message-dialog-test PASS · niente alert/confirm nativi, modale condivisa gioco/landing');
