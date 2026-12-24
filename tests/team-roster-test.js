// Rose avversarie dalla pagina Lega: link squadra, rotta dedicata,
// stessa pagina rosa con filtro/ordinamento e ritorno dalla scheda.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { teamRosterHref } from '../src/ui/pages/roster.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const league = read('src/ui/pages/league.js');
const roster = read('src/ui/pages/roster.js');
const player = read('src/ui/pages/player.js');
const app = read('src/ui/app.js');
const css = read('assets/css/season.css');

assert.equal(teamRosterHref('team 1'), '#/squadra/team%201');
assert.match(league, /teamRosterLink\(row\.team, row\)/, 'classifica linka la rosa');
assert.match(league, /Vedi la rosa di/, 'link squadra con etichetta accessibile');
assert.match(app, /id === 'squadra'/, 'rotta squadra presente');
assert.match(app, /renderRoster\(root, context, decodeURIComponent\(param\)\)/, 'rotta usa la pagina rosa');
assert.match(roster, /ctx\.state\.teams\.find/, 'rosa cercata per id squadra');
assert.match(roster, /Rosa avversaria/, 'rosa avversaria dichiarata');
assert.match(roster, /Filtro per ruolo/, 'filtro ruoli riusato');
assert.match(roster, /aria-sort/, 'ordinamento colonne riusato');
assert.match(roster, /#\/giocatore\//, 'giocatori linkati alla scheda');
assert.match(player, /teamRosterHref\(team\.id\)/, 'scheda avversaria torna alla sua rosa');
assert.match(css, /\.team-roster-link \{[^}]*min-height: 44px/, 'link squadra target 44px');

console.log('team-roster-test: PASS');
