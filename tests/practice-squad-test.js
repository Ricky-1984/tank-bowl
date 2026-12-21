// Test practice squad in stagione: firma free agent (max 10),
// promozione con taglio rosa, rilascio, offerte CPU con indennizzo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { payroll } from '../src/engine/finances.js';
import { PRACTICE_TRAINING_FACTOR, applyWeeklyManagement } from '../src/engine/management.js';
import {
  PRACTICE_SQUAD_LIMIT, acceptPracticeOffer, cutPlayer, dismissPracticeOffer,
  ensureInSeasonFreeAgents, freeAgentPoolTargets, maintainCpuRosters, practiceContractSalary, practiceSquadOffers,
  promotePracticePlayer, releasePracticePlayer, signFreeAgentToPracticeSquad,
} from '../src/engine/market.js';

const state = createCareer({ seed: 'practice-in-stagione' });
const user = state.teams[0];
assert.equal(state.phase, 'regular');
assert.equal(user.roster.length, 53);
assert.equal(user.practiceSquad.length, 0);

// Pool svincolati disponibile anche a inizio carriera, per ruolo.
ensureInSeasonFreeAgents(state);
for (const role of ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'K', 'P', 'LS']) {
  assert.ok(state.freeAgents.filter((p) => p.role === role).length >= 5,
    `pool free agent coperto: ${role}`);
}
assert.equal(new Set(state.freeAgents.map((p) => p.id)).size, state.freeAgents.length,
  'id free agent unici');
// Pool scalato sulla lega da 32: pavimento ~5 per squadra in stagione.
const poolTargets = freeAgentPoolTargets(state, { practicePool: true });
assert.ok(Object.values(poolTargets).reduce((sum, value) => sum + value, 0) >= 150,
  'obiettivo pool free agent scalato a 32 squadre');
assert.ok(state.freeAgents.length >= 150, `pool in stagione: ${state.freeAgents.length}`);

// Firma in practice squad durante la stagione, costo ridotto.
const cashBefore = user.finance.cash;
const target = [...state.freeAgents].sort((a, b) => b.overall - a.overall)[0];
const signed = signFreeAgentToPracticeSquad(state, 'user', target.id);
assert.equal(signed.ok, true, signed.reason);
assert.equal(user.practiceSquad.length, 1);
assert.equal(user.roster.length, 53, 'la firma practice non tocca la rosa');
assert.equal(signed.player.contract.type, 'practice');
assert.equal(signed.salary, practiceContractSalary(signed.player, state));
assert.ok(user.finance.cash < cashBefore, 'bonus firma addebitato');
assert.ok(!state.freeAgents.some((p) => p.id === target.id), 'firmato fuori dal pool');
assert.ok(payroll(user) >= signed.salary, 'contratto practice nel monte stipendi');

// Riempi fino a 10: l'undicesima firma viene rifiutata.
assert.equal(PRACTICE_SQUAD_LIMIT, 10);
let guard = 0;
while (user.practiceSquad.length < PRACTICE_SQUAD_LIMIT && guard++ < 20) {
  const next = state.freeAgents[0];
  assert.equal(signFreeAgentToPracticeSquad(state, 'user', next.id).ok, true);
}
assert.equal(user.practiceSquad.length, 10);
const eleventh = signFreeAgentToPracticeSquad(state, 'user', state.freeAgents[0].id);
assert.equal(eleventh.ok, false);
assert.match(eleventh.reason, /piena/);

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
assert.equal(user.practiceSquad.length, 9);
assert.equal(promoted.player.contract.type, 'veteran');

// Taglio dalla practice squad: torna free agent, posto liberato.
const releaseId = user.practiceSquad[0].id;
assert.equal(releasePracticePlayer(state, 'user', releaseId).ok, true);
assert.equal(user.practiceSquad.length, 8);
assert.ok(state.freeAgents.some((p) => p.id === releaseId));

// Nessun limite di età: anche un veterano tagliato dalla rosa può
// andare in practice squad, come ogni altro giocatore.
const veteran = [...user.roster]
  .filter((player) => player.age > 26
    && user.roster.filter((candidate) => candidate.role === player.role).length > 3)
  .sort((a, b) => a.overall - b.overall)[0];
assert.ok(veteran, 'veterano tagliabile presente in rosa');
const veteranCut = cutPlayer(state, 'user', veteran.id, { practiceSquad: true });
assert.equal(veteranCut.ok, true, veteranCut.reason);
assert.equal(veteranCut.destination, 'practice-squad');
assert.ok(user.practiceSquad.some((player) => player.id === veteran.id),
  'veterano in practice squad senza limite di età');
assert.equal(releasePracticePlayer(state, 'user', veteran.id).ok, true);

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

// Manutenzione rose CPU: una CPU sotto i 53 viene riportata a 53
// (practice o free agent, cap rispettato); la rosa utente no.
{
  const cpu = state.teams.find((team) => !team.isUser);
  state.freeAgents.push(...cpu.roster.splice(0, 3), ...user.roster.splice(0, 2));
  const userRosterBefore = user.roster.length;
  assert.equal(cpu.roster.length, 50);
  const moves = maintainCpuRosters(state);
  assert.equal(cpu.roster.length, 53, 'CPU riportata a 53');
  assert.equal(user.roster.length, userRosterBefore, 'rosa utente non toccata');
  assert.equal(moves.filter((move) => move.teamId === cpu.id).length, 3);
  assert.deepEqual(maintainCpuRosters(state), [], 'manutenzione idempotente a rose piene');
}

// UI Mercato: firma practice, promozione/taglio, offerte con rifiuto.
const marketPage = readFileSync(new URL('../src/ui/pages/market.js', import.meta.url), 'utf8');
assert.match(marketPage, /Firma in practice squad/);
assert.match(marketPage, /Firma in practice/);
assert.match(marketPage, /signFreeAgentToPracticeSquad/);
assert.match(marketPage, /releasePracticePlayer/);
assert.match(marketPage, /Accetta indennizzo/);
assert.match(marketPage, /Rifiuta/);
assert.match(marketPage, /Vai a Rosa e practice/);
assert.match(marketPage, /Tutti possono andare in practice squad, a qualsiasi età/);
assert.doesNotMatch(marketPage, /player\.age <= 26|max 26 anni/);

// Ordinamenti free agent practice/free agency: overall, potenziale,
// età, rookie prima, costo, nome; filtro Solo rookie e badge Rookie.
const { sortFreeAgents, isRookieFreeAgent } = await import('../src/ui/pages/market.js');
const pool = [
  { name: 'Veterano', overall: 70, potential: 71, age: 26, contract: { type: 'veteran' } },
  { name: 'Rookie B', overall: 70, potential: 74, age: 22, contract: { type: 'rookie' } },
  { name: 'Giovane', overall: 65, potential: 80, age: 21, contract: { type: 'veteran' } },
  { name: 'Rookie A', overall: 68, potential: 72, age: 23, contract: { type: 'rookie' } },
];
const names = (list) => list.map((player) => player.name);
assert.deepEqual(names(sortFreeAgents(pool, 'overall')),
  ['Rookie B', 'Veterano', 'Rookie A', 'Giovane'],
  'overall: a pari overall potenziale più alto prima');
assert.deepEqual(names(sortFreeAgents(pool, 'potenziale')),
  ['Giovane', 'Rookie B', 'Rookie A', 'Veterano']);
assert.deepEqual(names(sortFreeAgents(pool, 'eta')),
  ['Giovane', 'Rookie B', 'Rookie A', 'Veterano']);
assert.deepEqual(names(sortFreeAgents(pool, 'rookie')),
  ['Rookie B', 'Rookie A', 'Veterano', 'Giovane'], 'rookie prima, poi overall');
assert.deepEqual(names(sortFreeAgents(pool, 'costo',
  (player) => ({ Veterano: 0.6, 'Rookie B': 0.4, Giovane: 0.5, 'Rookie A': 0.4 }[player.name]))),
['Rookie B', 'Rookie A', 'Giovane', 'Veterano'], 'costo basso, a pari costo overall');
assert.deepEqual(names(sortFreeAgents(pool, 'nome')),
  ['Giovane', 'Rookie A', 'Rookie B', 'Veterano']);
assert.equal(pool.filter(isRookieFreeAgent).length, 2, 'filtro Solo rookie');
assert.match(marketPage, /Solo rookie \(/);
assert.match(marketPage, /rookie-badge/);
assert.match(marketPage, /Ordina free agent/);

// Allenamento practice a ritmo ridotto: cresce, ma meno della rosa.
assert.equal(PRACTICE_TRAINING_FACTOR, 0.5);
{
  const trainingState = createCareer({ seed: 'practice-allenamento' });
  const team = trainingState.teams[0];
  const prepare = (player) => {
    player.age = 22; player.overall = 60; player.potential = 95;
    player.personality = 'Professionista'; player.injuryDays = 0;
    player.condition = 50; player.form = 30; player.morale = 50;
  };
  team.roster.slice(0, 10).forEach(prepare);
  team.practiceSquad = team.roster.slice(10, 20).map((player) => ({
    ...player, contract: { salary: 0.35, yearsLeft: 1, type: 'practice' },
  }));
  team.practiceSquad.forEach(prepare);
  for (let week = 1; week <= 52; week++) applyWeeklyManagement(trainingState, `practice-test-${week}`);
  const rosterGrowth = team.roster.slice(0, 10).reduce((sum, p) => sum + p.overall - 60, 0);
  const practiceGrowth = team.practiceSquad.reduce((sum, p) => sum + p.overall - 60, 0);
  assert.ok(practiceGrowth > 0, `practice cresce: +${practiceGrowth}`);
  assert.ok(practiceGrowth < rosterGrowth,
    `practice cresce meno della rosa: +${practiceGrowth} contro +${rosterGrowth}`);
  assert.ok(team.practiceSquad.some((p) => p.form !== 30), 'forma practice aggiornata');
}
assert.match(marketPage, /ci si allena a ritmo ridotto/);

console.log('practice-squad-test PASS · firma/promozione/taglio/offerte CPU in stagione');
