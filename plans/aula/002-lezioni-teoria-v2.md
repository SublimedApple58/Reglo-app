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
  - **Fase 3 (API allievo e push)**:
    - chiave APNs cercata solo in lettura e senza aprire contenuti: nessun `.p8` in `~/Developer`, `~/Documents`,
      `~/Downloads`, `~/Desktop`; niente nel Portachiavi; nessuna variabile APNs negli env locali né fra le 67 di
      Vercel; su EAS c'è la chiave push di Expo, che non si scarica. **APNs resta dietro il flag, spento**;
    - `lib/aula/lesson-qr.ts`: QR che ruota (HMAC su `code + finestra di 30 s`, vale anche la finestra prima), segreto
      `AULA_QR_SECRET` o derivato da `NEXTAUTH_SECRET`; il token è nello snapshot della console (`qr`);
    - `lib/aula/lesson-live.ts`: la lezione vista dall'allievo (theory-live, check-in, push), `icon` = `chapter-N`
      o `lavagna`, `rev` = `{code}.{contatore}`;
    - `lib/aula/lesson-student.ts`: check-in (`present` / `aula_checkin`, `QR_EXPIRED`, `SWITCH_COMPANY`,
      `OTHER_COMPANY`, `IS_QUIZ`, `SESSION_ENDED`, `TOO_EARLY`, `APP_BLOCKED`), `theory-live`, uscita, token della
      Live Activity, «ci sarò» (`ALREADY_STARTED`), ritardatario col QR del quiz (`aula_qr`);
    - `lib/aula/lesson-push.ts` + `lib/push/apns-live-activity.ts`: aggiornamento a ogni cambio di argomento, fine,
      quiz o stato (Live Activity via APNs su HTTP/2 con JWT ES256; Android push di soli dati via Expo), invito al
      quiz. Tutto dopo la risposta (`after`). `sendAutoscuolaPushToUsers` ha `platforms` e `silent`;
    - quiz legato: `AulaLiveState.blockId`, `QuizSession.blockId` nello storico, `linkQuizToLesson` /
      `unlinkQuizFromLesson` nei due avvii del quiz e alla chiusura; un quiz di teoria su un capitolo vale come
      capitolo aperto, quello delle presentazioni del docente no;
    - `appJoinLive` con un codice di lezione → `409 UPDATE_APP`;
    - prossime lezioni con `going`, `recommended` (§3.10: almeno 20 risposte, sotto il 75%, primi 3), `live`;
    - route: `POST /api/autoscuole/aula/lesson/[code]/checkin`, `GET /api/autoscuole/me/theory-live`,
      `POST …/me/theory-live/leave`, `PUT|DELETE …/me/theory-live/activity`,
      `PUT|DELETE …/me/theory-lessons/[blockId]/going`;
    - test: `lesson-student.test.ts` (16), `lesson-push.test.ts` (5), test 1009 aggiornato, guardia delle push con
      la nuova eccezione motivata (`lib/aula/lesson-push.ts`, lista bianca da 9 a 10). Tutta la suite verde, salvo
      le 3 di `student-documents.test.ts` già rotte prima.
  - **Fase 4 (Aula: avvio, sala d'attesa, ripresa)**:
    - `GET /api/aula/lesson/home` (`aulaLessonHome`: lezione aperta + proposta dall'agenda `agendaLessonProposal`,
      blocchi di teoria da 30' prima, i propri prima); lo snapshot ha `lessonStartsAt`, `instructorName`,
      `topic.since`; la `view` ha `path` (dove riaprire);
    - `components/aula-v2/lesson/`: `LessonProvider` (battito, `view` a 1 s, capitolo, secondi per capitolo,
      ripresa dopo refresh, capsula «Lezione ripresa», «aperta in un'altra scheda»), `LessonHero` (card montata,
      passaggio 120/260/280 ms, stati in arrivo / nessuna / in corso / argomento), `StartSheet` («Chi fa la
      lezione?» + «Fine prevista» con `TimePickerInput variant="until"`, lista che scorre oltre 7 istruttori, CTA
      nera), `WaitingRoom` (`/aula/lezione`: QR che ruota, nomi in dissolvenza, «Chiudi la lezione» con conferma),
      `LessonPill` nella testata («Mostra QR»), `LessonScreens`;
    - la presentazione scrive `?slide=N` nell'URL: il refresh torna alla stessa slide;
    - catture a 1440 in `/tmp/hiro-anteprime/lezioni-v2/fase4/` (01–13), flusso vero su dev;
    - **D11 decisa da Tiziano (29/12)**: check-in solo con `studentPhase = TEORIA`, altrimenti `NOT_IN_THEORY` 403
      con messaggio chiaro (`NOT_IN_THEORY_MESSAGE`); col QR del quiz chi non è in teoria gioca ma non diventa
      presente né collegato. Spec 009 §5.12 e §API aggiornate. Test in `lesson-student.test.ts`;
    - **REG-604 approvata**: «Il quiz sta iniziando» parte sempre, senza impostazioni, SOLO ai collegati a quella
      lezione (test: chi è uscito, chi è in un'altra lezione e chi è solo in appello non la ricevono; nessun
      collegato = nessun invio). Motivazione nella guardia aggiornata. Spec 009 tabella notifiche aggiornata;
    - test aula + guardia: 705/705; `tsc` ed `eslint` puliti.
- **In corso (Fase 5):**
  - Fatto all'inizio della fase (commit 30cfcd99): catture della Fase 4 rifatte e affiancate alle anteprime in
    `/tmp/hiro-anteprime/lezioni-v2/fase4/confronto/`, con le correzioni:
    - foglio «Chi fa la lezione?» a 600, X nuda, occupati in fondo, fine al quarto d'ora;
    - `TimePickerInput variant="until"` a colonne larghe sopra il campo, senza OK;
    - sala d'attesa allineata, menu «Lezione» v3, «altra scheda» senza capsula;
    - conferma di chiusura come 05-termina;
    - l'argomento live non si perde tornando alla home, e gli snapshot con `rev` vecchio si scartano.
  - Decisioni di Hiro (29/12): con le lezioni accese niente «Riprendi» nella home (10-v4); «Chiudi la lezione»
    con conferma in sala d'attesa.
  - Passi della Fase 5:
    1. backend: slide viste per capitolo dalla `view`, riepilogo esteso (quiz della lezione, % giuste, migliori 3,
       slide, prossima lezione coi «ci saranno», istruttore e orari), `GET [code]/summary`, Termina che chiude
       prima il quiz aperto e ne salva i risultati;
    2. capsula unita (`LessonCapsule`): quattro stati, cambio della fine (`PATCH ends-at`), riga d'avviso dal
       battito, menu con Mostra QR e Termina;
    3. barra della presentazione: «Quiz su questo argomento», schermo intero a sinistra, capsula `float`;
    4. Termina (conferma 05, con avviso se c'è un quiz aperto) e «Lezione finita» v3 (`/aula/lezione/finita`);
    5. sala del quiz in lezione: «N invitati dalla lezione» (04-A);
    6. test, catture a 1440 affiancate in `fase5/confronto/`, commit.
  - Fatti i passi 1–5 (29/12):
    - `lib/aula/lesson-summary.ts`: riepilogo puro (`buildLessonSummary`) + lettura (`loadLessonSummary`): capitoli
      in ordine di apertura con slide e quiz (% giuste), quiz distinti per inizio + capitolo, migliori 3 per risposte
      giuste («Davide F.»), durata, slide presentate, prossima lezione di teoria coi «ci saranno» (solo senza quiz);
    - slide presentate in Redis `aula:lesson:{code}:slides` (campo `percorso#slide`, scritto da `writeView`);
    - `terminateLesson` chiude prima il quiz aperto e ne salva subito i risultati (`saveAulaResultsToHistory`, già
      idempotente); `GET [code]/summary` (`NOT_ENDED` se è ancora aperta); `GET [code]/ends-at` coi limiti veri;
    - capsula unita in `LessonPill` (14-unita): countdown sulla fine **prevista** (`plannedEndsAt`, perché il server
      allunga `endsAt` a passi di 15'), al minuto, al secondo nell'ultimo; ambra ≤ 10', terracotta nell'ultimo
      minuto e oltre; tocco = `TimePickerInput` con trigger proprio (limiti riletti all'apertura); riga d'avviso
      dal battito (resta ferma fra un battito e l'altro); menu Mostra QR + Termina lezione;
    - conferma «Terminare la lezione?» nel provider (`TerminateSheet`), così vale anche in presentazione;
    - barra della presentazione: a sinistra dove · (Fonti, Temi in lezione) · Quiz su questo argomento · schermo
      intero; a destra capsula `float` + Esci (fuori lezione Fonti e Temi restano a destra);
    - «Lezione finita» v3 su `/aula/lezione/finita?code=…` (`LessonFinished`), coppa 3D copiata dal mobile in
      `public/images/3d/trofeo-3d.png`, festa da `public/images/v2/3d/festa@2x.png`;
    - console del quiz in lezione: «Il quiz arriva sui telefoni» e «N in classe · M invitati dalla lezione».
    - test: 2 nuovi su «Lezione finita» (con e senza quiz) + aggiornato quello dei secondi. Aula 703/703.
- **Staging:** il via di Hiro c'è, ma solo a fine Fase 5, col flusso avvio → Termina verificato:
  `migrate:staging` additivo, verifica del deploy vero, Aula di oggi intatta.
- **Disco:** circa 0,8–1 GB liberi il 29/12 (tolta la `.next` di `reg-1005`, già in prod; macOS aveva svuotato la
  cache di Playwright, reinstallato solo `chromium-headless-shell`); niente build di produzione in locale; a fine lavoro cancellare `.next` e le catture
  vecchie.
- Passo 6 fatto: 13 catture a 1440 (countdown vero: ultimi 10', ultimo minuto, 4 min oltre) e 11 confronti in
  `/tmp/hiro-anteprime/lezioni-v2/fase5/confronto/`; corretti: «Lezione» nella capsula in presentazione, testo grigio
  nel foglio Termina, titolo di «Lezione finita» allineato. «Prossima lezione» e la variante coi quiz non si vedono
  su dev (nessun blocco futuro, nessun allievo dall'app): coperte dai test.
- **Fase 5 su staging (29/12, 02:30):** commit 1e0f4dd2 spinto in fast-forward su `staging`, migrazione
  `20261229100000_theory_lessons_v2` applicata su staging (unica mancante), deploy Vercel `success`; route nuove
  presenti (401 senza sessione); Aula di oggi controllata in sola lettura col titolare del seed (home, argomento,
  presentazione, foglio quiz, API lezioni 200, nessun 5xx). Catture in `fase5/staging/`.
- **Invii su staging (29/12, 02:45, richiesta di Tiziano):** controllato in sola lettura il DB di staging: 155 utenti,
  129 con email di prova, 26 su domini veri di cui 23 `*.reglo.local` e 3 su domini veri (2 titolari, 1 allievo);
  90 telefoni, 80 col prefisso del seed ma tutti in forma di cellulare italiano (non si può escludere che qualcuno
  sia vero); 45 autoscuole, 2 coi nomi di clienti veri; 1 solo dispositivo push, di un utente di prova. Quindi caso
  (3): aperte SOLO push e Live Activity (`pushSendsDisabled()`, commit 163b474c su staging), mail/SMS/WhatsApp
  restano chiusi. Le build di sviluppo hanno `aps-environment = development` → su staging serve `APNS_ENV=sandbox`.
- **Fase 6 fatta (29/12):**
  - agenda: blocco «Teoria · N» (`goingCount` nel bootstrap); pannello con «Ci saranno» (vista coi nomi),
    «Presenti» spenta con «Dalle HH:MM» prima della finestra; appello 06-C in `TheoryRollCall.tsx` (In aula con
    ora e «N · col QR», «Hanno detto «ci sarò»» con «Segna tutti e N», «Altri allievi in teoria» con ricerca),
    gruppi fissati all'apertura, riletto ogni 10 s (chi entra arriva spuntato, se non l'hai toccato), salvataggio
    delle presenze per differenza (`PUT { add, remove }`) e del resto con `updateInstructorBlock`;
  - `GET attendance` con `going`, `live`, `opensAt`; origine `aula_checkin` non più schiacciata su `manual`;
  - temi trattati: `:slides` tiene tema e prima volta; a «Termina» `loadCovered` → `aulaTopics` sul blocco
    (migrazione additiva `20261229200000_theory_lesson_topics`, applicata su dev);
  - lezioni seguite (app e scheda): `topics` + `presence`; scheda allievo 09 con origine a destra e
    `theoryNoShows`;
  - browser 08-B: quiz in lezione con «Come ti chiami?» e la nota sull'app (`snapshot.inLesson`); codice di lezione
    → quiz aperto della lezione, altrimenti `LessonOnApp`;
  - doc: `docs/features/lezioni-teoria-v2.md` (nuovo), note in `presenze-teoria`, `lezione-teorica`, `reglo-aula`,
    INDEX, impact-map; test `tests/unit/aula/lesson-topics.test.ts`, `tests/unit/app/app-env.test.ts`.
    Unit 3104/3105 (fallisce solo il test della foto del Portale, estraneo).
- **Fase 7 fatta (29/12):** `lib/autoscuole/theory-lesson-reminders.ts` (sera prima, 2 h prima, ripasso, persa;
  annullata e spostata dalle azioni dell'agenda, dopo la risposta), sotto-task `theoryLessonReminders` nel cron
  dietro `THEORY_V2_REMINDERS = false` (prova a secco nei log), registro con `blockId` + `startsAt`. Nessun deploy di
  Trigger. In più, richiesta della chat mobile: `quiz.joined` in `GET me/theory-live` (test in lesson-student).
  Test `tests/unit/autoscuole/theory-lesson-reminders.test.ts` (7).
- **Fase 8 fatta (29/12, ~03:15):** `origin/staging` senza commit nuovi; migrazione `20261229200000_theory_lesson_topics`
  applicata su staging; push 163b474c..848b0778, Vercel `success`. QA a 1440 col titolare del seed su una lezione di
  prova (Chiara Marino, 3 «ci sarò», 1 check-in), poi cancellata: agenda, pannello con «Ci saranno», elenco dei
  nomi, appello 06-C. Catture in `/tmp/hiro-anteprime/lezioni-v2/finale/`. Unico errore in console: il refresh della
  sessione auth interrotto dalla navigazione (già visto in Fase 5). `.next` cancellata, dev server spento.
- **Da fare per la produzione (solo col via di Tiziano):** cherry-pick dei commit del task su `origin/main`,
  `migrate:prod` (2 migrazioni additive), poi web, poi `trigger:deploy:prod` (promemoria spenti = prova a secco),
  poi un secondo deploy di Trigger con `THEORY_V2_REMINDERS = true` dopo un giorno di log. Il mobile deve gestire i
  `kind` nuovi (`theory_lesson_*`) in `NotificationOverlay` e nell'inbox.
- **Correzioni del 29/12 (giorno), IN PAUSA alle ~12:35 (Tiziano chiude il Mac):**
  - **Su staging** (5b8ea286 build morta per OOM di Vercel, non codice; b8c16a1c `success`):
    - tre puntini su ogni bottone d'attesa di Aula (`components/aula-v2/useWait.ts`, `BusyLabel.tsx`);
    - «Ci saranno» solo su lezioni non finite (`lib/autoscuole/theory-lesson-ended.ts`);
    - Aula sempre allineata all'agenda: rilettura all'ingresso, a visibilità/focus e ogni 30 s, skeleton se il prefetch è vecchio;
    - misura dei tempi con `Server-Timing` + log `[aula-timing]` sulle route start / start-now.
  - **Verificato su staging (istruttore@reglo.it):**
    - «Avvia la lezione»: puntini fissi dal clic all'arrivo, 1227 ms (43 campioni su 43); «Inizia la lezione»: puntini, 273 ms;
    - cattura `/tmp/hiro-anteprime/lezioni-v2/fix-29-12/01-inizia-lezione-puntini.png`;
    - lezione di prova TBAMPS chiusa e blocco cancellato.
    - NB: col titolare risulta aperta 9Y8Q3H (Paolo Esposito, lezione in agenda): non è nostra, non toccata.
  - **Tempi di «Inizia lezione»:**
    - la route start-now sul server fa ~95–105 ms in tutto: auth ~20, transazione DB ~32, round-trip Redis da 2–9 ms l'uno, istruttore letto due volte (~5 ms ciascuna);
    - al client la risposta arriva in ~260–300 ms, ma i puntini durano ~1,2 s;
    - **la causa sembra il caricamento della pagina `/aula/lezione`** (RSC dinamica: `pageContext` + `currentLesson`), non la route.
    - Ottimizzazioni ancora da fare:
      - prefetch di `/aula/lezione` all'apertura del foglio d'avvio, oppure render della sala d'attesa dallo snapshot senza ripassare dal server;
      - lato route (guadagno ~10 ms): nome dell'istruttore preso da `resolveInstructor`, lettura Redis e istruttore in parallelo.
    - Il «dopo» non è ancora misurato.
  - **Codice al posto del QR (commit locale WIP, NON su staging):**
    - fatto:
      - `lesson-qr.ts` (`pin` di 6 caratteri, alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, stessa finestra di 30 s del QR + quella prima);
      - `checkInWithPin` in `lesson-student.ts` (stessi controlli, `admit` condiviso col QR, `already`, limite di 5 errori in 5 min → 429);
      - route `POST /api/autoscuole/aula/lesson/checkin-code`;
      - codice sotto il QR in `WaitingRoom.tsx` (48 px, «K7M 4QX», dissolvenza 240 ms);
      - test di Aula 712/712, tsc pulito.
    - Manca:
      - eslint sui file nuovi;
      - doc della feature;
      - fetch + merge `origin/staging`, ship, verifica del deploy, cattura 1440 della sala d'attesa col codice (HIRO_SHOT);
      - SPEC per il mobile (contratto già dato a Hiro).
  - **In coda (rilascio a parte):** lezione avviata al volo (`origin: "aula"`) senza nessun allievo entrato non deve
    lasciare traccia in agenda alla chiusura. La strada prevista è che, alla chiusura (Termina, chiusura forzata/timeout,
    cancellazione dalla scheda agenda), il blocco si cancelli se è `origin: "aula"`, non ha presenze né check-in (anche
    usciti) né join del quiz.
    - Le lezioni che erano già in agenda non si toccano mai.
    - A Hiro vanno date prima 3-4 righe sulla strada scelta.
- **Ripresa del 29/12 pomeriggio:**
  - codice al posto del QR **su staging** (8e12cac2), cattura `fix-29-12/02-sala-attesa-codice.png`, SPEC data a Hiro;
  - avvio più rapido **su staging** (dea1cb8c): 1227 → 317–408 ms clic→sala d'attesa;
  - lezioni al volo senza allievi (`leftNoTrace` in `closeLesson`): fatto, ship in corso.
- **Prossimo passo:** verifica su staging delle lezioni al volo vuote, poi prova di Tiziano su staging; prod solo col suo via.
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
  - **Live Activity**: invio APNs pronto ma spento. Si accende con `LIVE_ACTIVITY_PUSH_ENABLED=1` **e** la chiave
    (`APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`; facoltativi `APNS_BUNDLE_ID`, `APNS_ENV=sandbox`). Spento, scrive
    una riga di prova a secco, senza token né contenuti.
  - **Android**: push di soli dati via Expo (`theory_live_update` / `theory_live_end`), dietro
    `THEORY_LIVE_ANDROID_PUSH=1`, spento finché l'app con la notifica fissa non è in giro: una push senza titolo a
    un'app che non la conosce non deve mai arrivare.
  - **Invito al quiz**: con la Live Activity spenta, push normale «Il quiz sta iniziando» (`aula_quiz_started`) a
    tutti i collegati, subito e non da Trigger. Passa da `sendAutoscuolaPushToUsers` (eccezione motivata nella
    guardia di REG-604): è stato della lezione, non una comunicazione da configurare.
  - **Check-in**: chi è già collegato a quella lezione rientra senza token (riapertura dell'app). Il codice scritto
    a mano porta solo al quiz. D11 (Tiziano 29/12): solo chi è in fase Teoria, gli altri `NOT_IN_THEORY`.
  - **Fase 4**: con le lezioni accese la home di Aula non mostra più «Riprendi» (anteprima 10-v4 approvata): da
    confermare con Tiziano se gli manca. «Chiudi la lezione» nella sala d'attesa = termina dopo una conferma (la
    schermata «Lezione finita» arriva in Fase 5). «Disponibile per tutto il giorno» prima delle 17, «per tutta la
    sera» dopo. Il titolare che fa lezione lui stesso vede «Avvia la lezione» senza nome.
  - **Pagina web `aula-live` con un codice di lezione**: oggi risponde «sessione non trovata»; la pagina «Apri l'app»
    (08-B) arriva nella Fase 6.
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
  - Fase 3: `lib/aula/{lesson-qr,lesson-live,lesson-student,lesson-push}.ts`, `lib/push/apns-live-activity.ts`,
    `lib/aula/{lesson-session,lesson-state,live-app,live-state,live-history}.ts`, `lib/autoscuole/push.ts`,
    `lib/autoscuole/theory-attendance.ts`, `lib/actions/{aula,aula-decks,theory-attendance}.actions.ts`,
    `app/api/autoscuole/aula/lesson/**`, `app/api/autoscuole/me/theory-live/**`,
    `app/api/autoscuole/me/theory-lessons/[blockId]/going/`, `tests/unit/aula/{lesson-student,lesson-push}.test.ts`,
    `tests/unit/aula/{fake-lesson-db.ts,lesson-session.test.ts}`, `tests/unit/autoscuole/notify-guard.test.ts`,
    `tests/integration/autoscuole/reg1009-theory-lessons-student.test.ts`.
  - Fase 4: `lib/aula/{lesson-state,lesson-schemas,lesson-session,lesson-student}.ts`, `app/api/aula/lesson/home/`,
    `app/[locale]/aula/{layout.tsx,lezione/}`, `components/aula-v2/{Home,Present,Shell}.tsx`,
    `components/aula-v2/lesson/**`, `components/ui/time-picker.tsx`,
    `tests/unit/aula/{fake-lesson-db.ts,lesson-session,lesson-student,lesson-push}.test.ts`,
    `tests/unit/autoscuole/notify-guard.test.ts`; fuori dal repo la spec `plans/allievi/009-…` (§5.12, notifiche, API).
