// Test rosa: filtro ruoli, pagina giocatore, icone e pool nomi.
// Esegui: node tests/roster-player-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIRST_NAMES, LAST_NAMES } from '../src/data/names.js';
import { generateRoster, teamRatings } from '../src/engine/team-generator.js';
import { migrateRatings } from '../src/state/save-load.js';
import { createCareer } from '../src/state/game-state.js';
import { playerAvatarSvg, playerNumber } from '../src/ui/components/player-avatar.js';
import { findPlayer, playerSeasonStats } from '../src/ui/pages/player.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const rosterPage = read('src/ui/pages/roster.js');
const app = read('src/ui/app.js');
const style = read('assets/css/style.css');

// Pool almeno doppio rispetto ai precedenti 229 nomi e 429 cognomi,
// senza duplicati interni.
assert.ok(FIRST_NAMES.length >= 458, `nomi: ${FIRST_NAMES.length}`);
assert.ok(LAST_NAMES.length >= 858, `cognomi: ${LAST_NAMES.length}`);
assert.equal(new Set(FIRST_NAMES).size, FIRST_NAMES.length);
assert.equal(new Set(LAST_NAMES).size, LAST_NAMES.length);

// In ogni rosa cognomi, nomi completi e numeri sono unici.
for (let seed = 0; seed < 40; seed++) {
  const roster = generateRoster(`test-${seed}`);
  assert.equal(roster.length, 53);
  assert.equal(new Set(roster.map((p) => p.lastName)).size, 53, `cognomi duplicati seed ${seed}`);
  assert.equal(new Set(roster.map((p) => p.name)).size, 53, `nomi duplicati seed ${seed}`);
  assert.equal(new Set(roster.map((p) => p.number)).size, 53, `numeri duplicati seed ${seed}`);
  for (const player of roster) {
    assert.ok(player.number >= 1 && player.number <= 99);
    assert.ok(player.overall >= 50 && player.overall <= 97, `overall ${player.overall}`);
    assert.ok(player.potential >= player.overall && player.potential <= 99);
    assert.ok(player.appearance);
    assert.ok(['corti', 'lunghi', 'ricci', 'rasati'].includes(player.appearance.hairStyle));
  }
}

// Icona SVG personalizzata e accessibile; vecchi salvataggi senza appearance/number.
const state = createCareer();
const team = state.teams[0];
const player = team.roster[0];
const svg = playerAvatarSvg(player, team, { decorative: false });
assert.match(svg, /role="img"/);
assert.match(svg, new RegExp(`numero ${player.number}`));
assert.match(svg, new RegExp(team.color.replace('#', '#'), 'i'));
assert.match(playerAvatarSvg(player, team), /aria-hidden="true"/);
const legacy = { id: 'QB-vecchio', name: 'Vecchio Salvataggio', role: 'QB' };
assert.ok(playerNumber(legacy) >= 1);
assert.match(playerAvatarSvg(legacy, team), /<svg/);
const variants = new Set(team.roster.map((candidate) => playerAvatarSvg(candidate, team)));
assert.ok(variants.size >= 45, `icone troppo simili: ${variants.size}`);

// Filtro, link e rotta pagina personale.
assert.match(rosterPage, /Filtro per ruolo/);
assert.match(rosterPage, /button\.addEventListener\('click'/);
assert.match(rosterPage, /aria-live', 'polite'/);
assert.match(rosterPage, /#\/giocatore\//);
assert.doesNotMatch(rosterPage, /playerAvatar/, 'niente icone nell elenco Rosa');
assert.match(app, /id === 'giocatore'/);
assert.match(app, /renderPlayer/);
assert.match(style, /\.player-avatar \{ width: 44px/);
assert.match(style, /\.player-profile-header \.player-avatar \{ width: 128px/);
assert.equal(findPlayer(state, player.id).player.id, player.id);
assert.equal(findPlayer(state, 'inesistente'), null);

// Scheda giocatore: una sola card descrizione/valore e statistiche
// stagionali sotto, senza passare dalla pagina generale Statistiche.
const playerPage = read('src/ui/pages/player.js');
assert.match(playerPage, /description-value-list/);
assert.match(playerPage, /Statistiche stagione/);
assert.match(playerPage, /Nessuna statistica registrata finora/);
assert.match(style, /\.description-value-row \{[^}]*justify-content: space-between/);
assert.match(style, /\.description-value-row dd \{[^}]*text-align: right/);
assert.doesNotMatch(style, /\.player-facts \{ display: grid/);
const qbStats = playerSeasonStats({ role: 'QB' });
assert.equal(qbStats.hasRecordedStats, false);
assert.ok(qbStats.rows.some(([label, value]) => label === 'Yard passate' && value === 0));
const recordedStats = playerSeasonStats({
  role: 'WR',
  seasonStats: { games: 4, receptions: 21, receivingYards: 318, receivingTouchdowns: 3 },
});
assert.equal(recordedStats.hasRecordedStats, true);
assert.deepEqual(
  recordedStats.rows.find(([label]) => label === 'Yard ricevute'),
  ['Yard ricevute', 318],
);

console.log(`OK rosa: ${FIRST_NAMES.length} nomi, ${LAST_NAMES.length} cognomi, filtro ruoli, pagina giocatore, icone casco`);

// Overall squadra su scala 1-100 e migrazione vecchi salvataggi 1-20.
for (const team of state.teams) {
  const overall = teamRatings(team).overall;
  assert.ok(overall >= 60 && overall <= 85, `overall squadra ${overall}`);
}
const migrated = migrateRatings({ teams: [{ roster: [{ overall: 9, potential: 13 }] }] });
assert.equal(migrated.teams[0].roster[0].overall, 68);
assert.equal(migrated.teams[0].roster[0].potential, 84);

// Colonne ordinabili: ordinamento puro asc/desc, testo e numeri,
// filtro ruoli compatibile, aria-sort e pulsanti intestazione.
const { sortPlayers, ROSTER_COLUMNS } = await import('../src/ui/pages/roster.js');
assert.equal(ROSTER_COLUMNS.length, 10); // + Potenziale dopo Overall, Salario dopo Potenziale
const sample = [
  { name: 'Zeno Bianchi', role: 'QB', age: 30, overall: 80, potential: 82, morale: 70, personality: 'Leader', contract: { salary: 9.5 } },
  { name: 'Alba Conti', role: 'WR', age: 22, overall: 90, potential: 95, morale: 60, personality: 'Freddo', contract: { salary: 3.2 } },
  { name: 'Marco Dini', role: 'QB', age: 25, overall: 80, potential: 88, morale: 85, personality: 'Leader', contract: { salary: 5.1 } },
];
assert.deepEqual(sortPlayers(sample, 'overall', 'desc').map((p) => p.name),
  ['Alba Conti', 'Marco Dini', 'Zeno Bianchi']); // pari overall: nome
assert.deepEqual(sortPlayers(sample, 'overall', 'asc').map((p) => p.name),
  ['Marco Dini', 'Zeno Bianchi', 'Alba Conti']);
assert.deepEqual(sortPlayers(sample, 'age', 'asc').map((p) => p.age), [22, 25, 30]);
assert.deepEqual(sortPlayers(sample, 'name', 'desc').map((p) => p.name),
  ['Zeno Bianchi', 'Marco Dini', 'Alba Conti']);
assert.deepEqual(
  sortPlayers(sample.filter((p) => p.role === 'QB'), 'morale', 'desc').map((p) => p.name),
  ['Marco Dini', 'Zeno Bianchi']);
assert.deepEqual(sortPlayers(sample, 'salary', 'desc').map((p) => p.name),
  ['Zeno Bianchi', 'Marco Dini', 'Alba Conti']);
assert.deepEqual(sortPlayers(sample, 'potential', 'desc').map((p) => p.name),
  ['Alba Conti', 'Marco Dini', 'Zeno Bianchi']);
assert.match(rosterPage, /label: 'Potenziale'/);
assert.match(rosterPage, /potentialTooltip\(\s*player, potentialEstimate\(team, player\)/);
assert.match(read('src/ui/pages/finances.js'), /\['Potenziale', 'contracts-center', 'Pot\.'\]/);
assert.match(read('src/ui/pages/finances.js'), /potentialTooltip\(/);
assert.match(read('src/ui/components/info-tooltip.js'), /Potenziale stimato: \$\{range\}/);
assert.match(rosterPage, /label: 'Salario'/);
assert.match(rosterPage, /formatMoney\(player\.contract\?\.salary/);
assert.match(playerPage, /Sposta in practice squad/);
assert.match(playerPage, /Taglia giocatore/);
assert.match(playerPage, /Promuovi in rosa/);
assert.match(playerPage, /showConfirmDialog/);
assert.match(read('assets/css/mobile.css'), /roster-table th:nth-child\(n\+7\)/);
assert.match(rosterPage, /aria-sort/);
assert.match(rosterPage, /sort-button/);
assert.match(rosterPage, /button\.type = 'button'/);
assert.match(style, /\.sort-button \{[^}]*min-height: 44px/);
console.log('OK colonne rosa ordinabili asc/desc con aria-sort');
