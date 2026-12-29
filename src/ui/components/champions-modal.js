// Modale campioni a fine finale Tank Bowl: due giocatori coi colori
// della squadra vincente tengono il trofeo. SVG generato coerente con
// le icone volto-col-casco; vale anche se vince una CPU.
import { el } from './team-badge.js';
import { playerAppearance, playerNumber } from './player-avatar.js';
import { HAIR_COLORS, SKIN_TONES } from '../../data/names.js';
import {
  ensureTeamIdentity, isCaptain, mascotFor, resolvedKitColors,
} from '../../engine/team-identity.js';
import { helmetSvg, kitSvg, monogramSvg, wordmarkHtml } from './team-kit.js';
import { mascotSvg } from './team-mascot.js';

// Colori reali della divisa casa del campione (modello/kit), con
// fallback ai colori squadra storici per i vecchi salvataggi.
function championKitColors(team) {
  try { ensureTeamIdentity(team); } catch { /* identità opzionale */ }
  let colors = {};
  try { colors = resolvedKitColors(team, 'home') ?? {}; } catch { colors = {}; }
  const pick = (keys, fallback) => {
    for (const key of keys) {
      if (/^#[0-9a-f]{6}$/i.test(colors[key] ?? '')) return colors[key];
    }
    return fallback;
  };
  return {
    jersey: pick(['jersey', 'primary', 'shirt', 'main', 'body'], safeColor(team?.color, '#006d77')),
    helmet: pick(['helmet', 'shell'], safeColor(team?.color, '#006d77')),
    accent: pick(['accent', 'trim', 'secondary', 'stripe'], safeColor(team?.accent, '#f26a21')),
    number: pick(['number', 'numbers', 'numberColor', 'text'], '#ffffff'),
  };
}
function safeArt(build) {
  try { return build() || ''; } catch { return ''; }
}
function identityArt(svg, size, className) {
  if (!svg) return null;
  const wrap = el('span', className);
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = `display:inline-flex;flex:0 0 auto;width:${size}px;height:${size}px;max-width:100%;pointer-events:none`;
  wrap.innerHTML = svg;
  const node = wrap.querySelector('svg');
  if (node) node.style.cssText = 'width:100%;height:100%;display:block';
  return wrap;
}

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
  const kit = championKitColors(team);
  const color = kit.jersey;
  const helmet = kit.helmet;
  const accent = kit.accent;
  const number = playerNumber(player);
  const beard = look.beard
    ? `<path d="M-13 18 q13 12 26 0 q-2 12 -13 12 q-11 0 -13 -12z" fill="${hair}"/>` : '';
  // Braccio interno alzato verso il trofeo centrale; con flip si specchia.
  return `<g transform="translate(${x} 118) scale(${flip ? -1 : 1} 1)">
    <path d="M-30 118 q2 -58 30 -62 q28 4 30 62z" fill="${color}"/>
    <path d="M-12 58 h24 l-4 60 h-16z" fill="${accent}"/>
    <text x="0" y="104" text-anchor="middle" font-size="24" font-weight="900" fill="${kit.number}">${number}</text>
    <path d="M18 72 q34 -18 44 -48" fill="none" stroke="${skin}" stroke-width="13" stroke-linecap="round"/>
    <path d="M-24 74 q-16 22 -12 44" fill="none" stroke="${skin}" stroke-width="13" stroke-linecap="round"/>
    <ellipse cx="0" cy="8" rx="21" ry="25" fill="${skin}"/>
    ${beard}
    <circle cx="-8" cy="7" r="2.4" fill="#17202a"/><circle cx="8" cy="7" r="2.4" fill="#17202a"/>
    <path d="M-8 22 q8 6 16 0" fill="none" stroke="#7c3f2c" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M-26 0 q0 -36 26 -36 q26 0 26 36 l-7 3 q-2 -20 -19 -20 q-17 0 -19 20z" fill="${helmet}"/>
    <path d="M-4 -36 h8 l2 19 h-12z" fill="${accent}"/>
    <circle cx="-23" cy="2" r="6" fill="${helmet}"/><circle cx="23" cy="2" r="6" fill="${helmet}"/>
    <path d="M-23 10 h46 M-17 10 v12 h34 v-12 M-6 10 v12 M6 10 v12" fill="none" stroke="#d7dee6" stroke-width="3.5" stroke-linecap="round"/>
  </g>`;
}

export function championsSvg(team) {
  const kit = championKitColors(team);
  const color = kit.jersey;
  const accent = kit.accent;
  const roster = [...(team?.roster ?? [])]
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
  const left = roster[0] ?? { id: 'campione-1', name: 'Giocatore' };
  const right = roster[1] ?? { id: 'campione-2', name: 'Giocatore' };
  const name = escapeText(`${team?.city ?? ''} ${team?.name ?? 'Campioni'}`.trim());
  // Sfondo stadio neutro e scuro (cielo notturno, tribune, riflettori,
  // campo): mai i colori della squadra, altrimenti maglie e caschi si
  // confondono con lo sfondo. I colori vincenti restano su giocatori,
  // coriandoli e striscione.
  const crowd = Array.from({ length: 90 }, (_, i) => {
    const x = 14 + ((i * 37) % 332);
    const y = 74 + ((i * 23) % 58);
    const tones = ['#8fa3b8', '#c7d2de', '#6f8299', '#aebfd0'];
    return `<circle cx="${x}" cy="${y}" r="2.6" fill="${tones[i % tones.length]}" opacity=".75"/>`;
  }).join('');
  return `<svg class="champions-art" viewBox="0 0 360 260" role="img"
    aria-label="Due giocatori dei ${name} tengono il trofeo Tank Bowl allo stadio"
    xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="champions-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#101c2e"/><stop offset="1" stop-color="#24344d"/>
      </linearGradient>
      <linearGradient id="champions-field" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2e7d46"/><stop offset="1" stop-color="#1d5c31"/>
      </linearGradient>
    </defs>
    <rect class="champions-stadium-bg" width="360" height="260" rx="18" fill="url(#champions-sky)"/>
    <g class="champions-stadium" aria-hidden="true">
      <path d="M18 62 h324 l14 82 h-352z" fill="#33465f"/>
      <path d="M18 62 h324 l4 22 h-332z" fill="#425a76"/>
      ${crowd}
      <path d="M4 144 h352 v10 h-352z" fill="#1a2739"/>
      <rect x="118" y="146" width="124" height="16" rx="3" fill="${color}"/>
      <rect x="118" y="146" width="124" height="4" fill="${accent}"/>
      <g stroke="#dfe9f4" stroke-width="3" stroke-linecap="round">
        <path d="M34 58 v-30 M326 58 v-30"/>
      </g>
      <g fill="#fff6cf">
        <circle cx="24" cy="22" r="5"/><circle cx="36" cy="18" r="5"/><circle cx="48" cy="22" r="5"/>
        <circle cx="312" cy="22" r="5"/><circle cx="324" cy="18" r="5"/><circle cx="336" cy="22" r="5"/>
      </g>
      <path d="M36 28 L120 150 L20 150z M324 28 L240 150 L340 150z" fill="#fff6cf" opacity=".10"/>
      <path d="M0 208 h360 v52 h-360z" fill="url(#champions-field)"/>
      <path d="M0 208 h360 M60 260 l36 -52 M300 260 l-36 -52 M180 208 v52"
        stroke="#e8f2e9" stroke-width="3" opacity=".55" fill="none"/>
    </g>
    <ellipse cx="180" cy="244" rx="150" ry="14" fill="#000" opacity=".28"/>
    <g style="filter:drop-shadow(0 3px 5px rgb(0 0 0 / .55))">
    ${playerFigure(left, team, 92, false)}
    ${playerFigure(right, team, 268, true)}
    </g>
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
      const kit = championKitColors(team);
      piece.style.background = i % 2 ? kit.jersey : kit.accent;
      piece.style.animationDelay = `${Math.random() * 0.4}s`;
      art.append(piece);
    }
  }
  // Monogramma e wordmark del campione accanto al nome (il testo
  // resta per screen reader e come fallback senza identità).
  const name = el('p', 'champions-team');
  name.id = 'champions-dialog-team';
  name.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.5rem;max-width:100%';
  const monogram = identityArt(safeArt(() => monogramSvg(team)), 42, 'champions-monogram-art');
  if (monogram) name.append(monogram);
  const wordmark = safeArt(() => wordmarkHtml(team));
  if (wordmark) {
    const mark = el('span', 'champions-wordmark');
    mark.style.cssText = 'min-width:0;max-width:100%;overflow-wrap:anywhere';
    mark.innerHTML = wordmark;
    name.append(mark);
    const srName = el('span', 'visually-hidden', teamName);
    name.append(srName);
  } else {
    name.append(el('span', null, teamName));
  }
  // I due protagonisti con kit e casco reali del campione: numero,
  // cognome, patch campione e C se capitano. In flusso con wrap,
  // niente overlay sull'illustrazione.
  const kitStrip = el('div', 'champions-kit-strip');
  kitStrip.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:center;gap:.6rem 1.2rem;margin:.4rem 0;max-width:100%';
  const stars = [...(team.roster ?? [])]
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0)).slice(0, 2);
  for (const player of stars) {
    const box = el('figure', 'champions-kit-figure');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:.25rem;margin:0;min-width:0;max-width:100%';
    const row = el('span', 'champions-kit-row');
    row.style.cssText = 'display:inline-flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.4rem;max-width:100%';
    let captain = false;
    try { captain = isCaptain(team, player) === true; } catch { captain = false; }
    const surname = player.name.split(' ').slice(-1)[0].toUpperCase();
    const kitArt = identityArt(safeArt(() => kitSvg(team, 'home', {
      number: playerNumber(player), name: surname, captain,
      championPatch: true, view: 'front',
    })), 64, 'champions-kit-art');
    const helmetArt = identityArt(
      safeArt(() => helmetSvg(team, 'home')), 54, 'champions-helmet-art');
    if (kitArt) row.append(kitArt);
    if (helmetArt) row.append(helmetArt);
    if (row.children.length) box.append(row);
    const caption = el('figcaption', 'muted',
      `#${playerNumber(player)} ${player.name}${captain ? ' · Capitano' : ''}`);
    caption.style.cssText = 'font-size:.8rem;font-weight:700;text-align:center;overflow-wrap:anywhere';
    box.append(caption);
    kitStrip.append(box);
  }
  // Mascotte campione in esultanza accanto ai protagonisti.
  try {
    const mascot = mascotFor(team);
    const box = el('figure', 'champions-mascot-figure');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:.25rem;margin:0;min-width:0;max-width:100%';
    const art = identityArt(
      safeArt(() => mascotSvg(team, { decorative: true, pose: 'esultanza' })),
      76, 'champions-mascot-art');
    if (art) {
      box.append(art, el('figcaption', 'muted', `Mascotte: ${mascot.name}`));
      box.querySelector('figcaption').style.cssText =
        'font-size:.8rem;font-weight:700;text-align:center;overflow-wrap:anywhere';
      kitStrip.append(box);
    }
  } catch { /* mascotte decorativa */ }
  const sub = el('p', 'muted champions-sub', 'Vincono il Tank Bowl e alzano il trofeo.');
  const close = el('button', 'button primary champions-close', 'Chiudi');
  close.type = 'button';
  dialog.append(title, art, name);
  if (kitStrip.children.length) dialog.append(kitStrip);
  dialog.append(sub, close);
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
