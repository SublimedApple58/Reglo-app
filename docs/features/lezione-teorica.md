# Lezione teorica (agenda)

## What it does
Nuovo tipo di evento in agenda: un blocco legato a un istruttore che occupa una
fascia oraria e la rende **indisponibile in modo duro**. In quella fascia gli
allievi non vedono slot prenotabili e non è possibile inserire guide, esami o
guide di gruppo sovrapposte per quell'istruttore. Si crea dal web (Agenda v3:
pill «Teoria» del pannello Nuovo, REG-1006) e dall'app (istruttore per sé, titolare per
chiunque). Ha durata, ricorrenza settimanale e descrizione facoltativa.

**Presenti (REG-1004)**: si segnano in creazione e nel pannello della lezione,
e il QR del quiz in Aula li propone. Vedi `features/presenze-teoria.md`.

## Tipo a sé (REG-1006, 27/12/2026)
- **Agenda v3**: blocco lime tenue pieno col testo verde scuro del brand
  (`.kTeoria`, variante C1 scelta da Tiziano), niente icone. Titolo «Lezione
  teorica», sotto l'argomento (`.evTopic`), poi «orario · N presenti».
  L'esame di teoria non ha più il libro (solo la tinta viola).
- **Pannello Nuovo**: pill «Teoria» (Guida · Gruppo · Esame · Teoria · Blocco),
  modulo unico `useNewTheory` (`NewOthers.tsx`): Quando + orario, Istruttore,
  Argomento, Presenti, Nota, «Ripeti ogni settimana». «Lezione teorica» non è più
  fra le scelte di Blocco.
- **Pannello dedicato** `TheoryLessonPanel.tsx`: niente «Motivo». Quando +
  blocco orario, Istruttore (cambiabile solo da titolare/admin), Argomento,
  Presenti, Nota; tutto in attesa, scrive «Salva» (nera, spenta finché non cambi);
  «Elimina lezione» secondario.
- **Aspetto in agenda** (`.kTeoria`): righe diagonali lime sottilissime su lime
  tenue, testo verde scuro, nessuna icona né bordo (variante B scelta da Tiziano
  il 27/12), uguale in Giorno, Settimana e nei blocchi corti.
- **Argomento** = CAPITOLO ministeriale (gli «argomenti» di Aula e sala quiz),
  facoltativo e modificabile dopo: colonna `chapterId` → `QuizChapter`,
  `onDelete SetNull` (solo i 25 capitoli con icona, fuori i demo). Icona = icona
  3D del capitolo (`quizChapterIconSrc`), nuda. Sotto-pagina `theory-chapter.tsx`:
  ricerca, «Nessun argomento», «Fatti di recente» (ultime lezioni dell'autoscuola
  con argomento, max 5), «Tutti gli argomenti» (sottotitolo «Capitolo N»).
  La colonna `topicId` (→ `QuizTheoryTopic`, primo giro sui temi) resta nel DB
  ma non è più né scritta né letta.
- **Motivo bloccato** (`theoryReasonChangeError`, `lib/autoscuole/theory-lesson-chapters.ts`):
  una lezione non diventa un altro evento e un evento non diventa lezione.

### API (web + app)
- `GET /api/autoscuole/theory-lessons/chapters` (staff) → `{ recent, all }`, voci
  `{ id, chapterNumber, title, lastLessonAt? }`.
- `POST /api/autoscuole/instructor-blocks`: `chapterId?: uuid|null` (solo con
  `reason: "theory_lesson"`, altrimenti 400).
- `PATCH /api/autoscuole/instructor-blocks/[id]`: `chapterId?: uuid|null` (null
  toglie), `instructorId?: uuid` (solo lezioni, solo titolare/admin, rifà i
  conflitti sul nuovo istruttore); `reason` che cambia tipo → errore.
- `GET /api/autoscuole/instructor-blocks`: ogni blocco ha `chapterId` e
  `chapter { id, chapterNumber, description } | null`.
- Bootstrap agenda (`instructorBlocks`): `chapterId`, `chapter { id,
  chapterNumber, title } | null`, `presentCount` (presenze confermate).

**Migrazioni** (additive): `20261227200000_theory_lesson_topic` (`topicId`, non
più usata) e `20261227210000_theory_lesson_chapter` (`chapterId UUID` nullable +
indice + FK `ON DELETE SET NULL`).

## Data model
Riusa `AutoscuolaInstructorBlock` (stessa tabella di Malattia/Ferie/blocco
generico) con `reason = "theory_lesson"`. La ricorrenza usa `recurrenceGroupId`
come per gli altri blocchi. Essendo un instructor block, passa
**automaticamente** da tutti i controlli di disponibilità/conflitto già esistenti
(nessuna query li filtra per reason, tranne le liste malattia/ferie).

**Migrazione `20260721130000_add_instructor_block_description`**: colonna
opzionale `description String?` sul blocco — descrizione libera (max 500) valida
per teorica **e** blocco generico. Separata da `reason` (che per la teorica è il
sentinel di tipo).

## Modifica (edit)
`updateInstructorBlock({ blockId, startsAt?, endsAt?, reason?, description? })`
(`autoscuole.actions.ts`) modifica un **singolo** blocco: orario e/o descrizione
(per il generico anche il titolo/`reason`; per la teorica il reason resta il
sentinel). Non tocca la ricorrenza (edita solo quell'occorrenza). Rifà gli stessi
controlli di conflitto della creazione, escludendo il blocco stesso. Auth: come
delete (istruttore solo i propri, titolare tutti). Esposto anche via
`PATCH /api/autoscuole/instructor-blocks/[id]` per il mobile.

## Key files
- `lib/actions/autoscuole.actions.ts`
  - `createInstructorBlock` — **riusato invariato**: accetta già `instructorId`,
    `startsAt/endsAt`, `reason`, `recurring`, `recurringWeeks`. Dal web si passa
    `reason: "theory_lesson"`.
  - Messaggi di conflitto: i sentinel-tipo (`theory_lesson`/`sick_leave`/`ferie`)
    sono tradotti in etichette leggibili (blocco vs blocco, e `verifyInstructorAvailability`).
- `components/pages/Autoscuole/AutoscuoleAgendaPage.tsx`
  - `formatBlockReason` → "Lezione teorica"; `blockTint` → indaco a righe.
  - Stato `blockKind: "generic" | "theory"` che parametrizza lo **stesso**
    dialog "blocco istruttore" (titolo/sottotitolo, nasconde il campo Titolo,
    forza `reason:"theory_lesson"`, avviso "bloccante", label bottone/toast).
  - Voce **Lezione teorica** nel menu ＋ (`plusMenuOpen`) e nel popover veloce
    (`slotMenu.options`), entrambe con `setBlockKind`.
  - Ghost/anteprima live in tinta indaco quando `blockKind === "theory"`.
  - **Modifica**: `blockEditId` mette il dialog blocco in modalità edit
    (`openBlockEdit(b)` pre-riempie da un blocco); i due popover di dettaglio
    blocco (vista giorno + settimana) hanno **"Modifica"** accanto a "Elimina" e
    mostrano la descrizione. In edit la ricorrenza è nascosta (blocco singolo).
  - Campo **Descrizione (opzionale)** (`Textarea`) nel dialog, per teorica e
    generico.

## Colour palette (shared web ↔ mobile)
(Storico: oggi web v3 e mobile sono neutri.) Indaco: sfondo `#E6E9FF`, testo `#3730a3`, accento `#4F46E5`. Su **web** con
righe diagonali (hatch CSS, `repeating-linear-gradient`); su **mobile** tinta
piena (RN non ha il pattern a righe). Distinta dalle tinte già in uso: esame
`#F5F0FF`, gruppo auto `#ECFDF5`, gruppo moto `#FFEDD5`, blocco generico grigio.

## Connected features
- **Availability** — `getAllAvailableSlots`/`getDateAvailabilityMap` carvano già
  via `AutoscuolaInstructorBlock`: la fascia teorica sparisce dagli slot allievo.
- **Appointments / Booking** — `verifyInstructorAvailability` e i check di overlap
  in create/reschedule rifiutano guide/esami/gruppi sovrapposti alla teorica.
- **Instructor Absences** — stesso modello e stesso rendering (`blockTint`/
  `formatBlockReason`); la teorica NON è un'assenza (nessuna cancellazione guide).
- **Instructor Hours (Ore di guida)** — le ore teoriche compaiono nel report come
  categoria **separata** (`theoryMinutes`), non conteggiate come guida. Vedi
  `features/instructor-hours.md`.
- **Mobile** — visualizza e **crea** la teorica (istruttore per sé); vedi
  `reglo-mobile/docs/features/lezione-teorica.md`.

## Lezioni di teoria v2 (29/12/2026)
- Il blocco porta lo stato della lezione in Aula (`aulaStartedAt`, `aulaEndedAt`, `origin`, `topicSource`, `chapterSecs`, `aulaTopics`, `attendanceTakenAt`) e i «ci sarò» (`AutoscuolaTheoryRsvp`). In agenda il blocco dice «Teoria · N» con N = chi ha detto «ci sarò», finché non ci sono presenti.
- `updateInstructorBlock` riallinea la lezione aperta in Aula (argomento e fine); `deleteInstructorBlock` la chiude.
Dettagli: [lezioni-teoria-v2.md](lezioni-teoria-v2.md).
