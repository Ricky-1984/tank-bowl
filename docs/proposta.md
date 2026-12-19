# Browser game football americano manageriale — proposta stile Hattrick

> **Nota storica (2026-12-19):** questa è la proposta iniziale a 10 squadre. Il gioco attuale è la lega a 32 squadre stile NFL su branch `frizz/lega-32`: 2 conferenze, 8 divisioni, 17 partite in 18 settimane, playoff a 14, draft 7 round, practice squad 10, salary cap obbligatorio, posizione utente casuale e fissa. Le regole correnti sono in `docs/regole-gioco.md`.

## Raccomandazione in una frase
Un **manageriale testuale** stile Hattrick: sei il GM/head coach di una squadra finta, gestisci rosa, allenamento, mercato, finanze e playbook, e le partite si giocano in simulazione **play-by-play testuale** che puoi seguire in diretta o leggere a fine gara. Piccolo, diretto, da cellulare, zero licenze, zero costi all'inizio.

## Perché questo concept (e non l'arcade)
- È quello che hai chiesto: gestione e decisioni, non riflessi.
- **Testuale = leggerissimo**: niente grafica pesante, funziona ovunque, si sviluppa in fretta e si bilancia con numeri, non con animazioni.
- **Ritmo Hattrick**: poche decisioni a settimana (formazione, allenamento, mercato), partite simulate, stagione che avanza. Si gioca in 5 minuti al giorno o in una sessione lunga la domenica.
- **Profondità vera**: il divertimento è costruire la squadra nel tempo — draft, giovani, budget, schemi — non vincere la singola azione.

## Decisioni già prese (Riccardo, 2026-12-16)
- **Lega da 10 squadre** (tu + 9 CPU).
- **Rosa da 53** come NFL; in **preseason (2 settimane)** rosa allargata fino a **60**, poi tagli a 53 prima della stagione.
- **Nome, colori e logo scelti all'avvio della carriera**: nome inserito da te, colori a scelta e **logo scelto da un set di loghi generati** proposti dal gioco (come i disegni degli avatar: vedi le opzioni e scegli prima). Le altre 9 squadre sono generate con nomi/colori/loghi propri.
- **Avanzamento manuale stile Football Manager**: il tempo non scorre da solo. Fai le tue cose con calma e premi **Continua** quando sei pronto: il gioco avanza al prossimo evento e si ferma lì.
- **Draft da 5 round confermato**, con **scambi anche con scelte future** (pick degli anni successivi).
- **Mercato free agent: una sola finestra**, la principale dopo il draft (niente seconda finestra — decisione Riccardo). Poi preseason.
- **Velocità cronaca**: la partita parte sempre a **x1**, durante si può variare **x1/x2/x3**; niente risultato finale diretto/istantaneo.
- **Piccole animazioni quando si realizzano punti** nella cronaca: touchdown offensivo, field goal, **safety**, **touchdown difensivo (pick-six e fumble return)**, extra point e two-point conversion, con colori della squadra che segna, punteggio aggiornato in modo animato, disattivabili da Impostazioni e rispettose di `prefers-reduced-motion` (vedi "Simulazione partita testuale").
- **Budget libero, niente salary cap rigido**: spendi finché hai soldi; il freno è il bilancio, non un tetto.
- **Stadio visuale a tribune**: editor dall'alto, decidi tu quali e quante tribune mettere in base ai posti che vuoi (vedi capitolo Stadio).
- **Vita di squadra subito**: staff, morale/spogliatoio, infortuni veri, personalità dei giocatori e notizie di lega sono parte del gioco fin dall'inizio (vedi "Vita di squadra").
- **Scartati**: meteo, rivalità storiche, Hall of Fame, conferenze stampa e **giovanili/vivaio** — le giovanili sono esplicitamente escluse perché farebbero perdere senso al draft: i giovani entrano solo dal draft.
- **Codice ben strutturato e consultabile**: alberatura chiara per cartelle, un modulo = una responsabilità, nomi file espliciti e README per cartella (vedi "Struttura del codice").

## Il loop di gioco
1. **Avvio carriera**: scegli **nome, colori e logo** della tua squadra (logo da un set generato: es. onda, fulmine, stella, ancora, casco, animale stilizzato — tutti inventati, niente marchi NFL/Dolphins), difficoltà, poi parte la preseason. Logo e colori compaiono in header, classifica, cronaca e schermate squadra; modificabili dopo da Impostazioni.
2. **Preseason (2 settimane)**: rosa fino a 60, 2 amichevoli testuali per valutare i giovani, poi **tagli a 53** (+ practice squad, vedi sotto).
3. **Settimana**: controlli infortuni/forma, imposti allenamento, fai mercato, prepari playbook e formazione. Quando sei pronto premi **Continua**.
4. **Partita**: simulazione play-by-play testuale (diretta accelerata o istantanea), con scelte in partita opzionali (timeout, 4° down aggressivo, onside kick).
5. **Post-partita**: voti giocatori, statistiche, entrate stadio, morale, classifica.
6. **Offseason** (timeline sotto): playoff → draft 5 round → free agency (unica finestra) → preseason 60 → tagli 53. Poi si ricomincia più forti (o più poveri).

## Ritmo: avanzamento manuale (stile Football Manager)
- **Nessun orologio reale**: niente attese, niente scadenze mentre sei offline. Il gioco è fermo finché non premi **Continua**.
- **Continua** avanza di un passo sensato: giorno di allenamento, notizia/mercato, vigilia, partita, post-partita. Gli eventi importanti (offerta per un tuo giocatore, infortunio grave, taglio obbligatorio) **interrompono** l'avanzamento e chiedono una decisione.
- **Inbox** stile FM: messaggi con le cose da decidere; finché una decisione obbligatoria è aperta, Continua è bloccato e te lo dice chiaro.
- Sessione libera: 5 minuti per una settimana o un pomeriggio per una stagione intera. Salvataggio automatico a ogni avanzamento + export/import.

## Squadra e rosa
- **Roster 53 giocatori** come NFL (decisione Riccardo). Ruoli: QB, RB, WR, TE, OL, DL, LB, DB, K/P, con minimi consigliati per ruolo (es. 2–3 QB, 8–10 OL) e avvisi se un reparto è scoperto. Ogni ruolo con 4–6 attributi; la gestione resta leggera grazie a viste per reparto, valutazione sintetica e formazione automatica suggerita (tu correggi, non compili 53 righe).
- **Preseason 2 settimane, rosa fino a 60**: parti con 53 + firme di prova fino a 60, giochi 2 amichevoli testuali (rotazioni ampie, giovani in vetrina), poi **tagli obbligatori a 53** prima della Week 1. Chi tagli va in free agency; i tagliati possono essere firmati in **practice squad (max 8, senza limite di età)**: non giocano, crescono piano, promuovibili in caso di infortuni (le CPU possono "rubarteli" con offerta, come NFL).
- **Tagli con conseguenze**: tagliare un veterano con bonus firma costa dead money sul budget; tagliare un giovane è gratis ma lo perdi. La schermata tagli mostra overall, età, stipendio e costo taglio in una riga per giocatore.
- **Attributi** (scala 1–20, stile Hattrick): es. QB: Braccio, Precisione, Lettura, Mobilità, Freddezza. WR: Velocità, Mani, Rotte, Fisico. Difensori: Placcaggio, Copertura, Pass Rush, Istinto.
- **Età, potenziale, forma, morale, esperienza, infortuni, personalità**: un 21enne con potenziale alto cresce, un 34enne cala. La forma oscilla e si gestisce con rotazioni e allenamento leggero. Morale, infortuni e personalità hanno regole proprie: vedi "Vita di squadra".
- **Valutazione sintetica** (stelle/overall) sempre visibile: informazioni base immediate, dettaglio a un tocco — come SeguiLonda.

## Allenamento
- Ogni settimana scegli **1 focus** (es. Passaggio, Corsa, Difesa sul passaggio, Pass Rush, Special Team, Fisico) + intensità.
- Crescono soprattutto i giovani e chi gioca; troppo carico = infortuni veri e forma giù (vedi "Vita di squadra").
- Lo **staff** (sotto) modifica efficacia dell'allenamento, rischio infortuni e recupero.

## Vita di squadra (subito, non dopo)
Cinque sistemi leggeri che danno vita al mondo senza complicare le pagine. Regola comune: effetti chiari, numeri leggibili, niente micro-gestione.

### Staff
- **Ruoli**: head coach, coordinatore offensivo, coordinatore difensivo, scout, medico. Livello 1–5, stipendio settimanale, contratto annuale, assumibili/licenziabili in offseason (licenziamento a stagione in corso possibile ma costa e scuote lo spogliatoio).
- **Effetti**: head coach = morale e disciplina; coordinatori = bonus al reparto e qualità del playbook/matchup; scout = stime draft più precise e più osservazioni; medico = prevenzione infortuni e recuperi più rapidi (sinergia col centro medico).
- **Mercato staff**: poche candidature a offseason, livello/stipendio in chiaro; le CPU assumono con la stessa logica. Uno staff forte costa: è una scelta di budget, non un obbligo.
- **Pagina**: sezione Staff in Allenamento (chi hai, livello, effetto, scadenza) + candidature nel Mercato in offseason.

### Morale e spogliatoio
- **Morale individuale e di squadra** (0–100, mostrato come basso/normale/alto): sale con vittorie, minuti giocati, rinnovi e bonus; scende con sconfitte, panchina, tagli di compagni amati, promesse mancate (ruolo promesso in free agency).
- **Effetti**: piccolo modificatore a prestazioni e crescita; morale basso a lungo = richieste di cessione in Inbox, calo forma, rischio eventi negativi. Morale alto = squadra che rende sopra gli attributi nelle partite tirate.
- **Leve del manager**: rotazioni eque, rinnovi tempestivi, bonus vittoria, head coach forte, non promettere ruoli che non mantieni. Niente pulsante "motiva": il morale si costruisce con le decisioni.
- **Pagina**: indicatore morale squadra in Home, morale individuale in Rosa/scheda giocatore, cause principali scritte in chiaro ("in panchina da 4 settimane").

### Infortuni veri
- **Rischio** in partita e allenamento: da intensità allenamento, carico/minuti, età, attributo fisico, personalità (chi gioca sopra le righe si fa male di più), medico e centro medico.
- **Gravità e tempi**: lieve (in dubbio, 1 settimana), medio (2–4 settimane), grave (stagione finita). Tempi stimati con margine: il medico bravo sbaglia meno la stima.
- **Decisioni**: farlo giocare non al 100% (prestazione ridotta, rischio ricaduta), promuovi dalla practice squad, firma d'emergenza dalla lista svincolati fuori finestra. Infortunio grave = evento che interrompe Continua.
- **Pagina**: lista infortunati in Home/Rosa con tipo, settimane stimate, stato (fuori / in dubbio / rientro graduale); avviso in Tattiche se un titolare è in dubbio.

### Personalità dei giocatori
- **Tratti** (1–2 per giocatore, visibili in scheda): Leader, Professionista, Talento ribelle, Freddo, Emotivo, Instancabile, Fragile, Uomo spogliatoio. Nati con la generazione e col draft, non si comprano a parte.
- **Effetti concreti**: Leader alza il morale dei compagni; Professionista cresce regolare e si infortuna meno; Talento ribelle rende a picchi, morale instabile, eventi in Inbox; Emotivo cala dopo errori/sconfitte; Fragile più infortuni. Lo scouting draft può intravedere i tratti ("sembra un leader") con incertezza.
- **Colore testuale**: le notizie e la cronaca citano i tratti ("il leader Ferri raduna la squadra"), le decisioni in Inbox nascono dai tratti. Niente gestione separata: la personalità si legge e si tiene conto in formazione, rinnovi e tagli.

### Notizie di lega
- **Feed notizie** in Home/Inbox: risultati e sorprese, infortuni importanti, scambi CPU, bust/steal del draft, record, premi, cambi staff, cantieri stadio, malcontenti. Le notizie importanti della tua squadra diventano decisioni in Inbox; il resto è lettura.
- **Memoria storica**: classi draft riviste con voti veri, record di lega/squadra, albo campioni. La lega ricorda: è quello che rende una dinastia una storia.
- **Tono**: brevi, testuali, generate dai dati veri della simulazione — mai notizie inventate scollegate dai numeri.

### Esplicitamente fuori
- **Giovanili/vivaio: no.** I giovani entrano solo dal draft; un vivaio farebbe perdere senso al draft (decisione Riccardo).
- **Meteo: no.** Niente pioggia/vento a modificare partite e affluenza.
- **Rivalità storiche: no.** Le partite di cartello esistono per classifica e playoff, senza sistema rivalità dedicato.
- **Hall of Fame e numeri ritirati: no.** La memoria storica sta nelle notizie e nei record.
- **Conferenze stampa: no.** Le decisioni passano dall'Inbox, non da risposte a scelta multipla ai giornalisti.

## Mercato e finanze
- **Budget libero** (decisione Riccardo): niente salary cap rigido. Stipendi, bonus firma ed entrate muovono il bilancio; puoi spendere forte se hai cassa, ma se vai in rosso scattano conseguenze (interessi, blocco firme, svendita). Il freno è economico, non regolamentare.
- **Free agent in finestre** (vedi timeline offseason): fuori finestra niente firme libere, solo emergenze infortuni da una lista corta di svincolati. Dentro la finestra fai offerte e avanzi con **Continua**: il giocatore sceglie in base a soldi, ruolo promesso e forza della squadra, le CPU competono — niente aste infinite, decisione entro pochi giorni di gioco.
- **Scambi con CPU**: giocatori + **scelte draft presenti e future** (vedi sotto), valutazione AI trasparente, niente trattative infinite.
- **Draft annuale da 5 round**: vedi sezione dedicata sotto — è il cuore del costruire la dinastia.
- **Entrate e uscite**: vedi sezione "Finanze in dettaglio" sotto — biglietti, merchandising, premi piazzamento/playoff, sponsor e diritti TV di lega, ristoranti/bar dello stadio; costi di stipendi, staff, manutenzione e strutture.
- Stadio **visuale e costruibile a tribune**: editor dall'alto con 4 lati + 4 angoli, tribune a livelli/anelli, servizi per tribuna; capienza calcolata dalle tribune scelte, non da un livello astratto (vedi capitolo Stadio).

## Finanze in dettaglio
**Budget libero** (decisione Riccardo): niente salary cap rigido. Spendi finché hai cassa; se vai in rosso scattano interessi, blocco firme e rischio svendita. Il freno è il bilancio, non un tetto regolamentare.

### Incassi
| Voce | Come funziona |
|---|---|
| **Biglietti** | Ogni partita in casa: prezzo biglietto (lo imposti tu) × spettatori. Affluenza da capienza stadio, risultati, reputazione e avversario. Prezzo troppo alto = stadio vuoto; troppo basso = tutto esaurito ma soldi lasciati sul tavolo |
| **Merchandising** | Maglie e gadget: cresce con tifoseria, vittorie, stelle in rosa e logo/popolarità. Negozio stadio potenziabile |
| **Premi piazzamento e playoff** | A fine stagione: premio per posizione in classifica, bonus per ogni turno playoff superato, premio grosso per il titolo |
| **Sponsor** | Sponsor principale stagionale a scelta tra offerte (soldi sicuri vs bonus legati a risultati/playoff); rinnovo ogni offseason |
| **Diritti TV di lega** | Quota uguale per tutte le 10 squadre a inizio stagione + bonus per partite di cartello/playoff: tiene viva anche chi perde |
| **Ristoranti e bar dello stadio** | Strutture costruibili/potenziabili (vedi sotto): incasso a ogni partita in casa, proporzionale a spettatori e livello |

### Costi
| Voce | Come funziona |
|---|---|
| **Stipendi giocatori** | Contratti annuali pagati a rate settimanali; bonus firma subito; dead money se tagli un veterano |
| **Staff** | Head coach, coordinatori, scout: stipendi settimanali |
| **Manutenzione stadio/strutture** | Costo settimanale crescente con capienza e livelli strutture |
| **Costruzione/potenziamento** | Costo una tantum per capienza, comfort, ristoranti/bar, negozio, strutture allenamento; lavori in offseason |
| **Mercato** | Bonus firma free agent, eventuali costi scambio |
| **Interessi** | Solo se bilancio in rosso |

## Capitolo stadio: personalizzazione
**Risposta breve: molta personalizzazione, ma leggibile.** Lo stadio ha una **pagina Stadio separata** (menu Altro su mobile, sidebar su desktop): la pagina Finanze mostra solo riepilogo costi/incassi e rimanda lì. Ogni struttura si potenzia a **livelli 0–5**, con effetto, costo, manutenzione e tempo lavori scritti in chiaro prima di confermare. Niente micro-gestione di singoli chioschi o seggiolini: poche scelte grandi, conseguenze visibili.

### Identità (gratis, cosmetica o quasi)
- **Nome stadio**: lo scrivi tu all'avvio carriera e puoi cambiarlo in offseason (es. "Waves Arena"). Opzione **naming sponsor**: uno sponsor paga ogni stagione per mettere il suo nome allo stadio — soldi veri contro identità, scelta tua, rinnovabile/rifiutabile.
- **Colori e logo**: seggiolini, insegne e maxi schermo usano colori/logo squadra scelti all'avvio; se cambi identità da Impostazioni, lo stadio si adegua. Solo estetica e un piccolo bonus morale/tifosi se nome e identità restano stabili negli anni (tradizione).
- **Manto e copertura** (scelta semplice): erba naturale / sintetico / tetto retrattile come potenziamento alto della struttura principale — effetto su infortuni e comfort, non decorazione libera.

### Editor visuale tribune (il cuore dello stadio)
Lo stadio si **vede e si costruisce dall'alto**: anteprima SVG/Canvas con campo al centro, **4 lati** (Nord, Sud = lati lunghi; Est, Ovest = curve/fondi) e **4 angoli**. Tocchi un settore e decidi cosa metterci; anteprima, capienza, costi e tempi si aggiornano in tempo reale prima di confermare il progetto. Niente numeri astratti: vuoi 30.000 posti? Aggiungi tribune finché il contatore dice 30.000.

**Per ogni settore (8 in totale) scegli il tipo di tribuna:**
| Tipo | Posti indicativi | Carattere |
|---|---|---|
| Nessuna tribuna | 0 | Lato aperto: economico, atmosfera da campetto, maxischermo visibile |
| Tribuna scoperta | lato lungo 6.000 · fondo 4.000 · angolo 1.000 | Base, costo basso, comfort minore |
| Tribuna coperta | lato lungo 9.000 · fondo 6.000 · angolo 1.800 | Tetto, comfort, prezzo biglietto più alto sostenibile |
| Doppio anello | lato lungo 13.000 · fondo 9.000 · angolo 2.800 | Due anelli sovrapposti: da grande club, costo e manutenzione alti |

**Servizi per tribuna** (ognuno attivabile sul singolo settore, con costo e incasso propri): **bar** (incasso base per spettatore di quel settore), **ristorante/hospitality** (incasso alto, rende soprattutto su tribune coperte/doppio anello), **negozio merch** (vendite, meglio vicino all'ingresso principale). Così la tribuna Sud può essere quella popolare con bar, la Nord quella VIP con ristorante.

**Vincoli e regole semplici:**
- **Simmetria libera ma consigliata**: puoi fare uno stadio asimmetrico (una tribuna enorme e tre lati aperti, stile inglese). Simmetria e angoli chiusi danno bonus atmosfera/fattore campo e sbloccano il tetto completo; l'asimmetria costa meno e cresce per gradi.
- **Angoli solo con lati adiacenti presenti**: niente angolo sospeso nel vuoto; chiudere gli angoli aumenta capienza e rumore.
- **Un cantiere grande alla volta**: aggiungere/rialzare una tribuna è lavoro grande (una stagione, quel settore chiuso o a capienza ridotta); servizi e comfort sono lavori piccoli in offseason.
- **Progetto prima di spendere**: nell'editor provi liberamente (preset rapidi: Piccolo, Equilibrato, Grande, Asimmetrico), vedi capienza totale, costo costruzione, manutenzione extra, incasso stimato e tempo lavori; confermi solo il progetto finale, pagabile a rate.
- **Crescita per gradi**: parti con 2 tribune laterali (~16.000), aggiungi i fondi quando riempi, chiudi gli angoli, poi secondo anello. Ogni espansione è una decisione visibile, non un +1 in tabella.
- Le CPU hanno stadi disegnati con la stessa logica (forme diverse per personalità: catino chiuso, stadio asimmetrico storico, arena moderna) e li espandono negli anni.

### Strutture potenziabili (livelli 0–5)
| Struttura | Effetto di gioco | Note |
|---|---|---|
| **Tribune / capienza** | La capienza **nasce dalle tribune** che metti nell'editor visuale (lati, angoli, anelli): da ~12.000 con sole tribune laterali a ~60.000 con anello completo doppio. Più posti = più biglietti potenziali | Rende solo se riempi: una squadra perdente in uno stadio enorme paga manutenzione e sembra vuota. Ogni tribuna è un cantiere (vedi sotto) |
| **Comfort / ospitalità** | Affluenza più alta a parità di prezzo, prezzo biglietto sostenibile più alto, skybox per sponsor | Dal livello 3 sblocca pacchetti hospitality: incasso stabile anche con avversari deboli |
| **Ristoranti e bar** | Incasso per spettatore a partita in casa: livello 0 chioschi base, poi bar, ristoranti, area food premium | Moltiplica gli spettatori presenti: con stadio vuoto rende poco. Sinergia con comfort |
| **Negozio merchandising** | Moltiplica vendite maglie/gadget, soprattutto dopo vittorie e con stelle in rosa | Livelli alti sbloccano collezioni speciali (playoff, anniversari) con picchi di incasso |
| **Parcheggi e trasporti** | Affluenza famiglie/trasferta, piccolo incasso parcheggio, meno "stadio scomodo" nelle notizie | Effetto modesto ma economico: buon primo investimento |
| **Maxi schermo e show** | Morale tifosi, atmosfera = piccolo vantaggio campo in casa, sponsor più ricchi | Livello alto: show pre-partita, bonus affluenza nelle partite di cartello |
| **Centro allenamento** | Crescita giovani più rapida, allenamento più efficace, forma più stabile | Non è nello stadio ma nella stessa pagina Strutture: è l'investimento sportivo, non commerciale |
| **Centro medico** | Infortuni più rari e recuperi più rapidi, valutazioni più precise sui tempi di rientro | Costoso da mantenere: lo paghi anche quando nessuno si fa male |

### Effetti incrociati (perché le scelte contano)
- **Incassi**: biglietti = capienza × affluenza (risultati, prezzo, comfort, parcheggi, show); ristorazione e merch moltiplicano gli spettatori presenti. Costruire commerciale senza vincere = manutenzione senza pubblico.
- **Morale e fattore campo**: stadio pieno, comfort e maxi schermo danno un piccolo vantaggio in casa e morale tifosi; stadio mezzo vuoto o lavori in corso lo riducono.
- **Allenamento e infortuni**: centro allenamento = crescita; centro medico = prevenzione/recupero. Sono l'alternativa "sportiva" agli investimenti commerciali.
- **Rendimenti decrescenti**: ogni livello costa più del precedente e rende un po' meno in proporzione; il livello 5 è un obiettivo da dinastia, non la prima mossa.

### Costi e tempi di costruzione
- Ogni livello: **costo costruzione una tantum + manutenzione settimanale** crescente, mostrati prima della conferma insieme all'incasso stimato ("si ripaga in circa X stagioni se riempi all'80%").
- **Lavori piccoli** (ristoranti/bar, negozio, parcheggi, maxi schermo, comfort): completati in **offseason**, pronti alla Week 1.
- **Lavori grandi** (capienza, tetto, centro allenamento/medico livelli alti): durano **una stagione**; durante i lavori capienza ridotta o struttura vecchia ancora attiva a livello inferiore, e la notizia entra in Inbox. Puoi avere **un solo cantiere grande alla volta**.
- Pagamento a rate possibile per i lavori grandi: interessi chiari, niente trappole. Se vai in rosso, i cantieri si fermano.
- Le CPU potenziano i loro stadi con la stessa logica semplificata: la lega cresce con te.

### Pagina Stadio
- Scheda identità: nome stadio, sponsor naming, colori/logo, capienza attuale, affluenza media, incasso medio a partita.
- **Editor visuale dall'alto** (SVG/Canvas): campo, 4 lati + 4 angoli toccabili, tipo tribuna e servizi per settore, preset, contatori live di capienza/costo/manutenzione/incasso stimato, pulsante Conferma progetto.
- Griglia strutture restanti (comfort, parcheggi, maxi schermo, centro allenamento/medico): livello attuale (pallini 0–5), effetto, costo, manutenzione extra, tempo lavori, pulsante Potenzia con conferma e stima rientro.
- Cantieri in corso con avanzamento e data pronta; storico investimenti.
- La pagina Finanze tiene solo: incassi stadio per voce, manutenzione totale, link "Gestisci stadio".

### Bilancio settimanale e stagionale
- **Ogni settimana** (a ogni Continua che chiude la settimana): pagina Finanze mostra entrate/uscite della settimana — biglietti e ristorazione se hai giocato in casa, merch, quota sponsor/TV, stipendi, staff, manutenzione — e saldo.
- **Fine stagione**: riepilogo stagionale completo per voce, premi piazzamento/playoff, confronto con stagione precedente, previsione spese contratti in scadenza.
- **Pagina Finanze**: cassa attuale, bilancio settimana, bilancio stagione per voce, contratti in scadenza, prezzo biglietto impostabile, sponsor attivo e riepilogo stadio con link alla **pagina Stadio** separata.

## Timeline offseason
Decisione Riccardo: **niente seconda finestra free agent**. Una sola finestra principale dopo il draft, poi preseason.

| Passo | Cosa succede |
|---|---|
| **Fine stagione / playoff** | Finale, premi, ritiri, contratti in scadenza, ordine draft fissato (inverso alla classifica) |
| **Settimana draft** | Scouting con osservazioni limitate, poi **draft 5 round** (50 rookie), contratti rookie automatici |
| **Free agency** (unica finestra, 1 settimana) | Veterani in scadenza, svincolati e firme di prova: qui completi la rosa verso i 60 della preseason. Prezzi e concorrenza CPU |
| **Preseason** (2 settimane) | Rosa fino a **60**, 2 amichevoli testuali, valutazione rookie e firme di prova |
| **Tagli** | Rosa a **53** + practice squad max 8, poi Week 1 |

Prima stagione: rosa generata a 53, breve free agency di completamento e preseason, così la prima partita arriva in fretta; draft debutta dalla prima offseason.

## Scambi con scelte future
- Ogni squadra possiede le sue **5 scelte per anno**; negli scambi puoi offrire/chiedere scelte dell'anno in corso e dei **2 anni successivi** (es. "1ª scelta 2027 + 2ª scelta 2028 per il QB titolare"). Oltre i 2 anni no: troppo lontano per essere leggibile.
- **Registro scelte** nella pagina Mercato: per ogni anno vedi quali scelte hai, quali hai ceduto e a chi, quali hai incassato dalle CPU. Una scelta ceduta non si può cedere due volte, il gioco lo impedisce.
- **Valutazione CPU**: una scelta vale in base a round e posizione attesa (una 1ª scelta di una squadra debole vale molto più di una 1ª del campione). Le scelte future valgono **meno** di quelle presenti — sconto per attesa e incertezza, circa un round di valore per anno (una 1ª futura ≈ una 2ª attuale alta) — e la posizione attesa si stima dalla forza attuale della squadra che la cede.
- **Personalità CPU**: le squadre in ricostruzione accumulano scelte future e cedono veterani; quelle da titolo fanno il contrario. Così gli scambi con pick future nascono da soli, non solo su tua iniziativa.
- **Protezioni top-3 sulle 1ª scelte future (confermate da Riccardo)**: una protezione è una clausola di sicurezza quando cedi una scelta futura. Esempio top-3: cedi la tua 1ª scelta 2027 protetta top-3; se nel 2027 arrivi tra le peggiori 3 e la scelta è n.1-3, la scelta **resta a te** e l'altra squadra riceve invece la tua 1ª scelta 2028 senza protezione. Se la scelta è n.4-10, va all'altra normalmente. Serve a non regalare la scelta n.1 per uno scambio fatto un anno prima. Regola semplice e definitiva: solo 1ª scelte future, solo top-3, una per scambio, scritta in chiaro.
- **Freno anti-rovina**: non puoi cedere più di **2 prime scelte nei prossimi 3 anni** — niente ipotecare il futuro in una sera e ritrovarsi senza draft per anni. Le CPU rispettano la stessa regola.


## Il draft spiegato semplice
**Cos'è.** A fine stagione entra in lega una classe di giovani (rookie, 21–23 anni) generati dal gioco. Invece di comprarli sul mercato, le 10 squadre se li spartiscono a turno scegliendo uno alla volta: questo è il draft. È il modo principale per ringiovanire la squadra senza spendere milioni, ed è dove nascono le storie: il fenomeno preso al primo giro, la scommessa riuscita al quinto, il bidone pagato caro.

**Ordine di scelta inverso alla classifica.** Chi ha fatto peggio sceglie per primo, chi ha vinto il titolo sceglie per ultimo: così le squadre deboli si rinforzano e la lega resta equilibrata (è il sistema NFL). Esempio con 10 squadre: ultima in classifica = scelta n.1, campione = scelta n.10. Le scelte sono anche merce di scambio: puoi cedere la tua prima scelta a una CPU in cambio di un veterano pronto, o accumulare scelte future.

**I giri.** **5 round confermati da Riccardo** (10 squadre × 5 = 50 rookie a stagione, 5 scelte a squadra). Al 1° giro arrivano i talenti veri (QB franchise, pass rusher dominanti), al 2°–3° titolari solidi, al 4°–5° scommesse e profondità rosa. Cinque giri bastano per sentire il peso di ogni scelta senza trasformare il draft in una serata di lavoro.

**Scouting imperfetto.** Non vedi gli attributi veri dei rookie, ma stime con margine d'errore: "WR, velocità 16–19, mani 12–15, potenziale alto". Prima del draft hai un numero limitato di **osservazioni** da spendere sui prospetti che ti interessano per restringere la stima; uno scout migliore (staff) riduce l'errore. Risultato: scegli con informazioni parziali, come nella realtà — e ogni tanto la CPU lascia scivolare un fenomeno fino a te.

**Contratti rookie.** Chi drafti firma un contratto predefinito economico (4 anni, costo legato al giro: 1° giro più caro, giri bassi quasi gratis). Per qualche stagione hai un giocatore forte a basso costo sul budget: è così che si costruiscono le dinastie. Alla scadenza va rinnovato a prezzo pieno o lasciato partire.

**Bust e steal.** *Bust* = prima scelta che delude (attributi veri sotto la stima, crescita lenta, infortuni). *Steal* = scelta bassa che esplode e diventa stella. Il gioco li celebra nelle notizie ("Steal del draft: il DB scelto al 5° giro è titolare fisso") e a fine carriera si rivede la classe draft con i voti veri: memoria storica della lega.

**Come entra nel loop.** Fine stagione → playoff → **draft 5 round** → **free agency (unica finestra)** → **preseason con rosa fino a 60** (rookie + firme di prova riempiono i posti extra) → 2 amichevoli per valutarli in campo → **tagli a 53**: i rookie deludenti rischiano il taglio o la practice squad, quelli pronti restano. Così draft, mercato, preseason e tagli sono un unico arco narrativo ogni anno (timeline completa nella sezione Mercato).

**Scelte come merce di scambio.** Le scelte — anche **future**, fino a 2 anni avanti — si scambiano con le CPU insieme ai giocatori: vedi "Scambi con scelte future" nella sezione Mercato per valutazione, protezioni top-3 sulle prime scelte e freno anti-rovina.

## Tattiche e playbook
- **Identità offensiva**: Pass-heavy, Balanced, Run-heavy, West Coast, Verticale. **Difensiva**: Blitz aggressiva, Zone, Man coverage, Prevent.
- **Playbook**: percentuali run/pass per down e situazione (1° down, 3° e lungo, red zone, 2-minute drill), aggressività 4° down, ritmo (hurry-up o controllo cronometro).
- **Matchup**: ogni schema ha punti forti/deboli contro gli schemi avversari (sasso-carta-forbici leggibile, spiegato in chiaro: "la loro zone soffre i passaggi corti").
- Formazione: titolari per ruolo + rotazioni; giocatori fuori ruolo penalizzati.

## Lega e calendario
- **Lega finta da 10 squadre** (tu + 9 CPU con personalità diverse: ricca spendacciona, ricostruzione via draft, difensiva, ecc.), nomi e colori inventati. Il nome della tua lo scegli all'avvio carriera.
- **Calendario proposto: 18 giornate andata/ritorno** (ogni squadra incontra le altre 9 due volte, una in casa e una fuori: 18 partite, niente bye — semplice e simmetrico), poi **playoff a 6**: le prime 2 riposano il primo turno, quarti (3ª–6ª, 4ª–5ª), semifinali, finale. Alternativa più corta da valutare: 9 giornate sola andata + playoff a 6 (stagione da una serata). Consigliata l'andata/ritorno: con avanzamento manuale la lunghezza la decidi tu col ritmo di gioco.
- Classifica con tiebreaker chiari (scontri diretti, differenza punti), statistiche lega, MVP, rookie dell'anno, Pro Bowl simbolico.
- **Stagioni infinite** con invecchiamento, ritiri, draft: la dinastia si costruisce negli anni.
- Difficoltà: CPU più o meno furba in mercato e tattica; mai trucchi nascosti sui dadi.

## Simulazione partita testuale
- Motore **play-by-play**: ogni giocata genera testo ("3° e 7: lancio corto per il WR #88, completo, 9 yard, primo down!"), con orologio, down, posizione campo sempre visibili.
- Probabilità da attributi, schemi, forma, morale, personalità, infortuni in corso, fattore campo e staff.
- **Diretta testuale**: parte sempre a **x1** (decisione Riccardo), velocità cambiabile durante la partita tra **x1 / x2 / x3**, mai passaggio diretto al risultato finale.
- **Animazioni sui punti** (richiesta Riccardo): quando una squadra segna, la cronaca fa festa in piccolo — senza diventare un videogioco arcade. Ogni tipo di punteggio ha la sua animazione breve, nei **colori della squadra che ha segnato** (i tuoi colori scelti all'avvio, quelli CPU per gli avversari):
  - **Touchdown (+6)**: la più vistosa — banner "TOUCHDOWN!" coi colori squadra, pioggia leggera di coriandoli, riga di cronaca evidenziata.
  - **Field goal (+3)**: banner più sobrio "FIELD GOAL", pochi coriandoli.
  - **Safety (+2)** (esplicita e distintiva, richiesta Riccardo): non è un mini-touchdown — banner "SAFETY! +2" coi colori della **difesa** che segna, icona scudo/muro che "chiude" sul quarterback placcato in end zone (o palla uscita dall'end zone), effetto breve, secco e pesante, niente pioggia di coriandoli da festa: pochi frammenti a forma di scudo. La riga di cronaca dice in chiaro chi ha fatto la safety e che la squadra che ha subito deve calciare il free kick: punti alla difesa **e** palla che torna a chi ha segnato.
  - **Pick-six — intercetto ritornato in touchdown (+6)** (richiesta Riccardo): animazione speciale difensiva, diversa dal touchdown offensivo. Banner "PICK-SIX!" coi colori della difesa, pallone che cambia direzione e "vola" verso l'end zone opposta (traiettoria inversa rispetto alla giocata d'attacco), nome del difensore in evidenza nella cronaca ("INTERCETTO di Serra… ritornato in TOUCHDOWN!"), coriandoli pieni come un TD vero perché è un TD vero. Poi extra point/two-point come dopo ogni touchdown.
  - **Fumble return touchdown (+6)**: stessa famiglia dei touchdown difensivi, variante del pick-six con banner "FUMBLE RETURN TD!" e icona palla recuperata: così ogni TD della difesa è riconoscibile a colpo d'occhio e distinto da quello dell'attacco, senza inventare un'animazione nuova per ogni caso.
  - **Extra point (+1)** e **two-point conversion (+2)**: micro-animazione sul punteggio, niente coriandoli (o pochissimi per la two-point riuscita): sono la coda del touchdown, non devono rubare la scena.
  - **Punteggio animato**: il numero della squadra che segna sale contando (es. 17 → 23 → 24 con extra point) e fa un piccolo "pop" di scala/colore, così l'occhio va subito lì. Il punteggio resta sempre leggibile, anche a fine animazione.
- **Non rallentano il gioco**: le animazioni girano in parallelo alla cronaca e **non bloccano** l'avanzamento delle giocate. A **x3** si accorciano e si alleggeriscono (meno coriandoli, durata dimezzata). Se segnano due volte ravvicinate, la seconda animazione sostituisce la prima, senza code.
- **Accessibilità e controllo**: rispettano **`prefers-reduced-motion`** (niente coriandoli né movimenti: solo cambio punteggio e banner statico) e sono **sempre visibili** (niente check per spegnerle, decisione rifinitura grafica 2026-12-19). L'informazione non è mai solo animazione: testo di cronaca e punteggio dicono sempre cosa è successo.
- Box score finale: yard pass/corsa, TD, intercetti, sack, voti singoli.
- Motore deterministico con seed: stessa partita = stesso esito, testabile e bilanciabile. Niente "il gioco bara": le probabilità si possono mostrare in trasparenza.

## Single player prima, multiplayer dopo
- **Fase 1 — Single player vs CPU**, salvataggio locale nel browser (o export/import file). Zero server, zero costi, zero account.
- **Fase 2 — Multiplayer asincrono** (solo se il single diverte): leghe con amici, una partita a settimana, mercato tra umani. Richiede backend (account, database, anti-cheat, moderazione): è un altro progetto, da decidere dopo con costi chiari.
- Mai pay-to-win: se un giorno ci fosse multiplayer, niente acquisti che alterano la competizione.

## Grafica e interfaccia: menu con più pagine
- **Testuale pulita stile app sportiva**: tabelle leggibili da cellulare, colori squadra, badge ruolo, barre attributi. Niente 3D, niente sprite.
- **Non tutto in una pagina** (decisione Riccardo): ogni area ha la sua pagina, raggiungibile da menu. La Home mostra solo l'essenziale e rimanda alle pagine di dettaglio.
- **Navigazione mobile**: barra inferiore con 5 voci principali (Home, Rosa, Partita, Lega, Altro) + pulsante **Continua** sempre visibile; "Altro" apre il menu completo. Target toccabili ≥44px, safe-area.
- **Navigazione desktop**: sidebar sinistra con tutte le pagine, contenuto centrale largo, Continua in alto a destra.
- Dark/light, caratteri grandi, informazioni base in superficie, dettaglio sotto.

### Architettura pagine
| Pagina | Scopo | Contenuto |
|---|---|---|
| **Home / Inbox** | Capire in 10 secondi cosa serve ora | Prossima partita, decisioni aperte inbox, Continua, morale squadra, notizie di lega, avvisi infortuni/finanze |
| **Rosa** | Gestire i 53 (60 in preseason) | Viste per reparto, attributi, forma, morale, personalità, infortuni, contratti, tagli, practice squad, scheda giocatore |
| **Tattiche / Playbook** | Preparare la partita | Formazione titolari/rotazioni, identità offensiva/difensiva, percentuali per situazione, 4° down, matchup avversario |
| **Allenamento** | Far crescere la squadra | Focus settimanale, intensità, staff (HC/coordinatori/scout/medico), progressi giovani, rischio infortuni |
| **Mercato** | Rinforzare la rosa | Finestra free agent e suo stato, scambi CPU con scelte future, registro scelte per anno, draft/scouting, offerte in entrata/uscita |
| **Finanze** | Tenere i conti in ordine | Cassa, bilancio settimanale/stagionale per voce (biglietti, merch, premi, sponsor/TV, ristoranti/bar), stipendi/staff/manutenzione, prezzo biglietto, riepilogo stadio |
| **Stadio** | Personalizzare e far rendere casa tua | Editor visuale dall'alto: 4 lati + 4 angoli, tribune scoperte/coperte/doppio anello, servizi per tribuna, capienza e costi calcolati live; più nome/naming, comfort, parcheggi, maxi schermo, centro allenamento/medico |
| **Calendario / Classifica** | Seguire la lega | 10 squadre, 18 giornate A/R, playoff a 6, risultati, tiebreaker |
| **Partita / Cronaca** | Vivere la gara | Diretta testuale play-by-play, punteggio/down/orologio, piccole animazioni sui punti (TD offensivo/FG/**safety**/**pick-six e fumble return TD**/extra/two-point), scelte chiave, box score finale |
| **Statistiche** | Leggere la stagione | Statistiche squadra/giocatori, leader lega, record, premi |
| **Impostazioni** | Controllare il gioco | Nome/colori/logo squadra, velocità cronaca x1/x2/x3, animazioni punti sì/no, difficoltà, salvataggio export/import, tema |

Regola anti-affollamento: ogni pagina risponde a una sola domanda; la Home non duplica le pagine, le riassume con link.

## Licenze
- **Niente NFL, niente Dolphins, niente giocatori veri**: nomi squadre, giocatori, lega e trofeo inventati. Colori aqua/arancio ispirati a Miami sì, marchi e nomi no.
- Nomi giocatori generati proceduralmente (liste nomi/cognomi generici).

## Tecnologia
- **Vanilla JavaScript + HTML/CSS**, motore di simulazione puro e testabile, dati in JSON, salvataggio `localStorage` + export/import.
- Hosting gratuito **GitHub Pages** (deploy automatico, niente FTP). AlterVista possibile ma senza vantaggio per un gioco statico.
- Se arriva il multiplayer: backend leggero separato (da valutare allora, con costi espliciti prima di partire).

## Struttura del codice (alberatura consultabile)
Regola di Riccardo: codice strutturato bene fin dall'inizio, facile da consultare se serve intervenire. Niente file unico gigante, niente cartelle misteriose: dal nome di una cartella o di un file si capisce subito cosa contiene.

```
football-manager/            # nome repo da decidere
├── index.html               # ingresso unico, menu multipagina
├── manifest.json            # PWA installabile
├── service-worker.js        # offline
├── README.md                # cos'è il gioco, come avviarlo, mappa cartelle
├── assets/
│   ├── css/                 # style.css + fogli per area (rosa.css, partita.css…)
│   ├── img/                 # loghi generati, icone PWA
│   └── README.md
├── src/
│   ├── engine/              # regole e simulazione: nessuna grafica qui
│   │   ├── match-engine.js      # simulazione play-by-play con seed
│   │   ├── play-calling.js      # scelta giocata da playbook/matchup
│   │   ├── player-growth.js     # crescita, invecchiamento, forma
│   │   ├── morale.js            # morale individuale/squadra, spogliatoio
│   │   ├── injuries.js          # rischio, gravità, recuperi, ricadute
│   │   ├── staff.js             # HC, coordinatori, scout, medico
│   │   ├── news.js              # notizie lega generate dai dati
│   │   ├── training.js          # allenamento settimanale
│   │   ├── draft.js             # ordine, scelte, scouting, protezioni
│   │   ├── market.js            # free agent, scambi, valutazione CPU
│   │   ├── finances.js          # budget libero, entrate/uscite
│   │   ├── stadium.js           # tribune per settore, capienza, cantieri, effetti incassi/morale
│   │   ├── calendar.js          # 18 giornate A/R, playoff a 6
│   │   └── README.md
│   ├── data/                # dati statici e generazione contenuti
│   │   ├── names.js             # nomi/cognomi generici giocatori
│   │   ├── teams.js             # 9 squadre CPU, personalità, colori/loghi
│   │   ├── logos.js             # set loghi scegliibili all'avvio
│   │   ├── attributes.js        # attributi per ruolo, scale 1–20
│   │   ├── personalities.js     # tratti giocatore: leader, ribelle, fragile…
│   │   └── README.md
│   ├── state/               # stato partita e salvataggi
│   │   ├── game-state.js        # stato carriera: lega, rosa, finanze, inbox
│   │   ├── save-load.js         # localStorage/IndexedDB, slot, export/import
│   │   ├── advance.js           # pulsante Continua, eventi, inbox
│   │   └── README.md
│   ├── ui/                  # solo presentazione: legge lo stato, non decide regole
│   │   ├── app.js               # avvio, routing tra pagine, menu
│   │   ├── components/          # pezzi riusabili: tabella rosa, badge ruolo, card
│   │   ├── pages/               # una pagina del menu = un file
│   │   │   ├── home-inbox.js
│   │   │   ├── roster.js
│   │   │   ├── tactics.js
│   │   │   ├── training-page.js
│   │   │   ├── market-page.js
│   │   │   ├── finances-page.js
│   │   │   ├── stadium-page.js    # pagina Stadio: editor visuale tribune (SVG), cantieri
│   │   │   ├── league.js        # calendario + classifica
│   │   │   ├── match.js         # cronaca testuale x1/x2/x3 + animazioni punti
│   │   │   ├── stats.js
│   │   │   └── settings.js
│   │   └── README.md
│   └── utils/               # aiutanti generici: random con seed, formattazione
├── tests/                   # test automatici, specchio di src/engine
│   ├── match-engine-test.js
│   ├── draft-test.js
│   ├── market-test.js
│   └── README.md            # come lanciarli
└── docs/                    # documentazione di progetto
    ├── proposta.md          # questa proposta, aggiornata
    ├── regole-gioco.md      # regole in linguaggio semplice
    └── decisioni.md         # registro decisioni Riccardo con data
```

**Convenzioni**
- **Un modulo, una responsabilità**: se un file fa due mestieri, si divide. Obiettivo indicativo max ~300 righe a file; oltre, si spezza.
- **Separazione netta**: `engine/` calcola, `ui/` mostra, `state/` conserva, `data/` fornisce contenuti. La UI non contiene regole di gioco; il motore non sa nulla di HTML. Così un bug in cronaca si cerca in `engine/match-engine.js`, uno in classifica in `ui/pages/league.js`.
- **Nomi file in inglese tecnico, chiari e coerenti** (`match-engine.js`, non `motore2.js`); testi del gioco e commenti in italiano.
- **README in ogni cartella**: 5 righe — cosa contiene, cosa non deve contenere, file principali. Chi apre il repo capisce la mappa senza leggere codice.
- **Test accanto alle regole**: ogni modulo `engine/` ha il suo test in `tests/` con lo stesso nome; bilanciamento verificato su migliaia di simulazioni con seed.
- **Niente build, niente framework**: moduli JavaScript nativi (`type="module"`), apri `index.html` o GitHub Pages e gira. Consultabile anche senza strumenti.
- **Decisioni registrate** in `docs/decisioni.md`: ogni scelta di Riccardo con data, così non si ridiscute ciò che è già deciso.

## Fasi MVP
1. **Gate 0 — scelte tue**: nome gioco/lega, calendario. (Già deciso: lega 10, rosa 53/60 preseason, nome/colori/logo all'avvio, avanzamento manuale, menu multipagina, draft 5 round con scelte future e protezione top-3 sulle 1ª future, una sola finestra free agent, cronaca fino a x3, budget libero.)
2. **Motore partita**: due squadre generate, play-by-play testuale credibile e divertente da leggere. Se la cronaca non diverte, si corregge qui a costo zero.
3. **Gestione base**: avvio carriera con nome squadra, preseason 60→53 con tagli/practice squad, rosa/attributi/personalità, formazione, playbook, allenamento con staff, morale/spogliatoio, infortuni veri, notizie di lega, avanzamento manuale con inbox, classifica, stagione completa vs CPU.
4. **Mercato e finanze**: finestra free agent unica, scambi CPU con scelte future, draft 5 round, budget libero, stadio.
5. **Rifinitura**: bilanciamento, record storici, PWA offline. (Staff, morale, infortuni, personalità e notizie non sono rifinitura: entrano nella gestione base.)
Ogni fase su branch, tu provi e approvi, merge solo su tuo ok — come SeguiLonda, e restiamo in piccolo: una novità per fase.

## Rischi
- **Scope**: Hattrick è enorme; noi ne prendiamo l'anima, non le dimensioni. Regola: se una feature non cambia le decisioni del manager, non entra.
- **Bilanciamento**: attributi/schemi devono contare senza rendere le partite scontate. Seed + test automatici su migliaia di simulazioni.
- **Ritmo**: con avanzamento manuale la stagione lunga non è un problema di attese ma di decisioni: 18 giornate devono restare leggere (poche scelte a settimana, formazione automatica). Se annoia, si passa alla sola andata da 9.

## Domande per Riccardo
1. Nome del gioco e della lega finta? (es. "Quarto Down Manager", "End Zone Tycoon"…)
2. La tua squadra: colori aqua/arancio stile Miami con nome inventato, o identità tutta nuova?
3. Calendario: 18 giornate andata/ritorno (consigliato) o 9 sola andata?
4. Loghi all'avvio: set generato da scegliere (consigliato) — quanti stili vuoi vedere, 6 o 12?
