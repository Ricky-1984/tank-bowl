// Esegui: node tests/inbox-page-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { groupInboxMessages, inboxMessageBody, isLongInboxMessage, unreadInArrivalOrder } from '../src/ui/pages/inbox.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [app, home, inbox, css, styleCss, market, search, sw, season] = await Promise.all([
  read('../src/ui/app.js'), read('../src/ui/pages/home.js'),
  read('../src/ui/pages/inbox.js'), read('../assets/css/season.css'),
  read('../assets/css/style.css'), read('../src/engine/market.js'),
  read('../src/engine/global-search.js'), read('../service-worker.js'),
  read('../src/engine/season.js'),
]);

// Raggruppamento per data: più recenti prima, ordine inbox conservato
// dentro lo stesso giorno, messaggi vecchi senza data in fondo.
const groups = groupInboxMessages([
  { id: 'a', date: '2026-09-08', title: 'A' },
  { id: 'vecchio', title: 'Vecchio' },
  { id: 'b', date: '2026-09-09', title: 'B' },
  { id: 'c', date: '2026-09-08', title: 'C' },
]);
assert.deepEqual(groups.map((group) => group.date), ['2026-09-09', '2026-09-08', null]);
assert.deepEqual(groups[1].messages.map((message) => message.id), ['a', 'c']);
assert.match(groups[0].label, /9 settembre 2026/);
assert.equal(groups[2].label, 'Senza data');

// Messaggio altri risultati: una partita per riga, anche per i
// messaggi vecchi salvati con le partite unite da " · ".
assert.equal(
  inboxMessageBody({ kind: 'round', body: 'A 21–17 B · C 10–7 D (prima TV)' }),
  'A 21–17 B\nC 10–7 D (prima TV)');
assert.equal(
  inboxMessageBody({ kind: 'round', body: 'A 21–17 B\nC 10–7 D' }),
  'A 21–17 B\nC 10–7 D');
assert.equal(
  inboxMessageBody({ kind: 'result', body: 'Recap: vittoria · 300 yard' }),
  'Recap: vittoria · 300 yard', 'gli altri messaggi restano invariati');
// Anche il vecchio messaggio semifinali già salvato va una per riga.
assert.equal(
  inboxMessageBody({
    id: 'semifinali-2026', kind: 'playoffs', title: 'Semifinali pronte',
    body: 'Valle Lunga Coyotes – Tank Bowl FC · Rio Chiaro Flames – Monte Alto Eagles',
  }),
  'Valle Lunga Coyotes – Tank Bowl FC\nRio Chiaro Flames – Monte Alto Eagles');

// Vecchi messaggi con più infortunati/rientri: un giocatore per riga,
// senza riscrivere il salvataggio.
assert.equal(
  inboxMessageBody({
    id: 'infortuni-gara-1', kind: 'injuries',
    body: 'A B (WR): dito fratturato, fuori circa 12 giorni. La formazione userà la migliore riserva disponibile. C D (LB): costole incrinate, fuori circa 9 giorni. La formazione userà la migliore riserva disponibile.',
  }),
  'A B (WR): dito fratturato, fuori circa 12 giorni.\nC D (LB): costole incrinate, fuori circa 9 giorni. La formazione userà la migliore riserva disponibile.');
assert.equal(
  inboxMessageBody({
    id: 'gestione-2026-settimana-1', kind: 'management', title: 'Rapporto gestione · settimana 1',
    body: 'Morale medio 70 · infortunati: A B (WR, fuori 12 giorni), C D (LB, fuori 9 giorni) · piano staff: equilibrato',
  }),
  'Morale medio 70\nInfortunati:\nA B (WR, fuori 12 giorni)\nC D (LB, fuori 9 giorni)\nPiano staff: equilibrato');
// Vecchio Rapporto disponibilità: un giocatore per riga, senza
// spezzare il "· rientro ..." dentro la riga del singolo giocatore.
assert.equal(
  inboxMessageBody({
    id: 'disponibilita-2028-8-2028-10-21', kind: 'management', title: 'Rapporto disponibilità',
    body: 'Dallas Wells: fuori 27 giorni · rientro ven 17 nov · Drake Porcu: fuori 2 giorni · rientro lun 23 ott',
  }),
  'Dallas Wells: fuori 27 giorni · rientro ven 17 nov\nDrake Porcu: fuori 2 giorni · rientro lun 23 ott');
assert.equal(
  inboxMessageBody({
    id: 'disponibilita-2028-8-2028-10-21', kind: 'management', title: 'Rapporto disponibilità',
    body: 'Dallas Wells: fuori 27 giorni · rientro ven 17 nov\nDrake Porcu: fuori 2 giorni · rientro lun 23 ott',
  }),
  'Dallas Wells: fuori 27 giorni · rientro ven 17 nov\nDrake Porcu: fuori 2 giorni · rientro lun 23 ott',
  'i nuovi messaggi già a righe restano invariati');
assert.equal(
  inboxMessageBody({
    id: 'rientri-2026-09-09', kind: 'management',
    body: 'A B (WR) è di nuovo disponibile da oggi. C D (LB) è di nuovo disponibile da oggi.',
  }),
  'A B (WR) è di nuovo disponibile da oggi.\nC D (LB) è di nuovo disponibile da oggi.');

// Vecchio messaggio offseason: scaduti/ritiri tuoi uno per riga,
// note protezioni come paragrafo a sé; i nuovi restano invariati.
assert.equal(
  inboxMessageBody({
    id: 'offseason-2027', kind: 'market', title: 'Offseason 2027: si parte dal draft',
    body: 'Archiviata la 2026. Contratti scaduti tuoi: A B, C D (ora free agent). Ritiri tuoi: E F, G H. Valle Lunga Coyotes tiene la sua 1ª 2027 (protetta top-3); Rio Chiaro Flames riceve la 1ª 2028 senza protezione.',
  }),
  'Archiviata la 2026.\n\nContratti scaduti tuoi (ora free agent):\nA B\nC D\n\nRitiri tuoi:\nE F\nG H\n\nValle Lunga Coyotes tiene la sua 1ª 2027 (protetta top-3); Rio Chiaro Flames riceve la 1ª 2028 senza protezione.');
assert.equal(
  inboxMessageBody({
    id: 'offseason-2027', kind: 'market',
    body: 'Archiviata la 2026.\n\nContratti scaduti tuoi (ora free agent):\nA B\nC D\n\nRitiri tuoi:\nE F',
  }),
  'Archiviata la 2026.\n\nContratti scaduti tuoi (ora free agent):\nA B\nC D\n\nRitiri tuoi:\nE F',
  'i nuovi messaggi offseason già a righe restano invariati');
// Vecchio elenco scadenze offseason: una fase per riga.
assert.equal(
  inboxMessageBody({
    id: 'offseason-date-2026', kind: 'market', title: 'Offseason datata',
    body: 'Chiusura mar 3 feb · draft gio 5 feb–sab 7 feb · free agency lun 9 feb–ven 13 feb · tagli lun 16 feb–ven 20 feb. Alla scadenza ogni fase si chiude da sola.',
  }),
  'Chiusura mar 3 feb\nDraft gio 5 feb–sab 7 feb\nFree agency lun 9 feb–ven 13 feb\nTagli lun 16 feb–ven 20 feb\n\nAlla scadenza ogni fase si chiude da sola.');

// Menu: Inbox subito sotto Home, badge nuovi messaggi, rotta dedicata
// anche con id messaggio (ricerca globale).
assert.match(app, /\['home', 'Home'.*\n  \['inbox', 'Inbox', '✉️', renderInbox\]/);
assert.match(app, /class="nav-badge" hidden/);
assert.match(app, /data-page="inbox"/);
assert.match(app, /nuovi messaggi da leggere/);
assert.match(app, /id === 'inbox' && param/);
assert.doesNotMatch(app, /Home \(\$\{unread\}\)/);
assert.match(search, /#\/inbox\/\$\{encodeURIComponent\(item\.inboxId\)\}/);

// Pagina: soli titoli a sinistra, corpo a destra, apertura = letto.
assert.match(inbox, /inbox-layout/);
assert.match(inbox, /inbox-title-button/);
assert.match(inbox, /inbox-detail-body/);
assert.match(inbox, /message\.read = true/);
assert.match(inbox, /selected\.read = true/);
assert.match(css, /\.inbox-layout \{[^}]*grid-template-columns: minmax\(280px, 360px\) minmax\(0, 1fr\)/s);
assert.match(css, /\.inbox-title-list \{[^}]*gap: \.5rem/s);
assert.match(inbox, /Apri box score/);
assert.match(css, /\.inbox-detail-body \{[^}]*white-space: pre-line/s);
assert.match(styleCss, /\.nav-badge \{/);

// Niente più modale inbox in Home e niente segna-tutti sul desktop:
// sul telefono la barra fissa segna solo i nuovi mostrati.
for (const source of [home, inbox]) {
  assert.doesNotMatch(source, /Segna tutti|inbox-dialog|inbox-read-all/);
}
assert.doesNotMatch(css, /inbox-dialog|inbox-read-all/);

// I messaggi mercato portano la data, come quelli stagione.
assert.match(market, /date: state\.calendar\?\.date \?\? null/);
assert.match(sw, /tank-bowl-v138/);
// I nuovi Rapporti disponibilità nascono già un giocatore per riga.
assert.match(season, /Rapporto disponibilità',[\s\S]*?join\('\\n'\)/);
// Nuovi messaggi offseason/scadenze e news Home nascono a righe e
// la Home le rende con pre-line.
assert.match(market, /Contratti scaduti tuoi \(ora free agent\):\\n/);
assert.match(market, /Ritiri tuoi:\\n/);
assert.match(season, /Chiusura \$\{formatDateShort\(timeline\.closureDate\)\}\\nDraft /);
assert.match(home, /news-body/);
assert.match(css, /\.news-body \{[^}]*white-space: pre-line/s);
assert.match(sw, /src\/ui\/pages\/inbox\.js/);


// Telefono: nuovi già aperti in ordine di arrivo (inbox salvata dal
// più recente), barra fissa con Annulla, già letti sul posto, lunghi
// con Leggi tutto. Desktop invariato (controlli sopra).
assert.deepEqual(
  unreadInArrivalOrder([
    { id: 'nuovo-3', read: false }, { id: 'letto', read: true },
    { id: 'nuovo-2', read: false }, { id: 'nuovo-1', read: false },
  ]).map((message) => message.id),
  ['nuovo-1', 'nuovo-2', 'nuovo-3'], 'nuovi dal più vecchio al più nuovo');
assert.equal(isLongInboxMessage({ body: 'Breve.' }), false);
assert.equal(isLongInboxMessage({ body: Array(12).fill('Riga di rapporto.').join('\n') }), true);
assert.match(inbox, /renderMobileInbox/, 'flusso messaggi mobile dedicato');
assert.match(inbox, /max-width: 859px/, 'solo telefono, desktop invariato');
assert.match(inbox, /Segna \$\{unread\.length\} come/, 'barra Segna N come letti');
assert.match(inbox, /inbox-undo-read/, 'Annulla dopo Segna come letti');
assert.match(inbox, /Leggi tutto/, 'messaggi lunghi espandibili sul posto');
assert.match(inbox, /Già letti/, 'archivio già letti sotto i nuovi');
assert.doesNotMatch(inbox, /← Messaggi[\s\S]*renderMobileInbox/, 'niente indietro nel flusso mobile');

console.log('inbox-page-test: PASS');
