// Test tema e velocità cronaca. Esegui: node tests/ui-preferences-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyTheme, normalizeTheme } from '../src/ui/theme.js';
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

// Velocità: niente istantaneo, partenza sempre x1, cambio durante la cronaca.
assert.doesNotMatch(match, /instant|istantaneo/i);
assert.doesNotMatch(settings, /name="speed"/);
assert.match(match, /currentSpeed = 1;/);
assert.match(match, /speedSelect\.value = '1';/);
assert.match(match, /speedSelect\.addEventListener\('change'/);
assert.match(match, /900 \/ currentSpeed/);
assert.equal(createCareer().settings.theme, 'auto');
assert.equal('speed' in createCareer().settings, false);

console.log('OK tema light/dark/auto, header distintivo, cronaca parte x1 senza istantaneo');
