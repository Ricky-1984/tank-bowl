// Integrità dati (2026-12-28): niente giocatori clonati, statistiche
// practice azzerate/riparate, guardrail finanziari CPU anti-spirale.
// Esegui: node tests/data-integrity-test.js
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import { ensureSeason, simulateSeason, startNextSeason } from '../src/engine/season.js';
import {
  buyoutQuote, cpuCapReentry, dedupePlayers, ensureMarket,
  rotateCpuPracticeSquad, signFreeAgentToPracticeSquad, supplementFreeAgents,
} from '../src/engine/market.js';

function duplicateIds(state) {
  const ids = new Map();
  for (const team of state.teams) {
    for (const player of [...team.roster, ...(team.practiceSquad ?? [])]) {
      ids.set(player.id, (ids.get(player.id) ?? 0) + 1);
    }
  }
  for (const player of state.freeAgents ?? []) {
    ids.set(player.id, (ids.get(player.id) ?? 0) + 1);
  }
  return [...ids.values()].filter((count) => count > 1).length;
}

// Deduplica: vince rosa > practice > pool, copie perdenti fuori.
{
  const state = createCareer({ seed: 'cloni' });
  const team = state.teams[1];
  const other = state.teams[2];
  const player = team.roster[0];
  other.practiceSquad = [structuredClone(player), ...(other.practiceSquad ?? [])].slice(0, 10);
  state.freeAgents.push(structuredClone(player), structuredClone(player));
  const removed = dedupePlayers(state);
  assert.equal(removed, 3, 'tre copie clonate rimosse');
  assert.equal(duplicateIds(state), 0, 'nessun ID duplicato');
  assert.ok(team.roster.some((p) => p.id === player.id), 'copia in rosa conservata');
  // Stesso oggetto inserito due volte in memoria.
  state.freeAgents.push(player, player);
  assert.equal(dedupePlayers(state), 2, 'stesso oggetto duplicato rimosso');
  assert.ok(team.roster.some((p) => p.id === player.id), 'originale in rosa intatto');
}

// Rotazione practice CPU: rilasciati nel pool una volta sola.
{
  const state = createCareer({ seed: 'rotazione-cloni' });
  const team = state.teams.find((t) => t.id !== state.userTeamId);
  const stale = {
    ...structuredClone(team.roster[0]),
    id: 'practice-stale-1', age: 36, overall: 60, potential: 60,
    practiceSeasons: 3,
  };
  team.practiceSquad = [stale];
  const released = rotateCpuPracticeSquad(state, team);
  assert.equal(released.length, 1);
  assert.equal(state.freeAgents.filter((p) => p.id === stale.id).length, 1,
    'rilasciato una sola volta nel pool');
}

// Statistiche sporche riparate dai box score; pulite intatte.
{
  const state = createCareer({ seed: 'stats-sporche' });
  simulateSeason(state);
  const qb = state.teams.flatMap((t) => t.roster)
    .find((p) => p.role === 'QB' && (p.seasonStats?.passYards ?? 0) > 500);
  const cleanYards = qb.seasonStats.passYards;
  const cleanGames = qb.seasonStats.games;
  qb.seasonStats = { ...qb.seasonStats, games: cleanGames + 16, passYards: cleanYards + 4792 };
  delete state.statsRepairVersion;
  ensureSeason(state);
  assert.equal(qb.seasonStats.passYards, cleanYards, 'yard ricostruite dai box score');
  assert.equal(qb.seasonStats.games, cleanGames, 'partite ricostruite');
}

// Practice: statistiche azzerate a nuova stagione, niente cloni
// dopo l'offseason completa.
{
  const state = createCareer({ seed: 'practice-stats' });
  simulateSeason(state);
  const practicePlayer = state.teams
    .flatMap((t) => t.practiceSquad ?? [])[0];
  if (practicePlayer) {
    practicePlayer.seasonStats = { games: 17, tackles: 99 };
  }
  assert.equal(startNextSeason(state), true);
  assert.equal(duplicateIds(state), 0, 'nessun clone dopo offseason');
  for (const team of state.teams) {
    for (const player of team.practiceSquad ?? []) {
      assert.ok((player.seasonStats?.games ?? 0) <= 1,
        `practice ${player.name} statistiche azzerate`);
    }
  }
}

// Guardrail Foxes: in rosso profondo il rientro cap non taglia chi
// genera buyout cash oltre pavimento e dead money sproporzionato;
// la practice economica resta firmabile.
{
  const state = createCareer({ seed: 'foxes' });
  const team = state.teams.find((t) => t.id !== state.userTeamId);
  team.finance.cash = -101;
  // Contratto tossico: stipendio alto, garantito enorme.
  const toxic = team.roster
    .filter((p) => !['QB', 'K', 'P', 'LS'].includes(p.role))
    .sort((a, b) => b.overall - a.overall)[0];
  toxic.contract = {
    salary: 12, baseSalary: 12, yearsLeft: 4, type: 'veteran',
    guaranteed: 30, bonusProration: [],
  };
  const quote = buyoutQuote(state, team, toxic);
  assert.ok(quote.cash > 5, `buyout tossico ${quote.cash}`);
  const cashBefore = team.finance.cash;
  cpuCapReentry(state, team, { targetSpace: 30 });
  assert.ok(team.roster.some((p) => p.id === toxic.id),
    'contratto tossico non tagliato in spirale');
  assert.ok(team.finance.cash >= cashBefore - 1,
    `cassa non peggiorata dai tagli: ${cashBefore} -> ${team.finance.cash}`);
  // Practice economica firmabile anche a -101.
  state.phase = 'preseason';
  team.practiceSquad = [];
  supplementFreeAgents(state, { practicePool: true });
  const cheap = state.freeAgents
    .sort((a, b) => a.overall - b.overall)[0];
  const result = signFreeAgentToPracticeSquad(state, team.id, cheap.id);
  assert.equal(result.ok, true, `practice emergenza: ${result.reason ?? ''}`);
}

console.log('data-integrity-test: OK');
