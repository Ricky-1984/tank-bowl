// Test parità identità CPU: free agency a turno (non in ordine di
// lista), tagli automatici con practice squad piena, quarto down
// non sbilanciato. Regressione dell'analisi titoli squilibrati:
// la prima CPU in lista prendeva ogni anno i migliori free agent.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { autoCutRoster } from '../src/engine/market.js';

const market = readFileSync(new URL('../src/engine/market.js', import.meta.url), 'utf8');
assert.match(market, /Firme CPU a turno, una per squadra, in ordine inverso alla/);
assert.match(market, /cpuFillRoster\(state, team, targets\.get\(id\), \{ limit: 1 \}\)/);
assert.doesNotMatch(market, /charCodeAt\(4\) % 3/, 'obiettivo rosa non legato all id squadra');

const season = readFileSync(new URL('../src/engine/season.js', import.meta.url), 'utf8');
assert.match(season, /Riempimenti in ordine inverso alla classifica/);

const engine = readFileSync(new URL('../src/engine/match-engine.js', import.meta.url), 'utf8');
assert.match(engine, /aggressive' \? 0\.84/, 'quarto down aggressivo ribilanciato');
assert.match(engine, /toGo <= 2 \|\| \(lateAndBehind && toGo <= 4\)/,
  'quarto down prudente non più passivo sul corto');

// Tagli automatici con practice squad piena: i giovani tagliati
// diventano free agent, la rosa arriva comunque a 53.
const state = createCareer({ seed: 'parita-test' });
const user = state.teams[0];
state.phase = 'preseason';
user.practiceSquad = user.roster.slice(0, 8).map((player, index) => ({
  ...player, id: `practice-${index}`, age: 22,
}));
const young = user.roster.filter((player) => player.role === 'WR').slice(0, 5)
  .map((player, index) => ({ ...player, id: `extra-${index}`, age: 22, overall: 55 }));
user.roster.push(...young);
assert.equal(user.roster.length, 58);
autoCutRoster(state, 'user');
assert.equal(user.roster.length, 53, 'tagli automatici completati con practice piena');

console.log('parity-test PASS');
