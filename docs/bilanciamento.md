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
