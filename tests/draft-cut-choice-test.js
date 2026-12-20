// Draft a rosa piena (60): per l'utente niente taglio automatico,
// sceglie lui chi tagliare; le CPU tagliano l'esubero più debole.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  PRESEASON_LIMIT, draftCutCandidates, generateDraftClass, makeDraftPick,
} from '../src/engine/market.js';

function fillTo60(state, team) {
  let n = 0;
  while (team.roster.length < PRESEASON_LIMIT) {
    const base = team.roster[n % team.roster.length];
    team.roster.push({
      ...structuredClone(base),
      id: `extra-${team.id}-${n}`,
      name: `Extra ${n}`,
      overall: 55 + n,
    });
    n++;
  }
}

function setupDraft(state, ownerTeamId) {
  state.phase = 'offseason-draft';
  state.draft = {
    year: state.season + 1,
    order: state.teams.map((team) => team.id),
    tieKeys: {},
    picks: [{
      pickId: 'test-pick', round: 1, pickInRound: 1, overallPick: 1,
      originalTeamId: ownerTeamId, ownerTeamId, prospectId: null,
    }, {
      pickId: 'test-pick-2', round: 1, pickInRound: 2, overallPick: 2,
      originalTeamId: ownerTeamId, ownerTeamId, prospectId: null,
    }],
    currentPickIndex: 0,
    prospects: generateDraftClass(state, state.season + 1),
    finishedSeason: state.season,
  };
}

// Utente a 60: senza scelta del taglio, la pick non parte e nessuno
// viene tagliato di nascosto.
{
  const state = createCareer({ seed: 'draft-taglio-utente' });
  const team = state.teams.find((item) => item.id === state.userTeamId);
  fillTo60(state, team);
  setupDraft(state, team.id);
  const prospect = state.draft.prospects[0];
  const rosterBefore = team.roster.map((player) => player.id);
  const blocked = makeDraftPick(state, prospect.id);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.needsCut, true, 'serve la scelta del taglio');
  assert.ok(blocked.candidates.length > 0, 'candidati al taglio proposti');
  assert.deepEqual(team.roster.map((player) => player.id), rosterBefore,
    'nessun taglio automatico per l’utente');
  assert.equal(state.draft.currentPickIndex, 0, 'scelta non consumata');

  // Taglio non valido (giocatore inesistente): ancora bloccato.
  const invalid = makeDraftPick(state, prospect.id, 'non-esiste');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.needsCut, true);
  assert.equal(team.roster.length, PRESEASON_LIMIT);

  // L'utente sceglie un candidato non-ovvio (non il più debole):
  // viene tagliato proprio lui, il rookie entra, rosa resta a 60.
  const chosen = blocked.candidates.at(-1);
  const result = makeDraftPick(state, prospect.id, chosen.id);
  assert.equal(result.ok, true);
  assert.equal(result.cutPlayer.id, chosen.id, 'tagliato il giocatore scelto dall’utente');
  assert.equal(team.roster.length, PRESEASON_LIMIT);
  assert.ok(team.roster.some((player) => player.id === prospect.id), 'rookie in rosa');
  assert.ok(!team.roster.some((player) => player.id === chosen.id));
  assert.ok(state.freeAgents.some((player) => player.id === chosen.id),
    'il tagliato diventa free agent');
}

// Candidati: mai sotto il minimo titolare, salvo prospetto stesso ruolo.
{
  const state = createCareer({ seed: 'draft-taglio-minimi' });
  const team = state.teams.find((item) => item.id === state.userTeamId);
  const kickers = team.roster.filter((player) => player.role === 'K');
  const candidates = draftCutCandidates(state, team, { role: 'WR' });
  if (kickers.length === 1) {
    assert.ok(!candidates.some((player) => player.role === 'K'),
      'unico K non tagliabile per un WR');
    const sameRole = draftCutCandidates(state, team, { role: 'K' });
    assert.ok(sameRole.some((player) => player.role === 'K'),
      'unico K tagliabile se arriva un altro K');
  }
}

// CPU a 60: taglio automatico dell'esubero più debole, pick riuscita.
{
  const state = createCareer({ seed: 'draft-taglio-cpu' });
  const cpu = state.teams.find((item) => item.id !== state.userTeamId);
  fillTo60(state, cpu);
  setupDraft(state, cpu.id);
  const prospect = state.draft.prospects[0];
  const weakest = draftCutCandidates(state, cpu, prospect)[0];
  const result = makeDraftPick(state, prospect.id);
  assert.equal(result.ok, true, 'CPU sceglie senza bloccarsi');
  assert.equal(result.cutPlayer.id, weakest.id);
  assert.equal(cpu.roster.length, PRESEASON_LIMIT);
}

// UI: modale di scelta taglio presente nel pannello draft.
const marketUi = readFileSync(new URL('../src/ui/pages/market.js', import.meta.url), 'utf8');
assert.match(marketUi, /Rosa a 60: chi tagli per/);
assert.match(marketUi, /Taglia e scegli/);
assert.match(marketUi, /needsCut/);

console.log('draft-cut-choice-test: OK');
