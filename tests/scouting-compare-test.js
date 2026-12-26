// Scouting storico avversarie + confronto giocatori.
// Esegui: node tests/scouting-compare-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { ensureSeason, recordFixtureResult, standings } from '../src/engine/season.js';
import { simulateMatch } from '../src/engine/match-engine.js';
import { buildSeasonArchive } from '../src/engine/hall-of-fame.js';
import {
  opponentScoutingHistory, snapshotSeasonTendencies, tendenciesFromFixtures,
} from '../src/engine/scouting.js';
import {
  comparablePlayers, comparePlayers, defaultComparePartner,
} from '../src/engine/player-compare.js';
import { playerTradeValue } from '../src/engine/market.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Tendenze dai box score veri di una stagione simulata.
const state = ensureSeason(createCareer({ seed: 'scouting-compare' }));
for (const fixture of state.schedule.filter((item) => item.stage === 'regular')) {
  const home = state.teams.find((team) => team.id === fixture.homeId);
  const away = state.teams.find((team) => team.id === fixture.awayId);
  recordFixtureResult(state, fixture, simulateMatch(home, away, { seed: fixture.seed }));
}
const cpu = state.teams.find((team) => !team.isUser);
const tendencies = tendenciesFromFixtures(state.schedule, cpu.id);
assert.equal(tendencies.games, 17, '17 partite regolari nelle tendenze');
assert.ok(tendencies.passShare >= 30 && tendencies.passShare <= 75, 'quota passaggi plausibile');
assert.ok(tendencies.pointsForPerGame > 5 && tendencies.pointsForPerGame < 45);
assert.equal(tendencies.wins + tendencies.losses + tendencies.ties, 17);

// Snapshot archivio: tutte le squadre, tattiche incluse, salvabile.
const snapshot = snapshotSeasonTendencies(state);
assert.equal(Object.keys(snapshot).length, 32, 'snapshot per 32 squadre');
assert.ok(snapshot[cpu.id].tactics?.offense, 'tattiche nello snapshot');
const archive = buildSeasonArchive(state, { standingsRows: standings(state) });
assert.ok(archive.teamTendencies[cpu.id], 'archivio stagione contiene le tendenze');
JSON.parse(JSON.stringify(archive));

// Storico: stagione corrente in corso + passata archiviata + vecchia
// senza dati segnalata, mai inventata.
state.history = [
  { season: state.season - 2, championId: cpu.id },
  { season: state.season - 1, championId: cpu.id, teamTendencies: { [cpu.id]: { ...tendencies, passShare: 40, pointsForPerGame: 18, pointsAgainstPerGame: 26, tactics: { offense: 'run', defense: 'runStop', tempo: 'slow', fourthDown: 'conservative' } } } },
];
const history = opponentScoutingHistory(state, cpu.id);
assert.equal(history.rows.length, 2, 'corrente + archiviata con dati');
assert.equal(history.rows[0].inProgress, true);
assert.equal(history.rows[1].season, state.season - 1);
assert.deepEqual(history.missingSeasons, [state.season - 2], 'stagione senza dati segnalata');
assert.ok(history.summary.seasons === 2 && history.summary.games === 34);
assert.equal(typeof history.summary.passShareTrend, 'number', 'trend calcolato');
assert.ok(['Passaggio', 'Corsa e controllo', 'Equilibrata'].includes(history.summary.identity));

// Confronto giocatori: righe, vincitori per voce, età/stipendio al
// contrario (meno e meglio), statistiche solo se registrate.
const user = state.teams.find((team) => team.isUser);
const mine = [...user.roster].sort((a, b) => b.overall - a.overall)[0];
const partnerId = defaultComparePartner(state, mine.id);
assert.ok(partnerId && partnerId !== mine.id, 'alternativa stesso ruolo trovata');
const partner = comparablePlayers(state).find((entry) => entry.player.id === partnerId);
assert.equal(partner.player.role, mine.role);
assert.notEqual(partner.team.id, user.id, 'alternativa di altra squadra di default');
const comparison = comparePlayers(state, mine.id, partnerId);
assert.ok(comparison.rows.length >= 14, 'voci base del confronto');
const overallRow = comparison.rows.find((row) => row.field === 'overall');
assert.equal(overallRow.left.value, mine.overall);
const ageRow = comparison.rows.find((row) => row.field === 'age');
if (mine.age !== partner.player.age) {
  assert.equal(ageRow.winner, mine.age < partner.player.age ? 'left' : 'right',
    'piu giovane vince la voce eta');
}
assert.equal(comparison.score.left + comparison.score.right,
  comparison.rows.filter((row) => row.winner).length, 'punteggio voci coerente');
assert.equal(comparePlayers(state, mine.id, 'inesistente'), null);

// Regressione valore di scambio con state (stesso esempio della
// ricerca per ruolo): QB 90, 27 anni, 12 M€ x 3 anni, nel 2035
// (base 2026, tre gradini cap): 79,5 senza state, 84,9 vero. La
// riga «Valore di scambio» del confronto deve mostrare 84,9.
const steppedPlayer = {
  id: 'stepped-qb', name: 'Quarto Gradino', role: 'QB', age: 27,
  overall: 90, potential: 91,
  contract: {
    salary: 12, baseSalary: 12, yearsLeft: 3, type: 'veteran',
    guaranteedPct: 0.4, bonusProration: [],
  },
};
const partnerPlayer = {
  ...steppedPlayer, id: 'partner-qb', name: 'Partner', overall: 85, potential: 86,
};
const steppedState = {
  season: 2035,
  economy: { baseSeason: 2026, priceRegime: 'full' },
  userTeamId: 'team-a',
  teams: [
    {
      id: 'team-a', city: 'Alfa', name: 'Bulls', isUser: true,
      roster: [partnerPlayer], practiceSquad: [],
    },
    {
      id: 'team-b', city: 'Beta', name: 'Wolves', isUser: false,
      roster: [steppedPlayer], practiceSquad: [],
    },
  ],
  freeAgents: [],
};
assert.equal(playerTradeValue(steppedPlayer), 79.5,
  'esempio: valore senza state (vecchio mostrato)');
assert.equal(playerTradeValue(steppedPlayer, steppedState), 84.9,
  'esempio: valore vero del motore con state');
const steppedComparison = comparePlayers(steppedState, 'stepped-qb', 'partner-qb');
const tradeValueRow = steppedComparison.rows.find((row) => row.field === 'tradeValue');
assert.equal(tradeValueRow.label, 'Valore di scambio');
assert.equal(tradeValueRow.left.value, 84.9,
  'confronto: valore di scambio con state');
assert.equal(tradeValueRow.left.label, '84.9',
  'confronto: etichetta valore di scambio con state');

// UI: selettore CPU + scouting storico in Tattiche, confronto in
// scheda/rosa/scambi/rinnovi.
const tactics = read('src/ui/pages/tactics.js');
assert.match(tactics, /Scouting storico/, 'card scouting storico');
assert.match(tactics, /Squadra da scoutare/, 'selettore squadra CPU');
assert.match(tactics, /opponentScoutingHistory/, 'storico dal motore');
const market = read('src/ui/pages/market.js');
assert.match(market, /Confronta i due giocatori affiancati/, 'confronto nel builder scambi');
assert.match(market, /'Confronta'\)/, 'confronto nelle offerte, label corta che non si taglia');
assert.match(read('src/ui/pages/player.js'), /Confronta con un altro giocatore/);
assert.match(read('src/ui/pages/roster.js'), /Confronta giocatori/);
assert.match(read('src/ui/components/renewal-dialog.js'), /migliore alternativa del ruolo/);
const compareUi = read('src/ui/components/player-compare.js');
assert.match(compareUi, /compare-table/, 'tabella affiancata');
assert.match(compareUi, /aria-haspopup/, 'pulsante dichiara la modale');
// QA visiva 2026-12-18: il nome in testa alla modale è un link vero;
// passarlo come testo a el() stampava l'URL intero al posto del nome.
assert.doesNotMatch(compareUi, /el\('h4', null, link\)/, 'nome confronto non stampato come URL');
assert.match(compareUi, /heading\.append\(link\)/, 'link nome confronto appeso al titolo');
const css = read('assets/css/management.css');
assert.match(css, /\.compare-heads/, 'teste affiancate');
assert.match(css, /\.scouting-table/, 'tabella scouting');
// Ridisegno 2026-12-18: 6 colonne raggruppate, niente scroll
// orizzontale a 1280/1024 (via min-width e contenitore scorrevole).
assert.match(tactics, /'Attacco', '% pass/, 'colonna attacco raggruppata');
assert.match(tactics, /'Difesa', 'recuperi/, 'colonna difesa raggruppata');
assert.doesNotMatch(tactics, /scouting-scroll/, 'niente contenitore scorrevole scouting');
assert.match(css, /\.scouting-table \{ table-layout: fixed; \}/, 'larghezze fisse scouting');
assert.doesNotMatch(css, /\.scouting-table \{ min-width/, 'niente min-width scouting');

console.log('scouting-compare-test: PASS');
