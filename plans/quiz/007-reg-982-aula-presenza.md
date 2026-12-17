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
5. Lo snapshot pubblico guadagna `participants: [{id, name, state: "ok"|"wait"|"away", at}]`
   (`at` = la domanda a cui è, solo «tutte insieme») e `minQuestionIndex`. Non
   espone niente di nuovo che sia sensibile: i nomi sono già pubblici in `names`.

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

## Domande aperte per Tiziano

1. **Rosso a tutta la classe**: lo schermo è proiettato, quindi tutti vedono chi è
   «fuori dalla pagina». Va bene così, o il rosso lo vede solo il docente (per
   esempio in un pannello che si apre)? Proposta: va bene, è il senso della
   funzione.
2. **Avviso ai ragazzi**: scriviamo sul telefono «Se esci dalla pagina, lo
   schermo lo mostra»? Proposta: sì, una riga grigia sotto «Entra». Trasparenza
   senza costo.
3. **Colore del verde**: semaforo verde `#3F9A4D` (come nell'anteprima) o il lime
   del brand? Proposta: verde vero, il lime su bianco a distanza si legge poco
   e il lime resta per la barra.
4. **Posizione = prima domanda senza risposta** (non quella che il ragazzo sta
   guardando): chi salta una domanda difficile resta «alla 12» finché non
   risponde. Va bene?

## Stato

- **Fatto**: fix dello scroll del telefono in prod (c8f7d452, 17/12). Ricognizione di
  Aula live. Anteprima della vista docente (`/tmp/hiro-anteprime/reg-982/`). Piano.
- **In corso**: niente.
- **Prossimo passo**: risposte di Tiziano all'anteprima e alle 4 domande aperte,
  poi Fase 1.1 nel worktree `reglo-worktrees/reg-982` (branch
  `feat/reg-982-aula-presenza` da `origin/staging`).
- **Decisioni**: niente realtime nuovo, si resta sul polling di 1,5 s con battito e
  `sendBeacon` (affidabile, nessun servizio in più). Tutto in Redis, niente
  migrazioni. Lista in ordine alfabetico stabile per non farla saltare. Nessun
  setting nuovo.
- **File toccati**: solo questo piano.
