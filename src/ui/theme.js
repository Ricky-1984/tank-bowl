// Tema interfaccia: automatico (sistema), chiaro o scuro.
// Il valore viene salvato nelle impostazioni e applicato a <html data-theme>.
// L'icona in header (sole/luna) alterna chiaro/scuro in base al tema
// effettivo: con "auto" guarda la preferenza del sistema.
export const THEMES = ['auto', 'light', 'dark'];

export function normalizeTheme(theme) {
  return THEMES.includes(theme) ? theme : 'auto';
}

// Tema realmente mostrato: con auto decide il sistema.
export function resolveTheme(theme, prefersDark = false) {
  const normalized = normalizeTheme(theme);
  if (normalized !== 'auto') return normalized;
  return prefersDark ? 'dark' : 'light';
}

// Tema esplicito da impostare al tocco dell'icona: l'opposto di quello effettivo.
export function toggledTheme(theme, prefersDark = false) {
  return resolveTheme(theme, prefersDark) === 'dark' ? 'light' : 'dark';
}

export function applyTheme(theme, root = globalThis.document?.documentElement) {
  const normalized = normalizeTheme(theme);
  if (root) root.dataset.theme = normalized;
  return normalized;
}
