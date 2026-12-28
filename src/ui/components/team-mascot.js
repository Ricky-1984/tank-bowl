// Mascotte squadra in SVG procedurale: corpo comune nella divisa
// scelta (casa/trasferta/alternativa, monogramma, numero a scelta),
// testa per archetipo, coda/ali/mantello, espressione e copricapo.
// Solo presentazione: dati e regole in src/engine/team-identity.js,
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
function headPalette(archetype, colors, furTone = 'naturale') {
  const base = {
    feroce: '#8a6a4f', agile: '#d98e4a', uccello: '#e8eef2',
    mitologica: '#3f9e8f', guerriero: '#e8b48c', robot: '#b9c6d2',
    oggetto: '#dfe7ee', natura: '#7fbf5a',
  }[archetype] ?? '#d9a066';
  let fur = mix(base, colors.primary, archetype === 'guerriero' ? 0.08 : 0.22);
  if (furTone === 'squadra') fur = mix(fur, colors.primary, 0.45);
  else if (furTone === 'chiaro') fur = lighten(fur, 0.30);
  else if (furTone === 'scuro') fur = darken(fur, 0.30);
  return {
    fur,
    furDark: darken(fur, 0.32),
    furLight: lighten(fur, 0.34),
    muzzle: lighten(fur, 0.52),
  };
}

function eyes(y = 82, expression = 'sorridente') {
  const brow = expression === 'grintosa'
    ? '<path d="M80 62 L108 76 M160 62 L132 76" stroke="#17202a" stroke-width="7" stroke-linecap="round"/>'
    : expression === 'fiera'
      ? '<path d="M82 68 L108 72 M158 68 L132 72" stroke="#17202a" stroke-width="6" stroke-linecap="round"/>'
      : '<path d="M84 64 q11 -7 22 -2 M134 62 q11 -5 22 2" fill="none" stroke="#17202a" stroke-width="4.5" stroke-linecap="round" opacity=".65"/>';
  const lid = expression === 'sorridente' ? ''
    : `<path d="M84 ${y - 10} q11 -5 22 0 M134 ${y - 10} q11 -5 22 0" fill="none" stroke="#17202a" stroke-width="4" stroke-linecap="round" opacity=".8"/>`;
  return `${brow}${lid}
    <ellipse cx="95" cy="${y}" rx="10" ry="12" fill="#ffffff"/>
    <ellipse cx="145" cy="${y}" rx="10" ry="12" fill="#ffffff"/>
    <circle cx="97" cy="${y + 2}" r="5.4" fill="#17202a"/>
    <circle cx="143" cy="${y + 2}" r="5.4" fill="#17202a"/>
    <circle cx="99" cy="${y}" r="1.8" fill="#ffffff"/>
    <circle cx="145" cy="${y}" r="1.8" fill="#ffffff"/>`;
}

function mouth(y = 112, wide = false, expression = 'sorridente') {
  const x = wide ? 92 : 102; const w = wide ? 56 : 36;
  if (expression === 'grintosa') {
    return `<g class="mascot-mouth-grintosa">
      <path d="M${x} ${y} q${w / 2} ${wide ? 18 : 13} ${w} 0 q-4 ${wide ? 18 : 13} -${w / 2} ${wide ? 18 : 13} q-${w / 2 - 4} 0 -${w / 2} -${wide ? 18 : 13}z"
        fill="#ffffff" stroke="#17202a" stroke-width="4" stroke-linejoin="round"/>
      <path d="M${120 - w / 4} ${y + 6} v${wide ? 13 : 9} M120 ${y + 8} v${wide ? 13 : 9} M${120 + w / 4} ${y + 6} v${wide ? 13 : 9}"
        stroke="#c9d4de" stroke-width="3" stroke-linecap="round"/>
    </g>`;
  }
  if (expression === 'fiera') {
    return `<path d="M${x + 4} ${y + 4} q${w / 2 - 4} ${wide ? 12 : 9} ${w - 8} 0"
      fill="none" stroke="#17202a" stroke-width="5.5" stroke-linecap="round"/>`;
  }
  return `<path d="M${x} ${y} q${w / 2} ${wide ? 20 : 14} ${w} 0"
    fill="none" stroke="#17202a" stroke-width="5" stroke-linecap="round"/>
    <path d="M108 ${y + 8} q12 8 24 0 q-3 10 -12 10 q-9 0 -12 -10z" fill="#e2607a" opacity=".9"/>`;
}

function headMarkup(archetype, colors, palette, expression = 'sorridente') {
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
        ${eyes(80, expression)}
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
        ${eyes(80, expression)}
        <path d="M88 104 q32 26 64 0 q-6 30 -32 32 q-26 -2 -32 -32z" fill="${muzzle}"/>
        <ellipse cx="120" cy="108" rx="11" ry="8" fill="#17202a"/>
        ${mouth(118, false, expression)}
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
        ${expression === 'grintosa' ? '<path d="M104 118 h32 l-16 18z" fill="#d97706" stroke="#b45309" stroke-width="3" stroke-linejoin="round"/>' : ''}
        <path d="M74 118 q-10 14 2 24 M166 118 q10 14 -2 24" fill="none" stroke="${furDark}" stroke-width="5" stroke-linecap="round"/>
      </g>`;
    case 'mitologica':
      return `<g class="mascot-head mascot-head-mitologica">
        <path d="M70 48 q-30 -8 -38 -38 q28 4 42 26z M170 48 q30 -8 38 -38 q-28 4 -42 26z" fill="#f2e3c6" stroke="#b89b62" stroke-width="4" stroke-linejoin="round"/>
        <path d="M62 78 q-26 6 -30 30 q20 2 34 -14z M178 78 q26 6 30 30 q-20 2 -34 -14z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.35)}" stroke-width="3.5" stroke-linejoin="round"/>
        <ellipse cx="120" cy="86" rx="56" ry="54" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M88 40 q10 -16 24 -8 q-4 12 -12 16z M128 32 q14 -8 24 8 q-8 8 -16 4z" fill="${colors.accent}"/>
        <path d="M76 52 q44 -22 88 0" fill="none" stroke="${furDark}" stroke-width="5" stroke-linecap="round" opacity=".6"/>
        ${eyes(80, expression)}
        <ellipse cx="102" cy="104" rx="6" ry="4.5" fill="${furDark}"/>
        <ellipse cx="138" cy="104" rx="6" ry="4.5" fill="${furDark}"/>
        ${mouth(112, true, expression)}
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
        ${expression === 'sorridente' ? ''
          : `<path d="M84 ${expression === 'grintosa' ? 62 : 66} L112 72 M156 ${expression === 'grintosa' ? 62 : 66} L128 72" stroke="#54e0ff" stroke-width="5" stroke-linecap="round"/>`}
        <rect x="92" y="112" width="56" height="14" rx="7" fill="#101c2e"/>
        <path d="M100 112 v14 M112 112 v14 M124 112 v14 M136 112 v14" stroke="${expression === 'grintosa' ? '#ff7a59' : '#54e0ff'}" stroke-width="3"/>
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
        ${eyes(100, expression)}
        ${mouth(122, false, expression)}
        <path d="M104 142 q16 10 32 0 l-5 16 q-11 6 -22 0z" fill="#f59e0b"/>
      </g>`;
    case 'natura':
      return `<g class="mascot-head mascot-head-natura">
        <path d="M120 34 q-4 -30 18 -42 q8 24 -8 40z" fill="#3d9150" stroke="#256b3a" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M104 38 q-22 -20 -44 -14 q10 22 34 24z M136 38 q22 -20 44 -14 q-10 22 -34 24z" fill="#57a95e" stroke="#256b3a" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M72 58 q-18 -24 -6 -44 q20 12 22 36z M168 58 q18 -24 6 -44 q-20 12 -22 36z" fill="${colors.accent}" opacity=".9"/>
        <ellipse cx="120" cy="90" rx="56" ry="52" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M66 76 q54 -30 108 0 q-8 -28 -54 -30 q-46 2 -54 30z" fill="${furDark}" opacity=".55"/>
        ${eyes(84, expression)}
        <ellipse cx="120" cy="106" rx="9" ry="6.5" fill="${furDark}"/>
        ${mouth(114, true, expression)}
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
        ${eyes(88, expression)}
        <path d="M120 96 v12" stroke="#b97a52" stroke-width="5" stroke-linecap="round"/>
        ${expression === 'grintosa'
          ? '<path d="M98 120 q22 14 44 0 q-4 14 -22 14 q-18 0 -22 -14z" fill="#ffffff" stroke="#7c3f2c" stroke-width="4" stroke-linejoin="round"/><path d="M109 127 v8 M120 129 v8 M131 127 v8" stroke="#c9d4de" stroke-width="3"/>'
          : `<path d="M98 124 q22 ${expression === 'fiera' ? 7 : 12} 44 0" fill="none" stroke="#7c3f2c" stroke-width="6" stroke-linecap="round"/>`}
        <path d="M92 132 q28 14 56 0 q-4 14 -28 14 q-24 0 -28 -14z" fill="#5b4232" opacity=".85"/>
      </g>`;
  }
}


// Silhouette dietro il corpo: mantello, ali, coda o foglie secondo
// archetipo, così la mascotte si riconosce anche da lontano.
function backMarkup(archetype, colors, palette) {
  const dark = darken(colors.jersey, 0.30);
  switch (archetype) {
    case 'guerriero':
      return `<path class="mascot-back mascot-cape" d="M72 142 q-26 44 -14 96 q30 14 62 8 q32 6 62 -8 q12 -52 -14 -96 q-48 -18 -96 0z"
        fill="${dark}" stroke="${darken(dark, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M72 142 q48 -18 96 0 l-4 16 q-44 -14 -88 0z" fill="${colors.trim}"/>`;
    case 'mitologica':
    case 'uccello':
      return `<g class="mascot-back mascot-wings">
        <path d="M76 146 q-52 -34 -66 8 q26 10 34 30 q-22 0 -34 16 q34 26 66 4z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M164 146 q52 -34 66 8 q-26 10 -34 30 q22 0 34 16 q-34 26 -66 4z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M66 160 q-28 -14 -44 0 M174 160 q28 -14 44 0" fill="none" stroke="${darken(colors.accent, 0.35)}" stroke-width="4" stroke-linecap="round" opacity=".7"/>
      </g>`;
    case 'agile':
    case 'feroce':
      return `<path class="mascot-back mascot-tail" d="M166 196 q54 6 58 -42 q2 -22 -14 -30 q4 34 -22 46 q-18 8 -30 2z"
        fill="${palette.fur}" stroke="${palette.furDark}" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="211" cy="126" r="13" fill="${palette.muzzle}" stroke="${palette.furDark}" stroke-width="3.5"/>`;
    case 'natura':
      return `<g class="mascot-back mascot-leaves" fill="#3d9150" stroke="#256b3a" stroke-width="3.5">
        <path d="M74 150 q-44 -18 -58 14 q30 18 58 6z"/>
        <path d="M166 150 q44 -18 58 14 q-30 18 -58 6z"/>
        <path d="M70 190 q-36 2 -44 30 q28 10 46 -8z"/>
        <path d="M170 190 q36 2 44 30 q-28 10 -46 -8z"/>
      </g>`;
    case 'robot':
      return `<g class="mascot-back mascot-backpack">
        <rect x="58" y="146" width="124" height="76" rx="18" fill="${darken(colors.jersey, 0.18)}" stroke="${darken(colors.jersey, 0.45)}" stroke-width="3.5"/>
        <circle cx="76" cy="164" r="7" fill="#54e0ff"/><circle cx="164" cy="164" r="7" fill="${colors.accent}"/>
        <path d="M66 196 h108" stroke="${colors.trim}" stroke-width="7" stroke-linecap="round"/>
      </g>`;
    case 'oggetto':
      return `<g class="mascot-back mascot-fins">
        <path d="M74 150 q-42 22 -40 66 q28 -8 42 -34z" fill="${colors.primary}" stroke="${darken(colors.primary, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M166 150 q42 22 40 66 q-28 -8 -42 -34z" fill="${colors.primary}" stroke="${darken(colors.primary, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
      </g>`;
    default:
      return '';
  }
}

function headwearMarkup(headwear, colors, team) {
  const letters = escapeHtml(monogramFor(team));
  if (headwear === 'cappellino') {
    return `<g class="mascot-headwear mascot-headwear-cappellino">
      <path d="M64 62 q6 -42 56 -44 q50 2 56 44 q-56 -14 -112 0z" fill="${colors.jersey}" stroke="${darken(colors.jersey, 0.45)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M92 24 q28 -10 56 0 M120 18 v34" fill="none" stroke="${colors.trim}" stroke-width="4" opacity=".8"/>
      <ellipse cx="120" cy="64" rx="72" ry="13" fill="${colors.trim}" stroke="${darken(colors.trim, 0.4)}" stroke-width="3"/>
      <text x="120" y="48" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="19" font-weight="900" fill="${colors.number}">${letters}</text>
    </g>`;
  }
  if (headwear === 'fascia') {
    return `<g class="mascot-headwear mascot-headwear-fascia">
      <path d="M62 62 q58 -22 116 0 l-3 24 q-55 -18 -110 0z" fill="${colors.trim}" stroke="${darken(colors.trim, 0.4)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M66 72 q54 -18 108 0" fill="none" stroke="${colors.jersey}" stroke-width="5" opacity=".85"/>
      <text x="120" y="79" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="16" font-weight="900" fill="${readableOn(colors.trim, ['#ffffff', '#17202a'])}">${letters}</text>
    </g>`;
  }
  if (headwear === 'occhiali') {
    return `<g class="mascot-headwear mascot-headwear-occhiali">
      <path d="M58 76 L84 82 M182 76 L156 82" stroke="#17202a" stroke-width="7" stroke-linecap="round"/>
      <rect x="76" y="68" width="40" height="30" rx="12" fill="#101c2e" stroke="#000000" stroke-width="3"/>
      <rect x="124" y="68" width="40" height="30" rx="12" fill="#101c2e" stroke="#000000" stroke-width="3"/>
      <path d="M116 80 q4 -4 8 0" fill="none" stroke="#17202a" stroke-width="6"/>
      <path d="M84 90 L102 72 M132 90 L150 72" stroke="#bfe9ff" stroke-width="5" stroke-linecap="round" opacity=".75"/>
    </g>`;
  }
  return '';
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

// Mascotte completa. options: override anteprima per ogni scelta
// (pose/accessory/expression/headwear/furTone/kit/size/number),
// className, label, decorative (aria-hidden per banner).
const KIT_BY_MASCOT_KIT = { casa: 'home', trasferta: 'away', alternativa: 'alternate' };
const SIZE_SCALE = { compatta: 0.93, normale: 1, gigante: 1.05 };

export function mascotSvg(team, options = {}) {
  ensureTeamIdentity(team);
  const mascot = mascotFor(team);
  const archetype = options.archetype ?? mascot.archetype;
  const pose = options.pose ?? mascot.pose;
  const accessory = options.accessory ?? mascot.accessory;
  const expression = options.expression ?? mascot.expression;
  const headwear = options.headwear ?? mascot.headwear;
  const furTone = options.furTone ?? mascot.furTone;
  const kit = options.kit ?? mascot.kit;
  const size = options.size ?? mascot.size;
  const number = String(options.number ?? mascot.number).padStart(2, '0').slice(-2);
  const colors = resolvedKitColors(team, KIT_BY_MASCOT_KIT[kit] ?? 'home');
  const palette = headPalette(archetype, colors, furTone);
  const letters = escapeHtml(monogramFor(team));
  const label = options.label
    ?? `Mascotte ${mascot.name} dei ${`${team?.city ?? ''} ${team?.name ?? ''}`.trim()}`;
  const a11y = options.decorative
    ? 'aria-hidden="true" focusable="false"'
    : `role="img" aria-label="${escapeHtml(label)}"`;
  // Id gradienti unici per squadra/scelte: più mascotte in pagina
  // (preparazione partita) non devono rubarsi i colori.
  const uid = `m${[...`${team?.id ?? ''}|${archetype}|${kit}|${furTone}|${colors.jersey}`]
    .reduce((hash, ch) => ((hash * 31 + ch.charCodeAt(0)) >>> 0), 7).toString(36)}`;
  const scale = SIZE_SCALE[size] ?? 1;
  return `<svg class="identity-mascot-svg mascot-pose-${escapeHtml(pose)} ${escapeHtml(options.className ?? '')}" viewBox="-10 -8 260 276" ${a11y} data-mascot-archetype="${escapeHtml(archetype)}" data-mascot-pose="${escapeHtml(pose)}" data-mascot-accessory="${escapeHtml(accessory)}" data-mascot-expression="${escapeHtml(expression)}" data-mascot-headwear="${escapeHtml(headwear)}" data-mascot-fur-tone="${escapeHtml(furTone)}" data-mascot-kit="${escapeHtml(kit)}" data-mascot-size="${escapeHtml(size)}" data-mascot-number="${escapeHtml(number)}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="${uid}-jersey" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${lighten(colors.jersey, 0.20)}"/>
        <stop offset=".55" stop-color="${colors.jersey}"/>
        <stop offset="1" stop-color="${darken(colors.jersey, 0.24)}"/>
      </linearGradient>
      <radialGradient id="${uid}-fur" cx=".38" cy=".30" r=".85">
        <stop offset="0" stop-color="${palette.furLight}"/>
        <stop offset=".62" stop-color="${palette.fur}"/>
        <stop offset="1" stop-color="${palette.furDark}"/>
      </radialGradient>
    </defs>
    <ellipse cx="120" cy="252" rx="78" ry="8" fill="#000000" opacity=".28"/>
    <g transform="translate(120 252) scale(${scale}) translate(-120 -252)">
    <g class="mascot-body">
      ${backMarkup(archetype, colors, palette)}
      <path d="M88 212 h28 l-3 32 h-30z M124 212 h28 l5 32 h-30z" fill="${colors.pants}" stroke="${darken(colors.pants, 0.42)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M92 216 l-3 26 M148 216 l3 26" stroke="${colors.trim}" stroke-width="5" stroke-linecap="round" opacity=".9"/>
      <path d="M74 244 h44 q9 0 9 8 h-62 q0 -8 9 -8z M122 244 h44 q9 0 9 8 h-62 q0 -8 9 -8z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.42)}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M72 250 h52 M120 250 h52" stroke="#ffffff" stroke-width="3" opacity=".7"/>
      <path d="M84 246 q10 -4 20 0 M132 246 q10 -4 20 0" fill="none" stroke="${darken(colors.accent, 0.35)}" stroke-width="3" stroke-linecap="round"/>
      ${armsMarkup(pose, colors, palette)}
      <ellipse cx="74" cy="156" rx="21" ry="16" fill="${darken(colors.jersey, 0.14)}" stroke="${darken(colors.jersey, 0.45)}" stroke-width="3" transform="rotate(-18 74 156)"/>
      <ellipse cx="166" cy="156" rx="21" ry="16" fill="${darken(colors.jersey, 0.14)}" stroke="${darken(colors.jersey, 0.45)}" stroke-width="3" transform="rotate(18 166 156)"/>
      <path d="M62 164 q14 5 24 1 M154 165 q10 4 24 -1" fill="none" stroke="${colors.trim}" stroke-width="5" stroke-linecap="round"/>
      <path d="M70 146 q50 -22 100 0 q8 32 12 66 q-62 18 -124 0 q4 -34 12 -66z" fill="url(#${uid}-jersey)" stroke="${darken(colors.jersey, 0.45)}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M70 146 q50 -22 100 0 l3 18 q-53 -18 -106 0z" fill="${colors.trim}"/>
      <path d="M74 164 q-4 24 -2 46 q10 4 20 5 q-6 -28 -4 -52z M166 164 q4 24 2 46 q-10 4 -20 5 q6 -28 4 -52z" fill="${darken(colors.jersey, 0.26)}" opacity=".72"/>
      <path d="M96 134 q24 15 48 0 l-9 17 q-15 8 -30 0z" fill="${darken(colors.jersey, 0.30)}"/>
      <path d="M101 139 q19 11 38 0" fill="none" stroke="${colors.trim}" stroke-width="4" stroke-linecap="round"/>
      <rect x="82" y="158" width="76" height="24" rx="12" fill="${darken(colors.jersey, 0.30)}" opacity=".55"/>
      <text x="120" y="176" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="21" font-weight="900" letter-spacing="1" fill="${colors.number}">${letters}</text>
      <text x="120" y="211" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="34" font-weight="900" fill="${colors.number}" stroke="${colors.numberOutline}" stroke-width="2" paint-order="stroke">${escapeHtml(number)}</text>
      <path d="M60 214 q60 14 120 0 l2 11 q-62 14 -124 0z" fill="${darken(colors.pants, 0.18)}" stroke="${darken(colors.pants, 0.42)}" stroke-width="3" stroke-linejoin="round"/>
      <rect x="108" y="215" width="24" height="12" rx="4" fill="${colors.accent}" stroke="${darken(colors.accent, 0.42)}" stroke-width="2.5"/>
      ${headMarkup(archetype, colors, palette, expression)}
      <ellipse cx="92" cy="56" rx="34" ry="16" fill="#ffffff" opacity=".10" transform="rotate(-16 92 56)"/>
      ${headwearMarkup(headwear, colors, team)}
    </g>
    ${accessoryMarkup(accessory, colors, team)}
    </g>
  </svg>`;
}
