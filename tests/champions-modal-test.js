// Modale campioni: SVG due giocatori colori vincente + trofeo,
// trigger finale utente e finale CPU, accessibilità e reduced motion.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { championsSvg } from '../src/ui/components/champions-modal.js';

const team = {
  city: 'Porto Azzurro', name: 'Waves', color: '#008e97', accent: '#f26a21',
  roster: [
    { id: 'a', name: 'Uno', overall: 90, appearance: { skin: 1, hairColor: 0, hairStyle: 'corti', beard: true } },
    { id: 'b', name: 'Due', overall: 88, appearance: { skin: 3, hairColor: 2, hairStyle: 'ricci', beard: false } },
  ],
};
const svg = championsSvg(team);
assert.match(svg, /Due giocatori dei Porto Azzurro Waves tengono il trofeo/);
assert.ok(svg.includes('#008e97') && svg.includes('#f26a21'), 'colori squadra vincente');
assert.ok(svg.includes('champions-stadium'), 'sfondo stadio presente');
assert.ok(!svg.includes('<rect width="360" height="260" rx="18" fill="#008e97"/>'),
  'sfondo non nel colore squadra: i giocatori devono distinguersi');
assert.ok(svg.includes('champions-trophy'), 'trofeo presente');
assert.equal((svg.match(/translate\(/g) ?? []).length, 2, 'due giocatori');

const cpu = championsSvg({ ...team, city: 'Monte Ferro', name: 'Legions', color: '#7a1f2b', accent: '#d9a441' });
assert.ok(cpu.includes('#7a1f2b') && cpu.includes('Monte Ferro Legions'), 'CPU coi suoi colori');

const modal = readFileSync(new URL('../src/ui/components/champions-modal.js', import.meta.url), 'utf8');
assert.match(modal, /Campioni!/);
assert.match(modal, /aria-labelledby/);
assert.match(modal, /prefers-reduced-motion/);
assert.match(modal, /animations && !reduced/);
assert.match(modal, /showModal/);

const match = readFileSync(new URL('../src/ui/pages/match.js', import.meta.url), 'utf8');
assert.match(match, /fixture\.stage === 'final'[\s\S]*showChampionsModal\(winner/);
const cont = readFileSync(new URL('../src/ui/components/continue-button.js', import.meta.url), 'utf8');
assert.match(cont, /cpuFinalPending[\s\S]*showChampionsModal/);

const css = readFileSync(new URL('../assets/css/match.css', import.meta.url), 'utf8');
assert.match(css, /\.champions-dialog/);
assert.match(css, /prefers-reduced-motion[\s\S]*champions-confetti/);

// Identità campione: figure coi colori kit risolti e numero, strip
// kit/casco reali con patch campione, monogramma e wordmark.
assert.match(svg, /<text[^>]*>\d+<\/text>/, 'numero sulla maglia delle figure');
assert.match(modal, /resolvedKitColors\(team, 'home'\)/);
assert.match(modal, /champions-kit-strip/);
assert.match(modal, /kitSvg\(team, 'home', \{[\s\S]*championPatch: true/);
assert.match(modal, /helmetSvg\(team, 'home'\)/);
assert.match(modal, /monogramSvg\(team\)/);
assert.match(modal, /wordmarkHtml\(team\)/);
assert.match(modal, /isCaptain\(team, player\)/);
assert.match(modal, /flex-wrap:wrap/, 'strip campioni senza overflow mobile');

console.log('champions-modal-test: PASS');
