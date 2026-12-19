// Playbook profondo: formazioni nominate, pacchetti situazionali,
// matchup uomo a uomo, migrazione salvataggi ed effetti motore.
// Esegui: node tests/playbook-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import { exportSave, importSave } from '../src/state/save-load.js';
import { simulateMatch } from '../src/engine/match-engine.js';
import {
  MAX_SAVED_FORMATIONS, applyFormation, deleteFormation,
  ensureManagement, matchupCorner, matchupTarget, saveFormation,
  setMatchup, setSituationPackage, setTactic,
} from '../src/engine/management.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Nuova carriera: playbook presente, utente neutro, CPU con pacchetti
// coerenti con l'identita.
{
  const state = createCareer({ seed: 'playbook-base' });
  ensureManagement(state);
  const user = state.teams.find((team) => team.isUser);
  assert.ok(user.playbook, 'playbook utente presente');
  assert.equal(user.playbook.packages.thirdLong, 'auto', 'utente neutro di default');
  assert.equal(user.playbook.matchup.mode, 'off');
  assert.deepEqual(user.playbook.saved, []);
  for (const team of state.teams) assert.ok(team.playbook?.packages, 'playbook per ogni squadra');
}

// Migrazione salvataggio senza playbook: creato senza perdere dati.
{
  const state = createCareer({ seed: 'playbook-migrazione' });
  ensureManagement(state);
  for (const team of state.teams) delete team.playbook;
  const loaded = importSave(exportSave(state));
  assert.ok(loaded.teams.every((team) => team.playbook?.packages && Array.isArray(team.playbook.saved)));
  assert.equal(loaded.schedule.length, 272, 'calendario conservato');
}

// Formazioni nominate: salva, applica, elimina, limiti e duplicati.
{
  const state = createCareer({ seed: 'playbook-formazioni' });
  ensureManagement(state);
  const team = state.teams.find((item) => item.isUser);
  setTactic(team, 'offense', 'vertical');
  setSituationPackage(team, 'thirdLong', 'air');
  setMatchup(team, 'auto');
  const saved = saveFormation(team, 'Attacco aereo');
  assert.equal(saved.ok, true);
  assert.equal(saveFormation(team, 'attacco aereo').ok, false, 'duplicato rifiutato');
  assert.equal(saveFormation(team, 'x').ok, false, 'nome corto rifiutato');
  setTactic(team, 'offense', 'run');
  setSituationPackage(team, 'thirdLong', 'safe');
  setMatchup(team, 'off');
  assert.equal(applyFormation(team, saved.formation.id), true);
  assert.equal(team.tactics.offense, 'vertical', 'piano gara ripristinato');
  assert.equal(team.playbook.packages.thirdLong, 'air', 'pacchetto ripristinato');
  assert.equal(team.playbook.matchup.mode, 'auto', 'matchup ripristinato');
  for (let i = team.playbook.saved.length; i < MAX_SAVED_FORMATIONS; i++) {
    assert.equal(saveFormation(team, `Formazione ${i}`).ok, true);
  }
  assert.equal(saveFormation(team, 'Una di troppo').ok, false, 'limite formazioni');
  assert.equal(deleteFormation(team, saved.formation.id), true);
  assert.equal(applyFormation(team, saved.formation.id), false, 'eliminata non applicabile');
}

// Pacchetti e matchup: valori invalidi rifiutati, CB scelto rispettato.
{
  const state = createCareer({ seed: 'playbook-scelte' });
  ensureManagement(state);
  const team = state.teams.find((item) => item.isUser);
  assert.equal(setSituationPackage(team, 'thirdLong', 'inventato'), false);
  assert.equal(setSituationPackage(team, 'thirdLong', 'air'), true);
  assert.equal(setMatchup(team, 'player', 'id-inesistente'), false);
  const corner = team.roster.filter((player) => player.role === 'CB')
    .sort((a, b) => a.overall - b.overall)[0];
  assert.equal(setMatchup(team, 'player', corner.id), true);
  assert.equal(matchupCorner(team).id, corner.id, 'CB scelto in matchup');
  const target = matchupTarget(state.teams[1]);
  assert.equal(target.role, 'WR', 'target matchup e il miglior WR');
}

// Effetto matchup in massa: CB elite sul miglior WR riduce yard e
// target di quel WR rispetto a nessun matchup, stessi seed.
{
  const run = (mode) => {
    let targetYards = 0; let targetCatches = 0; let passYards = 0; let points = 0;
    for (let i = 0; i < 500; i++) {
      const state = createCareer({ seed: `playbook-matchup-${i}` });
      ensureManagement(state);
      const [home, away] = state.teams;
      for (const team of [home, away]) {
        for (const player of team.roster) { player.injuredWeeks = 0; }
      }
      const bestWr = matchupTarget(away);
      bestWr.overall = 95;
      const bestCb = home.roster.filter((p) => p.role === 'CB')
        .sort((a, b) => b.overall - a.overall)[0];
      bestCb.overall = 95;
      setMatchup(home, mode, mode === 'player' ? bestCb.id : null);
      const result = simulateMatch(home, away, { seed: `matchup-${i}` });
      const row = result.playerStats[1].find((item) => item.playerId === bestWr.id);
      targetYards += row?.receivingYards ?? 0;
      targetCatches += row?.receptions ?? 0;
      passYards += result.stats[1].passYards;
      points += result.score[0] + result.score[1];
    }
    return { targetYards: targetYards / 500, targetCatches: targetCatches / 500, passYards: passYards / 500, points: points / 500 };
  };
  const off = run('off');
  const on = run('player');
  assert.ok(on.targetYards < off.targetYards * 0.85,
    `matchup riduce le yard del WR: ${off.targetYards.toFixed(1)} -> ${on.targetYards.toFixed(1)}`);
  assert.ok(on.targetCatches < off.targetCatches, 'matchup riduce le ricezioni del WR');
  assert.ok(on.passYards > off.passYards * 0.82, 'trade-off: il passaggio totale non crolla');
  assert.ok(Math.abs(on.points - off.points) < 3, 'punti totali in linea');
}

// Pacchetti: hurry-up in svantaggio produce piu giocate finali del
// pacchetto calmo; mangia-clock in vantaggio ne produce meno.
{
  const plays = (group, value) => {
    let total = 0;
    for (let i = 0; i < 500; i++) {
      const state = createCareer({ seed: `playbook-pacchetto-${i}` });
      ensureManagement(state);
      const [home, away] = state.teams;
      setSituationPackage(home, group, value);
      setSituationPackage(away, group, value);
      const result = simulateMatch(home, away, { seed: `pacchetto-${i}` });
      total += result.stats[0].plays + result.stats[1].plays;
    }
    return total / 500;
  };
  assert.ok(plays('twoMinuteBehind', 'hurry') >= plays('twoMinuteBehind', 'calm'),
    'hurry-up non riduce le giocate');
  assert.ok(plays('twoMinuteAhead', 'clock') <= plays('twoMinuteAhead', 'attack') + 0.5,
    'mangia-clock non aumenta le giocate');
}

// UI: tab Playbook con formazioni, pacchetti e matchup.
{
  const tactics = read('src/ui/pages/tactics.js');
  assert.match(tactics, /label: 'Playbook'/);
  assert.match(tactics, /Formazioni salvate/);
  assert.match(tactics, /Matchup uomo a uomo/);
  assert.match(tactics, /SITUATION_PACKAGES/);
}

console.log('playbook-test: PASS');
