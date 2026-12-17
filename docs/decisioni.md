# Decisioni (Riccardo)
- 2026-12-16: manageriale testuale stile Hattrick, lega 10 squadre, rosa 53 (60 in preseason 2 settimane, poi tagli).
- Nome, colori e logo scelti all'avvio carriera; avanzamento manuale stile Football Manager; menu multipagina.
- Draft 5 round, scambi con scelte future, protezione top-3 sulle prime scelte future; free agency: una sola finestra dopo il draft.
- Cronaca: la partita parte sempre a x1, durante si puo variare x1/x2/x3, niente risultato finale diretto/istantaneo. Animazioni punti (TD, FG, safety, pick-six, fumble return, extra point, two-point), disattivabili.
- Tema selezionabile automatico/chiaro/scuro; header col titolo di colore diverso e distintivo.
- Budget libero, niente salary cap rigido. Stadio visuale a tribune (anche solo 2 tribune altissime).
- Subito: staff, morale, infortuni, personalita, notizie lega. Fuori: giovanili (perderebbe senso il draft), meteo, rivalita, Hall of Fame, conferenze stampa.
- Codice con alberatura pulita e consultabile; accessibile; mobile e desktop.
- 2026-12-17: nome gioco e repository **tank-bowl** (privato). Sviluppo su branch, pubblicazione rimandata finche non e testato piu volte.
- Rosa: filtro per ruoli, pagina personale per ogni giocatore con icona volto col casco personalizzata (pelle, capelli, barba, numero, colori squadra); pool nomi/cognomi molto ampliato e cognomi unici nella rosa.
- Desktop: header a tutta larghezza sopra; menu sidebar sinistra sotto l'header, a scomparsa con hamburger in header, stato ricordato; mobile invariato con barra inferiore e Altro.
- Pagina singolo giocatore: dati in una sola card con descrizione a sinistra e valore a destra; sotto, statistiche stagionali del giocatore consultabili senza andare nella pagina generale Statistiche, alimentate a fine partita dalle prestazioni individuali registrate dal motore.

- Fine partita: scheda riassuntiva con statistiche squadre e prestazioni giocatori per reparto (passaggio, corsa, ricezione, difesa, calci), coerenti con la cronaca; attribuzione individuale con RNG separato per non alterare punteggi e bilanciamento.
- 2026-12-17: fase 2 stagione su branch `frizz/fase-2-stagione`: calendario 18 giornate andata/ritorno, classifica (vittorie, scontri diretti, differenza punti, punti segnati), playoff a 6 con bye prime due e reseeding semifinali, Continua manuale che non salta la partita utente, inbox con messaggi da leggere, box score salvati per ogni partita, statistiche stagionali accumulate, nuova stagione base con archivio/età/statistiche carriera.
- Dalla pagina Lega si possono aprire le rose di tutte le squadre (`#/squadra/<id>`), con stesso filtro per ruolo, colonne ordinabili e schede giocatore/statistiche della propria rosa; dalla scheda di un avversario si torna alla sua rosa.
- Pool generazione giocatori almeno doppio: 582 nomi e 1.121 cognomi unici (prima 229 e 429); vale per nuove carriere/giocatori generati, le rose salvate restano invariate.
- Albo d'oro in pagina dedicata: campione, finale, titoli per squadra e migliori giocatori per categoria di ogni stagione, archiviati a fine stagione. Statistiche playoff incluse in totale stagione e carriera, con distinzione Totale/Stagione regolare/Playoff in Statistiche, scheda giocatore e Albo d'oro; split dei salvataggi precedenti ricostruito dai box score senza doppi conteggi.

- 2026-12-17: fase 3 gestione base su branch `frizz/fase-3-gestione`, da fase 2. Riccardo ha chiesto di ricordare problema scrolling e facilità d'uso: pagine Tattiche/Allenamento con azioni in alto, sintesi compatta, tab (Formazione/Piano gara/Avversaria; Settimana/Staff/Squadra), card affiancate desktop, liste lunghe e candidati staff in modale. Formazione per ruolo con subentro automatico se titolare infortunato; tattiche influenzano partita; allenamento settimanale applicato completando il turno; staff 1-5 con un cambio a settimana (costi in fase finanze); morale con cause in chiaro; personalita con effetti; condizione e infortuni con settimane di assenza. A cronaca iniziata/in pausa gestione bloccata per non cambiare la partita a meta.
