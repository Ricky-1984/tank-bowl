// Tema interfaccia: automatico (sistema), chiaro o scuro, più palette
// colore con nomi di stile inventati (nessun nome di squadra). Chiaro/scuro
// e palette sono indipendenti: ogni palette ha variante chiara e scura.
export const THEMES = ['auto', 'light', 'dark'];

export const COLOR_THEMES = [
  { id: 'brezza-oceanica', label: 'Brezza oceanica — aqua e arancio', primary: '#006d77', secondary: '#f26a21' },
  { id: 'vino-e-oro', label: 'Vino e oro — bordeaux e oro', primary: '#5a141f', secondary: '#ffb612' },
  { id: 'faro-atlantico', label: 'Faro atlantico — blu, rosso e bianco', primary: '#002244', secondary: '#c60c30' },
  { id: 'fiamma-dorata', label: 'Fiamma dorata — rosso e oro', primary: '#c8102e', secondary: '#ffb81c' },
  { id: 'cielo-dacciaio', label: 'Cielo d’acciaio — blu e argento', primary: '#003594', secondary: '#869397' },
  { id: 'foresta-dorata', label: 'Foresta dorata — verde e oro', primary: '#184d2b', secondary: '#ffb612' },
  { id: 'acciaio-e-oro', label: 'Acciaio e oro — nero e oro', primary: '#101820', secondary: '#ffb612' },
  { id: 'notte-dargento', label: 'Notte d’argento — nero e argento', primary: '#111111', secondary: '#a5acaf' },
  { id: 'laguna-di-mezzanotte', label: 'Laguna di mezzanotte — verde notte e argento', primary: '#004c54', secondary: '#a5acaf' },
  { id: 'baia-scarlatta', label: 'Baia scarlatta — rosso e oro', primary: '#aa0000', secondary: '#b3995d' },
  { id: 'ghiaccio-e-brace', label: 'Ghiaccio e brace — blu e rosso', primary: '#00338d', secondary: '#c60c30' },
  { id: 'aurora-viola', label: 'Aurora viola — viola e oro', primary: '#4f2683', secondary: '#ffc62f' },
  { id: 'canyon-al-tramonto', label: 'Canyon al tramonto — arancio e blu', primary: '#fb4f14', secondary: '#002244' },
  { id: 'velluto-antico', label: 'Velluto antico — nero e oro antico', primary: '#101820', secondary: '#d3bc8d' },
  { id: 'deserto-scarlatto', label: 'Deserto scarlatto — rosso e nero', primary: '#97233f', secondary: '#111111' },
  { id: 'brace-di-mezzanotte', label: 'Brace di mezzanotte — nero e rosso', primary: '#111111', secondary: '#a71930' },
  { id: 'ametista-notturna', label: 'Ametista notturna — viola e oro', primary: '#241773', secondary: '#9e7c0c' },
  { id: 'cascata-azzurra', label: 'Cascata azzurra — azzurro e nero', primary: '#0085ca', secondary: '#101820' },
  { id: 'lago-profondo', label: 'Lago profondo — blu notte e arancio', primary: '#0b162a', secondary: '#c83803' },
  { id: 'strisce-di-brace', label: 'Strisce di brace — arancio e nero', primary: '#fb4f14', secondary: '#111111' },
  { id: 'terra-bruciata', label: 'Terra bruciata — marrone e arancio', primary: '#311d00', secondary: '#ff3c00' },
  { id: 'argento-reale', label: 'Argento reale — blu e argento', primary: '#0076b6', secondary: '#b0b7bc' },
  { id: 'stella-del-sud', label: 'Stella del sud — blu notte e rosso', primary: '#03202f', secondary: '#a71930' },
  { id: 'ferro-di-cavallo', label: 'Ferro di cavallo — blu e bianco', primary: '#002c5f', secondary: '#ffffff' },
  { id: 'giungla-dorata', label: 'Giungla dorata — verde acqua e oro', primary: '#006778', secondary: '#d7a22a' },
  { id: 'fulmine-pastello', label: 'Fulmine pastello — azzurro e giallo', primary: '#0080c6', secondary: '#ffc20e' },
  { id: 'tramonto-reale', label: 'Tramonto reale — blu reale e oro', primary: '#003594', secondary: '#ffa300' },
  { id: 'grattacielo-blu', label: 'Grattacielo blu — blu e rosso', primary: '#0b2265', secondary: '#a71930' },
  { id: 'verde-metropoli', label: 'Verde metropoli — verde e bianco', primary: '#125740', secondary: '#ffffff' },
  { id: 'pioggia-neon', label: 'Pioggia neon — blu notte e verde lime', primary: '#002244', secondary: '#69be28' },
  { id: 'vela-rossa', label: 'Vela rossa — rosso e peltro', primary: '#d50a0a', secondary: '#34302b' },
  { id: 'fiume-dacciaio', label: 'Fiume d’acciaio — blu notte e celeste', primary: '#0c2340', secondary: '#4b92db' },
];

// Vecchi id palette (nomi squadra) dei salvataggi precedenti: migrati ai
// nuovi nomi di stile senza perdere la scelta dell'utente.
const LEGACY_PALETTES = {
  waves: 'brezza-oceanica',
  commanders: 'vino-e-oro',
  patriots: 'faro-atlantico',
  chiefs: 'fiamma-dorata',
  cowboys: 'cielo-dacciaio',
  packers: 'foresta-dorata',
  steelers: 'acciaio-e-oro',
  raiders: 'notte-dargento',
  eagles: 'laguna-di-mezzanotte',
  niners: 'baia-scarlatta',
  bills: 'ghiaccio-e-brace',
  vikings: 'aurora-viola',
  broncos: 'canyon-al-tramonto',
  saints: 'velluto-antico',
};

export function normalizeTheme(theme) {
  return THEMES.includes(theme) ? theme : 'auto';
}

export function normalizeColorTheme(palette) {
  const migrated = LEGACY_PALETTES[palette] ?? palette;
  return COLOR_THEMES.some((item) => item.id === migrated) ? migrated : 'brezza-oceanica';
}

export function colorThemeLabel(palette) {
  return COLOR_THEMES.find((item) => item.id === normalizeColorTheme(palette)).label;
}

// Palette successiva (ciclo completo), usata dai test e come fallback.
export function nextColorTheme(palette) {
  const index = COLOR_THEMES.findIndex((item) => item.id === normalizeColorTheme(palette));
  return COLOR_THEMES[(index + 1) % COLOR_THEMES.length].id;
}

export function resolveTheme(theme, prefersDark = false) {
  const normalized = normalizeTheme(theme);
  if (normalized !== 'auto') return normalized;
  return prefersDark ? 'dark' : 'light';
}

export function toggledTheme(theme, prefersDark = false) {
  return resolveTheme(theme, prefersDark) === 'dark' ? 'light' : 'dark';
}

export function applyTheme(theme, root = globalThis.document?.documentElement) {
  const normalized = normalizeTheme(theme);
  if (root) root.dataset.theme = normalized;
  return normalized;
}

export function applyColorTheme(palette, root = globalThis.document?.documentElement) {
  const normalized = normalizeColorTheme(palette);
  if (root) root.dataset.palette = normalized;
  return normalized;
}
