// Inbox dedicata desktop: elenco dei soli titoli a sinistra,
// raggruppati per data; corpo del messaggio selezionato a destra.
// Aprire un messaggio lo segna automaticamente come letto.
import { el } from '../components/team-badge.js';
import { formatDate } from '../../engine/calendar.js';

let selectedMessageId = null;
let mobileDetailOpen = false;

// Corpo da mostrare: i messaggi vecchi con più partite (altri
// risultati e semifinali) le univano con " · " su una sola riga; li
// ripresentiamo una partita per riga senza riscrivere il salvataggio.
// Stesso trattamento per i vecchi elenchi di infortunati/rientri:
// più giocatori nello stesso messaggio vanno uno per riga.
// I nuovi nascono già con i \n.
export function inboxMessageBody(message) {
  const body = String(message?.body ?? '');
  const id = String(message?.id ?? '');
  const matchList = message?.kind === 'round'
    || id.startsWith('semifinali-')
    || message?.title === 'Semifinali pronte';
  if (matchList) return body.split(' · ').join('\n');
  if (message?.kind === 'injuries' && id.startsWith('infortuni-')) {
    // Vecchio formato partita: "Nome (Ruolo): ..., fuori circa N
    // giorni. La formazione userà... Nome (Ruolo): ..." ripetuto.
    return body.replace(
      /\. La formazione userà la migliore riserva disponibile\. (?=.+ \([A-Z]{1,3}\):)/g,
      '.\n');
  }
  if (id.startsWith('disponibilita-') || message?.title === 'Rapporto disponibilità') {
    // Vecchio rapporto disponibilità: giocatori uniti da " · ", ma
    // lo stesso separatore precede "rientro ..." dentro la riga del
    // singolo giocatore: spezza solo prima di "Nome: fuori ...".
    return body.replace(/ · (?=[^·:\n]+: fuori \d+ giorn)/g, '\n');
  }
  if (message?.kind === 'management'
    && (id.startsWith('gestione-') || String(message?.title ?? '').startsWith('Rapporto gestione'))) {
    // Vecchio rapporto settimanale: infortunati separati da virgola
    // sulla stessa riga del morale e del piano staff.
    return body
      .replace(/ · infortunati: /, '\nInfortunati:\n')
      .replace(/ · nessun infortunato · piano staff: /, '\nNessun infortunato.\nPiano staff: ')
      .replace(/ · piano staff: /, '\nPiano staff: ')
      .replace(/\), (?=[^,()]+ \([A-Z]{1,3},)/g, ')\n');
  }
  if (id.startsWith('offseason-date-') || message?.title === 'Offseason datata') {
    // Vecchio elenco scadenze offseason unito da " · ": una fase
    // per riga (i nuovi nascono già con i \n).
    return body
      .replace(/ · (draft|free agency|tagli) /g, (match, phase) =>
        `\n${phase[0].toUpperCase()}${phase.slice(1)} `)
      .replace(/\. Alla scadenza/, '\n\nAlla scadenza');
  }
  if (id.startsWith('offseason-') || /^Offseason \d+: si parte dal draft$/.test(String(message?.title ?? ''))) {
    // Vecchio messaggio offseason: scaduti e ritiri tuoi separati
    // da virgola sulla stessa riga. Un giocatore per riga, senza
    // riscrivere il salvataggio; i nuovi hanno già i \n e le
    // regex qui sotto non li toccano.
    return body
      .replace(/\. (Contratti scaduti tuoi:|Ritiri tuoi:)/g, '.\n\n$1')
      .replace(/\. ([^.;]+ tiene la sua 1ª \d{4})/g, '.\n\n$1')
      .replace(/Contratti scaduti tuoi: ([^.]+?) \(ora free agent\)\./g,
        (match, names) => `Contratti scaduti tuoi (ora free agent):\n${names.split(', ').join('\n')}`)
      .replace(/Ritiri tuoi: ([^.]+)\./g,
        (match, names) => `Ritiri tuoi:\n${names.split(', ').join('\n')}`);
  }
  if (body.includes('è di nuovo disponibile da oggi. ')) {
    // Eventuali rientri multipli salvati in un unico paragrafo.
    return body.replace(/è di nuovo disponibile da oggi\. (?=.+ \([A-Z]{1,3}\) è di nuovo disponibile)/g,
      'è di nuovo disponibile da oggi.\n');
  }
  return body;
}

function messageDate(message) {
  return typeof message.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(message.date)
    ? message.date
    : null;
}

export function groupInboxMessages(messages = []) {
  const groups = new Map();
  messages.forEach((message, index) => {
    const date = messageDate(message);
    const key = date ?? 'senza-data';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ message, index });
  });
  return [...groups.entries()]
    .sort(([a], [b]) => {
      if (a === 'senza-data') return 1;
      if (b === 'senza-data') return -1;
      return b.localeCompare(a);
    })
    .map(([date, items]) => ({
      date: date === 'senza-data' ? null : date,
      label: date === 'senza-data' ? 'Senza data' : formatDate(date, { year: true }),
      messages: items
        .sort((a, b) => a.index - b.index)
        .map(({ message }) => message),
    }));
}

export function renderInbox(root, ctx, requestedMessageId = null) {
  const state = ctx.state;
  const messages = Array.isArray(state.inbox) ? state.inbox : [];
  const unread = messages.filter((message) => !message.read).length;

  if (requestedMessageId && messages.some((message) => message.id === requestedMessageId)) {
    selectedMessageId = requestedMessageId;
    mobileDetailOpen = true;
  }
  let selected = messages.find((message) => message.id === selectedMessageId) ?? null;
  if (requestedMessageId && selected && !selected.read) {
    selected.read = true;
    ctx.save();
  }

  const heading = el('h2', null, 'Inbox');
  root.append(heading);
  root.append(el('p', 'muted inbox-summary',
    messages.length
      ? `${messages.length} messaggi${unread ? ` · ${unread} da leggere` : ' · tutti letti'}. Seleziona un titolo per aprirlo: verrà segnato automaticamente come letto.`
      : 'Nessun messaggio.'));

  const layout = el('div', `inbox-layout${mobileDetailOpen && selected ? ' inbox-open' : ''}`);
  const listCard = el('section', 'card inbox-list-card');
  listCard.setAttribute('aria-labelledby', 'inbox-list-title');
  const listTitle = el('h3', null, 'Messaggi');
  listTitle.id = 'inbox-list-title';
  listCard.append(listTitle);

  const detailCard = el('section', 'card inbox-detail-card');
  detailCard.setAttribute('aria-labelledby', 'inbox-detail-title');
  detailCard.setAttribute('aria-live', 'polite');

  const renderDetail = () => {
    detailCard.replaceChildren();
    if (!selected) {
      const title = el('h3', null, 'Seleziona un messaggio');
      title.id = 'inbox-detail-title';
      detailCard.append(
        title,
        el('p', 'muted', messages.length
          ? 'Scegli un titolo dall’elenco per leggere il messaggio qui.'
          : 'Quando arriveranno nuovi messaggi, li troverai in questo elenco.'),
      );
      return;
    }
    const back = el('button', 'button inbox-back', '← Messaggi');
    back.type = 'button';
    back.addEventListener('click', () => { mobileDetailOpen = false; ctx.refresh?.(); });
    detailCard.append(back);
    const date = messageDate(selected);
    if (date) detailCard.append(el('p', 'inbox-detail-date', formatDate(date, { year: true })));
    const title = el('h3', null, selected.title);
    title.id = 'inbox-detail-title';
    detailCard.append(title);
    for (const paragraph of inboxMessageBody(selected).split(/\n{2,}/)) {
      if (paragraph.trim()) detailCard.append(el('p', 'inbox-detail-body', paragraph.trim()));
    }
    if (selected.fixtureId) {
      const actions = el('div', 'action-row');
      const link = el('a', 'button', 'Apri box score');
      link.href = `#/partita/${encodeURIComponent(selected.fixtureId)}`;
      actions.append(link);
      detailCard.append(actions);
    }
  };

  if (!messages.length) {
    listCard.append(el('p', 'muted', 'Nessun messaggio.'));
  } else {
    const groups = groupInboxMessages(messages);
    for (const group of groups) {
      const groupSection = el('section', 'inbox-date-group');
      groupSection.append(el('h4', 'inbox-date-heading', group.label));
      const list = el('ul', 'inbox-title-list');
      for (const message of group.messages) {
        const item = el('li');
        const button = el('button', `inbox-title-button${message.read ? '' : ' unread'}${message.id === selected?.id ? ' selected' : ''}`);
        button.type = 'button';
        button.dataset.messageId = message.id;
        button.setAttribute('aria-pressed', String(message.id === selected?.id));
        button.setAttribute('aria-label', `${message.read ? 'Messaggio letto' : 'Messaggio non letto'}: ${message.title}`);
        if (!message.read) {
          const dot = el('span', 'inbox-unread-dot', '●');
          dot.setAttribute('aria-hidden', 'true');
          button.append(dot);
        }
        button.append(el('span', 'inbox-title-text', message.title));
        button.addEventListener('click', () => {
          selectedMessageId = message.id;
          selected = message;
          mobileDetailOpen = true;
          if (!message.read) {
            message.read = true;
            ctx.save();
          }
          // Ridisegno completo: aggiorna anche badge menu e conteggio.
          // preserveUi conserva scroll elenco e focus sul titolo scelto.
          ctx.refresh?.();
        });
        item.append(button);
        list.append(item);
      }
      groupSection.append(list);
      listCard.append(groupSection);
    }
  }

  listCard.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const buttons = [...listCard.querySelectorAll('.inbox-title-button')];
    const index = buttons.indexOf(document.activeElement);
    if (index < 0 || !buttons.length) return;
    event.preventDefault();
    const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
  });

  renderDetail();
  layout.append(listCard, detailCard);
  root.append(layout);
}
