# Disponibilità dell'allievo a fasce + onboarding in app (REG-802)

> Stato (27/11/2026): backend, web (drawer allievo) e app fatti e provati su dev (simulatore + e2e), branch `feat/reg-802-onboarding-allievo` su entrambi i repo. Backend su staging; prod e OTA solo col via. Piano e decisioni di Tiziano: `/tmp/hiro-anteprime/reg-802/piano.md` (§10). Doc mobile gemella: `reglo-mobile/docs/features/` (da scrivere con l'app).

## Cosa fa
- L'allievo indica, **giorno per giorno** (lun–dom), tre fasce fisse: **Mattina 8–13, Pomeriggio 13–18, Sera 18–21** («posso venerdì pomeriggio e lunedì sera»). Prima l'app permetteva una fascia sola uguale per tutti i giorni.
- **Non sono vincoli** per l'allievo: dall'app prenota qualunque orario libero (`selectedStartsAt` salta le sue disponibilità). Servono alla fascia prioritaria del motore e a `slot-matcher`. Dal REG-837 (4/12) **non filtrano più** chi riceve «Si è liberato un posto», gli scambi e i posti liberi di domani (vedi in fondo), e si chiedono solo a chi prenota liberamente dall'app.
- Istruttore e titolare le **vedono in sola lettura** (app e web) da `availability/default` (`scheduleByDay`).

## Modello
- Nessuna tabella nuova: la settimana tipo dell'allievo è la riga `AutoscuolaWeeklyAvailability` con `ownerType: "student"`, nel modello per giorno (`rangesByDay`) già usato dagli istruttori. Le fasce si salvano **in minuti**, fuse se adiacenti (mattina+pomeriggio = 8–18); i campi piatti prendono il primo giorno attivo e `daysOfWeek` tutti i giorni attivi. I lettori del motore leggono solo con `rangesForDay` (vedi `availability.md`, sezione REG-802).
- `CompanyMember.availabilityConfirmedAt` — quando l'allievo le ha confermate dall'app (null anche con una riga legacy). Per il web: «Indicate il …».
- `CompanyMember.availabilityPromptSnoozedUntil` — «Configura in seguito».
- Migrazione `20261127150000_student_availability_onboarding` (due colonne nullable).

## Fasce ↔ minuti (`lib/autoscuole/student-availability.ts`, puro)
- `STUDENT_AVAILABILITY_BANDS` — le fasce; viaggiano nella risposta dell'API, l'app non le conosce a memoria (domani configurabili senza release).
- `bandsToRangesByDay`, `weeklyRowFromBands` — scrittura.
- `rowToBandsByDay` — lettura per l'editor: una fascia è «scelta» se gli intervalli del giorno la coprono **per almeno metà** (righe legacy con orari liberi). Al primo salvataggio dall'app la riga si normalizza sulle fasce.

## Quando si chiede (criterio «fase guide»)
`isInDrivingPhase` / `studentAvailabilityStepMode`, allineati a chi può prenotare guide dall'app (`ensureStudentCanBookFromApp`):

| Allievo (autoscuola attiva) | Step Disponibilità |
|---|---|
| ha già una riga con fasce (anche legacy) | nessuno |
| `PRATICA` con percorso patente aperto, o senza percorsi registrati (storici pre REG-458) | **bloccante** |
| `AWAITING` / `TEORIA` | **rimandabile**: X o «Configura in seguito» → `availabilityPromptSnoozedUntil = adesso + 3 giorni`; ricompare alla prima apertura dopo la scadenza, oppure subito se entra in fase guide |
| `PATENTATO`, o `PRATICA` con tutti i percorsi chiusi | nessuno (non fa più guide) |

## Onboarding (`lib/autoscuole/student-onboarding.ts`, puro)
`GET /api/mobile/me` → `onboarding: { steps: [{ key, required }] } | null` (solo allievi; le app vecchie lo ignorano):
- `User.profileCompletedAt` null = **prima volta in app** (account creato dall'autoscuola con email e password, mai entrato) → `name`, `email` (solo se non segnaposto), `phone`;
- profilo completo ma senza cellulare → `phone` (sostituisce il PhoneGate dell'app);
- poi `availability` secondo la tabella sopra.

`profileCompletedAt` lo valorizzano: la fine di questo onboarding, il Primo accesso col telefono (già prima), la **registrazione dall'app** (`student-register`, dal REG-802). Migrazione dati `20261127160000_backfill_profile_completed_at`: `profileCompletedAt = createdAt` per chi ha (o ha avuto) un `MobileAccessToken` o un `MobilePushDevice` → chi usa già l'app non rivede l'onboarding. Margine accettato: chi è entrato, è uscito e non ha mai registrato le notifiche lo vede una volta (campi precompilati).

## API
| Rotta | Cosa |
|---|---|
| `GET /api/autoscuole/me/availability` | `{ bands, days, confirmedAt, hasAvailability }` dell'allievo (sempre le sue) |
| `PUT /api/autoscuole/me/availability` | `{ days: { "1": ["evening"], "5": ["afternoon"] } }`, almeno una fascia; segna la conferma e azzera il rinvio |
| `POST /api/autoscuole/me/availability/snooze` | «Configura in seguito»; **409** in fase guide |
| `POST /api/autoscuole/me/onboarding` | `{ firstName?, lastName?, phone?, availability? }`: ricontrolla gli step dovuti e pretende i dati di quelli obbligatori; nome → `User.name` (+ `syncInstructorName`), cellulare E.164 (`validateStudentPhone`: con +39 almeno 9 cifre), disponibilità come il PUT; risponde `{ onboarding }` ricalcolato |
| `POST /api/mobile/auth/first-access/complete` | accetta anche `availability: { days }` (step prima del riepilogo); un errore lì non blocca l'attivazione |
| `GET /api/autoscuole/students/:id/availability` | lettura staff (titolare, istruttori, admin della stessa autoscuola) già in fasce, con `confirmedAt`: `getStudentAvailabilityForStaff` (`lib/actions/autoscuole-student-availability.actions.ts`). La usano il dettaglio allievo dell'app e il drawer web |
| `GET /api/autoscuole/availability/default?ownerType=student&ownerId=…` | lettura grezza in minuti (`scheduleByDay`); l'allievo solo le sue (`canReadAvailability`) |

## Web — drawer allievo
`components/pages/Autoscuole/StudentAvailabilitySection.tsx`: sezione «Disponibilità» in sola lettura (un giorno per riga, fascia in grassetto + orari, «—» per i giorni liberi, «N giorni» a destra, piede «Indicate da Sara il 27 novembre 2026. Non vincolano le prenotazioni: servono a proporre orari adatti e ad avvisare dei posti liberi.»; vuota: «Non ancora indicate» con la spiegazione). Testi neutri (il genere dell'allievo non si sa). `useStudentAvailabilityForStaff` nella pagina: la sezione entra in `DetailSections` solo con la risposta dell'allievo aperto (un figlio vuoto lascerebbe un separatore). Non nella vista ridotta (affiliate).

## Conversione delle esistenti
`scripts/reg-802-convert-student-availability.ts` — a vuoto di default, `--apply` per scrivere. Copia le fasce delle righe legacy su ogni giorno attivo in `rangesByDay` (senza perdita, idempotente, solo dove `rangesByDay` è vuoto) e stampa quanti allievi incontreranno lo step (bloccante / rimandabile). Su staging e prod **solo col via di Tiziano**, dopo `migrate`.

## Prove
- Unit: `tests/unit/autoscuole/student-availability.test.ts`, `student-onboarding.test.ts`, `availability-record.test.ts`, `slot-matcher-student-ranges.test.ts`, `availability-read-scope.test.ts`, `student-availability-staff.test.ts`.
- E2E: `tests/e2e/reg802-disponibilita-drawer.auth.spec.ts` (onboarding da API di Sara + drawer pieno e vuoto; seed e pulizia da sé).
- Dev (27/11): `scripts/seed-reg802.ts` crea Marta Galli (solo telefono `+39 333 000 0803`, da attivare col Primo accesso), Sara Conti (`reg802.pratica@e2e.reglo.test`, PRATICA, mai entrata) e Luca Ferri (`reg802.teoria@e2e.reglo.test`, TEORIA) nell'autoscuola del titolare di prova (password del titolare; `--cleanup` per toglierli). Provato: step attesi in `/me`, rinvio rifiutato in fase guide e accettato in teoria, completamento con errori (numero corto, disponibilità mancante) e riuscito, letture staff e divieto tra allievi, `instructor-bookings/suggest` che propone lunedì 18:00 e venerdì 14:00 per «lunedì sera + venerdì pomeriggio».

## Connessioni
- **Availability / Booking engine / Swaps / lista d'attesa**: leggono la riga con `rangesForDay` (`availability.md`).
- **Student phase / percorsi patente**: il criterio dello step (`student-phase.md`, `license-paths.md`). Chi cambia le fasi o lo specchio del percorso guardi `isInDrivingPhase`.
- **Allievo col telefono / Primo accesso**: `profileCompletedAt` e la disponibilità nel `complete` (`allievo-telefono.md`).
- **Mobile**: `/api/mobile/me` `onboarding`, nuove rotte `me/availability*`, `me/onboarding`.

## REG-812 — step `license` e registrazione a passi (27/11/2026)

- `buildOnboardingSteps` può aggiungere `{ key: "license", required: true }` (input `needsLicensePath` = `selfRegistered && !licenseCategory`, calcolato in `getStudentOnboarding`), sempre **prima** di `availability`. Lo salva la rotta già esistente `PATCH /api/autoscuole/me/license-path`; `POST /api/autoscuole/me/onboarding` non lo riceve. Le app precedenti ignorano lo step e mostrano il loro blocco nelle tab (`needsLicensePath` di `/api/autoscuole/me` non cambia).
- `POST /api/mobile/auth/student-register/check`: `{ schoolCode }` → autoscuola (nome, logo), istruttore o luogo del codice, `asksLicensePath`; per un codice istruttore anche `instructor: { name, photoUrl, color }` (REG-818, `lib/autoscuole/signup-instructor.ts`: copia avatar 512 px della foto profilo, null senza foto; `instructorName` resta per le app vecchie); `{ email }` → `{ emailAvailable }` (sola lettura). Limite per IP (`hitRateLimit`).
- `student-register`: un solo messaggio d'errore per volta, in italiano; cellulare validato con `validateStudentPhone`; limite per IP.
- Tolte le rotte dell'invito da app (`/api/mobile/invites/create`, `[token]/accept`, `[token]/context`); `[token]/open` resta come redirect alla pagina web dell'invito per le mail già spedite. La mail di invito porta solo al web.

## REG-813 — «Un orario preciso» (27/11)
Le tre fasce erano troppo larghe: chi è libero solo dalle 15 alle 17 non poteva dirlo. Ora sono una **scorciatoia** e l'allievo può indicare, giorno per giorno, anche **un orario preciso**: fino a **quattro intervalli distinti al giorno** (erano due fino al REG-819, vedi sotto), a **passi di 30 minuti**, fra le **6 e le 22**, lunghi almeno quanto la guida più breve dell'autoscuola (`bookingSlotDurations`).

- **Nessuna migrazione e nessuna conversione**: `rangesByDay` conteneva già minuti; le righe salvate a fasce restano valide così come sono (8–13 è un intervallo come un altro). Motore, lista d'attesa e scambi non cambiano (leggono con `rangesForDay` e vogliono la guida tutta dentro l'intervallo: con 15–17 una guida 15–16 sì, 16:30–17:30 no).
- **Regole pure** (`lib/autoscuole/student-availability.ts`): `STUDENT_RANGE_RULES`, `normalizeRangesByDay` (arrotonda al passo, taglia ai limiti, fonde gli intervalli che si toccano, toglie i troppo corti; unico errore: più di `maxPerDay` in un giorno; indulgente apposta con le righe vecchie fuori passo), `availabilityInputToRanges` (fasce o intervalli → intervalli canonici), `rowToRangesByDay` (lettura senza arrotondare), `weeklyRowFromRanges`, schema `studentAvailabilityInputSchema`.
- **Store** (`student-availability-store.ts`): la risposta aggiunge `ranges` (orari veri per giorno) e `rules` (`minMinutes`, `maxMinutes`, `stepMinutes`, `maxPerDay`, `minDurationMinutes`); `resolveStudentAvailabilityInput(companyId, input)` + `saveStudentAvailability(companyId, userId, ranges)`.
- **API**: `PUT me/availability`, `POST me/onboarding` (`availability`) e `first-access/complete` (`availability`) accettano `{ ranges }` (app nuova) oppure `{ days }` (app fino al REG-802). `days` resta nella risposta per le app vecchie: lì un orario preciso è arrotondato alla fascia (≥ metà) o non compare.
- **Web** (`StudentAvailabilitySection`): la riga mostra «Pomeriggio · 13–18» quando gli orari coincidono con fasce intere, altrimenti solo le ore («15–17:30, 18:30–20:30»).
- **Non toccato** (allora): l'avviso dei posti liberi di domani. Dal REG-837 non filtra più per disponibilità e l'impostazione «a tutti / solo ai disponibili» è stata tolta (vedi in fondo).
- **Rilascio**: backend prima dell'OTA (l'app nuova manda `ranges`).
- Test: `tests/unit/autoscuole/student-availability.test.ts` (blocco «REG-813 — orari precisi»).

## REG-819 — percorso unico dell'app (28/11/2026)

L'app nuova costruisce un solo percorso a passi (registrazione, Primo accesso, onboarding) e manda tutto in una volta. Lato server solo aggiunte, tutte facoltative: le app già installate non cambiano comportamento. Regole pure in `lib/autoscuole/signup-flow.ts`.

- `POST /api/mobile/auth/student-register/check` (`{ schoolCode }`) e `POST /api/mobile/auth/first-access/start`: la risposta ha in più `availability: { required, bands, rules }`, cioè quello che serve allo step Disponibilità prima del login. `required` = l'allievo parte (registrazione: `signupStartsInDrivingPhase`) o è già (Primo accesso: `getStudentAvailabilityStepMode`) in fase guide.
- `POST /api/mobile/auth/student-register` accetta anche `birthDate` (`YYYY-MM-DD`, 14–100 anni), `licenseCategory` + `transmission` (scritti con `updateOpenPath` nella stessa transazione, solo se l'autoscuola lascia la scelta: `signupLicenseChoice`), `availability` (`{ ranges }` o `{ days }`) e `availabilityLater` («Configura in seguito»: scrive il rinvio, ignorato se si parte dalle guide). Un errore sulle disponibilità non blocca la registrazione: quello che manca lo richiede `onboarding` in `/me`.
- Solo `first-access/start`: `availability.due` (task D). `false` = l'allievo non deve indicarle (le ha già scritte l'autoscuola dal web, oppure non fa più guide: step `none`), e l'app salta il passo senza sovrascrivere niente. Assente sui server vecchi = da chiedere.
- `POST /api/mobile/auth/first-access/complete` accetta `availabilityLater`: scrive il rinvio se lo step è rimandabile, così dopo l'ingresso non ricompare subito.
- Test: `tests/unit/autoscuole/signup-flow.test.ts`.

### REG-819 — settimana a riquadri: fino a quattro orari distinti al giorno (28/11/2026)
L'app sostituisce la scelta guidata con **la settimana a riquadri** (7 giorni × mattina, pomeriggio, sera) più una lista di **orari precisi**, anche più d'uno nello stesso giorno (vedi `reglo-mobile/docs/features/onboarding-allievo.md`). Lato server cambia una cosa sola:

- `STUDENT_RANGE_RULES.maxPerDay` passa da **2 a 4** (`lib/autoscuole/student-availability.ts`): mattina + 14–15 + 16–17 + sera sono quattro intervalli distinti. Il messaggio d'errore cita il limite vero.
- **Formato invariato**: `ranges` era già una lista per giorno (lo schema ne accetta fino a 8 prima della fusione), quindi `student-register`, `first-access/complete`, `me/onboarding` e `PUT me/availability` reggono più fasce per giorno senza altre modifiche. Motore, lista d'attesa e scambi leggono con `rangesForDay`, che non ha limiti di numero.
- **Retrocompatibile**: le app già in giro leggono `rules.maxPerDay` dalla risposta; un giorno con tre o quattro orari salvato dall'app nuova lo mostrano come «un orario preciso» con più rotelle. `days` (le fasce per le app fino al REG-802) non cambia.
- Web: il drawer allievo (`StudentAvailabilitySection`) elenca già tutti gli orari del giorno («8–13, 15–17, 18–21»).
- **Ordine di rilascio**: prima il backend, poi l'app. Con il backend vecchio (limite 2) l'app nuova rispetta il `maxPerDay` che riceve e avvisa («Al massimo 2 orari diversi nello stesso giorno»).

## REG-837 — si chiedono solo a chi prenota liberamente dall'app (4/12/2026)

Regola di Tiziano: le disponibilità non si chiedono all'allievo che non prenota in autonomia.

| «Chi prenota dall'app» per il percorso attivo dell'allievo | Step Disponibilità |
|---|---|
| allievi / entrambi (modalità `open`) | come prima (tabella «fase guide» sopra) |
| solo istruttori, «Disattiva» (`closed`) | **nessuno**, in ogni fase |
| solo istruttori, «Solo eccezioni» (`exceptions`: slot liberato, posti di gruppo, ultimo minuto) | **nessuno**, in ogni fase |

- Il criterio è `studentBooksFreely(policy)` (`student-booking-policy.ts`): solo la modalità `open`. La policy è quella di `studentBookingPolicyForMember` (percorso patente attivo = `licenseCategory`, cascata gruppo autonomo → autoscuola). Blocco e fase (`hold`) non contano.
- `studentAvailabilityStepMode` ha l'input `canBookFreely` (assente = sì); `getStudentAvailabilityStepMode` lo calcola con `loadStudentBookingPolicies`. Da lì si allineano tutti gli ingressi: `onboarding.steps` di `/api/mobile/me`, `POST me/onboarding`, `me/availability/snooze`, `first-access/start` (`due: false`) e `first-access/complete`.
- **Cambio di percorso o di impostazione**: niente stato salvato, `/me` ricalcola ogni volta. Se l'allievo passa a un percorso che prenota (nuovo percorso patente, o il titolare cambia «Chi prenota»), lo step ricompare alla prossima apertura dell'app, bloccante in fase guide. Nessuna notifica. Chi le ha già date non viene mai fermato; Profilo › Disponibilità resta per tutti.
- **Registrazione** (`student-register/check`): `availability` ha in più `due` e `dueByLicense` (una voce per ogni patente che l'allievo può scegliere), calcolati da `signupAvailabilityDue(limits, gruppo dell'istruttore del codice)` in `signup-flow.ts`. `required` è vero solo se si parte dalle guide **e** `due`. L'app nuova salta il passo; le app precedenti ignorano i campi e lo mostrano rimandabile.
- **Casi speciali senza filtro sulle disponibilità** (stessa decisione): «Si è liberato un posto» (`broadcastWaitlistOffer`, `getWaitlistOffers`, `respondWaitlistOffer`), scambi (`autoscuole-swap.actions.ts`) e posti liberi di domani (`communications.ts`) vanno a **tutti** gli allievi idonei. Restano gli altri filtri (policy del canale, patente e mezzo, luogo, guida già presente in quell'orario). Vale anche per le autoscuole aperte a tutti. Negli scambi resta, sempre e senza opzione, il controllo di chi ha già una guida in quell'orario. **Impostazioni tolte dal web** (decisione di Tiziano, 4/12): «A chi» dei posti di domani (`SettingsTab`) e «Modalità notifica» degli scambi (`BookingsTab`), più le due voci uguali nelle impostazioni del gruppo istruttore (`InstructorsTab`: «Destinatari», «Notifica scambio»). I valori `emptySlotNotificationTarget` e `swapNotifyMode` restano nei dati (limits e impostazioni del gruppo) e nelle API, ma nessuno li legge più: niente migrazione.
- Le disponibilità dell'allievo servono ancora a: fascia prioritaria del motore di prenotazione, `slot-matcher` (`instructor-bookings/suggest`), lettura di istruttore e titolare.
- Test: `student-availability.test.ts` (blocco REG-837), `signup-flow.test.ts` (`signupAvailabilityDue`).
