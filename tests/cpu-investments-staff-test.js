// Blocco B (Fase 2+4): contratti commerciali pluriennali, divisori
// 23, merch a pagamento, credito cantieri, effetti strutture,
// planner CPU investimenti/prezzi/staff, staff vivo con pool
// persistente. Esegui: node tests/cpu-investments-staff-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  MERCH_LEVELS, applyWeeklyFinances, chooseSponsor, ensureFinances,
  financeSummary, merchAnnualCost, optimalMerchLevel, planCpuInvestments,
  sponsorExitPenalty, sponsorOffers, sponsorWeeklyAmount,
} from '../src/engine/finances.js';
import {
  WEEKS_PER_SEASON, advanceStadiumProjects, chooseNaming,
  constructionCreditLimit, ensureStadium, facilityFactors, namingExitPenalty,
  namingOffers, stadiumEffects, startStadiumProject,
} from '../src/engine/stadium.js';
import {
  STAFF_ROLES, ensureManagement, hireStaff, hireStaffQuote, planCpuStaff,
  processStaffOffseason, renewStaff, staffCandidates, staffRetirementRisk,
} from '../src/engine/management.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const userOf = (state) => state.teams.find((team) => team.isUser);

// --- Divisori 23: annuale dichiarato = incassato in 23 rate ---
assert.equal(WEEKS_PER_SEASON, 23);
{
  const state = createCareer({ seed: 'b-divisori' });
  ensureManagement(state); ensureFinances(state);
  const team = userOf(state);
  assert.equal(chooseNaming(state, team, 'kite', { variant: 'standard' }), true);
  const effects = stadiumEffects(state, team);
  assert.ok(Math.abs(effects.namingWeekly * 23 - team.stadium.naming.annual) < 0.12,
    `naming ${effects.namingWeekly}*23 ≈ ${team.stadium.naming.annual}`);
  const kiteYears = namingOffers(state, team)
    .find((o) => o.offerId === 'kite' && o.variant === 'standard').years;
  assert.ok(kiteYears >= 3 && kiteYears <= 5, `durata naming sfasata: ${kiteYears}`);
  assert.equal(team.stadium.naming.contract.endSeason, state.season + kiteYears - 1,
    'contratto naming secondo la durata dichiarata in offerta');
  // Uscita anticipata: penale dichiarata addebitata.
  const penalty = namingExitPenalty(state, team);
  assert.ok(penalty > 0);
  const cashBefore = team.finance.cash;
  assert.equal(chooseNaming(state, team, null), true);
  assert.ok(Math.abs((cashBefore - team.finance.cash) - penalty) < 0.01,
    'penale naming addebitata in cassa');
  assert.equal(team.stadium.naming.offerId, null);
}

// --- Offerte naming scalate + varianti/clausole ---
{
  const state = createCareer({ seed: 'b-naming-offerte' });
  ensureFinances(state);
  const small = userOf(state);
  const smallOffers = namingOffers(state, small);
  assert.equal(smallOffers.length, 12, '4 marchi × 3 varianti');
  const kiteStd = smallOffers.find((o) => o.offerId === 'kite' && o.variant === 'standard');
  const kiteAgg = smallOffers.find((o) => o.offerId === 'kite' && o.variant === 'aggressive');
  const kiteSafe = smallOffers.find((o) => o.offerId === 'kite' && o.variant === 'safe');
  assert.ok(kiteAgg.annual > kiteStd.annual && kiteStd.annual > kiteSafe.annual);
  assert.ok(kiteAgg.exitPenalty > kiteSafe.exitPenalty);
  assert.match(kiteAgg.clause, /85%/);
  // Stadio grande: offerte più alte, tetto 18.
  for (const sector of Object.values(small.stadium.sectors)) sector.type = 'triple';
  const bigKite = namingOffers(state, small)
    .find((o) => o.offerId === 'kite' && o.variant === 'standard');
  assert.ok(bigKite.annual > kiteStd.annual && bigKite.annual <= 18,
    `kite grande ${bigKite.annual}`);
  // Clausola aggressiva: fuori dai playoff rata all'85%.
  assert.equal(chooseNaming(state, small, 'kite', { variant: 'aggressive' }), true);
  const eff = stadiumEffects(state, small);
  assert.ok(Math.abs(eff.namingEffectiveAnnual - small.stadium.naming.annual * 0.85) < 0.02);
  state.playoffs.seeds = [small.id];
  assert.equal(stadiumEffects(state, small).namingEffectiveAnnual,
    small.stadium.naming.annual, 'ai playoff rata piena');
}

// --- Sponsor: contratto 2-4 anni sfasato, anticipo-acconto, penale, scadenza ---
{
  const state = createCareer({ seed: 'b-sponsor' });
  ensureFinances(state);
  const team = userOf(state);
  state.phase = 'preseason';
  const offers = sponsorOffers(state, team);
  assert.ok(offers.every((o) => o.years >= 2 && o.years <= 4 && o.advance > 0),
    'durate sponsor sfasate 2-4 anni dichiarate in offerta');
  const cashBefore = team.finance.cash;
  const exitPenaltyBefore = sponsorExitPenalty(state, team);
  const offer = offers.find((o) => o.id === 'tecnologico');
  assert.equal(chooseSponsor(state, team, 'tecnologico'), true);
  assert.equal(team.finance.sponsor.contract.endSeason, state.season + offer.years - 1);
  // Anticipo incassato subito ma detratto dalle rate: totale annuo.
  assert.ok(Math.abs((team.finance.cash - cashBefore) - (offer.advance - exitPenaltyBefore)) < 0.01,
    'anticipo incassato, penale uscita precedente addebitata');
  assert.ok(Math.abs(sponsorWeeklyAmount(state, team) * 23 + offer.advance
    - offer.annual) < 0.01, 'anticipo = acconto, non extra');
  // Cambio anticipato: penale 30% residuo.
  const penalty = sponsorExitPenalty(state, team);
  assert.ok(penalty > 0);
  assert.equal(chooseSponsor(state, team, 'locale'), true);
  assert.ok(team.finance.ledger.some((e) => /Penale uscita anticipata sponsor/.test(e.label)));
  // Scadenza: dopo endSeason nessuno sponsor, utente non automatizzato.
  state.season = team.finance.sponsor.contract.endSeason + 1;
  state.phase = 'offseason-draft';
  ensureFinances(state);
  assert.equal(team.finance.sponsor.id, null, 'sponsor utente scaduto, non rifirmato');
  assert.ok(state.teams.filter((t) => !t.isUser)
    .every((t) => t.finance.sponsor.id), 'CPU rifirmano col planner');
}

// --- Merch a pagamento nelle rate settimanali ---
{
  const state = createCareer({ seed: 'b-merch' });
  ensureFinances(state);
  const team = userOf(state);
  team.finance.merchLevel = 3;
  assert.equal(merchAnnualCost(3), MERCH_LEVELS[2].annualCost);
  const report = applyWeeklyFinances(state, 'b-merch-1')[team.id];
  assert.ok(Math.abs(report.merchExpenses - merchAnnualCost(3) / 23) < 0.01);
  assert.ok(financeSummary(state, team).weeklyExpenses > 0);
  // A presenze basse il livello spinto non è ottimo per le CPU.
  assert.ok(optimalMerchLevel(state, team) < 3);
}

// --- Credito cantieri limitato dichiarato ---
{
  const state = createCareer({ seed: 'b-credito' });
  ensureFinances(state);
  const team = userOf(state);
  team.finance.cash = -100;
  const draft = {
    sectors: structuredClone(team.stadium.sectors),
    facilities: { ...team.stadium.facilities },
    extras: { blimp: true },
  };
  for (const sector of Object.values(draft.sectors)) sector.type = 'triple';
  const result = startStadiumProject(state, team, draft);
  assert.equal(result.ok, false);
  assert.match(result.error, /Credito cantieri/);
  assert.ok(result.creditLimit >= 20 && result.creditLimit <= 60);
  assert.equal(constructionCreditLimit(state, team), result.creditLimit);
  // Con cassa sufficiente lo stesso progetto parte.
  team.finance.cash = 500;
  assert.equal(startStadiumProject(state, team, draft).ok, true);
}

// --- Effetti reali centro allenamento/medico dichiarati ---
{
  assert.deepEqual(facilityFactors({ training: 1, medical: 1 }), {
    trainingLevel: 1, medicalLevel: 1, trainingGrowthMultiplier: 1,
    injuryRiskMultiplier: 1, recoveryDaysMultiplier: 1,
  });
  const top = facilityFactors({ training: 5, medical: 5 });
  assert.equal(top.trainingGrowthMultiplier, 1.16);
  assert.equal(top.injuryRiskMultiplier, 0.8);
  assert.equal(top.recoveryDaysMultiplier, 0.84);
  const state = createCareer({ seed: 'b-strutture' });
  ensureFinances(state);
  const team = userOf(state);
  team.stadium.facilities.training = 5;
  team.stadium.facilities.medical = 5;
  const effects = stadiumEffects(state, team);
  assert.equal(effects.trainingGrowthMultiplier, 1.16);
  assert.equal(effects.injuryRiskMultiplier, 0.8);
}

// --- Staff vivo: pool persistente finito e competizione ---
{
  const state = createCareer({ seed: 'b-staff-pool' });
  ensureManagement(state); ensureFinances(state);
  assert.equal(state.staffPool.length, 50, 'pool ~50 totale');
  for (const role of STAFF_ROLES) {
    assert.equal(staffCandidates(state, role.id).length, 10, `10 per ${role.id}`);
  }
  const team = userOf(state);
  const candidate = staffCandidates(state, 'headCoach')[0];
  const quote = hireStaffQuote(state, team, 'headCoach', candidate, 3);
  assert.ok(quote.salary > 0);
  assert.equal(hireStaff(state, team, 'headCoach', candidate, { years: 3 }), true);
  assert.equal(team.staff.headCoach.name, candidate.name);
  assert.equal(team.staff.headCoach.contract.endSeason, state.season + 2);
  assert.ok(!staffCandidates(state, 'headCoach').some((c) => c.id === candidate.id),
    'candidato preso sparisce dal pool per tutti');
  // Un solo cambio utente a settimana.
  assert.equal(hireStaff(state, team, 'scout',
    staffCandidates(state, 'scout')[0]), false);
  // Rinnovo a mercato senza buonuscita.
  const before = team.staff.headCoach.contract.endSeason;
  assert.equal(renewStaff(state, team, 'headCoach', { years: 2 }), true);
  assert.equal(team.staff.headCoach.contract.endSeason, before + 2);
}

// --- Staff: ritiro annunciato, interim, grazia migrazione ---
{
  assert.equal(staffRetirementRisk(59), 0);
  assert.equal(staffRetirementRisk(62), 0.03);
  assert.equal(staffRetirementRisk(75), 1);
  const state = createCareer({ seed: 'b-staff-ritiro' });
  ensureManagement(state); ensureFinances(state);
  const team = userOf(state);
  // Migrazione: staff senza contratto -> grazia, niente ritiro forzato.
  delete team.staff.headCoach.contract;
  team.staff.headCoach.age = 71;
  ensureManagement(state);
  assert.equal(team.staff.headCoach.contract.grace, true);
  assert.equal(team.staff.headCoach.retiring, false);
  // Ritiro annunciato la stagione prima -> interim alla successiva.
  team.staff.headCoach.retiring = true;
  team.staff.headCoach.retireAnnouncedSeason = state.season;
  state.season += 1;
  state.phase = 'offseason-draft';
  processStaffOffseason(state);
  assert.equal(team.staff.headCoach.interim, true, 'vacanza utente = interim dichiarato');
  assert.equal(team.staff.headCoach.level, 2);
  // Idempotente.
  assert.equal(processStaffOffseason(state), null);
  // CPU copre la vacanza, utente mai automatizzato.
  const cpu = state.teams.find((t) => !t.isUser);
  cpu.staff.headCoach = { ...team.staff.headCoach };
  const actions = planCpuStaff(state, cpu, { reserve: 20, mode: 'vacancy' });
  assert.ok(actions.some((a) => a.role === 'headCoach'));
  assert.equal(cpu.staff.headCoach.interim, false);
  assert.equal(team.staff.headCoach.interim, true, 'utente resta interim finché non sceglie');
}

// --- Planner CPU: commerciale, prezzi, cantiere, idempotenza ---
{
  const state = createCareer({ seed: 'b-planner' });
  ensureManagement(state); ensureFinances(state);
  const user = userOf(state);
  const userBefore = JSON.stringify({
    naming: user.stadium.naming, sponsor: user.finance.sponsor,
    price: user.finance.ticketPrice, merch: user.finance.merchLevel,
  });
  state.season += 1;
  state.phase = 'offseason-draft';
  const actions = planCpuInvestments(state);
  assert.ok(actions.filter((a) => a.type === 'naming').length >= 25,
    'CPU firmano naming');
  assert.ok(state.teams.filter((t) => !t.isUser)
    .every((t) => t.stadium.naming.offerId), 'naming CPU per tutte');
  assert.deepEqual(planCpuInvestments(state), [], 'planner idempotente');
  state.phase = 'preseason';
  const construction = planCpuInvestments(state)
    .filter((a) => a.type === 'construction');
  assert.ok(construction.length >= 15, `cantieri CPU: ${construction.length}`);
  // Progetto composto (2027-01-02): più lavori in un unico
  // cantiere entro il tetto annuo, sequenze non identiche.
  assert.ok(construction.filter((a) => (a.items?.length ?? 0) >= 2).length
    >= construction.length / 2, 'cantieri composti con più lavori');
  assert.ok(construction.every((a) => a.cost <= 70.01),
    'costo entro il tetto annuo massimo 70 M€');
  assert.ok(new Set(construction.map((a) => (a.items ?? []).join('|'))).size >= 5,
    'sequenze lavori diverse tra CPU');
  assert.ok(state.teams.filter((t) => !t.isUser && t.stadium.project).length >= 15);
  assert.equal(user.stadium.project, null, 'nessun cantiere automatico utente');
  const userAfter = JSON.stringify({
    naming: user.stadium.naming, sponsor: user.finance.sponsor,
    price: user.finance.ticketPrice, merch: user.finance.merchLevel,
  });
  assert.equal(userAfter, userBefore, 'utente mai automatizzato dal planner');
  // Cassa negativa: niente cantiere.
  const broke = state.teams.find((t) => !t.isUser);
  broke.stadium.project = null;
  broke.finance.cash = -50;
  state.season += 1;
  state.phase = 'preseason';
  const next = planCpuInvestments(state);
  assert.ok(!next.some((a) => a.type === 'construction' && a.teamId === broke.id),
    'niente cantiere con cassa negativa');
}

// --- Simulazione breve: 6 stagioni di planner + staff ---
{
  const state = createCareer({ seed: 'b-sim' });
  ensureManagement(state); ensureFinances(state);
  for (let season = 0; season < 6; season++) {
    state.season += 1;
    for (const team of state.teams) {
      for (const member of Object.values(team.staff)) {
        member.age = Math.min(75, member.age + 1);
      }
      team.wins = 8; team.losses = 9;
    }
    state.phase = 'offseason-draft';
    ensureFinances(state);
    state.phase = 'preseason';
    ensureFinances(state);
    for (let week = 0; week < 23; week++) advanceStadiumProjects(state);
    state.phase = 'regular';
    applyWeeklyFinances(state, `b-sim-${state.season}`);
  }
  const cpus = state.teams.filter((t) => !t.isUser);
  const capacities = cpus.map((t) => stadiumEffects(state, t).rawCapacity)
    .sort((a, b) => a - b);
  const medianCapacity = capacities[Math.floor(capacities.length / 2)];
  assert.ok(medianCapacity > 38000, `capienza mediana CPU dopo 6 stagioni: ${medianCapacity}`);
  assert.ok(cpus.every((t) => t.stadium.naming.offerId), 'naming CPU attivo');
  assert.ok(cpus.every((t) => t.finance.sponsor.id), 'sponsor CPU attivo');
  const levels = cpus.flatMap((t) => Object.values(t.staff).map((m) => m.level));
  const level5 = levels.filter((level) => level === 5).length;
  assert.ok(level5 <= 20, `livello 5 CPU contenuti: ${level5}`);
  assert.ok(state.staffPool.length >= 40 && state.staffPool.length <= 70,
    `pool stabile: ${state.staffPool.length}`);
  console.log(`sim 6 stagioni: capienza mediana CPU ${medianCapacity}, `
    + `staff L5 ${level5}/${levels.length}, pool ${state.staffPool.length}`);
}

// --- UI: numeri/contratti/badge dichiarati ---
{
  const finances = read('src/ui/pages/finances.js');
  assert.match(finances, /anticipo-acconto/);
  assert.match(finances, /penale di uscita/);
  assert.match(finances, /ULTIMA STAGIONE/);
  const stadium = read('src/ui/pages/stadium.js');
  assert.match(stadium, /Credito cantieri dichiarato/);
  assert.match(stadium, /Effetto reale dichiarato/);
  assert.match(stadium, /variante/);
  const training = read('src/ui/pages/training.js');
  assert.match(training, /Pool condiviso e finito/);
  assert.match(training, /INTERIM|interim/);
  assert.match(training, /Rinnova 2 anni a mercato/);
  assert.match(training, /buonuscita/);
}

console.log('cpu-investments-staff-test PASS');
