# tests
Test automatici con Node, senza dipendenze: `node tests/match-engine-test.js` simula 600 partite e verifica determinismo e punteggi plausibili; `node tests/save-load-test.js` verifica il salvataggio; `node tests/ui-preferences-test.js` verifica tema, header e velocità cronaca; `node tests/roster-player-test.js` verifica filtro ruoli, pagina giocatore, icone e pool nomi.

- `season-test.js`: 6 stagioni simulate a 32 squadre, calendario 272 partite/playoff a 14/box score/nuova stagione, slot utente casuale e fisso.
- `league-32-test.js`: formula avversari NFL, bye, rotazioni, tiebreaker division/wild card, seed playoff e ordine draft.
- `hall-of-fame-test.js`: Albo d'oro, archivio leader e split statistiche regular/playoff/totale, inclusa migrazione dai box score.

- `management-test.js`: fase 3, formazione/tattiche/staff/allenamento/morale/infortuni, migrazione salvataggi e UI in tab/modali.

- `market-test.js`: fase 4, draft/free agency/scambi/protezioni/tagli/finanze e massa 6 carriere x 2 stagioni.
- `layout-audit-test.js`: audit overflow desktop/mobile (griglie contenute, campi/pulsanti/modali nelle card, testi lunghi a capo, tabelle/tab/bracket con scroll interno) e inbox limitata a 160 messaggi.

- `stadium-test.js`: settori, validazione angoli, atmosfera, cantieri, naming.
- `news-pwa-test.js`: notizie da dati veri, manifest/service worker, statistiche squadre/carriera.
- `parity-test.js`: parità identità CPU, free agency a turno in ordine inverso, tagli con practice piena, quarto down ribilanciato.
- `roles-test.js`: separazione CB/S, migrazione salvataggi DB, formazione/draft/mercato/statistiche e specializzazione.
- `desktop-features-test.js`: tooltip info, ricerca globale header (Ctrl+K), cronologia carriera e ricostruzione eventi.
- `scouting-compare-test.js`: scouting storico avversarie (tendenze dai box score, snapshot archivio, trend, stagioni senza dati segnalate) e confronto giocatori affiancato (voci, vincitori, integrazione scambi/rinnovi).

- `calendar-test.js`: Bozza C, slot domenica/lunedì, avanzamento giornaliero/salto, piano staff, infortuni in giorni, offerte/deadline, playoff con riposo, offseason datata e migrazione.

- `training-focus-test.js`: argomenti allenamento per reparto, piano staff, modelli, migrazione vecchi focus, effetti rating bilanciati e UI colonne.
- `salary-cap-test.js`: salary cap obbligatorio 132,5, riequilibrio cap +1,25%/anno introiti +1,6%/anno TV base 62 (discesa 78→72→66→62 nei salvataggi esistenti, transizione senza salti retroattivi), prezzi nuovi -15% poi +1%/anno, estensioni max 6 anni totali e news, controlli firme/rinnovi/scambi/promozioni, rientro preseason, prezzi adattati, slot casuale invariato e massa breve.
- `save-load-test.js`: salvataggio lega a 32 (version 5), IndexedDB async con fallback localStorage, mirror settings tema, vecchi salvataggi scartati.
- `new-career-dialog-test.js`: maschera senza scelta cap/conference/Division, posizione casuale dal seed (distribuzione su 320 seed), cap obbligatorio.
- `inbox-page-test.js`: menu Inbox sotto Home con badge, titoli raggruppati per data, corpo a destra, apertura con lettura automatica e niente segna-tutti.
- `trade-logic-test.js`: valori scambio giocatori/scelte, giocatore per sole scelte con taglio corrispondente, protezione top-3 bilaterale, spendacciona e massa offerte CPU su tutta la rosa senza regali.
- `message-dialog-test.js`: niente alert/confirm/prompt nativi in gioco e landing; conferme in modale Tank Bowl condivisa con precache PWA.
- `finance-report-test.js`: rapporto finanziario settimanale con voce stadio separata (introiti partita, costi organizzazione, netto), niente doppio conteggio e recupero vecchi salvataggi dal ledger.
- `neutral-final-test.js`: finale Tank Bowl in campo neutro, vantaggio casa zero, pool incassi e costi organizzazione divisi a metà, quota utente in messaggio/rapporto anche da nominale trasferta.
- `draft-cut-choice-test.js`: draft a rosa piena (60) con più scelte che posti: l'utente sceglie chi tagliare in modale (niente taglio automatico/silenzioso), candidati mai sotto il minimo titolare salvo prospetto stesso ruolo, CPU con taglio automatico dell'esubero più debole.
- `mascot-test.js`: mascotte 32 squadre (archetipi automatici, vecchi salvataggi, scelte manuali sanitizzate), SVG 8 archetipi/pose/accessori, superfici editor/preparazione/banner/campioni/Panoramica e mascotte 3D animata nello stadio.
- `returners-test.js`: returner KR/PR automatici RB+WR non titolari per utente/CPU, manuale/infortunio, effetto campo, conseguenze condizione, statistiche coerenti e UI Speciali/box score.
- `data-integrity-test.js`: niente giocatori clonati (deduplica rosa/practice/pool), statistiche practice azzerate e riparate dai box score, guardrail finanziari CPU anti-spirale dead money.
- `practice-stelle-planner-sponsor-test.js`: stelle 85+ firmabili in practice da libere ma libere a fine stagione se non promosse (taglio in practice vietato, riparazione vecchi salvataggi, promozione merito), planner stadio CPU strutture prima degli anelli sotto il 65% di riempimento, durate sponsor 2-4 e naming 3-5 sfasate.
