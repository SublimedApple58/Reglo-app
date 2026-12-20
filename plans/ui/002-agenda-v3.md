# Piano UI 002 — Agenda web v3, riprogettata da zero

Brief: `/tmp/hiro-anteprime/web-v2/agenda-v3/brief.md` (20/12/2026). Worktree `reglo-worktrees/web-v2`, branch `feat/web-ui-v2`. Il v2 (piano 001) era un rivestimento: qui si rifà l'Agenda come prodotto nuovo, con il linguaggio di Aula e della sala quiz. Niente codice di produzione finché Hiro/Tiziano non approvano le anteprime.

## Obiettivo
Un'Agenda che il titolare usa più in fretta di oggi (creare, spostare, gestire guide), fluida, con il linguaggio di Aula e della sala quiz, e senza perdere nessuna funzione.

## Fasi
1. **Inventario e studio**: tutte le funzioni di oggi (sotto) e cosa rende diverse Aula e la sala quiz.
2. **Anteprime HTML a 1440** (due giri; il secondo con la griglia verticale a colonne-istruttore): settimana con istruttori, toolbar e filtri, creazione, dettaglio con azioni, form lungo col piede fisso (più annullamento). **STOP per l'approvazione.**
3. **Fondamenta Agenda v3**: token e kit di Aula portati nella web app (tipografia, fogli, pannello laterale, campi «riga che apre»), senza toccare le altre pagine.
4. **Griglia**: verticale a colonne-istruttore (giorno, settimana con tutti, settimana di un istruttore), colonna ore e intestazioni ferme, zoom fra le viste, trascina e allunga le guide, ora attuale, festivi, note del giorno, riga esami.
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

## Idea v3 (rivista il 20/12 dopo le risposte di Tiziano)
- **Vincolo fisso**: agenda VERTICALE, ore a sinistra e una COLONNA per istruttore (i clienti sono abituati così). La matrice istruttori × giorni e le corsie orizzontali del primo giro sono scartate.
- **Giorno**: una colonna per istruttore (minimo 184 px), ore 7–21 a 64 px l'ora con mezz'ora più tenue. Colonna delle ore e intestazioni (avatar + nome, niente sotto) restano ferme mentre si scorre in orizzontale e in verticale; ombra sfumata a destra quando c'è altro da scorrere. Con 7 istruttori a 1440 si scorre di poco.
- **Settimana con tutti**: un gruppo per giorno, dentro una sottocolonna per istruttore (minimo 92 px, avatar + nome di battesimo). Lo scorrimento orizzontale si aggancia all'inizio del giorno; l'etichetta del giorno (con la nota sotto la data) resta visibile finché il giorno è in vista. Si apre sul giorno di oggi. Blocchi compatti: nome abbreviato + ora d'inizio.
- **Settimana di un istruttore**: tocco sull'avatar in testata → un gruppo per l'istruttore e una colonna per giorno (180 px), la settimana intera senza scorrere; «Tutti gli istruttori» torna indietro. È la risposta a «tanti istruttori».
- **Passaggi**: tocco sulla data di un giorno → zoom nel Giorno da quel punto; segmentato Giorno/Settimana; solo opacity e transform (220–260 ms).
- **Trascinare e allungare le guide esistenti**: si prende il blocco, l'originale resta al suo posto sbiadito e una bozza grigia neutra lo segue con aggancio ai quarti d'ora, anche su un altro istruttore; il bordo inferiore cambia solo il cursore (niente maniglie) e allunga o accorcia. Al rilascio la bozza resta dov'è e il pannello chiede la conferma («Spostare la guida?» / «Cambiare la durata?»: Prima, Dopo, eventuale istruttore nuovo, avvisa l'allievo) con «Lascia com'era» e la CTA. Scorrimento automatico vicino ai bordi. Esami, gruppi, ferie e malattia non si trascinano (si gestiscono dal pannello).
- **Creare**: trascinare in giù su uno spazio vuoto disegna la bozza grigia; un clic semplice fa una bozza da un'ora. Poi il pannello «Nuova guida».
- **Un solo pannello laterale** (440, ancorato a destra) per dettaglio, creazione, esame, sposta e conferme; se il blocco toccato finisce sotto il pannello, la griglia scorre per mostrarlo.
- **Nota del giorno** sotto la data: nel Giorno sotto il titolo, nella Settimana accanto alla data del gruppo.
- **Fogli centrati alla Aula** solo per decisioni (annulla guida) e per i Filtri alla Airbnb (assorbono Visualizzazione).

## Stato
- **Fatto**: Fase 1 (inventario e studio). Fase 2, primo giro (righe per istruttore), scartato da Tiziano sulla vista principale. Secondo giro (20/12): sorgente `src/agenda.html` riscritta a griglia verticale (il primo giro resta in `src/agenda-v1-righe.html`), catture con `tools/shoot.mjs <stati>`: week, day, one, drag, resize, dropped, create, detail. Gesti provati con Playwright (`tools/gest.mjs`): trascina su altro istruttore, allunga di 45 min, disegna una guida nuova, zoom settimana → giorno; nessun errore.
- **In corso**: — (in attesa dell'ok di Hiro/Tiziano sul secondo giro).
- **Prossimo passo**: raccogliere le correzioni; con l'ok rifare sulla nuova griglia gli stati non toccati (filters, menu, exam, examform, cancel, move: le catture in cartella sono ancora del primo giro), poi dettagliare le fasi 3–8 e partire dalla 3.
- **Decisioni**:
  - Griglia verticale a colonne-istruttore (vincolo di Tiziano, 20/12).
  - Settimana con tutti = giorni × sottocolonne istruttore con scorrimento orizzontale agganciato ai giorni; in più la settimana del singolo istruttore per vederla tutta. A 1440 con 7 istruttori si vedono circa due giorni: è il prezzo delle colonne leggibili (sotto i 90 px i nomi non si leggono).
  - Trascinamento e allungamento confermati nel pannello invece di salvare al rilascio: niente modifiche per sbaglio, avviso all'allievo scelto lì. Alternativa da valutare con Tiziano: salvataggio al rilascio con «Annulla» per qualche secondo.
  - Pannello sopra la griglia (solo transform), non griglia che si restringe: restringerla ricalcolerebbe tutte le colonne a ogni fotogramma.
  - Pannello laterale ancorato (440) per creazione, dettaglio, esame e sposta; fogli centrati solo per decisioni e Filtri.
  - Visualizzazione dentro i Filtri; strumenti rari nel menu «…».
  - Presenza solo dal giorno della guida in poi, selettore vuoto finché non si segna.
  - Testo #222 sul lime (oggi, linea dell'ora); bozze sempre grigie, mai lime.
- **Aperte per Tiziano**: (1) spostamento e allungamento: conferma nel pannello (proposta) o salvataggio subito con «Annulla»? (2) la settimana del singolo istruttore (tocco sull'avatar) va bene come risposta ai tanti istruttori?
- **File toccati**: solo questo piano (anteprime in /tmp).
