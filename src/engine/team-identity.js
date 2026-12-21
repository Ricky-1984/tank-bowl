// Identità visiva squadra: divise, caschi, monogramma, wordmark,
// capitano, patch campione, numeri ritirati e lancio alternativa.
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
];
export const WORDMARK_STYLES = ['classico', 'moderno', 'universitario', 'aggressivo'];
export const ALTERNATE_LAUNCH_COST = 6; // M€, addebitato dalle finanze.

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
      numberStyle: 'solid',
      pants: type === 'alternate' ? 'primary' : 'white',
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
    numberStyle: pick(NUMBER_STYLES, Math.floor(seed / 29), offset),
    pants: pick(PANTS, Math.floor(seed / 31), offset),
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
    numberStyle: valid(kit.numberStyle, NUMBER_STYLES, fallback.numberStyle),
    pants: valid(kit.pants, PANTS, fallback.pants),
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
  const pants = { primary, accent, white: '#ffffff' }[kit.pants];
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
