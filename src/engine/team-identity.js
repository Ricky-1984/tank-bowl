// Identità visiva squadra: divise, caschi, monogramma, wordmark,
// capitano, titolo campione, numeri ritirati, lancio alternativa
// e mascotte (nome, archetipo, accessorio, posa, espressione,
// copricapo, manto, divisa, numero e taglia).
// Solo identità/economia merchandising dichiarata: nessun effetto
// su gameplay, morale, forma o probabilità di vittoria.
import { hashSeed } from '../utils/random.js';

export const KIT_TYPES = ['home', 'away', 'alternate'];
export const KIT_MODELS = [
  'classica',
  'maniche-strisce',
  'spalle-contrasto',
  'banda-diagonale',
  'pannelli-laterali',
  'retro',
  'numeri-spalle',
  'colletto-contrasto',
  'monocolore',
  'strisce-petto',
  'maniche-colorate',
  'gradiente',
];
export const KIT_COLLARS = ['v', 'girocollo', 'polo'];
export const KIT_SLEEVES = ['corta', 'lunga', 'senza-maniche'];
export const KIT_PANTS_STRIPES = ['singola', 'doppia', 'nessuna'];
export const KIT_SOCKS = ['squadra', 'bianche', 'strisce'];
export const HELMET_FINISHES = ['lucido', 'opaco', 'metallico'];
export const FACEMASK_STYLES = ['standard', 'griglia-fitta', 'aperta'];
export const NUMBER_FONTS = ['classico', 'universitario', 'moderno'];
export const WORDMARK_STYLES = ['classico', 'moderno', 'universitario', 'aggressivo'];
export const ALTERNATE_LAUNCH_COST = 6; // M€, addebitato dalle finanze.
// Mascotte: corpo comune + testa per archetipo, divisa a scelta
// (casa/trasferta/alternativa). 'auto' segue nome/logo squadra
// finché l'utente non sceglie. Solo identità, nessun bonus.
export const MASCOT_ARCHETYPES = [
  'feroce', 'agile', 'uccello', 'mitologica',
  'guerriero', 'robot', 'oggetto', 'natura',
  'marino', 'insetto', 'dinosauro', 'alieno',
];
export const MASCOT_ACCESSORIES = [
  'bandiera', 'pallone', 'megafono', 'tamburo', 'cartello',
  'sciarpa', 'guantoni', 'trofeo', 'nessuno',
];
export const MASCOT_POSES = [
  'saluto', 'esultanza', 'muscoli', 'corsa', 'ballo', 'carica', 'inchino',
];
export const MASCOT_EXPRESSIONS = [
  'sorridente', 'fiera', 'grintosa', 'determinata', 'stupita', 'ruggente',
];
export const MASCOT_HEADWEAR = [
  'nessuno', 'cappellino', 'fascia', 'occhiali',
  'casco', 'corona', 'cowboy', 'cuffia',
];
export const MASCOT_FUR_TONES = [
  'naturale', 'squadra', 'chiaro', 'scuro', 'bicolore', 'maculato', 'metallico',
];
export const MASCOT_KITS = ['casa', 'trasferta', 'alternativa'];
export const MASCOT_OUTFITS = ['divisa', 'allenamento', 'elegante', 'supereroe'];
export const MASCOT_BUILDS = ['atletica', 'massiccia', 'snella'];
export const MASCOT_FOOTWEAR = ['scarpe', 'stivali', 'pattini'];
export const MASCOT_SIZES = ['compatta', 'normale', 'gigante'];
export const MASCOT_ARCHETYPE_LABELS = {
  feroce: 'Animale feroce', agile: 'Animale agile', uccello: 'Uccello',
  mitologica: 'Creatura mitologica', guerriero: 'Guerriero',
  robot: 'Robot', oggetto: 'Oggetto', natura: 'Natura',
  marino: 'Animale marino', insetto: 'Insetto',
  dinosauro: 'Dinosauro', alieno: 'Alieno',
};

const HELMET_SHELLS = ['primary', 'accent', 'white', 'black'];
const HELMET_STRIPES = ['none', 'single', 'double'];
const FACEMASKS = ['accent', 'grey', 'black'];
const NUMBER_STYLES = ['solid', 'outline', 'shadow'];
const PANTS = ['primary', 'accent', 'white'];
const SPECIALISTS = new Set(['K', 'P', 'LS']);
const NUMBER_RANGES = {
  QB: [1, 19], RB: [20, 49], WR: [10, 89], TE: [40, 89], OL: [50, 79],
  DL: [50, 99], LB: [40, 59], CB: [20, 49], S: [20, 49], K: [1, 19], P: [1, 19], LS: [40, 59],
};
const HEX = /^#[0-9a-f]{6}$/i;

const pick = (items, seed, salt = 0) => items[Math.abs(seed + salt) % items.length];
const valid = (value, items, fallback) => (items.includes(value) ? value : fallback);
const safeColor = (value, fallback) => (HEX.test(value ?? '') ? value.toLowerCase() : fallback);

function teamSeed(team) {
  return hashSeed([
    team?.id, team?.city, team?.name, team?.color, team?.accent,
    team?.logo, team?.personality,
  ].filter(Boolean).join('|') || 'tank-bowl');
}

function defaultKit(team, type, seed) {
  if (team?.isUser || team?.id === 'user' || team?.personality === 'utente') {
    // Utente: classico e coerente tra le tre divise finché non cambia.
    return {
      model: type === 'alternate' ? 'spalle-contrasto' : 'classica',
      helmetShell: 'primary',
      helmetStripe: 'single',
      helmetLogo: true,
      facemask: 'grey',
      facemaskStyle: 'standard',
      helmetFinish: 'lucido',
      visor: false,
      collar: 'v',
      sleeves: 'corta',
      numberStyle: 'solid',
      numberFont: 'classico',
      pants: type === 'alternate' ? 'primary' : 'white',
      pantsStripe: 'singola',
      socks: 'squadra',
      ...(type === 'alternate' ? { colorSwap: false } : {}),
    };
  }
  const offset = { home: 0, away: 3, alternate: 5 }[type];
  const personality = String(team?.personality ?? '');
  const modelBias = {
    aggressiva: 'banda-diagonale',
    verticale: 'pannelli-laterali',
    difensiva: 'classica',
    fisica: 'spalle-contrasto',
    corsa: 'maniche-strisce',
    passaggio: 'retro',
    spendacciona: 'retro',
    ricostruzione: 'classica',
    equilibrata: 'maniche-strisce',
  }[personality];
  return {
    model: type === 'home' && modelBias && seed % 3 !== 0
      ? modelBias
      : pick(KIT_MODELS, Math.floor(seed / (offset + 7)), offset),
    helmetShell: pick(HELMET_SHELLS, Math.floor(seed / 11), offset),
    helmetStripe: pick(HELMET_STRIPES, Math.floor(seed / 17), offset),
    helmetLogo: (seed + offset) % 5 !== 0,
    facemask: pick(FACEMASKS, Math.floor(seed / 23), offset),
    facemaskStyle: pick(FACEMASK_STYLES, Math.floor(seed / 71), offset),
    helmetFinish: pick(HELMET_FINISHES, Math.floor(seed / 73), offset),
    visor: Math.abs(Math.floor(seed / 79) + offset) % 5 === 0,
    collar: pick(KIT_COLLARS, Math.floor(seed / 83), offset),
    sleeves: pick(KIT_SLEEVES, Math.floor(seed / 89), offset),
    numberStyle: pick(NUMBER_STYLES, Math.floor(seed / 29), offset),
    numberFont: pick(NUMBER_FONTS, Math.floor(seed / 97), offset),
    pants: pick(PANTS, Math.floor(seed / 31), offset),
    pantsStripe: pick(KIT_PANTS_STRIPES, Math.floor(seed / 101), offset),
    socks: pick(KIT_SOCKS, Math.floor(seed / 103), offset),
    ...(type === 'alternate' ? { colorSwap: false } : {}),
  };
}

function sanitizeKit(raw, fallback) {
  const kit = raw && typeof raw === 'object' ? raw : {};
  return {
    model: valid(kit.model, KIT_MODELS, fallback.model),
    helmetShell: valid(kit.helmetShell, HELMET_SHELLS, fallback.helmetShell),
    helmetStripe: valid(kit.helmetStripe, HELMET_STRIPES, fallback.helmetStripe),
    helmetLogo: typeof kit.helmetLogo === 'boolean' ? kit.helmetLogo : fallback.helmetLogo,
    facemask: valid(kit.facemask, FACEMASKS, fallback.facemask),
    facemaskStyle: valid(kit.facemaskStyle, FACEMASK_STYLES, fallback.facemaskStyle),
    helmetFinish: valid(kit.helmetFinish, HELMET_FINISHES, fallback.helmetFinish),
    visor: typeof kit.visor === 'boolean' ? kit.visor : fallback.visor,
    collar: valid(kit.collar, KIT_COLLARS, fallback.collar),
    sleeves: valid(kit.sleeves, KIT_SLEEVES, fallback.sleeves),
    numberStyle: valid(kit.numberStyle, NUMBER_STYLES, fallback.numberStyle),
    numberFont: valid(kit.numberFont, NUMBER_FONTS, fallback.numberFont),
    pants: valid(kit.pants, PANTS, fallback.pants),
    pantsStripe: valid(kit.pantsStripe, KIT_PANTS_STRIPES, fallback.pantsStripe),
    socks: valid(kit.socks, KIT_SOCKS, fallback.socks),
    ...(fallback.colorSwap !== undefined || kit.colorSwap !== undefined
      ? { colorSwap: kit.colorSwap === true }
      : {}),
  };
}

function defaultCaptainId(team) {
  const roster = Array.isArray(team?.roster) ? team.roster : [];
  const candidates = roster.filter((player) => !SPECIALISTS.has(player?.role));
  const pool = candidates.length ? candidates : roster;
  return [...pool].sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0]?.id ?? null;
}

// Archetipo e nome mascotte automatici da nome/logo squadra: le 32
// template sono coperte una a una, i nomi liberi dell'utente cadono
// sulle parole chiave (Gladiatori -> guerriero) o sul logo scelto.
const MASCOT_BY_TEAM_NAME = {
  Waves: 'natura', Rockets: 'oggetto', Flames: 'natura', Suns: 'natura',
  Legions: 'guerriero', Eagles: 'uccello', Frost: 'natura', Stags: 'agile',
  Bulls: 'feroce', Coyotes: 'agile', Stallions: 'agile', Oaks: 'natura',
  Sharks: 'marino', Anchors: 'oggetto', Navigators: 'guerriero',
  Corsairs: 'guerriero', Kraken: 'mitologica', Palms: 'natura',
  Dragons: 'mitologica', Comets: 'oggetto', Gorillas: 'feroce',
  Owls: 'uccello', Bison: 'feroce', Miners: 'guerriero', Rhinos: 'feroce',
  Hippos: 'feroce', Foxes: 'agile', Maples: 'natura', Storm: 'natura',
  Magma: 'natura', Royals: 'guerriero', Knights: 'guerriero',
};
const MASCOT_BY_NAME = [
  [/gorilla|bison|shark|squal|bull|toro|rhino|rinoceronte|hippo|ippopotamo|bear|orso|lions?|leone|tiger|tigre|wolf|lupo|coyote|panther|pantera|jaguar|giaguaro|boar|cinghiale|alligator|alligatore|viking|vichingh/i, 'feroce'],
  [/bee|ape|hornet|calabrone|wasp|vespa|ant|formica|beetle|scarabeo|spider|ragno|mantis|mantide/i, 'insetto'],
  [/dinosaur|dinosauro|raptor|velociraptor|triceratops|triceratopo|reptile|rettile|lizard|lucertola|gecko/i, 'dinosauro'],
  [/alien|alieno|martian|marziano|ufo|extraterrestrial|extraterrestre/i, 'alieno'],
  [/shark|squalo|dolphin|delfino|whale|balena|orca|octopus|polpo|squid|calamaro|seal|foca|turtle|tartaruga/i, 'marino'],
  [/fox|volpe|stag|cervo|stallion|cavallo|horse|mustang|rabbit|coniglio|cat|gatto|lynx|lince|deer|antelope|gazzella|ram|ariete|goat|capra/i, 'agile'],
  [/eagle|aquila|owl|gufo|hawk|falco|falcon|raven|corvo|cardinal|hawk|bird|uccello|pelican|pellicano|penguin|pinguino/i, 'uccello'],
  [/kraken|dragon|drago|phoenix|fenice|griffin|grifone|unicorn|unicorno|hydra|idra|titan|titano|monster|mostro|serpent|serpente|wyvern|pegasus|pegaso/i, 'mitologica'],
  [/legion|legionari|gladiator|gladiatori|corsair|corsari|pirate|pirati|knight|cavalieri|miners|minatori|royal|reali|navigator|navigatori|warrior|guerrieri|spartan|spartani|centurion|centurioni|vikings|raider|soldier|soldati|samurai|ninja|outlaw|banditi|cowboy|vaquero/i, 'guerriero'],
  [/robot|cyborg|android|androide|mech|bot|cyber|astro|cosmo|orbit|satellite/i, 'robot'],
  [/rocket|razzo|anchor|ancora|comet|cometa|jet|aereo|train|treno|hammer|martello|steel|acciaio|iron|ferro|shield|scudo|crown|corona|compass|bussola|star|stella/i, 'oggetto'],
  [/wave|onda|flame|fiamma|sun|sole|frost|ghiaccio|oak|quercia|palm|palma|storm|tempesta|magma|maple|acero|thunder|tuono|lightning|fulmine|river|fiume|mountain|montagna|forest|foresta|volcano|vulcano|tornado|hurricane|uragano|snow|neve|fire|fuoco/i, 'natura'],
];
const MASCOT_BY_LOGO = {
  '🦍': 'feroce', '🦬': 'feroce', '🐂': 'feroce', '🦏': 'feroce',
  '🦛': 'feroce', '🐻': 'feroce', '🦁': 'feroce', '🐯': 'feroce', '🐺': 'feroce',
  '🐊': 'feroce', '🐗': 'feroce',
  '🦊': 'agile', '🦌': 'agile', '🐴': 'agile', '🐰': 'agile', '🐱': 'agile',
  '🐐': 'agile', '🦈': 'marino', '🐬': 'marino', '🐳': 'marino', '🐙': 'marino',
  '🐝': 'insetto', '🐜': 'insetto', '🦖': 'dinosauro', '👽': 'alieno',
  '🦅': 'uccello', '🦉': 'uccello', '🦉‍': 'uccello', '🐦': 'uccello',
  '🦆': 'uccello', '🐧': 'uccello',
  '🐙': 'mitologica', '🐉': 'mitologica', '🦄': 'mitologica', '🐲': 'mitologica',
  '🛡️': 'guerriero', '⚔️': 'guerriero', '👑': 'guerriero', '⛏️': 'guerriero',
  '🧭': 'guerriero', '🏴': 'guerriero', '🪖': 'guerriero',
  '🤖': 'robot', '👾': 'robot',
  '🚀': 'oggetto', '⚓': 'oggetto', '☄️': 'oggetto', '⭐': 'oggetto',
  '🌊': 'natura', '🔥': 'natura', '☀️': 'natura', '❄️': 'natura',
  '🌲': 'natura', '🌴': 'natura', '⚡': 'natura', '🌋': 'natura', '🍁': 'natura',
};
const MASCOT_DEFAULT_NAMES = [
  [/gladiator|gladiatori/i, 'Gladio'],
  [/gorilla/i, 'Kong'],
  [/kraken/i, 'Krako'],
  [/dragon|drago/i, 'Drako'],
  [/shark|squal/i, 'Pinna'],
  [/eagle|aquila/i, 'Ala'],
  [/owl|gufo/i, 'Ulula'],
  [/fox|volpe/i, 'Volpino'],
  [/bison/i, 'Biso'],
  [/rocket|razzo/i, 'Razzo'],
  [/wave|onda/i, 'Ondina'],
  [/flame|fiamma|magma/i, 'Fiammetta'],
  [/legion/i, 'Legio'],
  [/knight|cavalieri/i, 'Sir Tank'],
  [/corsair|corsari/i, 'Capitan Tank'],
  [/miner|minatori/i, 'Piccone'],
  [/royal/i, 'Sua Maestà'],
  [/storm|tempesta/i, 'Tuono'],
  [/palm|palma/i, 'Palmino'],
  [/anchor|ancora/i, 'Ancora'],
  [/navigator/i, 'Bussola'],
  [/comet|cometa/i, 'Cometina'],
  [/sun|sole/i, 'Solino'],
  [/frost|ghiaccio/i, 'Gelo'],
  [/oak|quercia/i, 'Quercino'],
  [/maple|acero/i, 'Acerino'],
  [/bull|toro/i, 'Torello'],
  [/rhino/i, 'Rino'],
  [/hippo/i, 'Ippo'],
  [/stag|cervo/i, 'Cervino'],
  [/stallion|cavallo/i, 'Galoppo'],
  [/coyote/i, 'Coy'],
];
const MASCOT_ARCHETYPE_NAMES = {
  feroce: 'Bruto', agile: 'Scatto', uccello: 'Ala', mitologica: 'Mito',
  guerriero: 'Gladio', robot: 'Robo', oggetto: 'Tankino', natura: 'Natura',
  marino: 'Pinna', insetto: 'Ronzo', dinosauro: 'Rex', alieno: 'Zorg',
};

export function automaticMascotArchetype(team) {
  const lastWord = String(team?.name ?? '').trim().split(/\s+/).at(-1);
  if (MASCOT_BY_TEAM_NAME[lastWord]) return MASCOT_BY_TEAM_NAME[lastWord];
  const text = `${team?.city ?? ''} ${team?.name ?? ''}`;
  for (const [pattern, archetype] of MASCOT_BY_NAME) {
    if (pattern.test(text)) return archetype;
  }
  return MASCOT_BY_LOGO[team?.logo] ?? 'guerriero';
}

function defaultMascotName(team, archetype) {
  const text = `${team?.city ?? ''} ${team?.name ?? ''}`;
  for (const [pattern, name] of MASCOT_DEFAULT_NAMES) {
    if (pattern.test(text)) return name;
  }
  return MASCOT_ARCHETYPE_NAMES[archetype] ?? 'Tankino';
}

function sanitizeMascotName(value, fallback) {
  const clean = String(value ?? '')
    .replace(/[<>&"']/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
    .trim();
  return clean || fallback;
}

function sanitizeMascotNumber(value, fallback) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return fallback;
  return String(Math.max(0, Math.min(99, Number(digits)))).padStart(2, '0');
}

function sanitizeMascot(team, raw, seed, isUser) {
  const mascot = raw && typeof raw === 'object' ? raw : {};
  const archetypeChoice = mascot.archetype === 'auto'
    || MASCOT_ARCHETYPES.includes(mascot.archetype)
    ? mascot.archetype : 'auto';
  const resolvedArchetype = archetypeChoice === 'auto'
    ? automaticMascotArchetype(team) : archetypeChoice;
  return {
    name: sanitizeMascotName(mascot.name, defaultMascotName(team, resolvedArchetype)),
    archetype: archetypeChoice,
    accessory: valid(mascot.accessory, MASCOT_ACCESSORIES,
      isUser ? 'bandiera' : pick(MASCOT_ACCESSORIES, Math.floor(seed / 41))),
    pose: valid(mascot.pose, MASCOT_POSES,
      isUser ? 'saluto' : pick(MASCOT_POSES, Math.floor(seed / 43))),
    expression: valid(mascot.expression, MASCOT_EXPRESSIONS,
      isUser ? 'sorridente' : pick(MASCOT_EXPRESSIONS, Math.floor(seed / 47))),
    // CPU: varietà con misura, quasi sempre divisa casa, manto
    // naturale, nessun copricapo e taglia normale.
    headwear: valid(mascot.headwear, MASCOT_HEADWEAR,
      isUser || Math.abs(Math.floor(seed / 53)) % 10 < 6
        ? 'nessuno' : pick(MASCOT_HEADWEAR.slice(1), Math.floor(seed / 53))),
    furTone: valid(mascot.furTone, MASCOT_FUR_TONES,
      isUser || Math.abs(Math.floor(seed / 59)) % 10 < 7
        ? 'naturale' : pick(MASCOT_FUR_TONES.slice(1), Math.floor(seed / 59))),
    kit: valid(mascot.kit, MASCOT_KITS,
      isUser || Math.abs(Math.floor(seed / 61)) % 10 < 7 ? 'casa'
        : Math.abs(Math.floor(seed / 61)) % 10 < 9 ? 'alternativa' : 'trasferta'),
    outfit: valid(mascot.outfit, MASCOT_OUTFITS,
      isUser || Math.abs(Math.floor(seed / 107)) % 10 < 6
        ? 'divisa' : pick(MASCOT_OUTFITS.slice(1), Math.floor(seed / 107))),
    build: valid(mascot.build, MASCOT_BUILDS,
      isUser || Math.abs(Math.floor(seed / 109)) % 10 < 6
        ? 'atletica' : pick(MASCOT_BUILDS.slice(1), Math.floor(seed / 109))),
    footwear: valid(mascot.footwear, MASCOT_FOOTWEAR,
      isUser || Math.abs(Math.floor(seed / 113)) % 10 < 7
        ? 'scarpe' : pick(MASCOT_FOOTWEAR.slice(1), Math.floor(seed / 113))),
    size: valid(mascot.size, MASCOT_SIZES,
      isUser || Math.abs(Math.floor(seed / 67)) % 10 < 7
        ? 'normale' : pick(['compatta', 'gigante'], Math.floor(seed / 67))),
    number: sanitizeMascotNumber(mascot.number,
      isUser ? '00' : String(Math.abs(seed) % 100).padStart(2, '0')),
  };
}

// Mascotte risolta per rendering: archetipo effettivo (auto -> da
// nome/logo) più scelte salvate. Solo identità, nessun effetto.
export function mascotFor(team) {
  const identity = ensureTeamIdentity(team);
  const mascot = identity?.mascot ?? sanitizeMascot(team, {}, teamSeed(team), false);
  return {
    name: mascot.name,
    archetype: mascot.archetype === 'auto'
      ? automaticMascotArchetype(team) : mascot.archetype,
    archetypeChoice: mascot.archetype,
    accessory: mascot.accessory,
    pose: mascot.pose,
    expression: mascot.expression,
    headwear: mascot.headwear,
    furTone: mascot.furTone,
    kit: mascot.kit,
    outfit: mascot.outfit,
    build: mascot.build,
    footwear: mascot.footwear,
    size: mascot.size,
    number: mascot.number,
  };
}

// Completa/normalizza team.identity in place (vecchi salvataggi
// inclusi) preservando ogni scelta valida già salvata.
export function ensureTeamIdentity(team) {
  if (!team || typeof team !== 'object') return null;
  const seed = teamSeed(team);
  const raw = team.identity && typeof team.identity === 'object' ? team.identity : {};
  const rawKits = raw.kits && typeof raw.kits === 'object' ? raw.kits : {};
  const isUser = team.isUser || team.id === 'user' || team.personality === 'utente';
  const personalityStyle = {
    aggressiva: 'aggressivo', verticale: 'moderno', difensiva: 'classico',
    fisica: 'universitario', spendacciona: 'moderno', ricostruzione: 'classico',
  }[String(team.personality ?? '')];
  const defaultStyle = isUser
    ? 'classico'
    : (personalityStyle && seed % 3 !== 0 ? personalityStyle : pick(WORDMARK_STYLES, Math.floor(seed / 37)));
  const rosterIds = new Set((team.roster ?? []).map((player) => player?.id));
  const retiredNumbers = (Array.isArray(raw.retiredNumbers) ? raw.retiredNumbers : [])
    .filter((entry) => entry && Number.isInteger(entry.number))
    .filter((entry, index, all) => all.findIndex((other) => other.number === entry.number) === index)
    .map((entry) => ({
      number: entry.number,
      playerId: entry.playerId ?? null,
      playerName: String(entry.playerName ?? ''),
      season: Number.isFinite(entry.season) ? entry.season : null,
    }));
  // Normalizzazione in place con riferimenti stabili: editor e
  // anteprime tengono identity/kit in mano mentre ensure gira di
  // nuovo a ogni rendering, le modifiche non devono perdersi.
  const identity = raw;
  identity.kits = rawKits;
  for (const type of KIT_TYPES) {
    const clean = sanitizeKit(rawKits[type], defaultKit(team, type, seed));
    const kit = rawKits[type] && typeof rawKits[type] === 'object' ? rawKits[type] : {};
    Object.assign(kit, clean);
    if (clean.colorSwap === undefined) delete kit.colorSwap;
    identity.kits[type] = kit;
  }
  identity.monogramStyle = valid(raw.monogramStyle, WORDMARK_STYLES, defaultStyle);
  identity.wordmarkStyle = valid(raw.wordmarkStyle, WORDMARK_STYLES, defaultStyle);
  identity.captainId = rosterIds.has(raw.captainId) ? raw.captainId : defaultCaptainId(team);
  identity.championPatchSeason = Number.isFinite(raw.championPatchSeason)
    ? raw.championPatchSeason : null;
  if (Array.isArray(raw.retiredNumbers)) {
    raw.retiredNumbers.splice(0, raw.retiredNumbers.length, ...retiredNumbers);
    identity.retiredNumbers = raw.retiredNumbers;
  } else {
    identity.retiredNumbers = retiredNumbers;
  }
  if (!raw.alternateLaunch || typeof raw.alternateLaunch !== 'object') {
    identity.alternateLaunch = { season: null };
  } else if (!Number.isFinite(raw.alternateLaunch.season)) {
    identity.alternateLaunch.season = null;
  }
  // Mascotte in place con riferimento stabile, come i kit: l'editor
  // la tiene in mano mentre ensure gira a ogni rendering.
  const rawMascot = raw.mascot && typeof raw.mascot === 'object' ? raw.mascot : {};
  Object.assign(rawMascot, sanitizeMascot(team, rawMascot, seed, isUser));
  identity.mascot = rawMascot;
  // Numeri ritirati davvero fuori uso: chi arriva (draft, free
  // agency, scambio) con quel numero o con un duplicato viene
  // rinumerato nella fascia del ruolo. Il proprietario storico
  // conserva il suo finché è in rosa.
  const retiredOwner = new Map(retiredNumbers.map((entry) => [entry.number, entry.playerId]));
  const usedNumbers = new Set(retiredNumbers.map((entry) => entry.number));
  for (const player of [...(team.roster ?? []), ...(team.practiceSquad ?? [])]) {
    if (!player || typeof player !== 'object') continue;
    const ownsRetired = retiredOwner.get(player.number) === player.id;
    if (Number.isInteger(player.number) && (ownsRetired || !usedNumbers.has(player.number))) {
      usedNumbers.add(player.number);
      continue;
    }
    const [min, max] = NUMBER_RANGES[player.role] ?? [1, 99];
    let next = null;
    for (let value = min; value <= max; value++) if (!usedNumbers.has(value)) { next = value; break; }
    if (next === null) for (let value = 1; value <= 99; value++) if (!usedNumbers.has(value)) { next = value; break; }
    if (next !== null) { player.number = next; usedNumbers.add(next); }
  }
  team.identity = identity;
  return team.identity;
}

export function identityFor(team) {
  return ensureTeamIdentity(team);
}

export function kitFor(team, type = 'home') {
  const identity = ensureTeamIdentity(team);
  return identity?.kits[KIT_TYPES.includes(type) ? type : 'home'] ?? null;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readableOn(hex, candidates = ['#ffffff', '#111111']) {
  const base = luminance(safeColor(hex, '#006d77'));
  return [...candidates]
    .map((candidate) => {
      const lum = luminance(safeColor(candidate, '#ffffff'));
      const ratio = (Math.max(base, lum) + 0.05) / (Math.min(base, lum) + 0.05);
      return { candidate, ratio };
    })
    .sort((a, b) => b.ratio - a.ratio)[0].candidate;
}

// Colori concreti di una divisa: casa colori squadra, trasferta
// bianca con dettagli, alternativa invertita (colorSwap la riporta
// ai colori casa). Numero sempre leggibile sulla maglia.
export function resolvedKitColors(team, type = 'home') {
  const kitType = KIT_TYPES.includes(type) ? type : 'home';
  const kit = kitFor(team, kitType);
  const primary = safeColor(team?.color, '#006d77');
  const accent = safeColor(team?.accent, '#f26a21');
  let jersey = primary;
  let trim = accent;
  if (kitType === 'away') {
    jersey = '#ffffff';
    trim = primary;
  } else if (kitType === 'alternate' && !kit.colorSwap) {
    jersey = accent;
    trim = primary;
  }
  const shell = {
    primary, accent, white: '#ffffff', black: '#16181d',
  }[kit.helmetShell];
  const facemask = { accent, grey: '#9aa7b4', black: '#16181d' }[kit.facemask];
  const pants = kit.model === 'monocolore' ? jersey
    : { primary, accent, white: '#ffffff' }[kit.pants];
  const socks = kit.socks === 'bianche' ? '#ffffff' : trim;
  const number = readableOn(jersey, ['#ffffff', '#111111', trim]);
  return {
    type: kitType,
    primary,
    accent,
    jersey,
    trim,
    detail: kitType === 'away' ? accent : trim,
    helmet: shell,
    helmetShell: shell,
    helmetStripe: readableOn(shell, [accent, primary, '#ffffff', '#111111']),
    facemask,
    pants,
    socks,
    number,
    numberOutline: readableOn(number, [jersey, trim, '#111111', '#ffffff']),
  };
}

function colorDistance(a, b) {
  const rgb = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

const tooSimilar = (a, b) => colorDistance(a, b) < 95;

// Scelta divise partita: casa in home, ospite in away; in campo
// neutro la testa di serie migliore (seed più basso) veste home.
// forceAlternateTeamId forza l'alternativa di quella squadra. Se le
// maglie si confondono, la squadra non forzata (di norma l'ospite)
// passa alla prima alternativa leggibile.
export function matchKits(home, away, options = {}) {
  ensureTeamIdentity(home);
  ensureTeamIdentity(away);
  let homeType = 'home';
  let awayType = 'away';
  if (options.neutral
    && Number.isFinite(options.homeSeed) && Number.isFinite(options.awaySeed)
    && options.awaySeed < options.homeSeed) {
    homeType = 'away';
    awayType = 'home';
  }
  const forced = options.forceAlternateTeamId ?? null;
  if (forced && home?.id === forced) homeType = 'alternate';
  if (forced && away?.id === forced) awayType = 'alternate';

  const entry = (team, type) => ({ type, kit: kitFor(team, type), colors: resolvedKitColors(team, type) });
  let homeEntry = entry(home, homeType);
  let awayEntry = entry(away, awayType);
  if (tooSimilar(homeEntry.colors.jersey, awayEntry.colors.jersey)) {
    const switchAway = !(forced && away?.id === forced);
    const team = switchAway ? away : home;
    const fixed = switchAway ? homeEntry : awayEntry;
    const currentType = switchAway ? awayType : homeType;
    const candidates = ['alternate', 'away', 'home'].filter((type) => type !== currentType);
    const best = candidates
      .map((type) => entry(team, type))
      .sort((a, b) => colorDistance(b.colors.jersey, fixed.colors.jersey)
        - colorDistance(a.colors.jersey, fixed.colors.jersey))[0];
    if (best && !tooSimilar(best.colors.jersey, fixed.colors.jersey)) {
      if (switchAway) awayEntry = best;
      else homeEntry = best;
    }
  }
  return { home: homeEntry, away: awayEntry };
}

export function monogramFor(team) {
  const words = `${team?.city ?? ''} ${team?.name ?? ''}`
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (!words.length) return 'TB';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  // Città + nome: prima e ultima parola (Porto Azzurro Waves -> PW).
  return `${words[0][0]}${words.at(-1)[0]}`.toUpperCase();
}

export function wordmarkFor(team) {
  return `${team?.city ?? ''} ${team?.name ?? ''}`.trim() || 'Tank Bowl';
}

export function isCaptain(team, player) {
  if (!team || !player) return false;
  const identity = ensureTeamIdentity(team);
  const playerId = typeof player === 'object' ? player.id : player;
  return Boolean(playerId) && identity.captainId === playerId;
}

// Maglia più venduta stimata: overall, ruolo popolare, età nel
// pieno della carriera e risultati squadra. Solo merchandising.
export function bestSellingJersey(team) {
  const roster = Array.isArray(team?.roster) ? team.roster : [];
  if (!roster.length) return null;
  const roleBonus = {
    QB: 14, WR: 10, RB: 9, TE: 6, CB: 5, LB: 4, DL: 4, S: 3, OL: 1, K: 0, P: 0, LS: 0,
  };
  const wins = Number.isFinite(team.wins) ? team.wins : 0;
  const losses = Number.isFinite(team.losses) ? team.losses : 0;
  const teamBonus = Math.max(-4, Math.min(8, (wins - losses) * 0.7));
  const scored = roster.map((player) => {
    const age = Number.isFinite(player.age) ? player.age : 27;
    const ageBonus = age >= 23 && age <= 29 ? 5 : age < 23 ? 2 : Math.max(-6, 5 - (age - 29) * 1.5);
    const score = Math.round(((player.overall ?? 0) + (roleBonus[player.role] ?? 2)
      + ageBonus + teamBonus) * 10) / 10;
    return { player, number: player.number ?? null, score };
  }).sort((a, b) => b.score - a.score);
  return scored[0] ?? null;
}

// Spinta merchandising del lancio alternativa: stagione del lancio
// +18%, poi +12% e +6%, poi normale. Il costo è ALTERNATE_LAUNCH_COST.
export function alternateLaunchMultiplier(team, season) {
  const launch = ensureTeamIdentity(team)?.alternateLaunch?.season;
  if (!Number.isFinite(launch) || !Number.isFinite(season)) return 1;
  return { 0: 1.18, 1: 1.12, 2: 1.06 }[season - launch] ?? 1;
}

export function isNumberRetired(team, number) {
  return ensureTeamIdentity(team)?.retiredNumbers
    .some((entry) => entry.number === number) ?? false;
}

// Ritira un numero: snapshot nome/numero/stagione, mai duplicati.
// Restituisce la voce creata, o null se già ritirato/non valido.
export function retireNumber(team, player, season) {
  const identity = ensureTeamIdentity(team);
  if (!identity || !player || !Number.isInteger(player.number)) return null;
  if (isNumberRetired(team, player.number)) return null;
  const entry = {
    number: player.number,
    playerId: player.id ?? null,
    playerName: String(player.name ?? ''),
    season: Number.isFinite(season) ? season : null,
  };
  identity.retiredNumbers.push(entry);
  return entry;
}
