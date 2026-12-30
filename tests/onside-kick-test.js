// Onside kick in svantaggio (pacchetto Playbook) e ritorni
// kickoff senza fantasmi a fine tempo/partita.
// Esegui: node tests/onside-kick-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  applyFormation, ensureManagement, ensurePlaybook, saveFormation,
  setSituationPackage,
} from '../src/engine/management.js';
import { simulateMatch } from '../src/engine/match-engine.js';

const state = createCareer({ seed: 'onside-kick' });
ensureManagement(state);
const user = state.teams.find((team) => team.isUser);
assert.equal(user.playbook.packages.onsideKick, 'auto', 'utente: automatico di default');

// Default CPU per personalita: aggressiva rischia, difensiva no.
for (const [personality, expected] of [['aggressiva', 'aggressive'], ['spendacciona', 'aggressive'], ['difensiva', 'normal'], ['corsa', 'auto']]) {
  const team = structuredClone(state.teams[1]);
  team.isUser = false;
  team.personality = personality;
  delete team.playbook;
  ensurePlaybook(team);
  assert.equal(team.playbook.packages.onsideKick, expected, `${personality}: ${expected}`);
}

// Vecchio salvataggio senza il pacchetto: entra in automatico,
// scelta invalida rifiutata, formazione salvata lo conserva.
{
  const team = structuredClone(user);
  delete team.playbook.packages.onsideKick;
  ensurePlaybook(team);
  assert.equal(team.playbook.packages.onsideKick, 'auto', 'migrazione morbida');
  assert.equal(setSituationPackage(team, 'onsideKick', 'inventato'), false);
  assert.equal(setSituationPackage(team, 'onsideKick', 'aggressive'), true);
  const saved = saveFormation(team, 'Finale disperato');
  assert.equal(saved.ok, true);
  setSituationPackage(team, 'onsideKick', 'normal');
  assert.equal(applyFormation(team, saved.formation.id), true);
  assert.equal(team.playbook.packages.onsideKick, 'aggressive', 'formazione conserva onside');
}

// Massa: normale mai, aggressivo piu dell'automatico, recuperi
// rari, statistiche squadra = giocatori = cronaca, onside solo
// nel quarto quarto, nessun ritorno kickoff fantasma.
function run(mode, games = 800) {
  let attempts = 0; let recoveries = 0; let chronicleOnside = 0;
  let krStats = 0; let krChronicle = 0;
  for (let i = 0; i < games; i++) {
    const a = structuredClone(state.teams[i % 32]);
    const b = structuredClone(state.teams[(i + 7) % 32]);
    ensureManagement({ teams: [a, b], seed: 'x', phase: 'regular' });
    setSituationPackage(a, 'onsideKick', mode);
    setSituationPackage(b, 'onsideKick', mode);
    const result = simulateMatch(a, b, { seed: `onside-${i}`, stage: 'regular' });
    result.stats.forEach((teamStats, index) => {
      const rows = result.playerStats[index];
      const sum = (field) => rows.reduce((total, row) => total + (row[field] ?? 0), 0);
      assert.equal(sum('onsideAttempts'), teamStats.onsideAttempts);
      assert.equal(sum('onsideRecoveries'), teamStats.onsideRecoveries);
      attempts += teamStats.onsideAttempts;
      recoveries += teamStats.onsideRecoveries;
      krStats += teamStats.kickoffReturns;
    });
    // Kickoff iniziale e di secondo tempo a squadre diverse.
    const openingDrive = result.events.find((event) => event.type === 'drive' && event.quarter === 1);
    const secondHalfDrive = result.events.find((event) => event.type === 'drive' && event.quarter === 3);
    assert.ok(openingDrive && secondHalfDrive, `${mode}: drive di apertura dei due tempi`);
    assert.notEqual(secondHalfDrive.teamId, openingDrive.teamId,
      `${mode}: il secondo tempo riceve l'altra squadra`);
    for (const event of result.events) {
      if (event.text.startsWith('Onside kick')) {
        chronicleOnside++;
        assert.equal(event.quarter, 4, 'onside solo quarto quarto');
      }
      if (/ritorno di .+ per \d+ yard, palla a/.test(event.text)) krChronicle++;
    }
  }
  assert.equal(chronicleOnside, attempts, `${mode}: cronaca = tentativi`);
  assert.equal(krStats, krChronicle, `${mode}: nessun ritorno fantasma (${krStats} contro ${krChronicle})`);
  assert.ok(recoveries <= attempts);
  return { attempts, recoveries };
}
const normal = run('normal');
const auto = run('auto');
const aggressive = run('aggressive');
assert.equal(normal.attempts, 0, 'normale: mai onside');
assert.ok(auto.attempts > 0, 'automatico: tentativi nel finale vero');
assert.ok(aggressive.attempts > auto.attempts * 1.5,
  `aggressivo tenta prima: ${aggressive.attempts} contro ${auto.attempts}`);
const recoveryRate = (auto.recoveries + aggressive.recoveries) / (auto.attempts + aggressive.attempts);
assert.ok(recoveryRate > 0.02 && recoveryRate < 0.18,
  `recupero raro circa 8%: ${(recoveryRate * 100).toFixed(1)}%`);

// UI/documenti: pacchetto in Playbook, box score, cache.
const management = readFileSync(new URL('../src/engine/management.js', import.meta.url), 'utf8');
assert.match(management, /Kickoff in svantaggio/);
assert.match(management, /Recupero 8%/);
const boxScore = readFileSync(new URL('../src/ui/components/box-score.js', import.meta.url), 'utf8');
assert.match(boxScore, /Onside kick \(recuperati\/tentati\)/);
const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
assert.match(sw, /tank-bowl-v143/);

console.log(`OK onside in svantaggio: auto ${auto.attempts} tentativi, aggressivo ${aggressive.attempts}, recupero ${(recoveryRate * 100).toFixed(1)}%, ritorni fantasma 0`);
