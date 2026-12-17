// Menu laterale desktop: aperto o chiuso, scelta ricordata sul dispositivo.
// Su mobile non viene usato: resta la barra inferiore con Altro.
export const SIDEBAR_KEY = 'tank-bowl-sidebar';

export function normalizeSidebar(value) {
  return value === 'closed' ? 'closed' : 'open';
}

export function toggledSidebar(value) {
  return normalizeSidebar(value) === 'open' ? 'closed' : 'open';
}

export function loadSidebar(storage = globalThis.localStorage) {
  try {
    return normalizeSidebar(storage?.getItem(SIDEBAR_KEY));
  } catch {
    return 'open';
  }
}

export function saveSidebar(value, storage = globalThis.localStorage) {
  const normalized = normalizeSidebar(value);
  try {
    storage?.setItem(SIDEBAR_KEY, normalized);
  } catch {
    // Storage non disponibile: il menu funziona comunque per la sessione.
  }
  return normalized;
}

export function applySidebar(value, root = globalThis.document?.documentElement) {
  const normalized = normalizeSidebar(value);
  if (root) root.dataset.sidebar = normalized;
  return normalized;
}
