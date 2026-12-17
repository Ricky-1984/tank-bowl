import { el } from '../components/team-badge.js';

// Pagine del menu previste dalla proposta, in arrivo nelle prossime fasi.
export function placeholderPage(title, description) {
  return (root) => {
    root.append(el('h2', null, title));
    const card = el('section', 'card');
    card.append(el('p', null, description));
    card.append(el('p', 'muted', 'Fase 1: struttura e motore partita. Questa pagina si riempie nella fase gestione.'));
    root.append(card);
  };
}
