// Returner KR/PR: automatico uno RB e uno WR non titolari,
// manuale con rischio, effetto in partita e statistiche coerenti.
// Esegui: node tests/returners-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  applyMatchConsequences, ensureManagement, fieldStarters, returnerFor,
  returnerValue, setReturner, trainingRatingBonuses,
} from '../src/engine/management.js';
import { simulateMatch } from '../src/engine/match-engine.js';

const state = createCareer({ seed: 'returners' });
ensureManagement(state);

// Automatico per tutte le squadre (CPU incluse): KR RB non
// titolare, PR WR non titolare, due persone diverse.
for (const team of state.teams) {
  const fieldIds = new Set(fieldStarters(team).map((player) => player.id));
  const kr = returnerFor(team, 'kickoff');
  const pr = returnerFor(team, 'punt');
  assert.equal(kr.role, 'RB', `${team.name}: KR automatico RB`);
  assert.equal(pr.role, 'WR', `${team.name}: PR automatico WR`);
  assert.ok(!fieldIds.has(kr.id), `${team.name}: KR non titolare`);
  assert.ok(!fieldIds.has(pr.id), `${team.name}: PR non titolare`);
  assert.notEqual(kr.id, pr.id, `${team.name}: KR e PR diversi`);
  assert.deepEqual(team.returners, {
    kickoff: { mode: 'auto', playerId: null },
    punt: { mode: 'auto', playerId: null },
  });
}

// Vecchio salvataggio senza returners: migrazione morbida.
const legacy = structuredClone(state.teams[0]);
delete legacy.returners;
assert.equal(returnerFor(legacy, 'kickoff').role, 'RB');
assert.equal(legacy.returners.kickoff.mode, 'auto');

// Manuale: anche un titolare; ruolo sbagliato rifiutato. Se il
// manuale si infortuna copre l'automatico senza perdere la scelta.
const team = state.teams[0];
const starWr = fieldStarters(team).find((player) => player.role === 'WR');
assert.equal(setReturner(team, 'punt', 'player', starWr.id), true);
assert.equal(returnerFor(team, 'punt').id, starWr.id, 'manuale titolare forzato');
const qb = team.roster.find((player) => player.role === 'QB');
assert.equal(setReturner(team, 'punt', 'player', qb.id), false, 'solo WR/RB');
starWr.injuryDays = 10;
const cover = returnerFor(team, 'punt');
assert.notEqual(cover.id, starWr.id, 'infortunato coperto');
assert.equal(cover.role, 'WR');
assert.equal(team.returners.punt.playerId, starWr.id, 'preferenza conservata');
starWr.injuryDays = 0;
assert.equal(returnerFor(team, 'punt').id, starWr.id, 'al rientro torna il manuale');
setReturner(team, 'punt', 'auto');

// Valore ritorno: bonus ruolo dichiarato, eta' conta.
const youngRb = { ...team.roster.find((p) => p.role === 'RB'), age: 24 };
const oldRb = { ...youngRb, age: 33 };
assert.ok(returnerValue(youngRb, 'kickoff') > returnerValue(youngRb, 'punt'),
  'RB favorito sul kickoff');
assert.ok(returnerValue(youngRb, 'kickoff') > returnerValue(oldRb, 'kickoff'),
  'giovane favorito');

// Allenamento Ritorni: bonus ritorni vero, non solo calci.
const trainingTeam = structuredClone(state.teams[1]);
trainingTeam.trainingPlan = { sessions: [{
  type: 'training',
  units: {
    offense: { focus: 'passing', intensity: 'normal' },
    defense: { focus: 'coverage', intensity: 'normal' },
    special: { focus: 'returns', intensity: 'normal' },
  },
}] };
assert.ok(trainingRatingBonuses(trainingTeam).returns > 0, 'bonus ritorni da allenamento');

// Partita: statistiche squadra = somma giocatori, cronaca con
// returner nominati, fair catch registrati.
let fairCatches = 0;
for (let i = 0; i < 120; i++) {
  const a = state.teams[i % 32];
  const b = state.teams[(i + 5) % 32];
  const result = simulateMatch(a, b, { seed: `returners-${i}` });
  result.stats.forEach((teamStats, index) => {
    const rows = result.playerStats[index];
    const sum = (field) => rows.reduce((total, row) => total + (row[field] ?? 0), 0);
    assert.equal(sum('kickoffReturns'), teamStats.kickoffReturns);
    assert.equal(sum('kickoffReturnYards'), teamStats.kickoffReturnYards);
    assert.equal(sum('puntReturns'), teamStats.puntReturns);
    assert.equal(sum('puntReturnYards'), teamStats.puntReturnYards);
    assert.equal(sum('puntFairCatches'), teamStats.puntFairCatches);
    assert.equal(sum('punts'), teamStats.punts);
    assert.equal(sum('puntYards'), teamStats.puntYards);
  });
  fairCatches += result.stats[0].puntFairCatches + result.stats[1].puntFairCatches;
  assert.ok(result.events.some((event) => /Kickoff: ritorno di/.test(event.text))
    || result.events.some((event) => /Kickoff in end zone/.test(event.text)));
}
assert.ok(fairCatches > 0, 'fair catch presenti in massa');

// Effetto: stesso seed, returner forte contro debole sulle
// partenze kickoff della squadra che riceve (parse cronaca).
function kickoffStarts(manualId) {
  const home = structuredClone(state.teams[2]);
  const away = structuredClone(state.teams[3]);
  ensureManagement({ teams: [home, away], seed: 'x', phase: 'regular' });
  setReturner(home, 'kickoff', 'player', manualId);
  const starts = [];
  for (let i = 0; i < 250; i++) {
    const result = simulateMatch(home, away, { seed: `effetto-${i}` });
    for (const event of result.events) {
      if (event.teamId !== home.id) continue;
      const match = event.text.match(/^(?:Kickoff|Free kick)(?:: ritorno di .+| in end zone): palla a .+ sulle proprie (\d+)\.$/)
        ?? event.text.match(/^Kickoff: ritorno di .+, palla a .+ sulle proprie (\d+)\.$/);
      if (match) starts.push(Number(match[1]));
    }
  }
  return starts.reduce((sum, value) => sum + value, 0) / starts.length;
}
const homeTeam = state.teams[2];
const wrRb = homeTeam.roster.filter((player) => ['WR', 'RB'].includes(player.role));
const strong = [...wrRb].sort((a, b) => b.overall - a.overall)[0];
const weak = [...wrRb].sort((a, b) => a.overall - b.overall)[0];
assert.ok(strong.overall - weak.overall >= 8, 'forchetta forte/debole sufficiente');
const strongStart = kickoffStarts(strong.id);
const weakStart = kickoffStarts(weak.id);
assert.ok(strongStart > weakStart + 0.4,
  `returner forte guadagna campo: ${strongStart.toFixed(2)} contro ${weakStart.toFixed(2)}`);
assert.ok(strongStart > 27 && strongStart < 33, 'partenza media kickoff circa 30');

// Conseguenze: riserva returner niente recupero da panchina,
// titolare forzato fatica extra.
const consequenceState = createCareer({ seed: 'returners-conseguenze' });
ensureManagement(consequenceState);
const user = consequenceState.teams[0];
const opponent = consequenceState.teams[1];
const kr = returnerFor(user, 'kickoff');
const bench = user.roster.find((player) => player.id !== kr.id
  && !fieldStarters(user).some((starter) => starter.id === player.id)
  && !['WR', 'RB'].includes(player.role));
setReturner(user, 'kickoff', 'player', kr.id);
kr.condition = 80; bench.condition = 80;
const fixture = {
  season: 2026, stage: 'regular', round: 1,
  homeId: user.id, awayId: opponent.id, winnerId: user.id, date: '2026-09-13',
};
applyMatchConsequences(consequenceState, fixture,
  { score: [24, 17], injuries: [] });
assert.equal(kr.condition, 77, 'riserva KR: fatica -3, niente +4 panchina');
assert.equal(bench.condition, 84, 'panchina vera: recupero +4');

// UI/statistiche: token KR/PR, modale automatico/manuale, box
// score Special team, cache aggiornata.
const tactics = readFileSync(new URL('../src/ui/pages/tactics.js', import.meta.url), 'utf8');
assert.match(tactics, /'KR-0': \[26, 84\], 'PR-0': \[74, 84\]/);
assert.match(tactics, /Automatico: miglior RB non titolare/);
assert.match(tactics, /Automatico: miglior WR non titolare/);
assert.match(tactics, /più fatica e rischio infortunio/);
const boxScore = readFileSync(new URL('../src/ui/components/box-score.js', import.meta.url), 'utf8');
assert.match(boxScore, /title: 'Special team'/);
assert.match(boxScore, /kickoffReturnYards/);
assert.match(boxScore, /puntFairCatches/);
const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
assert.match(sw, /tank-bowl-v132/);

console.log(`OK returner KR/PR: automatico RB+WR non titolari, effetto kickoff ${weakStart.toFixed(2)} -> ${strongStart.toFixed(2)} yard medie`);
