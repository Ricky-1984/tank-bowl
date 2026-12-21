// Rendering SVG identità squadra: divise, caschi, pantaloni,
// monogramma e wordmark. Solo presentazione: i dati e le regole
// stanno in src/engine/team-identity.js.
//
// Il disegno è volutamente "da kit ufficiale": silhouette atletica,
// tessuto con mesh e pieghe, cuciture, colletto a V, numeri a
// strati, casco lucido con griglia vera e stemma a più livelli.
// Deve restare leggibile anche a 36px (tabellone, token, box score):
// forme grandi, contorni netti, dettagli solo dove non sporcano.
import {
  ensureTeamIdentity, kitFor, monogramFor, readableOn, resolvedKitColors, wordmarkFor,
} from '../../engine/team-identity.js';

let svgInstance = 0;

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const FONT = "'Arial Narrow', 'Helvetica Neue Condensed', system-ui, sans-serif";
const DISPLAY_FONT = "'Arial Black', 'Archivo Black', system-ui, sans-serif";

// --- Colori: sfumature derivate dai colori squadra -----------------
function rgb(hex) {
  const clean = /^#[0-9a-f]{6}$/i.test(hex ?? '') ? hex : '#006d77';
  return [1, 3, 5].map((index) => parseInt(clean.slice(index, index + 2), 16));
}
function mix(hex, other, amount) {
  const a = rgb(hex);
  const b = rgb(other);
  const out = a.map((value, index) => Math.round(value + (b[index] - value) * amount));
  return `#${out.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}
const lighten = (hex, amount) => mix(hex, '#ffffff', amount);
const darken = (hex, amount) => mix(hex, '#05070a', amount);

function defs(id, base, accent) {
  return `<defs>
    <linearGradient id="${id}-fabric" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${lighten(base, .22)}"/>
      <stop offset=".42" stop-color="${base}"/>
      <stop offset="1" stop-color="${darken(base, .24)}"/>
    </linearGradient>
    <linearGradient id="${id}-sheen" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset=".5" stop-color="#ffffff" stop-opacity=".20"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${id}-trim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${lighten(accent, .18)}"/>
      <stop offset="1" stop-color="${darken(accent, .18)}"/>
    </linearGradient>
    <pattern id="${id}-mesh" width="7" height="7" patternUnits="userSpaceOnUse">
      <circle cx="1.6" cy="1.6" r="1.15" fill="#000000" opacity=".16"/>
      <circle cx="5.1" cy="5.1" r="1.15" fill="#ffffff" opacity=".10"/>
    </pattern>
  </defs>`;
}

function patchMarkup(colors, { captain, championPatch }) {
  let markup = '';
  if (captain) {
    markup += `<g class="kit-patch kit-patch-captain" aria-hidden="true">
      <circle cx="178" cy="108" r="15" fill="#ffffff" stroke="${colors.trim}" stroke-width="3.5"/>
      <circle cx="178" cy="108" r="11.5" fill="none" stroke="${darken(colors.trim, .15)}" stroke-width="1.4" stroke-dasharray="2.5 2.5"/>
      <text x="178" y="115" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="17" font-weight="900" fill="#111111">C</text>
    </g>`;
  }
  if (championPatch) {
    const season = Number.isFinite(championPatch) ? championPatch : '';
    markup += `<g class="kit-patch kit-patch-champion" aria-hidden="true">
      <path d="M44 94 h34 v20 q0 16 -17 22 q-17 -6 -17 -22z" fill="#f2c14e" stroke="#8a5a00" stroke-width="3" stroke-linejoin="round"/>
      <path d="M48 98 h26 v15 q0 12 -13 17 q-13 -5 -13 -17z" fill="none" stroke="#fff3c4" stroke-width="1.6"/>
      <text x="61" y="114" text-anchor="middle" font-size="16" fill="#5c3a00">★</text>
      ${season ? `<text x="61" y="127" text-anchor="middle" font-family="${FONT}" font-size="8.5" font-weight="900" letter-spacing=".5" fill="#5c3a00">${season}</text>` : ''}
    </g>`;
  }
  return markup;
}

// Motivi dei sei modelli, disegnati dentro la silhouette (clip).
function modelMarkup(kit, colors, id) {
  const trim = `url(#${id}-trim)`;
  const detail = colors.detail;
  switch (kit.model) {
    case 'maniche-strisce':
      return `<g fill="none" stroke-linecap="round">
        <path d="M24 82 l34 18 M20 98 l36 18 M216 82 l-34 18 M220 98 l-36 18" stroke="${trim}" stroke-width="9"/>
        <path d="M22 90 l35 18 M218 90 l-35 18" stroke="${detail}" stroke-width="3.5"/>
        <path d="M58 122 q-4 44 -2 88 M182 122 q4 44 2 88" stroke="${trim}" stroke-width="4" opacity=".75"/>
      </g>`;
    case 'spalle-contrasto':
      return `<path d="M42 34 q78 -22 156 0 l26 62 -38 24 q-66 -30 -132 0 L16 96z" fill="${trim}"/>
        <path d="M54 120 q66 -30 132 0" fill="none" stroke="${detail}" stroke-width="5"/>
        <path d="M54 128 q66 -28 132 0" fill="none" stroke="${colors.jersey}" stroke-width="2.5" opacity=".65"/>`;
    case 'banda-diagonale':
      return `<path d="M34 214 L168 18 h42 L76 214z" fill="${trim}"/>
        <path d="M84 214 L208 34 l10 16 L104 214z" fill="${detail}" opacity=".92"/>
        <path d="M28 214 L162 18" stroke="${lighten(colors.trim, .35)}" stroke-width="3" opacity=".8"/>`;
    case 'pannelli-laterali':
      return `<path d="M52 108 q14 8 16 30 l2 76 h-18 q-2 -54 0 -106z M188 108 q-14 8 -16 30 l-2 76 h18 q2 -54 0 -106z" fill="${trim}"/>
        <path d="M70 124 q4 44 4 90 M170 124 q-4 44 -4 90" fill="none" stroke="${detail}" stroke-width="4"/>
        <path d="M22 92 l34 20 M218 92 l-34 20" stroke="${trim}" stroke-width="8" fill="none"/>`;
    case 'retro':
      return `<path d="M52 92 h136 v13 H52z M52 112 h136 v7 H52z" fill="${trim}"/>
        <path d="M52 105 h136" stroke="${detail}" stroke-width="3"/>
        <g fill="none" stroke-linecap="round">
          <path d="M24 84 l34 18 M216 84 l-34 18" stroke="${trim}" stroke-width="7"/>
          <path d="M21 96 l35 18 M219 96 l-35 18" stroke="${detail}" stroke-width="3"/>
        </g>`;
    default: // classica: polsini doppi e piping laterale
      return `<g fill="none" stroke-linecap="round">
        <path d="M22 92 l36 20 M218 92 l-36 20" stroke="${trim}" stroke-width="9"/>
        <path d="M19 104 l37 20 M221 104 l-37 20" stroke="${detail}" stroke-width="3.5"/>
        <path d="M60 124 q-5 44 -3 86 M180 124 q5 44 3 86" stroke="${trim}" stroke-width="3.5" opacity=".8"/>
      </g>`;
  }
}

function numberMarkup(kit, colors, number, y = 176, size = 78) {
  if (number === null || number === undefined || number === '') return '';
  const text = escapeHtml(number);
  const common = `text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="${size}" font-weight="900" letter-spacing="-3"`;
  if (kit.numberStyle === 'outline') {
    return `<text x="123" y="${y + 3}" ${common} fill="${darken(colors.jersey, .35)}" opacity=".45">${text}</text>
      <text x="120" y="${y}" ${common} fill="${colors.jersey}" stroke="${colors.number}" stroke-width="4" paint-order="stroke">${text}</text>`;
  }
  if (kit.numberStyle === 'shadow') {
    return `<text x="127" y="${y + 6}" ${common} fill="${colors.numberOutline}" opacity=".8">${text}</text>
      <text x="120" y="${y}" ${common} fill="${colors.number}" stroke="${colors.numberOutline}" stroke-width="2" paint-order="stroke">${text}</text>`;
  }
  return `<text x="124" y="${y + 4}" ${common} fill="${darken(colors.jersey, .4)}" opacity=".5">${text}</text>
    <text x="120" y="${y}" ${common} fill="${colors.number}" stroke="${colors.numberOutline}" stroke-width="5" paint-order="stroke">${text}</text>`;
}

// Maglia fronte/retro. options: number, name, captain,
// championPatch (true o stagione; default dalla patch salvata),
// view 'front'|'back', className.
export function kitSvg(team, type = 'home', options = {}) {
  const identity = ensureTeamIdentity(team);
  const kit = kitFor(team, type);
  const colors = resolvedKitColors(team, type);
  const view = options.view === 'back' ? 'back' : 'front';
  const number = options.number ?? 10;
  const name = options.name ?? '';
  const championPatch = options.championPatch ?? identity?.championPatchSeason ?? false;
  svgInstance += 1;
  const id = `kit-${svgInstance}`;
  // Silhouette atletica: spalle larghe da paraspalle, vita stretta.
  const jerseyPath = 'M82 22 C94 38 146 38 158 22 L198 38 C212 56 222 78 226 100 '
    + 'L188 124 C184 152 182 182 185 210 C150 219 90 219 55 210 '
    + 'C58 182 56 152 52 124 L14 100 C18 78 28 56 42 38 Z';
  const label = options.label
    ?? `Divisa ${type} ${wordmarkFor(team)}, modello ${kit.model}, ${view === 'back' ? 'retro' : 'fronte'}`;
  const teamName = String(team?.name ?? '').toUpperCase();
  const nameSize = teamName.length > 12 ? 15 : teamName.length > 8 ? 18 : 21;
  const surname = String(name).toUpperCase();
  const surnameSize = surname.length > 12 ? 15 : surname.length > 8 ? 18 : 21;
  const topText = view === 'back'
    ? (name ? `<g>
        <path d="M58 58 q62 -14 124 0 l-4 30 q-58 -12 -116 0z" fill="${darken(colors.jersey, .18)}" stroke="${colors.trim}" stroke-width="2.5"/>
        <text x="120" y="80" text-anchor="middle" font-family="${FONT}" font-size="${surnameSize}" font-weight="900" letter-spacing="1.5" textLength="${Math.min(106, Math.max(54, surname.length * surnameSize * .62))}" lengthAdjust="spacingAndGlyphs" fill="${colors.number}">${escapeHtml(surname)}</text>
      </g>` : '')
    : `<path id="${id}-arc" d="M52 88 q68 -30 136 0" fill="none"/>
      <text font-family="${DISPLAY_FONT}" font-size="${nameSize}" font-weight="900" letter-spacing="2.5" fill="${colors.number}" stroke="${darken(colors.jersey, .3)}" stroke-width=".8" paint-order="stroke"><textPath href="#${id}-arc" startOffset="50%" text-anchor="middle">${escapeHtml(teamName)}</textPath></text>
`;
  return `<svg class="identity-kit-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 240 230" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" data-kit-model="${escapeHtml(kit.model)}" data-kit-view="${view}" xmlns="http://www.w3.org/2000/svg">
    ${defs(id, colors.jersey, colors.trim)}
    <clipPath id="${id}-clip"><path d="${jerseyPath}"/></clipPath>
    <ellipse cx="120" cy="220" rx="82" ry="8" fill="#000000" opacity=".28"/>
    <path d="${jerseyPath}" fill="url(#${id}-fabric)" stroke="${darken(colors.jersey, .45)}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${id}-clip)">
      <rect x="0" y="0" width="240" height="230" fill="url(#${id}-mesh)"/>
      ${modelMarkup(kit, colors, id)}
      <path d="M52 124 q10 46 8 88 l-8 2 q-4 -46 0 -90z M188 124 q-10 46 -8 88 l8 2 q4 -46 0 -90z" fill="#000000" opacity=".16"/>
      <path d="M76 96 q-6 52 2 108 M164 96 q6 52 -2 108" fill="none" stroke="#ffffff" stroke-width="7" opacity=".10" stroke-linecap="round"/>
      <path d="M70 150 q50 12 100 0" fill="none" stroke="#000000" stroke-width="6" opacity=".10" stroke-linecap="round"/>
      <rect x="38" y="0" width="164" height="230" fill="url(#${id}-sheen)"/>
      <path d="M55 202 q65 10 130 0 l1 10 q-66 10 -132 0z" fill="${colors.trim}"/>
      <path d="M55 202 q65 10 130 0" fill="none" stroke="${lighten(colors.trim, .4)}" stroke-width="2"/>
    </g>
    <path d="M42 38 q28 34 34 78 M198 38 q-28 34 -34 78" fill="none" stroke="${darken(colors.jersey, .4)}" stroke-width="2.5" stroke-dasharray="5 4" opacity=".75"/>
    <path d="M82 22 C94 38 146 38 158 22 L146 16 C136 29 104 29 94 16 Z" fill="${colors.trim}" stroke="${darken(colors.trim, .3)}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M94 16 C104 29 136 29 146 16 L140 26 C131 36 109 36 100 26 Z" fill="${darken(colors.jersey, .35)}"/>
    ${topText}
    ${numberMarkup(kit, colors, number, view === 'back' ? 184 : 180, view === 'back' ? 84 : 78)}
    ${patchMarkup(colors, { captain: options.captain === true, championPatch })}
  </svg>`;
}

export function pantsSvg(team, type = 'home', options = {}) {
  const colors = resolvedKitColors(team, type);
  svgInstance += 1;
  const id = `pants-${svgInstance}`;
  const label = options.label ?? `Pantaloni divisa ${type} ${wordmarkFor(team)}`;
  const leg = (side) => {
    const flip = side === 'right';
    const x = flip ? 148 : 72;
    const outer = flip ? 184 : 36;
    const inner = flip ? 126 : 94;
    return `<path d="M${x} 34 L${outer} 40 C${flip ? 188 : 32} 82 ${flip ? 184 : 36} 122 ${flip ? 180 : 40} 158 L${inner} 158 C${flip ? 122 : 98} 118 ${flip ? 124 : 96} 76 ${x} 34 Z"
      fill="url(#${id}-fabric)" stroke="${darken(colors.pants, .45)}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M${flip ? 176 : 44} 48 C${flip ? 180 : 40} 88 ${flip ? 176 : 44} 124 ${flip ? 172 : 48} 150" fill="none" stroke="${colors.trim}" stroke-width="8"/>
      <path d="M${flip ? 166 : 54} 50 C${flip ? 170 : 50} 88 ${flip ? 166 : 54} 122 ${flip ? 163 : 57} 148" fill="none" stroke="${colors.detail}" stroke-width="3"/>
      <ellipse cx="${flip ? 150 : 70}" cy="112" rx="24" ry="30" fill="#ffffff" opacity=".13"/>
      <ellipse cx="${flip ? 150 : 70}" cy="112" rx="24" ry="30" fill="none" stroke="${darken(colors.pants, .35)}" stroke-width="2" stroke-dasharray="5 4" opacity=".7"/>
      <path d="M${flip ? 128 : 42} 146 h50 l-2 14 h-46z" fill="${colors.trim}"/>
      <path d="M${flip ? 132 : 46} 164 h42 l-3 30 h-36z" fill="${lighten(colors.pants, .08)}" stroke="${darken(colors.pants, .4)}" stroke-width="2.5"/>
      <path d="M${flip ? 133 : 47} 176 h40 M${flip ? 134 : 48} 186 h38" stroke="${colors.trim}" stroke-width="6"/>`;
  };
  return `<svg class="identity-pants-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 220 210" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" xmlns="http://www.w3.org/2000/svg">
    ${defs(id, colors.pants, colors.trim)}
    <ellipse cx="110" cy="202" rx="76" ry="7" fill="#000000" opacity=".28"/>
    ${leg('left')}${leg('right')}
    <path d="M58 22 h104 l8 24 q-60 12 -120 0z" fill="url(#${id}-fabric)" stroke="${darken(colors.pants, .45)}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M58 22 h104 v15 H58z" fill="${colors.trim}"/>
    <g fill="${darken(colors.trim, .3)}">
      <rect x="68" y="20" width="7" height="22" rx="2"/><rect x="94" y="20" width="7" height="22" rx="2"/>
      <rect x="120" y="20" width="7" height="22" rx="2"/><rect x="146" y="20" width="7" height="22" rx="2"/>
    </g>
    <rect x="99" y="23" width="22" height="13" rx="3" fill="none" stroke="#e8edf2" stroke-width="3"/>
    <text x="110" y="56" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="12" font-weight="900" fill="${readableOn(colors.pants, ['#ffffff', '#111111', colors.trim])}">${escapeHtml(monogramFor(team))}</text>
    <path d="M110 62 v34" stroke="${darken(colors.pants, .4)}" stroke-width="2.5" stroke-dasharray="5 4"/>
  </svg>`;
}

// Casco di profilo: calotta lucida, striscia sul colmo, decal con
// monogramma, foro orecchio, griglia a barre con attacchi e
// sottogola. Di lato si legge come un casco vero anche a 36px.
export function helmetSvg(team, type = 'home', options = {}) {
  const kit = kitFor(team, type);
  const colors = resolvedKitColors(team, type);
  svgInstance += 1;
  const id = `helmet-${svgInstance}`;
  const stripeColor = colors.helmetStripe;
  const stripes = kit.helmetStripe === 'single'
    ? `<path d="M104 12 C142 6 184 30 204 70 L186 80 C166 44 134 26 100 30 Z" fill="${stripeColor}"/>
       <path d="M100 30 C134 26 166 44 186 80" fill="none" stroke="${darken(stripeColor, .3)}" stroke-width="2"/>`
    : kit.helmetStripe === 'double'
      ? `<path d="M92 16 C132 6 178 30 200 70 L188 78 C166 42 128 24 90 30 Z" fill="${stripeColor}"/>
         <path d="M116 12 C150 10 188 34 206 70 L196 76 C178 42 146 24 114 26 Z" fill="${stripeColor}"/>`
      : '';
  const decalText = readableOn(colors.trim, ['#ffffff', '#111111']);
  const logo = kit.helmetLogo
    ? `<g aria-hidden="true">
        <circle cx="92" cy="86" r="32" fill="${colors.trim}" stroke="${darken(colors.trim, .35)}" stroke-width="3"/>
        <circle cx="92" cy="86" r="26.5" fill="none" stroke="${lighten(colors.trim, .45)}" stroke-width="2"/>
        <path d="M65 102 q27 12 54 0 l-4 10 q-23 9 -46 0z" fill="${darken(colors.trim, .22)}"/>
        <text x="92" y="98" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="27" font-weight="900" letter-spacing="1" fill="${decalText}">${escapeHtml(monogramFor(team))}</text>
      </g>`
    : '';
  const label = options.label ?? `Casco divisa ${type} ${wordmarkFor(team)}`;
  const shell = 'M30 150 C14 94 42 38 96 19 C148 1 202 36 210 88 C214 118 205 143 186 153 '
    + 'L130 157 C113 157 102 146 96 129 C90 112 75 105 60 112 C46 119 42 134 45 152 Z';
  return `<svg class="identity-helmet-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 252 190" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" data-helmet-shell="${escapeHtml(kit.helmetShell)}" data-helmet-stripe="${escapeHtml(kit.helmetStripe)}" xmlns="http://www.w3.org/2000/svg">
    ${defs(id, colors.helmet, colors.trim)}
    <clipPath id="${id}-clip"><path d="${shell}"/></clipPath>
    <ellipse cx="118" cy="178" rx="92" ry="8" fill="#000000" opacity=".28"/>
    <path d="${shell}" fill="url(#${id}-fabric)" stroke="${darken(colors.helmet, .5)}" stroke-width="3.5" stroke-linejoin="round"/>
    <g clip-path="url(#${id}-clip)">
      ${stripes}
      <ellipse cx="88" cy="48" rx="62" ry="24" fill="#ffffff" opacity=".26" transform="rotate(-18 88 48)"/>
      <path d="M28 150 C70 128 150 128 210 96 L214 160 L20 160Z" fill="#000000" opacity=".14"/>
      <g fill="${darken(colors.helmet, .45)}" opacity=".8">
        <ellipse cx="66" cy="52" rx="7" ry="4" transform="rotate(-24 66 52)"/>
        <ellipse cx="142" cy="34" rx="7" ry="4" transform="rotate(14 142 34)"/>
        <ellipse cx="176" cy="58" rx="6" ry="3.6" transform="rotate(34 176 58)"/>
      </g>
    </g>
    ${logo}
    <path d="M45 152 q42 10 88 6 l-4 12 q-46 4 -86 -4z" fill="${darken(colors.helmet, .3)}"/>
    <circle cx="118" cy="126" r="13" fill="${darken(colors.helmet, .55)}" stroke="${lighten(colors.helmet, .35)}" stroke-width="3"/>
    <circle cx="118" cy="126" r="6" fill="#0b0e13"/>
    <path d="M118 139 q34 22 74 18" fill="none" stroke="#e8edf2" stroke-width="7" stroke-linecap="round"/>
    <circle cx="158" cy="152" r="6" fill="${colors.trim}" stroke="${darken(colors.trim, .35)}" stroke-width="2"/>
    <g fill="none" stroke="${colors.facemask}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M194 78 L238 92 M206 84 L214 136 M196 110 L240 116 M226 90 L232 136 M188 140 h50"/>
    </g>
    <g fill="${darken(colors.facemask, .25)}">
      <circle cx="196" cy="76" r="7"/><circle cx="188" cy="140" r="7"/>
    </g>
    <path d="M188 62 q16 -6 24 4 l-4 14 q-12 -8 -24 -4z" fill="${colors.trim}" stroke="${darken(colors.trim, .35)}" stroke-width="2"/>
    <text x="199" y="75" text-anchor="middle" font-size="11" fill="${decalText}">★</text>
  </svg>`;
}

const CREST_SHAPES = {
  classico: 'M60 5 L108 20 v42 q0 36 -48 53 q-48 -17 -48 -53 V20 Z',
  moderno: 'M60 4 L104 28 v52 L60 116 L16 80 V28 Z',
  universitario: 'M14 12 h92 v92 h-92 Z',
  aggressivo: 'M22 6 h88 l-16 108 H6 Z',
};
const CREST_INNER = {
  classico: 'M60 15 L99 27 v35 q0 29 -39 43 q-39 -14 -39 -43 V27 Z',
  moderno: 'M60 15 L95 34 v41 L60 104 L25 75 V34 Z',
  universitario: 'M23 21 h74 v74 h-74 Z',
  aggressivo: 'M30 15 h70 l-13 90 H17 Z',
};

export function monogramSvg(team, options = {}) {
  const identity = ensureTeamIdentity(team);
  const style = options.style ?? identity?.monogramStyle ?? 'classico';
  const colors = resolvedKitColors(team, 'home');
  svgInstance += 1;
  const id = `crest-${svgInstance}`;
  const letters = monogramFor(team);
  const first = escapeHtml(letters[0] ?? 'T');
  const second = escapeHtml(letters[1] ?? 'B');
  const letterColor = readableOn(colors.primary, ['#ffffff', colors.accent]);
  const font = style === 'classico' ? 'Georgia, serif' : DISPLAY_FONT;
  const skew = style === 'aggressivo' || style === 'moderno' ? ' transform="skewX(-7)"' : '';
  const label = options.label ?? `Monogramma ${letters} ${wordmarkFor(team)}`;
  const rivets = style === 'universitario'
    ? `<g fill="${lighten(colors.accent, .25)}"><circle cx="23" cy="21" r="3"/><circle cx="97" cy="21" r="3"/><circle cx="23" cy="95" r="3"/><circle cx="97" cy="95" r="3"/></g>`
    : '';
  return `<svg class="identity-monogram-svg identity-style-${escapeHtml(style)} ${escapeHtml(options.className ?? '')}" viewBox="0 0 120 120" role="img" aria-label="${escapeHtml(label)}" data-monogram-style="${escapeHtml(style)}" xmlns="http://www.w3.org/2000/svg">
    ${defs(id, colors.primary, colors.accent)}
    <clipPath id="${id}-clip"><path d="${CREST_INNER[style] ?? CREST_INNER.classico}"/></clipPath>
    <path d="${CREST_SHAPES[style] ?? CREST_SHAPES.classico}" fill="${colors.accent}" stroke="${darken(colors.accent, .4)}" stroke-width="3" stroke-linejoin="round"/>
    <path d="${CREST_INNER[style] ?? CREST_INNER.classico}" fill="url(#${id}-fabric)" stroke="${lighten(colors.primary, .35)}" stroke-width="2" stroke-linejoin="round"/>
    <g clip-path="url(#${id}-clip)">
      <path d="M8 96 L76 8 h28 L36 112z" fill="${colors.accent}" opacity=".28"/>
      <path d="M0 34 q60 -18 120 0 v18 q-60 -16 -120 0z" fill="#ffffff" opacity=".12"/>
      <rect x="0" y="0" width="120" height="120" fill="url(#${id}-mesh)"/>
    </g>
    ${rivets}
    <g${skew} font-family="${font}" font-weight="900">
      <text x="47" y="74" text-anchor="middle" font-size="52" fill="${darken(colors.primary, .45)}" opacity=".65">${first}</text>
      <text x="44" y="72" text-anchor="middle" font-size="52" fill="${letterColor}" stroke="${darken(colors.primary, .35)}" stroke-width="1.6" paint-order="stroke">${first}</text>
      <text x="78" y="74" text-anchor="middle" font-size="52" fill="${colors.accent}" stroke="${darken(colors.accent, .45)}" stroke-width="1.6" paint-order="stroke">${second}</text>
    </g>
    <g aria-hidden="true">
      <ellipse cx="60" cy="96" rx="15" ry="8" fill="#7a3b16" stroke="#4c220c" stroke-width="2" transform="rotate(-18 60 98)"/>
      <path d="M50 102 l20 -8 M55 99 l3 5 M61 96 l3 5 M67 94 l3 5" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    </g>
    <text x="60" y="30" text-anchor="middle" font-size="12" fill="${colors.accent}">★</text>
  </svg>`;
}

export function wordmarkHtml(team, options = {}) {
  const identity = ensureTeamIdentity(team);
  const style = options.style ?? identity?.wordmarkStyle ?? 'classico';
  const colors = resolvedKitColors(team, 'home');
  const text = options.text ?? wordmarkFor(team);
  return `<span class="identity-wordmark identity-style-${escapeHtml(style)} ${escapeHtml(options.className ?? '')}" data-wordmark-style="${escapeHtml(style)}" style="--identity-primary:${colors.primary};--identity-accent:${colors.accent}">${escapeHtml(text)}</span>`;
}

// Anteprima completa da presentazione kit: maglia fronte dominante
// al centro, casco e retro ai lati, pantaloni in basso. Il palco
// (sfondo, linee del campo, didascalie) sta in identity.css.
export function kitPreviewHtml(team, type = 'home', options = {}) {
  const colors = resolvedKitColors(team, type);
  const captions = options.captions !== false;
  const figure = (markup, caption, role) => `<figure class="identity-kit-figure identity-kit-${role}">${markup}${captions ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
  return `<div class="identity-kit-preview" data-kit-type="${escapeHtml(type)}" style="--identity-primary:${colors.primary};--identity-accent:${colors.accent};--identity-jersey:${colors.jersey}">
    <span class="identity-preview-wordmark" aria-hidden="true">${wordmarkHtml(team)}</span>
    ${figure(helmetSvg(team, type, options), 'Casco', 'helmet')}
    ${figure(kitSvg(team, type, { ...options, view: 'back' }), 'Retro', 'back')}
    ${figure(pantsSvg(team, type, options), 'Pantaloni', 'pants')}
    ${figure(kitSvg(team, type, { ...options, view: 'front' }), 'Fronte', 'front')}
  </div>`;
}
