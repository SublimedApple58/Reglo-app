# Quiz Teoria Patente

Quiz ministeriali per la teoria della patente. Pool globale di domande condiviso tra tutte le autoscuole, feature-gated per company.

## Data Model

### Global tables (no companyId)

- **QuizChapter** — 25 capitoli ministeriali (`chapterNumber` 1-25, `description`)
- **QuizHint** — 459 spiegazioni HTML (`externalId`, `title`, `descriptionHtml`)
- **QuizQuestion** — 7.165 domande vero/falso (`externalId`, `argumentId`, `chapterId` FK, `hintId` FK nullable, `imageKey` nullable, `questionText`, `correctAnswer`, `retiredAt`/`retiredReason` nullable). 7.020 in uso + 145 ritirate (REG-979, vedi sotto)

### Student tables (companyId + studentId)

- **QuizSession** — una per tentativo (`mode` EXAM/PRACTICE/CHAPTER/REVIEW/SCHEDA/SCHEDA_ESAME, `questionIds[]`, `status`, `correctCount`, `wrongCount`, `passed`, `timeLimitSec`). Dal REG-975 `studentId` è facoltativo: null = sessione anonima della sala quiz (con `stationId`), da escludere dove si contano allievi. Vedi [sala-quiz.md](sala-quiz.md).
- **QuizAnswer** — una per risposta (`sessionId` FK, `questionId` FK, `studentAnswer`, `isCorrect`)
- **QuizStudentQuestionStat** — stats aggregate per domanda per studente (unique `[companyId, studentId, questionId]`)

### Enum

- **QuizSessionMode**: `EXAM`, `PRACTICE`, `CHAPTER`, `REVIEW`

## Feature Flag

`ServiceLimits.quizEnabled` (boolean, default `false`). Toggled from backoffice.

## Files

### Backend

| File | Purpose |
|------|---------|
| `prisma/schema.prisma` | 6 modelli + enum |
| `lib/services.ts` | `quizEnabled` in ServiceLimits |
| `lib/autoscuole/quiz-engine.ts` | Algoritmi generazione domande (exam, chapter, review) |
| `lib/autoscuole/quiz-service.ts` | **Servizio quiz unico** (REG-975) con un attore `{ companyId, studentId \| null, stationId }`: capitoli, avvio, risposta, chiusura, abbandono, risultato, statistiche, schede. Lo usano le action e le API della sala quiz. |
| `lib/actions/autoscuole-quiz.actions.ts` | Server actions: involucri del servizio (getChapters, startSession, submitAnswer, complete, abandon, getResult, getStats, schede) + `getQuizStudentsOverview` e `getQuizStudentDetailForStaff` |
| `lib/actions/autoscuole-settings.actions.ts` | `quizEnabled` toggle |
| `lib/autoscuole/cache.ts` | `QUIZ` cache segment |
| `app/api/autoscuole/quiz/**` | 8 API routes |
| `scripts/quiz-seed.ts` | Seed 25 capitoli + 459 hints + 7165 domande |
| `scripts/quiz-schede-seed.ts` | Schede **standard** (`setId` null, uguali per tutti): 252 per argomento + 60 d'esame. Indice unico `(setId, type, chapterId, schedaNumber)` NULLS NOT DISTINCT. Su un DB nuovo (es. staging, 16/12/2026): prima `quiz-seed.ts`, poi questo, entrambi con `ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}'` e `DOTENV_CONFIG_PATH=.env.<ambiente>`. |
| `lib/autoscuole/quiz-schede-generator.ts` | Giri di schede rigenerati dal titolare (REG-975, `QuizSchedaSet`): stesse regole dello script, seme = id del giro. Per un allievo, o per la sala quiz dell'autoscuola (`studentId` null). L'elenco schede (app, web, sala) legge il giro attivo, altrimenti le standard; una scheda in corso di un giro vecchio resta al suo posto finché non è finita. Statistiche per domanda e storico non cambiano. Vedi `sala-quiz.md`. |
| `scripts/quiz-upload-images.ts` | Upload 413 immagini GIF su R2 |

### Web App

| File | Purpose |
|------|---------|
| `components/pages/Backoffice/BackofficeCompaniesPage.tsx` | Toggle quiz per company |
| `app/[locale]/autoscuole/quiz-stats/page.tsx` | Owner stats page |
| `components/pages/QuizStats/QuizStudentStatsPage.tsx` | Tabella statistiche studenti |
| `components/Layout/AppSidebar.tsx` | Link "Quiz Patente" nella sidebar |

## Prove che contano (REG-1008, 28/12/2026)

Una prova conta (contatori `QuizStudentQuestionStat`, prontezza, progressi per capitolo, «Ripassa gli errori», storico) **solo se si chiude `completed`**: consegnata/finita con `completeQuiz` o chiusa per troppi errori da `answerQuiz` (`auto_failed`). Abbandonate (`abandoned`) e lasciate a metà (`in_progress`) non contano da nessuna parte. Vale da 28/12/2026 in poi: nessun ricalcolo dei dati vecchi.

- `answerQuiz` scrive solo `QuizAnswer` e i conti della sessione, mai i contatori per domanda; invalida la cache solo quando chiude la sessione per troppi errori.
- `applySessionStats(tx, sessionId)` (privata in `quiz-service.ts`): alla chiusura, nella stessa transazione, un upsert per domanda con l'ultima risposta data (`answeredAt` più recente). Anonimi della sala quiz: niente.
- `completeQuiz` e l'auto-fail chiudono con `updateMany({ id, status: "in_progress" })`: con due consegne contemporanee ne passa una («Sessione già completata.»), contatori una volta sola.
- `quizStudentStats` legge solo sessioni `completed` (`totalSessions`, `recentSessions`, esami); `recentSessions[].chapter` = `{ id, chapterNumber } | null` per SCHEDA e CHAPTER (additivo).
- «Ricomincia» di una scheda di capitolo nell'app = `abandon` della sessione a metà + `startChapterScheda` (sessione nuova). Il quiz in Aula (`lib/aula/live-history.ts`) non cambia.
- Test: `tests/integration/autoscuole/reg1008-abandoned-quiz.test.ts`.

## Quiz Engine

### Exam (30 domande, 20 min, max 3 errori)
- Cap 1-10: 2 domande random ciascuno = 20
- Cap 11-25: 10 capitoli random su 15, 1 domanda ciascuno = 10
- Escludi domande delle ultime 3 sessioni EXAM/PRACTICE
- Auto-fail se wrongCount > 3 (app). Nella sala quiz web niente auto-fail: `answerQuiz(..., { allowChange: true })` (REG-977)
- Esito alla consegna (EXAM e SCHEDA_ESAME, `completeQuiz`): superato se `totalQuestions - correctCount <= 3`, cioè **le domande senza risposta contano come errori** (REG-977, 16/12/2026, web e app). `passed` è salvato sulla sessione e nessuno lo ricalcola: le sessioni chiuse prima non cambiano
- Mobile: nessun feedback durante la sessione, risultati solo alla fine

### Practice (30 domande, no timer, no auto-fail)
- Stesse domande di Exam (stessa `generateExamQuestions`)
- `timeLimitSec = null`, `passed = null`
- Mobile: feedback immediato domanda per domanda (banner + hint)
- Escluso da exam stats e readinessScore (filtra solo EXAM)

### Chapter (max 20 domande)
- Priorità: mai viste > sbagliate > corrette

### Review (max 20 domande)
- Domande con timesCorrect < timesAnswered
- Ordine: ratio peggiore prima, poi più vecchie
- Se < 10 errori, completa con domande dai capitoli deboli

## Domande ritirate dal listato ministeriale (REG-979)

Il banco segue il listato ufficiale «Conseguimento A-B» del Portale dell'Automobilista (versione 21/09/2026: 7.020 affermazioni). Le domande che il listato non ha più **non si cancellano**: `retiredAt` + `retiredReason` (es. `listato-ab-2026-09-21`).

- **Escluse** da: simulazioni d'esame/esercitazione e quiz per capitolo (`quiz-engine.ts`), ripasso errori, schede nuove (`quiz-schede-generator.ts`, `scripts/quiz-schede-seed.ts`), quiz Aula casuali e selettore domande Aula, conteggi capitolo e progressi/readiness (stat filtrate con `question: { retiredAt: null }` in `quiz-service.ts` e `autoscuole-quiz.actions.ts`).
- **Restano** dove c'è storico: sessioni già fatte e in corso (hanno le loro `questionIds`), risposte, `QuizStudentQuestionStat`, slide Aula che le citano per id.
- **Listato nuovo**: `npx tsx scripts/quiz-listato/parse.ts <pdf>` (pdftotext; aggiornare META) → `scripts/quiz-listato/compare.ts` (rapporto in `content/quiz-listato/`, `--apply` ritira) → `scripts/quiz-listato/fix-schede.ts --apply` e `fix-text.ts --apply` (grafia ufficiale dei testi del cap. 23; toglie le ritirate dalle schede salvate, standard e giri REG-975: capitolo = tolta, esame = sostituita con una dello stesso capitolo, resta da 30). `--apply` si rifiuta se ci sono risposte cambiate o domande nuove: quelle si decidono a parte.

## readinessScore (0-100)

Media pesata:
- % domande tentate su totale, solo domande in uso (peso 30%)
- % risposte corrette su tentate (peso 40%)
- % ultimi 3 esami superati (peso 30%)

## API Routes

| Route | Method | Action |
|-------|--------|--------|
| `/api/autoscuole/quiz/chapters` | GET | getQuizChapters |
| `/api/autoscuole/quiz/sessions` | POST | startQuizSession |
| `/api/autoscuole/quiz/sessions/[id]` | GET | getQuizSessionResult |
| `/api/autoscuole/quiz/sessions/[id]/answer` | POST | submitQuizAnswer |
| `/api/autoscuole/quiz/sessions/[id]/complete` | POST | completeQuizSession |
| `/api/autoscuole/quiz/sessions/[id]/abandon` | POST | abandonQuizSession |
| `/api/autoscuole/quiz/stats` | GET | getQuizStudentStats |
| `/api/autoscuole/quiz/stats/owner` | GET | getQuizStudentsOverview |
| `/api/autoscuole/quiz/teoria` | GET | getTheoryOverview (REG-978) |
| `/api/autoscuole/quiz/teoria/[chapterNumber]` | GET | getTheoryChapter (REG-978) |
| `/api/autoscuole/quiz/teoria/[chapterNumber]/temi/[slug]` | GET | getTheoryTopic (REG-978) |
| `/api/autoscuole/quiz/teoria/[chapterNumber]/completo` | GET | getTheoryChapterBundle (piano 010: argomento + pagina di ogni tema, per l'app) |
| `/api/autoscuole/quiz/ricerca` | GET | getQuizSearchPack (piano mobile 027: pacchetto della ricerca, ETag/304) |

### Lezioni di teoria e quiz del tema (REG-978)

- Servizio `lib/autoscuole/quiz-theory-service.ts` (logica pura in `quiz-theory-resolve.ts`): elenco, lezione di un argomento, tema. Ogni autoscuola vede la sua copia del tema (`QuizTheoryCompanyTopic`) se c'è, altrimenti la versione base pubblicata (`resolveTopicContent`). Le leggono tutti i membri; i progressi per tema solo l'allievo.
- Modalità `TOPIC` (`POST sessions { mode: "TOPIC", topicId }`): 20 domande dei codici del tema (`QuizArgument`, codice nel suo capitolo, mai le ritirate), prima le mai viste e le sbagliate. La sessione salva `topicId` e `chapterId` (migrazione `20261218000000_reg978_quiz_topic_sessions`, additiva).
- «Ripassa il tema»: `answer` e il risultato (`wrongAnswers[].theoryTopic`, `topic`) portano il tema della domanda, se l'autoscuola lo vede.
- Piano e modello dati: `plans/quiz/004-teoria-lezioni.md`. Doc completa in fase 12.

**Fonti di un tema** (`collectSourceIds` e `collectQuotes` in `lib/autoscuole/quiz-theory-resolve.ts`): si leggono le fonti dei blocchi `rule`, le figure dei `sign` e `sourceRefs` della versione base (programma d'esame e, dal piano 008, le affermazioni `claims` con kind `claim`). Dal piano 008 (fase 3) anche la **copia di un'autoscuola** legge i `sourceRefs` della versione base da cui è partita (`baseVersion`): prima mostrava solo le fonti dei suoi `rule`. La risposta del tema porta `quotes` (citazioni di regole e affermazioni, mai il programma) per il foglio «Fonti della lezione».

**Gate v2 e lezione di studio «a passi» (piano 008, `plans/quiz/008-aula-lezioni-in-aula.md`)**: `lib/autoscuole/quiz-theory-gate.ts` passa al 90% delle domande del tema (il resto lo copre il quiz del tema e finisce nel rapporto). Le bozze `format: "studio-v2"` sono discorsive: testo d'apertura, sezioni con titolo, ultima sezione «Ricorda» con 2–4 punti, niente `rule`/`quizTrap`; le fonti stanno in `claims` (affermazione + citazione letterale), controllate come le `rule` e salvate in `sourceRefs`. Materiale per scrivere un tema: `scripts/quiz-theory/pack.ts`. Ogni blocco `sign` ha una `explanation` (una frase, si legge nel foglio che si apre toccando il segnale; obbligatoria in studio-v2): il verificatore la legge come parte della lezione e la giudica contro il nome del segnale e le `claims` del tema (`signSupportItems`). Non conta nella lunghezza della pagina. La sala quiz la mostra nel foglio del segnale (fase 3); l'app non ha ancora le lezioni (piano mobile a parte).

**Lezione a passi in sala quiz (piano 008, fase 3)**: `TopicView` in `components/sala-quiz/Theory.tsx`. Un passo per titolo (`splitSteps`; quello che precede il primo titolo è «Introduzione»), indice a sinistra, le sezioni scorrono di lato con scroll-snap nativo, piede con «Indietro»/«Avanti» e una riga che segue lo scorrimento. Ultimo passo: «Ricorda» in un riquadro, riga «Fonti» (apre `SourcesSheet`), «Tema successivo», «Fai il quiz del tema». Segnali toccabili (`SignSheet`, nome e `explanation`). I temi si prefetchano al passaggio del mouse sulla card (cache di 2 minuti, poi si richiedono comunque all'apertura per i progressi): niente scheletro. La pagina del tema in Aula resta com'era (`LessonBody plain`).

**Pubblicare su staging e prod** (`scripts/quiz-theory/publish-from-files.ts`): prende bozza e rapporto dal repo, pubblica solo se il rapporto gate-v2 è passato ed è della stessa bozza (`blocksHash`), ogni `claim` è nel rapporto e ogni fonte ha lo stesso `textHash` nel DB di arrivo; altrimenti non scrive niente. Idempotente (salta i temi già uguali), backup JSON in `~/Developer/reglo/.claude-backups/` prima di scrivere. Senza `--apply` è una prova a secco: `DOTENV_CONFIG_PATH=.env.staging npx tsx scripts/quiz-theory/publish-from-files.ts --chapters 2,11,14 [--apply]`. La lezione in aula (solo slide) è un contenuto a parte: vedi [reglo-aula.md](reglo-aula.md) e `lib/aula/lesson-content.ts`.

## Images

413 GIF ministeriali su Cloudflare R2 con key `quiz/images/{NNN}.gif`. URL pubblica via `R2_PUBLIC_BASE_URL`.

## Connected Features

- **Settings**: `quizEnabled` flag in CompanyService.limits
- **Cache**: `QUIZ` segment, invalidated on answer/complete
- **Mobile**: QuizHomeScreen, QuizSessionScreen, QuizResultsScreen
- **Backoffice**: toggle in company drawer
- **Sala quiz (REG-975)**: pagina pubblica per i PC dell'autoscuola, stesso servizio quiz; sessioni anonime senza allievo. Vedi [sala-quiz.md](sala-quiz.md).

## Lezioni riscritte dall'autoscuola (REG-978)

Il titolare (solo `OWNER`/titolare-istruttore) riscrive i temi con le parole dell'autoscuola. La sua versione (`QuizTheoryCompanyTopic`) la leggono tutti i suoi allievi, in sala quiz e nell'app. Dal piano 006 (fase 6, dicembre 2026) si riscrive **solo da Aula**, sul tema («Modifica la lezione», `lib/actions/aula-theory.actions.ts`, vedi [reglo-aula.md](reglo-aula.md)): la voce Impostazioni › Lezioni di teoria (`TheoryLessonsPane`, `quiz-theory-settings.actions.ts`) è stata tolta.

| File | Cosa fa |
|------|---------|
| `lib/actions/aula-theory.actions.ts` | `saveAulaTheoryLesson`, `restoreAulaTheoryLesson`, `keepAulaTheoryLesson` (da Aula, solo titolare). |
| `lib/autoscuole/quiz-theory-company.ts` | Elenco, editor (immagini firmate, fonti, domande dei quizRef), salvataggio (primo salvataggio = copia legata alla versione pubblicata), ripristino (= cancella la copia), «Tieni la mia» (= `baseVersionId` alla versione pubblicata). |
| `lib/autoscuole/quiz-theory-edit.ts` | Regole pure: testi vuoti tolti al salvataggio; immagini, fonti e domande solo fra quelle dell'originale (niente inventate). |

Si possono riscrivere testi, titoli, regole (la fonte resta), tranelli, elenchi (max 5 voci), nomi dei segnali e didascalie; togliere blocchi; aggiungere paragrafi. Non si aggiungono immagini, fonti o domande. Limiti di lunghezza imposti già nei campi.

## Miniature dei temi: mai vuote (19/12/2026)

Regola di Tiziano: nessuna miniatura grigia vuota, in nessun argomento. La miniatura di un tema (sala quiz e lista temi di Aula) è, in ordine:
1. la prima figura del banco nel contenuto del tema (`coverUrl`, `topicCovers` in `lib/autoscuole/quiz-theory-service.ts`; spie colorate via `lessonFigureUrl`);
2. altrimenti una scena di Aula disegnata ferma (`coverScene`, `lib/aula/topic-covers.ts`): la scena scelta a mano per lo slug in `CHOSEN`, oppure quella della prima slide della lezione in aula che copre i codici del tema. Il componente è `SceneStill` (`components/aula-v2/Scene.tsx`, `SceneView` con `still`): niente etichette, niente pannello, passo `coverStep` (di base l'ultimo, il penultimo se ci sono veicoli), inquadratura `coverView` della scena se c'è.
3. I temi senza figura e senza scena hanno una scena disegnata apposta, con `coverOnly: true` (`lib/aula/scene-data-covers.ts`: tachimetro e cartelli dei limiti dell'argomento 11, il casco).

Il test `tests/unit/aula/topic-covers.test.ts` scorre tutti i temi con una lezione di studio e fallisce se uno resta senza figura né scena: un argomento nuovo senza figure deve aggiungere la sua scena (o la scelta in `CHOSEN`).

## Teoria nell'app (piano 010, 19/12/2026)

Le route `/api/autoscuole/quiz/teoria/*` le usa solo l'app (il web ha le sue, `/api/sala-quiz/*`, sullo stesso servizio). Aggiunte, tutte additive:
- **`media`** su ogni blocco `image`/`sign` e su `quizRef.question`, **`coverMedia`** su ogni tema dell'argomento: `{ url, crop, composite }` (`lib/quiz/figure-media.ts`). `url` è assoluto (anche le spie colorate `/aula/spie/*.png`, sull'host della richiesta: `lib/request-origin.ts`), `crop` è il riquadro utile che il web applica con l'SVG `qfig` (`[x, y, w, h, W, H]`, da `lib/quiz/figure-trim.json`), `composite` = disegno piccolo nel quadro.
- **Miniature-scena pre-renderizzate**: dove il web disegna dal vivo `SceneStill` (`coverScene`), l'app riceve in `coverMedia` un WebP 512×512 `public/aula/covers/<scena>.webp` (elenco in `lib/aula/scene-covers.json`). Si rigenerano con `scripts/aula/render-scene-covers.cjs` (dev server + pagina di sola sviluppo `app/[locale]/aula-live/cover-render`, 404 in produzione); `tests/unit/quiz/figure-media.test.ts` fallisce se una scena-miniatura resta senza immagine. `coverUrl`/`coverScene` restano quelli del web.
- **`version`** (impronta del contenuto) su argomento, tema e argomento intero; **ETag + `If-None-Match` → 304** e `Cache-Control: private, no-cache` (`lib/http/etag-json.ts`): l'app rivalida sempre, così i progressi non restano vecchi dopo un quiz.
- **Elenco per l'app**: `GET /api/autoscuole/quiz/teoria` passa `forApp` a `theoryOverview` e restituisce per ogni tema anche `progress` e `coverMedia` (il web non paga questo calcolo). `media.key` è la chiave stabile per la cache (percorso senza host).
- **Storico**: `GET /api/autoscuole/quiz/stats` → `recentSessions[].topic` per le sessioni TOPIC. **`/api/mobile/me`** → `companies[].aulaEnabled`.
- Contratto completo per l'app: `plans/quiz/010-teoria-e-aula-in-app.md`.

## Pacchetto della ricerca per l'app (piano mobile 027, 19/12/2026)

`GET /api/autoscuole/quiz/ricerca` → `getQuizSearchPack` → `lib/autoscuole/quiz-search-pack.ts`. L'app cerca in locale (domande con risposta e spiegazione) e scarica il pacchetto solo la prima volta o quando cambia.
- **Accesso**: come `/quiz/teoria` (`requireServiceAccess("AUTOSCUOLE")`, allievi e staff); l'allievo con l'app bloccata riceve **403** `{ code: "APP_BLOCKED" }` (le altre rotte quiz danno 400 con lo stesso codice).
- **Forma** (`{ success, data }` come le altre rotte): `data = { version, mediaBase, figures, questions, hints }`. `questions` sono tuple `[externalId, testo, risposta 0|1, capitolo, slug del tema | null, chiave figura | null, id spiegazione | null]`, solo `retiredAt = null`, ordinate per capitolo ed externalId. Lo slug c'è SOLO se il tema è visibile all'autoscuola (stesso filtro `visibleTopicWhere` dell'elenco, `kind: TOPIC`): il pacchetto cambia fra autoscuole solo per questo. `hints` = solo le spiegazioni usate, `descriptionHtml` ridotto a testo (`hintHtmlToText`). `figures[key] = { crop, composite }`, url = `mediaBase + key` (`R2_PUBLIC_BASE_URL`).
- **Cache**: `version` = sha1 del contenuto senza `version`; `jsonWithEtag` → ETag/304. Domande, spiegazioni e legami argomento → tema restano in memoria 5 minuti per istanza (cambiano solo all'import di un listato), i temi visibili si leggono a ogni richiesta.
- **Peso** (staging, 19/12/2026): 7.026 domande, 454 spiegazioni, 408 figure → 1,48 MB grezzi, **254 KB gzip**, 171 KB brotli. Limite del contratto: 400 KB compressi (test in `tests/unit/autoscuole/quiz-search-pack.test.ts`).
- Contratto: `reglo-mobile` `plans/design-system/027-ricerca-teoria.md` («Contratto backend (fase 3)»).

