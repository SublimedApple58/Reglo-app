# REG-975 — Sala quiz: i quiz dell'app dai PC dell'autoscuola

Branch `feat/quiz-web-sala` · worktree `reglo-worktrees/quiz-web-sala` · scope web + backend (`reglo/`), mobile solo in lettura.

## Obiettivo

Una pagina pubblica, isolata dal resto della web app, che trasforma un PC della sala quiz in una postazione legata per sempre a un'autoscuola. Chi si siede ci fa i quiz in anonimo, oppure collega il proprio profilo in pochi secondi: i quiz finiscono nel suo profilo (li ritrova in app) e la postazione mostra i suoi progressi. A fine sessione la postazione torna libera (esci + uscita automatica per inattività). I quiz si comportano come nell'app: stesse API, stessa logica, stessi dati.

## Ricognizione (cosa c'è già)

- **Logica quiz**: `lib/actions/autoscuole-quiz.actions.ts` (1.611 righe, 14 action: capitoli, sessioni, risposte, chiusura, risultato, statistiche, schede capitolo, schede d'esame) + `lib/autoscuole/quiz-engine.ts`. Tutte risolvono l'allievo con `requireServiceAccess("AUTOSCUOLE")` → cookie web o `Bearer` mobile. Le rotte `app/api/autoscuole/quiz/*` sono wrapper sottili.
- **App di oggi** (master = ui-v2): `AllievoTheoryHomeScreen` (Continua a studiare, Simulazione = schede d'esame, Esercitazione 30 domande, Ripassa i tuoi errori, Accuratezza / Quiz fatti / Argomenti, conto alla rovescia esame, Da migliorare) → `TopicListScreen` → `SchedaGridScreen` → `ExamSchedeListScreen` → `QuizSessionScreen` → `QuizResultsScreen` (+ spiegazione). Il doc `quiz-theory.md` è indietro (non parla di schede): lo aggiorno a fine lavoro.
- **Accesso ai quiz**: niente più `quizEnabled`; vale il modulo Teoria (`phasesEnabled` contiene `TEORIA`, `quizSeats`) e per l'allievo `CompanyMember.quizSeatGrantedAt` (`hasQuizAccess`). Vedi `docs/features/student-phase.md`.
- **Rotte pubbliche con codice**: `app/[locale]/aula-live/[code]` + `app/api/aula/live/[code]/*` + `publicRoutes` in `lib/constants` → stesso schema per `/sala-quiz`.
- **Altro da riusare**: `qrcode.react` (già usato in `instructor-qr`), `sendAutoscuolaPushToUsers` (`lib/autoscuole/push.ts`, già no-op su staging), invio email (`email/index.ts`), cache Redis quiz (`AUTOSCUOLE_CACHE_SEGMENTS.QUIZ`), login per telefono (`lib/users/login-phone`).

## Analisi prodotto, punto per punto

**1. Fissa o configurabile?** Configurabile per autoscuola, senza un interruttore in più: la sala quiz esiste per chi ha il modulo Teoria; si «accende» collegando la prima postazione. Le postazioni collegate si vedono e si scollegano dalle impostazioni. Un toggle in più sarebbe un'altra cosa da spiegare senza dare niente.

**2. Dove sta e dove la segreteria trova il link.** Web app › Impostazioni, nuova sezione **«Sala quiz»** (visibile solo col modulo Teoria): l'indirizzo da aprire sui PC (`app.reglo.it/sala-quiz`), il bottone **«Collega una postazione»** che mostra un codice a 6 cifre valido 15 minuti, e l'elenco delle postazioni (nome, ultimo uso, «Scollega»). Il codice di collegamento NON è il codice d'invito dell'autoscuola: quello lo hanno tutti gli allievi, e con quello chiunque potrebbe aprire una «sala quiz» da casa.

**3. Collegamento della postazione (una volta sola).** La segreteria apre `/sala-quiz` sul PC, inserisce il codice a 6 cifre, dà un nome («Postazione 3»). Il server crea una `QuizStation` e mette nel browser un cookie httpOnly di lunga durata (1 anno, rinnovato a ogni uso) che contiene solo il token della postazione (hash in DB). Da lì il PC resta legato; se la postazione viene scollegata dalle impostazioni, al giro dopo torna alla schermata del codice.

**4. Isolamento.** `/sala-quiz` vive fuori dalla shell della web app (layout suo, niente sidebar, niente link verso altre pagine, niente uso della sessione web). Le sue API (`/api/sala-quiz/*`) accettano SOLO il token di postazione + il token della sessione allievo e servono SOLO i quiz: anche chi ruba il token di un allievo collegato non può prenotare guide o vedere altro. Un eventuale cookie della segreteria nello stesso browser viene ignorato. Il browser stesso (barra indirizzi) non lo controlliamo: nella sezione Impostazioni c'è una riga che consiglia di aprire la pagina a schermo intero/modalità kiosk.

**4b. Modulo Teoria e posti quiz (aggiunta Hiro).** Tutta la sala quiz (collegamento, stato, ogni API) risponde solo se l'autoscuola ha il modulo Teoria attivo (`phasesEnabled` contiene `TEORIA`); se viene spento, la postazione mostra «La sala quiz non è attiva» e nient'altro. I posti quiz (`quizSeats`) sono licenze **per allievo, a vita**: le consuma chi ha il quiz nel proprio profilo. In anonimo non si consuma nessun posto e non c'è limite: la postazione è dell'autoscuola, dentro l'autoscuola, e nessun profilo riceve niente (è come un libro di quiz in sala). Collegandosi invece valgono le regole dell'app: entra solo l'allievo che ha già il posto (`quizSeatGrantedAt`); chi non ce l'ha legge «Non hai ancora i quiz attivi: chiedi in segreteria» e può continuare in anonimo. La sala quiz non assegna posti da sola.

**5. Quale account.** Solo allievi (`autoscuolaRole` studente) dell'autoscuola della postazione, con accesso ai quiz (`quizSeatGrantedAt`), come in app. Istruttori e titolari no.

**6. Piattaforme.** Web + backend in `reglo/`. App mobile: nessuna modifica obbligatoria (vedi punto 7, ultima riga).

**7. Collegare il profilo, veloce e sicuro su un PC condiviso.** Scelta: **numero di telefono + codice a 6 cifre che arriva sul telefono dell'allievo**.
- Sulla postazione: «Collega il tuo profilo» → tastierino numerico a schermo (si usa anche col touch) → numero → arriva il codice → 6 cifre → dentro. ~10 secondi, nessuna password.
- Il codice arriva come **notifica dell'app Reglo** (l'allievo ha già il telefono in mano) e, se l'allievo ha un'email, anche per email (rete di sicurezza se le notifiche sono spente). Monouso, 5 minuti, max 5 tentativi; limite di richieste per postazione e per numero.
- Perché non le alternative: **email + password** sul PC condiviso = lenta, password esposte a chi guarda e al «salva password» del browser, e molti allievi la password non la ricordano. **QR da inquadrare con l'app** sarebbe il più veloce di tutti, ma richiede uno scanner nuovo nell'app (build nativa/OTA, mobile fuori scope stanotte): lo lascio come miglioria successiva, il backend sarà già pronto ad accoglierlo (stessa conferma «possesso del telefono»).
- Leggera rivelazione: se il numero non è di un allievo di quell'autoscuola lo diciamo («Non troviamo un allievo con questo numero»), perché un refuso che fa aspettare un codice che non arriverà è peggio; il limite di tentativi per postazione rende inutile lo scorrimento di numeri.
- Da verificare nella Fase 3: come l'app mostra in primo piano una notifica di tipo nuovo (`data.kind`); se la ignora, l'email copre e segno la piccola modifica mobile come seguito.

**8. Sessione allievo e uscita.** `QuizStationSession` (postazione, allievo, token hash, ultima attività, fine). Scade dopo 10 minuti senza attività (sul server) e dopo 4 ore comunque. Sul PC: «Esci» sempre visibile in alto; dopo 3 minuti fermi fuori da un quiz compare un foglio «Sei ancora qui?» con 30 secondi, poi si esce da soli; durante una simulazione il tempo è quello dell'esame (non si viene buttati fuori a metà, ma a quiz chiuso vale la regola). All'uscita si torna alla schermata della postazione libera, senza tracce del precedente.

**9. Sessioni anonime.** Si salvano come le altre `QuizSession`, con `studentId` vuoto e `stationId` valorizzato: stessa generazione, stessa correzione, stesso risultato (nessuna statistica per domanda, nessuno storico). Servono all'autoscuola per sapere quanto viene usata la sala. Miglioria facile da fare dopo (non in questo piano): «Salva nel tuo profilo» alla fine di un quiz anonimo.

**9b. Sessioni anonime e usi esistenti di `QuizSession` (aggiunta Hiro).** Con `studentId` facoltativo controllo TUTTI gli usi: statistiche allievo (`getQuizStudentStats`, capitoli, schede: già filtrate per `studentId` → le anonime non entrano), panoramica titolare (`getQuizStudentsOverview`, `getQuizStudentDetailForStaff`: filtro esplicito `studentId: { not: null }`), cache quiz (chiavi per allievo; le anonime non invalidano né leggono la cache di nessuno), KPI backoffice (`lib/backoffice/kpi-compute.ts`: le sessioni anonime si escludono dai KPI per allievo, contate a parte se serve), promemoria teoria (`theory-reminders.ts`: per allievo, esclusi), motore (`quiz-engine.ts`: nessuno storico se anonimo). Ogni punto verificato con grep a fine Fase 3.

**10. Cosa si può fare in anonimo.** Argomenti e schede, Simulazione (schede d'esame), Esercitazione. Senza progressi, Ripassa errori e Da migliorare non ci sono (al loro posto, un invito discreto a collegarsi).

## Scelte tecniche

- **Una sola logica quiz.** Sposto il corpo delle 14 action in `lib/autoscuole/quiz-service.ts` (`server-only`, NON `"use server"`), con un parametro `actor = { companyId, studentId | null, stationId? }`. Le action e le rotte `app/api/autoscuole/quiz/*` restano identiche fuori (risolvono l'attore come oggi e chiamano il servizio): app e web non se ne accorgono. Le nuove `/api/sala-quiz/*` risolvono l'attore dalla postazione e chiamano lo stesso servizio. (Il servizio non può stare in un file `"use server"`: diventerebbe chiamabile da chiunque con un attore inventato.)
- **Migrazione additiva**: `QuizStation`, `QuizStationPairingCode`, `QuizStationLoginCode`, `QuizStationSession`; `QuizSession.studentId` diventa facoltativo + `stationId`. Applicata a mano sul DB dev, mai reset.
- **UI**: kit dedicato `components/sala-quiz/` che traduce il design system v2 dell'app (token V2, tipografia, raggi, ombre, lime solo sulla barra d'azione in fondo) per schermi grandi e touch: bottoni, segmented trascinabile unico, foglio, tastierino, skeleton, righe. Niente componenti nativi del browser, niente blu, niente pillole, animazioni 200–300 ms senza overshoot e senza spegnimento per reduced-motion. Icone 3D riusate da web/app.

## Fasi

1. **Anteprime di design** — anteprime HTML statiche delle schermate chiave (postazione da collegare, home anonima, collegamento profilo, home allievo con progressi, domanda in corso, risultato e correzione) costruite dal design system v2, ricostruzione delle schermate dell'app di riferimento, in `/tmp/hiro-anteprime/reg-975/`. Stop per l'ok.
2. **Servizio quiz unico** — estrazione in `quiz-service.ts` con attore, action e rotte esistenti invariate, supporto anonimo nel motore; typecheck + verifica che le rotte mobile rispondano come prima.
3. **Postazioni e collegamento (backend)** — migrazione, API `/api/sala-quiz/*` (collega postazione, stato, chiedi codice, conferma codice, esci, quiz), cookie, scadenze, limiti, invio codice push + email; action impostazioni (codice di collegamento, elenco, scollega).
4. **Sala quiz: guscio e accesso** — rotta pubblica isolata, kit UI, schermata codice postazione, home anonima, flusso collega profilo, home allievo con progressi, uscita e inattività.
5. **Sala quiz: i quiz** — argomenti e schede, schede d'esame, esercitazione, ripasso errori, domanda in corso (timer, feedback per modalità, pallini), risultato con correzione e spiegazioni.
6. **Impostazioni «Sala quiz»** — sezione nella web app per titolare/segreteria (link, collega una postazione, elenco e scollega).
7. **Verifica, catture e doc** — e2e Playwright essenziale (collega postazione → anonimo → collega profilo → quiz → risultato → esci), bug sistemati, catture ritagliate in `/tmp/hiro-anteprime/reg-975/` (HIRO_SHOT), doc `quiz-theory.md` + nuovo `sala-quiz.md` + INDEX + impact-map.

## Stato

- **Fatto**:
  - Fase 1: anteprime HTML in `/tmp/hiro-anteprime/reg-975/anteprima-{a,b,c,d,e,e2,f}.png` (sorgente `work/anteprime.html`). Correzioni già fatte: barra a segmenti per la simulazione, riquadro immagine bianco con filo, niente etichetta sopra il titolo, «Simulazione superata» al posto di «Promossa», «Collega il tuo profilo» come riga-card nella home anonima, sede senza auto.
  - Fase 2: `lib/autoscuole/quiz-service.ts` (attore), action come involucri, motore con allievo facoltativo, schema + migrazione `20261216010000_reg975_sala_quiz` applicata sul DB dev (db execute + resolve). Prova con token app su «Allievo 3» (Reglo srl, dev): capitoli, statistiche, schede, esercitazione, risposta, chiusura, risultato, ripasso, scheda d'esame → stesse forme di `regloApi.ts`.
  - Fase 3: `lib/sala-quiz/server.ts` (postazione, codici, sessione allievo, cookie httpOnly `reglo_sala_postazione`/`reglo_sala_allievo`, Teoria + manutenzione), `app/api/sala-quiz/[...path]/route.ts` (stato, collega, accesso/codice, accesso/verifica, esci + quiz), `lib/actions/sala-quiz.actions.ts` (impostazioni). Provato via curl sul dev: collegamento postazione (codice sbagliato rifiutato), stato, accesso allievo (email sconosciuta, codice sbagliato, codice giusto), statistiche, uscita; anonimo: simulazione con chiusura alla 4ª risposta sbagliata, risultato, schede d'esame e di capitolo, ripasso e statistiche negati; senza postazione → NO_STATION.
  - Fase 4: pagina pubblica `app/[locale]/sala-quiz` (fuori dal guscio della web app, noindex, `/sala-quiz` in `publicRoutes`), kit UI `components/sala-quiz/` (CSS module coi token DS v2, bottoni con LoadingDots, codice a 6 cifre, tastierino, foglio, segmentato trascinabile, righe, skeleton, cascata), collegamento postazione, home anonima, collega profilo (telefono con tastierino o email, codice, «Non hai ancora i quiz attivi»), home dell'allievo (capitolo da continuare, statistiche, «Da migliorare»), «Esci», «Sei ancora qui?» dopo 3 min (30 s), «Sei uscito». Le postazioni senza nome diventano «Postazione N». Verificato con Playwright a 1440 e 390.
- **In corso**: Fase 5.
- **Prossimo passo**: schermata domanda (tutte le modalità), risultato con correzione, liste schede d'esame e di capitolo; collegarle in `SalaQuizApp.tsx` (le azioni della home avviano già le sessioni).
- **Decisioni**:
  - Collegamento profilo = telefono + codice a 6 cifre su notifica app + email (no password, QR via app rimandato: richiede il mobile).
  - Codice postazione dedicato a 6 cifre dalle impostazioni (non il codice d'invito); nessun toggle.
  - Servizio con attore (non bearer token dell'app: aprirebbe tutte le API).
  - Anonimi = `QuizSession` con `studentId` null + `stationId`; niente statistiche, niente cache toccata, niente ripresa delle schede.
  - Schema in Fase 2 (serviva per compilare il servizio); `QuizSession.student` resta `onDelete: Restrict` come prima.
  - KPI backoffice «Sessioni quiz avviate» conta solo le sessioni degli allievi; panoramica titolare filtra `studentId not null`; staff, statistiche, promemoria teoria già filtrano per allievo.
  - Codice al telefono: push SENZA `data.kind` (l'app mostra il banner anche in primo piano e non apre niente: verificato in `reglo-mobile` `pushNotifications.ts`), più email se l'allievo ne ha una vera; nessuna modifica all'app. In sviluppo `SALA_QUIZ_DEV_CODE=<6 cifre>` (solo `NODE_ENV=development`) fissa i codici e non invia niente: per e2e e catture.
  - Allievo cercato per `loginPhone` o per `phone` normalizzato in E.164 (o email), SOLO fra gli allievi dell'autoscuola della postazione; serve `quizSeatGrantedAt`. Limiti: 30 s fra due codici, 5 codici a testa e 20 a postazione ogni 15 min, 5 tentativi per codice, 30 verifiche/15 min per postazione, collegamento postazione 10/15 min per IP (Redis).
  - Un allievo per postazione: un nuovo accesso chiude quello precedente. Lo stato allievo si ricontrolla a ogni richiesta (posto quiz, ruolo, inattività 10 min, massimo 4 h).
  - Correzione di sicurezza: `getQuizSessionResult` ora controlla sempre la company (prima un titolare poteva leggere una sessione di un'altra autoscuola conoscendone l'id). `answerQuiz` rifiuta domande non della sessione. Al risultato si aggiunge `studentAnswer` nelle risposte sbagliate (campo in più, l'app lo ignora).
- **File toccati**: `plans/quiz/001-quiz-web-sala.md`, `lib/autoscuole/quiz-service.ts`, `lib/autoscuole/quiz-engine.ts`, `lib/actions/autoscuole-quiz.actions.ts`, `lib/backoffice/kpi-compute.ts`, `prisma/schema.prisma`, `prisma/migrations/20261216010000_reg975_sala_quiz/`, `lib/sala-quiz/server.ts`, `app/api/sala-quiz/[...path]/route.ts`, `lib/actions/sala-quiz.actions.ts`, `components/sala-quiz/*`, `app/[locale]/sala-quiz/page.tsx`, `public/images/sala-quiz/*`, `lib/constants/index.ts`.
