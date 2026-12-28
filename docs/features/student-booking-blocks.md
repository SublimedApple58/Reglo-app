# Blocchi alla prenotazione dell'allievo (REG-1007, 28/12/2026)

Regola di Tiziano: ogni blocco si vede quando l'allievo tocca «Prenota una guida», con un unico schema; mai un
rifiuto dopo aver scelto giorno e ora. Il backend propone solo ciò che la conferma accetterebbe e, se qualcosa cambia
tra il tocco e la conferma, rifiuta con un `code` stabile (rete di sicurezza per l'app).
Contratto dell'app: `reglo-mobile` `plans/booking/003-contratto-backend-blocchi.md`; piano: `plans/booking/004-reg-1007-blocchi-prenotazione.md`.

## File
- `lib/autoscuole/student-weekly-limit.ts` — `resolveStudentWeeklyLimit` (QUANDO vale il limite: acceso nel gruppo
  istruttore o nell'autoscuola, allievo non esente, senza priorità esami) e `buildStudentTakeBlockChecker` (per le guide
  offerte: `week_full` / `credits` / null). Usati da conferma, `date-availability`, `booking-options`, posti liberati
  e Passaguida.
- `lib/autoscuole/weekly-lessons.ts` — settimana da lunedì 00:00 a lunedì 00:00 **ora italiana** (`weekBoundsRome`,
  `weekKeyRome`; prima era UTC). Vale anche per i controlli dello staff in `autoscuole.actions.ts`.
- `lib/autoscuole/exam-priority.ts` — `getExamStudentsInScope` in 3 query (prima 3 per allievo);
  `examPriorityBlockedDays` (giorni riservati su un intervallo, giornata di Roma, `freeFrom` = fine dell'esame il
  giorno dell'esame), `isSlotInExamPriorityBlock`, `resolveExamPriorityGate`, `examPriorityDayMessage`.
- `lib/autoscuole/booking-reject-codes.ts` — elenco dei codici e dei motivi dei giorni.
- `lib/autoscuole/student-booking-pause.ts` — `resolveStudentBookingPause`: la pausa delle prenotazioni (segreteria o
  debito) in un posto solo. La usano la conferma (`ensureStudentCanBookFromApp` → `BOOKING_SUSPENDED` /
  `UNPAID_THRESHOLD`, Passaguida «accetta») e le liste delle offerte. Rilascia la pausa a tempo scaduta e riallinea la
  pausa per debito al debito di adesso (scrive sul DB come faceva già la conferma).
- `lib/actions/autoscuole-availability.actions.ts` — `getDateAvailabilityMap`, `getAllAvailableSlots`,
  `createBookingRequest`, `getBookingOptions`, `getWaitlistOffers`, `respondWaitlistOffer`, `ensureStudentCanBookFromApp`.
- `lib/actions/autoscuole-swap.actions.ts` (`respondSwapOffer`), `lib/autoscuole/swap-visibility.ts` (lista + recupero casella).

## Comportamento
- **Giorni riservati agli esami** (priorità esami + «blocca chi non ha l'esame», non in pausa, allievo senza
  priorità): spenti nel calendario (`dates[d] = false`, `dayReasons[d] = "exam_priority"`), nessun orario in
  `available-slots` tranne quelli dopo la fine dell'esame, rifiuto `EXAM_PRIORITY_DAY` alla conferma con lo stesso calcolo.
- **Settimane piene**: i loro giorni sono `false` anche in `dates` (`week_full`), oltre a `weeklyLimit.weeks`.
- **Posti liberati**: da REG-1007 rispettano il limite settimanale anche alla conferma (`WEEKLY_LIMIT_REACHED`; prima
  no). La lista nasconde i posti di settimane piene e quelli che i crediti non coprono. I giorni riservati agli esami
  non toccano i posti liberati (la conferma non li controlla).
- **Passaguida**: la lista nasconde le guide di settimane piene o non coperte dai crediti.
- **Pausa attiva** (segreteria o debito): `GET /api/autoscuole/waitlist/offers`, `GET /api/autoscuole/swap/offers` e il
  recupero della casella (`/api/autoscuole/notifications`, che chiama le stesse due funzioni) tornano **vuoti**, con la
  stessa regola della conferma. Prima Passaguida guardava solo il blocco salvato (la pausa per debito non ancora
  riallineata passava) e i posti liberati non guardavano la pausa: l'allievo vedeva le guide e riceveva
  `BOOKING_SUSPENDED` dopo «Prendila». Il titolare che apre le offerte per conto dell'allievo non passa dalla pausa,
  come all'accept. Passaguida «accetta» con pausa per debito ora dà `UNPAID_THRESHOLD` (prima `BOOKING_SUSPENDED`).

## Campi per l'app (additivi)
- `date-availability.data.dayReasons?: Record<"YYYY-MM-DD", "week_full" | "exam_priority" | "cutoff" | "before_open" |
  "holiday" | "no_slots">` — solo per i giorni spenti, giorni passati esclusi. Con più motivi vince il primo di:
  holiday, before_open, cutoff, exam_priority, week_full, no_slots. I giorni oltre la finestra «ultimo minuto» sono `no_slots`.
- `booking-options.data.unpaidThreshold: number | null` — a quanto debito (nell'unità `unpaidUnit`) scatta la pausa
  automatica (`>=`); null = pausa per debito spenta. Uno sblocco manuale dell'ufficio la sposta in avanti.
- `code` sui rifiuti (HTTP 400, messaggi invariati): `BOOKING_SUSPENDED`, `UNPAID_THRESHOLD`, `APP_BLOCKED`,
  `PHASE_AWAITING`, `PHASE_THEORY`, `LICENSE_MISSING`, `EXAM_PRIORITY_DAY`, `BOOKING_CUTOFF`, `BEFORE_OPEN_DATE`,
  `SLOT_UNAVAILABLE`, `OUTSIDE_LAST_MINUTE`, `WEEKLY_LIMIT_REACHED`, `LESSON_CREDITS_REQUIRED`.
