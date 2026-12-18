# Aula — lezioni pensate per l'aula (contenuti)

Collegati: `plans/quiz/004-teoria-lezioni.md` (REG-978, lezioni di teoria e gate), `plans/quiz/006-aula-v2.md` (Aula v2, presentazione dal vivo), `docs/features/reglo-aula.md`, `docs/features/quiz-theory.md`.
Branch `plan/aula-lezioni-in-aula`, worktree `reglo-worktrees/aula-lezioni`. **Solo piano: niente codice né contenuti finché Tiziano non approva.** Il builder delle presentazioni (`lib/aula/live-presentation.ts`, `theory-slides.ts`) per ora non si tocca.

## Obiettivo
Design, struttura, animazioni e fluidità di Aula piacciono. Il problema è il contenuto: le spiegazioni sembrano un collage di citazioni, ogni segnale ha troppa roba, «Presenta argomento» su Segnali di pericolo fa 217 slide, e solo 3 argomenti su 25 sono coperti.
Vogliamo lezioni per un istruttore che fa lezione in aula: discorsive, essenziali, con un numero di slide sensato e animazioni dove aiutano a capire. Poi tutti i 25 argomenti.

---

## (a) Diagnosi: perché escono così

1. **Il testo è scritto per passare il gate, non per insegnare.** Il gate di REG-978 pubblica un tema solo se un verificatore, leggendo solo la lezione, risponde giusto al 100% delle domande ministeriali del tema. Così ogni trappola del quiz finisce nel testo come frase a sé («non indica incroci, confluenze, strettoie, discese, dossi…»). Ogni regola deve poi avere una citazione letterale della legge, ritrovata nel testo salvato: il tono diventa quello di un estratto normativo.
2. **Un solo testo per due usi.** La stessa lezione serve all'allievo che studia da solo in sala quiz (deve essere completa) e al docente che proietta (deve essere essenziale). Aula proietta il testo di studio così com'è.
3. **Troppo spezzettato.** L'argomento 2 ha 13 temi. Ogni tema ha circa 34 blocchi e 10.000 caratteri: 13 regole, 8 testi, segnali, trappole e riepiloghi, cioè circa 130.000 caratteri per argomento.
4. **Il builder moltiplica.** Ogni titolo apre una slide, al massimo 3 testi o 480 caratteri per slide, 3 segnali, 2 «Attenzione nei quiz», e ogni regola porta la sua fonte. In più ogni tema ha la slide del titolo e quella di fine, l'argomento ha la copertina e ogni scena animata è una slide a parte: 13 temi × circa 16 slide = 217.
5. **La copertura.** Ci sono 27 temi pubblicati, solo negli argomenti 2, 11 e 14. Hanno i difetti dei punti 1–4, e 8 di loro contenevano domande ritirate dal listato del 21/09/2026 (REG-979). Gli altri 22 argomenti non hanno né temi né fonti.

## (b) Il nuovo formato: «lezione in aula»

**Contenuto separato dalla lezione di studio** (raccomandato). La lezione dell'allievo in sala quiz resta com'è, perché lì serve completezza. La lezione in aula è un testo nuovo, scritto per essere detto.

- **Unità** = una lezione per argomento, da 45–50 minuti: 35 di spiegazione e 10–15 di «Quiz in classe» (esiste già). Gli argomenti troppo grandi (13, 14, 25, forse 1 e 20) si dividono in due lezioni.
- **Tetto: 20 slide per lezione, obiettivo 12–16**, copertina e slide del quiz escluse. Il conto: in aula una slide regge 2–3 minuti di spiegazione, quindi 35 minuti fanno 12–16 slide. Oltre 20 il docente corre o salta. Presentando un solo tema, 3–6 slide.
- **Struttura fissa:**
  1. copertina con una frase che dice a cosa serve;
  2. «come li riconosci»: il concetto generale;
  3. un blocco per famiglia di casi, una slide per famiglia e non una per segnale;
  4. le animazioni dove il movimento spiega più del disegno;
  5. «Le 3 cose da ricordare»;
  6. «Quiz in classe».
- **Cosa va a schermo**:
  - un titolo di 2–6 parole;
  - al massimo 2 righe, circa 20 parole, oppure 3 punti da 3–6 parole ciascuno;
  - la figura è la protagonista (segnali grandi, fino a 4 in fila);
  - niente articoli di legge a schermo, nessuna slide «Attenzione nei quiz».
- **Cosa si dice a voce** (testo per il docente, non proiettato): 60–120 parole per slide, discorsive, con un esempio di strada vera. Lì stanno le eccezioni e le trappole dei quiz che contano davvero. Il docente la legge prima o la vede sul suo schermo; mostrarla durante la presentazione è lavoro del builder, da fare dopo.
- **Tono**: si parla all'allievo, con frasi brevi e verbi d'azione («Rallenta», «Guarda a destra»). Prima il perché, poi la regola.
- **Fonti**: restano, ma per slide e in fondo alla lezione («Fonti»), non sotto ogni frase.
- **Le trappole minori dei quiz** non vanno in slide: le copre il «Quiz in classe» con la correzione.

## (c) Esempio: Segnali di pericolo (argomento 2), 13 slide

| # | A schermo | A voce (riassunto) | Figura / animazione |
|---|---|---|---|
| 1 | **Segnali di pericolo.** «Ti avvisano prima: rallenta e guarda.» | Oggi vediamo i segnali che annunciano un pericolo più avanti. Non vietano e non obbligano niente: dicono «preparati». | Copertina con 4 triangoli |
| 2 | **Come li riconosci.** Triangolo con la punta in alto, bordo rosso. Giallo nei cantieri. | La forma basta a capire che è un pericolo, anche da lontano. Il disegno dentro dice quale. Lo sfondo giallo vuol dire lavori, quindi è temporaneo. | 3 triangoli, uno giallo |
| 3 | **Dove li trovi.** Di norma 150 m prima del pericolo. | 150 metri bastano per rallentare. Se il pericolo è più vicino o più lontano, il pannello sotto dice la distanza. Se il pericolo è lungo, il pannello con le frecce dice quanto dura il tratto. | Animazione: l'auto si avvicina e rallenta, poi «150 m» e «estesa 2,8 km» |
| 4 | **La strada cambia forma.** Dosso, cunetta, strada deformata. | Il dosso nasconde quello che c'è dietro; la cunetta e la strada deformata fanno sobbalzare l'auto. In tutti e tre i casi: velocità bassa, niente sorpassi. | 3 segnali; animazione del dosso: l'auto dietro non si vede |
| 5 | **Curve.** Destra, sinistra, doppia curva. | Il disegno dice da che parte gira la prima curva. Con il pannello «tornanti» sono tornanti; con l'estesa è una serie di curve. | 4 segnali; animazione della doppia curva |
| 6 | **La strada si stringe.** Strettoie e ponte mobile. | Il disegno dice da quale lato si stringe. Il ponte mobile può alzarsi: se vedi segnali o luci, fermati. | 4 segnali |
| 7 | **Fondo che scivola.** Sdrucciolevole, pietrisco, banchina cedevole. | Pioggia, ghiaccio, ghiaia: frena prima e piano. La banchina cedevole non regge il peso, quindi non accostare. | 3 segnali |
| 8 | **Passaggi a livello.** Con barriere e senza barriere. | Con le barriere ti fermi quando lampeggia il rosso o le barriere scendono. Senza barriere tocca a te guardare: il treno non si ferma. | Scena già fatta (figura 008: luce rossa, barriere, treno) |
| 9 | **Quanto manca ai binari.** Croce di Sant'Andrea e pannelli con 3, 2, 1 barre. | La croce sta proprio ai binari, quando non ci sono barriere; doppia se i binari sono più di uno. Le barre contano la distanza che resta: tre, due, una. | Animazione: le barre passano accanto all'auto, poi la croce |
| 10 | **Chi può attraversare.** Pedoni, ciclisti, bambini, animali, tram. | Qui il pericolo è qualcuno che entra in strada. Rallenta e preparati a fermarti; con i bambini vicino a una scuola ancora di più. | 5 segnali |
| 11 | **Gli altri.** Discesa e salita, doppio senso, rotatoria, semaforo, caduta massi, vento, aerei, incendio. | Non serve impararli a memoria uno per uno: il disegno dice il pericolo, la forma dice «rallenta». | Griglia di segnali; scena rotatoria già fatta (figura 029) |
| 12 | **Le 3 cose da ricordare.** Triangolo = pericolo. 150 m prima. Rallenta e guarda. | Riepilogo a voce, poi si passa al quiz. | — |
| 13 | **Quiz in classe** | La slide di oggi apre il quiz sull'argomento. | — |

Sono 11 slide di contenuto. Prima erano 217. Le frasi sono da riscrivere e verificare sulle fonti nella fase 1: questo è il formato, non il testo finale.

## (d) Rifare i 3 argomenti e coprire gli altri

- **Ordine**:
  1. i 3 esistenti: 2 Segnali di pericolo (pilota), poi 11 Velocità e 14 Precedenza agli incroci, che hanno già animazioni;
  2. l'argomento 1 Definizioni, che è la prima lezione di un corso;
  3. la segnaletica: 3 divieto, 4 obbligo, 5 precedenza, 6 segnaletica orizzontale, 7 semafori e agenti, 8 indicazione, 9 complementari e cantieri, 10 pannelli integrativi;
  4. la circolazione: 12 distanza di sicurezza, 13 norme di circolazione, 15 sorpasso, 16 fermata e sosta, 17 norme varie;
  5. conducente e veicolo: 18 luci, 19 cinture e casco, 20 patente e sanzioni, 21 incidenti, 22 alcol, droghe e primo soccorso, 23 assicurazione, 24 ambiente, 25 veicolo e guida.

  I numeri seguono il listato ministeriale. I nomi esatti si prendono da `QuizChapter` nella fase 0.
- **Tempi** (dettaglio in (e)):
  - pilota (argomento 2): 1–2 giorni compreso il tuo giro di correzioni;
  - argomenti 11 e 14: 2 giorni;
  - gli altri 22 argomenti: circa mezza giornata di pipeline ciascuno, in lotti da 4–5, cioè circa 11–12 giorni lavorativi;
  - le animazioni nuove si aggiungono a parte: 2–4 ore l'una, stima 2–3 per argomento dove servono;
  - in tutto **circa 4–5 settimane di calendario**, con i tuoi controlli a ogni lotto.

## (e) Come ci arriviamo

### La pipeline, passo per passo

1. **Argomento → famiglie di casi.** Per ogni argomento si raggruppano i codici ministeriali in 5–10 famiglie, che diventano le slide del blocco 3. Lo script c'è già (`scripts/quiz-theory/topics.ts`). Le domande si leggono dal banco senza le 145 ritirate.
2. **Fonti.** Si scaricano da Normattiva gli articoli che servono, con lo script di REG-978 (`fetch-sources.ts`): un articolo ogni 6 s, testo salvato con data e hash. Oggi ne abbiamo 47, quasi tutti sui segnali, sulla velocità e sulla precedenza: per gli altri argomenti ne servono circa 150–250 (CdS artt. 1–3, 115–126, 140–193, il Regolamento sulle figure…). Sono circa 25 minuti di download in tutto, a lotti.
3. **Chi scrive.** Scrivo io (Claude Code, in abbonamento), argomento per argomento, solo dalle fonti salvate e dalle domande. Mai dalle spiegazioni `QuizHint` di terzi né da manuali. Ogni slide ha il testo a schermo, la voce, la figura o la scena e le fonti della slide.
4. **Come si verifica.** Un gate «aula», gratis, con Claude Code headless (`claude -p`, abbonamento, ambiente senza chiavi), adattato da quello di REG-978:
   - **controlli deterministici**: tetto di slide, parole per slide e per voce; ogni affermazione normativa con fonte e citazione ritrovata nel testo salvato; nessuna somiglianza con le `QuizHint`;
   - **verificatore indipendente** (contesto nuovo, senza fonti né soluzioni), che legge schermo e voce e:
     - dice per ogni affermazione se la citazione la sostiene; un «no» boccia;
     - risponde alle domande dell'argomento: soglia proposta **90%**, non 100%. Le domande mancate finiscono in un elenco «da coprire col quiz in classe», non nel testo;
   - **la tua lettura**: il pilota e il primo lotto li leggi tu prima che vadano avanti. Dopo, il gate più un mio controllo a campione.
5. **Slide e animazioni.**
   - Il contenuto è già diviso in slide: sarà il builder, quando lo riapriremo, a mostrarle una per una, senza dividerle da sé.
   - Le animazioni sono scene SVG/JS come quelle di oggi (`lib/aula/scenes.ts`), legate alla figura o alla slide. Per ognuna: anteprima in `/tmp/hiro-anteprime/`, tuo via, poi registrazione dei fotogrammi col bundle di produzione.
   - Finché il builder non cambia, le lezioni nuove si vedono solo nelle anteprime HTML.
6. **Dove vivono e come arrivano a staging e prod** (raccomandato): **file versionati nel repo** (`content/aula-lezioni/chNN.json`), validati con Zod da un test.
   - Arrivano con il codice, col solito giro: branch, staging, prod.
   - Niente migrazioni e niente copie da DB a DB: dev, staging e prod hanno lo stesso contenuto per costruzione.
   - Il rapporto del gate si salva accanto al file (`content/aula-lezioni/reports/`).
   - Se un giorno serve la personalizzazione per autoscuola, si aggiunge una tabella con migrazione additiva, come per le lezioni di studio.

### Complicazioni tecniche vere, e come si risolvono

| Complicazione | Cosa vuol dire | Soluzione |
|---|---|---|
| **Limiti dell'abbonamento Claude Code** | Scrittura e verifica consumano la quota dell'abbonamento, che ha un tetto ogni 5 ore e uno settimanale. Il verificatore usa Opus con le figure ed è la parte che pesa. Se finisce la quota il lavoro si ferma fino al reset: non si passa mai alle API a pagamento. | Lotti da 4–5 argomenti, un verificatore alla volta. Il gate deterministico gira prima e gratis, così il verificatore parte solo su bozze già pulite. Per i giudizi instabili la domanda si fa due volte, come oggi. Se un lotto sfora, si riprende al reset: nei tempi sopra c'è margine. |
| **Tempi reali** | Le fonti costano poco (6 s ad articolo). Una bozza da 15 slide richiede 1–2 ore con le riletture. Il gate costa 20–40 minuti ad argomento, di più se boccia e si rifà. Le animazioni sono la parte lenta. | Mezza giornata ad argomento, più le animazioni. Le tue revisioni vanno a lotti, non argomento per argomento, per non bloccare la pipeline. |
| **Dipendenze dai dati esistenti** | Servono il banco domande (`QuizQuestion` senza le ritirate), il legame codice → argomento (`QuizArgument`, importato su dev, staging e prod) e le figure. Le GIF stanno in locale in `data/quiz-raw/avalla` (non versionate) e su R2. | Si lavora sul DB dev, che ha già tutto. Le lezioni puntano alle figure per chiave R2 (`quiz/images/NNN.gif`), uguale in tutti gli ambienti. Un test controlla che ogni figura e ogni codice citati esistano. Se il listato cambia ancora, lo stesso test dice quali lezioni ricontrollare. |
| **Migrazioni** | Con i file nel repo, nessuna. | Se scegli il DB invece dei file, o la personalizzazione per autoscuola: una tabella nuova, solo CREATE, migrate su staging e poi prod, più una copia dei contenuti con backup prima. È una mezza giornata in più. |
| **Rischi sui contenuti già pubblicati** | Le 27 lezioni di studio sono in prod: le leggono gli allievi in sala quiz, e le autoscuole possono averne copie proprie. Riscriverle farebbe comparire «l'originale è cambiato» a chi le ha personalizzate e toccherebbe gli allievi. | Non si toccano: la lezione in aula è un contenuto a parte. L'unico punto di contatto è il builder, cioè cosa proietta Aula, e quella scelta la facciamo dopo. Aula potrà presentare la lezione in aula dove c'è e quella di oggi dove manca. |
| **Diritti sulle immagini** | Le 413 GIF del banco vengono da un progetto di terzi che le ha scaricate da un'app, senza licenza. Il parere legale è ancora aperto (REG-978). Proiettarle in aula, su schermo grande, è un uso ancora più visibile. | Nelle slide nuove: segnali ridisegnati da noi in SVG dalle figure del Regolamento (atto ufficiale, non protetto), oppure SVG Wikimedia solo CC0 o di pubblico dominio, con la fonte salvata. Le scene animate sono già nostre. Le GIF restano solo nelle domande del quiz in attesa del parere. Ridisegnare costa circa 1 ora per famiglia di segnali, una volta sola, e serve anche alla sala quiz. |
| **Correttezza** | Una frase discorsiva sbagliata è peggio di una citazione. | Ogni affermazione normativa ha la sua fonte verificata. La voce non può dire più di quanto dicono le fonti della slide: lo controlla il verificatore. Il pilota lo leggi tu. |

---

## Fasi

0. **Decisioni e anteprima**: le tue risposte alle domande sotto; un'anteprima HTML statica di 3 slide dell'esempio (schermo + voce) nello stile di Aula, in `/tmp/hiro-anteprime/aula-lezioni/`.
1. **Pilota argomento 2**: formato (schema Zod), gate «aula», lezione completa, rapporto, anteprima di tutte le slide; poi la tua lettura.
2. **Argomenti 11 e 14** rifatti nel formato nuovo, riusando le scene già fatte.
3. **Builder** (piano a parte, quando decidi tu): Aula proietta le lezioni in aula 1:1 e il docente vede la voce sul suo schermo.
4. **Argomento 1 e segnaletica (3–10)**: fonti, lezioni, gate, animazioni scelte.
5. **Circolazione (12, 13, 15, 16, 17)**.
6. **Conducente e veicolo (18–25)**.
7. **Chiusura**: doc (`docs/features/reglo-aula.md`, INDEX, impact-map), rilascio.

## Domande per Tiziano
1. Lezione in aula **separata** dalla lezione di studio, senza toccare quella degli allievi? (Raccomandato.)
2. Tetto di **20 slide** per lezione, obiettivo 12–16, con le lezioni grandi divise in due?
3. Gate con soglia **90%** sulle domande, con le mancate coperte dal quiz in classe, invece del 100%?
4. Contenuti in **file nel repo**, senza personalizzazione per autoscuola nella v1? (Raccomandato; la personalizzazione si aggiunge dopo.)
5. Segnali **ridisegnati in SVG** nelle slide nuove, al posto delle GIF del banco?

## Stato
- **Fatto**: ricognizione (contenuti `content/quiz-theory/`, gate `scripts/quiz-theory/gate.ts`, builder `lib/aula/theory-slides.ts` e `live-presentation.ts`, piani 004 e 006, doc Aula); questo piano.
- **In corso**: niente, in attesa delle decisioni di Tiziano.
- **Prossimo passo**: con le risposte alle 5 domande, fase 0: anteprima HTML di 3 slide di Segnali di pericolo in `/tmp/hiro-anteprime/aula-lezioni/`.
- **Decisioni**: builder non toccato (Tiziano, 18/12); niente API a pagamento, solo Claude Code in abbonamento.
- **File toccati**: `plans/quiz/008-aula-lezioni-in-aula.md`.
