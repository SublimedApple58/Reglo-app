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
// ── Figure (nuovo, comune) ──
type Figure = {
  url: string;                                   // assoluto, pubblico, cacheabile
  crop: [x: number, y: number, w: number, h: number, W: number, H: number] | null; // px dell'originale
  composite: boolean;                            // disegno piccolo nel quadro: mostralo più grande
};

// ── GET /api/autoscuole/quiz/teoria ──  (esistente)
type TheoryOverview = {
  id: string; chapterNumber: number; description: string;
  topics: { id: string; slug: string; title: string; order: number; questionCount: number; customized: boolean }[];
}[];

// ── GET /api/autoscuole/quiz/teoria/[n] ──  (esistente + campi nuovi)
type TheoryChapter = {
  chapter: { id: string; chapterNumber: number; description: string; totalQuestions: number };
  version: string;                               // NUOVO
  intro: TheoryTopicPage | null;
  topics: {
    id: string; slug: string; title: string; order: number; questionCount: number; customized: boolean;
    progress: { attemptedCount: number; correctCount: number };
    coverUrl: string | null;                     // ora anche per le miniature-scena (PNG/WebP)
    coverMedia: Figure | null;                   // NUOVO
  }[];
};

// ── GET /api/autoscuole/quiz/teoria/[n]/temi/[slug] ──  (esistente + campi nuovi)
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
  version: string;                               // NUOVO
  variant: "reglo" | "company"; baseChanged: boolean; updatedAt: string | null;
  blocks: TheoryBlock[];
  quotes: { sourceId: string; ref: string; quote: string }[];
  sources: { id: string; title: string; ref: string; url: string | null; vigenteAl: string | null; notice: string | null }[];
};

type TheoryBlock =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "rule"; text: string; source: { sourceId: string; ref: string; quote: string } }
  | { type: "quizTrap"; text: string }
  | { type: "image"; caption?: string; imageUrl: string | null; media: Figure | null }
  | { type: "sign"; name: string; explanation?: string; figure?: { sourceId: string; ref: string } /* fig. del Regolamento */;
      imageUrl: string | null; media: Figure | null }
  | { type: "quizRef"; questionId: string;
      question: { id: string; questionText: string; imageUrl: string | null; media: Figure | null; correctAnswer: boolean } | null };

// ── GET /api/autoscuole/quiz/teoria/[n]/completo ──  (NUOVO: prefetch/offline)
type TheoryChapterBundle = { chapter: TheoryChapter["chapter"]; version: string; intro: TheoryTopicPage | null;
  topics: (TheoryChapter["topics"][number] & { page: TheoryTopicPage })[] };
// ETag/If-None-Match → 304 su tutte le GET di teoria.

// ── «Ripassa il tema» (esistente) ──
// POST /api/autoscuole/quiz/sessions/[id]/answer → data.theoryTopic: { chapterNumber: number; slug: string; title: string } | null
// POST /api/autoscuole/quiz/sessions { mode: "TOPIC", topicId } → quiz del tema

// ── Aula live dall'app (NUOVO) ──
// POST /api/autoscuole/aula/live/[code]/join   body: {}
type AulaJoinResponse = { participantId: string; name: string; state: LiveSnapshot };
// errori (message): SESSION_NOT_FOUND | OTHER_COMPANY | NAME_TAKEN | NOT_STUDENT | manutenzione

// GET  /api/autoscuole/aula/live/[code]/state?rev=N   → 200 { data: LiveSnapshot } | 204 se rev invariato
// POST /api/autoscuole/aula/live/[code]/answer  body: { answer: boolean; questionId?: string /* solo EXAM */ }
// POST /api/autoscuole/aula/live/[code]/presence body: { away: boolean }
// (il participantId lo ricava il server dal userId: l'app non lo deve mandare)

type LiveSnapshot = {               // = tipo esistente in lib/aula/live-public.ts, visto dal telefono
  code: string; title: string | null; rev: number /* NUOVO */;
  status: "LOBBY" | "QUESTION_OPEN" | "QUESTION_REVEALED" | "IN_PROGRESS" | "ENDED";
  mode: "LIVE" | "EXAM";
  totalQuestions: number; currentIndex: number | null; participantCount: number;
  question: LiveQuestion | null;          // LIVE: la domanda corrente
  questions: LiveQuestion[] | null;       // EXAM in corso: tutte, senza risposte
  reveal: { counts: { correct: number; wrong: number; noAnswer: number } } | null;
  summary: { total: number; accuracy: number | null; rows: { name: string; score: number; answered: number }[];
             hardest: { id: string; text: string; wrong: number }[]; average: number | null } | null;
  you: { answered?: boolean; answer?: boolean | null; correct?: boolean | null;
         answers?: Record<string, boolean>; perQuestion?: Record<string, boolean>; score?: number; total?: number } | null;
};
type LiveQuestion = { id: string; text: string; imageUrl: string | null; media: Figure | null; correctAnswer: boolean | null /* solo dopo lo svelamento */ };
```
I valori esatti di `status` li ricontrollo in `live-state.ts` durante la fase B1 e li allineo qui prima di consegnare.

## D) Fasi
1. **A1 — Figure e miniature.** Campo `media` (nome unico: nei `sign` `figure` è già la citazione del Regolamento) con URL assoluto, crop e composite. Script delle miniature-scena in PNG/WebP e `coverUrl` per i temi senza figura. Test unitari dei mapper.
2. **A2 — Cache e scarico dell'argomento.** `version`, ETag/304 e `Cache-Control` sulle GET di teoria. Endpoint `/teoria/[n]/completo`. Doc `docs/features/` aggiornata e contratto definitivo alla chat mobile. Poi ship su staging e prova con curl col token di un allievo di staging.
3. **B1 — Aula: entrata e gemelli autenticati.** `join` con nome dal profilo, `userId` sul partecipante e controllo dell'autoscuola; `state`/`answer`/`presence` autenticati; `rev` + 204. Il web anonimo resta invariato: lo verifico con un giro della console e del telefono web su staging.
4. **B2 — Universal link (se arrivano Team ID e impronta).** `/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json` per `/aula-live/*`. Ship su staging, prova completa insieme alla chat mobile, poi prod col via di Tiziano.

## Domande per Tiziano (prima delle fasi indicate)
- **A1:** miniature-scena come PNG pre-renderizzati (raccomandato) o segnaposto nell'app?
- **B1:** con «Blocca app» attivo l'allievo può entrare nel quiz collettivo dall'app? Oggi l'Aula non lo controlla; propongo di sì, perché è in classe col docente.
- **B1:** basta il legame con l'allievo in Redis (sessione di 6 h), o i risultati del quiz collettivo vanno salvati anche nelle sue statistiche? Salvarli vuol dire toccare il DB, che sarebbe una fase in più con migrazione.
- **B2:** Team ID Apple e SHA-256 del certificato di firma Android, per gli universal link. Senza questi due valori resta codice + QR letto dentro l'app.

## Stato
- **Fatto:** ricognizione, piano scritto.
- **In corso:** niente. Aspetto il via e le risposte alle domande.
- **Prossimo passo:** fase A1, cioè aggiungere `media` nei mapper di `lib/autoscuole/quiz-theory-service.ts` (renderTopic, theoryChapter, quizRef), usando `figureTrim`/`isCompositeFigure` di `components/sala-quiz/QuizFigure.tsx`, da spostare in `lib/quiz/`, e un URL assoluto da `NEXT_PUBLIC_SERVER_URL`.
- **Decisioni:**
  - Tutto additivo: nessun campo esistente cambia forma.
  - Polling invece di socket.
  - Gemelli autenticati per l'Aula, invece di far usare all'app gli endpoint anonimi.
- **File toccati:** questo piano.
