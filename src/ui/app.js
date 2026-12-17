// Avvio e routing multipagina (hash). Mobile: barra inferiore. Desktop: sidebar.
import { createCareer } from '../state/game-state.js';
import { loadGame, saveGame } from '../state/save-load.js';
import { renderHome } from './pages/home.js';
import { renderRoster } from './pages/roster.js';
import { renderLeague } from './pages/league.js';
import { renderMatch } from './pages/match.js';
import { renderSettings } from './pages/settings.js';
import { placeholderPage } from './pages/placeholder.js';
import { applyTheme, normalizeTheme } from './theme.js';

const PAGES = [
  ['home', 'Home', '🏠', renderHome],
  ['rosa', 'Rosa', '👥', renderRoster],
  ['tattiche', 'Tattiche', '📋', placeholderPage('Tattiche / Playbook', 'Formazione, identità offensiva e difensiva, percentuali per situazione e aggressività sul quarto down.')],
  ['allenamento', 'Allenamento', '🏋️', placeholderPage('Allenamento', 'Focus settimanale, intensità e staff: head coach, coordinatori, scout e medico.')],
  ['mercato', 'Mercato', '🔁', placeholderPage('Mercato', 'Free agency unica dopo il draft, scambi con scelte future e protezione top-3 sulle prime scelte.')],
  ['finanze', 'Finanze', '💶', placeholderPage('Finanze', 'Budget libero: biglietti, merchandising, premi, sponsor, diritti TV, ristoranti e bar dello stadio.')],
  ['stadio', 'Stadio', '🏟️', placeholderPage('Stadio', 'Editor visuale dall’alto: 4 lati + 4 angoli, tribune e servizi per settore, capienza calcolata da te.')],
  ['lega', 'Lega', '🏆', renderLeague],
  ['partita', 'Partita', '🏈', renderMatch],
  ['statistiche', 'Statistiche', '📊', placeholderPage('Statistiche', 'Statistiche squadra e giocatori, leader della lega e record.')],
  ['impostazioni', 'Impostazioni', '⚙️', renderSettings],
];
const MOBILE_MAIN = ['home', 'rosa', 'partita', 'lega'];

let state = loadGame() ?? createCareer();
// Salvataggi vecchi o importati possono non avere tutte le impostazioni.
state.settings = { animations: true, theme: 'auto', ...(state.settings ?? {}) };
state.settings.theme = normalizeTheme(state.settings.theme);
applyTheme(state.settings.theme);
const ctx = {
  get state() { return state; },
  save: () => saveGame(state),
  applyTheme: (theme) => { state.settings.theme = applyTheme(theme); saveGame(state); },
  replaceState(next) {
    state = next;
    state.settings = { animations: true, theme: 'auto', ...(state.settings ?? {}) };
    state.settings.theme = normalizeTheme(state.settings.theme);
    applyTheme(state.settings.theme);
    saveGame(state);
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

function currentPageId() {
  const id = location.hash.replace('#/', '') || 'home';
  return PAGES.some(([pageId]) => pageId === id) ? id : 'home';
}

function render() {
  const id = currentPageId();
  const [, label, , renderPage] = PAGES.find(([pageId]) => pageId === id);
  document.title = `${label} · Tank Bowl`;
  for (const link of document.querySelectorAll('[data-page]')) {
    if (link.dataset.page === id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  moreMenu.hidden = true;
  moreButton.setAttribute('aria-expanded', 'false');
  main.replaceChildren();
  renderPage(main, ctx);
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
render();
