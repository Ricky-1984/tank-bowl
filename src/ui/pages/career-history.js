// Pagina Cronologia carriera: linea del tempo della tua gestione
// (titoli, stagioni, draft, scambi, rinnovi, record), con filtri
// a chip e riepilogo in alto. Desktop: due colonne di card.
import { el } from '../components/team-badge.js';
import { CAREER_EVENT_KINDS, buildCareerTimeline, careerSummary } from '../../engine/career-history.js';

const FILTER_KINDS = {
  tutti: null,
  titolo: ['titolo', 'stagione'],
  draft: ['draft'],
  scambio: ['scambio', 'rinnovo'],
  record: ['record'],
};

export function renderCareerHistory(root, ctx) {
  const state = ctx.state;
  const timeline = buildCareerTimeline(state);
  const summary = careerSummary(state, timeline);
  root.append(el('h2', null, 'Cronologia carriera'));
  root.append(el('p', 'muted',
    'La linea del tempo della tua gestione: titoli, stagioni, scelte draft, scambi, rinnovi e record.'));

  const cards = el('div', 'management-grid career-summary');
  for (const [label, value] of [
    ['Titoli', summary.titles],
    ['Stagioni', summary.seasons],
    ['Miglior record', summary.bestRecord ? `${summary.bestRecord.wins}-${summary.bestRecord.losses}-${summary.bestRecord.ties ?? 0}` : '—'],
    ['Eventi', summary.events],
  ]) {
    const card = el('section', 'card career-summary-card');
    card.append(el('span', 'muted', label), el('strong', null, String(value)));
    cards.append(card);
  }
  root.append(cards);

  let filter = 'tutti';
  const chips = el('div', 'chip-group career-filters');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Filtra la cronologia');
  const list = el('ol', 'career-timeline');
  list.setAttribute('aria-label', 'Eventi della carriera');

  function renderList() {
    const kinds = FILTER_KINDS[filter];
    const visible = kinds ? timeline.filter((event) => kinds.includes(event.kind)) : timeline;
    list.replaceChildren();
    if (!visible.length) {
      list.append(el('li', 'card', 'Nessun evento in questa categoria, per ora: la cronologia si riempie giocando.'));
      return;
    }
    let lastSeason = null;
    for (const event of visible) {
      if (event.season !== lastSeason) {
        lastSeason = event.season;
        const heading = el('li', 'career-season-heading');
        heading.append(el('h3', null, `Stagione ${event.season}`));
        list.append(heading);
      }
      const item = el('li', `card career-event career-event-${event.kind}`);
      const title = event.href ? el('a', null, event.title) : el('strong', null, event.title);
      if (event.href) title.href = event.href;
      const head = el('p', 'career-event-head');
      head.append(el('span', 'career-event-icon', event.icon), title);
      item.append(head);
      if (event.body) item.append(el('p', 'muted', event.body));
      list.append(item);
    }
  }
  for (const { id, label } of CAREER_EVENT_KINDS) {
    const chip = el('button', 'chip', label);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(id === filter));
    chip.addEventListener('click', () => {
      filter = id;
      for (const other of chips.children) other.setAttribute('aria-pressed', String(other === chip));
      renderList();
    });
    chips.append(chip);
  }
  root.append(chips, list);
  renderList();
}
