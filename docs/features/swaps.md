# Swaps

## What it does
Peer-to-peer appointment swaps between students. Instructor can also swap two students' appointments.

## Key files
- `lib/actions/autoscuole-swap.actions.ts` — swap mutations

## Key functions
- `createSwapOffer()` — student proposes swap, broadcasts to peers
- `getSwapOffers()` — offers from OTHER students visible to a viewer (excludes own)
- `getMySwapOffers()` — the viewer's OWN active (broadcasted, not expired, upcoming) offers; same shape as `getSwapOffers` so the mobile reuses the type
- `respondSwapOffer()` — peer accepts/declines
- `cancelSwapOffer()` — requesting student withdraws their own broadcasted offer (status → `cancelled`, no credit movement, invalidates AGENDA)
- `getMyAcceptedSwaps()` — accepted offers the viewer created
- `instructorSwapAppointments()` — instructor moves lesson between students

## API routes (mobile)
- `GET /api/autoscuole/swap/offers` — peers' offers
- `GET /api/autoscuole/swap/my-offers` — viewer's own active offers
- `POST /api/autoscuole/swap/create`
- `POST /api/autoscuole/swap/offers/[offerId]/respond`
- `POST /api/autoscuole/swap/offers/[offerId]/cancel` — revoke own offer
- `GET /api/autoscuole/swap/my-accepted`

## DB models
- `AutoscuolaSwapOffer` — status (broadcasted, accepted, declined, cancelled)
- `AutoscuolaSwapResponse` — individual responses

## Credit handling
On accept: `adjustStudentLessonCredits(swap_consume)` for taker, `adjustStudentLessonCredits(swap_refund)` for giver.

## Non-swappable appointments (fix 2026-06-12)
**Group-lesson seats and exams are NOT swappable.** Guarded in `createSwapOffer`
(blocks offering), `respondSwapOffer` (defense-in-depth for stale offers),
`instructorSwapAppointments` (both A and B), and `getSwapOffers` (where-clause
filter `groupLessonId: null` + `type notIn [group_lesson, esame]`). Reason: a
swap reassigns `studentId` directly and would bypass the group-lesson rules
(opt-in, license, seat count, invite flow) — real incident at Autoscuola Robatto
(2026-06-11): a non-opted-in student entered a group lesson by accepting a swap
offer created by a participant on his seat. Freeing a group seat must go through
"Ritira iscrizione" (`withdrawFromGroupLesson`), which re-broadcasts the invite
to eligible students only. Mobile mirrors the rule: `AllievoHomeScreen.openLessonDetail`
sets `canSwap: false` for `groupLessonId`/`group_lesson`/`esame`.

## Blocco prenotazioni (fix 2026-07-22)
Accettare uno scambio **riassegna la guida all'allievo** (`+1` prenotazione,
`bookingSource: swap`): è a tutti gli effetti una prenotazione, quindi rispetta il
toggle `CompanyMember.bookingBlocked` (impostato dal titolare in "Blocca
prenotazioni" nel dettaglio allievo). Prima non era controllato → un allievo
bloccato poteva comunque prendere slot via scambio.
- `respondSwapOffer()` (ramo `accept`): early-return se `acceptingMember.bookingBlocked === true`. **Unico** choke point per web e mobile (API `.../respond`).
- `getSwapOffers()`: ritorna `[]` agli allievi bloccati (niente offerte accettabili).
- **Creare** un'offerta resta consentito anche da bloccato: cede uno slot, non lo acquisisce (handoff mono-direzionale, il requester riceve solo il refund credito).

Regola generale: ogni nuovo percorso che fa *acquisire uno slot* a un allievo deve controllare `bookingBlocked` (come il limite settimanale). Vedi anche la nota sul gate sotto.

## Booking gate note
`respondSwapOffer()` reassigns the appointment to the accepting student **without**
checking the `bookingMinStartDate` gate ("Prenotazioni aperte dal"). A student can
therefore acquire an appointment dated before the gate by accepting a swap, even
when app self-booking is closed (the gate is only enforced in `createBookingRequest`).
Add the check here if full gate coverage is required. See [booking-engine.md](booking-engine.md).

## Connected features
- **Payments** — credit adjust for both students
- **Instructor Clusters** — `isStudentInManualFullCluster()` determines eligibility
- **Notifications** — push to both students (swap_offer, swap_accepted)
- **Cache** — invalidates PAYMENTS
- **Mobile** — `SwapOffersScreen` (peers + "Le tue richieste" sections), home swap marker + revoke via `lesson-detail`, `NotificationOverlay`

## Chi è l'allievo (REG-822, 1/12/2026)

Le action `getSwapOffers`, `respondSwapOffer`, `getMySwapOffers`, `getMyAcceptedSwaps` e `cancelSwapOffer` prendono l'allievo da `membership.userId`. Lo `studentId` che arriva dal client resta nello schema (le app già installate lo mandano) ma non viene letto; chi non è allievo riceve 403. Prima un allievo poteva rispondere o annullare a nome di un altro. Vedi [api-permissions.md](api-permissions.md).

## REG-837 — a chi arriva la proposta (4/12/2026)
La proposta di scambio va a **tutti** gli allievi idonei (patente e mezzo, luogo, gruppo, policy del canale), senza guardare le disponibilità che hanno indicato. Si toglie soltanto, sempre, chi ha già una guida in quell'orario. L'impostazione «Modalità notifica» (`swapNotifyMode`) è stata tolta dal web e non si legge più; il valore resta nei dati.

## Passaguida: chi riceve la guida ceduta e testi (15/12/2026)
- **Una regola sola per chi vede la guida**: `listSwapOffersVisibleTo` in `lib/autoscuole/swap-visibility.ts` (non è una server action: lo `studentId` lo dà chi chiama, dalla sessione). La usano `getSwapOffers` («Prendi») e il recupero della casella `GET /api/autoscuole/notifications` (riga `swap`). Prima il recupero dava a ogni allievo **tutte** le offerte aperte: su staging un allievo A1 manuale vedeva «X lascia una guida» per un'auto B automatica che poi in «Prendi» non c'era.
- **Push `swap_offer`** (`createSwapOffer`): oltre ai filtri di prima (patente e veicolo, luogo, sovrapposizioni, cluster `manual_full`, canale `swap`/blocco) ora esclude anche chi sta in un gruppo autonomo diverso da quello di chi cede (in «Prendi» non lo vedrebbe e `respondSwapOffer` lo rifiuterebbe). La push va quindi a un sottoinsieme di chi vede la guida.
- **Testi** in `lib/autoscuole/swap-texts.ts`: si **cede** e si **prende**, mai «scambio»/«sostituto». Date «mer 16 dic · 16:00» (come le righe dell'app). Push: «X lascia una guida» / «mer 16 dic · 16:00. Apri Passaguida per prenderla.»; «X ha preso la tua guida» / «… Ora la guida è sua.»; istruttore «X ha preso la guida di Y». Errori in `SWAP_ERRORS`; motivi delle guide non cedibili in `SWAP_BLOCK_MESSAGES` («non si possono cedere»), quelli dello scambio fatto dallo staff in `INSTRUCTOR_SWAP_BLOCK_MESSAGES`.
- **`swap_accepted` e `getMyAcceptedSwaps`**: `appointmentDate` ora è «mer 16 dic» (prima «16/12/2026»), `appointmentTime` «16:00», più `startsAt` ISO nuovo (additivo). Le app installate scrivono ancora `appointmentDate alle appointmentTime` («mer 16 dic alle 16:00»); il formato «mer 16 dic · 16:00» in casella arriva quando il mobile usa `startsAt` con `formatDay · formatTime`.
