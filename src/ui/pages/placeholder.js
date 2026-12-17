import { el } from '../components/team-badge.js';

// Pagine del menu previste dalla proposta, in arrivo nelle prossime fasi.
export function placeholderPage(title, description) {
  return (root) => {
    root.append(el('h2', null, title));
    const card = el('section', 'card');
    card.append(el('p', null, description));
    card.append(el('p', 'muted', 'Pagina prevista nella fase gestione: stagione e partita sono già attive.'));
    root.append(card);
  };
}
