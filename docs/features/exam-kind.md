# Esame di teoria ed esame di guida (REG-1005)

Dal 26/12/2026 l'agenda distingue i due esami della patente. Piani: grooming
`plans/grooming/REG-1005-esame-teoria-pratica.md` (copia principale, decisioni
D1-D12) e sviluppo `plans/agenda/003-reg-1005-esame-teoria-pratica.md`.

## Modello

| `type` | Cos'è | Differenze |
|---|---|---|
| `esame` | esame di guida (invariato) | esaminatori, colleghi (solo con un istruttore principale), auto facoltativa (se c'è risulta occupata), Road Exam, idoneo → PATENTATO; istruttore facoltativo (decisione 26/12) |
| `esame_teoria` | esame di teoria | niente esaminatori, colleghi, auto e Road; accompagnatore (`instructorId`) facoltativo; idoneo → PRATICA + foglio rosa |

Nessuna colonna nuova: è un `type` in più su `AutoscuolaAppointment`. **Nessuna migrazione.**

Regola per il codice: mai un `"esame"` letterale fuori da `lib/autoscuole/exam-kind.ts`.
- vale per entrambi (niente crediti, scambi, limite settimanale, presenza; esito; notifiche) → `isAnyExam` / `ANY_EXAM_TYPES`;
- solo guida (PATENTATO, Road, esaminatori, precedenza, «pronto per l'esame», `examNextDay`) → `isDrivingExam` / `DRIVING_EXAM_TYPE`.

La guardia `tests/unit/autoscuole/exam-kind-guard.test.ts` conta i letterali per file: un letterale nuovo fa fallire il test.

Parole (D6), `examLabel(kind, size)`: `full` «Esame di teoria / di guida», `cell` «Esame teoria / guida», `short` «Es. teoria / guida», `tiny` «Teoria / Guida».

## Esiti (`lib/autoscuole/exam-outcome.ts`)

- `idoneo` / `respinto` / `assente` (D12). Assente conta come tentativo e non avvisa nessuno.
- Teoria idonea → `PRATICA` solo in avanti (`isForwardPhase`) + foglio rosa sulla pratica corrente (`pinkSheetIssuedAt` = giorno dell'esame, `pinkSheetExpiresAt` +12 mesi). Togliere l'esito toglie solo il foglio rosa nato da quell'esame.
- Guida idonea → `PATENTATO` come prima (numero patente facoltativo).
- Respinto (la prima volta) → push `exam_failed` (`lib/autoscuole/exam-result-notifications.ts`).
- Un esame con un esito non si annulla (`cancelExamEvent` rifiuta; in UI niente «Annulla esame»).
- Tentativi: `examAttemptNumbers` (per tipo, solo righe con un esito).

## Specchio sulla pratica (`lib/autoscuole/case-exam-sync.ts`)

`AutoscuolaCase.theoryExamAt` / `drivingExamAt` / `theoryAttempts` / `drivingAttempts` si ricalcolano dall'agenda a ogni creazione, spostamento, annullamento ed esito (`syncCaseExamDates`). Senza esami di un tipo il campo resta com'è (date storiche).

## Dove si vede

- **Agenda v3**: «Nuovo esame» con «Esame di guida / Esame di teoria» (solo con la fase Teoria attiva, `isTheoryEnabled`), allievi in Teoria prima ordinati per prontezza quiz (GET `/api/autoscuole/quiz/stats/owner`, solo titolare, soglia 70), riga «Accompagna» con «Nessuno» su entrambi gli esami («L'esame non occupa nessun istruttore»), «Auto» sulla guida. Blocco «Esame teoria» con il libro viola (D7). **Esame senza istruttore** (teoria o guida) = **impegno**: non sta tra le colonne degli istruttori ma nell'agenda parallela «Impegni» (`buildWeekModel(..., "commitments")`, colonna unica `COMMITMENTS_COLUMN`, `isCommitment` in `components/agenda-v3/model.ts`), giorno e settimana con gli stessi blocchi viola, senza testata di volti. Si apre dal bottone della vista (`ViewMenu` in `toolbar.tsx`, al posto del segmentato Giorno/Settimana, opzione A di Tiziano 26/12): menu con «Agenda» (Istruttori / Impegni) e «Periodo» (Giorno / Settimana); bottone «Settimana ⌄» o «Impegni · Settimana ⌄». Se OGGI c'è almeno un impegno, nella vista Istruttori un pallino lime 8 px sull'angolo del bottone (sul grigio, mai sul testo) e nel menu «Impegni · N oggi» in grigio con lo stesso pallino (`TodayDot`); conteggio dai dati già caricati (`commitmentsModel`), nessun fetch. `?agenda=impegni` apre già lì. In Impegni la CTA è «Nuovo impegno» (esame con «Accompagna · Nessuno» già scelto, `NewSeed.noEscort`). **Conflitti**: in «Nuova guida» se l'allievo è all'esame in quell'orario compare «Antonio è all'esame di … dalle …: scegli un altro orario.» e «Crea guida» resta spento (il server rifiuta comunque stesso allievo, stessa ora); sui blocchi, per i dati vecchi sovrapposti, una riga d'avviso (`GridBlock.warn`, `examClashFor`). **Esito nel pannello (variante B, Tiziano 26/12)**: su ogni riga allievo una spunta (`--brand-soft`, segno `--brand-on`), una X (`--ko-soft`, segno `--ko`, corallo ricavato dal lime in `globals.css`) e «⋯». Il tocco mostra subito l'esito (bollino sull'avatar, riga «Idoneo · in Pratica» / «Idoneo · patentato» / «Respinto · avvisato» / «Assente») e lascia 5 s «Annulla» (`UNDO_MS`); solo dopo scrive `setExamOutcome`, così un tocco sbagliato non manda notifiche né cambia fase. Chiudendo il pannello l'esito in attesa si scrive subito. «⋯» apre gli altri esiti (con l'effetto sotto) e «Togli l'esito», scritti subito. L'esito non passa più da «Salva». Esame futuro: «L'esito si segna da …». Con un esito (anche in attesa) sparisce «Annulla esame».
- **Agenda vecchia** (consorzi/affiliate): riconosce la teoria come esame, non la crea.
- **Scheda allievo**: «Com'è andata la teoria?» apre l'esame per l'esito, «Esame di teoria da rifissare», «Fissa l'esame» (`?newType=esame_teoria`), riga «Foglio rosa», «2° tentativo» nello storico.
- **Stampa «Solo esami»**: il tipo sotto l'orario.
- **Backoffice KPI**: «Esami di guida» / «Esami di teoria» con gli idonei (D11: solo backoffice).
- **Consorzio**: `examFeeTheory` nel JSON `consorzioPricing` (vuota = come la guida), `examPrice(pricing, type)`.

## API (contratto col mobile)

Elenco completo in `plans/agenda/003-reg-1005-esame-teoria-pratica.md` § «API che cambiano». In breve: `POST/PATCH /api/autoscuole/exam` con `kind` e `vehicleId`; `exam-outcome` accetta `assente` e risponde con `effects`; `/me` e `/students/[id]/profile` con `nextTheoryExam`, `nextDrivingExam`, `examResults`, foglio rosa; notifiche con `data.examKind`; push nuova `exam_failed` (recupero inbox con `?supports=exam_failed`).

**Segnale di supporto per l'app**: `GET /api/autoscuole/settings` risponde con `data.examKinds: ["driving", "theory"]`, sempre presente (staff e allievi) sul backend che conosce l'esame di teoria. Se il campo manca (backend vecchio), l'app non offre l'esame di teoria né l'esito «Assente». Aggiunto nella rotta (`app/api/autoscuole/settings/route.ts`), non nell'azione.

## Da sapere prima del rilascio

- **Ordine obbligato**: prima l'OTA mobile che conosce `esame_teoria`, poi il web in prod (le app di oggi lo tratterebbero come una guida).
- **Job Trigger** `communications.ts` (+ `day-ahead-reminder.ts`): l'esame di teoria è un esame (`isAnyExam`): niente orario nel testo, «l'esame di teoria» su push ed email (allievo: prima, mattina, giorno prima e due giorni prima; istruttore: «Promemoria esame di teoria con …»). Niente WhatsApp per l'esame di teoria: i modelli Meta approvati dicono «esame di guida»/«guida» (uno nuovo va approvato). Deploy con `trigger:deploy:prod` insieme al web.
- Teoria senza WhatsApp finché non c'è un template approvato (invio a Meta: serve l'ok).
