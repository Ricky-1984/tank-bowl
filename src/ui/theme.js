// Tema interfaccia: automatico (sistema), chiaro o scuro, più palette
// colore ispirate agli abbinamenti NFL (senza nomi/loghi ufficiali nel CSS:
// le etichette dicono solo "ispirato a"). Chiaro/scuro e palette sono
// indipendenti: ogni palette ha una variante chiara e una scura in CSS.
export const THEMES = ['auto', 'light', 'dark'];

export const COLOR_THEMES = [
  { id: 'waves', label: 'Waves — aqua e arancio', primary: '#006d77', secondary: '#f26a21' },
  { id: 'commanders', label: 'Ispirato ai Commanders — bordeaux e oro', primary: '#5a141f', secondary: '#ffb612' },
  { id: 'patriots', label: 'Ispirato ai Patriots — blu, rosso e bianco', primary: '#002244', secondary: '#c60c30' },
  { id: 'chiefs', label: 'Ispirato ai Chiefs — rosso e oro', primary: '#c8102e', secondary: '#ffb81c' },
  { id: 'cowboys', label: 'Ispirato ai Cowboys — blu e argento', primary: '#003594', secondary: '#869397' },
  { id: 'packers', label: 'Ispirato ai Packers — verde e oro', primary: '#184d2b', secondary: '#ffb612' },
  { id: 'steelers', label: 'Ispirato agli Steelers — nero e oro', primary: '#101820', secondary: '#ffb612' },
  { id: 'raiders', label: 'Ispirato ai Raiders — nero e argento', primary: '#111111', secondary: '#a5acaf' },
  { id: 'eagles', label: 'Ispirato agli Eagles — verde notte e argento', primary: '#004c54', secondary: '#a5acaf' },
  { id: 'niners', label: 'Ispirato ai 49ers — rosso e oro', primary: '#aa0000', secondary: '#b3995d' },
  { id: 'bills', label: 'Ispirato ai Bills — blu e rosso', primary: '#00338d', secondary: '#c60c30' },
  { id: 'vikings', label: 'Ispirato ai Vikings — viola e oro', primary: '#4f2683', secondary: '#ffc62f' },
  { id: 'broncos', label: 'Ispirato ai Broncos — arancio e blu', primary: '#fb4f14', secondary: '#002244' },
  { id: 'saints', label: 'Ispirato ai Saints — nero e oro antico', primary: '#101820', secondary: '#d3bc8d' },
];

export function normalizeTheme(theme) {
  return THEMES.includes(theme) ? theme : 'auto';
}

export function normalizeColorTheme(palette) {
  return COLOR_THEMES.some((item) => item.id === palette) ? palette : 'waves';
}

export function colorThemeLabel(palette) {
  return COLOR_THEMES.find((item) => item.id === normalizeColorTheme(palette)).label;
}

// Palette successiva per il tasto rapido in header (ciclo completo).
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
