# REG-978 — Reglo Aula v2, ripensata da zero

Branch `feat/reg-978-teoria-lezioni`, worktree `reglo-worktrees/reg-978`. Segue `plans/quiz/004-teoria-lezioni.md` (fasi 1–10 su staging, `d7f21f4a`).
Il brief chiedeva `005-aula-v2.md`, ma il numero 005 è già di REG-979 (`005-listato-2026.md`): questo piano è il 006.

## Obiettivo

Aula deve essere **un solo posto** dove l'autoscuola trova le lezioni di teoria (quelle di Reglo e le sue), le **presenta in classe**, le **corregge** e fa il **quiz con la classe**. Deve stare nella stessa famiglia visiva della sala quiz (stile Airbnb) e si deve capire al primo colpo. La pagina Impostazioni › «Lezioni di teoria» sparisce: le modifiche si fanno da Aula.

## 1. Inventario: cosa c'è oggi (niente deve sparire)

**Aula** (`/aula`, modulo `aulaEnabled` acceso dal backoffice, titolare e istruttore):
| Funzione | Dove oggi |
|---|---|
| Lista piatta «Le tue lezioni» con «Modifica» ed «Elimina» (conferma) | `AulaLessonsPage` |
| «Lezioni standard (Reglo)» + «Personalizza» (copia del modello) | `AulaLessonsPage`, `forkAulaLessonTemplate`. **Vuota ovunque**: 0 modelli su dev e prod |
| «Nuova lezione» vuota | `createAulaLesson` |
| «Dalla teoria»: argomento → temi spuntati → «Crea presentazione» = **copia** in slide | `AulaTheoryDialog`, `theoryToSlides` |
| Editor a slide: rail (aggiungi, riordina, elimina), blocchi titolo/testo con fonte/elenco/immagine (upload compresso)/domanda quiz (scelta per argomento), Salva, guardia modifiche non salvate | `AulaLessonEditor` (942 righe) |
| Presentazione full-screen scura: tastiera e clicker, schermo intero, immagini affiancate, domanda con «Vedi soluzione» | `AulaSlideShow` |
| Quiz con la classe: «Quiz live» (una alla volta, rivelazione con giusti/sbagliati/non risposto) e «Quiz completo» (tutte insieme, classifica, correzione domanda per domanda), QR, domande dai blocchi quiz o a caso dall'argomento | `AulaLiveConsole`, `lib/aula/live-*`, Redis |
| Pagina dell'allievo da telefono (nome, Vero/Falso, esito), pubblica | `/aula-live/[code]`, `AulaStudentPlayer` |
| Mancano oggi: rinominare una lezione, cambiare argomento | — |

**Impostazioni › Lezioni di teoria** (solo titolare, modulo Teoria): elenco per argomento con lo stato dei temi; editor a blocchi con anteprima accanto (`LessonBody`); «Salva» spento finché non cambi; «Ripristina originale» con conferma; originale cambiato → «Confronta» a due colonne (differenze non evidenziate), «Tieni la mia», «Usa il nuovo originale». Server: `quiz-theory-settings.actions.ts`, `quiz-theory-edit.ts`, `quiz-theory-company.ts`.

**Uso reale**: in produzione Aula è accesa su 2 autoscuole, con **0 lezioni** e 0 modelli. Niente dati da migrare: si può rifare senza vincoli di compatibilità.

## 2. Analisi prodotto

**A cosa serve.** Due momenti:
1. **Preparare** (titolare o istruttore di teoria, alla scrivania, web): «cosa spiego oggi, com'è scritto, voglio cambiare due parole».
2. **Fare lezione** (istruttore in aula, PC collegato a TV o proiettore, a volte un clicker): «apro, presento, faccio il quiz con la classe». Deve bastare un tocco da quando apre Aula.

Al primo colpo si deve capire: qui ci sono **le lezioni per argomento, pronte**; le **presento**; le **posso cambiare** e le cambio per tutti i miei allievi.

**Un solo catalogo.** La lezione di Reglo è la lezione standard: i «modelli» di Aula (vuoti) e la copia in slide di «Dalla teoria» si sostituiscono con questo:
- **Argomento → temi**, nella versione che vede l'autoscuola (la sua copia o l'originale Reglo).
- Sul tema: **«Presenta»** e **«Modifica»** lì, dove lo leggi. La modifica crea la copia dell'autoscuola (come oggi), «Ripristina originale» la cancella, l'avviso «Reglo ha aggiornato questa lezione» porta al confronto.
- **La presentazione si genera dal vivo** dalla lezione (stessa conversione di `theoryToSlides`, senza salvare slide): quello che correggi lo vedi subito in classe, in sala quiz e nell'app. Niente più due copie che divergono.
- **Le tue presentazioni** restano per ciò che non è una lezione di Reglo (slide libere, foto proprie, domande scelte a mano): «Nuova presentazione» vuota, oppure «Duplica come presentazione tua» da un argomento o un tema (è l'attuale «Dalla teoria», spostato dove serve).

**Fisso o configurabile.** Fissi: struttura argomento/tema, legame tema ↔ domande, fonti. Configurabili per autoscuola: i testi della lezione (copia), le presentazioni proprie. Nessuna impostazione nuova.

**Account e permessi.** Aula: titolare e istruttore (come oggi). Presentare, quiz in classe e presentazioni proprie: entrambi. Modificare la lezione che leggono gli allievi: da decidere (punto aperto 1). Sotto la lezione modificata: «Modificata da Nome · data» (il campo `updatedById` c'è già). Segreteria: nessun accesso, come oggi.

**Piattaforma.** Web. Preparazione curata anche a 390 px (correggere un refuso dal telefono). Presentazione pensata per 16:9 da 3 metri; a 390 px funziona ma non è il caso d'uso. Allievo in quiz: telefono. App mobile: nessuna Aula (fuori piano).

**Moduli.** Aula si vede con `aulaEnabled`. Le lezioni di Reglo in Aula ci sono anche se il modulo Teoria (sala quiz) è spento, come già oggi. Argomenti senza lezioni pubblicate (22 su 25 adesso): si vedono comunque, con «La lezione di Reglo arriva presto», e restano disponibili «Quiz in classe» e le presentazioni proprie.

**Cosa si riusa.** Dalla sala quiz: token (`sala.module.css`: colori, ombre, curva, radius), `LessonBody`, `TopicGrid` / miniature dei segnali, `Segmented`, `Sheet`, `Row`/`RowCard`, `Bone` per gli skeleton, `ChapterIcon`. Da Aula: `theoryToSlides`, tutto il quiz live (Redis, API, stati), il pacchetto `.rppt`, upload immagini. Dalla pane: validazione e salvataggio della copia (`quiz-theory-edit.ts`), confronto. I token comuni si spostano in un modulo condiviso sala quiz/Aula invece di duplicarli.

**Impostazioni › Lezioni di teoria**: si toglie tutta. L'interruttore di Aula è già nel backoffice, quello della Teoria pure: in Impostazioni non resta niente.

## 3. Schermate e pattern

| Schermata | Pattern | Contenuto e perché |
|---|---|---|
| **Aula** (`/aula`) | Pagina | Protagonista: card «Riprendi» con l'ultima lezione presentata su questo PC (argomento, tema, slide) e CTA nera «Presenta»; chi entra in classe riparte con un tocco. Sotto, in righe: i 25 **Argomenti** (icona, nome, «13 temi», «2 modificati» in tipografia) e **Le tue presentazioni**. Prima volta, senza «Riprendi»: la card propone il primo argomento con lezione. |
| **Argomento** (`/aula/argomenti/2`) | Pagina (push) | Titolo, CTA nera «Presenta l'argomento», secondaria «Quiz in classe». Temi in righe con la miniatura del segnale; «Modificato» in grigio, «Reglo l'ha aggiornato» in nero (è da fare). Menu «…»: «Duplica come presentazione tua». |
| **Tema** (`/aula/argomenti/2/temi/slug`) | Pagina (push) | Protagonista: la lezione come la leggono gli allievi (`LessonBody`). In alto «Presenta» (nera) e «Modifica» (secondaria). Sotto, righe: «Quiz in classe su questo tema», «Fonti», tema precedente/successivo. Copia dell'autoscuola: «Modificata da Nome · data» e «Ripristina originale» nel menu «…». Originale cambiato: una card «Reglo ha aggiornato questa lezione» con «Confronta». |
| **Modifica** | Sulla stessa pagina | Il testo diventa modificabile **dove sta** (stesso aspetto della lettura, niente editor + anteprima affiancati): si capisce cosa si sta cambiando. Barra fissa «Annulla» / «Salva» (spento finché non cambi, tre puntini). Riga fissa: «Lo leggeranno così tutti i tuoi allievi». Stessi limiti di oggi (niente immagini, fonti o domande nuove). |
| **Confronta** | Foglio largo | Due colonne «La tua versione» / «Nuovo originale», **differenze evidenziate** (oggi mancano); «Usa il nuovo originale» (nera), «Tieni la mia». A 390 px: le due versioni con il segmentato trascinabile. |
| **Ripristina / Esci senza salvare** | Dialog nostro | Conferma con le parole di oggi, mai `confirm()` del browser. |
| **Presentazione** | Overlay a schermo intero | Generata dal vivo da argomento o tema. Testo grande, una cosa per slide, segnali grandi. Comandi piatti che compaiono muovendo il mouse e spariscono dopo 2 s; linea di avanzamento sottile; tastiera e clicker come oggi; indice dei temi per saltare. A fine tema una slide «Quiz in classe su questo tema» che apre il quiz senza uscire. Chiara o scura: si decide sulle anteprime (punto aperto 3). |
| **Quiz in classe** | Foglio, poi console a schermo intero | Foglio: «Una alla volta / Tutte insieme» (segmentato), quante domande, da dove (tema, argomento, o i blocchi quiz della presentazione). Console e pagina dell'allievo: stesse funzioni di oggi, ridisegnate nella famiglia. |
| **Le tue presentazioni** | Righe nella home; editor a pagina | Editor a slide di oggi ridisegnato: rail a sinistra, slide al centro come appare proiettata, blocchi in fila; aggiungo rinomina e scelta dell'argomento (mancavano). Elimina con dialog nostro. |

Regole UI del brief per tutto ciò che si apre da Aula, ricorsivamente (skeleton con la stessa impalcatura, animazioni 200–300 ms mai spente, niente controlli nativi del browser, 390 px).

## Fasi

| # | Fase | Cosa |
|---|---|---|
| 1 | Inventario, analisi, piano (questo documento) | — |
| 2 | Anteprime sulle pagine vere | Prototipo nelle rotte nuove su dev (dati veri: argomenti 2, 11, 14), catture Playwright in `/tmp/hiro-anteprime/reg-978/aula-v2/`: home, argomento, tema, modifica, confronta, presentazione (chiara), quiz in classe (proiettore e telefono), le tue presentazioni ed editor, tutto anche a 390 px. Più le schermate di oggi con la X su ciò che si toglie o si sposta e dove finisce. Stop per l'ok di Tiziano. |
| 3 | Catalogo, tema e modifica | Rotte e servizio (riuso del servizio teoria), modifica sulla pagina, confronto con differenze, ripristino, «Modificata da», permessi decisi. Test della modifica. |
| 4 | Presentazione animata, animazioni didattiche e quiz in classe | Presentazione generata dalla lezione con gli ingressi nello stile del deck (aggiunta 5); animazioni degli incroci legate alle figure del quiz per tutto l'argomento 14, più quelle scelte per gli argomenti 11 e 2 (aggiunta 6), ognuna verificata sul testo della lezione; «Riprendi»; quiz dal tema o dall'argomento; console e pagina dell'allievo ridisegnate. |
| 5 | Le tue presentazioni | Editor ridisegnato, rinomina, argomento, «Duplica come presentazione tua». |
| 6 | Pulizia e rilascio su staging | Via la pane Impostazioni › Lezioni di teoria, il dialog «Dalla teoria» e (se deciso) i modelli Reglo; doc (`reglo-aula.md`, `quiz-theory-lessons.md`, INDEX, impact-map, design-system se nasce il modulo token condiviso); QA Playwright; staging solo dopo l'ok. |

## Decisioni di Tiziano (17/12/2026)

1. **Semplice: si usa dal computer con l'account titolare.** Modificare le lezioni di Reglo e presentarle è pensato per il titolare. Niente «Modificata da Nome · data», niente distinzioni di ruolo nell'interfaccia, niente bottoni spenti. L'istruttore resta com'è oggi lato permessi (entra in Aula); la modifica della lezione resta solo del titolare lato server, come oggi nelle impostazioni, e all'istruttore «Modifica» non compare. Regola generale: via ogni complessità che non serve.
2. **Presentazione generata dal vivo dalla lezione.** La copia in slide resta solo come «Duplica come presentazione tua».
3. **Presentazione chiara**, come la sala quiz. Niente versione scura, neanche nelle anteprime.
4. **Via i modelli** «Lezioni standard (Reglo)» e «Personalizza» (la colonna `isTemplate` resta, innocua).

Effetti sul resto del piano: le righe «Modificata da» e la scelta chiara/scura sopra non valgono più; la fase 3 non ha permessi nuovi da gestire; la fase 6 toglie i modelli.

## Aggiunte di Tiziano alle anteprime (17/12/2026, mattina)

Anteprime **approvate** nell'impianto: catalogo, argomento, tema, modifica sul testo, confronta, quiz in classe, telefono e le tue presentazioni. Aggiunte richieste (feedback in `/tmp/hiro-anteprime/reg-978/aula-v2/feedback-tiziano.md`):

5. **Presentazione animata nello stile del deck investitori** (`~/Developer/reglo-deck-raccolta-2026`, `build/presenta/presenta.js`). Dal deck si prende il linguaggio. Ogni slide entra a elementi sfalsati: titolo, poi i testi uno alla volta, poi le figure; ogni elemento sale di poco e compare in dissolvenza. Tra una slide e l'altra la nuova sostituisce la vecchia in dissolvenza; i numeri contano; la linea di avanzamento è sottile. Le durate però sono quelle di Aula: 200–400 ms, curva morbida, niente rimbalzi, mai spente da `prefers-reduced-motion`. Colori: base chiara, icone 3D colorate e segnali veri; il colore di brand (lime, dai token della sala quiz) solo dove serve, cioè sul veicolo che si muove e su ciò che è appena successo. Niente blu.
6. **Animazioni didattiche dentro le slide**, in SVG/CSS/JS e nello stesso stile pulito. Per gli incroci: le macchinine si muovono nell'ordine giusto, chi aspetta resta fermo, e accanto si legge il perché. Ogni animazione si lega a una **figura del quiz** (l'immagine della lezione, es. `quiz/images/643.gif`). Se la lezione contiene quella figura, la presentazione mostra l'animazione. Copione e ordine si ricavano dal testo della lezione e si verificano su quello (CdS art. 145, art. 154). Temi candidati, in ordine di resa:
   - **Esempi di precedenza (arg. 14)**: tutti i 7 temi. Prima le figure a tre e quattro strade (643, 644, 618, 637), poi il caso «nessuno ha la destra libera» (617, 638: chi svolta a sinistra entra, si ferma al centro e finisce per ultimo), i segnali Dare precedenza e STOP (647, 655), il tram (648) e lo spartitraffico.
   - **Limiti di velocità (arg. 11)**: «Avere la precedenza non vuol dire correre» (un'auto arriva troppo forte all'incrocio) e «Rallentare e fermarsi» (lo spazio di frenata che cresce con la velocità).
   - **Segnali di pericolo (arg. 2)**: solo dove il movimento spiega qualcosa: il passaggio a livello (le barriere che si abbassano), le strettoie (chi passa per primo) e la rotatoria. Per gli altri cartelli basta il segnale vero.
7. **Ritocchi del tema**: «Modifica la lezione» e «Fonti della lezione» scendono a livello 3, come collegamenti discreti sotto la card «In classe»; la freccia indietro è nuda, senza il tondo grigio (solo in Aula).

Effetti sul piano: la fase 4 diventa «Presentazione animata, animazioni didattiche e quiz in classe». La fase 3 parte solo dopo l'ok all'anteprima animata.

Anteprima animata **approvata** da Tiziano il 17/12/2026, con le macchinine rallentate a 2,5–3,5 s.

## Migliorie future (non in questo piano)

- **Animazioni in 3D come nel deck investitori** (Tiziano, 17/12/2026). Nel deck (`~/Developer/reglo-deck-raccolta-2026`, `build/presenta/presenta.js`, funzioni `rinnova()` e `venn()`) le scene sono isometriche: volumi con ombre, oggetti che arrivano, si posano e si muovono nello spazio. Si potrebbero rifare così gli incroci di Aula (strade e macchinine in prospettiva isometrica, ombre a terra). Prima si fanno le scene piatte delle fasi 4, poi si valuta la versione 3D, come lavoro a parte.

## Fase 3 nel dettaglio (catalogo, tema e modifica)

1. Percorso di base configurabile nei componenti `components/aula-v2/*`: `/it/aula` sulle rotte vere, `/it/aula/anteprima` sulle anteprime.
2. Servizio dal vivo (`lib/aula/catalog.ts`). Contiene il catalogo per la home, l'argomento con lo stato vero dei temi («tua versione», «Reglo l'ha aggiornata») e il tema con l'originale per il confronto. La presentazione dal vivo si sposta da `v2-preview.ts` in `lib/aula/live-presentation.ts`.
3. Azioni (`lib/actions/aula-theory.actions.ts`): salva la tua versione, ripristina l'originale, tieni la mia. Le possono usare solo il titolare con Aula accesa, e non serve il modulo Teoria. Riusano `quiz-theory-company.ts`.
4. La pagina del tema prende i dati veri e le azioni vere. Le anteprime restano in piedi con un involucro che simula, fino alla fase 6.
5. Rotte vere: `/aula` (la home nuova), `/aula/argomenti/[n]`, `/aula/argomenti/[n]/temi/[slug]` e `/aula/presenta/[n]` (la presentazione è già dal vivo). La lista di oggi delle presentazioni si sposta su `/aula/presentazioni` fino alla fase 5. L'istruttore vede tutto tranne «Modifica».
6. Test delle azioni: permessi, salvataggio, ripristino e «tieni la mia».

In fase 3 «Quiz in classe» e «Riprendi» restano quelli dell'anteprima e si collegano in fase 4.

## Stato

- **Fatto**: fase 1 (17/12/2026); piano approvato con le 4 decisioni sopra; fase 2: prototipo nelle rotte `/it/aula/anteprima/...` (dati veri del DB dev, solo lettura: nessuna scrittura, `aulaEnabled` mai toccato) e catture in `/tmp/hiro-anteprime/reg-978/aula-v2/` (desktop 1440, 390 px, telefono dell'allievo) più le schermate di oggi annotate in `aula-v2/oggi/`.
- **Anteprime approvate** (17/12, mattina) con le aggiunte 5–7. Fatti i ritocchi del tema (aggiunta 7) e l'anteprima animata in `/tmp/hiro-anteprime/reg-978/aula-v2/animata/`: un video mp4 di 34 s e i fotogrammi. Le slide entrano come nel deck. Le scene degli incroci sono tre, legate alle figure 637 (A e C affiancati passano insieme), 643 (H, D, B, L) e 617 (nessuno ha la destra libera). Il video è stato rifatto (47 s) dopo le correzioni di Hiro:
  - le macchinine hanno i colori della figura del quiz;
  - il veicolo in movimento ha un alone morbido nella sua tinta, al posto del lime con il bordo nero;
  - non ci sono più occhielli sopra i titoli: il richiamo al tema e «Fine del tema» stanno sotto il titolo, e «Vero o falso?» è tolto;
  - «Riguarda» ha più spazio sopra;
  - un paragrafo lungo, da solo, si spezza in frasi che entrano una alla volta.

  Il 17/12 Tiziano ha approvato il video con le macchinine rallentate.
- **Fase 3 fatta** (17/12/2026). Aula v2 è sulle rotte vere:
  - `/aula` è la home nuova; `/aula/argomenti/[n]`, `/aula/argomenti/[n]/temi/[slug]` e `/aula/presenta/[n]` (dal vivo, con le scene);
  - la lista di oggi delle presentazioni è su `/aula/presentazioni`;
  - la modifica è sul tema e scrive davvero: «Salva», «Ripristina l'originale», «Confronta» con «Tieni la mia» e «Usa il nuovo originale»;
  - solo il titolare (anche titolare-istruttore) modifica, controllato sul server (`requireAulaOwner`). All'istruttore non si propone niente che il server rifiuterebbe: niente «Modifica», «Reglo ha aggiornato», «Ripristina»;
  - le anteprime `/aula/anteprima/**` restano in piedi, con l'involucro che simula (`PreviewTopic`).

  Verifiche:
  - typecheck, lint e 2033 test unitari verdi, compresi 8 nuovi sulle azioni (`tests/unit/aula/aula-theory-actions.test.ts`);
  - giro nel browser sul dev: il titolare salva, ricarica, vede «La tua versione» nell'argomento e ripristina, e il dato torna all'originale; l'istruttore entra ma non vede «Modifica»;
  - catture in `/tmp/hiro-anteprime/reg-978/aula-v2/fase3/`.
- **Come funzionano le scene** (`lib/aula/scenes.ts`, `components/aula-v2/Scene.tsx`): copione e tracciati sono scritti a mano per ogni figura. All'inizio tutti i veicoli sono fermi e c'è la domanda («Chi passa per primo?»); ogni pressione del clicker o della freccia fa muovere il veicolo di turno, in lime, e mostra la riga che spiega il perché, presa dalla lezione. Finiti i passi, la pressione successiva va alla slide dopo; «Riguarda» ricomincia. La figura vera del quiz sta nell'angolo vuoto dell'incrocio. Il viaggio di un veicolo dura 2,5–3,5 s, con partenza e arrivo morbidi: lo ha chiesto Tiziano il 17/12 («le macchine corrono troppo»), perché l'insegnante deve poter commentare mentre la macchina attraversa. I veicoli passano in fila: ognuno parte solo dopo l'arrivo del precedente e 0,9 s di pausa, anche se si preme più volte. La sua riga di testo entra quando parte. Le transizioni d'interfaccia restano a 300–380 ms.
- **Prossimo passo**: fase 4 (dopo il via). Presentazione dal vivo con le scene anche sugli altri temi candidati (aggiunta 6), «Riprendi» in localStorage sulla home, «Quiz in classe» collegato al live vero (console sul proiettore e telefono dell'allievo). Le rotte `/aula/anteprima` e `lib/aula/v2-preview.ts` si tolgono in fase 6.
- **Decisioni**: piano numerato 006 perché 005 è di REG-979. Nessuna migrazione prevista (copie e autore esistono già; «Riprendi» resta sul PC, in localStorage). Nelle anteprime sono simulati: la «tua versione» e l'aggiornamento di Reglo (due ritocchi al testo), i nomi degli allievi e i numeri del quiz in classe, «Riprendi». Il cestino per togliere un testo resta (c'era nelle Impostazioni). Fix nella sala quiz: i fogli a 390 px uscivano dallo schermo e le opzioni del selettore andavano a capo.
- **File toccati in fase 3**:
  - nuovi `lib/aula/access.ts`, `lib/aula/catalog.ts`, `lib/aula/live-presentation.ts` (spostato da `v2-preview.ts`) e `lib/actions/aula-theory.actions.ts`;
  - nuovi `components/aula-v2/base.tsx`, `LiveTopic.tsx` e `PreviewTopic.tsx`; cambiati `Topic.tsx` (stato e azioni dall'esterno, errori, tre dentro i bottoni) e `Shell.tsx` (`AulaClosed`); i collegamenti di tutti i componenti partono da `useAulaBase()`;
  - `app/[locale]/aula/layout.tsx`, `_context.ts`, `page.tsx`, `argomenti/**`, `presenta/[n]`, `presentazioni/page.tsx` (la lista vecchia) e `anteprima/layout.tsx`;
  - `lib/actions/aula.actions.ts` usa la guardia condivisa;
  - doc `docs/features/reglo-aula.md` e `docs/impact-map.md`.
- **Dati dev**: per provare, `aulaEnabled` è stato acceso su «Autoscuola Reglo» (DB dev, company `0e94696b-…`, prima era spento). L'istruttore si prova con l'header `x-reglo-company-id`, senza toccare la sua autoscuola attiva. La modifica di prova è stata ripristinata.
- **File toccati prima**: `plans/quiz/006-aula-v2.md`; `lib/aula/scenes.ts`, `components/aula-v2/Scene.tsx` (scene degli incroci); nuovi `components/aula-v2/*` (Shell, Home, Chapter, Topic, Present, SlideView, QuizSheet, Live, Decks, `aula.module.css`), `lib/aula/v2-preview.ts`, `app/[locale]/aula/anteprima/**`; `components/sala-quiz/sala.module.css` (due fix a 390 px).
- **Da sapere**: il worktree non ha `.env.prod`; le query di sola lettura su prod si lanciano dalla copia principale `reglo/` (`pnpm -s db:prod:query`). Aula non controlla il modulo Teoria (`requireAulaTeacher` in `lib/aula/access.ts` guarda solo `aulaEnabled` + ruolo); la pane delle impostazioni invece richiede titolare + `isTheoryEnabled`. Catture: script Playwright con `channel: "chrome"` e login via `/api/auth/callback/credentials` (titolare@reglo.it, password in `tests/e2e/auth.setup.ts`, `E2E_PASSWORD`); dev server `NEXTAUTH_URL=http://127.0.0.1:3637 DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx next dev --turbopack -p 3637`. Le slide di un argomento intero sono tante (argomento 2: 216) e alcune hanno una sola frase: da valutare in fase 4 se compattare la conversione.
