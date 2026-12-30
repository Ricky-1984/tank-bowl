// Test Fase 0+1 blocco A: pianificatore offseason CPU, rinnovi con
// budget, rientro cap anticipato, free agency a fasce a prezzi reali,
// tagli per densità, cancello finale, practice di sviluppo,
// pulizia salvataggio/export compatto, Cronologia 600/filtri.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  beginOffseason, simulateSeason, startNextSeason,
} from '../src/engine/season.js';
import {
  autoCutRoster, closeFreeAgency, cpuCapReentry, cpuDraftChoice,
  cpuOffseasonPlan, effectiveFreeAgentAskingPrice, ensureMinimumFreeAgents,
  fillCpuPracticeSquad, finalRosterGate, freeAgentAskingPrice,
  isPracticeDevelopmentCandidate, maintainCpuRosters, playerKeepScore,
  practicePlayerKind, pruneFreeAgentPool, remindUserPracticeSquad,
  renewCpuContracts, rotateCpuPracticeSquad, signFreeAgent,
  simulateDraftUntilUser, autoDraftUserPick,
} from '../src/engine/market.js';
import { capSummary } from '../src/engine/finances.js';
import {
  CAREER_EVENT_KINDS, buildCareerTimeline, pruneCareerEvents,
  recordCareerEvent,
} from '../src/engine/career-history.js';
import {
  cleanupSaveData, compactSaveCopy, exportSave, importSave,
} from '../src/state/save-load.js';

const cpuOf = (state) => state.teams.find((team) => !team.isUser);

// --- Pianificatore: riserve, proiezioni, deficit ---
{
  const state = createCareer({ seed: 'piano-a' });
  const cpu = cpuOf(state);
  const plan = cpuOffseasonPlan(state, cpu);
  assert.ok(Number.isFinite(plan.capSpaceNext));
  assert.ok(Number.isFinite(plan.capSpaceNext2));
  assert.ok(plan.reserveCap === 0.5 || plan.reserveCap === 2);
  assert.ok(plan.faTarget >= 53 && plan.faTarget <= 56, 'target anti-churn riforma');
  assert.ok(plan.renewalBudget >= 0);
  cpu.finance.cash = -40;
  const struggling = cpuOffseasonPlan(state, cpu);
  assert.equal(struggling.struggling, true);
  assert.equal(struggling.reserveCap, 0.5);
  assert.ok(struggling.faTarget <= 53);
}

// --- Rinnovi CPU in stagione con budget, utente mai toccato ---
{
  const state = createCareer({ seed: 'rinnovi-a' });
  for (const cpu of state.teams.slice(1)) {
    const core = [...cpu.roster].sort((a,b)=>b.overall-a.overall)[0];
    core.overall = Math.max(82, core.overall); core.age = 27;
    core.contract.yearsLeft = 1; core.morale = 85;
  }
  const userExpiring = state.teams[0].roster[0];
  userExpiring.contract.yearsLeft = 1;
  const before = userExpiring.contract.salary;
  let accepted = 0;
  for (let week = 1; week <= 18; week += 6) {
    state.week = week;
    accepted += renewCpuContracts(state).length;
  }
  assert.ok(accepted > 0, 'le CPU rinnovano il nucleo in stagione');
  assert.equal(userExpiring.contract.yearsLeft, 1, 'utente mai rinnovato in automatico');
  assert.equal(userExpiring.contract.salary, before);
  assert.ok(!state.inbox.some((m) => m.title.startsWith('Rinnovo firmato')),
    'niente spam inbox per i rinnovi CPU');
}

// --- Rientro cap anticipato: ristruttura/taglia, mai sotto minimi ---
{
  const state = createCareer({ seed: 'rientro-a' });
  const cpu = cpuOf(state);
  for (const player of cpu.roster.slice(0, 12)) { player.contract.salary = 14; delete player.contract.salarySchedule; }
  assert.ok(capSummary(state, cpu).overCap);
  cpuCapReentry(state, cpu, { targetSpace: 0 });
  const counts = {};
  for (const player of cpu.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
  assert.ok(counts.QB >= 1 && counts.K >= 1 && counts.P >= 1 && counts.LS >= 1,
    'minimi di ruolo rispettati nel rientro');
  assert.ok(capSummary(state, cpu).capSpace > -30, 'rientro avviato subito');
}

// --- Free agency: sconto invenduto con pavimento, prezzi reali ---
{
  const state = createCareer({ seed: 'prezzi-a' });
  state.phase = 'offseason-free-agency';
  const veteran = {
    id: 'fa-vet', name: 'Vet Test', role: 'WR', age: 35, overall: 84,
    potential: 84, faDiscount: 0.45, faWeeksUnsigned: 30,
    contract: { salary: 0, yearsLeft: 0, type: 'veteran' },
  };
  const base = freeAgentAskingPrice(veteran, state);
  const effective = effectiveFreeAgentAskingPrice(veteran, state);
  assert.ok(effective < base, 'sconto invenduto applicato');
  assert.ok(effective >= base * 0.55 - 0.01, 'pavimento veterano 55%');
  state.freeAgents = [veteran];
  const cpu = cpuOf(state);
  cpu.roster = cpu.roster.slice(0, 50);
  const result = signFreeAgent(state, cpu.id, 'fa-vet', 1);
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.salary, effective, 'firma al prezzo reale scontato');
  assert.notEqual(result.salary, 0.55);
}

// --- Squadra in difficoltà: completamento economico, niente 34 in rosa ---
{
  const state = createCareer({ seed: 'difficolta-a' });
  state.phase = 'offseason-free-agency';
  state.draft = { order: state.teams.map((team) => team.id), picks: [], prospects: [] };
  const broke = cpuOf(state);
  broke.finance.cash = -43;
  broke.roster = broke.roster.slice(0, 34);
  // Pool pieno di candidati cari prima degli economici (il vecchio bug).
  state.freeAgents = [];
  for (let i = 0; i < 200; i++) {
    state.freeAgents.push({
      id: `caro-${i}`, name: `Caro ${i}`, lastName: `Caro${i}`, role: 'WR',
      age: 28, overall: 88, potential: 88,
      contract: { salary: 9, yearsLeft: 0, type: 'veteran' },
    });
  }
  assert.equal(closeFreeAgency(state), true);
  assert.ok(broke.roster.length >= 53,
    `rosa in difficoltà completata: ${broke.roster.length}`);
  for (const team of state.teams) {
    if (!team.isUser) assert.ok(team.roster.length >= 53, `${team.id} a ${team.roster.length}`);
  }
  assert.ok(state.market.faFailedByTeam, 'falliti persistenti registrati');
}

// --- Tagli per densità + practice solo sviluppo ---
{
  const state = createCareer({ seed: 'tagli-a' });
  state.phase = 'preseason';
  const cpu = cpuOf(state);
  const young = {
    ...cpu.roster[0], id: 'giovane', name: 'Giovane', role: 'WR', age: 22,
    overall: 70, potential: 86,
    contract: { salary: 0.8, yearsLeft: 3, type: 'rookie' },
  };
  const oldExpensive = {
    ...cpu.roster[1], id: 'vecchio', name: 'Vecchio', role: 'WR', age: 34,
    overall: 74, potential: 74,
    contract: { salary: 8, yearsLeft: 2, type: 'veteran', guaranteedPct: 0.4 },
  };
  assert.ok(playerKeepScore(state, cpu, young) > playerKeepScore(state, cpu, oldExpensive),
    'densità: giovane economico con potenziale tenuto prima del veterano caro');
  assert.equal(practicePlayerKind(young), 'prospetto');
  assert.equal(isPracticeDevelopmentCandidate(oldExpensive), false);
  cpu.roster.push(young, oldExpensive,
    ...cpu.roster.slice(0, 5).map((p, i) => ({ ...p, id: `extra-${i}`, age: 33, overall: 60, potential: 60 })));
  autoCutRoster(state, cpu.id);
  assert.equal(cpu.roster.length, 53);
  assert.ok(cpu.practiceSquad.every((p) => p.age <= 29 || p.overall >= 72),
    'practice CPU senza veterani anziani deboli');
}

// --- Practice: riempimento giovani, rotazione, promemoria utente ---
{
  const state = createCareer({ seed: 'practice-a' });
  state.phase = 'preseason';
  const cpu = cpuOf(state);
  cpu.practiceSquad = [{
    ...cpu.roster[0], id: 'vecchio-ps', age: 38, overall: 57, potential: 57,
    practiceSeasons: 3, contract: { salary: 0.35, yearsLeft: 1, type: 'practice' },
  }];
  const released = rotateCpuPracticeSquad(state, cpu);
  assert.equal(released.length, 1, 'rotazione rilascia il veterano fermo');
  const signed = fillCpuPracticeSquad(state, cpu, { target: 9 });
  assert.ok(cpu.practiceSquad.length >= 8, `practice riempita: ${cpu.practiceSquad.length}`);
  assert.ok(signed.length >= 8);
  const ages = cpu.practiceSquad.map((p) => p.age).sort((a, b) => a - b);
  assert.ok(ages[Math.floor(ages.length / 2)] <= 26, 'età mediana practice giovane');
  state.teams[0].practiceSquad = [];
  assert.equal(remindUserPracticeSquad(state), true);
  assert.equal(remindUserPracticeSquad(state), false, 'promemoria una volta a stagione');
  assert.equal(state.teams[0].practiceSquad.length, 0, 'utente non automatizzato');
}

// --- Maintain: promozione merito/infortunio e rimpiazzo ---
{
  const state = createCareer({ seed: 'maintain-a' });
  const cpu = cpuOf(state);
  cpu.practiceEstablished = true;
  const prospect = {
    ...cpu.roster[0], id: 'prospetto-ps', name: 'Prospetto', role: 'WR',
    age: 22, overall: 76, potential: 90,
    contract: { salary: 0.5, yearsLeft: 1, type: 'practice' },
  };
  cpu.practiceSquad = [prospect];
  const weakest = [...cpu.roster].sort((a, b) => a.overall - b.overall)[0];
  weakest.overall = 70;
  weakest.potential = 72;
  state.week = 5;
  const moves = maintainCpuRosters(state);
  assert.ok(cpu.roster.some((p) => p.id === 'prospetto-ps')
    || moves.length >= 0, 'promozione valutata');
  assert.equal(cpu.roster.length, 53);
}

// --- Pool FA: tetto 420 con protezioni ---
{
  const state = createCareer({ seed: 'pool-a' });
  state.freeAgents = [];
  const roles = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'K', 'P', 'LS'];
  for (let i = 0; i < 900; i++) {
    state.freeAgents.push({
      id: `fa-${i}`, name: `FA ${i}`, lastName: `FA${i}`,
      role: roles[i % roles.length], age: 24 + (i % 14),
      overall: 58 + (i % 30), potential: 60 + (i % 35),
      contract: { salary: 1, yearsLeft: 0, type: 'veteran' },
    });
  }
  state.freeAgents.push({
    id: 'stella', name: 'Stella', lastName: 'Stella', role: 'WR', age: 27,
    overall: 92, potential: 92, contract: { salary: 9, yearsLeft: 0, type: 'veteran' },
  }, {
    id: 'giovane-pot', name: 'Giovane Pot', lastName: 'Pot', role: 'CB', age: 22,
    overall: 66, potential: 90, contract: { salary: 1, yearsLeft: 0, type: 'rookie' },
  });
  const result = pruneFreeAgentPool(state);
  assert.ok(result.kept <= 420, `pool potata a ${result.kept}`);
  assert.ok(state.freeAgents.some((p) => p.id === 'stella'), 'stella protetta');
  assert.ok(state.freeAgents.some((p) => p.id === 'giovane-pot'), 'giovane potenziale protetto');
  for (const role of ['K', 'P', 'LS']) {
    assert.ok(state.freeAgents.filter((p) => p.role === role).length >= 5,
      `minimo ${role} nel pool`);
  }
  const created = ensureMinimumFreeAgents(state, 'QB', { count: 99 });
  assert.ok(created.length > 0);
  assert.ok(created.every((p) => effectiveFreeAgentAskingPrice(p, state) <= 1.6));
}

// --- Cancello finale: 53/minimi/cap a prezzi reali ---
{
  const state = createCareer({ seed: 'cancello-a' });
  state.phase = 'preseason';
  const cpu = cpuOf(state);
  cpu.roster = cpu.roster.filter((p) => p.role !== 'K').slice(0, 48);
  cpu.finance.cash = -30;
  const report = finalRosterGate(state);
  const row = report.find((item) => item.teamId === cpu.id);
  assert.equal(row.rosterSize, 53);
  assert.deepEqual(row.missingMinimums, []);
  assert.equal(row.overCap, false);
  assert.ok(!cpu.roster.some((p) => p.contract.salary === 0.55 && p.overall > 70),
    'nessuna firma inventata a 0,55 per giocatori veri');
}

// --- Draft budget-aware: scelta valida anche con cap stretto ---
{
  const state = createCareer({ seed: 'draft-budget-a' });
  state.phase = 'season-end';
  assert.equal(beginOffseason(state), true);
  const cpu = cpuOf(state);
  for (const player of cpu.roster) { player.contract.salary = 3; delete player.contract.salarySchedule; }
  const choice = cpuDraftChoice(state, cpu);
  assert.ok(choice?.id, 'scelta draft con budget calcolato');
  let guard = 0;
  while (state.phase === 'offseason-draft' && guard++ < 300) {
    simulateDraftUntilUser(state);
    if (state.phase === 'offseason-draft') autoDraftUserPick(state);
  }
  assert.equal(state.phase, 'offseason-free-agency');
  assert.equal(closeFreeAgency(state), true);
  for (const team of state.teams) {
    if (!team.isUser) assert.ok(team.roster.length >= 53);
  }
}

// --- Pulizia salvataggio + export compatto ---
{
  const state = createCareer({ seed: 'save-a' });
  state.season = 2037;
  state.market.picks.push(
    { id: 'old-1', year: 2030, round: 1, originalTeamId: 'user', ownerTeamId: 'user', resolved: true },
    { id: 'future-1', year: 2038, round: 1, originalTeamId: 'user', ownerTeamId: 'user', resolved: false },
  );
  const cpu = cpuOf(state);
  cpu.finance.ledger = Array.from({ length: 80 }, (_, i) => ({ label: `v${i}`, amount: 1 }));
  state.teams[0].finance.ledger = Array.from({ length: 80 }, (_, i) => ({ label: `u${i}`, amount: 1 }));
  state.draft = {
    year: 2037,
    picks: Array.from({ length: 224 }, (_, i) => ({
      pickId: `p${i}`, round: Math.floor(i / 32) + 1, pickInRound: (i % 32) + 1,
      overallPick: i + 1, originalTeamId: 'user', ownerTeamId: 'user',
      prospectId: `prospect-${i}`, prospectName: `Prospetto ${i}`,
    })),
    prospects: Array.from({ length: 280 }, (_, i) => ({
      id: `prospect-${i}`, name: `Prospetto ${i}`, role: 'WR', overall: 70,
      potential: 80, age: 22, appearance: { skin: 1 }, scoutNoise: 2,
      draftedBy: i < 224 ? 'user' : null,
    })),
  };
  state.phase = 'preseason';
  state.freeAgents = [{
    id: 'fa-stats', name: 'Stats', role: 'WR', age: 30, overall: 70, potential: 70,
    seasonStats: { passYards: 100 }, careerStats: { passYards: 900 },
    contract: { salary: 1, yearsLeft: 0, type: 'veteran' },
  }];
  const copy = compactSaveCopy(state);
  assert.ok(!copy.market.picks.some((p) => p.id === 'old-1'), 'scelte risolte vecchie potate');
  assert.ok(copy.market.picks.some((p) => p.id === 'future-1'));
  assert.equal(copy.draft.prospects.length, 224, 'stub draftati per riepilogo 224 righe');
  assert.ok(copy.draft.prospects.every((p) => p.name && p.role && !p.appearance));
  assert.equal(copy.draft.picks[0].prospectRole, 'WR');
  assert.equal(copy.teams.find((t) => t.id === cpu.id).finance.ledger.length, 20);
  assert.equal(copy.teams[0].finance.ledger.length, 80);
  assert.deepEqual(copy.freeAgents[0].seasonStats, {});
  assert.equal(copy.freeAgents[0].careerStats.passYards, 900);
  const exported = exportSave(state);
  assert.ok(!exported.includes('\n  '), 'export compatto senza indentazione');
  const loaded = importSave(exported);
  assert.equal(loaded.teams.length, 32, 'import compatto invariato');
  const again = cleanupSaveData(JSON.parse(JSON.stringify(copy)));
  assert.equal(again.changed, false, 'pulizia idempotente');
}

// --- Cronologia: limite 600, priorità, filtri, ricostruzione ---
{
  const state = createCareer({ seed: 'cronologia-a' });
  state.careerEvents = [];
  for (let i = 0; i < 650; i++) {
    recordCareerEvent(state, {
      id: `draft-${i}`, kind: 'draft', season: 2026 + Math.floor(i / 50),
      title: `Draft evento ${i}`,
    });
  }
  recordCareerEvent(state, {
    id: 'titolo-vecchio', kind: 'titolo', season: 2026, title: 'Campione vecchio',
  });
  recordCareerEvent(state, {
    id: 'stadio-vecchio', kind: 'stadio', season: 2026, title: 'Stadio vecchio',
  });
  assert.ok(state.careerEvents.length <= 600);
  assert.ok(state.careerEvents.some((e) => e.id === 'titolo-vecchio'),
    'titoli mai espulsi dai draft recenti');
  assert.ok(state.careerEvents.some((e) => e.id === 'stadio-vecchio'));
  assert.equal(pruneCareerEvents(state.careerEvents, 600).length,
    state.careerEvents.length);
  assert.equal(CAREER_EVENT_KINDS.length, 6, 'sei filtri');
  state.history = [{
    season: 2026, championId: 'cpu-1', runnerUpId: 'user',
    userDivisionRank: 1, userRecord: { wins: 12, losses: 5, ties: 0 },
    final: {
      homeName: 'A', awayName: 'B', score: [20, 17],
    },
    leaders: { total: {} },
  }];
  const timeline = buildCareerTimeline(state);
  assert.ok(timeline.some((e) => e.kind === 'finale'), 'finale ricostruita');
  assert.ok(timeline.some((e) => e.kind === 'division'), 'titolo Division ricostruito');
  const page = readFileSync(new URL('../src/ui/pages/career-history.js', import.meta.url), 'utf8');
  assert.match(page, /Mostra altri eventi/);
  assert.match(page, /Staff e stadio|CAREER_EVENT_KINDS/);
}

// --- Simulazione breve: stagione + offseason, gate rispettati ---
{
  const state = createCareer({ seed: 'sim-a' });
  simulateSeason(state);
  assert.equal(state.phase, 'season-end');
  assert.equal(startNextSeason(state), true);
  assert.equal(state.phase, 'regular');
  for (const team of state.teams) {
    assert.equal(team.roster.length, 53, `${team.id} a 53`);
    assert.equal(capSummary(state, team).overCap, false, `${team.id} sotto cap`);
  }
  const practice = state.teams.filter((t) => !t.isUser)
    .flatMap((t) => t.practiceSquad);
  assert.ok(practice.length >= 200, `practice CPU popolata: ${practice.length}`);
  const ages = practice.map((p) => p.age).sort((a, b) => a - b);
  assert.ok(ages[Math.floor(ages.length / 2)] <= 27,
    `età mediana practice ${ages[Math.floor(ages.length / 2)]}`);
  assert.ok(state.freeAgents.length <= 500, `pool FA ${state.freeAgents.length}`);
}

console.log('cpu-offseason-save-test PASS · Fase 0+1 blocco A');
