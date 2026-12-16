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

### Come si generano le lezioni (proposta)

Una tantum, con uno script locale (niente AI a runtime, niente costi per l'autoscuola):

1. **Struttura**: per ogni capitolo, raggruppiamo i codici ministeriali in **temi** (uno o più codici affini per tema). Proposta automatica dai nomi provvisori e dai testi delle domande, poi corretta a mano. Ogni codice finisce in **esattamente un tema**.
2. **Fonti per tema**: si associano gli articoli pertinenti (CdS, Regolamento con la figura, Allegato II) e se ne salva il testo vigente con data e indirizzo (Normattiva).
3. **Bozza**: Claude scrive il tema **solo** a partire da quei testi di legge e dalle domande del tema (mai dalle spiegazioni di terzi), nel formato a blocchi brevi, con ogni regola legata alla sua fonte.
4. **Controllo automatico**: un secondo passaggio risponde a **tutte** le domande del tema leggendo solo la lezione. Se sbaglia o «non si sa», la bozza torna indietro. Si salva il rapporto («142/142 domande coperte»).
5. **Revisione umana**: un istruttore esperto legge, corregge e **pubblica**. Senza revisione niente è visibile.
6. **Versioni**: ogni modifica è una versione nuova; resta chi l'ha generata, chi l'ha rivista e quando. Se cambia un articolo di legge o il listato, si sa quali temi rivedere.

---

## 3. Ragionamento di prodotto

**Parole.** Nella UI il capitolo si chiama già **«argomento»** (25). I 722 codici ministeriali sono troppo piccoli per essere lezioni a sé (mediana 10 domande, spesso un solo segnale). Proposta:
- **Argomento** (25) = una **lezione**: introduzione breve + elenco dei suoi temi.
- **Tema** (stima 300–450 in tutto, da 5 a 40 per argomento) = una pagina breve: cosa è, cosa dice la regola, punti chiave, «attenzione nei quiz», immagine del segnale, fonte. Ogni tema ha **«Fai i quiz di questo tema»** (le domande dei suoi codici).
- Il codice ministeriale resta sotto, invisibile all'allievo: lega temi e domande.

**Fisso o configurabile?** **Fisso e uguale per tutte le autoscuole**, curato da Reglo (come il banco quiz). Motivo: deve essere corretto e verificato, e un testo modificato da ogni autoscuola non lo è più. Chi vuole presentare a modo suo lo fa in **Reglo Aula**, che già permette di copiare e personalizzare le slide.

**Dove sta nella sala quiz.** Argomento → pagina dell'argomento con due parti: **«Studia»** (lezione: temi in ordine) e **«Esercitati»** (le schede di oggi). Tema aperto → lettura → «Fai i quiz di questo tema» (correzione subito, come le schede). Dalla correzione di una domanda sbagliata: «Ripassa il tema» porta alla teoria giusta. Tutto senza scroll di pagina (regola «una sola altezza» della sala: scorre solo la zona del testo).

**Chi la vede.**
- **Allievo in sala quiz, anche anonimo**: legge tutto senza profilo (studiare non consuma posti). Con il profilo collegato, i quiz del tema finiscono nel suo storico.
- **Allievo nell'app**: dopo il redesign v2, con le stesse API (`/api/autoscuole/quiz/teoria/...`). Fuori da questo piano, solo predisposto.
- **Istruttore e titolare nella web app**: oggi la web app è solo per lo staff. Proposta: la teoria si consulta da Reglo Aula («Crea presentazione da questo argomento»); niente sezione di lettura a parte nella v1. Da decidere.
- **Team Reglo (backoffice)**: generazione, revisione, pubblicazione.

**Gate.** Come la sala quiz: modulo Teoria acceso (`isTheoryEnabled`). Nessun flag nuovo.

**Progressi di lettura.** «Letto» per tema solo per l'allievo con il profilo (proposta v2, tabella piccola). Nella v1 niente.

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
  checkReport Json      -- { covered: 142, total: 142, misses: [...] }
  generatedBy String?   -- modello + versione del prompt
  status      DRAFT | IN_REVIEW | PUBLISHED | RETIRED
  reviewedById, reviewedAt, publishedAt, createdAt

QuizTheorySource        -- catalogo delle fonti
  id, kind (CDS | REGOLAMENTO | DLGS_59_2011 | MIT_CIRCOLARE | FIGURA)
  title, ref ("D.Lgs. 285/1992 art. 141"), url, textSnapshot Text, textHash, vigenteAl Date, fetchedAt
```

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
| 2 | Modello dati + migrazione additiva + import dei 722 codici in `QuizArgument` con nomi provvisori | 2 |
| 3 | Pipeline di generazione: fonti salvate, proposta dei temi, bozza, controllo con le domande (script locale, nessuna UI) | 3 |
| 4 | Revisione in backoffice: elenco temi per stato, lettura con fonti e rapporto di controllo, modifica, «Pubblica» | 3 |
| 5 | Contenuti, lotto 1: 2–3 argomenti pilota (es. 2 Segnali di pericolo, 11 Limiti di velocità, 14 Precedenza) fino alla pubblicazione | 2 |
| 6 | Servizio teoria + API (sala quiz e mobile) + modalità quiz `TOPIC` | 2 |
| 7 | Sala quiz: anteprime (argomento con «Studia / Esercitati», tema, quiz del tema, «Ripassa il tema» dalla correzione), poi codice | 3 + 3 |
| 8 | Contenuti, lotti 2–5: gli altri argomenti, 5–6 per lotto, generazione + revisione | lavoro di contenuto, fuori punteggio |
| 9 | Reglo Aula: «Crea presentazione da questo argomento» | 2 |
| 10 | Doc (`docs/features/quiz-theory-lessons.md`, `sala-quiz.md`, INDEX, impact-map), e2e, rilascio | 1 |

Totale sviluppo **21 punti** (nessun sotto-task sopra 3). Mobile: piano a parte dopo il redesign v2, sulle API della fase 6.

## Decisioni da prendere (Tiziano)

1. **Struttura**: argomento = lezione divisa in **temi** legati ai codici ministeriali (proposta), oppure una lezione per ognuno dei 722 codici?
2. **Fisso per tutti** (proposta) o modificabile dall'autoscuola?
3. **Chi rivede i contenuti** prima della pubblicazione (un istruttore di fiducia? tu?). Senza un revisore umano non si pubblica.
4. **Spiegazioni attuali (`QuizHint`)**: sono testi di quizpatenteapp.com. Escluse dalle lezioni (proposta). Vuoi un task a parte per sostituirle nel tempo con il «perché» preso dai temi?
5. **Immagini dei segnali**: le 413 GIF del banco + figure del Regolamento. Va bene chiedere un parere legale veloce prima del rilascio?
6. **Staff nella web app**: basta Aula (proposta) o serve anche una pagina «Teoria» nella web app?
7. **Progressi di lettura** per l'allievo con il profilo: v1 o dopo (proposta: dopo)?
8. **Argomenti pilota** del lotto 1: vanno bene 2, 11, 14?

## Stato

- **Fatto**: fase 1 (ricognizione, fonti, prodotto, modello dati, stima).
- **In corso**: niente.
- **Prossimo passo**: Tiziano risponde alle decisioni 1–8; poi fase 2 (schema Prisma + migrazione additiva sul DB dev, applicata a mano, mai `migrate reset`).
- **Decisioni**:
  - Le spiegazioni di terzi (`QuizHint`) non si usano come fonte (diritti).
  - Temi legati ai codici ministeriali, non al testo delle domande: reggono un cambio di listato.
  - Blocchi compatibili con le slide di Aula: un contenuto, tre usi (sala, app, Aula).
  - Nessuna AI a runtime: generazione una tantum con revisione umana e controllo sulle domande.
- **File toccati**: `plans/quiz/004-teoria-lezioni.md`.
