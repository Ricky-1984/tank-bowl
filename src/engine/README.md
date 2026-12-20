# engine
Regole e simulazione: motore partita, generazione squadre/rose. Qui non entra grafica ne HTML: la UI legge gli eventi e decide come mostrarli.

- `calendar.js`: date, slot domenica/lunedì prima TV, playoff sabato/domenica con riposo finale, deadline e timeline offseason.
- `season.js`: calendario datato, avanzamento giornaliero/salto eventi, chiusura martedì, classifica/tiebreaker, playoff, offseason datata, nuova stagione.
- `hall-of-fame.js`: campioni, snapshot leader per categoria/scope e conteggio titoli.

- `management.js`: formazione, tattiche, piano allenamenti giornaliero per reparto preparato dallo staff, staff, morale/personalità, condizione e infortuni in giorni.

- `market.js`: draft/scouting, free agency unica, scambi/scelte/protezioni, tagli e practice squad (firma free agent in practice anche in stagione, promozione/taglio, offerte CPU con indennizzo).
- `finances.js`: cassa, contratti/stipendi, biglietti/merch/sponsor/TV/premi, ledger e rapporti settimanali.

- `stadium.js`: settori/servizi/strutture, capienza, atmosfera, cantieri, naming, aspetto estetico senza effetti.
- `stadium-visual.js`: modello visivo puro dai dati reali per la vista 3D (settori, strutture, cantiere/bozza, descrizione accessibile).
- `news.js`: notizie lega da dati veri.
- `global-search.js`: ricerca giocatore/squadra/notizia dai dati veri dello stato.
- `career-history.js`: eventi carriera registrati e linea del tempo ricostruita da archivio/inbox/draftInfo/record.
- `scouting.js`: tendenze avversarie dai box score, snapshot in archivio stagione, storico con trend.
- `player-compare.js`: confronto due giocatori (rose/practice/free agent) per titolari, scambi e rinnovi.
