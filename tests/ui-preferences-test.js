// Test tema e velocità cronaca. Esegui: node tests/ui-preferences-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyTheme, normalizeTheme, resolveTheme, toggledTheme } from '../src/ui/theme.js';
import { createCareer } from '../src/state/game-state.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const match = read('src/ui/pages/match.js');
const settings = read('src/ui/pages/settings.js');
const style = read('assets/css/style.css');

// Tema: solo auto/light/dark, applicato a <html data-theme>.
assert.equal(normalizeTheme('light'), 'light');
assert.equal(normalizeTheme('dark'), 'dark');
assert.equal(normalizeTheme('altro'), 'auto');
const root = { dataset: {} };
assert.equal(applyTheme('dark', root), 'dark');
assert.equal(root.dataset.theme, 'dark');
assert.match(settings, /value="auto"/);
assert.match(settings, /value="light"/);
assert.match(settings, /value="dark"/);
assert.match(style, /\[data-theme="dark"\]/);
assert.match(style, /:root:not\(\[data-theme="light"\]\)/);

// Header distintivo: sfondo proprio, diverso dal fondo pagina.
assert.match(style, /--header-bg:/);
assert.match(style, /\.app-header \{[^}]*background: var\(--header-bg\)/s);

// Icona sole/luna in header, sincronizzata con Automatico/Chiaro/Scuro.
const index = read('index.html');
const app = read('src/ui/app.js');
assert.match(index, /id="theme-toggle"/);
assert.match(index, /aria-label="Passa al tema scuro"/);
assert.match(index, /aria-pressed="false"/);
assert.match(style, /\.theme-toggle[^{]*\{[^}]*min-height: 44px/s);
assert.equal(resolveTheme('auto', true), 'dark');
assert.equal(resolveTheme('auto', false), 'light');
assert.equal(resolveTheme('light', true), 'light');
assert.equal(resolveTheme('dark', false), 'dark');
assert.equal(toggledTheme('auto', true), 'light');
assert.equal(toggledTheme('auto', false), 'dark');
assert.equal(toggledTheme('light', false), 'dark');
assert.equal(toggledTheme('dark', true), 'light');
assert.match(app, /themeToggle\?\.addEventListener\('click'/);
assert.match(app, /aria-pressed/);
assert.match(app, /select\[name="theme"\]/);
assert.match(app, /prefers-color-scheme: dark/);

// Velocità: niente istantaneo, partenza sempre x1, cambio durante la cronaca.
assert.doesNotMatch(match, /instant|istantaneo/i);
assert.doesNotMatch(settings, /name="speed"/);
assert.match(match, /currentSpeed = 1;/);
assert.match(match, /setSpeed\(1\);/);
assert.match(match, /input\.addEventListener\('change'/);
assert.match(match, /900 \/ currentSpeed/);
assert.equal(createCareer().settings.theme, 'auto');
assert.equal('speed' in createCareer().settings, false);

console.log('OK tema light/dark/auto, header distintivo, cronaca parte x1 senza istantaneo');

// Palette con nomi di stile inventati + loghi + salvataggio nella card.
import { COLOR_THEMES, applyColorTheme, nextColorTheme, normalizeColorTheme } from '../src/ui/theme.js';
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
assert.match(index, /id="palette-toggle"/);
assert.ok(index.indexOf('id="palette-toggle"') < index.indexOf('id="theme-toggle"'));
assert.match(app, /paletteToggle\?\.addEventListener\('click', openPalettePanel\)/);
assert.match(index, /aria-haspopup="dialog"/);
// Pannellino header: scelta diretta con anteprime, non ciclo una a una.
assert.match(app, /palette-panel/);
assert.match(app, /role', 'radio'/);
assert.match(app, /aria-checked/);
assert.match(app, /showModal/);
assert.doesNotMatch(app, /nextColorTheme\(state/);
assert.match(style, /\.palette-panel\{/);
assert.match(settings, /name="colorTheme"/);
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
console.log('OK palette nomi di stile chiaro/scuro contrasto AA, pannellino header, 96 loghi in categorie con ricerca, salvataggio nella card');
