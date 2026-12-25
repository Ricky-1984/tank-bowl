// Avvio e routing multipagina (hash). Mobile: 5 aree (Oggi, Squadra,
// Partita, Club, Lega) con switch Diretto/Schede; niente menu Altro.
// Desktop: sidebar sinistra sempre visibile sotto l'header.
import { createCareer } from '../state/game-state.js';
import { loadGameAsync, saveGameAsync, saveSettingsMirror, isCareerSetupComplete } from '../state/save-load.js';
import { renderHome } from './pages/home.js';
import { renderInbox } from './pages/inbox.js';
import { renderRoster } from './pages/roster.js';
import { renderPlayer } from './pages/player.js';
import { renderLeague } from './pages/league.js';
import { renderMatch } from './pages/match.js';
import { renderStatistics } from './pages/statistics.js';
import { renderHallOfFame } from './pages/hall-of-fame.js';
import { renderTactics } from './pages/tactics.js';
import { renderTraining } from './pages/training.js';
import { renderMarket } from './pages/market.js';
import { renderFinances } from './pages/finances.js';
import { ensureSeason } from '../engine/season.js';
import { renderSettings } from './pages/settings.js';
import { registerServiceWorker } from './components/install-app.js';
import { renderStadium } from './pages/stadium.js';
import { COLOR_THEMES, applyColorTheme, applyTheme, colorThemeLabel, normalizeColorTheme, normalizeTheme } from './theme.js';
import { captureTabSelections, clearPreservedTabSelections } from './components/tabs.js';
import { openNewCareerDialog } from './components/new-career-dialog.js';
import { renderCareerHistory } from './pages/career-history.js';
import { searchGlobal } from '../engine/global-search.js';
import { formatDate } from '../engine/calendar.js';
import { continueDescription, runContinue } from './components/continue-button.js';
import {
  MOBILE_AREAS, areaForPage, areaHref, loadMobileMenuMode, mobileArea,
  normalizeMobileMenuMode, saveMobileMenuMode, sectionForPage,
} from './mobile-nav.js';

const PAGES = [
  ['home', 'Home', '🏠', renderHome],
  ['inbox', 'Inbox', '✉️', renderInbox],
  ['rosa', 'Rosa', '👥', renderRoster],
  ['tattiche', 'Tattiche', '📋', renderTactics],
  ['allenamento', 'Allenamento', '🏋️', renderTraining],
  ['mercato', 'Mercato', '🔁', renderMarket],
  ['finanze', 'Finanze', '💶', renderFinances],
  ['stadio', 'Stadio', '🏟️', renderStadium],
  ['lega', 'Lega', '🏆', renderLeague],
  ['partita', 'Partita', '🏈', renderMatch],
  ['statistiche', 'Statistiche', '📊', renderStatistics],
  ['albo', 'Albo d’oro', '🏅', renderHallOfFame],
  ['cronologia', 'Cronologia', '🕘', renderCareerHistory],
  ['impostazioni', 'Impostazioni', '⚙️', renderSettings],
];
// Modalità menu telefono (solo ≤859px): preferenza del dispositivo,
// default Diretto. Desktop invariato in entrambe le modalità.
let mobileMenuMode = loadMobileMenuMode();
const lastSectionByArea = {};

const loadedGame = await loadGameAsync();
const savedGame = isCareerSetupComplete(loadedGame) ? loadedGame : null;
let careerSetupComplete = Boolean(savedGame);
// Senza salvataggio lo stato provvisorio serve solo dietro la maschera:
// nome, logo, colori e cap non vengono preimpostati né salvati finché
// l'utente non li sceglie e conferma. setupComplete=false lo marca
// come non-carriera, così non può essere scambiato per un salvataggio.
let state = ensureSeason(savedGame ?? createCareer({ setupComplete: false }));
// Salvataggio IndexedDB asincrono e coalescente: azioni ravvicinate
// non accodano copie intere dello stato, ma l'ultima versione viene
// sempre scritta. Il mirror tema resta sincrono per il bootstrap.
let persistRunning = false;
let persistAgain = false;
async function persistState() {
  if (!careerSetupComplete) return;
  saveSettingsMirror(state);
  if (persistRunning) {
    persistAgain = true;
    return;
  }
  persistRunning = true;
  try {
    do {
      persistAgain = false;
      await saveGameAsync(state);
    } while (persistAgain && careerSetupComplete);
  } finally {
    persistRunning = false;
  }
}
window.addEventListener('pagehide', () => { void persistState(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void persistState();
});
// Salvataggi vecchi o importati possono non avere tutte le impostazioni.
state.settings = { theme: 'dark', colorTheme: 'brezza-oceanica', ...(state.settings ?? {}), animations: true };
state.settings.theme = normalizeTheme(state.settings.theme);
state.settings.colorTheme = normalizeColorTheme(state.settings.colorTheme);
applyTheme(state.settings.theme);
applyColorTheme(state.settings.colorTheme);

// Unico pulsante colori in header: apre la modale con tema
// Scuro (partenza consigliata)/Chiaro e palette, sincronizzata con Impostazioni.
const paletteToggle = document.querySelector('#palette-toggle');
const THEME_LABELS = { dark: 'Scuro', light: 'Chiaro' };
function syncAppearanceControls() {
  const themeSelect = document.querySelector('select[name="theme"]');
  if (themeSelect) themeSelect.value = state.settings.theme;
  document.querySelectorAll('.theme-option').forEach((option) => {
    option.setAttribute('aria-checked', String(option.dataset.theme === state.settings.theme));
  });
  document.querySelectorAll('input[name="colorTheme"]').forEach((input) => {
    input.checked = input.value === state.settings.colorTheme;
  });
  document.querySelectorAll('.palette-option').forEach((option) => {
    option.setAttribute('aria-checked', String(option.dataset.palette === state.settings.colorTheme));
  });
  document.querySelectorAll('.mobile-menu-option').forEach((option) => {
    option.setAttribute('aria-checked', String(option.dataset.mobileMenu === mobileMenuMode));
  });
  const mobileMenuSelect = document.querySelector('select[name="mobileMenuMode"]');
  if (mobileMenuSelect) mobileMenuSelect.value = mobileMenuMode;
  if (paletteToggle) {
    const label = `Aspetto e menu. Palette: ${colorThemeLabel(state.settings.colorTheme)}; tema: ${THEME_LABELS[state.settings.theme]}; menu telefono: ${mobileMenuMode === 'schede' ? 'Schede' : 'Diretto'}`;
    paletteToggle.setAttribute('aria-label', label);
    paletteToggle.title = label;
  }
}
function setColorTheme(palette) {
  state.settings.colorTheme = applyColorTheme(palette);
  persistState();
  syncAppearanceControls();
}
function setTheme(theme) {
  state.settings.theme = applyTheme(theme);
  persistState();
  syncAppearanceControls();
}
function setMobileMenuMode(mode) {
  mobileMenuMode = saveMobileMenuMode(normalizeMobileMenuMode(mode));
  syncAppearanceControls();
  // Da un hub Schede a Diretto si entra nell'ultima sezione dell'area;
  // dentro una sezione si resta esattamente lì, cambia solo la shell.
  const path = location.hash.replace('#/', '');
  const [id, param] = path.split('/');
  if (mobileMenuMode === 'diretto' && id === 'menu' && param) {
    location.hash = areaHref(param, 'diretto', lastSectionByArea);
    return;
  }
  render({ preserveUi: true });
}
// Modale colori dall'header: tema e palette con anteprima, applicati
// subito. Dialog nativo: focus trap ed Esc; alla chiusura il focus torna
// al tasto 🎨. Il Chiudi sta nell'intestazione fissa in alto, sempre
// visibile anche scorrendo la lista delle palette.
let palettePanel = null;
function openPalettePanel() {
  if (!palettePanel) {
    palettePanel = document.createElement('dialog');
    palettePanel.className = 'palette-panel';
    palettePanel.setAttribute('aria-labelledby', 'palette-panel-title');
    palettePanel.innerHTML = `
      <div class="palette-panel-header">
        <div>
          <h2 id="palette-panel-title">Aspetto e menu</h2>
          <p class="muted">Le scelte si applicano subito.</p>
        </div>
        <button type="button" class="button palette-panel-close">Chiudi</button>
      </div>
      <div class="palette-panel-body">
        <h3>Tema</h3>
        <div class="theme-options" role="radiogroup" aria-label="Tema">
          <button type="button" class="theme-option" data-theme="dark" role="radio"><span aria-hidden="true">🌙</span> Scuro</button>
          <button type="button" class="theme-option" data-theme="light" role="radio"><span aria-hidden="true">☀️</span> Chiaro</button>
        </div>
        <h3>Menu telefono</h3>
        <div class="theme-options mobile-menu-options" role="radiogroup" aria-label="Menu telefono">
          <button type="button" class="theme-option mobile-menu-option" data-mobile-menu="diretto" role="radio">Diretto<small>Apri subito la sezione</small></button>
          <button type="button" class="theme-option mobile-menu-option" data-mobile-menu="schede" role="radio">Schede<small>Prima le grandi schede</small></button>
        </div>
        <p class="muted">Vale solo sul telefono (schermi fino a 859px) e resta salvato su questo dispositivo.</p>
        <h3>Palette colori</h3>
        <div class="palette-grid" role="radiogroup" aria-label="Palette colori"></div>
      </div>`;
    palettePanel.querySelectorAll('.theme-option[data-theme]').forEach((option) => {
      option.addEventListener('click', () => setTheme(option.dataset.theme));
    });
    palettePanel.querySelectorAll('.mobile-menu-option').forEach((option) => {
      option.addEventListener('click', () => setMobileMenuMode(option.dataset.mobileMenu));
    });
    const grid = palettePanel.querySelector('.palette-grid');
    for (const palette of COLOR_THEMES) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'palette-option';
      option.dataset.palette = palette.id;
      option.setAttribute('role', 'radio');
      option.setAttribute('aria-checked', String(palette.id === state.settings.colorTheme));
      option.innerHTML = `<span class="palette-swatches" aria-hidden="true"><span style="background:${palette.primary}"></span><span style="background:${palette.secondary}"></span></span><span>${palette.label}</span>`;
      option.addEventListener('click', () => setColorTheme(palette.id));
      grid.append(option);
    }
    palettePanel.querySelector('.palette-panel-close').addEventListener('click', () => palettePanel.close());
    palettePanel.addEventListener('click', (event) => {
      if (event.target === palettePanel) palettePanel.close();
    });
    palettePanel.addEventListener('close', () => paletteToggle?.focus());
    palettePanel.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      const group = document.activeElement?.classList.contains('mobile-menu-option') ? '.mobile-menu-option'
        : document.activeElement?.classList.contains('theme-option') ? '.theme-option[data-theme]' : '.palette-option';
      const options = [...palettePanel.querySelectorAll(group)];
      const index = options.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0
        : event.key === 'End' ? options.length - 1
        : (index + (event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
      options[next].focus();
    });
    document.body.append(palettePanel);
  }
  syncAppearanceControls();
  if (typeof palettePanel.showModal === 'function') palettePanel.showModal();
  else palettePanel.setAttribute('open', '');
  palettePanel.scrollTop = 0;
  palettePanel.querySelector('.palette-panel-close')?.focus();
}
paletteToggle?.addEventListener('click', openPalettePanel);
syncAppearanceControls();

const ctx = {
  get state() { return state; },
  save: () => persistState(),
  applyTheme: (theme) => setTheme(theme),
  applyColorTheme: (palette) => setColorTheme(palette),
  get mobileMenuMode() { return mobileMenuMode; },
  applyMobileMenuMode: (mode) => setMobileMenuMode(mode),
  // Ridisegno dopo un'azione sulla stessa pagina: l'utente resta
  // dove stava (tab selezionata, scroll, modale aperta), non viene
  // riportato alla prima tab né in cima alla pagina.
  refresh: () => render({ preserveUi: true }),
  replaceState(next) {
    careerSetupComplete = isCareerSetupComplete(next);
    state = ensureSeason(next);
    state.settings = { theme: 'dark', colorTheme: 'brezza-oceanica', ...(state.settings ?? {}), animations: true };
    state.settings.theme = normalizeTheme(state.settings.theme);
    state.settings.colorTheme = normalizeColorTheme(state.settings.colorTheme);
    applyTheme(state.settings.theme);
    applyColorTheme(state.settings.colorTheme);
    persistState();
    syncAppearanceControls();
    render();
  },
};
if (savedGame) ctx.save();

// Unico Continua giornaliero in header, sempre a portata di mano:
// etichetta solo "Continua", dettaglio dell'azione in title/aria.
const headerContinue = document.querySelector('#header-continue');
function syncHeaderContinue() {
  if (!headerContinue) return;
  headerContinue.hidden = !careerSetupComplete;
  if (!careerSetupComplete) return;
  const liveMatch = Boolean(globalThis.__tankBowlMatchTimer);
  headerContinue.disabled = liveMatch;
  const description = liveMatch
    ? 'Continua non disponibile durante la cronaca'
    : continueDescription(state);
  headerContinue.title = description;
  headerContinue.setAttribute('aria-label', description);
}
headerContinue?.addEventListener('click', () => {
  if (!careerSetupComplete || headerContinue.disabled) return;
  runContinue(ctx);
  syncHeaderContinue();
});

const nav = document.querySelector('#main-nav');
const main = document.querySelector('#page');
const mobileNav = document.querySelector('#mobile-nav');
const mobileSegment = document.querySelector('#mobile-segment');

function navLink([id, label, icon]) {
  const link = document.createElement('a');
  link.href = `#/${id}`;
  link.dataset.page = id;
  link.innerHTML = `<span class="nav-icon" aria-hidden="true">${icon}</span><span class="nav-label">${label}</span><span class="nav-badge" hidden></span>`;
  return link;
}
for (const page of PAGES) nav.append(navLink(page));

// Barra inferiore mobile: cinque aree stabili, nessuna voce Altro.
// Le destinazioni cambiano con la modalità (Diretto/Schede) e con
// l'ultima sezione usata; badge messaggi sull'area Oggi.
const mobileAreaLinks = new Map();
for (const area of MOBILE_AREAS) {
  const link = document.createElement('a');
  link.dataset.area = area.id;
  link.innerHTML = `<span class="nav-icon" aria-hidden="true">${area.icon}</span><span class="nav-label">${area.label}</span><span class="nav-badge" hidden></span>`;
  mobileNav?.append(link);
  mobileAreaLinks.set(area.id, link);
}
function syncMobileNav(route, unread) {
  for (const area of MOBILE_AREAS) {
    const link = mobileAreaLinks.get(area.id);
    if (!link) continue;
    link.href = areaHref(area.id, mobileMenuMode, lastSectionByArea);
    const active = areaForPage(route.navId) === area.id
      || (route.id === 'menu' && route.areaId === area.id);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    const badge = link.querySelector('.nav-badge');
    if (badge) {
      const show = area.id === 'oggi' && unread > 0;
      badge.textContent = show ? String(unread) : '';
      badge.hidden = !show;
      badge.setAttribute('aria-hidden', 'true');
    }
    link.setAttribute('aria-label', area.id === 'oggi' && unread
      ? `Oggi, ${unread} nuovi messaggi da leggere` : area.label);
  }
}
// Segmento sezioni in alto, solo modalità Diretto e aree con più
// sezioni. In Schede si cambia sezione dall'hub (ritocco dell'area).
function syncMobileSegment(route) {
  if (!mobileSegment) return;
  mobileSegment.replaceChildren();
  const areaId = areaForPage(route.navId);
  const area = areaId ? mobileArea(areaId) : null;
  if (mobileMenuMode !== 'diretto' || !area || area.sections.length < 2
    || route.id === 'menu') {
    mobileSegment.hidden = true;
    return;
  }
  mobileSegment.hidden = false;
  mobileSegment.setAttribute('aria-label', `Sezioni ${area.label}`);
  for (const [id, label] of area.sections) {
    const link = document.createElement('a');
    link.href = `#/${id}`;
    link.textContent = label;
    if (sectionForPage(route.navId) === id) link.setAttribute('aria-current', 'page');
    mobileSegment.append(link);
  }
}
// Hub Schede: grandi schede una per riga, stesse rotte delle sezioni.
function renderMobileHub(root, context, areaId) {
  const area = mobileArea(areaId) ?? MOBILE_AREAS[0];
  const unread = context.state.inbox?.filter((message) => !message.read).length ?? 0;
  const heading = document.createElement('h2');
  heading.textContent = area.label;
  root.append(heading);
  const grid = document.createElement('div');
  grid.className = 'mobile-hub';
  for (const [id, label, icon, description] of area.sections) {
    const card = document.createElement('a');
    card.className = 'mobile-hub-card';
    card.href = `#/${id}`;
    const badge = id === 'inbox' && unread ? ` · ${unread} nuovi` : '';
    card.innerHTML = `<span class="mobile-hub-icon" aria-hidden="true"></span><span class="mobile-hub-text"><strong></strong><small></small></span><span aria-hidden="true">›</span>`;
    card.querySelector('.mobile-hub-icon').textContent = icon;
    card.querySelector('strong').textContent = `${label}${badge}`;
    card.querySelector('small').textContent = description;
    grid.append(card);
  }
  if (area.id === 'squadra') {
    const card = document.createElement('a');
    card.className = 'mobile-hub-card';
    card.href = '#/impostazioni';
    card.innerHTML = `<span class="mobile-hub-icon" aria-hidden="true">👕</span><span class="mobile-hub-text"><strong>Divise e identità</strong><small>Maglie, casco e monogramma</small></span><span aria-hidden="true">›</span>`;
    grid.append(card);
  }
  root.append(grid);
}
// Storia: Albo d'oro e Cronologia sotto un'unica sezione dell'area Lega.
function renderStoria(root) {
  const heading = document.createElement('h2');
  heading.textContent = 'Storia';
  root.append(heading);
  const grid = document.createElement('div');
  grid.className = 'mobile-hub';
  for (const [id, label, icon, description] of [
    ['albo', 'Albo d’oro', '🏅', 'Titoli, finali e leader storici'],
    ['cronologia', 'Cronologia', '🕘', 'Gli eventi della tua carriera'],
  ]) {
    const card = document.createElement('a');
    card.className = 'mobile-hub-card';
    card.href = `#/${id}`;
    card.innerHTML = `<span class="mobile-hub-icon" aria-hidden="true"></span><span class="mobile-hub-text"><strong></strong><small></small></span><span aria-hidden="true">›</span>`;
    card.querySelector('.mobile-hub-icon').textContent = icon;
    card.querySelector('strong').textContent = label;
    card.querySelector('small').textContent = description;
    grid.append(card);
  }
  root.append(grid);
}

let lastRouteId = 'home';
function currentRoute() {
  // Lo skip-link punta a #page: non è una rotta, resta la pagina corrente.
  if (location.hash === '#page') {
    const page = PAGES.find(([pageId]) => pageId === lastRouteId) ?? PAGES[0];
    return { id: page[0], label: page[1], navId: page[0], renderPage: page[3] };
  }
  const path = location.hash.replace('#/', '') || 'home';
  const [id, param] = path.split('/');
  if (id === 'menu' && param && mobileArea(param)) {
    const area = mobileArea(param);
    return { id, areaId: area.id, label: area.label, navId: area.sections[0][0], renderPage: (root, context) => renderMobileHub(root, context, area.id) };
  }
  if (id === 'storia') {
    return { id, label: 'Storia', navId: 'storia', renderPage: renderStoria };
  }
  if (id === 'squadra' && param) {
    return { id, label: 'Rosa squadra', navId: 'lega', renderPage: (root, context) => renderRoster(root, context, decodeURIComponent(param)) };
  }
  if (id === 'giocatore' && param) {
    return { id, label: 'Giocatore', navId: 'rosa', renderPage: (root, context) => renderPlayer(root, context, decodeURIComponent(param)) };
  }
  if (id === 'partita' && param) {
    return { id, label: 'Box score', navId: 'partita', renderPage: (root, context) => renderMatch(root, context, decodeURIComponent(param)) };
  }
  if (id === 'inbox' && param) {
    return { id, label: 'Inbox', navId: 'inbox', renderPage: (root, context) => renderInbox(root, context, decodeURIComponent(param)) };
  }
  const page = PAGES.find(([pageId]) => pageId === id) ?? PAGES[0];
  return { id: page[0], label: page[1], navId: page[0], renderPage: page[3] };
}

// Stato visivo da conservare quando la pagina si ridisegna dopo
// un'azione: tab selezionate, scroll di pagina e delle liste con
// scroll interno, modale aperta e focus quando l'elemento esiste ancora.
function captureUiState() {
  captureTabSelections(main);
  const scrolls = [];
  const counts = new Map();
  for (const node of main.querySelectorAll('*')) {
    const key = node.className || node.tagName;
    const occurrence = counts.get(key) ?? 0;
    counts.set(key, occurrence + 1);
    if (node.scrollTop > 0 || node.scrollLeft > 0) {
      scrolls.push({ key, occurrence, top: node.scrollTop, left: node.scrollLeft });
    }
  }
  const dialogs = [...main.querySelectorAll('dialog[open]')].map((dialog) => ({
    className: dialog.className,
    labelledBy: dialog.getAttribute('aria-labelledby'),
    top: dialog.scrollTop,
    bodyTop: dialog.querySelector('[class*="dialog-body"]')?.scrollTop ?? 0,
  }));
  const active = document.activeElement;
  return {
    x: window.scrollX,
    y: window.scrollY,
    scrolls,
    dialogs,
    focusLabel: active && main.contains(active)
      ? active.getAttribute?.('aria-label')
      : null,
    focusText: active && main.contains(active) && active.tagName === 'BUTTON'
      ? active.textContent.trim()
      : null,
  };
}

function restoreUiState(saved) {
  const counts = new Map();
  const byKey = new Map();
  for (const node of main.querySelectorAll('*')) {
    const key = node.className || node.tagName;
    const occurrence = counts.get(key) ?? 0;
    counts.set(key, occurrence + 1);
    byKey.set(`${key}#${occurrence}`, node);
  }
  for (const scroll of saved.scrolls) {
    const node = byKey.get(`${scroll.key}#${scroll.occurrence}`);
    if (node) { node.scrollTop = scroll.top; node.scrollLeft = scroll.left; }
  }
  let reopened = null;
  for (const savedDialog of saved.dialogs) {
    const dialog = [...main.querySelectorAll('dialog')].find((candidate) => (
      candidate.className === savedDialog.className
      && candidate.getAttribute('aria-labelledby') === savedDialog.labelledBy
      && !candidate.open
    ));
    if (!dialog) continue;
    try {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } catch { continue; }
    dialog.scrollTop = savedDialog.top;
    const body = dialog.querySelector('[class*="dialog-body"]');
    if (body) body.scrollTop = savedDialog.bodyTop;
    reopened = dialog;
  }
  window.scrollTo(saved.x, saved.y);
  if (reopened) {
    reopened.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
    return;
  }
  if (saved.focusLabel) {
    const matches = [...main.querySelectorAll('[aria-label]')]
      .filter((node) => node.getAttribute('aria-label') === saved.focusLabel && !node.disabled);
    if (matches.length === 1) {
      matches[0].focus({ preventScroll: true });
      return;
    }
  }
  if (saved.focusText) {
    const matches = [...main.querySelectorAll('button:not([disabled])')]
      .filter((node) => node.textContent.trim() === saved.focusText);
    if (matches.length === 1) {
      matches[0].focus({ preventScroll: true });
      return;
    }
  }
  main.focus({ preventScroll: true });
}

let setupDialogOpen = false;
function openSetupDialog() {
  if (careerSetupComplete || setupDialogOpen) return;
  setupDialogOpen = true;
  const dialog = openNewCareerDialog({
    allowCancel: false,
    onConfirm: (choice) => {
      setupDialogOpen = false;
      ctx.replaceState(createCareer({ ...choice, seed: `carriera-${Date.now()}`, setupComplete: true }));
      // Via il parametro della landing: da ora è una carriera vera.
      history.replaceState(null, '', `${location.pathname}#/home`);
      location.hash = '#/home';
    },
  });
  dialog.addEventListener('close', () => { setupDialogOpen = false; });
}

function render({ preserveUi = false } = {}) {
  // Cambiare pagina mette la cronaca in pausa e salva il punto esatto:
  // tornando in Partita si riprende dalla stessa azione, senza perdere nulla.
  if (globalThis.__tankBowlMatchPause) globalThis.__tankBowlMatchPause();
  if (globalThis.__tankBowlMatchTimer) {
    clearInterval(globalThis.__tankBowlMatchTimer);
    globalThis.__tankBowlMatchTimer = null;
  }
  const route = currentRoute();
  if (PAGES.some(([pageId]) => pageId === route.id)) lastRouteId = route.id;
  const unread = state.inbox?.filter((message) => !message.read).length ?? 0;
  for (const link of document.querySelectorAll('[data-page="inbox"]')) {
    const badge = link.querySelector('.nav-badge');
    if (badge) {
      badge.textContent = unread ? String(unread) : '';
      badge.hidden = !unread;
      badge.setAttribute('aria-hidden', 'true');
    }
    link.setAttribute('aria-label', unread ? `Inbox, ${unread} nuovi messaggi da leggere` : 'Inbox');
  }
  document.title = `${route.label} · Tank Bowl`;
  const headerDate = document.querySelector('#header-date');
  if (headerDate && state.calendar?.date) {
    headerDate.textContent = `📅 ${formatDate(state.calendar.date, { year: true })}${state.week > 0 ? ` · Settimana ${state.week}` : ' · Offseason'}`;
  }
  syncHeaderContinue();
  for (const link of document.querySelectorAll('[data-page]')) {
    if (link.dataset.page === route.navId) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const routeArea = areaForPage(route.navId);
  if (routeArea && route.id !== 'menu') {
    lastSectionByArea[routeArea] = sectionForPage(route.navId);
  }
  syncMobileNav(route, unread);
  syncMobileSegment(route);
  if (!careerSetupComplete) {
    // Niente gioco diretto senza scelta: dietro la maschera c'è solo
    // questo invito, mai una squadra preimpostata già giocabile.
    document.title = 'Crea la tua squadra · Tank Bowl';
    main.replaceChildren();
    const card = document.createElement('section');
    card.className = 'card';
    const heading = document.createElement('h2');
    heading.textContent = 'Crea la tua squadra';
    const text = document.createElement('p');
    text.textContent = 'Prima di giocare scegli nome, logo e colori. La posizione nella lega sarà casuale e resterà fissa per tutta la carriera; il salary cap è obbligatorio.';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button primary';
    button.textContent = 'Scegli nome, logo e colori';
    button.addEventListener('click', openSetupDialog);
    card.append(heading, text, button);
    main.append(card);
    main.focus({ preventScroll: true });
    return;
  }
  const headerContinueFocused = document.activeElement === headerContinue;
  const savedUi = preserveUi ? captureUiState() : null;
  main.replaceChildren();
  route.renderPage(main, ctx);
  // Le selezioni catturate valgono solo per questo ridisegno.
  clearPreservedTabSelections();
  if (savedUi) restoreUiState(savedUi);
  else {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  // Avanzando dall'header il focus resta sul Continua, così si può
  // premere di nuovo senza tornare col mouse o con Tab.
  if (headerContinueFocused && !headerContinue.hidden && !headerContinue.disabled
    && !document.querySelector('dialog[open]')) {
    headerContinue.focus({ preventScroll: true });
  }
}

window.addEventListener('hashchange', () => render());
render();
if (!careerSetupComplete) openSetupDialog();

// Ricerca globale in header (desktop): giocatore, squadra o notizia
// da ovunque, scorciatoia Ctrl/Cmd+K. Frecce + Invio da tastiera,
// Esc chiude; i risultati sono link veri (listbox/option).
const searchForm = document.querySelector('#global-search');
const searchInput = document.querySelector('#global-search-input');
const searchResults = document.querySelector('#global-search-results');
let searchItems = [];
let searchActive = -1;
function closeSearch() {
  if (!searchResults) return;
  searchResults.hidden = true;
  searchInput?.setAttribute('aria-expanded', 'false');
  searchInput?.removeAttribute('aria-activedescendant');
  searchActive = -1;
}
function renderSearch() {
  if (!searchInput || !searchResults) return;
  searchItems = searchGlobal(state, searchInput.value);
  searchActive = searchItems.length ? 0 : -1;
  searchResults.replaceChildren();
  if (searchInput.value.trim().length < 2) { closeSearch(); return; }
  if (!searchItems.length) {
    const empty = document.createElement('p');
    empty.className = 'global-search-empty';
    empty.textContent = 'Nessun risultato.';
    searchResults.append(empty);
  }
  searchItems.forEach((item, index) => {
    const link = document.createElement('a');
    link.id = `global-search-option-${index}`;
    link.className = 'global-search-option';
    link.href = item.href;
    link.setAttribute('role', 'option');
    link.setAttribute('aria-selected', String(index === searchActive));
    link.innerHTML = `<span aria-hidden="true"></span><span class="global-search-text"><strong></strong><small></small></span>`;
    link.children[0].textContent = item.icon;
    link.querySelector('strong').textContent = item.title;
    link.querySelector('small').textContent = item.detail;
    link.addEventListener('click', () => { closeSearch(); searchInput.value = ''; });
    searchResults.append(link);
  });
  searchResults.hidden = false;
  searchInput.setAttribute('aria-expanded', 'true');
  if (searchActive >= 0) searchInput.setAttribute('aria-activedescendant', `global-search-option-${searchActive}`);
}
function moveSearch(delta) {
  if (!searchItems.length) return;
  searchActive = (searchActive + delta + searchItems.length) % searchItems.length;
  searchResults.querySelectorAll('.global-search-option').forEach((option, index) => {
    option.setAttribute('aria-selected', String(index === searchActive));
    option.classList.toggle('is-active', index === searchActive);
  });
  searchInput.setAttribute('aria-activedescendant', `global-search-option-${searchActive}`);
}
searchForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  const item = searchItems[searchActive] ?? searchItems[0];
  if (item) { location.hash = item.href; closeSearch(); searchInput.value = ''; }
});
searchInput?.addEventListener('input', renderSearch);
searchInput?.addEventListener('focus', renderSearch);
searchInput?.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') { event.preventDefault(); moveSearch(1); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); moveSearch(-1); }
  else if (event.key === 'Escape') { closeSearch(); searchInput.blur(); }
});
document.addEventListener('click', (event) => {
  if (searchForm && !searchForm.contains(event.target)) closeSearch();
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    searchInput?.focus();
    searchInput?.select();
  }
});

// Ricerca mobile: icona in header, pannello a tutto schermo
// (stesso motore della ricerca desktop, niente Ctrl+K).
const searchToggle = document.querySelector('#search-toggle');
function setMobileSearch(open) {
  document.body.classList.toggle('search-open', open);
  searchToggle?.setAttribute('aria-expanded', String(open));
  if (open) { searchInput?.focus(); renderSearch(); }
  else closeSearch();
}
searchToggle?.addEventListener('click', () => {
  setMobileSearch(!document.body.classList.contains('search-open'));
});
searchResults?.addEventListener('click', () => setMobileSearch(false));
document.querySelector('#search-close')?.addEventListener('click', () => {
  setMobileSearch(false);
  searchToggle?.focus();
});
window.addEventListener('hashchange', () => setMobileSearch(false));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.body.classList.contains('search-open')) {
    setMobileSearch(false);
    searchToggle?.focus();
  }
});

// Service worker: precache completa per l'app installabile/offline,
// avviso (mai ricarica automatica) quando c'è una nuova versione.
registerServiceWorker();
