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
    oggetto: '#dfe7ee', natura: '#7fbf5a', marino: '#4aa3c7',
    insetto: '#e3b505', dinosauro: '#5f9e52', alieno: '#8fd14f',
  }[archetype] ?? '#d9a066';
  let fur = mix(base, colors.primary, archetype === 'guerriero' ? 0.08 : 0.22);
  if (furTone === 'squadra') fur = mix(fur, colors.primary, 0.45);
  else if (furTone === 'chiaro') fur = lighten(fur, 0.30);
  else if (furTone === 'scuro') fur = darken(fur, 0.30);
  else if (furTone === 'bicolore') fur = mix(fur, colors.accent, 0.28);
  else if (furTone === 'metallico') fur = mix(fur, '#c7d0da', 0.48);
  return {
    fur,
    furDark: darken(fur, 0.32),
    furLight: lighten(fur, 0.34),
    muzzle: lighten(fur, 0.52),
  };
}

function eyes(y = 82, expression = 'sorridente') {
  const brow = expression === 'determinata'
    ? '<path d="M82 66 L108 74 M158 66 L132 74" stroke="#17202a" stroke-width="6" stroke-linecap="round"/>'
    : expression === 'stupita'
      ? '<path d="M84 58 q11 -8 22 -2 M134 56 q11 -6 22 2" fill="none" stroke="#17202a" stroke-width="4.5" stroke-linecap="round"/>'
      : expression === 'ruggente'
        ? '<path d="M80 60 L108 78 M160 60 L132 78" stroke="#17202a" stroke-width="8" stroke-linecap="round"/>'
        : expression === 'grintosa'
    ? '<path d="M80 62 L108 76 M160 62 L132 76" stroke="#17202a" stroke-width="7" stroke-linecap="round"/>'
    : expression === 'fiera'
      ? '<path d="M82 68 L108 72 M158 68 L132 72" stroke="#17202a" stroke-width="6" stroke-linecap="round"/>'
      : '<path d="M84 64 q11 -7 22 -2 M134 62 q11 -5 22 2" fill="none" stroke="#17202a" stroke-width="4.5" stroke-linecap="round" opacity=".65"/>';
  const lid = ['sorridente', 'stupita'].includes(expression) ? ''
    : `<path d="M84 ${y - 10} q11 -5 22 0 M134 ${y - 10} q11 -5 22 0" fill="none" stroke="#17202a" stroke-width="4" stroke-linecap="round" opacity=".8"/>`;
  return `${brow}${lid}
    <ellipse cx="96" cy="${y}" rx="${expression === 'stupita' ? 10 : 8}" ry="${expression === 'stupita' ? 12.5 : 9.5}" fill="#ffffff"/>
    <ellipse cx="144" cy="${y}" rx="${expression === 'stupita' ? 10 : 8}" ry="${expression === 'stupita' ? 12.5 : 9.5}" fill="#ffffff"/>
    <circle cx="98" cy="${y + 1.5}" r="${expression === 'stupita' ? 3.6 : 4.6}" fill="#17202a"/>
    <circle cx="142" cy="${y + 1.5}" r="${expression === 'stupita' ? 3.6 : 4.6}" fill="#17202a"/>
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
  if (expression === 'determinata') {
    return `<path d="M${x + 3} ${y + 8} h${w - 6}" stroke="#17202a" stroke-width="6" stroke-linecap="round"/>`;
  }
  if (expression === 'stupita') {
    return `<ellipse cx="120" cy="${y + 12}" rx="12" ry="15" fill="#7c3f2c" stroke="#17202a" stroke-width="4"/>
      <ellipse cx="120" cy="${y + 18}" rx="7" ry="5" fill="#e2607a"/>`;
  }
  if (expression === 'ruggente') {
    return `<g class="mascot-mouth-ruggente">
      <path d="M${x - 4} ${y} q${w / 2 + 4} ${wide ? 24 : 18} ${w + 8} 0 q-5 ${wide ? 24 : 18} -${w / 2 + 4} ${wide ? 24 : 18} q-${w / 2} 0 -${w / 2 + 4} -${wide ? 24 : 18}z" fill="#7c3f2c" stroke="#17202a" stroke-width="4" stroke-linejoin="round"/>
      <path d="M${x + 4} ${y + 3} l6 14 l7 -12 M${x + w - 17} ${y + 5} l7 12 l6 -14" fill="#ffffff" stroke="#c9d4de" stroke-width="2" stroke-linejoin="round"/>
      <ellipse cx="120" cy="${y + (wide ? 20 : 16)}" rx="14" ry="7" fill="#e2607a"/>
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
    case 'marino':
      return `<g class="mascot-head mascot-head-marino">
        <path d="M120 34 q10 -28 38 -34 q-4 26 -24 38z" fill="${furDark}" stroke="${outline}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M64 84 q-30 -12 -44 8 q24 18 44 8z M176 84 q30 -12 44 8 q-24 18 -44 8z" fill="${colors.accent}" stroke="${darken(colors.accent, .35)}" stroke-width="3.5" stroke-linejoin="round"/>
        <ellipse cx="120" cy="88" rx="58" ry="54" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M62 92 q58 34 116 0 q-8 42 -58 44 q-50 -2 -58 -44z" fill="${muzzle}"/>
        <path d="M76 58 q44 -24 88 0" fill="none" stroke="${furDark}" stroke-width="5" stroke-linecap="round" opacity=".65"/>
        ${eyes(78, expression)}
        <ellipse cx="106" cy="100" rx="5" ry="7" fill="${furDark}"/><ellipse cx="134" cy="100" rx="5" ry="7" fill="${furDark}"/>
        ${mouth(110, true, expression)}
        <path d="M92 124 l6 15 l7 -13 M112 130 l5 13 l6 -12 M135 130 l5 12 l6 -13" fill="#ffffff" stroke="#c9d4de" stroke-width="2" stroke-linejoin="round"/>
        <path d="M70 104 q-8 14 2 26 M170 104 q8 14 -2 26" fill="none" stroke="${furDark}" stroke-width="5" stroke-linecap="round"/>
      </g>`;
    case 'insetto':
      return `<g class="mascot-head mascot-head-insetto">
        <path d="M96 42 Q72 8 44 8 M144 42 Q168 8 196 8" fill="none" stroke="#17202a" stroke-width="6" stroke-linecap="round"/>
        <circle cx="42" cy="8" r="10" fill="${colors.accent}" stroke="${darken(colors.accent, .35)}" stroke-width="3"/>
        <circle cx="198" cy="8" r="10" fill="${colors.accent}" stroke="${darken(colors.accent, .35)}" stroke-width="3"/>
        <ellipse cx="120" cy="88" rx="56" ry="54" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M68 58 q52 -26 104 0 l-5 18 q-47 -20 -94 0z M66 104 q54 24 108 0 l-6 20 q-48 -20 -96 0z" fill="#17202a" opacity=".82"/>
        <ellipse cx="94" cy="82" rx="20" ry="24" fill="#17202a"/>
        <ellipse cx="146" cy="82" rx="20" ry="24" fill="#17202a"/>
        <circle cx="88" cy="72" r="6" fill="#bfe9ff"/><circle cx="140" cy="72" r="6" fill="#bfe9ff"/>
        ${expression === 'grintosa' || expression === 'ruggente' ? '<path d="M82 58 L108 70 M158 58 L132 70" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>' : ''}
        ${mouth(112, false, expression)}
        <path d="M88 126 q-18 12 -30 4 M152 126 q18 12 30 4" fill="none" stroke="#17202a" stroke-width="5" stroke-linecap="round"/>
      </g>`;
    case 'dinosauro':
      return `<g class="mascot-head mascot-head-dinosauro">
        <path d="M78 42 l14 -24 l12 22 l16 -28 l14 26 l16 -22 l10 28 q-40 -18 -82 -2z" fill="${colors.accent}" stroke="${darken(colors.accent, .35)}" stroke-width="3.5" stroke-linejoin="round"/>
        <ellipse cx="120" cy="90" rx="58" ry="52" fill="${fur}" stroke="${outline}" stroke-width="4"/>
        <path d="M66 96 q54 28 108 0 q-6 38 -54 40 q-48 -2 -54 -40z" fill="${muzzle}"/>
        <path d="M78 54 q42 -20 84 0" fill="none" stroke="${furDark}" stroke-width="5" stroke-linecap="round" opacity=".6"/>
        ${eyes(78, expression)}
        <ellipse cx="104" cy="102" rx="6" ry="4.5" fill="${furDark}"/><ellipse cx="136" cy="102" rx="6" ry="4.5" fill="${furDark}"/>
        ${mouth(110, true, expression)}
        <path d="M88 124 l6 16 l7 -14 M110 130 l5 14 l6 -13 M132 130 l5 13 l6 -14 M150 124 l5 13 l6 -15" fill="#ffffff" stroke="#c9d4de" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="76" cy="76" r="5" fill="${furDark}" opacity=".55"/><circle cx="164" cy="76" r="5" fill="${furDark}" opacity=".55"/>
      </g>`;
    case 'alieno':
      return `<g class="mascot-head mascot-head-alieno">
        <path d="M120 28 q-4 -24 14 -34" fill="none" stroke="${furDark}" stroke-width="6" stroke-linecap="round"/>
        <circle cx="138" cy="-8" r="10" fill="${colors.accent}" stroke="${darken(colors.accent, .35)}" stroke-width="3"/>
        <path d="M120 24 C164 24 184 58 178 94 C172 126 148 146 120 146 C92 146 68 126 62 94 C56 58 76 24 120 24Z" fill="${fur}" stroke="${outline}" stroke-width="4" stroke-linejoin="round"/>
        <ellipse cx="92" cy="82" rx="20" ry="13" fill="#101c2e" transform="rotate(-24 92 82)"/>
        <ellipse cx="148" cy="82" rx="20" ry="13" fill="#101c2e" transform="rotate(24 148 82)"/>
        <circle cx="86" cy="76" r="4" fill="#bfe9ff"/><circle cx="142" cy="76" r="4" fill="#bfe9ff"/>
        ${expression === 'grintosa' || expression === 'ruggente' ? '<path d="M76 58 L106 70 M164 58 L134 70" stroke="#17202a" stroke-width="5" stroke-linecap="round"/>' : ''}
        <ellipse cx="112" cy="108" rx="4" ry="6" fill="${furDark}"/><ellipse cx="128" cy="108" rx="4" ry="6" fill="${furDark}"/>
        ${mouth(116, false, expression)}
        <path d="M82 46 q38 -18 76 0" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity=".35"/>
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



// Dettaglio costume: pelo a ciocche, squame, piume, pannelli
// metallici, venature. La mascotte è un costume indossato: testa
// in schiuma rivestita, cuciture, guanti e scarpe grandi.
function headDetailMarkup(archetype, colors, palette) {
  const dark = palette.furDark;
  const tufts = `<g class="mascot-fur-tufts" fill="none" stroke="${dark}" stroke-width="3.4" stroke-linecap="round" opacity=".55">
      <path d="M68 96 l-9 10 M72 112 l-10 7 M78 126 l-9 9 M172 96 l9 10 M168 112 l10 7 M162 126 l9 9"/>
      <path d="M92 40 q-4 10 -10 15 M108 34 q-2 10 -6 16 M132 34 q2 10 6 16 M148 40 q4 10 10 15" opacity=".7"/>
    </g>
    <g class="mascot-cheek-shade" fill="#000000" opacity=".10">
      <ellipse cx="76" cy="112" rx="13" ry="22" transform="rotate(14 76 112)"/>
      <ellipse cx="164" cy="112" rx="13" ry="22" transform="rotate(-14 164 112)"/>
    </g>`;
  const scales = `<g class="mascot-scales" fill="none" stroke="${dark}" stroke-width="2.8" opacity=".5">
      <path d="M82 52 q9 8 18 0 q9 8 18 0 q9 8 18 0 q9 8 18 0"/>
      <path d="M74 68 q9 8 18 0 M148 68 q9 8 18 0 M70 86 q8 7 16 0 M154 86 q8 7 16 0"/>
      <path d="M84 130 q9 7 18 0 q9 7 18 0 q9 7 18 0"/>
    </g>`;
  switch (archetype) {
    case 'feroce': case 'agile':
      return `${tufts}<g class="mascot-whiskers" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity=".75">
        <path d="M84 106 L58 100 M85 114 L60 116 M156 106 L182 100 M155 114 L180 116"/></g>
        <ellipse cx="113" cy="102" rx="6" ry="3" fill="#ffffff" opacity=".5" transform="rotate(-16 113 102)"/>`;
    case 'uccello':
      return `<g class="mascot-feathers" fill="none" stroke="${dark}" stroke-width="3" opacity=".55">
          <path d="M74 58 q10 9 20 1 M146 58 q10 8 20 -1 M70 78 q9 8 18 1 M152 78 q9 7 18 -1"/>
          <path d="M84 126 q9 8 18 1 M138 126 q9 7 18 -1 M102 136 q9 7 18 0"/>
        </g>
        <path d="M102 108 q18 7 36 0" fill="none" stroke="#b45309" stroke-width="2.6" opacity=".7"/>
        <ellipse cx="108" cy="107" rx="7" ry="3" fill="#ffffff" opacity=".55" transform="rotate(-12 108 107)"/>`;
    case 'mitologica': case 'marino': case 'dinosauro':
      return `${scales}${tufts}`;
    case 'robot':
      return `<g class="mascot-metal-panels">
          <path d="M70 42 q50 -14 100 0 M68 122 q52 12 104 0" fill="none" stroke="${dark}" stroke-width="2.6" opacity=".6"/>
          <g fill="${dark}"><circle cx="72" cy="44" r="3.2"/><circle cx="168" cy="44" r="3.2"/><circle cx="72" cy="120" r="3.2"/><circle cx="168" cy="120" r="3.2"/></g>
          <path d="M78 52 q26 -10 52 -8" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity=".45"/>
          <path d="M150 104 h18 M150 112 h18" stroke="${dark}" stroke-width="3" stroke-linecap="round" opacity=".7"/>
        </g>`;
    case 'oggetto':
      return `<g class="mascot-rocket-panels">
          <path d="M92 44 q28 -16 56 0 M84 66 q36 -14 72 0" fill="none" stroke="${darken(colors.accent, .4)}" stroke-width="3" opacity=".65"/>
          <g fill="${darken(colors.accent, .45)}"><circle cx="96" cy="52" r="3"/><circle cx="144" cy="52" r="3"/><circle cx="120" cy="38" r="3"/></g>
          <ellipse cx="104" cy="52" rx="16" ry="7" fill="#ffffff" opacity=".35" transform="rotate(-18 104 52)"/>
        </g>`;
    case 'natura':
      return `<g class="mascot-leaf-veins" fill="none" stroke="#256b3a" stroke-width="2.8" stroke-linecap="round" opacity=".75">
          <path d="M122 36 q8 -20 14 -34 M124 22 l12 -6 M126 12 l10 -8"/>
          <path d="M100 40 q-20 -12 -36 -16 M88 34 l-14 -10 M76 30 l-14 -4"/>
          <path d="M140 40 q20 -12 36 -16 M152 34 l14 -10 M164 30 l14 -4"/>
        </g>${tufts}`;
    case 'insetto':
      return `<g class="mascot-insect-fuzz" fill="none" stroke="${dark}" stroke-width="3" stroke-linecap="round" opacity=".6">
          <path d="M70 84 l-11 4 M72 102 l-11 7 M170 84 l11 4 M168 102 l11 7 M96 40 q-5 9 -11 13 M144 40 q5 9 11 13"/>
        </g>
        <ellipse cx="88" cy="68" rx="9" ry="14" fill="#bfe9ff" opacity=".5" transform="rotate(-18 88 68)"/>
        <ellipse cx="140" cy="68" rx="9" ry="14" fill="#bfe9ff" opacity=".5" transform="rotate(-18 140 68)"/>`;
    case 'alieno':
      return `<g class="mascot-alien-sheen">
          <ellipse cx="94" cy="52" rx="26" ry="12" fill="#ffffff" opacity=".30" transform="rotate(-20 94 52)"/>
          <g fill="${dark}" opacity=".4"><circle cx="76" cy="104" r="4"/><circle cx="164" cy="104" r="4"/><circle cx="120" cy="40" r="3.4"/></g>
        </g>`;
    default: // guerriero: metallo graffiato, barba a ciocche
      return `<g class="mascot-helmet-wear">
          <path d="M78 52 q20 -12 42 -13" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity=".5"/>
          <path d="M150 44 l12 8 M70 96 l10 6 M162 100 l-10 6" stroke="#7d8b99" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>
          <g fill="${darken(colors.accent, .4)}"><circle cx="84" cy="58" r="3"/><circle cx="156" cy="58" r="3"/></g>
        </g>
        <g class="mascot-beard-strands" fill="none" stroke="#3d2a1e" stroke-width="3" stroke-linecap="round" opacity=".8">
          <path d="M98 136 q2 8 7 11 M112 140 q1 8 5 11 M128 140 q-1 8 -5 11 M142 136 q-2 8 -7 11"/>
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
    case 'marino':
      return `<g class="mascot-back mascot-fins-tail">
        <path d="M168 198 q58 -4 62 -52 q24 18 8 48 q-16 30 -54 24z" fill="${palette.fur}" stroke="${palette.furDark}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M72 150 q-44 18 -46 58 q30 -4 46 -30z M168 150 q44 18 46 58 q-30 -4 -46 -30z" fill="${colors.accent}" stroke="${darken(colors.accent, .35)}" stroke-width="3.5" stroke-linejoin="round"/>
      </g>`;
    case 'insetto':
      return `<g class="mascot-back mascot-insect-wings" fill="#dff4ff" stroke="#7db8d6" stroke-width="3.5" opacity=".82">
        <ellipse cx="48" cy="150" rx="48" ry="24" transform="rotate(-28 48 150)"/>
        <ellipse cx="192" cy="150" rx="48" ry="24" transform="rotate(28 192 150)"/>
        <ellipse cx="58" cy="190" rx="38" ry="18" transform="rotate(24 58 190)"/>
        <ellipse cx="182" cy="190" rx="38" ry="18" transform="rotate(-24 182 190)"/>
      </g>`;
    case 'dinosauro':
      return `<g class="mascot-back mascot-dino-tail">
        <path d="M164 204 q66 10 76 -42 q28 34 -4 62 q-34 28 -78 8z" fill="${palette.fur}" stroke="${palette.furDark}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M190 196 l14 -22 l10 24 M218 188 l16 -18 l6 24" fill="${colors.accent}" stroke="${darken(colors.accent, .35)}" stroke-width="3" stroke-linejoin="round"/>
      </g>`;
    case 'alieno':
      return `<g class="mascot-back mascot-alien-cape">
        <path d="M72 142 q-28 48 -14 98 q62 18 124 0 q14 -50 -14 -98 q-48 -18 -96 0z" fill="${dark}" stroke="${darken(dark, .4)}" stroke-width="3.5" stroke-linejoin="round"/>
        <circle cx="120" cy="190" r="16" fill="none" stroke="#54e0ff" stroke-width="5"/>
        <circle cx="120" cy="190" r="5" fill="#54e0ff"/>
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
  if (headwear === 'casco') {
    return `<g class="mascot-headwear mascot-headwear-casco">
      <path d="M58 82 q-2 -58 62 -62 q64 4 62 62 l-20 6 q2 -42 -42 -44 q-44 2 -42 44z" fill="${colors.jersey}" stroke="${darken(colors.jersey, .45)}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M112 22 h16 l4 58 h-24z" fill="${colors.trim}"/>
      <path d="M62 82 l-10 38 q18 10 34 2 l-8 -36z M178 82 l10 38 q-18 10 -34 2 l8 -36z" fill="${darken(colors.jersey, .18)}" stroke="${darken(colors.jersey, .45)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M76 116 h88" stroke="#9aa7b4" stroke-width="7" stroke-linecap="round"/>
      <text x="120" y="62" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="20" font-weight="900" fill="${colors.number}">${letters}</text>
    </g>`;
  }
  if (headwear === 'corona') {
    return `<g class="mascot-headwear mascot-headwear-corona">
      <path d="M70 58 L62 14 L94 40 L120 6 L146 40 L178 14 L170 58 Q120 72 70 58Z" fill="#f2c14e" stroke="#a86f00" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="88" cy="48" r="6" fill="${colors.accent}"/><circle cx="120" cy="42" r="7" fill="${colors.primary}"/><circle cx="152" cy="48" r="6" fill="${colors.accent}"/>
    </g>`;
  }
  if (headwear === 'cowboy') {
    return `<g class="mascot-headwear mascot-headwear-cowboy">
      <path d="M78 58 q4 -42 42 -44 q38 2 42 44 q-42 -12 -84 0z" fill="#8a5a2b" stroke="#5b3a17" stroke-width="4" stroke-linejoin="round"/>
      <path d="M80 48 q40 -12 80 0 l3 14 q-43 -12 -86 0z" fill="${colors.primary}"/>
      <ellipse cx="120" cy="64" rx="82" ry="15" fill="#a06a35" stroke="#5b3a17" stroke-width="3.5"/>
      <text x="120" y="48" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="16" font-weight="900" fill="#ffffff">${letters}</text>
    </g>`;
  }
  if (headwear === 'cuffia') {
    return `<g class="mascot-headwear mascot-headwear-cuffia">
      <path d="M60 66 q4 -52 60 -54 q56 2 60 54 q-60 -16 -120 0z" fill="${colors.jersey}" stroke="${darken(colors.jersey, .45)}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M62 58 q58 -16 116 0 l-2 18 q-56 -14 -112 0z" fill="${colors.trim}"/>
      <circle cx="120" cy="10" r="13" fill="${colors.accent}" stroke="${darken(colors.accent, .35)}" stroke-width="3"/>
      <text x="120" y="48" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="18" font-weight="900" fill="${colors.number}">${letters}</text>
    </g>`;
  }
  return '';
}

function armsMarkup(pose, colors, palette) {
  const sleeve = colors.jersey;
  const hand = palette.fur;
  const arm = (d, cls) => `<path class="${cls}" d="${d}" fill="none" stroke="${sleeve}" stroke-width="31" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${darken(sleeve, 0.35)}" stroke-width="31" stroke-linecap="round" opacity=".18" transform="translate(0 4)"/>`;
  const fist = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="17.5" fill="${hand}" stroke="${palette.furDark}" stroke-width="3.5"/>
    <circle cx="${cx}" cy="${cy}" r="17.5" fill="none" stroke="#000000" stroke-width="5" stroke-dasharray="3 5" opacity=".16"/>
    <path d="M${cx - 8} ${cy - 4} q8 -6 16 0" fill="none" stroke="${palette.furDark}" stroke-width="3" stroke-linecap="round"/>
    <path d="M${cx - 7} ${cy + 3} v7 M${cx} ${cy + 5} v7 M${cx + 7} ${cy + 3} v7" fill="none" stroke="${palette.furDark}" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>
    <ellipse cx="${cx - 5}" cy="${cy - 7}" rx="6" ry="3.4" fill="#ffffff" opacity=".28" transform="rotate(-18 ${cx - 5} ${cy - 7})"/>`;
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
  if (pose === 'corsa') {
    return `${arm('M76 166 Q38 150 42 112', 'mascot-arm-left')}
      ${arm('M164 166 Q202 184 196 220', 'mascot-arm-right')}
      ${fist(44, 106)}${fist(194, 226)}`;
  }
  if (pose === 'ballo') {
    return `${arm('M76 166 Q30 142 26 100', 'mascot-arm-left mascot-arm-wave')}
      ${arm('M164 166 Q208 196 188 228', 'mascot-arm-right')}
      ${fist(28, 94)}${fist(186, 232)}
      <path d="M18 72 q10 -12 22 -6 M202 62 q12 -8 20 2" fill="none" stroke="${colors.accent}" stroke-width="5" stroke-linecap="round"/>`;
  }
  if (pose === 'carica') {
    return `${arm('M76 168 Q40 190 34 224', 'mascot-arm-left')}
      ${arm('M164 166 Q206 150 222 116', 'mascot-arm-right')}
      ${fist(36, 230)}${fist(224, 110)}`;
  }
  if (pose === 'inchino') {
    return `${arm('M76 168 Q42 196 62 226', 'mascot-arm-left')}
      ${arm('M164 168 Q198 196 178 226', 'mascot-arm-right')}
      ${fist(64, 230)}${fist(176, 230)}`;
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
  if (accessory === 'tamburo') {
    return `<g class="mascot-accessory mascot-accessory-tamburo">
      <ellipse cx="120" cy="198" rx="58" ry="18" fill="#ffffff" stroke="${darken(colors.primary, .4)}" stroke-width="4"/>
      <path d="M62 198 v42 q58 20 116 0 v-42 q-58 18 -116 0z" fill="${colors.primary}" stroke="${darken(colors.primary, .4)}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M66 218 l18 18 M96 226 l18 -18 M126 226 l18 18 M156 218 l18 -18" stroke="${colors.accent}" stroke-width="5" stroke-linecap="round"/>
      <path d="M54 150 L96 188 M186 150 L144 188" stroke="#8a5a2b" stroke-width="7" stroke-linecap="round"/>
      <circle cx="52" cy="148" r="8" fill="#ffffff"/><circle cx="188" cy="148" r="8" fill="#ffffff"/>
    </g>`;
  }
  if (accessory === 'cartello') {
    const letters = escapeHtml(monogramFor(team));
    return `<g class="mascot-accessory mascot-accessory-cartello">
      <path d="M196 246 L202 132" stroke="#8a5a2b" stroke-width="7" stroke-linecap="round"/>
      <rect x="146" y="62" width="104" height="72" rx="10" fill="#ffffff" stroke="${colors.primary}" stroke-width="6"/>
      <path d="M154 82 h88 M154 116 h88" stroke="${colors.accent}" stroke-width="7"/>
      <text x="198" y="108" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="30" font-weight="900" fill="${colors.primary}">${letters}</text>
    </g>`;
  }
  if (accessory === 'sciarpa') {
    return `<g class="mascot-accessory mascot-accessory-sciarpa">
      <path d="M72 140 q48 22 96 0 l-6 24 q-42 16 -84 0z" fill="${colors.accent}" stroke="${darken(colors.accent, .4)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M150 158 l18 72 l-28 6 l-12 -70z" fill="${colors.primary}" stroke="${darken(colors.primary, .4)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M146 184 l24 -5 M150 206 l24 -5 M142 232 l-4 14 M154 230 l0 15 M166 228 l5 14" stroke="${colors.accent}" stroke-width="5" stroke-linecap="round"/>
    </g>`;
  }
  if (accessory === 'guantoni') {
    return `<g class="mascot-accessory mascot-accessory-guantoni" fill="${colors.accent}" stroke="${darken(colors.accent, .42)}" stroke-width="4">
      <path d="M18 92 q-14 34 12 48 q28 8 38 -18 q6 -30 -16 -42 q-24 -8 -34 12z"/>
      <path d="M222 92 q14 34 -12 48 q-28 8 -38 -18 q-6 -30 16 -42 q24 -8 34 12z"/>
      <path d="M34 132 h28 M178 132 h28" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
    </g>`;
  }
  if (accessory === 'trofeo') {
    return `<g class="mascot-accessory mascot-accessory-trofeo">
      <path d="M172 126 h64 q0 48 -32 56 q-32 -8 -32 -56z" fill="#f2c14e" stroke="#a86f00" stroke-width="4" stroke-linejoin="round"/>
      <path d="M172 136 q-30 -4 -24 22 q6 22 34 18 M236 136 q30 -4 24 22 q-6 22 -34 18" fill="none" stroke="#a86f00" stroke-width="7"/>
      <path d="M204 182 v26 M182 222 h44 l6 18 h-56z" fill="#d99a16" stroke="#a86f00" stroke-width="3.5" stroke-linejoin="round"/>
      <text x="204" y="162" text-anchor="middle" font-size="30" fill="#7a4d00">★</text>
    </g>`;
  }
  return '';
}

function outfitMarkup(outfit, colors, team) {
  const letters = escapeHtml(monogramFor(team));
  if (outfit === 'allenamento') {
    return `<g class="mascot-outfit mascot-outfit-allenamento">
      <path d="M60 144 q60 -24 120 0 q10 36 14 72 q-74 20 -148 0 q4 -36 14 -72z" fill="${darken(colors.jersey, .12)}" opacity=".88"/>
      <path d="M120 136 v78 M84 150 l-8 58 M156 150 l8 58" stroke="${colors.trim}" stroke-width="5" fill="none"/>
      <rect x="82" y="158" width="76" height="24" rx="12" fill="${darken(colors.jersey, .34)}" opacity=".7"/>
      <text x="120" y="176" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="19" font-weight="900" fill="${colors.number}">${letters}</text>
    </g>`;
  }
  if (outfit === 'elegante') {
    return `<g class="mascot-outfit mascot-outfit-elegante">
      <path d="M60 144 q60 -24 120 0 q10 36 14 72 q-74 20 -148 0 q4 -36 14 -72z" fill="#17202a" opacity=".94"/>
      <path d="M96 134 L120 190 L144 134 L132 130 L120 154 L108 130z" fill="#ffffff"/>
      <path d="M104 142 L120 152 L136 142 L136 162 L120 154 L104 162z" fill="${colors.accent}"/>
      <circle cx="120" cy="198" r="4" fill="#c7d0da"/><circle cx="120" cy="212" r="4" fill="#c7d0da"/>
      <rect x="150" y="166" width="18" height="10" fill="${colors.accent}" transform="rotate(-8 159 171)"/>
    </g>`;
  }
  if (outfit === 'supereroe') {
    return `<g class="mascot-outfit mascot-outfit-supereroe">
      <path d="M58 142 q-34 56 -18 104 q38 12 80 6 q42 6 80 -6 q16 -48 -18 -104 q-62 -22 -124 0z" fill="${darken(colors.jersey, .30)}" opacity=".9"/>
      <circle cx="120" cy="176" r="27" fill="${colors.accent}" stroke="${darken(colors.accent, .4)}" stroke-width="4"/>
      <text x="120" y="185" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="22" font-weight="900" fill="${readableOn(colors.accent, ['#ffffff', '#17202a'])}">${letters}</text>
      <path d="M52 216 q68 15 136 0 l2 12 q-70 15 -140 0z" fill="#f2c14e" stroke="#a86f00" stroke-width="3"/>
    </g>`;
  }
  return '<g class="mascot-outfit mascot-outfit-divisa"></g>';
}

function footwearMarkup(footwear, colors) {
  if (footwear === 'stivali') {
    return `<g class="mascot-footwear mascot-footwear-stivali" fill="#4a2f1d" stroke="#2b1a0f" stroke-width="3.5" stroke-linejoin="round">
      <path d="M76 222 h38 v24 h18 q10 0 10 10 H66 q0 -10 10 -10z"/>
      <path d="M126 222 h38 v24 h18 q10 0 10 10 h-76 q0 -10 10 -10z"/>
      <path d="M76 232 h38 M126 232 h38" stroke="${colors.accent}" stroke-width="5"/>
    </g>`;
  }
  if (footwear === 'pattini') {
    return `<g class="mascot-footwear mascot-footwear-pattini">
      <path d="M72 232 h52 q10 0 10 10 H62 q0 -10 10 -10z M116 232 h52 q10 0 10 10 h-72 q0 -10 10 -10z" fill="${colors.accent}" stroke="${darken(colors.accent, .42)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M62 254 h76 M106 254 h76" stroke="#c7d0da" stroke-width="5" stroke-linecap="round"/>
      <path d="M76 242 v10 M122 242 v10 M120 242 v10 M166 242 v10" stroke="#7d8b99" stroke-width="4"/>
    </g>`;
  }
  return '';
}

function furTextureMarkup(furTone, colors, palette) {
  if (furTone === 'maculato') {
    return `<g class="mascot-fur-maculato" fill="${palette.furDark}" opacity=".48">
      <circle cx="76" cy="62" r="8"/><circle cx="160" cy="54" r="10"/><circle cx="172" cy="112" r="7"/>
      <circle cx="70" cy="118" r="6"/><circle cx="104" cy="38" r="6"/><circle cx="140" cy="132" r="7"/>
    </g>`;
  }
  if (furTone === 'bicolore') {
    return `<path class="mascot-fur-bicolore" d="M120 28 q58 4 58 62 q0 48 -58 52z" fill="${colors.accent}" opacity=".34"/>`;
  }
  if (furTone === 'metallico') {
    return `<g class="mascot-fur-metallico"><ellipse cx="92" cy="52" rx="38" ry="16" fill="#ffffff" opacity=".34" transform="rotate(-18 92 52)"/>
      <path d="M70 118 q50 24 100 0" fill="none" stroke="#ffffff" stroke-width="5" opacity=".28" stroke-linecap="round"/></g>`;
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
  const outfit = options.outfit ?? mascot.outfit;
  const build = options.build ?? mascot.build;
  const footwear = options.footwear ?? mascot.footwear;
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
  const buildScale = { atletica: 1, massiccia: 1.13, snella: 0.88 }[build] ?? 1;
  const poseTransform = pose === 'corsa' ? 'rotate(-4 120 180)'
    : pose === 'ballo' ? 'rotate(3 120 180)'
      : pose === 'carica' ? 'rotate(-7 120 190)'
        : pose === 'inchino' ? 'translate(0 10) scale(1 .94)' : '';
  return `<svg class="identity-mascot-svg mascot-pose-${escapeHtml(pose)} ${escapeHtml(options.className ?? '')}" viewBox="-10 -8 260 276" ${a11y} data-mascot-archetype="${escapeHtml(archetype)}" data-mascot-pose="${escapeHtml(pose)}" data-mascot-accessory="${escapeHtml(accessory)}" data-mascot-expression="${escapeHtml(expression)}" data-mascot-headwear="${escapeHtml(headwear)}" data-mascot-fur-tone="${escapeHtml(furTone)}" data-mascot-kit="${escapeHtml(kit)}" data-mascot-outfit="${escapeHtml(outfit)}" data-mascot-build="${escapeHtml(build)}" data-mascot-footwear="${escapeHtml(footwear)}" data-mascot-size="${escapeHtml(size)}" data-mascot-number="${escapeHtml(number)}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="${uid}-jersey" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${lighten(colors.jersey, 0.20)}"/>
        <stop offset=".55" stop-color="${colors.jersey}"/>
        <stop offset="1" stop-color="${darken(colors.jersey, 0.24)}"/>
      </linearGradient>
      <pattern id="${uid}-mesh" width="6" height="6" patternUnits="userSpaceOnUse">
        <circle cx="1.4" cy="1.4" r=".85" fill="#000000" opacity=".10"/>
        <circle cx="4.4" cy="4.4" r=".85" fill="#ffffff" opacity=".07"/>
      </pattern>
      <pattern id="${uid}-furtex" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
        <path d="M1 8 q2 -5 1 -8 M5 9 q2 -5 1 -9" fill="none" stroke="#000000" stroke-width="1.3" opacity=".11"/>
        <path d="M3 8 q2 -4 1 -7" fill="none" stroke="#ffffff" stroke-width="1" opacity=".08"/>
      </pattern>
      <radialGradient id="${uid}-fur" cx=".38" cy=".30" r=".85">
        <stop offset="0" stop-color="${palette.furLight}"/>
        <stop offset=".62" stop-color="${palette.fur}"/>
        <stop offset="1" stop-color="${palette.furDark}"/>
      </radialGradient>
    </defs>
    <ellipse cx="120" cy="252" rx="78" ry="8" fill="#000000" opacity=".28"/>
    <g transform="translate(120 252) scale(${scale * buildScale} ${scale}) translate(-120 -252) ${poseTransform}">
    <g class="mascot-body">
      ${backMarkup(archetype, colors, palette)}
      <path d="M82 212 h36 l-4 36 h-38z M122 212 h36 l6 36 h-38z" fill="${colors.pants}" stroke="${darken(colors.pants, 0.42)}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M88 216 l-4 30 M152 216 l4 30" stroke="${colors.trim}" stroke-width="6" stroke-linecap="round" opacity=".9"/>
      <path d="M102 218 q-2 14 0 28 M138 218 q2 14 0 28" fill="none" stroke="#000000" stroke-width="5" opacity=".16" stroke-linecap="round"/>
      <path d="M66 242 h52 q11 0 11 10 h-74 q0 -10 11 -10z M122 242 h52 q11 0 11 10 h-74 q0 -10 11 -10z" fill="${colors.accent}" stroke="${darken(colors.accent, 0.42)}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M62 250 h64 M118 250 h64" stroke="#ffffff" stroke-width="3.5" opacity=".7"/>
      <path d="M104 244 q10 3 12 8 M152 244 q10 3 12 8" fill="none" stroke="${darken(colors.accent, 0.42)}" stroke-width="3"/>
      <path d="M72 254 h6 M84 254 h6 M96 254 h6 M120 254 h6 M132 254 h6 M144 254 h6" stroke="#17202a" stroke-width="3" opacity=".55"/>
      <path d="M84 246 q10 -4 20 0 M132 246 q10 -4 20 0" fill="none" stroke="${darken(colors.accent, 0.35)}" stroke-width="3" stroke-linecap="round"/>
      ${armsMarkup(pose, colors, palette)}
      <ellipse cx="64" cy="154" rx="26" ry="19" fill="${darken(colors.jersey, 0.14)}" stroke="${darken(colors.jersey, 0.45)}" stroke-width="3" transform="rotate(-18 64 154)"/>
      <ellipse cx="176" cy="154" rx="26" ry="19" fill="${darken(colors.jersey, 0.14)}" stroke="${darken(colors.jersey, 0.45)}" stroke-width="3" transform="rotate(18 176 154)"/>
      <path d="M50 163 q16 6 28 1 M162 164 q12 5 28 -1" fill="none" stroke="${colors.trim}" stroke-width="5" stroke-linecap="round"/>
      <path d="M60 144 q60 -24 120 0 q10 36 14 72 q-74 20 -148 0 q4 -36 14 -72z" fill="url(#${uid}-jersey)" stroke="${darken(colors.jersey, 0.45)}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M70 146 q50 -22 100 0 l3 18 q-53 -18 -106 0z" fill="${colors.trim}"/>
      <path d="M60 144 q60 -24 120 0 q10 36 14 72 q-74 20 -148 0 q4 -36 14 -72z" fill="url(#${uid}-mesh)"/>
      <g class="mascot-jersey-folds" fill="none" stroke-linecap="round">
        <path d="M84 172 q-3 22 1 40 M156 172 q3 22 -1 40" stroke="#000000" stroke-width="5" opacity=".14"/>
        <path d="M96 176 q-2 18 1 34 M144 176 q2 18 -1 34" stroke="#ffffff" stroke-width="4" opacity=".10"/>
        <path d="M76 202 q44 10 88 0" stroke="#000000" stroke-width="4" opacity=".12"/>
      </g>
      <ellipse class="mascot-neck-shadow" cx="120" cy="140" rx="42" ry="11" fill="#000000" opacity=".26"/>
      <path d="M64 162 q-5 27 -3 52 q11 4 22 5 q-7 -30 -5 -57z M176 162 q5 27 3 52 q-11 4 -22 5 q7 -30 5 -57z" fill="${darken(colors.jersey, 0.26)}" opacity=".72"/>
      <path d="M96 134 q24 15 48 0 l-9 17 q-15 8 -30 0z" fill="${darken(colors.jersey, 0.30)}"/>
      <path d="M101 139 q19 11 38 0" fill="none" stroke="${colors.trim}" stroke-width="4" stroke-linecap="round"/>
      <text class="mascot-wordmark" x="120" y="178" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="17" font-weight="900" letter-spacing="3" fill="${colors.number}" stroke="${darken(colors.jersey, .45)}" stroke-width="2.2" paint-order="stroke">${letters}</text>
      <text x="120" y="214" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="38" font-weight="900" fill="${colors.number}" stroke="${colors.numberOutline}" stroke-width="2" paint-order="stroke">${escapeHtml(number)}</text>
      <text class="mascot-number-stitch" x="120" y="214" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="38" font-weight="900" fill="none" stroke="${darken(colors.numberOutline, .25)}" stroke-width="1" stroke-dasharray="3 2.6" opacity=".8">${escapeHtml(number)}</text>
      <path d="M50 216 q70 15 140 0 l2 11 q-72 15 -144 0z" fill="${darken(colors.pants, 0.18)}" stroke="${darken(colors.pants, 0.42)}" stroke-width="3" stroke-linejoin="round"/>
      <rect x="108" y="217" width="24" height="12" rx="4" fill="${colors.accent}" stroke="${darken(colors.accent, 0.42)}" stroke-width="2.5"/>
      ${outfitMarkup(outfit, colors, team)}
      ${footwearMarkup(footwear, colors)}
      <g class="mascot-fur-collar" aria-hidden="true">
        <ellipse cx="120" cy="140" rx="48" ry="15" fill="${palette.fur}" stroke="${palette.furDark}" stroke-width="3.5"/>
        <path d="M80 146 l-6 10 M96 150 l-4 10 M120 152 v11 M144 150 l4 10 M160 146 l6 10" stroke="${palette.furDark}" stroke-width="3.4" stroke-linecap="round"/>
      </g>
      <g class="mascot-head-costume" transform="translate(120 148) scale(.80) translate(-120 -148)">
      ${headMarkup(archetype, colors, palette, expression)}
      ${headDetailMarkup(archetype, colors, palette)}
      ${furTextureMarkup(furTone, colors, palette)}
      ${['feroce','agile','uccello','mitologica','natura','marino','insetto','dinosauro'].includes(archetype)
        ? `<ellipse class="mascot-fur-texture" cx="120" cy="88" rx="55" ry="53" fill="url(#${uid}-furtex)" aria-hidden="true"/>` : ''}
      <path class="mascot-costume-seam" d="M120 30 q5 56 0 112" fill="none" stroke="#000000" stroke-width="2.2" stroke-dasharray="5 5" opacity=".22" aria-hidden="true"/>
      <ellipse cx="92" cy="56" rx="34" ry="16" fill="#ffffff" opacity=".10" transform="rotate(-16 92 56)"/>
      ${headwearMarkup(headwear, colors, team)}
      </g>
    </g>
    ${accessoryMarkup(accessory, colors, team)}
    </g>
  </svg>`;
}
