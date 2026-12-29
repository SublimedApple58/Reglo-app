# Owner notifications (bell)

## What it does
In-app **bell/inbox** in the autoscuola web top-bar that tells the **titolare**, in near-real-time, when an **allievo cancels a guide**. Read-only awareness ("prende atto"): the owner sees the list, marks read, or clears it — nothing else to do. Kinds: `student_cancellation`, le risposte WhatsApp e, dal 24/12/2026, `gestionale_todo` (sotto).

## Key files
- `prisma/schema.prisma` — `AutoscuolaNotification` model (migration `20260716193433_autoscuola_notifications`)
- `lib/autoscuole/notifications.ts` — `listAutoscuolaNotifications` / `markAutoscuolaNotificationsRead` / `deleteAutoscuolaNotifications` + `AutoscuolaNotificationItem` type
- `app/api/autoscuole/owner-notifications/route.ts` — **GET** (list + unread count), **POST** (mark all read), **DELETE** (clear all); owner/admin only
- `components/Layout/OwnerNotificationsBell.tsx` — the bell (3D gold icon `public/images/menu/bell-3d.png`), Radix Popover panel, polling, toast
- `components/Layout/AutoscuoleShell.tsx` — mounts `<OwnerNotificationsBell />` in the right cluster (before the avatar)
- `lib/actions/autoscuole.actions.ts` — `createStudentCancellationNotification()` + the trigger inside `cancelAutoscuolaAppointment`; also `checkStudentSlotCancellation()` (booking-popover banner, below)
- `app/api/autoscuole/slot-cancellation-check/route.ts` — **GET** `?studentId&startsAt` → `{ hadCancellation }` (owner/admin/instructor); powers the booking-popover banner

## Data model
`AutoscuolaNotification`: `companyId`, `kind` (default `student_cancellation`), optional refs `appointmentId`/`studentId`, **snapshot** display fields (`studentName`, `startsAt`, `instructorName`, `lessonType`) so a notification stays readable even if the source row is later removed, `readAt` (**per-company** read state), `createdAt`. Indexes on `(companyId, createdAt)` and `(companyId, readAt)`.

## Trigger
Inside `cancelAutoscuolaAppointment`: when the actor is a **STUDENT** (not admin/owner/instructor), the guide is **not an exam**, and `startsAt` is in the **future**, a notification is created via `after()` (best-effort, off the request's critical path). Group-lesson withdrawals take a different cancel path and are **not** covered in v1 (possible extension).

## «Da fare» nella campanella (`gestionale_todo`, 24/12/2026)
Le cose di «Da fare» di Allievi (aspetta il via, fascicolo da controllare, documento in scadenza) diventano una riga ciascuna, più una push. **Solo titolare e istruttore-titolare** (`OWNER`, `INSTRUCTOR_OWNER`), solo col modulo Gestionale acceso.
- `lib/autoscuole/fascicolo/todo-notices.ts` (puro): `todoNotices`, `planTodoNotifications` (cosa creare, risolvere, togliere, aggiornare), testi e push.
- `lib/autoscuole/fascicolo/todo-notifications.ts`: `syncTodoNotifications` confronta «Da fare» con le righe aperte. Parte dopo ogni scrittura sul fascicolo (`syncTodoAfterChange`), quando si legge «Da fare» (`syncTodoAfterRead`) e quando si legge la campanella o l'elenco dell'app, al massimo ogni 10 minuti per autoscuola (`syncTodoWhenDue`).
- Colonne (migrazione additiva `20261224200000_notification_todo_state`): `dedupeKey` unica per autoscuola finché la cosa è aperta (due controlli insieme non creano doppioni né doppie push), `resolvedAt`, `hiddenAt`.
- **Risolta**: la riga resta, letta, con «Risolta». «Cancella tutte» nasconde quelle ancora aperte (non rinascono) e cancella le altre.
- **Arretrati senza push** (Tiziano, 24/12/2026): il primo allineamento di un'autoscuola scrive gli arretrati nella campanella in silenzio e lascia una riga di segno nascosta (`dedupeKey = "start"`, da non cancellare). Le push partono solo per ciò che nasce dopo.
- Push: infrastruttura Expo di sempre (`notifyAutoscuolaUsers`), una sola se le cose nuove sono più d'una; su staging gli invii sono spenti. L'app apre e basta: nessuna modifica mobile, e la riga non compare nell'inbox dell'app.
- Limite: una scadenza che matura senza che nessuno scriva o apra niente si notifica alla prima apertura (nessun job notturno).
- Tocco: `?tab=students&student=<id>&pane=fascicolo`.

## Cancellazioni tardive (`late_cancellation`, 24/12/2026)
Ogni annullo tardivo o assenza da decidere è una riga e, se è nuova, una push a titolare e istruttore-titolare. Vale per tutte le autoscuole, anche senza Gestionale.
- `lib/autoscuole/todo-reconcile.ts`: il motore comune a «Da fare» e tardive (creare, risolvere, push, riga di segno, freno dei 10 minuti).
- `lib/autoscuole/late-notices.ts` (puro): testi e push. `lib/autoscuole/late-notifications.ts`: `syncLateNotifications` legge la coda con gli stessi criteri di `getLateCancellations`.
- Parte dopo ogni scrittura che annulla, segna la presenza o decide (`syncLateAfterChange`, dentro `invalidateAgendaAndPaymentsCache`, `operational-cancellation.ts` e Road di gruppo) e, come rete, quando si legge la campanella o l'elenco dell'app (`syncLateWhenDue`).
- Arretrati: entrano già letti e al loro giorno, senza push; segno `dedupeKey = "late:start"`. Una tardiva degli ultimi 15 minuti vale come nuova anche al primo allineamento.
- Un allievo che annulla in ritardo genera solo questa riga, non anche `student_cancellation`.
- Tocco: da decidere apre `LateDecisionPanel` sopra la pagina; risolta apre le guide dell'allievo. Nessuna migrazione: usa le colonne di «Da fare».

## API / behavior
- **GET** returns `{ items (last 50, desc), unreadCount }`. The bell polls it every **~25s** (plain `fetch` + `cache: "no-store"`, no TanStack Query — matches the out-of-availability pattern). Non-owners get **403** → the bell self-hides.
- **POST** = "segna tutte lette" (double-check button). **DELETE** = clear all (trash button).
- **Toast** on new arrivals (skips the first load; re-armed after a clear). Real-time is polling-based (cost zero); a managed realtime service can replace polling later without UI changes.

## UI (Airbnb-style, deliberately minimal)
Flat list (no day-group headers, no dividers), avatar initials + "**Nome** ha annullato una guida" + muted "`sab 18 lug, 15:00 · 3 ore fa`". Unread = small red dot (`#c13515`, same as the bell badge); no colored band. Header: "Notifiche" + two round icon buttons — **CheckCheck** (mark all read, disabled when nothing unread) and **Trash** (clear all, no confirm). Empty state uses the faded 3D bell.

## Booking-popover banner (rebooking a cancelled slot)
When the owner/instructor opens **Nuovo appuntamento** in the web agenda and picks a student + day + time, an effect in `AutoscuoleAgendaPage.tsx` (keyed on `form.studentId/day/time`) calls `GET /api/autoscuole/slot-cancellation-check`. If that **same student** had cancelled a guida starting at that **same instant** (duration ignored — match on start only, within the minute), an **orange** inline banner appears under the Allievo field: *"Questo allievo aveva annullato una guida in questo orario."* Purely informative — the booking is **never blocked**. Source = the `AutoscuolaNotification` rows (kind `student_cancellation`), so only student-initiated cancellations trigger it. Same pill styling as the edit dialog's availability badge, in `bg-orange-50 text-orange-700`.

## Not this feature
- `app/api/autoscuole/notifications/route.ts` is the **mobile recovery feed** (derived from other tables) — unrelated. The owner bell lives at `/api/autoscuole/owner-notifications`.
- Late-cancellation **penalty** management is a separate feature (`LatePanel.tsx`; `appointments.md` late cancellations); the bell only opens that decision.

## Connected features
- **Appointments** — the trigger hooks the student cancel path in `cancelAutoscuolaAppointment`.
- **Shell / Layout** — the bell is mounted in `AutoscuoleShell` alongside the avatar/hamburger.
- **Mobile titolare** (piano mobile titolare/001 fase 4) — le stesse righe arrivano nell'inbox dell'app dal recupero `GET /api/autoscuole/notifications` (kind `student_cancellation`, solo con `supports=student_cancellation`); lo stato «letto» del web e quello dell'app sono separati. Vedi `owner-mobile-agenda.md`.
