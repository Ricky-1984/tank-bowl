// Avvio e routing multipagina (hash). Mobile: barra inferiore + Altro.
// Desktop: sidebar sinistra a tutta altezza, a scomparsa con hamburger.
import { createCareer } from '../state/game-state.js';
import { loadGame, saveGame } from '../state/save-load.js';
import { renderHome } from './pages/home.js';
import { renderRoster } from './pages/roster.js';
import { renderPlayer } from './pages/player.js';
import { renderLeague } from './pages/league.js';
import { renderMatch } from './pages/match.js';
import { renderStatistics } from './pages/statistics.js';
import { renderHallOfFame } from './pages/hall-of-fame.js';
import { renderTactics } from './pages/tactics.js';
import { renderTraining } from './pages/training.js';
import { ensureSeason } from '../engine/season.js';
import { renderSettings } from './pages/settings.js';
import { placeholderPage } from './pages/placeholder.js';
import { COLOR_THEMES, applyColorTheme, applyTheme, colorThemeLabel, normalizeColorTheme, normalizeTheme, resolveTheme, toggledTheme } from './theme.js';
import { applySidebar, loadSidebar, saveSidebar, toggledSidebar } from './sidebar.js';

const PAGES = [
  ['home', 'Home', '🏠', renderHome],
  ['rosa', 'Rosa', '👥', renderRoster],
  ['tattiche', 'Tattiche', '📋', renderTactics],
  ['allenamento', 'Allenamento', '🏋️', renderTraining],
  ['mercato', 'Mercato', '🔁', placeholderPage('Mercato', 'Free agency unica dopo il draft, scambi con scelte future e protezione top-3 sulle prime scelte.')],
  ['finanze', 'Finanze', '💶', placeholderPage('Finanze', 'Budget libero: biglietti, merchandising, premi, sponsor, diritti TV, ristoranti e bar dello stadio.')],
  ['stadio', 'Stadio', '🏟️', placeholderPage('Stadio', 'Editor visuale dall’alto: 4 lati + 4 angoli, tribune e servizi per settore, capienza calcolata da te.')],
  ['lega', 'Lega', '🏆', renderLeague],
  ['partita', 'Partita', '🏈', renderMatch],
  ['statistiche', 'Statistiche', '📊', renderStatistics],
  ['albo', 'Albo d’oro', '🏅', renderHallOfFame],
  ['impostazioni', 'Impostazioni', '⚙️', renderSettings],
];
const MOBILE_MAIN = ['home', 'rosa', 'partita', 'lega'];

let state = ensureSeason(loadGame() ?? createCareer());
// Salvataggi vecchi o importati possono non avere tutte le impostazioni.
state.settings = { animations: true, theme: 'auto', colorTheme: 'brezza-oceanica', ...(state.settings ?? {}) };
state.settings.theme = normalizeTheme(state.settings.theme);
state.settings.colorTheme = normalizeColorTheme(state.settings.colorTheme);
applyTheme(state.settings.theme);
applyColorTheme(state.settings.colorTheme);

// Icona sole/luna in header: alterna chiaro/scuro e resta sincronizzata
// con la scelta Automatico/Chiaro/Scuro in Impostazioni.
const themeToggle = document.querySelector('#theme-toggle');
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
function syncThemeToggle() {
  if (!themeToggle) return;
  const effective = resolveTheme(state.settings.theme, systemDark.matches);
  const toDark = effective !== 'dark';
  themeToggle.querySelector('.theme-toggle-icon').textContent = toDark ? '🌙' : '☀️';
  const label = toDark ? 'Passa al tema scuro' : 'Passa al tema chiaro';
  themeToggle.setAttribute('aria-label', label);
  themeToggle.title = label;
  themeToggle.setAttribute('aria-pressed', String(effective === 'dark'));
  // Se la pagina Impostazioni è aperta, allinea anche la select.
  const themeSelect = document.querySelector('select[name="theme"]');
  if (themeSelect) themeSelect.value = state.settings.theme;
  syncPaletteToggle();
}
const paletteToggle = document.querySelector('#palette-toggle');
function syncPaletteToggle() {
  if (!paletteToggle) return;
  const current = colorThemeLabel(state.settings.colorTheme);
  const label = `Scegli la palette colori. Attuale: ${current}`;
  paletteToggle.setAttribute('aria-label', label);
  paletteToggle.title = label;
  document.querySelectorAll('input[name="colorTheme"]').forEach((input) => {
    input.checked = input.value === state.settings.colorTheme;
  });
  document.querySelectorAll('.palette-option').forEach((option) => {
    option.setAttribute('aria-checked', String(option.dataset.palette === state.settings.colorTheme));
  });
}
function setColorTheme(palette) {
  state.settings.colorTheme = applyColorTheme(palette);
  saveGame(state);
  syncPaletteToggle();
}
// Pannellino palette dall'header: scelta diretta con anteprima dei colori,
// senza ciclare una a una. Dialog nativo: focus trap ed Esc; alla chiusura
// il focus torna al tasto 🎨. Frecce/Home/Fine navigano le opzioni.
let palettePanel = null;
function openPalettePanel() {
  if (!palettePanel) {
    palettePanel = document.createElement('dialog');
    palettePanel.className = 'palette-panel';
    palettePanel.setAttribute('aria-labelledby', 'palette-panel-title');
    palettePanel.innerHTML = `
      <h2 id="palette-panel-title">Palette colori</h2>
      <p class="muted">Scegli uno stile: si applica subito, in chiaro e in scuro.</p>
      <div class="palette-grid" role="radiogroup" aria-label="Palette colori"></div>
      <div class="palette-panel-actions"><button type="button" class="button palette-panel-close">Chiudi</button></div>`;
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
      const options = [...palettePanel.querySelectorAll('.palette-option')];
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
  syncPaletteToggle();
  if (typeof palettePanel.showModal === 'function') palettePanel.showModal();
  else palettePanel.setAttribute('open', '');
  palettePanel.querySelector('.palette-option[aria-checked="true"]')?.focus();
}
paletteToggle?.addEventListener('click', openPalettePanel);
function setTheme(theme) {
  state.settings.theme = applyTheme(theme);
  saveGame(state);
  syncThemeToggle();
}
themeToggle?.addEventListener('click', () => {
  setTheme(toggledTheme(state.settings.theme, systemDark.matches));
});
// Con tema automatico, se il sistema cambia l'icona segue.
systemDark.addEventListener?.('change', syncThemeToggle);
syncThemeToggle();

const ctx = {
  get state() { return state; },
  save: () => saveGame(state),
  applyTheme: (theme) => setTheme(theme),
  applyColorTheme: (palette) => setColorTheme(palette),
  refresh: () => render(),
  replaceState(next) {
    state = ensureSeason(next);
    state.settings = { animations: true, theme: 'auto', colorTheme: 'brezza-oceanica', ...(state.settings ?? {}) };
    state.settings.theme = normalizeTheme(state.settings.theme);
    state.settings.colorTheme = normalizeColorTheme(state.settings.colorTheme);
    applyTheme(state.settings.theme);
    applyColorTheme(state.settings.colorTheme);
    saveGame(state);
    syncThemeToggle();
    render();
  },
};
ctx.save();

const nav = document.querySelector('#main-nav');
const main = document.querySelector('#page');
const moreButton = document.querySelector('#more-button');
const moreMenu = document.querySelector('#more-menu');

function navLink([id, label, icon]) {
  const link = document.createElement('a');
  link.href = `#/${id}`;
  link.dataset.page = id;
  link.innerHTML = `<span aria-hidden="true">${icon}</span><span>${label}</span>`;
  return link;
}
for (const page of PAGES) {
  nav.append(navLink(page));
  if (!MOBILE_MAIN.includes(page[0])) moreMenu.append(navLink(page));
}
moreButton.addEventListener('click', () => {
  const open = moreMenu.hidden;
  moreMenu.hidden = !open;
  moreButton.setAttribute('aria-expanded', String(open));
});

// Desktop: sidebar a tutta altezza a scomparsa con hamburger in header.
// Stato ricordato sul dispositivo; su mobile il pulsante e nascosto e
// resta la barra inferiore con Altro. Da chiusa la sidebar e inerte,
// cosi i link non restano raggiungibili da tastiera.
const menuToggle = document.querySelector('#menu-toggle');
const desktopLayout = window.matchMedia('(min-width: 860px)');
let sidebar = applySidebar(loadSidebar());
function syncSidebar() {
  const open = sidebar === 'open';
  const label = open ? 'Chiudi il menu' : 'Apri il menu';
  menuToggle?.setAttribute('aria-expanded', String(open));
  menuToggle?.setAttribute('aria-label', label);
  if (menuToggle) menuToggle.title = label;
  // Solo su desktop la sidebar chiusa va resa inerte: su mobile la stessa
  // nav e la barra inferiore e deve restare sempre usabile.
  const hiddenOnDesktop = desktopLayout.matches && !open;
  nav.inert = hiddenOnDesktop;
  if (hiddenOnDesktop) nav.setAttribute('aria-hidden', 'true');
  else nav.removeAttribute('aria-hidden');
}
desktopLayout.addEventListener?.('change', syncSidebar);
function setSidebar(value) {
  sidebar = applySidebar(saveSidebar(value));
  syncSidebar();
}
menuToggle?.addEventListener('click', () => setSidebar(toggledSidebar(sidebar)));
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || sidebar !== 'open') return;
  if (!desktopLayout.matches) return;
  setSidebar('closed');
  menuToggle?.focus();
});
syncSidebar();

function currentRoute() {
  const path = location.hash.replace('#/', '') || 'home';
  const [id, param] = path.split('/');
  if (id === 'squadra' && param) {
    return { id, label: 'Rosa squadra', navId: 'lega', renderPage: (root, context) => renderRoster(root, context, decodeURIComponent(param)) };
  }
  if (id === 'giocatore' && param) {
    return { id, label: 'Giocatore', navId: 'rosa', renderPage: (root, context) => renderPlayer(root, context, decodeURIComponent(param)) };
  }
  if (id === 'partita' && param) {
    return { id, label: 'Box score', navId: 'partita', renderPage: (root, context) => renderMatch(root, context, decodeURIComponent(param)) };
  }
  const page = PAGES.find(([pageId]) => pageId === id) ?? PAGES[0];
  return { id: page[0], label: page[1], navId: page[0], renderPage: page[3] };
}

function render() {
  // Cambiare pagina mette la cronaca in pausa e salva il punto esatto:
  // tornando in Partita si riprende dalla stessa azione, senza perdere nulla.
  if (globalThis.__tankBowlMatchPause) globalThis.__tankBowlMatchPause();
  if (globalThis.__tankBowlMatchTimer) {
    clearInterval(globalThis.__tankBowlMatchTimer);
    globalThis.__tankBowlMatchTimer = null;
  }
  const route = currentRoute();
  const unread = state.inbox?.filter((message) => !message.read).length ?? 0;
  for (const link of document.querySelectorAll('[data-page="home"]')) {
    const label = link.querySelector('span:last-child');
    if (label) label.textContent = unread ? `Home (${unread})` : 'Home';
    link.setAttribute('aria-label', unread ? `Home, ${unread} messaggi da leggere` : 'Home');
  }
  document.title = `${route.label} · Tank Bowl`;
  for (const link of document.querySelectorAll('[data-page]')) {
    if (link.dataset.page === route.navId) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  moreMenu.hidden = true;
  moreButton.setAttribute('aria-expanded', 'false');
  main.replaceChildren();
  route.renderPage(main, ctx);
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
render();
