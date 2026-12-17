# REG-982 — Quiz in classe: chi è dove, semaforo, domanda minima, spiegazioni

Richiesta di Tiziano del 17/12/2026. Piano di prodotto, **niente codice finché non è approvato**.
Anteprima della vista docente (dati simulati): `/tmp/hiro-anteprime/reg-982/vista-docente.html`
(+ catture `1-…`–`4-…` a 1440 e 390).

## Obiettivo

Sullo schermo del docente (Aula v2, console proiettata) si vede in ogni momento chi
c'è, a che punto è e chi si è distratto, senza che lo schermo sfarfalli o salti.
Nel quiz «tutte insieme» lo schermo segue la domanda più indietro; nel quiz «una
alla volta» il docente può aprire la spiegazione dopo lo svelamento; a fine quiz
«tutte insieme» si possono riprendere le domande una per una con la spiegazione.

## Priorità zero: fluidità (vale per ogni fase, Tiziano 17/12)

Design copiato da Airbnb come il v2 mobile (`reglo-mobile` branch
`feat/ui-v2-design-system`, `docs/design-system.md` §1.1–§4): Figtree, 400 per il
testo e 600 per i titoli, nero `#222`, grigi `#6A6A6A`/`#929292`, linee `#EBEBEB`,
lime `#C8F169` solo come riempimento (barra di avanzamento, spunta della risposta
giusta), CTA nera alta 48 raggio 12, ombre `card`/`float` solo su ciò che sta
sopra. Niente pillole, niente etichette superflue.

Regole di movimento, uguali in tutte le fasi:

- **Una sola curva**: `cubic-bezier(0.2, 0, 0, 1)` (`V2_EASE`), 200–300 ms, nessun
  overshoot. Si animano solo `opacity` e `transform`, mai ombre né misure.
- **«Riduci movimento» non spegne niente**: niente `useReducedMotion`, niente media
  query `prefers-reduced-motion`.
- **Il polling non ridisegna**: lo stato arriva ogni 1,5 s ma la console confronta
  i dati prima di `setState` (uguali → nessun render), le sezioni sono `memo` con
  props stabili e chiavi stabili (`participantId`, `questionId`). Niente `key` che
  rimonta un blocco a ogni giro → niente sfarfallio.
- **Numeri**: cifre tabellari, così «12 di 30» o «8 di 14» non spostano il testo.
- **Altezze ferme**: la zona della domanda impila uscente ed entrante nella stessa
  cella di griglia, la lista ha righe ad altezza fissa (52 px), la pagina
  proiettata non scorre (scorre solo la lista).

## Come si sa in tempo reale chi è dove (base di tutto)

Oggi: polling di `GET /api/aula/live/[code]/state` ogni 1,5 s da console e
telefoni, stato in Redis (TTL 6 h), nessun realtime nel repo (scelta voluta,
`docs/features/reglo-aula.md`). I partecipanti hanno solo nome e token, le
risposte non hanno ora né c'è un «visto l'ultima volta».

Proposta: **niente realtime nuovo** (niente SSE/websocket/servizi esterni): il
polling c'è già, è affidabile dietro le reti delle scuole e 1,5 s bastano per un
semaforo. Si aggiunge:

1. **Battito**: ogni poll del telefono (`state?participantId=…`) scrive in Redis
   `lastSeenAt` del partecipante. Costa una scrittura per telefono ogni 1,5 s.
2. **Fuori pagina subito**: il telefono ascolta `visibilitychange` (hidden),
   `pagehide` e `blur`, e manda `navigator.sendBeacon` a un nuovo
   `POST /api/aula/live/[code]/presence {participantId, away:true}`; al ritorno
   (`visible`, `focus`, `pageshow`) manda `away:false` e fa subito un poll.
   Rete di sicurezza: se il battito tace da più di **6 s** (iOS può non mandare
   il beacon) la console lo considera fuori. A quiz finito il rosso non conta
   (la console smette di mostrarlo).
3. **A che domanda è** (quiz «tutte insieme»): la prima domanda a cui non ha
   ancora risposto, calcolata dal server dalle risposte che ha già. Non serve
   nessun segnale in più dal telefono e non dipende da dove sta scorrendo.
   Domanda minima = la più bassa fra i presenti (i rossi non trattengono lo
   schermo). Se tutti hanno finito: «Hanno finito tutti».
4. **Ha risposto alla domanda corrente**: già nei hash `a:{questionId}`.
5. Lo snapshot della console (poll senza `participantId`) guadagna
   `participants: [{name, state: "ok"|"wait"|"away", at}]` (`at` = la domanda a
   cui è, solo «tutte insieme») e `minQuestionIndex`; sul telefono sono `null`.
   **Niente id**: il `participantId` basta per rispondere al posto di un altro,
   quindi la chiave è il nome (univoco per sessione, già pubblico in `names`).

Niente database, niente migrazioni: tutto in Redis come oggi.

## Le cinque domande di prodotto, punto per punto

| Punto | Fisso o configurabile | Setting | Account | Piattaforma | Cosa si riusa |
|---|---|---|---|---|---|
| 1. Domanda minima («tutte insieme») | Fisso | Nessuno | Docente: titolare e istruttore (`requireAulaTeacher`); i ragazzi non vedono niente di nuovo | Web, console di Aula (proiettore). Mobile app: niente | Polling 1,5 s, `buildLiveSnapshot`, hash risposte in Redis, `QuizQuestion` per il testo |
| 2. Lista con semaforo | Fisso | Nessuno | Docente vede; allievi (pagina pubblica dal QR) mandano battito e «fuori pagina» | Web: console + telefono dell'allievo (pagina web, non l'app) | `names`/partecipanti Redis, `/state` come battito, griglia nomi della lobby |
| 3. Stessa logica «una alla volta» | Fisso | Nessuno | Come 2 | Web | Tutto della fase 1; `reveal.results` (giusta/sbagliata per nome) c'è già e la console oggi non la mostra |
| 4. Spiegazione dopo lo svelamento | Fisso, **a scelta del docente** (bottone «Spiegazione», chiusa di default) | Nessuno | Docente | Web, console | `QuizHint` (modello, `title` + `descriptionHtml`), `QuizQuestion.hintId`, `hintParagraphs()` della sala quiz. Domande senza spiegazione: il bottone non c'è |
| 5. Approfondimento a fine quiz «tutte insieme» | Fisso | Nessuno | Docente | Web, console | `summary` (percentuali, più sbagliate), stato `REVIEWING` e `nextAulaExamReview`, blocco spiegazione della fase 4 |

Nessun nuovo setting: Aula oggi ha solo l'interruttore `aulaEnabled` in backoffice
e queste sono funzioni della console, non scelte dell'autoscuola.

## Fasi (in ordine di priorità; ognuna va in prod da sola)

Punti sulla nostra scala 0/1/2/3/5; ogni sotto-task al massimo 3.

### Fase 1 — Base in tempo reale (9 punti) · invisibile, va in prod da sola

- **1.1 Battito e fuori pagina sul server** (3): `lastSeenAt` e `away` per
  partecipante in Redis, scritti dal poll del telefono e dal nuovo
  `POST /presence` (pubblico, stessi controlli di `answer`: sessione esistente,
  partecipante della sessione, manutenzione). Test unitari.
- **1.2 Telefono che segnala** (2): `visibilitychange`/`pagehide`/`blur` →
  `sendBeacon`; ritorno → `away:false` + poll immediato. Niente cambi di UI sul
  telefono.
- **1.3 Snapshot** (2): `participants[]` con stato e posizione,
  `minQuestionIndex`, regola dei 6 s, rosso ignorato a quiz finito. Test unitari
  sui casi (tutti finiti, solo rossi alla minima, chi rientra).
- **1.4 E2E** (2): due telefoni simulati (Playwright, due contesti), uno risponde,
  uno va «fuori pagina» (evento `visibilitychange` forzato), lettura dello
  snapshot.
- **Fluidità**: nessuna UI nuova; il poll del telefono resta 1,5 s e il beacon non
  blocca niente.

### Fase 2 — «Tutte insieme»: lista con semaforo e domanda minima (8 punti)

- **2.1 Lista partecipanti con semaforo** (3): colonna a destra della console
  (in classe N), righe in ordine alfabetico **stabile** (lo stato non riordina:
  così la lista non salta), pallino 12 px + nome + «alla 12». Rosso: nome in grigio.
  Legenda in una riga sola in fondo. La lista scorre da sola, la pagina no.
- **2.2 Domanda minima** (3): «Domanda 12 di 30», testo e figura della domanda più
  indietro, barra lime «8 di 14 hanno risposto alla 12». Quando la minima cambia:
  la vecchia sale di 24 px e sparisce (180 ms), la nuova sale da 24 px e compare
  (260 ms), nella stessa cella. Stato finale «Hanno finito tutti».
- **2.3 Rifiniture e e2e** (2): confronto affiancato con l'anteprima, 1440 e 390,
  test della transizione (nessun doppio render a dati uguali).
- **Fluidità**: semaforo = tre strati di colore sovrapposti, si anima solo
  l'opacità (240 ms), quindi il cambio è una dissolvenza e non un salto; righe
  `memo` per `participantId`; chi entra o esce: FLIP (solo `translateY`, 260 ms)
  acceso solo in quel momento; figura della domanda già caricata prima
  (`useStableImage` + preload della successiva) così la transizione non aspetta
  l'immagine.

### Fase 3 — «Una alla volta»: stessa lista (4 punti)

- **3.1 Lista con semaforo durante la domanda aperta** (3): verde ha risposto,
  arancione non ancora, rosso fuori. Dopo lo svelamento, accanto al nome
  ✓ giusta / ✕ sbagliata (dati già in `reveal.results`), in dissolvenza.
- **3.2 E2E** (1).
- **Fluidità**: stessi componenti della fase 2 (un solo `ParticipantList`); allo
  svelamento il segno compare in dissolvenza 200 ms, le righe non si spostano.

### Fase 4 — Spiegazione dopo lo svelamento (3 punti)

- **4.1** (3): lo snapshot porta `hint {title, paragraphs}` della domanda **solo
  dopo lo svelamento** (prima non serve e non va anticipata). Bottone secondario
  «Spiegazione» accanto a «Prossima domanda»; il riquadro si apre sotto la
  risposta (card bianca, raggio 24, ombra `card`) e si richiude con
  «Nascondi spiegazione». Passando alla domanda dopo si chiude da solo. Senza
  `hintId` il bottone non c'è.
- **Fluidità**: apertura con `grid-template-rows 0fr→1fr` 260 ms + testo in
  dissolvenza 200 ms (niente salto di altezza), spiegazione già nello snapshot:
  al tocco nessun fetch.

### Fase 5 — Approfondimento a fine «tutte insieme» (5 punti)

- **5.1 Elenco delle domande** (3): a quiz finito, dopo la media, l'elenco di
  tutte le domande, le più sbagliate per prime, con «36% giuste» e una barra
  sottile; il tocco apre la domanda.
- **5.2 Domanda aperta** (2): foglio centrale con la domanda, la risposta giusta,
  quanti hanno sbagliato e chi, la spiegazione (blocco della fase 4),
  «Precedente»/«Successiva». Server: rivedere una domanda a scelta (oggi la
  revisione è solo in sequenza).
- **Fluidità**: foglio che entra in 240–260 ms (opacità + scala 0,98→1), fondo
  in dissolvenza 220 ms; fra una domanda e l'altra il guscio resta fermo e
  cambia solo il contenuto (140 ms fuori, 220 ms dentro).

**Totale: 29 punti** (fase 1: 9 · fase 2: 8 · fase 3: 4 · fase 4: 3 · fase 5: 5).

## Decisioni di Tiziano (17/12/2026)

1. **Rosso visibile a tutta la classe**: sì.
2. **Avviso sul telefono** «Se esci dalla pagina, lo schermo lo mostra»: sì (riga
   grigia sotto «Entra»). Va con la **fase 2**, non con la 1: finché la console non
   mostra il semaforo l'avviso direbbe una cosa non vera.
3. **Luce verde = lime del brand** dal token (`--lime`), non scritta a mano;
   arancione e rosso restano.
4. **«A che domanda è» = la prima senza risposta**: sì.

## Design della vista docente (secondo giro, dopo il «no» del primo)

Anteprima `/tmp/hiro-anteprime/reg-982/vista-docente.html`. Regole fissate:

- Airbnb 1:1: margini 80 px a 1440, 400 per tutto il testo, 600 solo nei titoli,
  testata senza linea sotto, **nessun divisore duro** nelle liste (solo aria e
  allineamento), righe della Fine quiz senza card né separatori.
- **Barre di avanzamento nere `#222`**, alte 4 px su `#EBEBEB` (come le barre
  delle valutazioni Airbnb). Mai lime.
- **Semaforino vero**: corpo grigio chiaro neutro (`#F0F0F0`, mai nero), tre luci
  da 11 px; spente grigio tenue (`#DEDEDE`), accesa piena con un leggero alone.
  Ogni luce si accende/spegne in dissolvenza (260 ms, solo opacità).
- **Il lime non tocca mai il nero**: risposta giusta = fondo lime chiaro
  `#E4F8B4`, testo e spunta verde scuro `#3D5A0B`, nessun bordo.
- Pannello «In classe» = una card (raggio 24, ombra `card`); la lista scorre al
  suo interno e sfuma in basso invece di tagliarsi.
- X dei fogli nera e nuda, senza tondo.
- Logo: il simbolo Reglo ufficiale. Non esiste un SVG del simbolo attuale nel
  repo (`public/images/logo.svg` è il vecchio logo con l'auto): in anteprima
  c'è il PNG 512 px di `reglo-mobile/assets/reglo-mark-black.png`; in codice si
  usa quello già in testata ad Aula, salvo un SVG ufficiale.

## Stato

- **Fatto**:
  - **Fase 1 IN PROD** (17/12, ok di Tiziano). Su main sono andati solo i commit REG-982 in cherry-pick (02438853, REG-981 era già su main). Deploy prod READY, la route `POST /api/aula/live/[code]/presence` risponde su app.reglo.it (400 di validazione). Poi staging riallineato con main (merge 616b6348): REG-981 resta su staging.
  - **Fase 2.1 su STAGING** (17/12, fcc3fc09 + 8b851565). Console «tutte insieme» 1:1 con l'anteprima (`LiveExam.tsx`): semafori a tre luci, domanda minima con figura grande e transizione nella stessa cella, barra #222, card «In classe» senza divisori. Avviso sul telefono «Se esci dalla pagina, lo schermo lo mostra.» (attesa + testata di «tutte insieme»). La parte visibile della 2.2 (domanda minima, «Hanno finito tutti») è già dentro, perché la console doveva essere identica all'anteprima.
  - QA Playwright su staging: reg982 (esteso alle righe della console, alla minima, alla barra e all'avviso) ✓, reg978-aula-chiudi-quiz ✓, aula-live-scroll ✓. Catture e confronti in `/tmp/hiro-anteprime/reg-982/` (`confronto-tutte-insieme-1440.png`, `-390.png`, `staging/`).
  - **Figura a tutta altezza** (17/12, 915a986f, su staging): ritaglio del bianco interno da una mappa calcolata su tutte le 413 GIF (`lib/aula/quiz-image-crop.ts`), `QuizFigure` su console e telefono. QA staging rifatta: reg982 ✓, reg978 ✓, aula-live-scroll ✓. Le GIF sono 250×250 e una versione più grande non esiste: a 1440 la figura è ingrandita circa 1,6–1,8 volte.
  - **Fase 2.1 IN PROD** (17/12, ok di Tiziano): su main solo i 5 commit REG-982 in cherry-pick (447e50a2), deploy prod READY su app.reglo.it (il chunk del telefono contiene l'avviso e `imageCrop`). Staging riallineato con main (1684167b), REG-981 resta su staging. Niente migrazioni né job.
  - **2.3 + Fase 3 su STAGING** (17/12, b457d1bd): e2e della transizione (nessun ridisegno né animazione a dati uguali, una sola entrata quando la minima avanza). Console «una alla volta» 1:1 con la scena 2 dell'anteprima (`LiveOne.tsx`), card condivisa con ✓/✕ dopo lo svelamento, «Termina il quiz» con conferma. Tolta `QuestionView` e i suoi stili. QA Playwright su staging: reg982 ×2 ✓, reg982-una-alla-volta ✓, reg978 (aggiornato a «Termina il quiz») ✓, aula-live-scroll ✓. Confronti: `confronto-una-alla-volta-1440.png`, `-390.png`; domanda aperta `staging/app-una-alla-volta-aperta-1440.png`.
  - **2.3 + Fase 3 IN PROD** (17/12, ok di Tiziano): su main solo i 3 commit REG-982 (9ee28099), deploy prod READY con quel commit su app.reglo.it (verificato dai metadati Vercel). Staging riallineato (ff0a4ba3), REG-981 resta su staging.
  - **Fase 4 su STAGING** (17/12, 2600a196 + 0c9a422b + 03bd7af4): spiegazione dopo lo svelamento, «Spiegazione»/«Nascondi» 1:1 con l'anteprima. QA Playwright su staging: reg982 ×2 ✓, reg982-una-alla-volta ×2 (nuovo test spiegazione) ✓, reg978 ✓, aula-live-scroll ✓. Confronti: `confronto-spiegazione-1440.png`, `-390.png`.
  - **Fase 4 rivista su STAGING** (17/12, Tiziano: approvata, ma prima della prod la pagina non deve scorrere). Commit 8b7f9b71, f43e59ca, e1596673, 57da2aa0.
    - La spiegazione ora è uno zoom sulla correzione (View Transitions, 280 ms): domanda, figura e risposte in piccolo in alto; la spiegazione prende il resto e scorre dentro di sé.
    - La console non scorre mai, in nessuna scena, né a 1440 né a 390.
    - Testo della banca: elenchi veri e caratteri Windows‑1252 corretti.
    - QA staging: reg982 ×2 ✓, reg982-una-alla-volta ×2 (con il controllo «niente scorre» a 1440 e 390) ✓, reg978 ✓, aula-live-scroll ✓, sonda su 8 scene × 2 larghezze ✓.
    - Catture e video in `/tmp/hiro-anteprime/reg-982/`: `confronto-zoom-*.png`, `zoom-fotogrammi-*.png`, `video/spiegazione-*.mp4|gif`.
  - **Zoom ripulito su STAGING** (17/12, 6547c10a + 14d0f2b8): FLIP vero (pezzi a misura piena scalati, niente dissolvenze incrociate), stessa disposizione della scena grande (nessun attraversamento), ciò che esce sparisce prima che entri il nuovo, etichetta del bottone in sequenza.
    - Controllati tutti i fotogrammi di apertura e chiusura a 1440 e 390 (fogli `video/foglio-*.png`).
    - e2e Aula ×7 ✓, unit 139 ✓.
  - **Fase 4 IN PROD** (17/12, main f5df1958): cherry-pick dei soli 13 commit REG-982 su origin/main, deploy READY e chunk di app.reglo.it uguali a quelli del deploy; staging riallineato (2d38cedb, niente di main fuori da staging). Regola «niente scroll della pagina» aggiunta in docs/design-system.md §0.1. Anteprime intermedie della fase 4 cancellate.
  - **Fase 5 su STAGING** (17/12, 5baa4c8e + 229d443f + b70737f4 + test): fine di «tutte insieme» con media ed elenco dalla più sbagliata, foglio con domanda, risposta giusta, chi ha sbagliato e spiegazione. Fotogrammi controllati (apertura, cambio, chiusura a 1440 e 390). e2e Aula ×8 ✓, unit 141 ✓.
  - **Fase 5 IN PROD** (17/12, ok di Tiziano, main abed449c): cherry-pick dei soli 5 commit REG-982 su origin/main (compreso il doc della fase 4, che era solo su staging); deploy prod READY e chunk di app.reglo.it uguali a quelli del deploy. Staging riallineato. Niente migrazioni né job. Fogli fotogramma cancellati; restano in `/tmp/hiro-anteprime/reg-982/f5/` catture e confronti finali.
  - **«Rivedi le domande» rimesso, su STAGING** (17/12, Tiziano ha scelto di riaverlo accanto all'approfondimento; 7f1160b6 + doc): CTA nera accanto a «Media N di T» (sotto il sottotitolo a ≤900), sequenza `REVIEWING` com'era prima, telefoni sulla loro correzione. e2e Aula ×9 ✓ (nuovo: sequenza con un telefono vero), unit 141 ✓, fotogrammi fine → sequenza → fine controllati.
  - **«Rivedi le domande» IN PROD** (17/12, ok di Tiziano, main ece28dc7): cherry-pick dei soli 4 commit REG-982 nuovi (cb376f33, c6f3ccf3, 7f1160b6, d6f3a0f2) su origin/main; i file toccati sono identici a quelli del ramo. typecheck e unit 141 ✓ sull'albero di rilascio. Deploy prod `reglo-loo9vbp17` READY, chunk di app.reglo.it uguali a quelli del deploy. Niente migrazioni né job. Staging riallineato con un merge di main: main è tutto dentro staging; l'unica differenza di contenuto è il piano di REG-978 (`plans/quiz/006-aula-v2.md`, solo doc), che resta su staging perché su main vanno solo commit REG-982.
- **In corso**: niente. REG-982 è tutto in prod.
- **Prossimo passo**: chiudere REG-982 (task Done, `git worktree remove ../reglo-worktrees/reg-982` + cancellare il branch locale).
- **Aperti**: niente.
  - Deciso da Tiziano (17/12): si rimette «Rivedi le domande» accanto all'approfondimento (fatto, in prod). I telefoni restano come prima: mostrano la loro correzione completa, non la domanda della console.
- **Decisioni fase 5**:
  - il foglio è solo della console: niente stato nuovo nel server (i dati c'erano già nello snapshot di fine quiz); l'elenco con i nomi non va al telefono;
  - apertura e chiusura: il foglio cresce opaco dalla riga (ritaglio) invece di opacità + scala dell'anteprima, che lasciava leggere l'elenco sotto per ~100 ms;
  - «Precedente»/«Successiva» nel piede fermo del foglio (nell'anteprima a 390 finivano sotto la piega); guscio ad altezza fissa;
  - la risposta giusta sta per prima, come nell'anteprima;
  - «Rivedi le domande» (correzione in sequenza) tolto dalla console; le azioni server restano.
- **Decisioni**:
  - niente realtime nuovo: polling di 1,5 s con battito e `sendBeacon`;
  - tutto in Redis, niente migrazioni, nessun setting nuovo;
  - lista in ordine alfabetico stabile; lo snapshot della console non contiene id (la chiave è il nome);
  - il telefono non fa poll a pagina nascosta;
  - in «tutte insieme» la console ha la sua testata (logo, codice, «Termina il quiz» secondario, senza conferma come prima): le altre scene restano com'erano fino alle fasi 3–4;
  - la figura della domanda riempie il riquadro (contain, senza il bianco interno);
  - se restano solo assenti, resta l'ultima minima;
  - l'header semitrasparente del telefono in «tutte insieme» va bene così (Tiziano, 17/12): punto chiuso.
- **File toccati**: `lib/aula/live-state.ts`, `lib/aula/live-public.ts`, `lib/aula/live-presence.ts`, `app/api/aula/live/[code]/presence/route.ts`, `components/aula-v2/LivePhone.tsx`, `components/aula-v2/LiveConsole.tsx`, `components/aula-v2/LiveExam.tsx` (nuovo), `components/aula-v2/QuizFigure.tsx` (nuovo), `components/aula-v2/LiveOne.tsx` (nuovo), `tests/e2e/reg982-aula-una-alla-volta.auth.spec.ts` (nuovo), `tests/e2e/reg978-aula-chiudi-quiz.auth.spec.ts`, `lib/aula/quiz-image-crop.ts` (generato), `scripts/aula-quiz-image-crop.py`, `components/aula-v2/aula.module.css`, `tests/unit/aula/live-presence.test.ts`, `tests/e2e/reg982-aula-presenza.auth.spec.ts`, `docs/features/reglo-aula.md`, questo piano.
