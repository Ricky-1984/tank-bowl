// Lega a 32: calendario NFL-style (rotazioni, bye, settimana 18,
// casa/trasferta), classifiche, tiebreaker NFL e ordine draft.
// Esegui: node tests/league-32-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CONFERENCES, DIVISIONS, LEAGUE_TEAMS_COUNT, PLAYOFF_TEAMS_PER_CONFERENCE,
  computeLeagueRecords, conferenceLabel, conferenceStandings,
  createLeagueSchedule, divisionKey, divisionLabel, draftOrder,
  leagueStandings, playoffSeeds, rankDivision,
} from '../src/engine/league.js';
import { CPU_TEAMS } from '../src/data/names.js';

function makeTeams() {
  const teams = [];
  for (const conference of CONFERENCES) {
    for (const division of DIVISIONS) {
      for (let i = 1; i <= 4; i++) {
        teams.push({ id: `${conference}-${division}-${i}`, conference, division });
      }
    }
  }
  return teams;
}
const teams = makeTeams();
const teamById = new Map(teams.map((team) => [team.id, team]));

// Stato con sole partite costruite a mano: [casa, trasferta, puntiCasa, puntiTrasferta]
function stateFromResults(results, extra = {}) {
  return {
    teams,
    season: 2026,
    seed: 'tiebreaker-test',
    schedule: results.map(([homeId, awayId, homePoints, awayPoints], index) => ({
      id: `test-${index}`,
      stage: 'regular',
      round: index + 1,
      homeId,
      awayId,
      played: true,
      score: [homePoints, awayPoints],
      winnerId: homePoints === awayPoints ? null : homePoints > awayPoints ? homeId : awayId,
      boxScore: null,
    })),
    ...extra,
  };
}
const win = (winnerId, loserId, margin = 7) => [winnerId, loserId, 14 + margin, 14];
// Campioni di division levante con record pulito, per isolare le wild card.
function levanteChampions() {
  const results = [];
  for (const division of DIVISIONS) {
    results.push(win(`levante-${division}-1`, 'ponente-est-4'));
    results.push(win(`levante-${division}-1`, 'ponente-nord-4'));
  }
  return results;
}
function conferenceRow(state, conference, teamId) {
  return conferenceStandings(state, conference).find((row) => row.teamId === teamId);
}

// --- Costanti ed etichette -------------------------------------------
assert.deepEqual(CONFERENCES, ['levante', 'ponente']);
assert.deepEqual(DIVISIONS, ['est', 'nord', 'sud', 'ovest']);
assert.equal(LEAGUE_TEAMS_COUNT, 32);
assert.equal(PLAYOFF_TEAMS_PER_CONFERENCE, 7);
assert.equal(divisionKey(teams[0]), 'levante-est');
assert.equal(divisionKey('ponente', 'sud'), 'ponente-sud');
assert.equal(conferenceLabel('levante'), 'East');
assert.equal(conferenceLabel(teams[16]), 'West');
assert.equal(divisionLabel('ovest'), 'Mountain');
assert.equal(divisionLabel(teams[0]), 'East Atlantic');
assert.equal(divisionLabel('nord'), 'Central');
assert.equal(divisionLabel('sud'), 'Pacific');

// --- Colori CPU: combinazioni varie e tutte distinte --------------
assert.equal(CPU_TEAMS.length, 32);
assert.equal(new Set(CPU_TEAMS.map((team) => team.color)).size, 32, 'colori primari CPU tutti diversi');
assert.equal(new Set(CPU_TEAMS.map((team) => team.accent)).size, 32, 'accenti CPU tutti diversi');
assert.equal(new Set(CPU_TEAMS.map((team) => `${team.color}/${team.accent}`)).size, 32, 'combinazioni CPU tutte diverse');
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const colorDistance = (a, b) => Math.hypot(...rgb(a).map((value, i) => value - rgb(b)[i]));
for (const team of CPU_TEAMS) {
  assert.match(team.color, /^#[0-9a-f]{6}$/);
  assert.match(team.accent, /^#[0-9a-f]{6}$/);
  assert.ok(colorDistance(team.color, team.accent) >= 110,
    `${team.city} ${team.name}: accento troppo vicino al colore principale`);
}
for (let i = 0; i < CPU_TEAMS.length; i++) {
  for (let j = i + 1; j < CPU_TEAMS.length; j++) {
    assert.ok(colorDistance(CPU_TEAMS[i].color, CPU_TEAMS[j].color) >= 28,
      `${CPU_TEAMS[i].name} e ${CPU_TEAMS[j].name}: colori primari troppo simili`);
  }
}

// --- Calendario: invarianti su un ciclo completo di rotazioni -------
const intraPartnerBySeason = new Map();
const interDivisionBySeason = new Map();
const extraDivisionBySeason = new Map();
for (let season = 2026; season < 2038; season++) {
  // Posizioni precedenti variate per division e stagione.
  const positions = {};
  for (const team of teams) {
    const base = Number(team.id.at(-1));
    const shift = (season + DIVISIONS.indexOf(team.division)
      + CONFERENCES.indexOf(team.conference)) % 4;
    positions[team.id] = ((base - 1 + shift) % 4) + 1;
  }
  const schedule = createLeagueSchedule(teams, season, {
    previousDivisionPositions: positions,
  });
  assert.equal(schedule.length, 272, `${season}: 272 partite`);
  const categoryCounts = {};
  for (const fixture of schedule) {
    categoryCounts[fixture.category] = (categoryCounts[fixture.category] ?? 0) + 1;
    assert.equal(fixture.stage, 'regular');
    assert.equal(fixture.played, false);
    assert.equal(fixture.score, null);
    assert.equal(fixture.winnerId, null);
    assert.ok(!('date' in fixture) && !('time' in fixture) && !('slot' in fixture),
      'fixture base senza date/slot');
  }
  assert.deepEqual(categoryCounts, {
    division: 96,
    'intra-conference': 64,
    'inter-conference': 64,
    position: 32,
    'extra-interconference': 16,
  }, `${season}: conteggi categorie`);
  for (let round = 1; round <= 18; round++) {
    const fixtures = schedule.filter((fixture) => fixture.round === round);
    const expected = round >= 5 && round <= 12 ? 14 : 16;
    assert.equal(fixtures.length, expected, `${season} settimana ${round}`);
    const playing = new Set(fixtures.flatMap((f) => [f.homeId, f.awayId]));
    assert.equal(playing.size, expected * 2, 'nessuna squadra gioca due volte');
    if (round === 18) {
      assert.ok(fixtures.every((f) => f.category === 'division'),
        'settimana 18 tutta divisionale');
    }
    if (round < 18) {
      const divisionFixtures = fixtures.filter((f) => f.category === 'division').length;
      assert.ok(divisionFixtures >= 3 && divisionFixtures <= 6,
        `${season} settimana ${round}: ${divisionFixtures} partite divisionali`);
    }
  }
  for (const team of teams) {
    const games = schedule
      .filter((f) => f.homeId === team.id || f.awayId === team.id)
      .sort((a, b) => a.round - b.round);
    assert.equal(games.length, 17, `${season} ${team.id}: 17 partite`);
    const byeRounds = Array.from({ length: 18 }, (_, i) => i + 1)
      .filter((round) => !games.some((f) => f.round === round));
    assert.equal(byeRounds.length, 1, `${team.id}: un bye`);
    assert.ok(byeRounds[0] >= 5 && byeRounds[0] <= 12, 'bye nelle settimane 5-12');
    const expectedHome = (season % 2 === 0) === (team.conference === 'levante') ? 9 : 8;
    assert.equal(games.filter((f) => f.homeId === team.id).length, expectedHome,
      `${season} ${team.id}: casa ${expectedHome}`);
    const sequence = games.map((f) => (f.homeId === team.id ? 'H' : 'A')).join('');
    assert.ok(!/HHHH|AAAA/.test(sequence), `${season} ${team.id}: serie max 3 (${sequence})`);
    // Formula avversari per categoria.
    const byCategory = (category) => games.filter((f) => f.category === category);
    const opponentOf = (f) => teamById.get(f.homeId === team.id ? f.awayId : f.homeId);
    const divisionGames = byCategory('division');
    assert.equal(divisionGames.length, 6);
    for (const rival of teams.filter(
      (t) => t.conference === team.conference && t.division === team.division && t.id !== team.id,
    )) {
      const meetings = divisionGames.filter((f) => opponentOf(f).id === rival.id);
      assert.equal(meetings.length, 2, 'rivale divisionale due volte');
      assert.equal(meetings.filter((f) => f.homeId === team.id).length, 1,
        'una in casa e una fuori contro ogni rivale');
      assert.ok(Math.abs(meetings[0].round - meetings[1].round) >= 6,
        'rivincite divisionali distanti almeno 6 settimane');
    }
    // Partite divisionali mischiate e distribuite su tutta la
    // stagione (richiesta Riccardo): mai tutte all'inizio.
    const divisionRounds = divisionGames.map((f) => f.round).sort((a, b) => a - b);
    assert.deepEqual(
      [divisionRounds.filter((r) => r <= 6).length,
        divisionRounds.filter((r) => r > 6 && r <= 12).length,
        divisionRounds.filter((r) => r > 12).length],
      [2, 2, 2],
      `${season} ${team.id}: 2 divisionali per terzo (${divisionRounds})`,
    );
    assert.equal(divisionRounds.filter((r) => r <= 9).length, 3,
      '3 divisionali nelle prime 9 settimane');
    assert.equal(divisionRounds.filter((r) => r > 9).length, 3,
      '3 divisionali nelle ultime 9 settimane');
    for (let i = 1; i < divisionRounds.length; i++) {
      assert.ok(divisionRounds[i] - divisionRounds[i - 1] <= 6,
        'mai più di 6 settimane tra due divisionali');
    }
    const intra = byCategory('intra-conference');
    assert.equal(intra.length, 4);
    assert.equal(new Set(intra.map((f) => opponentOf(f).division)).size, 1,
      'intra: una sola division avversaria');
    assert.ok(intra.every((f) => opponentOf(f).conference === team.conference
      && opponentOf(f).division !== team.division));
    assert.equal(intra.filter((f) => f.homeId === team.id).length, 2, 'intra 2 casa/2 fuori');
    const inter = byCategory('inter-conference');
    assert.equal(inter.length, 4);
    assert.equal(new Set(inter.map((f) => opponentOf(f).division)).size, 1,
      'inter: una sola division avversaria');
    assert.ok(inter.every((f) => opponentOf(f).conference !== team.conference));
    assert.equal(inter.filter((f) => f.homeId === team.id).length, 2, 'inter 2 casa/2 fuori');
    const positionGames = byCategory('position');
    assert.equal(positionGames.length, 2);
    assert.deepEqual(
      new Set(positionGames.map((f) => opponentOf(f).division)),
      new Set(DIVISIONS.filter(
        (d) => d !== team.division && d !== opponentOf(intra[0]).division,
      )),
      'position: le altre due division della conference',
    );
    assert.ok(positionGames.every(
      (f) => positions[opponentOf(f).id] === positions[team.id],
    ), 'position: stessa posizione dell\'anno prima');
    assert.equal(positionGames.filter((f) => f.homeId === team.id).length, 1,
      'position 1 casa/1 fuori');
    const extra = byCategory('extra-interconference');
    assert.equal(extra.length, 1);
    assert.notEqual(opponentOf(extra[0]).conference, team.conference);
    assert.equal(positions[opponentOf(extra[0]).id], positions[team.id],
      'extra: stessa posizione');
    assert.equal(extra[0].homeId === team.id, expectedHome === 9,
      'extra in casa alla conference con 9 casalinghe');
    if (team.id === 'levante-est-1') {
      intraPartnerBySeason.set(season, opponentOf(intra[0]).division);
      interDivisionBySeason.set(season, opponentOf(inter[0]).division);
      extraDivisionBySeason.set(season, opponentOf(extra[0]).division);
    }
  }
}
// Rotazioni: intra cicla le 3 division in 3 anni, inter le 4 in 4,
// extra = division interconference di due anni prima.
assert.deepEqual(
  new Set([2026, 2027, 2028].map((s) => intraPartnerBySeason.get(s))),
  new Set(['nord', 'sud', 'ovest']),
);
assert.deepEqual(
  new Set([2026, 2027, 2028, 2029].map((s) => interDivisionBySeason.get(s))),
  new Set(DIVISIONS),
);
for (let season = 2028; season < 2038; season++) {
  assert.equal(extraDivisionBySeason.get(season), interDivisionBySeason.get(season - 2),
    `${season}: extra contro la division inter di due anni prima`);
}

// Formati posizioni precedenti equivalenti + default + validazione.
{
  const byMap = {};
  teams.forEach((team) => { byMap[team.id] = 5 - Number(team.id.at(-1)); });
  const byDivisionList = {};
  for (const conference of CONFERENCES) {
    for (const division of DIVISIONS) {
      byDivisionList[`${conference}-${division}`] = [4, 3, 2, 1]
        .map((i) => `${conference}-${division}-${i}`);
    }
  }
  const nested = {};
  for (const conference of CONFERENCES) {
    nested[conference] = {};
    for (const division of DIVISIONS) {
      nested[conference][division] = byDivisionList[`${conference}-${division}`];
    }
  }
  const reference = createLeagueSchedule(teams, 2027, { previousDivisionPositions: byMap });
  assert.deepEqual(
    createLeagueSchedule(teams, 2027, { previousDivisionPositions: byDivisionList }),
    reference,
  );
  assert.deepEqual(
    createLeagueSchedule(teams, 2027, { previousDivisionPositions: nested }),
    reference,
  );
  assert.deepEqual(
    createLeagueSchedule(teams, 2027, { previousDivisionPositions: new Map(Object.entries(byMap)) }),
    reference,
  );
  assert.equal(createLeagueSchedule(teams, 2027).length, 272, 'posizioni di default');
  assert.throws(() => createLeagueSchedule(teams.slice(0, 31), 2027), /32 squadre/);
  const duplicate = { ...byMap, 'levante-est-2': byMap['levante-est-1'] };
  assert.throws(
    () => createLeagueSchedule(teams, 2027, { previousDivisionPositions: duplicate }),
    /duplicata/,
  );
}

// --- Record: pareggi, split division/conference, touchdown ----------
{
  const state = stateFromResults([
    ['levante-est-1', 'levante-est-2', 20, 20],
    win('levante-est-1', 'ponente-est-1'),
    ['levante-est-2', 'levante-nord-1', 10, 17],
  ]);
  state.schedule[1].boxScore = {
    teams: [
      { touchdowns: 2, defensiveTouchdowns: 1 },
      { touchdowns: 1, defensiveTouchdowns: 0 },
    ],
  };
  const records = computeLeagueRecords(state);
  const first = records.get('levante-est-1');
  assert.equal(first.wins, 1);
  assert.equal(first.ties, 1);
  assert.equal(first.pct, 0.75, 'pareggio vale 0.5');
  assert.equal(first.divisionTies, 1);
  assert.equal(first.conferencePlayed, 1);
  assert.equal(first.touchdownsFor, 3, 'TD = touchdowns + defensiveTouchdowns');
  assert.equal(first.netTouchdowns, 2);
  assert.equal(records.get('levante-est-2').pct, 0.25);
}

// --- Tiebreaker divisionale: scontri diretti prima del record division
{
  const state = stateFromResults([
    win('levante-est-1', 'levante-est-2'), // scontro diretto
    win('levante-est-3', 'levante-est-1'),
    win('levante-est-1', 'ponente-est-1'),
    win('levante-est-2', 'levante-est-3'),
    win('levante-est-2', 'levante-est-4'),
  ]);
  // Entrambe 2-1; est-2 ha record divisionale migliore (2-1 vs 1-1)
  // ma ha perso lo scontro diretto.
  const rows = rankDivision(state, 'levante', 'est');
  assert.equal(rows[0].teamId, 'levante-est-1');
  assert.equal(rows[0].tiebreakReason, 'Scontri diretti');
  assert.equal(rows[1].teamId, 'levante-est-2');
}
// Scontri diretti pari: decide il record in division.
{
  const state = stateFromResults([
    win('levante-est-1', 'levante-est-2'),
    win('levante-est-2', 'levante-est-1'),
    win('levante-est-1', 'levante-est-3'),
    win('levante-est-2', 'ponente-est-1'),
  ]);
  const rows = rankDivision(state, 'levante', 'est');
  assert.equal(rows[0].teamId, 'levante-est-1', 'record divisionale 2-1 vs 1-1');
  assert.equal(rows[0].tiebreakReason, 'Record in Division');
}
// Tre squadre a pari record: sweep negli scontri diretti.
{
  const state = stateFromResults([
    win('levante-est-1', 'levante-est-2'),
    win('levante-est-1', 'levante-est-3'),
    win('levante-est-2', 'levante-est-3'),
    win('ponente-est-1', 'levante-est-1'),
    win('ponente-est-2', 'levante-est-1'),
    win('levante-est-2', 'ponente-est-1'),
    win('ponente-est-2', 'levante-est-2'),
    win('levante-est-3', 'ponente-est-1'),
    win('levante-est-3', 'ponente-est-2'),
  ]);
  // Tutte 2-2, est-1 ha battuto entrambe le altre.
  const rows = rankDivision(state, 'levante', 'est');
  assert.equal(rows[0].teamId, 'levante-est-1');
  assert.equal(rows[0].tiebreakReason, 'Scontri diretti (sweep)');
  assert.equal(rows[1].teamId, 'levante-est-2', 'poi scontro diretto a 2');
}

// --- Playoff: campioni 1-4 anche con wild card dal record migliore --
{
  const results = [
    // levante-est-1 campione 6-0, est-2 wild card 5-1.
    win('levante-est-1', 'levante-est-2'),
    ...[1, 2, 3, 4, 5].map((i) => win('levante-est-1', `ponente-est-${((i - 1) % 4) + 1}`)),
    ...[1, 2, 3, 4, 5].map((i) => win('levante-est-2', `ponente-nord-${((i - 1) % 4) + 1}`)),
    // Altri campioni: sud/ovest 3-1, nord 2-2.
    win('levante-sud-1', 'ponente-sud-1'), win('levante-sud-1', 'ponente-sud-2'),
    win('levante-sud-1', 'ponente-sud-3'), win('ponente-sud-4', 'levante-sud-1'),
    win('levante-ovest-1', 'ponente-ovest-1'), win('levante-ovest-1', 'ponente-ovest-2'),
    win('levante-ovest-1', 'ponente-ovest-3'), win('ponente-ovest-4', 'levante-ovest-1'),
    win('levante-nord-1', 'ponente-nord-1'), win('levante-nord-1', 'ponente-nord-2'),
    win('ponente-nord-3', 'levante-nord-1'), win('ponente-nord-4', 'levante-nord-1'),
  ];
  const state = stateFromResults(results);
  const rows = conferenceStandings(state, 'levante');
  assert.equal(rows[3].teamId, 'levante-nord-1', 'campione nord testa di serie 4');
  assert.equal(rows[3].seed, 4);
  assert.equal(rows[3].playoffStatus, 'division-champion');
  assert.equal(rows[4].teamId, 'levante-est-2', 'wild card migliore testa di serie 5');
  assert.equal(rows[4].seed, 5);
  assert.equal(rows[4].playoffStatus, 'wild-card');
  assert.equal(playoffSeeds(state).levante.length, 7);
}

// --- Wild card: record in conference ---------------------------------
{
  const state = stateFromResults([
    ...levanteChampions(),
    // est-2: 2-1 tutto in conference; nord-2: 2-1 tutto fuori.
    win('levante-est-2', 'levante-sud-2'),
    win('levante-est-2', 'levante-ovest-2'),
    win('ponente-est-1', 'levante-est-2'),
    win('levante-nord-2', 'ponente-est-2'),
    win('levante-nord-2', 'ponente-est-3'),
    win('ponente-nord-1', 'levante-nord-2'),
  ]);
  const a = conferenceRow(state, 'levante', 'levante-est-2');
  const b = conferenceRow(state, 'levante', 'levante-nord-2');
  assert.equal(a.seed, 5);
  assert.equal(a.tiebreakReason, 'Record in Conference');
  assert.ok(a.conferenceRank < b.conferenceRank);
}
// Wild card: avversari comuni (minimo 4) a pari record conference.
{
  const common = ['levante-sud-2', 'levante-sud-3', 'levante-ovest-2', 'levante-ovest-3'];
  const results = [...levanteChampions()];
  // est-2: 4-0 contro i comuni, 0-4 nelle altre di conference, 0-2 fuori.
  for (const opponent of common) results.push(win('levante-est-2', opponent));
  for (const opponent of ['levante-sud-4', 'levante-ovest-4', 'levante-nord-3', 'levante-nord-4']) {
    results.push(win(opponent, 'levante-est-2'));
  }
  results.push(win('ponente-est-1', 'levante-est-2'), win('ponente-est-2', 'levante-est-2'));
  // nord-2: 2-2 contro i comuni, 2-4 fuori conference. Entrambe 4-6,
  // record conference .500.
  results.push(win('levante-nord-2', common[0]), win('levante-nord-2', common[2]));
  results.push(win(common[1], 'levante-nord-2'), win(common[3], 'levante-nord-2'));
  results.push(win('levante-nord-2', 'ponente-nord-1'), win('levante-nord-2', 'ponente-nord-2'));
  for (const opponent of ['ponente-sud-1', 'ponente-sud-2', 'ponente-ovest-1', 'ponente-ovest-2']) {
    results.push(win(opponent, 'levante-nord-2'));
  }
  const state = stateFromResults(results);
  const a = conferenceRow(state, 'levante', 'levante-est-2');
  const b = conferenceRow(state, 'levante', 'levante-nord-2');
  assert.ok(a.conferenceRank < b.conferenceRank, 'avversari comuni 4-0 vs 2-2');
  assert.equal(a.tiebreakReason, 'Record contro avversari comuni');
}
// Wild card: strength of victory.
{
  const state = stateFromResults([
    ...levanteChampions(),
    // est-2 batte una squadra forte, nord-2 una debole; entrambe 1-1
    // fuori conference, nessun avversario comune.
    win('levante-est-2', 'ponente-est-1'),
    win('ponente-est-2', 'levante-est-2'),
    win('ponente-est-1', 'ponente-sud-1'),
    win('ponente-est-1', 'ponente-sud-2'),
    win('ponente-est-1', 'ponente-sud-3'),
    win('levante-nord-2', 'ponente-nord-1'),
    win('ponente-nord-2', 'levante-nord-2'),
    win('ponente-sud-1', 'ponente-nord-1'),
    win('ponente-sud-2', 'ponente-nord-1'),
  ]);
  const a = conferenceRow(state, 'levante', 'levante-est-2');
  const b = conferenceRow(state, 'levante', 'levante-nord-2');
  assert.equal(a.seed, 5);
  assert.match(a.tiebreakReason, /strength of victory/);
  assert.ok(a.conferenceRank < b.conferenceRank);
}
// Wild card: classifica combinata punti segnati/subiti.
{
  const state = stateFromResults([
    ...levanteChampions(),
    ['levante-est-2', 'ponente-est-1', 30, 0],
    ['ponente-est-2', 'levante-est-2', 10, 0],
    ['levante-nord-2', 'ponente-nord-1', 10, 0],
    ['ponente-nord-2', 'levante-nord-2', 30, 0],
  ]);
  const a = conferenceRow(state, 'levante', 'levante-est-2');
  const b = conferenceRow(state, 'levante', 'levante-nord-2');
  assert.equal(a.seed, 5);
  assert.equal(a.tiebreakReason, 'Classifica combinata punti in Conference');
  assert.ok(a.conferenceRank < b.conferenceRank);
}
// Wild card 3+: riduzione alla migliore di ogni division.
{
  const state = stateFromResults([
    ...levanteChampions().map((r) => r),
    // Campioni a 2-0; candidate wild card tutte 2-2 in ciclo:
    // nord-2 batte est-2, est-2 batte est-3, est-3 batte nord-2.
    win('levante-nord-2', 'levante-est-2'),
    win('levante-est-2', 'levante-est-3'),
    win('levante-est-3', 'levante-nord-2'),
    win('levante-est-2', 'ponente-est-1'), win('ponente-est-2', 'levante-est-2'),
    win('levante-est-3', 'ponente-est-3'), win('ponente-nord-1', 'levante-est-3'),
    win('levante-nord-2', 'ponente-nord-2'), win('ponente-nord-3', 'levante-nord-2'),
  ]);
  // La riduzione elimina est-3 (dietro est-2 in division), poi lo
  // scontro diretto a 2 premia nord-2.
  const rows = conferenceStandings(state, 'levante');
  assert.deepEqual(
    rows.slice(4, 7).map((row) => row.teamId),
    ['levante-nord-2', 'levante-est-2', 'levante-est-3'],
  );
  assert.equal(rows[4].tiebreakReason, 'Scontri diretti');
}
// Sorteggio deterministico a parita' totale.
{
  const state = stateFromResults([
    ...levanteChampions(),
    ['levante-est-2', 'ponente-est-1', 20, 10],
    ['ponente-est-2', 'levante-est-2', 20, 10],
    ['levante-nord-2', 'ponente-nord-1', 20, 10],
    ['ponente-nord-2', 'levante-nord-2', 20, 10],
  ]);
  const first = conferenceStandings(state, 'levante');
  const second = conferenceStandings(state, 'levante');
  assert.deepEqual(
    first.map((row) => row.teamId),
    second.map((row) => row.teamId),
    'stesso seed, stesso ordine',
  );
  const tied = first.filter(
    (row) => ['levante-est-2', 'levante-nord-2'].includes(row.teamId),
  );
  assert.equal(tied[0].seed, 5);
  assert.equal(tied[0].tiebreakReason, 'Sorteggio deterministico');
}

// --- Stagione intera simulata: seeds, righe, draft -------------------
{
  const schedule = createLeagueSchedule(teams, 2026);
  schedule.forEach((fixture, index) => {
    fixture.played = true;
    if (index % 23 === 0) {
      fixture.score = [17, 17];
      fixture.winnerId = null;
    } else if (index % 3 === 0) {
      fixture.score = [14, 21];
      fixture.winnerId = fixture.awayId;
    } else {
      fixture.score = [24, 17];
      fixture.winnerId = fixture.homeId;
    }
    fixture.boxScore = {
      teams: [
        { touchdowns: 3, defensiveTouchdowns: 0 },
        { touchdowns: 2, defensiveTouchdowns: 0 },
      ],
    };
  });
  const state = { teams, schedule, season: 2026, seed: 'stagione-intera' };
  const seeds = playoffSeeds(state);
  for (const conference of CONFERENCES) {
    assert.equal(seeds[conference].length, 7);
    const rows = conferenceStandings(state, conference);
    assert.equal(rows.length, 16);
    assert.deepEqual(rows.slice(0, 7).map((row) => row.teamId), seeds[conference]);
    assert.ok(rows.slice(0, 4).every(
      (row) => row.divisionRank === 1 && row.playoffStatus === 'division-champion',
    ));
    assert.ok(rows.slice(4, 7).every((row) => row.playoffStatus === 'wild-card'));
    assert.ok(rows.slice(7).every((row) => row.seed === null && row.playoffStatus === 'out'));
    for (const row of rows) {
      assert.equal(row.played, 17);
      assert.equal(row.wins + row.losses + row.ties, 17);
      assert.ok(row.tiebreakReason, 'motivo tiebreaker presente');
      assert.equal(row.team.id, row.teamId);
    }
  }
  const league = leagueStandings(state);
  assert.equal(league.length, 32);
  assert.deepEqual(
    league.map((row) => row.position),
    Array.from({ length: 32 }, (_, i) => i + 1),
  );
  assert.equal(new Set(league.map((row) => row.teamId)).size, 32);
  for (let i = 1; i < league.length; i++) {
    assert.ok(league[i - 1].pct >= league[i].pct, 'percentuale decrescente');
  }
  // Ordine draft con eliminazioni esplicite: 18 non playoff, poi
  // gruppi per turno, campione ultimo.
  const playoffIds = [...seeds.levante, ...seeds.ponente];
  const eliminated = {};
  playoffIds.slice(0, 6).forEach((id) => { eliminated[id] = 'wildcard'; });
  playoffIds.slice(6, 10).forEach((id) => { eliminated[id] = 'divisional'; });
  playoffIds.slice(10, 12).forEach((id) => { eliminated[id] = 'conference'; });
  eliminated[playoffIds[12]] = 'final';
  const championId = playoffIds[13];
  const order = draftOrder(
    { ...state, playoffs: { championId } },
    { eliminated },
  );
  assert.equal(order.length, 32);
  assert.equal(new Set(order).size, 32);
  assert.deepEqual(
    new Set(order.slice(0, 18)),
    new Set(teams.map((t) => t.id).filter((id) => !playoffIds.includes(id))),
    'prime 18 scelte alle non playoff',
  );
  assert.deepEqual(new Set(order.slice(18, 24)), new Set(playoffIds.slice(0, 6)));
  assert.deepEqual(new Set(order.slice(24, 28)), new Set(playoffIds.slice(6, 10)));
  assert.deepEqual(new Set(order.slice(28, 30)), new Set(playoffIds.slice(10, 12)));
  assert.equal(order[30], playoffIds[12], 'finalista perdente penultima');
  assert.equal(order[31], championId, 'campione ultimo');
  // Senza informazioni playoff: proiezione completa.
  assert.equal(draftOrder(state).length, 32);
}


// --- Calendario Lega a tabelle (come le classifiche) -----------------
{
  const leagueUi = readFileSync(new URL('../src/ui/pages/league.js', import.meta.url), 'utf8');
  const matchCss = readFileSync(new URL('../assets/css/match.css', import.meta.url), 'utf8');
  // Niente lista testuale residua nel pannello calendario.
  assert.doesNotMatch(leagueUi, /fixture-list|league-fixture-list|fixtureItem/);
  // Una tabella per giornata, stessa cornice delle classifiche.
  assert.match(leagueUi, /function calendarDayTable\(state, date, fixtures, week\)/);
  assert.match(leagueUi, /'table-wrap league-calendar-wrap'/);
  assert.match(leagueUi, /'data-table season-table league-calendar-table'/);
  assert.match(leagueUi, /formatDate\(date\)/);
  assert.match(leagueUi, /posticipo in prima TV/);
  for (const header of ['Ora', 'Casa', 'Risultato', 'Ospite', 'Contesto']) {
    assert.match(leagueUi, new RegExp(`\\['${header}',`), `colonna ${header}`);
  }
  // Squadre linkate alla rosa, punteggio linkato al box score, vs se da giocare.
  assert.match(leagueUi, /function fixtureTeamCell[\s\S]*?teamRosterLink\(team\)/);
  assert.match(leagueUi, /link\.href = `#\/partita\/\$\{fixture\.id\}`/);
  assert.match(leagueUi, /apri box score/);
  assert.match(leagueUi, /'league-calendar-vs', 'vs'/);
  // Vincitore/perdente/pareggio e riga utente evidenziati.
  assert.match(leagueUi, /fixture-winner/);
  assert.match(leagueUi, /fixture-loser/);
  assert.match(leagueUi, /fixture-tie/);
  assert.match(leagueUi, /'user-row user-fixture'/);
  assert.match(leagueUi, /pareggio/);
  // Selettori, filtri, summary e stato vuoto/bye invariati.
  for (const scope of ['all', 'user-division-teams', 'division-games', 'user-team']) {
    assert.match(leagueUi, new RegExp(`'${scope}'`), `filtro ${scope}`);
  }
  assert.match(leagueUi, /week <= 18/);
  assert.match(leagueUi, /league-calendar-summary/);
  assert.match(leagueUi, /Settimana di bye per la tua squadra/);
  assert.match(leagueUi, /league-calendar-empty/);
  // CSS: tabella che sta nella card e mobile senza Contesto/overflow.
  assert.match(matchCss, /\.league-calendar-card \.league-calendar-table \{\s*\n\s*min-width: 0; width: 100%; table-layout: fixed;/);
  const mobile = matchCss.slice(matchCss.indexOf('@media (max-width: 859px)', matchCss.indexOf('Calendario Lega a tabelle')));
  assert.match(mobile, /th\.league-calendar-context,[\s\S]*?td\.league-calendar-context \{\s*\n\s*display: none;/);
  assert.match(mobile, /\.league-calendar-table \.team-badge \{[\s\S]*?font-size: \.84rem;/);
  assert.match(mobile, /min-height: 44px/);
}


// --- Certezze matematiche: * playoff, x titolo Division ----------
// Stato con risultati giocati + partite rimaste esplicite, cosi' i
// punti massimi raggiungibili sono controllati caso per caso.
function clinchState(playedResults, remainingPairs) {
  const state = stateFromResults(playedResults);
  state.schedule.push(...remainingPairs.map(([homeId, awayId], index) => ({
    id: `remaining-${index}`, stage: 'regular', round: 18,
    homeId, awayId, played: false, score: null, winnerId: null, boxScore: null,
  })));
  return state;
}
const winsAgainst = (teamId, count, opponentId = 'ponente-est-4') =>
  Array.from({ length: count }, () => win(teamId, opponentId));
{
  // Titolo certo per punti: rivali Division al massimo a 1 punto.
  const state = clinchState(
    winsAgainst('levante-est-1', 10),
    [['levante-est-2', 'ponente-est-4'], ['levante-est-3', 'ponente-est-4'],
      ['levante-est-4', 'ponente-est-4']],
  );
  const row = conferenceRow(state, 'levante', 'levante-est-1');
  assert.equal(row.clinchedDivision, true, 'x: rivali irraggiungibili');
  assert.equal(row.clinchedPlayoff, true, '*: titolo Division implica playoff');
  assert.equal(row.clinchMarker, '*x');
  const rival = conferenceRow(state, 'levante', 'levante-est-2');
  assert.equal(rival.clinchedDivision, false);
}
{
  // Un solo rivale puo' pareggiare i punti, ma ha perso entrambi
  // gli scontri diretti: titolo certo col tiebreaker a due.
  const state = clinchState(
    [...winsAgainst('levante-est-1', 8),
      win('levante-est-1', 'levante-est-2'), win('levante-est-1', 'levante-est-2'),
      ...winsAgainst('levante-est-2', 9)],
    [['levante-est-2', 'ponente-est-4']],
  );
  const row = conferenceRow(state, 'levante', 'levante-est-1');
  assert.equal(row.wins, 10);
  assert.equal(row.clinchedDivision, true, 'x: pareggio punti ma scontri diretti vinti');
}
{
  // Scontri diretti pari e rivale che puo' pareggiare i punti:
  // niente x (il tiebreaker potrebbe ribaltare).
  const state = clinchState(
    [...winsAgainst('levante-est-1', 9), win('levante-est-1', 'levante-est-2'),
      ...winsAgainst('levante-est-2', 8), win('levante-est-2', 'levante-est-1')],
    [['levante-est-2', 'ponente-est-4']],
  );
  const row = conferenceRow(state, 'levante', 'levante-est-1');
  assert.equal(row.clinchedDivision, false, 'niente x con tiebreaker aperto');
  assert.ok(!row.clinchMarker.includes('x'));
}
{
  // Playoff certi senza titolo: campione Division davanti a lei e
  // al massimo una squadra per altra Division puo' raggiungerla,
  // quindi al massimo 2 non-campioni possono scavalarla in wild card.
  const results = [
    ...winsAgainst('levante-est-1', 13),
    ...winsAgainst('levante-est-2', 12),
    ...winsAgainst('levante-nord-1', 12),
    ...winsAgainst('levante-sud-1', 12),
    ...winsAgainst('levante-ovest-1', 12),
  ];
  const remaining = [];
  for (const division of DIVISIONS) {
    for (let i = 2; i <= 4; i++) {
      if (division === 'est' && i === 2) continue;
      remaining.push([`levante-${division}-${i}`, 'ponente-est-4']);
    }
  }
  const state = clinchState(results, remaining);
  const row = conferenceRow(state, 'levante', 'levante-est-2');
  assert.equal(row.clinchedDivision, false, 'niente x: campione Division davanti');
  assert.equal(row.clinchedPlayoff, true, '*: wild card matematica');
  assert.equal(row.clinchMarker, '*');
}
{
  // Inizio stagione: nessuno e' certo di nulla.
  const schedule = createLeagueSchedule(teams, 2026);
  const state = { teams, season: 2026, seed: 'clinch-start', schedule };
  for (const row of leagueStandings(state)) {
    assert.equal(row.clinchMarker, '', `inizio stagione: ${row.teamId} senza marker`);
  }
}
{
  // Regular season completa: x alle 8 vincitrici Division, *
  // alle 14 qualificate, niente alle altre.
  const results = [];
  for (const conference of CONFERENCES) {
    for (const division of DIVISIONS) {
      results.push(...winsAgainst(`${conference}-${division}-1`, 12, 'ponente-est-4'));
      results.push(...winsAgainst(`${conference}-${division}-2`, 10, 'ponente-est-4'));
    }
  }
  const state = clinchState(results, []);
  const rows = leagueStandings(state);
  assert.equal(rows.filter((row) => row.clinchedDivision).length, 8, '8 titoli Division');
  assert.equal(rows.filter((row) => row.clinchedPlayoff).length, 14, '14 qualificate');
  for (const row of rows) {
    assert.equal(row.clinchedPlayoff, row.seed !== null, `* coerente col seed: ${row.teamId}`);
    assert.equal(row.clinchedDivision, row.divisionRank === 1, `x coerente: ${row.teamId}`);
  }
}
{
  // UI: marker accanto alla squadra in Division/Conference e
  // legenda nelle note; Home stessa marker nella sintesi Division.
  const leagueUi = readFileSync(new URL('../src/ui/pages/league.js', import.meta.url), 'utf8');
  const homeUi = readFileSync(new URL('../src/ui/pages/home.js', import.meta.url), 'utf8');
  const seasonCss = readFileSync(new URL('../assets/css/season.css', import.meta.url), 'utf8');
  assert.match(leagueUi, /clinch-marker/);
  assert.match(leagueUi, /\* playoff matematici · x titolo di Division matematico/);
  assert.match(homeUi, /clinch-marker/);
  assert.match(seasonCss, /\.clinch-marker \{/);
}


{
  // Due rivali possono pareggiare i punti, ma entrambi hanno
  // perso tutti gli scontri diretti: sweep, titolo certo.
  const state = clinchState(
    [...winsAgainst('levante-est-1', 6),
      win('levante-est-1', 'levante-est-2'), win('levante-est-1', 'levante-est-2'),
      win('levante-est-1', 'levante-est-3'), win('levante-est-1', 'levante-est-3'),
      ...winsAgainst('levante-est-2', 9), ...winsAgainst('levante-est-3', 9)],
    [['levante-est-2', 'ponente-est-4'], ['levante-est-3', 'ponente-est-4']],
  );
  const row = conferenceRow(state, 'levante', 'levante-est-1');
  assert.equal(row.wins, 10);
  assert.equal(row.clinchedDivision, true, 'x: sweep sui rivali che possono pareggiare');
}

console.log('league-32-test: PASS');
