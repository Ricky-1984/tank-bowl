// Modale campioni a fine finale Tank Bowl: due giocatori coi colori
// della squadra vincente tengono il trofeo. SVG generato coerente con
// le icone volto-col-casco; vale anche se vince una CPU.
import { el } from './team-badge.js';
import { playerAppearance } from './player-avatar.js';
import { HAIR_COLORS, SKIN_TONES } from '../../data/names.js';

function safeColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : fallback;
}
function escapeText(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function playerFigure(player, team, x, flip) {
  const look = playerAppearance(player);
  const skin = SKIN_TONES[look.skin];
  const hair = HAIR_COLORS[look.hairColor];
  const color = safeColor(team?.color, '#006d77');
  const accent = safeColor(team?.accent, '#f26a21');
  const beard = look.beard
    ? `<path d="M-13 18 q13 12 26 0 q-2 12 -13 12 q-11 0 -13 -12z" fill="${hair}"/>` : '';
  // Braccio interno alzato verso il trofeo centrale; con flip si specchia.
  return `<g transform="translate(${x} 118) scale(${flip ? -1 : 1} 1)">
    <path d="M-30 118 q2 -58 30 -62 q28 4 30 62z" fill="${color}"/>
    <path d="M-12 58 h24 l-4 60 h-16z" fill="${accent}"/>
    <path d="M18 72 q34 -18 44 -48" fill="none" stroke="${skin}" stroke-width="13" stroke-linecap="round"/>
    <path d="M-24 74 q-16 22 -12 44" fill="none" stroke="${skin}" stroke-width="13" stroke-linecap="round"/>
    <ellipse cx="0" cy="8" rx="21" ry="25" fill="${skin}"/>
    ${beard}
    <circle cx="-8" cy="7" r="2.4" fill="#17202a"/><circle cx="8" cy="7" r="2.4" fill="#17202a"/>
    <path d="M-8 22 q8 6 16 0" fill="none" stroke="#7c3f2c" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M-26 0 q0 -36 26 -36 q26 0 26 36 l-7 3 q-2 -20 -19 -20 q-17 0 -19 20z" fill="${color}"/>
    <path d="M-4 -36 h8 l2 19 h-12z" fill="${accent}"/>
    <circle cx="-23" cy="2" r="6" fill="${color}"/><circle cx="23" cy="2" r="6" fill="${color}"/>
    <path d="M-23 10 h46 M-17 10 v12 h34 v-12 M-6 10 v12 M6 10 v12" fill="none" stroke="#d7dee6" stroke-width="3.5" stroke-linecap="round"/>
  </g>`;
}

export function championsSvg(team) {
  const color = safeColor(team?.color, '#006d77');
  const accent = safeColor(team?.accent, '#f26a21');
  const roster = [...(team?.roster ?? [])]
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
  const left = roster[0] ?? { id: 'campione-1', name: 'Giocatore' };
  const right = roster[1] ?? { id: 'campione-2', name: 'Giocatore' };
  const name = escapeText(`${team?.city ?? ''} ${team?.name ?? 'Campioni'}`.trim());
  return `<svg class="champions-art" viewBox="0 0 360 260" role="img"
    aria-label="Due giocatori dei ${name} tengono il trofeo Tank Bowl"
    xmlns="http://www.w3.org/2000/svg">
    <rect width="360" height="260" rx="18" fill="${color}"/>
    <circle cx="180" cy="112" r="92" fill="${accent}" opacity=".28"/>
    <path d="M0 236 q90 -28 180 0 q90 28 180 0 v24 h-360z" fill="#000" opacity=".18"/>
    ${playerFigure(left, team, 92, false)}
    ${playerFigure(right, team, 268, true)}
    <g class="champions-trophy">
      <path d="M146 52 h68 q0 44 -34 50 q-34 -6 -34 -50z" fill="#f2c14e" stroke="#b8860b" stroke-width="3"/>
      <path d="M146 60 q-28 -4 -24 18 q3 20 30 16 M214 60 q28 -4 24 18 q-3 20 -30 16"
        fill="none" stroke="#f2c14e" stroke-width="8"/>
      <path d="M172 102 h16 l4 24 h-24z" fill="#d9a441"/>
      <rect x="152" y="126" width="56" height="12" rx="4" fill="#8a5a2b"/>
      <path d="M180 62 l5 12 13 1 -10 9 3 13 -11 -7 -11 7 3 -13 -10 -9 13 -1z" fill="#fff3c4"/>
    </g>
  </svg>`;
}

// Mostra la modale campioni. Rispetta impostazione animazioni e
// prefers-reduced-motion: senza animazioni niente coriandoli.
export function showChampionsModal(team, { animations = true, onClose = null } = {}) {
  if (!team || typeof document === 'undefined') return null;
  document.querySelector('.champions-dialog')?.remove();
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const teamName = `${team.city ?? ''} ${team.name ?? ''}`.trim();
  const dialog = el('dialog', 'champions-dialog');
  dialog.setAttribute('aria-labelledby', 'champions-dialog-title');
  dialog.setAttribute('aria-describedby', 'champions-dialog-team');
  const title = el('h3', 'champions-title', '🏆 Campioni!');
  title.id = 'champions-dialog-title';
  const art = el('div', 'champions-art-wrap');
  art.innerHTML = championsSvg(team);
  if (animations && !reduced) {
    for (let i = 0; i < 36; i++) {
      const piece = el('span', 'confetti champions-confetti');
      piece.setAttribute('aria-hidden', 'true');
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = i % 2 ? safeColor(team.color, '#006d77') : safeColor(team.accent, '#f26a21');
      piece.style.animationDelay = `${Math.random() * 0.4}s`;
      art.append(piece);
    }
  }
  const name = el('p', 'champions-team', teamName);
  name.id = 'champions-dialog-team';
  const sub = el('p', 'muted champions-sub', 'Vincono il Tank Bowl e alzano il trofeo.');
  const close = el('button', 'button primary champions-close', 'Chiudi');
  close.type = 'button';
  dialog.append(title, art, name, sub, close);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('button:not([disabled])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); });
  document.body.append(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  close.focus();
  return dialog;
}
