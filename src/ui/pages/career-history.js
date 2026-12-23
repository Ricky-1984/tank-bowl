// Pagina Cronologia carriera: riepilogo compatto, filtri con
// conteggi e tabella unica degli eventi (tipo, evento, dettaglio)
// con bande per stagione, come le tabelle di Albo d'oro/Statistiche.
import { el } from '../components/team-badge.js';
import { CAREER_EVENT_KINDS, buildCareerTimeline, careerSummary } from '../../engine/career-history.js';

const FILTER_KINDS = Object.fromEntries(
  CAREER_EVENT_KINDS.map(({ id, kinds }) => [id, kinds]));

const KIND_LABELS = {
  titolo: 'Titolo',
  stagione: 'Stagione',
  finale: 'Finale',
  division: 'Division',
  draft: 'Draft',
  scambio: 'Scambio',
  rinnovo: 'Rinnovo',
  firma: 'Firma',
  taglio: 'Taglio',
  ritiro: 'Ritiro',
  staff: 'Staff',
  stadio: 'Stadio',
  'numero-ritirato': 'Numero ritirato',
  record: 'Record',
};

const RENDER_BLOCK = 120;

export function renderCareerHistory(root, ctx) {
  const state = ctx.state;
  const timeline = buildCareerTimeline(state);
  const summary = careerSummary(state, timeline);
  root.append(el('h2', null, 'Cronologia carriera'));

  // Striscia riepilogo: quattro numeri in una card sola.
  const strip = el('section', 'card career-summary');
  strip.setAttribute('aria-label', 'Riepilogo carriera');
  for (const [icon, label, value] of [
    ['🏆', 'Titoli', summary.titles],
    ['📅', 'Stagioni', summary.seasons],
    ['⭐', 'Miglior record', summary.bestRecord
      ? `${summary.bestRecord.wins}-${summary.bestRecord.losses}-${summary.bestRecord.ties ?? 0}` : '—'],
    ['🕘', 'Eventi', summary.events],
  ]) {
    const stat = el('div', 'career-summary-stat');
    stat.append(
      el('span', 'career-summary-icon', icon),
      el('strong', null, String(value)),
      el('span', 'muted', label),
    );
    strip.append(stat);
  }
  root.append(strip);

  let filter = 'tutti';
  let shown = RENDER_BLOCK;
  const chips = el('div', 'chip-group career-filters');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Filtra la cronologia');
  const wrap = el('div', 'table-wrap career-table-wrap');
  const table = el('table', 'data-table career-table');
  table.append(el('caption', 'visually-hidden', 'Eventi della carriera'));
  const head = el('thead');
  const headRow = el('tr');
  for (const [label, className] of [['Tipo', null], ['Evento', null], ['Dettaglio', 'career-detail-col']]) {
    const th = el('th', className, label);
    th.scope = 'col';
    headRow.append(th);
  }
  head.append(headRow);
  const body = el('tbody');
  table.append(head, body);
  wrap.append(table);

  const moreWrap = el('div', 'career-more-wrap');
  const moreButton = el('button', 'button secondary career-more', 'Mostra altri eventi');
  moreButton.type = 'button';
  moreButton.addEventListener('click', () => { shown += RENDER_BLOCK; renderList(); });
  moreWrap.append(moreButton);

  function renderList() {
    const kinds = FILTER_KINDS[filter];
    const filtered = kinds ? timeline.filter((event) => kinds.includes(event.kind)) : timeline;
    // Rendering a blocchi: conteggi chip sempre sul totale filtrato.
    const visible = filtered.slice(0, shown);
    moreButton.hidden = filtered.length <= shown;
    moreButton.textContent = `Mostra altri eventi (${filtered.length - visible.length} restanti)`;
    body.replaceChildren();
    if (!visible.length) {
      const row = el('tr');
      const cell = el('td', 'muted', 'Nessun evento in questa categoria, per ora: la cronologia si riempie giocando.');
      cell.colSpan = 3;
      row.append(cell);
      body.append(row);
      return;
    }
    let lastSeason = null;
    for (const event of visible) {
      if (event.season !== lastSeason) {
        lastSeason = event.season;
        const seasonEvents = filtered.filter((item) => item.season === event.season);
        const hasTitle = seasonEvents.some((item) => item.kind === 'titolo');
        const band = el('tr', 'career-season-band');
        const cell = el('th');
        cell.scope = 'colgroup';
        cell.colSpan = 3;
        cell.append(el('span', 'career-season-name', `Stagione ${event.season}`));
        if (hasTitle) cell.append(el('span', 'career-season-title', '🏆 Campione'));
        cell.append(el('span', 'career-season-count',
          seasonEvents.length === 1 ? '1 evento' : `${seasonEvents.length} eventi`));
        band.append(cell);
        body.append(band);
      }
      const row = el('tr', `career-event career-event-${event.kind}`);
      row.dataset.kind = event.kind;
      const kindCell = el('td', 'career-kind-cell');
      const kindChip = el('span', `career-kind career-kind-${event.kind}`);
      kindChip.append(
        el('span', 'career-kind-icon', event.icon),
        el('span', 'career-kind-label', KIND_LABELS[event.kind] ?? event.kind),
      );
      kindCell.append(kindChip);
      const titleCell = el('th', 'career-event-title');
      titleCell.scope = 'row';
      const title = event.href ? el('a', null, event.title) : el('span', null, event.title);
      if (event.href) title.href = event.href;
      titleCell.append(title);
      // Su mobile la colonna Dettaglio sparisce: il dettaglio
      // resta leggibile sotto il titolo.
      if (event.body) titleCell.append(el('span', 'career-event-detail-inline muted', event.body));
      row.append(kindCell, titleCell, el('td', 'career-detail-col muted', event.body || '—'));
      body.append(row);
    }
  }

  for (const { id, label } of CAREER_EVENT_KINDS) {
    const kinds = FILTER_KINDS[id];
    const count = kinds ? timeline.filter((event) => kinds.includes(event.kind)).length : timeline.length;
    const chip = el('button', 'chip', `${label} (${count})`);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(id === filter));
    chip.addEventListener('click', () => {
      filter = id;
      shown = RENDER_BLOCK;
      for (const other of chips.children) other.setAttribute('aria-pressed', String(other === chip));
      renderList();
    });
    chips.append(chip);
  }
  root.append(chips, wrap, moreWrap);
  renderList();
}
