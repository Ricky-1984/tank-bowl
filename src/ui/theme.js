// Tema interfaccia: scuro (partenza consigliata) o chiaro, più palette
// colore con nomi di stile inventati (nessun nome di squadra). Chiaro/scuro
// e palette sono indipendenti: ogni palette ha variante chiara e scura.
export const THEMES = ['dark', 'light'];

export const COLOR_THEMES = [
  { id: 'brezza-oceanica', label: 'Brezza oceanica', primary: '#006d77', secondary: '#f26a21', chrome: { light: '#006d77', dark: '#0b4a56' } },
  { id: 'vino-e-oro', label: 'Vino e oro', primary: '#5a141f', secondary: '#ffb612', chrome: { light: '#5a141f', dark: '#4a101b' } },
  { id: 'faro-atlantico', label: 'Faro atlantico', primary: '#002244', secondary: '#c60c30', chrome: { light: '#002244', dark: '#001a38' } },
  { id: 'fiamma-dorata', label: 'Fiamma dorata', primary: '#c8102e', secondary: '#ffb81c', chrome: { light: '#a30d24', dark: '#7a0a1d' } },
  { id: 'cielo-dacciaio', label: 'Cielo d’acciaio', primary: '#003594', secondary: '#869397', chrome: { light: '#002a73', dark: '#00245f' } },
  { id: 'foresta-dorata', label: 'Foresta dorata', primary: '#184d2b', secondary: '#ffb612', chrome: { light: '#184d2b', dark: '#123d22' } },
  { id: 'acciaio-e-oro', label: 'Acciaio e oro', primary: '#101820', secondary: '#ffb612', chrome: { light: '#101820', dark: '#101820' } },
  { id: 'notte-dargento', label: 'Notte d’argento', primary: '#111111', secondary: '#a5acaf', chrome: { light: '#111111', dark: '#111111' } },
  { id: 'laguna-di-mezzanotte', label: 'Laguna di mezzanotte', primary: '#004c54', secondary: '#a5acaf', chrome: { light: '#004c54', dark: '#003a41' } },
  { id: 'baia-scarlatta', label: 'Baia scarlatta', primary: '#aa0000', secondary: '#b3995d', chrome: { light: '#8f0000', dark: '#6d0000' } },
  { id: 'ghiaccio-e-brace', label: 'Ghiaccio e brace', primary: '#00338d', secondary: '#c60c30', chrome: { light: '#002a73', dark: '#00245f' } },
  { id: 'aurora-viola', label: 'Aurora viola', primary: '#4f2683', secondary: '#ffc62f', chrome: { light: '#4f2683', dark: '#3d1c66' } },
  { id: 'canyon-al-tramonto', label: 'Canyon al tramonto', primary: '#fb4f14', secondary: '#002244', chrome: { light: '#7a2a08', dark: '#5c2005' } },
  { id: 'velluto-antico', label: 'Velluto antico', primary: '#101820', secondary: '#d3bc8d', chrome: { light: '#101820', dark: '#101820' } },
  { id: 'deserto-scarlatto', label: 'Deserto scarlatto', primary: '#97233f', secondary: '#111111', chrome: { light: '#5c1226', dark: '#450e1c' } },
  { id: 'brace-di-mezzanotte', label: 'Brace di mezzanotte', primary: '#111111', secondary: '#a71930', chrome: { light: '#1a0508', dark: '#140406' } },
  { id: 'ametista-notturna', label: 'Ametista notturna', primary: '#241773', secondary: '#9e7c0c', chrome: { light: '#17104d', dark: '#110c3a' } },
  { id: 'cascata-azzurra', label: 'Cascata azzurra', primary: '#0085ca', secondary: '#101820', chrome: { light: '#06344d', dark: '#04273a' } },
  { id: 'lago-profondo', label: 'Lago profondo', primary: '#0b162a', secondary: '#c83803', chrome: { light: '#0b162a', dark: '#081020' } },
  { id: 'strisce-di-brace', label: 'Strisce di brace', primary: '#fb4f14', secondary: '#111111', chrome: { light: '#3d1503', dark: '#2e1002' } },
  { id: 'terra-bruciata', label: 'Terra bruciata', primary: '#311d00', secondary: '#ff3c00', chrome: { light: '#311d00', dark: '#251600' } },
  { id: 'argento-reale', label: 'Argento reale', primary: '#0076b6', secondary: '#b0b7bc', chrome: { light: '#063a5c', dark: '#042c45' } },
  { id: 'stella-del-sud', label: 'Stella del sud', primary: '#03202f', secondary: '#a71930', chrome: { light: '#03202f', dark: '#021823' } },
  { id: 'ferro-di-cavallo', label: 'Ferro di cavallo', primary: '#002c5f', secondary: '#ffffff', chrome: { light: '#001a3a', dark: '#00142c' } },
  { id: 'giungla-dorata', label: 'Giungla dorata', primary: '#006778', secondary: '#d7a22a', chrome: { light: '#00333d', dark: '#00262e' } },
  { id: 'fulmine-pastello', label: 'Fulmine pastello', primary: '#0080c6', secondary: '#ffc20e', chrome: { light: '#06405f', dark: '#043047' } },
  { id: 'tramonto-reale', label: 'Tramonto reale', primary: '#003594', secondary: '#ffa300', chrome: { light: '#001f57', dark: '#001741' } },
  { id: 'grattacielo-blu', label: 'Grattacielo blu', primary: '#0b2265', secondary: '#a71930', chrome: { light: '#0b2265', dark: '#081a4c' } },
  { id: 'verde-metropoli', label: 'Verde metropoli', primary: '#125740', secondary: '#ffffff', chrome: { light: '#0a3527', dark: '#08281d' } },
  { id: 'pioggia-neon', label: 'Pioggia neon', primary: '#002244', secondary: '#69be28', chrome: { light: '#00142e', dark: '#000f22' } },
  { id: 'vela-rossa', label: 'Vela rossa', primary: '#d50a0a', secondary: '#34302b', chrome: { light: '#5c0505', dark: '#450404' } },
  { id: 'fiume-dacciaio', label: 'Fiume d’acciaio', primary: '#0c2340', secondary: '#4b92db', chrome: { light: '#0c2340', dark: '#091a30' } },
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
  // Vecchi salvataggi con 'auto' (o valori ignoti) migrano a Scuro:
  // è il tema di partenza consigliato. Chiaro resta una scelta esplicita.
  return THEMES.includes(theme) ? theme : 'dark';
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

export function resolveTheme(theme) {
  return normalizeTheme(theme);
}

export function toggledTheme(theme) {
  return resolveTheme(theme) === 'dark' ? 'light' : 'dark';
}

// Colore delle barre di sistema del telefono (stato in alto, gesti in
// basso): segue palette e tema scelti, come l'header, invece di restare
// sul verde acqua di partenza del meta/manifest statici.
export function browserChromeColor(palette, theme) {
  const item = COLOR_THEMES.find((entry) => entry.id === normalizeColorTheme(palette));
  return item.chrome[normalizeTheme(theme)];
}

// Manifest della palette/tema scelti: la barra gesti Android dell'app
// installata prende il colore dal theme_color del manifest con cui la
// WebAPK è stata creata/aggiornata, non dal meta theme-color (che guida
// solo la barra di stato in alto). Per questo ogni palette/tema ha il
// suo manifest in manifests/ (stesso id/start_url/scope risolti) e il
// link viene scambiato a ogni cambio: Chrome aggiorna la WebAPK e la
// barra in basso segue i colori scelti alla riapertura dell'app.
export function paletteManifestHref(palette, theme, language = globalThis.document?.documentElement?.lang) {
  const suffix = language === 'en' || language === 'es' ? `-${language}` : '';
  return `manifests/${normalizeColorTheme(palette)}-${normalizeTheme(theme)}${suffix}.webmanifest`;
}

export function syncBrowserChrome(root = globalThis.document?.documentElement) {
  const meta = root?.ownerDocument?.querySelector?.('meta[name="theme-color"]');
  if (meta) meta.content = browserChromeColor(root.dataset.palette, root.dataset.theme);
  const link = root?.ownerDocument?.querySelector?.('link[rel="manifest"]');
  if (link) link.href = paletteManifestHref(root.dataset.palette, root.dataset.theme);
}

export function applyTheme(theme, root = globalThis.document?.documentElement) {
  const normalized = normalizeTheme(theme);
  if (root) {
    root.dataset.theme = normalized;
    syncBrowserChrome(root);
  }
  return normalized;
}

export function applyColorTheme(palette, root = globalThis.document?.documentElement) {
  const normalized = normalizeColorTheme(palette);
  if (root) {
    root.dataset.palette = normalized;
    syncBrowserChrome(root);
  }
  return normalized;
}
