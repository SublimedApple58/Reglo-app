# Appointments

## What it does
Full lesson/exam lifecycle: create, propose, confirm, check-in, complete, cancel, reschedule, reposition.

## Key files
- `lib/actions/autoscuole.actions.ts` — all appointment mutations (largest action file)
- `lib/autoscuole/lesson-policy.ts` — lesson type validation, time/day restrictions
- `lib/autoscuole/exam-priority.ts` — 14-day priority window before exam date
- `components/pages/Autoscuole/AutoscuoleAgendaPage.tsx` — web agenda UI (170KB)

## Densità agenda + zoom righe orarie (REG-394, 2026-08-25)
L'agenda era troppo estesa in verticale. Densità base ridotta da `BASE_PIXELS_PER_MINUTE` **1.6 → 1.2** (96px/h → 72px/h, stile Google Calendar: più ore/blocchi nello stesso spazio). Lo **zoom verticale** prima agiva solo in fullscreen: ora agisce **anche in vista normale** ed è **persistito** nelle preferenze agenda (`AgendaViewPrefs.zoom`, localStorage `reglo-agenda-view-prefs`, default 1, clamp `AGENDA_ZOOM_MIN` 0.7 – `AGENDA_ZOOM_MAX` 2.2, step 0.15). `agendaZoomFactor = agendaZoom` (non più gated su `isAgendaFullscreen`) ombreggia `PIXELS_PER_MINUTE`, quindi posizioni/altezze/drag/click/auto-scroll scalano insieme. Il controllo –/%/+ è sempre visibile in toolbar (prima solo in fullscreen); il testo dei blocchi continua a scalare col `--agenda-fs-scale` solo in fullscreen (in vista normale il testo resta costante, cambia solo l'altezza riga, come GCal). Tutto in `AutoscuoleAgendaPage.tsx`.

**REG-764 (2026-12-04)**: il minimo scende da 70% a **40%** (`AGENDA_ZOOM_MIN` 0.4: 70 → 55 → 40). Sotto i 25 px di altezza (`AGENDA_TINY_BLOCK_PX`) il blocco guida mostra una riga sola (il nome; in vista giorno anche lo stato) invece di righe tagliate a metà. A schermo intero testo e larghezza colonne non scalano sotto 0.7 (`AGENDA_FS_SCALE_MIN`). Nella colonna delle ore l'etichetta dell'ora piena sparisce quando ci finirebbe sopra l'ora corrente (`hourUnderNowLabel`); il blocco esame della vista giorno stringe il margine sotto i 36 px. Blocchi guida bassi: l'orario non si restringe più e la nota compare solo se entra una riga intera (settimana: sempre; giorno: nei blocchi compatti, fino a 56 px), altrimenti resta al passaggio del mouse. Vista giorno: sotto i 36 px solo il nome, fino a 44 px margine ridotto.

**REG-765 (2026-12-04)**: blocco guida della **vista giorno**. (1) Non c'è più il badge di stato («Completata», «Programmata»…): il nome dell'allievo prende tutta la riga; lo stato resta nella tinta del blocco e nel dettaglio che si apre al clic. Esame e gruppo, che stavano nello stesso badge, si riconoscono solo dalla tinta del blocco (viola, verde, arancio): sulla riga dell'orario c'è solo l'orario. (2) **Solo righe intere**: le righe visibili si calcolano dall'altezza del blocco (`takeRowDay`). Il nome c'è sempre; poi, in quest'ordine e finché entrano, orario, patente/veicolo, colleghi (REG-585), tipo moto, nota; la prima che non entra chiude la fila. Patente e veicolo senza riga propria vanno in coda all'orario («· B»). La nota che non entra resta al passaggio del mouse (guida da un'ora al 100%: nome, orario, patente). Le altezze nel conto sono quelle reali delle righe (`leading-tight`, `shrink-0`): se cambi un font o un margine lì, aggiorna i numeri. (3) **Blocchi istruttore bassi** (la pausa di 15 minuti dopo la guida, REG-484): sotto i 44 px una riga sola «Pausa · 11:00-11:15» invece di un riquadro vuoto; la pausa prende le righine grigie di `blockTint` come nella vista settimana.

## Blocco agenda — nota sul blocco + popover portale in hover (REG-397, 2026-08-25)
Quando una guida ha note collegate, il **testo della nota è scritto direttamente sul blocco** in agenda (niente icona separata — la prima versione con l'icona `StickyNote` si sovrapponeva alla campanella/altoparlante ed è stata scartata; scartata anche la seconda versione che espandeva l'altezza del blocco in hover). Comportamento attuale:
- **Collassato**: la nota riempie lo spazio residuo del blocco **multi-riga**, troncando con "…" **solo la parte che non ci sta**. Righe calcolate dallo spazio disponibile: `noteFillLines* = max(1, floor((height − headerPx*) / lineH))` con `headerPx*` stimato da nome/orario/patente/pill; la `<div>` nota usa `line-clamp-[var(--nl)]` con `--nl = noteFillLines*`. Il contenuto del blocco è dentro un wrapper `overflow-hidden h-full` così il blocco **non si deforma**.
- **Hover**: compare un **mini popover** (card navy `#1f2430`) con la **nota intera**, montato in **portale Radix** (`@radix-ui/react-popover`, `PopoverPrimitive.Root/Anchor/Portal/Content`) così **sborda fuori dalla colonna** senza essere tagliato dalle colonne vicine (larghezza `w-[260px]` settimana / `w-[300px]` giorno, `max-w-[80vw]`, `side="top" align="start"` + `collisionPadding`). Aperto/chiuso controllato da uno **stato React** `hoveredNoteId` settato da `onMouseEnter`/`onMouseLeave` del blocco (il blocco è anche `PopoverPrimitive.Anchor asChild` **dentro** `DropdownMenuTrigger asChild` — doppio Slot che compone trigger-click + anchor-hover sullo stesso `<button>`). Animazione **fade + scale** via `data-[state=open|closed]:animate-in/out fade zoom-95`. `pointer-events-none`, `onOpenAutoFocus` prevenuto; il blocco **non cambia dimensione**.
- Test note = `Boolean(item.notes?.trim())`, lo stesso dei popover di dettaglio; `item.notes` è già nel bootstrap agenda (`getAutoscuolaAgendaBootstrapAction`), nessuna modifica a query/serializzazione.
- Vista settimana (istruttori) `hasNotesInstr`/`noteTextInstr`/`noteFillLinesInstr`; vista giorno `hasNotesDay`/`noteTextDay`/`noteFillLinesDay`. Tutto in `AutoscuoleAgendaPage.tsx`. Nota: l'hover di un blocco con note aggiorna `hoveredNoteId` → re-render della pagina agenda (un solo blocco alla volta, accettabile).

## Web agenda — slot click (Google Calendar style, 2026-07-07)
Click su uno slot vuoto (entrambe le viste: istruttori-settimana e istruttori-giorno) → **blocco fantasma** da 1h sullo slot (neutro: bianco, bordo tratteggiato grigio, `renderSlotGhost`, motion pop-in/out) + popover (`slotMenu` state, portal su body) ancorato di fianco alla colonna all'altezza del fantasma, con data/ora dello slot (snap al blocco da 30', `Math.floor`) + istruttore quando la colonna è per-istruttore. Voci = stesse di "+ Nuovo": Appuntamento, Esame, Evento bloccante, Guida di gruppo (se abilitata) — ognuna apre il dialog già precompilato (giorno/ora/istruttore); il fantasma sparisce alla scelta. `GroupLessonCreateDialog` accetta `defaultTime`/`defaultInstructorId` per questo. Prima esisteva solo il click diretto → wizard Appuntamento (viste classica e istruttori-giorno) con un calcolo dell'offset che sbagliava l'orario quando la griglia era scrollata (`+ scrollTop - 40`); ora `clientY - rect.top` puro, corretto a ogni scroll. (La vista "Classica" a colonne-giorno è stata rimossa: l'agenda ha solo le viste a colonne-istruttore, settimana e giorno.) Chiusura: click fuori, Escape, wheel. Regola design: superfici nuove NEUTRE, niente fucsia dominante (preview approvata `~/Desktop/Reglo-Preview-Prenotazione-GCal.html`).

## Popover "Nuovo appuntamento" — comodità (2026-07-11)
- `CreateEventPopover` (condiviso con modifica guida): affordance di scroll (fade top/bottom + pill "Altri campi ▾"), ridimensionabile dal grip in basso a destra (rimbalzo all'apertura), default 600px × altezza naturale da top 250. Posizionamento smart: si affianca alla colonna del ghost (`[data-agenda-col-day]` che contiene `anchor.x`) sul lato con più spazio, gap 20px; l'anchor del menu slot punta al centro colonna.
- Auto-avanzamento form: campo compilato → scroll+focus sul prossimo obbligatorio vuoto (allievo → istruttore → veicolo; note escluse), delay 160ms per il focus-restore di Radix Select.
- **Preselezione istruttore alla scelta dell'allievo**: `assignedInstructorId` (già nel bootstrap) o in mancanza `lastInstructorId` (nuova query DISTINCT ON nel bootstrap: ultimo appuntamento passato non-cancelled per studente). La scelta dell'allievo VINCE sull'istruttore già impostato (es. colonna cliccata nella vista Istruttori); resta il corrente solo se l'allievo non ne suggerisce nessuno.

## L'agenda segue senza spostarti (REG-621, 2026-10-18)

Bozze (ghost dei form) e guide appena create vengono "seguite" dall'agenda, ma
solo quando serve: `revealDay` naviga **solo se il giorno non è già nel periodo
visibile**, `revealTime` scrolla **solo se il blocco non è già tutto in vista**.
Prima ogni follow navigava e scrollava comunque — in "7 giorni da oggi" ri-ancorava
la finestra sul giorno toccato anche se era già a schermo.

I "+" (Appuntamento, Esame, Evento bloccante, Lezione teorica, Guida di gruppo,
prima guida della multipla) partono da `newEventDay()`: in vista Giorno il giorno
mostrato, in Settimana oggi se la settimana visibile lo contiene, altrimenti il
suo primo giorno. Prima partivano da `dayFocus`, che in Settimana **non segue la
navigazione** (resta oggi): aprire un "+" su una settimana futura riportava
l'agenda a oggi. Esame/blocchi/gruppo calcolavano inoltre la data con
`toISOString().slice(0, 10)` — in Italia **il giorno prima** — e per la guida di
gruppo in vista Giorno questo innescava un ciclo che faceva arretrare l'agenda di
un giorno a ogni render finché il dialog restava aperto.

Regressione: `tests/e2e/reg621-agenda-scroll.auth.spec.ts` (matrice vista × azione).

## Prenotazione nel passato (2026-07-15)
Titolare (web) e istruttore (mobile) possono creare una guida che inizia nel passato, previa **conferma esplicita** — non è più un blocco duro. Implementazione:
- **Backend**: `createAutoscuolaAppointment` / `createAutoscuolaAppointmentBatch` accettano `allowPast?: boolean` (schema + payload, stesso pattern di `skipWeeklyLimitCheck`). Il check `startsAt < Date.now()` → *"Non puoi prenotare una guida nel passato."* scatta **solo se `!allowPast`**. Le route mobile `instructor-bookings/confirm` e `confirm-batch` inoltrano `allowPast === true`.
- **Web** (`AutoscuoleAgendaPage.handleCreate`): se lo start è nel passato apre un `AlertDialog` (icona ambra `History`, pill data/ora, CTA navy "Prenota comunque"); alla conferma richiama `handleCreate({ allowPast: true })`. Nessuna guardia lato create prima di questo (era già solo BE).
- **NON toccati** (restano bloccati): `rescheduleAutoscuolaAppointment` (tranne record-fix owner già esistente), prenotazione allievo (`createBookingRequest`, `getAllAvailableSlots`).
- Guide di gruppo: `createGroupLesson` non ha mai avuto il blocco passato (né BE né FE) → già consentite; la **stessa conferma** è ora presente anche lì (web `GroupLessonCreateDialog` `AlertDialog`, mobile `CreateGroupLessonScreen` `Alert.alert`), puramente client, senza flag BE.

## Parità web↔mobile nel dialog "Modifica guida" (2026-07-15)
Il web `EditAppointmentDialog` ora ha gli stessi controlli della "Gestisci guida" mobile (prima mancavano esito/valutazione/tipi-multipli; il BE li supportava già). **Nessuna modifica BE/mobile** — solo UI web + threading dati:
- **Esito** (Presente=`checked_in` / Assente=`no_show`): segmentato, visibile solo su guide effettuate/correggibili (`showEsito` = stato ≠ cancelled/proposal **e** start ≥ ora−10min, mirror del `correctable` mobile). Salva via `updateAutoscuolaAppointmentStatus` (il BE fa da sé past→completed e riaccredita la guida sul passaggio a no_show). L'esito era già disponibile nel **popover del blocco** (Presente/Assente/Completa) via `canUpdateStatus`; ora è anche nel dialog.
- **Valutazione** (1-5, `StarRatingInput` navy tap-to-clear): visibile solo se stato effettuato (checked_in/completed/no_show) **oppure** se l'utente sta impostando ora un esito. Salva `rating` nei dettagli (BE accetta rating solo su guide effettuate → per questo l'esito si salva PRIMA).
- **Tipo guida multi** ("cosa si è fatto"): chip multi delle 7 attività (`manovre/urbano/extraurbano/notturna/autostrada/parcheggio/altro`, come mobile `lessonTypes.ts`; NO guida/esame) al posto del vecchio select singolo. Salva `lessonTypes[]` (BE scrive anche `type = primo`); selezione vuota = nessun invio (non si azzera il tipo base).
- **Ordine salvataggio** in `handleSubmit`: reschedule → esito → dettagli(tipi/rating/note/…). `handleOpenEdit` ora passa `types`+`rating` al dialog (prima scartati). `EditAppointmentDialogAppointment` esteso con `types?`/`rating?`.

## Modifica dettagli guida dallo storico allievo (2026-07-16)
Oltre che dal blocco agenda / foglio "Gestisci guida", **tipo guida + valutazione + note** di una guida si modificano ora anche dalla **sezione Allievi → dettaglio → storico guide**, sia web che mobile — stesso canale `updateAutoscuolaAppointmentDetails` (`lessonTypes`/`lessonType`, `rating`, `notes`; si inviano solo i campi cambiati). Permessi: owner tutte le guide, istruttore solo le proprie (guardia BE "Puoi modificare solo le tue guide"), allievo mai (REG-796: «Operazione non consentita» prima di cercare la guida). La valutazione è mostrata/editabile solo su guide **effettuate** (`checked_in`/`completed`/`no_show`); il tipo non compare per esami/guide di gruppo.
- **Web**: dentro la guida aperta della tab **Guide** (`AutoscuoleStudentsPage`, `renderPanelLessons`). Dal REG-824: «Presenza» è un selettore Presente / Assente che salva al clic (`LessonPresence`), la nota è un campo sempre pronto che si salva uscendo o con ⌘/Ctrl+Invio (`LessonNote`, Esc rimette il testo salvato), «Tipo di guida» sono caselle che salvano al clic (più voci, l'ultima non si toglie). Fino al REG-823 era un riquadro unico nel tab Note.
- **Durata nello storico (REG-760, 20/11/2026)**: le righe della scheda allievo (tab Guide e Note) e degli ex allievi mostrano «09:00 – 10:00 · 1 h» con `formatLessonDuration` (`lib/autoscuole/lesson-duration.ts`: «45 min», «1 h», «1 h 30»). La durata viene da `endsAt − startsAt`; `getAutoscuolaStudentDrivingRegister` (`buildDrivingRegisterData`) aggiunge `durationKnown` (false senza `endsAt`, es. esame da fissare) perché `durationMinutes` lì ha un minimo di 30. Gemella mobile: `formatLessonDuration` in `reglo-mobile/src/utils/date.ts`.
- **Mobile**: la riga dello storico (`StudentNotesDetailScreen`) apre il foglio `manage-lesson-details` (seed minimale su `manageLessonStore`), registrato anche nello stack `notes`. Vedi `reglo-mobile/docs/features/notes.md`.

## Redesign cancellazioni / annullamenti — dialogo unico (2026-07-20)
Il vecchio schema aveva **due bottoni confusi** nel popover agenda ("Annulla" = `cancelAutoscuolaAppointment`/`manual_cancel`, "Cancella" = `deleteAutoscuolaAppointment` → `operationallyCancelAppointment`/`operational_cancel`) **più** un "Cancella"/"Cancella tutte" nel dettaglio allievo (`hardCleanupAppointment`, allora solo-future). È stato sostituito da **due sole azioni**, esposte da un **dialogo unico condiviso** agenda ↔ dettaglio allievo, `components/pages/Autoscuole/CancelAppointmentDialog.tsx` (`CancelDialogTarget` normalizzato + `LateOutcome`).

### 1. "Annulla guida" (guide FUTURE)
Un solo dialogo che decide da sé penale/credito. Attore: titolare/admin **oppure** istruttore (non-admin).
- **Server action** `annulAutoscuolaAppointment({ appointmentId, lateOutcome })` (`lib/actions/autoscuole.actions.ts`) → core **`annulFutureAppointment`** (`lib/autoscuole/operational-cancellation.ts`). L'istruttore **non titolare** è forzato a `lateOutcome = "defer"` (non decide addebito/rimborso).
- Effetti fissi: `status → cancelled`, `cancellationKind = "manual_cancel"` (+ `cancellationReason "manual_cancel"`), slot liberati (`releaseSlotsForAppointment`), notifica allievo (push+email, reason `owner_delete`). **Esami e guide di gruppo esclusi** (flussi dedicati).
- **`coverage`** = `credit` (se `creditApplied`) / `money` (se `paymentRequired`) / `none`. **`isLate`** = `now > penaltyCutoffAt`.
- **Nei tempi** (`!isLate`): nessuna penale → se `credit` restituisce 1 credito (`adjustStudentLessonCredits` +1, `creditRefundedAt`); se `money` azzera l'importo (`paymentStatus "waived"`, `invoiceStatus "not_required"`). `lateCancellationAction` resta `null`.
- **Tardivo** (`isLate`) con `lateOutcome` — **vale per tutte e tre le coperture**, `none` compresa (REG-587, 2026-10-01: prima il ramo era `coverage !== "none"` e una guida senza credito né importo finiva sempre in coda, senza che il titolare potesse decidere al momento). Senza copertura la penale **non** è lo storno di un credito ma un **addebito vero**: `manualPaymentStatus = "unpaid"` → la guida risulta "da pagare" e pesa sul blocco automatico per debito, esattamente come fa il pannello "Cancellazioni tardive" alla voce "Addebita" in modalità manuale.
  - `"waive"` → condona: credito reso / importo azzerato, `lateCancellationAction = "dismissed"`.
  - `"penalize"` → applica: credito **trattenuto** (nessun rimborso); con copertura `money` **o `none`** la guida diventa `manualPaymentStatus = "unpaid"` ("da pagare"). `lateCancellationAction = "charged"`.
  - `"defer"` → lasciata in coda **Cancellazioni tardive** (`lateCancellationAction = null`), decisione rimandata al pannello.
- **Di chi è l'imprevisto** (`fault`, REG-587, 2026-10-01) — **la domanda viene PRIMA di tutto il resto** su un annullamento tardivo:
  - `"student"` (default, comportamento storico): vale la regola del preavviso qui sopra.
  - `"school"`: l'imprevisto è dell'autoscuola (istruttore indisponibile, veicolo guasto…) → **nessuna penale, mai**, anche annullando a 10 minuti dalla guida: credito reso, importo azzerato, `lateCancellationAction = null`, `cancellationKind = "operational_cancel"` + `cancellationReason = "school_fault"`. Il marcatore è ciò che tiene la guida **fuori dalla coda "Cancellazioni tardive"** (che filtra `manual_cancel`) e **fuori dal conteggio del blocco automatico per debito** (che guarda `lateCancellationAction = "charged"`). Notifica dedicata all'allievo ("Guida annullata dall'autoscuola… nessuna penale a tuo carico").
  - `fault` è una **constatazione, non una scelta economica**: la può fare anche l'**istruttore** non titolare, che invece resta senza `lateOutcome` (forzato a `defer`).
  - **Il default è `"student"` solo lato API**, per retrocompatibilità: le due UI **non** preselezionano nulla e non lasciano confermare finché non si risponde — era proprio il dare per scontato "colpa dell'allievo" il bug di REG-587.
- Ritorna `data: { isLate, coverage, lateCancellationAction, refundedCredit, fault }`.

#### UI della domanda (REG-587)
- **Web** `CancelAppointmentDialog.tsx`: nel ramo "Annullamento tardivo", due `OptionRow` ("Dell'allievo" / "Dell'autoscuola" con tag *niente penale*) **sopra** le opzioni economiche. Scelta `school` → le opzioni economiche spariscono e compare il riquadro verde con l'effetto reale (credito reso / niente addebito) + "non finisce in Cancellazioni tardive". Il bottone di conferma è disabilitato finché `fault === null`.
- **Mobile istruttore**: form sheet `app/(tabs)/home/cancel-fault.tsx` (HUG_SHEET) + `src/stores/cancelFaultStore.ts`, stesso pattern di `manage-lesson-correct`. Si apre **solo** quando la domanda ha una conseguenza: guida **futura**, non esame/gruppo, `scheduled|confirmed`, oltre `penaltyCutoffAt`. In tutti gli altri casi (guide passate, esami, gruppi, annullamenti nei tempi) resta il permanent-delete di sempre.
- **Campi economici nella bootstrap agenda (fix trovato facendo REG-587)**: `penaltyCutoffAt`, `penaltyAmount`, `creditApplied`, `paymentRequired` **non erano selezionati** da `getAutoscuolaAgendaBootstrapAction`. Il dialogo di annullamento aperto **dall'agenda** vedeva quindi `penaltyCutoffAt: null` → `isLate` sempre falso → il ramo "Annullamento tardivo" (scelta credito/penale, e ora la domanda sulla responsabilità) era **irraggiungibile dall'agenda**; funzionava solo dal dettaglio allievo, che legge da `getAutoscuolaStudentDrivingRegister`. Ora sono nel select e passano col `...rest`; `penaltyAmount` è convertito a `number` (Decimal via JSON diventerebbe stringa e romperebbe il formato euro).
- **Endpoint mobile** `POST /api/autoscuole/appointments/[id]/annul` → `annulAutoscuolaAppointment`. È lo stesso percorso del web: a differenza di `/permanent-cancel` **rilascia gli slot**.

### 2. "Rimuovi dallo storico" (guide PASSATE / concluse)
Fa **sparire** una guida dallo storico allievo e dall'agenda, senza toccare penale/cutoff. Solo titolare/admin.
- **Server action** `hardCleanupAutoscuolaAppointment({ appointmentId, keepInHours?, refundCredit? })` → core **`removeAppointmentFromRecord`** (ex `hardCleanupAppointment`, **NON più future-only**). Marcatore `cancellationKind = "record_cleanup"` (+ `cancellationReason "record_cleanup"`). **Esami e guide di gruppo esclusi**; guard "Guida già rimossa dallo storico" se già `record_cleanup`.
- **`keepInHours = false`** (default): `status → cancelled` (+ `cancelledAt`) → esce da storico + **ore istruttore** + agenda, slot liberati.
- **`keepInHours = true`**: **stato invariato** (es. `completed`) → la guida esce da storico/agenda ma **resta nelle ore dell'istruttore** (l'ha comunque svolta). Slot NON liberati. Vedi asimmetria in `features/instructor-hours.md`.
- **`refundCredit = true`**: se la guida era `creditApplied` e non ancora resa (`creditRefundedAt === null`) restituisce 1 credito.
- **Bulk** `hardCleanupAutoscuolaAppointmentsByStudent({ studentId })` → core `hardCleanupAppointmentsByStudent` (loop di `removeAppointmentFromRecord` sulle sole guide future attive) **esiste ancora** ma **non è più esposto nel web** (niente "Cancella tutte").
- **Niente migrazione** (solo un marcatore su `cancellationKind`).

### Esclusione dallo storico e dall'agenda
- `getAutoscuolaStudentDrivingRegister` ha nel `where` `cancellationKind: { not: "record_cleanup" }` → le guide rimosse spariscono da "Tutte"/"Annullate" **e da tutti i conteggi** (Prisma `not` include anche le righe con `cancellationKind` null).
- L'agenda web (`AutoscuoleAgendaPage.tsx`) filtra `item.cancellationKind === "record_cleanup"` → nascoste anche quando lo stato è rimasto (`keepInHours = true`, es. `completed`).

### UI
- **Popover agenda** (`AutoscuoleAgendaPage.tsx`): un solo CTA rosso → `openCancelDialog(item)`, etichetta **"Annulla guida"** (guida futura attiva) o **"Rimuovi dallo storico"** (concluse/passate). Rimossi i vecchi "Annulla"/"Cancella" e la CTA "Elimina definitivamente".
- **Dettaglio allievo, tab "Guide"** (`AutoscuoleStudentsPage.tsx`): link per-riga **"Annulla"** (`isFutureActive`) o **"Rimuovi"** (concluse) → stesso `CancelAppointmentDialog`. Refetch via `loadRegister`/`loadCredits` (no optimistic). Non c'è più "Cancella tutte".
- Il dialogo è context-aware: `isPast` → sezione "Rimuovi" (opzione ore se `countsInHours` + toggle restituzione credito se `creditApplied`); futura nei tempi → conferma singola; futura tardiva → radio esito (`penalize`/`waive`/`defer`), sostituito da nota "gestita in Cancellazioni tardive" quando `canDecideEconomics = false` (istruttore).

### "Copri con credito" (dettaglio allievo)
- **Server action** `coverAppointmentWithLessonCredit({ appointmentId })`: applica 1 credito a una guida **da pagare** (tipicamente guida di gruppo, che nasce `paymentRequired`/`creditApplied = false`). Consuma 1 credito (`adjustStudentLessonCredits` −1, `booking_consume`), setta `creditApplied = true`, `manualPaymentStatus = null`. Blocca esami, guide già coperte/pagate, richiede `lessonCreditFlowEnabled`. Guardia `canManageStudentCredits`.
- **UI**: link "Copri con credito" nella riga guida (`AutoscuoleStudentsPage.tsx`) quando c'è un importo aperto, non è esame, e l'allievo ha crediti disponibili.

### Ordine dello storico guide (REG-584, 2026-10-01)
Lo storico del dettaglio allievo è **cronologico, le guide più recenti in cima**, e l'ordine è lo stesso nei due tab che lo mostrano:
- **Web** (`AutoscuoleStudentsPage.tsx`): helper condiviso `byMostRecentFirst` usato da `renderPanelLessons` (tab "Guide"; fino al REG-823 anche dal tab "Note", ora assorbito). Il server (`getAutoscuolaStudentDrivingRegister` + `buildDrivingRegisterData`) ordina già per `startsAt desc`: il sort client è esplicito perché il tab "Guide" prima **portava in testa le guide da pagare**, cosa che spezzava la sequenza delle date ed era un doppione del filtro "Da pagare".
- **Mobile**: `StudentNotesDetailScreen` (storico) e `StudentMyNotesScreen` (note dell'allievo) ordinavano già `startsAt desc` — non toccati.
- Se aggiungi un terzo criterio di ordinamento (priorità, non pagate, ecc.), mettilo in un **filtro**, non nel sort: la lista deve restare leggibile come una sequenza di date.

### Preavviso consultabile dopo la decisione
`getAutoscuolaStudentDrivingRegister` ritorna anche `penaltyCutoffAt`. Nel tab "Guide" per gli annullamenti **dell'allievo** (`cancellationKind === "manual_cancel"`) si mostra Pill **"Preavviso: Xh Ymin"** (ricalcolata client da `startsAt − cancelledAt`, **non** persistita) + badge **"Tardiva"** quando `cancelledAt > penaltyCutoffAt`. Resta consultabile **anche dopo** la decisione della coda tardive.

### Campi annullamento esposti al mobile
`getAutoscuolaAppointmentsFiltered` ramo **`light`** aggiunge `cancelledAt, penaltyAmount, penaltyCutoffAt, lateCancellationAction` (vista mobile "Guide annullate").

### Azioni ancora esistenti ma NON più usate dal web (le usa il mobile)
`cancelAutoscuolaAppointment` (`manual_cancel`, usata anche dal trigger owner-notifications quando l'attore è un allievo), `deleteAutoscuolaAppointment` → `operationallyCancelAppointment` (`operational_cancel`), `permanentlyCancelAutoscuolaAppointment` (`permanent_cancel`, solo tasto "Elimina" del foglio Gestisci guida mobile; dal REG-795 titolare su tutte, istruttore solo sulle sue, allievo mai — limite noto: slot non liberati). Restano anche i flussi organizzativi automatici (`operationallyCancelAppointmentsByResource`, `cancelOpenLessonsForDeletedStudent`).

### Ore istruttore
`getInstructorDrivingHours`/`getInstructorDrivingHoursRange` contano solo status `completed`/`checked_in`/`no_show`. Quindi: annullo futuro (`cancelled`) e rimozione `keepInHours=false` (`cancelled`) escono dalle ore; rimozione `keepInHours=true` (stato invariato) **resta** nelle ore. Vedi `features/instructor-hours.md`.

## Una sola tab «Guide» nel dettaglio allievo (REG-823, 2026-12-02)

Le tab Guide, Note e Road del drawer allievo sono diventate una (`renderPanelLessons`), anteprima approvata v3:

- **In cima** la card Road compatta (`StudentRoadCard`: mappa piccola, tre numeri, andamento, «Dove sbaglia» in una riga) che si apre sulla mappa grande di tutti i percorsi (clic su un percorso = quella guida in Road), sull'elenco dei punti critici e su «Tutte le guide in Road». Senza guide in Road, un vuoto illustrato. Sotto, il pagellino come livello attuale (`PagellinoCard`), una riga che si apre sulle voci.
- **Elenco** raggruppato per mese (`groupByMonth`), filtri in una riga di testo (`LessonFilters`), righe `LessonRow`: giorno, orario, istruttore · veicolo · tipo, una terza riga grigia con ciò che c'è dentro (km, errori, pagellino, esito esame, preavviso), miniatura del percorso nel colore della mappa d'insieme, a destra pagamento e stato in testo. «Segna pagata» e «Registra esito» restano anche a riga chiusa.
- **Guida aperta** (una alla volta): percorso Road (`LessonRoadSection`, il tracciato completo si carica all'apertura), nota, pagellino della guida, Presenza, Tipo di guida, Pagamento con storico (`LessonPaymentTrail`), «Annulla guida» / «Rimuovi dallo storico».
- Niente pillole: `Pill`, `ExamOutcomePill` e i link sottolineati sono usciti da questi tre elenchi. Le stesse righe nel drawer del consorzio (`ConsorzioStudentDrawer.tsx`) e nella scheda degli ex allievi (`FormerStudents.tsx`).
- Tolti perché doppioni dell'elenco: «Ultime guide» e la lista sotto la mappa d'insieme. Il contatore «Note (n)» sulla tab non c'è più.
- Test: `tests/unit/autoscuole/student-lessons-ui.test.ts`; e2e `reg637-storico-pagamento` (riga aperta, `data-date`) e `reg716-road-nav` (`pane=lessons`).

### Rifinitura di righe e azioni (REG-824, 2026-12-02)

Anteprima approvata a5-A. Vale per i tre elenchi (scheda allievo, consorzio, ex allievi).

- **Riga chiusa in sola lettura**: nessun bottone (`LessonRow` non ha più `action`). A destra due righe di testo, nere solo se c'è da fare: «Da pagare» sopra, «Presenza da segnare» sotto (`statusBottomStrong`). «Presenza da segnare» sostituisce lo stato `pending_review`, che prima usciva non tradotto, e vale anche per una guida finita senza esito. «Istruttore · veicolo · tipo» sta su una riga e si tronca. Una guida fatta a destra dice la presenza («Presente» / «Assente»), come il selettore dentro, non più «Completata».
- **Guida aperta**, nell'ordine: percorso Road e pagellino (come prima), poi le righe `LessonField` separate da un filo: «Presenza» (`LessonPresence`: selettore incassato, cursore verde tenue su Presente e rosa tenue su Assente), «Pagamento» (`LessonPayment`), poi nota, tipo di guida (caselle quadrate arrotondate `LessonCheck`, piccole) e il link rosso «Rimuovi dallo storico» / «Annulla guida».
- **Pagamento**: da pagare = «Copri con credito» in grigio + CTA nera «Segna pagata»; chiuso = «✓ Pagata il 14 nov» (ora completa nel `title`), e sotto chi l'ha segnata, «Storico» (solo con almeno 2 eventi) e «Segna da pagare». I dati vengono da `paymentTrailSummary` / `PaymentHistoryLink` (`LessonPaymentTrail.tsx`). **Importo**: il prezzo della guida non arriva alla scheda; compare solo l'importo della penale (`penaltyAmount`) sulle penali.
- **Consorzio**: «Registra esito» dell'esame sta dentro la riga aperta (riga «Esito · Da registrare» + CTA). **Ex allievi**: stessa riga «Pagamento».
- Testid: `lesson-outcome-checked_in|no_show`, `lesson-mark-paid`, `lesson-mark-unpaid`, `lesson-cover-credit`, `lesson-payment`, `lesson-payment-state`, `lesson-payment-trail`, `lesson-note`, `lesson-types`, `lesson-remove|lesson-cancel`, `former-mark-paid|unpaid`, `exam-record-outcome`.

## Prenotazione multipla anche da web (REG-590, 2026-10-02)

Il toggle **"Prenotazione multipla"** nel popover *Nuovo appuntamento* (`AutoscuoleAgendaPage.tsx`) replica quello dell'app (`reglo-mobile/src/components/booking/BookingForm.tsx`): acceso, Giorno/Orario/Durata singoli lasciano il posto a una **lista di guide** (`entries`), ognuna con data, ora e durata proprie; **tutto il resto resta condiviso** — allievo, istruttore, veicolo, auto al seguito, moto aggiuntive, tipo guida, luogo e **nota**. Max 20 guide (il cap è nello schema, `.max(20)`).

- **Backend già esistente**: `createAutoscuolaAppointmentBatch` (usata dall'app via `/api/autoscuole/instructor-bookings/confirm-batch`) è una server action → il web la chiama **diretta**, niente route nuova, niente migrazione. L'unica aggiunta è `notes` nello schema del batch: il form web ha il campo Note anche in multipla, e senza quel campo la nota sparirebbe in silenzio. La nota si scrive su **ogni** guida creata, come gli altri campi condivisi.
- **Tutto-o-niente**: al primo conflitto (istruttore/veicolo occupato, slot bloccato, guida di gruppo, due guide del batch che si sovrappongono) l'azione torna `success: false` e **non crea nulla**. Il messaggio nomina lo slot (`"Conflitto per lo slot del 05/10 09:00…"`) e va mostrato **così com'è**: un "errore" generico costringerebbe a cercare a mano quale guida non va. Dal 13/10/2026 nomina anche **quale mezzo** è impegnato (REG-609).
- ⚠️ **Il set di veicoli è condiviso da tutte le date, tranne l'auto al seguito.** Veicolo principale e moto aggiuntive valgono per l'intero gruppo e non si possono differenziare per data; l'**auto al seguito** sì, dal 13/10/2026 (`entries[].followVehicleId`, REG-612). Era la cosa che nessun doc diceva — stava solo in un commento dello schema zod — ed è la ragione per cui una sola macchina occupata faceva saltare dieci guide.
- **Nota per data (REG-625, 2026-10-20).** Ogni riga dell'elenco date ha un campo nota (placeholder = la nota comune, se c'è). La nota della data **sostituisce** quella comune, non si aggiunge; vuota = eredita. Viaggia come `entries[].notes` solo se scritta, e il server la risolve con `effectiveEntryNotes` (`lib/autoscuole/conflict-scan.ts`). Il campo comune in multipla si chiama «Nota comune». Solo web: l'app istruttore non manda note nella multipla.
- **Conferme**: `WEEKLY_LIMIT_CONFIRM` si ritenta con `skipWeeklyLimitCheck` (come nel singolo). `LESSON_BUFFER_CONFIRM` **non esiste** sul percorso batch — non va gestito. La conferma "guida nel passato" si chiede **una volta sola**, sulla guida più vecchia del gruppo.
- **Anteprima**: un blocco tratteggiato per **ogni** guida (`multiGhosts`), numerato, e ognuno è **trascinabile** per conto suo — `moveDraftTo(ymd, time, colId, entryId?)` sposta la guida di quel ghost; cliccando una colonna vuota (nessun `entryId`) si muove **l'ultima** guida, quella che si sta posando. ⚠️ `moveDraftTo` è condivisa con esame/blocco/gruppo/modifica guida/richiesta consorzio: il ramo nuovo vive **dentro** `if (createOpen)` e solo quando `multiMode`, gli altri rami non cambiano. `renderGhostBlock` è il markup unico del ghost (singolo + multipli); `ghostTint(durMin)` è la tinta per durata, prima ricopiata in ogni ramo.
- **Sovrapposizioni dentro il gruppo**: `overlappingEntryIds` le segna **mentre compili** (riga rossa + nota) e blocca la CTA. Capita da sé allungando la durata di una guida sopra quella dopo; prima lo diceva solo il server, al salvataggio, a form già pieno.
- In multipla `draftGhost` torna `null`: giorno e ora del form non vogliono più dire niente, e lasciarlo acceso dipingeva un ghost fantasma in più.

## Durata delle guide fino a 4 ore, o fine libera (REG-757, 2026-11-17)

Richiesta del consorzio (guide CQC di mezza giornata), decisa per **tutte** le autoscuole. Le guide usano lo stesso campo «Durata» di esami e blocchi: `components/pages/Autoscuole/DurationField.tsx` (scelte rapide 30m · 45m · 1h · 1h30 · 2h · 3h · 4h + orario di **fine** libero a passi di 15', mai oltre le 24:00). Prima le guide erano ferme a 30–120 min, scritte in tre posti.

- **Dove**: form «Nuovo appuntamento» in agenda (anche ogni riga della prenotazione multipla, variante `size="sm"`), `EditAppointmentDialog`, `ProposeSlotDialog` del consorzio (che ora sta dentro lo schermo anche a 390px).
- **Tetto server**: 10 ore (`MAX_LESSON_DURATION_MINUTES` in `lib/autoscuole/lesson-duration.ts`), controllato da `createAutoscuolaAppointment`, dalla verifica e dalla creazione della prenotazione multipla. Lo stesso tetto c'era già sulla modifica (`durationMin` ≤ 600) e sulle richieste di guida del consorzio.
- **Fuori**: le durate prenotabili dall'app (`BOOKING_SLOT_DURATION_OPTIONS`, 30–120) e l'app mobile (agenda proporzionale alla durata, modifica 30–120 + durata attuale): invariati. **Crediti e prezzo non guardano la durata**: 1 credito per guida e prezzo da 60' per ogni guida da 60' in su (`payments.ts`) — limite noto, task a parte. Le fatture consorzio orarie sono proporzionali (`lib/consorzio/pricing.ts`).

## Auto al seguito occupata: scelta dell'auto sostitutiva per data (REG-608, 2026-10-13)

Nella multipla moto l'auto al seguito era **una sola per tutte le date**: bastava che fosse occupata una volta perché non nascesse **nessuna** guida, con un messaggio che non diceva nemmeno quale auto fosse (segnalazione Mara Macchiavello, 12/10/2026). Ora il tutto-o-niente resta, ma prima di arrendersi si passa da una schermata di riparazione: **il punto è trovare un'altra auto, non un'altra data**.

**Come funziona**
1. "Crea N guide" non scrive subito: chiama `checkAutoscuolaAppointmentBatch` (sola lettura) che verifica **tutte** le date.
2. Zero conflitti → si crea come prima. **Il caso normale non vede niente di nuovo.**
3. Altrimenti il corpo del popover diventa **«Auto al seguito occupata»** (`dialogs/FollowCarConflictPane.tsx`), secondo schermo della stessa card: i ghost tratteggiati restano vivi in agenda dietro e **diventano rossi** sulle date bocciate.

**La schermata**
- Riga di riepilogo (quante sono già libere, quale auto blocca le altre). Il nome dell'auto si scrive **solo** se il motivo è lo stesso su tutte le date in conflitto: con motivi misti la frase mentirebbe.
- **Scorciatoia** "Usa la X per tutte e N" quando una stessa auto è libera in **tutte** le date in conflitto (`suggestedForAll`, calcolata lato server).
- Una riga per ogni data in conflitto, **solo per quelle**. Il menu offre **solo le auto davvero libere in quello slot** (`listFreeFollowCarsForSlots`) più "Nessuna auto al seguito". Una sola auto libera non è una scelta: viene preselezionata (stessa regola del veicolo precompilato, REG-586).
- **Nessuna auto libera** → `Senza auto al seguito` · `Togli la guida`. **Mai** una data diversa.
- **Conflitto che non è l'auto al seguito** (istruttore, moto, slot bloccato, gruppo) → riga informativa con il motivo e il solo `Togli la guida`: cambiare auto non risolve.
- Footer: **Crea N guide** (attivo solo a righe tutte risposte) e **Crea solo le N libere**, che sparisce quando non ce n'è nemmeno una.
- Risolta una riga il motivo sparisce e il pallino prende una spunta. Le Select qui sono `h-10` invece di `h-11`: con tre conflitti la card deve stare senza scorrere.
- **Ordine cronologico** e **numeri onesti** (`lib/autoscuole/follow-car-conflict.ts`, provato a parte): le date da sistemare si leggono in ordine di orario — non in quello in cui sono state digitate — e si numerano di seguito; il bottone finale dice quante guide nascerebbero **premendo adesso** (libere + già sistemate − tolte), mai il totale delle righe rimaste. Le stesse due regole valgono nel foglio dell'app istruttore.

**Backend** — nessuna migrazione, nessun modello nuovo:
- `lib/autoscuole/conflict-reason.ts` (puro) — sceglie **quale** mezzo raccontare fra quelli riservati e ne ricava la frase. Ordine: principale → moto aggiuntive → auto al seguito; se sono occupati sia la moto sia l'auto si racconta la **moto**, perché non si sostituisce con un clic.
- `lib/autoscuole/conflict-scan.ts` — il controllo conflitti, **condiviso** fra prova a vuoto e creazione vera (prima viveva dentro il batch e al primo conflitto faceva `return`). Tre letture in tutto qualunque sia il numero di guide; il container di gruppo si interrogava dentro il ciclo, una query per data. Contiene anche `buildReservedVehicles` ed `effectiveFollowVehicleId` (assente = eredita · `null` = nessuna · id = quella).
- `lib/autoscuole/free-follow-cars.ts` — quali auto B sono **libere** in uno slot. Una scansione per tutti gli slot insieme. **Non filtra per istruttore**: la creazione di una guida oggi non lo fa (lo fa solo la modifica), e filtrare qui darebbe due comportamenti diversi nella stessa schermata.
- ⚠️ Se a bloccare è lo **stesso** istruttore, il motivo detto è lui anche quando usa pure uno dei nostri mezzi: cambiare auto non libererebbe l'ora.
- ⚠️ **REG-616** — le righe d'agenda si leggono **una volta sola per tutte le date**, con in OR l'istruttore e l'**unione** dei mezzi di tutte quante: fra quelle righe ce ne sono che con una singola data non c'entrano (la guida di un collega, pescata per l'auto al seguito che su *quella* data abbiamo già sostituito). Blocca solo la riga che tocca davvero il nostro istruttore o un mezzo riservato **in quella data** — il resto si scarta. Prima finiva nel ramo "allora è l'istruttore" e la creazione rifiutava, dopo la riparazione, con *"l'istruttore ha già un impegno"* su un istruttore libero. La decisione sta nella funzione pura `resolveEntryConflicts` (niente DB), provata sui dati esatti del difetto.

**App istruttore (REG-615)** — stesso flusso, forma nativa: `POST /api/autoscuole/instructor-bookings/check-batch` espone la prova a vuoto all'app (l'azione limita da sola un istruttore alla **propria** agenda) e `reglo-mobile` apre il foglio «Auto al seguito occupata» (`src/components/booking/FollowCarConflictSheet.tsx`). Stessi testi: cambiarne uno qui va rifatto là. Dettagli in `reglo-mobile/docs/features/quick-book.md`.

**e2e** — `tests/e2e/reg608-auto-al-seguito.auth.spec.ts` + i dati di prova `scripts/seed-reg608.ts` (`--cleanup` per rimuoverli), che costruiscono i tre casi veri sul DB di dev.

## Key functions
- `createAutoscuolaAppointment()` — single lesson. Conflict scan istruttore+veicoli (aggirabile con `skipConflictCheck`, il "prenota comunque") **+ sovrapposizione stesso allievo (2026-07-29, HARD: non aggirabile)** — *"L'allievo ha già una guida o un esame in quell'orario."* (segnalazione Macchiavello: stesso allievo, stessa ora, 2 istruttori). Il percorso allievo (`createBookingRequest`) aveva già il proprio guard.
- `createAutoscuolaAppointmentBatch()` — batch (exams)
- **`annulFutureAppointment()`** — core "Annulla guida" (guide future): `manual_cancel`, libera slot, notifica, esito credito/penale per copertura × tempistica (`lateOutcome`). Via server action `annulAutoscuolaAppointment()`. **Sostituisce nel web** i due bottoni Annulla/Cancella. Vedi sezione redesign sopra.
- **`removeAppointmentFromRecord()`** (ex `hardCleanupAppointment`, NON più future-only) — core "Rimuovi dallo storico": marcatore `record_cleanup`, opzioni `keepInHours`/`refundCredit`. Via server action `hardCleanupAutoscuolaAppointment()`.
- **`coverAppointmentWithLessonCredit()`** — applica 1 credito a una guida da pagare (dettaglio allievo).
- `cancelAutoscuolaAppointment()` — cancel with refund + reposition queue **(non più usata dal web — solo mobile + trigger owner-notifications sull'annullo allievo)**
- `rescheduleAutoscuolaAppointment()` — reschedule with audit trail (`rescheduledAt`, `rescheduledFromStartsAt`). Overlap check istruttore+veicolo **+ stesso allievo (2026-07-29)**. Owner/admin can also re-time PAST/concluded guides (checked_in/completed/no_show) and move them to other past slots ("record fix", 2026-06-12); a pure past→past fix sends NO student notification. Instructors keep the strict set (scheduled/confirmed/proposal, future only). Cancelled frozen for everyone.
- `updateAutoscuolaAppointmentStatus()` — lifecycle transitions (proposal → scheduled → checked_in → completed)
- `updateAutoscuolaAppointmentDetails()` — edit notes, rating, lesson types, location, instructor, **vehicle** (`vehicleId`, null = unassign; validated company-owned + active), e **durata** (`durationMin`, 2026-07-15). Web `EditAppointmentDialog` exposes the vehicle select (2026-06-12) and opens on past/completed guides too (gate `canRescheduleAppointment` = status ≠ cancelled); instructor change on concluded guides (2026-11-10, Macchiavello, `lib/autoscuole/concluded-instructor-change.ts`): cancelled = never; completed/no_show = only titolare/admin, within 30 days of `startsAt`, not exams nor group seats, and WITHOUT `verifyInstructorAvailability` (on the past a block/holiday of the substitute is a false reject; only "instructor of this company, not inactive" is checked). Instructors stay blocked. No audit trail (deliberate). The web select is enabled for the titolare with a hint on the 30-day rule; a grid click/drag with the sheet open (`slotPatch`) never changes the instructor of a concluded guide. Mobile `changeLessonInstructor` mirrors the rule (only reachable by INSTRUCTOR_OWNER: the pure owner view is read-only)
- **Modifica durata** (2026-07-15): la durata è ora modificabile — prima non lo era da nessuna parte (ogni flusso preservava la durata originale). Canale scelto: `updateAutoscuolaAppointmentDetails` con nuovo campo `durationMin` (start invariato, `endsAt = startsAt + durationMin`), NON il reschedule → così funziona anche sulle **guide passate** e per gli **istruttori** (l'azione dettagli è permissiva sul passato), senza sporcare l'audit di riprogrammazione né notificare l'allievo. Se la durata **cresce** su una guida **futura**, il BE ri-controlla `findVehicleReservationConflict` (tutti i veicoli riservati) + `verifyInstructorAvailability` sull'intervallo esteso; sul passato o se si accorcia nessun blocco. **Web**: chip "Durata" in `EditAppointmentDialog` (opzioni `[30,45,60,90,120]` + durata attuale) → se cambia solo la durata va nel payload dettagli, se cambia anche data/ora il reschedule porta già `endsAt = nuovoStart + durataScelta`; `durationAffectsAvailability` rivalida live solo sul futuro. **Mobile**: riga "Durata" in `manage-lesson` (optionsPicker) → `updateAppointmentDetails(id, { durationMin })`. Nessuna validazione min/max/multipli lato policy (solo `durationMin > 0`, cap 600').
- `approveAvailabilityOverride()` — approve out-of-availability booking
- `createExamEvent()`, `addExamStudent()`, `removeExamStudent()`, `cancelExamEvent()`
- **Esaminatori e note dell'esame (REG-640, richiesta Solferino)**: colonna `AutoscuolaAppointment.examiners String[] @default([])` (migrazione `20261112090000_exam_examiners`, additiva) — nomi liberi di persone **esterne** (motorizzazione), non istruttori, quindi niente relazione. Come `notes`, replicati su **ogni riga** dell'esame. Regole in `lib/autoscuole/exam-examiners.ts` (`normalizeExaminers`: spazi, vuoti e doppioni via, max 5 da 80 caratteri). Si scrivono in creazione (`createExamEvent`, `addExamStudent`, `POST /api/autoscuole/exam` → `materializeExamSlot({ examiners })`; se il campo **manca** la riga nuova eredita quelli dell'esame, così un allievo aggiunto da un client vecchio non nasce senza) e si modificano con **`updateExamDetails({ appointmentIds, notes?, examiners? })`** (ex `updateExamNotes`; campo assente = invariato), esposta al mobile come `PATCH /api/autoscuole/exam` senza `startsAt`/`coInstructorIds`. Suggerimenti: `listExamExaminerSuggestions()` / `GET /api/autoscuole/exam/examiners` (nomi già usati dall'autoscuola, il più recente prima). Viaggiano nel bootstrap agenda (`examiners: true`). Web: `components/pages/Autoscuole/ExaminersField.tsx` (righe di nome con X, «Aggiungi esaminatore», suggerimenti in linea) in «Nuovo esame» e nel pannello esame, prima degli allievi. Note: sul web esistevano già sia in creazione sia nel pannello.
- **Esami senza allievi (2026-07-16)**: un esame si può ora creare **senza selezionare allievi** (le autoscuole spesso non sanno subito chi parteciperà). Non esiste un'entità "esame": è un gruppo di righe `AutoscuolaAppointment` (una per allievo) con `type="esame"`. Per rappresentare un esame vuoto la colonna `AutoscuolaAppointment.studentId` è ora **nullable** (SOLO per gli esami: un esame vuoto = **1 riga segnaposto** con `studentId=null`; ogni altro tipo ha sempre uno studentId — invariante a livello applicativo). Tutte le vie di creazione (`createExamEvent`, `addExamStudent`, API route istruttori `POST /api/autoscuole/exam`, e il mobile che ri-chiama `createExam` sullo stesso slot) passano per l'helper condiviso **`materializeExamSlot()`**: 0 allievi → crea/mantiene 1 segnaposto; aggiungere il **primo** allievo **converte** il segnaposto (niente riga fantasma), gli altri ottengono righe proprie. Identità slot = `(companyId, "esame", startsAt, endsAt, instructorId)`. Il serializer (`mapCaseStudent`) mappa la riga senza allievo su uno **student sintetico** `{ id: "exam-empty[:apptId]", firstName: "Esame" }` così il client non dereferenzia mai `student` null; l'agenda web (`AutoscuoleAgendaPage`, helper `isExamPlaceholder`) e mobile (`weeklyAgenda.isExamPlaceholder`, `exam-manage`, `WeeklyLiveCard`, `WeeklyAgendaView`) escludono i segnaposto da conteggi/liste e mostrano "vuoto"/"Nessun allievo". La rimozione mantiene il guard "non puoi togliere l'ultimo allievo — usa Annulla esame" (si torna a vuoto solo cancellando l'esame). Migrazione: `20260716163809_exam_student_nullable` (solo `DROP NOT NULL`).
### Ore obbligatorie: contatore e «Obbligatoria» (una sola regola a minuti, REG-838)

Le regole stanno in **`lib/autoscuole/mandatory-lessons.ts`**. Dal **REG-838 (dicembre 2026)**
c'è una regola sola, a minuti: l'obbligo è di `REQUIRED_DRIVING_HOURS` ore (6; quando diventano 8
si cambia la costante) guidate nel **percorso in corso** (REG-458; senza percorso aperto tutta la
storia). Ogni guida vale i suoi minuti, il totale va a mezz'ore con 5' di tolleranza
(`creditedMinutes`: un'ora Road da 55' vale un'ora). `endsAt` nullo non conta.

- **Contatore** — `studentDrivingProgress(guideCompletate, percorsi)`: solo guide **completate**
  (niente esami). Alimenta:
  - il `summary` di `getAutoscuolaStudentDrivingRegister` e `getAutoscuolaStudentsWithProgress`
    (scheda e lista Allievi web, «2,5/6 h»);
  - **`GET /api/autoscuole/students/driving-progress`** (`getStudentsDrivingProgress`, staff;
    `?studentId=` per un solo allievo), letto dall'app istruttore (lista Allievi, scheda allievo).
    Risposta: `{ [studentId]: { completedMinutes, requiredMinutes, remainingMinutes, isCompleted,
    completedLessons, requiredLessons, remaining } }`; chi non ha guide completate non c'è (= 0).
  - Campi storici `completedLessons` / `requiredLessons` (6) / `remaining` a conteggio: restano
    per le app già installate, nessuno li usa per l'obbligo.
- **«Obbligatoria»** — flag `mandatoryLesson` di ogni guida in agenda
  (`buildAppointmentGridFlags` → `mandatoryLessonIds`; in `getAutoscuolaAppointmentsFiltered` e nel
  bootstrap agenda). Si scorrono in ordine di data le guide del percorso in corso che consumano ore:
  le **completate** e quelle **in programma non ancora finite** (future o in corso). Restano fuori
  annullate, assenze, esami e le **guide passate senza esito** («Presenza da segnare»: contano solo
  quando qualcuno le segna; decisione di Tiziano 7/12, altrimenti guide dimenticate a giugno
  toglievano «Obbligatoria» a quelle di oggi). I posti di gruppo contano i loro minuti come nel
  contatore. Una guida è obbligatoria se i minuti prima di lei, a mezz'ore, non arrivano ancora
  all'obbligo. Così 12 mezz'ore sono tutte obbligatorie e la tredicesima no. L'app la mostra come
  «Obbligatoria» nel foglio guida e nella lista delle guide sovrapposte, **leggendo solo il flag**.
  Il web oggi non la mostra; i colori dei blocchi in agenda seguono «Aspetto agenda» (REG-403/639),
  non questo flag.

Storia: fino al 2026-11-06 il contatore contava le guide da 60' esatti (chi faceva mezz'ore
restava a 0/6, segnalazione Ricca); fino al REG-838 il flag erano «le prime 6 guide da 60' esatti»
e l'app scriveva «Obbligatoria» con una regola sua (meno di **8** ore di vita, guida di almeno 60',
da `/api/autoscuole/students/completed-hours`), e contava l'obbligo sul telefono (ultime 500 guide
dell'autoscuola, guide in corso comprese). `/completed-hours` resta, con la stessa forma: minuti
grezzi al volante per il foglio Road «Con chi guidi?» e per le app installate prima del REG-838.

**Lista Allievi (REG-635, 2026-10-26).** La lista legge solo le guide che possono
contare (`status = "completed"` e `endsAt` non nullo) di tutti gli allievi mostrati, senza
tetto. Prima caricava tutte le guide degli allievi, annullate comprese, con `take: 5000` per
l'intera autoscuola e senza ordinamento: Robatto era a ~4500 righe, e oltre il tetto ad allievi
a caso sarebbero mancate guide nel contatore. Ora per Robatto sono ~2700 righe. Il debito ha
una query sua (`getStudentsUnpaidLessonCounts`, REG-634). Resta il tetto di 500 allievi della
lista (`take: 500` sui membri, i più recenti).

`byLessonType` ("Tipi guida completati") continua invece a contare **tutte** le guide
completate: è un riepilogo dei tipi svolti, non dell'obbligo.

Gemello mobile: `reglo-mobile/src/utils/mandatoryLessons.ts` — solo formattazione e il conto dei
percorsi chiusi nella scheda allievo (il server non li restituisce), con la stessa regola: da
cambiare insieme.

- `getAutoscuolaAppointmentsFiltered()` — lista agenda (light/full); annota ogni guida con `mandatoryLesson` (dentro le ore dell'obbligo del percorso in corso, regola a minuti del REG-838: vedi «Ore obbligatorie» sopra) ed `examNextDay` (esame il giorno dopo, da `case.drivingExamAt` o appuntamento esame) via `buildAppointmentGridFlags` — `mandatoryLesson` lo legge l'app per «Obbligatoria» (non più per i colori, che seguono «Aspetto agenda»), `examNextDay` i colori della vista griglia mobile
- `setExamPriorityOverride()` — manual exam priority toggle
- `getLateCancellations()`, `resolveLateCancellation()` — late cancel management
- **Cancellazioni staff dall'agenda web**: dal redesign 2026-07-20 il popover evento ha **un solo CTA** ("Annulla guida" / "Rimuovi dallo storico") che apre `CancelAppointmentDialog`. I vecchi due bottoni "Annulla"/"Cancella" e "Elimina definitivamente" sono stati rimossi dal web. Le action `cancelAutoscuolaAppointment` (`manual_cancel`), `deleteAutoscuolaAppointment` → `operationallyCancelAppointment` (`operational_cancel`) e `permanentlyCancelAutoscuolaAppointment` (`permanent_cancel`) restano SOLO per il mobile (e il trigger owner-notifications sull'annullo allievo). Limiti noti del permanent: nessun guard ruolo/proprietà, slot non liberati, penale non azzerata. Vedi la sezione "Redesign cancellazioni" sopra.

## DB models
- `AutoscuolaAppointment` — status, startsAt/endsAt, instructorId, vehicleId, `studentId` (**nullable dal 2026-07-16 — solo per i segnaposto esame senza allievi; vedi sopra**), rating, notes, cancellationReason/Kind (`manual_cancel` | `operational_cancel` | `permanent_cancel` | `record_cleanup`), rescheduledAt, availabilityOverrideApproved, lateCancellationAction, invoiceId/invoiceStatus
- `AutoscuolaCase` — tracks lesson progress per student

## Appointment statuses
`proposal` → `scheduled` → `checked_in` → `completed` (or `cancelled` at any stage)

## Lesson types
manovre, urbano, extraurbano, notturna, autostrada, parcheggio, altro

**Il tipo non è mai obbligatorio** (REG-831, 3/12/2026), nemmeno con la policy guide attiva: creare una guida (singola, multipla, avvio da Road) e segnare la presenza funzionano anche senza tipo; la guida resta `guida`. Se il tipo c'è si controlla come sempre (tipo valido, finestre orarie, tipi compatibili con la copertura).

## Connected features
- **Payments** — cancel refunds credits, confirm consumes credits, settlement charges Stripe
- **Repositioning** — cancel queues auto-reposition
- **Notifications** — push on every status change
- **Cache** — invalidates AGENDA + PAYMENTS segments
- **Communications** — case status notifications, auto-checkin/auto-complete via background job
- **Booking Engine** — booking creates appointments via slot matcher
- **Penalties** — late cancellation triggers penalty charge

- **Bootstrap agenda e guide fuori disponibilità solo allo staff (REG-821, 1/12/2026)**: `GET /api/autoscuole/agenda/bootstrap` e `GET /api/autoscuole/appointments/out-of-availability` controllavano solo l'appartenenza all'autoscuola (`requireServiceAccess`), non il ruolo: un allievo autenticato riceveva le guide di tutta la scuola e l'elenco allievi con email e telefono. Ora rispondono 403 a `STUDENT` (anche l'azione `getOutOfAvailabilityAppointments`). Regola: `requireServiceAccess` non basta per una rotta dello staff, serve anche il controllo su `membership.autoscuolaRole`. Test: `tests/integration/api/autoscuole-agenda-bootstrap.test.ts`.

## REG-830 — «Salva» unico del foglio guida dell'app, guide dei colleghi, autore della presenza (03/12/2026)

- **Salvataggio unico**: `PATCH /api/autoscuole/appointments/[id]` con `sheet: true` → `saveLessonSheet` (`lib/autoscuole/lesson-sheet-save.ts`). Accetta `status` (`checked_in` | `no_show`), `lessonTypes`, `notes`, `evaluations`, `manualPaymentStatus`; i campi assenti non si toccano. Non riscrive regole: chiama in ordine `updateAutoscuolaAppointmentStatus` → `updateAutoscuolaAppointmentDetails` → `setManualPaymentStatus` (la presenza per prima: il pagellino si accetta solo su una guida effettuata). Non è una transazione unica: se un passo fallisce la risposta dice cosa è già scritto (`saved`). Senza `sheet` la route si comporta come prima (web, Road, app non aggiornate).
- **Guide di un altro istruttore**: l'istruttore «puro» (`isInstructor` e non admin) può salvare presenza, nota, tipo e pagellino delle guide dei colleghi solo con `confirmOtherInstructor: true` (lo manda l'app dopo l'avviso). Senza: il salvataggio unico risponde 409 `code: "OTHER_INSTRUCTOR_CONFIRM"` + `instructorName`; le due azioni rispondono col rifiuto di sempre («Puoi aggiornare / modificare solo le tue guide»), così le app non aggiornate non cambiano comportamento. Su una guida altrui niente luogo, veicolo, istruttore, durata. Il pagamento era già libero (REG-450). Annulla, sposta, elimina, scambia restano «solo le tue».
- **Autore della presenza**: `AutoscuolaAppointment.outcomeByUserId` + `outcomeAt`, scritti da `updateAutoscuolaAppointmentStatus` quando l'esito cambia (chiunque lo segni, web compreso). `getAutoscuolaAppointmentsFiltered` li espone allo staff come `outcomeBy: { name }`, col nome da istruttore (`staffDisplayNames`, `lib/autoscuole/staff-display-name.ts`). Null sulle guide segnate prima o in automatico.
- **Avviso al collega**: ogni salvataggio di una guida altrui scrive una riga `AutoscuolaAppointmentColleagueEdit` (`fields`, `presence`, chi, quando) e manda la push `lesson_edited_by_colleague` all'istruttore della guida (`notifyColleagueEdit`, testi in `lesson-sheet-text.ts`). Recupero in `GET /api/autoscuole/notifications`. Titolare e titolare-istruttore non generano né la riga né la push.
- Migrazione `20261203150000_reg830_lesson_edits` (solo aggiunte). Test: `tests/unit/lesson-sheet/`.
