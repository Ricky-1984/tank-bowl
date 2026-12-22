// Esegui: node tests/new-career-dialog-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TEAM_COLOR_PAIRS, validateNewCareerChoice } from '../src/ui/components/new-career-dialog.js';
import { createCareer, userSlotForSeed, userTeam } from '../src/state/game-state.js';
import { isCareerSetupComplete } from '../src/state/save-load.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [dialog, app, settings, css] = await Promise.all([
  read('../src/ui/components/new-career-dialog.js'),
  read('../src/ui/app.js'),
  read('../src/ui/pages/settings.js'),
  read('../assets/css/style.css'),
]);

// Validazione pura: nome, logo e colori devono essere scelti davvero.
let result = validateNewCareerChoice({});
assert.equal(result.valid, false);
assert.ok(result.errors.teamName && result.errors.logo && result.errors.colors);
assert.equal(result.errors.salaryCapMode, undefined, 'niente scelta cap da validare');
assert.equal('conference' in result.value, false, 'posizione non scelta in maschera');
assert.equal('division' in result.value, false, 'posizione non scelta in maschera');
assert.equal(result.value.salaryCapMode, 'cap130', 'cap obbligatorio forzato');
result = validateNewCareerChoice({ teamName: ' A ', logo: '🦁', color: '#112233', accent: '#112233', colorsChosen: true });
assert.ok(result.errors.teamName && result.errors.colors && !result.errors.logo);
result = validateNewCareerChoice({ teamName: 'x'.repeat(33), logo: '🦁', color: '#112233', accent: '#445566', colorsChosen: true });
assert.ok(result.errors.teamName);
result = validateNewCareerChoice({ teamName: '  Costa   Azzurra  ', logo: '🌊', color: '#008e97', accent: '#f26a21', colorsChosen: true, conference: 'ponente', division: 'ovest', salaryCapMode: 'free' });
assert.equal(result.valid, true);
assert.equal(result.value.teamName, 'Costa Azzurra');
assert.equal('conference' in result.value, false, 'conference passata ignorata');
assert.equal('division' in result.value, false, 'division passata ignorata');
assert.equal(result.value.salaryCapMode, 'cap130', 'salaryCapMode libero ignorato/forzato');
result = validateNewCareerChoice({ teamName: '  Costa   Azzurra  ', logo: '🌊', color: '#008e97', accent: '#f26a21', colorsChosen: true });
assert.ok(TEAM_COLOR_PAIRS.length >= 8);
assert.ok(TEAM_COLOR_PAIRS.every((pair) => pair.color !== pair.accent));

// La scelta confermata arriva intatta nella squadra utente.
const team = userTeam(createCareer({ ...result.value, seed: 'nuova-carriera-test' }));
assert.deepEqual(
  { name: team.name, logo: team.logo, color: team.color, accent: team.accent },
  { name: 'Costa Azzurra', logo: '🌊', color: '#008e97', accent: '#f26a21' },
);
// Posizione casuale dal seed: stessa seed stessa posizione,
// conference/division passate a createCareer ignorate.
const slot = userSlotForSeed('nuova-carriera-test');
assert.deepEqual(
  { conference: team.conference, division: team.division, slot: team.slot },
  { conference: slot.conference, division: slot.division, slot: slot.slot },
);
const forced = userTeam(createCareer({
  seed: 'nuova-carriera-test', conference: 'ponente', division: 'ovest',
}));
assert.equal(forced.slot, team.slot, 'conference/division ignorate: resta lo slot casuale');
// Distribuzione su molti seed: entrambe le conference, tutte le
// Division e (quasi) tutti gli slot vengono coperti.
{
  const conferences = new Map(); const divisions = new Map(); const slots = new Set();
  for (let i = 0; i < 320; i++) {
    const s = userSlotForSeed(`carriera-${i}`);
    conferences.set(s.conference, (conferences.get(s.conference) ?? 0) + 1);
    divisions.set(s.division, (divisions.get(s.division) ?? 0) + 1);
    slots.add(s.slot);
  }
  assert.deepEqual([...conferences.keys()].sort(), ['levante', 'ponente']);
  assert.ok([...conferences.values()].every((n) => n > 100), 'conference bilanciate');
  assert.deepEqual([...divisions.keys()].sort(), ['est', 'nord', 'ovest', 'sud']);
  assert.ok(slots.size >= 28, `slot coperti: ${slots.size}/32`);
}

// Posizioni divisionali dell'anno prima alla prima stagione: dal
// numero di slot, non dall'ordine in lista (utente primo): le
// avversarie same-position hanno lo stesso numero di slot.
{
  const seenSuffixes = new Set();
  for (let i = 0; seenSuffixes.size < 4 && i < 200; i++) {
    const seed = `posizione-precedente-${i}`;
    const suffix = Number(userSlotForSeed(seed).slot.at(-1));
    if (seenSuffixes.has(suffix)) continue;
    seenSuffixes.add(suffix);
    const state = createCareer({ seed });
    const user = userTeam(state);
    assert.equal(state.previousDivisionPositions[user.id], suffix,
      'posizione precedente utente = numero di slot');
    const byId = new Map(state.teams.map((entry) => [entry.id, entry]));
    const samePosition = state.schedule.filter((fixture) =>
      ['position', 'extra-interconference'].includes(fixture.category)
      && (fixture.homeId === user.id || fixture.awayId === user.id));
    assert.equal(samePosition.length, 3, '2 position + 1 extra');
    for (const fixture of samePosition) {
      const opponent = byId.get(fixture.homeId === user.id ? fixture.awayId : fixture.homeId);
      assert.equal(Number(opponent.slot.at(-1)), suffix,
        'avversaria stessa posizione dell\'anno prima');
    }
  }
  assert.equal(seenSuffixes.size, 4, 'tutte le posizioni 1-4 coperte');
}

// Primo avvio: maschera obbligatoria e nessun salvataggio preimpostato.
// Regressione landing: senza carriera Gioca online non deve lanciare
// direttamente una squadra provvisoria già giocabile/salvata.
assert.equal(createCareer({ seed: 'setup-ok' }).setupComplete, true);
assert.equal(createCareer({ seed: 'setup-no', setupComplete: false }).setupComplete, false);
assert.equal(isCareerSetupComplete(null), false);
assert.equal(isCareerSetupComplete({ setupComplete: false }), false);
assert.equal(isCareerSetupComplete({}), true, 'salvataggi vecchi senza campo restano carriere vere');
assert.match(app, /const savedGame = isCareerSetupComplete\(loadedGame\) \? loadedGame : null/);
assert.match(app, /createCareer\(\{ setupComplete: false \}\)/);
assert.match(app, /async function persistState\(\) \{\s*if \(!careerSetupComplete\) return;/);
assert.match(app, /await saveGameAsync\(state\)/);
assert.match(app, /save: \(\) => persistState\(\),/);
assert.doesNotMatch(app, /save: \(\) => saveGame\(state\)/);
assert.match(app, /if \(!careerSetupComplete\) \{[\s\S]*Crea la tua squadra/);
assert.match(app, /if \(!careerSetupComplete\) openSetupDialog\(\);/);
assert.match(app, /allowCancel: false,/);
assert.doesNotMatch(app, /loadGame\(\) \?\? createCareer\(\{ teamName/);

// Nuova carriera da Impostazioni: annullabile e cancellazione solo
// dopo la conferma nella maschera.
assert.match(settings, /openNewCareerDialog\(\{/);
assert.match(settings, /warning: 'Confermando, il salvataggio attuale viene cancellato/);
assert.match(settings, /onConfirm: async \(choice\) => \{\s*await backupCurrentSaveAsync\(\);\s*await clearSaveAsync\(\);/);
assert.doesNotMatch(settings, /resetButton\.addEventListener\('click', \(\) => \{\s*clearSave\(\);/);

// Accessibilità e anteprima: dialog etichettata, errori annunciati,
// logo radio con ricerca/categorie, focus sul primo campo errato.
assert.match(dialog, /aria-labelledby', 'new-career-title'/);
assert.match(dialog, /aria-describedby', 'new-career-description'/);
assert.match(dialog, /new-career-preview" aria-label="Anteprima squadra"/);
assert.match(dialog, /id="new-career-name-error" class="error new-career-error" role="alert"/);
assert.match(dialog, /role="radiogroup" aria-label="Loghi disponibili"/);
assert.match(dialog, /setAttribute\('role', 'radio'\)/);
assert.match(dialog, /aria-checked/);
assert.match(dialog, /if \(result\.errors\.teamName\) nameInput\.focus\(\)/);
assert.match(dialog, /if \(!allowCancel\) event\.preventDefault\(\)/);
assert.match(dialog, /opener\?\.isConnected\) opener\.focus\(\)/);
// Niente scelta cap libero/cap né conference/Division: cap
// obbligatorio e posizione casuale fissa spiegati in maschera.
assert.doesNotMatch(dialog, /data-salary-cap-mode/);
assert.match(dialog, /Salary cap obbligatorio: 132,5 M€/);
assert.doesNotMatch(dialog, /data-conference|data-division/);
assert.match(dialog, /Posizione casuale, fissa per tutta la carriera/);
assert.match(dialog, /assegnato a sorte a uno dei 32 slot/);
assert.match(css, /\.new-career-dialog \{/);
assert.match(css, /@media \(max-width: 700px\) \{\s*\.new-career-header, \.new-career-fields/);
assert.match(css, /\.new-career-actions \{[\s\S]*position: sticky;/);

console.log('new-career-dialog-test: PASS');
