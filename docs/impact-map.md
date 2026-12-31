# Feature Impact Map — Reglo

When modifying a feature, read its connected features to verify nothing breaks.

## Adjacency List

- → **Agenda web v3 (20/12)**: la v3 (`components/agenda-v3/`) e l'Agenda di prima (`AutoscuoleAgendaPage`, ancora usata da consorzi e affiliate) chiamano le stesse server action e leggono lo stesso bootstrap. Chi cambia un'azione delle guide, dei gruppi, degli esami o dei blocchi la cambia per entrambe. La v3 importa da `AutoscuoleAgendaPage` le regole del veicolo precompilato. Vedi `features/agenda-v3.md`.
- → **Allievi web v2 (20/12)**: la v2 (`components/students-v2/`) e la pagina di prima (`AutoscuoleStudentsPage`, ancora usata da consorzi e consorziate con Reglo) chiamano le stesse server action. Chi cambia un'azione di allievi, guide, crediti, fascicolo, invito o nuovo percorso la cambia per entrambe; la v2 riusa `EntryBody` del fascicolo, `PresenceSeg`/`CancelSheet` dell'Agenda v3, `InviteCodeDialog`, `FormerStudentPanel`, `StartNewLicensePathDialog`. Vedi `features/allievi-v2.md`.

- → **Presenze teoria (REG-1004)**: tabella `AutoscuolaTheoryAttendance` agganciata al blocco `theory_lesson` (cascade). `createInstructorBlock`/`updateInstructorBlock` accettano `studentIds`; eliminare una lezione cancella le sue presenze; la GET `students/[id]/quiz` porta anche `theoryLessons` (tab Quiz della scheda allievo). Vedi `features/presenze-teoria.md`.

- → **Blocchi alla prenotazione dell'allievo (REG-1007)**: limite settimanale (`resolveStudentWeeklyLimit`) e giorni riservati agli esami (`examPriorityBlockedDays`) hanno UN solo calcolo per mappa dei giorni, orari, conferma, posti liberati e Passaguida: chi cambia la regola in un punto la cambia per tutti. La settimana è in ora italiana anche per i controlli dello staff (`autoscuole.actions.ts`). I `code` dei rifiuti e `dayReasons` li legge l'app mobile. Vedi `features/student-booking-blocks.md`.

Each entry: **Feature** → list of features it connects to, with reason.

### Appointments
- → **App titolare (REG-795)**: le rotte mobile delle azioni sulle guide fanno passare il titolare puro perché OWNER/INSTRUCTOR_OWNER hanno `role: "admin"`; chi cambia una guardia `isInstructor && role !== "admin"` cambia anche cosa fa il titolare dall'app. Tabella dei permessi in `features/owner-mobile-agenda.md`
- → **Pausa tra le guide (REG-484)**: ogni guida prenotata crea subito dopo di sé un `AutoscuolaInstructorBlock` `reason="lesson_buffer"` sull'istruttore (`createLessonBufferBlock`, chiamato da `createAutoscuolaAppointment`, `createAutoscuolaAppointmentBatch`, `createBookingRequest`, `respondWaitlistOffer`). **Il blocco non segue la guida**: annullo/spostamento/rimozione lo lasciano orfano, va tolto a mano. Vedi `features/lesson-buffer.md`
- → **Payments**: cancel refunds credits (`refundLessonCreditIfEligible`; l'annullo web `annulFutureAppointment` rende il credito via `adjustStudentLessonCredits` o azzera l'importo `waived`), confirm consumes credits, settlement charges Stripe, `coverAppointmentWithLessonCredit` applica il credito (1 guida o la durata in minuti, REG-783) a una guida da pagare
- → **Blocchi guide annullate (REG-623)**: con `cancelledLessonBlocks` acceso, ogni annullata `manual_cancel` (o `operational_cancel` + `school_fault`) resta in agenda come blocco finché **una riga attiva dello stesso istruttore** (anche co-istruttore) non copre l'orario. Derivato, non salvato (`findCancelledLessonBlocks`): chi cambia `cancellationKind`, i motivi di `operational_cancel` o l'appartenenza alla colonna istruttore cambia anche quali blocchi compaiono. La X scrive solo `agendaDismissedAt`. REG-624: la nota dell'ufficio (`agendaNote`) passa dalla rotta **bootstrap condivisa con il mobile**, che la toglie se manca `officeNotes=1` o il ruolo non è titolare/admin (`withOfficeNotes`): chi tocca quella rotta o la sua cache non deve far trapelare la nota all'app. Vedi `features/cancelled-lesson-blocks.md`. Lo stesso filtro toglie le **note del giorno** (REG-632, `dayNotes`): vedi `features/day-notes.md`
- → **Repositioning (rimosso 2026-06-09)**: l'annullo annulla e basta; il vecchio motore e la route `/reposition` non esistono più (vedi `operational-cancellation.ts`)
- → **Notifications**: push on create/cancel/reschedule/propose (l'annullo web via `annulFutureAppointment` notifica con reason `owner_delete`)
- → **Cache**: invalidates AGENDA + PAYMENTS
- → **Communications**: case status change triggers notifications
- → **Booking Engine**: booking request creates appointments via slot matcher
- → **Vehicles (M:N + auto al seguito, 2026-06-24)**: an appointment reserves **N vehicles** via the `AutoscuolaAppointmentVehicle` join (`role=primary|follow`); `vehicleId` stays = the primary. A moto lesson may add a follow car. Any busy-interval builder / conflict-check must read the join, not just `vehicleId` (`slot-matcher`, `autoscuole-availability.actions`, `createAutoscuolaAppointment`, `communications.freeSlotLicenseKeysTomorrow`). `updateAutoscuolaAppointmentDetails({vehicleId, followVehicleId})` reconciles the join. Swaps exclude follow-car lessons. See `features/vehicles.md`.
- → **Cases & Deadlines**: le guide NON sono legate alla pratica (`caseId` sempre null dal REG-847; lo scambio lo azzera). Progressi per allievo/percorso, mai per `caseId`
- → **Penalties**: annullo tardivo → coda "Cancellazioni tardive". Dal redesign 2026-07-20 il titolare può decidere subito nel dialogo "Annulla guida" (`annulFutureAppointment`, `lateOutcome` penalize/waive/defer) oppure lasciare `defer` per il pannello. Il **preavviso** dell'allievo (`manual_cancel`) è ricalcolato e mostrato in modo permanente nel dettaglio allievo (Pill "Preavviso" + badge "Tardiva"). `resolveLateCancellation` ora restituisce davvero il credito su "dismiss"; CTA dinamici (`creditApplied` da `getLateCancellations`). Vedi `features/penalties.md`
- → **Redesign cancellazioni / dialogo unico (`CancelAppointmentDialog`, 2026-07-20)**: due sole azioni web condivise agenda↔dettaglio allievo.
  - **"Annulla guida"** (future) → `annulAutoscuolaAppointment({appointmentId, lateOutcome})` → core `annulFutureAppointment` (`operational-cancellation.ts`): `manual_cancel`, libera slot, notifica; esito credito/penale per copertura (credit/money/none) × tempistica (`isLate` vs `penaltyCutoffAt`). Impatta **Payments** (refund credito o `waived`/`unpaid`) e **Penalties** (coda su `defer`). Owner/admin decidono l'esito; istruttore non-titolare → sempre `defer`.
  - **"Rimuovi dallo storico"** (passate) → `hardCleanupAutoscuolaAppointment({appointmentId, keepInHours?, refundCredit?})` → core `removeAppointmentFromRecord` (ex `hardCleanupAppointment`, non più future-only): marcatore `record_cleanup`. `getAutoscuolaStudentDrivingRegister` + agenda filtrano `record_cleanup` → sparisce da storico/agenda/conteggi. `keepInHours=false` → `cancelled` (fuori da **Instructor Hours** + slot liberati); `keepInHours=true` → stato invariato → **RESTA nelle Instructor Hours** (asimmetria voluta, vedi `features/instructor-hours.md`). `refundCredit=true` → +1 credito se coperta e non resa. Bulk `hardCleanupAutoscuolaAppointmentsByStudent` esiste ma non più esposto nel web.
  - **"Copri con credito"** → `coverAppointmentWithLessonCredit({appointmentId})`: applica 1 credito a una guida da pagare (guide di gruppo). Impatta **Payments** (−1 credito, `creditApplied`).
  - Azioni legacy `cancelAutoscuolaAppointment`/`deleteAutoscuolaAppointment`/`permanentlyCancelAutoscuolaAppointment` restano SOLO per il mobile (e trigger owner-notifications).
- → **Mobile**: types `AutoscuolaAppointmentWithRelations` used in 14 screens; il ramo `light` di `getAutoscuolaAppointmentsFiltered` ora espone `cancelledAt/penaltyAmount/penaltyCutoffAt/lateCancellationAction` per la vista mobile "Guide annullate" (allievo)
- → **Più istruttori su gruppi ed esami (REG-585, 2026-10-01)**: `instructorId` resta il **principale**; i colleghi stanno in `AutoscuolaAppointmentInstructor` / `AutoscuolaGroupLessonInstructor`. Chi tocca una query che filtra per istruttore (agenda, ore, conflitti) deve ricordarsi l'`OR` sui `coInstructors`, altrimenti le guide condivise spariscono per il collega o gli si lascia prenotare un orario già occupato. Vedi `features/group-lessons.md`.
- → **Group Lessons (per-student notes, 2026-06-16)**: a group-lesson seat is an appointment, so `updateAutoscuolaAppointmentDetails({notes})` is the per-student note editor; the seat note reaches the student via the normal `getAppointments`/`latest-note` paths (mobile teal note card). See `features/group-lessons.md`.
- → **Group Lessons MOTO (`kind="moto"`, 2026-06-25)**: a moto group reserves a **fleet of motos** (`AutoscuolaGroupLessonVehicle`) + **one shared follow car** (`AutoscuolaGroupLesson.followVehicleId`) — both reserved at the **container level** for the whole window (`group-lesson-busy.ts`). Each participant gets an **auto-assigned** fleet moto (`lib/autoscuole/group-moto.ts`); mixed categories allowed. `findGroupLessonOverlap` now takes `vehicleIds[]` and checks other containers' fleet/follow car. Any new group-lesson conflict check must consider the fleet + follow car, not a single `vehicleId`. See `features/group-lessons.md`.
- → **Moto per partecipante (REG-636, 2026-10-27)**: la moto di un posto si cambia SOLO con `setGroupLessonParticipantMoto` (lock `FOR UPDATE`, scambio confermato, rotazione), che riscrive insieme `appointment.vehicleId` e la riga `AutoscuolaAppointmentVehicle role="primary"`. Chi scrive la moto di un posto altrove deve tenere allineati i due campi (l'agenda REG-633 e i conflitti leggono il join). Il mobile replica le regole in `src/utils/groupMoto.ts`: cambiarle da una parte sola fa divergere anteprima e server.
- → **Tipo guida moto (birilli/strada, REG-399 + REG-406)**: campo strutturato opzionale `motoLessonType` (`"birilli"|"strada"|null`) — su `AutoscuolaAppointment` per le guide moto **individuali** (REG-399) e su `AutoscuolaGroupLesson` (`kind="moto"`) per le guide di **gruppo moto** (REG-406, tipo condiviso a livello di container). Si imposta in creazione (popover moto / `GroupLessonCreateDialog` in modalità Moto) e in modifica (`updateAutoscuolaAppointmentDetails` / `updateGroupLesson`); serializzato dal bootstrap agenda (`motoLessonType` sulle individuali, `groupLessonMotoType` sui gruppi, anche sui placeholder `gl-empty:`) → stesso badge pill sul blocco + riga popover. Modulo condiviso `lib/autoscuole/moto-lesson-type.ts`. Mobile: l'istruttore/titolare lo crea/gestisce e lo vede in agenda (REG-406); **l'allievo vede ora il tipo delle guide di GRUPPO moto** — negli **inviti** (scelta a quale iscriversi: `getGroupLessonInvites` ora serializza `motoLessonType` → `GroupLessonInvite.motoLessonType` → riga sulla card), nel **dettaglio** guida di gruppo e nella **home** (card guida prenotata, da `AutoscuolaAppointment.groupLessonMotoType`). Anche le guide moto **INDIVIDUALI** lato allievo mostrano ora il tipo (home hero card + dettaglio guida); ha richiesto di aggiungere `motoLessonType` al `select` del ramo `light` di `getAutoscuolaAppointmentsFiltered`. See `features/moto-lesson-type.md`.

### Locations (Sede e luoghi)
- → **Motore per luogo (REG-705d)**: ogni nuovo punto del motore che legge la disponibilità degli istruttori PER UN ALLIEVO deve passare da `scopeResolver` (+ `passesLocationChangeBuffer` per la pausa) di `lib/autoscuole/location-booking.ts`, altrimenti mostra fasce di luoghi che l'allievo non ha. Chi scrive fasce passa da `lib/autoscuole/range-locations.ts` (sanificazione del `locationId`). La lista slot a funzione accesa aggiunge `locationId`/`locationName` agli slot (consumati dall'app allievo, 705-e).
- → **Disponibilità per luogo (REG-705)**: `CompanyMemberLocation` (allievo ↔ luoghi) si scrive SOLO da `lib/autoscuole/member-locations.ts`, che tiene l'invariante col luogo di default (REG-392: se l'allievo ha dei luoghi, il principale è uno di questi) → **chi scrive `CompanyMember.defaultLocationId` passa da `setStudentDefaultLocationKeepingInvariant`**. `softDeleteLocation` chiama `detachArchivedLocationFromMembers` nella stessa transazione. Interruttore `limits.availabilityByLocation` effettivo solo con ≥ 2 luoghi attivi. Le liste allievi espongono `locationIds` (mock di prisma nei test: serve `companyMemberLocation.findMany`). Vedi `features/availability-by-location.md`.
- → **Ruoli sulle scritture della disponibilità (REG-717)**: ogni azione/API che scrive fasce, override o settimana tipo chiama `assertCanWriteAvailability` (titolare tutto, istruttore sé + veicoli, allievo solo le proprie preferenze). Il cambio rapido dall'agenda (`setAgendaBandLocation`) non azzera `availabilityOverrideApproved`. `getAutoscuolaInstructors` dà `inviteCode` degli istruttori solo al titolare (la lista la legge anche la Home allievo). Vedi `features/availability.md`.
- → **Appointments**: guide e prenotazioni selezionano un luogo (default = sede `isDefault`); mostrato agli allievi nel dettaglio guida
- → **Mobile — Disponibilità (REG-639)**: `AutoscuolaLocation.coverPhotoKey` (solo la sede) esce come `coverPhotoUrl` in `/api/mobile/me` per ogni company (`lib/autoscuole/location-cover.ts`); l'app istruttore la usa come copertina di Disponibilità (tipo `CompanySummary.coverPhotoUrl` in `reglo-mobile/src/types/regloApi.ts`). Chi cambia `/api/mobile/me` o il modo di firmare gli URL R2 tocca anche questo.
- → **Mobile**: dettaglio guida apre Google Maps quando `isPrecise` (address+coords da Google Places)
- → **Appointments / Vehicles / License (luogo per tipo di patente, REG-409)**: `AutoscuolaLocation.licenseCategories` assegna a ogni luogo uno o più tipi di patente; in creazione guida il campo "Luogo" si precompila con **precedenza default allievo (REG-392) → luogo della patente → sede** (`lib/autoscuole/location-for-license.ts`, puro e testato). La patente della guida è quella del **veicolo** se selezionato, altrimenti il percorso dell'allievo → **chi tocca `licenseCategory` su veicoli o allievi cambia anche il luogo precompilato**. Una categoria appartiene a un solo luogo per company: l'esclusività è applicata in transazione da `setLocationLicenseCategories`, quindi **ogni nuovo path che scrive un luogo deve passare da lì**, mai da un `update` diretto su `licenseCategories`. Archiviare un luogo libera le sue categorie.
- → **Interruttore «Luoghi diversi per tipo di patente»** (`limits.locationsByLicense`, ottobre 2026): tutto quanto sopra è **opzionale**. Spento, ogni luogo vale per tutte le patenti e la precedenza si accorcia a *default allievo → sede*. L'applicazione sta in un punto solo: `listLocationsForCompany` — l'unica porta da cui i luoghi raggiungono i client — restituisce le categorie vuote, e lo stesso filtro (`withoutLicenseCategories`) è replicato nei due resolver server-side che caricano i luoghi da sé. **Chi aggiunge un terzo lettore di luoghi deve passarci**, altrimenti il flag lo salta. Senza scelta esplicita lo stato si deduce dai luoghi (`locationsByLicenseEnabled`): nessuna migrazione e nessun backfill, chi lo usava già continua come prima.
- → **Guide di gruppo (follow-up 2026-09-19)**: il container ha ora il suo luogo
  (`AutoscuolaGroupLesson.locationId`, migrazione additiva) e lo **copia su ogni
  seat** nei 3 punti che creano un posto (`createGroupLesson`,
  `addGroupLessonParticipant`, `respondGroupLessonInvite`) → **chi aggiunge un
  quarto punto di creazione seat deve propagarlo**, altrimenti quell'allievo non
  vede nessun luogo. La precedenza è quella della guida singola letta al plurale
  (`resolveGroupPrefilledLocationId`): default degli allievi se concordi → luogo
  della patente se i veicoli concordano → sede; in moto la patente viene dalla
  **flotta**, mai dall'auto al seguito. `updateGroupLesson` NON tocca il luogo.
  See `features/group-lessons.md`.
- → **Prenotazione allievo da app + mobile (follow-up 2026-09-19)**: entrambi allineati alla stessa precedenza. L'auto-prenotazione (`createBookingRequest`, `respondWaitlistOffer`) non scrive più la sede hardcoded ma passa da `resolveStudentBookingLocationId` (`lib/autoscuole/locations.ts`) → **chi cambia la precedenza cambia anche il luogo delle guide prenotate dagli allievi**. Dal **REG-725** il mobile la applica: `reglo-mobile/src/utils/locationForLicense.ts` è la copia 1:1 di `lib/autoscuole/location-for-license.ts` → **chi cambia la regola la cambia in entrambi** (stessa suite di test). Il resolver legge anche `licenseTransmissions` (cambio per patente) e i luoghi dell'allievo (`locationIds` delle liste allievi, REG-705): chi toglie `locationIds` dalle liste o il campo dalle API dei luoghi spegne una parte della regola.

### Availability
- → **Booking Engine**: `getPublicationModeFilter()` gates student booking; slot-matcher reads weekly/daily/published data
- → **Repositioning**: reposition uses slot-matcher which reads availability
- → **Notifications**: publication triggers `availability_published` push
- → **Cache**: invalidates AGENDA
- → **Instructor Clusters**: `parseInstructorSettings()` for availabilityMode
- → **Disponibilità allievo (REG-802)**: motore (`createBookingRequest`), slot liberi e calendario (fascia prioritaria per giorno), proposte all'istruttore (`slot-matcher`), lista d'attesa e scambi leggono le fasce dell'allievo SOLO con `rangesForDay` / `isRecordCoveringMinutes` di `lib/autoscuole/availability-record.ts`: chi aggiunge un lettore non legga `ranges`/`daysOfWeek` piatti (con `rangesByDay` sono vuoti). Letture: `canReadAvailability` (allievo solo le sue). Vedi `features/availability.md`
- → **Disponibilità solo a chi prenota (REG-837)**: lo step Disponibilità dipende dalla policy di prenotazione dell'allievo (`studentBooksFreely`, modalità `open`). Chi cambia `appBookingActors` / `studentBookingExceptions`, la loro cascata per percorso o gruppo, o `studentBookingPolicyForMember` cambia a chi l'app chiede le disponibilità (`getStudentAvailabilityStepMode`, `signupAvailabilityDue`). Slot liberato, scambi e posti di domani NON filtrano più per disponibilità dell'allievo: non rimettere quel filtro.
- → **Onboarding allievo (REG-802)**: `/api/mobile/me` espone `onboarding.steps` calcolati da `getStudentOnboarding` (profilo `User.profileCompletedAt`, cellulare, step Disponibilità con `studentAvailabilityStepMode`): chi cambia fasi dell'allievo (`studentPhase`), percorsi patente aperti o la riga di disponibilità dell'allievo cambia cosa l'app blocca. Chi crea un allievo che usa già l'app deve valorizzare `profileCompletedAt` (oggi: Primo accesso, registrazione dall'app). Vedi `features/student-availability-onboarding.md`
- → **Mobile**: `InstructorAvailabilityScreen`, `PublicationModeEditor`, booking flow in `AllievoHomeScreen`
- → **App titolare (REG-795)**: `GET /api/autoscuole/agenda/availability` espone `getInstructorAvailabilityForAgenda` al mobile (`useSchoolAvailability`): chi cambia la forma delle fasce dell'agenda web la cambia anche all'app. Vedi `features/owner-mobile-agenda.md`
- → **App titolare (REG-794 B1/B2)**: `instructors/[id]/availability-mode` scrive solo `settings.availabilityMode` (chi aggiunge campi a `settings` non li perde); `assertCanWriteAvailability` ora verifica anche che il proprietario sia dell'autoscuola, e vale per web e app; `availability/slots` invalida l'AGENDA come il salvataggio web

### Lezione teorica (agenda)
- **È un** `AutoscuolaInstructorBlock` con `reason:"theory_lesson"` (nessuna migrazione, nessun modello nuovo)
- → **Availability**: `getAllAvailableSlots`/`getDateAvailabilityMap` la sottraggono già (carve dei block); la fascia sparisce agli allievi
- → **Appointments/Booking**: `verifyInstructorAvailability` + overlap-check in create/reschedule rifiutano guide/esami/gruppi sovrapposti
- → **Instructor Absences**: stesso modello/rendering (`blockTint`/`formatBlockReason`) ma NON è un'assenza (niente cancellazione guide)
- → **Creazione**: solo web (`AutoscuoleAgendaPage` menu ＋ + popover veloce, `blockKind`), riusa `createInstructorBlock`
- → **Mobile**: visualizza + crea (istruttore per sé); dot calendario indaco; `weeklyAgenda.ts` `BLOCK_PRESENTATION.theory`
- → **Quiz / capitoli** (REG-1006): argomento della lezione = `chapterId` → `QuizChapter` (facoltativo, `SetNull`); icona del capitolo `quizChapterIconSrc`; elenco `GET /api/autoscuole/theory-lessons/chapters`
- → **Presenze teoria** (REG-1004): `presentCount` nel bootstrap agenda per la riga «N presenti» del blocco
- → **Agenda v3** (REG-1006): tipo a sé (`kind "teoria"`, pill «Teoria», `TheoryLessonPanel`); `updateInstructorBlock` rifiuta il cambio di tipo (`theoryReasonChangeError`)

### Prenotazione allievi «solo eccezioni»
- → **Booking Engine**: `ensureStudentCanBookFromApp({channel})` decide prenotazione libera e finestra «ultimo minuto» (`bookableUntil` filtra available-slots, date-availability, booking-requests).
- → **Waitlist / slot liberato** (`autoscuole-availability.actions`): destinatari, elenco offerte, accettazione e recupero notifiche usano il canale `slot_fill`. Chi tocca il broadcast deve passare da `filterStudentsByBookingChannel`.
- → **Group lessons**: inviti, elenco e accettazione col canale `group_seat`.
- → **Swaps**: destinatari senza bloccati/non in pratica; la modalità NON conta (solo `swapEnabled`).
- → **Communications**: job posti vuoti per allievo (percorso, blocco, fase, ultimo minuto).
- → **Instructor Clusters**: eccezioni anche sul gruppo autonomo, stessa cascata di `appBookingActors`; lo schema web `instructorSettingsSchema` deve elencarle (il web rimpiazza tutto il JSON).
- → **Notifications**: recupero allievo filtrato per canale; «Nuove disponibilità» solo in modalità aperta; testi cambio fase.
- → **Mobile**: `booking-options.bookingPolicy` e push `available_slots` con `lastMinute`.

### Booking Engine
- → **Availability**: reads weekly, daily overrides, published weeks, holidays
- → **Appointments**: creates appointments when booking confirmed
- → **Payments**: captures payment snapshot on booking
- → **Instructor Clusters**: respects cluster assignments, autonomous mode
- → **Penalties**: booking governance enforces limits to prevent abuse
- → **Group Lessons**: scheduled containers (even empty) are busy intervals for instructor+vehicle (`lib/autoscuole/group-lesson-busy.ts`, fix 2026-06-12)

### Payments & Credits
- → **Appointments**: settlement/retry/penalty reads appointment data; refund on cancel
- → **Swaps**: `refundAppointmentCredit(swap_refund)` + `consumeLessonCreditIfAvailable(swap_consume)`, nell'unità dei crediti dell'autoscuola (REG-783)
- → **Appointments (REG-783)**: spostamento e modifica dettagli chiamano `syncAppointmentCreditToDuration` (crediti a minuti); ogni rimborso passa da `refundAppointmentCredit`
- → **Settings (REG-783)**: `limits.lessonCreditUnit` si cambia solo con `switchLessonCreditUnit`, mai da `updateAutoscuolaSettings`
- → **Limite settimanale e auto-block per debito (REG-840)**: `limits.lessonCreditUnit` è «Le guide si contano», l'unità unica: la leggono `buildCompanyBookingDefaults` (limite, anche dei cluster) e `readAutoBlockSettings` (blocco). Il passaggio non converte limite e soglia (tengono i due valori), li mostra nell'anteprima. Mobile: `bookingOptions.unpaidMinutes/unpaidUnit` (card allievo) e `companyDefaults.weeklyBookingLimitUnit` (unità per la lista istruttore e i limiti del cluster)
- → **Booking / Swaps / Voice (REG-784)**: `checkLessonCredits` blocca l'allievo (`LESSON_CREDITS_REQUIRED`) e avvisa lo staff (`LESSON_CREDITS_CONFIRM` + `confirmLessonCredits`); senza credito la guida è «da pagare» e conta nel debito (`lesson-unpaid.ts` + gemello mobile)
- → **Holidays**: bulk cancel refunds credits
- → **Communications**: background jobs call payment functions (settlement, retry, penalty, invoice)
- → **Cache**: invalidates PAYMENTS + FIC
- → **Mobile**: `AllievoPaymentsScreen`, payment types
- → **Storico pagamento (REG-637)**: `setManualPaymentStatus` scrive `AutoscuolaAppointmentPaymentEvent` in transazione; `loadPaymentHistories` lo fonde col ledger crediti e alimenta tab Guide web, Ex allievi e la lista guide per allievo dell'app (`paymentHistory`, solo staff). Chi scrive `manualPaymentStatus` in automatico (prenotazione, penale, annullo) NON lascia eventi: la riga web/app si nasconde da sola se l'ultimo evento non racconta più lo stato (`lastEventMatchesState`, gemella in `reglo-mobile/src/utils/paymentHistory.ts`).
- → **Mobile staff (REG-450)**: `PATCH /api/autoscuole/appointments/:id/manual-payment` espone `setManualPaymentStatus` all'app di istruttori e titolari. Permesso **scoped** `canManageLessonPayments` (admin ∨ OWNER ∨ INSTRUCTOR) — i **crediti** restano `canManageStudentCredits` (owner/admin): l'istruttore segna pagata, non tocca il ledger. Chi può segnare, segna **qualsiasi** guida dell'allievo (dal 18/09/2026: prima l'istruttore era ristretto alle proprie). Una guida `cancelled` resta segnabile — è la penale tardiva. `isLessonUnpaid`/`isCompanyManualMode` hanno una **copia gemella** in `reglo-mobile/src/utils/lessonPayments.ts`: cambiarle insieme, o l'app conta guide diverse dal backend (e dal blocco automatico per debito).

### Swaps
- → **Payments**: credit adjust for both students (swap_consume/swap_refund)
- → **Instructor Clusters**: `isStudentInManualFullCluster()` checks eligibility
- → **Notifications**: push to both students on offer/accept
- → **Cache**: invalidates PAYMENTS
- → **Mobile**: `SwapOffersScreen`, `NotificationOverlay`
- → **Group Lessons**: group-lesson seats and exams are NOT swappable — guards in all 3 swap mutations + offers list filter (fix 2026-06-12)

### Holidays
- → **Appointments**: bulk cancel with credit refunds
- → **Payments**: `refundLessonCreditIfEligible()` per appointment
- → **Notifications**: push + email to affected students
- → **Booking Engine**: slot-matcher excludes holiday dates
- → **Cache**: invalidates AGENDA + PAYMENTS
- → **Mobile**: `TitolareHomeScreen`, `NotificationOverlay`
- ← **Settings**: `updateAutoscuolaSettings` chiama `syncCompanyNationalHolidays` sui campi `nationalHolidaysEnabled/Disabled` (preset festività nazionali → righe con `presetId`)
- ← **Trigger.dev**: cron giornaliero `autoscuole-national-holidays` (rolling window annuale del preset)
- ↔ **Stampa agenda** (REG-620): il calendario a intervallo della modale "Segna festivo" è `dialogs/RangeCalendar.tsx`, condiviso con la stampa "Solo esami" — una modifica vale per entrambi

### Notifications
- → **ALL features**: ogni comunicazione passa da **`notifyAutoscuolaUser()`** (`lib/autoscuole/notify.ts`, REG-604), non più da `sendAutoscuolaPushToUsers()` + `sendDynamicEmail()` scritti a mano. Chi invia **non sceglie i canali**: li chiede a `reminder-channels.ts`. Un test (`tests/unit/autoscuole/notify-guard.test.ts`) fallisce se i due invii diretti ricompaiono fuori dalla lista bianca
- ← **Canali configurati**: `studentReminderChannels` / `instructorReminderChannels` valgono ora per **tutte** le comunicazioni, non solo per i promemoria. `slotFillChannels` (offerte) e `paymentNotificationChannels` (pagamenti) restano impostazioni proprie e passano `channels` già risolti
- → **Esami**: `exam-notifications.ts` è l'unico posto che decide nome e orario di un messaggio su guide ed esami. **L'orario si scrive solo se `endsAt` è valorizzato** — un esame senza orario ha `startsAt` a mezzanotte, e chi lo formatta senza guardare `endsAt` scrive «00:00». `data.isExam`/`data.timeSet` viaggiano nel payload perché l'inbox mobile rende il sottotitolo da lì
- → **Mobile (full checklist for new kind)**: `NotificationOverlay`, `NotificationInboxScreen`, `notifications.ts` types, `notificationStore.ts`
- → **Recovery endpoint**: `app/api/autoscuole/notifications/route.ts` — queries DB fields per kind
- → **Web Settings**: pane "Promemoria e notifiche" (`tabs/SettingsTab.tsx` sezione reminders) — preavvisi, canali e card "Notifica slot vuoti" (`emptySlotNotification*`, spostata da Prenotazioni e allievi il 2026-07-12)

### Instructor Clusters
- → **Student Phase + Quiz Seats**: instructor invite code accettato da `student-register` (assegna `assignedInstructorId` alla registrazione; valido solo se active+autonomousMode)
- → **Availability**: availabilityMode (default vs publication)
- → **Booking Engine**: booking actors, weekly limits, slot durations, autonomous mode
- → **Swaps**: cluster mode affects swap eligibility
- → **Communications**: cluster mode affects reminder behavior
- → **Repositioning**: respects cluster constraints
- → **Mobile**: `SettingsScreen`, `ClusterSettingsScreen`, `InstructorAvailabilityScreen`, `PublicationModeEditor` (9 screens total)

### Blocco prenotazioni in bulk + scadenza (REG-442)
- **Stesso campo, stessa semantica** del toggle singolo: `CompanyMember.bookingBlocked` + `bookingBlockReason="manual"`, applicato a N allievi. Il toggle singolo e il bulk passano ora dallo **stesso cuore** (`applyStudentsBookingBlock` in `autoscuole.actions.ts`) → cambiarne uno li cambia entrambi.
- **Nuovo campo** `CompanyMember.bookingBlockUntil` (migrazione additiva): scadenza del blocco manuale, null = indefinito. Vale SOLO sui blocchi `manual`; l'auto-block per debito non usa date.
- → **Ogni enforcement del blocco**: nessuno legge più `bookingBlocked` grezzo, tutti passano dal predicato puro `isBookingBlockActive` (`lib/autoscuole/booking-block.ts`), che spegne da solo un blocco scaduto. Toccati: guard prenotazione da app + `getBookingOptions` + inviti/self-enrol gruppi + `getStudentBookingBlockStatus` (`autoscuole-availability.actions.ts`), offerte e accettazione swap (`autoscuole-swap.actions.ts`). **Chi aggiunge un nuovo punto che guarda il blocco deve selezionare anche `bookingBlockUntil` e usare quel predicato**, altrimenti blocca gente già libera.
- → **Auto-block per debito**: una scadenza che decade rilascia la riga (`reason` torna null) **prima** del reconcile per debito, così l'automatismo torna padrone di quell'allievo. La scadenza NON scrive i watermark `unpaidBlockClearedAtCount`/`unpaidBlockClearedAtMinutes` (differenza voluta rispetto allo sblocco manuale). Vedi `features/auto-booking-block-debt.md`.
- → **Trigger.dev**: nuovo cron notturno `autoscuole-booking-block-expiry` che ripulisce le righe scadute (igiene del DB: l'enforcement non dipende da lui). Rilasciarlo richiede `pnpm trigger:deploy:*`.
- → **Students directory**: `getAutoscuolaStudentsWithProgress` e `getAutoscuolaStudentDrivingRegister` espongono `bookingBlockUntil` e fanno il sweep delle scadenze on-read.
- → **Componenti condivisi**: `components/ui/checkbox.tsx` ora rende lo stato `indeterminate` con un trattino, `components/ui/date-picker.tsx` accetta `minDate` — entrambi retro-compatibili (opzionali), ma sono componenti usati ovunque.
- **Volutamente NON connesso a Mobile**: nessun tipo/endpoint nuovo, il mobile subisce solo l'effetto del blocco esistente (che già conosce via `getBookingOptions.bookingBlocked`).
- → **Chi ferma il blocco (REG-499, 19/09/2026)**: solo l'allievo che si prenota **da sé**. `createAutoscuolaAppointment` e `createAutoscuolaAppointmentBatch` fermavano anche l'**istruttore** che prenota PER l'allievo (rispettivamente da aprile e giugno 2026 — non colpa di REG-442, che ha solo reso il blocco facile da incontrare); ora l'istruttore è trattato come il titolare: prenota, e riceve il warning "l'allievo ha le prenotazioni bloccate". Predicato unico `bookingBlockStops(initiator)` in `lib/autoscuole/booking-block.ts` + guardia sulle due action in `tests/unit/autoscuole/booking-block.test.ts`. Restano fermi (correttamente) i path self-service: swap accept/offer, self-enrol gruppi, ricerca disponibilità da app.

### Auto-block prenotazioni per debito allievo (web-only)
- **Scrive sullo STESSO campo** `CompanyMember.bookingBlocked` del blocco manuale (unificazione). Distinzione origine via `bookingBlockReason` ("manual" | "unpaid_threshold" | null) + watermark `unpaidBlockClearedAtCount` per l'anti-conflitto sullo sblocco manuale. State machine pura in `lib/autoscuole/unpaid-auto-block.ts`. Esenzione per singolo allievo `CompanyMember.unpaidAutoBlockExempt` (31/12/2026): chi aggiunge un nuovo punto di riconciliazione deve passarla nello `state`, altrimenti l'esente si riblocca.
- → **Payments**: il conteggio "guide da pagare" (`isLessonUnpaid`, = `manualUnpaid`) dipende da `manualMode` (`getAutoscuolaPaymentConfig`) e dallo stato pagamento delle guide. `isLessonUnpaid` è **definizione unica** in `lib/autoscuole/lesson-unpaid.ts` (modulo puro, usato anche dal drawer web) ed **esclude le guide rimosse dallo storico** (`record_cleanup`, REG-634). → **Appointments**: chi cambia la semantica di «Rimuovi dallo storico» o di `cancellationKind` cambia anche il debito e il blocco automatico.
- → **Availability / Booking Engine**: il guard prenotazione da app (`ensureStudentCanBookFromApp`-like) riconcilia il blocco **prima** del check `bookingBlocked` (solo se la feature è attiva) → enforcement al momento della prenotazione.
- → **Swaps**: le guard swap (`respondToSwapOffer`, offerte) leggono `bookingBlocked` → rispettano il blocco automatico senza codice extra (campo unificato).
- → **Group Lessons (self-booking, REG-420 + REG-421, 2026-08-29)**: il self-enrol ai gruppi rispetta `bookingBlocked` (raw) — `respondGroupLessonInvite` rifiuta, `broadcastGroupLessonInvite` esclude i bloccati. Prima era un buco (solo le singole guardavano il blocco). **REG-421 (UI)**: `getGroupLessonInvites` non nasconde più le guide al bloccato — le ritorna con `bookable:false` (card mobile disabilitata "Prenotazioni sospese"); `countOnly` (badge) resta `[]`. Staff (create/add) invariati. Ogni NUOVO path che fa acquisire un posto di gruppo va guardato allo stesso modo.

### Guide di gruppo moto — solo categoria esatta (REG-419, self-booking)
- **Setting** `limits.motoGroupExactCategoryOnly` (default false, plumbing come `groupLessonsDiscoveryEnabled`): quando ON, il **self-booking** a un gruppo moto richiede una moto libera della categoria ESATTA dell'allievo.
- → **Group Lessons MOTO**: enforcement in `respondGroupLessonInvite` (gate in transazione `FOR UPDATE`), `getGroupLessonInvites` (discovery) e `broadcastGroupLessonInvite` (push), via helper puro `hasFreeExactMoto` (`lib/autoscuole/group-moto.ts`). Staff (`createGroupLesson`/`addGroupLessonParticipant`) NON toccati. Chi aggiunge nuove vie di self-enrol moto deve applicare lo stesso gate quando il setting è ON.
- → **Settings (Prenotazioni e allievi → Guide)**: toggle in `tabs/BookingsTab.tsx` + `AutoscuoleResourcesPage.tsx`, campo in `autoscuole-settings.actions.ts`.
- → **Settings (tab Limiti)**: `autoBookingBlockEnabled` / `autoBookingBlockThreshold` nel JSON `limits` del CompanyService (pattern identico a `weeklyBookingLimit`). Spegnere la feature rilascia solo i blocchi `unpaid_threshold`.
- → **Students directory / dettaglio allievo**: `getAutoscuolaStudentsWithProgress` + `getAutoscuolaStudentRegister` riconciliano on-read; `toggleStudentBookingBlock` marca `reason`+watermark. La UI mostra "Blocco automatico per guide da pagare".
- **Volutamente NON connesso a Mobile**: nessun nuovo tipo/endpoint mobile; il mobile subisce solo l'effetto del blocco esistente.

### Pronto per l'esame (exam-ready)
- → **Student Phase**: `examReady` esiste solo in PRATICA; `updateStudentPhase` lo azzera all'uscita (→ PATENTATO)
- → **Exam creation (agenda web + mobile)**: differenzia pronti/non-pronti nel picker (badge + ordine); NON vincola la creazione
- → **Mobile**: contratto `examReady`/`examReadyAt`/`studentPhase` su `AutoscuolaStudent` + array `students` di `getInstructorSettings`; toggle in `StudentNotesDetailScreen`

### Card QR istruttore (REG-451)
- → **Instructor Clusters**: riusa `AutoscuolaInstructor.inviteCode` (lazy `ensureInstructorInviteCode`) e scrive `CompanyMember.assignedInstructorId` — se l'istruttore è autonomo l'allievo diventa "locked" alle sue impostazioni.
- → **Cache**: l'associazione invalida il segmento AGENDA.
- → **Mobile**: deep link `associa-istruttore?code=` + API `/api/autoscuole/me/instructor-link` (contratto in `features/instructor-qr-link.md`).
- → **Middleware**: `/i/*` è pubblico.
- → **Novità**: voce `qr-istruttore` in `NovitaDialog`.

### Pagellino di valutazione (REG-443)
- → **Appointments**: i punteggi viaggiano dentro `updateAutoscuolaAppointmentDetails` (campo `evaluations`) e vivono in `AutoscuolaAppointmentEvaluation`; `AutoscuolaAppointment.rating` (valutazione complessiva) resta invariato e indipendente
- → **Impostazioni/limits**: l'interruttore è `limits.evaluationSheetEnabled` sul CompanyService AUTOSCUOLE → dietro la cache Redis SETTINGS, invalidata da `saveEvaluationSheet`
- → **Mobile (istruttore)**: `GET /api/autoscuole/appointments/[id]/evaluation` alimenta il foglio "Dettagli guida"; il salvataggio passa da `ManageLessonDetailsPayload.evaluations` (istruttore in `IstruttoreHomeScreen` e storico allievo in `StudentNotesDetailScreen`)
- → **Storico**: le voci si ARCHIVIANO, mai cancellate: togliere una voce dal pagellino non cancella i punteggi già dati
- → **Guide di gruppo**: `getGroupLesson` riassume il pagellino di ogni posto (`participants[].evaluation`) con `evaluationSummary` via `lib/autoscuole/group-lesson-seat-extras.ts`, solo allo staff. Cambiare la regola della media cambia anche il foglio partecipanti dell'istruttore

### Nome di chi ha segnato la presenza (`staffDisplayNames`)
- `lib/autoscuole/staff-display-name.ts › staffDisplayNames(companyId, userIds)` dà il nome da istruttore (o da utente) di chi ha segnato la presenza (`outcomeByUserId` → `outcomeBy: { name }`)
- → **Appointments / foglio guida** (REG-830): lista guide staff (`getAutoscuolaAppointments`, ramo full) e salvataggio del foglio (`lib/autoscuole/lesson-sheet-save.ts`)
- → **Guide di gruppo**: `getGroupLesson` → `participants[].outcomeBy` / `outcomeAt`, una risoluzione per tutti i posti (`seatOutcomeFields`)
- → **Pagellino**: stessi consumatori del riepilogo per posto; cambiare la forma di `outcomeBy` tocca app istruttore (riga sotto «Presenza») e foglio partecipanti del gruppo

### Users Directory
- → **Istruttori/Agenda**: `deleteUser` di un istruttore → `AutoscuolaInstructor` inactive + guide future annullate (`operationallyCancelAppointmentsByResource`)
- → **Registrazione (tutti i canali)**: `releaseEmailIfOrphaned` chiamato in `createCompanyUser`, `signUpUser`, `acceptCompanyInviteAndRegister`, mobile `invites/[token]/accept`, mobile `student-register` — un account orfano (0 membership) non blocca mai il riuso dell'email
- → **Mobile auth**: self-deletion mobile usa lo stesso `deleteAndAnonymizeUserAccount`
- → **Mobile titolare (piano mobile titolare/001)**: `createCompanyUser` è chiamata anche da `POST /api/autoscuole/company-users` (app: «Aggiungi istruttore», «Nuovo allievo») e riconosce l'utente dal token dell'app quando manca il cookie; chi cambia la firma o le regole dell'action cambia anche l'app. Le impostazioni dell'allievo da app passano da `PATCH /api/autoscuole/students/:id/owner` (blocco, limite settimanale, istruttore assegnato, telefono, crediti, fase), le cancellazioni tardive da `POST /api/autoscuole/late-cancellations/:id`: stesse action del web (`features/owner-mobile-agenda.md`). Fase 4: `sendBroadcastPush` è chiamata anche da `POST /api/autoscuole/broadcast` (con `dryRun` per il conteggio) e le righe `student_cancellation` della campanella web escono anche dal recupero notifiche dell'app. Fase 7: `getCompanyUsers`, `updateUser`, `deleteUser`, `createCompanyInvite`, `cancelCompanyInvite`, `getCompanyPlan` e `dismissCancelledAppointmentsFromAgenda` sono chiamate anche dalle route dell'app (`company-users/*`, `plan`, `appointments/dismiss-cancelled`); le prime cinque riconoscono l'utente dal token dell'app
- → **Ex allievi (REG-629)**: `deleteAndAnonymizeUserAccount` e `deleteUser` scrivono `AutoscuolaFormerStudent` PRIMA di togliere la `CompanyMember`; la cancellazione ora azzera anche `signatureKey` e cancella i file R2 di foto e firma

### Allievo con telefono + password
- → **Mobile auth**: `POST /api/mobile/auth/login` accetta un telefono nel campo `email` (niente `@` → lookup su `User.loginPhone`, E.164 unico) e risponde `ACTIVATION_REQUIRED` per gli account mai attivati
- → **Primo accesso mobile**: `POST /api/mobile/auth/first-access/{start,complete}` (`lib/auth/first-access.ts`), app `reglo-mobile/docs/features/first-access.md`
- → **Lista/scheda allievi**: `toStudentProfile` espone `loginPhone`/`activatedAt` e nasconde le email segnaposto
- → **Users Directory**: `createCompanyUser({ loginWithPhone })` — email segnaposto + password; `deleteAndAnonymizeUserAccount` libera anche `loginPhone`
- → **Email (tutti gli invii)**: `sendDynamicEmail` scarta i destinatari `*.reglo.local` (segnaposto consorzio/telefono, account eliminati) — vale per notify, comunicazioni, pagamenti
- → **Password reset**: dall'app si può scrivere il telefono; il codice va all'email scelta al primo accesso (`findResetAccount`)

### Ex allievi (REG-629)
- → **Users Directory / Mobile self-deletion**: unica fonte delle righe (`archiveFormerStudentMemberships`)
- → **Payments & Credits**: saldo = `isLessonUnpaid` + `isCompanyManualMode` (`lesson-unpaid.ts`), importo da `priceAmount`/`penaltyAmount`; il pagamento si registra con `setManualPaymentStatus`
- → **Lista Allievi**: tab «Ex allievi» in `AutoscuoleStudentsPage` (`PhaseTab = "ex"`), fuori da filtri e selezione multipla
- → **Percorsi patente (REG-458)**: snapshot di categoria/cambio dalla `CompanyMember`; lo script di recupero li legge da `AutoscuolaLicensePath`
- ✗ **Nessun impatto** su liste/prenotazioni/notifiche/conteggi/job: l'ex allievo non ha `CompanyMember`

### Company Plan
- → **Backoffice**: dialog piano nella lista companies (auth cookie); NON sincronizza i CompanyService.limits (attivazione operativa separata in "Gestisci")
- → **Support Center**: "Gestisci" della card porta alla chat assistenza
- → **Impostazioni dell'account** (ex Area personale): pane Abbonamento (riservata OWNER/INSTRUCTOR_OWNER)

### Company Documents
- → **Backoffice**: dialog documenti nella lista companies (stessa auth cookie); upload via API route dedicata
- → **Storage R2**: stesso client di avatar/aula; download solo con URL firmati (mai public base)
- → **Impostazioni dell'account** (ex Area personale): pane "Contratto e fattura" (riservata OWNER/INSTRUCTOR_OWNER)

### Foto profilo + Firma allievo
- → **Storage R2**: stesso client (`lib/storage/r2.ts`) di avatar/logo/company-documents; chiavi `users/{userId}/photo-*` e `users/{userId}/signature-*`
- → **Avatar utente**: la foto caricata da mobile scrive `User.image` → sostituisce l'avatar ovunque (web incluso)
- → **Dettaglio allievo** (`AutoscuoleStudentsPage` drawer): sezione "Foto e firma" nel tab Riepilogo; download via `api/students/[studentUserId]/media/[kind]?variant=original|portale`
- → **Mobile**: endpoint `api/mobile/profile/photo|signature` + campi `photoUrl`/`signatureUrl` in `/api/mobile/me` (tipi in `reglo-mobile/src/types/regloApi.ts`)
- → **Specs portale**: costanti SOLO in `lib/portal-image-specs.ts` (limiti ufficiali Appendice B MIT, REG-843; li useranno anche i controlli d'invio Motorizzazione, plans/gestionale/003 §5.3)

### Modulo «Reglo Gestionale» (REG-961)
- → **Backoffice** (`BackofficeCompaniesPage` drawer): card «Reglo Gestionale», unico posto dove si accende
- → **Foto e firma allievo**: variante Portale `official` (limiti ufficiali, 200 dpi) solo col modulo acceso, `legacy` (file di prima) per tutte le altre
- → **Elenco comuni** (`/api/geo/*`): 403 a modulo spento
- → **Lettura documenti** (`/api/documents/read`, REG-850): 403 a modulo spento
- ← **Tutte le Fasi del gestionale** (fascicolo, cassa, Motorizzazione): ogni route/action/job parte da `requireGestionaleAccess()` / `isGestionaleEnabled()`
- → **Allievi già iscritti (REG-872)**: l'accensione scrive `gestionaleSince` (una volta) e gira in transazione con `applyGestionaleSwitchOn` (conversione delle pratiche); la card ha anche la scelta `gestionaleExistingStudents`

### Portale dell'Automobilista (REG-882, REG-983)
- → **Barra di navigazione** (`AutoscuoleNav`): voce «Pagamenti» (sezione dei versamenti pagoPA, `/user/autoscuole/pagamenti`) solo col modulo Gestionale; se cambia `MieiPagamenti` nel bot va riallineata `reading/pagamenti-da-letture.ts` (`perTariffa`, `richiesta`)
- ← **Modulo Gestionale**: pane, route e azioni solo a Gestionale acceso (`requireGestionaleAccess`), solo titolare
- → **Impostazioni** (`AutoscuoleResourcesPage`): pane «Portale dell'Automobilista»; a Gestionale spento messaggio al posto del vuoto
- → **Worker del Portale** (piano 013): con `PORTALE_WORKER_URL`/`PORTALE_WORKER_TOKEN` `POST /api/autoscuole/portale/aggiorna` mette in coda una lettura; senza, nessun cambiamento (la pagina Sedute d'esame che lo chiamava è stata tolta col piano 023)
- → **Consenso (REG-983)**: senza consenso attivo niente credenziali e niente lettore; la revoca cancella `PortaleCredential` (credenziali + lettura)
- → **Company**: `PortaleSessionState` (stato cifrato della sessione del worker, piano 013 fase 2) cade con l'autoscuola (`onDelete: Cascade`); la revoca del consenso e «Togli credenziali» lo cancellano insieme alle credenziali (store `db`) e dicono al worker di chiudere (`closePortaleWorkerSession`, piano 013 fase 4)
- → **Pratiche (REG-847)** e **Motorizzazione (piano 003)**: `applyPortaleReading` (piano 014) scrive su `AutoscuolaCase` marca operativa, protocollo, stato del Ministero, foglio rosa e date d'esame (abbinamento marca → CF → nome unico); la scrittura sul Portale va per ora SOLO verso il Portale finto in locale (`lib/portale/submit/target.ts`, plans/gestionale/013)
- → **Fascicolo web / Allievi v2** (`ProfileFascicolo` → `ProfilePortalePratica`): la richiesta d'esame legge anagrafica (REG-845), documento d'identità (REG-846), certificato medico (REG-851), foto e firma, percorso patente, pratica; se cambiano quei campi va riallineato `lib/portale/exam-request/load.ts`; l'invio (`PortaleSubmission`) congela l'anteprima: se cambia la sua forma va riallineato `lib/portale/submit/{run,view,state}.ts`
- → **Istruttori e veicoli**: `AutoscuolaInstructor.firstName/lastName` (scheda «Dati», `updateAutoscuolaInstructor`, solo titolare) e `AutoscuolaVehicle.insuranceExpiresAt/revisionExpiresAt` (riga «Scadenze», `updateAutoscuolaVehicle`) per le esercitazioni; `AutoscuoleResourcesPage` li rimappa a mano: un campo nuovo va aggiunto lì
- → **Agenda / guide** (`AutoscuolaAppointment` completate con tipo extraurbano/autostrada/notturna dopo il foglio rosa): le legge l'anteprima delle esercitazioni; se cambiano i tipi di guida va riallineato `lib/portale/driving-lessons/build.ts`
- → **Bot del Portale** (`lib/portale/bot/*`, piani 015/016): usa `PortaleSession` e la rete del lettore (`SEARCH_SUBMIT`/`DETAIL_SUBMIT` in `reader.ts`, `catturaMascherata` in `reading/percorso.ts`). Dal piano 018 lo esegue la coda (`coda/letture.ts`) nel worker; schermate solo attraverso la coda. Se cambiano gli esiti di login e PIN del lettore va riallineato `bot/esiti.ts` (`esitoDelLogin`); una scoperta nuova di una ricognizione va nel bot, nel finto e nella tabella del piano 016 (`lib/portale/CLAUDE.md`)
- → **Coda delle operazioni del Portale → Fascicolo web / Allievi v2** (piano 018, `lib/portale/coda/*`): «Invia» e «Verifica» della pratica (`app/api/students/[studentUserId]/portale-pratica/{invio,verifica}`) scrivono `PortaleSubmission` + `PortaleOperazione` (`coda/invii.ts` `accodaInvio`/`chiediVerifica`) e rispondono subito; nel worker `specchioInvii` riporta ogni cambio di stato dell'operazione sull'invio (`statoInvioDa`) e a operazione fatta `allineaInvio` scrive la ricevuta. Il fascicolo (`DialogFascicolo` → `ProfilePortalePratica`) legge l'invio da `lib/portale/submit/state.ts`, che aggiunge la riga di stato della coda (`coda/web.ts` `rigaPerInvii` → `submission.coda`) e «Annulla l'invio». Chi cambia gli stati di `PortaleSubmission` o di `PortaleOperazione` riallinea `statoInvioDa` e `coda/vista.ts` (`rigaDiStato`); chi cambia la forma dell'anteprima riallinea `datiScritturaDaInvio` (dati del modulo) e `previewHash` (impronta ricontrollata prima di inviare). Vedi `features/portale-automobilista.md` § Coda delle operazioni
- → **Coda delle operazioni del Portale → Campanella del Gestionale** (`coda/avvisi.ts` `createAvvisiGestionale`, collegata in `lib/portale/worker/main.ts`): scrive righe `AutoscuolaNotification` kind `portale_operazione` (una per operazione, `meta {opId, motivo, testo, href}`, cancellata quando l'operazione riesce) e `portale_fatta` («Fatto sul Portale alle HH:MM: …», solo se ci sono voluti più tentativi). `href` da `destinazione`: `?tab=students&student=…` (fascicolo dell'allievo) o `?tab=settings&pane=portale` (credenziali da sistemare, operazione senza allievo). Mai mail né push. Chi cambia i kind o la forma di `meta` cambia anche `OwnerNotificationsBell` (ramo `portale_*`, `isPortale`, tocco solo su `href` che comincia con «?») e i testi in `coda/vista.ts`
- → **Coda delle operazioni del Portale → Sedute d'esame e letture del gestionale** (piano 020): le letture «fatte» scrivono `PortaleLettura` (`coda/risultati.ts`, solo con `PORTALE_APPLY_READING=1`); `GET /api/autoscuole/portale/sedute` preferisce le sedute lette dalla coda (`reading/sedute-da-letture.ts`) a `snapshot.examSessions`; `GET /api/autoscuole/portale/letture?tipo=` dà sedute, situazione candidati, verbali e pagamenti; «Aggiorna dal Portale» accoda le letture (`coda/letture-web.ts`) e lo stato si legge dal registro. Se cambia la forma di `SedutaApprovata` o di un flusso del bot, va riallineata la conversione
- → **Coda delle operazioni del Portale → Candidati e Pagamenti** (piano 021): le rotte `GET /api/autoscuole/portale/{candidati,pagamenti}` leggono `PortaleLettura` `situazione-candidati` e `pagamenti` (`reading/candidati-da-letture.ts`, `reading/pagamenti-da-letture.ts`); la pagina «Portale» che le mostrava e la sua voce in `AutoscuoleNav` sono state tolte col piano 023 (`?tab=sedute` rimanda all'agenda), oggi nessuna schermata le usa. Se cambia `GruppoSituazione` o `MieiPagamenti` nel bot, vanno riallineate le due conversioni
- → **Portale dentro le schermate di Reglo** (piano 023): `lib/portale/vista-allievo.ts` (puro) + `vista-allievo-db.ts` uniscono lettura per pratica, pratica ed esame in agenda per la scheda allievo (protagonista, Prossimi passi, Fascicolo), l'agenda («Nuovo esame», «in sospeso») e la lista allievi («Esame da prenotare»). A modulo Gestionale spento `situazioneConPortale` ridà la stessa situazione di `studentSituation`: chi cambia `components/students-v2/situation.ts` (kind, azioni) controlla `vista-allievo.ts`
- → **Agenda v3** (piano 023 fase 3): `GET /api/autoscuole/portale/agenda` (`lib/portale/agenda-db.ts`) dà a `components/agenda-v3/portale-agenda.ts` le sedute per «Quando» di «Nuovo esame» (`NewOthers` `useNewExam`, `WhenPicker before`, `StepDetails daySub`) e gli esami del Portale non in agenda per il foglio «N in sospeso» (`OutsideSheet`, link in `AgendaV3Page`). Il dettaglio dell'esame (`DetailPanel` `PortaleExamRow`) legge la vista dell'allievo. Chi cambia `NewSeed`, `WhenPicker` o `OutsideSheet` controlla questi rami; chi cambia la lettura `iscritti-sedute` (`bot/flussi/supe.ts` `IscrittiSeduta`) riallinea `reading/esami-non-in-agenda.ts`
- → **Allievi v2 / «Da fare»** (piano 023 fase 4): la GET `fascicolo-todo` aggiunge `todo.esamiDaPrenotare` (`lib/portale/da-prenotare-db.ts`, stessa regola di `vistaPortaleAllievo().daPrenotare`); `views.tsx` lo usa per la sezione «Esami da prenotare» e per la colonna «Da fare» della Pratica. Fuori da `todo.count`: la campanella non cambia. Chi cambia `FascicoloTodo` o la regola `daPrenotare` controlla entrambi
- → **Coda delle operazioni del Portale → Backoffice** (piano 018 fase 5 e piano 020 fase 5): riquadro «Portale dell'Automobilista» in «Autoscuole» (`BackofficePortaleCoda`, `lib/actions/backoffice-portale.actions.ts`): interruttore a mano, operazioni attive e «Da guardare» con le escalation del bot (`PortaleEscalation`, scritte dal worker via `coda/escalation-backoffice.ts`; testi con `motivoLeggibile` in `coda/vista.ts`). Il titolare non le vede

### Allievi già iscritti all'accensione del Gestionale (REG-872)
- ← **Backoffice** (`updateCompanyService`, `BackofficeGestionaleCard`): scrive `gestionaleSince` e la scelta; unico posto dove si cambia
- ← **Web app titolare** (`AutoscuoleShell` → `ExistingStudentsDialog` → `chooseExistingStudentsMode`): la scelta, una volta sola, solo se manca
- → **Fascicolo web** (`staff-rows.ts`, `approveStudentsDossier`) e **Student phase** (`updateStudentPhase`): leggono il cancello ricavato (`effectiveDossierGate` / `loadEffectiveDossierGate`), non `dossierGate` scritto
- → **Primo accesso** (`applyFirstAccessGate`): salta i già iscritti
- → **App allievo** (`GET /api/autoscuole/me/fascicolo`): `enabled:false` ai già iscritti con `skip`. Se cambia, avvisare chi segue `reglo-mobile`
- → **Controlli allievo / fascicolo dell'app** (`loadAppDossier`, `appDossierFromRows`): `signedOnPaper` → «Contratto e privacy» e (minorenni) «Firma del genitore» fatte; **Contratto** (`studentContractState`): `onPaper`
- → **Genitore (REG-860/861)**: per il minorenne già iscritto il link al genitore non serve più; se il genitore ha già firmato dal link vale quella firma, con la sua verifica
- → **Profilo mobile** (`PATCH /api/mobile/profile`): nome bloccato solo per gli allievi col fascicolo attivo, cellulare salvato comunque (`phoneSaved`)
- ⚠️ `existing-students.ts` è puro (lo importano la card del backoffice e lo shell): niente import del server lì dentro, solo `import type`
- ⚠️ Ogni nuovo punto che legge `CompanyMember.dossierGate` per decidere se bloccare deve passare dal cancello ricavato, altrimenti i già iscritti tornano bloccati o sbloccati per sbaglio

### Motorizzazione (REG-878, solo specifiche)
- → **Foto e firma allievo**: i limiti dell'Appendice B stanno in `lib/portal-image-specs.ts`; i WSDL in `lib/integrations/motorizzazione/specs/` non hanno ancora codice che li usa
- ← **Fase 1 gestionale** (`AutoscuolaCase`, anagrafica strutturata): i dati da mandare al Ministero (003 §2.3)

### Elenco comuni e stati esteri (REG-879)
- ← **Fascicolo allievo (Fase 1 gestionale)**: luogo di nascita e residenza si scelgono da qui e si salvano come codice catastale / codice Z (REG-845 modello dati, REG-855 passo in app)
- ← **Controlli del fascicolo** (REG-852): coerenza del codice fiscale col luogo di nascita; stati esteri cessati = avviso
- ← **Motorizzazione** (003 §5.3): comune e provincia dei dati inviati; formato atteso dal Ministero ancora da chiedere al CED
- Dati statici generati da `scripts/geo/build-italian-places.mjs`: nessuna tabella nel DB
- ← **Modulo Gestionale** (REG-961): le route rispondono solo col modulo acceso

### Pagina investor (link pubblico)
- ← **Backoffice KPI**: stesso `computeKpis`; la proiezione verso l'esterno è in `lib/investor/investor-shape.ts` ed è **testata** perché non lasci passare nomi di autoscuole o metriche operative. Un KPI nuovo nel backoffice NON compare qui finché non lo si aggiunge a mano
- → **Middleware**: `/investor/` fra le `isPublicRoute` (protetta dal token, non dalla sessione)
- → **Backoffice**: pannello "Link investor" dentro la pagina KPI (crea/copia/revoca, contatore aperture)
- Modello `InvestorKpiLink` (token, label, revoca, scadenza, viste): nessuna relazione con Company/User, è un oggetto di livello Reglo

### Modalità manutenzione (REG-773)
- → **Tutte le action e route autenticate**: il blocco sta in `getActiveCompanyContext`. Una strada nuova che deve restare aperta a un account in manutenzione usa `getActiveCompanyContextUnchecked` (oggi: push unregister, `/manutenzione`). Una nuova lettura del contesto che salta `getActiveCompanyContext` salta anche il blocco.
- → **Notifications / push / WhatsApp / Communications**: cancelli in `notify.ts`, `push.ts`, `whatsapp-delivery.ts`, `sendAutoscuolaMessage` e filtro `companyNotClosedToEveryone` sui job promemoria e posti liberi. Un canale di invio nuovo va fatto passare da `maintenance-gate.ts`.
- → **Payments / Penalties / fatture**: volutamente NON filtrati (decisione di Tiziano, vedi scheda).
- → **Voice AI**: Twilio/Telnyx rispondono col messaggio di manutenzione in ambito `EVERYONE`.
- → **Inviti, iscrizione con codice, QR istruttore, Aula live**: chiusi in ambito `EVERYONE` (`isEntryClosedByMaintenance`).
- → **Backoffice**: stato in lista + sezione in «Gestisci»; identità di chi sblocca da `getBackofficeIdentity`.
- → **Mobile**: campo `maintenance` in login e `/api/mobile/me` (`describeMemberMaintenance`); il `message` `COMPANY_MAINTENANCE` è letto dall'app.

### Backoffice — accesso personale (REG-413)
- → **Tutto il backoffice**: `requireGlobalAdmin` / `validateBackofficeCookie` accettano la sessione personale (`BackofficeSession`) o, finché `GLOBAL_ADMIN_PASSWORD` è in env, la vecchia credenziale condivisa
- → **Email template**: mail di accesso con `internalStaffOnly` (parte anche su staging, solo verso `@reglo.it`)
- → **Login web/mobile**: tolta l'auto-creazione dell'utente admin con la credenziale condivisa (`auth.ts`, `api/mobile/auth/login`)
- → **Assistenza**: `GLOBAL_ADMIN_EMAIL` resta come destinatario delle notifiche

### Backoffice — Round pre-seed
- ← **Backoffice access**: protezione e autore dello storico da `requireGlobalAdmin` / `getBackofficeIdentity`. Se cambia l'identità del backoffice, cambia `authorName()` in `lib/actions/round.actions.ts`
- ← **Finanza**: riusa `finance-ui.tsx` (pulsanti, campo euro) e le date di `finance-math.ts` (`todayYmdRome`, `ymdToDbDate`). Se cambiano quei primitivi, controlla anche le pagine del round
- Nessun legame con autoscuole, allievi o app mobile: tabelle isolate

### Backoffice — Finanza (REG-413)
- ← **Backoffice KPI**: stessi filtri delle autoscuole di prova (`isExcludedFromKpis`, `isSeedDemo`, `companyKindOf` da `kpi-math.ts`), qui applicati TUTTI (in Finanza anche `seedDemo` e consorziate restano fuori). Se cambia la marcatura delle autoscuole di prova, cambia anche qui
- ← **Company Plan** (fase 2): MRR (formula `planMonthlyCents` dei KPI) e rinnovi previsti letti da `CompanyPlan`, non copiati. `renewsAt` vuoto = piano «da completare», fuori dalla previsione. Se cambia il modo di prezzare un piano (nuove voci oltre a posti e voce), va aggiornato `listFinancePlans` in `lib/finance/finance-data.ts`, oltre a `planMonthlyCents`
- ← **Appointments / Instructors / Members** (fase 3): la tab Autoscuole conta istruttori, allievi e guide con le stesse regole dei KPI (`isDoneStatus`, filtro istruttori in agenda). Se cambiano gli stati delle guide o il filtro degli istruttori in `kpi-compute.ts`, va allineato `listFinanceSchools`
- ← **Company Plan** (fase 4): il valore di un contratto nuovo si precompila dal piano dell'autoscuola (€/anno, IVA inclusa, stesso calcolo di `listFinancePlans`); dopo resta quello scritto nel contratto
- ↔ **Movimenti ↔ Vendite** (fase 4): fisso e commissione pagati sono `FinanceEntry` legati con `salesAgentId` / `salesDealId`. Si scrivono solo da Vendite (`saveFinanceEntry` rifiuta di modificarli); `deleteFinanceEntry` riporta la commissione a «da pagare». La previsione riconosce il fisso pagato dal mese di `date`: non cambiare quella convenzione
- ↔ **Company Plan dialog**: la tab Autoscuole riusa `BackofficeCompanyPlanDialog` per modificare il piano
- ← **Backoffice accesso**: `createdById` dei movimenti = admin personale (`getBackofficeIdentity`)
- → **Company**: `FinanceEntry.companyId` e `SalesDeal.companyId` in `SetNull` (cancellare un'autoscuola non cancella i conti); `CompanyCommercial` in cascade
- ✗ **Trigger.dev**: nessun job — spese fisse e rinnovi si proiettano al volo
- → **UI condivisa**: il toast di default (`components/ui/toast.tsx`) è passato da slate a nero #111111 per tutta la web app (decisione di Tiziano, fase 2)

### Backoffice — KPI
- ← **Company Plan**: MRR/ARR/ARPA e posti istruttore venduti da `CompanyPlan`; ricavi una tantum da `CompanyLicensePurchase` (nessuna scrittura, sola lettura)
- ← **Appointments**: volume ed esiti per `startsAt`, domanda e canale per `createdAt` + `bookingSource`. Se cambiano gli stati o si aggiunge un `bookingSource`, aggiornare `lib/backoffice/kpi-math.ts` (`DONE_STATUSES`, `SOURCE_BUCKETS`) o il nuovo canale finisce in "Storico"
- ← **Secretary-only / Consorzio**: `limits.secretaryOnly` e `limits.accountKind` danno l'etichetta di tipo account (inclusi nelle medie, etichettati)
- ← **Notifications/mobile**: `MobilePushDevice` (`platform`, `appVersion`, `lastSeenAt`) per il parco app
- ← **Quiz, Aula, Swap, Group lessons, Voice, Pagellino, Pagamenti**: conteggi di adozione per feature (sola lettura, un `groupBy` per feature)
- Nessun modello nuovo e nessun job: tutto calcolato live da `computeKpis` (`lib/backoffice/kpi-compute.ts`), dietro una **cache Redis di 10 minuti** condivisa con la pagina investor. Chiave `backoffice:kpi:v1:<APP_ENV>:<from>:<to>:<full|investor>` (l'istanza Upstash è **una sola** per dev/staging/prod: senza `APP_ENV` le tre si leggerebbero a vicenda): chi aggiunge un'opzione che cambia i numeri deve metterla nella chiave, o due viste diverse si leggono a vicenda
- → **Instructor Hours**: i due convertitori di orologio italiano (`romeWallClockToInstant`, `romeYmd` in `lib/backoffice/agenda-saturation.ts`) sono **memoizzati** da ottobre 2026 — erano il 95% del costo dei KPI e lo erano anche del report ore del titolare. La chiave è `(giorno, minuto)` e non il solo giorno **apposta**: nei due giorni del cambio d'ora l'offset cambia a metà giornata. Chi li tocca lo verifichi lì (test in `tests/unit/backoffice/agenda-saturation.test.ts`)
- Il filtro periodo riscrive l'URL con `history.replaceState`, **non** con `router.replace`: quest'ultimo rigenera il server component e fa girare il calcolo una seconda volta a ogni click

### Instructor Hours (report "Ore guida" web)
- ← **Appointments**: le ORE del report sono le guide svolte (`completed`/`checked_in`/`no_show`, `esame` escluso). L'OCCUPAZIONE (REG-444) usa un filtro diverso apposta — tutto ciò che non è `cancelled`, esami e guide ancora da svolgere compresi — perché misura quanto dell'agenda è preso, non quanto è stato fatto. Chi tocca gli stati deve guardare ENTRAMBI i filtri: `getInstructorDrivingHoursRange` per le ore, `loadAgendaOccupancy` per l'occupazione
- **Il futuro non si misura**: l'occupazione è ritagliata a `[inizio periodo, adesso)` e il taglio vale per fasce, blocchi E occupato insieme (`measurementWindow`). Tagliarne solo una parte fa comparire guide future nel conteggio "fuori fascia". Le cancellazioni tardive sono l'eccezione: coprono tutto il periodo, perché sono un evento già avvenuto
- La pagina web consuma la shape **range** (`?from&to`), la stessa del mobile: `occupancy` e `total.lateCancellationMinutes` sono additivi, il mobile non è toccato. La shape legacy `weekStart` non ha l'occupazione e non è più usata dal web
- ← **Availability**: le "ore disponibili" vengono da `buildAvailabilityResolver` (settimana tipo + eccezioni giornaliere + settimane pubblicate, che sono override). Stessa fonte dell'agenda a schermo → stesso numero
- ← **Instructor Absences / Lezione teorica**: ferie, malattia, teoria e blocchi manuali si SOTTRAGGONO dalle ore disponibili (`AutoscuolaInstructorBlock`, criterio di sovrapposizione: un blocco iniziato la settimana prima conta lo stesso)
- ← **Holidays**: i giorni di chiusura (`AutoscuolaHoliday`) azzerano la disponibilità del giorno
- ← **Pausa tra le guide (REG-484)**: i blocchi `reason: "lesson_buffer"` sono l'ECCEZIONE — contano come ore OCCUPATE, non come indisponibilità, altrimenti le ore disponibili si accorcerebbero a ogni prenotazione. La separazione sta in `splitBlocksByNature` (`lib/autoscuole/agenda-occupancy.ts`): ogni nuovo `reason` di blocco va classificato lì
- ← **Group lessons**: i contenitori `scheduled` occupano l'istruttore anche a zero posti (`fetchGroupLessonBusyRows`); gli intervalli si fondono, quindi i posti + il contenitore non contano due volte
- → **Backoffice KPI**: stessa definizione di saturazione, stessa matematica (`lib/backoffice/agenda-saturation.ts`). Se cambia la definizione qui, il KPI interno e il report del titolare divergono: cambiarli insieme
- → **Mobile**: NESSUN impatto. Il mobile consuma la shape `InstructorHoursRange` (`?from&to`), che non è stata toccata; `occupancy` vive solo nella shape legacy `InstructorHoursEntry` del web

### Template email (REG-599)
- → **TUTTE le mail del prodotto**: esiste un solo contenitore (`email/template.ts`) e un solo punto di invio (`email/index.ts`). Chi aggiunge una mail passa da `sendDynamicEmail` con **testo semplice**: non si scrive HTML nei call site, e **non si introducono colori per tipo di messaggio** (bocciati in revisione il 2026-10-05: la mail è in bianco e nero, la categoria la dice il titolo, senza etichette sopra) né cornici (niente card su sfondo grigio: colonna centrata su bianco), e non si crea un secondo template (prima ce n'erano due, divergenti — quello react-email dell'invito è stato eliminato)
- ← **Notifiche push**: titolo e corpo di annullamenti, pagamenti e promemoria sono **gli stessi** di push ed email (`autoscuole.actions.ts`, `operational-cancellation.ts`, `payments.ts`, `communications.ts`). Riscrivere quelle stringhe cambia due canali insieme: l'oggetto email-only sta accanto, nel `subject`
- → **Comunicazioni da regola**: oggetto e corpo li scrive l'autoscuola e passano per `escapeHtml` — nessuna sopra-riga nostra sopra un messaggio suo
- → **Design system**: i colori sono quelli di `docs/design-system.md` §2 (bianco/nero, `#111111`), non la vecchia palette slate `#1E293B`/`#64748B` che il template aveva ereditato. Un test lo blinda
- → **Logo**: sta in **testata** con nome e pay-off, e la firma in calce resta una riga di link (`public/images/nav/logo-reglo-tight.png`, lo stesso della web app) dentro una cella con `bgcolor="#ffffff"` dichiarato — senza, un client in dark mode scurisce il fondo e un marchio nero su trasparente sparisce

### Support Center + Feedback
- → **Users Directory**: `SupportMessage.senderUserId` / `ProductFeedback.userId` SetNull su delete utente (il nome resta come snapshot `senderName`/`userName`)
- → **Backoffice**: nuove pagine support/feedback sotto la stessa auth cookie (`requireGlobalAdmin`); header con nav + badge non-letti
- → **Sezione secondaria**: testata e «Fatto» vengono da `AutoscuoleShell` + `lib/ui/section-nav.ts` (con Impostazioni, Utenti, Ore guida)
- → **Shell web**: `AutoscuoleShell` polla `getSupportUnreadCount` (badge hamburger + voce menu)
- → **Email**: avvisi al team via `sendDynamicEmail` (no-op staging)

### Instructor Colors
- → **Appointments/Agenda**: `AutoscuoleAgendaPage` avatars + availability bands read `instructor.color` (fallback: positional palette). Event cards keep the duration/type/license palette.
- → **Instructor Clusters**: saved via `updateAutoscuolaInstructor` (OWNER-only field, stripped for self-instructor like `name`/`status`)
- → **Aspetto**: il picker colore vive in `AspettoSettingsPane` (Impostazioni → Aspetto); rimosso da `InstructorsTab` (2026-08-10)
- → **Mobile**: `color` already returned by `GET /api/autoscuole/instructors` + agenda bootstrap (not consumed yet)
- → **Appointments/Agenda (contrasto, REG-468)**: la banda della colonna è al 7% (palette posizionale `bg-*-50/45`) e ogni card dell'agenda ha `.agenda-card` (`assets/styles/globals.css`) = solco bianco + alone scuro + ombra in tinta, **senza bordo disegnato**. **Se aggiungi un nuovo tipo di blocco in agenda** dagli quella classe e, se ha una tinta sua, la custom property `--agenda-card-shadow`, altrimenti su colonne colorate sparisce

### Aspetto (Impostazioni)
- → **Instructor Colors**: la sezione "Istruttori in agenda" usa `changeInstructorColor` (AutoscuoleResourcesPage) → `updateAutoscuolaInstructor`
- → **Agenda vista Settimana — tre griglie, un contratto**: header, banda esami e corpo sono **tre CSS grid separate**, tenute insieme solo da (a) lo stesso `gridTemplateColumns` (`56px repeat(totalCols, minmax(80px, 1fr))`) e (b) la sincronia dello `scrollLeft` nell'`onScroll` del corpo. Sono tutte `min-w-max`, quindi **ognuna si dimensiona sul proprio contenuto**: basta che una chieda più larghezza delle altre e le colonne smettono di coincidere, con l'elemento di un giorno che finisce steso sopra quello dopo. È successo due volte — le etichette istruttore nell'header (QA 07/09/2026) e le pastiglie della banda esami (Solferino, 03/10/2026, dove il `flex-wrap` chiedeva via max-content la somma delle pastiglie su una riga sola: banda 3279px contro 1736px del corpo). **Regola: tutto ciò che si mette dentro una cella di queste griglie va avvolto in `w-0 min-w-full`**, così contribuisce zero alla larghezza intrinseca della traccia, e il testo si tronca invece di spingere.
- → **Patenti — una lista, nove posti (REG-588)**: aggiungere una categoria vuol dire toccare `lib/autoscuole/license.ts` (master, picker autoscuola, autoscelta allievo, etichette, gruppi dei picker), i colori agenda (`agenda-color-criterion.ts`: voce **e** gruppo, se no `licenseColorEntryForTag` la fa cadere nel prefisso — "AMQ" diventerebbe verde moto e "B1" blu auto, in silenzio), il mirror mobile (`reglo-mobile/src/utils/license.ts` + `src/types/regloApi.ts` + `src/utils/agendaColors.ts`) e il commento in `prisma/schema.prisma`. **Non serve migrazione**: `licenseCategory` è una String libera. I filtri della sezione Allievi non vanno toccati, nascono dai dati degli allievi. **La domanda che conta è se la categoria nuova è moto**: `MOTO_LICENSE_CATEGORIES` porta con sé la gerarchia AM < A1 < A2 < A (un allievo della A usa un mezzo AM) più birilli/strada, gruppi moto e `assignMotoForStudent` — i quadricicli AMQ/B1 ne stanno fuori apposta. Le didascalie dei percorsi (`LICENSE_PATH_BUCKET_*`) erano ricopiate a mano in `BookingsTab` e `InstructorsTab`: ora le importano.
- → **WhatsApp — un cancello solo (REG-500)**: ogni invio passa da `deliverWhatsApp` (`lib/autoscuole/whatsapp-delivery.ts`), che prima di spendere un messaggio controlla canale configurato → template approvato → consenso non revocato, e se uno dice no registra `skipped` **col motivo** invece di fallire in silenzio. **Chi aggiunge un messaggio WhatsApp deve aggiungere il suo template** in `whatsapp-templates.ts`, altrimenti resta `skipped` per sempre: fuori dalle 24 ore Meta non accetta testo libero. Il vecchio `sendAutoscuolaWhatsApp` (Twilio, testo libero) è stato **eliminato** — era rimasto acceso dietro una UI che diceva "In arrivo", 618 `401` in produzione. Il fornitore è **Telnyx**; i numeri sono su `lib/telnyx.ts` insieme alla voce.
- → **Appointments/Agenda (ordine colonne, REG-449)**: `agendaInstructorOrder` (elenco di id in `CompanyService.limits`) riordina le colonne istruttore in agenda — vista Settimana, vista Giorno, filtro Istruttori, select dei dialoghi e stampa. Letto da `AutoscuoleAgendaPage` insieme al criterio colore; chi non è in elenco resta in coda in ordine alfabetico. **La palette colori posizionale NON lo segue**: resta agganciata all'ordine alfabetico, altrimenti riordinare le colonne ricolorerebbe gli istruttori senza colore scelto
- → **Appointments/Agenda**: `agendaColorCriterion` ("durata" | "patente") + `agendaColorOverrides` (colori per voce, in `CompanyService.limits`) letti da `AutoscuoleAgendaPage` al mount; i blocchi guida normali sono colorati inline via `guideBlockColorStyle` (patente: `licenseColorEntryForTag(licenseTagFor(item))`, dipende dalla directory allievi bootstrap `licenseCategory`+`transmission`; durata: `durationColorEntry`); legenda dinamica override-aware
- → **Settings (autoscuole-settings.actions)**: campo nel patch schema/`AutoscuolaSettingsData`; cache Redis limits invalidata su update
- → **Vehicles / Agenda — veicolo nei blocchi (REG-633)**: `agendaShowVehicle` (default spento, conta solo con `vehiclesEnabled`) fa comparire il nome del mezzo nei blocchi guida web (colonne istruttore, vista Giorno, tooltip) e mobile (`DayItinerary`, `WeeklyAgendaView`). Etichetta unica `agendaVehicleLabel` (`lib/autoscuole/agenda-vehicle-label.ts`), mirror mobile `reglo-mobile/src/utils/agendaVehicle.ts`: se cambia la composizione (es. veicolo per partecipante delle guide di gruppo) vanno toccati entrambi. Scrivibile anche dall'endpoint scoped `agenda-colors` (istruttori da app)
- → **Blocchi guide annullate (REG-623)**: `cancelledLessonBlocks` (default spento) accende in agenda i blocchi delle annullate non sostituite; letto da `AutoscuoleAgendaPage` al mount con gli altri setting. Vedi `features/cancelled-lesson-blocks.md`
- → **Tutte le superfici che mostrano un allievo (REG-507)**: `studentNameOrder` decide formato **e** ordinamento; fonte unica `lib/autoscuole/student-name-order.ts`. Chi compone `nome + cognome` a mano si disallinea dal resto — passare sempre da `formatStudentName`/`sortStudentsByName`. ⚠️ `User.name` è un campo unico: nome e cognome sono un'euristica (14% degli allievi in prod ha 3+ parole), vedi `features/appearance-settings.md`.
- → **Vehicles/License**: la palette patenti copre le categorie di `LICENSE_CATEGORIES` (`lib/autoscuole/license.ts`); il cambio automatico NON ha più un colore (REG-622): bordo sulle guide con veicolo o percorso automatico (`automaticLessonMarker`/`automaticLessonMarkerColor` nei limits, `isAutomaticLesson`), in entrambi i criteri
- → **Eccezioni** (`AGENDA_COLOR_EXCEPTIONS` + `agendaColorExceptions` nei limits, ognuna con `criteria` di pertinenza): exam_ready (flag [exam-ready.md](features/exam-ready.md), entrambi), moto (`isMotoLicenseCategory`, entrambi); vincono sul criterio, colori personalizzabili (ns `eccezioni`), sezione dedicata in legenda

### Communications
- → **Payments**: calls settlement, retry, penalty, invoice jobs
- → **Notifications**: canali **per comunicazione** (REG-767, `message-channels.ts`, `limits.channelsByMessage`, si parte con solo l'App): ogni messaggio parte su tutti e soli i canali accesi (`deliverToEach`). Chi aggiunge un punto di invio passa da `notifyAutoscuolaUser` (col suo `kind`) o da `deliverToEach`; una comunicazione nuova configurabile va aggiunta al catalogo
- → **Impostazioni → Promemoria e notifiche**: `ChannelToggles` su ogni riga (schede Allievi e Istruttori, REG-772) + `RecentDeliveries` (`getRecentDeliveriesAction`, più canali per messaggio); `getChannelReachAction` serve ormai solo per sapere se WhatsApp è collegato
- → **Mobile** (`reglo-mobile`): `/api/mobile/me/whatsapp` (interruttore nel profilo) e `whatsappConsent` alla registrazione
- → **Repositioning**: processes reposition queue
- → **Appointments**: auto-checkin, auto-complete, pending review transitions
- → **Cases & Deadlines**: processes deadline reminders
- → **Nuova prenotazione all'istruttore (REG-742)**: `scheduleStudentBookingNotice()` (`student-booking-notice.ts`) nei punti in cui l'allievo si prende una guida (`createBookingRequest`, `respondWaitlistOffer`, `respondGroupLessonInvite`, `createAutoscuolaAppointment` con `isStudentActor`). Un NUOVO percorso di prenotazione dell'allievo deve chiamarlo; riga `student_booked` spenta di default
- → **Salvataggio unico del foglio guida (REG-830)**: `saveLessonSheet()` (`lib/autoscuole/lesson-sheet-save.ts`) chiama `updateAutoscuolaAppointmentStatus`, `updateAutoscuolaAppointmentDetails`, `setManualPaymentStatus`: una regola cambiata in una di queste vale anche per l'app. Guida di un collega → riga `AutoscuolaAppointmentColleagueEdit` + push `lesson_edited_by_colleague` + recupero in `notifications/route.ts`.
- → **Avviso guida fissata (REG-758)**: la coda `creationNotice` si svuota nel job ogni minuto; ogni NUOVO punto di creazione guida non avviato dall'allievo deve chiamare `creationNoticeFor()` (vedi `features/appointment-creation-notice.md`). `notifyAutoscuolaUser` tace annullamento/spostamento/cambio luogo di una guida ancora in coda
- → **Messaggio di benvenuto (REG-767)**: NON passa dalla cascata — è un link `wa.me` aperto da chi scrive. Testo in `limits.studentWelcomeWhatsappTemplate`, numero con `normalizeToE164`; tasto nella conferma di «Nuovo allievo»/«Aggiungi allievo» e nella scheda allievo (autoscuola e consorzio). Vedi `features/whatsapp-welcome.md`

### Cases & Deadlines (pratica `AutoscuolaCase`, riattivata REG-847 — solo modulo «Gestionale» acceso)
- ← **Modulo Gestionale (REG-961)**: `limits.gestionaleEnabled` accende tutto; all'accensione va lanciata `convertCompanyCases` per l'autoscuola. Spento = comportamento di prima
- ← **Percorsi patente**: una pratica per percorso (`licensePathId` unico); nasce e si chiude in `license-path-writes.ts`. Chi crea/chiude percorsi fuori da quel file salta la pratica
- ← **Fascicolo / libreria controlli (REG-852, T-1.10)**: scrive `incomplete` ↔ `ready`, `readyAt`, `readinessIssues`
- ← **Motorizzazione (F3)**: scrive i campi Motorizzazione e tutti gli stati dopo `ready`; le tabelle `Motorizzazione*` puntano qui
- → **Communications**: deadline reminders (pink sheet, medical expiry)
- → **Student phase / Theory reminders / Exam priority / `/api/autoscuole/me`**: leggono le date d'esame; la «pratica corrente» = `findCurrentCase` / `pickCurrentCase`
- → **Lesson policy**: pratica corrente; tipi di guida svolti contati per allievo
- → **Notifications**: push on case status change

### Repositioning (RIMOSSO 2026-06-09 — codice cancellato, vedi features/repositioning.md)
- → **Appointments**: cancellation entry points now cancel only (no proposal)
- → **Payments**: refunds lesson credit on cancel if the lesson was upcoming
- → **Notifications**: reason-specific cancellation push/email
- → **Cache**: invalidates AGENDA / PAYMENTS
- Codice e route cancellati: nessun collegamento attivo. Le cancellazioni stanno in `operational-cancellation.ts`.

### Penalties
- → **Payments**: penalty charge via Stripe, tracked in AppointmentPayment; `resolveLateCancellation` "dismiss" ora **restituisce il credito** (+1) se la guida era coperta e non ancora resa, "charge" lo ri-scala / segna `manualPaymentStatus=unpaid`
- → **Appointments**: reads cancellation time vs cutoff; la coda tardive è alimentata da `annulFutureAppointment` con `lateOutcome="defer"` (o annullo allievo / no-show). CTA del pannello dinamici su `creditApplied`
- → **Communications**: background job triggers penalty processing

### Voice AI
- → **Instructor Clusters**: voice settings stored in company settings
- → **Notifications**: callback tasks, missed call handling
- → **Settings (web)**: le impostazioni segretaria sono il pane `voice` di AutoscuoleResourcesPage (`?tab=settings&pane=voice`)
- → **Support Center**: lo stato "feature non attiva" (VoiceInactiveState) invia la richiesta di attivazione via `sendSupportMessage`
- → Mostly self-contained (Twilio/Telnyx webhooks, knowledge base, call records)

### Quiz Teoria
- → **Sala quiz (REG-975)**: `quiz-service.ts` è condiviso con la pagina pubblica dei PC; `QuizSession.studentId` può essere null (anonimo).
- ← **Reglo Aula (piano 010)**: il quiz in aula fatto dall'app scrive `QuizSession` `mode: "AULA"` (+ `QuizAnswer`, `QuizStudentQuestionStat`) a quiz chiuso (`lib/aula/live-history.ts`). Compare in `recentSessions`; non conta nelle simulazioni d'esame. Ogni nuovo `switch` sul `mode` deve prevedere `AULA`.
- → **Settings**: posti quiz (`quizSeats`, `phasesEnabled`, `signupStartPhase` con ripiego su `autoAssignQuizOnSignup`) in CompanyService.limits. Il legacy `quizEnabled` è stato rimosso dal JSON in migration `20260514000001`.
- → **Cache**: QUIZ segment, invalidated on answer/complete
- → **Backoffice**: card "Quiz Teoria — Gestione licenze" + card "Fasi attive del percorso" (BackofficeCompaniesPage). Dialog di risoluzione `BackofficeResolveTeoriaDeactivationDialog` quando si disattiva TEORIA con allievi attivi.
- → **Mobile, ricerca della teoria (piano mobile 027)**: `GET /api/autoscuole/quiz/ricerca` dà all'app domande + spiegazioni + figure in tuple (contratto fisso). Chi cambia `QuizQuestion`/`QuizHint`/`QuizArgument.topicId` o la visibilità dei temi (`visibleTopicWhere`) cambia anche il pacchetto; la forma delle tuple non si tocca senza l'app.
- → **Mobile**: QuizHomeScreen, QuizSessionScreen, QuizResultsScreen (3 screens). Tab visibile **solo se `studentPhase === TEORIA` AND `hasQuizAccess === true`**.
- → **Student Phase**: la fase TEORIA è il contesto in cui il quiz ha senso. Il seat consumato a vita (`CompanyMember.quizSeatGrantedAt`) determina chi vede il quiz.
- → **Situazione quiz nel dettaglio allievo (REG-445)**: `getQuizStudentDetailForStaff` legge (sola lettura) sessioni/stat/domande per il tab "Quiz" del drawer allievo web. Riusa la **stessa formula** di `readinessScore`/`examPassRate` di `getQuizStudentStats`: se cambia la formula va cambiata in entrambe.
- → Self-contained: global question pool, student-scoped sessions/answers/stats

### Sala quiz (REG-975)
- ← **Quiz Teoria**: usa `lib/autoscuole/quiz-service.ts`, lo stesso servizio delle action. **Chi cambia le regole dei quiz le cambia anche qui**: un solo posto.
- → **Quiz Teoria**: le sessioni anonime sono `QuizSession` con `studentId = null` (+ `stationId`). Ogni nuova lettura che conta allievi o sessioni deve filtrarle (`studentId: { not: null }`). Già fatto in `getQuizStudentsOverview` e nel KPI backoffice.
- ← **Student Phase + Quiz Seats**: per collegarsi serve `quizSeatGrantedAt`. La sala non assegna posti. Esiste solo con `phasesEnabled` ⊇ `TEORIA` (`isTheoryEnabled`, `isSalaQuizAvailable`).
- ← **Allievo col telefono**: l'allievo si trova per `loginPhone` (o `phone` normalizzato, o email).
- → **Push**: codice di accesso con una push **senza `data.kind`** (solo banner nell'app). Se un giorno l'app reagisce alle push senza kind, va ricontrollato. → **Email**: stesso codice.
- → **Impostazioni**: voce «Sala quiz» in `AutoscuoleResourcesPage.tsx` (pane `salaQuiz`).
- → **Manutenzione**: con `maintenanceScope = EVERYONE` la sala mostra «in pausa».
- → **Mobile**: nessuna modifica.
- ← **Fascicolo (REG-981)**: con l'app bloccata («Blocca app») accesso, avvio e risposte rifiutati con `APP_BLOCKED` (403).

### Situazione quiz nel dettaglio allievo (REG-445 + REG-446)
- ← **Quiz Teoria**: legge `QuizSession`, `QuizStudentQuestionStat`, `QuizQuestion`, `QuizChapter`. Nessuna scrittura, nessun modello nuovo, nessuna migrazione.
- ← **Student Phase + Quiz Seats**: `studentPhase` compone i tab del drawer; `quizSeatGrantedAt` e `limits.phasesEnabled` scelgono quale dei tre placeholder mostrare (fase teoria non attiva / licenza non assegnata / nessun quiz svolto).
- → **Cache**: segmento QUIZ condiviso — l'invalidazione esistente su risposta/completamento copre anche questa vista.
- → **Mobile**: nessuna modifica. La % simulazioni superate (REG-446) era già in `QuizHomeScreen` via `getQuizStudentStats`.

### Percorsi patente multipli (REG-458)
- **Il percorso è una riga** (`AutoscuolaLicensePath`), non più due campi sull'allievo. `CompanyMember.licenseCategory`/`transmission`/`licenseNumber`/`licenseObtainedAt` restano come **specchio dell'ultimo percorso** (+ `activeLicensePathId`): è ciò che lascia intatte le **563 letture** di `licenseCategory` sparse su ~40 file. **Chi scrive quei campi passa SOLO da `lib/autoscuole/license-path-writes.ts`**, che muove riga e specchio nella stessa transazione — `tests/unit/autoscuole/license-path-guard.test.ts` legge i sorgenti e fallisce se qualcuno li scrive altrove (unica eccezione motivata: il seed massivo REG-424 in `autoscuole-settings.actions.ts`).
- → **Guide di gruppo, istruttore assegnato, limite settimanale, priorità esame** (REG-835): `startNewLicensePath` li azzera con `newPathMemberReset` (`lib/autoscuole/license-paths.ts`); crediti, pagamenti, blocco prenotazioni e guide già prenotate restano. Il dialogo li mostra prima della conferma (`getNewLicensePathPreview`). Un campo nuovo «per percorso» sull'allievo va aggiunto lì.
- → **Esito esame**: un **idoneo** chiude il percorso (`closeActivePath`), non solo la fase. Numero e data finiscono sulla riga del percorso.
- → **Student Phase**: `startNewLicensePath` riporta la fase a PRATICA/TEORIA, azzera `examReady`, e manda `license_path_started` invece di `student_phase_change` (quello direbbe «le tue **prime** guide» a un patentato).
- → **Obbligo guide**: `getAutoscuolaStudentDrivingRegister` conta solo le guide del percorso in corso. Senza percorso aperto resta il conteggio storico.
- → **Agenda**: `licenseTagFor` legge la patente del percorso **alla data della guida**; lo storico viaggia nel bootstrap **solo per chi ha più di un percorso** (percorso caldo).
- ⚠️ **Le guide non hanno un `licensePathId`**, ed è deliberato: 13 punti creano appuntamenti e una colonna da allineare su tutti e 13 si disallinea in silenzio. Si usa `pathForDate()` — *l'ultimo percorso iniziato non dopo quella data*.
- ⚠️ **L'indice unico parziale** «un solo percorso aperto» vive in SQL grezzo nella migrazione: Prisma non lo gestisce e va preservato a mano.
- → **Cases & Deadlines**: dal REG-847, a modulo «Gestionale» acceso, ogni percorso ha la sua pratica (`AutoscuolaCase.licensePathId`), creata/chiusa dalle scritture del percorso (`syncCaseWithPath`). Il percorso resta la fonte di categoria e cambio.

### Student Phase + Quiz Seats
- → **Booking Engine**: `ensureStudentCanBookFromApp` rifiuta se phase = AWAITING o TEORIA (messaggi distinti). Anche `getAllAvailableSlots` e `getDateAvailabilityMap` ereditano il blocco.
- → **Disponibilità / doppia prenotazione (REG-591)**: chi aggiunge un modo nuovo di impegnare qualcuno su un appuntamento (un ruolo, un veicolo) lo aggiunge in `lib/autoscuole/appointment-busy.ts` — funzione **e** `APPOINTMENT_BUSY_SELECT` — e lo prendono tutti e cinque i costruttori di intervalli (`slot-matcher`, `slot-assignment`, i tre in `autoscuole-availability.actions.ts`). Prima erano cinque copie a mano: i co-istruttori di REG-585 ne erano fuori, e il secondo istruttore risultava libero mentre accompagnava.
- → **Controllo conflitti (REG-608, 2026-10-13)**: il controllo delle date di una prenotazione multipla vive in `lib/autoscuole/conflict-scan.ts` ed è **condiviso** fra la prova a vuoto (`checkAutoscuolaAppointmentBatch`, sola lettura) e la creazione vera. Chi lo cambia cambia **entrambe**: se divergono, l'utente sceglie un'auto sostitutiva e poi si vede rifiutare la creazione. Lì stanno anche `findGroupContainerConflict` (spostata da `autoscuole.actions.ts`), `buildReservedVehicles` ed `effectiveFollowVehicleId`. Il *perché* di un conflitto si formula in `lib/autoscuole/conflict-reason.ts` (puro) e vale per creazione singola, multipla e modifica veicoli. La prova a vuoto ha anche una rotta, `app/api/autoscuole/instructor-bookings/check-batch`, consumata dall'**app istruttore** (REG-615): cambiare la forma di `BatchCheckEntry` rompe anche `reglo-mobile/src/types/regloApi.ts`. Vedi `features/appointments.md`.
- → **Prenotazione multipla web (REG-590)**: il popover *Nuovo appuntamento* dell'agenda chiama `createAutoscuolaAppointmentBatch` — la **stessa** server action del batch mobile. Chi cambia lo schema del batch (`createAppointmentBatchSchema`) o la sua semantica tutto-o-niente tocca **entrambi** i client. Il ghost tratteggiato dell'agenda è passato da uno a N (`multiGhosts`) e `moveDraftTo` ha un quarto argomento opzionale `entryId`: la firma è condivisa con esame, blocco, guida di gruppo, modifica guida e richiesta consorzio.
- → **Picker allievo dell'istruttore (mobile, REG-499)**: il selettore "Seleziona allievo" della prenotazione istruttore mostra solo la fase **PRATICA** (prima: tutti, patentati e teoria compresi). Il filtro è lato app (`IstruttoreHomeScreen.bookingStudentOptions`), perché la fase arriva già nel bootstrap agenda; `studentPhase` assente ⇒ trattato come PRATICA (default dello schema), così le autoscuole che le fasi non le usano non si ritrovano la lista vuota. Il backend **non** impone la fase allo staff: dall'agenda web il titolare può ancora prenotare per chiunque.
- → **Quiz Teoria**: la fase TEORIA + `hasQuizAccess` controllano visibilità tab mobile. Seat = licenza nominale a vita (`CompanyMember.quizSeatGrantedAt`).
- → **Cases & Deadlines**: riusa `AutoscuolaCase.theoryExamAt` per countdown (no duplicazione campi).
- → **Communications / Background Jobs**: `processAutoscuolaTheoryReminders` esegue countdown T-7/T-3/T-1 e nudge inattività 5gg per TEORIA.
- → **Notifications**: kinds `theory_exam_countdown` e `theory_quiz_inactivity` (mobile-inbox-only).
- → **Mobile**: 4 home screen per fase (AWAITING / TEORIA / PRATICA / PATENTATO). AWAITING nasconde tutte le tab funzionali; il tab Quiz richiede `hasQuizAccess`.
- → **Situazione quiz nel dettaglio allievo (REG-445)**: `studentPhase` decide QUALI tab ha il drawer allievo (AWAITING/TEORIA → solo Riepilogo + Quiz; PRATICA/PATENTATO → si aggiungono Guide e Note). Chi tocca le fasi deve tenerne conto.
- → **Web Titolare**: `AutoscuoleStudentsPage` mostra banner licenze, sezione "In attesa di attivazione" con bottone "Assegna quiz", drawer con cambio fase + grant seat. `tabs/BookingsTab.tsx` (pane "Prenotazioni e allievi", sub-tab App allievi) espone il toggle "Assegnazione automatica della licenza quiz" (autoAssignQuizOnSignup) visibile solo se TEORIA è attiva.
- → **Esame di teoria (REG-1005)**: `type = "esame_teoria"` va escluso ovunque si escludono gli esami (crediti, scambi, limite settimanale, presenza, pagamenti, Road) con `isAnyExam`; solo la guida resta in PATENTATO, Road, esaminatori, precedenza. Idoneo di teoria → PRATICA + foglio rosa; date e tentativi della pratica sono uno specchio dell'agenda (`case-exam-sync.ts`).  Vedi `docs/features/exam-kind.md`.
- → **Timeline allievo (REG-1005)**: `lib/autoscuole/timeline.ts` legge esami ed esiti, guide, presenze di teoria, pratica (foglio rosa), percorsi, fase e fascicolo (`loadAppDossier`, `dossierOutstanding`, `dossierActiveFor`). Chi cambia il calcolo del fascicolo, le fasi o gli esiti cambia anche le tappe. Vedi `docs/features/student-timeline.md`.
- → **Esito esame**: un esame registrato **idoneo** porta l'allievo a `PATENTATO` in automatico (`setExamOutcome` → `phaseAfterExamOutcome`), azzerando `examReady` e togliendolo dal picker mobile dell'istruttore. Togliere l'esito NON riporta indietro la fase. Vedi `docs/features/exam-outcome.md`.
- → **Consorzio**: la scheda autoscuola filtra gli allievi per fase (Tutti / In pratica / Patentati) e il drawer permette di marcarli `PATENTATO` riusando `ChangeStudentPhaseDialog`. Sul consorzio le fasi raggiungibili sono solo PRATICA e PATENTATO (`phasesEnabled` assente ⇒ fallback `["PRATICA"]`). Marcare `PATENTATO` azzera `examReady` e toglie l'allievo dal picker mobile dell'istruttore; l'agenda web resta libera. Vedi `docs/features/consorzio.md`.
- → **Backoffice**: gestione licenze + fasi attive + dialog di risoluzione disattivazione TEORIA (`getQuizSeatsUsage`, `getTeoriaAffectedStudents`, `deactivateTeoriaWithResolution`).
- → **Student Registration**: `POST /api/mobile/auth/student-register` decide fase + seat in transaction in base a `phasesEnabled` + `signupStartPhase` (REG-815, ripiego su `autoAssignQuizOnSignup`) + seat disponibili.
- → **Codici per luogo (REG-706)**: `student-register` risolve il codice con `resolveSignupInviteCode` (autoscuola → istruttore → luogo); un codice luogo assegna il luogo all'allievo (principale + `CompanyMemberLocation`). **Chi genera un nuovo tipo di codice per la registrazione deve passare da `isSignupCodeTaken`** (unicità tra tabelle). Vedi `features/availability-by-location.md`.

### Percorso patente — auto-selezione self-registered (REG-410)
- **Nuovo campo** `CompanyMember.selfRegistered` (default false): `true` **solo** dal self sign-up mobile. Marca chi deve scegliersi il percorso patente al primo accesso.
- → **Student Registration** (`student-register`): ora setta `selfRegistered:true` e **NON** semina più `licenseCategory`/`transmission` (nascono NULL). Il NULL + il flag pilotano il gate. Fase/seat/`AutoscuolaCase` invariati; a modulo «Gestionale» acceso (REG-847) nasce anche il percorso aperto, che si prende la pratica.
- → **Student Phase**: ortogonale — il gate mobile precede la home per-fase (AWAITING/TEORIA/PRATICA). `GET /api/autoscuole/me` espone `needsLicensePath` (= `selfRegistered && !licenseCategory`).
- → **Booking Engine / Availability (backstop server-side, fix 2026-08-28)**: `ensureStudentCanBookFromApp` blocca la prenotazione se `selfRegistered && !licenseCategory` in OGNI fase prenotabile (dopo AWAITING/TEORIA) → il gate mobile non è più l'unica difesa; avanzare la fase da web non bypassa. Chi tocca il guard deve preservare questo check.
- → **Users Directory / creazione manuale** (`createCompanyUser`, inviti email): NON toccano `selfRegistered` → allievi manuali mai gated (licenza impostata dallo staff).
- → **Vehicles/License**: `licenseCategory`+`transmission` restano il percorso patente; guidano lo slot-matching solo se `vehiclesEnabled`. `STUDENT_LICENSE_CATEGORIES` (`lib/autoscuole/license.ts`) = sottoinsieme selezionabile dall'allievo (B/AM/A1/A2/A); il cambio (manual/automatic) vale per tutte.
- → **Endpoint self-set** `PATCH /api/autoscuole/me/license-path`: self-scoped (solo STUDENT + `selfRegistered`), idempotente (no-op se già valorizzata). Non confondere con l'owner-side `updateStudentLicensePath`.
- → **Mobile**: gate bloccante `LicensePathGateScreen` (montato in `app/(tabs)/_layout.tsx` accanto al phone gate). Vedi `reglo-mobile/docs/features/license-path-gate.md`.

### Reglo Road
- → **Mappe fuori da Road (piano road/012)**: `road-map.ts` e `road-map-style.ts` servono anche `StudentRoad.tsx` (scheda allievo) e `RouteCover.tsx` (copertina della guida in Allievi e Agenda). Colori dei tracciati e stile si cambiano lì: ricontrollare quelle due.
- → **Guide di gruppo (REG-801)**: `group-service.ts` / `group-data.ts` scrivono sui posti (`AutoscuolaAppointment.status`: `checked_in`, `no_show`, `completed`), sugli orari di contenitore e posti (`alignGroupLessonToRoad`) e su `AutoscuolaGroupLesson.motoLessonType` (scelta Strada/Piazzale). Chi cambia gli stati dei posti (`GROUP_LESSON_*_STATUSES`, presenze) o crea un nuovo modo di togliere un posto tenga presente `RoadSessionParticipant` (`appointmentId` unico, cascata). `RoadMarker.studentId` è l'allievo della segnalazione: punti critici e giro lo leggono da lì (`hotspots-service.ts`, `lesson-plan-service.ts`), piazzale escluso. `sessionLessonDTO` e `sessionDTO` (`service.ts`) valgono per stato, dal vivo, storico, dettaglio: un campo nuovo sul gruppo passa da `groupInfoDTO`.
- → **Settings / Backoffice**: flag `roadEnabled` in `CompanyService.limits`, acceso solo dal backoffice (drawer «Gestisci»), esposto read-only in `AutoscuolaSettingsData` / `GET /api/autoscuole/settings`. Nasce spento (`=== true`).
- → **Cache**: segmento `SETTINGS`, invalidato da `updateCompanyService`.
- → **Agenda guide**: sessione Road legata a `AutoscuolaAppointment` (una per guida); ingresso in Road → `checked_in`, «Termina guida» → `completed`. REG-836: anche la chiusura automatica (fine prevista + 15 min: lotto di punti, `/road/state`, job `autoscuole-road-maintenance`) porta la guida a `completed`, **senza** toccare gli orari; il job rinfresca la cache dell'agenda. Il dettaglio web ha «Apri in agenda» → `?tab=agenda&date=YYYY-MM-DD` (deep link aggiunto in `AutoscuoleAgendaPage.tsx` per Road; chi tocca la navigazione data dell'agenda deve tenerlo).
- → **Foglio guida / notifiche ai colleghi (REG-830, REG-832, REG-834)**: le segnalazioni di una guida finita si scrivono anche dalla guida di un collega, con `confirmOtherInstructor` (app: `percorsoEdit.ts`; web: `road-colleague.tsx`) e la notifica `lesson_edited_by_colleague` con `fields: ["road"]`. Il codice `OTHER_INSTRUCTOR_CONFIRM` sta in `lesson-sheet-text.ts`: chi lo cambia aggiorna app e web. `edit: { allowed, otherInstructor }` è in `GET /road/appointments/[id]` (app) e in `GET /road/sessions/[id]` (web).
- → **Impostazioni (web)**: voce sidebar «Reglo Road» (`RoadSettingsPane.tsx`, solo con `isRoadEnabled`) salva `roadCustomMarkers` via `updateAutoscuolaSettings`; il toggle «Mostra note e percorsi nell'app allievi» (`BookingsTab.tsx`, `studentNotesEnabled`) decide anche se l'allievo vede percorso e segnalazioni.
- → **Allievi / Istruttori / Veicoli**: la web Road legge nome e colore istruttore (`AutoscuolaInstructor.color`, fallback palette in `road-ui.tsx`), telefono istruttore (solo titolare, per «Chiama»; nascosto all'allievo), veicoli attivi per «In sede». Filtri Storico: `getAutoscuolaInstructors` + `getAutoscuolaStudentsList`.
- → **Pagellino (REG-443)**: il dettaglio Road mostra in sola lettura le valutazioni della guida (`evaluationSummary`).
- → **Allievi (web, REG-716/720)**: la scheda allievo ha un URL (`?tab=students&student=<id>&pane=…`, `AutoscuoleStudentsPage.tsx`) usato da Road (dettaglio guida, punti critici) con `pane=lessons` (REG-823: Note e Road non sono più tab, i link vecchi `pane=notes`/`pane=road` aprono «Guide»); la card Road in cima alla tab «Guide» e il percorso dentro la guida aperta vengono da `road/StudentRoad.tsx`, le righe da `student-lessons-ui.tsx` (le stesse del drawer consorzio e degli ex allievi: chi le cambia le cambia in tre posti). Chi tocca apertura/chiusura del drawer o `DrawerTab` tenga la sincronia con l'URL. I percorsi d'esame stanno nella tab Road `?view=routes`, non più in `RoadSettingsPane` (lì resta un link). Navigazione Road: `road/road-nav.ts` (`?from=&back=`, lista per su/giù in sessionStorage).
- → **Sede e luoghi**: la «sede» sulla mappa dal vivo è la prima `AutoscuolaLocation` con coordinate (default prima).
- → **Percorsi d'esame (REG-641)**: `RoadExamRoute` per autoscuola (API `/road/exam-routes`, `exam-routes-service.ts`), letti da punti critici (REG-643) e giro della prossima guida (REG-647/648); `RoadSession.plan/planReached` tengono il giro. `sourceSessionId` senza FK: la retention 12 mesi di `autoscuole-road-maintenance` cancella la sessione, il percorso resta. Aggancio alle strade (REG-642): `snap.ts` → Google Routes API + cache Redis `road:snap:v1:*` (condivisa fra ambienti, chiave senza companyId); scorciatoia `from-session` legge il tracciato via `loadRoadTrack` (`maintenance.ts`). Punti critici (REG-643): `hotspots-service.ts` legge `RoadMarker` (bad, 12 mesi) + `RoadExamRoute`; cache segmento `road` invalidata da `exam-routes-service.ts`; consumati da web (REG-644) e app istruttore (REG-646). Vista web: `RoadHotspotsView.tsx` (pagina Road `?view=hotspots`), le guide aprono `RoadSessionDetail` con `from=hotspots`. Editor web (REG-645): `RoadExamRoutesSection.tsx` (dal REG-716 nella tab Road `?view=routes`) + rotta `road/percorsi/[id]` (`RoadExamRouteEditor.tsx`, logica `exam-route-editor.ts`) → API exam-routes/snap/from-session; `RoadSessionDetail` apre l'editor con «Usa come percorso d'esame». `joinSegments` vive ora in `exam-routes.ts` (puro, usabile dal client), `snap.ts` lo riesporta. Giro (REG-647): `lesson-plan.ts` (puro) + `lesson-plan-service.ts` leggono `RoadMarker` dell'allievo, `companyHotspots` (`hotspots-service.ts`, cache condivisa con la lista), `RoadExamRoute` e i tracciati `RoadPointBatch` delle sue guide; li userà l'API del giro (REG-648) e da lì la mappa in Road (REG-652). API del giro (REG-648): `plan-service.ts` (`/road/plan`, `/road/plan/route` → `snapWaypoints` di REG-642); `service.ts` salva `RoadSession.plan` all'ingresso e `planReached` a «Termina guida»; interruttori `roadPlanEnabled`/`roadPlanAlertsEnabled` in `autoscuole-settings.actions.ts` e in `/road/state` (mobile REG-649/650/652, web REG-651). Giro chiuso in sede (REG-653): `headquarters.ts` legge `AutoscuolaLocation` (sede di default; geocodifica Places `searchText` + cache `road:geocode:v1:*`, scrive le coordinate sulla sede se mancano) — la stessa sede che usa Impostazioni › Sede e luoghi; `plan-route.ts` ordina le tappe con `optimizeWaypointOrder` (cache `road:order:v1:*`) e semina la cache per tratto di `snap.ts`. Segnaposto dei luoghi (REG-657): `RoadLiveView` e `RoadExamRouteEditor` disegnano `places` di `/road/live` con `placeMarkerElement` (`road-map.ts`); la partenza nel dettaglio guida non usa più l'icona della sede. Foglio della sede (REG-656): `RoadHeadquartersGate` (layout Road + `RoadSettingsPane`) scrive la sede con `updateDefaultAutoscuolaLocation` (Sede e luoghi) e usa i proxy Places (`/api/places/autocomplete|details|nearby`); l'autocompletamento è ora l'hook `locations/use-places-autocomplete.ts`, condiviso con il pannello dei luoghi `locations/LocationPanel.tsx` (Impostazioni › Sede e luoghi, piano 004 fase 8: ha sostituito `LocationFormDialog`). Sede unica (REG-655): `roadHeadquarters` e `base` della mappa live leggono solo la sede `isDefault` non archiviata (niente ripieghi sui luoghi, che arrivano a parte in `places`); `GET /road/headquarters` per il foglio della sede (REG-656) — chi tocca `isDefault`/`archivedAt` in `locations.ts` lo tiene presente. Riaggancio (REG-654, solo mobile): la stessa `/road/plan/route` con `optimize: false` e le tappe rimaste. Web del giro (REG-651): `RoadSettingsPane` scrive `roadPlanEnabled`/`roadPlanAlertsEnabled` (`updateAutoscuolaSettings`), `RoadSessionDetail` legge `plan`/`planReached` dal dettaglio sessione (`sessionDTO` in `service.ts`, tipo `RoadSession` in `client.ts`). Svolte del giro (REG-676): `plan-service.ts › getRoadPlanRoute` usa `snapWaypointsWithSteps` (cache `road:steps:v1:*` accanto a `road:snap:v1:*`), seminata anche da `plan-route.ts › optimizeStopOrder`; consumate dalla navigazione Road della mobile. Ripasso sui punti critici (REG-677): tabella `RoadHotspotCheck` (cascade con `RoadSession`, quindi con la retention) scritta da `/road/sessions/[id]/hotspot-checks`; `lesson-plan-service.ts` la legge per `StudentHotspot.status`/`checks`/`note` (giro: i punti superati non sono tappe; `/road/plan`, `/road/students/[id]`); `buildDetail` la espone in `Detail.hotspotChecks` (riepilogo mobile, `RoadSessionDetail` web).

### Reglo Aula
- → **Presenze teoria (REG-1004)**: `appJoinLive` (`lib/aula/live-app.ts`) propone la presenza (`proposeTheoryAttendanceFromAula`) se il docente del quiz (`teacherId`) ha una lezione teorica in corso. Chi cambia `teacherId` o il join dall'app cambia le presenze proposte. REG-1009: `GET me/theory-attendance` abbina a ogni lezione seguita la `QuizSession` `AULA` dell'allievo per finestra oraria (`startedAt` = creazione della sessione live, scritto da `saveAulaResultsToHistory`): chi cambia quel `startedAt` o il `mode` toglie la riga «Quiz in aula» dall'app. Vedi `features/presenze-teoria.md`.
- → **Quiz Teoria**: riusa **read-only** `QuizQuestion` + `QuizChapter` (DB) + immagini quiz su R2 per le domande del live (filtro per capitolo). Aula non scrive sulla banca — asset aziendale già centralizzato, non duplicato.
- → **R2 storage**: pacchetti slide `.rppt` delle presentazioni dell'autoscuola (`aula/{companyId}/`) + immagini slide; stesso bucket del quiz. **Le slide non stanno nel DB.**
- → **Redis**: tutto il quiz live (sessione/partecipanti/risposte) è effimero su Redis — **nessuna tabella Postgres** per il live (0 storico MVP). Unica tabella DB: `AulaLesson` (puntatori).
- → **Settings / Backoffice**: flag `aulaEnabled` in `CompanyService.limits` (stesso pattern di `quizEnabled`).
- → **Cache**: segmento `AULA`, invalidato su modifica delle presentazioni (`aula.actions.ts`, `aula-decks.actions.ts`).
- → **Impostazioni**: nessuna voce. Impostazioni › Lezioni di teoria è stata tolta (piano 006, fase 6): le lezioni si riscrivono solo da Aula.
- → **Lezioni di teoria**: «Duplica come presentazione tua» copia i temi di un argomento in slide (`duplicateAulaChapter` → `theoryChapter` + `createAulaLessonFromTheory`); le scene dell'argomento 11 si agganciano a frasi del testo delle lezioni (`scene-data-11.ts`): se il testo cambia, la scena sparisce.
- → **Auth & RBAC**: console docente gated owner/instructor; join studente (`/aula-live/[code]`) **pubblico, no auth**.
- → **Student Phase (TEORIA)**: contesto concettuale (lezioni di teoria), ma il live è anonimo → legame volutamente lasco.
- → **Lezioni di teoria (quiz-theory)** (REG-978 piano 006): Aula v2 legge il catalogo (`theoryOverview/Chapter/Topic`) e scrive la copia dell'autoscuola (`quiz-theory-company.ts`) dal tema, solo titolare. Cambiare `QuizTheoryCompanyTopic` o `resolveTopicContent` tocca anche `lib/aula/catalog.ts` e `lib/actions/aula-theory.actions.ts`.
- **Volutamente NON connesso**: Appointments, Payments, Booking Engine, Swaps, Holidays. Aula è un catalogo a sé (niente crediti/refund/swap/slot). Presenze ↔ agenda è estensione futura fuori scope.

### Never-accessed nudge (allievo mai loggato)
- → **Mobile Auth / Push**: `neverAccessed` = nessun `MobileAccessToken` (login mobile) **e** nessun `MobilePushDevice` (push) per lo userId. Se cambia come/quando vengono creati quei record, cambia il significato del flag. Nessun `lastLoginAt` su `User`.
- → **Appointments / Agenda**: il flag viaggia nell'array `students` del bootstrap agenda (`getAutoscuolaAgendaBootstrapAction` → `listDirectoryStudents`); la web page costruisce mappe client (`neverAccessedById`, `phoneById`) come `studentLicenseById`. Solo guide **individuali** (no gruppo).
- → **Students directory**: `getAutoscuolaStudentsWithProgress` annota il flag → `AutoscuoleStudentsPage`.
- → **Cache**: entra nel payload bootstrap in cache Redis (segmento AGENDA, 20s) → il badge sparisce entro ~20s dal primo accesso dell'allievo.
- → **Design system**: icone 3D Fluent (MIT) in `public/images/3d/`; animazione `.megaphone-ring` in `globals.css` rispetta `prefers-reduced-motion`.

### Owner notifications (bell annullamenti allievi)
- → **Appointments / Appointment Cancel**: il trigger vive dentro `cancelAutoscuolaAppointment` — quando l'attore è un **allievo** (non staff), guida **futura non-esame**, crea una `AutoscuolaNotification` via `after()`. Se cambia chi/come annulla (o il rilevamento dell'attore-allievo), aggiorna il trigger.
- → **Fascicolo**: le righe `gestionale_todo` nascono da `buildFascicoloTodo`. Una scrittura nuova sul fascicolo deve chiamare `syncTodoAfterChange(companyId)`; chi cambia le regole di «Da fare» cambia anche notifiche e push del titolare.
- ← **Coda delle operazioni del Portale** (piano 018): righe `portale_operazione` e `portale_fatta` scritte dal worker (`lib/portale/coda/avvisi.ts`), con `meta.href` verso il fascicolo dell'allievo o Impostazioni › Portale. Il bell le rende nel ramo `portale_*` (icona cartellina). Se cambiano tipi o `meta` vanno riallineati entrambi i lati (vedi **Portale dell'Automobilista**)
- → **Penalties**: le righe `late_cancellation` seguono la coda delle tardive. Chi scrive `status`, `cancelledAt` o `lateCancellationAction` di una guida deve passare da `syncLateAfterChange(companyId)`; chi cambia i criteri di `getLateCancellations` li cambia anche in `late-notifications.ts`.
- → **Shell / Layout**: `OwnerNotificationsBell` è montato in `AutoscuoleShell` (cluster destro). Owner-only: l'endpoint risponde 403 ai non-titolari → il bell si auto-nasconde.
- → **Mobile Notifications**: NON confondere con `/api/autoscuole/notifications` (feed recovery mobile, derivato da altre tabelle). Il bell titolare usa `/api/autoscuole/owner-notifications` + tabella `AutoscuolaNotification`.
- → **DB**: nuova tabella `AutoscuolaNotification` (`readAt` per-azienda, snapshot display). Real-time = polling 25s (nessuna infra); rimpiazzabile con servizio gestito senza toccare la UI.

### Password Reset (mobile)
- → **Auth & RBAC**: riusa `MobileAccessToken` + `issueMobileToken`; il confirm revoca TUTTE le sessioni mobile dell'utente (`deleteMany`) e ne emette una nuova.
- → **Login**: condivide `buildMobileAuthPayload` (`lib/mobile-auth-payload.ts`) — se cambia la shape di `AuthPayload`, aggiorna login + confirm + mobile types insieme.
- → **Communications**: invia il codice OTP via `sendDynamicEmail` (Resend) dentro `after()`.
- → **Mobile**: `PasswordResetScreen` consuma le 3 route; auto-login via `SessionContext.applyAuthPayload`.

### Filtri lista Allievi (REG-469)

- → **Agenda**: il controllo "Filtri" è lo STESSO componente (`components/pages/Autoscuole/filters/ToolbarFilters.tsx`), estratto dall'agenda quando è servito anche in Allievi. Chi lo modifica cambia entrambe le pagine: è voluto, il ticket chiedeva lo stesso identico design.
- → **Blocco prenotazioni in bulk (REG-442)**: la selezione multipla parte da `selectableList`, che discende da `studentsByPhase` → `filteredStudents`. Con un filtro attivo "Seleziona tutti" seleziona i filtrati, non tutti gli allievi.
- → **Locations / REG-392**: il filtro Luogo legge `CompanyMember.defaultLocationId`; un luogo archiviato viene tolto dai filtri salvati al mount.
- → **Student phase**: filtri e tab di fase si sommano, non si escludono.

### Login web (`/[locale]/sign-in`)
- → **Auth & RBAC**: `signInWithCredentials` + `auth()`; il redesign 2026-09-17 ha cambiato SOLO la presentazione — sessione, `activeCompanyId` e redirect a `/select-company` invariati.
- → **Sign-up** (REG-487, 2026-09-19): `/sign-up` è entrata in `(signin)` e usa lo stesso `auth-shell.tsx` + `auth-form-ui.tsx` del login. Il route group `(auth)`, il suo layout e `BrandCarousel` (più i keyframes `brand-ring-spin` in `globals.css`) sono stati CANCELLATI. URL invariati. Chi tocca il guscio o i pezzi di form cambia login, sign-up e reset-password insieme.
- → **Middleware**: `/reset-password` è in `publicRoutes` (`lib/constants/index.ts`). Senza quella riga la pagina rimanda al login, cioè esattamente a chi non riesce a entrare.
- → **E2E (`tests/e2e/login-stato-client.spec.ts`)**: il test guida questo form. L'aria-label dell'occhio password non deve contenere "password", altrimenti `getByLabel("Password")` matcha 2 elementi (strict mode violation).
- → **Sito marketing (`reglo-landing`)**: dipendenza bidirezionale. Il sito punta a `https://app.reglo.it/sign-in` (`src/site/routes.ts`, `/accedi` redirige); la pagina rimanda a `reglo.it` e `reglo.it/assistenza` via `marketing-links.ts` (`NEXT_PUBLIC_MARKETING_URL`). Testi recensioni e foto sono DUPLICATI dal sito, non importati: vanno riallineati a mano.
- → **Password Reset (web + mobile)**: "Recupera la password" porta a `/[locale]/reset-password` (REG-485, 2026-09-19). Guscio (`auth-shell.tsx`) e pezzi di form (`auth-form-ui.tsx`) sono CONDIVISI fra login e recupero: toccandone uno si cambiano entrambe le pagine. La logica sta in `lib/auth/password-reset.ts`, condivisa a sua volta con le route mobile — una modifica alla policy vale per tutti e due i canali.
- → **Design System**: usa valori del design marketing (radius 12, input più alti), non i token `PROTO_*`. Eccezione voluta e limitata a questa pagina.

### Login as admin (impersonazione autoscuola)
- → **Auth & Session**: nuovo provider NextAuth `impersonation` in `auth.ts` (consuma un grant firmato HMAC, `lib/impersonation-grant.ts`); i callback `jwt`/`session` portano il claim `impersonation` (solo nel cookie dell'operatore Reglo).
- → **Company Context**: `getActiveCompanyContext` onora `session.impersonation.companyId` con priorità e **non** persiste `activeCompanyId` in impersonazione (minimo impatto sull'owner reale).
- → **Backoffice**: `impersonateCompany` gated `requireGlobalAdmin`; pulsante "Accedi come titolare" in `BackofficeCompaniesPage`.
- **Volutamente NON connesso** a member-listing / conteggi / notifiche: si agisce come **owner reale**, nessun account nuovo → invisibile per costruzione.

## Critical Call Chains

### Appointment Cancel (web — dialogo unico, 2026-07-20)
```
annulAutoscuolaAppointment() → annulFutureAppointment()
    → update(status=cancelled, cancellationKind=manual_cancel, lateCancellationAction?)
    → releaseSlotsForAppointment()
    → adjustStudentLessonCredits(+1)  // se nei tempi / waive su guida a credito
    → notifyOperationalCancellation(reason=owner_delete) → sendAutoscuolaPushToUsers() + email
    → invalidateAutoscuoleCache(AGENDA, PAYMENTS)

hardCleanupAutoscuolaAppointment() → removeAppointmentFromRecord()
    → update(cancellationKind=record_cleanup, status=cancelled se !keepInHours)
    → releaseSlotsForAppointment()  // solo se !keepInHours
    → adjustStudentLessonCredits(+1)  // solo se refundCredit + coperta
```

### Appointment Cancel (mobile / legacy)
```
cancelAppointment() → refundLessonCreditIfEligible() → adjustStudentLessonCredits()
                    → queueOperationalRepositionForAppointment() → findBestAutoscuolaSlot()
                    → sendAutoscuolaPushToUsers()
                    → invalidateAutoscuoleCache(AGENDA, PAYMENTS)
```

### Holiday Bulk Cancel
```
createHoliday(cancelAppointments: true) → for each appointment:
  refundLessonCreditIfEligible() + cancel + push per student + email
→ invalidateAutoscuoleCache(AGENDA, PAYMENTS)
```

### Swap Accept
```
respondToSwapOffer(accept) → adjustStudentLessonCredits(swap_consume) for taker
                           → adjustStudentLessonCredits(swap_refund) for giver
                           → update both appointments
                           → push to both students
                           → invalidateAutoscuoleCache(PAYMENTS)
```

### Account Consorzio
- → **Appointments**: l'accettazione di una `ConsorzioGuideRequest` crea un `AutoscuolaAppointment` normale (`bookingSource: "consortium_request"`); la Fatturazione legge guide ed esami (`type: "esame"`, voce a tariffa esame REG-459) del mese, esclusi i gruppi. Nessun punto di creazione appuntamento è stato modificato (prezzo lazy, vedi `features/consorzio.md`).
- → **Appointments (costo assenza, REG-507)**: la Fatturazione **non** filtra più `status: { not: "cancelled" }` a monte — `isBillableAbsence()` (`lib/consorzio/pricing.ts`) decide riga per riga: **no-show sempre**, `manual_cancel` **oltre il cutoff**; `operational_*`, `record_cleanup` e `permanent_cancel` mai. Prezzo da `absencePrice()` (percentuale della guida o importo fisso). **Chi tocca `status`/`cancellationKind`/`cancelledAt` di un appuntamento cambia anche la fattura del consorzio.** La stessa regola è applicata in `getConsorzioStudentDetail` (bucket "Assenze" del drawer): le due schermate devono restare d'accordo.
- → **Owner notifications**: kind `consortium_guide_request` con `meta Json` + PRIMO click-through della campanella (`?tab=agenda&guideRequestId=…`); all'accetta/rifiuta la notifica DIVENTA `consortium_guide_accepted|rejected` (icona verde/rossa, `resolveConsortiumGuideRequestNotification`). La bell ora rifetcha all'apertura del popover (vale per TUTTE le company). I kind legacy restano inerti.
- → **Agenda (condivisa)**: pref `columnsBy` in `reglo-agenda-view-prefs` + convenzione colonna `veh:<id>` in slotMenu/ghost/drag — attiva SOLO con `isConsortium`; per le autoscuole normali il comportamento è invariato (toggle non renderizzato, colKey = instructorId). Toccando openSlotMenu/moveDraftTo/ghost renderer verificare entrambe le modalità.
- → **Impostazioni (overlay)**: pane consorzio-only `consorzioBilling` ("Fatturazione e pagamenti", placeholder Reglo × Fatture in Cloud) iniettata nel primo gruppo sidebar via `CONSORZIO_BILLING_PANE`.
- → **Vehicles / License engine**: `LICENSE_CATEGORIES` estesa con C1/C1E/D1/D1E/CQC/ADR (bucket `pro`, moto-logic intatta). **Dal 2026-09-22 (REG-507) il self-match stretto non vale più per le categorie con rimorchio**: `licenseCategoryEligible` ammette la **motrice** (B<BE, C1<C1E, C<CE, D1<D1E, D<DE) e i mezzi su cui si svolgono le **qualificazioni** (REG-766: CQC merci→C/C1, CQC persone `CQCP`→D/D1, ADR→C), sempre a senso unico. Un rimorchio non è un veicolo guidabile: il parco mezzi registra motrici. I picker UI passano da `LicenseCategorySelectItems` (mode-aware): toccando la taxonomy verificare ENTRAMBE le liste (`AUTOSCUOLA_` e `CONSORTIUM_LICENSE_CATEGORIES`) e che il mobile non riceva categorie nuove.
- → **Solo Segretaria**: `accountKind` e `secretaryOnly` sono mutuamente esclusivi (enforced nel backoffice).
- → **Company / CompanyService (REG-454)**: ogni consorziata collegata è una **Company vera** con riga AUTOSCUOLE `DISABLED` e `limits.affiliateOf = <consorzioId>`. Chi tocca `CompanyService` o `isServiceActive` deve ricordare due cose: (a) senza riga di servizio `fallbackActive` la considera ATTIVA, quindi la riga si crea sempre; (b) `affiliateOf` è una **copia** di `ConsorzioSchool.linkedCompanyId` — si scrivono insieme in transazione e invalidano la cache SETTINGS di entrambe le company. `requireAffiliateSchool` rilegge sempre `ConsorzioSchool`.
- → **Inviti company**: `attachSiblingAffiliateInvites` è agganciato a TUTTI e tre i percorsi di accept (`acceptCompanyInvite`, `...WithPassword`, `...AndRegister`) ma agisce **solo** su inviti verso company con `affiliateOf`: un invito normale non viene mai toccato. Un titolare con più sedi riceve una mail sola e ottiene N membership all'accettazione.
- → **Inviti al titolare (REG-454)**: chi è "da invitare" si decide **solo** in `affiliateInviteTargets` (`lib/consorzio/affiliate-invite-targets.ts`): lo leggono il pulsante del consorzio, quello del backoffice e l'anteprima del modale. Regola: `not_linked`/`not_invited`/`expired` + email in anagrafica, raggruppati per email — **un gruppo = una mail = un titolare**, non una sede. `sendOwnerInvite` **crea la Company** della consorziata che non ce l'ha (e delle sue sedi sorelle): chi tocca `createAffiliateCompany`, `siblingSchoolsForEmail` o gli stati di `AffiliateAccessStatus` cambia quante Company nascono e quante mail partono. Il 2026-10-02 le due cifre dicevano 37 e 0: dettaglio in `docs/features/consorzio.md`.
- → **Backoffice**: la riga di un consorzio **naviga** a `/backoffice/consorzi/[companyId]` invece di aprire il drawer del servizio (le altre company sono invariate), e ora lo **dichiara** — badge `Consorzio`, sfondo diverso, bottone "Apri scheda ›" — perché prima era indistinguibile dalle altre righe. Il drawer resta raggiungibile da "Gestisci": è l'unico posto dove si accende `accountKind: "consorzio"`. `updateCompanyService` resta il punto unico per accendere/spegnere Reglo, anche da quella pagina.
- → **Backoffice (lista generale)**: le **consorziate sono nascoste per default** dalla lista autoscuole (un consorzio ne porta decine); si vedono col drill-down nel consorzio o accendendo "Mostra anche le consorziate". È un filtro di **sola presentazione** — `getBackofficeCompanies` legge tutte le company, il riconoscimento è client-side con `affiliateConsorzioId(company.services)`. **L'interruttore non è decorativo**: linea vocale, Piano, Documenti, "accedi come titolare" ed elimina esistono solo in questa lista, non nel dettaglio consorzio — chi le sposterà di là potrà toglierlo. I contatori in cima seguono le righe visibili.
- → **Sezione Autoscuole (account consorzio)**: due colonne di stato che rispondono a domande diverse — **Accesso** (il titolare riesce a entrare: `AffiliateAccessStatus`) e **Stato** (Sospesa · Reglo attivo · Reglo non attivo, da `regloActive`). Prima "Stato" mostrava `ConsorzioSchool.status`, `active` per tutte, quindi segnava "Attiva" anche a chi Reglo non ce l'ha. Entrambe vengono da `readAffiliateSchoolRows`: **una sola lettura, due viste** (account consorzio e backoffice) — chi ne cambia il calcolo le cambia tutte e due.
- → **KPI**: `companyKindOf` ha il valore `consorziata`; le consorziate senza Reglo attivo escono dalla classifica e dalle medie ma restano in `companiesTotal`, con contatore proprio `affiliateInactiveCompanies`.
- → **Shell / ServiceGate / Impostazioni (REG-429)**: `isAffiliateWithoutReglo` è il terzo stato. Chi tocca `AutoscuoleShell`, `service-gate` o la sidebar delle Impostazioni deve ricordare che esiste una company a servizio DISABLED che **deve** vedere l'app. Le voci bloccate sono componenti dedicati (`components/pages/Autoscuole/locked/`): il controllo va tenuto in un **wrapper**, mai come return anticipato dentro un componente pieno di hook.
- → **Allievi del consorzio**: gli allievi creati dalla consorziata finiscono nella company del CONSORZIO con `consorzioSchoolId`. Chi cambia `CompanyMember`/`consorzioSchoolId` tocca anche questa strada, ed è la stessa da cui passano le richieste di guida.
- → **Pagina Allievi (REG-429)**: `AutoscuoleStudentsPage` ha un flag `affiliate` che ne cambia la SORGENTE (`listAffiliateStudents`, allievi del consorzio taggati con la scuola) e spegne progressi, pagellino, crediti, quiz, blocchi, azioni di massa e assegnazione istruttore. **Chi tocca quella pagina deve chiedersi se il ramo affiliate regge**: lì `register` è sintetico (nessuna chiamata al registro guide) e le action chiuse non vanno chiamate.
- → **Agenda (`AgendaSource`)**: `AutoscuoleAgendaPage` accetta una sorgente alternativa (`fetchBootstrap`, `readOnly`, `onCardClick`, `menu`, `overlay`, `dismissCard`, `toolbarLocked`). La usano la vista Consorzio della consorziata e le anteprime sfocate delle sezioni bloccate. **Chi tocca la griglia, le card o la toolbar tocca anche quelle**: non sono copie. Gli stati `consortium_*` vivono in `getStatusMeta` accanto agli altri, e `usesStatusTint` decide chi prende la tinta dello stato invece di quella per durata. `toolbarLocked` sostituisce i sette strumenti della toolbar con `LockedToolbarTip` (uno per strumento, ognuno col suo pannello) ed è acceso **solo sulla sorgente demo**: lo scope Consorzio resta usabile — chi aggiunge uno strumento alla toolbar deve decidere se bloccarlo anche lì.
- → **Richieste di guida (REG-429 Fase 7)**: `AffiliateAgendaPage` + `getAffiliateAgenda`/`sendAffiliateGuideRequest`/`cancelAffiliateGuideRequest` scrivono `ConsorzioGuideRequest` e la notifica `consortium_guide_request` **nella company del consorzio**. Chi cambia quel modello, il preavviso (`lib/consorzio/guide-request-lead.ts`) o la campanella tocca due lati: il mittente (consorziata) e il ricevente (`consorzio.actions.ts` accept/reject/propose). Gli slot occupati escono **senza nomi**: chi allarga quel `select` allarga un confine fra tenant.
- → **Viste bloccate = il prototipo è la specifica (REG-429)**: `components/pages/Autoscuole/locked/` riproduce il prototipo standalone **al pixel**, non "nello spirito". Tre conseguenze per chi ci mette mano: (a) il **colore è l'unica deroga**: dove il prototipo disegna navy `#1a1a2e` si usa il nero standard dell'app — superfici (sfondi, bordi, fill, stroke, ring) `#111111` = `--primary`, hover `#2b2b2b` = `--navy-800`, testo `#222222` = `--foreground`, costante `NERO`. Stessi valori del `Button` dell'app, così i CTA bloccati e i pulsanti del dialogo "Richiesta di guida" sono lo stesso nero (decisione di Tiziano, 28/09/2026); (b) i pannelli portano `line-height: normal`, perché l'app eredita 1.5 e senza quella riga le altezze non combaciano; (c) le immagini si **estraggono dal bundle** (`public/images/locked/`), non si ridisegnano. Prima di dichiarare finita una modifica qui va fatto il **confronto affiancato prototipo | nostro** per ogni vista toccata: vedi "Il metodo" in `docs/features/consorzio.md`.
- → **Sito pubblico `reglo-landing` (repo diverso!)**: il riquadro "Guarda il video" del cartello "Gestione autonoma" linka `https://www.reglo.it/istruttori#video-autonoma`. Quell'hash **non è un id**: lo risolve `src/site/deepLink.ts` in `~/Developer/reglo/reglo-landing` (mappa hash → `data-screen-label`, agganciata in `RoutedSite.tsx`, non nei file `generated/`). Sono due repo e due rilasci: toccare il link qui senza l'ancora là lascia l'utente in cima alla pagina — non rotto, ma nemmeno utile.
- → **Impostazioni bloccate (REG-429)**: `LockedSettingsPane` ha dodici cartelli, non uno — "Prenotazioni e allievi" e "Segretaria" hanno **sotto-tab** (5 e 4) con un cartello ciascuna, "Sede e luoghi" è uno stato vuoto e "Istruttori" è una lista navigabile (`LockedInstructors`, dettaglio a quattro schede) che notifica alla shell `onDetailOpenChange` per nascondere il titolo della pane. Nessun cartello qui ha lucchetto o badge; quelli stanno nei popup dell'hamburger e della toolbar agenda. I fondali sfocati vivono in `locked/demo-settings.tsx` e sono **finti e locali**: nessuna action, mai barre grigie.
- → **Toast (`useFeedbackToast`)**: `SERVICE_NOT_ACTIVE`, `NOT_A_CONSORZIO_AFFILIATE` e `NOT_A_CONSORTIUM` non producono più toast (finiscono in `console.debug`) — vale per TUTTA l'app. Chi si aspetta un toast rosso da una guardia di servizio non lo vedrà: il messaggio va dato dalla UI, non dall'errore.
- → **Agenda (picker allievo)**: `listDirectoryStudents` espone `consorzioSchoolId`/`consorzioSchoolName` (null fuori dal consorzio) e l'agenda antepone a ogni selettore allievo un filtro "Autoscuola" (creazione appuntamento, dialog esame, pannello esame). Solo UI di selezione: nessun cambio di logica di prenotazione.
- → **Users Directory**: `createCompanyUser` accetta `consorzioSchoolId` + `accountingCodeIds` (solo STUDENT di company consorzio) e **eredita il codice contabile della scuola** (`ConsorzioSchool.accountingCodeId`) all'allievo appena creato. REG-464: per quegli allievi **email e password sono facoltative** (`phone` obbligatorio al loro posto) → email segnaposto `@no-app.reglo.local` e `password = null`, account che non accede. Fuori dal consorzio email+password restano obbligatorie: nessun cambio per Directory e istruttori.
- → **Codici contabili**: il codice ora nasce dall'anagrafica autoscuola (`syncSchoolAccountingCode`) e si propaga/stacca in blocco su tutti i membri della scuola; la Fatturazione filtra le chip con `ExpandingSearch` (stesso componente della sezione Allievi) al posto del vecchio dialog "+".
- → **Settings/Cache**: `consorzioPricing` vive in `CompanyService.limits` (cache Redis SETTINGS: gli update passano da `invalidateAutoscuoleCache`) e include il criterio di fatturazione per patente (a ore / percorso, `lib/consorzio/pricing.ts`) e `guideRequestMinLeadHours` (preavviso minimo richieste guida, default 8h): regola pura in `lib/consorzio/guide-request-lead.ts`, applicata agli slot scelti dal consorzio (proposta e accettazione con slot spostato).

### Background Job (every 1 min)
```
autoscuole-reminders.ts → communications.ts →
  processAutoComplete/AutoCheckin/PendingReview (appointment transitions)
  processLessonSettlement → payments.ts (credit consume + Stripe charge)
  processPenaltyCharges → payments.ts (late cancel fees)
  processPaymentRetries → payments.ts (3 attempts, 4h/8h backoff)
  processInvoiceFinalization → payments.ts (push to FIC)
  processConfiguredReminders + MorningReminders + AppointmentReminders (push + WhatsApp)
  processCaseDeadlines (pink sheet, medical expiry alerts)
```

### Scheda allievo / storico guide
- → **Appointments**: le righe dello storico (tab Guide/Note di `AutoscuoleStudentsPage`, `FormerStudents`) leggono la durata con `formatLessonDuration` (REG-760); il campo `durationKnown` arriva dalla stessa action dello storico.
- → **Durata guide (REG-757)**: `formatLessonDuration` vive in `lib/autoscuole/lesson-duration.ts` accanto alle scelte rapide (`formatDurationChip`): formato da riga «1 h 30», da chip «1h30».
- → **Mobile**: stesso formato nell'app (`reglo-mobile/src/utils/date.ts`, storico istruttore e «Le tue guide» allievo): se cambia qui, cambia anche lì.
### Pausa tra le guide (REG-484)
- → **Appointments**: nasce a ogni creazione di guida (4 flussi), mai su esami/guide di gruppo
- → **Availability / Booking Engine**: nessuna modifica ai motori — la pausa è un normale blocco istruttore, quindi lista slot, mappa giorni, slot-matcher, waitlist e guard di creazione la vedono già
- → **Instructor Absences**: stesso modello `AutoscuolaInstructorBlock`, `reason` diverso (`lesson_buffer` vs `sick_leave`/`ferie`/`theory_lesson`)
- → **Cache**: il setting vive in `CompanyService.limits`, il salvataggio invalida AGENDA + SETTINGS

### Fascicolo web della segreteria (REG-865/866/868/965)
- → **«Blocca app» (REG-981)**: `isStudentAppBlocked` / `assertStudentAppNotBlocked` (`lib/autoscuole/fascicolo/app-block.ts`) fermano con `APP_BLOCKED` prenotazione, slot e giorni prenotabili, posto liberato, scambio accettato, posto in guida di gruppo (Availability, Swaps, Group Lessons, Waitlist) e i **quiz** (`quiz-service.ts`: avvio e risposte → app e **Sala quiz**, più l'accesso col codice in `loginWithQuizCode`). Ogni nuovo percorso con cui l'allievo prende una guida o usa i quiz va guardato allo stesso modo
- → **App mobile (`reglo-mobile`)**: `GET /api/autoscuole/me/fascicolo` ha `access` (`status` `inside` / `waiting_go` / `revoked`) e `outstanding`; push `fascicolo_revoked` e `fascicolo_approved` con `incomplete`; risposta `APP_BLOCKED`. Contratto in `plans/gestionale/reg-981-contratto-api.md` (la parte mobile la fa la chat «Redesign UI mobile v2»)
- → **Modulo Gestionale (REG-961)**: route con `guardGestionaleRoute`, action con `requireGestionaleAccess`; solo titolare e admin
- → **Controlli allievo (REG-852)**: la vista (`buildStaffFascicolo`) parte da `evaluateDossier`; `ready` = niente da confermare, niente che manca, niente rimandato
- → **Anagrafica (REG-845)**, **Documenti (REG-846/849)**, **Certificato medico (REG-851/962)**, **Foto e firma**: la finestra scrive dalle loro route, le stesse dell'app. In più `POST …/documents/uploads/file` (il file passa dal server: il bucket privato non ha il CORS aperto per il browser) e chi ha caricato (`frontUploadedById`, `photoUploadedById`, …)
- → **Student phase** (`updateStudentPhase`): «Dai il via» e il cambio fase aprono il cancello (`approveDossier`). Dal REG-981 il via passa anche a fascicolo incompleto, e `revokeStudentDossierGo` lo toglie (cancello chiuso, fase intatta); chi ha `dossierGate` null non è toccato (tranne i già iscritti con la scelta `dossier`, REG-872: cancello ricavato); a modulo spento niente cambia
- → **Pratica (REG-847)**: `AutoscuolaCase.enrolledAt` scritta all'approvazione
- → **Primo accesso** (`api/mobile/auth/first-access/complete`): `applyFirstAccessGate` chiude il cancello a chi è creato dalla segreteria, se il fascicolo non è completo e tutto caricato da lei. Non blocca mai l'attivazione
- → **Registrazione dall'app** (`student-register`): a modulo acceso nasce «In attesa» con `dossierGate = pending_review`
- → **Notifications**: push `fascicolo_redo` e `fascicolo_approved`; recupero in `api/autoscuole/notifications` solo con `?supports=` e modulo acceso
- → **App allievo** (`GET /api/autoscuole/me/fascicolo`, piano 012 anche `?supports=requests` → `scope`, `items[].requests`, `extraDocuments[].request`, `outstanding.todo[].target/requestedAt/…`): campi `gate`, `approvedAt`, `items[].redo`, `extraDocuments`. Se cambia la forma va aggiornato `reglo-mobile` (contratto in `fascicolo-web.md`)
- → **Push e recupero** (piano 012): `fascicolo_redo` con `data.requestKind`, nuovo `fascicolo_activated` (rotta `app/api/students/[studentUserId]/fascicolo/activation`); «Da fare» e campanella non vedono più i già iscritti «non disturbarli» senza richieste
- ← **Lista allievi** (`AutoscuoleStudentsPage`): monta scheda, «Da fare» e la finestra del via
- ⚠️ `gate-phase.ts`, `staff-view.ts`, `todo.ts`, `redo.ts` sono puri e li importa anche il browser: niente import del server lì dentro (con `gate.ts` la pagina si rompe con «global is not defined»)

### Controlli sui dati dell'allievo (REG-852, libreria comune)
- → **Pratica (Cases & Deadlines)**: `applyCaseReadiness` scrive `incomplete` ↔ `ready`, `readyAt`, `readinessIssues` (solo modulo «Gestionale» acceso; stati F3 intatti)
- → **Elenco comuni (REG-879)**: luogo di nascita alla data e residenza di oggi; stati e comuni cessati = avviso
- → **Foto e firma Portale**: `checkPortalImage` (`lib/portal-image-specs.ts`)
- ← **Motorizzazione (003 #13)**: riusa `evaluateDossier` e aggiunge solo i controlli d'invio
- ← **Fascicolo F1 (T-1.3/1.4/1.9, T-1.23, T-1.37)**: costruisce lo `StudentDossier` e mostra `issues` (`field` = link «Correggi»)
- ← **App allievo, «Il tuo fascicolo» (REG-862/877)**: `GET /api/autoscuole/me/fascicolo` → `buildAppDossier`; quando REG-845 e seguenti aggiungono anagrafica, documenti, genitore e contratto, vanno letti anche in questa route
- ← **Lettura documenti (REG-850)**: riusa `parseTaxCode`, `compareTaxCode`, `checkBirthPlace` e `CHECK_MESSAGES` (codici `mrz_*`, `tax_code_not_read`, `tax_code_differs_from_known`, `document_kind_mismatch`)

### Certificato medico (REG-851)
- → **Pratica (REG-847)**: scrive `AutoscuolaCase.medical*` della pratica aperta; REG-962 scrive `medicalHistoryVerifiedAt/ById` (solo la segreteria, contenuto mai salvato)
- → **Controlli (REG-852)**: voce `medical_certificate` (`MEDICAL_VISIT_VALIDITY_MONTHS`, `addMonths`)
- → **Documenti (REG-846/849)**: la foto della ricevuta è il documento `medical_receipt`
- ← **App (REG-857)**, **scheda Fascicolo web (REG-865)**, **solleciti scadenze (REG-870)** (`medicalExpiresAt`)
- ← **Motorizzazione (F3)**: `ricercaCertificatoMedicoAgenzia` per cercare il protocollo; prima fase via WS (REG-964)

### Genitore, contratto, firme, consensi (REG-848)
- → **Documenti (REG-846)**: `AutoscuolaDocument.guardianId` per il documento del genitore
- → **Pratica (REG-847)**: `AutoscuolaSignature.caseId` per la firma della domanda TT 2112
- → **Controlli (REG-852)**: `guardian.status` nel `StudentDossier`
- ← **Firma con codice (REG-859)**, **pagina del genitore (REG-861)**, **editor del contratto (REG-864)**, **app (REG-858/860)**
- REG-860: route `…/guardian` e `…/guardian/link` preparano il **link stabile** (HMAC con `GUARDIAN_LINK_SECRET`/`NEXTAUTH_SECRET`) e il testo; lo condivide l'allievo dall'app (niente SMS). `middleware.ts` rende pubblica `/genitore/`. REG-861 (pagina) controlla link, modulo Gestionale ed età a ogni chiamata; usa i controlli del codice fiscale e dell'età di **Controlli allievo (REG-852)** e scrive firme e consenso; → **Controlli allievo**: `guardian_signature_review` (🟡) e «In verifica» nel fascicolo dell'app
- REG-858: route `…/contract` (stato e firma dell'allievo, casella di conferma) con `contract-templates.ts` in comune con la pagina del genitore; → **Controlli allievo**: «Contratto e privacy» conta solo le firme `signerType student`, `waiting` senza contratto pubblicato
- ↔ **Consenso WhatsApp (REG-500)**: `User.whatsappConsentAt` resta; l'allineamento coi consensi nuovi vale solo a modulo acceso

### Documenti del fascicolo (REG-846)
- → **Controlli (REG-852)**: `toDossierDocument` per identità e permesso; `needsResidencePermit`, `isMinorOn`
- ← **Caricamento documenti (REG-849)**, **lettura sul telefono (REG-850)** (`readData`), **genitore (REG-848)** (`holder = guardian`)
- → **R2** (`lib/storage/document-files.ts`): URL firmati, mai `R2_PUBLIC_BASE_URL`; bucket privato con `R2_DOCUMENTS_BUCKET`
- ← **App fascicolo (REG-853/854/857)** e **scheda Fascicolo web (REG-865)**: usano `/api/students/{me|id}/documents/**`
- ← **Fascicolo web (REG-965)**: caricamento dal browser (`…/documents/uploads/file`) e autore delle immagini (`frontUploadedById`, `backUploadedById`), letto dalla regola del «Primo accesso»
- ← **Impostazioni «Iscrizione e documenti» (REG-863)**: scrivono `limits.gestionaleDocuments`
- ← **Solleciti scadenze (REG-870)**: indice `companyId, expiresAt`

### Anagrafica del fascicolo (REG-845)
- → **Elenco comuni (REG-879)**: comune di nascita alla data, residenza solo comuni di oggi, province ricavate
- → **Controlli (REG-852)**: `parseTaxCode`, `evaluateDossier` per le voci anagrafiche
- → **Modulo Gestionale (REG-961)**: `guardGestionaleRoute`, 403 a modulo spento
- ← **App fascicolo** (REG-853/855) e **scheda Fascicolo web** (REG-865): leggono e scrivono qui
- ← **Lettura documenti (REG-850)**: i campi letti (`DocumentReading.fields`) hanno gli stessi nomi
- ← **Motorizzazione (003 #15)**: legge questi campi per la domanda
- `User.name` e `User.address` non cambiano: chi non ha il modulo non vede niente di nuovo

### Lettura dei documenti senza AI (REG-850)
- → **Controlli sui dati dell'allievo (REG-852)**: confronto codice fiscale ↔ MRZ/patente, luogo di nascita, scadenza
- → **Elenco comuni (REG-879)**: comune o stato di nascita dal codice catastale del codice fiscale, alla data di nascita
- → **Modulo Gestionale (REG-961)**: `guardGestionaleRoute()` (anche `/api/geo/*` la usa ora), 403 a modulo spento
- ← **App allievo (REG-853 tessera, REG-854 documento)**: scanner del telefono + OCR sul dispositivo, poi `POST /api/documents/read`; conferma dell'allievo (anteprime m04–m07)
- ← **Pagina del genitore (REG-861)**: non usa l'API con sessione; scrive il documento del genitore (`kind identity`, `holder guardian`) dalle sue route `app/api/genitore/[token]/**`, con `documentStatus` e la stessa cartella R2 (`documentKeyPrefix`)

- **Impostazioni v2 Istruttori/Veicoli (20/12/2026)** → GET `/api/autoscuole/instructors/overview` (email + malattie/ferie) usata solo dalla lista istruttori; `refreshInstructorsOverview` dopo ogni assenza aggiunta/tolta. Editor settimana e giorni speciali (`instructors-v2/`) scrivono con le stesse action della disponibilità (`setAutoscuolaInstructorWeeklyAvailability`, override giornalieri/ricorrenti): l'app istruttore legge gli stessi dati.

## Lezioni di teoria v2 (29/12/2026)
- → **Lezione teorica / Agenda v3**: lo stato della lezione in Aula vive sul blocco (`aulaStartedAt`, `aulaEndedAt`, `aulaTopics`, `chapterSecs`, `topicSource`, `origin`); modificare o eliminare il blocco riallinea o chiude la sessione Redis (`syncLessonFromAgenda`, `endLessonForDeletedBlock`). Il bootstrap dell'agenda porta `goingCount` (blocco «Teoria · N»).
- → **Presenze teoria**: check-in col QR = `present` / `aula_checkin`; il pannello salva per differenza (`PUT { add, remove }`): chi torna alla sostituzione completa cancella i check-in arrivati mentre l'appello era aperto.
- → **Reglo Aula / quiz in classe**: `AulaLiveState.blockId` e `QuizSession.blockId`; «Termina» chiude il quiz aperto e ne salva i risultati; i codici di quiz e di lezione stanno in un solo spazio (`claimJoinCode`).
- → **App mobile**: `me/theory-live`, `checkin`, `leave`, `activity`, `going`, `upcoming` (`going`, `recommended`, `live`) e lezioni seguite (`topics`, `presence`). Cambiare la forma di `aulaTopics` (`lib/aula/lesson-covered.ts`) cambia il foglio M11-M.
- → **Invii**: `pushSendsDisabled()` (solo `DISABLE_EXTERNAL_SENDS=1`) per push e Live Activity, `externalSendsDisabled()` per tutto il resto (su staging chiuso). Vedi `features/lezioni-teoria-v2.md`.

