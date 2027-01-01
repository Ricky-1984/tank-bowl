// Icona personalizzata del giocatore: volto con casco in SVG generato.
// Le variazioni (pelle, capelli, barba, numero) sono stabili per giocatore:
// salvate alla generazione, oppure derivate dall'id per i vecchi salvataggi.
import { hashSeed } from '../../utils/random.js';
import { HAIR_COLORS, HAIR_STYLES, SKIN_TONES } from '../../data/names.js';
import {
  ensureTeamIdentity, isCaptain, kitFor, monogramFor, resolvedKitColors,
} from '../../engine/team-identity.js';

export { HAIR_COLORS, HAIR_STYLES, SKIN_TONES };


function derivedAppearance(player) {
  const seed = hashSeed(player?.id || player?.name || 'giocatore');
  return {
    skin: seed % SKIN_TONES.length,
    hairColor: Math.floor(seed / 7) % HAIR_COLORS.length,
    hairStyle: HAIR_STYLES[Math.floor(seed / 13) % HAIR_STYLES.length],
    beard: Math.floor(seed / 29) % 3 === 0,
  };
}

export function playerAppearance(player) {
  const fallback = derivedAppearance(player);
  const saved = player?.appearance ?? {};
  return {
    skin: Number.isInteger(saved.skin) ? saved.skin % SKIN_TONES.length : fallback.skin,
    hairColor: Number.isInteger(saved.hairColor) ? saved.hairColor % HAIR_COLORS.length : fallback.hairColor,
    hairStyle: HAIR_STYLES.includes(saved.hairStyle) ? saved.hairStyle : fallback.hairStyle,
    beard: typeof saved.beard === 'boolean' ? saved.beard : fallback.beard,
  };
}

export function playerNumber(player) {
  if (Number.isInteger(player?.number)) return player.number;
  return (hashSeed(player?.id || player?.name || 'giocatore') % 89) + 1;
}

function safeColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : fallback;
}

// Restituisce markup SVG. decorative=true per le liste, dove il nome del
// giocatore è già il testo del link: niente doppia lettura screen reader.
export function playerAvatarSvg(player, team, { decorative = true, kitType = 'home', captain } = {}) {
  const look = playerAppearance(player);
  const skin = SKIN_TONES[look.skin];
  const hair = HAIR_COLORS[look.hairColor];
  if (team) ensureTeamIdentity(team);
  const kit = team ? kitFor(team, kitType) : null;
  const colors = team ? resolvedKitColors(team, kitType) : null;
  const helmet = colors?.helmet ?? safeColor(team?.color, '#006d77');
  const accent = colors?.trim ?? safeColor(team?.accent, '#f26a21');
  const jersey = colors?.jersey ?? helmet;
  const numberColor = colors?.number ?? '#ffffff';
  const facemask = colors?.facemask ?? '#d7dee6';
  const showCaptain = captain ?? (team ? isCaptain(team, player) : false);
  const number = playerNumber(player);
  const hairSides = look.hairStyle === 'rasati' ? '' : `
    <path d="M27 43 q-3 17 3 27 l7 -3 q-4 -12 -2 -24z" fill="${hair}"/>
    <path d="M73 43 q3 17 -3 27 l-7 -3 q4 -12 2 -24z" fill="${hair}"/>`;
  const longHair = look.hairStyle === 'lunghi' ? `
    <path d="M25 42 q-5 28 4 40 l8 -4 q-6 -18 -4 -36z" fill="${hair}"/>
    <path d="M75 42 q5 28 -4 40 l-8 -4 q6 -18 4 -36z" fill="${hair}"/>` : '';
  const curls = look.hairStyle === 'ricci' ? `
    <circle cx="29" cy="48" r="5" fill="${hair}"/><circle cx="71" cy="48" r="5" fill="${hair}"/>
    <circle cx="30" cy="60" r="4" fill="${hair}"/><circle cx="70" cy="60" r="4" fill="${hair}"/>` : '';
  const beard = look.beard ? `<path d="M35 66 q15 15 30 0 q-2 14 -15 14 q-13 0 -15 -14z" fill="${hair}" opacity=".92"/>` : '';
  const label = decorative
    ? 'aria-hidden="true" focusable="false"'
    : `role="img" aria-label="Icona di ${String(player?.name ?? 'giocatore').replaceAll('"', '&quot;')} con casco numero ${number}"`;
  return `<svg class="player-avatar" viewBox="0 0 100 100" ${label} xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="48" fill="${accent}" opacity=".22"/>
    <path d="M14 100 q4 -24 36 -24 q32 0 36 24z" fill="${jersey}"/>
    <path d="M38 78 h24 l-4 22 h-16z" fill="${accent}"/>
    ${kit?.model === 'strisce-petto' ? `<path d="M18 88 h64" stroke="${accent}" stroke-width="5"/>` : ''}
    ${kit?.model === 'maniche-colorate' ? `<path d="M14 100 q2 -18 14 -22 l5 22z M86 100 q-2 -18 -14 -22 l-5 22z" fill="${accent}"/>` : ''}
    ${kit?.collar === 'polo' ? `<path d="M38 76 L50 88 L62 76 L58 72 L50 80 L42 72z" fill="${accent}"/>` : kit?.collar === 'girocollo' ? `<path d="M36 76 q14 10 28 0" fill="none" stroke="${accent}" stroke-width="5"/>` : `<path d="M38 76 L50 90 L62 76" fill="none" stroke="${accent}" stroke-width="4"/>`}
    <text x="50" y="96" text-anchor="middle" font-size="13" font-weight="800" fill="${numberColor}">${number}</text>
    ${showCaptain ? `<g class="avatar-patch-captain"><circle cx="79.8" cy="90" r="8" fill="#000000" opacity=".3"/><circle cx="79" cy="89" r="8" fill="#f4f1e8" stroke="${accent}" stroke-width="2.6"/><circle cx="79" cy="89" r="8" fill="none" stroke="#000000" stroke-opacity=".35" stroke-width="2.6" stroke-dasharray="1.6 1.6"/><text x="79" y="93" text-anchor="middle" font-size="10" font-weight="900" fill="#111111">C</text></g>` : ''}
    ${longHair}
    <ellipse cx="50" cy="55" rx="21" ry="25" fill="${skin}"/>
    ${hairSides}${curls}
    <circle cx="42" cy="55" r="2.4" fill="#17202a"/><circle cx="58" cy="55" r="2.4" fill="#17202a"/>
    <path d="M50 57 q-2 6 2 7" fill="none" stroke="#8a5a3b" stroke-width="2" stroke-linecap="round"/>
    ${beard}
    <path d="M42 72 q8 5 16 0" fill="none" stroke="#7c3f2c" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M24 48 q0 -34 26 -34 q26 0 26 34 l-7 3 q-2 -19 -19 -19 q-17 0 -19 19z" fill="${helmet}"/>
    ${kit?.helmetStripe === 'double'
      ? `<path d="M42 14 h5 l1 18 h-7z M53 14 h5 l1 18 h-7z" fill="${colors.helmetStripe}"/>`
      : kit?.helmetStripe === 'none' ? ''
      : `<path d="M46 14 h8 l2 18 h-12z" fill="${colors?.helmetStripe ?? accent}"/>`}
    ${kit?.helmetLogo && team ? `<text x="30" y="38" text-anchor="middle" font-size="9" font-weight="900" fill="${colors.helmetStripe}">${monogramFor(team)}</text><text x="70" y="38" text-anchor="middle" font-size="9" font-weight="900" fill="${colors.helmetStripe}">${monogramFor(team)}</text>` : ''}
    ${kit?.helmetFinish !== 'opaco' ? `<ellipse cx="39" cy="27" rx="13" ry="6" fill="#ffffff" opacity="${kit?.helmetFinish === 'metallico' ? .42 : .25}" transform="rotate(-18 39 27)"/>` : ''}
    <circle cx="27" cy="50" r="6" fill="${helmet}"/><circle cx="73" cy="50" r="6" fill="${helmet}"/>
    ${kit?.visor ? '<path class="avatar-visor" d="M29 46 h42 l-4 17 q-17 7 -34 0z" fill="#101c2e" opacity=".58" stroke="#bfe9ff" stroke-width="2"/>' : ''}
    <path d="M27 58 h46 M32 58 v12 h36 v-12 ${kit?.facemaskStyle === 'aperta' ? 'M50 58 v12' : 'M42 58 v12 M58 58 v12'} ${kit?.facemaskStyle === 'griglia-fitta' ? 'M27 64 h46 M37 58 v12 M63 58 v12' : ''}" fill="none" stroke="${facemask}" stroke-width="3.5" stroke-linecap="round"/>
  </svg>`;
}

export function playerAvatar(player, team, options) {
  const wrap = document.createElement('span');
  wrap.className = 'player-avatar-wrap';
  wrap.innerHTML = playerAvatarSvg(player, team, options);
  return wrap;
}
