// Test tema e velocità cronaca. Esegui: node tests/ui-preferences-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyTheme, normalizeTheme, resolveTheme, toggledTheme } from '../src/ui/theme.js';
import { createCareer } from '../src/state/game-state.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const match = read('src/ui/pages/match.js');
const settings = read('src/ui/pages/settings.js');
const style = read('assets/css/style.css');

// Tema: solo Scuro (partenza consigliata) o Chiaro, applicato a <html data-theme>.
assert.equal(normalizeTheme('light'), 'light');
assert.equal(normalizeTheme('dark'), 'dark');
assert.equal(normalizeTheme('auto'), 'dark', 'vecchio Automatico migra a Scuro');
assert.equal(normalizeTheme('altro'), 'dark');
assert.equal(normalizeTheme(undefined), 'dark');
const root = { dataset: {} };
assert.equal(applyTheme('dark', root), 'dark');
assert.equal(root.dataset.theme, 'dark');
// Niente tema Automatico (l'Archetipo mascotte Automatico è un'altra cosa).
assert.doesNotMatch(settings, /\['auto', '[^']*Automatico|data-theme="auto"|value="auto"/);
assert.match(settings, /\['light', '☀️ Chiaro'\]/);
assert.match(settings, /\['dark', '🌙 Scuro'\]/);
assert.match(style, /\[data-theme="dark"\]/);
assert.doesNotMatch(style, /prefers-color-scheme/, 'niente tema automatico da sistema nel gioco');

// Header distintivo: sfondo proprio, diverso dal fondo pagina.
assert.match(style, /--header-bg:/);
assert.match(style, /\.app-header \{[^}]*background: var\(--header-bg\)/s);

// Unico ingranaggio in header (mobile e desktop): tema e palette
// stanno nella tab Aspetto della pagina Impostazioni, niente 🎨 né modale.
const index = read('gioco.html');
const app = read('src/ui/app.js');
assert.doesNotMatch(index, /id="theme-toggle"/, 'niente secondo pulsante tema in header');
assert.doesNotMatch(index, /palette-toggle|🎨/, 'niente pulsante colori in header');
assert.match(index, /id="settings-toggle"[^>]*href="#\/impostazioni"[^>]*aria-label="Impostazioni e aspetto"/);
assert.match(style, /\.settings-toggle \{[^}]*min-height: 44px/s);
assert.doesNotMatch(style, /\.mobile-nav, \.settings-toggle \{ display: none/, 'ingranaggio visibile anche desktop');
assert.equal(resolveTheme('auto'), 'dark');
assert.equal(resolveTheme(undefined), 'dark');
assert.equal(resolveTheme('light'), 'light');
assert.equal(resolveTheme('dark'), 'dark');
assert.equal(toggledTheme('auto'), 'light');
assert.equal(toggledTheme('light'), 'dark');
assert.equal(toggledTheme('dark'), 'light');
assert.match(settings, /class', 'theme-options'|theme-options/);
assert.doesNotMatch(settings, /\['auto', '[^']*Automatico|data-theme="auto"/);
assert.match(settings, /\['dark', '🌙 Scuro'\], \['light', '☀️ Chiaro'\]/, 'Scuro proposto per primo');
assert.match(settings, /dataset\.theme = theme/);
assert.match(settings, /ctx\.applyTheme\(theme\)/);
assert.match(app, /function setTheme\(theme\)/);
assert.doesNotMatch(settings, /name="theme"|name="colorTheme"/, 'niente duplicati tema/palette nel form Squadra');
assert.doesNotMatch(app, /prefers-color-scheme/);

// Velocità: niente istantaneo, partenza sempre x1, cambio durante la cronaca.
assert.doesNotMatch(match, /instant|istantaneo/i);
assert.doesNotMatch(settings, /name="speed"/);
assert.match(match, /currentSpeed = 1;/);
assert.match(match, /setSpeed\(1\);/);
assert.match(match, /input\.addEventListener\('change'/);
assert.match(match, /900 \/ currentSpeed/);
assert.equal(createCareer().settings.theme, 'dark', 'nuova carriera parte in Scuro');
assert.equal('speed' in createCareer().settings, false);

console.log('OK tema Scuro di partenza/Chiaro in Impostazioni-Aspetto, ingranaggio unico, cronaca parte x1 senza istantaneo');

// Palette con nomi di stile inventati + loghi + salvataggio nella card.
import { COLOR_THEMES, applyColorTheme, browserChromeColor, nextColorTheme, normalizeColorTheme, paletteManifestHref } from '../src/ui/theme.js';
import { LOGO_CATALOG, LOGO_CATEGORIES, LOGO_CHOICES, logoLabel } from '../src/data/names.js';
assert.equal(COLOR_THEMES.length, 32);
assert.equal(new Set(COLOR_THEMES.map((p) => p.id)).size, COLOR_THEMES.length);
assert.equal(normalizeColorTheme('vino-e-oro'), 'vino-e-oro');
// Vecchi id con nomi squadra migrano ai nuovi nomi di stile.
assert.equal(normalizeColorTheme('commanders'), 'vino-e-oro');
assert.equal(normalizeColorTheme('patriots'), 'faro-atlantico');
assert.equal(normalizeColorTheme('waves'), 'brezza-oceanica');
assert.equal(normalizeColorTheme('altro'), 'brezza-oceanica');
// Nessun nome di squadra né 'ispirato a' nelle etichette palette.
for (const palette of COLOR_THEMES) assert.doesNotMatch(palette.label, /ispirato|commanders|patriots|chiefs|cowboys|packers|steelers|raiders|eagles|49ers|bills|vikings|broncos|saints/i);
assert.equal(nextColorTheme(COLOR_THEMES.at(-1).id), COLOR_THEMES[0].id);
const paletteRoot = { dataset: {} };
assert.equal(applyColorTheme('faro-atlantico', paletteRoot), 'faro-atlantico');
assert.equal(paletteRoot.dataset.palette, 'faro-atlantico');
// Barre di sistema alto/basso e barra inferiore nei colori scelti:
// il meta theme-color segue palette+tema (prima restava sul verde acqua
// di partenza) e la barra aree usa gli stessi colori dell'header.
assert.equal(browserChromeColor('vino-e-oro', 'light'), '#5a141f');
assert.equal(browserChromeColor('vino-e-oro', 'dark'), '#4a101b');
assert.equal(browserChromeColor('commanders', 'light'), '#5a141f', 'vecchio id migrato');
const chromeMeta = { content: '#006d77' };
const chromeManifest = { href: 'manifest.webmanifest' };
const chromeRoot = {
  dataset: { theme: 'light', palette: 'brezza-oceanica' },
  ownerDocument: { querySelector: (sel) => (sel.includes('manifest') ? chromeManifest : chromeMeta) },
};
applyColorTheme('vino-e-oro', chromeRoot);
assert.equal(chromeMeta.content, '#5a141f', 'meta segue la palette');
// Barra gesti in basso dell'app installata: segue il theme_color del
// manifest, quindi il link punta al manifest della palette/tema scelti.
assert.equal(chromeManifest.href, 'manifests/vino-e-oro-light.webmanifest', 'manifest segue la palette');
applyTheme('dark', chromeRoot);
assert.equal(chromeMeta.content, '#4a101b', 'meta segue il tema');
assert.equal(chromeManifest.href, 'manifests/vino-e-oro-dark.webmanifest', 'manifest segue il tema');
assert.equal(paletteManifestHref('commanders', 'light'), 'manifests/vino-e-oro-light.webmanifest', 'vecchio id migrato nel manifest');
// Ogni palette/tema ha il suo manifest con theme_color = colore barre e
// stesso id/start_url/scope risolti del manifest di partenza.
for (const palette of COLOR_THEMES) {
  for (const theme of ['light', 'dark']) {
    const variant = JSON.parse(read(paletteManifestHref(palette.id, theme)));
    assert.equal(variant.theme_color, palette.chrome[theme], `${palette.id}-${theme} theme_color`);
    assert.equal(variant.background_color, palette.chrome[theme], `${palette.id}-${theme} background_color`);
    assert.equal(variant.id, '../gioco.html');
    assert.equal(variant.start_url, '../gioco.html');
    assert.equal(variant.scope, '../');
    assert.ok(variant.icons.every((icon) => icon.src === '../assets/icon.svg'));
  }
}
for (const palette of COLOR_THEMES) {
  for (const theme of ['light', 'dark']) {
    assert.match(palette.chrome[theme], /^#[0-9a-f]{6}$/);
    assert.ok(index.includes(`'${palette.id}':['${palette.chrome.light}','${palette.chrome.dark}']`),
      `mappa pre-disegno gioco.html allineata per ${palette.id}`);
  }
}
assert.match(index, /meta\[name="theme-color"\][\s\S]*?chrome\[1\] : chrome\[0\]/);
assert.match(style, /\.mobile-nav \{[^}]*background: var\(--header-bg\)[^}]*border-top: 3px solid var\(--header-accent\)/s);
assert.match(style, /\.mobile-nav a \{[^}]*color: color-mix\(in srgb, var\(--header-muted\) 55%, var\(--header-text\)\)/s);
assert.match(style, /\.mobile-nav a\[aria-current="page"\] \{ color: var\(--header-text\); box-shadow: inset 0 3px 0 var\(--header-accent\); \}/);
// Il colore barre è il primo stop del gradiente header della palette.
for (const block of style.matchAll(/:root\[data-palette="([^"]+)"\](\[data-theme="dark"\])?\{([^}]+)\}/g)) {
  const first = block[3].match(/--header-bg:linear-gradient\(135deg,(#[0-9a-f]{6}),/i)[1];
  assert.equal(browserChromeColor(block[1], block[2] ? 'dark' : 'light'), first, `${block[1]} barre = header`);
}
assert.equal((index.match(/id="settings-toggle"/g) ?? []).length, 1, 'un solo ingranaggio in header');
assert.doesNotMatch(app, /palette-panel|openPalettePanel/, 'niente modale colori');
assert.doesNotMatch(style, /palette-panel|palette-toggle/, 'niente CSS modale/pulsante colori');
// Aspetto è la prima tab di Impostazioni: scelta diretta con anteprime.
assert.match(settings, /label: 'Aspetto', content: appearanceCard/);
assert.match(settings, /dataset\.palette = palette\.id/);
assert.match(settings, /ctx\.applyColorTheme\(palette\.id\)/);
assert.match(settings, /role', 'radio'/);
assert.match(settings, /aria-checked/);
assert.doesNotMatch(app, /nextColorTheme\(state/);
assert.match(settings, /palette-swatches/);
assert.ok(LOGO_CHOICES.length > 48, 'più di 96 loghi in categorie con ricerca');
assert.equal(LOGO_CATALOG.length, LOGO_CHOICES.length);
assert.ok(LOGO_CATEGORIES.length >= 4);
for (const category of LOGO_CATEGORIES) assert.ok(LOGO_CATALOG.some((logo) => logo.category === category));
for (const logo of LOGO_CATALOG) assert.ok(logo.label && logo.category);
assert.equal(logoLabel('🦁'), 'Leone');
assert.equal(new Set(LOGO_CHOICES).size, LOGO_CHOICES.length);
assert.match(settings, /logo-grid/);
assert.match(settings, /Scegli logo/);
assert.match(settings, /logo-dialog/);
assert.match(settings, /Cerca per nome/);
assert.match(settings, /LOGO_CATEGORIES/);
assert.match(settings, /role', 'radio'/);
assert.match(settings, /aria-checked/);
assert.match(settings, /logo-preview/);
assert.match(settings, /colorInput\.value/);
assert.match(settings, /accentInput\.value/);
assert.match(settings, /showModal/);
assert.doesNotMatch(settings, /<select name="logo"/);
assert.match(settings, /save-actions/);
assert.match(style, /input\[type="file"\]\{width:100%\}/);
// Pastiglia colore a tutto riquadro e anteprima palette che riempie l'ovale.
assert.match(style, /input\[type="color"\] \{ width: 100%; height: 48px; padding: 0;/);
assert.match(style, /::-webkit-color-swatch-wrapper \{ padding: 0; \}/);
assert.match(style, /\.palette-swatches\{[^}]*width:48px;height:30px/);
assert.match(style, /\.palette-swatches span\{flex:1 1 0;min-width:0\}/);
assert.match(style, /\.controls input[^{]*\{max-width:100%;min-width:0\}/);
for (const palette of COLOR_THEMES.filter((p) => p.id !== 'brezza-oceanica')) {
  assert.match(style, new RegExp(`data-palette="${palette.id}"`));
  assert.match(style, new RegExp(`data-palette="${palette.id}"\\]\\[data-theme="dark"\\]`));
}
// Contrasto WCAG AA (>=4.5) per testo, muted e accent di ogni palette.
function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const x = luminance(a); const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
for (const block of style.matchAll(/:root\[data-palette="([^"]+)"\](?:\[data-theme="dark"\])?\{([^}]+)\}/g)) {
  const vars = {};
  for (const v of block[2].matchAll(/(--[\w-]+):(#[0-9a-f]{6})/gi)) vars[v[1]] = v[2];
  for (const [fg, bg] of [['--text', '--bg'], ['--text', '--surface'], ['--muted', '--surface'], ['--accent', '--surface'], ['--accent-text', '--accent']]) {
    assert.ok(contrast(vars[fg], vars[bg]) >= 4.5, `${block[1]} ${fg} su ${bg}: ${contrast(vars[fg], vars[bg]).toFixed(2)}`);
  }
}
console.log('OK palette nomi di stile chiaro/scuro contrasto AA, tab Aspetto in Impostazioni, 96 loghi in categorie con ricerca, salvataggio nella card');
