import { el } from '../components/team-badge.js';

const CATEGORIES = [
  ['Yard passate', 'passYards'],
  ['Touchdown passati', 'passTouchdowns'],
  ['Yard corse', 'rushYards'],
  ['Touchdown su corsa', 'rushTouchdowns'],
  ['Ricezioni', 'receptions'],
  ['Yard ricevute', 'receivingYards'],
  ['Placcaggi', 'tackles'],
  ['Sack', 'sacks'],
  ['Intercetti', 'interceptions'],
  ['Field goal', 'fieldGoalsMade'],
];

export function seasonLeaders(state, field, limit = 5) {
  return state.teams.flatMap((team) => team.roster.map((player) => ({
    player,
    team,
    value: player.seasonStats?.[field] ?? 0,
  }))).filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value || a.player.name.localeCompare(b.player.name))
    .slice(0, limit);
}

function leaderList(rows) {
  const list = el('ol', 'leader-list');
  for (const row of rows) {
    const item = el('li');
    const link = el('a', null, row.player.name);
    link.href = `#/giocatore/${row.player.id}`;
    item.append(link, el('span', 'muted', ` · ${row.team.name} · `), el('strong', null, String(row.value)));
    list.append(item);
  }
  return list;
}

// Modale dettaglio: lista completa della categoria. <dialog> nativo con
// showModal dà focus trap ed Esc; in più riportiamo il focus al pulsante
// che l'ha aperta e chiudiamo col clic sullo sfondo.
function createDetailDialog() {
  const dialog = el('dialog', 'leader-dialog');
  dialog.setAttribute('aria-labelledby', 'leader-dialog-title');
  const title = el('h3', null, '');
  title.id = 'leader-dialog-title';
  const close = el('button', 'button leader-dialog-close', 'Chiudi');
  close.type = 'button';
  const header = el('div', 'leader-dialog-header');
  header.append(title, close);
  const body = el('div', 'leader-dialog-body');
  dialog.append(header, body);

  let opener = null;
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => opener?.focus());
  // Focus trap esplicito (oltre a quello nativo di showModal): Tab resta
  // dentro la modale, Esc la chiude.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('a[href], button:not([disabled])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  return {
    element: dialog,
    open(label, rows, button) {
      opener = button;
      title.textContent = `${label} — classifica completa`;
      body.replaceChildren(rows.length
        ? leaderList(rows)
        : el('p', 'muted', 'Nessuna statistica registrata.'));
      dialog.showModal();
      close.focus();
    },
  };
}

export function renderStatistics(root, ctx) {
  root.append(el('h2', null, `Statistiche stagione ${ctx.state.season}`));
  root.append(el('p', 'muted', 'Leader della lega dalle partite ufficiali giocate finora. Ogni nome apre la scheda personale, Dettaglio mostra la classifica completa.'));
  const detail = createDetailDialog();
  const grid = el('div', 'leader-grid');
  for (const [label, field] of CATEGORIES) {
    const card = el('section', 'card leader-card');
    card.append(el('h3', null, label));
    const leaders = seasonLeaders(ctx.state, field);
    if (!leaders.length) {
      card.append(el('p', 'muted', 'Nessuna statistica registrata.'));
    } else {
      card.append(leaderList(leaders));
    }
    const button = el('button', 'button leader-detail-button', 'Dettaglio');
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', `Dettaglio ${label}: classifica completa`);
    button.disabled = !leaders.length;
    button.addEventListener('click', () => {
      detail.open(label, seasonLeaders(ctx.state, field, Number.POSITIVE_INFINITY), button);
    });
    card.append(button);
    grid.append(card);
  }
  root.append(grid, detail.element);
}
