// Separazione secondaria CB/S: generazione, migrazione vecchi
// salvataggi DB, formazione, draft/mercato, statistiche e
// specializzazione (CB copertura/intercetti, S placcaggi/corsa).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { ensureSeason, simulateSeason, startRegularSeason } from '../src/engine/season.js';
import { STARTER_SLOTS, fieldStarters } from '../src/engine/management.js';
import { ROSTER_TEMPLATE, teamRatings } from '../src/engine/team-generator.js';
import { simulateMatch } from '../src/engine/match-engine.js';
import { salaryFor } from '../src/engine/finances.js';
import {
  cutPlayer, ensureInSeasonFreeAgents, generateDraftClass,
} from '../src/engine/market.js';
import { playerSeasonStats } from '../src/ui/pages/player.js';

const countRole = (players, role) => players.filter((p) => p.role === role).length;
const allPlayers = (state) => state.teams.flatMap((team) => [
  ...team.roster, ...(team.practiceSquad ?? []),
]);

// Nuova carriera: 6 CB + 4 S a squadra, totale sempre 53, titolari 2+2.
assert.equal(ROSTER_TEMPLATE.reduce((sum, [, count]) => sum + count, 0), 53);
assert.deepEqual(Object.fromEntries(ROSTER_TEMPLATE).CB, 6);
assert.deepEqual(Object.fromEntries(ROSTER_TEMPLATE).S, 4);
assert.deepEqual(Object.fromEntries(STARTER_SLOTS).CB, 2);
assert.deepEqual(Object.fromEntries(STARTER_SLOTS).S, 2);
const fresh = createCareer({ seed: 'ruoli-cb-s' });
for (const team of fresh.teams) {
  assert.equal(team.roster.length, 53);
  assert.equal(countRole(team.roster, 'CB'), 6, `${team.name}: 6 CB`);
  assert.equal(countRole(team.roster, 'S'), 4, `${team.name}: 4 S`);
  assert.equal(countRole(team.roster, 'DB'), 0, `${team.name}: niente DB`);
  const starters = fieldStarters(team);
  assert.equal(countRole(starters, 'CB'), 2, `${team.name}: 2 CB titolari`);
  assert.equal(countRole(starters, 'S'), 2, `${team.name}: 2 S titolari`);
  assert.equal(team.depthChart.CB.length, 2);
  assert.equal(team.depthChart.S.length, 2);
  assert.equal('DB' in team.depthChart, false);
}

// Migrazione: ricostruisci un vecchio salvataggio DB con formazione
// scelta, practice, free agent, prospetti, box score e albo.
const legacy = createCareer({ seed: 'ruoli-migrazione' });
const legacyUser = legacy.teams[0];
const oldStarters = [
  ...legacyUser.depthChart.CB, ...legacyUser.depthChart.S,
];
for (const team of legacy.teams) {
  for (const player of team.roster) {
    if (player.role === 'CB' || player.role === 'S') player.role = 'DB';
  }
  team.depthChart.DB = team.id === legacyUser.id
    ? [oldStarters[0], oldStarters[2], oldStarters[3], oldStarters[1]]
    : team.roster.filter((p) => p.role === 'DB').slice(0, 4).map((p) => p.id);
  delete team.depthChart.CB;
  delete team.depthChart.S;
}
const practiceDb = { ...legacyUser.roster.find((p) => p.role === 'DB'), id: 'practice-db', role: 'DB' };
legacyUser.practiceSquad = [practiceDb];
legacy.freeAgents = Array.from({ length: 10 }, (_, i) => ({
  id: `fa-db-${i}`, name: `Libero ${i}`, role: 'DB', overall: 90 - i,
  potential: 90 - i, age: 25, contract: { salary: 1, yearsLeft: 0, type: 'veteran' },
}));
legacy.draft = {
  prospects: Array.from({ length: 10 }, (_, i) => ({
    id: i === 0 ? oldStarters[0] : `prospect-db-${i}`,
    name: `Prospetto ${i}`, role: 'DB', overall: 88 - i,
    draftedBy: i === 0 ? legacyUser.id : null,
  })),
};
legacy.schedule = [{
  id: 'vecchia', played: true, homeId: legacyUser.id, awayId: legacy.teams[1].id,
  score: [20, 17], winnerId: legacyUser.id, stage: 'regular',
  boxScore: {
    teams: [{}, {}],
    players: [[{ playerId: oldStarters[0], name: 'Corner', role: 'DB', interceptions: 1 }], []],
  },
  injuries: [{ playerId: oldStarters[2], name: 'Safety', role: 'DB', weeks: 2 }],
}];
legacy.history = [{
  season: 2025,
  leaders: { total: { interceptions: [{ playerId: oldStarters[1], playerName: 'Corner 2', role: 'DB', value: 5 }] } },
}];
delete legacy.secondaryRolesVersion;
const salariesBefore = new Map(allPlayers(legacy).map((p) => [p.id, p.contract?.salary]));
ensureSeason(legacy);
assert.equal(legacy.secondaryRolesVersion, 1);
for (const team of legacy.teams) {
  assert.equal(countRole(team.roster, 'CB'), 6, `migrazione ${team.name}: 6 CB`);
  assert.equal(countRole(team.roster, 'S'), 4, `migrazione ${team.name}: 4 S`);
  assert.equal(countRole(team.roster, 'DB'), 0);
  assert.equal(team.depthChart.CB.length, 2);
  assert.equal(team.depthChart.S.length, 2);
  assert.equal('DB' in team.depthChart, false);
}
assert.deepEqual(legacyUser.depthChart.CB, [oldStarters[0], oldStarters[1]],
  'i corner scelti restano titolari CB');
assert.deepEqual(legacyUser.depthChart.S, [oldStarters[2], oldStarters[3]],
  'le safety scelte restano titolari S');
assert.ok(['CB', 'S'].includes(legacyUser.practiceSquad[0].role));
assert.equal(countRole(legacy.freeAgents, 'CB'), 6, 'free agent DB divisi 6 CB');
assert.equal(countRole(legacy.freeAgents, 'S'), 4, 'free agent DB divisi 4 S');
assert.equal(countRole(legacy.draft.prospects, 'CB'), 6, 'prospetti DB divisi 6 CB');
assert.equal(countRole(legacy.draft.prospects, 'S'), 4, 'prospetti DB divisi 4 S');
assert.equal(legacy.draft.prospects[0].role, 'CB',
  'prospetto gia draftato coerente con la copia in rosa');
assert.equal(legacy.schedule[0].boxScore.players[0][0].role, 'CB',
  'box score storico segue il ruolo migrato del giocatore');
assert.equal(legacy.schedule[0].injuries[0].role, 'S',
  'infortunio storico segue il ruolo migrato del giocatore');
assert.equal(legacy.history[0].leaders.total.interceptions[0].role, 'CB',
  'albo storico segue il ruolo migrato del giocatore');
for (const player of allPlayers(legacy)) {
  assert.equal(player.contract?.salary, salariesBefore.get(player.id),
    'migrazione non riscrive i contratti esistenti');
}
// Idempotenza: un secondo passaggio non cambia ruoli ne formazione.
const migratedRoles = JSON.stringify(allPlayers(legacy).map((p) => [p.id, p.role]));
ensureSeason(legacy);
assert.equal(JSON.stringify(allPlayers(legacy).map((p) => [p.id, p.role])), migratedRoles);

// Draft e pool free agent generano CB e S distinti, mai DB.
const draftState = createCareer({ seed: 'ruoli-draft' });
const prospects = generateDraftClass(draftState, 2027);
assert.ok(prospects.some((p) => p.role === 'CB'), 'draft con CB');
assert.ok(prospects.some((p) => p.role === 'S'), 'draft con S');
assert.equal(countRole(prospects, 'DB'), 0, 'draft senza DB');
ensureInSeasonFreeAgents(draftState);
assert.ok(countRole(draftState.freeAgents, 'CB') >= 5, 'pool free agent CB coperto');
assert.ok(countRole(draftState.freeAgents, 'S') >= 5, 'pool free agent S coperto');
assert.equal(countRole(draftState.freeAgents, 'DB'), 0, 'pool free agent senza DB');

// Tagli: minimi separati, non si puo scendere sotto 2 CB o 2 S.
const cutState = createCareer({ seed: 'ruoli-tagli' });
const cutTeam = cutState.teams[0];
for (const role of ['CB', 'S']) {
  while (countRole(cutTeam.roster, role) > 2) {
    const candidate = cutTeam.roster.find((p) => p.role === role
      && !cutTeam.depthChart[role].includes(p.id));
    assert.equal(cutPlayer(cutState, cutTeam.id, candidate.id).ok, true);
  }
  const last = cutTeam.roster.find((p) => p.role === role);
  const blocked = cutPlayer(cutState, cutTeam.id, last.id);
  assert.equal(blocked.ok, false, `taglio sotto minimo ${role} bloccato`);
  assert.match(blocked.reason, new RegExp(role));
}

// Specializzazione economica e di rating: a parita di overall il CB
// costa di piu; rafforzare i CB aiuta piu il passaggio, le S la corsa.
const basePlayer = { overall: 85, potential: 88, age: 27 };
assert.ok(salaryFor({ ...basePlayer, role: 'CB' }) > salaryFor({ ...basePlayer, role: 'S' }),
  'CB premium salariale rispetto a S');
function boostedRatings(role) {
  const state = createCareer({ seed: 'ruoli-rating' });
  const team = state.teams[0];
  for (const player of team.roster) {
    if (['CB', 'S', 'DL', 'LB'].includes(player.role)) {
      player.overall = player.role === role ? 95 : 70;
      player.form = 65; player.morale = 65; player.condition = 85;
      player.injuredWeeks = 0;
    }
  }
  team.depthChart = {};
  return teamRatings(team);
}
const cbRatings = boostedRatings('CB');
const sRatings = boostedRatings('S');
assert.ok(cbRatings.passDefense > sRatings.passDefense,
  'CB forti pesano di piu nella difesa sul passaggio');
assert.ok(sRatings.runDefense > cbRatings.runDefense,
  'S forti pesano di piu nella difesa sulla corsa');

// Statistiche: attribuzione specializzata su molte partite.
let cbInterceptions = 0; let sInterceptions = 0;
let cbTackles = 0; let sTackles = 0;
let cbForced = 0; let sForced = 0;
for (let i = 0; i < 240; i++) {
  const state = createCareer({ seed: `ruoli-stats-${i}` });
  const result = simulateMatch(state.teams[0], state.teams[1], { seed: `ruoli-partita-${i}` });
  for (const rows of result.playerStats) {
    for (const row of rows) {
      assert.notEqual(row.role, 'DB', 'box score senza DB');
      if (row.role === 'CB') {
        cbInterceptions += row.interceptions; cbTackles += row.tackles; cbForced += row.forcedFumbles;
      }
      if (row.role === 'S') {
        sInterceptions += row.interceptions; sTackles += row.tackles; sForced += row.forcedFumbles;
      }
    }
  }
}
assert.ok(cbInterceptions > sInterceptions,
  `CB piu intercetti delle S (${cbInterceptions} vs ${sInterceptions})`);
assert.ok(sTackles > cbTackles,
  `S piu placcaggi dei CB (${sTackles} vs ${cbTackles})`);
assert.ok(sForced >= cbForced,
  `S almeno tanti fumble forzati dei CB (${sForced} vs ${cbForced})`);

// Scheda giocatore: voci statistiche per ruolo distinto.
assert.ok(playerSeasonStats({ role: 'CB' }).rows.some(([label]) => label === 'Intercetti'));
assert.ok(playerSeasonStats({ role: 'S' }).rows.some(([label]) => label === 'Placcaggi'));

// UI: filtri Rosa/Mercato e schema formazione con CB/S, niente DB.
const rosterPage = readFileSync(new URL('../src/ui/pages/roster.js', import.meta.url), 'utf8');
const marketPage = readFileSync(new URL('../src/ui/pages/market.js', import.meta.url), 'utf8');
const tacticsPage = readFileSync(new URL('../src/ui/pages/tactics.js', import.meta.url), 'utf8');
assert.match(rosterPage, /CB: 'Cornerback'/);
assert.match(rosterPage, /S: 'Safety'/);
assert.match(marketPage, /'CB', 'S'/);
assert.match(tacticsPage, /'CB-0'/);
assert.match(tacticsPage, /'S-0'/);
assert.doesNotMatch(`${rosterPage}\n${marketPage}\n${tacticsPage}`, /'DB'|DB:/);

// Avvio stagione: una rosa a 53 con una sola S viene riparata al
// minimo da titolari (2), scambiando un esubero con un free agent.
const repair = createCareer({ seed: 'ruoli-riparazione' });
repair.phase = 'preseason';
const repairUser = repair.teams[0];
repairUser.roster.filter((player) => player.role === 'S')
  .slice(1).forEach((player) => { player.role = 'WR'; });
assert.equal(countRole(repairUser.roster, 'S'), 1);
assert.equal(startRegularSeason(repair), true);
assert.equal(repairUser.roster.length, 53);
assert.ok(countRole(repairUser.roster, 'S') >= 2, 'S riparate al minimo 2');
assert.ok(countRole(repairUser.roster, 'CB') >= 2, 'CB almeno 2 dopo riparazione');

// Stagione completa: ruoli sempre coperti e statistiche accumulate.
const seasonState = createCareer({ seed: 'ruoli-stagione' });
simulateSeason(seasonState);
for (const team of seasonState.teams) {
  assert.ok(countRole(team.roster, 'CB') >= 2, `${team.name}: CB coperti a fine stagione`);
  assert.ok(countRole(team.roster, 'S') >= 2, `${team.name}: S coperte a fine stagione`);
  assert.equal(countRole(team.roster, 'DB'), 0);
}
const secondaryStats = allPlayers(seasonState)
  .filter((p) => ['CB', 'S'].includes(p.role))
  .reduce((sum, p) => sum + (p.seasonStats?.tackles ?? 0) + (p.seasonStats?.interceptions ?? 0), 0);
assert.ok(secondaryStats > 0, 'statistiche CB/S accumulate in stagione');

console.log(`roles-test PASS · CB INT ${cbInterceptions}/${sInterceptions} · S tackle ${sTackles}/${cbTackles}`);
