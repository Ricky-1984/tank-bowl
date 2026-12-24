// Indice mobile per pagine lunghe (Statistiche, Albo): chip con i
// titoli delle card, tocco = salto alla card. Su desktop è nascosto
// da mobile.css, quindi non cambia il layout desktop.
import { el } from './team-badge.js';

export function addMobileIndex(root, selector) {
  const targets = [...root.querySelectorAll(selector)]
    .filter((node) => node.textContent.trim());
  if (targets.length < 3) return;
  const nav = el('nav', 'mobile-index');
  nav.setAttribute('aria-label', 'Vai a una sezione');
  for (const target of targets) {
    const chip = el('button', 'chip mobile-index-chip', target.textContent.trim());
    chip.type = 'button';
    chip.addEventListener('click', () => {
      const card = target.closest('.card, section') ?? target;
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    nav.append(chip);
  }
  const heading = root.querySelector('h2');
  if (heading?.nextSibling) root.insertBefore(nav, heading.nextSibling);
  else root.prepend(nav);
}
