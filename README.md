# Tank Bowl

Manageriale testuale di football americano stile Hattrick: lega finta da 10 squadre, rosa da 53, draft da 5 round, cronaca play-by-play. Nessun nome o marchio NFL.

## Stato
Fase 4 su branch `frizz/fase-4-mercato-finanze` (da fase 3): stagione, gestione, mercato e finanze. A fine stagione Continua apre l'offseason interattiva: draft 5 round con scouting imperfetto, free agency unica fino a 60, tagli preseason a 53 con practice squad. Scambi con giocatori e scelte future (protezione top-3 sulle 1ª, registro scelte), offerte CPU in arrivo. Finanze a budget libero: cassa, biglietti a prezzo scelto, merch, sponsor con bonus, diritti TV, premi, servizi stadio; uscite stipendi giocatori/staff, manutenzione e interessi sul rosso. Stadio visuale in fase 5. Pubblicazione rimandata: prima test locali.

## Come testare in locale
Serve un server statico (i moduli JavaScript non girano da file://).

Metodo usato da Riccardo su Mac, con Node:

```bash
cd tank-bowl
npx serve .
# apri l'indirizzo mostrato nel terminale (di solito http://localhost:3000)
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
node tests/management-test.js
node tests/market-test.js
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
