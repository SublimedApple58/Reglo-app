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

**Fatto**
- Worktree `reglo-worktrees/reg-1005`, branch `feat/reg-1005-esame-teoria-pratica` da `origin/staging` (dc04df42, contiene REG-1004).
- Decisioni D6-D12 registrate in §7 del grooming, stima ≈ 69 punti (web + backend ≈ 48).

- Fase 1 (ca5b64f0): `exam-kind.ts`, guardia `tests/unit/autoscuole/exam-kind-guard.test.ts`, tutti i punti di `lib/` che escludono gli esami ora escludono anche la teoria.

- Fase 2: azioni d'esame con `kind` (creazione, allievo aggiunto/tolto, orario, accompagnatore, dettagli, annullamento), `validateExamExtras` (teoria solo con fase TEORIA; auto dell'esame di guida attiva e libera), annullamento rifiutato con esito, testi delle notifiche per tipo (teoria senza WhatsApp), `case-exam-sync.ts` agganciato a ogni scrittura.

**In corso**
- Fase 3.

**Prossimo passo**
- `setExamOutcome` per tipo (teoria → PRATICA + foglio rosa, assente, push `exam_failed`, `effects`), poi `/me` e `/profile`.

**Decisioni**
- `type = "esame_teoria"` e non una colonna: tutti i punti che devono escludere la teoria (PATENTATO, Road, esaminatori, `examNextDay`, precedenza) restano giusti senza toccarli.
- 1.6: un esame con esito non si annulla (prima «Togli esito»); il server rifiuta.
- **Job Trigger**: il job dei promemoria in prod tratta come «guida» ogni tipo che non è `"esame"`. Un `esame_teoria` riceverebbe «Promemoria guida» / «Oggi hai la guida». Va sistemato in `communications.ts` e deployato con `trigger:deploy:prod` **insieme** al rilascio web. Su staging non succede niente (i job leggono solo prod). Si chiede l'ok a Tiziano prima di toccarlo.

- **App vecchie** (verifica 0.3 sul codice mobile di `master`): niente crash, ma un `esame_teoria` lo trattano come una guida (da pagare coi crediti obbligatori, «Cedi», conteggio settimanale, esito presenza). Il backend non ha un'intestazione di versione per richiesta e le rotte che rendono appuntamenti sono decine: niente traduzione lato server. **Ordine di rilascio obbligato: prima l'OTA mobile che conosce `esame_teoria` (entrambi i runtime), poi il web in prod.** In più l'«Esame teoria» si crea solo con la fase TEORIA accesa. La nuova push `exam_failed` va solo alle app che la dichiarano in `?supports=` (stesso meccanismo del fascicolo).

- **1.5, esame di guida senza istruttore (analisi, decide Tiziano).** Lato server è già possibile: `createExamEvent` accetta `instructorId` vuoto da sempre (solo i colleghi richiedono un principale); è l'app istruttore che si mette da sé come accompagnatore. Cosa dà per scontato l'istruttore su un `esame`: Road Exam (la sessione è dell'istruttore che la avvia: senza accompagnatore non si avvia, giusto così), promemoria all'istruttore (salta se manca), stampa «Solo esami» (colonna vuota), colonna istruttore dell'agenda v3 e giorno della scuola sul mobile (l'esame senza istruttore va in una riga «Senza istruttore», la stessa della teoria), ore istruttore (gli esami sono già esclusi). Proposta: ammetterlo anche per la guida con la stessa resa della teoria; nessun cambio di dati.

**File toccati**
- (in aggiornamento)

## API che cambiano (per la chat del mobile)
- (in aggiornamento a fine fase 3)
