// Test practice squad in stagione: firma free agent (max 8),
// promozione con taglio rosa, rilascio, offerte CPU con indennizzo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { payroll } from '../src/engine/finances.js';
import {
  PRACTICE_SQUAD_LIMIT, acceptPracticeOffer, cutPlayer, dismissPracticeOffer,
  ensureInSeasonFreeAgents, practiceContractSalary, practiceSquadOffers,
  promotePracticePlayer, releasePracticePlayer, signFreeAgentToPracticeSquad,
} from '../src/engine/market.js';

const state = createCareer({ seed: 'practice-in-stagione' });
const user = state.teams[0];
assert.equal(state.phase, 'regular');
assert.equal(user.roster.length, 53);
assert.equal(user.practiceSquad.length, 0);

// Pool svincolati disponibile anche a inizio carriera, per ruolo.
ensureInSeasonFreeAgents(state);
for (const role of ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'K', 'P', 'LS']) {
  assert.ok(state.freeAgents.filter((p) => p.role === role).length >= 5,
    `pool free agent coperto: ${role}`);
}
assert.equal(new Set(state.freeAgents.map((p) => p.id)).size, state.freeAgents.length,
  'id free agent unici');

// Firma in practice squad durante la stagione, costo ridotto.
const cashBefore = user.finance.cash;
const target = [...state.freeAgents].sort((a, b) => b.overall - a.overall)[0];
const signed = signFreeAgentToPracticeSquad(state, 'user', target.id);
assert.equal(signed.ok, true, signed.reason);
assert.equal(user.practiceSquad.length, 1);
assert.equal(user.roster.length, 53, 'la firma practice non tocca la rosa');
assert.equal(signed.player.contract.type, 'practice');
assert.equal(signed.salary, practiceContractSalary(signed.player));
assert.ok(user.finance.cash < cashBefore, 'bonus firma addebitato');
assert.ok(!state.freeAgents.some((p) => p.id === target.id), 'firmato fuori dal pool');
assert.ok(payroll(user) >= signed.salary, 'contratto practice nel monte stipendi');

// Riempi fino a 8: la nona firma viene rifiutata.
let guard = 0;
while (user.practiceSquad.length < PRACTICE_SQUAD_LIMIT && guard++ < 20) {
  const next = state.freeAgents[0];
  assert.equal(signFreeAgentToPracticeSquad(state, 'user', next.id).ok, true);
}
assert.equal(user.practiceSquad.length, 8);
const ninth = signFreeAgentToPracticeSquad(state, 'user', state.freeAgents[0].id);
assert.equal(ninth.ok, false);
assert.match(ninth.reason, /piena/);

// Promozione a rosa piena: rifiutata con motivo chiaro; dopo un
// taglio rosa (non sotto i minimi di ruolo) la promozione riesce.
const promoteId = user.practiceSquad[0].id;
const blocked = promotePracticePlayer(state, 'user', promoteId);
assert.equal(blocked.ok, false);
assert.match(blocked.reason, /taglia un giocatore/);
const solePunter = user.roster.find((p) => p.role === 'P');
const cutBlocked = cutPlayer(state, 'user', solePunter.id);
if (user.roster.filter((p) => p.role === 'P').length <= 1) {
  assert.equal(cutBlocked.ok, false, 'mai tagliare sotto i minimi di ruolo');
}
const cuttable = [...user.roster]
  .filter((p) => user.roster.filter((c) => c.role === p.role).length > 3)
  .sort((a, b) => a.overall - b.overall)[0];
assert.equal(cutPlayer(state, 'user', cuttable.id).ok, true);
assert.equal(user.roster.length, 52);
assert.ok(state.freeAgents.some((p) => p.id === cuttable.id), 'tagliato diventa free agent');
const promoted = promotePracticePlayer(state, 'user', promoteId);
assert.equal(promoted.ok, true, promoted.reason);
assert.equal(user.roster.length, 53);
assert.equal(user.practiceSquad.length, 7);
assert.equal(promoted.player.contract.type, 'veteran');

// Taglio dalla practice squad: torna free agent, posto liberato.
const releaseId = user.practiceSquad[0].id;
assert.equal(releasePracticePlayer(state, 'user', releaseId).ok, true);
assert.equal(user.practiceSquad.length, 6);
assert.ok(state.freeAgents.some((p) => p.id === releaseId));

// Offerte CPU: rifiuto le nasconde, accettazione sposta il
// giocatore alla CPU e incassa l'indennizzo.
for (const player of user.practiceSquad) player.overall = Math.max(player.overall, 78);
let offers = [];
for (let week = 1; week <= 18 && !offers.length; week++) {
  state.week = week;
  offers = practiceSquadOffers(state);
}
assert.ok(offers.length >= 1, 'almeno un’offerta CPU in stagione');
const rejected = offers[0];
assert.equal(dismissPracticeOffer(state, rejected).ok, true);
assert.ok(!practiceSquadOffers(state).some((offer) => offer.id === rejected.id),
  'offerta rifiutata non ricompare');
let accepted = null;
for (let week = 1; week <= 18 && !accepted; week++) {
  state.week = week;
  const [offer] = practiceSquadOffers(state);
  if (!offer) continue;
  const cash = user.finance.cash;
  const practiceBefore = user.practiceSquad.length;
  const result = acceptPracticeOffer(state, offer);
  assert.equal(result.ok, true, result.reason);
  assert.equal(user.practiceSquad.length, practiceBefore - 1);
  assert.ok(user.finance.cash > cash, 'indennizzo incassato');
  const cpu = state.teams.find((team) => team.id === offer.fromTeamId);
  assert.ok(cpu.roster.some((p) => p.id === offer.playerId), 'giocatore alla CPU');
  assert.ok(cpu.roster.length <= 53, 'rosa CPU entro il limite');
  accepted = offer;
}
assert.ok(accepted, 'offerta CPU accettata con indennizzo');

// A cronaca in corso il mercato practice è bloccato.
state.liveMatch = { fixtureId: 'test' };
assert.equal(signFreeAgentToPracticeSquad(state, 'user', state.freeAgents[0].id).ok, false);
assert.equal(releasePracticePlayer(state, 'user', user.practiceSquad[0].id).ok, false);
delete state.liveMatch;

// UI Mercato: firma practice, promozione/taglio, offerte con rifiuto.
const marketPage = readFileSync(new URL('../src/ui/pages/market.js', import.meta.url), 'utf8');
assert.match(marketPage, /Firma free agent in practice squad/);
assert.match(marketPage, /Firma in practice/);
assert.match(marketPage, /signFreeAgentToPracticeSquad/);
assert.match(marketPage, /releasePracticePlayer/);
assert.match(marketPage, /Accetta indennizzo/);
assert.match(marketPage, /Rifiuta/);
assert.match(marketPage, /Vai a Tagli e practice/);

console.log('practice-squad-test PASS · firma/promozione/taglio/offerte CPU in stagione');
