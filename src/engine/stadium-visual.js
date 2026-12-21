// Modello visivo puro dello stadio: traduce dati reali (settori,
// servizi, strutture, cantiere/bozza, aspetto) in una descrizione
// normalizzata per il renderer 3D. Nessun effetto di gioco.
import {
  FACILITIES, SECTORS, normalizeAppearance, sectorCapacity, stadiumCapacity,
} from './stadium.js';

const HEIGHT = { none: 0, open: 11, covered: 17, double: 27, triple: 37 };
const DEPTH = { none: 0, open: 15, covered: 17, double: 21, triple: 25 };
const TYPE_LABEL = {
  none: 'nessuna tribuna', open: 'scoperta', covered: 'coperta',
  double: 'doppio anello', triple: 'triplo anello',
};

const clone = (value) => JSON.parse(JSON.stringify(value));

function sectorChanged(current, next) {
  if (!current || !next) return false;
  if (current.type !== next.type) return true;
  const a = [...(current.services ?? [])].sort().join(',');
  const b = [...(next.services ?? [])].sort().join(',');
  return a !== b;
}

export function deriveStadiumVisualModel({
  team, stadium, sectors, facilities, extras, project, draft = false,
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
  const description = [
    `Stadio ${stadium?.name ?? 'Tank Bowl'} da ${capacity.toLocaleString('it-IT')} posti`,
    built.length
      ? sectorModels.map((sector) => `${sector.label} ${TYPE_LABEL[sector.type]}`).join(', ')
      : 'nessuna tribuna costruita',
    roofed === SECTORS.length
      ? `tetto ${appearance.roofShape === 'curved' ? 'curvo' : 'rettangolare'}`
      : null,
    vipCount ? `box VIP in ${vipCount} ${vipCount === 1 ? 'settore' : 'settori'}` : null,
    blimp ? `dirigibile sponsor ${blimpLabel} in volo sopra lo stadio` : null,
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
