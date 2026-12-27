# REG-1005 — Esame di teoria ed esame di guida (sviluppo web + backend)

Grooming completo, decisioni D1-D12 e query su prod: `reglo/plans/grooming/REG-1005-esame-teoria-pratica.md` (copia principale, non committato).
Qui solo il lavoro di sviluppo **web + backend**. Il mobile lo fa un'altra chat sulla base delle API elencate in fondo.

## Obiettivo
L'esame di teoria diventa un evento d'agenda vero (`type = "esame_teoria"`), distinto dall'esame di guida (`type = "esame"`, invariato):
- accompagnatore facoltativo (senza, non occupa nessuno);
- esiti Idoneo / Respinto / Assente: idoneo di teoria → PRATICA in automatico + foglio rosa;
- date sulla pratica (`theoryExamAt` / `drivingExamAt`) e tentativi come specchio dell'agenda;
- l'allievo riceve una notifica se respinto;
- auto facoltativa sull'esame di guida (se c'è, risulta occupata);
- parole uniche ovunque («Esame teoria» / «Esame guida»), stesso viola con un segno per la teoria.

## Fasi
1. **Fondamenta** — modulo `exam-kind.ts`, guardia di test su ogni `"esame"` letterale, classificazione dei punti di `lib/` (crediti, limite settimanale, scambi, pagamenti, occupazione). Nessun cambio per i dati di oggi.
2. **Backend dell'esame di teoria** — creazione, allievi, orario, accompagnatore, dettagli, annullamento con `kind`; auto facoltativa sull'esame di guida; un esame con esito non si annulla; API `/api/autoscuole/exam` con `kind`. Nota sull'esame di guida senza istruttore (1.5).
3. **Esiti ed effetti** — Assente come terzo esito; idoneo di teoria → PRATICA + foglio rosa; tentativi contati; `syncCaseExamDates`; push `exam_failed`; `effects` nella risposta; `/me` e `/profile` con il prossimo esame per tipo.
4. **Parole sul web** — etichette «di teoria» / «di guida» ovunque, «Idoneo / Respinto», «Teoria tra N giorni».
5. **Agenda web** — creazione «Esame teoria», segno sul blocco viola, pannello teoria (accompagnatore facoltativo, allievi con prontezza quiz, esito con foglio rosa), auto sull'esame di guida, Assente, stampa per tipo, filtro.
6. **Scheda allievo web** — «Com'è andata la teoria?» con esito vero, prossimo esame per tipo, riga foglio rosa, storico esami con tentativo.
7. **Numeri** — KPI backoffice per tipo con idonei; consorzio con due tariffe d'esame.
8. **Chiusura** — documentazione, lint, test, staging, verifica del deploy. Stop prima della produzione.

Fuori da questo ramo finché Tiziano non dà l'ok: promemoria del job Trigger (`communications.ts`, vedi Decisioni) e template WhatsApp (invio a Meta).

## Stato
- 27/12: Tiziano sceglie di rilasciare SOLO web+backend senza OTA (opzione 3, rischio accettato: l'app 2.5.1 vede un esame di teoria come una guida). Fix promemoria scritto: `communications.ts` + `day-ahead-reminder.ts` dicono «esame di teoria», WhatsApp saltato per l'esame di teoria (i modelli Meta approvati dicono «esame di guida»/«guida»); va in prod con `trigger:deploy:prod` insieme al web.

**Fatto**
- Correzione Tiziano 27/12 (staging `e1df52da`): Guida e Gruppo tornano a modulo unico (posti 1–12, Ripeti e Nota come prima) col blocco orario unico «09:00 – 10:00» + durate; step solo per Esame e Blocco. Step 1 senza voce preselezionata, voci col chevron (`ChoiceStep`), la scelta resta evidenziata tornando indietro senza avanzare da sola; step 2 con freccia indietro nuda (`StepBack`), dissolvenza del cambio di contenuto; i dati dello step 2 restano.

- Chiusura (Tiziano 27/12, staging `b207d4df`): tolto l'interruttore; a «Chiudi l'autoscuola» `countHolidayRangeAppointments` (sola lettura, stesso filtro della cancellazione) e, se ci sono guide, foglio del kit «Ci sono N guide in quei giorni» → «Annulla le guide e avvisa gli allievi» / «Lasciale in agenda»; senza guide chiude subito. Un giorno solo = intervallo valido («30 dicembre · 1 giorno»), secondo tocco dopo estende, stesso giorno resta uno. Malattia confermata a giorni con «Dalle» facoltativo.

- Ferie / Malattia / Chiusura autoscuola A GIORNI nel pannello Blocco (Tiziano 27/12, staging `de629dec`): step 2 = calendario a intervallo (`DayRange`, primo tocco inizio, secondo fine, banda lime tenue), niente orario. Ferie e malattia chiamano `/api/autoscuole/instructor-vacation` e `instructor-sick-leave` (blocchi a giornata, guide annullate con notifica: prima il pannello creava un blocco orario che non annullava niente); malattia con «Dalle» facoltativo (`TimePickerInput`, solo il primo giorno). «Chiusura autoscuola» (solo titolare/admin) = `createHolidayRange` (AutoscuolaHoliday, slot esclusi dal motore), nome facoltativo, «Annulla le guide di quei giorni» acceso di default. Nessuna migrazione, nessun job, nessuna release mobile. Valori provvisori: Hiro gira a Tiziano le due domande (interruttore acceso? malattia con «Dalle»?).

- Pannello «Nuovo» A STEP (Tiziano 27/12, staging `d854079d`): step 1 = scelta principale (Guida: allievo; Gruppo: Auto/Moto + quanti posti 2–8; Esame: che esame; Blocco: che cos'è), il tocco porta allo step 2 con la dissolvenza delle sotto-pagine; step 2 = `StepDetails` (WhenFields.tsx): titolo, riga della scelta (torna allo step 1), «Quando», blocco orario, righe; Nota/Descrizione = sotto-pagina `TextStep`; «Ripeti» dentro la pagina «Quando» (`RepeatPick`); inviti ai posti liberi nella scelta allievi del gruppo. Misurato a 1440×900 su staging: nessuno step 2 scorre. Guida con allievo già scelto (sostituto) parte dallo step 2.

- Fix 26/12 notte: nell'agenda Impegni clic e trascinamento sulla griglia aprono «Nuovo esame» senza accompagnatore, con giorno e orario della bozza; la bozza si vede nella colonna Impegni (prima `onDraw` usciva subito). Il pannello lavora sul primo istruttore (durate, mezzi), la bozza è mappata su `_impegni`.
- Pannello «Nuovo» (27/12, scelte di Tiziano): capsule sopra per il tipo, segmentato trascinabile sotto per la variante (`KindSwitch.tsx`); durate in capsule; «Quando» (`WhenFields.tsx`) = SOLO il giorno, calendario senza cornice col giorno lime; nel modulo (e in Sposta) capsule di durata + «Inizio»/«Fine» col `TimePickerInput` (`TimeAndDuration`): le capsule mettono la fine dall'inizio, una fine a mano le spegne (Tiziano 27/12: bocciata la fila di orari; per gli orari sempre `TimePickerInput`). Esami: 30m/1h/2h/3h/4h.
- Timeline (27/12): `GET /api/autoscuole/me/timeline` (allievo) e `GET /api/autoscuole/students/[id]/timeline` (staff), costruttore `lib/autoscuole/timeline.ts` (spec mobile `plans/allievi/005-spec-timeline-backend.md`), test `tests/unit/autoscuole/timeline.test.ts`. Differenze dalla spec: niente `theory_ready` (regola non definita), guide obbligatorie in ORE (`count` 0-6, `missing` null), `theory_lessons` solo con almeno una presenza.
- Fix 26/12 notte (bug di Tiziano su staging): nella Settimana di Impegni la testata del giorno prendeva la larghezza dal testo (niente sottocolonne) e scivolava di 4-8 px rispetto alla griglia. Ora `.dgFit` le dà la stessa base della colonna (`--cw`) e la riga sotto il giorno usa gli stessi margini delle righe delle ore: filo e righe allineati al pixel a 1440 e 1280 (misurati con Playwright). Vista Giorno di Impegni senza separatori, invariata; Istruttori invariata.
- Worktree `reglo-worktrees/reg-1005`, branch `feat/reg-1005-esame-teoria-pratica` da `origin/staging` (dc04df42, contiene REG-1004).
- Decisioni D6-D12 registrate in §7 del grooming, stima ≈ 69 punti (web + backend ≈ 48).

- Fase 1 (ca5b64f0): `exam-kind.ts`, guardia `tests/unit/autoscuole/exam-kind-guard.test.ts`, tutti i punti di `lib/` che escludono gli esami ora escludono anche la teoria.

- Fase 2: azioni d'esame con `kind` (creazione, allievo aggiunto/tolto, orario, accompagnatore, dettagli, annullamento), `validateExamExtras` (teoria solo con fase TEORIA; auto dell'esame di guida attiva e libera), annullamento rifiutato con esito, testi delle notifiche per tipo (teoria senza WhatsApp), `case-exam-sync.ts` agganciato a ogni scrittura.

- Fase 3: `setExamOutcome` per tipo (teoria → PRATICA + foglio rosa sulla pratica corrente, assente, fase solo in avanti, push `exam_failed` al primo respinto, `effects` nella risposta); `student-exams.ts` (prossimo esame per tipo, esiti con tentativo) su `/me` e sul registro guide; recupero inbox `exam_failed` con `?supports=`.

- Fase 4: scheda guide dell'allievo con «Idoneo / Respinto / Assente», titolo «Esame di teoria / di guida», numero patente solo sulla guida, avviso «passa in Pratica» sulla teoria, fase aggiornata da `effects`; «Teoria tra N giorni» in Allievi; mappe dei tipi con «Esame di guida» / «Esame di teoria»; agenda vecchia (consorzi/affiliate) riconosce anche la teoria come esame. Consorzio: le tariffe sono in Fase 7.

- Fase 5: anteprime `/tmp/hiro-anteprime/reg-1005/01-04` e catture vere `10-15` (dev, invii esterni spenti). «Nuovo esame» con «Esame di guida / Esame di teoria» (solo con la Teoria attiva), accompagnatore «Nessuno» sulla teoria, «Auto» facoltativa sulla guida, allievi in Teoria prima e ordinati per prontezza quiz (GET `/api/autoscuole/quiz/stats/owner`, solo titolare, soglia 70). Griglia: «Esame teoria» / «Es. teoria» col libro viola, teoria e guida alla stessa ora restano due blocchi, colonna «Senza accompagnatore» solo se serve (niente disegno, trascinamento dentro o settimana). Pannello: variante teoria (niente Con, Esaminatori, Auto), esito a tre con l'effetto sotto («Passa in Pratica. Foglio rosa fino al …»), «Annulla esame» nascosto con un esito, auto modificabile sulla guida. Stampa «Solo esami» con il tipo sotto l'orario. Test `tests/unit/agenda-v3/exam-blocks.test.ts`.

- Fase 6: «Com'è andata la teoria?» apre l'esame in agenda per l'esito (idoneo → Pratica da solo); nuova protagonista «Esame di teoria da rifissare» dopo respinto/assente; «Fissa l'esame» apre «Nuovo esame» già su Teoria con l'allievo scelto (`?newType=esame_teoria`); riga «Esame di teoria» dall'agenda, riga «Foglio rosa · Fino al …»; «2° tentativo» nello storico; il banner «all'esame di teoria» solo per chi è in Teoria. Test in `student-situation.test.ts`.

- Fase 7: KPI backoffice «Esami di guida» / «Esami di teoria» con «Idonei N% su M esiti» (solo backoffice, D11). Consorzio: `examFeeTheory` accanto a `examFee` (che resta la tariffa della guida) nel JSON `limits.consorzioPricing`, **nessuna migrazione**; vuota = come la guida; `examPrice(pricing, type)` nei quattro punti di fatturazione; Prezzi con «Esame di guida» / «Esame di teoria»; storico modifiche prezzi con le due voci. Test `tests/unit/consorzio/exam-price.test.ts`.

- Fase 8: docs (`docs/features/exam-kind.md` nuovo, `exam-outcome.md`, INDEX, impact-map); `pnpm lint` ok (solo avvisi vecchi); unit 2950 ok; integrazione 283/286: i 3 rossi sono `student-documents.test.ts` (mock R2 senza `send`, dal lavoro HEIC già su staging, non da questo ramo); merge di `origin/staging` (solo piani REG-1004); push su `staging` `ff311062`. Nessuna migrazione.

- Decisioni di Tiziano (26/12 sera): design ok; testo `exam_failed` ok; fix del job `communications.ts` da deployare INSIEME al web in prod (non prima); esame di guida senza istruttore «come la teoria». Fatto: «Nessuno» in «Accompagna» anche sulla guida (nuovo esame e pannello; scegliendo «Nessuno» si tolgono i colleghi), colonna rinominata «Senza istruttore», messa per prima del giorno, tondo tratteggiato. Catture `20`-`23` in `/tmp/hiro-anteprime/reg-1005/`.

- Esito variante B fatto (2ebc7a1e): ✓ ✕ ⋯ sulla riga, Annulla 5 s prima di scrivere, verificato su dev.
- Agenda «Impegni» fatta: esami senza istruttore fuori dalle colonne istruttori, agenda parallela giorno/settimana, «Nuovo impegno», avviso di conflitto in «Nuova guida» con CTA spenta (il server rifiuta stesso allievo stessa ora), avviso sui blocchi per dati vecchi. Commutatore opzione A (Tiziano 26/12): bottone vista con menu Agenda/Periodo, pallino lime se oggi ci sono impegni, «Impegni · N oggi». Catture `/tmp/hiro-anteprime/reg-1005/commutatore/`. Antonio Sala su dev: già in PRATICA, nessuna scrittura serviva. Pallino lime anche nel menu accanto a «Impegni · N oggi» (stesso componente `TodayDot`). Esame di prova di Antonio del 28/12 tolto dal dev (e `drivingExamAt` della pratica riportato a null).

**In corso**
- Ok di Tiziano al commutatore (26/12): ship su staging.
- Fermo prima della produzione.

**Prossimo passo (serve Tiziano)**
- QA su staging.allievo e titolare; ok ai testi `exam_failed` (anteprime da fare se servono); ok a toccare il job Trigger `communications.ts` (va in prod con `trigger:deploy:prod` insieme al web); OTA mobile PRIMA del rilascio web.

**Decisioni**
- `type = "esame_teoria"` e non una colonna: tutti i punti che devono escludere la teoria (PATENTATO, Road, esaminatori, `examNextDay`, precedenza) restano giusti senza toccarli.
- 1.6: un esame con esito non si annulla (prima «Togli esito»); il server rifiuta.
- **Job Trigger**: il job dei promemoria in prod tratta come «guida» ogni tipo che non è `"esame"`. Un `esame_teoria` riceverebbe «Promemoria guida» / «Oggi hai la guida». Va sistemato in `communications.ts` e deployato con `trigger:deploy:prod` **insieme** al rilascio web. Su staging non succede niente (i job leggono solo prod). Si chiede l'ok a Tiziano prima di toccarlo.

- **App vecchie** (verifica 0.3 sul codice mobile di `master`): niente crash, ma un `esame_teoria` lo trattano come una guida (da pagare coi crediti obbligatori, «Cedi», conteggio settimanale, esito presenza). Il backend non ha un'intestazione di versione per richiesta e le rotte che rendono appuntamenti sono decine: niente traduzione lato server. **Ordine di rilascio obbligato: prima l'OTA mobile che conosce `esame_teoria` (entrambi i runtime), poi il web in prod.** In più l'«Esame teoria» si crea solo con la fase TEORIA accesa. La nuova push `exam_failed` va solo alle app che la dichiarano in `?supports=` (stesso meccanismo del fascicolo).

- **1.5, esame di guida senza istruttore (analisi, decide Tiziano).** Lato server è già possibile: `createExamEvent` accetta `instructorId` vuoto da sempre (solo i colleghi richiedono un principale); è l'app istruttore che si mette da sé come accompagnatore. Cosa dà per scontato l'istruttore su un `esame`: Road Exam (la sessione è dell'istruttore che la avvia: senza accompagnatore non si avvia, giusto così), promemoria all'istruttore (salta se manca), stampa «Solo esami» (colonna vuota), colonna istruttore dell'agenda v3 e giorno della scuola sul mobile (l'esame senza istruttore va in una riga «Senza istruttore», la stessa della teoria), ore istruttore (gli esami sono già esclusi). Proposta: ammetterlo anche per la guida con la stessa resa della teoria; nessun cambio di dati.

**File toccati**
- (in aggiornamento)

## API che cambiano (per la chat del mobile)

Tutto retrocompatibile: senza i campi nuovi le app di oggi continuano come prima. Ma vedi «App vecchie» nelle Decisioni: **l'OTA va prima del rilascio web**, perché le app di oggi trattano `esame_teoria` come una guida.

**Tipo nuovo negli appuntamenti** (agenda, storico guide, giorno della scuola, `/me`, notifiche): `type: "esame_teoria"`. Va trattato come `"esame"` dove l'app esclude gli esami (crediti, «Da pagare», scambi, conteggio settimanale, presenza, Road, penali di cancellazione), con queste differenze: niente esaminatori, niente auto, niente Road Exam, accompagnatore (`instructorId`) facoltativo. Testi: `examLabel` di `lib/autoscuole/exam-kind.ts` («Esame di teoria» / «Esame di guida», celle: «Esame teoria» / «Esame guida», strette «Es. teoria» / «Es. guida»). Colore: lo stesso viola dell'esame di guida con un segno (D7).

**`GET /api/autoscuole/settings`**: campo nuovo `data.examKinds: ["driving", "theory"]` (array di stringhe, allo stesso livello degli altri campi delle impostazioni dentro `data`), sempre presente sul backend che conosce l'esame di teoria, per staff e allievi. È il segnale per l'app: se manca, niente esame di teoria e niente «Assente».

**`POST /api/autoscuole/exam`** (creazione): campi nuovi facoltativi
- `kind: "driving" | "theory"` (assente = `driving`);
- `vehicleId: uuid | null`, solo per la guida: l'auto risulta occupata. Errori nuovi: «Auto non trovata.», «L'auto ha già un impegno in quell'orario.»;
- con `kind: "theory"` il ramo istruttore **non** si mette più da sé come accompagnatore: per accompagnare va passato `instructorId`. `coInstructorIds` ed `examiners` sono ignorati;
- errore «L'esame di teoria si usa con la fase Teoria attiva.» se l'autoscuola non ha la Teoria;
- risposta: `data: { count, kind }`.

**`PATCH /api/autoscuole/exam`**: nel ramo dettagli (senza `startsAt` e senza `coInstructorIds`) accetta `vehicleId: uuid | null` (solo esame di guida; sulla teoria: «L'auto si registra solo sull'esame di guida.»). Nel ramo accompagnatori, `coInstructorIds` non vuoto su un esame di teoria: «L'esame di teoria ha un solo accompagnatore.». Tutti i rami ora accettano anche le righe `esame_teoria`.

**`POST /api/autoscuole/appointments/[id]/exam-outcome`**:
- `outcome` accetta anche `"assente"` (D12). **Attenzione**: come prima, un valore sconosciuto vale «togli l'esito»;
- vale anche sull'esame di teoria: idoneo → l'allievo passa in PRATICA (solo in avanti) e la pratica riceve il foglio rosa (rilascio = giorno dell'esame, scadenza +12 mesi);
- `licenseNumber` ignorato sulla teoria;
- risposta, campi nuovi in `data`: `examKind`, `effects: { phase: "PRATICA" | "PATENTATO" | null, pinkSheetExpiresAt: ISO | null, attempt: number | null }`. Messaggi nuovi: «Teoria superata. L'allievo è ora in pratica.», «Assenza registrata.».

**Annullamento di un esame** (azione `cancelExamEvent`, usata anche dal mobile se passa da lì): con un esito su una delle righe ora risponde «C'è già un esito: toglilo prima di annullare l'esame.». In UI: niente «Annulla esame» finché c'è un esito.

**`GET /api/autoscuole/me`** (allievo), campi nuovi:
- `nextTheoryExam`, `nextDrivingExam`: `{ appointmentId, kind, startsAt, endsAt (null = orario da definire), place, examiners, instructorName (null = senza accompagnatore), vehicleName } | null`;
- `examResults`: `[{ appointmentId, kind, startsAt, outcome: "idoneo" | "respinto" | "assente", outcomeAt, attempt }]`, dal più recente;
- `pinkSheetIssuedAt`, `pinkSheetExpiresAt`: ISO | null;
- `theoryExamAt` / `drivingExamAt` restano e ora sono allineati all'agenda (specchio).

**Registro guide dello staff** (`GET /api/autoscuole/students/[id]/profile` → `register`): campi nuovi `nextTheoryExam`, `nextDrivingExam`, `examResults`, `pinkSheet: { issuedAt, expiresAt }`. `nextExam` resta il prossimo esame **di guida** (forma invariata). Le righe `lessons` ora includono anche `esame_teoria`.

**Notifiche**:
- `exam_scheduled`, `appointment_rescheduled`, `appointment_cancelled` su un esame: `data.examKind: "driving" | "theory"` in più (anche nel recupero `GET /api/autoscuole/notifications`). Testi «esame di teoria» sulla teoria. Per la teoria niente WhatsApp (solo push ed email) finché non c'è un template approvato;
- **kind nuovo `exam_failed`** (push all'allievo al primo «Respinto»): `data: { appointmentId, examKind, startsAt, attempt? }`. Titoli: «Esame di teoria: si riprova» / «Esame di guida: si riprova». Nel recupero inbox solo con `?supports=exam_failed`. Serve gestore overlay + riga inbox (checklist `reglo-mobile/docs/features/notifications.md`). Il tocco apre il dettaglio dell'esame.
