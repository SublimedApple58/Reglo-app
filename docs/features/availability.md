# Availability

## What it does
Instructor and vehicle availability management: weekly schedules, daily overrides, recurring overrides, publication mode.

## Key files
- `lib/actions/autoscuole-availability.actions.ts` — all availability mutations
- `lib/autoscuole/weekly-schedule.ts` — helper PURI sulla settimana tipo (proiezione per-giorno, raggruppamento, payload di salvataggio); usati dalla web UI, unit test `tests/unit/autoscuole/weekly-schedule.test.ts`
- `lib/autoscuole/slot-matcher.ts` — reads availability to find bookable slots
- `lib/autoscuole/slot-packing.ts` — pure helpers for anchor-aware slot packing
- `components/pages/Autoscuole/AutoscuoleResourcesPage.tsx` — web instructor/vehicle management (178KB)

## Key functions
- Weekly: `setWeeklyAvailability()`, `deleteWeeklyAvailability()`
- Daily: `setDailyAvailabilityOverride()`, `deleteDailyAvailabilityOverride()`, `getDailyAvailabilityOverrides()`
- Recurring: `setRecurringAvailabilityOverride()` — same override repeated weekly. **Default horizon = 52 weeks** (fix 2026-06-12: the old default, company `availabilityWeeks` ≈ 4, created a rolling gap — the booking horizon advances daily while coverage stayed frozen at save-time+4w, so dates beyond silently fell back to the stale weekly base; the UI says "applica a tutti i [giorno] futuri"). Optional `fromDate` ("YYYY-MM-DD", 2026-06-12): anchors the first occurrence ON/AFTER that date (clamped to today, never the past) — the web dialog passes the selected calendar day so picking Sat 20 does NOT also write Sat 13; mobile callers omit it (weekday-only pickers) and keep anchoring from today. Upserts batched in one `$transaction`, single OR-of-ranges `updateMany` for the approved-flag reset, and now invalidates the AGENDA cache (was missing).
- Publication: `publishInstructorWeek()`, `unpublishInstructorWeek()`, `getInstructorPublishedWeeks()`
- Filter: `getPublicationModeFilter()` — returns closure `(instructorId, date) => boolean` for booking engine gating
- Resolver: `buildAvailabilityResolver()` — checks slots against weekly + daily overrides
- Slot generation: `createAvailabilitySlots()`, `getAllAvailableSlots()`
- Vehicle: `setAutoscuolaVehicleWeeklyAvailability()`
- **Web publication-mode editor (2026-07-07)**: la Disponibilità istruttore vive nel tab "Disponibilità" dell'hub Gestisci (`tabs/InstructorsTab.tsx`, redesign 2026-07-12; prima era un dialog in `AutoscuoleResourcesPage`) ed è mode-aware (`availabilityMode` dai settings istruttore). In modalità publication mostra `InstructorPublicationEditor` (rail 8 settimane, Pubblica/Ritira via `publishInstructorWeek`/`unpublishInstructorWeek`, righe giorno → `setDailyAvailabilityOverride`, **REG-799 26/11 (decisione Tiziano): ogni settimana a sé** — una settimana contiene SOLO i giorni salvati in quella settimana, gli altri sono a riposo; niente eredità né anteprima dall'ultima settimana pubblicata o dalla settimana tipo, su web, app e backend. `publishInstructorWeek` scrive i giorni mancanti come override vuoto (`ranges: []`): senza override `buildAvailabilityResolver` ripiegherebbe sulla predefinita. Settimane già pubblicate invariate (avevano già i 7 override)) al posto dei tab Predefinito/Calendario; badge modalità + "Cambia modalità" nell'header (merge settings via `updateAutoscuolaInstructor` — ATTENZIONE: quel campo settings SOSTITUISCE il JSON). Fix incluso: `publishInstructorWeek` materializzava i giorni da `defaultAvail.ranges` piatte → con base per-giorno (`rangesByDay`) pubblicava tutti i giorni come riposo; ora usa `rangesForDay` (valeva anche per il publish mobile; superato da REG-799: il publish non legge più la predefinita). `getAutoscuolaInstructorWeeklyAvailabilities` espone anche `rangesByDay`.
- **Fix 2026-07-07 (fasce che "si cancellavano a caso")**: `setAutoscuolaInstructorWeeklyAvailability` + variante vehicle ora RITORNANO anche `ranges` nel data. Prima la risposta era senza fasce, la web `AutoscuoleResourcesPage` la salvava nella mappa locale → riaprendo il dialog Disponibilità subito dopo un salvataggio si vedeva UNA sola fascia piatta, e risalvando da lì il DB veniva sovrascritto perdendo le altre fasce (riprodotto con 3 fasce su Reglo srl dev).

## DB models
- `AutoscuolaWeeklyAvailability` — recurring base schedule (daysOfWeek, startMinutes, endMinutes, JSON `ranges`, JSON `rangesByDay`)
- `AutoscuolaDailyAvailabilityOverride` — date exceptions with JSON ranges

### Per-weekday base schedule (`rangesByDay`)
The base schedule supports **different ranges per weekday**. `AutoscuolaWeeklyAvailability.rangesByDay` is a nullable JSON map `{ "0": [{startMinutes,endMinutes}], "1": [...], ... }` (0=Sun..6=Sat). When present it is **authoritative**; the flat `daysOfWeek/ranges/startMinutes…` are kept populated with a **representative day** (first active) for legacy/back-compat readers. When absent, the record uses the legacy shared model.

Read accessor: `rangesForDay(record, dayOfWeek)` returns the ranges effective on a weekday for either model. `narrowToDay(record, dayOfWeek)` projects a record to a single date shaped like the legacy resolved record, so **every existing consumer** (`isOwnerAvailable`/`isAvailabilityCovering` copies in slot-matcher, repositioning, swap) keeps working unchanged — both `buildAvailabilityResolver().resolve()` and `resolveEffectiveAvailability()` narrow before returning.

Write: `createAvailabilitySlots()` (mobile) **e** `setAutoscuolaInstructorWeeklyAvailability()` (web, dal 2026-09-14) accettano un `scheduleByDay` opzionale; quando c'è persistono `rangesByDay` e derivano i campi piatti dal primo giorno attivo. Un salvataggio a orari condivisi (senza `scheduleByDay`) **azzera** `rangesByDay` (torna al modello legacy). Read: `getDefaultAvailability()` always returns `scheduleByDay` (legacy records are projected by applying the shared ranges to each active day). Daily overrides are unchanged and still win over the base.

**Impostazioni v2 (20/12/2026)**: lo switch «Orari diversi per giorno» e il «Calendario» qui sotto sono stati sostituiti da `instructors-v2/WeekEditor.tsx` (un giorno per riga; per-giorno solo se i giorni differiscono o lo erano già) e `instructors-v2/SpecialDays.tsx` (giorni speciali). Vedi `settings-overlay.md`.

**Allineamento web ↔ app (2026-09-14).** Prima la web app applicava UNA fascia a tutti i giorni attivi: l'app istruttore scriveva `rangesByDay`, la web non lo leggeva né lo cancellava, quindi un salvataggio dal web veniva *silenziosamente ignorato* (il per-giorno restava autoritativo). Ora il tab Disponibilità → Predefinito (`tabs/InstructorsTab.tsx`) ha lo switch **«Orari diversi per giorno»**:
- spento → giorni attivi a chip + fasce condivise (UI invariata), salva senza `scheduleByDay` → `rangesByDay = NULL`;
- acceso → lista dei 7 giorni con toggle e fasce indipendenti (stesso modello della `DefaultAvailabilityEditor` mobile), salva `scheduleByDay` → `rangesByDay`.
Lo switch nasce già acceso se la settimana tipo ha `rangesByDay`, quindi quello che l'istruttore imposta da app si vede e si modifica dal web. Collassare a orari condivisi è **lossy**: vincono le fasce del primo giorno attivo (lo dice un toast). Auto-save a ogni modifica, come prima. Il riepilogo in lista raggruppa i giorni con le stesse fasce (`groupDaysByRanges`), e il tab Calendario legge il default **del giorno** (`rangesForWeekday`), non più le fasce piatte. Nessuna migrazione: la colonna `rangesByDay` esisteva già.
**Lettori allineati alle fasce per giorno (REG-802, 27/11/2026).** Gli helper puri ora stanno in `lib/autoscuole/availability-record.ts` (`parseRanges`, `parseRangesByDay`, `rangesForDay`, `narrowToDay`, `defaultToAvailabilityRecord`, `isRecordCoveringMinutes`, `overlapsWindowOnDay`, `allRangesOf`), importati da `autoscuole-availability.actions.ts`, `slot-matcher.ts` e `autoscuole-swap.actions.ts` (prima erano privati nel file `"use server"` e copiati altrove). Con `rangesByDay` il campo piatto `ranges` del record risolto è **vuoto apposta**: chi legge le fasce di un giorno deve passare da `rangesForDay`. Cinque lettori delle disponibilità **allievo** non lo facevano; erano innocui solo perché l'app allievo scriveva ancora il modello condiviso:
- `createBookingRequest` (percorso del motore, senza `selectedStartsAt`): leggeva `ranges` → con le fasce per giorno zero orari candidati;
- `getAllAvailableSlots` / `getDateAvailabilityMap` («Riempi le fasce più vuote»): la sovrapposizione con la fascia prioritaria ora si decide **per giorno** (`overlapsWindowOnDay`); se quel giorno l'allievo non ha fasce si guarda la settimana, che è esattamente il comportamento di prima per le righe legacy;
- `findBestAutoscuolaSlot` (proposte all'istruttore): usava solo `startMinutes/endMinutes`, cioè la **prima fascia**; ora candida tutte le fasce del giorno (`candidateStartsForRanges`). Cambio voluto anche per le righe legacy mattina+pomeriggio: prima il pomeriggio non veniva mai proposto;
- scambi `available_only`: la copia locale di `isAvailabilityCovering` non leggeva `rangesByDay` né ricadeva sui campi piatti; ora usa `isRecordCoveringMinutes`.
Restano invariati (già corretti): lista d'attesa (`respondWaitlistOffer`, `getWaitlistOffers`, `broadcastWaitlistOffer`) e il job dei posti liberi in `communications.ts` (guarda solo il giorno, e i writer tengono `daysOfWeek` = giorni attivi). Test: `tests/unit/autoscuole/availability-record.test.ts` (helper) e `tests/unit/autoscuole/slot-matcher-student-ranges.test.ts` (proposte all'istruttore con prisma finto: fasce per giorno e pomeriggio delle righe legacy; falliscono col codice di prima).

- `AutoscuolaAvailabilitySlot` — published bookable slots (open/booked)
- `AutoscuolaInstructorPublishedWeek` — unique on companyId + instructorId + weekStart

## Publication mode
Setting `availabilityMode: "publication"` on instructor JSON settings. Students can only book in published weeks. Owner/admin ignore this gate. Gating applied in `getAllAvailableSlots()`, `createBookingRequest()`, `findBestAutoscuolaSlot()`.

Il titolare la legge e la cambia per un altro istruttore dall'app con
`GET|PATCH /api/autoscuole/instructors/[id]/availability-mode` (REG-794 B1), che
tocca solo la chiave `availabilityMode` del JSON grezzo e invalida l'AGENDA. Non
usare `PATCH instructors/[id]` per questo: sostituisce tutto `settings`.
`instructor-settings` resta per la propria modalità.

## Anchor-aware slot packing
Implemented in `lib/autoscuole/slot-packing.ts` (pure helpers `computeFreeIntervalsInRange` + `computeAnchorAwareEntryPoints`).

Both `getAllAvailableSlots()` and `getDateAvailabilityMap()` build candidate entry-points by subtracting each instructor's busy intervals from their availability ranges, then asking the helper to emit:
1. The **leading anchor** (start of the free interval), so the lesson packs flush against the previous lesson / window start.
2. The **trailing anchor** (`end - duration`), so the lesson packs flush against the next lesson / window end.
3. **Intermediate grid ticks** (`:00/:30` — or `:00` cascading from `range.startMinutes % 60` when `roundedHoursOnly` is true), but only when the residue on each side is either zero or ≥ `min(bookingSlotDurations)`.

The orphan filter eliminates the classic 15-min orphans that appear when durations are mixed (e.g. a 45-min lesson at 10:00 ends at 10:45; without anchors, the next student would be offered 11:00, leaving 10:45–11:00 unreachable). With anchoring, 10:45 is itself a valid entry-point and 11:00 is suppressed.

`roundedHoursOnly` does not suppress the anchors — that would re-introduce the orphans it is meant to fix. The flag only constrains intermediate ticks.

End-of-day residues smaller than `min(bookingSlotDurations)` are tolerated and not surfaced to the student: the instructor can still use them manually.

**Guide da 50 minuti (20/12/2026).** Le durate prenotabili sono una sola costante, `BOOKABLE_LESSON_DURATIONS` in `lib/autoscuole/lesson-duration.ts` (30, 45, 50, 60, 90, 120), usata da impostazioni, gestione autonoma, validazione delle richieste (`isBookableLessonDuration`) e scelte rapide; `BOOKING_SLOT_DURATION_OPTIONS` di `lesson-policy.ts` la riesporta. Le partenze restano sulla griglia dei 15 minuti, quindi nell'incastro una durata pesa quanto il suo arrotondamento al quarto d'ora successivo (la 50 «occupa» 60: 09:00–09:50 e poi 10:00), e un bordo di fascia fuori griglia (09:50) si conta dal quarto d'ora dopo invece di bloccare la fascia. Le durate già multiple di 15 non cambiano comportamento.

Unit tests: `tests/unit/autoscuole/slot-packing.test.ts`.

## Group-lesson containers as busy intervals (fix 2026-06-12)
Scheduled `AutoscuolaGroupLesson` containers block their instructor AND vehicle in
all booking-engine busy-interval builders, **regardless of seat count**. Participant
rows already block via normal appointments, but an EMPTY group lesson (0 seats,
open invites) has no appointment rows and was invisible — students could book a
single guide on top of it (Robatto incident). Shared helper:
`lib/autoscuole/group-lesson-busy.ts` (`fetchGroupLessonBusyRows` +
`addGroupLessonBusyIntervals`), merged in: `getAllAvailableSlots`,
`getDateAvailabilityMap`, `createBookingRequest`, `slot-matcher.findBestAutoscuolaSlot`.
NOT applied to staff manual flows (they may deliberately overbook with their own warnings).

`AutoscuolaInstructorBlock` rows are likewise merged into the busy intervals of all
four sites. `createBookingRequest` was MISSING them until 2026-06-12 (the slot list
excluded blocked times but the final booking-time placement did not, so a student
booking could land inside a "blocca slot" — Robatto incident #2): now it fetches
blocks in the same Promise.all wave and pushes them into `appointmentMaps.intervals`
keyed by `instructorId`.

## Chi può scrivere la disponibilità (REG-717)

Prima c'era solo `requireServiceAccess` (servizio attivo): qualsiasi membro, anche
un allievo via API, poteva scrivere fasce e override di chiunque nella sua
autoscuola. Ora ogni scrittura passa da `assertCanWriteAvailability`
(`lib/autoscuole/availability-access.ts`, regola pura `canWriteAvailability`):

- titolare, istruttore titolare, admin: tutto;
- istruttore: le proprie fasce e i veicoli (l'app li gestisce da «Gestione»);
- allievo: solo le proprie preferenze (`ownerType: "student"`, id = suo utente);
- nessun altro. Errore: «Non puoi modificare questa disponibilità.»

Dal REG-794 (B2) il ruolo non basta: anche il proprietario (istruttore, veicolo o
allievo) dev'essere dell'autoscuola di chi scrive, altrimenti stesso errore.
Prima il titolare passava con l'id di un istruttore di un'altra autoscuola.
Test: `tests/unit/autoscuole/availability-write-scope.test.ts`.

**Cache dell'agenda**: ogni scrittura invalida il segmento AGENDA. Dal REG-794
lo fanno anche `createAvailabilitySlots`/`deleteAvailabilitySlots` (POST e
DELETE `availability/slots`, il salvataggio della settimana tipo dall'app), come
già `setAutoscuolaInstructorWeeklyAvailability` e le eccezioni. Test:
`tests/unit/autoscuole/availability-slots-cache.test.ts`.

Azioni coperte: `createAvailabilitySlots`, `deleteAvailabilitySlots`,
`setWeeklyAvailabilityOverride`, `deleteWeeklyAvailabilityOverride`,
`setRecurringAvailabilityOverride`, `setDailyAvailabilityOverride`,
`deleteDailyAvailabilityOverride`, `set/deleteAutoscuolaInstructorWeeklyAvailability`,
`set/deleteAutoscuolaVehicleWeeklyAvailability`; `approveAvailabilityOverride` è
dello staff (`canApproveAvailabilityOverride`). **Una nuova scrittura della
disponibilità deve chiamare `assertCanWriteAvailability`.** E2E:
`tests/e2e/reg717-cambio-luogo.auth.spec.ts`.

> Nota (04/11, non corretto): la tab Disponibilità web legge
> `getAutoscuolaInstructorWeeklyAvailabilities`, che non passa
> `startMinutes2`/`endMinutes2`: per i record vecchi senza `ranges` l'editor mostra
> solo la prima fascia e salvando cancellerebbe la seconda. In prod 0 righe così su
> 444 (solo seed dev: Giulia, Luca, Chiara). L'app legge `getDefaultAvailability`,
> che le ricostruisce.

## Chi può leggere la disponibilità (REG-802)

`getAvailabilitySlots` (GET `availability/slots`) e `getDefaultAvailability` (GET `availability/default`) passano da `canReadAvailability` (`availability-access.ts`, pura): titolare, admin e istruttori leggono tutto nella propria autoscuola (gli istruttori devono vedere le disponibilità degli allievi); l'**allievo** solo le proprie (`ownerType: "student"`, id = suo utente). Prima un allievo poteva leggere le preferenze orarie di qualunque altro allievo, o tutte omettendo `ownerType`. Errore: «Non puoi vedere questa disponibilità.» L'app allievo legge solo le sue (Impostazioni › Disponibilità), quindi nessun client esistente cambia. Test: `tests/unit/autoscuole/availability-access.test.ts` (regola pura) e `tests/unit/autoscuole/availability-read-scope.test.ts` (azioni).

## Connected features
- **Booking Engine** — slot-matcher reads all availability data; publication filter gates booking
- **Group Lessons** — containers (even empty) are busy intervals for instructor+vehicle (see above)
- **Repositioning** — reposition uses slot-matcher
- **Notifications** — `availability_published` push to assigned students
- **Cache** — invalidates AGENDA segment
- **Instructor Clusters** — `parseInstructorSettings()` provides availabilityMode
