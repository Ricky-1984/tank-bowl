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
    <pattern id="${id}-mesh" width="6" height="6" patternUnits="userSpaceOnUse">
      <circle cx="1.4" cy="1.4" r=".85" fill="#000000" opacity=".09"/>
      <circle cx="4.4" cy="4.4" r=".85" fill="#ffffff" opacity=".06"/>
    </pattern>
  </defs>`;
}

// Patch e monogrammi stanno sulle maniche, cuciti lungo la linea
// della spalla: mai adesivi galleggianti sul petto. Se una manica
// non ha patch, porta il monogramma ricamato sul polsino.
function sleeveIdentityMarkup(team, colors, { captain, championPatch }) {
  const letters = escapeHtml(monogramFor(team));
  const monoColor = readableOn(colors.trim, ['#ffffff', '#111111']);
  let left = `<g class="kit-sleeve-monogram" transform="rotate(-24 42 88)" aria-hidden="true">
      <text x="42" y="94" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="15" font-weight="900" letter-spacing=".5" fill="${monoColor}" stroke="${darken(colors.trim, .35)}" stroke-width=".8" paint-order="stroke">${letters}</text>
    </g>`;
  let right = `<g class="kit-sleeve-monogram" transform="rotate(24 198 88)" aria-hidden="true">
      <text x="198" y="94" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="15" font-weight="900" letter-spacing=".5" fill="${monoColor}" stroke="${darken(colors.trim, .35)}" stroke-width=".8" paint-order="stroke">${letters}</text>
    </g>`;
  if (championPatch) {
    const season = Number.isFinite(championPatch) ? championPatch : '';
    left = `<g class="kit-patch kit-patch-champion" transform="rotate(-18 43 82)" aria-hidden="true">
      <path d="M28 64 h30 v17 q0 14 -15 20 q-15 -6 -15 -20z" fill="#f2c14e" stroke="#8a5a00" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M31.5 67.5 h23 v13 q0 11 -11.5 15.5 q-11.5 -4.5 -11.5 -15.5z" fill="none" stroke="#fff3c4" stroke-width="1.3" stroke-dasharray="2.4 2.2"/>
      <text x="43" y="82" text-anchor="middle" font-size="14" fill="#5c3a00">★</text>
      ${season ? `<text x="43" y="93" text-anchor="middle" font-family="${FONT}" font-size="7.5" font-weight="900" letter-spacing=".4" fill="#5c3a00">${season}</text>` : ''}
    </g>`;
  }
  if (captain) {
    right = `<g class="kit-patch kit-patch-captain" transform="rotate(18 197 82)" aria-hidden="true">
      <circle cx="197" cy="82" r="14" fill="#ffffff" stroke="${colors.trim}" stroke-width="3.2"/>
      <circle cx="197" cy="82" r="10.6" fill="none" stroke="${darken(colors.trim, .15)}" stroke-width="1.3" stroke-dasharray="2.4 2.4"/>
      <text x="197" y="88.5" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="15" font-weight="900" fill="#111111">C</text>
    </g>`;
  }
  return left + right;
}

// Stemma cucito nel colletto: lo scudo nasce dalla V, con piping
// che lo collega alle cuciture delle spalle. Non è un logo appoggiato
// sopra la maglia, è parte della costruzione del capo.
function integratedCrestMarkup(team, colors, id, scale = 1, dy = 0) {
  const letters = escapeHtml(monogramFor(team));
  const field = darken(colors.jersey, .16);
  const letterColor = readableOn(field, ['#ffffff', colors.trim]);
  const shield = 'M120 30 L138 37 v15 q0 14 -18 21 q-18 -7 -18 -21 V37 Z';
  return `<g class="kit-integrated-crest" transform="translate(120 ${51 + dy}) scale(${scale}) translate(-120 -51)" aria-hidden="true">
    <path d="M102 38 C88 34 72 36 58 44 M138 38 C152 34 168 36 182 44" fill="none" stroke="${colors.trim}" stroke-width="3" stroke-linecap="round"/>
    <path d="${shield}" fill="${field}" stroke="${colors.trim}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M120 35 L133 40 v12 q0 11 -13 16 q-13 -5 -13 -16 V40 Z" fill="none" stroke="${lighten(colors.trim, .35)}" stroke-width="1.4" stroke-dasharray="2.6 2.4" stroke-linejoin="round"/>
    <path d="${shield}" fill="url(#${id}-mesh)"/>
    <path d="M104 58 q16 7 32 0 l-2 7 q-14 6 -28 0z" fill="${colors.trim}" opacity=".9"/>
    <text x="120" y="57" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="16" font-weight="900" letter-spacing=".5" fill="${letterColor}" stroke="${darken(field, .4)}" stroke-width=".8" paint-order="stroke">${letters}</text>
  </g>`;
}

// Motivi dei sei modelli, disegnati dentro la silhouette (clip).
// Le strisce seguono polsini e cuciture, non galleggiano sul tessuto.
function modelMarkup(kit, colors, id) {
  const trim = `url(#${id}-trim)`;
  const detail = colors.detail;
  switch (kit.model) {
    case 'maniche-strisce':
      return `<g fill="none" stroke-linecap="round">
        <path d="M22 78 L62 96 M27 94 L64 110 M218 78 L178 96 M213 94 L176 110" stroke="${trim}" stroke-width="8"/>
        <path d="M24 86 L63 103 M216 86 L177 103" stroke="${detail}" stroke-width="3"/>
        <path d="M62 124 q-3 42 -1 84 M178 124 q3 42 1 84" stroke="${trim}" stroke-width="4" opacity=".7"/>
      </g>`;
    case 'spalle-contrasto':
      return `<path d="M40 34 Q120 16 200 34 L224 82 L184 104 Q120 78 56 104 L16 82 Z" fill="${trim}"/>
        <path d="M56 104 Q120 78 184 104" fill="none" stroke="${detail}" stroke-width="5"/>
        <path d="M56 112 Q120 87 184 112" fill="none" stroke="${colors.jersey}" stroke-width="2.5" opacity=".6"/>`;
    case 'banda-diagonale':
      return `<path d="M48 216 L154 24 h40 L88 216z" fill="${trim}"/>
        <path d="M96 216 L198 42 l12 18 L118 216z" fill="${detail}" opacity=".92"/>
        <path d="M42 216 L148 24" stroke="${lighten(colors.trim, .35)}" stroke-width="3" opacity=".75"/>`;
    case 'pannelli-laterali':
      return `<path d="M56 106 q13 9 15 32 l2 76 h-17 q-3 -56 0 -108z M184 106 q-13 9 -15 32 l-2 76 h17 q3 -56 0 -108z" fill="${trim}"/>
        <path d="M73 124 q4 44 4 90 M167 124 q-4 44 -4 90" fill="none" stroke="${detail}" stroke-width="4"/>
        <path d="M22 88 L62 104 M218 88 L178 104" stroke="${trim}" stroke-width="8" fill="none"/>`;
    case 'retro':
      return `<path d="M54 96 h132 v12 H54z M54 114 h132 v6 H54z" fill="${trim}"/>
        <path d="M54 108 h132" stroke="${detail}" stroke-width="3"/>
        <g fill="none" stroke-linecap="round">
          <path d="M23 82 L62 99 M217 82 L178 99" stroke="${trim}" stroke-width="7"/>
          <path d="M26 94 L63 109 M214 94 L177 109" stroke="${detail}" stroke-width="3"/>
        </g>`;
    default: // classica: polsini doppi e piping laterale
      return `<g fill="none" stroke-linecap="round">
        <path d="M24 88 L63 104 M216 88 L177 104" stroke="${trim}" stroke-width="9"/>
        <path d="M28 100 L64 114 M212 100 L176 114" stroke="${detail}" stroke-width="3.5"/>
        <path d="M63 126 q-4 42 -2 82 M177 126 q4 42 2 82" stroke="${trim}" stroke-width="3.5" opacity=".75"/>
      </g>`;
  }
}

function numberMarkup(kit, colors, number, y = 184, size = 76) {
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
// Il nome sta su un pannello petto cucito (bordo, piping, impunture)
// e nome/numero/patch vengono coperti da mesh, pieghe e luce:
// sembrano ricamati nel tessuto, non incollati sopra.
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
  // Silhouette da paraspalle: spalle larghe e piatte, maniche corte
  // angolate, torso che si stringe in vita.
  const jerseyPath = 'M84 20 C96 34 144 34 156 20 L196 32 C210 46 220 66 226 88 '
    + 'L190 112 C186 132 184 168 186 208 C150 217 90 217 54 208 '
    + 'C56 168 54 132 50 112 L14 88 C20 66 30 46 44 32 Z';
  const label = options.label
    ?? `Divisa ${type} ${wordmarkFor(team)}, modello ${kit.model}, ${view === 'back' ? 'retro' : 'fronte'}`;
  const teamName = String(team?.name ?? '').toUpperCase();
  const nameSize = teamName.length > 12 ? 14 : teamName.length > 8 ? 17 : 20;
  const surname = String(name).toUpperCase();
  const surnameSize = surname.length > 12 ? 15 : surname.length > 8 ? 18 : 21;
  const panelFill = darken(colors.jersey, .13);
  const topText = view === 'back'
    ? (name ? `<g class="kit-chest-panel">
        <path d="M56 54 Q120 40 184 54 L181 92 Q120 78 59 92 Z" fill="${panelFill}"/>
        <path d="M56 54 Q120 40 184 54 M59 92 Q120 78 181 92" fill="none" stroke="${colors.trim}" stroke-width="3"/>
        <path d="M61 60 Q120 47 179 60 M63 86 Q120 73 177 86" fill="none" stroke="${lighten(colors.trim, .3)}" stroke-width="1.4" stroke-dasharray="4 3" opacity=".8"/>
        <path id="${id}-arc" d="M64 82 Q120 66 176 82" fill="none"/>
        <text font-family="${FONT}" font-size="${surnameSize}" font-weight="900" letter-spacing="1.5" fill="${colors.number}" stroke="${darken(colors.jersey, .35)}" stroke-width=".8" paint-order="stroke"><textPath href="#${id}-arc" startOffset="50%" text-anchor="middle">${escapeHtml(surname)}</textPath></text>
      </g>` : '')
    : `<g class="kit-chest-panel">
        <path d="M54 66 Q120 50 186 66 L183 106 Q120 90 57 106 Z" fill="${panelFill}" opacity=".92"/>
        <path d="M54 66 Q120 50 186 66 M57 106 Q120 90 183 106" fill="none" stroke="${colors.trim}" stroke-width="3"/>
        <path d="M59 72 Q120 57 181 72 M61 100 Q120 85 179 100" fill="none" stroke="${lighten(colors.trim, .3)}" stroke-width="1.4" stroke-dasharray="4 3" opacity=".8"/>
        <path id="${id}-arc" d="M64 97 Q120 79 176 97" fill="none"/>
        <text font-family="${DISPLAY_FONT}" font-size="${nameSize}" font-weight="900" letter-spacing="2.5" fill="${colors.number}" stroke="${darken(colors.jersey, .35)}" stroke-width=".8" paint-order="stroke"><textPath href="#${id}-arc" startOffset="50%" text-anchor="middle">${escapeHtml(teamName)}</textPath></text>
      </g>`;
  return `<svg class="identity-kit-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 240 230" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" data-kit-model="${escapeHtml(kit.model)}" data-kit-view="${view}" xmlns="http://www.w3.org/2000/svg">
    ${defs(id, colors.jersey, colors.trim)}
    <clipPath id="${id}-clip"><path d="${jerseyPath}"/></clipPath>
    <ellipse cx="120" cy="220" rx="82" ry="8" fill="#000000" opacity=".28"/>
    <path d="${jerseyPath}" fill="url(#${id}-fabric)" stroke="${darken(colors.jersey, .45)}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${id}-clip)">
      ${modelMarkup(kit, colors, id)}
      <path d="M44 32 Q84 52 96 34 M196 32 Q156 52 144 34" fill="none" stroke="#000000" stroke-width="10" opacity=".10"/>
      ${topText}
      ${numberMarkup(kit, colors, number, view === 'back' ? 188 : 184, view === 'back' ? 82 : 76)}
      ${sleeveIdentityMarkup(team, colors, { captain: options.captain === true, championPatch })}
      <rect x="0" y="0" width="240" height="230" fill="url(#${id}-mesh)"/>
      <path d="M50 112 q8 48 6 96 l-7 2 q-4 -50 1 -98z M190 112 q-8 48 -6 96 l7 2 q4 -50 -1 -98z" fill="#000000" opacity=".16"/>
      <path d="M78 104 q-5 50 1 102 M162 104 q5 50 -1 102" fill="none" stroke="#ffffff" stroke-width="7" opacity=".09" stroke-linecap="round"/>
      <path d="M70 154 q50 11 100 0" fill="none" stroke="#000000" stroke-width="6" opacity=".10" stroke-linecap="round"/>
      <rect x="38" y="0" width="164" height="230" fill="url(#${id}-sheen)"/>
      <path d="M54 200 q66 10 132 0 l1 10 q-67 10 -134 0z" fill="${colors.trim}"/>
      <path d="M54 200 q66 10 132 0" fill="none" stroke="${lighten(colors.trim, .4)}" stroke-width="2"/>
      <text x="120" y="211" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="9.5" font-weight="900" letter-spacing="1" fill="${readableOn(colors.trim, ['#ffffff', '#111111'])}">${escapeHtml(monogramFor(team))}</text>
    </g>
    <path d="M44 32 q24 30 30 72 M196 32 q-24 30 -30 72" fill="none" stroke="${darken(colors.jersey, .4)}" stroke-width="2.5" stroke-dasharray="5 4" opacity=".75"/>
    <path d="M84 20 C96 34 144 34 156 20 L144 14 C134 26 106 26 96 14 Z" fill="${colors.trim}" stroke="${darken(colors.trim, .3)}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M96 14 C106 26 134 26 144 14 L138 24 C129 33 111 33 102 24 Z" fill="${darken(colors.jersey, .35)}"/>
    ${integratedCrestMarkup(team, colors, id, view === 'back' ? .52 : 1, view === 'back' ? -10 : 0)}
  </svg>`;
}

// Pantaloni da football veri: un capo solo, fianchi e cosce con
// protezioni, gamba che si stringe al ginocchio, striscia laterale
// continua dalla cintura all'orlo, calze affusolate.
export function pantsSvg(team, type = 'home', options = {}) {
  const colors = resolvedKitColors(team, type);
  svgInstance += 1;
  const id = `pants-${svgInstance}`;
  const label = options.label ?? `Pantaloni divisa ${type} ${wordmarkFor(team)}`;
  const letters = escapeHtml(monogramFor(team));
  const silhouette = 'M58 24 h104 l12 30 c7 36 5 76 -5 116 l-42 3 c-4 -34 -9 -58 -17 -78 '
    + 'c-8 20 -13 44 -17 78 l-42 -3 c-10 -40 -12 -80 -5 -116 Z';
  const legShade = (flip) => `<path d="${flip
    ? 'M127 96 c7 24 11 48 14 76 l24 -2 c5 -34 6 -66 2 -98 c-14 10 -27 17 -40 24z'
    : 'M113 96 c-7 24 -11 48 -14 76 l-24 -2 c-5 -34 -6 -66 -2 -98 c14 10 27 17 40 24z'}"
    fill="#ffffff" opacity=".10"/>`;
  const thighPad = (flip) => {
    const cx = flip ? 148 : 72;
    const pad = flip
      ? 'M126 78 q24 -8 42 2 c3 30 1 58 -4 84 l-34 2 c-5 -30 -7 -60 -4 -88z'
      : 'M94 78 q-24 -8 -42 2 c-3 30 -1 58 4 84 l34 2 c5 -30 7 -60 4 -88z';
    return `<path class="pants-thigh-pad" d="${pad}" fill="${lighten(colors.pants, .07)}" stroke="${darken(colors.pants, .38)}" stroke-width="2" stroke-linejoin="round"/>
      <path d="${flip ? 'M132 88 q18 -6 31 1 M131 154 q17 3 31 0' : 'M88 88 q-18 -6 -31 1 M89 154 q-17 3 -31 0'}" fill="none" stroke="${darken(colors.pants, .3)}" stroke-width="1.8" opacity=".65"/>
      <ellipse class="pants-knee-pad" cx="${cx}" cy="146" rx="17" ry="13" fill="#ffffff" opacity=".13"/>
      <ellipse cx="${cx}" cy="146" rx="17" ry="13" fill="none" stroke="${darken(colors.pants, .35)}" stroke-width="1.6" opacity=".55"/>`;
  };
  const sideStripe = (flip) => `<path class="pants-side-stripe" d="${flip
    ? 'M162 26 l10 32 c6 34 4 72 -3 112 l-13 1 c6 -40 7 -78 1 -112 l-7 -33z'
    : 'M58 26 l-10 32 c-6 34 -4 72 3 112 l13 1 c-6 -40 -7 -78 -1 -112 l7 -33z'}"
    fill="${colors.trim}"/>
    <path d="${flip ? 'M156 28 l8 31 c5 33 4 70 -2 110' : 'M64 28 l-8 31 c-5 33 -4 70 2 110'}"
      fill="none" stroke="${colors.detail}" stroke-width="3"/>`;
  const sock = (flip) => {
    const x = flip ? 128 : 52;
    return `<g class="pants-sock">
      <path d="M${x} 164 h38 l-4 48 q-15 6 -30 0z" fill="${lighten(colors.pants, .1)}" stroke="${darken(colors.pants, .42)}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M${x + 1} 184 h36 M${x + 2} 193 h34" stroke="${colors.trim}" stroke-width="6"/>
      <path d="M${x + 8} 178 q-2 16 1 32 M${x + 30} 178 q2 16 -1 32" fill="none" stroke="#000000" stroke-width="4" opacity=".12"/>
    </g>`;
  };
  return `<svg class="identity-pants-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 220 228" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" xmlns="http://www.w3.org/2000/svg">
    ${defs(id, colors.pants, colors.trim)}
    <clipPath id="${id}-clip"><path d="${silhouette}"/></clipPath>
    <ellipse cx="110" cy="219" rx="78" ry="7" fill="#000000" opacity=".28"/>
    ${sock(false)}${sock(true)}
    <path d="${silhouette}" fill="url(#${id}-fabric)" stroke="${darken(colors.pants, .45)}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${id}-clip)">
      ${legShade(false)}${legShade(true)}
      ${sideStripe(false)}${sideStripe(true)}
      ${thighPad(false)}${thighPad(true)}
      <path d="M110 58 v38 M96 96 q14 10 28 0" fill="none" stroke="${darken(colors.pants, .42)}" stroke-width="2.4" stroke-dasharray="5 4"/>
      <path d="M62 62 q20 14 40 12 M158 62 q-20 14 -40 12" fill="none" stroke="#000000" stroke-width="6" opacity=".12" stroke-linecap="round"/>
      <path d="M58 122 q16 6 34 2 M162 122 q-16 6 -34 2" fill="none" stroke="#000000" stroke-width="5" opacity=".10" stroke-linecap="round"/>
      <rect x="34" y="20" width="152" height="156" fill="url(#${id}-mesh)"/>
      <rect x="42" y="20" width="136" height="156" fill="url(#${id}-sheen)"/>
      <path d="M50 166 l43 3 M170 166 l-43 3" stroke="${colors.trim}" stroke-width="5"/>
    </g>
    <path d="M56 22 h108 l4 24 q-58 10 -116 0z" fill="url(#${id}-fabric)" stroke="${darken(colors.pants, .45)}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M56 22 h108 v5 H56z M56 40 h108 v4 H56z" fill="${colors.trim}"/>
    <path d="M57 28 h106 v8 H57z" fill="${darken(colors.trim, .12)}"/>
    <g fill="${darken(colors.pants, .18)}" stroke="${darken(colors.pants, .42)}" stroke-width="1.4">
      <rect x="68" y="20" width="6" height="24" rx="2"/><rect x="90" y="20" width="6" height="24" rx="2"/>
      <rect x="124" y="20" width="6" height="24" rx="2"/><rect x="146" y="20" width="6" height="24" rx="2"/>
    </g>
    <rect x="101" y="26" width="18" height="11" rx="3" fill="none" stroke="#c7d0da" stroke-width="2.6"/>
    <path d="M103 48 l7 7 7 -7 M103 57 l7 7 7 -7" fill="none" stroke="${colors.trim}" stroke-width="2.2" stroke-linecap="round"/>
    <g class="pants-thigh-crest" aria-hidden="true">
      <path d="M60 52 l13 -4 13 4 v11 q0 10 -13 15 q-13 -5 -13 -15z" fill="${colors.trim}" stroke="${darken(colors.trim, .35)}" stroke-width="2.2" stroke-linejoin="round"/>
      <text x="73" y="70" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="11" font-weight="900" fill="${readableOn(colors.trim, ['#ffffff', '#111111'])}">${letters}</text>
    </g>
  </svg>`;
}

// Casco di profilo, quarto ridisegno sulle proporzioni di un casco
// vero visto di lato: scocca lunga fronto-occipitale con colmo
// quasi piatto e cresta centrale, fronte che scende ripida alla
// visiera, apertura viso incavata con imbottitura scura visibile,
// flap mascella che avanza sotto lo zigomo, bordo inferiore curvo
// (mai piatto), griglia sagomata che nasce dalla fronte, sporge
// davanti alla bocca e rientra alla mascella. Decal dipinta sulla
// fiancata seguendo la curvatura, striscia corona lungo la cresta,
// foro orecchio a metà altezza, sottogola teso verso la mentoniera.
// Leggibile anche a 36px: silhouette, apertura e griglia dominano.
export function helmetSvg(team, type = 'home', options = {}) {
  const kit = kitFor(team, type);
  const colors = resolvedKitColors(team, type);
  svgInstance += 1;
  const id = `helmet-${svgInstance}`;
  const dist = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
  const pickPaint = (candidates) => candidates.find((c) => dist(c, colors.helmet) > 72) ?? '#ffffff';
  const stripeColor = pickPaint([colors.trim, colors.accent, colors.primary, '#ffffff']);
  const shellLum = rgb(colors.helmet).reduce((sum, v, i) => sum + v * [.299, .587, .114][i], 0);
  const decalColor = shellLum > 190 ? colors.primary : '#ffffff';
  const decalOutline = shellLum > 190 ? colors.accent : stripeColor;
  const dark = darken(colors.helmet, .55);
  // Striscia corona: banda che segue la cresta dal retro alla
  // fronte, larga al colmo e affusolata alle estremità.
  const stripes = kit.helmetStripe === 'single'
    ? `<path class="helmet-crown-stripe" d="M66 88 C98 52 152 38 202 47 C224 51 240 63 250 79 L241 86 C229 70 211 60 189 56 C144 48 102 61 76 95 Z" fill="${stripeColor}"/>
       <path d="M76 95 C102 61 144 48 189 56 C211 60 229 70 241 86 L237 90 C223 74 205 65 185 61 C142 53 106 66 82 99 Z" fill="#ffffff" opacity=".45"/>`
    : kit.helmetStripe === 'double'
      ? `<path class="helmet-crown-stripe" d="M60 100 C94 58 150 42 202 52 C226 56 244 70 254 89 L247 95 C235 77 217 66 193 62 C144 53 100 69 70 106 Z" fill="${stripeColor}"/>
         <path class="helmet-crown-stripe" d="M72 82 C104 48 156 35 202 44 C222 48 236 58 246 73 L239 80 C227 65 209 56 187 53 C144 46 104 59 82 88 Z" fill="${stripeColor}"/>`
      : '';
  const logo = kit.helmetLogo
    ? `<g class="helmet-painted-decal" aria-hidden="true">
        <path d="M72 132 L184 118 L176 128 L80 140 Z" fill="${stripeColor}" opacity=".92"/>
        <g transform="translate(126 104) rotate(-4) skewX(-8)">
          <text x="3" y="24" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="54" font-weight="900" letter-spacing="-2" fill="#000000" opacity=".28">${escapeHtml(monogramFor(team))}</text>
          <text x="0" y="21" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="54" font-weight="900" letter-spacing="-2" fill="${decalColor}" stroke="${decalOutline}" stroke-width="2.2" paint-order="stroke">${escapeHtml(monogramFor(team))}</text>
        </g>
      </g>`
    : '';
  const label = options.label ?? `Casco divisa ${type} ${wordmarkFor(team)}`;
  // Silhouette scocca: occipite arrotondato a sinistra, colmo
  // allungato, fronte ripida, incavo viso, flap mascella avanzato,
  // bordo inferiore che risale verso il retro.
  const shell = 'M54 168 C40 130 50 90 78 64 C108 38 160 30 204 42 '
    + 'C234 50 254 70 260 96 L242 106 C236 122 228 134 218 144 '
    + 'C232 150 242 162 241 177 C237 191 222 198 200 199 '
    + 'C148 202 94 194 54 168 Z';
  const mask = colors.facemask;
  // Griglia sagomata: nasce alla fronte, sporge davanti alla
  // bocca con angolo morbido, rientra alla mascella.
  const maskFrame = 'M248 92 L302 104 Q321 109 319 131 L313 163 Q311 179 294 180 L232 175';
  const maskBars = 'M256 124 L318 131 M248 151 L314 155 M284 100 C286 126 287 152 287 179 M305 106 C305 130 304 155 303 179';
  return `<svg class="identity-helmet-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 340 248" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" data-helmet-shell="${escapeHtml(kit.helmetShell)}" data-helmet-stripe="${escapeHtml(kit.helmetStripe)}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="${id}-shell" x1="0" y1="0" x2=".7" y2="1">
        <stop offset="0" stop-color="${lighten(colors.helmet, .34)}"/>
        <stop offset=".26" stop-color="${colors.helmet}"/>
        <stop offset=".68" stop-color="${colors.helmet}"/>
        <stop offset="1" stop-color="${darken(colors.helmet, .38)}"/>
      </linearGradient>
      <radialGradient id="${id}-gloss" cx=".34" cy=".2" r=".75">
        <stop offset="0" stop-color="#ffffff" stop-opacity=".34"/>
        <stop offset=".45" stop-color="#ffffff" stop-opacity=".08"/>
        <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${id}-mask" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${lighten(mask, .45)}"/>
        <stop offset=".45" stop-color="${mask}"/>
        <stop offset="1" stop-color="${darken(mask, .32)}"/>
      </linearGradient>
      <clipPath id="${id}-clip"><path d="${shell}"/></clipPath>
    </defs>
    <ellipse cx="168" cy="228" rx="130" ry="9" fill="#000000" opacity=".30"/>
    <path class="helmet-face-opening" d="M242 102 C264 106 280 120 286 140 C289 158 282 174 264 182 L230 178 C240 154 244 128 242 102 Z" fill="#0b1017"/>
    <path d="M242 102 C264 106 280 120 286 140 C289 158 282 174 264 182 L255 180 C272 162 274 136 262 118 C255 109 248 104 242 102 Z" fill="#1b2634"/>
    <g class="helmet-facemask" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${maskFrame}" stroke="#05080d" stroke-width="12" opacity=".35" transform="translate(2 3)"/>
      <path d="${maskFrame}" stroke="url(#${id}-mask)" stroke-width="7.5"/>
      <path d="${maskBars}" stroke="url(#${id}-mask)" stroke-width="6"/>
      <path d="M246 92 L300 104 M258 124 L317 130" stroke="#ffffff" stroke-width="2" opacity=".6"/>
    </g>
    <path class="helmet-shell-profile" d="${shell}" fill="url(#${id}-shell)" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${id}-clip)">
      ${stripes}
      ${logo}
      <rect x="30" y="20" width="240" height="190" fill="url(#${id}-gloss)"/>
      <path d="M70 82 C104 52 156 42 204 52" fill="none" stroke="#ffffff" stroke-width="3.5" opacity=".34" stroke-linecap="round"/>
      <path class="helmet-crown-ridge" d="M64 104 C102 62 160 48 212 60 C230 64 244 76 254 92" fill="none" stroke="#000000" stroke-width="2.4" opacity=".18"/>
      <path d="M96 52 C88 96 88 144 98 188" fill="none" stroke="#000000" stroke-width="2.2" opacity=".14"/>
      <path class="helmet-side-seam" d="M84 66 C70 104 70 142 82 176" fill="none" stroke="#000000" stroke-width="2.4" opacity=".16"/>
      <path d="M88 66 C74 104 74 142 86 176" fill="none" stroke="#ffffff" stroke-width="1.8" opacity=".20"/>
      <path d="M44 178 C104 194 182 196 244 182 L244 214 L44 214 Z" fill="#000000" opacity=".16"/>
      <g fill="#000000" opacity=".30">
        <ellipse cx="112" cy="58" rx="8" ry="3.6" transform="rotate(-24 112 58)"/>
        <ellipse cx="196" cy="52" rx="8" ry="3.6" transform="rotate(14 196 52)"/>
        <ellipse cx="70" cy="118" rx="6" ry="3" transform="rotate(-52 70 118)"/>
      </g>
    </g>
    <path class="helmet-jaw-pad" d="M218 144 C232 150 242 162 241 177 C237 191 222 198 200 199 C194 199 188 198 182 197 C193 178 205 160 218 144 Z" fill="#000000" opacity=".20"/>
    <path d="M218 144 C205 160 193 178 182 197" fill="none" stroke="#ffffff" stroke-width="2.4" opacity=".28"/>
    <path d="M242 106 C236 122 228 134 218 144" fill="none" stroke="#ffffff" stroke-width="3" opacity=".36" stroke-linecap="round"/>
    <ellipse cx="128" cy="142" rx="11" ry="9" fill="#000000" opacity=".30" stroke="#ffffff" stroke-width="2.4" stroke-opacity=".40"/>
    <ellipse cx="128" cy="142" rx="5" ry="4" fill="#0a0f16" opacity=".88"/>
    <path d="M232 82 q16 -6 28 2 l-2 15 q-13 -7 -27 -3 Z" fill="${stripeColor}" stroke="${darken(stripeColor, .38)}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M236 88 q10 -3 20 1" fill="none" stroke="#ffffff" stroke-width="2.8" opacity=".75" stroke-linecap="round"/>
    <path d="M128 156 L192 178 L246 184" fill="none" stroke="#0a0e14" stroke-width="10" stroke-linecap="round" opacity=".30"/>
    <path d="M128 153 L192 175 L246 181" fill="none" stroke="#eef3f7" stroke-width="6.5" stroke-linecap="round"/>
    <path class="helmet-chin-cup" d="M240 172 L274 175 L268 191 Q254 196 242 189 Z" fill="#dfe7ee" stroke="#8d99a6" stroke-width="2.6" stroke-linejoin="round"/>
    <circle cx="182" cy="184" r="6.5" fill="${stripeColor}" stroke="${darken(stripeColor, .4)}" stroke-width="2.4"/>
    <g class="helmet-mask-clip" fill="#394656" stroke="#111923" stroke-width="2.4">
      <rect x="238" y="84" width="15" height="15" rx="5" transform="rotate(10 245 91)"/>
      <rect x="226" y="165" width="15" height="15" rx="5" transform="rotate(-8 233 172)"/>
    </g>
    <circle cx="245" cy="91" r="3.4" fill="#dbe4ee"/>
    <circle cx="233" cy="172" r="3.4" fill="#dbe4ee"/>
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
