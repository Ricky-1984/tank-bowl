// Dettaglio punti per quarto nel tabellone: Q1-Q4 e OT solo in overtime.
// Esegui: node tests/score-quarters-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCareer } from '../src/state/game-state.js';
import { scoringByQuarter, simulateMatch } from '../src/engine/match-engine.js';
import {
  bannerBackgroundColor, readableBannerTextColor, scoreQuarterLabels,
} from '../src/ui/pages/match.js';

const state = createCareer({ seed: 'quarti' });
const [home, away] = state.teams;

// Eventi sintetici: ogni quarto e overtime, entrambe le squadre.
const synthetic = [
  { quarter: 1, scoring: { teamId: home.id, points: 7 } },
  { quarter: 2, scoring: { teamId: away.id, points: 3 } },
  { quarter: 3, scoring: { teamId: home.id, points: 2 } },
  { quarter: 4, scoring: { teamId: away.id, points: 8 } },
  { quarter: 5, scoring: { teamId: home.id, points: 3 } },
  { quarter: 2, scoring: null },
];
assert.deepEqual(scoringByQuarter(synthetic, home.id, away.id),
  [[7, 0, 2, 0, 3], [0, 3, 0, 8, 0]], 'punti per quarto e OT');
assert.deepEqual(scoringByQuarter([], home.id, away.id),
  [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], 'inizio partita tutto zero');
// Colonna OT solo quando l'overtime e stato raggiunto/mostrato.
assert.deepEqual(scoreQuarterLabels([]), ['Q1', 'Q2', 'Q3', 'Q4', 'Tot']);
assert.deepEqual(scoreQuarterLabels(synthetic.slice(0, 4)),
  ['Q1', 'Q2', 'Q3', 'Q4', 'Tot'], 'fine Q4 senza OT: niente colonna OT');
assert.deepEqual(scoreQuarterLabels([{ quarter: 5, scoring: null }]),
  ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'Tot'], 'prima azione OT: colonna OT visibile');
assert.deepEqual(scoreQuarterLabels(synthetic),
  ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'Tot']);

// Partite vere: somma quarti = punteggio finale, anche in overtime;
// a meta cronaca (pausa) la somma = punteggio mostrato in quel momento.
let overtimeMatches = 0;
for (let i = 0; i < 600; i++) {
  const a = state.teams[i % 10];
  const b = state.teams[(i + 3) % 10];
  const result = simulateMatch(a, b, { seed: `quarti-${i}` });
  const byQuarter = scoringByQuarter(result.events, a.id, b.id);
  assert.equal(byQuarter[0].reduce((sum, n) => sum + n, 0), result.score[0]);
  assert.equal(byQuarter[1].reduce((sum, n) => sum + n, 0), result.score[1]);
  assert.equal(result.overtime, result.events.some((event) => event.quarter === 5),
    'flag overtime coerente con gli eventi');
  assert.equal(result.tied, result.score[0] === result.score[1], 'flag tied coerente col punteggio');
  if (result.events.some((event) => event.quarter === 5)) {
    overtimeMatches++;
    assert.ok(byQuarter[0][4] + byQuarter[1][4] > 0 || result.tied,
      'punti OT in colonna OT (zero solo in caso di pareggio senza punti in OT)');
    assert.deepEqual(scoreQuarterLabels(result.events),
      ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'Tot']);
    const beforeOvertime = result.events.filter((event) => event.quarter < 5);
    assert.deepEqual(scoreQuarterLabels(beforeOvertime),
      ['Q1', 'Q2', 'Q3', 'Q4', 'Tot'], 'prima dell OT niente colonna OT');
  } else {
    assert.deepEqual(scoreQuarterLabels(result.events),
      ['Q1', 'Q2', 'Q3', 'Q4', 'Tot'], 'finale regolamentare senza colonna OT');
  }
  const half = Math.floor(result.events.length / 2);
  const partial = scoringByQuarter(result.events.slice(0, half), a.id, b.id);
  assert.equal(partial[0].reduce((sum, n) => sum + n, 0), result.events[half - 1].score[0]);
  assert.equal(partial[1].reduce((sum, n) => sum + n, 0), result.events[half - 1].score[1]);
}
assert.ok(overtimeMatches > 0, 'almeno una partita in overtime nel campione');

// Pareggio in stagione regolare: colonna OT visibile anche se in
// overtime non segna nessuno, somma quarti = punteggio in parita,
// niente "Fine partita" prima dell'OT. Stesso seed ai playoff:
// sudden death, niente pareggio e punti OT in colonna.
let tieCase = null;
for (let i = 0; i < 1500 && !tieCase; i++) {
  const a = state.teams[i % state.teams.length];
  const b = state.teams[(i + 3) % state.teams.length];
  const seed = `pareggio-${i}`;
  const result = simulateMatch(a, b, { seed, stage: 'regular' });
  if (result.tied) tieCase = { a, b, seed, result };
}
assert.ok(tieCase, 'seed con pareggio in stagione regolare trovato');
{
  const { a, b, seed, result } = tieCase;
  assert.equal(result.overtime, true);
  assert.equal(result.winnerId, null, 'pareggio senza vincitore');
  const byQuarter = scoringByQuarter(result.events, a.id, b.id);
  assert.equal(byQuarter[0].reduce((sum, n) => sum + n, 0), result.score[0]);
  assert.equal(byQuarter[1].reduce((sum, n) => sum + n, 0), result.score[1]);
  assert.equal(result.score[0], result.score[1], 'punteggio finale in parita');
  assert.deepEqual(scoreQuarterLabels(result.events),
    ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'Tot'], 'colonna OT anche in caso di pareggio');
  assert.ok(!result.events.some((event) => event.quarter < 5 && event.text.startsWith('Fine partita')),
    'niente Fine partita prima dell overtime');
  assert.ok(result.events.some((event) => event.quarter === 4
    && event.text.startsWith('Fine dei tempi regolamentari')),
  'fine Q4 in parita: tempi regolamentari');
  assert.match(result.events[result.events.length - 1].text, /pareggio/,
    'evento finale di pareggio');

  const playoff = simulateMatch(a, b, { seed, stage: 'wildcard' });
  assert.equal(playoff.tied, false, 'stesso seed ai playoff: niente pareggio');
  assert.equal(playoff.overtime, true);
  const playoffByQuarter = scoringByQuarter(playoff.events, a.id, b.id);
  assert.equal(playoffByQuarter[0].reduce((sum, n) => sum + n, 0), playoff.score[0]);
  assert.equal(playoffByQuarter[1].reduce((sum, n) => sum + n, 0), playoff.score[1]);
  assert.ok(playoffByQuarter[0][4] + playoffByQuarter[1][4] > 0,
    'playoff: punti decisivi in colonna OT');
  assert.deepEqual(scoreQuarterLabels(playoff.events),
    ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'Tot']);
}

// UI: tabella centrata in basso, aggiornata live, in pausa e a fine.
const [match, css] = await Promise.all([
  readFile(new URL('../src/ui/pages/match.js', import.meta.url), 'utf8'),
  readFile(new URL('../assets/css/match.css', import.meta.url), 'utf8'),
]);
assert.match(match, /score-quarters/);
assert.match(match, /scoreQuarterLabels\(shownEvents\)/);
assert.match(match, /byQuarter\[teamIndex\]\.slice\(0, labels\.length - 1\)/);
assert.match(match, /scoringByQuarter\(shownEvents, home\.id, away\.id\)/);
assert.match(match, /showScore\(last\.score, last\.quarter, last\.clock, liveResult\.events\.slice\(0, liveIndex\)\)/);
assert.match(match, /showScore\(item\.score, item\.quarter, item\.clock, result\.events\.slice\(0, liveIndex\)\)/);
assert.match(match, /showScore\(result\.score, 'Fine', '', result\.events\)/);
assert.match(css, /\.score-quarters \{\s*justify-self: center;/);

// Banner punti leggibile: sfondo = colore maglia kit, bianco in
// trasferta. Testo scelto per contrasto WCAG, mai bianco su bianco.
assert.equal(readableBannerTextColor('#ffffff'), '#101820', 'banner bianco: testo scuro');
assert.equal(readableBannerTextColor('#f4f6f8'), '#101820', 'banner quasi bianco: testo scuro');
assert.equal(readableBannerTextColor('#ffd23f'), '#101820', 'banner giallo chiaro: testo scuro');
assert.equal(readableBannerTextColor('#0b2a4a'), '#ffffff', 'banner scuro: testo bianco');
assert.equal(readableBannerTextColor('#006d77'), '#ffffff', 'banner teal: testo bianco');
assert.equal(readableBannerTextColor(''), '#ffffff', 'fallback sfondo scuro di default');
assert.equal(readableBannerTextColor(undefined), '#ffffff');
// Contrasto effettivo >= 4.5 su un campione di sfondi chiari e scuri.
{
  const luminance = (hex) => [1, 3, 5].reduce((sum, at, i) => {
    const srgb = parseInt(hex.slice(at, at + 2), 16) / 255;
    const linear = srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][i];
  }, 0);
  for (const bg of ['#ffffff', '#e8edf2', '#ffd23f', '#8ecae6', '#7fb069',
    '#f26a21', '#c1121f', '#006d77', '#0b2a4a', '#101820']) {
    const fg = readableBannerTextColor(bg);
    const [hi, lo] = [luminance(bg), luminance(fg)].sort((a, b) => b - a);
    assert.ok((hi + 0.05) / (lo + 0.05) >= 4.5,
      `contrasto banner ${bg} con testo ${fg}: ${((hi + 0.05) / (lo + 0.05)).toFixed(2)}`);
  }
}
// Trasferta: maglia sempre bianca, banner nel colore primario
// squadra invece che bianco costante; casa/alternativa invariate.
assert.equal(bannerBackgroundColor(
  { jersey: '#ffffff', primary: '#0b2a4a', trim: '#0b2a4a', accent: '#f26a21' }, '#000000'),
'#0b2a4a', 'trasferta bianca: banner primario squadra');
assert.equal(bannerBackgroundColor(
  { jersey: '#0b2a4a', primary: '#0b2a4a', accent: '#f26a21' }, '#000000'),
'#0b2a4a', 'casa scura: banner maglia');
assert.equal(bannerBackgroundColor(
  { jersey: '#ffd23f', primary: '#0b2a4a', accent: '#ffd23f' }, '#000000'),
'#ffd23f', 'alternativa gialla: banner maglia con testo scuro');
assert.equal(bannerBackgroundColor({}, '#006d77'), '#006d77', 'fallback colori evento');
assert.equal(bannerBackgroundColor(undefined, '#006d77'), '#006d77');
assert.match(match, /bannerBackgroundColor\(sideKit\?\.colors, scoring\.color\)/);
assert.match(match, /banner\.style\.setProperty\('--team-text', bannerText\)/);
assert.match(match, /piece\.style\.background = i % 2 \? bannerText : bannerAccent/,
  'coriandoli mai del colore di sfondo');
assert.match(css, /\.score-banner \{[^}]*color: var\(--team-text, #fff\)/);
assert.doesNotMatch(css, /\.score-banner \{[^}]*color: #fff;/,
  'niente testo bianco fisso sul banner');
console.log(`score-quarters-test: PASS (overtime nel campione: ${overtimeMatches})`);
