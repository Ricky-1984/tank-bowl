// Rendering SVG identità squadra: maglia, casco, pantaloni,
// monogramma e wordmark. Solo presentazione: i dati e le regole
// stanno in src/engine/team-identity.js.
import {
  ensureTeamIdentity, kitFor, monogramFor, readableOn, resolvedKitColors, wordmarkFor,
} from '../../engine/team-identity.js';

let svgInstance = 0;

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const FONT = 'system-ui, sans-serif';

function patchMarkup(colors, { captain, championPatch }) {
  let markup = '';
  if (captain) {
    markup += `<g class="kit-patch kit-patch-captain" aria-hidden="true">
      <circle cx="136" cy="70" r="13" fill="#ffffff" stroke="${colors.trim}" stroke-width="3"/>
      <text x="136" y="76" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="900" fill="#111111">C</text>
    </g>`;
  }
  if (championPatch) {
    const season = Number.isFinite(championPatch) ? championPatch : '';
    markup += `<g class="kit-patch kit-patch-champion" aria-hidden="true">
      <path d="M52 56 h24 v14 q0 12 -12 16 q-12 -4 -12 -16z" fill="#f2c14e" stroke="#8a5a00" stroke-width="2.5"/>
      <text x="64" y="72" text-anchor="middle" font-size="13" fill="#5c3a00">★</text>
      ${season ? `<text x="64" y="82" text-anchor="middle" font-family="${FONT}" font-size="7" font-weight="800" fill="#5c3a00">${season}</text>` : ''}
    </g>`;
  }
  return markup;
}

function modelMarkup(kit, colors) {
  const trim = colors.trim;
  const detail = colors.detail;
  switch (kit.model) {
    case 'maniche-strisce':
      return `<path d="M28 58 l24 10 M24 72 l26 10 M172 58 l-24 10 M176 72 l-26 10" stroke="${trim}" stroke-width="7" fill="none"/>
        <path d="M30 65 l23 10 M170 65 l-23 10" stroke="${detail}" stroke-width="3" fill="none"/>`;
    case 'spalle-contrasto':
      return `<path d="M52 30 q48 22 96 0 l24 34 -26 14 q-46 -18 -92 0 l-26 -14z" fill="${trim}"/>`;
    case 'banda-diagonale':
      return `<path d="M38 168 L150 34 h28 L66 168z" fill="${trim}" opacity=".92"/>
        <path d="M70 168 L172 46 l6 10 L88 168z" fill="${detail}" opacity=".9"/>`;
    case 'pannelli-laterali':
      return `<path d="M52 52 h16 v116 h-16z M132 52 h16 v116 h-16z" fill="${trim}"/>
        <path d="M68 52 h5 v116 h-5z M127 52 h5 v116 h-5z" fill="${detail}"/>`;
    case 'retro':
      return `<path d="M52 78 h96 M52 90 h96" stroke="${trim}" stroke-width="8"/>
        <path d="M52 84 h96" stroke="${detail}" stroke-width="3"/>
        <path d="M26 62 l25 10 M174 62 l-25 10" stroke="${trim}" stroke-width="4" fill="none"/>`;
    default: // classica
      return `<path d="M24 76 l28 12 M176 76 l-28 12" stroke="${trim}" stroke-width="6" fill="none"/>`;
  }
}

function numberMarkup(kit, colors, number, y = 140, size = 58) {
  if (number === null || number === undefined || number === '') return '';
  const text = escapeHtml(number);
  const base = `x="100" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="900" letter-spacing="-2"`;
  if (kit.numberStyle === 'outline') {
    return `<text ${base} fill="${colors.jersey}" stroke="${colors.number}" stroke-width="2.5">${text}</text>`;
  }
  if (kit.numberStyle === 'shadow') {
    return `<text x="104" y="${y + 4}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="900" letter-spacing="-2" fill="${colors.numberOutline}" opacity=".75">${text}</text>
      <text ${base} fill="${colors.number}">${text}</text>`;
  }
  return `<text ${base} fill="${colors.number}">${text}</text>`;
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
  const clipId = `kit-clip-${svgInstance}`;
  const jerseyPath = 'M64 26 q36 18 72 0 l34 34 -26 20 v88 h-88 v-88 l-26 -20z';
  const label = options.label
    ?? `Divisa ${type} ${wordmarkFor(team)}, modello ${kit.model}, ${view === 'back' ? 'retro' : 'fronte'}`;
  const topText = view === 'back'
    ? (name ? `<text x="100" y="66" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="800" letter-spacing="1" fill="${colors.number}">${escapeHtml(String(name).toUpperCase())}</text>` : '')
    : `<text x="100" y="62" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="800" letter-spacing="1.5" fill="${colors.number}">${escapeHtml(monogramFor(team))}</text>`;
  return `<svg class="identity-kit-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 200 190" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" data-kit-model="${escapeHtml(kit.model)}" data-kit-view="${view}" xmlns="http://www.w3.org/2000/svg">
    <defs><clipPath id="${clipId}"><path d="${jerseyPath}"/></clipPath></defs>
    <path d="${jerseyPath}" fill="${colors.jersey}" stroke="${colors.trim}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${clipId})">${modelMarkup(kit, colors)}</g>
    <path d="M64 26 q36 18 72 0 l-8 14 q-28 12 -56 0z" fill="${colors.trim}"/>
    ${topText}
    ${numberMarkup(kit, colors, number, view === 'back' ? 142 : 138, view === 'back' ? 62 : 56)}
    ${patchMarkup(colors, { captain: options.captain === true, championPatch })}
  </svg>`;
}

export function pantsSvg(team, type = 'home', options = {}) {
  const colors = resolvedKitColors(team, type);
  const label = options.label ?? `Pantaloni divisa ${type} ${wordmarkFor(team)}`;
  return `<svg class="identity-pants-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 200 170" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" xmlns="http://www.w3.org/2000/svg">
    <path d="M58 18 h84 l10 132 h-42 l-10 -86 -10 86 H48z" fill="${colors.pants}" stroke="${colors.trim}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M58 18 h84 v16 h-84z" fill="${colors.trim}"/>
    <path d="M62 34 l-6 116 M138 34 l6 116" stroke="${colors.detail}" stroke-width="6" fill="none"/>
    <text x="100" y="31" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="900" fill="${colors.number}">${escapeHtml(monogramFor(team))}</text>
  </svg>`;
}

// Casco di profilo: calotta, striscia, monogramma laterale e
// griglia nel colore scelto. Di lato si legge come un casco vero
// anche a dimensione piccola (token, tabellone, anteprima).
export function helmetSvg(team, type = 'home', options = {}) {
  const kit = kitFor(team, type);
  const colors = resolvedKitColors(team, type);
  const stripes = kit.helmetStripe === 'single'
    ? `<path d="M82 14 q34 4 52 34 l-10 6 q-16 -26 -44 -32z" fill="${colors.helmetStripe}"/>`
    : kit.helmetStripe === 'double'
      ? `<path d="M74 16 q36 2 58 32 l-8 7 q-20 -26 -52 -31z M92 15 q30 6 46 30 l-9 6 q-14 -21 -39 -28z" fill="${colors.helmetStripe}"/>`
      : '';
  const logo = kit.helmetLogo
    ? `<text x="82" y="82" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="900" fill="${colors.helmetStripe}" stroke="${colors.helmet}" stroke-width=".8">${escapeHtml(monogramFor(team))}</text>`
    : '';
  const label = options.label ?? `Casco divisa ${type} ${wordmarkFor(team)}`;
  return `<svg class="identity-helmet-svg ${escapeHtml(options.className ?? '')}" viewBox="0 0 200 165" role="img" aria-label="${escapeHtml(label)}" data-kit-type="${escapeHtml(type)}" data-helmet-shell="${escapeHtml(kit.helmetShell)}" data-helmet-stripe="${escapeHtml(kit.helmetStripe)}" xmlns="http://www.w3.org/2000/svg">
    <path d="M28 118 q-12 -58 28 -86 q42 -28 84 -6 q30 16 28 52 l-4 34 q-1 12 -14 12 h-54 q-10 0 -14 -8 l-8 -18 q-2 -8 -12 -8 h-20 q-10 0 -14 28z" fill="${colors.helmet}" stroke="${colors.trim}" stroke-width="3" stroke-linejoin="round"/>
    ${stripes}${logo}
    <circle cx="74" cy="104" r="10" fill="none" stroke="${colors.trim}" stroke-width="4"/>
    <path d="M150 84 h34 M158 84 v34 h26 M150 112 h34 M168 84 v34" fill="none" stroke="${colors.facemask}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M132 124 h52" fill="none" stroke="${colors.facemask}" stroke-width="7" stroke-linecap="round"/>
  </svg>`;
}

const STYLE_SHAPES = {
  classico: '<path d="M50 4 L88 16 v34 q0 30 -38 46 q-38 -16 -38 -46 V16z"/>',
  moderno: '<rect x="10" y="10" width="80" height="80" rx="22"/>',
  universitario: '<path d="M14 14 h72 v72 h-72z M22 22 h56 v56 h-56z" fill-rule="evenodd"/>',
  aggressivo: '<path d="M18 8 h72 l-12 84 H6z"/>',
};

export function monogramSvg(team, options = {}) {
  const identity = ensureTeamIdentity(team);
  const style = options.style ?? identity?.monogramStyle ?? 'classico';
  const colors = resolvedKitColors(team, 'home');
  const shape = (STYLE_SHAPES[style] ?? STYLE_SHAPES.classico)
    .replace('/>', ` fill="${colors.primary}" stroke="${colors.accent}" stroke-width="4" stroke-linejoin="round"/>`);
  const fontStyle = style === 'classico' ? 'Georgia, serif' : FONT;
  const skew = style === 'aggressivo' || style === 'moderno' ? ' transform="skewX(-8)"' : '';
  const label = options.label ?? `Monogramma ${monogramFor(team)} ${wordmarkFor(team)}`;
  return `<svg class="identity-monogram-svg identity-style-${escapeHtml(style)} ${escapeHtml(options.className ?? '')}" viewBox="0 0 100 100" role="img" aria-label="${escapeHtml(label)}" data-monogram-style="${escapeHtml(style)}" xmlns="http://www.w3.org/2000/svg">
    ${shape}
    <text x="50" y="62" text-anchor="middle" font-family="${fontStyle}" font-size="34" font-weight="900" letter-spacing="1" fill="${readableOn(colors.primary, ['#ffffff', colors.accent])}"${skew}>${escapeHtml(monogramFor(team))}</text>
  </svg>`;
}

export function wordmarkHtml(team, options = {}) {
  const identity = ensureTeamIdentity(team);
  const style = options.style ?? identity?.wordmarkStyle ?? 'classico';
  const colors = resolvedKitColors(team, 'home');
  const text = options.text ?? wordmarkFor(team);
  return `<span class="identity-wordmark identity-style-${escapeHtml(style)} ${escapeHtml(options.className ?? '')}" data-wordmark-style="${escapeHtml(style)}" style="--identity-primary:${colors.primary};--identity-accent:${colors.accent}">${escapeHtml(text)}</span>`;
}

// Anteprima completa: casco, maglia fronte e retro, pantaloni.
export function kitPreviewHtml(team, type = 'home', options = {}) {
  const captions = options.captions !== false;
  const figure = (markup, caption) => `<figure class="identity-kit-figure">${markup}${captions ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
  return `<div class="identity-kit-preview" data-kit-type="${escapeHtml(type)}">
    ${figure(helmetSvg(team, type, options), 'Casco')}
    ${figure(kitSvg(team, type, { ...options, view: 'front' }), 'Fronte')}
    ${figure(kitSvg(team, type, { ...options, view: 'back' }), 'Retro')}
    ${figure(pantsSvg(team, type, options), 'Pantaloni')}
  </div>`;
}
