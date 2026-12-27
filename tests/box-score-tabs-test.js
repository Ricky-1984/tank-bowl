// Esegui: node tests/box-score-tabs-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { tabIndexForKey } from '../src/ui/components/box-score.js';

// Navigazione tastiera ARIA tabs: frecce con giro, Home/Fine, altri tasti no.
assert.equal(tabIndexForKey('ArrowRight', 0, 3), 1);
assert.equal(tabIndexForKey('ArrowRight', 2, 3), 0);
assert.equal(tabIndexForKey('ArrowLeft', 0, 3), 2);
assert.equal(tabIndexForKey('ArrowLeft', 2, 3), 1);
assert.equal(tabIndexForKey('Home', 2, 3), 0);
assert.equal(tabIndexForKey('End', 0, 3), 2);
assert.equal(tabIndexForKey('Tab', 1, 3), null);
assert.equal(tabIndexForKey('Enter', 1, 3), null);

const source = await readFile(new URL('../src/ui/components/box-score.js', import.meta.url), 'utf8');
const tabsSource = await readFile(new URL('../src/ui/components/tabs.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/css/match.css', import.meta.url), 'utf8');
// Tab esterne: confronto + una per squadra; sottotab per reparto.
assert.match(source, /label: 'Confronto squadre'/);
assert.match(source, /ariaLabel: `Prestazioni \$\{team\.name\}`/);
for (const group of ['Passaggio', 'Corsa', 'Ricezione', 'Difesa', 'Special team']) {
  assert.match(source, new RegExp(`title: '${group}'`));
}
// Pattern ARIA tabs completo.
assert.match(tabsSource, /setAttribute\('role', 'tablist'\)/);
assert.match(tabsSource, /setAttribute\('role', 'tab'\)/);
assert.match(tabsSource, /setAttribute\('role', 'tabpanel'\)/);
assert.match(tabsSource, /setAttribute\('aria-selected'/);
assert.match(tabsSource, /setAttribute\('aria-controls'/);
assert.match(tabsSource, /setAttribute\('aria-labelledby', button\.id\)/);
assert.match(tabsSource, /button\.tabIndex = selected \? 0 : -1/);
assert.match(tabsSource, /panels\[i\]\.hidden = !selected/);
// Niente più sezioni impilate con titoli h4/h5 per squadra/reparto.
assert.doesNotMatch(source, /el\('h4'|el\('h5'/);
// CSS: tab ovali compatti 34px, lista scorrevole, pannello nascosto davvero.
assert.match(css, /\.box-tab \{[^}]*min-height: 34px;[^}]*border-radius: 999px/);
assert.match(css, /\.box-tab-list \{[^}]*overflow-x: auto/);
assert.match(css, /\.box-tab\[aria-selected="true"\]/);
assert.match(css, /\.box-tab-panel\[hidden\] \{ display: none; \}/);
console.log('box-score-tabs-test: PASS');
