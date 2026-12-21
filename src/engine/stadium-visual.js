// Modello visivo puro dello stadio: traduce dati reali (settori,
// servizi, strutture, cantiere/bozza, aspetto, identità e bacheca
// dalla history) in una descrizione normalizzata per il renderer
// 3D e per la card Bacheca. Nessun effetto di gioco.
import {
  FACILITIES, SECTORS, normalizeAppearance, sectorCapacity, stadiumCapacity,
} from './stadium.js';
import {
  alternateLaunchMultiplier, identityFor, monogramFor, resolvedKitColors, wordmarkFor,
} from './team-identity.js';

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
    `Stadio ${stadium?.name ?? 'Tank Bowl'} da ${capacity.toLocaleString('it-IT')} posti`,
    built.length
      ? sectorModels.map((sector) => `${sector.label} ${TYPE_LABEL[sector.type]}`).join(', ')
      : 'nessuna tribuna costruita',
    roofed === SECTORS.length
      ? `tetto ${appearance.roofShape === 'curved' ? 'curvo' : 'rettangolare'}`
      : null,
    vipCount ? `box VIP in ${vipCount} ${vipCount === 1 ? 'settore' : 'settori'}` : null,
    blimp ? `dirigibile sponsor ${blimpLabel} in volo sopra lo stadio` : null,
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
    },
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
