// Icona info con tooltip: spiegazione breve accanto al controllo,
// senza occupare una riga in pagina. Si apre con hover, focus da
// tastiera e click/tocco; Esc o un secondo click la chiudono.
import { el } from './team-badge.js';

let sequence = 0;

export function infoTooltip(label, text) {
  sequence += 1;
  const wrap = el('span', 'info-tooltip');
  const button = el('button', 'info-tooltip-button', 'ⓘ');
  button.type = 'button';
  button.setAttribute('aria-label', `Info: ${label}`);
  button.setAttribute('aria-expanded', 'false');
  const tip = el('span', 'info-tooltip-text', text);
  tip.id = `info-tooltip-${sequence}`;
  tip.setAttribute('role', 'tooltip');
  button.setAttribute('aria-describedby', tip.id);
  const setOpen = (open) => {
    wrap.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    setOpen(!wrap.classList.contains('is-open'));
  });
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });
  button.addEventListener('blur', () => setOpen(false));
  wrap.append(button, tip);
  return wrap;
}

// Riga etichetta + icona info, per intestazioni di controllo.
export function labelWithInfo(label, text, tag = 'span') {
  const row = el(tag, 'label-with-info');
  row.append(el('span', null, label), infoTooltip(label, text));
  return row;
}
