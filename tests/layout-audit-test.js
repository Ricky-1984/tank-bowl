// Audit layout desktop/mobile: protezioni anti-overflow su tutte le
// pagine e inbox limitata nelle carriere lunghe.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { INBOX_LIMIT, pruneInbox } from '../src/engine/market.js';

const cssFiles = readdirSync(new URL('../assets/css/', import.meta.url))
  .filter((name) => name.endsWith('.css'));
assert.ok(cssFiles.length >= 5, 'fogli di stile presenti');
const css = Object.fromEntries(cssFiles.map((name) => [
  name, readFileSync(new URL(`../assets/css/${name}`, import.meta.url), 'utf8'),
]));
const all = Object.values(css).join('\n');

// Pagina senza scroll orizzontale; tabelle/tab/bracket scorrono
// solo dentro i loro contenitori.
assert.match(css['style.css'], /body \{ overflow-x: clip; \}/);
assert.match(css['style.css'], /\.table-wrap \{[^}]*overflow-x: auto/);
assert.match(css['match.css'], /\.box-tab-list \{[^}]*overflow-x: auto/);
assert.match(css['season.css'], /\.bracket-wrap \{[^}]*overflow-x: auto/);

// Griglie che non possono superare il contenitore su schermi stretti.
assert.match(all, /minmax\(min\(210px, 100%\), 1fr\)/, 'palette');
assert.match(all, /minmax\(min\(220px, 100%\), 1fr\)/, 'controlli');
assert.match(all, /minmax\(min\(84px, 100%\), 1fr\)/, 'loghi');
assert.match(all, /minmax\(min\(76px, 100%\), 1fr\)/, 'loghi mobile');

// Campi, pulsanti e modali contenuti nelle card/pagina.
assert.match(all, /input, select, textarea \{ max-width: 100%; min-width: 0; \}/);
assert.match(all, /\.button, .chip \{[^}]*max-width: 100%/);
assert.match(all, /dialog \{ max-width: calc\(100vw - 2rem\); \}/);
assert.match(all, /\.more-menu \{[^}]*max-height: calc\(100dvh - 6rem\)/);

// Testi lunghi (nomi squadra/giocatore, importi) vanno a capo.
for (const selector of [
  '.team-badge', '.market-row-text small', '.leader-list li',
  '.management-metric strong', '.score-quarters th', '.inbox-item',
]) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(all, new RegExp(`${escaped}[^{]*\\{[^}]*overflow-wrap: anywhere`),
    `${selector} va a capo`);
}

// Ogni pagina del menu esiste e usa card/tab/modali già protette:
// nessuna larghezza fissa in px fuori da contenitori scorrevoli.
const pages = readdirSync(new URL('../src/ui/pages/', import.meta.url))
  .filter((name) => name.endsWith('.js'));
assert.ok(pages.length >= 12, `pagine presenti: ${pages.length}`);
for (const name of pages) {
  const source = readFileSync(new URL(`../src/ui/pages/${name}`, import.meta.url), 'utf8');
  assert.doesNotMatch(source, /style\.width\s*=\s*['"]\d+px/,
    `${name}: niente larghezze fisse inline`);
}

// Inbox: potatura oltre il limite, prima i letti più vecchi.
const state = {
  inbox: Array.from({ length: INBOX_LIMIT + 40 }, (_, i) => ({
    id: `m${i}`, read: i >= INBOX_LIMIT,
  })),
};
pruneInbox(state);
assert.equal(state.inbox.length, INBOX_LIMIT);
assert.equal(state.inbox[0].id, 'm0', 'messaggi recenti conservati');
assert.ok(state.inbox.every((item) => !item.read),
  'potati prima i già letti più vecchi');

// Spacing: card e bottoni mai attaccati tra loro.
assert.match(css['style.css'], /\.card \{[^}]*margin: 0 0 1rem/,
  'card impilate con margine');
for (const grid of ['.home-grid', '.leader-grid', '.management-grid',
  '.stadium-facilities-grid']) {
  const escaped = grid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(all, new RegExp(`${escaped}[^{]*\\{[^}]*gap: 1rem`),
    `${grid} gap 1rem tra card`);
}
assert.match(all, /\.action-row \{[^}]*gap: \.7rem/, 'bottoni azione con gap');
assert.match(all, /\.chip-group \{[^}]*gap: \.5rem/, 'chip con gap');
assert.match(css['style.css'], /\.card > \.button, \.card > \.chip-group \{ margin-top: \.7rem; \}/,
  'bottone in card mai attaccato al contenuto sopra');
assert.match(css['style.css'], /\.button \+ \.button \{ margin-inline-start: \.5rem; \}/,
  'bottoni inline affiancati mai attaccati');

console.log(`layout-audit-test PASS · ${pages.length} pagine, ${cssFiles.length} css, inbox max ${INBOX_LIMIT}`);
