// Rinnovi a stagione in corso: ultimo anno di contratto, proposta
// con anni/stipendio, accettazione morale/età/overall, bonus in
// cassa, rifiuto con cooldown settimanale.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  proposeRenewal, renewalAcceptanceChance, renewalDemand, renewalEligible,
} from '../src/engine/market.js';

const state = createCareer({ seed: 'rinnovi-test' });
const team = state.teams[0];
assert.equal(state.phase, 'regular');

// Solo ultimo anno: chi ha più anni non è rinnovabile ora.
const locked = team.roster.find((p) => p.contract.yearsLeft > 2 || (p.contract.yearsLeft === 2 && !(p.overall >= 82 && p.age <= 28)));
assert.ok(locked);
assert.equal(renewalEligible(state, team, locked), false);
assert.equal(proposeRenewal(state, team.id, locked.id, { salary: 5, years: 2 }).ok, false);

// Richiesta e probabilità: morale alto e offerta piena aiutano,
// stella giovane sottopagata e morale basso penalizzano.
const star = { role: 'WR', overall: 92, potential: 95, age: 24, morale: 40, contract: { salary: 8, yearsLeft: 1, type: 'veteran' } };
const veteran = { role: 'WR', overall: 80, potential: 80, age: 34, morale: 85, contract: { salary: 3, yearsLeft: 1, type: 'veteran' } };
assert.ok(renewalDemand(star) > renewalDemand(veteran), 'stella giovane chiede più del veterano');
const cheapStar = renewalAcceptanceChance(star, { salary: renewalDemand(star) * 0.8, years: 4 });
const fullStar = renewalAcceptanceChance(star, { salary: renewalDemand(star) * 1.2, years: 2 });
assert.ok(fullStar > cheapStar + 0.3, 'offerta piena convince molto più dello sconto');
assert.ok(renewalAcceptanceChance(veteran, { salary: renewalDemand(veteran), years: 2 })
  > renewalAcceptanceChance({ ...veteran, morale: 35 }, { salary: renewalDemand(veteran), years: 2 }),
  'morale alto accetta più facilmente');

// Accettazione quasi certa con offerta generosa: contratto esteso
// oltre la stagione corrente, bonus in cassa, morale su.
const expiring = team.roster.find((p) => p.contract.yearsLeft <= 1)
  ?? Object.assign(team.roster[0], {});
expiring.contract.yearsLeft = 1;
expiring.morale = 85;
const cashBefore = team.finance.cash;
const demand = renewalDemand(expiring);
const accepted = proposeRenewal(state, team.id, expiring.id,
  { salary: Math.round(demand * 1.25 * 100) / 100, years: 3 });
assert.equal(accepted.ok, true);
assert.equal(accepted.accepted, true, 'offerta generosa accettata');
assert.equal(expiring.contract.yearsLeft, 4, '3 stagioni oltre quella corrente');
assert.ok(team.finance.cash < cashBefore, 'bonus firma pagato in cassa');
assert.ok(state.inbox.some((m) => m.title.includes('Rinnovo firmato')), 'inbox rinnovo');
assert.equal(renewalEligible(state, team, expiring), false, 'non più in scadenza');

// Rifiuto: offerta bassa a stella scontenta, morale giù, cooldown.
const unhappy = team.roster.find((p) => p.id !== expiring.id);
unhappy.contract = { salary: 6, yearsLeft: 1, type: 'veteran' };
unhappy.overall = 88; unhappy.age = 25; unhappy.morale = 38;
let rejected = null;
for (let week = 1; week <= 6 && !rejected; week++) {
  state.week = week;
  const result = proposeRenewal(state, team.id, unhappy.id,
    { salary: renewalDemand(unhappy) * 0.55, years: 4 });
  if (result.ok && !result.accepted) { rejected = result; break; }
  if (result.accepted) break;
}
assert.ok(rejected && !rejected.accepted, 'offerta bassa rifiutata');
assert.ok(unhappy.morale < 38, 'morale in calo dopo rifiuto');
const retry = proposeRenewal(state, team.id, unhappy.id,
  { salary: renewalDemand(unhappy) * 1.3, years: 2 });
assert.equal(retry.ok, false, 'cooldown: niente riprova stessa settimana');
state.week += 1;
state.calendar.date = unhappy.renewalRetryDate;
const nextWeek = proposeRenewal(state, team.id, unhappy.id,
  { salary: renewalDemand(unhappy) * 1.3, years: 2 });
assert.equal(nextWeek.ok, true, 'dopo tre giorni si riprova');

// Blocco a cronaca in corso.
const third = team.roster.find((p) => p.id !== expiring.id && p.id !== unhappy.id);
third.contract.yearsLeft = 1;
state.liveMatch = { fixtureId: 'x' };
assert.equal(proposeRenewal(state, team.id, third.id, { salary: 5, years: 2 }).ok, false);
delete state.liveMatch;

// UI: pulsante/modale in scheda e Finanze -> Contratti.
const dialog = readFileSync(new URL('../src/ui/components/renewal-dialog.js', import.meta.url), 'utf8');
const player = readFileSync(new URL('../src/ui/pages/player.js', import.meta.url), 'utf8');
const finances = readFileSync(new URL('../src/ui/pages/finances.js', import.meta.url), 'utf8');
assert.ok(dialog.includes('Proponi estensione') && dialog.includes('aria-haspopup'));
assert.ok(player.includes('renewalControl'), 'rinnovo da scheda giocatore');
assert.ok(finances.includes('renewalControl'), 'rinnovo da Finanze Contratti');


// Contratti user friendly: scadenze in evidenza, filtro/ricerca/
// ordinamento, tabella compatta e niente elenco sotto Staff.
{
  const marketCss = readFileSync(new URL('../assets/css/market.css', import.meta.url), 'utf8');
  assert.match(finances, /filter: null/, 'prima apertura: filtro scadenze automatico');
  assert.match(finances, /\['scadenza', `In scadenza/, 'filtro In scadenza con conteggio');
  assert.match(finances, /\['due-anni', `Entro 2 anni/, 'filtro entro 2 anni');
  assert.match(finances, /Cerca giocatore nei contratti/, 'ricerca nome/ruolo');
  assert.match(finances, /Ordina contratti/, 'ordinamento contratti');
  assert.match(finances, /contracts-table/, 'tabella contratti compatta');
  assert.match(finances, /Ultimo anno/, 'scadenza in chiaro');
  assert.match(finances, /starterIds\(team\)/, 'titolari contratti come in Rosa');
  assert.match(finances, /isStarter \? '★ ' : ''/, 'stellina accanto al nome titolare');
  assert.match(finances, /★ = titolare scelto/, 'legenda stellina contratti');
  assert.match(finances, /in scadenza\)` : 'Giocatori'/, 'conteggio scadenze nel tab');
  assert.doesNotMatch(finances, /staff\.append\(el\('h4', null, 'In scadenza'\)\)/,
    'niente elenco scadenze nascosto sotto Staff');
  assert.match(marketCss, /\.contracts-table tbody tr \{ height: 42px; \}/,
    'righe contratti compatte desktop');
  assert.match(marketCss, /\.contracts-stat\.is-urgent/, 'sintesi scadenze evidenziata');
}

console.log('renewal-test: PASS');
