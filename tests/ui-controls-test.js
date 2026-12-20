import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const roster = await readFile(new URL('../src/ui/pages/roster.js', import.meta.url), 'utf8');
const match = await readFile(new URL('../src/ui/pages/match.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/css/style.css', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/ui/app.js', import.meta.url), 'utf8');
const index = await readFile(new URL('../gioco.html', import.meta.url), 'utf8');
assert.match(roster, /addChip\('all'/);
assert.match(roster, /Object\.keys\(ROLE_LABELS\)/);
assert.match(roster, /aria-pressed/);
assert.doesNotMatch(roster, /role-filter|<select|createElement\('select'\)/);
assert.equal((match.match(/type="radio" name="speed"/g) || []).length, 3);
assert.match(match, /setSpeed\(1\)/);
assert.doesNotMatch(match, /<select name="speed">/);
assert.match(css, /\.chip \{[^}]*border-radius: 999px/);
assert.match(css, /\.more-button \{ display: flex;/);
assert.match(app, /if \(!MOBILE_MAIN\.includes\(page\[0\]\)\) moreMenu\.append/);
// Sidebar desktop sempre visibile: niente pulsante hamburger, niente
// stato chiuso ricordato; mobile invariato (barra inferiore + Altro).
assert.doesNotMatch(index, /id="menu-toggle"|class="menu-toggle"|tank-bowl-sidebar|data-sidebar/);
assert.doesNotMatch(css, /\.menu-toggle|data-sidebar/);
assert.doesNotMatch(app, /menuToggle|sidebar\.js|loadSidebar|saveSidebar|toggledSidebar/);
// Header desktop a tutta larghezza sopra; sidebar sotto l'header.
assert.match(css, /@media \(min-width: 860px\) \{[\s\S]*\.app-header \{\s+position: sticky; top: 0; z-index: 20;\s+height: var\(--header-height\); margin-left: 0;\s+\}/);
assert.match(css, /@media \(min-width: 860px\) \{[\s\S]*\.main-nav \{\s+position: fixed;[^}]*left: 0; top: var\(--header-height\); bottom: 0;[^}]*height: calc\(100dvh - var\(--header-height\)\);/);
assert.doesNotMatch(css, /\.app-header, \.layout \{ margin-left: var\(--sidebar-width\)/);
assert.match(css, /\.layout \{ margin-left: var\(--sidebar-width\); margin-right: auto; \}/);
assert.match(css, /\.main-nav a \{ display: flex !important;/);
console.log('ui-controls-test: PASS');
