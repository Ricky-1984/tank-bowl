// Esegui: node tests/live-match-pause-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [match, app] = await Promise.all([
  read('../src/ui/pages/match.js'), read('../src/ui/app.js'),
]);
// Cambiare pagina mette in pausa e salva, non azzera la cronaca.
assert.match(app, /__tankBowlMatchPause\(\)/);
assert.match(match, /state\.liveMatch = \{/);
assert.match(match, /fixtureId: fixture\.id/);
assert.match(match, /index: liveIndex/);
assert.match(match, /persistLive\(\);\n      showScore/);
// Tornando si ricostruiscono eventi e punteggio fino al punto salvato.
assert.match(match, /savedLive \? 'Riprendi partita' : 'Gioca partita'/);
assert.match(match, /liveResult\.events\.slice\(0, liveIndex\)/);
assert.match(match, /Partita in pausa/);
assert.match(match, /la cronaca continua dalla stessa azione/);
// Pausa manuale e pulizia a fine partita.
assert.match(match, /match-pause-button/);
assert.match(match, /delete state\.liveMatch/);
console.log('live-match-pause-test: PASS');
