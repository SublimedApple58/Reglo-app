# Piano 010 — Teoria e quiz collettivi dell'Aula nell'app allievo (solo backend web)

Branch `feat/mobile-teoria-aula` (da origin/staging 4595d583), worktree `reglo-worktrees/mobile-teoria-aula`.
L'app (reglo-mobile) la fa la chat «Redesign UI mobile v2»: qui solo backend, tutto **additivo**, il web resta com'è.
Rilascio: staging, poi prod solo col via di Tiziano. Niente API a pagamento.

## Obiettivo
1. **Teoria** della sala quiz leggibile dall'app: argomenti → temi → lezione (testi, figure, fonti) e «Ripassa il tema» dalla correzione.
2. **Quiz collettivi di Reglo Aula** giocabili dall'app: l'allievo entra con codice/QR, col suo nome, e risponde dal telefono.

## Cosa c'è già (ricognizione)
- **Teoria (REG-978):** gli endpoint REST autenticati esistono già, con le stesse regole del web, perché usano le stesse action:
  - `GET /api/autoscuole/quiz/teoria` (argomenti + temi);
  - `GET /api/autoscuole/quiz/teoria/[n]` (introduzione + temi con progressi e miniatura);
  - `GET /api/autoscuole/quiz/teoria/[n]/temi/[slug]` (blocchi, citazioni, fonti, tema prima/dopo).

  L'auth è quella dell'app (Bearer + `x-reglo-company-id`, `getActiveCompanyContext`).
  - **Visibilità:** un tema si vede se Reglo l'ha pubblicato o se l'autoscuola ne ha una copia sua, e la copia dell'autoscuola vince sull'originale.
  - **Chi legge:** la leggono tutti i membri, i progressi sono solo dell'allievo.
  - **Blocca app:** la teoria non è bloccata da «Blocca app», i quiz sì. È uguale sul web.
- **«Ripassa il tema»:** c'è già. `POST /sessions/[id]/answer` restituisce `theoryTopic: { chapterNumber, slug, title } | null`, e anche la correzione di fine scheda ha `theoryTopic` per ogni risposta sbagliata. Basta aprire il tema con l'endpoint qui sopra. Il quiz di un tema esiste già: `POST /sessions { mode: "TOPIC", topicId }`.
- **Figure:** sono **tutte immagini vere**, nessuna è un componente React di contenuto.
  - Le GIF del banco stanno su R2 con `R2_PUBLIC_BASE_URL`: URL **pubblici e stabili**, quindi l'app può tenerli in cache.
  - Le 9 spie colorate sono PNG in `public/aula/spie/NNN.png`, ma il server le restituisce come **percorso relativo** (`/aula/spie/695.png`).
  - L'`<svg class="qfig">` del web non è un disegno: è solo un **ritaglio**. Inquadra la GIF 250×250 sul disegno con un viewBox preso da `lib/quiz/figure-trim.json`. All'app basta il riquadro numerico.
  - **Unica cosa solo web:** la miniatura `coverScene` dei temi senza figura. È un fotogramma di una scena dell'Aula disegnato da `SceneStill` (React/SVG animato), che l'app non può disegnare.
- **Aula live:** `join`, `state`, `answer` e `presence` sotto `/api/aula/live/[code]/*` sono pubblici e anonimi.
  - Lo stato sta su Redis (TTL 6 h) e il telefono web fa polling dello `state` ogni ~1,5 s.
  - Il QR punta a `https://app.reglo.it/aula-live/CODICE`.
  - Il partecipante è `{ participantId, name, rejoinToken }` e il nome è unico nella sessione (altrimenti `NAME_TAKEN`).
  - La sessione conosce la sua `companyId`.
  - Non esiste `apple-app-site-association` né `assetlinks.json`, quindi oggi niente universal link.

## A) Teoria — cosa aggiungere
1. **Figure pronte per l'app** (campo nuovo, il web lo ignora). Su ogni figura (`image`, `sign`, `quizRef.question`, miniatura del tema) si aggiunge `media` (`coverMedia` per la miniatura), con:
   - `url` **assoluto** (anche per le spie colorate);
   - `crop`, il riquadro utile, `null` se la figura è già piena;
   - `composite`, che dice se il disegno è piccolo nel quadro e l'app deve mostrarlo più grande.

   `imageUrl` resta com'è.
2. **Miniature-scena come PNG pre-renderizzati** (raccomandato).
   - Come: uno script locale (Playwright, senza costi) fotografa una volta il fotogramma `SceneStill` di ogni scena usata come miniatura e lo salva in `public/aula/covers/<scena>.webp`. Il tema restituisce `coverUrl` assoluto a quell'immagine.
   - Costo: lo script più ~1 ora di catture. Un file per scena distinta usata come miniatura (stima tra 60 e 150 file da ~20–30 KB, sotto i 4 MB in tutto). Lo script si rilancia quando cambiano le scene: si può aggiungere un controllo che segnali le miniature mancanti.
   - Alternative scartate: le SVG statiche sono troppo pesanti e piene di animazioni da togliere; un render lato server per ogni richiesta è lento e costa in funzioni.
   - Ripiego, se non le vogliamo: `coverUrl: null` e l'app mostra un segnaposto neutro dell'argomento.
3. **Risposte leggere e prefetchabili:**
   - `ETag` + `Cache-Control: private, max-age=60, stale-while-revalidate=600` sulle tre GET. Con `If-None-Match` la risposta è un 304 senza corpo.
   - `version` (hash del contenuto) su argomento e tema, così l'app sa cosa ha già in cache.
   - **Endpoint nuovo per scaricare un argomento intero** in una sola chiamata: `GET /teoria/[n]/completo`, con l'introduzione e tutti i temi già risolti. Serve allo skeleton e alla lettura offline. Le figure si scaricano a parte, dagli URL pubblici.

## B) Aula live dall'app — cosa aggiungere
Il flusso web anonimo non cambia: niente nuovi obblighi su `join`, `state` e `answer`.
1. **Entrata autenticata:** `POST /api/autoscuole/aula/live/[code]/join` (Bearer, solo allievi).
   - Controlla che la sessione esista, non sia finita e sia **della stessa autoscuola** dell'allievo; altrimenti dà «Questo codice è di un'altra autoscuola». Controlla anche la manutenzione.
   - Il **nome viene dal profilo** («Nome C.»; se è già preso da un altro, «Nome Cognome»; se è preso anche quello, `NAME_TAKEN`).
   - Sul partecipante Redis si aggiunge `userId`, un campo in più, come **legame con lo studente**.
   - Se lo stesso allievo rientra, anche da un altro telefono, si restituisce lo stesso partecipante: niente rejoinToken da conservare.
   - Restituisce `participantId` e una prima istantanea dello `state`.
2. **Codice, QR e deep link:**
   - **Codice:** si scrive nell'app.
   - **QR:** l'app lo legge con la sua fotocamera e ne prende il codice dall'URL `…/aula-live/CODICE`. Il QR di oggi va bene così.
   - **Universal link:** con `apple-app-site-association` e `assetlinks.json` (route Next additive), lo stesso QR inquadrato con la fotocamera del telefono apre l'app se è installata, altrimenti il web come oggi. Servono il Team ID Apple e l'impronta SHA-256 del certificato Android (vedi le domande in fondo).
3. **Aggiornamenti:** si continua col **polling dello `state`**, che è quello che fa già il web (~1,5 s con l'app in primo piano, fermo in background).
   - Per renderlo leggero, lo `state` restituisce un `rev`, un contatore che cambia a ogni passo del docente. Con `?rev=N` uguale, la risposta è un `204` vuoto.
   - Niente WebSocket né SSE: le funzioni Vercel non tengono connessioni lunghe bene e il polling regge già le classi.
   - `answer` e `presence`: l'app usa quelli pubblici esistenti col `participantId`. `presence` si chiama quando l'app va in background o torna, ed è il semaforo della console.
   - In alternativa si fanno due gemelli autenticati (`/api/autoscuole/aula/live/[code]/answer|state`) che verificano anche il `userId`. Li **raccomando**, perché così un participantId copiato non basta per rispondere al posto di un altro allievo. Costano poco: chiamano le stesse funzioni.

## C) Contratto API (da girare alla chat mobile)
Tutte le chiamate usano `Authorization: Bearer <token>` e `x-reglo-company-id`. Rispondono sempre `{ success: true, data } | { success: false, message, code? }`.

```ts
// ════ TEORIA — DEFINITIVO (fasi A1+A2, su staging) ════
// Tutte le GET di teoria: ETag + If-None-Match → 304 senza corpo; Cache-Control: private, no-cache
// (l'app rivalida sempre: niente progressi vecchi dopo un quiz). Errori: 400 { success:false, message }.

// ── Figure (NUOVO, comune) ──
type FigureMedia = {
  url: string;          // ASSOLUTO, PUBBLICO, NON SCADE (R2 pubblico anche in prod, /aula/spie/*.png, /aula/covers/*.webp)
  key: string;          // chiave stabile per la cache = percorso senza host: "quiz/images/550.gif", "aula/covers/22-alcol.webp"
  crop: [x: number, y: number, w: number, h: number, W: number, H: number] | null; // riquadro utile in px dell'originale
                        // (W×H = immagine intera, di solito 250×250): mostra solo (x,y,w,h), adattato "contain". null = già piena
  composite: boolean;   // disegno piccolo nel quadro (segnale col pannello, A/B): mostralo più grande
};

// ── GET /api/autoscuole/quiz/teoria ──  (esistente; NUOVI progress e coverMedia per tema, ETag)
// Tutti gli argomenti con TUTTI i temi (229): basta per ricerca e «Tutti i temi», niente 25 chiamate. ~90 KB, gzip.
type TheoryOverview = {
  id: string; chapterNumber: number; description: string;
  topics: {
    id: string; slug: string; title: string; order: number; questionCount: number; customized: boolean;
    progress: { attemptedCount: number; correctCount: number } | null;   // NUOVO (null se non è un allievo)
    coverMedia: FigureMedia | null;                                       // NUOVO
  }[];
}[];

// ── GET /api/autoscuole/quiz/teoria/[n] ──  (esistente + NUOVI version, coverMedia)
type TheoryChapter = {
  chapter: { id: string; chapterNumber: number; description: string; totalQuestions: number };
  intro: TheoryTopicPage | null;
  topics: TheoryChapterTopic[];
  version: string;                         // NUOVO: impronta (cambia anche coi progressi dell'allievo)
};
type TheoryChapterTopic = {
  id: string; slug: string; title: string; order: number; questionCount: number; customized: boolean;
  progress: { attemptedCount: number; correctCount: number } | null;   // null se non è un allievo
  coverUrl: string | null;                 // del web: IGNORALO
  coverScene: string | null;               // del web: IGNORALO
  coverMedia: FigureMedia | null;          // NUOVO: la miniatura per l'app (figura o WebP 512×512 della scena)
};

// ── GET /api/autoscuole/quiz/teoria/[n]/temi/[slug] ──  (esistente + NUOVI version, media)
type TheoryTopicResponse = {
  chapter: { id: string; chapterNumber: number; description: string };
  topic: TheoryTopicPage & {
    order: number; position: number; topicCount: number; questionCount: number;
    progress: { attemptedCount: number; correctCount: number };
  };
  prev: { slug: string; title: string } | null;
  next: { slug: string; title: string } | null;
};

type TheoryTopicPage = {
  id: string; slug: string; title: string;
  variant: "base" | "company";             // "company" = lezione riscritta dall'autoscuola
  baseChanged: boolean; updatedAt: string | null;
  blocks: TheoryBlock[];
  quotes: { sourceId: string; ref: string; quote: string }[];   // per il foglio «Fonti»
  sources: { id: string; title: string; ref: string; url: string | null; vigenteAl: string | null /* YYYY-MM-DD */; notice: string | null }[];
  version: string;                         // NUOVO: cambia solo se cambia il contenuto
};

type TheoryBlock =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "rule"; text: string; source: { sourceId: string; ref: string; quote: string } }
  | { type: "quizTrap"; text: string }                         // «Attenzione nei quiz»
  | { type: "image"; r2Key: string; caption?: string; imageUrl: string | null; media: FigureMedia | null }
  | { type: "sign"; r2Key: string; name: string; explanation?: string;
      figure?: { sourceId: string; ref: string };              // citazione «fig. II.1» del Regolamento (NON l'immagine)
      imageUrl: string | null; media: FigureMedia | null }
  | { type: "quizRef"; questionId: string;
      question: { id: string; questionText: string; imageUrl: string | null; media: FigureMedia | null; correctAnswer: boolean } | null };
// Usa sempre `media` per disegnare; `imageUrl` resta per il web (può essere relativo).

// ── GET /api/autoscuole/quiz/teoria/[n]/completo ──  (NUOVO: prefetch / offline, una chiamata)
type TheoryChapterBundle = {
  chapter: TheoryChapter["chapter"];
  intro: TheoryTopicPage | null;
  topics: (TheoryChapterTopic & { page: TheoryTopicPage })[];   // tutti i temi con la loro pagina
  version: string;
};
// Il tema singolo ha in più position/topicCount/prev/next: con il bundle si ricavano dall'ordine di `topics`.

// ── «Ripassa il tema» (esistente, invariato) ──
// POST /api/autoscuole/quiz/sessions/[id]/answer → data.theoryTopic: { chapterNumber: number; slug: string; title: string } | null
//   → apri GET /teoria/{chapterNumber}/temi/{slug}
// POST /api/autoscuole/quiz/sessions { mode: "TOPIC", topicId } → quiz del tema (stessa risposta delle altre modalità)
// GET  /api/autoscuole/quiz/sessions/[id] (risultato) → data.topic: { id, slug, title, chapterNumber } | null
//      e data.wrongAnswers[i].theoryTopic: { chapterNumber, slug, title } | null

// ── Storico: GET /api/autoscuole/quiz/stats ──  (esistente + NUOVO topic)
// data.recentSessions[i] = { id, mode: "EXAM"|"PRACTICE"|"CHAPTER"|"REVIEW"|"TOPIC"|"SCHEDA"|"SCHEDA_ESAME"|"AULA", completedAt: string | null,
//   passed: boolean | null, correctCount: number, wrongCount: number, totalQuestions: number,
//   topic: { id: string; slug: string; title: string; chapterNumber: number } | null }   // NUOVO, solo per TOPIC

// ── GET /api/mobile/me ──  (esistente + NUOVO)
// data.companies[i].aulaEnabled: boolean   // Reglo Aula accesa per l'autoscuola → mostra «Entra in aula»
```

```ts
// ════ AULA — contratto definitivo (B1, 19/12/2026) ════
// Tutte: header Authorization: Bearer <token> + x-reglo-company-id. Solo allievi della stessa autoscuola della sessione.
// [code]: maiuscole/minuscole e spazi indifferenti (" abc 123 " = "ABC123"). Il participantId lo ricava il server: l'app non lo manda mai.
//
// POST /api/autoscuole/aula/live/[code]/join          body: nessuno
//   200 { success: true, data: { name: string; snapshot: LiveSnapshot } }
//   Idempotente: rientrare (anche da un altro telefono) riprende lo stesso partecipante, anche a quiz finito.
//   name = «Nome C.», se preso «Nome Cognome», se preso anche quello 409 NAME_TAKEN.
// GET  /api/autoscuole/aula/live/[code]/state?rev=<rev>
//   200 { success: true, data: LiveSnapshot } | 204 senza corpo se rev è quello attuale. Poll ~1,5 s in primo piano; vale da battito di presenza.
// POST /api/autoscuole/aula/live/[code]/answer        body: { answer: boolean; questionId?: string /* obbligatorio in EXAM */ }
//   200 { success: true }. LIVE: risponde alla domanda aperta (ridarla sovrascrive). EXAM: si cambia fino alla correzione.
// POST /api/autoscuole/aula/live/[code]/presence      body: { away: boolean }   (AppState background → true, active → false)
//   200 { success: true }
//
// Errori: { success: false; code: string; message: string }  → decidere sempre su `code`.
//   401 USER_NOT_AUTHENTICATED     403 NOT_A_STUDENT | OTHER_COMPANY | SERVICE_NOT_ACTIVE
//   403 APP_BLOCKED  («Blocca app»: su TUTTE e quattro; message = «L'autoscuola ha bloccato l'app: completa il fascicolo per rientrare.»)
//       (stesso `code` delle route quiz dell'app, che però rispondono 400: leggere il code, non lo status)
//   404 SESSION_NOT_FOUND (codice inesistente o scaduto, 6 h)    410 SESSION_ENDED (join nuovo a quiz finito)
//   409 NOT_JOINED (state/answer/presence prima del join) | NAME_TAKEN | QUESTION_NOT_OPEN | EXAM_NOT_OPEN | JOIN_CONFLICT (ritentare)
//   400 INVALID_QUESTION | BAD_REQUEST     503 AULA_CLOSED (autoscuola in manutenzione) | COMPANY_MAINTENANCE     500 ERROR
//
// Storico (Tiziano, 19/12): alla chiusura del quiz (o all'avvio della correzione in EXAM) ogni allievo entrato
// dall'app che ha risposto ad almeno una domanda trova una sessione nuova in GET /api/autoscuole/quiz/stats:
//   recentSessions[i] = { id, mode: "AULA", completedAt, passed: null, correctCount, wrongCount /* sbagliate date */,
//                         totalQuestions /* domande del quiz */, topic: {…} | null /* se il docente ha scelto un tema */ }
//   GET /api/autoscuole/quiz/sessions/[id] la apre come le altre (skippedCount = vuote, answers, wrongAnswers).
//   Le risposte contano nei progressi per argomento/tema (QuizStudentQuestionStat) e in totalSessions;
//   NON contano in examsPassed/examsFailed/examPassRate (solo le simulazioni EXAM).
//   Etichetta suggerita: «Quiz in aula». Le build in prod mostrano AULA come «Ripasso» (ramo else), senza rompersi.

type AulaLiveStatus = "LOBBY" | "QUESTION_OPEN" | "QUESTION_REVEALED" | "IN_PROGRESS" | "REVIEWING" | "ENDED";
//  LIVE: LOBBY → (QUESTION_OPEN → QUESTION_REVEALED)×N → ENDED
//  EXAM: LOBBY → IN_PROGRESS → REVIEWING (correzione a schermo) → ENDED

type LiveSnapshot = {                       // come lo vede il TELEFONO (state col participantId)
  code: string;
  title: string | null;                     // da dove vengono le domande
  rev: string;                              // impronta opaca: rimandala in ?rev=, non confrontarla in altro modo
  status: AulaLiveStatus;
  mode: "LIVE" | "EXAM";
  names: string[];                          // chi è entrato, in ordine alfabetico
  participantCount: number;
  totalQuestions: number;
  currentIndex: number | null;              // LIVE: domanda corrente (da 0)
  answeredCount: number | null;             // LIVE, domanda aperta: quanti hanno risposto
  question: LiveQuestion | null;            // LIVE: la domanda corrente; EXAM REVIEWING: quella che il docente sta correggendo
  questions: LiveQuestion[] | null;         // EXAM: IN_PROGRESS tutte senza risposta; REVIEWING/ENDED con correctAnswer
  reveal: {                                 // LIVE, QUESTION_REVEALED
    counts: { correct: number; wrong: number; noAnswer: number };
    results: { name: string; answered: boolean; answer: boolean | null; correct: boolean | null }[];
  } | null;
  examProgress: { completed: number; answersReceived: number } | null;   // EXAM in corso (per il proiettore)
  examResults: { total: number; rows: { name: string; score: number; answered: number }[] } | null; // EXAM finito
  summary: {                                // ENDED, tutte e due le modalità
    total: number; accuracy: number | null; atMostOneWrong: number;
    rows: { name: string; score: number; answered: number }[];
    hardest: { id: string; text: string; wrong: number }[];
    review: null;                           // sul telefono sempre null (solo console)
    average: number | null;
  } | null;
  participants: null;                       // sul telefono sempre null (solo console)
  minQuestionIndex: number | null;
  you: LiveYou | null;                      // null finché non hai risposto
};

type LiveYou =
  // LIVE, QUESTION_OPEN dopo la risposta: { answered: true, answer, correct: null }
  // LIVE, QUESTION_REVEALED:              { answered, answer (null se vuota), correct (null se vuota) }
  | { answered: boolean; answer: boolean | null; correct: boolean | null }
  // EXAM in corso: solo le risposte date; EXAM corretto (REVIEWING/ENDED): anche esito, punteggio e totale
  | { answers: Record<string /* questionId */, boolean>;
      perQuestion?: Record<string, boolean>; score?: number; total?: number };

type LiveQuestion = {
  id: string; text: string;
  imageUrl: string | null;                  // URL R2 pubblico (non scade)
  imageCrop: [W: number, H: number, x: number, y: number, w: number, h: number] | null;  // ATTENZIONE: ordine diverso
  media: FigureMedia | null;                // NUOVO (B1): stesso formato della teoria (url assoluto, key, crop [x,y,w,h,W,H]) → usa questo
  hint: null;                               // sul telefono sempre null (solo console)
  correctAnswer: boolean | null;            // solo dopo lo svelamento
};
```

### Richieste della chat mobile (piano 025 §5): cosa è coperto
| # | Richiesta | Stato |
|---|---|---|
| 1 | Elenco `/teoria` con miniatura e progress per tema | **Aggiunto** (`progress`, `coverMedia` per ognuno dei 229 temi) |
| 2 | Argomento: progress e miniatura con chiave stabile; temi senza figura con immagine pronta | **Aggiunto**: `coverMedia` con `key`, scene in WebP 512×512 |
| 3 | Figure del tema assolute, pubbliche, che non scadono, chiave stabile, ritaglio e composita | **Aggiunto**: `media {url,key,crop,composite}`. R2 è pubblico anche in prod (`R2_PUBLIC_BASE_URL` c'è in Vercel production): niente URL firmati che cambiano |
| 4 | `POST /sessions {mode:"TOPIC", topicId}` | **Già coperto** (stessa risposta delle altre modalità) |
| 5 | `theoryTopic` su risposta e risultato | **Già coperto**: `answer` → `theoryTopic`; `GET /sessions/[id]` → `topic` e `wrongAnswers[].theoryTopic` |
| 6 | Sessioni TOPIC nello storico con `topic` | **Aggiunto** in `GET /stats` → `recentSessions[].topic` |
| 7 | «Letto» del tema | **Rimandato** (facoltativo, da decidere) |
| 8 | Entrare col proprio account, nome dal profilo, legato all'utente, rientro senza token | **Fatto in B1** (route autenticata `/api/autoscuole/aula/live/[code]/join`; il web anonimo resta com'è) |
| 9 | Forma esatta di `LiveSnapshot` e `you`, figure assolute e con chiave | **Fatto in B1**: tipi definitivi qui sopra, con `media` e `rev` |
| 10 | `aulaEnabled` visibile all'allievo | **Aggiunto** in `GET /api/mobile/me` → `companies[].aulaEnabled` |
| 11 | Universal link (`apple-app-site-association`, `assetlinks.json` per `/aula-live/*`) | **In B2**: Team ID trovato (`9Q22XT467J`); manca l'impronta Android (vedi Stato) |
| 12 | Quiz in aula nello storico | **Fatto in B1** (Tiziano 19/12): `mode: "AULA"` in `recentSessions`, migrazione additiva |

## D) Fasi
1. **A1 — Figure e miniature.** Campo `media` (nome unico: nei `sign` `figure` è già la citazione del Regolamento) con URL assoluto, crop e composite. Script delle miniature-scena in PNG/WebP e `coverMedia` per i temi senza figura. Test unitari dei mapper.
2. **A2 — Cache e scarico dell'argomento.** `version`, ETag/304 e `Cache-Control` sulle GET di teoria. Endpoint `/teoria/[n]/completo`. Doc `docs/features/` aggiornata e contratto definitivo alla chat mobile. Poi ship su staging e prova con curl col token di un allievo di staging.
3. **B1 — Aula: entrata e gemelli autenticati.** `join` con nome dal profilo, `userId` sul partecipante e controllo dell'autoscuola; `state`/`answer`/`presence` autenticati; `rev` + 204. Il web anonimo resta invariato: lo verifico con un giro della console e del telefono web su staging.
4. **B2 — Universal link (se arrivano Team ID e impronta).** `/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json` per `/aula-live/*`. Ship su staging, prova completa insieme alla chat mobile, poi prod col via di Tiziano.

## Domande per Tiziano (prima delle fasi indicate)
- **A1:** miniature-scena come PNG pre-renderizzati (raccomandato) o segnaposto nell'app?
- **B1 (risposta 19/12):** con «Blocca app» l'allievo NON entra nel quiz collettivo dall'app → 403 `APP_BLOCKED`.
- **B1 (risposta 19/12):** i risultati del quiz collettivo vanno nelle statistiche → `QuizSession` `mode: "AULA"`.
- **B2:** Team ID Apple e SHA-256 del certificato di firma Android, per gli universal link. Senza questi due valori resta codice + QR letto dentro l'app.

## Stato
- **Fatto:**
  - Fase A1 (figure e miniature): `lib/quiz/figure-media.ts` (media/crop/composite, URL assoluti da `lib/request-origin.ts`); 87 miniature-scena WebP in `public/aula/covers/` (440 KB), elenco `lib/aula/scene-covers.json`, script `scripts/aula/render-scene-covers.cjs` + pagina di sola sviluppo; test `tests/unit/quiz/figure-media.test.ts`.
  - Richieste della chat mobile: `progress`/`coverMedia` nell'elenco `/teoria` (solo app: `theoryOverview(actor, { forApp: true })`); `media.key`; `recentSessions[].topic` in `/stats`; `companies[].aulaEnabled` in `/api/mobile/me`; tipi esatti di `LiveSnapshot`/`you`.
  - B2, ricerca: Team ID Apple `9Q22XT467J` (dal profilo di provisioning e dall'IPA 2.3.0: `9Q22XT467J.com.tiziano.developer.reglo-mobile`). Le credenziali Android sono su EAS (nessun keystore locale): l'impronta SHA-256 la mostra `eas credentials -p android`, che però è interattivo e non l'ho lanciato. Se l'app è firmata da Google Play (App Signing), per `assetlinks.json` serve anche l'impronta della chiave di Play Console → Integrità app.
  - Fase A2 (cache e argomento intero): `version`, ETag/304 (`lib/http/etag-json.ts`) sulle GET di teoria, `GET /teoria/[n]/completo`. Doc `docs/features/quiz-theory.md`. Contratto teoria definitivo qui sopra.
- **In corso:** niente. A1+A2 e le aggiunte della chat mobile sono su staging: ultimo commit 2a0969c3 (= origin/staging al 19/12), deploy riuscito, prova con curl a posto (script `api010.cjs`/`api010b.cjs` nello scratchpad della sessione: login mobile dell'allievo con la password letta da `docs/STAGING.md` dentro lo script, mai stampata). HIRO_FASE_FATTA 2/4 già dato.
- **Da verificare / aperto:**
  - `recentSessions[].topic` in `/stats` non è stato visto su un caso reale: l'allievo di staging non ha sessioni di quiz.
  - Domande girate a Tiziano: «Blocca app» vale anche per l'Aula dall'app? I risultati del quiz in aula vanno nelle statistiche (migrazione)?
  - Impronta SHA-256 Android per `assetlinks.json` (B2): `eas credentials -p android` (interattivo) e/o Play Console → Integrità app.
  - Niente prod: serve il via di Tiziano.
- **Prossimo passo:** fase B1, solo col via di Hiro. Si parte dal worktree `reglo-worktrees/mobile-teoria-aula`, branch `feat/mobile-teoria-aula`, dopo `git fetch && git merge origin/staging`.
  1. In `lib/aula/live-state.ts`, `AulaParticipant` riceve un `userId?` in più, e una funzione `joinParticipantAsUser(code, userId, name)` restituisce il partecipante esistente dello stesso utente oppure lo crea (nome «Nome C.»; se è preso, «Nome Cognome»; se è preso anche quello, NAME_TAKEN).
  2. Un `rev` (contatore Redis, oppure `updatedAt` dello stato più il numero di risposte e di partecipanti) in `buildLiveSnapshot`.
  3. Le route nuove `app/api/autoscuole/aula/live/[code]/{join,state,answer,presence}/route.ts`. Usano `requireServiceAccess("AUTOSCUOLE")` e accettano solo allievi; controllano che `session.companyId` sia quello dell'allievo (OTHER_COMPANY) e la manutenzione (`assertAulaOpen`); ricavano il participantId dall'userId. `state?rev=N` risponde 204 se `rev` non è cambiato.
  4. `media: FigureMedia` su `LiveQuestionView` (`lib/aula/live-public.ts`, `loadQuestion`).
  5. Le route pubbliche `/api/aula/live/*` non si toccano.
  6. Prova su staging: console del docente dal web e telefono finto via curl.
- **Decisioni:**
  - Tutto additivo.
  - `Cache-Control: private, no-cache` invece di `max-age=60`, perché la cache HTTP di iOS terrebbe vecchi i progressi; ogni richiesta rivalida con l'ETag e il 304 costa poco.
  - `coverUrl`/`coverScene` restano del web, perché con `coverUrl` pieno il web smetterebbe di disegnare la scena dal vivo. Per l'app c'è `coverMedia`.
  - Nome unico `media` per le figure, perché nei `sign` il nome `figure` è già la citazione del Regolamento.
  - URL assoluti sull'host della richiesta: l'app ha già quella base.
  - Miniature: tutte le scene che `topicCoverScene` può dare (87), un insieme un po' più largo di quelle usate, così anche le copie delle autoscuole senza figura hanno la loro.
  - Polling con rev + 204 e gemelli autenticati per l'Aula (decisione di Tiziano/Hiro).
- **File toccati:**
  - `lib/quiz/figure-media.ts`, `lib/request-origin.ts`, `lib/http/etag-json.ts`;
  - `lib/autoscuole/quiz-theory-service.ts`, `lib/actions/autoscuole-quiz.actions.ts`, `components/sala-quiz/QuizFigure.tsx` (import spostato, stesso comportamento);
  - `app/api/autoscuole/quiz/teoria/**`, `app/[locale]/aula-live/cover-render/page.tsx`;
  - `lib/aula/scene-covers.json`, `public/aula/covers/*.webp`, `scripts/aula/*`;
  - `tests/unit/quiz/figure-media.test.ts`, `docs/features/quiz-theory.md`;
  - `lib/autoscuole/quiz-service.ts` (topic in recentSessions), `app/api/mobile/me/route.ts` (aulaEnabled).
