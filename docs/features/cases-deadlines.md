# Pratica dell'allievo (`AutoscuolaCase`) e scadenze

> **Riattivata con REG-847 (gestionale T-1.5, dicembre 2026).** Fino ad allora era
> deprecata (REG-458): 1.463 righe su 1.466 `status: "iscritto"` senza dati, 0
> appuntamenti collegati. Ora è **la pratica**: una per percorso patente, condivisa
> dal fascicolo (Fase 1) e dalla Motorizzazione (F3) con gli stessi nomi.
> Riferimenti: `plans/gestionale/002-fase1-fase2-analisi-prodotto.md` §8.2 e
> `plans/gestionale/003-integrazione-motorizzazione-progetto.md` §2.3.
>
> Le pagine web **Pratiche** e **Scadenze** restano spente (`notFound()`); la
> scheda pratica nuova arriva con T-1.25 (+ blocco Motorizzazione, 003 #18).

## Regole
- **Una pratica per percorso** (`licensePathId` unico). Nasce con il percorso e si
  chiude con lui: lo fa `lib/autoscuole/license-path-writes.ts`
  (`ensureActivePath`, `openNewPath` → `ensureCaseForPath`; `closeActivePath` →
  `closeCaseForPath`). Chi apre o chiude un percorso non deve ricordarsene.
- Un percorso aperto che trova una pratica **scollegata** dello stesso allievo se
  la prende (le date d'esame scritte lì restano).
- La **pratica corrente** = quella del percorso aperto, altrimenti la più recente:
  `findCurrentCase` (una query) o `pickCurrentCase` (su righe già caricate).
- `category` è storico: la categoria vera è quella del percorso (aggiornata anche
  da `updateOpenPath`).
- Le guide **non** si legano alla pratica (`AutoscuolaAppointment.caseId` resta
  null; lo scambio guide lo azzera). Le ore e i tipi svolti si contano per allievo
  / percorso, mai per `caseId`.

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
Additiva. Poi converte i dati (passi rieseguibili):
1. per ogni allievo il percorso corrente (aperto, altrimenti l'ultimo chiuso) si
   prende la pratica più recente, e ne eredita la categoria se mancava;
2. stati storici → `closed` se il percorso è chiuso o se è un doppione, altrimenti
   `incomplete`;
3. ogni percorso senza pratica ne riceve una (`incomplete` se aperto, `closed` se no).
Restano scollegate solo le pratiche di allievi senza percorso (56 in prod l'8/12) e
i doppioni.

## Lettori
- `app/api/autoscuole/me/route.ts` — date d'esame dalla pratica corrente.
- `app/api/mobile/auth/student-register/route.ts` — non crea più la pratica a mano:
  `ensureActivePath` / `updateOpenPath` creano percorso + pratica.
- `lib/autoscuole/lesson-policy.ts` — pratica corrente; tipi di guida svolti per
  allievo (prima filtrava per `caseId`, che non è mai valorizzato).
- `lib/autoscuole/exam-priority.ts`, `theory-reminders.ts` — leggono le date su
  tutte le pratiche: invariati.
- `lib/autoscuole/communications.ts` (`processAutoscuolaCaseDeadlines`) — invariato.
- `lib/actions/autoscuole.actions.ts` — `buildDrivingRegisterData` (pratica attiva
  = quella del percorso aperto), lista e dettaglio allievo (`theoryExamAt` dalla
  pratica corrente), cambio fase (data esame teoria sulla pratica corrente,
  creata col percorso se mancava), `createAutoscuolaCase` (pratica del percorso
  aperto), `getAutoscuolaDeadlines`.
- `lib/actions/autoscuole-swap.actions.ts` — `caseId: null` sulla guida ceduta.

## Key files
- `lib/autoscuole/case-status.ts`, `lib/autoscuole/cases.ts`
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
