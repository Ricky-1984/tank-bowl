// Stadio (fase 5): editor a 8 settori, servizi, strutture,
// naming rights e cantieri settimanali. Solo struttura ed effetti:
// gli addebiti settimanali li applica finances.js leggendo
// stadiumEffects() (manutenzione, naming, rata cantiere).
import { createRandom } from '../utils/random.js';
import { currentLocale } from '../utils/language.js';
export const SECTORS = [
  { id: 'nord', label: 'Nord', kind: 'side', adjacent: [] },
  { id: 'sud', label: 'Sud', kind: 'side', adjacent: [] },
  { id: 'est', label: 'Est', kind: 'side', adjacent: [] },
  { id: 'ovest', label: 'Ovest', kind: 'side', adjacent: [] },
  { id: 'nord-est', label: 'Nord-Est', shortLabel: 'NE', kind: 'corner', adjacent: ['nord', 'est'] },
  { id: 'nord-ovest', label: 'Nord-Ovest', shortLabel: 'NO', kind: 'corner', adjacent: ['nord', 'ovest'] },
  { id: 'sud-est', label: 'Sud-Est', shortLabel: 'SE', kind: 'corner', adjacent: ['sud', 'est'] },
  { id: 'sud-ovest', label: 'Sud-Ovest', shortLabel: 'SO', kind: 'corner', adjacent: ['sud', 'ovest'] },
];

export const SECTOR_TYPES = [
  { id: 'none', label: 'Nessuna' },
  { id: 'open', label: 'Scoperta' },
  { id: 'covered', label: 'Coperta' },
  { id: 'double', label: 'Doppio anello' },
  { id: 'triple', label: 'Triplo anello' },
];

export const SERVICES = [
  { id: 'bar', label: 'Bar' },
  { id: 'restaurant', label: 'Ristorante' },
  { id: 'shop', label: 'Negozio' },
  // Box VIP: solo su doppio/triplo anello (normalizeSectors lo
  // rimuove altrove, anche in caso di downgrade del settore).
  { id: 'vip', label: 'Box VIP' },
];

// Dirigibile sponsor: extra unico dello stadio. Si compra nel
// cantiere come servizi/strutture, porta uno sponsor dedicato e
// vola sopra il catino nella vista 3D.
export const BLIMP = Object.freeze({
  id: 'blimp',
  label: 'Dirigibile sponsor',
  cost: 14,
  annualSponsor: 4.2,
  weeklyMaintenance: 0.035,
  description: 'Un dirigibile col marchio dello sponsor sorvola lo stadio: sponsor dedicato, più atmosfera e domanda.',
});

export const FACILITIES = [
  { id: 'comfort', label: 'Comfort', description: 'Sedili, bagni e accessi: più domanda e atmosfera.' },
  { id: 'parking', label: 'Parcheggi', description: 'Arrivare allo stadio è più facile: più domanda.' },
  { id: 'screen', label: 'Maxischermo', description: 'Replay e spettacolo: atmosfera e merchandising.' },
  { id: 'training', label: 'Centro allenamento', description: 'Strutture per la squadra durante la settimana.' },
  { id: 'medical', label: 'Centro medico', description: 'Prevenzione e recupero degli infortunati.' },
];

// Nomi inventati, nessun riferimento a marchi reali. `annual` è il
// riferimento storico; le offerte vere sono generate da
// namingOffers() e scalate su capienza/atmosfera/presenze/playoff,
// con tetto dichiarato a 18 M€/anno.
export const NAMING_OFFERS = [
  { id: 'aurora', name: 'Aurora Bank', annual: 7, brandFactor: 0.72, minCapacity: 0, description: 'Offerta prudente e sicura, senza requisiti.' },
  { id: 'veltra', name: 'Veltra', annual: 10, brandFactor: 0.85, minCapacity: 0, description: 'Marchio tecnologico in crescita, senza requisiti.' },
  { id: 'norda', name: 'Norda Drinks', annual: 13, brandFactor: 0.95, minCapacity: 0, description: 'Vuole il nome ben visibile a ogni partita.' },
  { id: 'kite', name: 'Kite Airways', annual: 16, brandFactor: 1, minCapacity: 0, description: 'La più generosa: il tuo stadio diventa il suo cartellone.' },
];

// Contratto naming: durata sfasata 3-5 anni a seconda di squadra,
// marchio e stagione (dichiarata nella carta offerta, stessa
// regola utente e CPU; prima 4 anni per tutti e scadenze di lega
// sincronizzate, 2026-12-29). Sicura paga meno e costa meno
// uscire; aggressiva paga di più ma fuori dai playoff la rata
// vale l'85% (clausola dichiarata) e l'uscita costa di più.
export const NAMING_CONTRACT_YEARS = 4;
export function namingContractYears(state, team, brandId) {
  return createRandom(
    `${state?.seed ?? 'tank-bowl'}-naming-durata-${team?.id}-${brandId}-${seasonOf(state)}`,
  ).int(3, 5);
}
export const NAMING_VARIANTS = [
  { id: 'safe', label: 'Sicura', factor: 0.85, penaltyRate: 0.25, clause: 'Nessuna clausola: importo garantito.' },
  { id: 'standard', label: 'Standard', factor: 1, penaltyRate: 0.4, clause: 'Nessuna clausola: importo garantito.' },
  { id: 'aggressive', label: 'Aggressiva', factor: 1.15, penaltyRate: 0.55, clause: 'Clausola playoff: fuori dai playoff la rata vale l’85%.' },
];

const SECTOR_BY_ID = new Map(SECTORS.map((sector) => [sector.id, sector]));
const TYPE_IDS = new Set(SECTOR_TYPES.map((type) => type.id));
const SERVICE_IDS = new Set(SERVICES.map((service) => service.id));

// Personalizzazione puramente estetica della vista 3D: gratuita,
// immediata e fuori da effetti, stime, cantieri e manutenzione.
export const APPEARANCE_OPTIONS = {
  style: [
    { id: 'modern', label: 'Moderno' },
    { id: 'classic', label: 'Classico' },
    { id: 'industrial', label: 'Industriale' },
    { id: 'futuristic', label: 'Futuristico' },
  ],
  seatPattern: [
    { id: 'uniform', label: 'Uniforme' },
    { id: 'stripes', label: 'Strisce' },
    { id: 'checker', label: 'Scacchi' },
    { id: 'gradient', label: 'Gradiente' },
  ],
  roofShape: [
    { id: 'rectangular', label: 'Rettangolare' },
    { id: 'curved', label: 'Curvo' },
  ],
  roofColor: [
    { id: 'accent', label: 'Accento squadra' },
    { id: 'team', label: 'Colore squadra' },
    { id: 'light', label: 'Chiara' },
    { id: 'dark', label: 'Scura' },
  ],
  fieldPattern: [
    { id: 'vertical', label: 'Strisce verticali' },
    { id: 'horizontal', label: 'Strisce orizzontali' },
    { id: 'checker', label: 'Scacchi' },
  ],
  endZones: [
    { id: 'team', label: 'Colori squadra' },
    { id: 'inverse', label: 'Invertite' },
    { id: 'neutral', label: 'Neutre' },
  ],
  scene: [
    { id: 'day', label: 'Giorno' },
    { id: 'sunset', label: 'Tramonto' },
    { id: 'night', label: 'Notte' },
  ],
};

export const DEFAULT_APPEARANCE = Object.freeze({
  style: 'modern',
  seatPattern: 'stripes',
  roofShape: 'rectangular',
  roofColor: 'light',
  fieldPattern: 'vertical',
  endZones: 'team',
  scene: 'day',
  midfieldLogo: true,
  banners: true,
});

export function normalizeAppearance(input) {
  const appearance = { ...DEFAULT_APPEARANCE };
  for (const [key, options] of Object.entries(APPEARANCE_OPTIONS)) {
    if (options.some((option) => option.id === input?.[key])) appearance[key] = input[key];
  }
  if (typeof input?.midfieldLogo === 'boolean') appearance.midfieldLogo = input.midfieldLogo;
  if (typeof input?.banners === 'boolean') appearance.banners = input.banners;
  return appearance;
}

// Capienze per settore: default 4 lati scoperti = 4×9.500.
const CAPACITY = {
  side: { none: 0, open: 9500, covered: 11500, double: 17000, triple: 21500 },
  corner: { none: 0, open: 4000, covered: 5000, double: 7500, triple: 9500 },
};
// Valore di costruzione cumulativo (M€) per tipo di tribuna.
const BUILD_VALUE = {
  side: { none: 0, open: 18, covered: 28, double: 52, triple: 86 },
  corner: { none: 0, open: 7, covered: 11, double: 20, triple: 34 },
};
const SERVICE_COST = { bar: 1.2, restaurant: 2.2, shop: 1.6, vip: 4.5 };
// Costo cumulativo per livello struttura, scalato per tipo.
const FACILITY_VALUE = [0, 3, 7, 13, 21, 32];
const FACILITY_FACTOR = { comfort: 1, parking: 0.8, screen: 1.1, training: 1.4, medical: 1.2 };
// 23 rate settimanali a stagione (18 regular + playoff/riposo/
// finale): importo annuo dichiarato = importo incassato, prima
// dell'indicizzazione generica degli introiti.
export const WEEKS_PER_SEASON = 23;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round2 = (value) => Math.round(value * 100) / 100;
const clone = (value) => JSON.parse(JSON.stringify(value));

// Effetti reali e dichiarati di centro allenamento e centro
// medico (livello 1 = neutro, tetti espliciti): crescita giovani
// ±4% per livello sopra/sotto 1; rischio infortuni ∓5% per
// livello, durata recuperi ∓4% per livello. Stessi fattori per
// utente e CPU, letti da management.js.
export function facilityFactors(facilities) {
  const training = clamp(Math.round(Number(facilities?.training)) || 1, 0, 5);
  const medical = clamp(Math.round(Number(facilities?.medical)) || 1, 0, 5);
  return {
    trainingLevel: training,
    medicalLevel: medical,
    trainingGrowthMultiplier: round2(1 + (training - 1) * 0.04),
    injuryRiskMultiplier: round2(1 - (medical - 1) * 0.05),
    recoveryDaysMultiplier: round2(1 - (medical - 1) * 0.04),
  };
}

const seasonOf = (state) => (Number.isInteger(state?.season) ? state.season : 2026);

function normalizeNamingContract(raw, season, grace) {
  if (!raw || typeof raw !== 'object') {
    // Migrazione grazia: naming già attivo senza contratto resta
    // valido questa e la prossima stagione, uscita senza penale.
    return grace ? {
      startSeason: season, endSeason: season + 1, years: 2,
      variant: 'standard', penaltyRate: 0, grace: true,
    } : null;
  }
  const variant = NAMING_VARIANTS.some((item) => item.id === raw.variant)
    ? raw.variant : 'standard';
  const startSeason = Number.isInteger(raw.startSeason) ? raw.startSeason : season;
  const endSeason = Number.isInteger(raw.endSeason)
    ? raw.endSeason : startSeason + NAMING_CONTRACT_YEARS - 1;
  return {
    startSeason,
    endSeason,
    years: Math.max(1, endSeason - startSeason + 1),
    variant,
    penaltyRate: clamp(Number(raw.penaltyRate) || 0, 0, 1),
    grace: raw.grace === true,
  };
}

// Valore base naming: ~9 M€ a 38.000 posti, ~11,7 a 54.000,
// ~16,2 a 98.000, tetto 18 a 124.000, corretto da atmosfera,
// presenze medie reali, playoff e titolo.
export function namingBaseValue(state, team) {
  const stadium = team?.stadium ?? defaultStadium(team, state?.seed);
  const capacity = Math.max(1, stadiumCapacity(stadium));
  let value = 9 + 9 * Math.log(capacity / 38000) / Math.log(124000 / 38000);
  const facilities = normalizeFacilities(stadium.facilities);
  value += ((facilities.comfort + facilities.screen) / 2 - 1) * 0.15;
  const finance = team?.finance;
  if (finance?.homeGames > 0) {
    const occupancy = (finance.attendance / finance.homeGames) / capacity;
    value += clamp((occupancy - 0.65) * 4, -1, 1.2);
  }
  if ((state?.playoffs?.seeds ?? []).includes(team?.id)) value += 0.8;
  if (state?.playoffs?.championId === team?.id) value += 1.5;
  return round2(clamp(value, 6, 18));
}

// Offerte naming generate per questa squadra: marchio × variante,
// con requisito, durata, penale di uscita e clausola dichiarati.
export function namingOffers(state, team) {
  ensureStadium(state, team);
  const base = namingBaseValue(state, team);
  const capacity = stadiumCapacity(team.stadium);
  const inPlayoffs = (state?.playoffs?.seeds ?? []).includes(team?.id);
  const offers = [];
  for (const brand of NAMING_OFFERS) {
    const eligible = capacity >= brand.minCapacity
      || (brand.id === 'kite' && inPlayoffs);
    for (const variant of NAMING_VARIANTS) {
      const annual = round2(base * brand.brandFactor * variant.factor);
      const years = namingContractYears(state, team, brand.id);
      offers.push({
        id: brand.id, offerId: brand.id, name: brand.name,
        variant: variant.id, variantLabel: variant.label,
        annual, years,
        penaltyRate: variant.penaltyRate,
        exitPenalty: round2(annual * years * variant.penaltyRate),
        clause: variant.clause, description: brand.description,
        eligible,
        requirement: eligible ? null
          : `Richiede almeno ${brand.minCapacity.toLocaleString(currentLocale())} posti${brand.id === 'kite' ? ' o i playoff' : ''}.`,
      });
    }
  }
  return offers;
}

// Penale di uscita anticipata dal contratto naming in corso:
// quota dichiarata del residuo (anni rimasti inclusa la stagione
// corrente). Zero in grazia migrazione o a contratto scaduto.
export function namingExitPenalty(state, team) {
  const naming = team?.stadium?.naming;
  const contract = naming?.contract;
  if (!naming?.offerId || !contract) return 0;
  const remaining = Math.max(0, contract.endSeason - seasonOf(state) + 1);
  return round2((naming.annual || 0) * remaining * (contract.penaltyRate || 0));
}

function chargeCash(team, state, amount, label) {
  if (!amount || !team?.finance || !Number.isFinite(team.finance.cash)) return 0;
  team.finance.cash = round2(team.finance.cash - amount);
  team.finance.seasonExpenses = round2((team.finance.seasonExpenses ?? 0) + amount);
  team.finance.ledger = [...(team.finance.ledger ?? []), {
    season: state?.season, week: state?.week ?? 0, phase: state?.phase,
    label, amount: -amount, kind: 'stadio', cashAfter: team.finance.cash,
  }].slice(-80);
  return amount;
}

// Credito cantieri limitato e dichiarato, uguale per tutti: un
// progetto non può portare la cassa sotto −limite, dove il limite
// cresce con i ricavi contrattuali (naming + sponsor + dirigibile).
export function constructionCreditLimit(state, team) {
  const stadium = ensureStadium(state, team);
  const contractual = (stadium?.naming?.annual || 0)
    + (team?.finance?.sponsor?.annual || 0)
    + (stadium?.extras?.blimp ? BLIMP.annualSponsor : 0);
  return round2(clamp(20 + contractual * 0.6, 20, 60));
}

function cleanName(value, fallback) {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 48);
  return name || fallback;
}

function normalizeSectors(input, fallbackType = 'open') {
  const sectors = {};
  for (const sector of SECTORS) {
    const raw = input?.[sector.id] ?? {};
    const type = TYPE_IDS.has(raw.type) ? raw.type : fallbackType;
    const services = type === 'none' || !Array.isArray(raw.services)
      ? []
      : [...new Set(raw.services.filter((id) => SERVICE_IDS.has(id)
        // Box VIP solo dove c'è una fascia hospitality: doppio/triplo.
        && (id !== 'vip' || type === 'double' || type === 'triple')))];
    sectors[sector.id] = { type, services };
  }
  return sectors;
}

function normalizeExtras(input) {
  return { blimp: input?.blimp === true };
}

function normalizeFacilities(input) {
  const facilities = {};
  for (const facility of FACILITIES) {
    const level = Math.round(Number(input?.[facility.id]));
    facilities[facility.id] = Number.isFinite(level) ? clamp(level, 0, 5) : 1;
  }
  return facilities;
}

export function defaultStadium(team, seed) {
  void seed;
  const sectors = {};
  for (const sector of SECTORS) {
    // Partenza uguale per utente e CPU: prima parte dei 4 lati
    // scoperta, angoli vuoti, nessun servizio. Il resto va
    // costruito con la cassa.
    sectors[sector.id] = {
      type: sector.kind === 'side' ? 'open' : 'none',
      services: [],
    };
  }
  const facilities = {};
  for (const facility of FACILITIES) facilities[facility.id] = 1;
  const base = team?.city || team?.name || 'Tank Bowl';
  const customName = cleanName(`${base} Stadium`, 'Tank Bowl Stadium');
  return {
    name: customName,
    customName,
    naming: { offerId: null, annual: 0, contract: null },
    sectors,
    facilities,
    extras: { blimp: false },
    appearance: { ...DEFAULT_APPEARANCE },
    project: null,
  };
}

export function ensureStadium(state, team) {
  if (!team) return null;
  if (!team.stadium || typeof team.stadium !== 'object') {
    team.stadium = defaultStadium(team, state?.seed);
    return team.stadium;
  }
  const fallback = (team.stadium.customName && team.stadium.sectors && team.stadium.facilities)
    ? { customName: team.stadium.customName, sectors: team.stadium.sectors, facilities: team.stadium.facilities }
    : defaultStadium(team, state?.seed);
  const stadium = team.stadium;
  stadium.customName = cleanName(stadium.customName, fallback.customName);
  const offer = NAMING_OFFERS.find((item) => item.id === stadium.naming?.offerId);
  const season = seasonOf(state);
  let contract = offer
    ? normalizeNamingContract(stadium.naming.contract, season, true) : null;
  // Contratto scaduto: naming chiuso, nome personale. L'utente
  // sceglie di nuovo (mai automatizzato); le CPU firmano col planner.
  if (contract && season > contract.endSeason) contract = null;
  const activeOffer = contract ? offer : null;
  stadium.naming = activeOffer
    ? {
      offerId: activeOffer.id,
      name: activeOffer.name,
      annual: round2(Number(stadium.naming.annual) || activeOffer.annual),
      contract,
    }
    : { offerId: null, annual: 0, contract: null };
  stadium.name = activeOffer
    ? `${activeOffer.name} Stadium`
    : cleanName(stadium.name, stadium.customName);
  if (!activeOffer && stadium.name !== stadium.customName && stadium.customName === fallback.customName) {
    // Salvataggio vecchio con solo name: lo adottiamo come personale.
    stadium.customName = stadium.name;
  }
  stadium.sectors = normalizeSectors(stadium.sectors ?? fallback.sectors);
  stadium.facilities = normalizeFacilities(stadium.facilities ?? fallback.facilities);
  stadium.extras = normalizeExtras(stadium.extras);
  stadium.appearance = normalizeAppearance(stadium.appearance);
  if (stadium.project) {
    const project = stadium.project;
    const weeksLeft = Math.round(Number(project.weeksLeft));
    if (!Number.isFinite(weeksLeft) || weeksLeft < 1 || !project.pending) {
      stadium.project = null;
    } else {
      stadium.project = {
        label: cleanName(project.label, 'Lavori allo stadio'),
        weeksLeft,
        totalWeeks: Math.max(weeksLeft, Math.round(Number(project.totalWeeks)) || weeksLeft),
        weeklyCost: Math.max(0, round2(Number(project.weeklyCost) || 0)),
        cost: Math.max(0, round2(Number(project.cost) || 0)),
        pending: {
          sectors: normalizeSectors(project.pending.sectors),
          facilities: normalizeFacilities(project.pending.facilities),
          extras: normalizeExtras(project.pending.extras ?? stadium.extras),
        },
      };
    }
  } else {
    stadium.project = null;
  }
  return stadium;
}

export function ensureStadiums(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  for (const team of state.teams) ensureStadium(state, team);
  return state;
}

export function sectorCapacity(sectorId, type) {
  const sector = SECTOR_BY_ID.get(sectorId);
  if (!sector) return 0;
  return CAPACITY[sector.kind][type] ?? 0;
}

export function stadiumCapacity(stadium) {
  const sectors = stadium?.sectors ?? stadium ?? {};
  return SECTORS.reduce(
    (sum, sector) => sum + sectorCapacity(sector.id, sectors[sector.id]?.type),
    0,
  );
}

export function validateStadium(sectors) {
  const errors = [];
  const normalized = normalizeSectors(sectors, 'none');
  // Tipi sconosciuti nella bozza originale: segnalati, non nascosti.
  for (const sector of SECTORS) {
    const type = sectors?.[sector.id]?.type;
    if (type !== undefined && !TYPE_IDS.has(type)) {
      errors.push(`Settore ${sector.label}: tipo di tribuna non valido.`);
    }
  }
  if (!SECTORS.some((sector) => normalized[sector.id].type !== 'none')) {
    errors.push('Serve almeno una tribuna: lo stadio non può restare vuoto.');
  }
  for (const sector of SECTORS) {
    if (sector.kind !== 'corner' || normalized[sector.id].type === 'none') continue;
    const missing = sector.adjacent.filter((id) => normalized[id].type === 'none');
    if (missing.length) {
      const labels = missing.map((id) => SECTOR_BY_ID.get(id).label).join(' e ');
      errors.push(
        `Angolo ${sector.label}: si può costruire solo se le tribune adiacenti esistono (manca: ${labels}).`,
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

function servicesCount(sectors) {
  return SECTORS.reduce((sum, sector) => sum + (sectors[sector.id]?.services?.length ?? 0), 0);
}

function countService(sectors, serviceId) {
  return SECTORS.filter((sector) => sectors[sector.id]?.services?.includes(serviceId)).length;
}

export function stadiumEffects(state, team) {
  const stadium = ensureStadium(state, team) ?? defaultStadium(team, state?.seed);
  const sectors = stadium.sectors;
  const facilities = stadium.facilities;
  const rawCapacity = stadiumCapacity(stadium);
  // Durante il cantiere una parte dello stadio è chiusa: −15%.
  const capacity = stadium.project ? Math.round(rawCapacity * 0.85) : rawCapacity;
  const closedBowl = SECTORS.every((sector) => sectors[sector.id].type !== 'none');
  // Tetto/catino completo: ogni settore almeno doppio anello.
  const roof = SECTORS.every((sector) => ['double', 'triple'].includes(sectors[sector.id].type));
  const vipCount = countService(sectors, 'vip');
  const count = servicesCount(sectors);
  const blimp = stadium.extras?.blimp === true;

  // Atmosfera: chiusura del catino, altezza tribune (pesata sulla
  // chiusura, così due sole tribune altissime non bastano),
  // capienza, servizi, comfort e maxischermo.
  const typeScore = { none: 0, open: 0.45, covered: 0.65, double: 1, triple: 1.12 };
  let builtWeight = 0;
  let heightWeight = 0;
  let totalWeight = 0;
  for (const sector of SECTORS) {
    const weight = sector.kind === 'side' ? 1 : 0.55;
    totalWeight += weight;
    if (sectors[sector.id].type !== 'none') {
      builtWeight += weight;
      heightWeight += weight * typeScore[sectors[sector.id].type];
    }
  }
  const enclosure = builtWeight / totalWeight;
  const height = builtWeight ? heightWeight / builtWeight : 0;
  const atmosphere = Math.round(clamp(
    20 * enclosure
    + 28 * enclosure * height
    + 16 * clamp(Math.sqrt(rawCapacity / 90000), 0, 1)
    + 8 * clamp(count / 16, 0, 1)
    + 3 * Math.sqrt(vipCount / 8)
    + (blimp ? 2 : 0)
    + 10 * ((facilities.comfort + facilities.screen) / 10)
    + (closedBowl ? 6 : 0)
    + (roof ? 6 : 0),
    0, 100,
  ));
  // Stadio di partenza ridotto (atmosfera ~20): vantaggio casa ~1,09.
  const homeAdvantage = round2(clamp(0.65 + atmosphere * 0.022, 0.9, 3.0));
  const demandFactor = round2(clamp(
    0.88 + atmosphere * 0.0024
    + (facilities.comfort + facilities.parking - 4) * 0.01
    + (roof ? 0.02 : 0) + 0.008 * Math.sqrt(vipCount) + (blimp ? 0.01 : 0),
    0.85, 1.2,
  ));
  const foodMultiplier = round2(clamp(
    0.72 + 0.11 * Math.sqrt(countService(sectors, 'bar'))
    + 0.16 * Math.sqrt(countService(sectors, 'restaurant'))
    + 0.05 * Math.sqrt(vipCount)
    + facilities.comfort * 0.025,
    0.6, 1.8,
  ));
  const merchMultiplier = round2(clamp(
    0.78 + 0.14 * Math.sqrt(countService(sectors, 'shop'))
    + facilities.screen * 0.02 + facilities.comfort * 0.015,
    0.6, 1.6,
  ));
  const typeMaintenance = SECTORS.reduce((sum, sector) => {
    const type = sectors[sector.id].type;
    return sum + (type === 'triple' ? 0.04 : type === 'double' ? 0.025
      : type === 'covered' ? 0.012 : 0);
  }, 0);
  const facilityLevels = FACILITIES.reduce((sum, facility) => sum + facilities[facility.id], 0);
  const weeklyMaintenance = round2(
    0.12 + (rawCapacity / 54000) * 0.18 + typeMaintenance
    + count * 0.008 + vipCount * 0.012 + facilityLevels * 0.009
    + (blimp ? BLIMP.weeklyMaintenance : 0),
  );
  return {
    capacity,
    rawCapacity,
    atmosphere,
    homeAdvantage,
    demandFactor,
    foodMultiplier,
    merchMultiplier,
    weeklyMaintenance,
    namingAnnual: stadium.naming.annual || 0,
    namingContract: stadium.naming.contract ?? null,
    // Clausola aggressiva: fuori dai playoff la rata vale l'85%.
    namingEffectiveAnnual: round2((stadium.naming.annual || 0)
      * (stadium.naming.contract?.variant === 'aggressive'
        && !(state?.playoffs?.seeds ?? []).includes(team?.id) ? 0.85 : 1)),
    namingWeekly: round2(((stadium.naming.annual || 0)
      * (stadium.naming.contract?.variant === 'aggressive'
        && !(state?.playoffs?.seeds ?? []).includes(team?.id) ? 0.85 : 1)) / WEEKS_PER_SEASON),
    ...facilityFactors(facilities),
    blimp,
    blimpAnnual: blimp ? BLIMP.annualSponsor : 0,
    blimpWeekly: blimp ? round2(BLIMP.annualSponsor / WEEKS_PER_SEASON) : 0,
    constructionWeekly: stadium.project ? round2(stadium.project.weeklyCost || 0) : 0,
    closedBowl,
    roof,
    servicesCount: count,
    vipCount,
    trainingLevel: facilities.training,
    medicalLevel: facilities.medical,
  };
}

// Stima gratuita dei lavori: upgrade a prezzo pieno, demolizioni
// con piccolo rimborso (15% tribune, 10% servizi/strutture),
// così abbattere e ricostruire non diventa una zecca.
export function estimateProject(current, draftSectors, draftFacilities, draftExtras) {
  const stadium = current?.stadium ?? current ?? {};
  const fromSectors = normalizeSectors(stadium.sectors);
  const toSectors = normalizeSectors(draftSectors);
  const fromFacilities = normalizeFacilities(stadium.facilities);
  const toFacilities = normalizeFacilities(draftFacilities ?? stadium.facilities);
  const fromExtras = normalizeExtras(stadium.extras);
  const toExtras = normalizeExtras(draftExtras ?? stadium.extras);
  const validation = validateStadium(draftSectors);
  const errors = [...validation.errors];
  if (draftFacilities) {
    for (const facility of FACILITIES) {
      const level = draftFacilities[facility.id];
      if (level !== undefined && (!Number.isInteger(level) || level < 0 || level > 5)) {
        errors.push(`${facility.label}: livello da 0 a 5.`);
      }
    }
  }

  let cost = 0;
  let work = 0; // entità dei lavori, per la durata
  for (const sector of SECTORS) {
    const from = BUILD_VALUE[sector.kind][fromSectors[sector.id].type];
    const to = BUILD_VALUE[sector.kind][toSectors[sector.id].type];
    const diff = to - from;
    cost += diff >= 0 ? diff : diff * 0.15;
    work += Math.abs(diff);
    for (const service of SERVICES) {
      const had = fromSectors[sector.id].services.includes(service.id);
      const has = toSectors[sector.id].services.includes(service.id);
      if (has && !had) { cost += SERVICE_COST[service.id]; work += SERVICE_COST[service.id]; }
      if (had && !has) { cost -= SERVICE_COST[service.id] * 0.1; work += SERVICE_COST[service.id] * 0.5; }
    }
  }
  for (const facility of FACILITIES) {
    const factor = FACILITY_FACTOR[facility.id];
    const from = FACILITY_VALUE[fromFacilities[facility.id]] * factor;
    const to = FACILITY_VALUE[toFacilities[facility.id]] * factor;
    const diff = to - from;
    cost += diff >= 0 ? diff : diff * 0.1;
    work += Math.abs(diff);
  }
  if (toExtras.blimp && !fromExtras.blimp) {
    cost += BLIMP.cost;
    work += BLIMP.cost;
  } else if (!toExtras.blimp && fromExtras.blimp) {
    // Vendita/dismissione: piccolo rimborso, come le strutture.
    cost -= BLIMP.cost * 0.1;
    work += BLIMP.cost * 0.5;
  }
  cost = round2(cost);
  const changed = work > 0;
  const weeks = changed ? clamp(Math.ceil(0.8 + Math.sqrt(work) * 1.15), 1, 18) : 0;
  return {
    cost,
    weeks,
    weeklyCost: cost > 0 && weeks ? round2(cost / weeks) : 0,
    valid: errors.length === 0,
    errors,
    changed,
    capacity: stadiumCapacity({ sectors: toSectors }),
    capacityDelta: stadiumCapacity({ sectors: toSectors }) - stadiumCapacity({ sectors: fromSectors }),
  };
}

function projectLabel(estimate) {
  if (estimate.capacityDelta > 2000) return 'Ampliamento dello stadio';
  if (estimate.capacityDelta < -2000) return 'Ridimensionamento dello stadio';
  return 'Ristrutturazione dello stadio';
}

// Avvia il cantiere (uno alla volta). NON addebita nulla: le
// finanze settimanali pagano weeklyCost finché dura. Se il saldo
// è <= 0 (soprattutto demolizioni) si applica subito, gratis.
export function startStadiumProject(state, team, draft) {
  const stadium = ensureStadium(state, team);
  if (!stadium) return { ok: false, error: 'Squadra non trovata.' };
  if (state.liveMatch) return { ok: false, error: 'Partita in corso: lavori bloccati fino a fine cronaca.' };
  if (stadium.project) {
    return { ok: false, error: 'C’è già un cantiere in corso: aspetta che finisca.' };
  }
  const draftSectors = draft?.sectors ?? draft;
  const draftFacilities = draft?.facilities ?? stadium.facilities;
  const draftExtras = draft?.extras ?? stadium.extras;
  const estimate = estimateProject(stadium, draftSectors, draftFacilities, draftExtras);
  if (!estimate.valid) return { ok: false, error: estimate.errors[0], errors: estimate.errors };
  if (!estimate.changed) return { ok: false, error: 'Nessuna modifica da realizzare.' };
  const pending = {
    sectors: normalizeSectors(draftSectors),
    facilities: normalizeFacilities(draftFacilities),
    extras: normalizeExtras(draftExtras),
  };
  if (estimate.cost <= 0) {
    stadium.sectors = pending.sectors;
    stadium.facilities = pending.facilities;
    stadium.extras = pending.extras;
    // Rimborso demolizione accreditato subito in cassa (il costo
    // negativo della stima è già il rimborso 15%/10%).
    const refund = Math.round(-estimate.cost * 100) / 100;
    if (refund > 0 && team.finance && Number.isFinite(team.finance.cash)) {
      team.finance.cash = Math.round((team.finance.cash + refund) * 100) / 100;
      team.finance.seasonIncome = Math.round(((team.finance.seasonIncome ?? 0) + refund) * 100) / 100;
      team.finance.ledger = [...(team.finance.ledger ?? []), {
        season: state.season, week: state.week ?? 0, phase: state.phase,
        label: 'Rimborso demolizione stadio', amount: refund, kind: 'stadio',
        cashAfter: team.finance.cash,
      }].slice(-80);
    }
    return { ok: true, applied: true, cost: estimate.cost, refund, weeks: 0, project: null };
  }
  // Credito limitato dichiarato: il costo totale non può portare
  // la cassa sotto −limite contrattuale. Progetti già avviati in
  // vecchi salvataggi restano validi (controllo solo all'avvio).
  if (team.finance && Number.isFinite(team.finance.cash)) {
    const creditLimit = constructionCreditLimit(state, team);
    if (team.finance.cash - estimate.cost < -creditLimit) {
      return {
        ok: false, creditLimit,
        error: `Credito cantieri insufficiente: costo ${estimate.cost.toLocaleString(currentLocale())} M€, cassa ${team.finance.cash.toLocaleString(currentLocale())} M€, limite di credito dichiarato ${creditLimit.toLocaleString(currentLocale())} M€ (cassa − costo non può scendere sotto −limite).`,
      };
    }
  }
  stadium.project = {
    label: cleanName(draft?.label, projectLabel(estimate)),
    weeksLeft: estimate.weeks,
    totalWeeks: estimate.weeks,
    weeklyCost: estimate.weeklyCost,
    cost: estimate.cost,
    pending,
  };
  return { ok: true, applied: false, cost: estimate.cost, weeks: estimate.weeks, project: stadium.project };
}

// Chiamata una volta a settimana: scala i cantieri e applica
// quelli finiti. Ritorna [{teamId, label}] dei completati.
export function advanceStadiumProjects(state) {
  ensureStadiums(state);
  const completed = [];
  for (const team of state?.teams ?? []) {
    const stadium = team.stadium;
    if (!stadium?.project) continue;
    stadium.project.weeksLeft -= 1;
    if (stadium.project.weeksLeft > 0) continue;
    stadium.sectors = clone(stadium.project.pending.sectors);
    stadium.facilities = clone(stadium.project.pending.facilities);
    stadium.extras = normalizeExtras(stadium.project.pending.extras ?? stadium.extras);
    completed.push({ teamId: team.id, label: stadium.project.label });
    stadium.project = null;
  }
  return completed;
}

export function setStadiumName(state, team, name) {
  const stadium = ensureStadium(state, team);
  if (!stadium) return false;
  const cleaned = cleanName(name, '');
  if (!cleaned) return false;
  stadium.customName = cleaned;
  // Con naming attivo il nome mostrato resta quello dello sponsor:
  // il nome personale torna quando lo sponsor viene tolto.
  if (!stadium.naming.offerId) stadium.name = cleaned;
  return true;
}

// Firma/uscita naming a contratto (3-5 anni sfasati). Uscita anticipata o
// cambio marchio/variante prima della scadenza: penale dichiarata
// sul residuo, addebitata in cassa. Ritorna true/false come prima.
export function chooseNaming(state, team, offerId, options = {}) {
  const stadium = ensureStadium(state, team);
  if (!stadium) return false;
  const season = seasonOf(state);
  if (offerId === null || offerId === undefined) {
    if (!stadium.naming.offerId) { stadium.name = stadium.customName; return true; }
    chargeCash(team, state, namingExitPenalty(state, team),
      'Penale uscita anticipata naming rights');
    stadium.naming = { offerId: null, annual: 0, contract: null };
    stadium.name = stadium.customName;
    return true;
  }
  const variantId = options.variant ?? 'standard';
  const offer = namingOffers(state, team)
    .find((item) => item.offerId === offerId && item.variant === variantId);
  if (!offer || !offer.eligible) return false;
  const current = stadium.naming;
  if (current.offerId === offerId && current.contract?.variant === variantId
    && current.contract.endSeason >= season) return true;
  if (current.offerId) {
    chargeCash(team, state, namingExitPenalty(state, team),
      'Penale uscita anticipata naming rights');
  }
  stadium.naming = {
    offerId: offer.offerId,
    name: offer.name,
    annual: offer.annual,
    contract: {
      startSeason: season,
      endSeason: season + offer.years - 1,
      years: offer.years,
      variant: offer.variant,
      penaltyRate: offer.penaltyRate,
      grace: false,
    },
  };
  stadium.name = `${offer.name} Stadium`;
  return true;
}

// Applica subito una scelta estetica: nessun costo, nessun
// cantiere e nessun effetto su atmosfera/incassi/vantaggio casa.
export function setStadiumAppearance(state, team, patch) {
  const stadium = ensureStadium(state, team);
  if (!stadium) return null;
  stadium.appearance = normalizeAppearance({ ...stadium.appearance, ...(patch ?? {}) });
  return stadium.appearance;
}

export function resetStadiumAppearance(state, team) {
  const stadium = ensureStadium(state, team);
  if (!stadium) return null;
  stadium.appearance = { ...DEFAULT_APPEARANCE };
  return stadium.appearance;
}
