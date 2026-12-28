// Mascotte squadra in SVG procedurale: corpo comune in divisa casa
// (maglia, monogramma, numero 00) e testa per archetipo. Solo
// presentazione: dati e regole in src/engine/team-identity.js,
// nessun bonus di gioco. Deve restare leggibile a 42px (banner
// punti) e convincente in grande (editor Divise, campioni).
import {
  ensureTeamIdentity, mascotFor, monogramFor, readableOn, resolvedKitColors,
} from '../../engine/team-identity.js';
import { escapeHtml } from './team-kit.js';

const DISPLAY_FONT = "'Arial Black', 'Archivo Black', system-ui, sans-serif";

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

// Pelle/pelo di base per archetipo, tinta dai colori squadra così la
// mascotte resta della squadra senza diventare un blob monocromo.
function headPalette(archetype, colors) {
  const base = {
    feroce: '#8a6a4f', agile: '#d98e4a', uccello: '#e8eef2',
    mitologica: '#3f9e8f', guerriero: '#e8b48c', robot: '#b9c6d2',
    oggetto: '#dfe7ee', natura: '#7fbf5a',
  }[archetype] ?? '#d9a066';
  const fur = mix(base, colors.primary, archetype === 'guerriero' ? 0.08 : 0.22);
  return {
    fur,
    furDark: darken(fur, 0.32),
    furLight: lighten(fur, 0.34),
    muzzle: lighten(fur, 0.52),
  };
}

function eyes(y = 82, angry = false, happy = true) {
  const brow = angry
    ? '<path d="M82 66 L106 76 M158 66 L134 76" stroke="#17202a" stroke-width="6" stroke-linecap="round"/>'
    : '<path d="M84 64 q11 -7 22 -2 M134 62 q11 -5 22 2" fill="none" stroke="#17202a" stroke-width="4.5" stroke-linecap="round" opacity=".65"/>';
  return `${brow}
    <ellipse cx="95" cy="${y}" rx="10" ry="12" fill="#ffffff"/>
    <ellipse cx="145" cy="${y}" rx="10" ry="12" fill="#ffffff"/>
    <circle cx="97" cy="${y + 2}" r="5.4" fill="#17202a"/>
    <circle cx="143" cy="${y + 2}" r="5.4" fill="#17202a"/>
    <circle cx="99" cy="${y}" r="1.8" fill="#ffffff"/>
    <circle cx="145" cy="${y}" r="1.8" fill="#ffffff"/>
    ${happy ? '' : ''}`;
}

function smile(y = 112, wide = false) {
  return `<path d="M${wide ? 92 : 102} ${y} q${wide ? 28 : 18} ${wide ? 20 : 14} ${wide ? 56 : 36} 0"
    fill="none" stroke="#17202a" stroke-width="5" stroke-linecap="round"/>
    <path d="M108 ${y + 8} q12 8 24 0 q-3 10 -12 10 q-9 0 -12 -10z" fill="#e2607a" opacity=".9"/>`;
}

function headMarkup(archetype, colors, palette) {
  const { fur, furDark, furLight, muzzle } = palette;
  const outline = darken(fur, 0.48);
  switch (archetype) {
    case 'feroce':
      return `<g class="mascot-head mascot-head-feroce">
        <circle cx="64" cy="48" r="20" fill="${furDark}" stroke="${outline}" stroke-width="4"/>
        <circle cx="176" cy="48" r="20" fill="${furDark}" stroke="${outline}" stroke-width="4"/>
        <circle cx="64" cy="48" r="10" fill="${colors.accent}"/>
        <circle cx="176" cy="48" r="10" fill="${colors.accent}"/>
        <ellipse cx="120" cy="84" rx="58" ry="54" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M64 58 q56 -30 112 0 q-8 -22 -56 -24 q-48 2 -56 24z" fill="${furDark}"/>
        <path d="M78 40 l8 18 M98 34 l5 18 M142 34 l-5 18 M162 40 l-8 18" stroke="${furDark}" stroke-width="6" stroke-linecap="round"/>
        ${eyes(80, true)}
        <ellipse cx="120" cy="112" rx="34" ry="24" fill="${muzzle}"/>
        <path d="M104 100 q16 -10 32 0 q-4 13 -16 13 q-12 0 -16 -13z" fill="#17202a"/>
        <path d="M120 112 v8 M120 120 q-14 12 -28 4 M120 120 q14 12 28 4" fill="none" stroke="#17202a" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M92 126 l6 16 l7 -14 M148 126 l-6 16 l-7 -14" fill="#ffffff" stroke="#c9d4de" stroke-width="2" stroke-linejoin="round"/>
      </g>`;
    case 'agile':
      return `<g class="mascot-head mascot-head-agile">
        <path d="M70 56 L48 6 L98 34z M170 56 L192 6 L142 34z" fill="${fur}" stroke="${outline}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M70 44 L60 20 L86 34z M170 44 L180 20 L154 34z" fill="#f4c7b8"/>
        <ellipse cx="120" cy="86" rx="54" ry="52" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M66 92 q-14 22 8 34 q-2 -20 6 -34z M174 92 q14 22 -8 34 q2 -20 -6 -34z" fill="${furLight}"/>
        <path d="M84 44 q36 -16 72 0 q-10 -14 -36 -15 q-26 1 -36 15z" fill="${furDark}"/>
        ${eyes(80)}
        <path d="M88 104 q32 26 64 0 q-6 30 -32 32 q-26 -2 -32 -32z" fill="${muzzle}"/>
        <ellipse cx="120" cy="108" rx="11" ry="8" fill="#17202a"/>
        ${smile(118)}
        <circle cx="76" cy="104" r="8" fill="#f2a0a0" opacity=".55"/>
        <circle cx="164" cy="104" r="8" fill="#f2a0a0" opacity=".55"/>
      </g>`;
    case 'uccello':
      return `<g class="mascot-head mascot-head-uccello">
        <path d="M98 38 q-8 -20 -26 -24 q18 0 30 14 M120 34 q-2 -22 -16 -32 q20 4 26 22 M142 38 q6 -18 24 -22 q-16 6 -20 22" fill="none" stroke="${colors.accent}" stroke-width="10" stroke-linecap="round"/>
        <ellipse cx="120" cy="86" rx="56" ry="54" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M64 74 q56 -34 112 0 q-6 -34 -56 -36 q-50 2 -56 36z" fill="${mix(colors.primary, '#ffffff', 0.18)}"/>
        <ellipse cx="95" cy="82" rx="19" ry="21" fill="#ffffff" stroke="${furDark}" stroke-width="3"/>
        <ellipse cx="145" cy="82" rx="19" ry="21" fill="#ffffff" stroke="${furDark}" stroke-width="3"/>
        <circle cx="97" cy="84" r="7" fill="#17202a"/><circle cx="143" cy="84" r="7" fill="#17202a"/>
        <circle cx="99" cy="81" r="2.2" fill="#ffffff"/><circle cx="145" cy="81" r="2.2" fill="#ffffff"/>
        <path d="M96 104 h48 l-24 26z" fill="#f59e0b" stroke="#b45309" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M96 104 h48" stroke="#b45309" stroke-width="3"/>
        <path d="M74 118 q-10 14 2 24 M166 118 q10 14 -2 24" fill="none" stroke="${furDark}" stroke-width="5" stroke-linecap="round"/>
      </g>`;
    case 'mitologica':
      return `<g class="mascot-head mascot-head-mitologica">
        <path d="M70 48 q-30 -8 -38 -38 q28 4 42 26z M170 48 q30 -8 38 -38 q-28 4 -42 26z" fill="#f2e3c6" stroke="#b89b62" stroke-width="4" stroke-linejoin="round"/>
        <path d="M62 78 q-26 6 -30 30 q20 2 34 -14z M178 78 q26 6 30 30 q-20 2 -34 -14z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.35)}" stroke-width="3.5" stroke-linejoin="round"/>
        <ellipse cx="120" cy="86" rx="56" ry="54" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M88 40 q10 -16 24 -8 q-4 12 -12 16z M128 32 q14 -8 24 8 q-8 8 -16 4z" fill="${colors.accent}"/>
        <path d="M76 52 q44 -22 88 0" fill="none" stroke="${furDark}" stroke-width="5" stroke-linecap="round" opacity=".6"/>
        ${eyes(80)}
        <ellipse cx="102" cy="104" rx="6" ry="4.5" fill="${furDark}"/>
        <ellipse cx="138" cy="104" rx="6" ry="4.5" fill="${furDark}"/>
        ${smile(112, true)}
        <path d="M94 126 l5 13 l6 -11 M146 126 l-5 13 l-6 -11" fill="#ffffff" stroke="#c9d4de" stroke-width="2" stroke-linejoin="round"/>
        <path d="M84 132 q-8 16 4 24 M156 132 q8 16 -4 24 M120 140 q0 16 -8 22" fill="none" stroke="${furDark}" stroke-width="6" stroke-linecap="round"/>
      </g>`;
    case 'robot':
      return `<g class="mascot-head mascot-head-robot">
        <path d="M120 34 V10" stroke="${furDark}" stroke-width="7" stroke-linecap="round"/>
        <circle cx="120" cy="8" r="9" fill="${colors.accent}" stroke="${darken(colors.accent, 0.35)}" stroke-width="3"/>
        <rect x="52" y="66" width="16" height="38" rx="8" fill="${colors.primary}" stroke="${darken(colors.primary, 0.4)}" stroke-width="3"/>
        <rect x="172" y="66" width="16" height="38" rx="8" fill="${colors.primary}" stroke="${darken(colors.primary, 0.4)}" stroke-width="3"/>
        <rect x="62" y="32" width="116" height="104" rx="34" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <rect x="76" y="58" width="88" height="42" rx="20" fill="#101c2e"/>
        <circle cx="100" cy="79" r="9" fill="#54e0ff"/><circle cx="140" cy="79" r="9" fill="#54e0ff"/>
        <circle cx="103" cy="76" r="3" fill="#ffffff"/><circle cx="143" cy="76" r="3" fill="#ffffff"/>
        <rect x="92" y="112" width="56" height="14" rx="7" fill="#101c2e"/>
        <path d="M100 112 v14 M112 112 v14 M124 112 v14 M136 112 v14" stroke="#54e0ff" stroke-width="3"/>
        <path d="M76 44 h88" stroke="${colors.accent}" stroke-width="7" stroke-linecap="round"/>
        <circle cx="76" cy="126" r="4" fill="${furDark}"/><circle cx="164" cy="126" r="4" fill="${furDark}"/>
      </g>`;
    case 'oggetto':
      return `<g class="mascot-head mascot-head-oggetto">
        <path d="M120 6 q34 30 38 74 l-76 0 q4 -44 38 -74z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.4)}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M84 92 q-26 10 -30 42 q22 -2 34 -20z M156 92 q26 10 30 42 q-22 -2 -34 -20z" fill="${colors.primary}" stroke="${darken(colors.primary, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
        <ellipse cx="120" cy="96" rx="52" ry="46" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <circle cx="120" cy="66" r="19" fill="#bfe9ff" stroke="${colors.primary}" stroke-width="6"/>
        <path d="M108 58 q10 -8 22 -2" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>
        ${eyes(100)}
        ${smile(122)}
        <path d="M104 142 q16 10 32 0 l-5 16 q-11 6 -22 0z" fill="#f59e0b"/>
      </g>`;
    case 'natura':
      return `<g class="mascot-head mascot-head-natura">
        <path d="M120 34 q-4 -30 18 -42 q8 24 -8 40z" fill="#3d9150" stroke="#256b3a" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M104 38 q-22 -20 -44 -14 q10 22 34 24z M136 38 q22 -20 44 -14 q-10 22 -34 24z" fill="#57a95e" stroke="#256b3a" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M72 58 q-18 -24 -6 -44 q20 12 22 36z M168 58 q18 -24 6 -44 q-20 12 -22 36z" fill="${colors.accent}" opacity=".9"/>
        <ellipse cx="120" cy="90" rx="56" ry="52" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M66 76 q54 -30 108 0 q-8 -28 -54 -30 q-46 2 -54 30z" fill="${furDark}" opacity=".55"/>
        ${eyes(84)}
        <ellipse cx="120" cy="106" rx="9" ry="6.5" fill="${furDark}"/>
        ${smile(114, true)}
        <circle cx="76" cy="106" r="9" fill="#f2a0a0" opacity=".6"/>
        <circle cx="164" cy="106" r="9" fill="#f2a0a0" opacity=".6"/>
      </g>`;
    default: // guerriero: elmo da gladiatore con cresta, volto fiero
      return `<g class="mascot-head mascot-head-guerriero">
        <path d="M82 40 q6 -38 38 -44 q32 6 38 44 q-38 -16 -76 0z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M96 34 q24 -14 48 0 M104 22 q16 -8 32 0" fill="none" stroke="${darken(colors.accent, 0.35)}" stroke-width="3.5" stroke-linecap="round"/>
        <ellipse cx="120" cy="92" rx="52" ry="50" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M64 84 q-4 -52 56 -56 q60 4 56 56 l-16 4 q2 -38 -40 -40 q-42 2 -40 40z" fill="#c7d0da" stroke="#7d8b99" stroke-width="4" stroke-linejoin="round"/>
        <path d="M64 84 l-8 44 q16 10 30 2 l-6 -42z M176 84 l8 44 q-16 10 -30 2 l6 -42z" fill="#aeb9c6" stroke="#7d8b99" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M84 52 h72" stroke="${colors.primary}" stroke-width="8" stroke-linecap="round"/>
        ${eyes(88, true)}
        <path d="M120 96 v12" stroke="#b97a52" stroke-width="5" stroke-linecap="round"/>
        <path d="M98 124 q22 12 44 0" fill="none" stroke="#7c3f2c" stroke-width="6" stroke-linecap="round"/>
        <path d="M92 132 q28 14 56 0 q-4 14 -28 14 q-24 0 -28 -14z" fill="#5b4232" opacity=".85"/>
      </g>`;
  }
}

function armsMarkup(pose, colors, palette) {
  const sleeve = colors.jersey;
  const hand = palette.fur;
  const arm = (d, cls) => `<path class="${cls}" d="${d}" fill="none" stroke="${sleeve}" stroke-width="25" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${darken(sleeve, 0.35)}" stroke-width="25" stroke-linecap="round" opacity=".18" transform="translate(0 4)"/>`;
  const fist = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="15" fill="${hand}" stroke="${palette.furDark}" stroke-width="3.5"/>
    <path d="M${cx - 8} ${cy - 4} q8 -6 16 0" fill="none" stroke="${palette.furDark}" stroke-width="3" stroke-linecap="round"/>`;
  if (pose === 'esultanza') {
    return `${arm('M76 168 Q38 138 30 92', 'mascot-arm-left')}
      ${arm('M164 168 Q202 138 210 92', 'mascot-arm-right mascot-arm-wave')}
      ${fist(30, 86)}${fist(210, 86)}`;
  }
  if (pose === 'muscoli') {
    return `${arm('M76 166 Q34 168 34 132', 'mascot-arm-left')}
      ${arm('M164 166 Q206 168 206 132', 'mascot-arm-right')}
      <ellipse cx="52" cy="158" rx="24" ry="19" fill="${sleeve}" stroke="${darken(sleeve, 0.4)}" stroke-width="3" transform="rotate(-24 52 158)"/>
      <ellipse cx="188" cy="158" rx="24" ry="19" fill="${sleeve}" stroke="${darken(sleeve, 0.4)}" stroke-width="3" transform="rotate(24 188 158)"/>
      ${fist(34, 126)}${fist(206, 126)}`;
  }
  // saluto: braccio destro alzato che saluta, sinistro sul fianco
  return `${arm('M76 168 Q44 190 52 218', 'mascot-arm-left')}
    <g class="mascot-arm-wave">${arm('M164 166 Q204 140 206 94', 'mascot-arm-right')}${fist(207, 86)}</g>
    ${fist(54, 222)}`;
}

function accessoryMarkup(accessory, colors, team) {
  if (accessory === 'bandiera') {
    const letters = escapeHtml(monogramFor(team));
    return `<g class="mascot-accessory mascot-accessory-bandiera">
      <path d="M30 246 L22 58" stroke="#8a5a2b" stroke-width="7" stroke-linecap="round"/>
      <circle cx="22" cy="54" r="6" fill="${colors.accent}" stroke="${darken(colors.accent, 0.4)}" stroke-width="2.5"/>
      <path d="M23 62 q36 -14 72 -2 q-7 18 0 36 q-36 -12 -70 0z" fill="${colors.primary}" stroke="${darken(colors.primary, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M24 78 q34 -11 69 -1" fill="none" stroke="${colors.accent}" stroke-width="7"/>
      <text x="59" y="91" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="21" font-weight="900" fill="${readableOn(colors.primary, ['#ffffff', colors.accent])}">${letters}</text>
    </g>`;
  }
  if (accessory === 'pallone') {
    return `<g class="mascot-accessory mascot-accessory-pallone">
      <ellipse cx="188" cy="214" rx="34" ry="22" fill="#8a4b21" stroke="#5b2f12" stroke-width="4" transform="rotate(-28 188 214)"/>
      <path d="M164 228 q24 -18 48 -28" fill="none" stroke="#ffffff" stroke-width="4"/>
      <path d="M178 214 l7 7 M190 207 l7 7 M202 200 l6 6" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>
    </g>`;
  }
  if (accessory === 'megafono') {
    return `<g class="mascot-accessory mascot-accessory-megafono">
      <path d="M196 150 L238 122 v64 L196 168z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
      <ellipse cx="238" cy="154" rx="7" ry="32" fill="${lighten(colors.accent, 0.35)}" stroke="${darken(colors.accent, 0.4)}" stroke-width="3"/>
      <rect x="184" y="148" width="18" height="24" rx="5" fill="${colors.primary}"/>
      <path d="M196 172 l6 24 h14 l-6 -24z" fill="#394656"/>
      <path d="M222 138 q10 16 0 32" fill="none" stroke="#ffffff" stroke-width="4" opacity=".7"/>
    </g>`;
  }
  return '';
}

// Mascotte completa. options: pose/accessory (override anteprima),
// className, label, decorative (aria-hidden per banner).
export function mascotSvg(team, options = {}) {
  ensureTeamIdentity(team);
  const mascot = mascotFor(team);
  const pose = options.pose ?? mascot.pose;
  const accessory = options.accessory ?? mascot.accessory;
  const colors = resolvedKitColors(team, 'home');
  const palette = headPalette(mascot.archetype, colors);
  const letters = escapeHtml(monogramFor(team));
  const label = options.label
    ?? `Mascotte ${mascot.name} dei ${`${team?.city ?? ''} ${team?.name ?? ''}`.trim()}`;
  const a11y = options.decorative
    ? 'aria-hidden="true" focusable="false"'
    : `role="img" aria-label="${escapeHtml(label)}"`;
  return `<svg class="identity-mascot-svg mascot-pose-${escapeHtml(pose)} ${escapeHtml(options.className ?? '')}" viewBox="0 0 240 260" ${a11y} data-mascot-archetype="${escapeHtml(mascot.archetype)}" data-mascot-pose="${escapeHtml(pose)}" data-mascot-accessory="${escapeHtml(accessory)}" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="120" cy="250" rx="74" ry="8" fill="#000000" opacity=".28"/>
    <g class="mascot-body">
      <path d="M88 214 h28 l-3 30 h-30z M124 214 h28 l5 30 h-30z" fill="${colors.pants}" stroke="${darken(colors.pants, 0.42)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M76 244 h42 q8 0 8 7 h-58 q0 -7 8 -7z M122 244 h42 q8 0 8 7 h-58 q0 -7 8 -7z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.42)}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M78 250 h44 M124 250 h44" stroke="#ffffff" stroke-width="3" opacity=".65"/>
      ${armsMarkup(pose, colors, palette)}
      <path d="M70 148 q50 -22 100 0 q8 32 12 64 q-62 18 -124 0 q4 -32 12 -64z" fill="${colors.jersey}" stroke="${darken(colors.jersey, 0.45)}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M72 146 q48 -20 96 0 l3 18 q-51 -18 -102 0z" fill="${colors.trim}"/>
      <path d="M96 136 q24 14 48 0 l-8 16 q-16 8 -32 0z" fill="${darken(colors.jersey, 0.28)}"/>
      <text x="120" y="184" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="21" font-weight="900" letter-spacing="1" fill="${colors.number}">${letters}</text>
      <text x="120" y="214" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="34" font-weight="900" fill="${colors.number}" stroke="${colors.numberOutline}" stroke-width="2" paint-order="stroke">00</text>
      ${headMarkup(mascot.archetype, colors, palette)}
    </g>
    ${accessoryMarkup(accessory, colors, team)}
  </svg>`;
}
