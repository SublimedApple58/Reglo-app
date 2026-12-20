# Piano UI 002 — Agenda web v3, riprogettata da zero

Brief: `/tmp/hiro-anteprime/web-v2/agenda-v3/brief.md` (20/12/2026). Worktree `reglo-worktrees/web-v2`, branch `feat/web-ui-v2`. Il v2 (piano 001) era un rivestimento: qui si rifà l'Agenda come prodotto nuovo, con il linguaggio di Aula e della sala quiz. Niente codice di produzione finché Hiro/Tiziano non approvano le anteprime.

## Obiettivo
Un'Agenda che il titolare usa più in fretta di oggi (creare, spostare, gestire guide), fluida, con il linguaggio di Aula e della sala quiz, e senza perdere nessuna funzione.

## Fasi
1. **Inventario e studio**: tutte le funzioni di oggi (sotto) e cosa rende diverse Aula e la sala quiz.
2. **Anteprime HTML a 1440**: settimana con istruttori, toolbar e filtri, creazione, dettaglio con azioni, form lungo col piede fisso (più annullamento). **STOP per l'approvazione.**
3. **Fondamenta Agenda v3**: token e kit di Aula portati nella web app (tipografia, fogli, pannello laterale, campi «riga che apre»), senza toccare le altre pagine.
4. **Griglia**: settimana a matrice istruttori × giorni, giorno a corsie orizzontali, zoom fra le due, ora attuale, festivi, note del giorno, riga esami.
5. **Pannello laterale**: dettaglio guida, esame (esito, esaminatori), gruppo, blocco annullato, sposta (bozza in griglia).
6. **Creazione**: trascina/clicca → bozza grigia + pannello «Nuova guida» (tutti i tipi del «+»), prenotazione multipla, avvisi e conflitti.
7. **Toolbar, filtri, ricerca, menu «…»**: foglio Filtri alla Airbnb (assorbe Visualizzazione), stampa, legenda, festivi, fuori disponibilità, varianti consorzio/sola lettura.
8. **Rifinitura**: registrazione delle transizioni col bundle di produzione, 390 px, test, ship staging.

(Fasi 3–8 da confermare dopo le anteprime.)

## Inventario (funzioni di oggi, nessuna deve sparire)
Ancore in `components/pages/Autoscuole/AutoscuoleAgendaPage.tsx` (AAP).
- **Viste** (AAP:577, 4945, 5620): Settimana (giorni × colonne istruttore; «Classica» o «7 giorni da oggi»), Giorno (una colonna per istruttore); telefono apre Giorno. Consorzio: colonne per Istruttori/Veicoli («Senza mezzo»), selettore Consorzio/Autoscuola. Frecce ±7/±1, «Oggi», link `?date=` e `?guideRequestId=`. Apertura all'ora attuale/colonna di oggi, segue bozze e guide create. Linea dell'ora. Altezza righe (zoom, salvata), schermo intero. Testata giorno con nota del giorno e festivo (tasto destro → nota). Festivo in vista giorno con «Rimuovi festivo». Riga esami fissa.
- **Blocchi** (AAP:5263, 5859, 8505–8730): guida (nome, poi orario, patente/veicolo, colleghi, tipo moto, nota a righe intere; megafono «mai aperto l'app»; nota completa al passaggio); stati Programmata/Confermata/In corso/Presente/Completata/Assente/Proposta/In attesa/Rifiutata/Annullata/Occupato/Da confermare; gruppo / gruppo moto; esame (nella colonna di ogni accompagnatore, senza orario solo in riga esami, «Nessun allievo»); eventi bloccanti (Malattia, Ferie, Lezione teorica, Pausa, Blocco, titolo libero); annullata non sostituita (`CancelledLessonBlock`: dettagli, «Assegna sostituto», «Togli dall'agenda», nota ufficio); bozze (neutra, multipla, ambra consorzio); fasce di disponibilità con menu luogo; corsie per sovrapposizioni. Colori da Aspetto (durata/patente, eccezioni, bordo automatico, mostra annullati, nome veicolo, colore e ordine colonne). Legenda.
- **Toolbar** (AAP:4205–4790): «…» (Legenda, Visualizzazione, Stampa, Schermo intero, Altezza righe); Visualizzazione (per, settimana, giorni visibili, orario visibile, Ripristina); Filtri (`filters/ToolbarFilters.tsx`: Istruttore, Veicolo, Tipo, Stato; salvati; «Rimuovi filtri»); Ricerca «Cerca in agenda…»; «+» (Appuntamento, Esame, Evento bloccante, Lezione teorica, Guida di gruppo, Nota del giorno, Segna/Rimuovi festivo); banner fuori disponibilità → `OutOfAvailabilitySheet`; Nota del giorno (`dialogs/DayNoteDialog.tsx`); Festivi (`dialogs/HolidayModal.tsx`, singolo/intervallo, cancella o tieni le guide).
- **Creazione** (AAP:4791, 6306, `dialogs/CreateEventPopover.tsx`): clic su slot → bozza + menu del «+» precompilato; la bozza si sposta cliccando o trascinando. Appuntamento: giorno, orario, durata, prenotazione multipla, auto/moto, tipo guida (moto), allievo, istruttore, veicolo, auto al seguito, moto aggiuntive, luogo, note; avanzamento automatico; avvisi (annullata in questo orario, veicolo non idoneo, auto al seguito, passato, senza crediti → «Prenota comunque»); «Crea guida / Crea N guide»; conflitto auto al seguito (`FollowCarConflictPane`). Esame (AAP:7622): giorno, orario, durata, accompagnatore, altri accompagnatori, esaminatori, allievi («Pronto»), note. Evento bloccante / teoria (AAP:7891): istruttore, data, ora, durata, titolo, descrizione, ricorrente N settimane; elimina singolo/tutti.
- **Dettaglio** (AAP:5372, 6034): popover con contatti, veicolo, luogo, moto, note, stato; Presente, Assente, Completa, Modifica, Gestisci gruppo, Annulla guida / Rimuovi dallo storico. `EditAppointmentDialog`: data/ora (sposta, niente passato), durata, istruttore con verifica disponibilità, veicolo, auto al seguito, moto aggiuntive, esito Presente/Assente (riaccredito), pagellino, tipo guida, luogo, note. Pannello esame (AAP:7280) + `ExamOutcomePanel` (Idoneo/Respinto per allievo, numero patente).
- **Altri**: `CancelAppointmentDialog` (tardiva: colpa allievo/autoscuola, «Decidi più tardi»; rimuovi dallo storico con ore e credito), `OutOfAvailabilitySheet` (motivo, Cancella/Mantieni), richiesta consorzio (Accetta, Rifiuta · Sposta), `ProposeSlotDialog`, `ExaminersField`, `CoInstructorPicker`, `AgendaPrintDialog` (Agenda o Solo esami, anteprima), `GroupLessonCreateDialog`, `GroupLessonManageDialog` (sposta, moto, capienza, partecipanti, segna tutti presenti, invita, annulla).
- **Non in Agenda oggi**: trascinare/allungare guide esistenti; `RescheduleAppointmentDialog` e `LessonPaymentTrail` (solo Allievi). Ruoli: nessuna differenza esplicita; `officeNotes` abilita note; varianti `readOnly`, `toolbarLocked`, `menu`, affiliata (`locked/`).

## Studio: Aula e sala quiz (catture in `/tmp/hiro-anteprime/web-v2/agenda-v3/studio/`)
- **Scala**: testo 17–18, titoli 32–40/600–700, righe alte 76 con filo. L'Agenda v2 usa 11–13 px ovunque: è un altro prodotto.
- **Aria**: colonna di 1104 px, margini 48, una cosa protagonista (card grande con 3D) poi righe calme.
- **Superfici**: due sole: card bianca con ombra morbida (toccabile) e righe a filo. Niente riquadri bordati, niente grigi di fondo.
- **Fogli**: centrati 560, raggio 24, X nuda in alto a sinistra, titolo 32 nel corpo, etichette 17/600, campo «riga che apre» alto 64 con chevron, segmentato grigio con indicatore bianco, CTA nera piena larga.
- **Bottoni**: 56 (grandi) / 44 (piccoli), raggio 12, nero #222, outline a filo, secondario grigio pieno.
- **Moto**: curva unica `cubic-bezier(.2,0,0,1)`, 200–300 ms, scala 0,96 → 1 in entrata, pressione 0,97.
- **Altezza fissa**: l'app sta in una schermata, scorre solo la zona del contenuto.

## Idea v3 (da anteprime)
- **Settimana = matrice istruttori × giorni** (come il multi-calendario host di Airbnb): una riga per istruttore, una colonna per giorno, guide come blocchi leggibili (ora + allievo) a colori pieni. Un clic su una cella zooma nella giornata.
- **Giorno = corsie orizzontali**: una corsia per istruttore, ore 7–21 in orizzontale; i buchi liberi si vedono a colpo d'occhio, trascinare in orizzontale cambia ora e in verticale istruttore.
- **Un solo pannello laterale** (440, ancorato a destra, come il calendario host Airbnb) per dettaglio, creazione, esame, sposta: l'agenda resta visibile e la bozza grigia si muove mentre compili. I campi sono righe che aprono una sotto-vista nello stesso pannello (niente tendine).
- **Fogli centrati alla Aula** solo per decisioni (annulla guida) e per i Filtri alla Airbnb (assorbono Visualizzazione).

## Stato
- **Fatto**: Fase 1 (inventario e studio). Fase 2: anteprime in `/tmp/hiro-anteprime/web-v2/agenda-v3/` (sorgente unica `src/agenda.html`, una copia per stato `agenda-<stato>.html`, catture `agenda-<stato>-1440.png`): week, day, filters, menu, create, detail, exam, examform, move, cancel. Interattive: segmentati trascinabili, zoom settimana → giorno al clic su una cella, pannello che scorre da destra con dissolvenza del contenuto, bozza grigia che segue il trascinamento su una corsia, fogli in scala 0,96 → 1, ricerca che si allarga.
- **In corso**: — (in attesa dell'ok di Hiro/Tiziano sulle anteprime).
- **Prossimo passo**: raccogliere le correzioni sulle anteprime; con l'ok, dettagliare le fasi 3–8 e partire dalla 3 (fondamenta) sul worktree `web-v2`.
- **Decisioni**:
  - Pannello laterale ancorato (440) invece di dialog per creazione, dettaglio, esame e sposta: la griglia resta visibile, la bozza si muove dal vivo, un solo posto per tutto. Fogli centrati solo per decisioni (annulla) e Filtri.
  - Settimana a matrice istruttori × giorni: la vista di oggi (giorni × colonne istruttore) a 1440 dà colonne da 80 px illeggibili.
  - Giorno a corsie orizzontali da 150 px l'ora con scorrimento orizzontale (a 80 px l'ora i nomi non si leggevano).
  - Visualizzazione (giorni, orario, tipo di settimana) dentro il foglio Filtri; strumenti rari nel menu «…» (nota del giorno, festivo, stampa, legenda, schermo intero, altezza righe).
  - Presenza mostrata solo dal giorno della guida in poi, con selettore vuoto finché non si segna («Presenza da segnare»).
  - Testo #222 sul lime (oggi, linea dell'ora), come da brief.
- **Aperte per Tiziano**: (1) trascinare/allungare guide esistenti oggi non esiste: nella v3 «Sposta» usa la bozza in griglia; vogliamo anche il trascinamento diretto? (2) la «Nota del giorno» resta sotto la data (è contenuto dell'utente, non un contatore): ok?
- **File toccati**: solo questo piano (anteprime in /tmp).
