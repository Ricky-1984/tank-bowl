// Lingua interfaccia: italiano sorgente, inglese e spagnolo,
// fallback italiano, persistenza e selettori in Impostazioni/landing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LANGUAGES, dictionarySize, loadLanguage, normalizeLanguage,
  saveLanguage, translateText,
} from '../src/ui/i18n.js';

assert.deepEqual(LANGUAGES.map((l) => l.id), ['it', 'en', 'es']);
assert.equal(normalizeLanguage('fr'), 'it');
assert.equal(translateText('Continua', 'it'), 'Continua');
assert.equal(translateText('Continua', 'en'), 'Continue');
assert.equal(translateText('Continua', 'es'), 'Continuar');
assert.equal(translateText('Rosa', 'en'), 'Roster');
assert.equal(translateText('Rosa', 'es'), 'Plantilla');
assert.equal(translateText('Settimana 9', 'en'), 'Week 9');
assert.equal(translateText('Settimana 9', 'es'), 'Semana 9');
assert.equal(translateText('Domenica 2 novembre 2031 · Settimana 9', 'en'),
  'Sunday 2 November 2031 · Week 9');
assert.equal(translateText('Frase non ancora tradotta', 'en'), 'Frase non ancora tradotta',
  'fallback italiano per le stringhe fuori dizionario');
assert.ok(dictionarySize('en') > 200 && dictionarySize('es') > 200, 'dizionari EN/ES popolati');
assert.equal(dictionarySize('en'), dictionarySize('es'), 'stessa copertura EN/ES');

const store = new Map();
const storage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
};
assert.equal(loadLanguage(storage), 'it');
saveLanguage('es', storage);
assert.equal(loadLanguage(storage), 'es');

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
assert.match(read('src/ui/pages/settings.js'), /languageOptions/, 'selettore lingua in Impostazioni');
assert.match(read('src/ui/app.js'), /applyLanguage/, 'app applica la lingua');
assert.match(read('index.html'), /id="language-select"/, 'selettore lingua in landing');
assert.match(read('service-worker.js'), /i18n\.js/, 'i18n in precache offline');
assert.match(read('service-worker.js'), /tank-bowl-v146/, 'cache v142');
// Copertura totale 2026-12-31: giorni accentati/minuscoli/abbreviati,
// palette/sfondi, template dinamici, canvas, manifest per lingua.
assert.equal(translateText('Martedì 20 settembre 2033 · Settimana 3', 'en'),
  'Tuesday 20 September 2033 · Week 3');
assert.equal(translateText('Martedì 20 settembre 2033 · Settimana 3', 'es'),
  'Martes 20 septiembre 2033 · Semana 3');
assert.match(translateText('offerte il martedì', 'en'), /Tuesday/);
assert.equal(translateText('mar 20 set – sab 24 set', 'en'), 'Tue 20 Sep – Sat 24 Sep');
assert.equal(translateText('dom 11 feb–sab 17 feb', 'es'), 'dom 11 feb–sáb 17 feb');
assert.equal(translateText('Brezza oceanica', 'en'), 'Ocean breeze');
assert.notEqual(translateText('Vino e oro', 'es'), 'Vino e oro');
assert.notEqual(translateText('Tramonto', 'en'), 'Tramonto');
assert.equal(translateText('CAMPIONI', 'en'), 'CHAMPIONS');
assert.equal(translateText('RITIRATO', 'es'), 'RETIRADO');
assert.match(translateText('Promuovi in rosa (4,7 M€/anno)', 'en'), /Promote to roster/);
assert.ok(dictionarySize('en') > 1500, 'copertura totale dizionario');
assert.match(read('src/ui/components/stadium-3d.js'), /translateText\('CAMPIONI'/, 'canvas tradotto');
assert.match(read('service-worker.js'), /-en\.webmanifest/, 'manifest EN in precache');
assert.match(read('service-worker.js'), /language\.js/, 'language.js in precache');
console.log('i18n-test: PASS');
