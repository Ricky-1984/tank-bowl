# Bilanciamento motore partita

> **Nota (2026-12-19):** le masse qui sotto fino alla sezione Salary cap sono della vecchia lega a 10 squadre e restano come storia del bilanciamento. I numeri della lega a 32 sono nella sezione finale “Lega a 32 squadre”.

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


## Massa lunga fasi 5+6 e stadio massimo (2026-12-17)

Massa oltre i test precedenti: 40 carriere x 8 stagioni = 320 stagioni, 30.400 partite (prima: 144 stagioni fase 4, 80 fasi 5+6), offseason automatiche complete, in 10 carriere stadio massimo costruito subito dall'utente. Risultati: 45,1 punti/partita, vittorie casa 51,5%, margine medio 11,8, 46,0% entro 8 punti, blowout 21+ 16,3%. Titoli a tutte le 10 squadre (da 4 a 69 su 320: identità di forza persistenti, le deboli restano deboli a lungo). Rose sempre a 53, nessun errore/NaN, età 21-41, overall 50-99, inbox mai oltre il tetto 160, salvataggio max 1,9 MB dopo 8 stagioni.

Economia a 8 stagioni: cassa mediana 11,6 M€, 186/400 squadre in rosso (utente senza stadio massimo: mediana 4,8 M€). Troppo stretta sul lungo: diritti TV 76→84 M€/stagione (+64 M€ cumulati in 8 stagioni a squadra), freno cassa invariato per chi spende troppo.

Stadio più grande possibile (8 settori doppio anello, tutti i servizi, strutture livello 5): 98.000 posti (default 54.000), costo da default 359,3 M€ in 18 settimane (rata 19,96 M€/settimana, capienza ridotta a 45.900 durante i lavori), atmosfera 94 (default 57), vantaggio campo 2,42 (default 1,6), manutenzione 1,06 M€/settimana (default 0,42), moltiplicatori cibo 1,61 e merch 1,35, domanda 1,19. Presenze attese a record medio: 98.000 a 20 €, 80.939 a 55 €, 50.557 a 80 €, 48.491 a 120 €. Nelle 10 carriere con stadio massimo immediato cassa mediana utente -17,9 M€ dopo 8 stagioni (6/10 in rosso): è un investimento da fine carriera o da cassa piena, non da prima stagione; il naming migliore (16 M€/anno) copre solo una frazione della rata.

Audit spacing/accessibilità: card impilate con margine 1rem o gap 1rem nelle griglie, bottoni in action-row/chip-group con gap; aggiunta rete di sicurezza per bottoni e chip-group appoggiati direttamente in card e bottoni inline affiancati fuori dai contenitori flex (mai attaccati), con asserzioni di regressione in layout-audit-test. Target interattivi >= 44px (checkbox dentro label >= 52px), focus visibile anche sui settori stadio SVG, aria-label su controlli icona/modali. Audit statico CSS/DOM: nessuna verifica visiva su dispositivo reale.

## Titoli squilibrati e identità CPU (2026-12-17)

Domanda: nella massa 40x8 i titoli andavano da 4 a 69 su 320. Le
identità CPU sono fisse per squadra (tattiche) ma forza iniziale,
staff e sponsor sono casuali per carriera: una squadra debole in
ogni carriera segnala quindi un difetto sistemico, non sfortuna.

Analisi mirata 12 carriere x 5 stagioni (60 stagioni, stessi seed
prima/dopo): prima Waves (equilibrata, prima CPU in lista) 11
titoli, rating titolari a fine periodo 82,2 e monte stipendi
154 M€; Flames (verticale, ultima in lista) 2 titoli, rating 74,6,
payroll 81; Anchors (ricostruzione) 0 titoli, 6,4 vittorie/stagione,
posizione media 8,2. Il rating finale scendeva quasi in ordine di
lista CPU: 82,2 / 80,9 / 80,1 / 78,3 / 77,9 / 76,4 / 77,2 / 75,8 /
74,6.

Cause trovate, in ordine di peso:
1. Free agency CPU in ordine fisso di lista: ogni offseason la
   prima squadra firmava tutti i migliori liberi fino a 58-60,
   l'ultima prendeva gli scarti. Gerarchia permanente.
2. Quarto down aggressivo troppo forte e prudente troppo debole
   (rose identiche, 800 partite: aggressivo +1,3 punti/partita vs
   normale, prudente -1,8): le identità con quarto down aggressivo
   (aggressiva, fisica, spendacciona) vincevano a parità di rosa,
   ricostruzione (prudente) perdeva. Anche le difese specializzate
   (blitz, anti-corsa, copertura) rendevano più della equilibrata
   senza pagare abbastanza i loro costi.
3. Draft e finanze invece aiutano chi perde (ordine inverso,
   rookie economici): non erano la causa.

Correzioni: firme CPU a turno, una per squadra, in ordine inverso
alla classifica; obiettivo rosa preseason non più legato all'id
squadra; riempimenti a 53 in ordine inverso; quarto down
ribilanciato (prudente gioca il corto, aggressivo meno field goal
saltati e soglie più strette); costi reali per blitz/copertura/
anti-corsa; piccolo bonus a passaggio/verticale/corsa. In più
corretto un blocco: tagli automatici fermi sopra i 53 con practice
squad piena (il giovane tagliato ora diventa free agent).

Dopo, stessi seed 12x5: rating CPU finali compressi 78,8-80,2
(prima 74,6-82,2), payroll 106-111 (prima 81-154), Anchors 0->3
titoli e 6,4->7,8 vittorie, Flames 2->4, Waves 11->3. Restano
identità con carattere: spendacciona forte in attacco, difensiva
solida, ma senza gerarchia permanente. Test tattico controllato
(rose identiche, round robin identità): differenziale da
-2,6..+2,7 a circa -1,1..+1,3 punti/partita.

## Secondaria CB/S (2026-12-17)

Su richiesta di Riccardo il vecchio ruolo unico DB e separato in
CB (cornerback) e S (safety): rosa di riferimento 6 CB + 4 S,
titolari 2+2, formazione con CB larghi e S profonde. I CB pesano
di piu nella difesa sul passaggio e ricevono piu intercetti; le S
pesano di piu nella difesa sulla corsa e ricevono piu placcaggi e
fumble forzati. Draft, free agency, practice squad, scambi, tagli
e minimi da titolari trattano i due ruoli separatamente; all'avvio
stagione una rosa sotto i minimi (2 CB / 2 S) viene riparata con un
free agent. I vecchi salvataggi DB migrano automaticamente
conservando titolari scelti, contratti e statistiche.

Massa 24 carriere x 6 stagioni = 144 stagioni, 13.680 partite,
offseason automatiche complete: 46,1 punti/partita, vittorie casa
51,4%, margine medio 11,3, 47,5% entro 8 punti, blowout 21+ 15,0%.
Titoli a tutte le 10 squadre (CPU da 9 a 16 su 144; utente
automatizzato 28). Rose sempre a 53, minimo 2 CB e 2 S a squadra,
zero DB residui; media per squadra-stagione 5,43 CB e 3,92 S.
Specializzazione nelle statistiche accumulate: intercetti CB
15.426 contro S 8.821, placcaggi S 279.889 contro CB 156.466,
fumble forzati S 2.241 contro CB 1.325. Cassa min -84,2 / max
310,2 M€, salvataggio max 1,70 MB.

## Confronto NFL reale e ribilanciamento statistiche (2026-12-17)

Riferimento: medie NFL 2024 per squadra-partita (Pro-Football-Reference,
tabella Team Offense/Kicking/Punting league averages; yard passate lorde
e intercetti totali da StatMuse: 127.024 yard, 387 INT su 544
squadre-partita). Massa Tank Bowl: 4.000 partite prima, 6.000 dopo
(20 carriere, matchup ruotati, stessi seed di partenza).

| Metrica/squadra-partita | Prima | Dopo | NFL 2024 |
|---|---:|---:|---:|
| Punti | 22,2 | 22,9 | 22,9 |
| Giocate | 63,2 | 63,0 | 62,2 |
| Tentativi passaggio | 41,3 | 33,6 | 32,7 |
| Completi / % | 28,4 / 68,8% | 21,8 / 65,0% | 21,4 / 65,3% |
| Yard passate (lorde) | 245,9 | 226,5 | 233,5 |
| TD passaggio / INT lanciati | 1,55 / 1,22 | 1,44 / 0,73 | 1,5 / 0,71 |
| Corse / yard / yard-corsa | 19,7 / 98,4 / 5,01 | 26,9 / 120,0 / 4,47 | 27,0 / 119,8 / 4,44 |
| TD totali | 2,74 | 2,54 | circa 2,45 |
| FG tentati / segnati / % | 1,52 / 1,05 / 69,5% | 2,04 / 1,74 / 85,2% | 2,05 / 1,72 / 84,0% |
| XP % | 94,3% | 95,5% | 95,8% |
| Palle perse (INT+fumble) | 1,59 | 1,29 | 1,2 |
| Sack subiti | 2,32 | 2,58 | 2,42 |
| Punt / media | 2,36 / 45,0 | 2,37 / 47,0 | 3,8 / 47,3 |
| Primi down | 21,0 | 20,3 | 19,7 |
| TD difensivi | 0,150 | 0,060 | circa 0,05 |
| Safety | 0,013 | 0,011 | circa 0,022 |

Secondaria e attribuzioni difensive (quota del totale di squadra):
prima i sack dei DB erano il 17,7% (NFL circa 7,8% nel 2023-25),
ora CB 3,7% + S 6,7% = 10,4%, con DL 58,4% e LB 31,1%.
Intercetti: CB 47,2%, S 30,9%, LB 16,8%, DL 5,1% (NFL 2024: DB
303/387 = 78%; Tank Bowl CB+S = 78,1%). Placcaggi: LB 37,2%,
DL 26,5%, S 21,3%, CB 14,9% (per titolare: S 5,2, CB 3,6 a
partita; i placcaggi Tank Bowl sono singoli, senza assist, quindi
il totale 48,8 non e confrontabile coi combined NFL). Fumble
forzati: LB 35,4%, DL 32,4%, S 22,1%, CB 10,1%.

Interventi: mix passaggio/corsa (base 0,56 -> 0,455), intercetti
meno frequenti, completi meno automatici ma piu lunghi, corse piu
frequenti e meno esplosive, FG da piu lontano e piu precisi,
ritorni difensivi in TD piu rari (pick-six 9% -> 5% degli INT,
fumble return 12% -> 4%), pesi di attribuzione per ruolo
(placcaggi/intercetti/sack/fumble/ricezioni/corse QB), vantaggio
casa default 1,6 -> 1,9.

Scostamenti residui accettati: punt 2,37 contro 3,8 (i drive Tank
Bowl sono piu lunghi e finiscono piu spesso in punti/palla persa;
forzarlo romperebbe punti e yard, ora allineati) e safety circa
meta del valore NFL, per tenerla rara e speciale. Margine medio
11,2, partite entro 8 punti 48,1%, blowout 21+ 14,8%, overtime
6,2%: in linea coi riferimenti storici.

## Playbook profondo (2026-12-18)

Formazioni nominate salvate, pacchetti situazionali (terzo down
lungo, red zone, ultimi 2 minuti in svantaggio/vantaggio) e matchup
uomo a uomo CB sul miglior WR avversario. Default utente neutro
('auto', nessun effetto); le CPU hanno pacchetti coerenti con la
loro identita.

Massa: 2.000 partite per configurazione, stessi seed. Default
43,9 punti/partita, margine 11,0, 47,1% entro 8 punti. Tutti i
pacchetti "aria" per entrambe: 45,8 punti, INT 1,47/partita (da
1,12). Tutti "sicuro": 43,6 punti, INT 0,96. Matchup automatico
per entrambe: 43,0 punti, INT 1,21.

Vantaggio contro default a rose pari (1.000 partite, casa/trasferta
alternate): pacchetti aria +0,65 punti/partita (53,1% vittorie),
sicuro -0,48 (50,5%), matchup +0,01 (51,8%): nessuna scelta e
gratis, il matchup paga soprattutto contro un WR elite (test
dedicato: yard di quel WR ridotte oltre il 15%, passaggio totale
non crolla perche gli altri ricevitori trovano spazio).

## Verifica motore post-playbook (2026-12-18)

Su richiesta di Riccardo, massa completa dopo playbook, tooltip,
ricerca globale e cronologia: 24 carriere x 6 stagioni = 144
stagioni, 13.680 partite con offseason complete, stessi seed
prima/dopo la correzione.

Prima: 48,5 punti/partita, margine 10,9, 49,5% entro 8 punti,
casa 52,9%. Titoli squilibrati (5-25 su 144): i primi tre erano
le identita con pacchetti "aria" (spendacciona, passaggio,
aggressiva). A rose pari il pacchetto aria completo valeva circa
+0,95 punti/partita contro auto: i costi in intercetti erano
troppo bassi e ricreavano una gerarchia tra identita.

Correzione: costi dei pacchetti aria alzati (intercetti ed edge
su terzo down lungo, red zone passaggio, hurry-up, chiudi la
partita), sicuro leggermente meno penalizzato sulle yard. A rose
pari aria ora circa -0,4 punti/partita (baseline auto -0,56 nello
stesso test), intercetti 0,71 -> 0,88 per la squadra aria.

Dopo, stessi seed: 48,0 punti/partita (24,0/squadra contro 22,9
NFL 2024), margine 11,0, 48,5% entro 8 punti, blowout 14,1%,
casa 51,6%. Per squadra-partita: giocate 63,4 (NFL 62,2),
tentativi passaggio 33,9 (32,7), completi 64,9% (65,3%), yard
passate 230 (233,5), TD passaggio 1,55 (1,5), INT 0,81 (0,71),
corse 27,0/123,8 yard (27,0/119,8), TD totali 2,73 (circa 2,45),
FG 1,93 tentati / 86,5% (2,05 / 84,0%), palle perse 1,40 (1,2),
sack subiti 2,50 (2,42), primi down 20,7 (19,7), TD difensivi
0,070 (circa 0,05), punt 2,25 (3,8, scostamento gia accettato).
Intercetti CB 49,4% + S 29,4% = 78,8% (NFL DB 78%); placcaggi
S 21,6% contro CB 15,9%; sack DL 60,0%, LB 29,0%, S 6,7%,
CB 4,3%.

Residui da sapere: in carriera vera il punteggio resta circa
+5% sulla NFL perche identita e pacchetti CPU alzano il ritmo
rispetto alla calibrazione neutra, e l'overall medio sale da
70,3 a 77,6 in 6 stagioni (punti/partita da 46,7 a 48,8):
crescita e draft rendono le rose piu forti nel tempo. Vittorie
per identita 8,0-10,2 a stagione (fisica la piu forte,
ricostruzione la piu debole): carattere presente, nessuna
squadra condannata. Rose sempre a 53, zero NaN, salvataggio
max 1,73 MB, cassa mediana 104,5 M€ dopo 6 stagioni.

## Bozza C calendario giornaliero (2026-12-18)

Massa: 8 carriere × 3 stagioni = 24 stagioni, 2.280 partite
(simulateSeason, avanzamento giorno per giorno).

- Punti/squadra 23,8 (NFL 2024: 22,9, +3,8%); margine 10,7;
  vittorie casa 54,7%.
- Passaggio 34,0 tentativi / 230 yard / 0,81 INT (NFL 32,7 / 233,5 / 0,71).
- Corsa 27,0 / 123 yard (NFL 27,0 / 119,8); FG 86,5% (NFL 84,0%).
- Infortuni 8,9 per squadra/stagione, 119 giorni-uomo persi.
- Prime TV regular: 3,0–4,0 per squadra/stagione (rotazione lunedì).
- Vittorie medie identità CPU 8,1–10,6; squadra utente auto-simulata
  11,5 e 6 titoli/24: vantaggio residuo dell'auto-gestione utente
  (mercato/draft automatici) da tenere d'occhio, non introdotto dal
  calendario (preparazione/riposo valgono per tutte).
- Overall medio 69,4 → 74,8 in 3 stagioni (deriva già nota).
- Cassa utente tra -17,8 e 127,1 M€ nelle stagioni simulate.

## Argomenti allenamento per reparto (2026-12-18)

Focus generici sostituiti da argomenti sensati per colonna
(Attacco Passaggio/Corsa/Protezione QB/Red zone, Difesa
Copertura/Anti-corsa/Blitz/Placcaggi, Speciali Calci/Punt/Ritorni),
intensità separata. Effetti rating accumulati dalle sedute con
rendimenti decrescenti sulle ripetizioni e normalizzazione sul
numero di sedute: tetto 0,85 per rating, in linea col vecchio
bonus di focus generico.

Massa di controllo: 8 carriere × 3 stagioni = 24 stagioni,
2.280 partite. Punti/squadra 23,76 (Bozza C prima: 23,8; NFL
2024: 22,9), margine 10,8, 49,9% entro 8 punti, casa 52,9%.
Vittorie per identità 7,4–10,8 a stagione, titoli distribuiti
su 9 identità su 10 in 24 stagioni: nessuna gerarchia nuova.

## Salary cap 130 / cap libero (2026-12-18)

Implementazione della scelta bloccata a inizio carriera: cap
libero oppure salary cap 130 M€ sui 53 contratti più cari
(practice/staff fuori, eccezione minimi 1,2 M€, transizione prima
stagione). Introiti generici +3% ogni 3 stagioni in entrambe le
modalità; col cap tetto +2,5% ogni 3 stagioni (130 → 133,25 alla
quarta), gradini annunciati come news a inizio offseason.
Salvataggi precedenti migrano a cap libero.

Massa post-implementazione, stessi seed nelle due modalità:
12 carriere × 6 stagioni per modalità = 144 stagioni, 13.680
partite, offseason complete con utente auto-gestito.

- Cap 130: punti/squadra 23,92; monte cap medio 119,2 M€, spazio
  medio 12,5 M€; 22 squadre sopra cap solo nella prima stagione
  di transizione, 0 dalla seconda in poi; rose sempre a 53.
- Cap libero: punti/squadra 23,95; monte top-53 medio 118,6 M€ ma
  massimo 235,2 M€ (super-squadre possibili, come da scelta).
- Cassa in rosso: 0,3% delle squadre-stagione col cap contro
  3,6% a cap libero (a cap libero sale al 10,0% alla sesta
  stagione). Cassa media finale simile: 118,4 contro 119,7 M€.
- Qualità quasi invariata: overall titolari 77,49 col cap contro
  77,30 libero; stelle 84+ per rosa 6,64 contro 6,81.
- Utente auto-gestito: 10,53 vittorie e 16,7% titoli col cap
  contro 11,99 e 23,6% a cap libero. Il cap frena la super-squadra
  senza rendere la lega più povera; resta il vantaggio noto
  dell'auto-gestione utente già presente prima del cap.
- Salvataggio max 1,82 MB, zero errori/NaN nelle 144 stagioni.

## Lega a 32 squadre (2026-12-19)

Massa finale sul branch `frizz/lega-32`, dopo ritaratura overtime e
manutenzione rose CPU in stagione: 8 carriere × 5 stagioni = 40
stagioni, 11.400 partite (10.880 regular season, 520 playoff),
offseason automatiche complete con utente auto-gestito. I numeri
qui sotto sostituiscono, per il gioco corrente, le masse storiche
della lega a 10 squadre riportate sopra.

- Punti/partita 46,5 (regular 46,5); vittorie casa nelle partite
  decise 53,7%.
- Pareggi regular season 95 su 10.880 partite (0,87%, 2,38 a
  stagione); pareggi playoff 0 su 520. Prima della ritaratura
  overtime la stessa massa dava 144 pareggi (3,6 a stagione).
- Utente auto-gestito ai playoff 25/40 stagioni, titoli 7/40:
  resta il vantaggio noto dell'auto-gestione (draft, free agency e
  tagli automatici), da valutare giocando, non un effetto della
  posizione casuale (slot utente fisso verificato in ogni carriera).
- Campioni distribuiti su 20 slot diversi; conferenze campione
  Levante 27, Ponente 13 in questo campione. Seed campione:
  n. 1: 10, n. 2: 11, n. 3: 4, n. 4: 4, n. 5: 3, n. 6: 5, n. 7: 3.
- Vincitrici di divisione: 11,1 vittorie medie (mediana 11, min 7,
  max 16). Cutoff wild card PCT media 0,542 (mediana 0,529, min
  0,471, max 0,647). Miglior record medio 13,3 vittorie, peggiore
  3,4.
- Cassa squadra-stagione: mediana 96,2 M€, media 97,7 M€, min
  −25,1 M€, max 231,9 M€; in rosso 2/1.280. Monte cap medio
  116,0 M€, mediana 118,1 M€, max 133,2 M€ col tetto salito a
  133,25 M€ dalla quarta stagione; spazio cap mediano 13,9 M€;
  squadre sopra cap a fine stagione: 0.
- Rose a fine stagione sempre 53/53 anche per le CPU (prima della
  manutenzione in stagione il minimo osservato era 49); practice
  squad mai oltre 10. Overall medio rosa 75,3, età 21–40.
- Draft picks 224 in tutte le 32 offseason osservate.
- Salvataggio a fine stagione: JSON compatto medio 4,85 MB
  (mediana 5,02, max 5,44), export formattato medio 9,48 MB
  (max 10,49). Per questo il salvataggio automatico usa IndexedDB;
  localStorage resta solo fallback.
- Tempi in questa massa (4 processi paralleli, non sul Mac di
  Riccardo): stagione simulata media 15,9 s, nuova stagione media
  3,9 s. Nel gioco normale si avanza giorno per giorno, quindi il
  confronto utile è la singola giornata, non la stagione intera.
- Errori/invarianti violati: 0 (calendario 272+13, seed playoff 14,
  slot utente fisso, niente NaN in giocatori/cassa).

## Strumenti contrattuali e crescita più forte (2026-12-20 sera)

Confronto stesso seed `econ-0`, 1 carriera × 6 stagioni simulate
più avvio della settima (2032), prima/dopo ristrutturazioni,
buyout/dead money, salario trattenuto e crescita introiti +5% /
cap +4% ogni 3 stagioni. Campione piccolo: serve a verificare che
il sistema non si blocchi, non a stimare medie di lega.

- Cap 2032: 136,58 → 140,61 M€.
- Cassa mediana: 65,81 → 20,35 M€; minima −50,21 → −35,95 M€;
  massima post-modifica 163,65 M€. La cassa ora viene spesa
  davvero (bonus ristrutturazione, buyout, salari trattenuti).
- Spazio cap mediano: 0,92 → 1,40 M€; squadre sopra cap: 0 in
  entrambi i casi; rose sempre 53, practice max 10.
- Dead money 2032: mediano 6,28 M€, massimo 43,54 M€ su una
  squadra: outlier da tenere d'occhio giocando, ma nessuna
  squadra bloccata o sopra cap.

## Scala forma 80+ (2026-12-21, approvata da Riccardo, branch frizz/stadio-3d)

Simulazione deterministica stessa settimana tipo per prima/dopo
(recupero, riposo, 3 sedute, rifinitura, partita; intenso = 2 sedute
intense + 1 normale come da piano staff, intenso totale = 3 intense),
20.000 giocatori per scenario, seed 20261221, forma iniziale uniforme
45-80 per entrambi i sistemi (la nuova generazione 48-74 toglie solo
il 2,9% che nasceva già a 80). Centrale = peso 1 nell'argomento,
ruotato = 0,65, secondario = 0,25. Valori a 17 settimane, mediana
(p90; % sopra 80):

| Scenario | Prima | Dopo |
| --- | --- | --- |
| Vincente normale centrale | 77 (77; 0%) | 78 (78; 0%) |
| Vincente intenso centrale | 77 (77; 0%) | 84 (84; 100%) |
| Vincente intenso totale centrale | 77 (77; 0%) | 85 (85; 100%) |
| 75% vittorie intenso centrale | 77 (77; 0%) | 82 (84; 60,4%) |
| 50% normale centrale | 73 (77; 0%) | 72 (77; 0%) |
| 50% intenso centrale | 74 (77; 0%) | 78 (82; 19,0%) |
| Perdente normale centrale | 63 (63; 0%) | 65 (65; 0%) |
| Vincente normale secondario | 74 (74; 0%) | 75 (75; 0%) |
| Vincente intenso ruotato | 77 (77; 0%) | 80 (80; 0%) |
| Panchina normale ruotata | 62 (72; 0%) | 62 (62; 0%) |
| Panchina normale secondaria | 62 (72; 0%) | 57 (57; 0%) |
| Perdente normale secondario | 58 (58; 0%) | 56 (56; 0%) |
| Practice intenso centrale | 65 (77; 0%) | 79 (79; 0%) |

A 8 settimane i valori chiave sono già gli stessi equilibri
(vincente intenso centrale 84, normale 78, 75% intenso mediana 81
con 55,1% sopra 80). Bonus forma sull'overall effettivo:
55 −0,35 → −0,25; 65 0 → 0; 75 +0,35 → +0,25; 85 +0,70 → +0,50.
Proxy lega 50% vittorie peso 0,65: forma media 71,9 → 71,1 e bonus
medio +0,24 → +0,15: il vantaggio medio non si gonfia, si allarga
solo la leggibilità della scala. Il divario vincente intenso (84,
+0,48) contro perdente normale centrale (65, 0) resta circa quello
di oggi tra vincente normale (77, +0,42) e perdente (63, −0,07).
L'intenso continuo continua a costare condizione e rischio
infortuni invariati: in simulazione condizione la spinta intensa
ogni settimana fa crollare la condizione, quindi 80+ va gestito a
spinte, non tenuto gratis tutta la stagione.

## Cap 132,5 / introiti +4,2% (2026-12-22, branch frizz/stadio-3d)

Simulazioni appaiate, 4 carriere × 10 stagioni per scenario,
stessi seed `cap135-0`…`cap135-3`, 32 squadre (1.280
squadre-stagione per scenario), utente e CPU automatici, nessuna
costruzione straordinaria dello stadio. Confronto stagione 10:

| Scenario | Cassa mediana | In rosso | Spazio cap mediano | Dead money mediano stag. 7–10 |
|---|---:|---:|---:|---:|
| Cap 130, cap +4%, introiti +5% (prima) | 50,8 M€ | 18,0% | 1,5 M€ | 6,9 M€ |
| Cap 135, cap +4%, introiti +3,8% | 17,1 M€ | 35,2% | 2,3 M€ | 7,0 M€ |
| Cap 132,5, cap +4%, introiti +3,8% | 27,3 M€ | 25,8% | 2,1 M€ | 7,2 M€ |
| Cap 132,5, cap +4%, introiti +4,2% (adottato) | 33,7 M€ | 25,8% | 1,8 M€ | 6,9 M€ |

Cap adottato: 132,5 → 137,8 → 143,31 → 149,04 M€ alla decima
stagione; moltiplicatore introiti ×1,042 / ×1,086 / ×1,131 ai
gradini. Lo spazio cap si richiude intorno a 2 M€ in tutti gli
scenari perché le squadre spendono fino al tetto, e il dead money
non cambia in modo sostanziale: il blocco da ristrutturazioni non
si corregge con questi parametri. Qualità invariata (overall
medio migliori 22 alla stagione 10: 89,57 adottato contro 89,41
prima), nessuna squadra sopra cap, rose sempre a 53.

## Stadio iniziale ridotto (2026-12-23, branch frizz/stadio-3d)

Nuove carriere: sole tribune Nord/Sud scoperte, 19.000 posti,
nessun servizio, strutture livello 1 per utente e CPU. Prima:
54.000 posti, servizi di base e strutture livello 2 (CPU variabili).
Atmosfera 57 -> 20, vantaggio casa +1,90 -> +1,09, domanda
x1,02 -> x0,91, manutenzione 0,42 -> 0,23 M€/settimana.
A prezzo biglietto 55 € e record medio, una partita in casa passa
da circa 38.228 spettatori e +1,65 M€ netti a circa 12.000
spettatori e -0,29 M€ netti (costi organizzazione inclusi):
l'economia iniziale si regge su TV/sponsor e sulle scelte di
prezzo, naming e costruzione. Ricostruire la vecchia dotazione
costa 92,2 M€; triplo anello completo, tutti i servizi e
strutture livello 5 costano 679,5 M€ contro 587,3 (dirigibile
escluso).

Simulazione appaiata 2 carriere x 10 stagioni per scenario,
stessi seed `cap135-0/1`, 640 squadre-stagione per scenario,
utente e CPU automatici, nessuna costruzione dello stadio,
vecchia dotazione standardizzata per tutte le squadre:

| Fine stagione | Cassa mediana prima | Cassa mediana ora | In rosso prima | In rosso ora |
|---|---:|---:|---:|---:|
| 1 | 90,4 M€ | 76,3 M€ | 0,0% | 0,0% |
| 3 | 90,6 M€ | 50,0 M€ | 0,0% | 21,9% |
| 5 | 80,6 M€ | 11,2 M€ | 6,3% | 46,9% |
| 7 | 54,3 M€ | -12,8 M€ | 28,1% | 75,0% |
| 10 | 32,9 M€ | -13,2 M€ | 34,4% | 71,9% |

Rose sempre a 53, nessuna squadra sopra cap a fine stagione.
L'effetto è volutamente duro e colpisce soprattutto le CPU, che
non costruiscono lo stadio né ritoccano il prezzo: l'utente ha
invece prezzo biglietti, naming rights e cantieri per uscirne.
Da verificare giocando una nuova carriera prima di eventuali
ritocchi a TV/sponsor o costi di costruzione.

### Prima parte Est/Ovest aggiunta (2026-12-23)

Su richiesta di Riccardo dopo la simulazione sopra: dotazione
iniziale con prima parte scoperta dei 4 lati, 38.000 posti,
angoli vuoti, nessun servizio, strutture livello 1. Atmosfera
33, vantaggio casa +1,38, domanda x0,94, manutenzione
0,29 M€/settimana. Vecchia dotazione 54.000 ricostruibile con
56,2 M€; massimo completo 643,5 M€ (dirigibile escluso).

Simulazione appaiata 1 carriera x 10 stagioni, seed `cap135-0`,
320 squadre-stagione per scenario, nessuna costruzione:

| Fine stagione | Cassa mediana Nord/Sud | Cassa mediana 4 lati | In rosso Nord/Sud | In rosso 4 lati |
|---|---:|---:|---:|---:|
| 1 | 75,8 M€ | 79,8 M€ | 0,0% | 0,0% |
| 3 | 45,8 M€ | 67,8 M€ | 21,9% | 0,0% |
| 5 | 4,7 M€ | 34,6 M€ | 46,9% | 21,9% |
| 7 | -15,3 M€ | 8,7 M€ | 59,4% | 46,9% |
| 10 | -17,4 M€ | 7,5 M€ | 71,9% | 46,9% |

Rose sempre a 53. Economia ancora dura a lungo termine per le
CPU che non costruiscono né ritoccano il prezzo, ma la cassa
mediana resta positiva alla stagione 10.

### CPU competenti, stelle scarse, staff vivo (2026-12-23)

Simulazione appaiata prima/dopo, 2 carriere x 10 stagioni,
stessi seed `cap135-0/1`, utente/CPU automatici. Prima: codice
branch con stadio iniziale 38.000 e CPU che non costruivano.
Dopo: pacchetto completo fasi 0-4 + ricerca scambi per ruolo.

| Stagione 10 | Prima seed 0 | Prima seed 1 | Dopo seed 0 | Dopo seed 1 |
|---|---:|---:|---:|---:|
| Cassa mediana | 9,1 M€ | 8,2 M€ | 70,9 M€ | 77,1 M€ |
| Squadre in rosso | 46,9% | 34,4% | 3,1% | 3,1% |
| Capienza mediana CPU | 38.000 | 38.000 | 88.500 | 82.000 |
| Giocatori 90+ | 288 | 279 | 58 | 68 |
| Giocatori 85+ | 593 | 575 | 333 | 310 |
| Spazio cap mediano | 2,5 M€ | 6,4 M€ | 0,0 M€ | 0,3 M€ |
| Free agent 80+ | n/d | n/d | 43 | 29 |
| Età mediana practice CPU | n/d | n/d | 25 | 26 |
| Staff livello 5 | n/d | n/d | 5 | 3 |
| Naming CPU | 0/31 | 0/31 | 31/31 | 31/31 |

Andamento dopo: cassa mediana stagione 1 circa 90 M€, stagione
5 57,6/69,4 M€, stagione 10 70,9/77,1 M€; capienza mediana
54.000 alla stagione 2 e 82.000-88.500 alla 10; 90+ da 17/23
a 58/68. La cassa resta sopra il gate ideale 20-60 M€: le CPU
ora costruiscono e firmano naming/sponsor, ma gli introiti
contrattuali superano ancora i costi a regime. Le stelle sono
molto più scarse di prima, leggermente sotto il gate 80-130
per i 90+. A fine stagione qualche CPU può chiudere a 52 dopo
l'ultima partita; manutenzione settimanale rientra nel cap e
completa la rosa, offseason con cancello finale 53/minimi/cap.
Prestazioni: stessa simulazione 2 carriere x 10 stagioni in
circa 2 minuti e mezzo dopo aver tolto il ricalcolo domanda
free agency a ogni firma.


### Alleggerimento lieve free agent e scelte (2026-12-24)

Analisi prima della modifica: 8 nuove carriere x 3 stagioni/offseason per variante free agency (24 finestre) e simulazioni scambi con 40 carriere, 1.200 offerte CPU, 306 scambi CPU-CPU e 1.272 proposte umane per direzione. Prima: free agent 80+ medi 23,3 e 85+ 4,0 all'apertura, 0,2 con 80+ alla chiusura; proposte umane di acquisto pagando scelte accettate 23,6% contro vendite 79,8%. Variante lieve simulata: firme CPU 205→228 per finestra, pool in stagione 70+ 7,1→13,8, acquisti umani accettati 23,6%→53,7%, vendite 79,8%→84,4%, creazione capitale vendendo 1,079x→1,051x, offerte CPU mediane 1,006→1,016. Applicati anche coda veterani 78–83 e specialisti 74+ per dare alternative vere senza ricreare il pool saturo.

### Ribilanciamento condizione (2026-12-24)

Diagnosi su carriere nuove simulate, piano staff e intensita forzate:
condizione titolari pre-partita 96,6 col piano normale, 90,7 con
1 intensa + 2 leggere, 74,9 con 1 intensa + 2 normali, 58,9 con
2 intense, 36,4 con 3 intense, 41,9 con staff debole (prima tutto
intenso e niente settimana protetta). Il gradino normale->intensa
costava 7 punti a settimana per doppia penalita: seduta -4 e fatica
partita 13 invece di 10. Correzione: intensa -2, fatica partita
fissa -10, staff debole normale, protetta sotto 78 per tutti, piano
staff con una sola principale intensa. Equilibri attesi dalla formula:
normale circa 95, 1 intensa + 2 normali circa 84, 2 intense circa 73,
3 intense circa 62: l'intenso resta costoso in condizione/infortuni,
ma non fa crollare la squadra in poche settimane.
