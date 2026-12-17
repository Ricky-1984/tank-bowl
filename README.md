# Tank Bowl

Manageriale testuale di football americano stile Hattrick: lega finta da 10 squadre, rosa da 53, draft da 5 round, cronaca play-by-play. Nessun nome o marchio NFL.

## Stato
Fase 3 su branch `frizz/fase-3-gestione` (da fase 2): stagione completa più gestione base. In Tattiche scegli formazione per ruolo, identità offensiva/difensiva, tempo e quarto down, con scouting della prossima avversaria. In Allenamento imposti focus/intensità settimanale, gestisci staff (head coach, coordinatori, scout, medico), morale, personalità, condizione e infortuni. Le scelte influenzano rating effettivi, mix passaggio/corsa, turnover, crescita e recuperi. Mercato/finanze/stadio nelle prossime fasi. Pubblicazione rimandata: prima test locali.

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
