// Test fase 5 stadio: default, validazione angoli, atmosfera
// catino vs due tribune, stima/cantiere, naming, range effetti.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import {
  APPEARANCE_OPTIONS, BLIMP, DEFAULT_APPEARANCE, FACILITIES, NAMING_OFFERS, SECTORS,
  SECTOR_TYPES, SERVICES, advanceStadiumProjects, chooseNaming, defaultStadium,
  ensureStadium, ensureStadiums, estimateProject, normalizeAppearance,
  resetStadiumAppearance, sectorCapacity, setStadiumAppearance, setStadiumName,
  stadiumCapacity, stadiumEffects, startStadiumProject, validateStadium,
} from '../src/engine/stadium.js';
import {
  curvedCornerRoofPoints, deriveStadiumVisualModel, stadiumSectorGeometry,
} from '../src/engine/stadium-visual.js';

assert.equal(SECTORS.length, 8);
assert.equal(SECTORS.filter((s) => s.kind === 'corner').length, 4);
// Angoli: abbreviazione in pianta, nome completo per accessibilità.
assert.deepEqual(
  SECTORS.filter((s) => s.kind === 'corner').map((s) => [s.shortLabel, s.label]),
  [['NE', 'Nord-Est'], ['NO', 'Nord-Ovest'], ['SE', 'Sud-Est'], ['SO', 'Sud-Ovest']],
);
assert.deepEqual(SECTOR_TYPES.map((t) => t.id), ['none', 'open', 'covered', 'double', 'triple']);
assert.deepEqual(SERVICES.map((s) => s.id), ['bar', 'restaurant', 'shop', 'vip']);
assert.equal(FACILITIES.length, 5);
assert.equal(NAMING_OFFERS.length, 4);
assert.equal(sectorCapacity('nord', 'open'), 9500);
assert.equal(sectorCapacity('nord-est', 'double'), 7500);
assert.equal(sectorCapacity('inesistente', 'open'), 0);

// Default ridotto: prima parte dei 4 lati scoperta (38.000 posti),
// nessun servizio e strutture livello 1, uguale per tutti.
const user = { id: 'user', isUser: true, city: '', name: 'Tank Bowl FC' };
const userStadium = defaultStadium(user, 'test-1');
const defaultCapacity = stadiumCapacity(userStadium);
assert.equal(defaultCapacity, 38000, `capienza default ${defaultCapacity}`);
assert.deepEqual(
  Object.fromEntries(Object.entries(userStadium.sectors).map(([id, sector]) => [id, sector.type])),
  {
    nord: 'open', sud: 'open', est: 'open', ovest: 'open',
    'nord-est': 'none', 'nord-ovest': 'none', 'sud-est': 'none', 'sud-ovest': 'none',
  },
);
assert.ok(Object.values(userStadium.sectors).every((sector) => sector.services.length === 0),
  'nessun servizio allo stadio iniziale');
assert.ok(Object.values(userStadium.facilities).every((level) => level === 1));
assert.equal(userStadium.project, null);
assert.equal(userStadium.naming.offerId, null);

// CPU: stessa dotazione iniziale dell'utente, nessuna asimmetria.
const cpuA = { id: 'cpu-3', isUser: false, city: 'Città Alta', name: 'Rockets' };
const cpuB = { id: 'cpu-3', isUser: false, city: 'Città Alta', name: 'Rockets' };
assert.deepEqual(defaultStadium(cpuA, 'seed-x'), defaultStadium(cpuB, 'seed-x'),
  'stesso seed e id = stesso stadio CPU');
assert.deepEqual(defaultStadium(cpuA, 'seed-x').sectors, userStadium.sectors);
assert.deepEqual(defaultStadium(cpuA, 'seed-x').facilities, userStadium.facilities);
assert.equal(stadiumCapacity(defaultStadium(cpuA, 'seed-x')), defaultCapacity);

// ensure su salvataggio vecchio senza stadio + normalizzazione.
const state = {
  seed: 'test-1',
  teams: [
    { id: 'user', isUser: true, name: 'Tank Bowl FC' },
    { id: 'cpu-1', isUser: false, city: 'Porto Azzurro', name: 'Waves',
      stadium: { name: 'Vecchio Nome', sectors: { nord: { type: 'covered', services: ['bar', 'bogus'] } } } },
  ],
};
ensureStadiums(state);
assert.equal(stadiumCapacity(state.teams[0].stadium), defaultCapacity);
assert.equal(state.teams[1].stadium.sectors.nord.type, 'covered');
assert.deepEqual(state.teams[1].stadium.sectors.nord.services, ['bar']);
assert.equal(state.teams[1].stadium.customName, 'Vecchio Nome');
assert.equal(ensureStadium(state, state.teams[0]).name, state.teams[0].stadium.name);

// Validazione: angolo senza lati adiacenti, stadio vuoto.
const empty = Object.fromEntries(SECTORS.map((s) => [s.id, { type: 'none', services: [] }]));
assert.equal(validateStadium(empty).ok, false);
const orphanCorner = structuredClone(empty);
orphanCorner.nord = { type: 'open', services: [] };
orphanCorner['nord-est'] = { type: 'open', services: [] };
const orphanResult = validateStadium(orphanCorner);
assert.equal(orphanResult.ok, false);
assert.match(orphanResult.errors.join(' '), /Nord-Est/);
orphanCorner.est = { type: 'open', services: [] };
assert.equal(validateStadium(orphanCorner).ok, true);

// Atmosfera: catino chiuso (tutto doppio anello) > due tribune
// altissime; partenza ridotta con effetti economici contenuti.
function stadiumWith(types, facilities = 2) {
  const stadium = defaultStadium(user, 'test-1');
  for (const sector of SECTORS) {
    stadium.sectors[sector.id] = { type: types(sector), services: ['bar', 'shop'] };
  }
  for (const facility of FACILITIES) stadium.facilities[facility.id] = facilities;
  return stadium;
}
const bowlTeam = { ...user, stadium: stadiumWith(() => 'double', 4) };
const twoStandsTeam = {
  ...user,
  stadium: stadiumWith((s) => (s.id === 'est' || s.id === 'ovest' ? 'double' : 'none')),
};
const bowl = stadiumEffects(state, bowlTeam);
const twoStands = stadiumEffects(state, twoStandsTeam);
assert.equal(bowl.closedBowl, true);
assert.equal(bowl.roof, true);
assert.equal(twoStands.closedBowl, false);
assert.ok(bowl.atmosphere > twoStands.atmosphere + 25,
  `catino ${bowl.atmosphere} vs due tribune ${twoStands.atmosphere}`);
assert.ok(bowl.homeAdvantage > twoStands.homeAdvantage);
const base = stadiumEffects(state, state.teams[0]);
assert.equal(base.capacity, 38000);
assert.equal(base.atmosphere, 33);
assert.equal(base.homeAdvantage, 1.38);
assert.equal(base.demandFactor, 0.94);
assert.equal(base.servicesCount, 0);
assert.equal(base.trainingLevel, 1);
assert.equal(base.medicalLevel, 1);
assert.equal(base.weeklyMaintenance, 0.29);

// Range effetti su configurazioni estreme.
for (const effects of [bowl, twoStands, base]) {
  assert.ok(effects.atmosphere >= 0 && effects.atmosphere <= 100);
  assert.ok(effects.homeAdvantage >= 0.9 && effects.homeAdvantage <= 3.0);
  assert.ok(effects.demandFactor >= 0.85 && effects.demandFactor <= 1.2);
  assert.ok(effects.foodMultiplier > 0 && effects.merchMultiplier > 0);
  assert.ok(effects.weeklyMaintenance > 0);
  assert.equal(effects.constructionWeekly, 0);
  assert.equal(effects.namingWeekly, 0);
}
assert.ok(bowl.demandFactor > twoStands.demandFactor);
assert.ok(bowl.weeklyMaintenance > base.weeklyMaintenance);

// Stima: upgrade costa, settimane 1–18, demolizione rimborso piccolo.
const team = state.teams[0];
const draftSectors = structuredClone(team.stadium.sectors);
draftSectors.nord = { type: 'double', services: ['bar', 'restaurant', 'shop'] };
draftSectors.sud = { type: 'covered', services: ['bar'] };
const draftFacilities = { ...team.stadium.facilities, comfort: 4, screen: 3 };
const estimate = estimateProject(team.stadium, draftSectors, draftFacilities);
assert.equal(estimate.valid, true);
assert.ok(estimate.cost > 0 && estimate.weeks >= 1 && estimate.weeks <= 18);
assert.ok(Math.abs(estimate.weeklyCost * estimate.weeks - estimate.cost) < 0.1);
assert.ok(estimate.capacityDelta > 0);
const noChange = estimateProject(team.stadium, team.stadium.sectors, team.stadium.facilities);
assert.equal(noChange.changed, false);
assert.equal(noChange.cost, 0);
const demolish = structuredClone(team.stadium.sectors);
demolish.sud = { type: 'none', services: [] };
const demolishEstimate = estimateProject(team.stadium, demolish, team.stadium.facilities);
assert.ok(demolishEstimate.cost < 0 && demolishEstimate.cost > -3,
  `rimborso demolizione limitato: ${demolishEstimate.cost}`);

// Cantiere: avvio, un solo cantiere, capienza −15%, completamento.
const started = startStadiumProject(state, team, { sectors: draftSectors, facilities: draftFacilities });
assert.equal(started.ok, true);
assert.equal(team.stadium.project.weeksLeft, estimate.weeks);
assert.equal(startStadiumProject(state, team, { sectors: draftSectors }).ok, false,
  'secondo cantiere rifiutato');
const during = stadiumEffects(state, team);
assert.equal(during.capacity, Math.round(during.rawCapacity * 0.85));
assert.equal(during.constructionWeekly, team.stadium.project.weeklyCost);
let completed = [];
for (let week = 0; week < estimate.weeks; week++) {
  completed = advanceStadiumProjects(state);
}
assert.deepEqual(completed.map((item) => item.teamId), ['user']);
assert.equal(team.stadium.project, null);
assert.equal(team.stadium.sectors.nord.type, 'double');
assert.equal(team.stadium.facilities.comfort, 4);
assert.deepEqual(advanceStadiumProjects(state), [], 'nessun cantiere = nessun completamento');

// Costo <= 0: applicato subito, gratis, senza cantiere.
const shrink = structuredClone(team.stadium.sectors);
shrink.sud = { type: 'none', services: [] };
const applied = startStadiumProject(state, team, { sectors: shrink, facilities: team.stadium.facilities });
assert.equal(applied.ok, true);
assert.equal(applied.applied, true);
assert.equal(team.stadium.project, null);
assert.equal(team.stadium.sectors.sud.type, 'none');
// Bozza invalida rifiutata con errore in chiaro.
const invalid = structuredClone(team.stadium.sectors);
invalid.est = { type: 'none', services: [] };
invalid['nord-est'] = { type: 'double', services: [] };
const refused = startStadiumProject(state, team, { sectors: invalid });
assert.equal(refused.ok, false);
assert.match(refused.error, /Nord-Est/);

// Nome personale e naming sponsor.
assert.equal(setStadiumName(state, team, '  Arena   del Porto '), true);
assert.equal(team.stadium.name, 'Arena del Porto');
assert.equal(setStadiumName(state, team, '   '), false);
assert.equal(chooseNaming(state, team, 'kite'), true);
assert.equal(team.stadium.name, 'Kite Airways Stadium');
assert.ok(stadiumEffects(state, team).namingWeekly > 0);
assert.equal(setStadiumName(state, team, 'Arena Nuova'), true);
assert.equal(team.stadium.name, 'Kite Airways Stadium', 'sponsor attivo: nome mostrato resta suo');
assert.equal(chooseNaming(state, team, null), true);
assert.equal(team.stadium.name, 'Arena Nuova', 'tolto lo sponsor torna il nome personale');
assert.equal(chooseNaming(state, team, 'inesistente'), false);

// UI/CSS: tab, pianta interattiva accessibile, preset, bozza.
const page = readFileSync(new URL('../src/ui/pages/stadium.js', import.meta.url), 'utf8');
assert.match(page, /export function renderStadium/);
for (const label of ['Panoramica', 'Editor', 'Servizi', 'Aspetto', 'Nome', 'Anteprima 3D', 'Ripristina aspetto',
  'Conferma lavori', 'Annulla modifiche', 'Catino chiuso', 'Due tribune altissime']) {
  assert.ok(page.includes(label), `UI contiene ${label}`);
}
for (const label of ['Come funziona lo sponsor dello stadio',
  'Esempio pratico su 4 stagioni: stesso marchio, variante Standard da 10,0 M€/anno',
  'Sicura · flessibilità', 'Standard · scelta equilibrata',
  'Aggressiva · scommessa playoff', '9,775 M€ senza playoff',
  '10,225 M€ con playoff', 'Penale di uscita',
  'Formula: importo annuo × stagioni rimaste × percentuale della variante',
  'La stagione corrente conta sempre per intero',
  'Clausola playoff · solo Aggressiva',
  'Le prime 17 rate valgono l’85%',
  'le ultime 6 rate tornano al 100%',
  'La certezza matematica anticipata non basta',
  'Incasso reale:', 'dopo 2 stagioni']) {
  assert.ok(page.includes(label), `guida sponsor contiene ${label}`);
}
const namingCss = readFileSync(new URL('../assets/css/stadium.css', import.meta.url), 'utf8');
assert.match(namingCss, /\.stadium-naming-variants/);
assert.match(namingCss, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
assert.match(page, /role', 'button'/);
assert.match(page, /aria-label/);
// In pianta si vede l'abbreviazione, aria-label/modale nome completo.
assert.match(page, /sector\.shortLabel \?\? sector\.label/);
assert.match(page, /`Settore \$\{sector\.label\}/);
assert.match(page, /`Settore \$\{sector\.label\}`/);
const css = readFileSync(new URL('../assets/css/stadium.css', import.meta.url), 'utf8');
assert.match(css, /minmax\(min\(100%, 260px\), 1fr\)/);
assert.match(css, /min-height: 48px/);

console.log(
  `stadium-test PASS · default ${defaultCapacity} posti, atmosfera catino ${bowl.atmosphere} ` +
  `vs due tribune ${twoStands.atmosphere}, vantaggio casa default ${base.homeAdvantage}`,
);


// Aspetto 3D: default, normalizzazione, vecchi salvataggi, zero effetti.
assert.deepEqual(userStadium.appearance, DEFAULT_APPEARANCE);
assert.deepEqual(normalizeAppearance({ style: 'bogus', scene: 'night', banners: false }),
  { ...DEFAULT_APPEARANCE, scene: 'night', banners: false });
assert.deepEqual(Object.keys(APPEARANCE_OPTIONS),
  ['style', 'seatPattern', 'roofShape', 'roofColor', 'fieldPattern', 'endZones', 'scene']);
const appearanceTeam = { ...user, color: '#0e7c86', accent: '#ffc21c', logo: '🦈',
  stadium: stadiumWith(() => 'covered', 3) };
delete appearanceTeam.stadium.appearance;
ensureStadium(state, appearanceTeam);
assert.deepEqual(appearanceTeam.stadium.appearance, DEFAULT_APPEARANCE,
  'vecchio salvataggio senza aspetto riceve i default');
const effectsBefore = stadiumEffects(state, appearanceTeam);
const estimateBefore = estimateProject(appearanceTeam.stadium,
  appearanceTeam.stadium.sectors, appearanceTeam.stadium.facilities);
setStadiumAppearance(state, appearanceTeam, {
  style: 'futuristic', seatPattern: 'checker', roofShape: 'curved', roofColor: 'dark',
  fieldPattern: 'horizontal', endZones: 'inverse', scene: 'night',
  midfieldLogo: false, banners: false,
});
assert.equal(appearanceTeam.stadium.appearance.style, 'futuristic');
assert.equal(appearanceTeam.stadium.appearance.roofShape, 'curved');
assert.deepEqual(stadiumEffects(state, appearanceTeam), effectsBefore,
  'aspetto senza effetti su atmosfera/incassi/manutenzione');
assert.deepEqual(estimateProject(appearanceTeam.stadium,
  appearanceTeam.stadium.sectors, appearanceTeam.stadium.facilities), estimateBefore,
  'aspetto fuori da stime e cantieri');
assert.equal(appearanceTeam.stadium.project, null, 'aspetto immediato, niente cantiere');
resetStadiumAppearance(state, appearanceTeam);
assert.deepEqual(appearanceTeam.stadium.appearance, DEFAULT_APPEARANCE);

// Modello visivo: configurazione mista fedele, bozza e cantiere evidenziati.
const mixed = stadiumWith((sector) => ({
  nord: 'double', sud: 'covered', est: 'open', ovest: 'double',
  'nord-est': 'covered', 'nord-ovest': 'double', 'sud-est': 'covered', 'sud-ovest': 'none',
}[sector.id]), 4);
mixed.sectors.nord.services = ['bar', 'restaurant', 'shop'];
const mixedModel = deriveStadiumVisualModel({ team: appearanceTeam, stadium: mixed });
assert.deepEqual(mixedModel.sectors.map((sector) => sector.type),
  ['double', 'covered', 'open', 'double', 'covered', 'double', 'covered', 'none']);
assert.deepEqual(mixedModel.sectors[0].services, ['bar', 'restaurant', 'shop']);
assert.equal(mixedModel.facilities.screen, 4);
assert.match(mixedModel.description, /Nord doppio anello/);
assert.match(mixedModel.description, /Sud-Ovest nessuna tribuna/);
const draftSectorsVisual = structuredClone(mixed.sectors);
draftSectorsVisual.est = { type: 'double', services: ['shop'] };
const draftModel = deriveStadiumVisualModel({
  team: appearanceTeam, stadium: mixed, sectors: draftSectorsVisual, draft: true,
});
assert.equal(draftModel.sectors.find((sector) => sector.id === 'est').changed, true);
assert.equal(draftModel.sectors.find((sector) => sector.id === 'nord').changed, false);
const projectModel = deriveStadiumVisualModel({
  team: appearanceTeam, stadium: mixed,
  project: { label: 'Ampliamento', weeksLeft: 3, totalWeeks: 6,
    pending: { sectors: draftSectorsVisual, facilities: mixed.facilities } },
});
assert.equal(projectModel.sectors.find((sector) => sector.id === 'est').changed, true);
assert.match(projectModel.description, /cantiere in corso/);

// Renderer: Three.js vendor locale lazy, niente CDN, fallback pianta.
const renderer = readFileSync(new URL('../src/ui/components/stadium-3d.js', import.meta.url), 'utf8');
assert.match(renderer, /import\('\.\.\/\.\.\/\.\.\/assets\/vendor\/three\.module\.min\.js'\)/);
assert.doesNotMatch(renderer, /https?:\/\//, 'niente CDN a runtime');
assert.match(renderer, /IntersectionObserver/, 'carica solo quando la vista è visibile');
assert.match(renderer, /preserveDrawingBuffer: true/);
assert.match(renderer, /showFallback/);
// Grafica 3D: tribune orientate col lato basso verso il campo,
// gradoni con pubblico, pali, LED ribbon, cielo e skyline.
assert.match(renderer, /stadiumSectorGeometry\(model\.sectors\)/,
  'tribune trapezoidali sul catino ottagonale, lato basso verso il campo');
assert.match(renderer, /polygonPrism\(strip/, 'gradoni trapezoidali senza sovrapposizioni');
for (const marker of ['addGoalpost', 'ledRibbon', 'seatMaterialFor', 'roofTexture',
  'skyTexture', 'skylineMaterial', 'yardNumbers', 'lampMaterial']) {
  assert.ok(renderer.includes(marker), `dettaglio grafico 3D presente: ${marker}`);
}
assert.match(page, /createStadium3dView/);
assert.match(page, /label: 'Aspetto'/);
for (const vendor of ['three.module.min.js', 'three.core.min.js']) {
  const path = new URL(`../assets/vendor/${vendor}`, import.meta.url);
  assert.ok(statSync(path).size > 100000, `${vendor} presente nel repo`);
  assert.match(readFileSync(path, 'utf8').slice(0, 200), /SPDX-License-Identifier: MIT/);
}
const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
assert.match(sw, /tank-bowl-v\d+/);
assert.ok(sw.includes("'./src/ui/components/stadium-3d.js'"));
assert.ok(sw.includes("'./src/engine/stadium-visual.js'"));
assert.ok(sw.includes("'./assets/vendor/three.module.min.js'"), 'vendor in precache: stadio 3D offline');
assert.ok(sw.includes("'./assets/vendor/three.core.min.js'"), 'core in precache');
// Geometria catino: ogni combinazione locale d'angolo (lato,
// angolo, lato: 5×5×5) e i confini tra settori consecutivi.
// I settori costruiti condividono il vertice interno e il raggio
// di confine; l'angolo vuoto è una piazza squadrata fuori dal
// campo, mai un rettangolo diagonale sopra i lati.
{
  const height = { none: 0, open: 11, covered: 17, double: 27, triple: 37 };
  const depth = { none: 0, open: 15, covered: 17, double: 21, triple: 25 };
  const order = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest'];
  const modelsFor = (types) => SECTORS.map((sector) => ({
    id: sector.id, kind: sector.kind, type: types[sector.id],
    height: height[types[sector.id]], depth: depth[types[sector.id]],
  }));
  const area = (points) => Math.abs(points.reduce((sum, [x, z], i) => {
    const [nx, nz] = points[(i + 1) % points.length];
    return sum + x * nz - nx * z;
  }, 0) / 2);
  const typeIds = SECTOR_TYPES.map((type) => type.id);
  for (const nord of typeIds) for (const corner of typeIds) for (const est of typeIds) {
    const types = Object.fromEntries(SECTORS.map((sector) => [sector.id, 'open']));
    types.nord = nord; types['nord-est'] = corner; types.est = est;
    const geo = stadiumSectorGeometry(modelsFor(types));
    for (const id of order) {
      const item = geo.get(id);
      assert.ok(item.footprint.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z)),
        `${id} footprint finito ${nord}/${corner}/${est}`);
      assert.ok(area(item.footprint) > 100, `${id} area positiva ${nord}/${corner}/${est}`);
      if (types[id] === 'none' && id.includes('-')) {
        assert.ok(item.plaza && area(item.plaza) >= 225,
          `angolo vuoto ${id} = piazza finita`);
      }
    }
    // Vertice interno condiviso tra settori consecutivi costruiti
    // o con angolo costruito: niente fessure sul bordo campo.
    for (let i = 0; i < order.length; i++) {
      const a = geo.get(order[i]);
      const b = geo.get(order[(i + 1) % order.length]);
      const cornerBuilt = types[order[i]].includes('-') || types[order[(i + 1) % order.length]].includes('-');
      void cornerBuilt;
      const shared = Math.hypot(a.innerB[0] - b.innerA[0], a.innerB[1] - b.innerA[1]);
      assert.ok(shared < 0.001 || types[order[i]] === 'none' || types[order[(i + 1) % order.length]] === 'none',
        `confine interno ${order[i]}->${order[(i + 1) % order.length]} chiuso (${shared})`);
      // Punti esterni sullo stesso raggio dal vertice interno:
      // profondità diverse = gradino, mai sovrapposizione.
      const cross = (a.outerB[0] - a.innerB[0]) * (b.outerA[1] - b.innerA[1])
        - (a.outerB[1] - a.innerB[1]) * (b.outerA[0] - b.innerA[0]);
      assert.ok(Math.abs(cross) < 0.01,
        `raggio di confine condiviso ${order[i]}->${order[(i + 1) % order.length]}`);
    }
  }
  // Foto Riccardo: Nord coperta, altri lati scoperti, angoli
  // vuoti. I lati arrivano allo spigolo, fuori c'è la piazza.
  const photoTypes = {
    nord: 'covered', sud: 'open', est: 'open', ovest: 'open',
    'nord-est': 'none', 'nord-ovest': 'none', 'sud-est': 'none', 'sud-ovest': 'none',
  };
  const photoGeo = stadiumSectorGeometry(modelsFor(photoTypes));
  assert.deepEqual(photoGeo.get('nord').innerA, [-56, -32]);
  assert.deepEqual(photoGeo.get('nord').innerB, [56, -32]);
  assert.ok(photoGeo.get('nord-est').plaza, 'angolo foto = piazza');
  assert.equal(area(photoGeo.get('nord-est').plaza), 15 * 17);
  console.log('stadium geometry combinations PASS');
}
// Copertura curva d'angolo (segnalazione Riccardo 2026-12-29, tutto
// secondo anello): la lastra curva parte e arriva sugli stessi
// vertici dei tetti laterali a ogni profondità, con tangenti
// allineate ai bordi vicini e spigolo esterno pieno — mai il
// ventaglio corto e staccato di prima.
{
  const depth = { covered: 17, double: 21, triple: 25 };
  const order = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest'];
  const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001;
  for (const type of ['covered', 'double', 'triple']) {
    const models = SECTORS.map((sector) => ({
      id: sector.id, kind: sector.kind, type, height: 27, depth: depth[type],
    }));
    const geo = stadiumSectorGeometry(models);
    for (const id of order.filter((item) => item.includes('-'))) {
      const item = geo.get(id);
      const points = curvedCornerRoofPoints(item);
      assert.ok(close(points.inner[0], item.pointAt(0, 0.16)), `${id} ${type} interno A sul vertice laterale`);
      assert.ok(close(points.inner.at(-1), item.pointAt(1, 0.16)), `${id} ${type} interno B sul vertice laterale`);
      assert.ok(close(points.outer[0], item.pointAt(0, 1.03)), `${id} ${type} esterno A sul vertice laterale`);
      assert.ok(close(points.outer.at(-1), item.pointAt(1, 1.03)), `${id} ${type} esterno B sul vertice laterale`);
      // Tangenti: il primo tratto segue il bordo del lato vicino
      // (orizzontale o verticale), non taglia in diagonale.
      const first = [points.outer[1][0] - points.outer[0][0], points.outer[1][1] - points.outer[0][1]];
      const last = [points.outer.at(-1)[0] - points.outer.at(-2)[0],
        points.outer.at(-1)[1] - points.outer.at(-2)[1]];
      assert.ok(Math.min(Math.abs(first[0]), Math.abs(first[1])) < Math.max(Math.abs(first[0]), Math.abs(first[1])) * 0.15,
        `${id} ${type} tangente iniziale allineata`);
      assert.ok(Math.min(Math.abs(last[0]), Math.abs(last[1])) < Math.max(Math.abs(last[0]), Math.abs(last[1])) * 0.15,
        `${id} ${type} tangente finale allineata`);
      // Spigolo pieno: il centro della curva esterna sporge oltre la
      // corda tra i vertici, verso l'esterno diagonale.
      const mid = points.outer[Math.floor(points.outer.length / 2)];
      const chordMid = item.pointAt(0.5, 1.03);
      const outwardDot = (mid[0] - chordMid[0]) * item.outward[0]
        + (mid[1] - chordMid[1]) * item.outward[1];
      assert.ok(outwardDot > depth[type] * 0.08,
        `${id} ${type} spigolo esterno arrotondato pieno (${outwardDot.toFixed(2)})`);
    }
  }
  console.log('stadium curved corner roof PASS');
}
console.log('stadium-3d appearance/visual PASS');

// Terzo anello, box VIP e forma del tetto (2026-12-21).
assert.equal(SECTOR_TYPES.find((t) => t.id === 'triple').label, 'Triplo anello');
assert.equal(SERVICES.find((s) => s.id === 'vip').label, 'Box VIP');
assert.equal(sectorCapacity('nord', 'triple'), 21500);
assert.equal(sectorCapacity('nord-est', 'triple'), 9500);
const tripleTeam = { ...user, stadium: stadiumWith(() => 'triple', 2) };
assert.equal(stadiumCapacity(tripleTeam.stadium), 124000, 'tutto triplo = 124.000 posti');
const tripleEffects = stadiumEffects(state, tripleTeam);
const doubleEffects = stadiumEffects(state, { ...user, stadium: stadiumWith(() => 'double', 2) });
assert.equal(tripleEffects.roof, true);
assert.ok(tripleEffects.atmosphere > doubleEffects.atmosphere,
  `atmosfera triplo ${tripleEffects.atmosphere} > doppio ${doubleEffects.atmosphere}`);
assert.ok(tripleEffects.weeklyMaintenance > doubleEffects.weeklyMaintenance);
// Tetto anche misto doppio/triplo; un settore coperto lo rompe.
const mixedRoof = stadiumWith((sector) => (sector.kind === 'side' ? 'triple' : 'double'), 2);
assert.equal(stadiumEffects(state, { ...user, stadium: mixedRoof }).roof, true,
  'misto doppio/triplo = catino con tetto');
mixedRoof.sectors.nord.type = 'covered';
assert.equal(stadiumEffects(state, { ...user, stadium: mixedRoof }).roof, false);
// Costi terzo anello: lato doppio->triplo 34 M€, angolo 14 M€.
const doubleStadium = stadiumWith(() => 'double', 2);
const tripleSideDraft = structuredClone(doubleStadium.sectors);
tripleSideDraft.nord = { type: 'triple', services: ['bar', 'shop'] };
assert.equal(estimateProject(doubleStadium, tripleSideDraft,
  doubleStadium.facilities).cost, 34);
const tripleCornerDraft = structuredClone(doubleStadium.sectors);
tripleCornerDraft['nord-est'] = { type: 'triple', services: ['bar', 'shop'] };
assert.equal(estimateProject(doubleStadium, tripleCornerDraft,
  doubleStadium.facilities).cost, 14);

// Box VIP: solo doppio/triplo, costo 4,5 M€, downgrade lo perde.
const vipNormalizeTeam = { ...user, stadium: stadiumWith(() => 'covered', 2) };
vipNormalizeTeam.stadium.sectors.nord = { type: 'covered', services: ['bar', 'vip'] };
vipNormalizeTeam.stadium.sectors.sud = { type: 'double', services: ['vip'] };
vipNormalizeTeam.stadium.sectors.est = { type: 'triple', services: ['vip'] };
ensureStadium(state, vipNormalizeTeam);
assert.deepEqual(vipNormalizeTeam.stadium.sectors.nord.services, ['bar'],
  'VIP rimosso su settore coperto');
assert.deepEqual(vipNormalizeTeam.stadium.sectors.sud.services, ['vip']);
assert.deepEqual(vipNormalizeTeam.stadium.sectors.est.services, ['vip']);
const vipDraft = structuredClone(doubleStadium.sectors);
vipDraft.nord = { type: 'double', services: ['bar', 'shop', 'vip'] };
assert.equal(estimateProject(doubleStadium, vipDraft, doubleStadium.facilities).cost, 4.5,
  'box VIP costa 4,5 M€');
const vipStadium = stadiumWith(() => 'double', 2);
for (const sector of SECTORS) vipStadium.sectors[sector.id].services = ['vip'];
const noVipStadium = stadiumWith(() => 'double', 2);
for (const sector of SECTORS) noVipStadium.sectors[sector.id].services = [];
const vipEffects = stadiumEffects(state, { ...user, stadium: vipStadium });
const noVipEffects = stadiumEffects(state, { ...user, stadium: noVipStadium });
assert.equal(vipEffects.vipCount, 8);
assert.equal(vipEffects.servicesCount, 8);
assert.ok(vipEffects.atmosphere > noVipEffects.atmosphere, 'VIP alza atmosfera');
assert.ok(vipEffects.demandFactor > noVipEffects.demandFactor, 'VIP alza domanda');
assert.ok(vipEffects.foodMultiplier > noVipEffects.foodMultiplier, 'VIP alza catering');
assert.ok(vipEffects.weeklyMaintenance > noVipEffects.weeklyMaintenance, 'VIP costa manutenzione');
const downgradeDraft = structuredClone(vipStadium.sectors);
downgradeDraft.nord = { type: 'covered', services: ['vip'] };
const downgradeTeam = { ...user, stadium: structuredClone(vipStadium) };
const downgrade = startStadiumProject(state, downgradeTeam,
  { sectors: downgradeDraft, facilities: vipStadium.facilities });
assert.equal(downgrade.ok, true);
assert.deepEqual(downgradeTeam.stadium.sectors.nord.services, [],
  'downgrade sotto il doppio anello perde il box VIP');

// Forma del tetto: default rettangolare, vecchi salvataggi, opzioni.
assert.equal(DEFAULT_APPEARANCE.roofShape, 'rectangular');
assert.deepEqual(APPEARANCE_OPTIONS.roofShape,
  [{ id: 'rectangular', label: 'Rettangolare' }, { id: 'curved', label: 'Curvo' }]);
assert.equal(normalizeAppearance({ roofShape: 'bogus' }).roofShape, 'rectangular');
assert.equal(normalizeAppearance({ roofShape: 'curved' }).roofShape, 'curved');
assert.equal(normalizeAppearance(undefined).roofShape, 'rectangular',
  'vecchio salvataggio senza roofShape = rettangolare');

// Modello visivo: triplo, tetto curvo, VIP filtrato fuori fascia.
const tripleModel = deriveStadiumVisualModel({
  team: appearanceTeam,
  stadium: { ...tripleTeam.stadium, appearance: { ...DEFAULT_APPEARANCE, roofShape: 'curved' } },
});
assert.equal(tripleModel.sectors[0].height, 37);
assert.equal(tripleModel.sectors[0].depth, 25);
assert.equal(tripleModel.roof, true);
assert.equal(tripleModel.roofShape, 'curved');
assert.match(tripleModel.description, /Nord triplo anello/);
assert.match(tripleModel.description, /tetto curvo/);
const vipVisualStadium = stadiumWith(() => 'double', 2);
vipVisualStadium.sectors.nord = { type: 'covered', services: ['vip'] };
vipVisualStadium.sectors.sud = { type: 'triple', services: ['vip'] };
const vipModel = deriveStadiumVisualModel({ team: appearanceTeam, stadium: vipVisualStadium });
assert.equal(vipModel.vipCount, 1, 'VIP visivo solo su doppio/triplo');
assert.deepEqual(vipModel.sectors[0].services, []);
assert.match(vipModel.description, /box VIP in 1 settore/);

// UI e renderer: controllo forma tetto, preset triplo, niente torus.
for (const label of ['Forma del tetto', 'Tutto triplo anello', 'Box VIP (4,5 M€)']) {
  assert.ok(page.includes(label), `UI contiene ${label}`);
}
assert.match(page, /input\.dataset\.service === 'vip'/, 'dialog disabilita VIP fuori fascia');
assert.match(renderer, /roofShape === 'curved'/);
assert.match(renderer, /function addRoofs\(\)/);
assert.match(renderer, /function roofCurvedCorner\(/, 'angolo curvo = lastra raccordata');
assert.doesNotMatch(renderer, /roofAnnulus/, 'vecchio ventaglio anulare rimosso');
assert.match(renderer, /spigolo esterno squadrato/, 'angolo rettangolare squadrato');
assert.match(renderer, /stadiumSectorGeometry/, 'renderer sul catino ottagonale condiviso');
assert.match(renderer, /seatMaterialFor/, 'motivo sedili per settore e gradone');
assert.doesNotMatch(renderer, /const placements =/, 'vecchi rettangoli diagonali sovrapposti rimossi');
assert.doesNotMatch(renderer.slice(renderer.indexOf('function addRoofs()'), renderer.indexOf('function addBlimp()')), /TorusGeometry/, 'vecchio anello torus del tetto rimosso');
for (const marker of ['hospitalityLevels', 'Box VIP', 'ledMaterial', 'beacon', 'vipGlass']) {
  assert.ok(renderer.includes(marker), `dettaglio 3D presente: ${marker}`);
}
assert.match(css, /\.stadium-swatch\.is-triple/);
console.log('stadium triple/vip/roof-shape PASS');


// Dirigibile sponsor: acquisto nel cantiere, sponsor dedicato,
// manutenzione, vecchi salvataggi senza extras e modello 3D.
assert.equal(BLIMP.cost, 14);
assert.equal(BLIMP.annualSponsor, 4.2);
assert.deepEqual(defaultStadium(user, 'blimp').extras, { blimp: false });
const oldSaveTeam = { ...user, stadium: stadiumWith(() => 'double', 2) };
delete oldSaveTeam.stadium.extras;
ensureStadium(state, oldSaveTeam);
assert.deepEqual(oldSaveTeam.stadium.extras, { blimp: false },
  'vecchio salvataggio senza extras = niente dirigibile');
const blimpBase = stadiumWith(() => 'double', 2);
const blimpEstimate = estimateProject(blimpBase, blimpBase.sectors,
  blimpBase.facilities, { blimp: true });
assert.equal(blimpEstimate.cost, BLIMP.cost, 'dirigibile costa 14 M€ nel cantiere');
assert.equal(blimpEstimate.changed, true);
assert.ok(blimpEstimate.weeks >= 1);
const blimpTeam = { ...user, finance: { cash: 50, seasonIncome: 0, ledger: [] },
  stadium: structuredClone(blimpBase) };
const blimpState = { seed: 'blimp', teams: [blimpTeam] };
const blimpStarted = startStadiumProject(blimpState, blimpTeam, {
  sectors: blimpBase.sectors, facilities: blimpBase.facilities, extras: { blimp: true },
});
assert.equal(blimpStarted.ok, true);
assert.equal(blimpTeam.stadium.extras.blimp, false, 'dirigibile arriva a fine cantiere');
for (let week = 0; week < blimpStarted.weeks; week++) advanceStadiumProjects(blimpState);
assert.equal(blimpTeam.stadium.extras.blimp, true);
const blimpEffects = stadiumEffects(blimpState, blimpTeam);
const noBlimpEffects = stadiumEffects(state,
  { ...user, stadium: structuredClone(blimpBase) });
assert.equal(blimpEffects.blimp, true);
assert.equal(blimpEffects.blimpAnnual, 4.2);
assert.ok(blimpEffects.blimpWeekly > 0, 'sponsor dirigibile paga ogni settimana');
assert.ok(blimpEffects.weeklyMaintenance > noBlimpEffects.weeklyMaintenance,
  'dirigibile costa manutenzione');
assert.ok(blimpEffects.atmosphere >= noBlimpEffects.atmosphere);
assert.ok(blimpEffects.demandFactor >= noBlimpEffects.demandFactor);
const blimpModel = deriveStadiumVisualModel({
  team: { ...appearanceTeam, finance: { sponsor: { name: 'Veltra' } } },
  stadium: blimpTeam.stadium,
});
assert.equal(blimpModel.blimp, true);
assert.equal(blimpModel.blimpLabel, 'Veltra');
assert.match(blimpModel.description, /dirigibile sponsor Veltra/);
const blimpDraftModel = deriveStadiumVisualModel({
  team: appearanceTeam, stadium: blimpBase, extras: { blimp: true }, draft: true,
});
assert.equal(blimpDraftModel.blimp, true, 'anteprima bozza mostra il dirigibile');
for (const label of ['Dirigibile sponsor', 'data-extra="blimp"', 'draft.extras']) {
  assert.ok(page.includes(label), `UI contiene ${label}`);
}
for (const marker of ['function addBlimp()', 'dirigibile-sponsor', 'model.blimpLabel',
  'verticalFin', 'gondola', 'propeller']) {
  assert.ok(renderer.includes(marker), `dirigibile 3D presente: ${marker}`);
}
assert.match(css, /\.stadium-blimp/);
// Dirigibile lontano dal maxischermo (angolo nord-ovest): nella
// vista iniziale si vedono entrambi, uno non copre l'altro.
assert.match(renderer, /blimp\.position\.set\(24, 61, -56\)/,
  'dirigibile sul lato opposto al maxischermo');
assert.doesNotMatch(renderer, /blimp\.position\.set\(-52, 59, -48\)/,
  'vecchia posizione davanti al maxischermo rimossa');
console.log('stadium blimp sponsor PASS');

// Bacheca identità: titoli/finali dalla history reale, numeri
// ritirati, monogramma/wordmark, colori kit e crowdKitMix.
{
  const identityTeam = {
    id: 'user', isUser: true, city: 'Porto Azzurro', name: 'Waves',
    color: '#0e7c86', accent: '#ffc21c', logo: '🌊', roster: [],
    identity: {
      retiredNumbers: [
        { number: 12, playerName: 'Mario Rossi', season: 2029 },
        { number: 7, playerName: 'Luca Bianchi', season: 2028 },
      ],
      alternateLaunch: { season: 2030 },
    },
  };
  const history = [
    { season: 2027, championId: 'user', final: {
      homeId: 'user', awayId: 'cpu-1', homeName: 'Porto Azzurro Waves',
      awayName: 'Rockets', score: [24, 17], winnerId: 'user',
    } },
    { season: 2028, championId: 'cpu-1', final: {
      homeId: 'cpu-1', awayId: 'user', homeName: 'Rockets',
      awayName: 'Porto Azzurro Waves', score: [20, 13], winnerId: 'cpu-1',
    } },
    { season: 2029, championId: 'cpu-2', final: {
      homeId: 'cpu-2', awayId: 'cpu-3', homeName: 'Altre', awayName: 'Squadre',
      score: [10, 7], winnerId: 'cpu-2',
    } },
  ];
  const model = deriveStadiumVisualModel({
    team: identityTeam,
    stadium: { ...stadiumWith(() => 'double', 2), extras: { blimp: true } },
    state: { season: 2030, history },
  });
  assert.equal(model.monogram, 'PW');
  assert.equal(model.wordmark, 'Porto Azzurro Waves');
  assert.deepEqual(model.titles.map((title) => title.season), [2027]);
  assert.equal(model.titles[0].opponentName, 'Rockets');
  assert.equal(model.titles[0].score, '24–17');
  assert.deepEqual(model.finals.map((final) => [final.season, final.won, final.score]),
    [[2027, true, '24–17'], [2028, false, '13–20']]);
  assert.deepEqual(model.retiredNumbers.map((entry) => entry.number), [7, 12]);
  assert.equal(model.trophyCase.empty, false);
  assert.equal(model.kitColors.home.jersey, '#0e7c86');
  assert.equal(model.kitColors.alternate.jersey, '#ffc21c');
  assert.equal(model.identity.monogram, 'PW');
  const mixTotal = model.crowdKitMix.home + model.crowdKitMix.alternate
    + model.crowdKitMix.neutral;
  assert.ok(Math.abs(mixTotal - 1) < 1e-9, 'crowdKitMix somma 1');
  assert.equal(model.crowdKitMix.launchActive, true);
  assert.ok(model.crowdKitMix.alternate > 0.16,
    'campagna lancio attiva: più maglie alternativa in tribuna');
  assert.equal(model.crowdKitMix.homeColors.jersey, '#0e7c86');
  assert.equal(model.crowdKitMix.alternateColors.jersey, '#ffc21c');
  assert.match(model.description, /Monogramma PW/);
  assert.match(model.description, /bacheca con 1 titolo \(2027\)/);
  assert.match(model.description, /numeri ritirati #7, #12/);

  const emptyModel = deriveStadiumVisualModel({
    team: { ...identityTeam, identity: { retiredNumbers: [] } },
    stadium: stadiumWith(() => 'open', 2),
    state: { season: 2026, history: [] },
  });
  assert.equal(emptyModel.trophyCase.empty, true);
  assert.deepEqual(emptyModel.titles, []);
  assert.match(emptyModel.description, /bacheca ancora senza titoli/);
  assert.equal(emptyModel.crowdKitMix.launchActive, false);

  // UI Bacheca e renderer banner/monogramma/pubblico.
  for (const marker of ['Bacheca', 'Bacheca vuota', 'stadium-trophy-case',
    'compact-list stadium-trophy-list', 'monogramSvg', 'deriveStadiumVisualModel']) {
    assert.ok(page.includes(marker), `UI bacheca contiene ${marker}`);
  }
  for (const marker of ['addTrophyBanners', 'bacheca-banner', 'banner-titolo-',
    'maglia-ritirata-', 'CAMPIONI', 'crowdKitMix', 'model.monogram',
    'model.wordmark', 'ribbonWordmark']) {
    assert.ok(renderer.includes(marker), `renderer identità contiene ${marker}`);
  }
  console.log('stadium trophy-case/identity PASS');
}
