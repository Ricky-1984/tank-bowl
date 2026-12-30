// Regressioni 2026-12-29 (analisi economia lega, salvataggio 2031):
// stelle 85+ firmabili in practice ma libere a fine stagione se
// non promosse (2026-12-30), planner stadio CPU
// con strutture/servizi prima dei nuovi anelli sotto il 65% di
// riempimento, durate sponsor/naming sfasate.
// Esegui: node tests/practice-stelle-planner-sponsor-test.js
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import {
  ensureFinances, expectedAttendance, planCpuInvestments, sponsorOffers,
} from '../src/engine/finances.js';
import {
  PRACTICE_STAR_OVERALL, beginOffseason, cutPlayer, effectiveFreeAgentAskingPrice,
  ensureMarket, freeAgentAskingPrice, maintainCpuRosters, practicePlayerKind,
  practicePromotionSalary, promotePracticePlayer, signFreeAgentToPracticeSquad,
} from '../src/engine/market.js';
import { namingOffers, stadiumCapacity } from '../src/engine/stadium.js';

const cpuOf = (state) => state.teams.find((team) => !team.isUser);

// --- Stelle in practice: firmabili da libere, libere a fine stagione ---
{
  assert.equal(PRACTICE_STAR_OVERALL, 85);
  assert.equal(practicePlayerKind({ role: 'QB', age: 26, overall: 90, potential: 92 }), null,
    'QB 90 non è candidato practice');
  assert.equal(practicePlayerKind({ role: 'CB', age: 26, overall: 84, potential: 86 }),
    'assicurazione', 'CB 84 resta assicurazione practice');

  const state = createCareer({ seed: 'stelle-practice' });
  ensureMarket(state);
  const user = state.teams.find((team) => team.isUser);
  const star = {
    id: 'stella-test', name: 'Stella Test', firstName: 'Stella', lastName: 'Test',
    role: 'QB', age: 26, overall: 90, potential: 92, number: 7,
    morale: 70, form: 70, condition: 95, injuredWeeks: 0, injuryDays: 0,
    contract: { salary: 12, yearsLeft: 0, type: 'veteran' },
  };
  state.freeAgents.push(star);
  const signed = signFreeAgentToPracticeSquad(state, user.id, star.id);
  assert.equal(signed.ok, true, 'firma practice di una stella libera consentita');
  assert.equal(signed.returnsFreeAgentAtSeasonEnd, true,
    'dichiarato il ritorno da libero a fine stagione');
  assert.ok(user.practiceSquad.some((p) => p.id === star.id),
    'stella in practice squad');
  assert.equal(star.practiceStarReturnSeason, state.season);
  // Fine stagione senza promozione: torna free agent, news inclusa.
  state.phase = 'season-end';
  assert.equal(beginOffseason(state, {
    standingsRows: [], archiveSeason: () => {},
  }), true);
  assert.ok(!user.practiceSquad.some((p) => p.id === star.id),
    'stella non promossa fuori dalla practice a fine stagione');
  assert.ok(state.freeAgents.some((p) => p.id === star.id),
    'stella non promossa di nuovo free agent');
  assert.equal(star.practiceStarReturnSeason, undefined);
  assert.ok(state.inbox.some((item) => item.body?.includes('Stelle practice tornate free agent')
    && item.body.includes(star.name)), 'news offseason dichiara la stella tornata libera');

  // Taglio verso practice di un titolare 85+: rifiutato, resta in rosa.
  const roleCounts = {};
  for (const p of user.roster) roleCounts[p.role] = (roleCounts[p.role] ?? 0) + 1;
  const rosterStar = user.roster.find((p) => roleCounts[p.role] > 6)
    ?? user.roster[0];
  rosterStar.overall = 91;
  const cut = cutPlayer(state, user.id, rosterStar.id, { practiceSquad: true });
  assert.equal(cut.ok, false, 'taglio in practice di una stella rifiutato');
  assert.match(cut.reason, /niente practice squad/);
  assert.ok(user.roster.some((p) => p.id === rosterStar.id), 'stella resta in rosa');
}

// --- Stella promossa prima di fine stagione: resta in rosa ---
{
  const state = createCareer({ seed: 'stella-promossa' });
  ensureMarket(state);
  const user = state.teams.find((team) => team.isUser);
  const star = {
    id: 'stella-promossa-test', name: 'Promossa Test', firstName: 'Promossa',
    lastName: 'Test', role: 'LB', age: 27, overall: 88, potential: 89, number: 55,
    morale: 70, form: 70, condition: 95, injuredWeeks: 0, injuryDays: 0,
    contract: { salary: 4, yearsLeft: 0, type: 'veteran' },
  };
  state.freeAgents.push(star);
  assert.equal(signFreeAgentToPracticeSquad(state, user.id, star.id).ok, true);
  // Posto in rosa liberato dall'utente, poi promozione.
  user.roster.splice(user.roster.length - 1, 1);
  const promoted = promotePracticePlayer(state, user.id, star.id);
  assert.equal(promoted.ok, true, 'promozione stella practice riuscita');
  assert.equal(star.practiceStarReturnSeason, undefined);
  // Contratto pluriennale: isola il marchio practice dalla normale
  // scadenza del contratto annuale di promozione.
  star.contract.yearsLeft = 2;
  state.phase = 'season-end';
  assert.equal(beginOffseason(state, {
    standingsRows: [], archiveSeason: () => {},
  }), true);
  assert.ok(user.roster.some((p) => p.id === star.id),
    'stella promossa resta in rosa dopo fine stagione');
  assert.ok(!state.freeAgents.some((p) => p.id === star.id));
}


// --- Sconto svincolati forti e prezzo promozione (caso Gao) ---
{
  const state = createCareer({ seed: 'gao-sconto' });
  ensureMarket(state);
  const user = state.teams.find((team) => team.isUser);
  const star = {
    id: 'gao-test', name: 'Gao Test', firstName: 'Gao', lastName: 'Test',
    role: 'QB', age: 26, overall: 94, potential: 97, number: 8,
    morale: 67, form: 58, condition: 81, injuredWeeks: 0, injuryDays: 0,
    faWeeksUnsigned: 40, faDiscount: 0.2,
    contract: { salary: 27.17, yearsLeft: 0, type: 'veteran' },
  };
  const base = freeAgentAskingPrice(star, state);
  const effective = effectiveFreeAgentAskingPrice(star, state);
  assert.ok(effective <= base * 0.45,
    'stella 88+ invenduta 40 settimane sconta oltre il vecchio tetto 20%');
  assert.equal(practicePromotionSalary(star, state),
    Math.round(Math.max(0.55, effectiveFreeAgentAskingPrice(star, state, 1) * 0.55) * 100) / 100,
    'promozione = 55% della richiesta effettiva');
  // Niente svendita immediata: 5 settimane = 10% di sconto.
  const fresh = { ...star, id: 'gao-fresco', faWeeksUnsigned: 5, faDiscount: 0 };
  assert.ok(effectiveFreeAgentAskingPrice(fresh, state)
    >= freeAgentAskingPrice(fresh, state) * 0.88,
  'stella appena libera non si svende');
  // Firma in practice conserva lo sconto, promozione lo applica.
  state.freeAgents.push(star);
  assert.equal(signFreeAgentToPracticeSquad(state, user.id, star.id).ok, true);
  const quoted = practicePromotionSalary(star, state);
  user.roster.splice(user.roster.length - 3, 3);
  const promoted = promotePracticePlayer(state, user.id, star.id);
  assert.equal(promoted.ok, true, promoted.reason);
  assert.equal(star.contract.salary, quoted,
    'stipendio promozione uguale al prezzo dichiarato prima del clic');
  assert.equal(star.faDiscount, undefined, 'sconto azzerato dopo promozione');
}

// --- Riparazione salvataggi: stelle parcheggiate tornano free agent ---
{
  const state = createCareer({ seed: 'stelle-riparazione' });
  ensureMarket(state);
  const cpu = cpuOf(state);
  const parked = {
    id: 'parcheggiato-test', name: 'Parcheggiato Test', firstName: 'Parcheggiato',
    lastName: 'Test', role: 'CB', age: 26, overall: 93, potential: 94, number: 24,
    morale: 70, form: 70, condition: 95, injuredWeeks: 0, injuryDays: 0,
    practiceSeasons: 1,
    contract: { salary: 2.5, yearsLeft: 1, type: 'practice' },
  };
  cpu.practiceSquad = [parked];
  // Salvataggio vecchio: la riparazione non è ancora passata.
  delete state.market.practiceStarRepairVersion;
  const reloaded = structuredClone(state);
  ensureMarket(reloaded);
  const cpuAfter = reloaded.teams.find((team) => team.id === cpu.id);
  assert.ok(!cpuAfter.practiceSquad.some((p) => p.id === parked.id),
    'stella parcheggiata fuori dalla practice');
  assert.ok(reloaded.freeAgents.some((p) => p.id === parked.id),
    'stella parcheggiata di nuovo free agent firmabile');
  assert.equal(reloaded.market.practiceStarRepairVersion, 1);
  // Una tantum: chi cresce a 85+ in practice dopo non viene rilasciato.
  const grown = structuredClone(parked);
  grown.id = 'cresciuto-test'; grown.overall = 86;
  cpuAfter.practiceSquad = [grown];
  const reloaded2 = structuredClone(reloaded);
  ensureMarket(reloaded2);
  assert.ok(reloaded2.teams.find((team) => team.id === cpu.id)
    .practiceSquad.some((p) => p.id === grown.id),
  'cresciuto in practice non rilasciato dalla riparazione');
}

// --- Promozione per merito CPU senza limite d'età se molto più forte ---
{
  const state = createCareer({ seed: 'merito-practice' });
  ensureMarket(state);
  const cpu = cpuOf(state);
  for (const player of cpu.roster) {
    player.overall = 70; player.potential = 72; player.age = 27;
    player.injuryDays = 0; player.injuredWeeks = 0;
    player.contract = { salary: 0.5, yearsLeft: 2, type: 'veteran' };
  }
  const veteran = {
    id: 'merito-test', name: 'Merito Test', firstName: 'Merito', lastName: 'Test',
    role: 'QB', age: 31, overall: 84, potential: 84, number: 9,
    morale: 75, form: 75, condition: 95, injuredWeeks: 0, injuryDays: 0,
    contract: { salary: 2.5, yearsLeft: 1, type: 'practice' },
  };
  cpu.practiceSquad = [veteran];
  cpu.practiceEstablished = true;
  delete cpu.practiceMeritKey;
  maintainCpuRosters(state);
  assert.ok(cpu.roster.some((p) => p.id === veteran.id),
    'veterano 84 in practice promosso per merito anche a 31 anni');
}

// --- Planner stadio: strutture sotto livello 3 prima degli anelli ---
{
  const state = createCareer({ seed: 'planner-strutture' });
  ensureFinances(state);
  const cpu = cpuOf(state);
  cpu.finance.cash = 300;
  for (const sector of Object.values(cpu.stadium.sectors)) {
    sector.type = 'triple'; sector.services = [];
  }
  cpu.stadium.facilities = { comfort: 1, parking: 1, screen: 1, training: 1, medical: 1 };
  cpu.stadium.extras = { blimp: false };
  cpu.stadium.project = null;
  const occupancy = expectedAttendance(state, cpu) / stadiumCapacity(cpu.stadium);
  assert.ok(occupancy < 0.85, `non quasi esaurito nel test: ${occupancy.toFixed(2)}`);
  state.phase = 'preseason';
  planCpuInvestments(state);
  assert.ok(cpu.stadium.project, 'la CPU ricca investe comunque');
  assert.doesNotMatch(cpu.stadium.project.label, /Upgrade|Angoli/,
    `niente nuovi anelli con strutture a livello 1: scelto "${cpu.stadium.project.label}"`);
}

// --- Durate sfasate sponsor e naming, stessa regola per tutti ---
{
  const state = createCareer({ seed: 'durate-sfasate' });
  ensureFinances(state);
  const sponsorEnds = new Set(state.teams
    .map((team) => team.finance.sponsor.contract?.endSeason));
  assert.ok(sponsorEnds.size >= 2,
    `scadenze sponsor iniziali sfasate: ${[...sponsorEnds].join(', ')}`);
  for (const team of state.teams) {
    assert.ok(sponsorOffers(state, team)
      .every((o) => o.years >= 2 && o.years <= 4), 'offerte sponsor 2-4 anni');
    assert.ok(namingOffers(state, team)
      .every((o) => o.years >= 3 && o.years <= 5), 'offerte naming 3-5 anni');
  }
  const namingYears = new Set(state.teams.map((team) => namingOffers(state, team)
    .find((o) => o.offerId === 'kite' && o.variant === 'standard').years));
  assert.ok(namingYears.size >= 2,
    `durate naming sfasate tra squadre: ${[...namingYears].join(', ')}`);
}

console.log('practice-stelle-planner-sponsor-test: OK');
