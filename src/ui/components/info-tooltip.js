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

// Icona potenziale per le tabelle Rosa/Contratti: il valore è una
// forchetta di due numeri (min–max secondo lo scout), quindi in
// colonna sta solo l'icona 📈 e la forchetta si legge nel tooltip
// (hover, focus o tocco). Il riquadro è posizionato fixed e
// clampato nel viewport: dentro tabelle con scroll interno un
// tooltip assoluto verrebbe tagliato dal contenitore.
export function potentialTooltip(player, estimate, scoutLevel) {
  const range = estimate.exact ? String(estimate.max) : `${estimate.min}–${estimate.max}`;
  const text = estimate.exact
    ? `Potenziale stimato: ${range}\n(esatto, scout livello ${scoutLevel}/5)`
    : `Potenziale stimato: ${range}\n(scout livello ${scoutLevel}/5)`;
  const wrap = infoTooltip(`Potenziale stimato di ${player.name}: ${range}`, text);
  wrap.classList.add('potential-tooltip');
  wrap.dataset.potential = range;
  const button = wrap.querySelector('.info-tooltip-button');
  const tip = wrap.querySelector('.info-tooltip-text');
  button.textContent = '📈';
  button.setAttribute('aria-label', `Potenziale stimato di ${player.name}: ${range}`);
  const position = () => {
    const rect = button.getBoundingClientRect();
    const margin = 12;
    const half = Math.min(tip.offsetWidth / 2, window.innerWidth / 2 - margin);
    const center = Math.min(
      Math.max(rect.left + rect.width / 2, margin + half),
      window.innerWidth - margin - half);
    tip.style.left = `${center}px`;
    if (rect.top > 96) {
      tip.style.top = `${rect.top - 8}px`;
      tip.style.transform = 'translateX(-50%) translateY(-100%)';
    } else {
      tip.style.top = `${rect.bottom + 8}px`;
      tip.style.transform = 'translateX(-50%) translateY(0)';
    }
  };
  button.addEventListener('mouseenter', position);
  button.addEventListener('focus', position);
  button.addEventListener('click', position);
  return wrap;
}

// Riga etichetta + icona info, per intestazioni di controllo.
export function labelWithInfo(label, text, tag = 'span') {
  const row = el(tag, 'label-with-info');
  row.append(el('span', null, label), infoTooltip(label, text));
  return row;
}
