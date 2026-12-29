# Communications

> **REG-604 — i canali non sono più solo dei promemoria.**
> `parseReminderChannels` e il default dei canali vivono ora in
> `lib/autoscuole/reminder-channels.ts`, condivisi con tutte le altre
> comunicazioni del prodotto (`lib/autoscuole/notify.ts`). Qui dentro non
> cambia niente: la cascata dei promemoria resta la sua, perché ci sono dentro
> il motore delle regole e i template Meta. Due modifiche al comportamento:
> l'**esame senza orario** è escluso dal promemoria «N minuti prima» (allievo e
> istruttore: altrimenti il push partiva alle 23:00 della sera prima), e il
> promemoria **all'istruttore** dice «esame» quando è un esame, non «guida».
> Via anche l'anglicismo «Reminder guida» dai titoli push.
> Vedi [notifications.md](notifications.md).

> **Veste delle email**: il contenitore è unico, in `email/template.ts` — vedi
> [email-template.md](email-template.md). Qui si decide *cosa* dice il messaggio
> (e che canali usa), lì *com'è fatta* la mail.


## What it does
Message templates, reminder rules, appointment reminders, case deadline notifications, and all background processing jobs.

## Key files
- `lib/autoscuole/communications.ts` — 18 exported functions, central job processor
- `lib/autoscuole/whatsapp-delivery.ts` — **l'unico punto da cui esce un WhatsApp**
- `lib/actions/autoscuola-communications.actions.ts` — template/rule CRUD
- `trigger/autoscuole-reminders.ts` — cron job calling all processing functions
- `components/pages/Autoscuole/AutoscuoleCommunicationsPage.tsx` — web UI

## Key functions (all called by background job every 1 min)
- `processAutoscuolaAutoCompleteCheckedIn()` — auto-mark completed
- `processAutoscuolaAutoCheckin()` — auto-checkin by time
- `processAutoscuolaAutoPendingReview()` — pending → scheduled transitions
- `processAutoscuolaPenaltyCharges()` → delegates to payments.ts
- `processAutoscuolaLessonSettlement()` → delegates to payments.ts
- `processAutoscuolaPaymentRetries()` → delegates to payments.ts
- `processAutoscuolaInvoiceFinalization()` → delegates to payments.ts
- `processAutoscuolaConfiguredAppointmentReminders()` — template + rule based
- `processAutoscuolaMorningReminders()` — morning notifications (`limits.studentReminderMorningEnabled` + `...Time`, fire-once al minuto configurato, guide di OGGI)
- `processAutoscuolaDayBeforeReminders()` — day-before notifications (2026-07-06: `limits.studentReminderDayBeforeEnabled` + `...Time`, default 19:00, guide di DOMANI, kind `day_before_reminder_student`, stessi canali `studentReminderChannels`)
  - **REG-1003 (26/12/2026)**: lo stesso ciclo manda anche il promemoria **due giorni prima** (kind `two_days_before_reminder_student`, `limits.studentReminderTwoDaysBeforeEnabled` spento di default + `...Time` default 19:00, guide di DOPODOMANI). Config e testi puri in `lib/autoscuole/day-ahead-reminder.ts` («dopodomani» solo nel titolo, nel testo «lunedì 28 dicembre … alle 10:00»). WhatsApp: riusa il modello approvato `appointment_reminder_student` (alias in `WHATSAPP_TEMPLATE_FOR_MESSAGE`, `message-channels.ts`), esame = `exam_reminder_student`. Contro i doppi invii: un canale già `sent` per quella guida e quel kind nelle ultime 20 ore non riparte (vale anche per il giorno prima). Giorno e ora di Roma da `lib/autoscuole/rome-day.ts` (prima `+02:00` fisso, sbagliato d'inverno; corretto anche nel mattino). Orario nei testi con `romeTimeLabel` (prima usciva «alle gio 24 dic, 12:30»).
- `processAutoscuolaAppointmentReminders()` — 120/60/30/20/15 min before
- **Promemoria ESAME senza orario (2026-07-31, richiesta Macchiavello)**: nei 3 promemoria allievo (configurato X-min, mattina, sera-prima) gli appuntamenti `type="esame"` usano una copy dedicata SENZA orario (`EXAM_REMINDER_SUFFIX`: "Orario e luogo di presentazione ti verranno comunicati dall'autoscuola") — la convocazione la comunica l'autoscuola e può cambiare fino all'ultimo. Titoli: "Promemoria esame"/"Esame oggi"/"Esame domani". I promemoria istruttore restano con l'orario.
- `processAutoscuolaCaseDeadlines()` — pink sheet/medical expiry alerts
- `processAutoscuolaPendingRepositions()` → delegates to repositioning.ts

- `processAutoscuolaCreationNotices()` (`creation-notice-queue.ts`) — REG-758 «guida fissata», raggruppata per allievo. Vedi [appointment-creation-notice.md](appointment-creation-notice.md)

## Template tokens
`{{student.firstName}}`, `{{student.lastName}}`, `{{appointment.date}}`, `{{case.deadlineLabel}}`, etc.

## Channels
push, WhatsApp, email — **in cascata** (REG-500, 22/10/2026): vedi sotto.

## DB models
- `AutoscuolaMessageTemplate` — message bodies
- `AutoscuolaMessageRule` — trigger conditions (appointment type, deadline, offset days)
- `AutoscuolaMessageLog` — sent message audit

## Connected features
- **Payments** — delegates settlement, retry, penalty, invoice processing
- **Notifications** — sends push + WhatsApp + email
- **Repositioning** — processes reposition queue
- **Appointments** — auto-checkin, auto-complete, pending review transitions
- **Cases & Deadlines** — deadline reminder processing


## WhatsApp: un cancello solo (REG-500, 05/10/2026)

Ogni invio WhatsApp passa da `deliverWhatsApp` (`lib/autoscuole/whatsapp-delivery.ts`).
Prima dell'invio controlla **tre cose, in quest'ordine**, e se una dice no il
messaggio non parte e viene registrato come `skipped` **col motivo**:

1. il canale è configurato (`WHATSAPP_PROVIDER` + credenziali del fornitore);
2. esiste un **template approvato** per quel `kind` (`whatsapp-templates.ts`);
3. quella persona non ha revocato il consenso (`User.whatsappOptOutAt`).

La decisione è una funzione pura, `whatsAppSkipReason`, testata in
`tests/unit/autoscuole/whatsapp-delivery.test.ts`.

> ⚠️ **Cosa c'era prima.** Gli invii passavano da `sendAutoscuolaWhatsApp`, che
> parlava **direttamente con Twilio** in testo libero. Quel percorso è rimasto
> acceso anche dopo che REG-500 aveva scritto lo stack su **Telnyx**, perché
> nessuno l'aveva innestato: in produzione ha prodotto **618 errori
> `Twilio 401 authentication failed`**, l'ultimo il giorno in cui è stato tolto,
> mentre la UI mostrava WhatsApp come "In arrivo". Il cancello stava davanti, il
> retro era aperto. Il modulo `whatsapp.ts` è stato **eliminato** apposta: non
> deve poter tornare.

**Chi ha un template e chi no.** Promemoria guida (allievo e istruttore),
mattutino, giorno prima ed esame ce l'hanno. **Non** ce l'hanno le comunicazioni
da regola, le offerte di scambio, gli slot liberati e gli inviti alle guide di
gruppo: sono testo libero, e fuori dalle 24 ore Meta non lo accetta. Quelle
restano `skipped` finché qualcuno non sottomette un template.

## Canali per comunicazione (REG-767, 24/11/2026; prima: la cascata di REG-500)

Ogni comunicazione del catalogo (`lib/autoscuole/message-channels.ts`: i tre
promemoria allievo, il promemoria istruttore, guida fissata, annullata,
spostata, cambio luogo, esame fissato) ha **i suoi canali**, nella chiave
`channelsByMessage` dei limits. Parte su **tutti e soli** i canali accesi sulla
sua riga (`deliverToEach` in `channel-cascade.ts`, ordine App → WhatsApp →
Email): niente cascata, niente riserva. Nessun canale acceso = non parte (dove
c'è, si spegne anche il suo interruttore: mattina, giorno prima, guida fissata,
istruttore). Le righe mai toccate partono con **solo l'App** (decisione del 24/11:
WhatsApp ed Email si accendono riga per riga). Lo usano i 4 blocchi dei promemoria in
`communications.ts` (job Trigger: arriva in prod solo con `trigger:deploy:prod`)
e `notifyAutoscuolaUser` (`notify.ts`, via `resolveChannels(…, kind)`). Gli
altri messaggi (fasi, festività, offerte…) seguono ancora la scelta del
pubblico o i loro canali fissi (`OFFER_CHANNELS`, `PUSH_ONLY`).

REG-771 (23/11): niente righe «prese in prestito».
- **Spostamento all'istruttore** (`notifyAppointmentRescheduled` in `autoscuole.actions.ts`,
  quando la segreteria sposta una sua guida): riga sua,
  `appointment_rescheduled_instructor` (sezione Istruttori, App ed Email, niente
  WhatsApp perché non c'è un modello). Il `kind` resta `appointment_rescheduled`
  (lo legge il mobile): la riga si passa con `channelKey` a
  `notifyAutoscuolaUser`.
- **Scambio guida tra allievi** (`instructorSwapAppointments`): segue la riga
  «Guida spostata» degli allievi con tutti i suoi canali, WhatsApp compreso
  (`guida_spostata_allievo_v3`). Prima usciva solo come push.
- **Ritiro da una guida di gruppo** (l'allievo si toglie da solo, avviso al suo
  istruttore in `autoscuole-availability.actions.ts`): riga sua,
  `appointment_cancelled_instructor` («Guida annullata» tra gli Istruttori, App
  ed Email). `kind` resta `appointment_cancelled`. È l'unico annullamento che
  oggi avvisa l'istruttore: le altre cancellazioni non gli mandano niente.
- **Assenza settimanale** (`weekly_absence`, `app/api/autoscuole/weekly-absence`):
  riga sua tra gli Istruttori (App ed Email). Prima seguiva la vecchia scelta
  globale `instructorReminderChannels` ∩ App e non compariva in pagina.
- **Nuova prenotazione** (REG-742, `student_booked`, `lib/autoscuole/student-booking-notice.ts`):
  riga sua tra gli Istruttori (App ed Email), con flag `instructorBookingNoticeEnabled`
  **spento di default** (accesa riga per riga, come «Guida fissata»). Avvisa
  l'istruttore della guida quando l'allievo se la prende: prenotazione da app
  (`student_self`), posto liberato (`slot_fill`), iscrizione a un gruppo
  (`group_lesson`, testo suo). Dettagli in `notifications.md`.
- Nessun avviso agli istruttori legge più una riga degli allievi. L'unico che
  usa ancora `instructorReminderChannels` (via `getConfiguredChannels`) è
  `swap_instructor_notify` («Richieste di sostituzione», solo app, fisso).

> Storia: dal 22/10 (REG-500) `deliverByCascade` scendeva App → WhatsApp → Email
> fermandosi al primo che consegnava. Tolta il 24/11 su decisione di Tiziano.

- Una push conta come consegnata solo se `sent > 0` (`pushReachedADevice`):
  `deliverAndLog` registra `skipped`/`failed` una push senza dispositivi (gli
  altri canali accesi partono comunque).
- Lo stesso per l'email verso un indirizzo non consegnabile (segnaposto
  `@no-app.reglo.local` degli allievi senza email, account anonimizzati;
  `isUndeliverableEmail`): `deliverAndLog` registra `skipped` «nessuna email
  reale» senza provare l'invio. Prima finiva `sent` perché `sendDynamicEmail`
  scarta quei destinatari senza lanciare (consorzio, 17-19/11).
- **Offerte** (posto libero, invito guida di gruppo, sostituzione) = solo push
  (`OFFER_CHANNELS`). `slotFillChannels` non viene più letta.
- **Una scelta per tutti**: la UI scrive `studentReminderChannels` **e**
  `instructorReminderChannels` con lo stesso valore. Script
  `scripts/reg-500-align-channels.ts` (a vuoto di default) per allineare chi le
  aveva diverse.

## Template: versioni, categoria, footer STOP

`whatsapp-templates.ts`: ogni voce ha `name` (oggi `_v3`, con footer
`WHATSAPP_FOOTER` «Rispondi STOP…»), `category` **assegnata da Meta**,
`approval`, e `previous` (il `_v2`). `sendableTemplateName` sceglie la prima
versione **approvata e utility**; se nessuna lo è, `deliverWhatsApp` registra
`skipped` e la riga non può accendere WhatsApp. Al 23/11 (REG-771, letto su
Telnyx): tutti i dieci `_v3` e `guida_fissata_allievo_v1` sono **approvati
utility**, quindi tutte le righe di «Automatici» hanno un modello. I `_v2` di
mattutino e guida spostata restano marketing su Meta e non si usano. **Quando
Meta cambia stato o categoria a un modello, aggiornare `approval`/`category`
qui** (lo stato si legge con `GET /v2/whatsapp/message_templates` su Telnyx).
Dal 27/11 parte `guida_fissata_allievo_v2` (chiusura «Ti aspettiamo in
autoscuola.»), approvato utility; la `_v1` resta come ripiego.

## Consenso

`User.whatsappConsentAt` / `whatsappConsentSource` (`app_registrazione`,
`app_profilo`, `autoscuola`). Il cancello resta la revoca
(`whatsappOptOutAt`): per chi era già in anagrafica il consenso è implicito.
API mobile `GET/PATCH /api/mobile/me/whatsapp`; casella in creazione allievo
web (consorziata, consorzio).

## Pilota

`WHATSAPP_PILOT_COMPANY_IDS` (id separati da virgola, vuota = tutte):
`isWhatsAppEnabledForCompany` limita WhatsApp a quelle autoscuole. Le altre
vedono «Non disponibile» in Impostazioni e gli invii sono `skipped` col motivo.

## Revoche: STOP e START (anche su Telnyx)

Telnyx tiene **una sua revoca per messaging profile**: dopo uno STOP ogni invio
a quel numero torna `40300 Blocked due to STOP message`, e il blocco si toglie
**solo** quando la persona scrive START o UNSTOP (nessuna API per toglierlo,
`GET /v2/messaging_optouts` per leggerlo). Quindi:

- webhook: START/UNSTOP (parola esatta, controllata **prima** della revoca —
  «unstop» contiene «stop») → `recordWhatsAppOptIn` toglie la nostra revoca;
- invio: un `40300` (`blockedByOptOut`) riporta la revoca da noi e non si
  riprova;
- app: riaccendere non toglie la revoca; `PATCH /api/mobile/me/whatsapp`
  risponde `needsStart` + `startUrl` (`wa.me/<numero>?text=START`).

**Il consenso è del numero, non dell'account.** Lo stesso telefono sta spesso
su più utenti (in prod un numero ne aveva 6): `findUsersByPhone` li trova
tutti confrontando le **sole cifre** di `User.phone` (spazi, trattini, `+`,
`0039`/`39`/senza prefisso), e START/STOP aggiornano **tutti** con
`updateMany`. Il cancello degli invii (`isPhoneOptedOut`) blocca se **uno
qualsiasi** di quegli account ha la revoca. `findUserByPhone` (il più vecchio)
resta solo per girare le risposte all'autoscuola.

Il webhook Telnyx punta **solo a prod**: uno START mandato provando l'app su
staging aggiorna il DB di prod, mai quello di staging.

Il testo in arrivo da Telnyx sta in `payload.body.text.body`, e Telnyx marca
le parole chiave con `autoresponse_type` (`STOP`/`START`): li leggiamo entrambi.

## Staging

Gli invii esterni su staging sono spenti; `WHATSAPP_STAGING_ALLOWLIST`
(E.164 separati da virgola) li accende **solo** verso quei numeri
(`isStagingTestRecipient`).

## «Ultimi invii»

`lib/autoscuole/recent-deliveries.ts` raggruppa i tentativi della cascata in
messaggi (stesso `kind`/guida/allievo entro 2 minuti) e traduce i motivi;
`getRecentDeliveriesAction` lo serve a `RecentDeliveries.tsx` in
Impostazioni → Promemoria e notifiche.

## Comunicazioni da regola

Testo libero → solo email: `createRuleSchema` accetta solo `email`. Le regole
WhatsApp esistenti restano (4 attive in prod al 22/10) con l'avviso «Non viene
inviato» in pagina.
