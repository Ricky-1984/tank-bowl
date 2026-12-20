// Esegui: node tests/inbox-page-test.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { groupInboxMessages, inboxMessageBody } from '../src/ui/pages/inbox.js';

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

// Niente più modale inbox in Home e niente segna-tutti/segna-letto.
for (const source of [home, inbox]) {
  assert.doesNotMatch(source, /Segna tutti|Segna come letto|inbox-dialog|inbox-read-all/);
}
assert.doesNotMatch(css, /inbox-dialog|inbox-read-all/);

// I messaggi mercato portano la data, come quelli stagione.
assert.match(market, /date: state\.calendar\?\.date \?\? null/);
assert.match(sw, /tank-bowl-v59/);
// I nuovi Rapporti disponibilità nascono già un giocatore per riga.
assert.match(season, /Rapporto disponibilità',[\s\S]*?join\('\\n'\)/);
assert.match(sw, /src\/ui\/pages\/inbox\.js/);

console.log('inbox-page-test: PASS');
