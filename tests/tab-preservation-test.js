// Esegui: node tests/tab-preservation-test.js
// Regressione: un'azione che ridisegna la pagina (ctx.refresh) non
// deve riportare alla prima tab. Caso segnalato: Mercato → Scambi,
// rifiuta un'offerta, si finiva in Draft.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.className = '';
    this.attributes = new Map();
    this.listeners = new Map();
    this.hidden = false;
    this.tabIndex = 0;
    this.textContent = '';
  }
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  addEventListener(name, handler) { this.listeners.set(name, handler); }
  click() { this.listeners.get('click')?.(); }
  focus() {}
}

globalThis.document = { createElement: (tag) => new FakeElement(tag) };
const {
  captureTabSelections, clearPreservedTabSelections, renderTabs,
} = await import('../src/ui/components/tabs.js');

function panel(text) {
  const node = new FakeElement('div');
  node.textContent = text;
  return node;
}
function selectedLabel(group) {
  const buttons = group.children[0].children;
  return buttons.find((button) => button.getAttribute('aria-selected') === 'true')?.textContent;
}
function clickTab(group, label) {
  group.children[0].children.find((button) => button.textContent === label).click();
}

const marketItems = () => ['Draft', 'Free agency', 'Scambi', 'Tagli e practice', 'Scelte']
  .map((label) => ({ label, content: panel(label) }));

// Prima apertura: vale la tab iniziale di fase (Draft in regular).
let market = renderTabs('Sezioni mercato', marketItems(), 'management-tabs market-tabs', { initialIndex: 0 });
assert.equal(selectedLabel(market), 'Draft');
// L'utente va in Scambi e rifiuta un'offerta: la pagina si ridisegna
// con la stessa tab iniziale di fase, ma deve restare in Scambi.
clickTab(market, 'Scambi');
assert.equal(selectedLabel(market), 'Scambi');
const page = new FakeElement('main');
page.append(market);
captureTabSelections(page);
market = renderTabs('Sezioni mercato', marketItems(), 'management-tabs market-tabs', { initialIndex: 0 });
clearPreservedTabSelections();
assert.equal(selectedLabel(market), 'Scambi', 'dopo il rifiuto si resta in Scambi, non Draft');

// Navigazione nuova (nessuna cattura): torna la tab iniziale prevista.
market = renderTabs('Sezioni mercato', marketItems(), 'management-tabs market-tabs', { initialIndex: 1 });
assert.equal(selectedLabel(market), 'Free agency');

// Stesso comportamento negli altri gruppi con azioni che ridisegnano:
// Finanze (Sponsor e prezzi), Allenamento (Staff), Tattiche con
// sottotab reparti, Lega (Calendario anche a playoff iniziati).
for (const [label, className, labels, chosen, initialIndex] of [
  ['Sezioni finanze', 'management-tabs market-tabs',
    ['Panoramica', 'Bilancio', 'Sponsor e prezzi', 'Contratti'], 'Sponsor e prezzi', 0],
  ['Allenamento', 'management-tabs',
    ['Settimana', 'Staff', 'Squadra'], 'Staff', 0],
  ['Classifica, calendario e playoff', 'league-tabs',
    ['Classifica', 'Calendario', 'Playoff'], 'Calendario', 2],
]) {
  const items = () => labels.map((itemLabel) => ({ label: itemLabel, content: panel(itemLabel) }));
  let group = renderTabs(label, items(), className, { initialIndex });
  clickTab(group, chosen);
  const root = new FakeElement('main');
  root.append(group);
  captureTabSelections(root);
  group = renderTabs(label, items(), className, { initialIndex });
  clearPreservedTabSelections();
  assert.equal(selectedLabel(group), chosen, `${label}: resta in ${chosen} dopo il ridisegno`);
}

// Sottotab annidate: catturate insieme alla tab principale.
const units = () => ['Attacco', 'Difesa', 'Speciali']
  .map((label) => ({ label, content: panel(label) }));
let sub = renderTabs('Reparti formazione', units(), 'management-subtabs');
clickTab(sub, 'Difesa');
let tactics = renderTabs('Tattiche', [
  { label: 'Formazione', content: sub },
  { label: 'Piano gara', content: panel('Piano gara') },
  { label: 'Avversaria', content: panel('Avversaria') },
], 'management-tabs');
clickTab(tactics, 'Piano gara');
const tacticsRoot = new FakeElement('main');
tacticsRoot.append(tactics);
captureTabSelections(tacticsRoot);
sub = renderTabs('Reparti formazione', units(), 'management-subtabs');
tactics = renderTabs('Tattiche', [
  { label: 'Formazione', content: sub },
  { label: 'Piano gara', content: panel('Piano gara') },
  { label: 'Avversaria', content: panel('Avversaria') },
], 'management-tabs');
clearPreservedTabSelections();
assert.equal(selectedLabel(tactics), 'Piano gara');
assert.equal(selectedLabel(sub), 'Difesa');

// Albo d'oro: chiave stabile, cambiando stagione resta l'ambito.
const scopes = () => ['Totale stagione', 'Stagione regolare', 'Playoff']
  .map((label) => ({ label, content: panel(label) }));
let hall = renderTabs('Leader stagione 2026', scopes(), 'hall-tabs', { preserveKey: 'hall-leaders' });
clickTab(hall, 'Playoff');
const hallRoot = new FakeElement('div');
hallRoot.append(hall);
captureTabSelections(hallRoot);
hall = renderTabs('Leader stagione 2025', scopes(), 'hall-tabs', { preserveKey: 'hall-leaders' });
clearPreservedTabSelections();
assert.equal(selectedLabel(hall), 'Playoff');

// Collegamento nell'app: solo il refresh dopo un'azione conserva la
// posizione; la navigazione (hashchange) riparte dalla tab iniziale
// e da inizio pagina. La modale aperta viene riaperta (Inbox).
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [app, hallPage, marketPage] = await Promise.all([
  read('../src/ui/app.js'),
  read('../src/ui/pages/hall-of-fame.js'),
  read('../src/ui/pages/market.js'),
]);
assert.match(app, /refresh: \(\) => render\(\{ preserveUi: true \}\)/);
assert.match(app, /captureTabSelections\(main\)/);
assert.match(app, /clearPreservedTabSelections\(\)/);
assert.match(app, /window\.addEventListener\('hashchange', \(\) => render\(\)\)/);
assert.match(app, /dialog\[open\]/);
assert.match(app, /window\.scrollTo\(saved\.x, saved\.y\)/);
assert.match(hallPage, /preserveKey: 'hall-leaders'/);
assert.match(hallPage, /captureTabSelections\(detail\)/);
assert.match(marketPage, /aria-label', `Rifiuta offerta: \$\{offer\.summary\}`/);

console.log('tab-preservation-test: PASS');
