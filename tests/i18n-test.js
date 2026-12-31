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
assert.match(read('service-worker.js'), /tank-bowl-v148/, 'cache v142');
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
// Screenshot landing per lingua: EN/ES referenziano i file EN/ES,
// italiano default senza suffisso; alt tradotti.
assert.match(read('src/ui/landing.js'), /applyLandingScreenshots/,
  'landing scambia screenshot per lingua');
for (const shot of ['home', 'lega', 'stadio']) {
  for (const lang of ['en', 'es']) {
    assert.ok(read('service-worker.js').includes(`screenshot-${shot}-${lang}.svg`),
      `precache screenshot-${shot}-${lang}`);
    assert.match(read(`assets/img/screenshot-${shot}-${lang}.svg`),
      /data:image\/webp;base64,/, `file screenshot-${shot}-${lang} esiste`);
  }
}
assert.match(translateText('Lega a 32 squadre: Conference East e West con le Division Atlantic, Central, Pacific e Mountain', 'en'),
  /^32-team league/, 'alt screenshot lega EN');
assert.match(translateText('Lega a 32 squadre: Conference East e West con le Division Atlantic, Central, Pacific e Mountain', 'es'),
  /^Liga de 32 equipos/, 'alt screenshot lega ES');
// Frammenti home/lega/stadio visti negli screenshot landing EN/ES.
assert.equal(translateText('seed provvisorio n. 4 West: Wild Card in casa contro la n. 5 (Terra Calda Rhinos).', 'en'),
  'provisional seed no. 4 West: Wild Card at home against no. 5 (Terra Calda Rhinos).');
assert.match(translateText('seed provvisorio n. 4 West: Wild Card in casa contro la n. 5 (Terra Calda Rhinos).', 'es'),
  /^seed provisional n\.º 4 West: Wild Card en casa/);
assert.equal(translateText('Division n. 4', 'en'), 'Division no. 4');
assert.equal(translateText('Bye n. 1', 'es'), 'Bye n.º 1');
assert.equal(translateText('Manutenzione/sett.', 'en'), 'Maintenance/week');
assert.equal(translateText('8 settori', 'es'), '8 sectores');
assert.match(translateText('32 squadre: East e West, quattro Division ciascuna. 18 settimane con bye; ai playoff vanno 14 squadre, sette per Conference, con bye alla n. 1 e reseeding ai Divisional. Tank Bowl in campo neutro. Tocca una squadra per rosa e schede.', 'en'),
  /^32 teams: East and West/);
console.log('i18n-test: PASS');
