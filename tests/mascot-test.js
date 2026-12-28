// Test mascotte: archetipi automatici per le 32 squadre, vecchi
// salvataggi, scelte manuali, SVG, superfici UI e stadio 3D.
// Esegui: node tests/mascot-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MASCOT_ACCESSORIES, MASCOT_ARCHETYPES, MASCOT_POSES,
  automaticMascotArchetype, ensureTeamIdentity, mascotFor,
} from '../src/engine/team-identity.js';
import { mascotSvg } from '../src/ui/components/team-mascot.js';
import { deriveStadiumVisualModel } from '../src/engine/stadium-visual.js';
import { createCareer } from '../src/state/game-state.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const team = (extra = {}) => ({
  id: 'cpu-1', city: 'Porto Azzurro', name: 'Waves',
  color: '#00acc1', accent: '#ff7043', logo: '🌊',
  isUser: false, roster: [], ...extra,
});

// Costanti complete.
assert.deepEqual(MASCOT_ARCHETYPES,
  ['feroce', 'agile', 'uccello', 'mitologica', 'guerriero', 'robot', 'oggetto', 'natura']);
assert.deepEqual(MASCOT_ACCESSORIES, ['bandiera', 'pallone', 'megafono', 'nessuno']);
assert.deepEqual(MASCOT_POSES, ['saluto', 'esultanza', 'muscoli']);

// Le 32 squadre di una carriera nuova hanno tutte mascotte valida.
const career = createCareer({ seed: 'mascotte-test' });
assert.equal(career.teams.length, 32);
for (const t of career.teams) {
  const m = mascotFor(t);
  assert.ok(MASCOT_ARCHETYPES.includes(m.archetype), `${t.city} ${t.name}: archetipo`);
  assert.ok(m.name.length > 0 && m.name.length <= 24, `${t.name}: nome`);
  assert.ok(MASCOT_ACCESSORIES.includes(m.accessory));
  assert.ok(MASCOT_POSES.includes(m.pose));
}
// Determinismo CPU: stessa squadra, stessa mascotte.
assert.deepEqual(mascotFor(career.teams[3]), mascotFor(career.teams[3]));

// Roma Gladiatori utente: Gladio guerriero, bandiera, saluto.
const roma = team({
  id: 'user', city: '', name: 'Roma Gladiatori',
  color: '#7a1f2b', accent: '#d4a017', logo: '🛡️', isUser: true,
});
assert.deepEqual(mascotFor(roma), {
  name: 'Gladio', archetype: 'guerriero', archetypeChoice: 'auto',
  accessory: 'bandiera', pose: 'saluto',
});
// Trappole substring: Stallions non è feroce per "lion", Navigators non per "gator".
assert.equal(automaticMascotArchetype(team({ city: 'Valle', name: 'Stallions' })), 'agile');
assert.equal(automaticMascotArchetype(team({ city: 'Porto', name: 'Navigators' })), 'guerriero');
assert.equal(automaticMascotArchetype(team({ city: 'Monte', name: 'Eagles' })), 'uccello');
assert.equal(automaticMascotArchetype(team({ city: 'Duna', name: 'Dragons' })), 'mitologica');
assert.equal(automaticMascotArchetype(team({ city: '', name: 'Robo City Bots', logo: '🤖' })), 'robot');

// Vecchio salvataggio senza mascotte: completato in place, riferimento stabile.
const old = team();
ensureTeamIdentity(old);
const ref = old.identity.mascot;
ensureTeamIdentity(old);
assert.equal(old.identity.mascot, ref);
assert.equal(mascotFor(old).name, 'Ondina');

// Scelte manuali preservate; valori invalidi sanitizzati; nome ripulito e tagliato.
const custom = team({ identity: { mascot: {
  name: '  <b>Capitan</b>   "Tank" 12345678901234567890 ',
  archetype: 'robot', accessory: 'megafono', pose: 'muscoli',
} } });
const cm = mascotFor(custom);
assert.equal(cm.archetype, 'robot');
assert.equal(cm.accessory, 'megafono');
assert.equal(cm.pose, 'muscoli');
assert.ok(!/[<>&"']/.test(cm.name) && cm.name.length <= 24);
const broken = team({ identity: { mascot: { name: '', archetype: 'drago', accessory: 'spada', pose: 'volo' } } });
const bm = mascotFor(broken);
assert.equal(bm.archetypeChoice, 'auto');
assert.ok(MASCOT_ACCESSORIES.includes(bm.accessory));
assert.ok(MASCOT_POSES.includes(bm.pose));
assert.ok(bm.name.length > 0);

// Automatico segue rinomina; manuale no.
const auto = team({ city: 'Monte', name: 'Eagles' });
assert.equal(mascotFor(auto).archetype, 'uccello');
auto.name = 'Dragons';
assert.equal(mascotFor(auto).archetype, 'mitologica');
const manual = team({ city: 'Monte', name: 'Eagles', identity: { mascot: { archetype: 'robot' } } });
manual.name = 'Dragons';
assert.equal(mascotFor(manual).archetype, 'robot');

// SVG: tutti gli archetipi, pose e accessori, monogramma e 00.
for (const archetype of MASCOT_ARCHETYPES) {
  const t = team({ identity: { mascot: { archetype } } });
  const svg = mascotSvg(t);
  assert.ok(svg.includes(`data-mascot-archetype="${archetype}"`), archetype);
  assert.ok(svg.includes('>00<'), `${archetype}: numero 00`);
  assert.ok(svg.includes('role="img"') && svg.includes('aria-label="Mascotte '), archetype);
}
for (const pose of MASCOT_POSES) {
  assert.ok(mascotSvg(roma, { pose }).includes(`data-mascot-pose="${pose}"`), pose);
}
for (const accessory of MASCOT_ACCESSORIES) {
  assert.ok(mascotSvg(roma, { accessory }).includes(`data-mascot-accessory="${accessory}"`), accessory);
}
assert.ok(mascotSvg(roma).includes('>RG<'), 'monogramma Roma');
assert.ok(mascotSvg(roma, { decorative: true }).includes('aria-hidden="true"'));

// Modello visivo stadio espone mascotte e descrizione.
const model = deriveStadiumVisualModel({ team: roma });
assert.equal(model.mascot.name, 'Gladio');
assert.equal(model.identity.mascot.archetype, 'guerriero');
assert.ok(model.description.includes('mascotte Gladio a bordo campo'));

// Superfici UI e 3D (marker nel codice).
const settings = read('src/ui/pages/settings.js');
assert.ok(settings.includes('identity-mascot-card') && settings.includes('Nome mascotte'));
assert.ok(settings.includes('Automatico (') && settings.includes('nessun bonus'));
const match = read('src/ui/pages/match.js');
assert.ok(match.includes('match-mascot-art') && match.includes('Mascotte:'));
assert.ok(match.includes('score-banner-mascot'));
const champions = read('src/ui/components/champions-modal.js');
assert.ok(champions.includes('champions-mascot-figure'));
const stadiumPage = read('src/ui/pages/stadium.js');
assert.ok(stadiumPage.includes('dataset.mascotCard'));
const stadium3d = read('src/ui/components/stadium-3d.js');
assert.ok(stadium3d.includes('mascotte-bordo-campo'));
assert.ok(stadium3d.includes('startMascotAnimation'));
assert.ok(stadium3d.includes('prefers-reduced-motion'));
assert.ok(stadium3d.includes('dataset.mascotAnimated'));
const identityCss = read('assets/css/identity.css');
assert.ok(identityCss.includes('.identity-mascot-grid'));
assert.ok(identityCss.includes('prefers-reduced-motion'));

// PWA: precache componente e cache v135.
const sw = read('service-worker.js');
assert.ok(sw.includes('tank-bowl-v135'));
assert.ok(sw.includes('./src/ui/components/team-mascot.js'));

console.log('mascot-test: OK');
