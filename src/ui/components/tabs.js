// Gruppo di tab accessibile condiviso (pattern ARIA tabs):
// una sola tab nel percorso di tabulazione, frecce/Home/Fine
// spostano e attivano, pannelli nascosti con hidden.
import { el } from './team-badge.js';

let tabsInstance = 0;

export function tabIndexForKey(key, current, count) {
  if (!count) return current;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (current + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export function renderTabs(label, items, className = '', { initialIndex = 0 } = {}) {
  tabsInstance += 1;
  const base = `tabs-${tabsInstance}`;
  const wrap = el('div', `box-tabs ${className}`.trim());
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
  activate(Math.max(0, Math.min(initialIndex, items.length - 1)));
  return wrap;
}
