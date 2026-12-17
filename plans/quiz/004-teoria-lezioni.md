# REG-978 — Teoria per argomento e tema (sala quiz web, poi app e Aula)

Branch `feat/reg-978-teoria-lezioni` (da `origin/staging`), worktree `reglo-worktrees/reg-978`.
Collegati: REG-975 (sala quiz, in prod), REG-977 (simulazione esame, altro worktree: non toccare), `plans/aula/001-reglo-aula.md`.

## Obiettivo

Oggi in sala quiz l'allievo, per ogni argomento, può solo fare quiz e schede. Deve poter anche **studiare la teoria**: una lezione vera per ogni argomento, divisa in temi brevi, ognuno con «Fai i quiz di questo tema».
I contenuti stanno **nel nostro database**, scritti da noi a partire da **fonti pubbliche citate** (Codice della Strada, Regolamento, D.Lgs. 59/2011, circolari MIT) e controllati contro le domande ministeriali. Niente testi copiati da manuali o app altrui, niente testi inventati.
Prima la web (sala quiz), poi l'app (dopo il redesign v2) e Reglo Aula, con gli stessi contenuti e le stesse API.

---

## 1. Ricognizione: cosa abbiamo

### Banco quiz (tabelle globali, senza `companyId`)

| Cosa | Numeri | Note |
|---|---|---|
| `QuizChapter` | 25 | Nella UI si chiamano **«Argomenti»** (sala quiz e app: «Argomenti», «argomenti finiti», «schede su questo argomento»). Solo `chapterNumber` + `description`. |
| `QuizQuestion` | 7.165 vero/falso | `argumentId` = codice ministeriale a 5 cifre (`08049` = capitolo 08, voce 049). |
| `argumentId` | **722 codici** (717 con spiegazione) | Nessuna tabella, **nessun nome**. Da 12 a 63 per capitolo; da 2 a 54 domande per codice (mediana 10). 4 codici stanno in più capitoli (es. `01051` in 1, 3, 17). Oggi servono solo a mescolare le schede (`quiz-schede-seed.ts`, `quiz-schede-generator.ts`). In pratica un codice = un «oggetto» d'esame: un segnale, una definizione, una regola (es. `08049` = piazzola di sosta, `01001` = carreggiata a doppio senso). |
| `QuizHint` | 459 spiegazioni | `title` (es. «Piazzola», «Limiti di velocità») + `descriptionHtml` (testo con `<br />`, media 680 caratteri, max 11.000). Collegate per domanda (`hintId`). 331 spiegazioni coprono un solo codice; 474 codici hanno una sola spiegazione. Il capitolo 14 (precedenza agli incroci) ne ha una sola. |
| Immagini | 413 GIF su R2 (`quiz/images/NNN.gif`) | 3.983 domande con immagine. Sono le figure dei quiz (segnali, schemi d'incrocio). |

### Da dove viene il banco (importante)

- `scripts/quiz-seed.ts` legge `reglo/data/quiz-raw/avalla/…` (cartella **non versionata**, `.gitignore`). È un progetto open source di terzi («quiz-patente-ab», **senza licenza**) che ha **scaricato** domande, spiegazioni e immagini dalle API di **quizpatenteapp.com** (`private/fetch-domande.js`, `fetch-hints.js`, `fetch-images.js`).
- In `data/quiz-raw/ed0ardo/` c'è un secondo dataset (licenza MIT, 2023, 7.139 domande) con le domande raggruppate per **nome** di argomento (656 slug leggibili, es. `segnali-pericolo › dosso`). Abbinando i testi, 694 dei nostri 722 codici trovano il loro slug: utile per dare un nome provvisorio ai codici, non come fonte di teoria.
- **Domande**: sono le affermazioni del listato ministeriale (atto della PA). **Spiegazioni (`QuizHint`)**: sono testi scritti da quizpatenteapp.com, cioè **contenuto di terzi protetto**. Per le lezioni **non vanno usate come fonte né riscritte**. Segnalo a parte che anche il loro uso attuale (sala quiz e app) è un rischio da valutare: fuori da questo task, decisione di Tiziano.
- **Versione del listato**: il nostro banco è del 2023 circa. Il MIT ha pubblicato un listato nuovo e semplificato (circolare 19281/2024, sempre 25 capitoli) che da fonti secondarie non risulta ancora in uso agli esami. Le lezioni si legano ai **codici** e ai capitoli: se il banco cambia, si ricollegano i temi ai codici nuovi senza riscrivere tutto.

### Cosa esiste già da riusare

- **Sala quiz** (`components/sala-quiz/*`, `app/api/sala-quiz/[...path]`, servizio unico `lib/autoscuole/quiz-service.ts` con attore anonimo o allievo). La home ha già l'elenco «Argomenti» → schede dell'argomento: la teoria si aggancia lì.
- **Reglo Aula** (`lib/aula/slides.ts`): slide fatte di blocchi `heading`, `text`, `image`, `bullets`, `quizRef`. Le lezioni useranno **gli stessi tipi di blocco** (più qualcuno), così «Crea presentazione da questo argomento» è una conversione diretta.
- **Icone degli argomenti** (`lib/autoscuole/quiz-chapter-icons.ts`), immagini quiz su R2, cache segment `QUIZ`, gate `isTheoryEnabled` / `quizEnabled`.
- **Domande per codice**: il quiz di un tema si fa già con le domande dei suoi codici (manca solo la modalità che le pesca).

---

## 2. Fonti e diritti d'uso

| Fonte | Cosa copre | Uso |
|---|---|---|
| **D.Lgs. 285/1992, Codice della Strada** (Normattiva, testo vigente) | Regole di circolazione, velocità, sorpasso, precedenza, sosta, luci, documenti, patente a punti, sanzioni, alcol e droghe | Testo di legge. Normattiva ne consente la riproduzione citando la fonte, dicendo che il testo non è ufficiale, gratis. Noi **parafrasiamo e citiamo l'articolo e il comma**. |
| **D.P.R. 495/1992, Regolamento** (con le **figure dei segnali**, GU suppl. ord. 134/1992) | Significato e forma di ogni segnale verticale, orizzontale, semaforico, pannelli integrativi | Atto ufficiale: i testi degli atti ufficiali dello Stato non sono protetti (art. 5 L. 633/1941). Figure: prese dalla GU o dalle 413 GIF che abbiamo; **da confermare con un legale** prima del rilascio. Le SVG di Wikimedia hanno licenze diverse file per file (CC0, CC BY-SA): solo CC0/pubblico dominio, con la fonte salvata. |
| **D.Lgs. 59/2011, Allegato II lettera A** | Il **programma d'esame** della teoria (cosa l'allievo deve sapere) | Indice e copertura: ogni argomento deve coprire i punti del programma. |
| **Circolari e decreti MIT** (listato quiz, modalità d'esame, circolare 19281/2024) | Struttura in 25 capitoli, formato dell'esame | Struttura e aggiornamenti. |
| **Le domande ministeriali** del nostro banco | Esattamente ciò che l'esame chiede | Sono la **specifica**: ogni tema deve permettere di rispondere a tutte le sue domande. |
| Manuali commerciali, app altrui, **`QuizHint`** | — | **Mai** come fonte né da riscrivere. |

### Termini d'uso di Normattiva (letti il 17/12/2026)

- **Note legali** (`normattiva.it/staticPage/legal`): i testi «non hanno carattere di ufficialità»; fa fede solo la Gazzetta Ufficiale a stampa. «La riproduzione dei testi forniti nel formato elettronico è consentita purchè venga menzionata la fonte, il carattere non autentico e gratuito.» I testi sono «al solo scopo informativo»; PCM e Poligrafico non rispondono di errori.
- **robots.txt**: tutto consentito tranne le pagine di ricerca (`/ricerca/`, `/mfr/ricerca/`).
- **Decisione di Tiziano (17/12)**: sì al download del testo vigente dei soli articoli che servono, con poche richieste lente (niente scansioni del sito), salvando URL, data «vigente al», snapshot, hash e la dicitura «testo non ufficiale, fonte Normattiva». Se Normattiva blocca o dà pagine vuote, si passa alla Gazzetta Ufficiale.
- **Come si fa** (`scripts/quiz-theory/fetch-sources.ts`): un articolo per richiesta dalla URN (`uri-res/N2Ls?urn:nir:…~artN`), pausa di 6 s, solo gli articoli del catalogo `content/quiz-theory/sources.catalog.json`. Gli allegati (D.Lgs. 59/2011 all. II) si leggono solo dentro la sessione aperta dalla pagina dell'atto: 2 richieste. Ogni snapshot porta la dicitura `NORMATTIVA_NOTICE` (`lib/autoscuole/quiz-theory-text.ts`), da mostrare accanto alle fonti.

### Come si generano le lezioni (proposta)

Una tantum, con uno script locale (niente AI a runtime, niente costi per l'autoscuola):

1. **Struttura**: per ogni capitolo, raggruppiamo i codici ministeriali in **temi** (uno o più codici affini per tema). Proposta automatica dai nomi provvisori e dai testi delle domande, poi corretta a mano. Ogni codice finisce in **esattamente un tema**.
2. **Fonti per tema**: si associano gli articoli pertinenti (CdS, Regolamento con la figura, Allegato II) e se ne salva il testo vigente con data e indirizzo (Normattiva).
3. **Bozza**: Claude scrive il tema **solo** a partire da quei testi di legge e dalle domande del tema (mai dalle spiegazioni di terzi), nel formato a blocchi brevi, con ogni regola legata alla sua fonte.
4. **Gate automatico (decisione 17/12: niente revisione umana obbligatoria, il gate È la pubblicazione)**. Una versione si pubblica da sola solo se passa **tutti** questi controlli; se ne manca uno resta **bozza** con il rapporto di cosa non va:
   - **Copertura 100% con un passaggio indipendente**: un verificatore separato (altro modello, contesto nuovo, nessun accesso alle fonti, al prompt di scrittura né alle soluzioni) legge **solo** la lezione e risponde V/F a **tutte** le domande dei codici del tema. Deve rispondere giusto a tutte; un errore o un «non si capisce dalla lezione» = bocciato.
   - **Ogni regola ha la sua fonte, verificata nel testo salvato**: ogni blocco `rule` ha un `sourceRef` con la citazione letterale (`quote`); il codice controlla che la citazione **compaia davvero** nel `textSnapshot` salvato di quella fonte (confronto normalizzato su spazi e apostrofi, controllo deterministico, niente AI). Citazione assente o fonte senza snapshot = bocciato.
   - **La citazione sostiene la regola**: lo stesso verificatore indipendente dice, regola per regola, se la frase è sostenuta dalla citazione (sì/no). Un «no» = bocciato.
   - **Struttura**: blocchi validi (Zod), ogni codice del capitolo in esattamente un tema, nessun tema senza domande, nessun testo copiato dalle `QuizHint` (controllo di somiglianza contro le spiegazioni del tema).
   Il rapporto («142/142 domande, 18/18 citazioni trovate, 18/18 sostenute») si salva con la versione.
5. **Backoffice per vedere e correggere (facoltativo)**: il team Reglo può leggere, correggere e ritirare; una correzione è una versione nuova che **ripassa il gate** prima di diventare visibile.
6. **Versioni**: ogni modifica è una versione nuova, immutabile; resta chi o cosa l'ha generata, il rapporto del gate e la data. Se cambia un articolo di legge (hash dello snapshot diverso) o il listato, si sa quali temi rigenerare.

---

## 3. Ragionamento di prodotto

**Parole.** Nella UI il capitolo si chiama già **«argomento»** (25). I 722 codici ministeriali sono troppo piccoli per essere lezioni a sé (mediana 10 domande, spesso un solo segnale). Proposta:
- **Argomento** (25) = una **lezione**: introduzione breve + elenco dei suoi temi.
- **Tema** (stima 300–450 in tutto, da 5 a 40 per argomento) = una pagina breve: cosa è, cosa dice la regola, punti chiave, «attenzione nei quiz», immagine del segnale, fonte. Ogni tema ha **«Fai i quiz di questo tema»** (le domande dei suoi codici).
- Il codice ministeriale resta sotto, invisibile all'allievo: lega temi e domande.

**Base Reglo + versione dell'autoscuola (decisione 17/12).** Il contenuto base è di Reglo, uguale per tutti e pubblicato dal gate. Ogni autoscuola può **personalizzarlo per sé** da un'impostazione apposita della web app («Lezioni di teoria»):
- **Copia su modifica**: finché l'autoscuola non tocca un tema, vede la base. Al primo «Salva» nasce la sua copia del tema (introduzione dell'argomento compresa), legata alla versione base da cui è partita.
- **«Ripristina originale»**: cancella la copia, si torna alla base corrente.
- **Avviso quando la base cambia**: se Reglo pubblica una versione base nuova di un tema personalizzato, nell'impostazione compare «L'originale Reglo di questo tema è cambiato il …», con il confronto affiancato (originale nuovo / la tua versione) e due scelte: «Usa il nuovo originale» (= ripristina) oppure «Tieni la mia» (la copia resta e l'avviso sparisce fino al prossimo cambio).
- Si personalizzano solo i **blocchi** (testi, punti, ordine, togliere o aggiungere blocchi, immagini scelte tra quelle del banco e delle figure). Il legame tema ↔ codici ministeriali (e quindi «Fai i quiz di questo tema») **non** si cambia.
- Le copie dell'autoscuola **non passano dal gate** (sono sotto la responsabilità dell'autoscuola, l'impostazione lo dice). Le fonti mostrate sono quelle dei blocchi `rule` rimasti invariati.
- Chi può modificare: titolare (e chi gestisce le impostazioni dell'autoscuola). Gate del modulo: `isTheoryEnabled`.
- **Gli allievi di quell'autoscuola vedono la versione personalizzata** ovunque: sala quiz (anche anonimi, la postazione appartiene all'autoscuola), app e Aula. Decisione: sì, come detto da Tiziano. Motivo: l'autoscuola deve poter insegnare con le sue parole a tutti i suoi allievi; una copia vista solo dallo staff non servirebbe a niente.

**Dove sta nella sala quiz.** Argomento → pagina dell'argomento con due parti: **«Studia»** (lezione: temi in ordine) e **«Esercitati»** (le schede di oggi). Tema aperto → lettura → «Fai i quiz di questo tema» (correzione subito, come le schede). Dalla correzione di una domanda sbagliata: «Ripassa il tema» porta alla teoria giusta. Tutto senza scroll di pagina (regola «una sola altezza» della sala: scorre solo la zona del testo).

**Chi la vede.**
- **Allievo in sala quiz, anche anonimo**: legge tutto senza profilo (studiare non consuma posti). Con il profilo collegato, i quiz del tema finiscono nel suo storico.
- **Allievo nell'app**: dopo il redesign v2, con le stesse API (`/api/autoscuole/quiz/teoria/...`). Fuori da questo piano, solo predisposto.
- **Istruttore e titolare nella web app** (deciso 17/12): **niente pagina «Teoria»**. Le lezioni si vedono da Reglo Aula («Crea presentazione da questo argomento», con la versione dell'autoscuola) e si modificano dall'impostazione «Lezioni di teoria».
- **Team Reglo (backoffice)**: vedere stato e rapporti del gate, correggere, ritirare. Non obbligatorio.

**Gate del modulo.** Come la sala quiz: modulo Teoria acceso (`isTheoryEnabled`). Nessun flag nuovo.

**Progressi di lettura.** Dopo la v1 (deciso 17/12). Nella v1 niente.

**Immagini.** Le nostre 413 GIF del banco e le figure del Regolamento (deciso 17/12). Il parere legale resta un punto aperto da chiudere prima del rilascio in prod, ma **non blocca lo sviluppo**.

**Spiegazioni attuali (`QuizHint`).** Restano come sono dove si usano oggi; nelle lezioni non si usano (deciso 17/12).

---

## 4. Modello dati proposto (tabelle globali, migrazione additiva)

```
QuizArgument            -- dà una casa ai codici di QuizQuestion.argumentId (che resta stringa, nessun FK nuovo)
  code        String    -- "08049"
  chapterId   Uuid  → QuizChapter
  topicId     Uuid? → QuizTheoryTopic
  sourceName  String?   -- nome provvisorio dallo slug (solo interno)
  @@unique([code, chapterId])          -- 4 codici stanno in più capitoli

QuizTheoryTopic         -- un tema (o l'introduzione dell'argomento)
  id, chapterId → QuizChapter, kind (INTRO | TOPIC), slug, title, order
  publishedVersionId Uuid?             -- la versione visibile; null = non pubblicato
  @@unique([chapterId, slug])

QuizTheoryVersion       -- ogni versione di un tema, immutabile
  id, topicId, version Int
  blocks      Json      -- blocchi validati con Zod (sotto)
  sourceRefs  Json      -- [{ sourceId, ref: "art. 141 c. 2", quote? }]
  checkReport Json?     -- rapporto del gate: { questions: {ok, total, misses}, quotes: {found, total}, support: {ok, total}, structure: [...] }
  generatedBy String?   -- "pipeline:<modello>/<prompt v>" oppure "backoffice:<userId>"
  verifiedBy  String?   -- modello del verificatore indipendente
  status      DRAFT | PUBLISHED | RETIRED   -- PUBLISHED solo se il gate passa
  publishedAt, createdAt

QuizTheorySource        -- catalogo delle fonti
  id, kind (CDS | REGOLAMENTO | DLGS_59_2011 | MIT_CIRCOLARE | FIGURA)
  title, ref ("D.Lgs. 285/1992 art. 141"), url, textSnapshot Text, textHash, vigenteAl Date, fetchedAt

QuizTheoryCompanyTopic  -- la copia personalizzata di un tema per un'autoscuola (copia su modifica)
  id, companyId → Company, topicId → QuizTheoryTopic
  blocks         Json   -- stessi blocchi, validati con lo stesso schema Zod
  baseVersionId  Uuid → QuizTheoryVersion   -- versione base da cui è partita o che ha «tenuto»
  updatedById, createdAt, updatedAt
  @@unique([companyId, topicId])
  -- «Ripristina originale» = delete della riga
  -- avviso «l'originale è cambiato» = baseVersionId ≠ topic.publishedVersionId
  -- «Tieni la mia» = baseVersionId := topic.publishedVersionId
```

Risoluzione del contenuto (un solo punto nel servizio): per `(companyId, topic)` → copia dell'autoscuola se esiste, altrimenti la versione base pubblicata. Cache segment `QUIZ` per autoscuola, invalidata al salvataggio o al ripristino.

**Blocchi del tema** (stessi tipi di Aula + tre nuovi, così diventano slide senza perdite):
`heading`, `text` (paragrafi brevi, max ~400 caratteri), `bullets` (punti chiave, max 5), `image` (`imageKey` del banco o `r2Key` di una figura), `sign` (immagine + nome + figura del Regolamento), `rule` (una regola + il suo `sourceRef`), `quizTrap` («Attenzione: non è vero che…», presa dalle domande FALSE frequenti), `quizRef`.
Conversione per Aula: ogni `heading` apre una slide; `bullets`, `sign`, `rule` diventano slide a sé; `quizRef` resta.

API (servizio unico come il quiz, `lib/autoscuole/quiz-theory-service.ts`), stessa forma per sala, web e app:
- `GET teoria` → per argomento: temi pubblicati (titolo, ordine, numero domande).
- `GET teoria/:chapterNumber` → lezione: introduzione + temi.
- `GET teoria/temi/:slug` → blocchi pubblicati + fonti.
- `POST sessioni { mode: "TOPIC", topicId }` → quiz del tema (nuova modalità `TOPIC`, domande dei suoi codici; anonimo consentito).

---

## Fasi

| # | Fase | Punti |
|---|---|---|
| 1 | Ricognizione e piano di prodotto (questo documento) | — |
| 2 | Modello dati (comprese le copie per autoscuola) + migrazione additiva + import dei 722 codici in `QuizArgument` con nomi provvisori | 2 |
| 3 | Pipeline di generazione: fonti salvate con snapshot e hash, proposta dei temi, bozza (script locale, nessuna UI) | 3 |
| 4 | Gate automatico: verificatore indipendente sul 100% delle domande, citazioni trovate nello snapshot, citazione che sostiene la regola, struttura; pubblicazione automatica o bozza con rapporto | 3 |
| 5 | Backoffice per vedere e correggere (facoltativo): temi per stato, rapporto del gate, fonti, correzione = versione nuova che ripassa il gate, ritiro | 2 |
| 6 | Contenuti, lotto 1: argomenti pilota **2** (Segnali di pericolo), **11** (Limiti di velocità), **14** (Precedenza) fino alla pubblicazione dal gate | 2 |
| 7 | Servizio teoria + API (sala quiz e mobile) + modalità quiz `TOPIC` + risoluzione base / versione dell'autoscuola | 3 |
| 8 | Sala quiz: anteprime (argomento con «Studia / Esercitati», tema, quiz del tema, «Ripassa il tema» dalla correzione), poi codice | 3 + 3 |
| 9 | Impostazione «Lezioni di teoria» per l'autoscuola: anteprime (elenco con originale/personalizzato, editor a blocchi con anteprima, «Ripristina originale», avviso e confronto quando la base cambia), poi codice | 2 + 3 |
| 10 | Reglo Aula: «Crea presentazione da questo argomento» (con la versione dell'autoscuola) | 2 |
| 11 | Contenuti, lotti 2–5: gli altri argomenti, 5–6 per lotto, generazione + gate | lavoro di contenuto, fuori punteggio |
| 12 | Doc (`docs/features/quiz-theory-lessons.md`, `sala-quiz.md`, `quiz-theory.md`, INDEX, impact-map), e2e, rilascio (parere legale sulle immagini chiuso prima della prod) | 1 |

Totale sviluppo **29 punti** (nessun sotto-task sopra 3). Mobile: piano a parte dopo il redesign v2, sulle API della fase 7.

## Decisioni prese (17/12/2026)

1. **Struttura**: argomento = lezione divisa in **temi** legati ai codici ministeriali.
2. **Niente revisione umana obbligatoria**: il gate automatico (§2 punto 4) decide la pubblicazione; se non passa resta bozza. Backoffice solo per vedere e correggere.
3. **`QuizHint`**: restano come sono dove si usano oggi; nelle lezioni non si usano (né come fonte né come testo).
4. **Staff**: niente pagina «Teoria» nella web app; si vede da Aula. Ogni autoscuola può **personalizzare** le lezioni dall'impostazione «Lezioni di teoria» (base Reglo + copia su modifica, «Ripristina originale», avviso quando la base cambia). **Gli allievi dell'autoscuola vedono la versione personalizzata** in sala quiz, app e Aula.
5. **Pilota**: argomenti 2, 11 e 14.
6. **Progressi di lettura**: dopo la v1.
7. **Immagini**: le nostre GIF del banco e le figure del Regolamento. Parere legale = punto aperto, non blocca lo sviluppo.

## Punti aperti (non bloccano)

- ~~**Contenuti senza articolo di legge**~~ → **deciso da Tiziano il 17/12**: approvata la proposta qui sotto (fonte = affermazione ministeriale + punto dell'all. II; solo `text`/`bullets`, nessuna `rule`; gate al 100% delle domande). Alcuni codici chiedono buona condotta o tecnica, non una norma: es. 11017 (discesa in folle col servofreno), 11019 (pallone che rotola), 11020 (auto parcheggiate con persone a bordo), parte di 11005 (consumi, curve) e 11012 (traffico misto). Il D.Lgs. 59/2011 all. II li mette nel programma d'esame (2.1.3–2.1.4: tenuta di strada, rischi, utenti deboli) ma non dice la regola. Proposta: per questi temi la fonte è l'**affermazione ministeriale stessa** (domanda del listato, atto della PA) più il punto del programma; blocchi `text`/`bullets` riscritti da lì, nessuna `rule` inventata; il gate richiede comunque il 100% delle domande. In alternativa: temi senza lezione, solo quiz.
- ~~**Fonte da trovare** (11014, nebbia)~~ → trovata: **Direttiva del Ministro dei lavori pubblici prot. 335 del 16/02/1993** (sito MIT, `mit.gov.it/node/2584`), emanata ai sensi degli artt. 5 e 142 CdS: con nebbia e visibilità sotto 100 m gli enti «devono imporre … limiti massimi temporanei di velocità non superiori a 50 km/h», con il pannello «IN CASO DI NEBBIA».

- Parere legale sulle immagini (prima del rilascio in prod).
- Quale listato MIT è in uso agli esami (circolare 19281/2024 = listato nuovo, non confermato sul sito MIT).
- Numero del decreto MIT sui programmi d'esame B (rimanda al D.Lgs. 59/2011 all. II lett. A): non trovato.

## Stato

- **Notte 17→18/12 (via di Hiro, Tiziano dorme)**: fasi 7, 8 (sala quiz web), 9 (impostazione «Lezioni di teoria»), se c'è tempo 10 (Aula); poi rilascio su STAGING (mai prod): merge di origin/staging, migrazioni additive, import dei codici, copia delle 27 lezioni pubblicate dal DB dev (senza rifare il gate), push fast-forward su staging, deploy verificato, QA con Playwright, riepilogo per Tiziano. Anteprime in `/tmp/hiro-anteprime/reg-978/`, approvate da Hiro.
- **Fase 7 FATTA (18/12/2026)**:
  - Migrazione additiva `20261218000000_reg978_quiz_topic_sessions`: valore `TOPIC` in `QuizSessionMode`, `QuizSession.topicId` (FK SetNull, indice). Applicata a mano sul DB dev (`db execute` + `migrate resolve`).
  - `lib/autoscuole/quiz-theory-resolve.ts` (pura): `resolveTopicContent` (copia dell'autoscuola se esiste e valida, altrimenti versione base pubblicata; `baseChanged` per l'avviso della fase 9), fonti, filtro delle domande del tema, conteggi, navigazione, parsing degli URL.
  - `lib/autoscuole/quiz-theory-service.ts`: `theoryOverview`, `theoryChapter`, `theoryTopic` (blocchi con immagini firmate, fonti con dicitura, tema prima/dopo, posizione, domande, progressi dell'allievo), `topicQuizPool`, `theoryTopicsForQuestions`. Visibile = pubblicato da Reglo oppure copia dell'autoscuola. Niente cache (decisione: poche query; il gate pubblica da script e non saprebbe cosa svuotare).
  - Quiz `TOPIC` in `startQuiz` (20 domande, ordine di studio condiviso col capitolo: `prioritizeByStats` in `quiz-engine.ts`), anche da anonimi. `answerQuiz` restituisce `theoryTopic`, `quizResult` restituisce `topic` e `wrongAnswers[].theoryTopic` («Ripassa il tema»).
  - API app: `GET /api/autoscuole/quiz/teoria`, `/teoria/:numero`, `/teoria/:numero/temi/:slug` (tutti i membri; progressi solo per l'allievo). Sala quiz: `teoria`, `teoria/:numero`, `teoria/:numero/temi/:slug`; `POST sessioni` accetta `TOPIC`.
  - Test: `tests/unit/autoscuole/quiz-theory-resolve.test.ts`, `quiz-topic-session.test.ts` (2011 test unitari verdi). Prova vera sul DB dev (copia dell'autoscuola, altra autoscuola vede la base, risposta e risultato con il tema), dati di prova cancellati.
  - Impatto mobile (non toccato): l'app mostra le sessioni `TOPIC` dello storico come «Ripasso» (etichetta di ripiego in `QuizHomeScreen`) e il tipo `QuizSessionMode` non ha `TOPIC`: da sistemare col piano mobile.

- **Fase 6 FATTA (17/12/2026)** — **27/27 temi PUBLISHED** (argomenti 2, 11, 14), tutti al 100% di domande e regole sostenute.
  - **Verificatore nuovo (decisione di Tiziano, 17/12)**: Claude Code headless (`claude -p`, abbonamento claude.ai, nessuna chiave API) in `lib/autoscuole/quiz-theory-verifier.ts`, provider `claude-code` predefinito. Ogni chiamata è un processo nuovo: ambiente ricostruito da zero (`cleanClaudeEnv`: nessuna variabile *API_KEY/ANTHROPIC_/OPENAI_/GEMINI_/AWS_/…_BASE_URL), cartella temporanea con le sole figure in PNG (nomi neutri; Read non può leggere fuori: provato, accesso al repo negato), solo strumento Read, `--setting-sources ""`, MCP vuoto, niente slash, `--no-session-persistence`, prompt di sistema nostro, modello `claude-opus-5-5`, output con `--json-schema`. Prima di ogni giro `claude auth status` deve dare `claude.ai` / `firstParty`, e ogni risposta deve avere provider `firstParty`. Stessa logica: un'istanza risponde a TUTTE le domande del tema leggendo solo la lezione; il sostegno regola per regola si giudica due volte in due processi separati. `verifiedBy` = `claude-code:claude-opus-5-5/verifier-v3` (OpenAI resta `openai:gpt-5.5-…`). La CLI riporta una stima a prezzo di listino (`listCostUsd`), ma è coperta dall'abbonamento.
  - OpenAI resta nel codice ma è spento: parte solo con `--verifier openai --allow-paid-api`.
  - **Prova di coerenza** su `limiti-per-strada` (pubblicato con OpenAI), con `--dry-run`: stesse 41/41 risposte e stessi 8/8 giudizi di OpenAI.
  - `--dry-run` ora non scrive né DB né file.
  - **Gli 8 temi con Claude**:
    - passaggi-a-livello, 2 giri: regola art. 147 c. 2-bis con «luci rosse e avvisatore» in più;
    - croce-di-sant-andrea, 3 giri: art. 87 c. 4 coi nomi dei segnali in più, poi «senza barriere» in più in una regola dell'art. 147;
    - tram-pedoni-ciclisti, 2 giri: citazioni dell'art. 88 e dell'art. 148 allargate; il divieto di fermata sulle strisce dell'art. 158 diventa testo (la citazione completa supera i 1000 caratteri), sostenuto dalle affermazioni 91833 e 91827;
    - strettoie-e-ponte-mobile, 3 giri (più uno OpenAI prima): tranello su cordolo e fondo sdrucciolevole; «cantieri» spostato dalla regola dell'art. 31 a un testo;
    - rallentare-e-fermarsi, 1 giro;
    - rimorchi-e-veicoli-pesanti, 2 giri: nomi delle lettere h, i, l dell'art. 54 e «limite proprio» tolti dalle regole;
    - discese-e-passaggi-a-livello, 1 giro;
    - incroci-con-il-tram, 1 giro.
  - Tutte le bocciature sono state corrette nella lezione, mai abbassando il gate.
  - I rapporti dei 19 temi pubblicati prima con OpenAI contano ancora le 4 domande ritirate (semafori, regolare-la-velocita ×2, incroci-con-segnali): restano validi.
- **Fase 8 FATTA (18/12/2026)**: sala quiz web. Anteprime in `/tmp/hiro-anteprime/reg-978/fase8/` approvate da Hiro con due ritocchi (aria sotto la fonte della regola; a 390 icona del titolo più piccola e barra fissa «Fai il quiz»).
  - Argomento con selettore trascinabile «Studia | Esercitati» (Studia di default se ci sono lezioni; la scelta resta tornando indietro); argomenti senza lezioni invariati.
  - Temi a card con il primo segnale in miniatura (`coverUrl` aggiunto a `theoryChapter`) e domande fatte per l'allievo collegato.
  - Pagina del tema: lezione in tipografia (fonte sotto la regola che apre le Fonti sulla citazione; segnali in galleria; tranelli con «Nei quiz:»), card «Quiz del tema» con CTA nera, «Fonti della lezione», tema precedente/successivo.
  - Quiz `TOPIC` (20 domande, si torna al tema; risultato «Torna al tema» / «Rifai il quiz del tema»); «Ripassa il tema» nella correzione e nel risultato apre la lezione in un foglio largo.
  - File: `components/sala-quiz/{Theory.tsx,Schede.tsx,SalaQuizApp.tsx,Quiz.tsx,Result.tsx,Home.tsx,ui.tsx,api.ts,sala.module.css}`.
  - Postazione di prova «Anteprime REG-978» sul DB dev per le catture: da togliere a fine lavoro.
- **Fase 9 FATTA (18/12/2026)**: Impostazioni › «Lezioni di teoria» (solo titolare, modulo Teoria). Anteprime in `/tmp/hiro-anteprime/reg-978/fase9/` (catture del componente vero sul DB dev; la copia di prova è stata ripristinata, 0 copie rimaste).
  - Elenco per argomento con lo stato di ogni tema; editor a blocchi con anteprima accanto (`LessonBody` della sala quiz); «Salva» spento finché non cambi niente; «Ripristina originale» con conferma; originale aggiornato → «Confronta» (due colonne), «Tieni la mia», «Usa il nuovo originale».
  - Decisioni: niente immagini/fonti/domande nuove (solo quelle dell'originale, controllato anche sul server); testi vuoti tolti al salvataggio; limiti di lunghezza nei campi, così il server non rifiuta mai ciò che l'editor lascia scrivere. Nessuna migrazione.
  - File: `components/pages/Autoscuole/{TheoryLessonsPane.tsx,AutoscuoleResourcesPage.tsx}`, `lib/actions/quiz-theory-settings.actions.ts`, `lib/autoscuole/{quiz-theory-company.ts,quiz-theory-edit.ts}`, `tests/unit/autoscuole/quiz-theory-edit.test.ts`.
- **Fase 10 FATTA (18/12/2026), anteprime approvate da Hiro** con due ritocchi alla presentazione: «Esci» bianco pieno e piatto (niente ombra clay); pagina sotto bloccata mentre si presenta (la lista slide dell'editor non sporge più sotto la barra; il difetto della cattura 08 era già tolto dal portal). Catture 08 e 10 rifatte: Reglo Aula › «Dalla teoria» (dialog: argomento → temi tutti spuntati → «Crea presentazione», CTA nera con tre puntini) crea una lezione Aula dell'autoscuola con le slide convertite dalla versione che l'autoscuola vede, e apre l'editor. Anteprime in `/tmp/hiro-anteprime/reg-978/fase10/` (componente vero sul DB dev).
  - Decisioni: slide = copia (non segue le modifiche successive alla lezione); nessun tipo di blocco nuovo in Aula, solo `text.note` facoltativo (la fonte sotto la regola, visibile e modificabile nell'editor); pacchetto Aula alzato da 200 a 400 slide (argomento 2 intero = 203); slide piene a 3 testi o 480 caratteri; nessuna migrazione.
  - Aggiunte fuori dal perimetro stretto: presentazione full-screen in un portal (la lista slide dell'editor scrollato passava sopra l'overlay, difetto che c'era già); a 390 px i bottoni della lista Aula vanno sotto il titolo.
  - File: `lib/aula/{theory-slides.ts,slides.ts}`, `lib/actions/aula.actions.ts`, `lib/autoscuole/quiz-theory-service.ts` (`theoryChaptersForAula`, `theoryForAula`), `components/pages/Aula/{AulaTheoryDialog.tsx,AulaLessonsPage.tsx,AulaSlideShow.tsx,AulaLessonEditor.tsx,aula-errors.ts}`, `tests/unit/aula/theory-slides.test.ts`, `docs/features/reglo-aula.md`.
  - Strumenti delle catture (scratchpad della sessione 18/12, potrebbe sparire): `shot-f10.cjs`, `shot-f10b.cjs`, `shot-f10c.cjs`, `dev-sql.sh`; la password del titolare si legge da `tests/e2e/auth.setup.ts` dentro lo script, senza stamparla. URL delle due presentazioni di prova in `/tmp/hiro-anteprime/reg-978/fase10/lesson-url.txt` e `lesson2-url.txt`.
  - Sul DB dev, solo per le catture: `aulaEnabled` acceso su Autoscuola Reglo (prima non c'era) e due lezioni Aula create («Limiti di velocità», «Strada deformata, …»): da togliere nella pulizia finale. La lezione «Nuova lezione» c'era già.
- **Da chiudere prima del rilascio**: cancellare dal DB dev la postazione di prova «Anteprime REG-978» (id d910250d-32f1-43c1-b3d5-189b1f9d3d4f, Autoscuola Reglo) con le sue sessioni TOPIC anonime e le risposte; fermare il dev server :3637 a fine lavoro. Mobile (piano a parte): l'app mostra le sessioni TOPIC come «Ripasso» e il suo `QuizSessionMode` non ha TOPIC.
- **Dubbi aperti**: nel «Confronta» (fase 9) le differenze non sono evidenziate; dubbi di contenuto già elencati (figg. 651, 610, 657/659; 02015; 11014; pannello 922).
- **RILASCIATO SU STAGING (17/12/2026 notte, commit `d7f21f4a`, push ff HEAD:staging, deploy Vercel ok)**:
  - origin/staging non aveva commit nuovi (merge non necessario).
  - Backup JSON di `QuizSession` e `_prisma_migrations` in `~/Developer/reglo/.claude-backups/reg-978-staging-20261217-0301/` (pg_dump 16 locale non legge il Postgres 17 di Neon).
  - `pnpm migrate:staging`: applicate `20261217010000_reg978_quiz_theory` e `20261218000000_reg978_quiz_topic_sessions`.
  - Import codici: 722 coppie (717 codici). Lo script ora legge solo i capitoli 1–25: su staging c'erano 6 domande demo di Aula (capitolo 999, codice «demo»).
  - Copia dal dev (stessi id, capitoli mappati per numero): 46 fonti, 27 temi, 27 versioni PUBLISHED, 117 codici collegati. Le 95 figure R2 esistono nel bucket di staging (controllo HEAD).
  - QA Playwright su staging.reglo.it col titolare (catture in `/tmp/hiro-anteprime/reg-978/staging-qa/`): Impostazioni › Lezioni di teoria (27 righe, editor), Aula › Dalla teoria (dialog, presentazione, slide), sala quiz (postazione collegata, Studia con 13 temi, lezione con 5 figure caricate, quiz del tema). Nessun errore JS. Lezione Aula, postazione e sessione del QA cancellate da staging.
  - Pulizia dev fatta: postazione «Anteprime REG-978» (2 sessioni, 40 risposte), `aulaEnabled` tolto, le due lezioni Aula di prova. Dev server :3637 spento.
  - Su staging `quizEnabled` di Autoscuola Reglo è false: non riguarda la sala quiz né la teoria (che seguono il modulo Teoria).
- **Prossimo passo**: QA di Tiziano su staging; poi fase 11/12 (mobile e chiusura) e, solo con il suo ok, produzione (migrazioni, import codici, copia delle 27 versioni). Rilascio su STAGING (merge origin/staging, backup, migrazioni, import codici, copia delle 27 lezioni dal dev, push ff HEAD:staging, verifica deploy, QA Playwright). La fase 5 (backoffice) è rimandata.
- **File toccati in fase 6**: `lib/autoscuole/quiz-theory-verifier.ts`, `scripts/quiz-theory/gate.ts`, `scripts/quiz-theory/topics.ts`, `tests/unit/autoscuole/quiz-theory-verifier.test.ts`, `content/quiz-theory/drafts/*`, `content/quiz-theory/reports/*`. Commit: `f9a5df65` (merge di staging con REG-979), `6f8ea9f8` (esclusione delle ritirate), `3d86939f` (verificatore Claude Code), `a59958f4` (fase 6). Niente push: il branch `feat/reg-978-teoria-lezioni` esiste solo in locale.

- **REG-979 (17/12/2026, in prod)**: 145 domande ritirate dal listato (`retiredAt`). Branch allineato con origin/staging (migrazione reg979 a 20261217000000, la nostra reg978 resta a 20261217010000: ordine giusto). Il gate (`gate.ts`) e `topics.ts` escludono le ritirate dalle domande da coprire; il controllo anti-copia QuizHint guarda ancora anche le loro spiegazioni. Temi con ritirate: croce-di-sant-andrea (91773), tram-pedoni-ciclisti (91799), strettoie-e-ponte-mobile (91939), semafori (92093), regolare-la-velocita (94957, 95070), rallentare-e-fermarsi (94997, 95063), discese-e-passaggi-a-livello (95163), incroci-con-segnali (95931). Controlli deterministici (`--no-verifier`) rilanciati: tutti ok (struttura, citazioni 100%, 0 sequenze QuizHint); `topics.ts check` ok sui capitoli 2, 11, 14. I 3 pubblicati (semafori, regolare-la-velocita, incroci-con-segnali) restano validi: erano al 100% su un insieme che include quelle rimaste. Verificatore OpenAI poi sostituito da Claude Code (vedi fase 6).

- **Fatto**:
  - Fase 1 (ricognizione, fonti, prodotto, modello dati, stima). Decisioni di Tiziano del 17/12 integrate nel piano (gate automatico al posto della revisione umana, personalizzazione per autoscuola, fasi da 10 a 12, 29 punti).
  - Fase 2: tabelle `QuizArgument`, `QuizTheoryTopic`, `QuizTheoryVersion`, `QuizTheorySource`, `QuizTheoryCompanyTopic` + 3 enum (migrazione `20261217010000_reg978_quiz_theory`, solo CREATE). Applicata al DB dev a mano (`db execute` + `migrate resolve --applied`). Import: **717 codici distinti, 722 coppie codice/capitolo** (5 coppie in più per i codici in più capitoli), 695 con nome provvisorio; i 27 senza nome (quasi tutti del capitolo 10) si nominano alla proposta dei temi. Schema Zod dei blocchi in `lib/autoscuole/quiz-theory-blocks.ts` (+ test).
  - Fase 3 (solo piloti 2, 11, 14):
    - **Fonti**: 33 snapshot in `content/quiz-theory/sources/` (CdS artt. 39, 117, 141, 142, 145, 147, 154; Regolamento artt. 84–103 e 105–109; D.Lgs. 59/2011 all. II), vigenti al 17/12/2026, con URL, hash e dicitura. Normattiva non ha mai bloccato: circa 50 richieste in tutto, prove comprese, una ogni 4–6 s; la Gazzetta Ufficiale non è servita. Caricati in `QuizTheorySource` sul DB dev (`--db`). Le note redazionali («AGGIORNAMENTO (n)», rimandi «(19) (29)») sono tolte dal testo.
    - **Temi proposti** in `content/quiz-theory/topics/ch02.json`, `ch11.json`, `ch14.json`: argomento 2 = 13 temi (54 codici, 662 domande), 11 = 7 temi (20 codici, 256), 14 = 7 temi (43 codici, 415; raggruppati guardando le 43 figure). `topics.ts check`: ogni codice in esattamente un tema, nessun tema vuoto.
    - **Bozza completa di un tema**: `limiti-per-strada` (arg. 11, codici 11004+11009, 41 domande), solo da CdS art. 142. Controlli: `check-draft.ts` (Zod, citazioni nello snapshot, 8 parole in comune con le QuizHint) + verificatore indipendente (Sonnet, contesto nuovo, senza strumenti: una istanza risponde alle domande leggendo solo la lezione senza fonti, un'altra giudica regola per regola se la citazione la sostiene). Giro 1: 41/41 domande, 8/8 citazioni trovate, **5/8 sostenute** (tre regole aggiungevano un «solo» o una condizione non scritte nella legge) → bozza. Giro 2 dopo la correzione: **41/41, 8/8, 8/8, struttura ok, 0 sequenze in comune con le QuizHint → passa**. Rapporti in `content/quiz-theory/reports/` (giro 1 conservato).
  - Fase 4 (gate automatico), via di Tiziano il 17/12:
    - **Verificatore indipendente** (in fase 4 OpenAI `gpt-5.5-2026-04-23`, dalla fase 6 Claude Code headless). Multimodale, senza accesso alle fonti, in contesti separati da quello dello scrittore: (1) legge SOLO la lezione (testi + immagini dei segnali con didascalia) e risponde V/F/? a tutte le domande del tema con le loro figure, 15 per chiamata, copiando il passo della lezione che usa; (2) giudica regola per regola se la citazione la sostiene, **due volte in due chiamate separate** (basta un «no» per bocciare: il giudizio non è del tutto stabile). Prompt `verifier-v3`.
    - **Gate** (`lib/autoscuole/quiz-theory-gate.ts`, funzioni pure + test): struttura Zod; citazioni delle `rule` e dei riferimenti al programma trovate nello snapshot; nessuna sequenza di 8 parole in comune con le QuizHint **che non stia anche in una fonte ammessa** (domande del tema, testi di legge citati); 100% delle domande giuste **con il passo citato davvero presente nella lezione** (una risposta giusta «a memoria» non conta); 100% delle regole sostenute.
    - **Pipeline** `scripts/quiz-theory/gate.ts` (sostituisce `check-draft.ts`): scrive `reports/<slug>.json` + `.verifier.json` e una **nuova `QuizTheoryVersion`** ogni giro (blocchi con gli uuid delle fonti, `sourceRefs` con hash dello snapshot, `checkReport`, `generatedBy`, `verifiedBy`): PUBLISHED + `publishedVersionId` solo se passa, altrimenti DRAFT; la versione pubblicata precedente diventa RETIRED. Collega i codici del tema (`QuizArgument.topicId`). Bozza invariata già verificata = niente nuovo giro (`--force` per rifarlo).
    - **Temi «da listato»** (decisione di Tiziano 17/12): campo `basis: "listato"` nella bozza = solo `text`/`bullets`, nessuna `rule`, `programRefs` obbligatori (punto dell'all. II, citazione controllata nello snapshot). Anche nei temi di legge la condotta di guida senza norma si scrive in `text`/`bullets` dalle affermazioni ministeriali, con i `programRefs`.
    - **Fonti nuove**: CdS artt. 148 e 158, Regolamento artt. 31, 81 e 179 (Normattiva, vigenti al 17/12/2026) e la **Direttiva del Ministro dei lavori pubblici prot. 335 del 16/02/1993** sulla nebbia (sito MIT, dicitura `MIT_NOTICE`): è la fonte del codice 11014, collegata al tema `regolare-la-velocita`. `fetch-sources.ts` legge anche le pagine degli atti MIT (`url` nel catalogo). 39 fonti nel DB dev.
    - **Risultati sul DB dev**: `strada-deformata-dosso-cunetta` (arg. 2, 74 domande tutte con figura, pannelli 901/902 compresi) **PUBLISHED v4**: 74/74, 16/16 citazioni, 14/14 sostenute, 0 sequenze dalle QuizHint. Le v1–v3 restano DRAFT con il rapporto: il verificatore ha bocciato regole con un dettaglio non scritto nella citazione («di norma 150 m» da un altro articolo, «motivi» senza «e condizioni», dossi artificiali non nominati nel comma citato). `limiti-per-strada` **PUBLISHED v2** (41/41, 8/8, 8/8): al primo giro col gate vero il verificatore ha trovato un difetto vero (macchine agricole: mancavano «o sistemi equipollenti», che cambiava il caso dei 15 km/h).
    - Costo: circa 7 chiamate e 25.000 token per un tema da 74 domande.
- **Fase 6, come si è arrivati ai 27**: bozze di tutti i temi scritte con 8 sotto-agenti; 19 verificati e pubblicati col verificatore OpenAI, gli altri 8 con Claude Code headless (dettagli sopra). Il resto della fase:
  - Fonti nuove dagli agenti (Normattiva, col lucchetto): CdS artt. 40, 44, 54, 56, 143, 177, 191 → 46 fonti nel DB dev. `topics/chNN.json`: le fonti di ogni tema ora sono quelle citate davvero nella bozza.
  - Corretto il simbolo dei gradi che Normattiva serve come U+008C (Reg. artt. 81 e 87): `cleanArticleText` + test; hash di quei due snapshot cambiati (le versioni pubblicate li citano con l'hash vecchio: solo un carattere, nessuna citazione lo contiene).
  - `gate.ts --no-verifier` non scrive più il file del rapporto (prima copriva il rapporto dell'ultimo giro vero: ripristinati dal DB).
  - Dubbi sul contenuto segnalati dagli agenti (per Tiziano / fase 12): fig. 651 (ordine D, E, S non deducibile dal disegno), fig. 610 (A che svolta a destra passa dopo il tram senza ragione evidente), figg. 657 e 659 identiche, 02015 «luce rossa fissa» (il CdS art. 44 dice «può»), 11014 (la direttiva non nomina le extraurbane principali), pannello 922 senza fonte (Reg. art. 83 non scaricato). Regole senza fonte lasciate in testo dalle affermazioni ministeriali (retromarcia in curva, binari del tram, file parallele 11015, luci rosse del ponte mobile, ecc.).
- **Decisioni**:
  - Le spiegazioni di terzi (`QuizHint`) non si usano nelle lezioni, né come fonte né come testo; restano dove sono oggi.
  - Temi legati ai codici ministeriali, non al testo delle domande: reggono un cambio di listato.
  - Blocchi compatibili con le slide di Aula: un contenuto, tre usi (sala, app, Aula).
  - Nessuna AI a runtime: generazione una tantum con script locale.
  - Pubblicazione decisa dal gate automatico (verificatore indipendente 100% domande, citazioni trovate nello snapshot e che sostengono la regola, struttura); niente revisione umana obbligatoria.
  - Copie per autoscuola fuori dal gate (responsabilità dell'autoscuola); gli allievi dell'autoscuola vedono la sua versione ovunque.
  - Stato versione senza `IN_REVIEW`: `DRAFT | PUBLISHED | RETIRED`.
  - (Fase 3) Contenuti versionati nel repo in `content/quiz-theory/` (catalogo, snapshot delle fonti, temi, bozze, rapporti): testo di legge pubblico con dicitura, rigenerabile; il DB si carica dai file. Nelle bozze le fonti si scrivono per slug (`cds-art-142`), l'uuid si mette al caricamento.
  - (Fase 3) Una regola si tiene solo se la citazione la sostiene parola per parola: niente «solo», «sempre» o condizioni aggiunte. Le deduzioni vanno nei blocchi `text`, mai nelle `rule`.
  - (Fase 3) Fonti cercate e non trovate non si forzano: l'art. 52 CdS non parla dei quadricicli leggeri (lettera soppressa), quindi la regola è stata tolta invece di citare altro.
- **File toccati**: fase 4 → `lib/autoscuole/quiz-theory-gate.ts`, `lib/autoscuole/quiz-theory-verifier.ts`, `lib/autoscuole/quiz-theory-text.ts` (`extractMitAct`, `MIT_NOTICE`), `tests/unit/autoscuole/quiz-theory-gate.test.ts`, `scripts/quiz-theory/gate.ts` (nuovo), `scripts/quiz-theory/check-draft.ts` (tolto), `scripts/quiz-theory/fetch-sources.ts`, `content/quiz-theory/**`. Fase 3 → `lib/autoscuole/quiz-theory-text.ts` (estrazione articoli Normattiva, pulizia, hash, confronto citazioni), `tests/unit/autoscuole/quiz-theory-text.test.ts`, `scripts/quiz-theory/{fetch-sources,topics,check-draft}.ts`, `content/quiz-theory/**`. Fasi 1–2 → `plans/quiz/004-teoria-lezioni.md`, `prisma/schema.prisma`, `prisma/migrations/20261217010000_reg978_quiz_theory/`, `scripts/quiz-arguments-import.ts` (`--dry-run`, `--raw-dir`), `lib/autoscuole/quiz-theory-blocks.ts`, `tests/unit/autoscuole/quiz-theory-blocks.test.ts`.
- **Da sapere**:
  - Nella UI «Argomento» = `QuizChapter` (25). `argumentId` = codice ministeriale a 5 cifre (722 codici, senza tabella e senza nome; 4 codici in più capitoli, es. `01051`). Oggi lo usano solo `quiz-schede-seed.ts` e `quiz-schede-generator.ts`.
  - Dati grezzi del banco in `~/Developer/reglo/reglo/data/quiz-raw/` (non versionati: `avalla/src/services/{questions,hints,chapters}.json`, `avalla/private/fetch-*.js` = scraping da quizpatenteapp.com; `ed0ardo/quizPatenteB2023.json` = argomenti con nomi, licenza MIT, abbinabili per testo normalizzato della domanda: 694/722 codici). Il worktree non ha `data/`: leggerli dalla copia principale.
  - Reglo Aula: blocchi slide in `lib/aula/slides.ts` (heading/text/image/bullets/quizRef).
  - Sala quiz: `components/sala-quiz/Home.tsx` (sezione «Argomenti»), API `app/api/sala-quiz/[...path]`, servizio `lib/autoscuole/quiz-service.ts`; l'attore ha sempre `companyId` (anche anonimo, dalla postazione).
  - `docs/features/quiz-theory.md` non spiega `argumentId` né l'origine del banco, e l'enum `mode` non ha SCHEDA/SCHEDA_ESAME: da aggiornare in fase 12.
  - Non toccare il worktree `reg-977` (altro terminale).
  - Worktree: `.env.dev`/`.env.staging` sono symlink relativi a `../../reglo/`, `node_modules` installato con pnpm. Il DB dev ha in più la migrazione altrui `20260721120000_rinnovo_patenti`: `migrate dev` vorrebbe resettare, quindi sempre a mano.
  - Import: `DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-arguments-import.ts --raw-dir ../../reglo/data/quiz-raw` (da rilanciare su staging/prod al rilascio, dopo la migrazione).
  - Pipeline: `npx tsx scripts/quiz-theory/fetch-sources.ts` (solo i mancanti; `--refresh`, `--only <slug>`, `--reclean`, `--db` con `DOTENV_CONFIG_PATH`); `DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/topics.ts check | questions --topic <slug> [--no-answers]`; `DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/gate.ts --topic <slug> | --chapter <n>` (`--no-verifier` solo controlli deterministici, `--dry-run` niente DB, `--force`, `--model`, `--render`). Le fonti vanno caricate nel DB prima del gate (`fetch-sources.ts --db`).
  - Il gate gira in locale con Claude Code headless (`claude -p`, abbonamento, `claude auth status` = `claude.ai`) e con le GIF del banco (`QUIZ_IMAGES_DIR`, default `~/Developer/reglo/reglo/data/quiz-raw/avalla/public/images`). Per staging/prod al rilascio: o si rifà il giro lì, o si copiano le versioni pubblicate (da decidere in fase 12).
  - Il verificatore è un po' instabile sui giudizi al limite (una regola sostenuta in un giro, bocciata nel successivo): per questo il sostegno si chiede due volte. Le domande finora sono sempre state stabili.
  - Figure del banco in locale: `~/Developer/reglo/reglo/data/quiz-raw/avalla/public/images/NNN.gif` (servono al verificatore multimodale).
