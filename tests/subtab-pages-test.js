// Esegui: node tests/subtab-pages-test.js
// Pagine dense divise in tab/sottotab, una cosa alla volta su
// desktop e mobile: Home, Impostazioni, Scambi, Rosa e practice,
// Prezzi e sponsor, Contratti, Allenamento Squadra, Piano gara.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = (name) => readFile(new URL(`../src/ui/pages/${name}`, import.meta.url), 'utf8');
const [home, settings, market, finances, training, tactics] = await Promise.all([
  page('home.js'), page('settings.js'), page('market.js'),
  page('finances.js'), page('training.js'), page('tactics.js'),
]);

assert.match(home, /renderTabs\('Sezioni home'/);
for (const label of ['Panoramica', 'Gestione', 'Lega']) assert.match(home, new RegExp(`label: '${label}'`));
assert.doesNotMatch(home, /grid\.append\((card|management|marketCard|stadiumCard|inbox)\)/);

assert.match(settings, /renderTabs\('Sezioni impostazioni'/);
for (const label of ['Squadra', 'Salvataggio', 'Online']) assert.match(settings, new RegExp(`label: '${label}'`));

assert.match(market, /renderTabs\('Scambi'/);
assert.match(market, /label: 'Proponi'/);
assert.match(market, /preserveKey: 'market-trades'/, 'rifiutando un’offerta si resta nel sottotab');
assert.match(market, /trade-team-select/, 'squadra scambi da menu raggruppato, niente 31 chip');
assert.match(market, /trade-summary/, 'riepilogo pacchetti scambio sempre visibile');
assert.match(market, /Pareggia/, 'aiuto a pareggiare il pacchetto con una scelta');
assert.match(market, /trade-search/, 'ricerca giocatore nel builder scambi');
assert.match(market, /renderTabs\('Rosa e practice'/);
assert.match(market, /label: 'Firma'/);
assert.match(market, /preserveKey: 'market-cuts'/);

assert.match(finances, /renderTabs\('Prezzi e sponsor'/);
assert.match(finances, /label: 'Prezzi'/);
assert.match(finances, /renderTabs\('Contratti'/);
assert.match(finances, /label: 'Staff'/);

assert.match(training, /renderTabs\('Squadra'/);
assert.match(training, /label: 'Personalità'/);

assert.match(tactics, /renderTabs\('Piano gara'/);
assert.match(tactics, /label: 'Ritmo'/);

console.log('subtab-pages-test: PASS');
