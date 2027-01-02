# Lezioni di teoria v2 (dicembre 2026)

La lezione teorica dell'agenda diventa una **sessione viva in Aula**: il docente la avvia, gli allievi entrano dall'app
col QR che ruota (presenza automatica), l'argomento segue ciò che si proietta, a «Termina» c'è il riepilogo e
sull'agenda restano presenze, argomento, temi trattati e fine vera.

- Spec di prodotto: `~/Developer/reglo/plans/allievi/009-lezioni-teoria-v2-prodotto.md`.
- Piano tecnico, con decisioni e stato: `plans/aula/002-lezioni-teoria-v2.md`.
- Anteprime approvate: `/tmp/hiro-anteprime/lezioni-v2/web/` (01–14).
- **Nessun interruttore**: il codice è acceso dove arriva (staging dal 29/12/2026). Fanno eccezione le push ad Android
  (`THEORY_LIVE_ANDROID_PUSH=1`), le Live Activity (`LIVE_ACTIVITY_PUSH_ENABLED=1` + chiave APNs) e i promemoria
  Trigger (`THEORY_V2_REMINDERS`, Fase 7).

## Dati
Migrazioni additive `20261229100000_theory_lessons_v2` e `20261229200000_theory_lesson_topics`:
- `AutoscuolaTheoryRsvp` («ci sarò», unico per blocco + allievo);
- sul blocco: `topicSource` (`chosen` | `live`), `chapterSecs` (`{ chapterId: secondi }`), `aulaTopics` (capitoli e temi
  trattati, vedi sotto), `origin` (`aula` = avviata al volo), `aulaStartedAt`, `aulaEndedAt`, `attendanceTakenAt`
  (registro esistente: Aula avviata o appello salvato);
- `QuizSession.blockId` (quiz fatto dentro la lezione), `AutoscuolaMessageLog.blockId`;
- presenze: nuova origine `aula_checkin` (entrato col QR della lezione) accanto a `manual` e `aula_qr`.

Stato vivo in Redis (`lib/aula/lesson-state.ts`): `aula:lesson:{code}` + `:rev :view :beat :secsAt :chapterSecs
:chapterFirst :present :console :closing :slides`, `aula:lesson:block:{id}`, `aula:teacher:{userId}`,
`aula:student:{userId}`. TTL che segue la fine. `:slides` = slide viste (`/presenta/2#7`,
`/presenta/2?tema=dosso#2`) e pagine dei temi (`/argomenti/2/temi/dosso#0`), con la prima volta che si sono viste.

## File
- Regole pure: `lib/aula/lesson-timing.ts` (fine, allungamento a 15', chiusura forzata, avviso del conflitto),
  `lib/aula/lesson-summary.ts` (`buildLessonSummary`), `lib/aula/lesson-topics.ts` (`buildCovered`),
  `lib/aula/lesson-covered.ts` (forma di `aulaTopics`, `parseCovered`).
- Sessione: `lib/aula/lesson-session.ts` (avvio dall'agenda e al volo, battito, `view`, capitolo, `ends-at`,
  «Termina» che chiude il quiz aperto e scrive fine, argomento, secondi e temi sul blocco), `lesson-http.ts`,
  `lesson-schemas.ts`.
- Allievo: `lib/aula/lesson-qr.ts` (HMAC a finestre di 30 s), `lesson-live.ts`, `lesson-student.ts` (check-in,
  theory-live, uscita, token della Live Activity, «ci sarò»), `lesson-push.ts`, `lib/push/apns-live-activity.ts`.
- Aula web: `components/aula-v2/lesson/**` (`LessonProvider`, `LessonHero`, `StartSheet`, `WaitingRoom`, `LessonPill`
  = capsula unita col countdown, `TerminateSheet`, `LessonFinished`), `components/aula-v2/Present.tsx` (barra),
  `components/aula-v2/LiveConsole.tsx` (quiz in lezione), `app/[locale]/aula/lezione/{,finita}/`.
- Browser: `app/[locale]/aula-live/[code]/page.tsx` (codice di lezione → quiz aperto della lezione o
  `components/aula-v2/LessonOnApp.tsx`), `components/aula-v2/LivePhone.tsx` (quiz in lezione: «Come ti chiami?» e
  «per la presenza serve l'app», da `snapshot.inLesson`).
- Agenda web: `components/agenda-v3/TheoryLessonPanel.tsx` (righe «Ci saranno» e «Presenti» con «Dalle HH:MM»,
  salvataggio delle presenze per differenza), `TheoryRollCall.tsx` (appello 06-C), `theory-attendance.ts`
  (`rollGroups`), `model.ts` (blocco «Teoria · N» = chi ha detto «ci sarò», finché non ci sono presenti).
- Scheda allievo: `components/students-v2/dialog/DialogQuiz.tsx` («Lezioni seguite»: icona del capitolo, argomento,
  origine della presenza, «N volte ha detto «ci sarò» e non è venuto»).

## API
Aula (docente, sessione web): `GET /api/aula/lesson/{current,home,instructors-now}`, `POST /api/aula/lesson/{start,start-now}`,
`POST [code]/heartbeat`, `PUT [code]/view`, `POST [code]/chapter`, `POST [code]/console`, `GET|PATCH [code]/ends-at`,
`POST [code]/end` (riepilogo), `GET [code]/summary`.

App (allievo):
| Rotta | Cosa |
|---|---|
| `POST /api/autoscuole/aula/lesson/[code]/checkin` `{ t }` | entra col QR che ruota: presenza `present` / `aula_checkin`; errori `QR_EXPIRED`, `TOO_EARLY`, `NOT_IN_THEORY`, `SWITCH_COMPANY`, `OTHER_COMPANY`, `IS_QUIZ`, `SESSION_ENDED`, `APP_BLOCKED` |
| `GET /api/autoscuole/me/theory-live?rev=` | la lezione a cui è collegato (`null` se nessuna), 204 se `rev` uguale |
| `POST /api/autoscuole/me/theory-live/leave` | esce |
| `PUT \| DELETE /api/autoscuole/me/theory-live/activity` | token della Live Activity iOS |
| `PUT \| DELETE /api/autoscuole/me/theory-lessons/[blockId]/going` | «ci sarò» (`ALREADY_STARTED` se è iniziata) |
| `GET /api/autoscuole/me/theory-lessons/upcoming` | prossime lezioni con `going`, `recommended`, `live` |
| `GET /api/autoscuole/me/theory-attendance` | lezioni seguite: in più `presence`, `topics` e `quizzesDone` come `theory-live` (sotto) |

**Lezioni seguite, campi aggiunti il 29/12/2026** (anche in `GET students/[id]/theory-attendance`):
- `topics: [{ chapterId, chapterNumber, title, secs, slides, topics: [{ slug, title, slides }] }]`: capitoli trattati
  dal più seguito (secondi in primo piano, poi slide, poi il primo aperto), ciascuno coi suoi temi dal più
  presentato. Una lezione mai aperta in Aula ha il solo capitolo scelto, senza temi. La regola dei nomi di §3.9
  (più temi dello stesso capitolo → il capitolo; un tema solo → il tema) la applica il client.
- `presence: { source: "aula_checkin" | "aula_qr" | "manual", markedAt, markedBy: { id, name } | null }`.

**Lezioni passate con la cronologia (02/01/2027, solo `GET me/theory-attendance`).** Per «Cosa è successo in aula» di
una lezione finita l'app dell'allievo usa la stessa forma della lezione in corso:
- `topics` = `TheoryLive.topics` (`{ chapterId, number, title, icon, source, theme, startedAt }`) e **sostituisce**, solo
  qui, i capitoli trattati qui sopra (che restano nella route staff `students/[id]/theory-attendance`, letti dalla
  scheda allievo web). Viene da `AutoscuolaInstructorBlock.aulaTopicHistory` (migrazione `20270102120000_aula_topic_history`),
  cioè `LessonState.topicHistory` copiata a «Termina» (`closeLesson`): in Redis sparisce 2 h dopo la chiusura.
  Lezioni chiuse prima: un argomento solo. Scelto in agenda → quel capitolo con `startedAt` (= `aulaStartedAt` o
  inizio). Preso da Aula → il capitolo del blocco o, senza, il più seguito di `aulaTopics` (col tema se ne ha uno solo),
  senza `startedAt` (l'app lo mette all'inizio della lezione); gli altri capitoli no, il loro ordine non è per ora.
- `instructor.avatarUrl` (02/01/2027, additivo, anche in `me/theory-lessons/upcoming` e nella route staff): la foto
  firmata del docente del blocco, null senza foto.
- `quizzesDone` = `TheoryLive.quizzesDone`, dalle `QuizSession` AULA del blocco (ci sono anche per le lezioni vecchie):
  le sue con le risposte (`code` = id della sessione), più quelli salvati solo per i compagni (stesso `startedAt`) come
  `skipped` con `code = "aula-<ms>"`. Sessioni senza `blockId` (molto vecchie) → `[]`, e l'app usa `aulaQuiz`.
- Se la lettura fallisce la lista arriva senza i due campi. Codice: `lib/aula/lesson-past.ts`.

**Fine reale per l'allievo (fix 30/12/2026).** Chiusa in Aula, la lezione tiene in agenda almeno 15' (`closingEndsAt`),
ma l'app divide «In programma» / «Seguite» su `endsAt`. Quindi `GET me/theory-lessons/upcoming` esclude le lezioni con
`aulaEndedAt`, e nelle seguite (anche `students/[id]/theory-attendance`) `endsAt` = `theoryLessonRealEnd` (`aulaEndedAt` se
prima della fine del blocco). Test: `tests/integration/autoscuole/reg1009-theory-lessons-student.test.ts`.

Staff: `GET /api/autoscuole/theory-lessons/[blockId]/attendance` porta in più `going` (chi ha detto «ci sarò»), `live`,
`opensAt` (presenze da 30' prima, D3); il `PUT { add, remove }` salva per differenza. `GET students/[id]/quiz` porta
`theoryNoShows` («ci sarò» senza presenza, contati solo sulle lezioni finite con un registro).

## Promemoria (Fase 7, `lib/autoscuole/theory-lesson-reminders.ts`)
Solo push + inbox, fissi, rispettano manutenzione e canali dell'allievo (`notifyAutoscuolaUser`, `PUSH_ONLY`).
| `kind` | A chi | Quando |
|---|---|---|
| `theory_lesson_eve` | «ci sarò» | 19:00 del giorno prima (più lezioni → una push) |
| `theory_lesson_soon` | «ci sarò» arrivati prima dell'ora del promemoria | 2 h prima, mai prima delle 07:30, solo se mancano 30' e la lezione non è avviata |
| `theory_lesson_review` | presenti | 1 h dopo la fine vera (serve l'argomento) |
| `theory_lesson_missed` | «ci sarò» assenti, solo con registro | 2 h dopo la fine (serve l'argomento) |
| `theory_lesson_cancelled` | «ci sarò» | subito da `deleteInstructorBlock` / `deleteInstructorBlockRecurrence` (serie → «N lezioni annullate») |
| `theory_lesson_moved` | «ci sarò» | subito da `updateInstructorBlock` se cambia `startsAt` |

I primi quattro sono un sotto-task di `trigger/autoscuole-reminders.ts` (`theoryLessonReminders`) dietro
`THEORY_V2_REMINDERS = false`: spenti scrivono solo `[theory-v2-reminders] prova a secco` (kind, company, blocchi).
**Non deployati**: il deploy di Trigger va in produzione e parte solo col via di Tiziano. Annullata e spostata
sono codice web: partono dove arriva il deploy. Anti-doppioni: `AutoscuolaMessageLog` `kind + blockId + studentId`
con `startsAt` nel payload (`delivery-log.ts` scrive ora `blockId` e i campi `extra`).

`GET me/theory-live`: `quiz.joined` (facoltativo) = quanti sono nel quiz aperto (`countParticipants`, app e browser).
Non cambia il `rev`: arriva con la prima risposta piena dopo un cambio di stato.

**Tema live (30/12/2026, additivo).** `topic.theme: { slug, title } | null` in `GET me/theory-live` (e quindi nella
risposta del check-in): il tema aperto dal docente dentro il capitolo dell'argomento. Il titolo della lezione
(`title`) resta il capitolo. Da dove arriva:
- Aula manda `topicSlug` facoltativo in `POST [code]/chapter` (`lessonApi.chapter`): dal percorso
  (`/argomenti/N/temi/<slug>`, `/presenta/N?tema=<slug>`, `components/aula-v2/lesson/view-of.ts`) o, mentre si
  presenta il capitolo intero, dalla sezione della slide (`Present.tsx` → `showTheme` del `LessonProvider`).
- `signalLessonChapter` lo salva in `LessonState.topicThemeSlug` (Redis, niente colonna) solo se il tema esiste
  (`themeBySlug`, `QuizTheoryTopic` per `chapterId+slug`, in cache) ed è del capitolo che è argomento (con
  argomento scelto, un tema di un altro capitolo si ignora). Tema nuovo → sale `rev` + `notifyLessonChanged`; stesso
  tema o tema assente → niente (tornare al capitolo non lo azzera).
- Ogni cambio di `topicChapterId` (segnale, agenda, quiz su un capitolo) lo azzera, in `patchLessonState`.
- Le push (Live Activity, Android) non portano il tema: partono al cambio e l'app rilegge `theory-live`.

**Docente e numero di domande (30/12/2026, additivo).** In `buildTheoryLive` (`GET me/theory-live`, risposta del check-in):
`instructor: { name, id, avatarUrl }`. È l'istruttore del blocco: `id` = `AutoscuolaInstructor.id`. `avatarUrl` è la foto del
profilo dell'utente collegato (copia 512 px se c'è, URL firmato 1 h), `null` senza utente o foto. Il nome resta quello dello
stato e il docente si tiene in memoria 10' (polling leggero). `quiz.questionCount` = domande del quiz (`questionIds.length`),
`quiz` resta `null` senza quiz. Le push (Live Activity, notifica fissa Android) non portano i campi nuovi.

**Compagni nel quiz (31/12/2026, additivo).** Stesse due risposte: `quiz.participants: [{ id, firstName, avatarUrl }]`.
Sono gli ultimi compagni entrati nel quiz dall'app, il più recente per primo, al massimo 3 (`QUIZ_PARTICIPANTS_SHOWN`).
`id` = id utente. `firstName` viene da `User.firstName`, altrimenti dalla prima parola del nome. `avatarUrl` è come
quello del docente, con nomi e foto in memoria 10'. Chi legge non compare mai, e da questa data `quiz.joined` lo esclude
anche lui: resta il totale vero, app e browser insieme. Chi entra dal browser conta in `joined` ma non è elencato,
perché non ha un account. L'ordine viene da `AulaParticipant.joinedAt` (dal 31/12; chi era entrato prima va in coda).
`rev` riceve un suffisso con la firma dei partecipanti, così cambia a ogni ingresso e `?rev=` torna 204 solo se niente
è cambiato. Fuori dal quiz `quiz` è `null`. Nelle push non c'è un lettore: `participants` è null, `joined` conta tutti
e `rev` resta quello della lezione.

**Quiz finiti (01/01/2027, additivo).** Stesse due risposte (solo con un lettore, mai nelle push): `quizzesDone:
[{ code, startedAt, endedAt, questionCount, correct, skipped?, topicTitle, answers: [{ number, question, given,
correct, image }] | null }]`, in ordine di inizio. Vengono dalle `QuizSession` `mode: "AULA"` di chi legge con il
`blockId` della lezione (salvate alla chiusura da `saveAulaResultsToHistory`), anche se l'allievo non era nella pagina.
Il codice del quiz non sta nel DB: la lezione tiene in Redis `LessonState.quizLinks` (`linkQuizToLesson`:
`{ code, createdAt, questionCount }`), e `createdAt` coincide con `QuizSession.startedAt`. Così il quiz chiuso tiene lo
stesso `code` che aveva `quiz.code` da aperto (una sessione senza abbinamento usa il suo id). A salvataggio finito
`endAndSave` → `scheduleAulaHistorySave(code, onSaved)` → `markLessonQuizSaved` segna il link `saved` e fa salire `rev`:
l'app rilegge subito. Un quiz salvato a cui l'allievo non ha risposto arriva con `correct: null, skipped: true,
answers: null`. Il DB si legge solo se la lezione ha almeno un quiz `saved` (il polling resta leggero). Con «Termina»
la lezione si chiude e `theory-live` non la restituisce più.

**Cronologia degli argomenti (01/01/2027, additivo).** Stesse due risposte (solo con un lettore, mai nelle push):
`topics: [{ chapterId, number, title, icon, source, theme, startedAt }]`, cioè gli argomenti trattati in ordine, nella
forma di `topic` più `startedAt` (la forma che l'app legge già, `lessonTopics` in `lessonLiveModel.ts`). L'ultimo è
`topic`. Li tiene `LessonState.topicHistory` (Redis), aggiornata da `nextTopicHistory` in `createLessonState` e
`patchLessonState`. Un cambio di capitolo o di tema aggiunge un argomento. Il tema che arriva sul capitolo appena
aperto, ancora senza tema, completa l'ultimo argomento invece di aggiungerne uno. Tornare a un argomento di prima ne
aggiunge uno nuovo. Gli stati nati prima partono dall'argomento che avevano. Ogni cambio di argomento fa già salire
`rev`.

## Invii
Su staging push (Expo) e Live Activity (APNs) partono dal 29/12/2026 (`pushSendsDisabled()` segue solo
`DISABLE_EXTERNAL_SENDS=1`); mail, SMS, WhatsApp, voce, fatture e Slack restano chiusi da `externalSendsDisabled()`,
perché sul DB di staging ci sono contatti non di prova. Le build di sviluppo (`ios:staging`) hanno
`aps-environment = development`: per le Live Activity su staging serve `APNS_ENV=sandbox`.

## Collegamenti
- `lezione-teorica.md` (il blocco), `presenze-teoria.md` (registro e origini), `reglo-aula.md` (Aula, quiz in classe),
  `agenda-v3.md` (pannello e blocco), `allievi-v2.md` (tab Quiz), `notifications.md` (push della lezione).

## Correzioni del 29/12/2026 (Aula web e agenda)
- **Attesa dei bottoni di Aula**: `components/aula-v2/useWait.ts` fa partire chiamata e navigazione in una transizione di
  React. I tre puntini (`Button busy` → `LoadingDots`) restano dal clic fino alla pagina d'arrivo montata, e il secondo
  clic è bloccato. Per i bottoni fatti a mano (capsula, menu, «Esci», temi vicini) c'è `components/aula-v2/BusyLabel.tsx`,
  per le righe e le card che aprono `Row` / `RowCard` con `busy` (i puntini al posto della freccia). Quando il `push`
  arriva dopo un `await` sta dentro uno `startTransition` (avvio della lezione, Termina), così foglio e card non cambiano
  sotto i puntini.
- **«Ci saranno» solo prima della fine**: `lib/autoscuole/theory-lesson-ended.ts` (fine reale: `aulaEndedAt`, oppure la
  fine del blocco se la lezione non è aperta in Aula). `GET attendance` ha `ended`, il bootstrap dell'agenda ha `ended`
  sui blocchi di teoria. Una lezione passata: nel pannello solo «Presenti» (la riga «Ci saranno» si chiude in altezza),
  sul blocco niente «Teoria · N» dei «ci sarò». L'appello (`TheoryRollCall`) tiene il gruppo «Hanno detto «ci sarò»»
  anche a lezione finita: serve a segnare le presenze dopo.
- **Aula allineata all'agenda**: il menu della web app fa `router.prefetch` di Aula e Next tiene quel payload (con la
  lezione letta allora) fino a 5 minuti. `LessonProvider` ora rilegge `lesson/home` all'ingresso (con lo skeleton della
  card se i dati del layout hanno più di 4 s), al ritorno nella home di Aula, quando la finestra torna in primo piano
  (`visibilitychange` + `focus`) e ogni 30 s a scheda visibile. «Chi fa la lezione?» rilegge gli istruttori a ogni
  apertura (già così).

## Check-in col codice al posto del QR (29/12/2026)

Per chi ha la fotocamera che non va: nella sala d'attesa, sotto il QR, c'è un codice di 6 caratteri («K7M 4QX»,
48 px, senza riquadro) che ruota col QR.

- **Generazione** (`lib/aula/lesson-qr.ts`):
  - `pinFor` = HMAC di `pin:{code}:{finestra}`, stessa finestra di 30 s del QR, vale anche quella prima;
  - alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (niente 0/O, 1/I/L);
  - il codice è nello snapshot della console (`qr.pin`).
- **Route:** `POST /api/autoscuole/aula/lesson/checkin-code { code }` → `checkInWithPin` in `lib/aula/lesson-student.ts`.
  - Cerca il codice fra le lezioni aperte dell'autoscuola dell'allievo (blocchi con `aulaStartedAt` e senza `aulaEndedAt` → `blockLessonCode` → stato Redis).
  - Se non lo trova, guarda le altre autoscuole dove l'allievo è iscritto: se lo trova lì risponde `SWITCH_COMPANY`.
  - Fa lo stesso passo comune del QR (`admit`: finestra `TOO_EARLY`, presenza `aula_checkin`, collegamento).
- **Limite:** codice sbagliato o nessuna lezione contano come tentativo nella chiave Redis `aula:pin:fail:{userId}`. Al quinto in 5 minuti risponde `429 TOO_MANY_ATTEMPTS` con `retryAfter` in secondi.
- **Test:** `tests/unit/aula/lesson-student.test.ts`, blocco «check-in col codice».

## Avvio più rapido (29/12/2026)

Prima il clic su «Avvia la lezione» portava alla sala d'attesa in ~1,2 s. Ora ci mette 0,32–0,41 s su staging, con la route a ~100–120 ms lato server.

- `start` / `start-now` rispondono anche con `lesson` (lo snapshot, con `?tabId=`), quindi Aula non fa più il `GET current` dopo l'avvio.
- `/aula/lezione` non rilegge la lezione sul server: la prende dal `LessonProvider`, e senza lezione è `WaitingRoom` a tornare ad Aula. Per questo `LessonHero` la può prefetchare (`kind: full`) appena si vede la card.
- `startLessonNow` legge l'istruttore una volta sola, in parallelo con Redis.

## Lezione al volo senza allievi: nessuna traccia in agenda (29/12/2026)

Una lezione avviata al volo da Aula (`origin: "aula"`) crea subito il suo blocco in agenda, perché serve a tenere occupato l'istruttore. Alla chiusura (`closeLesson`: «Termina», chiusura forzata o timeout alla lettura) il blocco si cancella se `leftNoTrace` è vera, cioè se:

- non c'è nessuna riga di presenza (chi è entrato e poi è uscito la riga ce l'ha);
- nessuna `QuizSession` è legata al blocco;
- nessun partecipante è nel quiz ancora aperto (se Redis non risponde, la lezione resta).

L'agenda si invalida come prima. Le lezioni nate in agenda non si toccano mai. Se la lezione si chiude cancellandola dalla scheda dell'agenda, il blocco se ne va già da sé (`endLessonForDeletedBlock`).

Test: `tests/unit/aula/lesson-session.test.ts`, blocco «lezione al volo senza allievi».
