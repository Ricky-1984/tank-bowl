// Gruppo di tab accessibile condiviso (pattern ARIA tabs):
// una sola tab nel percorso di tabulazione, frecce/Home/Fine
// spostano e attivano, pannelli nascosti con hidden.
//
// Quando una pagina viene ridisegnata dopo un'azione (ctx.refresh),
// la tab scelta dall'utente va conservata: rifiutare un'offerta in
// Mercato → Scambi non deve riportare a Draft, firmare uno sponsor
// non deve riportare a Panoramica, e così via. Per questo render()
// cattura le selezioni correnti con captureTabSelections() prima di
// sostituire il DOM e renderTabs() le riusa una sola volta; la
// navigazione verso una pagina nuova non cattura nulla e resta
// valida la tab iniziale prevista dalla pagina (es. Playoff in Lega
// quando iniziano, tab di fase in Mercato).
import { el } from './team-badge.js';

let tabsInstance = 0;
const preservedSelections = new Map();

function tabGroupKey(label, className, items, preserveKey) {
  if (preserveKey) return preserveKey;
  return [label, className, ...items.map((item) => item.label)].join('|');
}

function selectedIndexOf(group) {
  const list = group.children?.[0];
  const buttons = list ? [...list.children] : [];
  const index = buttons.findIndex(
    (button) => button.getAttribute?.('aria-selected') === 'true',
  );
  return index >= 0 ? index : null;
}

// Registra la tab selezionata di ogni gruppo dentro root (anche
// sottotab annidate, es. reparti formazione e box score), così il
// prossimo renderTabs() dello stesso gruppo riparte da lì.
export function captureTabSelections(root) {
  if (!root) return;
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    const key = node.dataset?.tabKey;
    if (key && String(node.className ?? '').split(/\s+/).includes('box-tabs')) {
      const index = selectedIndexOf(node);
      if (index !== null) preservedSelections.set(key, index);
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(root);
}

// Da chiamare a fine render: le selezioni catturate valgono solo
// per il ridisegno immediatamente successivo, mai per navigazioni
// future verso la stessa pagina.
export function clearPreservedTabSelections() {
  preservedSelections.clear();
}

export function tabIndexForKey(key, current, count) {
  if (!count) return current;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (current + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export function renderTabs(label, items, className = '', { initialIndex = 0, preserveKey = null } = {}) {
  tabsInstance += 1;
  const base = `tabs-${tabsInstance}`;
  const wrap = el('div', `box-tabs ${className}`.trim());
  wrap.dataset.tabKey = tabGroupKey(label, className, items, preserveKey);
  const list = el('div', 'box-tab-list');
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', label);
  const buttons = [];
  const panels = [];
  function activate(index, focus = false) {
    buttons.forEach((button, i) => {
      const selected = i === index;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      panels[i].hidden = !selected;
    });
    if (focus) buttons[index].focus();
    // Tab-bar scorrevole su telefono: la tab attiva deve vedersi
    // anche dopo refresh con selezione preservata in fondo alla fila.
    const reveal = () => buttons[index]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(reveal);
  }
  items.forEach((item, index) => {
    const button = el('button', 'box-tab', item.label);
    button.type = 'button';
    button.id = `${base}-tab-${index}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `${base}-panel-${index}`);
    if (item.ariaLabel) button.setAttribute('aria-label', item.ariaLabel);
    button.addEventListener('click', () => activate(index));
    button.addEventListener('keydown', (event) => {
      const next = tabIndexForKey(event.key, index, items.length);
      if (next === null) return;
      event.preventDefault();
      activate(next, true);
    });
    buttons.push(button);
    list.append(button);
    const panel = el('div', 'box-tab-panel');
    panel.id = `${base}-panel-${index}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    panel.tabIndex = 0;
    panel.append(item.content);
    panels.push(panel);
  });
  wrap.append(list, ...panels);
  // Selezione catturata prima del ridisegno: vince sulla tab
  // iniziale di pagina/fase, perché l'utente stava già lì.
  const preserved = preservedSelections.get(wrap.dataset.tabKey);
  if (preserved !== undefined) preservedSelections.delete(wrap.dataset.tabKey);
  const start = preserved !== undefined ? preserved : initialIndex;
  activate(Math.max(0, Math.min(start, items.length - 1)));
  return wrap;
}
