# App titolare: backend dell'agenda «Tutti» (REG-795, 26/11/2026)

Backend del primo rilascio della nuova app mobile del titolare (REG-794). L'app
mostra l'agenda «Tutti» a colonne-istruttore. Il titolare, anche se non è
istruttore, agisce sulle guide come dal web.

## Disponibilità di tutti gli istruttori

`GET /api/autoscuole/agenda/availability?from=YYYY-MM-DD&to=YYYY-MM-DD`
(`app/api/autoscuole/agenda/availability/route.ts`).

- È un involucro sottile di `getInstructorAvailabilityForAgenda`, la stessa
  funzione dell'agenda web. Le fasce sono quindi identiche: settimana tipo,
  settimane pubblicate, eccezioni e, a funzione accesa, luogo con `locationId`
  e `inWeekly`.
- **Accesso**: solo titolare (`OWNER`), istruttore titolare (`INSTRUCTOR_OWNER`)
  o admin. Per gli altri ruoli risponde 403. La company è quella della sessione.
- **Intervallo**: giorni `YYYY-MM-DD` con `to` escluso, come li passa il web,
  da 1 a 42 giorni; fuori da questi limiti risponde 400.
- **Risposta**: `{ success, data: [{ instructorId, instructorName, days: { "YYYY-MM-DD": [{ startMinutes, endMinutes, locationName?, locationId?, inWeekly? }] } }] }`.
  Contiene solo gli istruttori attivi con un account. Un giorno senza fasce non
  compare tra le chiavi.
- **Mobile**: la usa `useSchoolAvailability`, al posto del ripiego su
  `availability/slots`.

## Disponibilità di un istruttore gestita dal titolare (REG-794 B1+B2)

- `GET|PATCH /api/autoscuole/instructors/[id]/availability-mode`, body
  `{ availabilityMode: "default" | "publication" }`, risposta
  `{ instructorId, availabilityMode }`. Solo titolare, istruttore titolare o
  admin (altrimenti 403); istruttore fuori dall'autoscuola: 404. Cambia solo
  quella chiave di `settings` e invalida l'AGENDA.
- `availability/slots` (POST e DELETE) ora invalida l'AGENDA, così il web vede
  subito la settimana tipo salvata dall'app. Le eccezioni (`availability/overrides`,
  anche `recurring`) la invalidavano già.
- Tutte le scritture di disponibilità verificano che l'istruttore (o il veicolo)
  sia dell'autoscuola di chi scrive, oltre al ruolo. Dettagli in
  `availability.md` → «Chi può scrivere la disponibilità».

Test: `tests/integration/api/autoscuole-instructor-availability-mode.test.ts`,
`tests/unit/autoscuole/availability-write-scope.test.ts`,
`tests/unit/autoscuole/availability-slots-cache.test.ts`.

## Permessi del titolare sulle guide (audit)

Le rotte mobile delle azioni sulle guide sono `/api/autoscuole/*`, con
`requireServiceAccess` e le stesse azioni del web. OWNER e INSTRUCTOR_OWNER
hanno `role: "admin"` (`deriveCompanyMemberRole`). Le restrizioni «solo le tue
guide» sono scritte come `isInstructor && role !== "admin"`, quindi il
titolare passa ovunque. Ogni lettura è filtrata per `companyId`.

| Azione (rotta) | Titolare | Istruttore | Note |
|---|---|---|---|
| Crea guida per un altro istruttore (`POST appointments`) | sì | solo per sé | `instructorId` verificato nella company |
| Sposta (`reschedule`) | sì, anche le passate (correzione) | solo le sue | |
| Annulla (`annul`, `cancel`) | sì, e decide l'esito del tardivo | solo le sue | |
| Elimina (`permanent-cancel`) | sì | solo le sue | **guardia aggiunta in REG-795** |
| Check-in / assente (`status`) | sì, senza finestra oraria | sue o da co-istruttore, da 10' prima | |
| Dettagli, cambio istruttore, pagellino (`PATCH appointments/[id]`) | sì; cambio sulle concluse entro 30 giorni | solo le sue | allievo escluso dal REG-796 |
| Esito d'esame (`exam-outcome`) | sì | sì | |
| Presenze nelle guide di gruppo | sì | sue o da co-istruttore | |
| Malattia, ferie e blocchi per un altro istruttore | sì | solo per sé | |
| Crea esame per un istruttore (`POST exam`) | sì, salva `instructorId` | sì | istruttore fuori dalla company → 404 |

Test: `tests/unit/autoscuole/owner-lesson-access.test.ts`,
`tests/integration/api/autoscuole-agenda-availability.test.ts`,
`tests/integration/api/autoscuole-exam-instructor.test.ts`.

**Allievo escluso dalla PATCH (REG-796, 26/11/2026)**: prima
`updateAutoscuolaAppointmentDetails` non escludeva l'allievo, che chiamando a
mano `PATCH appointments/[id]` poteva cambiare note, tipo, voto e pagellino di
una guida della sua autoscuola. Ora risponde «Operazione non consentita» a chi
non è titolare, admin o istruttore, prima ancora di cercare la guida.

Nessun chiamante lato allievo: in app la usano solo schermate dello staff
(`StudentNotesDetailScreen` sta nella tab Allievi e in `home/student-detail`,
visibili solo a titolare e istruttore; Gestisci guida, Road, pagellino), sul web
`EditAppointmentDialog`, `AutoscuoleStudentsPage` e `GroupLessonManageDialog`.
Test: `tests/unit/autoscuole/appointment-details-access.test.ts`.

## Esami creati dal fantasma

Il backend accettava e salvava già `instructorId`, sia nel ramo del titolare
(`createExamEvent`) sia in quello dell'istruttore della rotta (anche
INSTRUCTOR_OWNER). Era il mobile a non mandarlo: `CreateExamScreen` deve
passare l'istruttore della colonna.

## App titolare completa: allievi, nuovi utenti, cancellazioni tardive (piano mobile titolare/001 fase 3, 23/12/2026)

Route per l'app del titolare, tutte involucri delle STESSE server action del web (permessi e regole restano nelle
action; la company è sempre quella della sessione o del token dell'app). Solo commit locali sul branch
`feat/app-titolare`, non ancora su staging.

- `GET /api/autoscuole/students/:id/owner` (`app/api/autoscuole/students/[id]/owner/route.ts`): in una lettura
  telefono, fase (+ `phasesEnabled`, `hasQuizSeat`), blocco prenotazioni (`bookingBlocked`, `bookingBlockReason`,
  `bookingBlockUntil` YYYY-MM-DD), `weeklyBookingLimitExempt`, `assignedInstructorId` + istruttori autonomi, crediti
  (`available`, `unit`, `label`). Solo titolare/istruttore-titolare/admin (`isOwnerMember`), altrimenti 403.
- `PATCH` sulla stessa route: UN campo per richiesta (l'app salva al tocco), rimanda lo stato aggiornato.
  `bookingBlocked`(+`bookingBlockUntil`) → `toggleStudentBookingBlock`; `weeklyBookingLimitExempt` →
  `toggleWeeklyBookingLimitExempt`; `assignedInstructorId` → `assignStudentToInstructor`; `phone` →
  `updateStudentPhone`; `creditsDelta`(+`creditsUnit`) → `adjustAutoscuolaStudentLessonCredits` (grant/revoke dal
  segno); `phase`(+`theoryExamDate`, `grantSeat`) → `updateStudentPhase`.
- `POST /api/autoscuole/company-users` (`app/api/autoscuole/company-users/route.ts`): «Aggiungi istruttore»
  (`role: INSTRUCTOR`, nome, email, password) e «Nuovo allievo» (`role: STUDENT`, telefono + `loginWithPhone` o
  email + password, patente, cambio, fase, istruttore autonomo) → `createCompanyUser`.
  `createCompanyUser` (`lib/actions/user.actions.ts`) ora riconosce anche l'utente del token dell'app
  (`getActiveCompanyContext`) quando manca il cookie di sessione: prima da mobile rispondeva «Non autenticato.».
  Il controllo «solo gli admin della company» è invariato.
- `POST /api/autoscuole/late-cancellations/:id` `{ action: "charge" | "dismiss" }` → `resolveLateCancellation`.
  L'elenco da decidere l'app lo legge da `GET /api/autoscuole/students/bootstrap` (`late`), già esistente.

## Comunicato e campanella del titolare nell'app (piano mobile titolare/001 fase 4, 23/12/2026)

- `POST /api/autoscuole/broadcast` (`app/api/autoscuole/broadcast/route.ts`): «Invia comunicato» dell'app, la stessa
  push del `ComunicatoDialog` del web → `sendBroadcastPush` (solo titolare). Corpo `{ title (80), body (300),
  role: "OWNER"|"INSTRUCTOR"|"STUDENT"|null, dryRun? }`. Con `dryRun: true` NON invia niente: torna `targeted` e
  `counts` (`all`, `OWNER`, `INSTRUCTOR`, `STUDENT`, da un `groupBy` dei membri). L'app lo chiama all'apertura della
  tab Tu per mostrare «Arriva a N persone» senza richieste al tocco. Come sul web, il filtro per ruolo è esatto
  (`INSTRUCTOR_OWNER` sta solo in «Tutti»).
- Recupero notifiche (`GET /api/autoscuole/notifications`): per il titolare, se l'app dichiara
  `supports=student_cancellation`, le righe `AutoscuolaNotification` kind `student_cancellation` degli ultimi 14
  giorni (le stesse della campanella web, `owner-notifications.md`) con id `student_cancellation_<id>` e
  `{ appointmentId, startsAt, studentId, studentName, instructorName }`. Letto/non letto resta del telefono (non
  tocca `readAt` del web).

## Agenda, utenti, abbonamento e Segretaria del titolare nell'app (piano mobile titolare/001 fase 7, 23/12/2026)

Route nuove (involucri delle server action del web, stessi permessi):
- `POST /api/autoscuole/appointments/dismiss-cancelled` `{ appointmentIds }` (max 20) =
  `dismissCancelledAppointmentsFromAgenda` («Togli dall'agenda» delle guide annullate da sostituire).
- `GET /api/autoscuole/company-users` = `getCompanyUsers` senza gli allievi (`{ users, me }`, righe `active` o
  `invited`); `PATCH|DELETE /api/autoscuole/company-users/:userId` = `updateUser` (solo ruolo OWNER /
  INSTRUCTOR_OWNER / INSTRUCTOR) e `deleteUser`, con guardia: mai sé stessi né un allievo;
  `POST /api/autoscuole/company-users/invites` = `createCompanyInvite` (manda l'email d'invito),
  `DELETE /api/autoscuole/company-users/invites/:inviteId` = `cancelCompanyInvite`.
- `GET /api/autoscuole/plan` = `getCompanyPlan` (abbonamento in sola lettura).

Per il token dell'app: `requireCompanyAdminContext` (`user.actions.ts`) e `createCompanyInvite`/`cancelCompanyInvite`
(`invite.actions.ts`) prendono l'utente da `membership.userId` quando manca la sessione col cookie. In
`getCompanyUsers` il ruolo di un invito senza `autoscuolaRole` si ricava da `role` (admin → OWNER).
L'app usa anche, senza modifiche, `PUT /api/autoscuole/day-notes`, `GET /api/autoscuole/voice/overview` e
`GET /api/autoscuole/voice/calls`.
