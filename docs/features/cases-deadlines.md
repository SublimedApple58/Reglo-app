# Pratica dell'allievo (`AutoscuolaCase`) e scadenze

> **Riattivata con REG-847 (gestionale T-1.5, dicembre 2026).** Fino ad allora era
> deprecata (REG-458): 1.463 righe su 1.466 `status: "iscritto"` senza dati, 0
> appuntamenti collegati. Ora è **la pratica**: una per percorso patente, condivisa
> dal fascicolo (Fase 1) e dalla Motorizzazione (F3) con gli stessi nomi.
> Riferimenti: `plans/gestionale/002-fase1-fase2-analisi-prodotto.md` §8.2 e
> `plans/gestionale/003-integrazione-motorizzazione-progetto.md` §2.3.
>
> ⚠️ **Solo con il modulo «Gestionale» acceso** (`limits.gestionaleEnabled`,
> REG-961; helper `lib/autoscuole/gestionale.ts`). Regola dell'8/12/2026: **a
> modulo spento niente cambia** — pratiche «iscritto» scollegate dal percorso,
> nessuna pratica nuova col percorso, lettori che danno la stessa riga di prima.
>
> Le pagine web **Pratiche** e **Scadenze** restano spente (`notFound()`); la
> scheda pratica nuova arriva con T-1.25 (+ blocco Motorizzazione, 003 #18).

## Regole (modulo acceso)
- **Una pratica per percorso** (`licensePathId` unico). Nasce e si chiude col
  percorso: `lib/autoscuole/license-path-writes.ts` chiama `syncCaseWithPath`
  dopo ogni scrittura, che a modulo spento non fa niente.
- **All'accensione del modulo** si convertono le pratiche dell'autoscuola:
  `convertCompanyCases` (`lib/autoscuole/case-conversion.ts`). La lancia da sé il
  backoffice (`updateCompanyService`) a ogni salvataggio col modulo acceso:
  idempotente, e se fallisce il salvataggio lo dice e risalvare la riprova. Dal
  REG-872 gira nella stessa transazione del salvataggio
  (`applyGestionaleSwitchOn`): se fallisce, il modulo non resta acceso. A mano:
  `scripts/gestionale/reg847-converti-pratiche.ts --company <id> [--apply]`.
- Un percorso aperto che trova una pratica **scollegata** dello stesso allievo se
  la prende (diventa `incomplete`; le date d'esame restano).
- Scelta della pratica nei lettori — **uguale a prima quando nessuna pratica è
  collegata**, cioè sempre a modulo spento:
  - `findCurrentCase` / `pickCurrentCase` (date d'esame): pratica del percorso
    aperto, altrimenti la creata per ultima;
  - `pickActiveCase` (registro guide, lesson policy): pratica del percorso aperto
    se non chiusa, altrimenti l'aperta aggiornata per ultima.
- `category` è storico: la categoria vera è quella del percorso.
- Le guide **non** si legano alla pratica (`caseId` sempre null). A modulo acceso la
  lesson policy non filtra più per `caseId`; a modulo spento sì, come prima.

## Stati (`status`)
`incomplete` → `ready` → `sending` → `sent` → `to_fix` / `payment_retry` / `blocked` → `pink_sheet` → `closed`
- F1 (fascicolo, libreria T-1.10) porta `incomplete` ↔ `ready`; tutto il resto è
  di F3. Lo stato grezzo del Ministero sta in `ministryStatus`.
- Costanti ed etichette in `lib/autoscuole/case-status.ts` (puro, usabile dal
  client); `isOpenCaseStatus` = tutto tranne `closed` (e le vecchie parole di
  chiusura, per sicurezza).
- `createAutoscuolaCase` accetta solo `incomplete`/`ready`;
  `updateAutoscuolaCaseStatus` solo gli stati qui sopra.

## Campi (002 §8.2)
| Gruppo | Campi | Chi li scrive |
|---|---|---|
| Storici | `category`, `status`, `theoryExamAt`, `drivingExamAt`, `pinkSheetExpiresAt`, `medicalExpiresAt` | — |
| Collegamento | `licensePathId` | F1 |
| Iscrizione e fascicolo | `enrolledAt`, `readyAt`, `readinessIssues` (JSON `ReadinessIssue[]`) | F1 |
| Certificato medico | `medicalProtocol`, `medicalVisitAt`, `medicalDoctorType` (`monocratic`/`commission`), `medicalRestrictions` (JSON) | F1 |
| Foglio rosa e tentativi | `pinkSheetIssuedAt`, `pinkSheetStatino`, `theoryAttempts`, `drivingAttempts` | F3 (a mano finché F3 non è attivo) |
| Motorizzazione | `practiceType`, `ministryVariant`, `ministryStatus`, `marcaOperativa`, `ministryProtocol`, `paymentCode`, `sentDataHash`, `lastErrorCode`, `lastErrorMessage`, `attempts`, `submittedByUserId` (→ `User`), `submittedAt`, `lastSyncedAt` | F3 |

## Migrazione `20261208230000_reg847_autoscuola_case`
Solo DDL additivo (colonne, indice unico su `licensePathId`, indice
`companyId,status`, FK verso percorso e `User`). Nessuna riga toccata. La
conversione è per autoscuola (vedi sopra): in prova su dev, l'autoscuola di test
passa da 2 pratiche «iscritto» a 2 `closed` + 11 `incomplete`, e una seconda
esecuzione non cambia niente.

## Lettori
- `app/api/autoscuole/me/route.ts` — date d'esame dalla pratica corrente.
- `app/api/mobile/auth/student-register/route.ts` — crea la pratica «iscritto»
  come sempre; a modulo acceso anche il percorso aperto, che se la prende.
- `lib/autoscuole/lesson-policy.ts` — `pickActiveCase`; filtro per `caseId` solo a
  modulo spento (come prima).
- `lib/autoscuole/exam-priority.ts`, `theory-reminders.ts` — leggono le date su
  tutte le pratiche: invariati.
- `lib/autoscuole/communications.ts` (`processAutoscuolaCaseDeadlines`) — invariato.
- `lib/actions/autoscuole.actions.ts` — `buildDrivingRegisterData` (pratica attiva
  = quella del percorso aperto), lista e dettaglio allievo (`theoryExamAt` dalla
  pratica corrente), cambio fase (data esame teoria sulla pratica corrente; a
  modulo acceso creata col percorso se mancava), `createAutoscuolaCase` e
  `updateAutoscuolaCaseStatus` (a modulo acceso: pratica del percorso aperto e solo
  stati nuovi; a modulo spento come prima), `getAutoscuolaDeadlines`.
- `lib/actions/autoscuole-swap.actions.ts` — `caseId: null` sulla guida ceduta.

## Key files
- `lib/autoscuole/gestionale.ts` (interruttore), `case-status.ts`, `cases.ts`,
  `case-conversion.ts`, `scripts/gestionale/reg847-converti-pratiche.ts`
- `lib/autoscuole/license-path-writes.ts`
- `lib/actions/autoscuole.actions.ts`, `lib/autoscuole/communications.ts`
- `components/pages/Autoscuole/AutoscuoleCasesPage.tsx` (spenta, non importata),
  `AutoscuoleDeadlinesPage.tsx`
- Test: `tests/unit/autoscuole/cases.test.ts`

## Connected features
- **Percorsi patente** — la pratica nasce e muore col percorso.
- **Fascicolo allievo (T-1.10, REG-852)** — scrive `ready`/`readyAt`/`readinessIssues`.
- **Motorizzazione (F3)** — scrive i campi Motorizzazione e gli stati dopo `ready`;
  le sue tabelle puntano ad `AutoscuolaCase`.
- **Communications** — promemoria scadenze (foglio rosa, certificato medico).
- **Fasi allievo** — il cambio fase scrive `theoryExamAt`.

## Rilascio di REG-847
1. `pnpm migrate:<ambiente>` (solo DDL, nessuna riga toccata).
2. Per le autoscuole che avevano **già** il modulo acceso prima del rilascio (in
   prod «Autoscuola Reglo», `2473cba9-6b1a-4d53-a856-edf029a2ff49`, acceso l'8/12):
   `DOTENV_CONFIG_PATH=.env.prod NODE_OPTIONS=--require=dotenv/config npx tsx
   scripts/gestionale/reg847-converti-pratiche.ts --company <id>` (prova a secco),
   poi con `--apply`. In alternativa basta risalvare la scheda dal backoffice.
