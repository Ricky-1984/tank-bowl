// Ricerca scambi per ruolo in tutta la lega (Scambi → Proponi):
// helper puro su carriera vera + aggancio UI nel builder esistente.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { playerTradeValue } from '../src/engine/market.js';
import { offerPlayerStatus, previousDraftRows, tradeRoleSearchResults } from '../src/ui/pages/market.js';
import { starterIds } from '../src/engine/management.js';

const state = createCareer({ seed: 'trade-role-search' });
const user = state.teams.find((team) => team.isUser);

// Tutta la lega tranne la propria rosa: 31 squadre x 53.
const all = tradeRoleSearchResults(state, {});
assert.equal(all.length, 31 * 53, 'tutti i giocatori delle altre 31 squadre');
assert.equal(new Set(all.map((row) => row.team.id)).size, 31, '31 squadre rappresentate');
assert.ok(all.every((row) => row.team.id !== user.id && !row.team.isUser),
  'mai giocatori della propria rosa');
assert.ok(all.every((row) => row.team.roster.includes(row.player)),
  'ogni riga punta al giocatore nella rosa della sua squadra');
assert.ok(all.every((row) => row.value === playerTradeValue(row.player, state)),
  'valore mostrato = valore di scambio del motore (con state)');

// Ordinamento di default per valore decrescente, deterministico.
for (let i = 1; i < all.length; i++) {
  assert.ok(all[i - 1].value >= all[i].value, 'valore decrescente');
}
assert.deepEqual(
  tradeRoleSearchResults(state, {}).map((row) => row.player.id),
  all.map((row) => row.player.id),
  'stesso input, stesso ordine',
);

// Filtro ruolo: solo quel ruolo, da più squadre (non una alla volta).
for (const role of ['QB', 'WR', 'OL', 'CB', 'K']) {
  const rows = tradeRoleSearchResults(state, { role });
  const expected = state.teams.filter((team) => !team.isUser)
    .reduce((sum, team) => sum + team.roster.filter((p) => p.role === role).length, 0);
  assert.equal(rows.length, expected, `${role}: tutti i ${role} in lega`);
  assert.ok(rows.every((row) => row.player.role === role), `${role}: solo ${role}`);
  assert.ok(new Set(rows.map((row) => row.team.id)).size > 20,
    `${role}: opportunità da tutta la lega, non da una squadra`);
}

// Ricerca testo su nome e su squadra, combinata col ruolo.
const sample = all[0];
const byName = tradeRoleSearchResults(state, { query: sample.player.name });
assert.ok(byName.some((row) => row.player.id === sample.player.id), 'ricerca per nome');
assert.ok(byName.every((row) => row.player.name === sample.player.name));
const byTeam = tradeRoleSearchResults(state, { role: 'WR', query: sample.team.city });
assert.ok(byTeam.length > 0 && byTeam.every((row) => row.player.role === 'WR'
  && `${row.team.city} ${row.team.name}`.toLowerCase().includes(sample.team.city.toLowerCase())),
  'ruolo + squadra insieme');
assert.equal(tradeRoleSearchResults(state, { query: 'zzz-inesistente' }).length, 0,
  'nessun risultato resta vuoto, senza errori');

// Ordinamenti alternativi coerenti con le colonne del builder.
const youngest = tradeRoleSearchResults(state, { role: 'RB', sort: 'eta' });
assert.ok(youngest.every((row, i) => i === 0 || youngest[i - 1].player.age <= row.player.age),
  'più giovani prima');
const cheapest = tradeRoleSearchResults(state, { role: 'WR', sort: 'stipendio' });
assert.ok(cheapest.every((row, i) => i === 0
  || (cheapest[i - 1].player.contract?.salary ?? 0) <= (row.player.contract?.salary ?? 0)),
  'stipendio basso prima');
const expiring = tradeRoleSearchResults(state, { role: 'TE', sort: 'contratto' });
assert.ok(expiring.every((row, i) => i === 0
  || (expiring[i - 1].player.contract?.yearsLeft ?? 0) <= (row.player.contract?.yearsLeft ?? 0)),
  'contratto breve prima');
const best = tradeRoleSearchResults(state, { role: 'QB', sort: 'overall' });
assert.ok(best.every((row, i) => i === 0 || best[i - 1].player.overall >= row.player.overall),
  'overall decrescente');
assert.deepEqual(
  tradeRoleSearchResults(state, { role: 'QB', sort: 'ignoto' }).map((row) => row.player.id),
  tradeRoleSearchResults(state, { role: 'QB' }).map((row) => row.player.id),
  'ordinamento ignoto ricade sul valore');

// Regressione valori con state (correzione sorella Offerte
// ricevute): con un gradino economia attivo il prezzo di mercato
// indicizzato cambia il valore vero del motore; ricerca per ruolo
// e draft precedente devono mostrare quello, non il valore senza
// state. Esempio dichiarato: QB 90, 27 anni, 12 M€ x 3 anni, nel
// 2035 (base 2026, tre gradini cap): 88,2 senza state, 86,9 vero con premio scarsità graduale.
const steppedPlayer = {
  id: 'stepped-qb', name: 'Quarto Gradino', role: 'QB', age: 27,
  overall: 90, potential: 91,
  contract: {
    salary: 12, baseSalary: 12, yearsLeft: 3, type: 'veteran',
    guaranteedPct: 0.4, bonusProration: [],
  },
};
const steppedState = {
  season: 2035,
  economy: { baseSeason: 2026, priceRegime: 'full' },
  userTeamId: 'team-a',
  teams: [
    { id: 'team-a', city: 'Alfa', name: 'Bulls', isUser: true, roster: [], practiceSquad: [] },
    {
      id: 'team-b', city: 'Beta', name: 'Wolves', isUser: false,
      roster: [steppedPlayer], practiceSquad: [],
    },
  ],
  freeAgents: [],
  draft: {
    year: 2034,
    prospects: [{ id: 'stepped-qb', name: 'Quarto Gradino', role: 'QB' }],
    picks: [{
      overallPick: 1, round: 1, ownerTeamId: 'team-b',
      prospectId: 'stepped-qb', prospectName: 'Quarto Gradino',
    }],
  },
};
assert.equal(playerTradeValue(steppedPlayer), 88.2,
  'esempio: valore senza state (vecchio mostrato)');
assert.equal(playerTradeValue(steppedPlayer, steppedState), 86.9,
  'esempio: valore vero del motore con state');
assert.equal(
  tradeRoleSearchResults(steppedState, { role: 'QB' })[0].value, 86.9,
  'ricerca per ruolo mostra il valore con state');
assert.equal(previousDraftRows(steppedState)[0].currentValue, 86.9,
  'draft precedente mostra il valore attuale con state');

// Aggancio UI: sezione prima della scelta squadra, dentro il passo
// 1 mobile, click che prepara «Loro danno» senza inviare nulla.
const page = readFileSync(new URL('../src/ui/pages/market.js', import.meta.url), 'utf8');
assert.match(page, /Cerca prima per ruolo · tutta la lega/);
assert.match(page, /builder\.insertBefore\(roleSearch, toolbar\)/,
  'ricerca per ruolo prima del menu squadra');
assert.match(page, /'1 · Ruolo\/Squadra'/, 'passo 1 mobile rinominato, 4 passi intatti');
assert.match(page, /\.trade-builder\[data-step="2"\] \.trade-role-search/,
  'su mobile la ricerca resta nel passo 1');
assert.match(page, /teamBadge\(owner\)/, 'logo e nome squadra in riga');
assert.match(page, /contratto \$\{yearsLeft\}/, 'contratto in riga');
assert.match(page, /pickLeaguePlayer\(player, owner\)/);
assert.match(page, /teamSelect\.value = owner\.id/, 'click seleziona la squadra');
assert.match(page, /receivePlayerId = player\.id/, 'click prepara Loro danno');
assert.match(page, /nessuno scambio è stato inviato/, 'invio mai automatico, detto in chiaro');
assert.match(page, /Vai a «Tu dai»/, 'prossimo passo esplicito');
assert.match(page, /roleSearchList\.scrollTop = scrollTop/, 'scroll lista preservato');
assert.doesNotMatch(page, /pickLeaguePlayer[\s\S]{0,900}executeTrade/,
  'il click di ricerca non esegue mai lo scambio');

// Builder scambi (ordinamento, aria-label e valore in riga): i tre
// punti DOM passano state come il motore; nessun playerTradeValue
// senza state resta nella pagina Mercato.
assert.match(page, /valore: \(a, b\) => playerTradeValue\(b, state\) - playerTradeValue\(a, state\)/,
  'builder: ordinamento per valore con state');
assert.match(page, /valore \$\{playerTradeValue\(player, state\)\}/,
  'builder: aria-label con state');
assert.match(page, /String\(playerTradeValue\(player, state\)\)/,
  'builder: valore mostrato in riga con state');
assert.doesNotMatch(page, /playerTradeValue\((player|a|b)\)/,
  'nessun valore di scambio senza state in market.js');

// Offerte ricevute: titolare o riserva a colpo d'occhio, stessa
// fonte di Rosa/Formazione (depthChart), su entrambi i lati.
const userStarters = starterIds(user);
const myStarter = user.roster.find((player) => userStarters.has(player.id));
const myReserve = user.roster.find((player) => !userStarters.has(player.id));
assert.equal(offerPlayerStatus(user, myStarter, { own: true }).starter, true);
assert.match(offerPlayerStatus(user, myStarter, { own: true }).label,
  new RegExp(`^★ Titolare tuo · ${myStarter.role}\\d+$`));
assert.equal(offerPlayerStatus(user, myReserve, { own: true }).starter, false);
assert.match(offerPlayerStatus(user, myReserve, { own: true }).label,
  new RegExp(`^Riserva tuo · \\d+° ${myReserve.role} in rosa$`));
const other = state.teams.find((team) => !team.isUser);
const theirStarter = other.roster.find((player) => starterIds(other).has(player.id));
assert.match(offerPlayerStatus(other, theirStarter).label, /^★ Titolare da loro · /);
assert.equal(offerPlayerStatus(null, myStarter), null);
assert.match(page, /market-offer-status/);
assert.match(page, /offerSide\('Dai'[\s\S]{0,120}0, true\)/);

console.log('trade-role-search-test PASS · 1643 giocatori, 31 squadre, filtri/ordinamenti/UI');
