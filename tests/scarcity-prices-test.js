// Test Fase 3 (blocco C): scarsità e prezzi veri.
// Generazione deflazionata, sviluppo duro/picco/declino, curva
// stipendi ripida con QB premium, domanda FA senza sconto cap,
// rinnovi a mercato, rookie scale, bonus firma sul cap,
// indicizzazione, valori scambio con surplus e transizione.
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { createRandom } from '../src/utils/random.js';
import { generateRoster } from '../src/engine/team-generator.js';
import {
  applyAnnualDevelopment, applyMatchConsequences, developmentRate,
  expectedAnnualDecline, generateMatchInjuries, growthFactor, rolePeakAge,
} from '../src/engine/management.js';
import {
  contractCapHit, economyIndexFactor, ensureEconomy, minimumSalary,
  pricePhaseMultiplier, rookiePhaseMultiplier, rookieSalary, salaryFor,
  signingBonusProration,
} from '../src/engine/finances.js';
import {
  FREE_AGENT_SIGNING_BONUS_RATE, cpuDraftChoice, freeAgentAskingPrice, freeAgentDemandFactor,
  generateDraftClass, packageTradeValue, pickValue, playerTradeValue,
  renewalDemand, rookieContractSalary, scoutEstimate, signFreeAgent,
  supplementFreeAgents,
} from '../src/engine/market.js';

const near = (value, target, tolerance, label) =>
  assert.ok(Math.abs(value - target) <= tolerance, `${label}: ${value} vs ${target}`);

// --- Curva stipendi: ancore del piano a cap base ---
const base = (overall) => salaryFor({ role: 'OL', overall, potential: overall, age: 28 }) / 1.05;
near(base(75), 1.2, 0.05, 'ancora 75');
near(base(85), 4.48, 0.05, 'ancora 85 con premio scarsità');
near(base(90), 10.36, 0.05, 'ancora 90 con premio scarsità');
near(base(95), 21.0, 0.1, 'ancora 95 con premio scarsità');
near(base(99), 33.6, 0.1, 'ancora 99 con premio scarsità');
assert.ok(base(95) / base(85) > 4, 'curva ripida in alto');
// QB premium.
near(salaryFor({ role: 'QB', overall: 85, potential: 85, age: 28 }), 8.32, 0.1, 'QB85');
near(salaryFor({ role: 'QB', overall: 88, potential: 88, age: 28 }), 13.63, 0.1, 'QB88');
near(salaryFor({ role: 'QB', overall: 91, potential: 91, age: 28 }), 21.36, 0.1, 'QB91');
near(salaryFor({ role: 'QB', overall: 95, potential: 95, age: 28 }), 34.8, 0.1, 'QB95');
// Esempi ruolo del piano (a età di prezzo pieno).
near(salaryFor({ role: 'RB', overall: 99, potential: 99, age: 26 }), 27.6, 0.6, 'RB99');
near(salaryFor({ role: 'WR', overall: 98, potential: 98, age: 28 }), 33.5, 1.5, 'WR98');
near(salaryFor({ role: 'OL', overall: 96, potential: 96, age: 29 }), 24.9, 0.6, 'OL96');
// Età continua, potenziale solo giovane, durata prezzata.
assert.ok(salaryFor({ role: 'WR', overall: 90, potential: 90, age: 29 })
  > salaryFor({ role: 'WR', overall: 90, potential: 90, age: 33 }), 'sconto età');
assert.ok(salaryFor({ role: 'RB', overall: 88, potential: 88, age: 30 })
  < salaryFor({ role: 'QB', overall: 88, potential: 88, age: 30 }) / 2, 'RB anticipato, QB posticipato');
assert.ok(salaryFor({ role: 'WR', overall: 80, potential: 90, age: 22 })
  > salaryFor({ role: 'WR', overall: 80, potential: 80, age: 22 }) * 1.1, 'premio potenziale giovane');
assert.equal(salaryFor({ role: 'WR', overall: 80, potential: 90, age: 30 }),
  salaryFor({ role: 'WR', overall: 80, potential: 80, age: 30 }), 'niente premio potenziale da veterano');
assert.ok(salaryFor({ role: 'WR', overall: 85, potential: 85, age: 25 }, { years: 4 })
  > salaryFor({ role: 'WR', overall: 85, potential: 85, age: 25 }, { years: 2 }), 'lungo giovane costa di più');
assert.ok(salaryFor({ role: 'WR', overall: 85, potential: 85, age: 33 }, { years: 4 })
  < salaryFor({ role: 'WR', overall: 85, potential: 85, age: 33 }, { years: 2 }), 'veterano sconto sicurezza');

// --- Rookie scale ripida in testa ---
near(rookieSalary(1, 1), 8.74, 0.01, 'rookie 1.1 riforma +15%');
near(rookieSalary(1, 16), 5.64, 0.01, 'rookie 1.16 riforma');
near(rookieSalary(1, 32), 4.02, 0.01, 'rookie 1.32 riforma');
near(rookieSalary(2, 1), 2.92, 0.01, 'rookie 2.1 riforma +8%');
near(rookieSalary(7, 32), 0.67, 0.01, 'rookie 7.32');
assert.ok(rookieContractSalary(1, 1) > rookieContractSalary(1, 32)
  && rookieContractSalary(1, 32) > rookieContractSalary(2, 1), 'scala decrescente');

// --- Generazione draft deflazionata (20 classi) ---
{
  let pot90 = 0; let pot95 = 0; let pot85 = 0; let gapSmall = 0; let total = 0;
  for (let year = 0; year < 20; year++) {
    const state = { seed: `scarsita-${year}`, teams: Array.from({ length: 32 }, () => ({ roster: [] })) };
    const draftClass = generateDraftClass(state, 2030 + year);
    assert.equal(draftClass.length, 280);
    for (const prospect of draftClass) {
      total++;
      if (prospect.potential >= 90) pot90++;
      if (prospect.potential >= 95) pot95++;
      if (prospect.potential >= 85) pot85++;
      if (prospect.potential - prospect.overall <= 2) gapSmall++;
      assert.ok(Number.isFinite(prospect.devRate), 'tratto sviluppo nascosto presente');
    }
  }
  assert.ok(pot90 / 20 >= 5 && pot90 / 20 <= 12, `potenziali 90+ per classe: ${pot90 / 20}`);
  assert.ok(pot95 / 20 >= 0.5 && pot95 / 20 <= 3, `potenziali 95+ per classe: ${pot95 / 20}`);
  assert.ok(pot85 / 20 >= 22 && pot85 / 20 <= 36, `potenziali 85+ per classe: ${pot85 / 20}`);
  assert.ok(gapSmall / total > 0.24 && gapSmall / total < 0.38, 'miscela gap con bust di ceiling');
}

// --- Rose iniziali e supplemento ---
{
  const rosters = Array.from({ length: 32 }, (_, i) => generateRoster(`rosa-${i}`, (i % 5 - 2) * 0.6));
  const players = rosters.flat();
  const best22 = rosters.map((roster) => [...roster]
    .sort((a, b) => b.overall - a.overall).slice(0, 22)
    .reduce((sum, p) => sum + p.overall, 0) / 22);
  const meanBest22 = best22.reduce((a, b) => a + b) / best22.length;
  assert.ok(meanBest22 > 79 && meanBest22 < 85, `migliori 22 iniziali: ${meanBest22}`);
  assert.ok(players.every((p) => p.age < 30 || p.potential - p.overall <= 1),
    'veterani senza potenziale gonfiato');
  const state = createCareer({ seed: 'supplemento' });
  state.freeAgents = [];
  supplementFreeAgents(state);
  const mean = state.freeAgents.reduce((sum, p) => sum + p.overall, 0) / state.freeAgents.length;
  assert.ok(mean > 63 && mean < 69, `supplemento FA medio: ${mean}`);
  assert.ok(state.freeAgents.every((p) => p.overall <= 79), 'supplemento FA tetto 79 riforma');
  state.freeAgents = [];
  supplementFreeAgents(state, { practicePool: true });
  const practiceMean = state.freeAgents.reduce((sum, p) => sum + p.overall, 0) / state.freeAgents.length;
  assert.ok(practiceMean > 59 && practiceMean < 65, `supplemento practice medio: ${practiceMean}`);
  assert.ok(state.freeAgents.every((p) => p.overall <= 75), 'supplemento practice tetto 75 riforma');
  // Coda veterani e specialisti una volta per ciclo offseason.
  state.freeAgents = [];
  state.phase = 'offseason-draft';
  supplementFreeAgents(state);
  const tail = state.freeAgents.filter((p) => p.overall >= 76);
  assert.ok(tail.length >= 6 && tail.length <= 10, `coda veterani 76-81: ${tail.length}`);
  assert.ok(tail.every((p) => p.overall <= 81), 'coda veterani tetto 81 riforma');
  for (const role of ['K', 'P', 'LS']) {
    assert.ok(state.freeAgents.filter((p) => p.role === role && p.overall >= 74).length >= 2,
      `almeno 2 ${role} da 74+ nel supplemento offseason`);
  }
  const poolSize = state.freeAgents.length;
  supplementFreeAgents(state);
  assert.equal(state.freeAgents.length, poolSize, 'coda veterani non si rigenera nello stesso ciclo');
  assert.equal(FREE_AGENT_SIGNING_BONUS_RATE, 0.16, 'bonus firma FA alleggerito al 16%');
}

// --- Sviluppo duro, picco, declino, potenziale che decade ---
assert.equal(rolePeakAge('RB'), 26);
assert.equal(rolePeakAge('QB'), 31);
assert.ok(growthFactor({ role: 'WR', overall: 73, potential: 85, age: 22, devRate: 1 })
  > growthFactor({ role: 'WR', overall: 93, potential: 97, age: 22, devRate: 1 }) * 1.6,
  'salire in alto è molto più duro');
assert.ok(growthFactor({ role: 'WR', overall: 80, potential: 90, age: 22, devRate: 1.4 })
  > growthFactor({ role: 'WR', overall: 80, potential: 90, age: 22, devRate: 0.5 }) * 2,
  'probabilità nascosta separa i prospetti');
assert.equal(expectedAnnualDecline({ role: 'WR', overall: 88, potential: 88, age: 28, durability: 1 }), 0);
assert.ok(expectedAnnualDecline({ role: 'WR', overall: 88, potential: 88, age: 32, durability: 1 }) > 0.8,
  'declino oltre il picco');
assert.ok(expectedAnnualDecline({ role: 'RB', overall: 88, potential: 88, age: 30, durability: 1 })
  > expectedAnnualDecline({ role: 'QB', overall: 88, potential: 88, age: 30, durability: 1 }),
  'picco RB prima del QB');
{
  // Potenziale che decade dai 27: gap enorme a 29 anni si chiude.
  const player = { role: 'WR', overall: 76, potential: 94, age: 29, devRate: 1, durability: 1 };
  const random = createRandom('decadimento');
  for (let i = 0; i < 3; i++) { player.age++; applyAnnualDevelopment(player, random); }
  assert.ok(player.potential - player.overall <= 3, `gap residuo a 32 anni: ${player.potential - player.overall}`);
  // Declino annuale medio oltre picco su molti giocatori.
  let totalDecline = 0;
  for (let i = 0; i < 200; i++) {
    const veteran = { role: 'WR', overall: 88, potential: 88, age: 33, devRate: 1, durability: 1 };
    totalDecline -= applyAnnualDevelopment(veteran, createRandom(`declino-${i}`)).overallDelta;
  }
  assert.ok(totalDecline / 200 > 1 && totalDecline / 200 < 3.2, `declino medio a 33: ${totalDecline / 200}`);
  // Tratto nascosto derivato stabile per salvataggi esistenti.
  const legacy = { id: 'legacy-1', role: 'WR', overall: 80, potential: 85, age: 24 };
  assert.equal(developmentRate(legacy), developmentRate({ ...legacy, devRate: undefined }));
}

// --- Danno permanente da infortunio grave ---
{
  const state = createCareer({ seed: 'danno-permanente' });
  const team = state.teams[0];
  const player = team.roster[0];
  const before = player.overall;
  const fixture = { season: state.season, stage: 'regular', round: 1, homeId: team.id, awayId: state.teams[1].id, winnerId: team.id, date: '2026-09-13' };
  const result = {
    score: [24, 17],
    injuries: [{ teamId: team.id, playerId: player.id, name: player.name, role: player.role, days: 35, label: 'ginocchio (danno permanente)', permanentDamage: 2 }],
  };
  applyMatchConsequences(state, fixture, result);
  assert.equal(player.overall, before - 2, 'danno permanente applicato');
  assert.equal(player.permanentDamageTotal, 2);
  // Generazione: solo infortuni gravi possono portare danno.
  const random = createRandom('infortuni-gravi');
  let damaged = 0; let severe = 0;
  for (let i = 0; i < 300; i++) {
    for (const injury of generateMatchInjuries(state.teams.slice(0, 2), random)) {
      if (injury.days >= 22) severe++;
      if (injury.permanentDamage) {
        damaged++;
        assert.ok(injury.days >= 22, 'danno solo da infortunio grave');
      }
    }
  }
  assert.ok(severe > 0 && damaged > 0 && damaged < severe, `danni ${damaged}/${severe} gravi`);
}

// --- CPU draft solo su stima scout ---
{
  const state = createCareer({ seed: 'cpu-scout' });
  const team = state.teams[1];
  const mk = (id, overall, potential, scoutNoise, scoutPotentialNoise) => ({
    id, name: id, role: 'WR', age: 22, overall, potential, scoutNoise, scoutPotentialNoise,
  });
  // Stessa stima scout, potenziale vero diversissimo: il rumore
  // compensa il vero, quindi le stime coincidono e la CPU sceglie
  // per ordine di lista, non per potenziale vero.
  const scoutLevel = team.staff.scout.level;
  const noiseScale = 1 - (0.45 + scoutLevel * 0.11);
  const a = mk('a', 80, 95, 0, -13 / noiseScale);
  const b = mk('b', 80, 82, 0, 0);
  const estimateA = scoutEstimate(state, team, a);
  const estimateB = scoutEstimate(state, team, b);
  assert.equal(estimateA.potentialMax, estimateB.potentialMax, 'stime allineate nel test');
  state.draft = { prospects: [a, b] };
  assert.equal(cpuDraftChoice(state, team).id, 'a');
  state.draft = { prospects: [b, a] };
  assert.equal(cpuDraftChoice(state, team).id, 'b',
    'a parità di stima la CPU non premia il potenziale vero nascosto');
}

// --- Free agency: domanda, niente sconto cap, invenduto ---
{
  const state = createCareer({ seed: 'domanda-fa' });
  state.phase = 'offseason-free-agency';
  const star = { role: 'QB', overall: 91, potential: 91, age: 27, morale: 65 };
  assert.ok(freeAgentDemandFactor(state, star) > 1.05, 'stella contesa costa di più');
  assert.ok(freeAgentAskingPrice(star, state) > salaryFor(star, { state }), 'asking sopra mercato');
  const journeyman = { role: 'TE', overall: 70, potential: 70, age: 28, morale: 65 };
  assert.ok(freeAgentDemandFactor(state, journeyman) >= 0.93, 'pavimento domanda −7%');
  // Cap di lega stretto: nessuno sconto automatico oltre domanda e −4% asking.
  for (const team of state.teams) {
    team.roster.forEach((p) => { p.contract = { salary: 2.55, yearsLeft: 2, type: 'veteran' }; });
  }
  const tightAsking = freeAgentAskingPrice(star, state);
  assert.ok(tightAsking >= salaryFor(star, { state }) * 0.89,
    `niente sconto cap: ${tightAsking} vs mercato ${salaryFor(star, { state })}`);
  // Invenduto dopo la chiusura: prezzo in calo.
  state.phase = 'preseason';
  assert.ok(freeAgentAskingPrice(star, state) < tightAsking, 'invenduto scende');
}

// --- Rinnovi a mercato, veterano in declino scende ---
{
  const state = createCareer({ seed: 'rinnovi-mercato' });
  const declining = {
    role: 'WR', overall: 80, potential: 80, age: 34, morale: 65,
    contract: { salary: 6, yearsLeft: 1, type: 'veteran' },
  };
  assert.ok(renewalDemand(declining, state) < 6, 'veterano in declino chiede meno del contratto attuale');
  const star = {
    role: 'WR', overall: 90, potential: 90, age: 26, morale: 65,
    contract: { salary: 3, yearsLeft: 1, type: 'rookie' },
  };
  assert.ok(renewalDemand(star, state) > salaryFor(star, { state }),
    'rinnovo stella sopra mercato base (domanda/premio)');
}

// --- Bonus firma sul cap ---
{
  const entries = signingBonusProration({ season: 2030 }, 1.8, 4);
  assert.equal(entries.length, 4);
  near(entries.reduce((sum, e) => sum + e.amount, 0), 1.8, 0.01, 'proration somma al bonus');
  const state = createCareer({ seed: 'bonus-cap' });
  state.phase = 'offseason-free-agency';
  const fa = {
    id: 'fa-bonus', name: 'Bonus Star', firstName: 'Bonus', lastName: 'Star',
    role: 'WR', age: 26, overall: 88, potential: 90, morale: 65, form: 65,
    condition: 90, personality: 'Professionista', injuredWeeks: 0, number: 11,
    appearance: { skin: 0, hairColor: 0, hairStyle: 'corto', beard: false },
    contract: { salary: 0, yearsLeft: 0, type: 'veteran' },
  };
  state.freeAgents = [fa];
  const team = state.teams[0];
  team.roster = team.roster.slice(0, 52);
  const result = signFreeAgent(state, team.id, 'fa-bonus', 4);
  assert.equal(result.ok, true);
  assert.equal(contractCapHit(fa, state.season), result.salary, 'anticipo dentro stipendio: cap hit dichiarato');
  assert.equal(fa.contract.bonusProration.length, 0, 'niente quota bonus sopra cap nei nuovi contratti');
  assert.ok(fa.contract.salarySchedule[1].salary > fa.contract.salarySchedule[0].salary, 'stipendio indicizzato al cap');
}

// --- Indicizzazione e transizione ---
{
  const state = createCareer({ seed: 'indicizzazione' });
  // Combinata 2026-12-29: prezzi nuovi -15% da subito nelle
  // carriere nuove, poi +1% ogni anno.
  near(economyIndexFactor(state), 0.85, 0.001, 'prezzi nuovi -15%');
  state.season = 2029;
  near(economyIndexFactor(state), 0.85 * Math.pow(1.01, 3), 0.001, 'prezzi +1%/anno');
  near(minimumSalary(state), 0.66, 0.01, 'minimo indicizzato');
  assert.ok(salaryFor({ role: 'WR', overall: 90, potential: 90, age: 28 }, { state })
    < salaryFor({ role: 'WR', overall: 90, potential: 90, age: 28 }),
  'stipendi nuovi sotto la curva precedente');
  assert.ok(rookieSalary(1, 1, { state }) < rookieSalary(1, 1), 'rookie indicizzato combinata sotto scala piena');

  // Salvataggio esistente: contratti invariati, prezzi in transizione.
  const old = createCareer({ seed: 'transizione' });
  old.season = 2037;
  delete old.economy.priceRegime;
  const contractBefore = JSON.stringify(old.teams[0].roster[0].contract ?? null);
  const mature = old.teams[0].roster.find((p) => p.age >= 28) ?? old.teams[0].roster[0];
  mature.age = 31; mature.overall = 82; mature.potential = 96;
  ensureEconomy(old);
  assert.equal(old.economy.priceRegime, 'transition');
  assert.equal(pricePhaseMultiplier(old), 0.78);
  assert.equal(pricePhaseMultiplier(old, 2038), 0.9);
  assert.equal(pricePhaseMultiplier(old, 2039), 1);
  assert.equal(rookiePhaseMultiplier(old), 0.9);
  assert.equal(rookiePhaseMultiplier(old, 2038), 1);
  assert.equal(JSON.stringify(old.teams[0].roster[0].contract ?? null), contractBefore,
    'contratti firmati invariati in transizione');
  assert.ok(mature.potential < 96 && mature.overall === 82, 'potenziale maturo compresso, overall intatto');
  // Carriera nuova: prezzi pieni da subito.
  const fresh = createCareer({ seed: 'fresca' });
  ensureEconomy(fresh);
  assert.equal(pricePhaseMultiplier(fresh), 1);
}

// --- Valori scambio: surplus, scarsità, consolidamento, scelte ---
{
  const wr = (salary, yearsLeft) => ({
    role: 'WR', overall: 90, potential: 90, age: 26, contract: { salary, yearsLeft },
  });
  const market = salaryFor(wr(0, 3));
  const atMarket = playerTradeValue(wr(market, 3));
  const rookieDeal = playerTradeValue(wr(2.5, 3));
  const expiring = playerTradeValue(wr(market, 1));
  near(atMarket, 52, 4, 'WR90 a mercato');
  near(rookieDeal, 79, 5, 'WR90 rookie economico con premio scarsità');
  near(expiring, 47, 4, 'WR90 in scadenza');
  assert.ok(rookieDeal > atMarket && atMarket > expiring, 'surplus di controllo conta');
  const overpaid = playerTradeValue({
    role: 'WR', overall: 85, potential: 85, age: 28, contract: { salary: 12, yearsLeft: 3 },
  });
  assert.ok(overpaid < playerTradeValue({
    role: 'WR', overall: 85, potential: 85, age: 28,
    contract: { salary: salaryFor({ role: 'WR', overall: 85, potential: 85, age: 28 }), yearsLeft: 3 },
  }) - 10, 'contratto sopra mercato è un passivo vero');
  const state = createCareer({ seed: 'valori-scelte' });
  const pick1 = pickValue(state, { year: state.season + 1, round: 1, originalTeamId: 'user', pickInRound: 1 });
  near(pick1, 58, 0.1, 'scelta n.1');
  const qbRookie = playerTradeValue({
    role: 'QB', overall: 91, potential: 93, age: 24, contract: { salary: 4.9, yearsLeft: 3 },
  });
  assert.ok(qbRookie > pick1, 'QB91 rookie vale più della scelta n.1');
  assert.ok(packageTradeValue(Array(10).fill(5)) < 50, 'dieci scelte tarde scontate');
  near(packageTradeValue(Array(10).fill(5)), 41.1, 0.1, 'sconto consolidamento alleggerito');
  assert.equal(packageTradeValue([30]), 30, 'asset singolo pieno');
  assert.ok(packageTradeValue([30, 20]) < 50, 'pacchetto scontato');
  const future = pickValue(state, { year: state.season + 2, round: 1, originalTeamId: 'user', pickInRound: 1 });
  near(future, 58 * 0.87, 0.2, 'sconto futura alleggerito');
}

console.log('scarcity-prices-test: ok');
