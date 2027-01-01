// Test mascotte: archetipi automatici per le 32 squadre, vecchi
// salvataggi, scelte manuali, SVG, superfici UI e stadio 3D.
// Esegui: node tests/mascot-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MASCOT_ACCESSORIES, MASCOT_ARCHETYPES, MASCOT_BUILDS, MASCOT_EXPRESSIONS,
  MASCOT_FOOTWEAR, MASCOT_FUR_TONES, MASCOT_HEADWEAR, MASCOT_KITS,
  MASCOT_OUTFITS, MASCOT_POSES, MASCOT_SIZES,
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
assert.deepEqual(MASCOT_ARCHETYPES, [
  'feroce', 'agile', 'uccello', 'mitologica', 'guerriero', 'robot',
  'oggetto', 'natura', 'marino', 'insetto', 'dinosauro', 'alieno',
]);
assert.deepEqual(MASCOT_ACCESSORIES, [
  'bandiera', 'pallone', 'megafono', 'tamburo', 'cartello',
  'sciarpa', 'guantoni', 'trofeo', 'nessuno',
]);
assert.deepEqual(MASCOT_POSES, [
  'saluto', 'esultanza', 'muscoli', 'corsa', 'ballo', 'carica', 'inchino',
]);
assert.deepEqual(MASCOT_EXPRESSIONS, [
  'sorridente', 'fiera', 'grintosa', 'determinata', 'stupita', 'ruggente',
]);
assert.deepEqual(MASCOT_HEADWEAR, [
  'nessuno', 'cappellino', 'fascia', 'occhiali',
  'casco', 'corona', 'cowboy', 'cuffia',
]);
assert.deepEqual(MASCOT_FUR_TONES, [
  'naturale', 'squadra', 'chiaro', 'scuro', 'bicolore', 'maculato', 'metallico',
]);
assert.deepEqual(MASCOT_KITS, ['casa', 'trasferta', 'alternativa']);
assert.deepEqual(MASCOT_OUTFITS, ['divisa', 'allenamento', 'elegante', 'supereroe']);
assert.deepEqual(MASCOT_BUILDS, ['atletica', 'massiccia', 'snella']);
assert.deepEqual(MASCOT_FOOTWEAR, ['scarpe', 'stivali', 'pattini']);
assert.deepEqual(MASCOT_SIZES, ['compatta', 'normale', 'gigante']);

// Le 32 squadre di una carriera nuova hanno tutte mascotte valida.
const career = createCareer({ seed: 'mascotte-test' });
assert.equal(career.teams.length, 32);
for (const t of career.teams) {
  const m = mascotFor(t);
  assert.ok(MASCOT_ARCHETYPES.includes(m.archetype), `${t.city} ${t.name}: archetipo`);
  assert.ok(m.name.length > 0 && m.name.length <= 24, `${t.name}: nome`);
  assert.ok(MASCOT_ACCESSORIES.includes(m.accessory));
  assert.ok(MASCOT_POSES.includes(m.pose));
  assert.ok(MASCOT_EXPRESSIONS.includes(m.expression));
  assert.ok(MASCOT_HEADWEAR.includes(m.headwear));
  assert.ok(MASCOT_FUR_TONES.includes(m.furTone));
  assert.ok(MASCOT_KITS.includes(m.kit));
  assert.ok(MASCOT_OUTFITS.includes(m.outfit));
  assert.ok(MASCOT_BUILDS.includes(m.build));
  assert.ok(MASCOT_FOOTWEAR.includes(m.footwear));
  assert.ok(MASCOT_SIZES.includes(m.size));
  assert.match(m.number, /^\d{2}$/);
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
  accessory: 'bandiera', pose: 'saluto', expression: 'sorridente',
  headwear: 'nessuno', furTone: 'naturale', kit: 'casa',
  outfit: 'divisa', build: 'atletica', footwear: 'scarpe',
  size: 'normale', number: '00',
});
// Trappole substring: Stallions non è feroce per "lion", Navigators non per "gator".
assert.equal(automaticMascotArchetype(team({ city: 'Valle', name: 'Stallions' })), 'agile');
assert.equal(automaticMascotArchetype(team({ city: 'Porto', name: 'Navigators' })), 'guerriero');
assert.equal(automaticMascotArchetype(team({ city: 'Monte', name: 'Eagles' })), 'uccello');
assert.equal(automaticMascotArchetype(team({ city: 'Duna', name: 'Dragons' })), 'mitologica');
assert.equal(automaticMascotArchetype(team({ city: '', name: 'Robo City Bots', logo: '🤖' })), 'robot');
assert.equal(automaticMascotArchetype(team({ city: 'Lago', name: 'Sharks' })), 'marino');
assert.equal(automaticMascotArchetype(team({ city: 'Campo', name: 'Bees' })), 'insetto');
assert.equal(automaticMascotArchetype(team({ city: 'Valle', name: 'Raptors' })), 'dinosauro');
assert.equal(automaticMascotArchetype(team({ city: 'Orbita', name: 'Aliens' })), 'alieno');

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
  expression: 'grintosa', headwear: 'occhiali', furTone: 'scuro',
  kit: 'alternativa', outfit: 'supereroe', build: 'massiccia',
  footwear: 'stivali', size: 'gigante', number: 7,
} } });
const cm = mascotFor(custom);
assert.equal(cm.archetype, 'robot');
assert.equal(cm.accessory, 'megafono');
assert.equal(cm.pose, 'muscoli');
assert.equal(cm.expression, 'grintosa');
assert.equal(cm.headwear, 'occhiali');
assert.equal(cm.furTone, 'scuro');
assert.equal(cm.kit, 'alternativa');
assert.equal(cm.outfit, 'supereroe');
assert.equal(cm.build, 'massiccia');
assert.equal(cm.footwear, 'stivali');
assert.equal(cm.size, 'gigante');
assert.equal(cm.number, '07');
assert.ok(!/[<>&"']/.test(cm.name) && cm.name.length <= 24);
const broken = team({ identity: { mascot: {
  name: '', archetype: 'drago', accessory: 'spada', pose: 'volo',
  expression: 'triste', headwear: 'corona', furTone: 'viola',
  kit: 'allenamento', outfit: 'smoking', build: 'enorme',
  footwear: 'sandali', size: 'enorme', number: 'abc',
} } });
const bm = mascotFor(broken);
assert.equal(bm.archetypeChoice, 'auto');
assert.ok(MASCOT_ACCESSORIES.includes(bm.accessory));
assert.ok(MASCOT_POSES.includes(bm.pose));
assert.ok(MASCOT_EXPRESSIONS.includes(bm.expression));
assert.ok(MASCOT_HEADWEAR.includes(bm.headwear));
assert.ok(MASCOT_FUR_TONES.includes(bm.furTone));
assert.ok(MASCOT_KITS.includes(bm.kit));
assert.ok(MASCOT_OUTFITS.includes(bm.outfit));
assert.ok(MASCOT_BUILDS.includes(bm.build));
assert.ok(MASCOT_FOOTWEAR.includes(bm.footwear));
assert.ok(MASCOT_SIZES.includes(bm.size));
assert.match(bm.number, /^\d{2}$/);
assert.equal(mascotFor(team({ identity: { mascot: { number: 250 } } })).number, '99');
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
  assert.match(svg, />\d{2}</, `${archetype}: numero maglia`);
  assert.ok(svg.includes('role="img"') && svg.includes('aria-label="Mascotte '), archetype);
}
for (const pose of MASCOT_POSES) {
  assert.ok(mascotSvg(roma, { pose }).includes(`data-mascot-pose="${pose}"`), pose);
}
for (const accessory of MASCOT_ACCESSORIES) {
  assert.ok(mascotSvg(roma, { accessory }).includes(`data-mascot-accessory="${accessory}"`), accessory);
}
for (const expression of MASCOT_EXPRESSIONS) {
  assert.ok(mascotSvg(roma, { expression }).includes(`data-mascot-expression="${expression}"`), expression);
}
for (const headwear of MASCOT_HEADWEAR) {
  const svg = mascotSvg(roma, { headwear });
  assert.ok(svg.includes(`data-mascot-headwear="${headwear}"`), headwear);
  if (headwear !== 'nessuno') assert.ok(svg.includes(`mascot-headwear-${headwear}`), headwear);
}
for (const furTone of MASCOT_FUR_TONES) {
  assert.ok(mascotSvg(roma, { furTone }).includes(`data-mascot-fur-tone="${furTone}"`), furTone);
}
for (const kit of MASCOT_KITS) {
  assert.ok(mascotSvg(roma, { kit }).includes(`data-mascot-kit="${kit}"`), kit);
}
for (const outfit of MASCOT_OUTFITS) {
  const svg = mascotSvg(roma, { outfit });
  assert.ok(svg.includes(`data-mascot-outfit="${outfit}"`), outfit);
  assert.ok(svg.includes(`mascot-outfit-${outfit}`), outfit);
}
for (const build of MASCOT_BUILDS) {
  assert.ok(mascotSvg(roma, { build }).includes(`data-mascot-build="${build}"`), build);
}
for (const footwear of MASCOT_FOOTWEAR) {
  const svg = mascotSvg(roma, { footwear });
  assert.ok(svg.includes(`data-mascot-footwear="${footwear}"`), footwear);
  if (footwear !== 'scarpe') assert.ok(svg.includes(`mascot-footwear-${footwear}`), footwear);
}
for (const size of MASCOT_SIZES) {
  assert.ok(mascotSvg(roma, { size }).includes(`data-mascot-size="${size}"`), size);
}
const customSvg = mascotSvg(roma, { number: '84', expression: 'grintosa' });
assert.ok(customSvg.includes('>84<') && customSvg.includes('data-mascot-number="84"'));
assert.ok(mascotSvg(roma).includes('mascot-cape'), 'mantello guerriero');
assert.ok(mascotSvg(team({ identity: { mascot: { archetype: 'mitologica' } } })).includes('mascot-wings'));
for (const marker of ['mascot-wordmark', 'mascot-neck-shadow', 'mascot-jersey-folds', 'mascot-number-stitch', 'mascot-head-costume', 'mascot-fur-collar', 'mascot-costume-seam']) {
  assert.ok(mascotSvg(team()).includes(marker), `dettaglio costume mascotte: ${marker}`);
}
assert.ok(mascotSvg(team({ identity: { mascot: { archetype: 'feroce' } } })).includes('mascot-fur-tufts'));
assert.ok(mascotSvg(team({ identity: { mascot: { archetype: 'robot' } } })).includes('mascot-metal-panels'));
assert.ok(mascotSvg(team({ identity: { mascot: { archetype: 'marino' } } })).includes('mascot-scales'));
assert.ok(mascotSvg(team({ identity: { mascot: { archetype: 'agile' } } })).includes('mascot-tail'));
assert.ok(mascotSvg(roma).includes('>RG<'), 'monogramma Roma');
assert.ok(mascotSvg(roma, { decorative: true }).includes('aria-hidden="true"'));

// Modello visivo stadio espone mascotte e descrizione.
const model = deriveStadiumVisualModel({ team: roma });
assert.equal(model.mascot.name, 'Gladio');
assert.equal(model.identity.mascot.archetype, 'guerriero');
assert.ok(model.description.includes("mascotte Gladio fuori dallo stadio, sul piazzale d'ingresso"));

// Superfici UI e 3D (marker nel codice).
const settings = read('src/ui/pages/settings.js');
assert.ok(settings.includes('identity-mascot-card') && settings.includes('Nome mascotte'));
assert.ok(settings.includes('Numero maglia') && settings.includes('Espressione'));
assert.ok(settings.includes('Copricapo') && settings.includes('Manto'));
assert.ok(settings.includes('Outfit') && settings.includes('Corporatura'));
assert.ok(settings.includes('Calzature'));
assert.ok(settings.includes('fuori dallo') && settings.includes('piazzale'));
assert.ok(settings.includes('Automatico (') && settings.includes('nessun bonus'));
const match = read('src/ui/pages/match.js');
assert.ok(match.includes('match-mascot-art') && match.includes('Mascotte:'));
assert.ok(match.includes('score-banner-mascot'));
const champions = read('src/ui/components/champions-modal.js');
assert.ok(champions.includes('champions-mascot-figure'));
const stadiumPage = read('src/ui/pages/stadium.js');
assert.ok(stadiumPage.includes('dataset.mascotCard'));
const stadium3d = read('src/ui/components/stadium-3d.js');
assert.ok(stadium3d.includes('mascotte-fuori-stadio'));
assert.ok(stadium3d.includes('piazzale-mascotte'));
assert.ok(stadium3d.includes("mascotPlacement = 'fuori-stadio'"));
assert.ok(!stadium3d.includes('mascotte-bordo-campo'));
assert.ok(stadium3d.includes('group.position.set(plazaX, 1.32, plazaZ)'));
assert.ok(stadium3d.includes('startMascotAnimation'));
assert.ok(stadium3d.includes('prefers-reduced-motion'));
assert.ok(stadium3d.includes('dataset.mascotAnimated'));
assert.ok(stadium3d.includes('mascotOutfit') && stadium3d.includes('mascotBuild'));
assert.ok(stadium3d.includes("mascot.pose === 'ballo'"));
const identityCss = read('assets/css/identity.css');
assert.ok(identityCss.includes('.identity-mascot-grid'));
assert.ok(identityCss.includes('prefers-reduced-motion'));

// PWA: precache componente e cache v141.
const sw = read('service-worker.js');
assert.ok(sw.includes('tank-bowl-v150'));
assert.ok(sw.includes('./src/ui/components/team-mascot.js'));

console.log('mascot-test: OK');
