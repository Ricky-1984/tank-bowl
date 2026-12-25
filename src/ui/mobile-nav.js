// Shell mobile a 5 aree (≤859px): Oggi, Squadra, Partita, Club, Lega.
// Due modalità con switch, stesse pagine e rotte:
// - Diretto: l'area apre subito l'ultima sezione usata, segmento in alto.
// - Schede: l'area apre un hub con grandi schede; ritoccare l'area
//   da una sezione riporta all'hub.
// La preferenza è del dispositivo (localStorage), non della carriera:
// import/export e desktop non la cambiano. Default: Diretto.
export const MOBILE_MENU_MODES = ['diretto', 'schede'];
export const MOBILE_MENU_STORAGE_KEY = 'tank-bowl-mobile-menu-v1';

export const MOBILE_AREAS = [
  {
    id: 'oggi', label: 'Oggi', icon: '🏠',
    sections: [
      ['home', 'Panoramica', '🏠', 'Prossima partita e cose da fare'],
      ['inbox', 'Messaggi', '✉️', 'Novità, rapporti e scadenze'],
    ],
  },
  {
    id: 'squadra', label: 'Squadra', icon: '👥',
    sections: [
      ['rosa', 'Rosa', '👥', 'Giocatori, ruoli e contratti'],
      ['tattiche', 'Tattiche', '📋', 'Formazione e piano gara'],
      ['allenamento', 'Allenamento', '🏋️', 'Settimana e condizione'],
    ],
  },
  {
    id: 'partita', label: 'Partita', icon: '🏈',
    sections: [['partita', 'Partita', '🏈', 'Cronaca e box score']],
  },
  {
    id: 'club', label: 'Club', icon: '🔁',
    sections: [
      ['mercato', 'Mercato', '🔁', 'Draft, free agency e scambi'],
      ['finanze', 'Finanze', '💶', 'Cap, contratti e cassa'],
      ['stadio', 'Stadio', '🏟️', 'Tribune, servizi e sponsor'],
    ],
  },
  {
    id: 'lega', label: 'Lega', icon: '🏆',
    sections: [
      ['lega', 'Classifica', '🏆', 'Division, Conference e calendario'],
      ['statistiche', 'Statistiche', '📊', 'Leader e numeri della lega'],
      ['storia', 'Storia', '🏅', 'Albo d’oro e cronologia'],
    ],
  },
];

// Pagine che vivono dentro una sezione dell'area (Storia raggruppa
// Albo d'oro e Cronologia; Impostazioni resta fuori dalle aree,
// raggiungibile dall'ingranaggio in header).
const PAGE_AREA = {
  home: 'oggi', inbox: 'oggi',
  rosa: 'squadra', tattiche: 'squadra', allenamento: 'squadra',
  partita: 'partita',
  mercato: 'club', finanze: 'club', stadio: 'club',
  lega: 'lega', statistiche: 'lega', albo: 'lega', cronologia: 'lega', storia: 'lega',
};
const PAGE_SECTION = { albo: 'storia', cronologia: 'storia' };

export function normalizeMobileMenuMode(mode) {
  return MOBILE_MENU_MODES.includes(mode) ? mode : 'diretto';
}

export function loadMobileMenuMode(storage = globalThis.localStorage) {
  try {
    return normalizeMobileMenuMode(storage?.getItem(MOBILE_MENU_STORAGE_KEY));
  } catch {
    return 'diretto';
  }
}

export function saveMobileMenuMode(mode, storage = globalThis.localStorage) {
  const normalized = normalizeMobileMenuMode(mode);
  try {
    storage?.setItem(MOBILE_MENU_STORAGE_KEY, normalized);
  } catch { /* preferenza non salvabile: resta valida per la sessione */ }
  return normalized;
}

export function mobileArea(areaId) {
  return MOBILE_AREAS.find((area) => area.id === areaId) ?? null;
}

export function areaForPage(pageId) {
  return PAGE_AREA[pageId] ?? null;
}

export function sectionForPage(pageId) {
  return PAGE_SECTION[pageId] ?? pageId;
}

// Destinazione del tocco sull'area nella barra inferiore.
// Diretto: ultima sezione usata (o la prima dell'area).
// Schede: hub dell'area; Partita è una sezione sola, va diretta.
export function areaHref(areaId, mode, lastSectionByArea = {}) {
  const area = mobileArea(areaId);
  if (!area) return '#/home';
  if (normalizeMobileMenuMode(mode) === 'schede' && area.sections.length > 1) {
    return `#/menu/${area.id}`;
  }
  const last = lastSectionByArea[area.id];
  const section = area.sections.some(([id]) => id === last) ? last : area.sections[0][0];
  return `#/${section}`;
}
