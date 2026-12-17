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
assert.match(style, /\.theme-toggle \{[^}]*min-height: 44px/s);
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
