// Test fase 4: draft, free agency, scambi/protezioni, tagli, finanze.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  beginOffseason, simulateSeason, startNextSeason, startRegularSeason,
} from '../src/engine/season.js';
import {
  DRAFT_ROUNDS, PRACTICE_SQUAD_LIMIT, autoCutRoster, closeFreeAgency,
  computeDraftOrder, currentDraftPick, evaluateTrade, executeTrade,
  generateDraftClass, makeDraftPick, pickId, resolveProtections,
  rookieContractSalary, scoutEstimate, signFreeAgent,
  signRecommendedFreeAgents, simulateDraftUntilUser, teamPicks,
} from '../src/engine/market.js';
import {
  chooseSponsor, financeSummary, payroll, setTicketPrice, staffPayroll,
} from '../src/engine/finances.js';

const state = createCareer({ seed: 'mercato-test' });
assert.ok(state.version >= 5);
assert.ok(state.teams.every((team) => team.roster.length === 53));
assert.ok(state.teams.every((team) => team.finance.cash > 0 && payroll(team) > 50));
assert.ok(staffPayroll(state.teams[0]) > 3, 'staff ha un costo annuo');
assert.equal(DRAFT_ROUNDS, 7);
assert.equal(teamPicks(state, 'user').length, 14, 'scelte future 2 anni x 7 round');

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

// Ordine draft NFL: 18 non-playoff (peggiore prima, SOS a pari
// record), poi eliminate Wild Card/Divisional/Conference, perdente
// finale e campione ultimo.
{
  const ids = state.teams.map((team) => team.id);
  const rows = ids.map((teamId, index) => ({
    teamId, wins: 17 - Math.floor(index / 2), losses: Math.floor(index / 2),
    strengthOfSchedule: 0.4 + (index % 5) * 0.02,
  }));
  const savedPlayoffs = state.playoffs;
  state.playoffs = {
    seeds: ids.slice(0, 14),
    seedsByConference: { levante: ids.slice(0, 7), ponente: ids.slice(7, 14) },
    championId: ids[0], finalistId: ids[1],
    eliminatedRound: Object.fromEntries([
      ...ids.slice(8, 14).map((id) => [id, 'wildcard']),
      ...ids.slice(4, 8).map((id) => [id, 'divisional']),
      ...ids.slice(2, 4).map((id) => [id, 'conference']),
      [ids[1], 'final'],
    ]),
  };
  const order = computeDraftOrder(state, rows);
  assert.equal(order.length, ids.length);
  assert.equal(new Set(order).size, ids.length, 'ordine draft senza duplicati');
  assert.ok(order.slice(0, 18).every((id) => ids.slice(14).includes(id)),
    'prime 18 scelte alle non-playoff');
  assert.ok(order.slice(18, 24).every((id) => ids.slice(8, 14).includes(id)),
    'scelte 19-24 alle eliminate Wild Card');
  assert.ok(order.slice(24, 28).every((id) => ids.slice(4, 8).includes(id)),
    'scelte 25-28 alle eliminate Divisional');
  assert.ok(order.slice(28, 30).every((id) => ids.slice(2, 4).includes(id)),
    'scelte 29-30 alle perdenti Conference Finals');
  assert.equal(order[30], ids[1], 'perdente finale sceglie 31ª');
  assert.equal(order[31], ids[0], 'campione sceglie ultimo');
  state.playoffs = savedPlayoffs;
  // Classe ~280 bilanciata per ruolo, niente LS, specialisti contenuti.
  const draftClass = generateDraftClass(state, state.season + 1);
  assert.equal(draftClass.length, 280, 'classe draft da 280 prospetti');
  const roleCount = (role) => draftClass.filter((prospect) => prospect.role === role).length;
  assert.equal(roleCount('QB'), 14);
  assert.ok(roleCount('WR') >= 36 && roleCount('OL') >= 40 && roleCount('CB') >= 30,
    'ruoli principali coperti');
  assert.equal(roleCount('LS'), 0);
  assert.ok(draftClass.filter((prospect) => ['K', 'P'].includes(prospect.role))
    .every((prospect) => prospect.overall <= 78), 'specialisti mai in alto');
  // Stipendi rookie decrescenti per round e posizione.
  assert.ok(rookieContractSalary(1, 1) > rookieContractSalary(1, 32));
  assert.ok(rookieContractSalary(1, 32) > rookieContractSalary(2, 1));
  assert.ok(rookieContractSalary(6, 1) > rookieContractSalary(7, 32));
  assert.ok(rookieContractSalary(7, 32) >= 0.5);
}

// Stagione completa -> offseason interattiva.
simulateSeason(state);
assert.equal(state.phase, 'season-end');
assert.ok(state.teams.every((team) => team.finance.ledger.length > 10), 'movimenti finanziari registrati');
assert.equal(beginOffseason(state), true);
assert.equal(state.phase, 'offseason-draft');
assert.equal(state.draft.picks.length, state.teams.length * DRAFT_ROUNDS,
  'draft 7 round x 32 squadre');
assert.equal(state.draft.prospects.length, 280);
assert.equal(state.draft.picks.at(-1).overallPick, 224);
assert.ok(state.draft.picks.every((pick) => pick.pickInRound >= 1 && pick.pickInRound <= 32));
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
  assert.equal(result.player.contract.yearsLeft, [5,4,4,3,3,2,2][pick.round-1], 'durata rookie per round riforma');
  assert.ok(result.player.contract.salary <= 8.8, 'rookie scale riforma in testa');
}
// Finisci draft in automatico.
let guard = 0;
while (state.phase === 'offseason-draft' && guard++ < 300) {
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
assert.ok(userTeam.practiceSquad.length <= PRACTICE_SQUAD_LIMIT);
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
// Scelte leggibili anche con tante scelte nello stesso round:
// tabella una riga per scelta, niente elenco unito dai punti.
assert.match(marketPage, /picks-table/);
assert.match(marketPage, /Una riga per scelta/);
assert.match(marketPage, /picks-register-chip/);
assert.doesNotMatch(marketPage,
  /owned\.map\(\(pick\) => `\$\{pickLabel\(state, pick\)\} · valore/);
// Offerte ricevute a righe (Ricevi/Dai, una voce per riga) e
// scelte in Proponi divise per anno, ordinate round/valore.
assert.match(marketPage, /market-offer-side/);
assert.match(marketPage, /offerSide\('Ricevi'/);
assert.match(marketPage, /offerSide\('Dai'/);
// Anche nelle Offerte le righe sommano al totale valutato: somma
// piena e sconto consolidamento visibili come in Proponi, salario
// trattenuto a valore pieno, valori giocatore con state come motore.
assert.match(marketPage, /market-offer-discount/);
assert.match(marketPage, /offer\.retainedReceivePct \?\? 0/);
assert.doesNotMatch(marketPage, /card\.append\(el\('p', null, offer\.summary\)\)/);
assert.match(marketPage, /trade-pick-year/);
assert.match(marketPage, /Draft \$\{year\}/);
assert.match(marketPage, /a\.year - b\.year \|\| a\.round - b\.round/);
// In Proponi una scelta per riga, niente chip ammucchiate per anno.
assert.match(marketPage, /trade-pick-rows/);
assert.match(marketPage, /trade-pick-row/);
assert.doesNotMatch(marketPage, /trade-pick-chip/);
const marketCss = readFileSync(new URL('../assets/css/market.css', import.meta.url), 'utf8');
assert.match(marketCss, /\.market-offer-item \{/);
assert.match(marketCss, /\.trade-pick-year \{/);
assert.match(marketCss, /\.trade-pick-rows \{ display: grid;/);
assert.match(marketCss, /\.trade-pick-row \{/);
assert.doesNotMatch(marketCss, /\.trade-picks \{ display: flex; flex-wrap: wrap;/);
assert.match(marketCss, /\.picks-table \.numeric \{ text-align: right; \}/);
assert.match(marketCss, /\.picks-register-chips \{ display: flex; flex-wrap: wrap;/);
const financePage = readFileSync(new URL('../src/ui/pages/finances.js', import.meta.url), 'utf8');
assert.match(financePage, /Prezzi e sponsor/);
assert.match(financePage, /type = 'range'/);

// Draft e free agency facili da gestire: ordinamenti prospetti
// sulle stime scout, bisogni rosa, filtri rapidi e lista personale.
const {
  sortDraftProspects, rosterRoleNeeds, rosterRoleStatus, ROSTER_NEEDS_INFO,
  previousDraftRows,
} =
  await import('../src/ui/pages/market.js');
const draftEntries = [
  { prospect: { name: 'Alfa', role: 'WR', age: 22 }, estimate: { overall: 80, potentialMin: 82, potentialMax: 86 }, need: 0 },
  { prospect: { name: 'Beta', role: 'OL', age: 21 }, estimate: { overall: 76, potentialMin: 84, potentialMax: 88 }, need: 3 },
  { prospect: { name: 'Gamma', role: 'CB', age: 23 }, estimate: { overall: 78, potentialMin: 79, potentialMax: 81 }, need: 1 },
];
const draftNames = (list) => list.map((entry) => entry.prospect.name);
assert.deepEqual(draftNames(sortDraftProspects(draftEntries, 'stima')),
  ['Alfa', 'Gamma', 'Beta'], 'draft: stima scout prima');
assert.deepEqual(draftNames(sortDraftProspects(draftEntries, 'potenziale')),
  ['Beta', 'Alfa', 'Gamma'], 'draft: potenziale stimato');
assert.deepEqual(draftNames(sortDraftProspects(draftEntries, 'bisogni')),
  ['Beta', 'Gamma', 'Alfa'], 'draft: bisogni rosa prima');
assert.deepEqual(draftNames(sortDraftProspects(draftEntries, 'eta')),
  ['Beta', 'Alfa', 'Gamma'], 'draft: più giovani');
const needs = rosterRoleNeeds({ roster: [{ role: 'QB' }, { role: 'WR' }, { role: 'WR' }] });
assert.equal(needs.QB, 2, 'bisogni: QB mancano 2 su 3');
assert.equal(needs.WR, 4, 'bisogni: WR mancano 4 su 6');
assert.equal(needs.LS, 1, 'bisogni: LS mancante');
assert.match(marketPage, /Solo bisogni rosa/);
assert.match(marketPage, /Solo la mia lista/);
assert.match(marketPage, /Entro spazio cap/);
assert.match(marketPage, /Azzera filtri/);
assert.match(marketPage, /Bisogni rosa:/);
assert.match(marketPage, /Tue scelte rimaste/);
assert.match(marketCss, /\.market-needs \{/);
assert.match(marketCss, /\.market-star-button \{/);
// Bisogni rosa autoesplicativi: chip e badge mostrano
// attuale/obiettivo (es. WR 4/6), l'icona info accanto
// all'etichetta spiega rosa tipo/guida/practice, e la rosa
// completa chiarisce "almeno il numero tipo in ogni ruolo".
const status = rosterRoleStatus({
  roster: [{ role: 'WR' }, { role: 'WR' }, { role: 'WR' }, { role: 'WR' }],
  practiceSquad: [{ role: 'WR' }, { role: 'WR' }],
});
assert.deepEqual(status.WR, { current: 4, target: 6, missing: 2 },
  'bisogni: WR 4/6 mancano 2, practice non conta');
assert.match(ROSTER_NEEDS_INFO, /rosa tipo da 53/);
assert.match(ROSTER_NEEDS_INFO, /QB 3, RB 4, WR 6, TE 3, OL 9/);
assert.match(ROSTER_NEEDS_INFO, /DL 8, LB 7, CB 6, S 4/);
assert.match(ROSTER_NEEDS_INFO, /K, P e LS 1 ciascuno/);
assert.match(ROSTER_NEEDS_INFO, /guida, non un obbligo/);
assert.match(ROSTER_NEEDS_INFO, /practice squad non copre il bisogno finché non promuovi/);
assert.match(marketPage, /infoTooltip\('Bisogni rosa', ROSTER_NEEDS_INFO\)/,
  'tooltip bisogni rosa accanto all’etichetta');
assert.match(marketPage, /\$\{role\} \$\{current\}\/\$\{target\} · mancano \$\{count\}/,
  'chip bisogni con attuale/obiettivo');
assert.match(marketPage,
  /Bisogno rosa · \$\{role\} \$\{roleStatus\.current\}\/\$\{roleStatus\.target\} · mancano/,
  'badge bisogni con attuale/obiettivo');
assert.match(marketPage, /rosa completa per ruolo: almeno il numero tipo in ogni ruolo/);
assert.equal((marketPage.match(/(?:wrap|card)\.append\(needsSummary\(team,/g) ?? []).length, 3,
  'riga bisogni in draft, free agency e firma practice');
assert.equal((marketPage.match(/needBadge\(roleStatus,/g) ?? []).length, 3,
  'badge bisogni in draft, free agency e firma practice');
assert.match(marketCss, /\.market-needs \.info-tooltip-text \{[^}]*top: calc\(44px \+ \.45rem\);/,
  'tooltip bisogni si apre sotto la prima riga, non tagliato in alto');
assert.match(marketCss, /\.market-needs \.info-tooltip-text \{[^}]*left: 0;/,
  'tooltip bisogni allineato a sinistra, non fuori schermo');
assert.match(marketCss, /\.market-needs \.info-tooltip-button \{[^}]*border: 1px solid var\(--border\);/,
  'icona info bisogni visibile con bordo');
assert.match(marketCss,
  /@media \(max-width: 859px\) \{[\s\S]*?\.market-needs \.info-tooltip-button \{\s*width: 44px; height: 44px;/,
  'icona info bisogni target touch 44px su mobile');
// Filtri ruolo draft/free agency/practice: niente ricerca testuale
// in nessuna delle tre viste, allineate tra loro; chip a tutta
// larghezza e su una riga sola da 1024px, mai ammucchiati a destra
// su due righe.
assert.doesNotMatch(marketPage, /Cerca (prospetto|free agent)|searchBox|market-search/,
  'draft, free agency e firma practice senza campo di ricerca');
assert.doesNotMatch(marketCss, /market-search/,
  'niente CSS morto per la ricerca mercato rimossa');
assert.doesNotMatch(marketCss, /\.market-role-chips \{[^}]*justify-content: flex-end;/,
  'chip ruolo mai allineati a destra');
assert.match(marketCss,
  /@media \(min-width: 860px\) \{[\s\S]*?\.market-filters \{ grid-template-columns: minmax\(0, 1fr\); \}/,
  'filtri mercato a colonna singola su desktop');
assert.match(marketCss,
  /@media \(min-width: 1024px\) \{[\s\S]*?\.market-role-chips \{\s*display: grid;\s*grid-template-columns: 1\.6fr repeat\(12, minmax\(0, 1fr\)\);/,
  '13 chip ruolo su una riga sola da 1024px');

// Draft precedente fuori finestra: tabella riepilogativa delle
// scelte dei 7 round con squadra/logo di chi ha scelto, giocatore,
// ruolo e valore attuale. Il valore segue il giocatore oggi
// (anche se scambiato o free agent); chi non è più in lega non
// mostra un valore vecchio.
const previousPlayer = {
  id: 'prev-1', name: 'Stella Attuale', role: 'QB', age: 23,
  overall: 86, potential: 91, contract: { salary: 3, yearsLeft: 3, type: 'rookie' },
};
const previousState = {
  season: 2028,
  userTeamId: 'team-a',
  teams: [
    {
      id: 'team-a', city: 'Alfa', name: 'Bulls', logo: '🐂',
      color: '#123456', accent: '#abcdef', roster: [], practiceSquad: [],
    },
    {
      id: 'team-b', city: 'Beta', name: 'Wolves', logo: '🐺',
      color: '#654321', accent: '#fedcba', roster: [previousPlayer], practiceSquad: [],
    },
  ],
  freeAgents: [{
    id: 'prev-2', name: 'Libero Attuale', role: 'WR', age: 24,
    overall: 78, potential: 83, contract: { salary: 0.8, yearsLeft: 0, type: 'rookie' },
  }],
  draft: {
    year: 2027,
    prospects: [
      { id: 'prev-1', name: 'Stella Attuale', role: 'QB' },
      { id: 'prev-2', name: 'Libero Attuale', role: 'WR' },
      { id: 'prev-3', name: 'Uscito Lega', role: 'CB' },
    ],
    picks: [
      { overallPick: 224, round: 7, ownerTeamId: 'team-b', prospectId: 'prev-3', prospectName: 'Uscito Lega' },
      { overallPick: 1, round: 1, ownerTeamId: 'team-a', prospectId: 'prev-1', prospectName: 'Stella Attuale' },
      { overallPick: 33, round: 2, ownerTeamId: 'team-b', prospectId: 'prev-2', prospectName: 'Libero Attuale' },
      { overallPick: 225, round: 7, ownerTeamId: 'team-a', prospectId: null },
    ],
  },
};
const previousRows = previousDraftRows(previousState);
assert.deepEqual(previousRows.map((row) => row.overallPick), [1, 33, 224],
  'draft precedente: solo scelte effettuate, ordinate per numero');
assert.equal(previousRows[0].team.logo, '🐂',
  'draft precedente: logo della squadra che ha scelto');
assert.equal(previousRows[0].isUserTeam, true,
  'draft precedente: scelte utente riconoscibili');
assert.equal(previousRows[0].role, 'QB', 'draft precedente: ruolo giocatore');
assert.equal(previousRows[0].overall, 86, 'draft precedente: overall attuale');
assert.ok(previousRows[0].currentValue > 30,
  'draft precedente: valore attuale anche dopo uno scambio');
assert.ok(previousRows[1].currentValue > 0,
  'draft precedente: valore attuale da free agent');
assert.equal(previousRows[2].currentValue, null,
  'draft precedente: nessun valore inventato per chi è uscito dalla lega');
assert.match(marketPage, /previousDraftSummary\(state\)/,
  'tabella draft precedente nella pagina Draft non attiva');
assert.match(marketPage, /Valore attuale = valore di mercato del giocatore oggi/,
  'valore attuale spiegato in tabella');
assert.match(marketPage, /teamBadge\(row\.team\)/,
  'logo e nome squadra in tabella draft precedente');
assert.match(marketCss, /\.previous-draft-scroll \{[^}]*overflow: auto;/,
  'tabella draft precedente con scroll interno');
assert.match(marketCss, /\.previous-draft-table thead th \{[^}]*position: sticky;/,
  'intestazione tabella draft precedente fissa');

// Tagli in free agency: il pulsante Taglia è attivo già nella
// finestra (libera cap per firmare il sostituto), mentre practice
// e firme practice restano in preseason/stagione. Stessa regola
// nella scheda giocatore.
assert.match(marketPage, /const canCutRoster = canManageRoster \|\| state\.phase === 'offseason-free-agency'/,
  'taglio possibile in free agency nel Mercato');
assert.match(marketPage, /cut\.disabled = !canCutRoster/,
  'pulsante Taglia attivo in free agency');
const playerPage = readFileSync(new URL('../src/ui/pages/player.js', import.meta.url), 'utf8');
assert.match(playerPage, /const inFreeAgency = ctx\.state\.phase === 'offseason-free-agency'/,
  'scheda giocatore riconosce la free agency');
assert.match(playerPage, /addAction\('Taglia giocatore', \{\s*disabled: Boolean\(cutBlockedReason\)/,
  'Taglia giocatore attivo in free agency dalla scheda');

console.log(`market-test PASS · cassa massa min ${cashMin.toFixed(1)} max ${cashMax.toFixed(1)} M€`);
