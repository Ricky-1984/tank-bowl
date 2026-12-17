// Tema interfaccia: automatico (sistema), chiaro o scuro.
// Il valore viene salvato nelle impostazioni e applicato a <html data-theme>.
export const THEMES = ['auto', 'light', 'dark'];

export function normalizeTheme(theme) {
  return THEMES.includes(theme) ? theme : 'auto';
}

export function applyTheme(theme, root = globalThis.document?.documentElement) {
  const normalized = normalizeTheme(theme);
  if (root) root.dataset.theme = normalized;
  return normalized;
}
