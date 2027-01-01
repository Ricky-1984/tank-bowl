// Test nucleo identità squadra: default, matchKits, capitano,
// merchandising, numeri ritirati, SVG e marker UI/layout.
// Esegui: node tests/team-identity-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ALTERNATE_LAUNCH_COST, FACEMASK_STYLES, HELMET_FINISHES, KIT_COLLARS,
  KIT_MODELS, KIT_PANTS_STRIPES, KIT_SLEEVES, KIT_SOCKS, KIT_TYPES,
  NUMBER_FONTS, WORDMARK_STYLES,
  alternateLaunchMultiplier, bestSellingJersey, ensureTeamIdentity,
  identityFor, isCaptain, isNumberRetired, kitFor, matchKits,
  monogramFor, resolvedKitColors, retireNumber, wordmarkFor,
} from '../src/engine/team-identity.js';
import {
  helmetSvg, kitPreviewHtml, kitSvg, monogramSvg, pantsSvg, wordmarkHtml,
} from '../src/ui/components/team-kit.js';
import { playerAvatarSvg } from '../src/ui/components/player-avatar.js';
import { createCareer } from '../src/state/game-state.js';
import { exportSave, importSave } from '../src/state/save-load.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const player = (id, role, overall, extra = {}) => ({
  id, name: `Nome ${id}`, lastName: id, role, overall,
  age: 27, number: 10, ...extra,
});
const team = (extra = {}) => ({
  id: 'cpu-1', city: 'Porto Azzurro', name: 'Waves',
  color: '#00acc1', accent: '#ff7043', logo: '🌊',
  personality: 'equilibrata', isUser: false, wins: 9, losses: 8,
  roster: [player('qb1', 'QB', 90), player('k1', 'K', 97, { number: 3 })],
  ...extra,
});

assert.deepEqual(KIT_TYPES, ['home', 'away', 'alternate']);
assert.deepEqual(KIT_MODELS, [
  'classica', 'maniche-strisce', 'spalle-contrasto',
  'banda-diagonale', 'pannelli-laterali', 'retro',
  'numeri-spalle', 'colletto-contrasto', 'monocolore',
  'strisce-petto', 'maniche-colorate', 'gradiente',
]);
assert.deepEqual(KIT_COLLARS, ['v', 'girocollo', 'polo']);
assert.deepEqual(KIT_SLEEVES, ['corta', 'lunga', 'senza-maniche']);
assert.deepEqual(KIT_PANTS_STRIPES, ['singola', 'doppia', 'nessuna']);
assert.deepEqual(KIT_SOCKS, ['squadra', 'bianche', 'strisce']);
assert.deepEqual(HELMET_FINISHES, ['lucido', 'opaco', 'metallico']);
assert.deepEqual(FACEMASK_STYLES, ['standard', 'griglia-fitta', 'aperta']);
assert.deepEqual(NUMBER_FONTS, ['classico', 'universitario', 'moderno']);
assert.deepEqual(WORDMARK_STYLES, ['classico', 'moderno', 'universitario', 'aggressivo']);
assert.equal(ALTERNATE_LAUNCH_COST, 6);

// Default deterministici, diversi tra CPU, utente classico.
const career = createCareer({ teamName: 'Costa Sharks', seed: 'identity-test' });
assert.ok(career.teams.every((item) => item.identity?.kits?.home), 'identità in nuova carriera');
const cpuSignatures = new Set(career.teams.filter((item) => !item.isUser)
  .map((item) => JSON.stringify({ ...item.identity, captainId: null })));
assert.ok(cpuSignatures.size >= 20, `CPU diverse: ${cpuSignatures.size}/31 firme`);
const cloneA = team();
const cloneB = team();
assert.deepEqual(ensureTeamIdentity(cloneA), ensureTeamIdentity(cloneB), 'deterministico');
const user = career.teams.find((item) => item.isUser);
assert.equal(user.identity.kits.home.model, 'classica');
assert.equal(user.identity.monogramStyle, 'classico');
assert.equal(user.identity.championPatchSeason, null);
assert.deepEqual(user.identity.retiredNumbers, []);
assert.deepEqual(user.identity.alternateLaunch, { season: null });

// Vecchio team senza identity / identity parziale preservata.
const old = team({ identity: { kits: { home: { model: 'retro' } }, captainId: 'non-in-rosa' } });
ensureTeamIdentity(old);
assert.equal(old.identity.kits.home.model, 'retro', 'scelta valida preservata');
assert.ok(old.identity.kits.away.model && old.identity.kits.alternate.model);
assert.equal(old.identity.captainId, 'qb1', 'capitano: miglior non specialista');
assert.equal(identityFor(old), old.identity);
assert.equal(kitFor(old, 'away'), old.identity.kits.away);
assert.equal(isCaptain(old, old.roster[0]), true);
assert.equal(isCaptain(old, 'k1'), false);

// Colori risolti: away bianca, alternate invertita, numero leggibile.
const colorsTeam = team();
assert.equal(resolvedKitColors(colorsTeam, 'home').jersey, '#00acc1');
assert.equal(resolvedKitColors(colorsTeam, 'away').jersey, '#ffffff');
assert.equal(resolvedKitColors(colorsTeam, 'away').trim, '#00acc1');
assert.equal(resolvedKitColors(colorsTeam, 'alternate').jersey, '#ff7043');
colorsTeam.identity.kits.alternate.colorSwap = true;
assert.equal(resolvedKitColors(colorsTeam, 'alternate').jersey, '#00acc1', 'inversione alternativa');
for (const type of KIT_TYPES) {
  const colors = resolvedKitColors(colorsTeam, type);
  assert.ok(colors.number && colors.helmet && colors.facemask && colors.pants);
}

// matchKits: casa/ospite, neutro per seed, forzata, anti-confusione.
const home = team({ id: 'home', color: '#b71c1c', accent: '#ffd740' });
const away = team({ id: 'away', color: '#0d47a1', accent: '#ffffff' });
let kits = matchKits(home, away);
assert.equal(kits.home.type, 'home');
assert.equal(kits.away.type, 'away');
assert.equal(kits.home.kit, home.identity.kits.home);
kits = matchKits(home, away, { neutral: true, homeSeed: 4, awaySeed: 1 });
assert.equal(kits.away.type, 'home', 'neutro: seed migliore veste casa');
assert.equal(kits.home.type, 'away');
kits = matchKits(home, away, { forceAlternateTeamId: 'away' });
assert.equal(kits.away.type, 'alternate', 'alternativa forzata');
const whiteHome = team({ id: 'wh', color: '#f5f5f5', accent: '#111111' });
const whiteAway = team({ id: 'wa', color: '#123456', accent: '#e53935' });
kits = matchKits(whiteHome, whiteAway);
assert.notEqual(kits.away.type, 'away', 'maglie bianche simili: ospite cambia');
assert.notEqual(kits.away.colors.jersey, kits.home.colors.jersey);

// Monogramma/wordmark, best jersey, multiplier, numeri ritirati.
assert.equal(monogramFor(team()), 'PW');
assert.equal(monogramFor({ name: 'Sharks' }), 'SH');
assert.equal(wordmarkFor(team()), 'Porto Azzurro Waves');
const best = bestSellingJersey(team({
  wins: 12, losses: 5,
  roster: [player('ol1', 'OL', 91, { number: 70 }), player('qb9', 'QB', 90, { number: 9 })],
}));
assert.equal(best.player.id, 'qb9', 'ruolo popolare pesa sulle vendite');
assert.equal(best.number, 9);
assert.ok(best.score > 90);
assert.equal(bestSellingJersey(team({ roster: [] })), null);
const launch = team();
ensureTeamIdentity(launch);
assert.equal(alternateLaunchMultiplier(launch, 2026), 1);
launch.identity.alternateLaunch.season = 2026;
assert.equal(alternateLaunchMultiplier(launch, 2026), 1.18);
assert.equal(alternateLaunchMultiplier(launch, 2027), 1.12);
assert.equal(alternateLaunchMultiplier(launch, 2028), 1.06);
assert.equal(alternateLaunchMultiplier(launch, 2029), 1);
const legend = player('leg', 'WR', 88, { number: 88, name: 'Leggenda Vera', age: 34 });
const entry = retireNumber(launch, legend, 2026);
assert.deepEqual(entry, {
  number: 88, playerId: 'leg', playerName: 'Leggenda Vera', season: 2026,
});
assert.equal(isNumberRetired(launch, 88), true);
assert.equal(retireNumber(launch, legend, 2027), null, 'mai duplicati');
assert.equal(launch.identity.retiredNumbers.length, 1);

// SVG: tutti i modelli, niente patch squadra, casco, escape testo.
const svgTeam = team();
ensureTeamIdentity(svgTeam);
svgTeam.identity.championPatchSeason = 2025;
for (const model of KIT_MODELS) {
  svgTeam.identity.kits.home.model = model;
  const svg = kitSvg(svgTeam, 'home', { number: 10, name: 'Rossi', view: 'back', captain: true });
  assert.match(svg, new RegExp(`data-kit-model="${model}"`));
  assert.ok(!/kit-team-patch|kit-patch|kit-jock-tag|kit-sleeve-monogram/.test(svg),
    'niente patch squadra su maglia, come NFL');
  assert.match(svg, /ROSSI/);
}
const escaped = kitSvg(svgTeam, 'home', {
  number: 7, name: '<script>alert(1)</script>', view: 'back',
});
assert.ok(!escaped.includes('<script>'), 'nome escapato in SVG');
assert.match(escaped, /&lt;SCRIPT&gt;/);
svgTeam.identity.kits.home.helmetStripe = 'double';
svgTeam.identity.kits.home.helmetLogo = true;
assert.match(helmetSvg(svgTeam, 'home'), /data-helmet-stripe="double"/);
assert.match(helmetSvg(svgTeam, 'home'), />PW</);
svgTeam.identity.kits.home.helmetLogo = false;
assert.ok(!helmetSvg(svgTeam, 'home').includes('>PW<'), 'logo casco off');
for (const collar of KIT_COLLARS) {
  svgTeam.identity.kits.home.collar = collar;
  assert.ok(kitSvg(svgTeam, 'home').includes(`kit-collar-${collar}`), `colletto ${collar}`);
}
for (const sleeves of KIT_SLEEVES) {
  svgTeam.identity.kits.home.sleeves = sleeves;
  assert.ok(kitSvg(svgTeam, 'home').includes(`data-kit-sleeves="${sleeves}"`), `maniche ${sleeves}`);
}
for (const font of NUMBER_FONTS) {
  svgTeam.identity.kits.home.numberFont = font;
  assert.ok(kitSvg(svgTeam, 'home').includes(`data-kit-number-font="${font}"`), `font ${font}`);
}
for (const stripe of KIT_PANTS_STRIPES) {
  svgTeam.identity.kits.home.pantsStripe = stripe;
  const pants = pantsSvg(svgTeam, 'home');
  assert.ok(pants.includes(`data-pants-stripe="${stripe}"`), `striscia pantaloni ${stripe}`);
  if (stripe !== 'nessuna') assert.ok(pants.includes(`pants-side-stripe-${stripe}`));
}
for (const socks of KIT_SOCKS) {
  svgTeam.identity.kits.home.socks = socks;
  assert.ok(pantsSvg(svgTeam, 'home').includes(`data-kit-socks="${socks}"`), `calze ${socks}`);
}
for (const finish of HELMET_FINISHES) {
  svgTeam.identity.kits.home.helmetFinish = finish;
  assert.ok(helmetSvg(svgTeam, 'home').includes(`data-helmet-finish="${finish}"`), `finitura ${finish}`);
}
for (const style of FACEMASK_STYLES) {
  svgTeam.identity.kits.home.facemaskStyle = style;
  assert.ok(helmetSvg(svgTeam, 'home').includes(`data-facemask-style="${style}"`), `griglia ${style}`);
}
svgTeam.identity.kits.home.visor = true;
assert.ok(helmetSvg(svgTeam, 'home').includes('helmet-visor'), 'visiera casco');
assert.ok(playerAvatarSvg(svgTeam.roster[0], svgTeam).includes('avatar-visor'), 'visiera avatar');
const preview = kitPreviewHtml(svgTeam, 'alternate', { number: 10, name: 'Rossi' });
for (const caption of ['Casco', 'Fronte', 'Retro', 'Pantaloni']) {
  assert.match(preview, new RegExp(caption));
}
assert.match(monogramSvg(svgTeam), /identity-monogram-svg/);
for (const style of WORDMARK_STYLES) {
  assert.match(monogramSvg(svgTeam, { style }), new RegExp(`data-monogram-style="${style}"`));
}
// Grafica kit ufficiale: tessuto/mesh, cuciture, nome ad arco,
// nameplate retro, decal casco e palco anteprima.
svgTeam.identity.kits.home.sleeves = 'corta';
const richKit = kitSvg(svgTeam, 'home', { number: 20, captain: true });
for (const marker of [
  '-fabric', '-mesh', 'textPath', 'stroke-dasharray',
  'kit-shoulder-pads', 'kit-sleeve-cuffs', 'kit-fabric-folds', 'kit-wordmark', 'kit-captain-c',
]) {
  assert.ok(richKit.includes(marker), `kit ricco: ${marker}`);
}
const backKit = kitSvg(svgTeam, 'home', { number: 20, name: 'Santana', view: 'back' });
assert.ok(backKit.includes('kit-nameplate') && backKit.includes('SANTANA'),
  'nameplate retro come divise NFL');
assert.ok(!pantsSvg(svgTeam, 'home').includes('pants-thigh-crest'),
  'niente patch squadra sui pantaloni, come NFL');
// Sul petto solo l'ultima parola del nome, come le CPU: la squadra
// utente ha città vuota e nome intero in un campo solo, e la scritta
// completa usciva tagliata dal pannello.
const userKit = kitSvg(
  { id: 'user', isUser: true, city: '', name: 'Miami Dolphins', color: '#008e97', accent: '#f26a21', logo: '🐬' },
  'home', { number: 10 },
);
assert.match(userKit, /class="kit-team-name"[^>]*><textPath[^>]*>DOLPHINS<\/textPath>/,
  'maglia utente: solo ultima parola del nome sul petto');
assert.ok(!userKit.includes('MIAMI DOLPHINS'), 'nome intero non sulla maglia utente');
assert.match(richKit, /class="kit-team-name"[^>]*><textPath[^>]*>WAVES<\/textPath>/,
  'maglia CPU invariata: nome squadra sul petto');
svgTeam.identity.kits.home.helmetLogo = true;
assert.ok(helmetSvg(svgTeam, 'home').includes('helmet-painted-decal'),
  'decal casco dipinta sulla scocca, niente adesivo circolare');
assert.ok(helmetSvg(svgTeam, 'home').includes('helmet-facemask'),
  'griglia casco ancorata a fronte e mascella');
for (const marker of [
  'helmet-shell-profile', 'helmet-jaw-pad', 'helmet-chin-cup',
  'helmet-mask-clip', 'helmet-face-opening', 'helmet-side-seam',
  'helmet-crown-ridge', 'helmet-photo-profile',
  'helmet-facemask-tubular', 'helmet-brow-bar', 'helmet-front-bumper',
  'helmet-chin-straps', 'helmet-vents', 'helmet-rear-bumper',
  'viewBox="0 0 380 300"',
]) {
  assert.ok(helmetSvg(svgTeam, 'home').includes(marker),
    `casco profilo reale: ${marker}`);
}
assert.ok(helmetSvg(svgTeam, 'home').includes('helmet-brow-bar-single'),
  'barra sopracciglia singola alta come nella foto, occhi liberi sotto');
assert.ok(!helmetSvg(svgTeam, 'home').includes('Q40 128 40 141 Q40 154 56 154'),
  'niente anello/maniglia grigia in alto a sinistra della griglia');
svgTeam.identity.kits.home.pantsStripe = 'singola';
for (const marker of ['pants-thigh-pad', 'pants-pad-stitch', 'pants-side-stripe-singola', 'pants-sock', 'pants-cleats']) {
  assert.ok(pantsSvg(svgTeam, 'home').includes(marker), `pantaloni: ${marker}`);
}
assert.ok(preview.includes('identity-preview-wordmark'), 'palco anteprima con wordmark');
assert.ok(preview.includes('identity-kit-front'), 'fronte dominante anteprima');
assert.match(wordmarkHtml({ ...svgTeam, name: '<b>Waves</b>' }), /&lt;b&gt;Waves&lt;\/b&gt;/);

// Avatar: kit e C da capitano dal team, niente patch campione.
const avatarTeam = team();
ensureTeamIdentity(avatarTeam);
avatarTeam.identity.championPatchSeason = 2025;
const avatar = playerAvatarSvg(avatarTeam.roster[0], avatarTeam);
assert.match(avatar, /avatar-patch-captain/, 'capitano in avatar');
assert.ok(!avatar.includes('avatar-patch-champion'), 'niente patch campione in avatar');
assert.ok(!playerAvatarSvg(avatarTeam.roster[1], avatarTeam).includes('avatar-patch-captain'));

// Vecchio salvataggio senza identity: load/import la completa.
const stripped = JSON.parse(exportSave(career));
for (const item of stripped.teams) delete item.identity;
const imported = importSave(JSON.stringify(stripped));
assert.ok(imported.teams.every((item) => item.identity?.kits?.alternate?.model));

// Marker UI: tab Divise, controlli, nuova carriera, layout mobile.
const settings = read('src/ui/pages/settings.js');
for (const marker of [
  "label: 'Divise'", 'identity-kit-selector', 'Inverti colori alternativa',
  'Capitano (patch C)', 'Ritira numero', 'età 32+ o overall 85+',
  'nessun bonus in partita o al morale', 'ctx.save()',
]) assert.ok(settings.includes(marker), `settings: ${marker}`);
assert.ok(settings.indexOf("label: 'Squadra'") < settings.indexOf("label: 'Divise'"),
  'Divise accanto a Squadra');
const newCareer = read('src/ui/components/new-career-dialog.js');
assert.match(newCareer, /new-career-identity-preview/);
assert.match(newCareer, /monogramSvg\(previewTeam\)/);
assert.match(newCareer, /kitSvg\(previewTeam, 'home'/);
const gioco = read('gioco.html');
assert.ok(gioco.indexOf('identity.css') < gioco.indexOf('mobile.css'),
  'identity.css prima di mobile.css');
const css = read('assets/css/identity.css');
assert.match(css, /@media \(max-width: 859px\)/);
assert.match(css, /min-height: 44px/, 'touch target desktop/editor');
assert.match(css, /min-height: 48px/, 'touch target mobile');
assert.match(css, /\.identity-kit-preview \{[\s\S]*aspect-ratio: 4 \/ 3/,
  'palco presentazione kit desktop');
assert.match(css, /\.identity-kit-front \{[\s\S]*width: 48%/,
  'maglia fronte dominante su mobile');
assert.match(css, /identity-preview-wordmark/, 'wordmark sul palco anteprima');
assert.match(css, /\.identity-editor-grid, \.identity-brand-grid, \.identity-mascot-grid \{\s*grid-template-columns: minmax\(0, 1fr\)/,
  'controlli impilati su mobile');
assert.ok(!/(^|\n)\.card \{|(^|\n)body \{/.test(css), 'nessuna regola globale fuori identity');
const sw = read('service-worker.js');
assert.match(sw, /tank-bowl-v150/, 'cache v141');
assert.ok(!/kit-team-patch|pants-thigh-crest/.test(read('src/ui/components/team-kit.js')),
  'niente patch squadra nel rendering kit');
for (const asset of ['identity.css', 'team-identity.js', 'team-kit.js']) {
  assert.ok(sw.includes(asset), `precache ${asset}`);
}

// Numero ritirato: nuovo arrivato rinumerato, proprietario storico no.
const retiredTeam = team({ roster: [
  { id: 'legend', name: 'Leggenda Uno', role: 'QB', number: 12, overall: 90, age: 35 },
  { id: 'new-qb', name: 'Nuovo Due', role: 'QB', number: 12, overall: 80, age: 24 },
]});
retireNumber(retiredTeam, retiredTeam.roster[0], 2030);
ensureTeamIdentity(retiredTeam);
assert.equal(retiredTeam.roster[0].number, 12);
assert.notEqual(retiredTeam.roster[1].number, 12);
assert.ok(retiredTeam.roster[1].number >= 1 && retiredTeam.roster[1].number <= 19);

console.log('OK identità squadra: divise/caschi senza patch, monogramma, capitano, numeri ritirati, layout mobile');
