# Tank Bowl

Manageriale testuale di football americano stile Hattrick: lega finta da 32 squadre in 2 Conference e 8 Division, rosa da 53, draft da 7 round, cronaca play-by-play. Nessun nome o marchio NFL.

## Stato
Su `main`: lega a 32 squadre stile NFL, vecchi salvataggi non compatibili. Stadio editor visuale dall'alto (4 lati + 4 angoli, nessuna/scoperta/coperta/doppio anello, servizi bar/ristorante/negozio per settore, preset anche due tribune altissime, catino chiuso con tetto), strutture livelli 0-5 (comfort, parcheggi, maxi schermo, centro allenamento, centro medico), cantieri con costo/durata/rata settimanale e capienza ridotta durante i lavori, nome personalizzato o naming sponsor. Effetti reali: capienza e domanda biglietti, incassi servizi/merch, manutenzione, atmosfera e vantaggio campo. Rifinitura: notizie lega in Home da dati veri, Statistiche Giocatori/Squadre/Record carriera, Si gioca online nel browser oppure da app installabile (PWA): dopo la prima installazione funziona anche offline, stadio 3D incluso. Pubblicato su GitHub Pages: https://ricky-1984.github.io/tank-bowl/

## Come testare in locale
Serve un server statico (i moduli JavaScript non girano da file://).

Metodo usato da Riccardo su Mac, con Node:

```bash
cd tank-bowl
npx serve .
# apri l'indirizzo mostrato nel terminale (di solito http://localhost:3000):
# si apre la pagina iniziale, da lì Gioca online
```

Alternativa con Python:

```bash
cd tank-bowl
python3 -m http.server 8000
# apri http://localhost:8000
```

Test automatici del motore (600 partite simulate, punteggi plausibili):

```bash
node tests/match-engine-test.js
node tests/save-load-test.js
node tests/ui-preferences-test.js
node tests/roster-player-test.js
node tests/season-test.js
node tests/league-32-test.js
node tests/management-test.js
node tests/market-test.js
node tests/stadium-test.js
node tests/news-pwa-test.js
```

## Mappa cartelle
- `src/engine/` regole e simulazione, nessuna grafica
- `src/data/` nomi, squadre CPU, loghi, personalità
- `src/state/` stato carriera e salvataggi
- `src/ui/pages/` una pagina del menu = un file
- `src/ui/components/` pezzi riusabili
- `src/utils/` aiutanti generici (random con seed)
- `assets/css/` fogli di stile
- `tests/` test automatici
- `docs/` proposta, regole, decisioni

Convenzioni: un modulo = una responsabilità, nomi file in inglese tecnico, testi e commenti in italiano, niente build e niente framework.
