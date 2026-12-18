// Esegui: node tests/new-career-dialog-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TEAM_COLOR_PAIRS, validateNewCareerChoice } from '../src/ui/components/new-career-dialog.js';
import { createCareer, userTeam } from '../src/state/game-state.js';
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
assert.ok(result.errors.teamName && result.errors.logo && result.errors.colors && result.errors.salaryCapMode);
result = validateNewCareerChoice({ teamName: ' A ', logo: '🦁', color: '#112233', accent: '#112233', colorsChosen: true });
assert.ok(result.errors.teamName && result.errors.colors && !result.errors.logo);
result = validateNewCareerChoice({ teamName: 'x'.repeat(33), logo: '🦁', color: '#112233', accent: '#445566', colorsChosen: true });
assert.ok(result.errors.teamName);
result = validateNewCareerChoice({ teamName: '  Costa   Azzurra  ', logo: '🌊', color: '#008e97', accent: '#f26a21', colorsChosen: true, salaryCapMode: 'cap130' });
assert.equal(result.valid, true);
assert.equal(result.value.teamName, 'Costa Azzurra');
assert.equal(result.value.salaryCapMode, 'cap130');
assert.ok(TEAM_COLOR_PAIRS.length >= 8);
assert.ok(TEAM_COLOR_PAIRS.every((pair) => pair.color !== pair.accent));

// La scelta confermata arriva intatta nella squadra utente.
const team = userTeam(createCareer({ ...result.value, seed: 'nuova-carriera-test' }));
assert.deepEqual(
  { name: team.name, logo: team.logo, color: team.color, accent: team.accent },
  { name: 'Costa Azzurra', logo: '🌊', color: '#008e97', accent: '#f26a21' },
);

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
assert.match(app, /function persistState\(\) \{\s*if \(careerSetupComplete\) saveGame\(state\);/);
assert.match(app, /save: \(\) => persistState\(\),/);
assert.doesNotMatch(app, /save: \(\) => saveGame\(state\)/);
assert.match(app, /if \(!careerSetupComplete\) \{[\s\S]*Crea la tua squadra[\s\S]*Scegli nome, logo, colori e cap/);
assert.match(app, /if \(!careerSetupComplete\) openSetupDialog\(\);/);
assert.match(app, /allowCancel: false,/);
assert.doesNotMatch(app, /loadGame\(\) \?\? createCareer\(\{ teamName/);

// Nuova carriera da Impostazioni: annullabile e cancellazione solo
// dopo la conferma nella maschera.
assert.match(settings, /openNewCareerDialog\(\{/);
assert.match(settings, /warning: 'Confermando, il salvataggio attuale viene cancellato/);
assert.match(settings, /onConfirm: \(choice\) => \{\s*backupCurrentSave\(\);\s*clearSave\(\);/);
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
assert.match(css, /\.new-career-dialog \{/);
assert.match(css, /@media \(max-width: 700px\) \{\s*\.new-career-header, \.new-career-fields/);
assert.match(css, /\.new-career-actions \{[\s\S]*position: sticky;/);

console.log('new-career-dialog-test: PASS');
