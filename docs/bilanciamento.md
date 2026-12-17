# Bilanciamento motore partita

Prima equilibratura (2026-12-17), 4.000 partite simulate con seed.

| Metrica | Prima | Dopo | Riferimento NFL circa |
|---|---:|---:|---:|
| Punti totali/partita | 46,3 | 42,9 | 43-46 |
| Vittorie casa | 53,4% | 52,9% | 53-55% |
| Margine medio | 15,6 | 12,5 | ~12 |
| Partite entro 8 punti | 34,0% | 42,4% | ~48% |
| Blowout 21+ | 29,9% | 18,9% | ~18% |
| Overtime | 5,0% | 6,1% | ~6% |
| Touchdown/partita | 5,61 | 5,28 | ~5,2 |
| Field goal/partita | 2,42 | 2,06 | ~1,9 |
| Intercetti/squadra | 0,85 | 0,91 | ~0,8 |
| Pick-six/partita | 0,15 | 0,16 | ~0,13 |
| Safety/partita | 0,02 | 0,02 | ~0,06 |
| Yard passate/squadra | 269 | 241 | ~220 |
| Yard corse/squadra | 118 | 108 | ~120 |
| Giocate/squadra | 66,7 | 62,4 | ~63 |

Interventi: ritmo giocate più lento, guadagni passati ridotti, intercetti/fumble leggermente più frequenti, field goal meno automatici, effetto differenza di forza tra reparti attenuato per ridurre i blowout, partenze dopo kickoff sulle 30.

Da rifinire quando tattiche e formazione influenzeranno la partita. Safety e punt restano un po' sotto i valori NFL: accettabile in questa fase, la safety deve restare rara e speciale.


## Fase 3 gestione (2026-12-17)

Verifica su 24 stagioni complete simulate con seed distinti (2.280 partite, gestione attiva per tutte le squadre):

| Metrica | Fase 3 | Riferimento/lettura |
|---|---:|---|
| Punti totali/partita | 44,5 | NFL circa 43-46 |
| Vittorie casa | 50,8% | un po' sotto il riferimento, da monitorare |
| Margine medio | 11,3 | circa 12 |
| Partite entro 8 punti | 47,0% | circa 48% |
| Blowout 21+ | 13,9% | sotto il 18%: partite piu equilibrate |
| Touchdown/partita | 5,57 | circa 5,2 |
| Field goal/partita | 1,95 | circa 1,9 |
| Yard passate/squadra | 248 | sopra le circa 220 NFL, coerente col gioco testuale |
| Yard corse/squadra | 96 | sotto le circa 120 NFL |
| Giocate/squadra | 63,5 | circa 63 |
| Infortuni/squadra/stagione | 9,4 | circa 20 settimane-uomo perse |

Confronti tattici controllati, 500 partite per identità contro Equilibrata: Passaggio alza i lanci (45,4 vs 39,5) senza dominare; Corsa vince piu spesso in quel matchup ma segna uguale e controlla il clock; Verticale segna di piu (21,5 punti) con piu palle perse (1,76); Controllo segna meno ma perde pochissimi palloni (1,07). In difesa Blitz alza sack/turnover, Copertura concede meno punti ma fa meno sack, Anti-corsa soffre contro un attacco equilibrato/passante e va letta come scelta di matchup. Nessuna identità e sempre migliore: dipende da rosa e avversaria.

## Fase 4, carriere lunghe (2026-12-17)

Massa: 24 carriere x 6 stagioni = 144 stagioni, 13.680 partite con offseason automatiche complete (draft, free agency, tagli). Punti/partita 45,4; vittorie casa 51,5%; margine medio 11,5; partite entro 8 punti 46,9%; blowout 21+ 16,1%. Titoli distribuiti tra tutte le 10 squadre (utente automatico 21/144). Età rosa 21-40, overall 48-99, nessun errore/NaN, ruoli titolari sempre coperti.

Problemi trovati e corretti: (1) nelle stagioni avanzate alcune rose restavano sotto i 53 (43 casi squadra-stagione, minimo 39): tagli CPU e riempimenti ora in due passaggi, pool free agent supplementato durante il riempimento, contratti minimi firmabili anche in rosso e restrizioni di cassa solo oltre i 53; riverifica 8 carriere x 6 stagioni: rose sempre a 53. (2) Inbox senza limite (~700 messaggi in 6 stagioni): tetto 160, potati prima i letti più vecchi. (3) Economia lunga troppo dura: dopo 6 stagioni cassa mediana 3,7 M€ e 115/240 squadre in rosso; diritti TV 68→76 M€/stagione e interessi settimanali sul rosso 0,6%→0,4%. Riverifica 8x6: mediana 76,7 M€, in rosso 24/80 (chi spende troppo), salvataggio massimo circa 1,8 MB.


## Fasi 5+6 (stadio + rifinitura)
Massa 16 carriere x 5 stagioni (80 stagioni, 7.600 partite, con cantieri stadio in un quarto delle carriere): 45,1 punti/partita, vittorie casa 52,5%, margine medio 11,7, 46,7% entro 8 punti, titoli a tutte le 10 squadre, rose sempre a 53, notizie generate in 80/80 stagioni, salvataggio max 1,67 MB. Cassa mediana 93,3 M€ dopo 5 stagioni (min -106,6, max 348,4; 36/160 squadre in rosso: chi spende troppo o costruisce grande senza entrate va in rosso, meccanica voluta con interessi). Vantaggio campo stadio default 1,6 come prima: atmosfera catino 92, due tribune 31.
