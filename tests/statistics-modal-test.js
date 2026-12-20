// Esegui: node tests/statistics-modal-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { seasonLeaders } from '../src/ui/pages/statistics.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [page, css] = await Promise.all([
  read('../src/ui/pages/statistics.js'), read('../assets/css/season.css'),
]);

// Lista completa: senza limite tornano tutti i giocatori con valore > 0,
// ordinati; con limite resta la top 5 della card.
const state = {
  teams: [{
    name: 'Waves',
    roster: Array.from({ length: 12 }, (_, i) => ({
      id: `p${i}`, name: `Giocatore ${i}`, seasonStats: { passYards: i * 100 }, regularSeasonStats: { passYards: i * 50 }, playoffStats: { passYards: i * 50 },
    })),
  }],
};
assert.equal(seasonLeaders(state, 'passYards').length, 5);
const full = seasonLeaders(state, 'passYards', Number.POSITIVE_INFINITY);
assert.equal(full.length, 11);
assert.equal(full[0].value, 1100);
assert.equal(full.at(-1).value, 100);

// Ogni card ha il bottone Dettaglio che apre la modale con la lista completa.
assert.match(page, /leader-detail-button/);
assert.match(page, /aria-haspopup', 'dialog'/);
assert.match(page, /seasonLeaders\(ctx\.state, field, Number\.POSITIVE_INFINITY, id\)/);
assert.equal(seasonLeaders(state, 'passYards', 5, 'playoffs')[0].value, 550);

// Modale accessibile: dialog nativo, showModal, Esc, focus trap, focus
// riportato al pulsante di apertura, chiusura da sfondo e da bottone.
assert.match(page, /el\('dialog', 'leader-dialog'\)/);
assert.match(page, /aria-labelledby', 'leader-dialog-title'/);
assert.match(page, /dialog\.showModal\(\)/);
assert.match(page, /event\.key === 'Escape'/);
assert.match(page, /event\.key !== 'Tab'/);
assert.match(page, /opener\?\.focus\(\)/);
assert.match(page, /event\.target === dialog/);

// Griglia: una colonna mobile, due tablet, tre desktop.
assert.match(css, /\.leader-grid \{ display: grid;/);
assert.match(css, /@media \(min-width: 760px\) \{\s*\.leader-grid \{ grid-template-columns: repeat\(2,/);
assert.match(css, /@media \(min-width: 1100px\) \{\s*\.leader-grid \{ grid-template-columns: repeat\(3,/);
assert.match(css, /\.leader-dialog::backdrop/);
// Leader a tabella, niente liste puntate/numerate in Statistiche:
// #, giocatore, squadra con logo (teamBadge) accanto al nome, valore.
assert.doesNotMatch(page, /leader-list|el\('ol'/);
assert.match(page, /function leaderTable\(rows, categoryLabel\)/);
assert.match(page, /'data-table leader-table'/);
assert.match(page, /teamLink\.append\(teamBadge\(row\.team\)\)/);
assert.match(page, /\['#', 'numeric'\], \['Giocatore', null\], \['Squadra', null\], \['Val\.', 'numeric'\]/);
assert.match(css, /\.leader-table \{/);
assert.match(css, /\.leader-table \.team-badge \{/);
console.log('statistics-modal-test: PASS');
