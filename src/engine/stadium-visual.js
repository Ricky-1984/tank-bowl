// Modello visivo puro dello stadio: traduce dati reali (settori,
// servizi, strutture, cantiere/bozza, aspetto, identità e bacheca
// dalla history) in una descrizione normalizzata per il renderer
// 3D e per la card Bacheca. Nessun effetto di gioco.
import { currentLocale } from '../utils/language.js';
import {
  FACILITIES, SECTORS, normalizeAppearance, sectorCapacity, stadiumCapacity,
} from './stadium.js';
import {
  alternateLaunchMultiplier, identityFor, mascotFor, monogramFor,
  resolvedKitColors, wordmarkFor,
} from './team-identity.js';

const HEIGHT = { none: 0, open: 11, covered: 17, double: 27, triple: 37 };
const DEPTH = { none: 0, open: 15, covered: 17, double: 21, triple: 25 };
const TYPE_LABEL = {
  none: 'nessuna tribuna', open: 'scoperta', covered: 'coperta',
  double: 'doppio anello', triple: 'triplo anello',
};

const clone = (value) => JSON.parse(JSON.stringify(value));

// Geometria planimetrica del catino. Il campo occupa x ±56, z ±32;
// un settore d'angolo presente taglia gli angoli del rettangolo
// (vertici a 14 unità dai lati) e i settori adiacenti diventano
// trapezi che condividono esattamente il raggio di confine. Se
// l'angolo è vuoto i lati arrivano fino allo spigolo del campo e
// fuori resta una piazza squadrata finita, non un buco con alberi.
// Così nessuna combinazione di tipi si sovrappone o lascia fessure:
// altezze/profondità diverse producono solo il gradino dichiarato
// sul confine condiviso.
export const STADIUM_FIELD = Object.freeze({ halfWidth: 56, halfDepth: 32, cornerCut: 14 });
const SECTOR_ORDER = [
  'nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest',
];
const OUTWARD = {
  nord: [0, -1], sud: [0, 1], est: [1, 0], ovest: [-1, 0],
  'nord-est': [Math.SQRT1_2, -Math.SQRT1_2],
  'nord-ovest': [-Math.SQRT1_2, -Math.SQRT1_2],
  'sud-est': [Math.SQRT1_2, Math.SQRT1_2],
  'sud-ovest': [-Math.SQRT1_2, Math.SQRT1_2],
};

function innerEndpoints(id, present) {
  const { halfWidth: w, halfDepth: d, cornerCut: cut } = STADIUM_FIELD;
  const left = present['nord-ovest'] ? -w + cut : -w;
  const right = present['nord-est'] ? w - cut : w;
  const leftS = present['sud-ovest'] ? -w + cut : -w;
  const rightS = present['sud-est'] ? w - cut : w;
  const topE = present['nord-est'] ? -d + cut : -d;
  const bottomE = present['sud-est'] ? d - cut : d;
  const topW = present['nord-ovest'] ? -d + cut : -d;
  const bottomW = present['sud-ovest'] ? d - cut : d;
  switch (id) {
    case 'nord': return [[left, -d], [right, -d]];
    case 'sud': return [[rightS, d], [leftS, d]];
    case 'est': return [[w, topE], [w, bottomE]];
    case 'ovest': return [[-w, bottomW], [-w, topW]];
    case 'nord-est': return [[w - cut, -d], [w, -d + cut]];
    case 'sud-est': return [[w, d - cut], [w - cut, d]];
    case 'sud-ovest': return [[-w + cut, d], [-w, d - cut]];
    case 'nord-ovest': return [[-w, -d + cut], [-w + cut, -d]];
    default: return [[0, 0], [0, 0]];
  }
}

const normalize2 = ([x, z]) => {
  const length = Math.hypot(x, z) || 1;
  return [x / length, z / length];
};

// Raggio di confine tra due settori consecutivi: bisettrice delle
// normali se l'angolo è costruito, normale del lato se l'angolo è
// vuoto (il lato chiude squadrato e fuori c'è la piazza).
function boundaryDirection(id, neighbourId, present) {
  const cornerId = OUTWARD[id][0] && OUTWARD[id][1] ? id : neighbourId;
  const sideId = cornerId === id ? neighbourId : id;
  if (!present[cornerId]) return [...OUTWARD[sideId]];
  return normalize2([
    OUTWARD[id][0] + OUTWARD[neighbourId][0],
    OUTWARD[id][1] + OUTWARD[neighbourId][1],
  ]);
}

export function stadiumSectorGeometry(sectorModels) {
  const byId = new Map(sectorModels.map((sector) => [sector.id, sector]));
  const present = Object.fromEntries(
    SECTOR_ORDER.map((id) => [id, byId.get(id)?.type !== 'none']),
  );
  const geometry = new Map();
  SECTOR_ORDER.forEach((id, index) => {
    const sector = byId.get(id);
    const prevId = SECTOR_ORDER[(index + SECTOR_ORDER.length - 1) % SECTOR_ORDER.length];
    const nextId = SECTOR_ORDER[(index + 1) % SECTOR_ORDER.length];
    const outward = OUTWARD[id];
    const depth = sector?.type === 'none' ? 15 : (sector?.depth || 15);
    const [innerA, innerB] = innerEndpoints(id, present);
    const dirA = boundaryDirection(id, prevId, present);
    const dirB = boundaryDirection(id, nextId, present);
    const outerPoint = (inner, dir) => {
      const t = depth / Math.max(0.2, dir[0] * outward[0] + dir[1] * outward[1]);
      return [inner[0] + dir[0] * t, inner[1] + dir[1] * t];
    };
    const outerA = outerPoint(innerA, dirA);
    const outerB = outerPoint(innerB, dirB);
    const pointAt = (u, f) => {
      const inner = [innerA[0] + (innerB[0] - innerA[0]) * u,
        innerA[1] + (innerB[1] - innerA[1]) * u];
      const outer = [outerA[0] + (outerB[0] - outerA[0]) * u,
        outerA[1] + (outerB[1] - outerA[1]) * u];
      return [inner[0] + (outer[0] - inner[0]) * f,
        inner[1] + (outer[1] - inner[1]) * f];
    };
    let plaza = null;
    if (sector?.type === 'none' && sector.kind === 'corner') {
      // Piazza squadrata fuori dallo spigolo del campo, profonda
      // quanto le tribune adiacenti (15 se mancano anche quelle).
      const { halfWidth: w, halfDepth: d } = STADIUM_FIELD;
      const sx = Math.sign(outward[0]); const sz = Math.sign(outward[1]);
      const sideX = byId.get(sx > 0 ? 'est' : 'ovest');
      const sideZ = byId.get(sz > 0 ? 'sud' : 'nord');
      const depthX = sideX?.type === 'none' ? 15 : (sideX?.depth || 15);
      const depthZ = sideZ?.type === 'none' ? 15 : (sideZ?.depth || 15);
      plaza = [
        [sx * w, sz * d],
        [sx * (w + depthX), sz * d],
        [sx * (w + depthX), sz * (d + depthZ)],
        [sx * w, sz * (d + depthZ)],
      ];
      // Ordina come gli altri poligoni (normale verso l'alto).
      const area = plaza.reduce((sum, [x, z], i) => {
        const [nx, nz] = plaza[(i + 1) % plaza.length];
        return sum + x * nz - nx * z;
      }, 0);
      if (area < 0) plaza.reverse();
    }
    geometry.set(id, {
      id,
      outward,
      tangent: normalize2([innerB[0] - innerA[0], innerB[1] - innerA[1]]),
      innerA, innerB, outerA, outerB,
      footprint: [innerA, innerB, outerB, outerA],
      plaza,
      innerLength: Math.hypot(innerB[0] - innerA[0], innerB[1] - innerA[1]),
      outerLength: Math.hypot(outerB[0] - outerA[0], outerB[1] - outerA[1]),
      depth,
      prevId, nextId,
      pointAt,
    });
  });
  return geometry;
}

// Lastra d'angolo per la copertura curva: bordo interno ed esterno
// sono curve cubiche tra gli stessi vertici dei tetti laterali
// (frazione 0,16 interna, 1,03 esterna sulla geometria del settore),
// con tangenti allineate ai bordi dei lati adiacenti. Così l'angolo
// condivide esattamente i confini laterali coi tetti vicini — niente
// ventaglio sovrapposto, niente vuoti ai raccordi — e il bordo
// esterno arrotonda lo spigolo invece di restare corto dentro il
// catino. Vale per ogni profondità (coperta/doppio/triplo) e anche
// se il settore vicino è scoperto: il lato libero resta un bordo
// chiuso dalla fascia del renderer.
export function curvedCornerRoofPoints(geometry, segments = 22) {
  const sx = Math.sign(geometry.outward[0]) || 1;
  const sz = Math.sign(geometry.outward[1]) || 1;
  // Tangente del bordo laterale a ciascun estremo: l'estremo sul lato
  // lungo (z = ±32) prosegue in x, quello sul lato corto in z.
  // Direzione del punto di controllo: a entrambi gli estremi punta
  // lungo il bordo laterale verso l'angolo, così la curva arriva e
  // parte tangente ai tetti vicini.
  const tangentAt = (inner) => (Math.abs(inner[1]) >= STADIUM_FIELD.halfDepth
    ? [sx, 0] : [0, sz]);
  const tangentA = tangentAt(geometry.innerA);
  const tangentB = tangentAt(geometry.innerB);
  const cubic = (a, b, pull) => {
    const c1 = [a[0] + tangentA[0] * pull, a[1] + tangentA[1] * pull];
    const c2 = [b[0] + tangentB[0] * pull, b[1] + tangentB[1] * pull];
    return Array.from({ length: segments + 1 }, (_, i) => {
      const t = i / segments; const s = 1 - t;
      return [
        s ** 3 * a[0] + 3 * s ** 2 * t * c1[0] + 3 * s * t ** 2 * c2[0] + t ** 3 * b[0],
        s ** 3 * a[1] + 3 * s ** 2 * t * c1[1] + 3 * s * t ** 2 * c2[1] + t ** 3 * b[1],
      ];
    });
  };
  const depth = geometry.depth || 15;
  return {
    // Interno: curva morbida che non arretra troppo sui sedili
    // d'angolo; esterno: spinta maggiore, spigolo arrotondato pieno.
    inner: cubic(geometry.pointAt(0, 0.16), geometry.pointAt(1, 0.16), depth * 0.22),
    outer: cubic(geometry.pointAt(0, 1.03), geometry.pointAt(1, 1.03), depth * 0.38),
  };
}

function sectorChanged(current, next) {
  if (!current || !next) return false;
  if (current.type !== next.type) return true;
  const a = [...(current.services ?? [])].sort().join(',');
  const b = [...(next.services ?? [])].sort().join(',');
  return a !== b;
}

// Bacheca dalla history reale: titoli (championId), finali giocate
// (final con homeId/awayId/score) e numeri ritirati dall'identità.
// Solo stagioni archiviate: niente trofei inventati per la stagione
// in corso non ancora chiusa in history.
function trophyCaseFor(team, history, identity, kitColors) {
  const entries = (Array.isArray(history) ? history : [])
    .filter((entry) => entry && Number.isInteger(entry.season))
    .sort((a, b) => a.season - b.season);
  const finals = [];
  const titles = [];
  for (const entry of entries) {
    const final = entry.final ?? null;
    const inFinal = final && (final.homeId === team?.id || final.awayId === team?.id);
    const won = entry.championId === team?.id
      || (inFinal && final.winnerId === team?.id);
    if (inFinal) {
      const opponentName = final.homeId === team.id
        ? (final.awayName ?? final.awayId) : (final.homeName ?? final.homeId);
      const score = Array.isArray(final.score) && final.score.length >= 2
        ? (final.homeId === team.id
          ? `${final.score[0]}–${final.score[1]}`
          : `${final.score[1]}–${final.score[0]}`)
        : null;
      finals.push({
        season: entry.season,
        won,
        opponentName: String(opponentName ?? ''),
        score,
        label: `Finale ${entry.season}: ${won ? 'vinta' : 'persa'}`
          + `${opponentName ? ` contro ${opponentName}` : ''}${score ? ` ${score}` : ''}`,
      });
    }
    if (won) {
      const finalRow = finals.find((row) => row.season === entry.season);
      titles.push({
        season: entry.season,
        opponentName: finalRow?.opponentName ?? '',
        score: finalRow?.score ?? null,
        label: `Campioni ${entry.season}`,
        colors: { ...kitColors.home },
      });
    }
  }
  const retiredNumbers = [...(identity?.retiredNumbers ?? [])]
    .filter((entry) => entry && Number.isInteger(entry.number))
    .sort((a, b) => a.number - b.number)
    .map((entry) => ({
      number: entry.number,
      playerName: String(entry.playerName ?? ''),
      season: Number.isInteger(entry.season) ? entry.season : null,
      label: `#${entry.number}${entry.playerName ? ` ${entry.playerName}` : ''}`
        + `${Number.isInteger(entry.season) ? ` · ritirato nel ${entry.season}` : ''}`,
      colors: { ...kitColors.home },
    }));
  return {
    titles,
    finals,
    retiredNumbers,
    empty: titles.length === 0 && finals.length === 0 && retiredNumbers.length === 0,
  };
}

export function deriveStadiumVisualModel({
  team, stadium, sectors, facilities, extras, project, draft = false,
  state = null, history = null, season = null,
} = {}) {
  const shownSectors = sectors ?? stadium?.sectors ?? {};
  const shownFacilities = facilities ?? stadium?.facilities ?? {};
  const shownExtras = extras ?? stadium?.extras ?? {};
  const blimp = shownExtras.blimp === true;
  const blimpLabel = stadium?.naming?.offerId
    ? String(stadium.name ?? '').replace(/ Stadium$/, '')
    : team?.finance?.sponsor?.name
      ?? `${team?.city ?? ''} ${team?.name ?? ''}`.trim()
      ?? 'Tank Bowl';
  const currentSectors = stadium?.sectors ?? {};
  const pendingSectors = project?.pending?.sectors ?? null;
  const appearance = normalizeAppearance(stadium?.appearance);
  const sectorModels = SECTORS.map((sector) => {
    const shown = shownSectors[sector.id] ?? { type: 'none', services: [] };
    const type = HEIGHT[shown.type] === undefined ? 'none' : shown.type;
    return {
      id: sector.id,
      label: sector.label,
      kind: sector.kind,
      type,
      // Box VIP visibile solo su doppio/triplo, come nel motore.
      services: type === 'none' ? []
        : [...(shown.services ?? [])].filter((id) =>
          id !== 'vip' || type === 'double' || type === 'triple'),
      height: HEIGHT[type],
      depth: DEPTH[type],
      capacity: sectorCapacity(sector.id, type),
      changed: draft
        ? sectorChanged(currentSectors[sector.id], shown)
        : Boolean(pendingSectors && sectorChanged(shown, pendingSectors[sector.id])),
    };
  });
  const facilityModels = {};
  for (const facility of FACILITIES) {
    const level = Math.round(Number(shownFacilities[facility.id]));
    facilityModels[facility.id] = Number.isFinite(level)
      ? Math.max(0, Math.min(5, level))
      : 2;
  }
  const capacity = stadiumCapacity({ sectors: shownSectors });
  const built = sectorModels.filter((sector) => sector.type !== 'none');
  const roofed = sectorModels.filter((sector) =>
    sector.type === 'double' || sector.type === 'triple').length;
  const vipCount = sectorModels.filter((sector) => sector.services.includes('vip')).length;

  // Identità: monogramma/wordmark e colori kit risolti (casa e
  // alternativa) per LED, end zone, banner, pubblico e dirigibile.
  const identity = team ? identityFor(team) : null;
  const mascot = team ? mascotFor(team) : null;
  const monogram = team ? monogramFor(team) : 'TB';
  const wordmark = team ? wordmarkFor(team) : 'Tank Bowl';
  const kitColors = {
    home: team ? resolvedKitColors(team, 'home') : null,
    away: team ? resolvedKitColors(team, 'away') : null,
    alternate: team ? resolvedKitColors(team, 'alternate') : null,
  };
  const currentSeason = Number.isInteger(season) ? season
    : Number.isInteger(state?.season) ? state.season : null;
  const trophyCase = trophyCaseFor(
    team, history ?? state?.history ?? [], identity, kitColors,
  );
  // Pubblico: proporzioni esplicite maglie casa/alternativa/neutre.
  // Con una campagna lancio attiva l'alternativa si vede di più in
  // tribuna; le quote sommano sempre 1 e il renderer le usa così.
  const launchActive = team && currentSeason !== null
    && alternateLaunchMultiplier(team, currentSeason) > 1;
  const crowdKitMix = launchActive
    ? { home: 0.54, alternate: 0.30, neutral: 0.16 }
    : { home: 0.62, alternate: 0.16, neutral: 0.22 };
  crowdKitMix.homeColors = kitColors.home;
  crowdKitMix.alternateColors = kitColors.alternate;
  crowdKitMix.launchActive = Boolean(launchActive);

  const description = [
    `Stadio ${stadium?.name ?? 'Tank Bowl'} da ${capacity.toLocaleString(currentLocale())} posti`,
    built.length
      ? sectorModels.map((sector) => `${sector.label} ${TYPE_LABEL[sector.type]}`).join(', ')
      : 'nessuna tribuna costruita',
    roofed === SECTORS.length
      ? `tetto ${appearance.roofShape === 'curved' ? 'curvo' : 'rettangolare'}`
      : null,
    vipCount ? `box VIP in ${vipCount} ${vipCount === 1 ? 'settore' : 'settori'}` : null,
    blimp ? `dirigibile sponsor ${blimpLabel} in volo sopra lo stadio` : null,
    mascot ? `mascotte ${mascot.name} fuori dallo stadio, sul piazzale d'ingresso` : null,
    `Monogramma ${monogram} e wordmark ${wordmark} su LED, end zone${blimp ? ' e dirigibile' : ''}`,
    trophyCase.titles.length
      ? `bacheca con ${trophyCase.titles.length} ${trophyCase.titles.length === 1 ? 'titolo' : 'titoli'} (${trophyCase.titles.map((title) => title.season).join(', ')}) appesi in tribuna`
      : 'bacheca ancora senza titoli',
    trophyCase.retiredNumbers.length
      ? `numeri ritirati ${trophyCase.retiredNumbers.map((entry) => `#${entry.number}`).join(', ')} in tribuna`
      : null,
    `Maxischermo livello ${facilityModels.screen}, parcheggi livello ${facilityModels.parking}`,
    project ? `cantiere in corso: ${project.label}` : null,
    draft ? 'anteprima della bozza non ancora confermata' : null,
  ].filter(Boolean).join('. ') + '.';
  return {
    name: stadium?.name ?? 'Tank Bowl Stadium',
    teamName: `${team?.city ?? ''} ${team?.name ?? ''}`.trim() || 'Tank Bowl',
    logo: team?.logo ?? '🏈',
    color: team?.color ?? '#008e97',
    accent: team?.accent ?? '#ffc21c',
    monogram,
    wordmark,
    identity: {
      monogram,
      wordmark,
      monogramStyle: identity?.monogramStyle ?? null,
      wordmarkStyle: identity?.wordmarkStyle ?? null,
      captainId: identity?.captainId ?? null,
      championPatchSeason: identity?.championPatchSeason ?? null,
      kits: identity?.kits ?? null,
      kitColors,
      retiredNumbers: trophyCase.retiredNumbers,
      alternateLaunch: identity?.alternateLaunch ?? { season: null },
      mascot,
    },
    mascot,
    kitColors,
    titles: trophyCase.titles,
    finals: trophyCase.finals,
    retiredNumbers: trophyCase.retiredNumbers,
    trophyCase,
    crowdKitMix,
    appearance,
    sectors: sectorModels,
    facilities: facilityModels,
    capacity,
    closedBowl: built.length === SECTORS.length,
    roof: roofed === SECTORS.length,
    roofShape: appearance.roofShape,
    vipCount,
    blimp,
    blimpLabel,
    project: project ? clone({
      label: project.label,
      weeksLeft: project.weeksLeft,
      totalWeeks: project.totalWeeks,
    }) : null,
    draft: Boolean(draft),
    description,
  };
}
