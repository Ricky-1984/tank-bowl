// Shell mobile a 5 aree (≤859px): Oggi, Squadra, Partita, Club, Lega.
// Solo Schede (decisione di Riccardo 2026-12-26 dopo la prova sul
// telefono): l'area apre un hub con grandi schede, una per riga;
// ritoccare l'area da una sezione riporta all'hub. Partita, sezione
// unica, va diretta. La vecchia preferenza Diretto/Schede salvata
// sul dispositivo viene ripulita e ignorata.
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
// Ripulisce la vecchia preferenza Diretto/Schede: non serve più.
export function clearMobileMenuPreference(storage = globalThis.localStorage) {
  try { storage?.removeItem(MOBILE_MENU_STORAGE_KEY); } catch { /* niente da ripulire */ }
}

export function mobileArea(areaId) {
  return MOBILE_AREAS.find((area) => area.id === areaId) ?? null;
}

export function areaForPage(pageId) {
  return PAGE_AREA[pageId] ?? null;
}

// Destinazione del tocco sull'area nella barra inferiore: hub con
// le grandi schede; Partita è una sezione sola, va diretta.
export function areaHref(areaId) {
  const area = mobileArea(areaId);
  if (!area) return '#/home';
  return area.sections.length > 1 ? `#/menu/${area.id}` : `#/${area.sections[0][0]}`;
}
