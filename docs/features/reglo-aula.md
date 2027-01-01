# Reglo Aula — Lezioni di teoria in aula

Gestione delle **lezioni di teoria in aula fisica** per le autoscuole. Dal dicembre 2026 (REG-978, Aula v2) Aula si apre sulle **lezioni di Reglo** (le stesse della teoria degli allievi): il docente le presenta così come sono, generate dal vivo con le scene animate, e il titolare può riscriverle con le parole dell'autoscuola. In più ci sono le **presentazioni tue** a slide (pacchetti `.rppt`), da zero o duplicate da un argomento, e il **quiz in classe**: gli studenti entrano scansionando un **QR sul proiettore**, inseriscono un nome (nessun login), rispondono vero/falso, e al "reveal" del docente compare a schermo chi ha risposto giusto e chi sbagliato.

Feature **strettamente integrata in Reglo** (non è un prodotto a parte): vive dentro l'app Next esistente, riusa auth, Prisma, design system e la banca domande del Quiz Teoria. È un **catalogo a sé**: NON tocca Appointments, Payments, Booking o Swaps.

## Architettura (decisioni chiave)

| Decisione | Scelta | Motivo |
|-----------|--------|--------|
| Collocazione | Modulo dentro l'app Next esistente (no app/repo separati) | Riuso massimo (banca domande, auth, cache, design system); deploy unico |
| Realtime quiz live | **Polling su Redis** (~1.5s) | Nessun vendor/infra nuova; Redis già presente; latenza invisibile in aula |
| Identità studente live | **Anonimo solo-nome** | Zero attrito in aula, nessun login, nessun problema privacy; quiz effimero (0 storico) |
| Storage slide | **Pacchetto JSON (`.rppt`) su R2 + puntatore in `AulaLesson`** | Fuori dal DB (lean), portabile, "ognuno le sue"; il DB tiene solo metadati |
| Storage quiz live | **Solo Redis, effimero (0 storico MVP)** | Nessuna tabella DB per il live; sparisce a fine lezione |
| Proprietà slide | **Lezioni di Reglo generate dal vivo + presentazioni dell'autoscuola** | Il contenuto pronto sono le lezioni di teoria (nessun pacchetto da mantenere); la copia a slide nasce solo con «Duplica come presentazione tua». I modelli globali (`isTemplate`) sono stati tolti dall'interfaccia nella fase 6 (0 su dev e prod); la colonna resta, innocua |
| Punteggio live | **Semplice giusto/sbagliato** (no punti velocità/classifica) | Fedele al requisito; classifica rimandabile a fase 2 |
| Sorgente domande live | `QuizQuestion` filtrate per capitolo della lezione + selezione manuale docente | Riuso banca esistente, nessuna duplicazione |

## Due superfici UX

| Superficie | Path | Auth | Note |
|------------|------|------|------|
| **Console docente** (proiettore) | `app/[locale]/aula/...` | owner / instructor | Catalogo delle lezioni di Reglo, presentazione full-screen, le tue presentazioni ed editor, quiz in classe |
| **Join studente** (da QR) | `app/[locale]/aula-live/[code]/...` | **pubblica, no login** | Pagina leggera: inserisci nome → rispondi. Pubblica via `publicRoutes` (`lib/constants`); sotto `[locale]` perché il root layout con `<html>/<body>` è in `app/[locale]/layout.tsx` |

## Data Model

Impronta deliberatamente minima: **una sola tabella Postgres** (puntatori), il **contenuto slide su R2** (pacchetti `.rppt`), il **quiz live tutto in Redis** (effimero, nessuno storico). Le immagini non stanno mai nel DB.

### Postgres (unica tabella)

- **AulaLesson** — riga leggera, solo metadati + puntatore al pacchetto slide su R2.
  - Campi: `id`, `companyId`, `chapterId` FK→`QuizChapter` (nullable, l'argomento), `title`, `description`, `order`, `isTemplate`, `sourceLessonId`, `packageR2Key` (string → l'oggetto `.rppt` su R2), `createdAt`, `updatedAt`.
  - Ogni riga è una presentazione di un'autoscuola (`isTemplate = false`). `companyId = null` / `isTemplate = true` / `sourceLessonId` servivano ai modelli globali di Reglo, tolti nella fase 6: le colonne restano senza uso.

### R2 (contenuto slide — i pacchetti `.rppt`)

- **Pacchetto slide** = oggetto JSON su R2 (il "`.rppt`"), referenziato da `AulaLesson.packageR2Key`.
  - Presentazione dell'autoscuola: `aula/{companyId}/{lessonId}.json`
  - Forma: `{ version, slides: SlideBlock[][] }` — array ordinato di slide, ogni slide è un array di blocchi (sotto).
  - **Salva** = l'editor riscrive l'oggetto su R2. Export/import come file scaricabile è fase 2 (il formato è già questo → gratis).
- **Immagini slide** = binari su R2 (`aula/{companyId}/assets/{uuid}.{ext}`); nel pacchetto resta solo l'`r2Key`.

### Redis (quiz live — effimero, 0 storico)

Il quiz live **non ha tabelle Postgres**. Sessione, partecipanti, risposte e conteggi vivono solo in Redis con TTL e spariscono a fine lezione:

```
aula:live:{joinCode}              → { status, lessonId, teacherId, questionIds[], currentQuestionId, revealed, updatedAt }
aula:live:{joinCode}:participants → set/hash { participantId → { name, rejoinToken } }   (nome univoco per sessione)
aula:live:{joinCode}:answers:{questionId} → hash { participantId → answer(bool) }
aula:live:{joinCode}:seen         → hash { participantId → ultimo battito ms }   (REG-982)
aula:live:{joinCode}:away         → hash { participantId → "1" fuori pagina }     (REG-982)
```

- **Nome univoco per sessione**: al join un nome già preso viene rifiutato. Il **rientro** dopo disconnessione avviene via `rejoinToken` salvato sul device, non via nome.
- Chi non risponde prima dello stop non compare nelle answers → mostrato come **"non risposto"** (distinto da sbagliato).
- Correttezza calcolata confrontando `answer` con `QuizQuestion.correctAnswer` (letta dal DB) al momento del reveal.

### Riuso (read-only)

- **QuizQuestion** / **QuizChapter** (Postgres) + **immagini quiz su R2** (`quiz/images/{NNN}.gif`) — banca domande globale del Quiz Teoria (7.165 domande V/F, 25 capitoli). Aula la **legge** per popolare il quiz live e mostrare le immagini; non la modifica. È un **asset aziendale già centralizzato**, non duplicato.

### Due modalità di quiz (`mode` in Redis: `LIVE` | `EXAM`)

Il docente sceglie la modalità all'avvio, nel foglio «Quiz in classe» (una domanda alla volta / tutte insieme):

- **LIVE** (Kahoot): una domanda alla volta, a ritmo del docente, reveal per domanda. Stati: `LOBBY → QUESTION_OPEN → QUESTION_REVEALED → … → ENDED`.
- **EXAM** (verifica): **tutte le domande insieme** sul telefono, lo studente risponde in autonomia (può cambiare risposta finché non si termina). Al **"Termina & correggi"** si correggono in massa: il **proiettore mostra la classifica per studente** (nome + punteggio), e ogni studente vede sul telefono il proprio punteggio + correzione domanda per domanda. Stati: `LOBBY → IN_PROGRESS → ENDED`. Durante `IN_PROGRESS` il proiettore mostra **solo QR + avanzamento** (`X/Y hanno completato`), nessuna domanda a schermo (anti-copiatura).

### Stati del quiz live (macchina a stati in Redis, campo `status`)

`LOBBY` (QR sul proiettore, studenti entrano / standby) · `QUESTION_OPEN` (LIVE: domanda aperta, testo+bottoni sul telefono, solo QR sul proiettore) · `QUESTION_REVEALED` (LIVE: risposta + chi giusto/sbagliato sul proiettore) · `IN_PROGRESS` (EXAM: tutte le domande aperte sul telefono) · `ENDED`. Nessun timer. *(Non è un enum Prisma: è un valore di stato in Redis.)*

### Blocchi slide (contenuto del pacchetto `.rppt`)

Set chiuso e minimo, validato con Zod in `lib/aula/slides.ts`:

```ts
type SlideBlock =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "image"; r2Key: string; caption?: string }
  | { type: "bullets"; items: string[] }
  | { type: "quizRef"; questionId: string }  // richiama una QuizQuestion
```

## Feature Flag

`ServiceLimits.aulaEnabled` (boolean, default `false`), toggle dal backoffice — stesso pattern di `quizEnabled`. Vedi `lib/services.ts`.

## Realtime — polling su Redis

Tutto lo stato del quiz live sta **solo in Redis** (vedi chiavi sopra), aggiornato dalle azioni del docente e letto in polling dagli studenti. Nessuna scrittura su Postgres, nessuno storico (scelta MVP).

```
docente  → server action (open/reveal/next/end) scrive lo stato in Redis
studente → GET /api/aula/live/{code}/state ogni ~1.5s legge lo stato
studente → POST /api/aula/live/{code}/answer invia la risposta (solo se QUESTION_OPEN)
proiettore (console docente) → stesso polling: in QUESTION_OPEN mostra solo QR + conteggio, al reveal mostra giusto/sbagliato
```

### Comportamento proiettore vs telefono (importante)

Il **quiz va una domanda alla volta**, a ritmo del docente. La divisione degli schermi è asimmetrica per evitare che gli studenti "copino" guardando il proiettore:

- **Proiettore — mentre la domanda è aperta (`QUESTION_OPEN`)**: mostra **solo il QR code** (così i ritardatari entrano comunque) + una **barra comandi minima** per il docente (contatore "X risposte" + Stop/Next). NON mostra il testo della domanda né le risposte. Il docente controlla dallo **stesso schermo proiettato** (modello Kahoot), nessun secondo device.
- **Telefono studente — `QUESTION_OPEN`**: mostra **testo domanda + immagine (se presente) + due bottoni Vero/Falso**.
- **Proiettore — al `reveal` (`QUESTION_REVEALED`)**: compaiono la **domanda, la risposta corretta e chi ha risposto giusto/sbagliato** (per nome).
- **Telefono studente — `QUESTION_REVEALED`**: "giusto / sbagliato".
- Tra una domanda e l'altra il docente torna alle slide (modalità teaching) sul proiettore.

Le **immagini** delle `QuizQuestion` (GIF ministeriali su R2) vengono mostrate quando presenti.

## Files

### Backend

| File | Purpose |
|------|---------|
| `prisma/schema.prisma` | **1 sola tabella** `AulaLesson` (puntatori). Nessuna tabella per il quiz live (Redis) né per le slide (R2) |
| `lib/services.ts` | `aulaEnabled` in `ServiceLimits` |
| `lib/aula/access.ts` | `requireAulaTeacher`, `requireAulaOwner` |
| `lib/aula/catalog.ts` | letture del catalogo: home, argomento, tema |
| `lib/aula/live-presentation.ts` | presentazione generata dal vivo dalla lezione (`toLive`) |
| `lib/aula/scenes.ts`, `scene-geometry.ts`, `scene-data-{2,11,14}.ts` | scene animate legate alle figure del quiz o a un paragrafo |
| `lib/aula/resume.ts` | «Riprendi» (localStorage) |
| `lib/aula/public-url.ts` | URL pubblico del QR e della console |
| `lib/aula/decks.ts` | letture delle presentazioni tue |
| `lib/aula/slides.ts` | Tipi `SlideBlock` + schema Zod del pacchetto `.rppt` (max 400 slide; `text.note` = riga piccola sotto il testo, la fonte delle regole) |
| `lib/aula/theory-slides.ts` | conversione pura lezioni di teoria → slide (`theoryToSlides`), per «Duplica come presentazione tua» |
| `lib/aula/package-store.ts` | Read/write del pacchetto slide su R2 e upload delle immagini |
| `lib/aula/live-state.ts`, `live-public.ts`, `live-presence.ts` | Stato del quiz live su Redis (sessione, partecipanti, risposte, presenza, TTL), snapshot pubblico e regole del semaforo (REG-982) |
| `lib/actions/aula.actions.ts` | `createAulaLessonFromTheory`, `deleteAulaLesson`, `uploadAulaImage`, `resolveAulaImageUrl`, quiz in classe (`createAulaTheoryLiveSession` e comandi della console) |
| `lib/actions/aula-decks.actions.ts` | scritture delle presentazioni tue (fase 5) |
| `lib/actions/aula-theory.actions.ts` | modifica delle lezioni di Reglo (solo titolare) |
| `lib/autoscuole/quiz-theory-service.ts` | `theoryForAula`, `theoryChapter`, `theoryClassQuizPool`: temi nella versione che vede l'autoscuola |
| `lib/autoscuole/quiz-theory-company.ts` | copia della lezione per autoscuola (salva, ripristina, tieni la mia) |
| `lib/autoscuole/cache.ts` | segmento cache `AULA` |
| `app/api/aula/live/[code]/join/route.ts` | POST — join partecipante (nome) |
| `app/api/aula/live/[code]/state/route.ts` | GET — stato live (polled) |
| `app/api/aula/live/[code]/answer/route.ts` | POST — invio risposta |
| `scripts/aula-seed-test.ts`, `scripts/aula-seed-demo.ts` | accendono Aula su una company e creano una presentazione di prova |

### Web App

| File | Purpose |
|------|---------|
| `app/[locale]/aula/layout.tsx` | mette `AulaBase` (percorso di base) |
| `app/[locale]/aula/page.tsx` | home (`components/aula-v2/Home.tsx`) |
| `app/[locale]/aula/argomenti/[n]/page.tsx`, `.../temi/[slug]/page.tsx` | argomento e tema |
| `app/[locale]/aula/presenta/[n]/page.tsx` | presentazione delle lezioni di Reglo |
| `app/[locale]/aula/presentazioni/page.tsx`, `[id]/page.tsx`, `[id]/presenta/page.tsx` | le tue presentazioni, editor, presentazione |
| `app/[locale]/aula/live/[code]/page.tsx` | console del quiz in classe (`LiveConsole.tsx`) |
| `app/[locale]/aula-live/page.tsx`, `[code]/page.tsx` | pagina del codice e telefono dello studente (pubbliche via `publicRoutes`, no auth) |
| `middleware.ts` + `lib/constants.ts` | `/aula-live` e `/aula-live/[^/]+` in `publicRoutes` (no auth, sì i18n) |
| `components/aula-v2/*` | tutta l'interfaccia di Aula (stessi token della sala quiz, `aula.module.css`) |
| `components/pages/Aula/aula-errors.ts` | messaggi d'errore in italiano per le azioni |
| `components/Layout/AppSidebar.tsx` | Link "Aula" in sidebar |
| `components/pages/Backoffice/BackofficeCompaniesPage.tsx` | Toggle `aulaEnabled` per company |

## Aula v2 — catalogo, tema e modifica (REG-978, piano 006, fase 3)

Aula si apre sulle **lezioni di Reglo** (piano `plans/quiz/006-aula-v2.md`). Rotte vere:

| Rotta | Cosa |
|---|---|
| `/aula` | home: argomento in evidenza, «Quiz in classe», «Le tue presentazioni», elenco argomenti |
| `/aula/argomenti/[n]` | temi dell'argomento; riga «La tua versione» / «Reglo l'ha aggiornata» (la seconda solo al titolare) |
| `/aula/argomenti/[n]/temi/[slug]` | il tema come lo leggono gli allievi; «Presenta il tema», «Quiz in classe», «Modifica la lezione» (solo titolare), «Fonti» |
| `/aula/presenta/[n]?tema=` | presentazione generata dal vivo dalla lezione (`lib/aula/live-presentation.ts`), con le scene animate degli incroci (`lib/aula/scenes.ts`) |
| `/aula/presentazioni` | le tue presentazioni (fase 5, sotto) |

- **Ingresso dalla web app** (dal 18/12/2026 spazio a parte, non una tab: decisione di Tiziano, la UI di Aula resta com'è): voce «Reglo Aula» in cima al menu hamburger di `AutoscuoleShell.tsx`, con icona `public/images/nav/aula-3d.png`. Si vede solo con `isAulaEnabled` (`lib/services.ts`: `aulaEnabled`, mai solo-Segretaria, consorzio o affiliato senza Reglo) e ruolo titolare/istruttore (`CompanyInfo.autoscuolaRole`, da `getCompanyContext`). Passaggio semplice in `components/aula-v2/navigation.ts` (decisione di Tiziano del 18/12/2026, dopo aver provato e scartato pannello che si allarga, puntini e attesa della pagina pronta): al tocco su «Reglo Aula» o «Torna a Reglo» si naviga con una dissolvenza incrociata di 200 ms, solo opacity, fatta con le View Transitions del browser (`crossfadeTo`; durata e curva in `assets/styles/globals.css`, `html[data-crossfade]`). La pagina di partenza resta ferma finché quella d'arrivo non è montata (`crossfadeArrived` in `AulaBase` e in `AutoscuoleShell`), poi le due sfumano una nell'altra; le animazioni d'ingresso della pagina d'arrivo si chiudono subito e `PageWrapper` salta la sua entrata (`isCrossfading`). Senza View Transitions si naviga e basta. Il ritorno va alla pagina da cui si era entrati (sessionStorage `reglo-aula-return`, altrimenti l'agenda). Prefetch normale di Aula all'apertura del menu e della rotta di ritorno dentro Aula, codice della scheda di ritorno (Allievi/Agenda) caricato in anticipo, Allievi tiene in memoria l'ultima lista: al ritorno niente segnaposto. Niente riduzione per «Riduci movimento».
- **Accesso** (`lib/aula/access.ts`): `requireAulaTeacher` = AUTOSCUOLE + `aulaEnabled` + titolare/istruttore (lo usano anche le azioni di `aula.actions.ts`); `requireAulaOwner` = in più solo titolare o titolare-istruttore. Il modulo Teoria **non** serve.
- **Dati** (`lib/aula/catalog.ts`): `aulaContext`, `aulaHome`, `aulaChapter`, `aulaTopic` (il tema + `{mine, baseChanged, original}` per il confronto).
- **Scritture** (`lib/actions/aula-theory.actions.ts`, solo titolare): `saveAulaTheoryLesson`, `restoreAulaTheoryLesson`, `keepAulaTheoryLesson`. Riusano `lib/autoscuole/quiz-theory-company.ts`, la stessa copia per autoscuola che leggono gli allievi nella teoria. È l'unico posto dove si riscrive una lezione: la voce Impostazioni › Lezioni di teoria è stata tolta nella fase 6. Dopo la scrittura la pagina fa `router.refresh()`; niente aggiornamenti ottimistici.
- **UI** (`components/aula-v2/*`): il percorso di base arriva da `AulaBase` (`base.tsx`, messo dal layout `app/[locale]/aula/layout.tsx`). `Topic.tsx` riceve lo stato e le azioni; `LiveTopic.tsx` le collega al server.
- All'istruttore non si propone niente che il server rifiuterebbe: niente «Modifica», niente «Reglo ha aggiornato questa lezione», niente «Ripristina».
- Test: `tests/unit/aula/aula-theory-actions.test.ts`.

## Aula v2 — Riprendi e quiz in classe (REG-978, piano 006, fase 4)

- **Riprendi** (`lib/aula/resume.ts`): la posizione dell'ultima presentazione resta **sul PC** (localStorage `reglo-aula:riprendi`, 14 giorni, cancellata all'ultima slide). La salva `Present.tsx` a ogni slide; `Home.tsx` la legge dopo il montaggio. Niente DB.
- **Clic**: la card del tema (`Chapter.tsx`) apre il tema; il bottone «Presenta» a parte presenta subito (home → argomento → Presenta = 2 clic; «Riprendi» = 1).
- **Quiz in classe dalle lezioni di Reglo**: `createAulaTheoryLiveSession({ chapterNumber, topicSlug?, count: 10|20|30, mode })` in `aula.actions.ts`, domande da `theoryClassQuizPool` (`quiz-theory-service.ts`: tema per slug, o tutto l'argomento). La sessione Redis ha `lessonId: null`, `companyId` (per la manutenzione) e `title`.
- **Rotte**: console `/{locale}/aula/live/[code]` → `components/aula-v2/LiveConsole.tsx`; telefono `/aula-live/[code]` → `LivePhone.tsx`; «scrivete il codice» `/aula-live` → `LiveCode.tsx` (pubblica, in `publicRoutes`). Il QR punta a `/aula-live/<CODICE>` **senza lingua** (il middleware aggiunge la lingua da solo).
- **Snapshot** (`lib/aula/live-public.ts`): in più `title`, `names` (chi è entrato), `answeredCount` (LIVE, domanda aperta) e `summary` a quiz finito («Com'è andata»: percentuale giuste, quanti con al massimo 1 errore, classifica, le 3 più sbagliate; le vuote contano come errori).
- **EXAM («Tutte insieme»)**: atrio → `IN_PROGRESS` → «Termina il quiz» (`ENDED`). La fine (REG-982 fase 5) ha due strade: l'approfondimento (media e domande dalla più sbagliata, vedi sotto) e «Rivedi le domande» (`REVIEWING`, correzione una alla volta sulla console, telefoni sulla loro correzione) → all'ultima domanda «Com'è andata» torna alla fine.
- **Immagini**: lo stato si rilegge ogni 1,5 s con URL firmati nuovi; console e telefono tengono il primo URL per domanda (`useStableImage.ts`), sennò la figura non si vede mai.
- **Bug corretto**: `getAnswers` confrontava solo con la stringa `"1"`, ma Upstash restituisce il numero `1`, quindi ogni «Vero» veniva letto come «Falso». Ora c'è `parseStoredAnswer` (test in `tests/unit/aula/live-state.test.ts`). In produzione va con un hotfix a parte su `main`.

## Aula v2 — Le tue presentazioni e scene dell'argomento 11 (REG-978, piano 006, fase 5)

- **Rotte**: lista `/{locale}/aula/presentazioni` (`AulaDecks`), editor `/{locale}/aula/presentazioni/[id]` (`AulaDeckEditor`), presentazione `/{locale}/aula/presentazioni/[id]/presenta` (la stessa `AulaPresent` delle lezioni di Reglo, con `remember={false}`: «Riprendi» resta per le lezioni di Reglo). Componenti in `components/aula-v2/{Decks,DeckSheets,downscale}`.
- **Letture** (`lib/aula/decks.ts`): `listDecks`, `deckForEditor`, `deckPresentation`, `deckAssets`, `quizChapters`. Si aprono solo le presentazioni della propria autoscuola (`isTemplate: false`); le altre danno 404.
- **Scritture** (`lib/actions/aula-decks.actions.ts`, titolare e istruttore come l'editor di prima):
  - `createAulaDeck`: «Nuova presentazione», nasce con una slide col titolo;
  - `saveAulaDeck`: nome, argomento (`chapterNumber` o `null`) e slide in una richiesta sola;
  - `duplicateAulaChapter`: «Duplica come presentazione tua» dall'argomento, tutti i temi copiati a slide con `createAulaLessonFromTheory`;
  - `createAulaDeckLiveSession`: quiz in classe con le domande delle slide, oppure a caso dall'argomento se non ce ne sono. Senza domande e senza argomento la voce non compare;
  - `listAulaDeckQuestions` e `resolveAulaDeckQuestion`: il foglio «Domanda».
  Test in `tests/unit/aula/aula-decks-actions.test.ts`.
- **Editor**:
  - nome modificabile in alto e argomento in un foglio con i 25 argomenti o «Nessun argomento»;
  - rail con «+ Slide» (dopo quella aperta); la slide aperta si sposta o si elimina dalla barra in basso;
  - blocchi titolo, testo, elenco (Invio fa un punto nuovo), foto con didascalia (ridotta nel browser a 1600 px) e domanda, che diventa una slide a sé con «Vedi soluzione»;
  - «Salva» è spento finché non cambi niente; «Presenta» salva prima di partire;
  - uscendo con modifiche c'è il dialog «Uscire senza salvare?», e il `beforeunload` copre ricarica e chiusura.
- Nelle presentazioni tue le figure del quiz che hanno una scena si animano come nelle lezioni di Reglo (`toLive`).
- **Scene legate a un paragrafo** (argomento 11, `lib/aula/scene-data-11.ts`): `SceneSpec.anchor = { chapter, text }`. La scena compare dopo la slide che contiene quella frase (`sceneKeysForText`: minuscole, apostrofi e spazi uniformati). Se il testo della lezione cambia e la frase non c'è più, la scena non compare. Oggi sono due: il pallone in città e la precedenza all'incrocio. Restano statiche, per scelta, le figure 614, 638, 654, 665, 667, 668 e 669.
- **QR e indirizzo della console** (`lib/aula/public-url.ts`): si usa `NEXT_PUBLIC_SERVER_URL`, se non è un host locale, altrimenti l'host della pagina. In produzione è `app.reglo.it/aula-live`, mai `127.0.0.1`.

## Aula v2 — pulizia (REG-978, piano 006, fase 6)

Tolto il vecchio, che le fasi 3–5 avevano sostituito:
- la lista e l'editor di prima (`AulaLessonsPage`, `AulaLessonEditor`, `/aula/[lessonId]`), la presentazione scura (`AulaSlideShow`), il dialog «Dalla teoria» (`AulaTheoryDialog`), la console e il telefono vecchi (`AulaLiveConsole`, `AulaStudentPlayer`);
- i modelli «Lezioni standard (Reglo)» con «Personalizza» (`forkAulaLessonTemplate`, `copyPackage`, `templatePackageKey`): non ce n'era nessuno, né su dev né in produzione;
- la voce Impostazioni › Lezioni di teoria (`TheoryLessonsPane`, `quiz-theory-settings.actions.ts`): le lezioni si riscrivono da Aula, sul tema. Un vecchio link `?pane=theory` apre «Informazioni aziendali»;
- le anteprime `/aula/anteprima/**` (`lib/aula/v2-preview.ts`, `PreviewTopic`, `Live.tsx`) e le prop che servivano solo a loro (`vista`, `preview`, `resume`, `quizOpen`, `initialDraft`);
- le azioni rimaste senza uso: `listAulaLessons`, `getAulaLesson`, `createAulaLesson`, `listAulaTheoryChapters` (+ `theoryChaptersForAula`), `saveAulaPackage`, `createAulaLiveSession`, `openAulaQuestion`, `nextAulaQuestion`, `listAulaChapters`, `listAulaChapterQuestions`, `resolveAulaQuizRefs`.

## Aula v2 — Lezione in aula (piano quiz/008, fase 4)

Per gli argomenti in `AULA_LESSON_CHAPTERS` (`lib/aula/lesson-chapters.ts`, oggi 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19; fase 5 del piano 008 aggiunge gli argomenti uno alla volta) «Presenta» proietta la **lezione in aula** versionata nel repo (`content/aula-lezioni/chNN.json`, validata da `lib/aula/lesson-content.ts` e dal gate `scripts/aula-lezioni/gate.ts`) invece della presentazione generata dal testo di studio. Uguale per tutte le autoscuole (anche quelle con temi personalizzati: la loro copia resta nella pagina del tema e in sala quiz). Niente DB.

- `lib/aula/lesson-registry.ts` (server): importa i file, li valida (un file non valido = si torna al builder di prima), codici dei temi, riferimenti delle fonti.
- `lib/aula/live-presentation.ts`: `livePresentation(..., { format })` → `lessonPresentation` (slide `kind: "lesson"`) o `textPresentation` (il builder di prima). `LivePresentation.format` = `"lezione" | "testo"`.
- `components/aula-v2/SlideView.tsx` → `LessonSlide`: 1:1 con le anteprime approvate (titolo, 2 righe o 3 punti, figure in fila col nome). Con `scene`, il primo «Avanti» sfuma la slide e fa entrare la scena nella stessa slide (`slideSteps`). Slide `quiz`: «Inizia» apre il quiz in classe.
- Fonti: mai a schermo; pillola «Fonti» nei comandi → foglio con la frase della legge per ogni affermazione della slide.
- «Presenta il tema»: copertina del tema + slide i cui `codes` toccano i codici del tema + «Quiz in classe» (`slidesForTopic`).
- «Riprendi»: salva `format`; una posizione della presentazione di prima su un argomento passato alla lezione in aula si ignora.
- Scene nuove con la strada e i segnali a bordo (`board.kind: "road"`, `lib/aula/scene-data-2-road.ts`): `scena:02-dove` (150 m, pannello Estesa) e `scena:02-binari` (pannelli 3-2-1 barre, croce di Sant'Andrea).
- Pianta della strada vista dall'alto (`board.kind: "plan"`, fase 5): forme disegnate (`shapes`: road, walk, island, verge, line, dash, zebra…) e zone che si accendono una per passo con il nome accanto (`zones`: `step`, `until`); la zona del passo è piena in lime (mai blu), le precedenti restano col bordo. Argomento 1 (`lib/aula/scene-data-1.ts`): `scena:01-parti` (carreggiata, corsia, banchina, spartitraffico) e `scena:01-corsie` (accelerazione e decelerazione). Un passo senza veicoli deve accendere una zona o cambiare lo stato (test). La pianta può avere segnali (`signs`: posizione, icona, passo da cui compaiono). Argomento 3 (`lib/aula/scene-data-3.ts`): `scena:03-validita` (divieto di sorpasso, incrocio, segnale ripetuto dopo l'intersezione: Reg. art. 104 c. 2 e 3). Argomento 4 (`lib/aula/scene-data-4.ts`): `scena:04-passaggio` (isola di traffico, segnale di passaggio obbligatorio a destra sulla testata: Reg. art. 122). I segnali nelle scene si disegnano fedeli alla figura ministeriale (`SignGlyph`: sorpasso, obbligo-destra/sinistra), mai stilizzati. Argomento 5 (`lib/aula/scene-data-5.ts`): `scena:05-strettoia` (senso unico alternato: noi col segnale 045 aspettiamo, la rossa col 053 passa; Reg. art. 110 e 114). Argomento 6 (`lib/aula/scene-data-6.ts`): `scena:06-sorpasso` (striscia continua, poi discontinua: sorpasso del camion) e `scena:06-preselezione` (tre corsie con le frecce a terra). Nella pianta la segnaletica a terra (`line`, `dash`, `zebra`, `stop`) si disegna sopra la zona accesa. Argomento 7 (`lib/aula/scene-data-7.ts`): `scena:07-semaforo` (col rosso alla linea di arresto, poi il verde); le lanterne `semaforo-rosso/giallo/verde` sono segnali della pianta con `step`/`until` per cambiare luce. Argomento 8 (`lib/aula/scene-data-8.ts`): `scena:08-preavviso` (cartello blu col bivio a T, poi la svolta). Argomento 9 (`lib/aula/scene-data-9.ts`): `scena:09-cantiere` (corsia chiusa: segnale giallo, coni e barriera visti dall'alto, cambio di corsia). Argomento 10 (`lib/aula/scene-data-10.ts`): `scena:10-inizio-fine` (divieto di sosta con i pannelli di inizio e di fine, modello II.5; il tratto in mezzo si accende). Argomento 12 (`lib/aula/scene-data-12.ts`): `scena:12-distanza` (l'auto davanti frena: distanza di sicurezza, poi spazio di reazione e spazio di frenatura). Argomento 13 (`lib/aula/scene-data-13.ts`): `scena:13-svolta-sinistra`, `scena:13-cambio-corsia`, `scena:13-immissione`, `scena:13-inversione` (più la rotatoria `quiz/images/029.gif`). Argomento 15 (`lib/aula/scene-data-15.ts`): `scena:15-sorpasso`, `scena:15-dosso`, `scena:15-sorpasso-destra`, `scena:15-sorpassato`. Argomento 16 (`lib/aula/scene-data-16.ts`): `scena:16-dove-sostare`, `scena:16-portiera`, `scena:16-piazzola`. Argomento 17 (`lib/aula/scene-data-17.ts`): `scena:17-triangolo`, `scena:17-autostrada`, `scena:17-ciclomotore`. Secondo passaggio (`lib/aula/scene-data-pass2.ts`, 19/12): `scena:03-senso-vietato`, `scena:03-fine-limite`, `scena:03-divieto-sorpasso`, `scena:04-direzione`, `scena:07-giallo`, `scena:07-svolta-pedoni`, `scena:09-veicolo-operativo`, `scena:12-sgombraneve`; riusate in altri argomenti `scena:06-preselezione` (8), `scena:02-dove` (10), `scena:15-sorpasso` (12). Un veicolo che arriva in fondo al percorso sparisce solo se il percorso esce dal quadro; se finisce dentro (parcheggiato, nella piazzola) resta visibile. Segnali nuovi in `SignGlyph`: triangolo, senso vietato, limite 50 e fine limite, direzione obbligatoria a destra.
- Luci dei veicoli (fase 7, argomento 18, `lib/aula/scene-data-18.ts`): nello stato della scena `beams` (id → `off`/`low`/`high`: cono di luce davanti al veicolo, si allunga e si accorcia con una scala sul compositore) e `blink` (id → `left`/`right`/`hazard`: frecce ambra che lampeggiano); `initial` dà lo stato prima del primo passo; `stopAt` può essere una lunghezza per veicolo (`{ N: 650, T: 200 }`) per far viaggiare insieme veicoli a velocità diverse. Scene: `scena:18-incrocio` (abbaglianti → anabbaglianti all'incrocio), `scena:18-frecce` (frecce nel sorpasso), `scena:18-quattro-frecce`. Tavola `rear` (l'auto vista da dietro, stato `tail`/`reflect`/`plate`): `scena:18-retro`. Spie del cruscotto nelle lezioni nel loro colore vero: `lib/aula/lesson-figures.ts` + `public/aula/spie/` (le domande restano col pittogramma nero del banco).
- Cinture, casco e dispositivi di sicurezza (fase 7, argomento 19): tavole disegnate `seat` (posto in auto visto di fianco: cintura, poggiatesta, airbag; con `child` il seggiolino rivolto all'indietro e l'airbag frontale) e `rider` (motociclista: casco, giacca, guanti, stivali), stato `on` per parte. Scene `scena:19-posto-di-guida`, `scena:19-seggiolino`, `scena:19-motociclista` (`lib/aula/scene-data-19.ts`).
- Slide con punti e senza figure: i punti diventano **schede** affiancate (`lessonCards` in `SlideView.tsx`): il pezzo prima dei due punti in grande, il resto sotto in grigio.
- Slide di solo testo (niente punti né figure): mai un paragrafo in alto e il resto vuoto. Con una scena accanto (quella della slide, al passo 0, oppure `aside`/`asideStep` nel JSON: fotogramma fermo di una scena del tema con `SceneStill`) il disegno sta a destra del testo (`.lessonSide`); senza, titolo e testo grandi e centrati (`.lessonSolo`).
- Veicoli delle scene sempre dentro la tavola (piano 009): `lib/aula/scene-motion.ts` (`sceneGoals`) tiene ogni veicolo nel tratto del tracciato in cui sta tutto nel quadro. Prima del via aspetta al bordo d'ingresso (in coda resta fuori se non ci sta tutto); alla fine resta fermo al bordo d'uscita, ed esce dal quadro solo se un altro veicolo si ferma sullo stesso punto. Il treno è escluso. Le etichette a pillola (`Pill` in `Scene.tsx`) misurano il testo e restano dentro il quadro.
- Figure del ministero (piano 009): `components/sala-quiz/QuizFigure.tsx` le inquadra sul disegno con un SVG `viewBox`, col riquadro utile calcolato da `scripts/quiz/figure-trim.py` in `lib/quiz/figure-trim.json`. Le composte (disegno sotto il 60% del GIF: segnale + pannello, A/B) hanno la casella più larga, in Aula (`.slideImgWide`) e in sala quiz (`.signWide`).
- Miniature dei temi (piano 009): mai doppie nello stesso argomento (`distinctTopicCovers` in `lib/aula/topic-covers.ts`, usata da `topicCovers` in `quiz-theory-service.ts`). Le miniature-scena senza `coverView` si stringono sul soggetto del passo (`autoCoverView` in `Scene.tsx`).
- Rifiniture (19/12/2026):
  - **Pannello dei passi** (`SceneView`): tutti i passi tengono il loro posto da subito, invisibili finché non entrano. Il posto di «Riguarda» è riservato e sotto c'è sempre un margine.
  - **Misura del testo** (`components/aula-v2/fit-text.ts`, chiamata dal palco di `Present.tsx` all'apertura, a font caricato, a ogni ridimensionamento e quando entra un titolo): un titolo `h1` o un testo `[data-fit-text]` delle schede che sta su 3 o più righe con meno di 1,6 parole per riga scende di carattere, fino all'80%. Poi, se il pannello dei passi (`[data-fit-panel]`) ancora non ci sta, i passi si stringono di uno o due gradi (`data-fit`).
  - **Sala quiz**: tre segnali col pannello stanno su una riga (`.signsWideRow`); sul telefono uno per riga.
  - **ch17**: «Traino» e «Rimorchio: regole…» hanno solo figure già usate dal tema vicino, quindi prendono la scena in `CHOSEN` (`18-quattro-frecce`, `20-patente-be`).
- **Tornare indietro**: `/aula/presenta/[n]?versione=testo` riapre la presentazione di prima; per spegnere un argomento si toglie da `AULA_LESSON_CHAPTERS`.

## Duplica come presentazione tua: la conversione

«Duplica come presentazione tua» (`duplicateAulaChapter` → `createAulaLessonFromTheory`) fa una presentazione nuova dell'autoscuola con tutti i temi dell'argomento. Le slide sono una **copia**: cambiarle non tocca la lezione di teoria e le lezioni riscritte dopo non cambiano la presentazione. Si usa la versione che vede l'autoscuola (la sua copia, altrimenti l'originale Reglo).

Conversione (`lib/aula/theory-slides.ts`): copertina «Argomento N · X temi»; per ogni tema una slide titolo «Tema i di N»; ogni `heading` apre una slide; testi e regole stanno insieme fino a 3 e 480 caratteri (poi la slide continua con lo stesso titolo); `rule` = testo con la fonte in `note` («art. 142 c. 1 · Codice della strada»); segnali affiancati fino a 3 per slide (senza didascalia se uguale al titolo); `quizTrap` = «Attenzione nei quiz» (2 per slide); elenco subito sotto un titolo = nella sua slide, altrimenti «In breve»; `quizRef` a sé. Argomento 11 intero ≈ 65 slide, 14 ≈ 139, 2 ≈ 203.

## Chi è dove: presenza e domanda minima (REG-982, piano quiz/007)

- **Battito**: ogni poll del telefono (`/state?participantId=…`) scrive `seen` (solo se il partecipante è della sessione). Il telefono non fa poll a pagina nascosta.
- **Fuori pagina**: il telefono manda `navigator.sendBeacon` a `POST /api/aula/live/[code]/presence {participantId, away}` su `visibilitychange`/`pagehide`/`blur` (away) e `visible`/`pageshow`/`focus` (ritorno, più un poll subito). La route legge il body come testo (il beacon non manda `application/json`).
- **Regole** in `lib/aula/live-presence.ts` (pure, `tests/unit/aula/live-presence.test.ts`): rosso = `away` o battito più vecchio di 6 s (`STALE_MS`); a quiz finito (`REVIEWING`/`ENDED`) il rosso non conta. Chi ha risposto a tutte le domande non è mai rosso (01/01/2027, `hasFinished`, riga con `done: true` e «ha finito» in console), in tutte e due le modalità: in «una alla volta» vale dopo la risposta all'ultima, e `live-public` legge tutte le risposte solo con l'ultima domanda aperta. «Tutte insieme» in svolgimento: `at` = prima domanda senza risposta, `minQuestionIndex` = la più bassa fra i presenti, arancione chi sta sulla minima. «Una alla volta»: verde chi ha risposto alla domanda aperta/svelata, arancione chi no; in sala d'attesa tutti verdi.
- **Snapshot**: `participants: {name, state, at, done}[]` e `minQuestionIndex` solo per la console (poll senza `participantId`); sul telefono `null`. Il nome è la chiave (univoco per sessione): gli id dei partecipanti non escono mai, perché bastano per rispondere al posto di un altro.
- **Console «tutte insieme»** (fase 2.1, `components/aula-v2/LiveExam.tsx`, classi `ex*`/`tl*` in `aula.module.css`): mentre la classe risponde la console ha una scena sua, fedele 1:1 all'anteprima approvata (`/tmp/hiro-anteprime/reg-982/vista-docente.html`, scena 1). In alto: logo, «Codice», «Termina il quiz» (secondario, porta a «Com'è andata»). A sinistra: «Domanda N di T» = la minima, testo e figura grande, «X di Y hanno risposto» (Y = presenti, X = verdi) con barra nera; «Hanno finito tutti» quando nessun presente ha domande aperte; se restano solo assenti resta l'ultima minima. A destra: card «In classe N» in ordine alfabetico stabile, semaforo a tre luci (corpo grigio chiaro, verde = token lime), «alla N» o «ha finito», nome grigio se fuori, legenda in fondo. Fluidità: le luci animano solo l'opacità (260 ms), la domanda cambia nella stessa cella (vecchia su e via 180 ms, nuova su e dentro 260 ms), le figure delle 3 domande successive si precaricano, righe `memo` e FLIP solo quando qualcuno entra o esce.
- **Console «una alla volta»** (fase 3, `components/aula-v2/LiveOne.tsx`, classi `one*`): scena 2 dell'anteprima 1:1. Stessa testata e stessa card «In classe» di «tutte insieme» (`ConsoleTop`, `PresencePanel` esportati da `LiveExam.tsx`). Domanda: figura grande a sinistra, Vero/Falso impilati a destra (senza figura: affiancati), sotto il comando nero a metà riga e la riga dei numeri («X di N hanno risposto», poi «X di N giuste»). Allo svelamento la risposta giusta prende fondo `--lime-soft` con testo e spunta `--lime-ink`, sulla sbagliata compare quanti l'hanno data; nella card ✓/✕ al posto del meta (da `reveal.results`; niente segno a chi non ha risposto o è fuori). Lo svelamento non sposta niente: cambiano fondo e colore (240 ms) e i segni entrano in dissolvenza (200 ms). La domanda nuova entra salendo (260 ms), una sola volta. Vale anche per la correzione di «tutte insieme» (`REVIEWING`). «Termina il quiz» in «una alla volta» chiede conferma («Terminare il quiz?») e porta a «Com'è andata»; in correzione termina subito.
- **Spiegazione** (fase 4, rivista il 17/12 su richiesta di Tiziano; classi `oneZoom`, `oneHint`):
  - **Dati.** Lo snapshot porta `question.hint {title, blocks}` **solo alla console** (poll senza `participantId`) e **solo a domanda svelata** (LIVE `QUESTION_REVEALED`, EXAM `REVIEWING`/`ENDED`).
    - I testi vengono da `QuizHint.descriptionHtml`, passato a `hintParagraphs` (`components/sala-quiz/api.ts`) e poi a `hintBlocks` (`lib/aula/hint-blocks.ts`).
    - Le righe che iniziano con «- » diventano un elenco puntato vero.
    - `hintParagraphs` corregge i caratteri Windows‑1252 letti male della banca (U+0092 apostrofo, U+0093/94 virgolette, U+0085 puntini). Vale anche per la sala quiz.
  - **Bottone.** «Spiegazione» / «Nascondi» è secondario, accanto a «Prossima domanda». Senza spiegazione il bottone non c'è.
  - **Zoom (FLIP vero, rivisto il 17/12 dopo il controllo fotogramma per fotogramma).**
    - Aperta, i pezzi restano gli stessi elementi a misura piena, misurati al clic (`--t-w/h`, `--i-w/h`, `--s-w`, `--a-w/h` su `.exRoot`). Si rimpiccioliscono con `transform: scale` dall'angolo in alto a sinistra: testo 0,5 (390: 0,6), figura alta 136 px (390: 80), risposte 0,6 (390: 0,8). Margini negativi chiudono lo spazio.
    - La disposizione resta quella della scena grande: testo sopra; figura a sinistra, risposte e comandi a destra (a ≤900 tutto in colonna). Ogni pezzo sale verso l'alto a sinistra e nessuno attraversa un altro.
    - Sotto, la spiegazione prende il resto e scorre dentro di sé. A ≤900 «In classe» si toglie.
  - **Transizione.** View Transitions (`document.startViewTransition` + `flushSync`; il CSS è in `ZOOM_CSS` dentro `LiveOne.tsx`, perché i moduli CSS non ammettono `::view-transition-*`).
    - Nomi: `one-num`, `one-text`, `one-img`, `one-ans`, `one-act`, `one-hint`, `one-panel`.
    - La vecchia immagine dei pezzi è nascosta e la nuova è dal vivo: un solo elemento che si muove e scala (260 ms, `cubic-bezier(0.2,0,0,1)`), mai due versioni in dissolvenza. La radice non si anima.
    - Apertura: a ≤900 «In classe» esce in 120 ms; la spiegazione entra dopo 150 ms, a spazio libero.
    - Chiusura (`html[data-one-zoom="out"]`): la spiegazione sparisce in 90 ms, i pezzi partono dopo 60 ms; «In classe» rientra dopo 150 ms.
    - L'etichetta «Spiegazione»/«Nascondi» ha le due parole sovrapposte (`.swap`): la vecchia esce in 70 ms, poi entra la nuova; la larghezza resta ferma.
    - Attenzione: `:not(:only-child)` sui pseudo-elementi della transizione non è valido e fa scartare la regola. Per distinguere 1440 da 390 si usa una media query.
    - Senza supporto del browser il cambio è immediato. «Riduci movimento» non spegne niente.
  - **Altro.**
    - Aperta, la spiegazione prende il fuoco: frecce e spazio la scorrono.
    - Finché continua sotto, in fondo c'è una sfumatura, che sparisce alla fine (`data-end`).
    - Con la domanda dopo si richiude da sola.
- **La console non scorre mai** (17/12, come la sala quiz): in tutte le scene, a 1440 e a 390, tutto sta in un'altezza. Scorrono dentro di sé solo gli elementi marcati `data-scroll-ok`:
  - i nomi in attesa (`namesGrid`, a 390 con il QR piccolo accanto al codice);
  - «In classe» (`exList`, a ≤900 in fondo e alta al massimo il 30% dello schermo);
  - la classifica e «Le più sbagliate» (`endList`, fine di «una alla volta»);
  - l'elenco dell'approfondimento (`rvEnd`) e il corpo del suo foglio (`rvBody`);
  - la spiegazione.
  - A ≤900 la figura prende lo spazio che resta (minimo 80 px) e Vero/Falso stanno affiancati.
  - L'e2e della fase 4 controlla che a 1440 e a 390 nessun altro contenitore scorra.
- **Fine di «tutte insieme» con l'approfondimento** (fase 5, `components/aula-v2/LiveReview.tsx`, classi `rv*`; anteprima scena 3 e foglio «approfondisci»):
  - **Dati.** `summary.review` (`lib/aula/live-review.ts`, puro, `tests/unit/aula/review-rows.test.ts`): per ogni domanda numero, testo, % giuste su tutti gli allievi, chi ha sbagliato (vuote comprese, in ordine alfabetico) e quanti hanno scelto la risposta sbagliata; dalla più sbagliata, a pari merito nell'ordine del quiz. `summary.average` = media dei punteggi arrotondata. `review` arriva **solo alla console**: al telefono è null (ci sono i nomi). Figura, risposta giusta e spiegazione vengono da `questions`, già nello snapshot a quiz finito. Niente stato nuovo sul server: il foglio è solo della console e i telefoni restano sul loro riepilogo.
  - **Scena.** Testata con «Torna ad Aula» (secondario); «Media N di T», «Le domande, dalla più sbagliata», righe con numero, testo su una riga, barretta nera sottile, «36% giuste» e freccia (a ≤900 senza freccia). Il tocco apre il foglio. «Una alla volta» tiene il vecchio «Com'è andata».
  - **«Rivedi le domande»** (CTA nera accanto a «Media N di T»; a ≤900 va sotto il sottotitolo; c'è solo se qualcuno è entrato): tolto con la fase 5 e rimesso il 17/12 su richiesta di Tiziano, così a fine quiz ci sono le due strade. Avvia la correzione in sequenza (`startAulaExamReview` → `REVIEWING`): la console usa la scena «una alla volta» già svelata (✓/✕ nella card, «Spiegazione»), «Prossima domanda» = `nextAulaExamReview`, all'ultima «Com'è andata» (o «Termina il quiz») torna `ENDED` e quindi all'approfondimento. I telefoni in `REVIEWING` e `ENDED` mostrano il loro punteggio e la correzione di tutte le domande (non seguono la domanda della console). Il cambio di scena è netto: la vecchia esce subito, la nuova entra in dissolvenza (fotogrammi controllati, niente sovrapposizioni).
  - **Foglio.** «Domanda N di T», testo, figura, la risposta giusta per prima (lime) e la sbagliata con quanti l'hanno scelta, «9 su 14 hanno sbagliato: A, B, C e altri 6» (fino a 4 nomi tutti) o «Nessuno ha sbagliato», la spiegazione. «Precedente»/«Successiva» nel piede fermo (scorrono l'elenco in giro), X, Esc e frecce. Il guscio ha altezza fissa (schermo meno 64 px, massimo 900): fra una domanda e l'altra non cambia misura e il corpo scorre dentro di sé.
  - **Movimento** (niente trasparenze né testi doppi in nessun fotogramma):
    - apertura: il foglio, opaco, cresce dalla riga toccata alla sua misura con un ritaglio animato (`clip-path`, 280 ms); il contenuto compare da 120 ms (160 ms); il fondo si scurisce in 220 ms. L'ombra è un `drop-shadow` sul contenitore, così segue il ritaglio. Rispetto all'anteprima (opacità + scala 0,98) è cambiato perché il foglio semitrasparente lasciava leggere l'elenco sotto.
    - cambio di domanda: il contenuto esce (120 ms), poi entra il nuovo (180 ms); la figura della domanda vicina è già caricata.
    - chiusura: il contenuto sparisce (90 ms), il foglio rientra nella riga (200 ms) e si dissolve (80 ms), poi il fuoco torna sulla riga.
- E2E fase 5: `tests/e2e/reg982-aula-approfondimento.auth.spec.ts` (ordine dalla più sbagliata, chi ha sbagliato e vuote, niente elenco al telefono, foglio con risposta giusta, Successiva/Precedente/frecce, Esc e X, la pagina non scorre a 1440 e 390, «Torna ad Aula»; secondo test: «Rivedi le domande» con un telefono vero, sequenza fino in fondo e ritorno alla fine).
- E2E fase 3 e 2.3: `tests/e2e/reg982-aula-una-alla-volta.auth.spec.ts` (semaforo, svelamento, segni, righe ferme, una sola entrata, conferma di fine; fase 4: spiegazione solo dopo lo svelamento e mai al telefono, «Spiegazione»/«Nascondi», chiusura alla domanda dopo) e il secondo test di `reg982-aula-presenza.auth.spec.ts` (a dati uguali la domanda non si ridisegna né si rianima; quando la minima avanza entra una volta). `reg978-aula-chiudi-quiz` ora prova «Termina il quiz».
- **Figura grande** (`components/aula-v2/QuizFigure.tsx`): le figure del quiz sono GIF 250×250 (l'unica risoluzione su R2, `quiz/images/`), con un margine bianco interno variabile. Lo snapshot manda `imageCrop` (riquadro utile, da `lib/aula/quiz-image-crop.ts`, generato da `scripts/aula-quiz-image-crop.py`; stesse figure su staging e prod, ETag verificati il 17/12/2026). Il riquadro grigio è un container (`container-type: size`) e la figura ritagliata prende la misura più grande che ci sta (contain), a tutta altezza meno 20 px (console) / 12 px (telefono) di respiro. Vale per la console (tutte e due le modalità) e per il telefono. Se si aggiungono figure nuove alla banca va rigenerata la mappa: senza voce la figura si mostra intera.
- **Avviso sul telefono**: «Se esci dalla pagina, lo schermo lo mostra.» nell'attesa iniziale (tutte e due le modalità) e nella testata di «tutte insieme».
- E2E: `tests/e2e/reg982-aula-presenza.auth.spec.ts` (snapshot, righe della console, domanda minima, barra, avviso).

## Server Actions / API

| Operazione | Tipo | Note |
|-----------|------|------|
| `createAulaDeck`, `saveAulaDeck`, `duplicateAulaChapter` | action | le tue presentazioni (`aula-decks.actions.ts`) |
| `createAulaLessonFromTheory` | action | copia a slide di un argomento (usata da `duplicateAulaChapter`) |
| `deleteAulaLesson` | action | elimina una presentazione della company (id validato Zod). Ordine: **prima la riga DB, poi il pacchetto R2 best-effort** (un pacchetto orfano su R2 è innocuo, una riga orfana senza pacchetto no). Le immagini slide NON si eliminano (namespace company condiviso). Invalida cache `AULA` |
| `uploadAulaImage` | action | upload immagine slide su R2, ritorna `r2Key` |
| `resolveAulaImageUrl` | action | URL firmato di un'immagine slide |
| `saveAulaTheoryLesson`, `restoreAulaTheoryLesson`, `keepAulaTheoryLesson` | action | modifica delle lezioni di Reglo, solo titolare |
| `createAulaTheoryLiveSession` | action | quiz in classe da un tema o da un argomento (10/20/30 domande, `LIVE`/`EXAM`) |
| `createAulaDeckLiveSession` | action | quiz in classe da una presentazione tua (domande delle slide, o a caso dall'argomento) |
| `listAulaDeckQuestions`, `resolveAulaDeckQuestion` | action | foglio «Domanda» dell'editor |
| `openNextAulaQuestion` / `revealAulaQuestion` / `endAulaLiveSession` | action | LIVE: transizioni di stato → scrittura Redis |
| `startAulaExam` / `startAulaExamReview` / `nextAulaExamReview` | action | EXAM: tutte insieme; a fine quiz «Rivedi le domande» avvia la correzione una alla volta (`REVIEWING`), l'ultima torna a `ENDED` |
| `POST /api/aula/live/[code]/join` | route | partecipante anonimo, ritorna `participantId` |
| `GET /api/aula/live/[code]/state` | route | stato live in polling |
| `POST /api/aula/live/[code]/answer` | route | risposta partecipante (idempotente per `[participantId, questionId]`) |

## Decisioni minori (chiuse)

- **Controllo docente**: stesso schermo proiettato + barra comandi minima (modello Kahoot), nessun secondo device.
- **Argomento della presentazione**: `chapterId` **opzionale**; se impostato e la presentazione non ha domande, il quiz in classe pesca da lì.
- **Schermata reveal**: lista nomi raggruppata **Giusto / Sbagliato / Non risposto** + contatori (non un muro di nomi).
- **Join pubblico**: `joinCode` breve effimero con TTL Redis + rate-limit sul join (anti-spam).
- **Lingua pagina studente**: italiano (default app).
- **QR proiettore**: render reale via `qrcode.react` dell'URL studente `/aula-live/{code}`. La base URL viene da `aulaPublicOrigin` (`lib/aula/public-url.ts`): `NEXT_PUBLIC_SERVER_URL`, oppure l'host della pagina se l'URL configurato è locale. Per testare da telefono in dev serve un IP LAN o un tunnel.
- **Upload immagini slide**: l'editor **ridimensiona/comprime lato client** (`components/aula-v2/downscale.ts`, lato lungo ≤1600px) prima dell'upload, perché i Server Actions hanno un limite di body (alzato a `4mb` in `next.config.ts` come rete di sicurezza).

## Roadmap (fase 2 — non ancora implementato)

- **Esportazione in PowerPoint (`.pptx`)**: scaricare una lezione come presentazione PowerPoint a partire dal pacchetto `.rppt`. Mappatura blocchi → slide PPTX: `heading` → titolo, `text` → corpo, `bullets` → elenco puntato, `image` → immagine (scaricata da R2 e incorporata nel file), `quizRef` → slide con testo domanda + immagine + risposta corretta. Implementazione lato server con una libreria di generazione `.pptx` (es. `pptxgenjs`), esposta come download dalla console docente. Le immagini vanno **incorporate** nel file (non link firmati a scadenza).
- **Importazione da PowerPoint (`.pptx`)**: creare/aggiornare una lezione caricando un `.pptx`. Parsing del file (Open XML) → estrazione di titoli, testo, elenchi e immagini per slide → costruzione di un pacchetto `.rppt` (immagini caricate su R2 come asset). Mappatura best-effort: il testo grande della slide → `heading`, i restanti paragrafi → `text`/`bullets`, le immagini → blocchi `image`. I `quizRef` non sono inferibili da un PPT generico → restano da agganciare a mano nell'editor. Da valutare: upload del `.pptx` via route/presigned (file grandi → oltre il limite dei server action).
- **Storico quiz / classifica persistente** (oggi il live è effimero su Redis, 0 storico — scelta MVP).
- **Upload immagini direct-to-R2 (presigned)** se in futuro servono originali ad alta risoluzione (oggi: downscale lato client).

## Connected Features

- **Quiz Teoria**: riusa **read-only** `QuizQuestion` + `QuizChapter` (Postgres) + immagini quiz su R2 (`quiz/images/`) per le domande del live (filtro per capitolo della lezione). Aula non modifica la banca — è un **asset aziendale già centralizzato** (DB+R2), non duplicato.
- **R2 (storage)**: i pacchetti slide `.rppt` (`aula/{companyId}/`) e le immagini delle slide. Stesso bucket usato dal quiz.
- **Settings / Backoffice**: flag `aulaEnabled` in `CompanyService.limits`, toggle dal drawer company.
- **Cache**: segmento `AULA` (invalidato su modifica delle presentazioni).
- **Quiz Teoria (lezioni di teoria)**: Aula legge le lezioni e le loro copie per autoscuola (`quiz-theory-service.ts`, `quiz-theory-company.ts`); la modifica del titolare scrive la stessa copia che leggono gli allievi.
- **Auth & RBAC**: console docente gated owner/instructor; join studente **pubblico** (no auth).
- **Student Phase (TEORIA)**: contesto concettuale (sono lezioni di teoria), ma il live è anonimo → collegamento volutamente lasco.

### Volutamente NON connesso

Per mantenere Aula isolata e manutenibile (catalogo a sé), **non** ha legami con:
**Appointments**, **Payments & Credits**, **Booking Engine**, **Swaps**, **Holidays**. Nessun credito, refund, swap o slot coinvolto. Un eventuale tracciamento presenze ↔ agenda è una possibile estensione futura, fuori scope MVP.

## Miniature dei temi: mai vuote (19/12/2026)

Regola di Tiziano: nessuna miniatura grigia vuota, in nessun argomento. La miniatura di un tema (sala quiz e lista temi di Aula) è, in ordine:
1. la prima figura del banco nel contenuto del tema (`coverUrl`, `topicCovers` in `lib/autoscuole/quiz-theory-service.ts`; spie colorate via `lessonFigureUrl`);
2. altrimenti una scena di Aula disegnata ferma (`coverScene`, `lib/aula/topic-covers.ts`): la scena scelta a mano per lo slug in `CHOSEN`, oppure quella della prima slide della lezione in aula che copre i codici del tema. Il componente è `SceneStill` (`components/aula-v2/Scene.tsx`, `SceneView` con `still`): niente etichette, niente pannello, passo `coverStep` (di base l'ultimo, il penultimo se ci sono veicoli), inquadratura `coverView` della scena se c'è.
3. I temi senza figura e senza scena hanno una scena disegnata apposta, con `coverOnly: true` (`lib/aula/scene-data-covers.ts`: tachimetro e cartelli dei limiti dell'argomento 11, il casco).

Il test `tests/unit/aula/topic-covers.test.ts` scorre tutti i temi con una lezione di studio e fallisce se uno resta senza figura né scena: un argomento nuovo senza figure deve aggiungere la sua scena (o la scelta in `CHOSEN`).

## Scene dell'argomento 21: il tempo sulla pianta (19/12/2026)

`SceneState.weather` (`"clear" | "rain" | "fog" | "snow"`) accende il tempo sulle tavole: pioggia a righe che scendono e neve con i fiocchi stanno sotto i veicoli, la nebbia sopra (copre il lontano in alto, lascia vedere il vicino dove siamo noi). Gli strati restano montati e passano in dissolvenza (`Weather` in `components/aula-v2/Scene.tsx`). Nuovi toni di pianta `puddle` (pozzanghera) e `ice` (ghiaccio) e il segnale `triangolo` (segnale mobile di pericolo, `PlanSign`). Scene in `lib/aula/scene-data-21.ts`: distanza, pioggia, neve, nebbia, incidente col triangolo, portiera, rotaie del tram.

## Scene dell'argomento 22: il ferito disteso (19/12/2026)

Tavola `patient` (`Patient` in `components/aula-v2/Scene.tsx`): il ferito disteso di lato, nello stile dei manichini di `seat`/`rider`. Busto e gambe ruotano attorno all'anca senza scatti (`on.legsUp` gambe sollevate su un appoggio, `on.seated` semiseduto contro uno zaino); sopra, in dissolvenza: `blanket`, `wound`, `gauze`, `press` (la mano che preme), `check` (la mano sul fianco), `breath` (il busto che respira). `SceneSpec.endStopped`: la scena finisce con i veicoli fermi (riflessi con l'alcol, piazzola), e il test delle scene lo accetta. Scene in `lib/aula/scene-data-22.ts`. Le slide di primo soccorso hanno a schermo solo l'obbligo di assistenza (art. 189): cosa fare caso per caso sta nei passi delle scene e nelle lezioni di studio.

## Scene dell'argomento 23 e miniature strette (19/12/2026)

`lib/aula/scene-data-23.ts`: `23-sguardo` (occhi sul telefono mentre chi precede frena), `23-incrocio` (non sei certo: ti fermi e aspetti), `23-sinistro` (tamponamento e danni da risarcire), `23-pirata` (il veicolo che urta e scappa: fondo di garanzia), `23-certificato` (tavola `licence`, il certificato di assicurazione). Miniature: ogni scena usata come copertina ha un `coverView` stretto sul soggetto (regola di Tiziano: il soggetto riempie la miniatura) e, se serve, `cover` per scegliere il passo (es. `23-pirata` al momento dell'urto, `22-riflessi` con le auto ferme).

## Scene dell'argomento 24: il fumo dallo scarico (19/12/2026)

`SceneState.smoke` (id veicolo → `light` | `dark` | `off`, si fonde per veicolo come le frecce): sbuffi che escono dal retro del veicolo (`Exhaust` in `Scene.tsx`, classi `smoke*` in `aula.module.css`), sempre montati quando la scena usa il fumo e passati in dissolvenza. Scene in `lib/aula/scene-data-24.ts`: `24-andatura` (strappi contro velocità costante), `24-motore-spento` (passaggio a livello, attesa lunga a motore spento), `24-fumo-scuro`, `24-rifiuti` (il cassonetto sul marciapiede), `24-rumore` (solo miniatura).

## Scene dell'argomento 25: curva, ABS e ammortizzatori (19/12/2026)

Tavola nuova `suspension` (`Suspension` in `Scene.tsx`, classi `susp*` in `aula.module.css`): un'auto vista di lato con molla e ammortizzatore su ogni ruota. `on.good` fa un assestamento breve dopo la buca, `on.worn` oscillazioni lunghe con gli ammortizzatori in rosso, `on.check` cerchia i punti da controllare. Molle e carrozzeria usano la stessa curva di tempo, così la molla si allunga e si accorcia insieme alla scocca. Scene in `lib/aula/scene-data-25.ts`: `25-curva` (curva a destra: chi è troppo veloce sbanda verso l'esterno, `endStopped`), `25-abs` (frenata a fondo e scarto attorno all'ostacolo), `25-ammortizzatori`, più tre scene solo-miniatura (`25-frenata`, `25-sospensioni`, `25-sterzo`) perché ogni tema abbia la sua. Le miniature dei temi senza una scena propria prendono in prestito `21-pioggia`, `21-neve`, `21-incidente` (ora con `coverView` stretto), `19-posto-di-guida`, `24-rumore` e `21-rotaie`.

## Una miniatura diversa per ogni tema (18–25, 19/12/2026)

Nello stesso argomento due temi non hanno mai la stessa miniatura (test `miniature diverse nello stesso argomento` in `tests/unit/aula/topic-covers.test.ts`). Quando la prima figura di un tema è già la miniatura di un altro tema, `OVER_FIGURE` in `lib/aula/topic-covers.ts` la sostituisce con una scena: `topicCovers` in `lib/autoscuole/quiz-theory-service.ts` salta la figura e la scena la dà `topicCoverScene` (oggi: «Luci in marcia, nebbia e sosta» → `18-incrocio`, «Simboli di fari e frecce» → `18-quattro-frecce`). Scene solo-miniatura aggiunte: `22-reazione` (droghe e farmaci), `23-tamponamento` (massimali), `22-alcol`, `24-strappi`, `25-sbandata`, `21-moto-rotaie` e `18-quattro-frecce-accese`: stesse scene senza i riquadri verdi, che in miniatura coprono il soggetto. Le miniature del primo soccorso (22) inquadrano tutto il ferito col gesto chiave (`coverView` 140 200 790 790).


## Quiz in aula dall'app (piano quiz/010, fase B1, 19/12/2026)

L'allievo entra nel quiz in classe dall'app con il suo account: niente nome da scrivere, niente `participantId` da tenere. Gemelli autenticati delle route pubbliche, che restano invariate per il web.

- **Route** `app/api/autoscuole/aula/live/[code]/{join,state,answer,presence}` (Bearer + `x-reglo-company-id`, solo allievi della stessa autoscuola della sessione). Logica in `lib/aula/live-app.ts`.
- **Partecipante = utente**: `AulaParticipant.userId` e la mappa Redis `aula:live:{code}:u` (userId → participantId, `hsetnx`). `joinParticipantAsUser` riprende il partecipante esistente; il nome è «Nome C.», poi «Nome Cognome», poi `NAME_TAKEN`.
- **`rev` + 204**: lo snapshot dell'app porta `rev`, l'impronta del contenuto senza gli indirizzi delle figure; `state?rev=` risponde 204 se non è cambiato. Ogni `state` vale da battito (presenza).
- **`media`** su `question` e `questions[]` (`FigureMedia`, come la teoria), aggiunto solo nella risposta dell'app.
- **«Blocca app»** (REG-981) vale anche qui (Tiziano, 19/12/2026): `AULA_RESPECTS_APP_BLOCK = true` in `live-app.ts`, un punto solo. Le quattro route rispondono 403 `{ code: "APP_BLOCKED" }`.
- **Storico** (Tiziano, 19/12/2026): `lib/aula/live-history.ts`. Alla chiusura del quiz (`endAndSave` in `aula.actions.ts`) e all'avvio della correzione dell'esame, una volta sola per sessione (`aula:live:{code}:saved`), ogni allievo entrato dall'app che ha risposto ad almeno una domanda riceve una `QuizSession` `mode: "AULA"` già chiusa (`passed: null`, tema e argomento della sessione se ci sono), le sue `QuizAnswer` e i `QuizStudentQuestionStat`. Gli anonimi del web non si salvano. Il salvataggio gira dopo la risposta al docente (`after`). Migrazione additiva `20261219000000_plan010_quiz_aula_sessions` (valore `AULA` di `QuizSessionMode`); nel pannello quiz dell'allievo sul web l'etichetta è «Quiz in aula».
- Contratto completo: `plans/quiz/010-teoria-e-aula-in-app.md`, sezione «Contratto Aula».

## Universal link dell'Aula (piano quiz/010, fase B2, 19/12/2026)

`/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json` (route statiche in `app/.well-known/**`, valori in `lib/app-links/config.ts`) associano all'app Reglo SOLO i link del quiz in aula: `/aula-live`, `/aula-live/*`, `/en/aula-live/*`, `/it/aula-live/*` (esclusa `cover-render`). Il QR della console (`aulaJoinUrl`) apre l'app se è installata, altrimenti il web come prima. Il middleware non li tocca (il matcher esclude i percorsi col punto). Per aggiungere percorsi o un'altra app si aggiunge in `config.ts`, senza togliere.

## «Com'è andata» anche a fine «tutte insieme» (19/12/2026)

A fine EXAM la console mostra lo stesso blocco «Com'è andata» di «una alla volta» (`LiveConsole.tsx`: % giuste, «X di N con al massimo 1 errore», Classifica, Le più sbagliate). Accanto a «Chiudi il quiz» c'è il secondario «Approfondisci le domande», che apre l'approfondimento di sempre (`LiveReview`, «Media N di T», elenco, foglio, «Rivedi le domande»); il bottone in alto («Com'è andata») riporta indietro. Finita la correzione in sequenza si torna a «Com'è andata». Classifica di EXAM (`buildSummary`): più giuste, poi meno risposte sbagliate (le vuote non pesano), poi il nome; «una alla volta» resta ordinata per giuste e nome. Lo storico AULA non legge questa classifica.

## Lezioni di teoria v2 (29/12/2026)
- La lezione teorica si avvia e si segue da Aula: card protagonista, «Chi fa la lezione?», sala d'attesa col QR che ruota, capsula unita «Lezione · N in aula | countdown», «Termina» e «Lezione finita».
- I quiz avviati dentro una lezione portano `blockId` (stato live e `QuizSession`) e lo snapshot pubblico `inLesson`; `/aula-live/<codice di lezione>` porta al quiz aperto della lezione o alla pagina «La lezione si segue dall'app».
Dettagli: [lezioni-teoria-v2.md](lezioni-teoria-v2.md).
