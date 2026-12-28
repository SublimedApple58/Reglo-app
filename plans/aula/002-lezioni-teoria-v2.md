# Lezioni di teoria v2 — web e backend (piano tecnico)

Spec di prodotto approvata: `~/Developer/reglo/plans/allievi/009-lezioni-teoria-v2-prodotto.md` (§3–§7, revisione
R0–R8, «Scelte di Tiziano» dal primo al quinto giro). Anteprime approvate, fonte di verità 1:1:
`/tmp/hiro-anteprime/lezioni-v2/web/` (v3 per avvio/menu/fine, v4 per 10 e 13, v5 per la 11, v6 per 12/14/15/16,
più le scelte v2 per 02, 04-A, 06-C, 07-A, 08-B e 09).
Branch `feat/lezioni-teoria-v2` (da `origin/staging` 9da3d35b), worktree `reglo-worktrees/lezioni-v2`.
Linear: non c'è un task dedicato (REG-1006, REG-1009 e REG-1010 sono già in prod e sono la base).

## Obiettivo
Lezione di teoria «vera» in Aula: avvio (dall'agenda o al volo), sala d'attesa col QR che ruota, check-in
dall'app = presenza, argomento live col tempo per capitolo, fine prevista con countdown e allungamento solo dopo,
quiz legato alla lezione, «Termina» con «Lezione finita». Lato allievo: «ci sarò», `theory-live` con `topic`,
`endsAt` e `rev`, e la push di aggiornamento per Live Activity e Android. Lato staff web: «ci saranno», appello
precompilato e a differenza. Promemoria Trigger per ultimi, spenti.

Priorità: fluidità, poi esperienza, poi design 1:1 con le anteprime.
Regole UI:
- una sola CTA piena per vista;
- skeleton totale con una dissolvenza di 240 ms;
- niente `useReducedMotion`;
- il lime solo dal token, mai a contatto col nero;
- niente testi superflui.

## Fasi
1. **Fondamenta dati e regole server.**
   - Migrazione additiva:
     - `AutoscuolaTheoryRsvp`;
     - sul blocco `aulaStartedAt`, `aulaEndedAt`, `attendanceTakenAt`, `topicSource`, `chapterSecs`, `origin`;
     - `QuizSession.blockId`;
     - `AutoscuolaMessageLog.blockId`.
   - Codici di Aula in un solo spazio, con `SET NX` e il generatore corretto.
   - Helper comune per i conflitti dell'istruttore e per «disponibile fino a».
   - D3 (presenze da 30' prima) controllata sul server.
   - PUT dell'appello a differenza (`add`/`remove`), compatibile con il corpo di oggi.
   - Test unitari.
2. **Sessione della lezione (backend).**
   - Stato Redis `aula:lesson:{code}`, avvio dall'agenda e `start-now` (lock per istruttore, `requestId`),
     `instructors-now`.
   - Fine prevista, `PATCH ends-at`, heartbeat:
     - allungamento dopo la fine;
     - permesso della console;
     - `view`;
     - secondi per capitolo.
   - Segnale del capitolo (`topic`), `GET lesson/current`, «Termina», chiusura forzata alla lettura, `rev` della
     sessione.
   - Test sulle regole di durata e su tutti i casi limite di §7.
3. **API allievo e push.**
   - Check-in col QR che ruota (HMAC a finestre di 30 s), che restituisce `topic` ed `endsAt`.
   - `GET /me/theory-live` (`?rev=` → 204), `leave`.
   - «Ci sarò» (`PUT`/`DELETE going`), con `going` e `recommended` nelle prossime lezioni.
   - Quiz con `blockId` e invito ai collegati.
   - Push di aggiornamento Android (dati) e iOS Live Activity: registrazione del token, invio APNs `liveactivity`
     con `topic` ed `endsAt`, che resta spento se manca la chiave.
   - La vecchia `join` con un codice di lezione risponde `409 UPDATE_APP`.
   - Test di integrazione.
4. **Aula: avvio e sala d'attesa.**
   - Card protagonista con il passaggio a card montata: lezione in arrivo, «Avvia una lezione», in corso,
     argomento live.
   - Foglio «Chi fa la lezione?» con «Fine prevista».
   - Sala d'attesa v2: QR che ruota, nomi in dissolvenza.
   - Ripresa dopo un refresh, «aperta in un'altra scheda».
5. **Aula: lezione in corso e fine.**
   - **Capsula unita** «Lezione · N in aula ⌄ | countdown» (scelta di Tiziano del 29/12), 1:1 con `14-unita-1-normale`
     e `14-unita-2-sforamento`: menu (Mostra QR, Termina) a sinistra, countdown dentro la stessa capsula a destra,
     nella testata e nella barra della presentazione, mai sopra le slide:
     - quattro stati;
     - cambio della fine dal countdown;
     - riga d'avviso del conflitto.
   - Scorciatoia «Quiz su questo argomento», quiz legato alla lezione (04-A).
   - «Termina» e «Lezione finita» v3 (trofeo 3D del mobile in `public/images/3d/`).
6. **Web staff.**
   - «Ci saranno · N» nel pannello e sul blocco (07-A).
   - Appello C precompilato, a differenza e aggiornato ogni 10 s (06-C).
   - `aula-live` dal browser (08-B).
   - Origine delle presenze nella scheda allievo (09).
   - Docs: `reglo-aula`, `lezione-teorica`, `presenze-teoria`, INDEX, impact-map.
7. **Promemoria Trigger, solo codice.**
   - Sotto-task in `autoscuole-reminders` dietro `THEORY_V2_REMINDERS = false`, con la prova a secco nei log.
   - Annullata e spostata partono subito dall'azione.
   - **Nessun deploy di Trigger**: va in prod, quindi parte solo col via di Tiziano, dopo aver controllato lo
     schema di prod.
8. **Staging e QA.**
   - `merge origin/staging`, ship, `migrate:staging`, controllo del deploy vero.
   - QA a 1440 con Playwright su staging.
   - Catture finali affiancate alle anteprime in `/tmp/hiro-anteprime/lezioni-v2/finale/`.
   - Prod solo col via di Tiziano.

## Stato
- **Fatto:**
  - Worktree, `pnpm install`, env collegati, ricognizione del codice, piano.
  - **Capsula unita approvata da Tiziano (29/12)**: nella Fase 5 una sola capsula «Lezione + countdown», 1:1 con
    `14-unita-*`, con gli stati già approvati (grigio, ambra tenue negli ultimi 10', terracotta tenue nell'ultimo
    minuto, poi «N min oltre»), senza lampeggi. Spec 009 §7 aggiornata.
  - **Fase 1 (fondamenta)**, commit 5777aa10: migrazione `20261229100000_theory_lessons_v2` (applicata a mano sul DB
    dev), codici di Aula unici (`claimJoinCode`), `lib/autoscuole/instructor-commitments.ts`, D3 sul server, PUT
    dell'appello a differenza, Redis finto `tests/unit/aula/fake-redis.ts`.
  - **Fase 2 (sessione della lezione)**:
    - `lib/aula/lesson-timing.ts` (puro): limiti della fine all'avvio (30' … min(prossimo impegno, +2 h)) e al cambio
      (+5' … idem), allungamento di 15' solo dopo la fine (recupera i buchi, fermo al prossimo impegno, tetto fine
      prevista + 2 h), chiusura forzata, fine scritta a «Termina» / chiusura forzata, argomento finale, secondi
      accreditabili, finestra dell'avviso;
    - `lib/aula/lesson-state.ts` (Redis): `aula:lesson:{code}` + `:rev :view :beat :secsAt :chapterSecs
      :chapterFirst :present :console :closing`, `aula:lesson:block:{id}`, `aula:lesson:req:{requestId}`,
      `aula:teacher:{userId}`, `aula:student:{userId}`; TTL che segue la fine (non più 6 h fisse);
      `connectStudent` / `disconnectStudent` già pronti per il check-in della Fase 3;
    - `lib/aula/lesson-session.ts`: `instructorsNow`, `startAgendaLesson`, `startLessonNow` (transazione con
      `pg_advisory_xact_lock` per istruttore, idempotenza con `requestId`), `heartbeat` (console, secondi,
      allungamento con update condizionato, riga d'avviso), `setLessonView`, `takeLessonConsole`,
      `signalLessonChapter`, `patchLessonEndsAt`, `terminateLesson` con riepilogo, `currentLesson`, chiusura forzata
      alla lettura, `syncLessonFromAgenda`, `endLessonForDeletedBlock`;
    - route `app/api/aula/lesson/`: `GET current`, `GET instructors-now`, `POST start`, `POST start-now`,
      `POST [code]/heartbeat`, `PUT [code]/view`, `POST [code]/chapter`, `POST [code]/console`,
      `PATCH [code]/ends-at`, `POST [code]/end`; involucro `lib/aula/lesson-http.ts`, corpi `lib/aula/lesson-schemas.ts`;
    - agenda: `updateInstructorBlock` scrive `topicSource` (`chosen` / null) e riallinea la lezione aperta
      (argomento e fine); `deleteInstructorBlock` chiude la sessione aperta;
    - test: `tests/unit/aula/lesson-timing.test.ts` (25), `lesson-session.test.ts` (30, Redis finto + DB in memoria
      `fake-lesson-db.ts`). Unit 3067/3067, `tsc` e `eslint` puliti sui file toccati.
- **In corso:** niente (fine Fase 2).
- **Prossimo passo (Fase 3):** prima cercare la chiave APNs già esistente (Portachiavi, env di Vercel, account
  EAS/Expo). Poi `POST /api/aula/lesson/{code}/checkin` (QR HMAC a finestre di 30 s → presenza `aula_checkin` +
  `connectStudent`, risposta `{ blockId, title, topic, endsAt, instructor }`), `GET /me/theory-live` con `?rev=` → 204,
  `POST /me/theory-live/leave`. La push di aggiornamento parte da un solo punto: `patchLessonState` (ogni cambio di
  `topic` / `endsAt`). Se la chiave manca: parte Expo pronta, APNs dietro un flag, e la lista esatta di cosa serve
  da Tiziano.
- **Decisioni:**
  - **Polling, non real-time** (R0).
  - **`rev`** = contatore Redis `INCR` (`aula:lesson:{code}:rev`) a ogni cambio di argomento, fine, quiz o stato. La
    `view`, il battito e i secondi stanno in chiavi a parte: non toccano `rev` né sovrascrivono lo stato.
  - **Stati della sessione: solo `RUNNING` ed `ENDED`.** La sala d'attesa è una `view` (`kind: "waiting"`), non uno
    stato: l'avvio mette la lezione «in corso» (secondo giro). La `view` iniziale è `waiting`.
  - **«Avvia lezione» da 30' prima** (`attendanceOpensAt`, come D3), non dai 15' di `AULA_PROPOSAL_LEAD_MS`, che
    resta solo per il vecchio QR.
  - **Chiusura forzata** = 30' dopo il più tardi tra la fine del momento e l'ultimo battito; tetto fine prevista +
    2 h + 30'. Prima della fine prevista una console sparita non chiude la lezione.
  - **«Termina» su una lezione dell'agenda**: mai sotto la fine prevista, ma l'allungamento non usato si toglie
    (il posto torna prenotabile). Su `origin = aula`: l'ora vera, almeno 15'. Sempre entro il prossimo impegno.
  - **Riga d'avviso del conflitto**: da 10' prima della fine, per un impegno che inizia entro 30' dalla fine (o
    dentro lo sforamento). Il DB si guarda solo da quella soglia: prima il battito non fa query.
  - **Secondi per capitolo**: la console manda i secondi in primo piano per capitolo e il server ne accredita al
    massimo il tempo reale dall'ultimo accredito. In background l'accredito si sposta senza contare niente.
  - **`instructors-now`** aggiunge `endsAtRange { min, max }` per istruttore: il campo «Fino alle…» usa i limiti
    del server.
  - **Il capitolo si segnala anche col numero** (`chapterNumber`), perché Aula ragiona per `/aula/presenta/{n}`.
  - **Quiz dentro la lezione** (`quizCode`, chiusura del quiz a «Termina»): Fasi 3 e 5.
  - **Live Activity**: nel codice non c'è niente di APNs. Chiave da cercare e, se manca, chiedere a Tiziano nella
    Fase 3, senza bloccare il lavoro.
  - Android: push solo dati via Expo, con `topic` ed `endsAt`.
  - **Su staging gli invii esterni non partono**: le push si verificano dai log.
  - D3 in creazione: con una lezione futura i presenti scelti **non si scrivono** e non c'è errore. Nella
    Fase 6 la UI spegne la riga «Presenti» con «Dalle HH:MM».
- **File toccati:**
  - Fase 1: `prisma/schema.prisma`, `prisma/migrations/20261229100000_theory_lessons_v2/`, `lib/aula/live-state.ts`,
    `lib/actions/aula.actions.ts`, `lib/actions/aula-decks.actions.ts`, `lib/autoscuole/instructor-commitments.ts`,
    `lib/autoscuole/theory-attendance.ts`, `lib/actions/theory-attendance.actions.ts`,
    `lib/actions/autoscuole.actions.ts`, `app/api/autoscuole/theory-lessons/[blockId]/attendance/route.ts`,
    `tests/unit/aula/{fake-redis.ts,join-codes.test.ts,aula-decks-actions.test.ts}`,
    `tests/unit/theory-lessons-v2-foundations.test.ts`.
  - Fase 2: `lib/aula/{lesson-timing,lesson-state,lesson-session,lesson-http,lesson-schemas}.ts`,
    `app/api/aula/lesson/**`, `lib/actions/autoscuole.actions.ts`,
    `tests/unit/aula/{lesson-timing.test.ts,lesson-session.test.ts,fake-lesson-db.ts}`.
