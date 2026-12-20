# Instructor Clusters

## What it does
Group instructors with shared settings, student assignment, autonomous booking mode, availability mode.

## Key files
- `lib/autoscuole/instructor-clusters.ts` — cluster logic, settings parsing
- `lib/actions/autoscuole-settings.actions.ts` — instructor CRUD, cluster config
- `app/api/autoscuole/instructor-settings/route.ts` — mobile settings API

## Key functions
- `parseInstructorSettings()` — parse JSON settings from `AutoscuolaInstructor.settings`
- `isStudentInManualFullCluster()` — check if student's instructor uses manual_full mode
- `buildCompanyBookingDefaults()` — company-wide booking defaults

## Settings fields (JSON on AutoscuolaInstructor.settings)
- `availabilityMode`: "default" | "publication"
- `autonomousMode`: boolean — enables student self-booking
- `weeklyAbsenceEnabled`: boolean
- `bookingSlotDurations`: number[] (30, 45, 60, 90, 120)
- `roundedHoursOnly`: boolean
- `appBookingActors`: who can book
- `bookingCutoffTime`: minutes from midnight
- `weeklyBookingLimit`: max per week
- `restrictedTimeRange` («Riempi le fasce più vuote»): **priorità morbida**, non un divieto — se le disponibilità dell'allievo in quel giorno toccano la fascia, l'app mostra solo gli slot dentro la fascia quando ce ne sono, altrimenti tutti (`lib/autoscuole/restricted-window.ts`, per giorno dal REG-802)
- Lesson policy limits per type

## DB models
- `AutoscuolaInstructor` — autonomousMode flag, settings JSON, **inviteCode** (6 char, unique)
- `CompanyMember` — assignedInstructorId (student-to-instructor link)
- `AutoscuolaInstructorBlock` — unavailability blocks (recurrenceGroupId for recurring)

## Instructor invite code
Codice personale a 6 caratteri (`AutoscuolaInstructor.inviteCode`, charset senza 0/O/1/I): un allievo che si registra con questo codice (campo unico "Codice di invito" in signup, condiviso con `Company.inviteCode`) viene iscritto all'autoscuola **e assegnato all'istruttore** (`assignedInstructorId` settato nella stessa transazione di `student-register`).
- **Lookup company-first** in `app/api/mobile/auth/student-register/route.ts`: prima `Company.inviteCode`, poi `AutoscuolaInstructor.inviteCode`. Il codice istruttore è accettato **solo se** `status=active && autonomousMode=true`, altrimenti 404 "Codice di invito non valido" (stesso errore di codice inesistente).
- **Unicità cross-tabella** garantita alla generazione: `lib/autoscuole/invite-codes.ts` (`generateInstructorInviteCode`, `ensureInstructorInviteCode` race-safe con updateMany+retry P2002, check su Company) e check speculare in `getCompanyInviteCode`.
- **Esposizione**: GET `/api/autoscuole/instructor-settings` restituisce `inviteCode` (lazy-gen se mancante); mobile lo mostra in "Il mio gruppo" (solo se autonomo); web lo mostra al titolare nel tab "Gestione autonoma" dell'hub istruttore (riga codice + Copia, `InstructorsTab.tsx`).
- **Dialog "Chiave di accesso" (REG-407, 2026-09-15)**: in Allievi (icona chiave nella toolbar) il titolare vede `Company.inviteCode` e, sotto, le chiavi degli istruttori autonomi. Componente `components/pages/Autoscuole/dialogs/InviteCodeDialog.tsx`, replica 1:1 del prototipo `Chiave di accesso.html` (Ruzzu): chiave 3D `public/images/3d/chiave-3d.png`, riga codice + Copia, card "QR per gli allievi" col foglio A4 `public/file/reglo-scarica-app.pdf` (miniatura = apri, bottone PDF = download "Reglo - Scarica l'app.pdf"; QR miniatura in `public/images/chiave-accesso/`) e nota gialla "Note sulla distribuzione". Le chiavi dei singoli istruttori NON sono nel dialog (scelta di Tiziano, 2026-09-15): se esistono istruttori autonomi con chiave compare solo la nota cliccabile "Per consultare le chiavi dei singoli istruttori vai nella sezione Istruttori", che chiude il dialog e porta a Impostazioni → Istruttori; la chiave si vede nella scheda Codice del dettaglio istruttore. e2e: `tests/e2e/invite-code.auth.spec.ts`.
- **Card QR (REG-451)**: lo stesso codice è nel QR della card stampabile (scheda Codice dell'istruttore) e associa un allievo GIÀ registrato a qualsiasi istruttore attivo — vedi [instructor-qr-link.md](instructor-qr-link.md).
- **Backfill**: `scripts/backfill-instructor-invite-codes.ts` (tutti gli istruttori, anche non autonomi — il codice resta inerte finché non sono autonomi). Run: `DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node scripts/backfill-instructor-invite-codes.ts` (prod: `.env.prod`). Già eseguito su dev (2026-06-12).

## Connected features
- **Availability** — availabilityMode controls publication vs default
- **Booking Engine** — governance, durations, actors, limits
- **Swaps** — cluster mode affects swap eligibility
- **Communications** — cluster mode affects reminder behavior
- **Repositioning** — respects cluster constraints when finding slots

## Web UI — hub "Gestisci" (redesign 2026-07-12)
`tabs/InstructorsTab.tsx` riscritto sul nuovo proto: lista flat (nome + riepilogo disponibilità + link Gestisci) → vista dettaglio inline con back, swatch colore (palette 16 tinte, colori già presi disabilitati) e 3 tab: **Disponibilità** (modalità predefinita/pubblicazione + planner Predefinito/Calendario con override giornalieri via `setDailyAvailabilityOverride`/`setRecurringAvailabilityOverride`; in publication mode rende `InstructorPublicationEditor`), **Malattia** (form + lista "Assenze registrate" via `listInstructorSickLeaves`/`deleteInstructorSickLeave`, blocchi reason `sick_leave` raggruppati per contiguità), **Gestione autonoma** (ex drawer cluster, ora AUTO-SAVE per controllo: i settings vengono sempre salvati come oggetto COMPLETO perché `updateAutoscuolaInstructor` RIMPIAZZA il JSON; `assignStudentIds` inviato solo quando cambia la lista; il toggle autonoma OFF non svuota più le assegnazioni). Governance a segmented Autoscuola/Sì/No (tri-state ↔ undefined/true/false nei settings). "Parco Allievi": overlay a bolle esagonali (parallasse + lente) per vedere e togliere gli allievi assegnati; dal piano 004 fase 10 (20/12/2026, `ParcoAllievi` in `instructors-v2/AutonomaTab.tsx`) fondo bianco, bolle `StudentAvatar` (tinte degli avatar, foto se c'è), bolla scelta con l'anello nero e le altre attenuate, scheda con «Togli a <nome>» / «Assegna di nuovo» (bottone secondario), e il «+» apre il pannello «Assegna allievi» della scheda (scelta multipla, «Assegna N allievi»), sopra il Parco da cima a fondo (`SidePanel` con `top=0`, `z=90`); Escape chiude prima il pannello, poi la scheda, poi il Parco. Il componente importa le server action direttamente (self-contained); da `AutoscuoleResourcesPage` riceve solo instructors/weeklyAvailability + setter, invito e colore.
