// Test fase 4: draft, free agency, scambi/protezioni, tagli, finanze.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  beginOffseason, simulateSeason, startNextSeason, startRegularSeason,
} from '../src/engine/season.js';
import {
  autoCutRoster, closeFreeAgency, currentDraftPick, evaluateTrade,
  executeTrade, makeDraftPick, pickId, resolveProtections, scoutEstimate,
  signFreeAgent, signRecommendedFreeAgents, simulateDraftUntilUser, teamPicks,
} from '../src/engine/market.js';
import {
  chooseSponsor, financeSummary, payroll, setTicketPrice, staffPayroll,
} from '../src/engine/finances.js';

const state = createCareer({ seed: 'mercato-test' });
assert.equal(state.version, 4);
assert.ok(state.teams.every((team) => team.roster.length === 53));
assert.ok(state.teams.every((team) => team.finance.cash > 0 && payroll(team) > 50));
assert.ok(staffPayroll(state.teams[0]) > 3, 'staff ha un costo annuo');
assert.equal(teamPicks(state, 'user').length, 10, 'scelte future 2 anni x 5 round');

// Prezzo biglietto: più alto, meno spettatori attesi a parità resto.
const { expectedAttendance } = await import('../src/engine/finances.js');
setTicketPrice(state, state.teams[0], 30);
const cheap = expectedAttendance(state, state.teams[0]);
setTicketPrice(state, state.teams[0], 110);
const expensive = expectedAttendance(state, state.teams[0]);
assert.ok(cheap > expensive, 'biglietto caro riduce presenze');
setTicketPrice(state, state.teams[0], 55);
assert.equal(chooseSponsor(state, state.teams[0], 'tecnologico'), false,
  'sponsor non cambiabile a stagione in corso');

// Scambio equo giocatore/giocatore stesso ruolo.
const cpu = state.teams[1];
const give = [...state.teams[0].roster].filter((p) => p.role === 'WR').sort((a, b) => a.overall - b.overall)[0];
const receive = [...cpu.roster].filter((p) => p.role === 'WR')
  .sort((a, b) => Math.abs(a.overall - give.overall) - Math.abs(b.overall - give.overall))[0];
const fair = evaluateTrade(state, {
  fromTeamId: 'user', toTeamId: cpu.id,
  givePlayerIds: [give.id], receivePlayerIds: [receive.id],
});
assert.equal(fair.ok, true);
// Scambio assurdo rifiutato.
const star = [...cpu.roster].sort((a, b) => b.overall - a.overall)[0];
const weak = [...state.teams[0].roster].sort((a, b) => a.overall - b.overall)[0];
const absurd = evaluateTrade(state, {
  fromTeamId: 'user', toTeamId: cpu.id,
  givePlayerIds: [weak.id], receivePlayerIds: [star.id],
});
assert.equal(absurd.accepted, false, 'CPU rifiuta scambio sbilanciato');
// Scambio con scelta futura protetta top-3.
const firstPick = state.market.picks.find((pick) =>
  pick.year === state.season + 1 && pick.round === 1 && pick.originalTeamId === 'user');
const cpuWeak = [...cpu.roster].sort((a, b) => a.overall - b.overall)[0];
const pickTrade = executeTrade(state, {
  fromTeamId: 'user', toTeamId: cpu.id,
  givePickIds: [firstPick.id], receivePlayerIds: [cpuWeak.id],
  protectGivePickId: firstPick.id,
});
if (pickTrade.accepted) {
  assert.equal(firstPick.ownerTeamId, cpu.id);
  assert.equal(firstPick.protection, 'top3');
  // Protezione: se utente è tra le peggiori 3, la scelta torna e
  // la CPU riceve la 1ª dell'anno dopo senza protezione.
  const order = ['user', ...state.teams.filter((t) => t.id !== 'user').map((t) => t.id)];
  const notes = resolveProtections(state, state.season + 1, order);
  assert.equal(firstPick.ownerTeamId, 'user', 'scelta protetta torna al proprietario originale');
  const compensation = state.market.picks.find((pick) =>
    pick.year === state.season + 2 && pick.round === 1 && pick.originalTeamId === 'user');
  assert.equal(compensation.ownerTeamId, cpu.id, 'compensazione anno dopo senza protezione');
  assert.ok(notes.length >= 1);
}

// Stagione completa -> offseason interattiva.
simulateSeason(state);
assert.equal(state.phase, 'season-end');
assert.ok(state.teams.every((team) => team.finance.ledger.length > 10), 'movimenti finanziari registrati');
assert.equal(beginOffseason(state), true);
assert.equal(state.phase, 'offseason-draft');
assert.equal(state.draft.picks.length, 50, 'draft 5 round x 10 squadre');
assert.equal(state.draft.prospects.length, 70);
assert.ok(state.freeAgents.length > 50, 'free agent da contratti scaduti');
// Scouting imperfetto: stima diversa dal vero per qualcuno.
const userTeam = state.teams[0];
assert.ok(state.draft.prospects.some((prospect) =>
  scoutEstimate(state, userTeam, prospect).overall !== prospect.overall));
// Draft interattivo: CPU fino alla mia scelta, poi scelgo io.
simulateDraftUntilUser(state);
let pick = currentDraftPick(state);
if (pick?.ownerTeamId === 'user') {
  const prospect = state.draft.prospects.find((item) => !item.draftedBy);
  const result = makeDraftPick(state, prospect.id);
  assert.equal(result.ok, true);
  assert.equal(result.player.contract.type, 'rookie');
  assert.equal(result.player.contract.yearsLeft, 4);
  assert.ok(result.player.contract.salary <= 3.6, 'contratto rookie economico');
}
// Finisci draft in automatico.
let guard = 0;
while (state.phase === 'offseason-draft' && guard++ < 80) {
  simulateDraftUntilUser(state);
  pick = currentDraftPick(state);
  if (pick?.ownerTeamId === 'user') {
    const prospect = state.draft.prospects.find((item) => !item.draftedBy);
    makeDraftPick(state, prospect.id);
  }
}
assert.equal(state.phase, 'offseason-free-agency');
// Free agency: firma singola + consigliati, tetto 60.
const fa = [...state.freeAgents].sort((a, b) => b.overall - a.overall)[0];
const signed = signFreeAgent(state, 'user', fa.id, 3);
assert.equal(signed.ok, true);
assert.equal(signed.player.contract.yearsLeft, 3);
signRecommendedFreeAgents(state, 58);
assert.ok(userTeam.roster.length <= 60);
assert.equal(closeFreeAgency(state), true);
assert.equal(state.phase, 'preseason');
assert.ok(state.teams.every((team) => team.roster.length >= 53 && team.roster.length <= 60));
// Tagli a 53 e inizio stagione.
autoCutRoster(state, 'user');
assert.equal(userTeam.roster.length, 53);
assert.ok(userTeam.practiceSquad.length <= 8);
assert.equal(startRegularSeason(state), true);
assert.equal(state.phase, 'regular');
assert.ok(state.teams.every((team) => team.roster.length === 53));
assert.ok(state.teams.every((team) =>
  ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'K', 'P', 'LS']
    .every((role) => team.roster.some((player) => player.role === role))),
  'nessuna squadra senza un ruolo da titolare');
// Sponsor cambiabile in offseason/preseason, non in regular.
assert.equal(chooseSponsor(state, userTeam, 'sportivo'), false);

// Massa: 6 carriere, 2 stagioni ciascuna con offseason automatica.
let cashMin = Infinity;
let cashMax = -Infinity;
for (let i = 0; i < 6; i++) {
  const career = createCareer({ seed: `massa-mercato-${i}` });
  simulateSeason(career);
  assert.equal(startNextSeason(career), true);
  assert.ok(career.teams.every((team) => team.roster.length === 53));
  simulateSeason(career);
  for (const team of career.teams) {
    cashMin = Math.min(cashMin, team.finance.cash);
    cashMax = Math.max(cashMax, team.finance.cash);
    const summary = financeSummary(career, team);
    assert.ok(Number.isFinite(summary.cash));
  }
}
assert.ok(cashMin > -60, `cassa minima sotto controllo: ${cashMin}`);
assert.ok(cashMax < 260, `cassa massima senza accumulo assurdo: ${cashMax}`);

// UI: pagine reali, niente placeholder mercato/finanze, tab e modali.
const app = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
assert.doesNotMatch(app, /placeholderPage\('Mercato|placeholderPage\('Finanze/);
assert.match(app, /renderMarket/);
assert.match(app, /renderFinances/);
const marketPage = readFileSync(new URL('../src/ui/pages/market.js', import.meta.url), 'utf8');
assert.match(marketPage, /renderTabs/);
assert.match(marketPage, /market-scroll-list/);
assert.match(marketPage, /Protezione top-3/);
const financePage = readFileSync(new URL('../src/ui/pages/finances.js', import.meta.url), 'utf8');
assert.match(financePage, /Prezzi e sponsor/);
assert.match(financePage, /type = 'range'/);

console.log(`market-test PASS · cassa massa min ${cashMin.toFixed(1)} max ${cashMax.toFixed(1)} M€`);
