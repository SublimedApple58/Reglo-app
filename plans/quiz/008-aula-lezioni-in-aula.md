# Aula — lezioni pensate per l'aula (contenuti)

Collegati: `plans/quiz/004-teoria-lezioni.md` (REG-978, lezioni di teoria e gate), `plans/quiz/006-aula-v2.md` (Aula v2, presentazione dal vivo), `docs/features/reglo-aula.md`, `docs/features/quiz-theory.md`.
Branch `plan/aula-lezioni-in-aula`, worktree `reglo-worktrees/aula-lezioni`. **Solo piano: niente codice né contenuti finché Tiziano non approva.** Il builder delle presentazioni (`lib/aula/live-presentation.ts`, `theory-slides.ts`) per ora non si tocca.

## Obiettivo
Design, struttura, animazioni e fluidità di Aula piacciono. Il problema è il contenuto: le spiegazioni sembrano un collage di citazioni, ogni segnale ha troppa roba, «Presenta argomento» su Segnali di pericolo fa 217 slide, e solo 3 argomenti su 25 sono coperti.
Vogliamo lezioni per un istruttore che fa lezione in aula: discorsive, essenziali, con un numero di slide sensato e animazioni dove aiutano a capire. Poi tutti i 25 argomenti.

## Decisioni di Tiziano (18/12/2026), che valgono su tutto il piano
1. **Si riscrive anche la lezione di studio degli allievi** (sala quiz, app), con lo stesso spirito: discorsiva e chiara, non un collage di citazioni. La **lezione in aula resta un contenuto a parte**, pensato per essere proiettato.
2. **Nessun tetto rigido di slide.** 12–16 è un riferimento: si può andare oltre se serve, ma ogni slide deve avere un senso. Mai un dump di informazioni.
3. **Copertura del quiz al 90%**: il testo copre il 90% delle domande, il resto lo copre il quiz in classe. Il gate va adeguato (oggi chiede il 100%).
4. **I contenuti vivono come file nel repo**, uguali per tutte le autoscuole.
5. **Segnali ridisegnati (SVG) rimandati**: per ora si usano le figure che ci sono già (GIF del banco, scene animate esistenti e nuove).

## Decisioni di Tiziano sulla fase 0 (18/12/2026)
6. **La lezione in aula sono solo le slide.** Niente testo per il docente («A voce»): via dal formato, dallo schema e dal gate. Le slide 2, 3 e 9 dell'anteprima vanno bene.
7. **Lezione di studio: il testo riscritto va bene, l'impaginazione no.** Non una pagina di testo lunga: va impaginata in modo dinamico e facile da navigare per un ragazzo (stile Airbnb: indice delle sezioni sempre a portata, sezioni brevi, segnali toccabili, «Ricorda» finale, collegamento ai quiz). Prima della fase 1 si scelgono fra 2 impaginazioni in anteprima.
8. **Impaginazione scelta: B, «a passi»** (18/12): una sezione per schermata, barra di avanzamento in alto, «Indietro»/«Avanti» in basso, indice a foglio (telefono) o a sinistra (computer), segnali che si aprono toccandoli, «Ricorda» e «Fai i quiz» all'ultimo passo. Niente «N di 5» sopra il titolo: lo dice già la barra. Anteprima di riferimento: `/tmp/hiro-anteprime/aula-lezioni/studio-layout/b-a-passi.html`.
9. **Gate senza soglia di copertura sulle slide** (18/12): la copertura del 90% la misura il testo di studio; sulle slide solo famiglie coperte e frasi sostenute dalle fonti.

## Decisioni di Tiziano sul pilota (18/12/2026)
10. **Pilota dell'argomento 2 approvato**: lezione in aula da 17 slide e lezioni di studio a passi.
11. **Ritocchi alla lettera delle fonti approvati** («in breve tempo», avvisatore acustico con le luci, slide 2 e 3, recap «Regola la velocità, sii prudente»).
12. **Animazioni delle slide 3 e 9 col builder** (fase 4): fino ad allora le slide mostrano le figure.
13. **Fatti senza norma** (presi dal listato) restano nel testo come indicazioni di condotta, senza claim.
14. **Una frase di spiegazione per ogni segnale**: campo nuovo `explanation` nel blocco `sign`, riempito per tutti gli argomenti, argomento 2 compreso. Si vede nel foglio che si apre toccando il segnale.
15. **Anteprime, verifiche e catture solo da desktop (1440 px).** Il mobile web conta poco: sul telefono le lezioni si rifaranno dentro l'app mobile. Niente tempo sui 390 px per queste lezioni.

## Decisioni di Tiziano sulla fase 2 (18/12/2026): approvata
16. **Il metodo per leggere gli incroci resta solo nella lezione di studio**, non nelle slide.
17. **La frase su chiave e sterzo in discesa si tiene** come condotta (senza claim).
18. **La lezione in aula dell'11 con una sola figura va bene così** per ora.
19. **Incroci oltre i 2.500 caratteri e «STOP» a schermo nel 14: ok così.**

Dove il testo sotto propone altro, valgono queste decisioni.

---

## (a) Diagnosi: perché escono così

1. **Il testo è scritto per passare il gate, non per insegnare.** Il gate di REG-978 pubblica un tema solo se un verificatore, leggendo solo la lezione, risponde giusto al 100% delle domande ministeriali del tema. Così ogni trappola del quiz finisce nel testo come frase a sé («non indica incroci, confluenze, strettoie, discese, dossi…»). Ogni regola deve poi avere una citazione letterale della legge, ritrovata nel testo salvato: il tono diventa quello di un estratto normativo.
2. **Un solo testo per due usi.** La stessa lezione serve all'allievo che studia da solo in sala quiz (deve essere completa) e al docente che proietta (deve essere essenziale). Aula proietta il testo di studio così com'è.
3. **Troppo spezzettato.** L'argomento 2 ha 13 temi. Ogni tema ha circa 34 blocchi e 10.000 caratteri: 13 regole, 8 testi, segnali, trappole e riepiloghi, cioè circa 130.000 caratteri per argomento.
4. **Il builder moltiplica.** Ogni titolo apre una slide, al massimo 3 testi o 480 caratteri per slide, 3 segnali, 2 «Attenzione nei quiz», e ogni regola porta la sua fonte. In più ogni tema ha la slide del titolo e quella di fine, l'argomento ha la copertina e ogni scena animata è una slide a parte: 13 temi × circa 16 slide = 217.
5. **La copertura.** Ci sono 27 temi pubblicati, solo negli argomenti 2, 11 e 14. Hanno i difetti dei punti 1–4, e 8 di loro contenevano domande ritirate dal listato del 21/09/2026 (REG-979). Gli altri 22 argomenti non hanno né temi né fonti.

## (b) Il nuovo formato: «lezione in aula»

**Contenuto separato dalla lezione di studio** (decisione 1): la lezione in aula è un contenuto nuovo fatto solo di slide (decisione 6); anche la lezione di studio si riscrive (sotto), ma resta un testo da leggere.

- **Unità** = una lezione per argomento, da 45–50 minuti: 35 di spiegazione e 10–15 di «Quiz in classe» (esiste già). Gli argomenti troppo grandi (13, 14, 25, forse 1 e 20) si dividono in due lezioni.
- **Numero di slide: riferimento 12–16, nessun tetto rigido** (decisione 2). Il conto: in aula una slide regge 2–3 minuti di spiegazione, quindi 35 minuti fanno 12–16 slide. Si va oltre solo se ogni slide in più ha un senso. Il gate non boccia per il numero di slide: segnala le lezioni sopra 20, che rileggo una per una. Presentando un solo tema, 3–6 slide.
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
- **Niente testo per il docente** (decisione 6): la spiegazione la fa l'istruttore con le sue parole. Le eccezioni e le trappole che contano davvero stanno nella lezione di studio e nel «Quiz in classe».
- **Tono**: si parla all'allievo, con frasi brevi e verbi d'azione («Rallenta», «Guarda a destra»). Prima il perché, poi la regola.
- **Fonti**: restano, ma per slide (nei dati, non a schermo) e in fondo alla lezione («Fonti»), non sotto ogni frase.
- **Le trappole minori dei quiz** non vanno in slide: le copre il «Quiz in classe» con la correzione.

### La lezione di studio riscritta (decisione 1)
- **Stessi temi, stesso legame tema → codici**, quindi «Fai i quiz di questo tema» resta com'è. Cambia solo il testo.
- **Impaginazione** (decisione 7): non una pagina di testo lunga. Sezioni brevi una dopo l'altra con un indice sempre a portata, segnali toccabili che si aprono, «Ricorda» finale e collegamento ai quiz del tema. La forma esatta si sceglie fra le 2 anteprime prima della fase 1 e vale per sala quiz e app.
- **Forma**: per ogni tema 2–4 paragrafi discorsivi che spiegano. Prima cosa vedi e cosa fai, poi il perché, poi un esempio. Sotto, i segnali con il loro nome e un «Ricorda» di 2–4 punti.
- **Lunghezza**: circa 1.500–2.500 caratteri per tema (oggi circa 10.000).
- **Fonti**: in fondo al tema, nella riga «Fonti» che apre la fonte come oggi. Non più sotto ogni frase.
- **Le trappole dei quiz** stanno nel testo solo quando sono un concetto vero (es. distanza ≠ estesa). Le altre le copre il quiz del tema (soglia 90%).
- **Blocchi**: gli stessi di oggi (`heading`, `text`, `bullets`, `sign`, `image`, `rule`), così la sala quiz e l'app li mostrano senza modifiche. `rule` si usa molto meno: le citazioni stanno nelle fonti del tema.

## (c) Esempio: Segnali di pericolo (argomento 2), 13 slide

| # | A schermo | Figura / animazione |
|---|---|---|
| 1 | **Segnali di pericolo.** «Ti avvisano prima: rallenta e guarda.» | Copertina con 4 triangoli |
| 2 | **Come li riconosci.** Triangolo con la punta in alto, bordo rosso. Giallo nei cantieri. | 3 triangoli, uno giallo |
| 3 | **Dove li trovi.** Di norma 150 m prima del pericolo. | Animazione: l'auto si avvicina e rallenta, poi «150 m» e «estesa 2,8 km» |
| 4 | **La strada cambia forma.** Dosso, cunetta, strada deformata. | 3 segnali; animazione del dosso: l'auto dietro non si vede |
| 5 | **Curve.** Destra, sinistra, doppia curva. | 4 segnali; animazione della doppia curva |
| 6 | **La strada si stringe.** Strettoie e ponte mobile. | 4 segnali |
| 7 | **Fondo che scivola.** Sdrucciolevole, pietrisco, banchina cedevole. | 3 segnali |
| 8 | **Passaggi a livello.** Con barriere e senza barriere. | Scena già fatta (figura 008: luce rossa, barriere, treno) |
| 9 | **Quanto manca ai binari.** Croce di Sant'Andrea e pannelli con 3, 2, 1 barre. | Animazione: le barre passano accanto all'auto, poi la croce |
| 10 | **Chi può attraversare.** Pedoni, ciclisti, bambini, animali, tram. | 5 segnali |
| 11 | **Gli altri.** Discesa e salita, doppio senso, rotatoria, semaforo, caduta massi, vento, aerei, incendio. | Griglia di segnali; scena rotatoria già fatta (figura 029) |
| 12 | **Le 3 cose da ricordare.** Triangolo = pericolo. 150 m prima. Rallenta e guarda. | — |
| 13 | **Quiz in classe** | — |

Sono 11 slide di contenuto. Prima erano 217. Le frasi sono da riscrivere e verificare sulle fonti nella fase 1: questo è il formato, non il testo finale.

## (d) Rifare i 3 argomenti e coprire gli altri

- **Ordine**:
  1. i 3 esistenti: 2 Segnali di pericolo (pilota), poi 11 Velocità e 14 Precedenza agli incroci, che hanno già animazioni;
  2. l'argomento 1 Definizioni, che è la prima lezione di un corso;
  3. la segnaletica: 3 divieto, 4 obbligo, 5 precedenza, 6 segnaletica orizzontale, 7 semafori e agenti, 8 indicazione, 9 complementari e cantieri, 10 pannelli integrativi;
  4. la circolazione: 12 distanza di sicurezza, 13 norme di circolazione, 15 sorpasso, 16 fermata e sosta, 17 norme varie;
  5. conducente e veicolo: 18 luci, 19 cinture e casco, 20 patente e sanzioni, 21 incidenti, 22 alcol, droghe e primo soccorso, 23 assicurazione, 24 ambiente, 25 veicolo e guida.

  I numeri seguono il listato ministeriale. I nomi esatti si prendono da `QuizChapter` nella fase 0.
- **Tempi**: aggiornati con la lezione di studio, vedi «Tempi aggiornati» sotto le Fasi (circa 6–7 settimane di calendario).

## (e) Come ci arriviamo

### La pipeline, passo per passo

1. **Argomento → temi e famiglie di casi.** Per ogni argomento si raggruppano i codici ministeriali in temi, che servono alla lezione di studio e al quiz del tema. Le famiglie di casi, 5–10, diventano le slide del blocco 3. Lo script c'è già (`scripts/quiz-theory/topics.ts`). Le domande si leggono dal banco senza le 145 ritirate.
2. **Fonti.** Si scaricano da Normattiva gli articoli che servono, con lo script di REG-978 (`fetch-sources.ts`): un articolo ogni 6 s, testo salvato con data e hash. Oggi ne abbiamo 47, quasi tutti sui segnali, sulla velocità e sulla precedenza. Per gli altri argomenti ne servono circa 150–250 (CdS artt. 1–3, 115–126, 140–193, il Regolamento sulle figure…): circa 25 minuti di download in tutto, a lotti.
3. **Chi scrive.** Scrivo io (Claude Code, in abbonamento), argomento per argomento, solo dalle fonti salvate e dalle domande. Mai dalle spiegazioni `QuizHint` di terzi né da manuali. Per ogni argomento nascono due testi:
   - la **lezione di studio**: un file per tema, con gli stessi blocchi di oggi;
   - la **lezione in aula**: un file per argomento; ogni slide ha il testo a schermo, la figura o la scena e le sue fonti (niente voce, decisione 6).

   Ogni affermazione normativa, in tutti e due i testi, ha la sua **fonte con citazione** in un elenco a parte (`claims`), che si salva in `sourceRefs`. La citazione serve alla verifica, ma non va più sotto ogni frase.
4. **Come si verifica** (decisione 3). Si adegua il gate di REG-978 (`scripts/quiz-theory/gate.ts`), gratis, con Claude Code headless (`claude -p`, abbonamento, ambiente senza chiavi). Per entrambi i testi:
   - **controlli deterministici**:
     - ogni `claim` ha la sua citazione, ritrovata nel testo di legge salvato;
     - blocchi validi;
     - nessuna somiglianza con le `QuizHint`;
     - lunghezze dentro le soglie (tema di studio fino a circa 2.500 caratteri, slide fino a circa 20 parole a schermo): oltre si avvisa, non si boccia;
     - lezioni in aula sopra 20 slide segnalate;
   - **verificatore indipendente** (contesto nuovo, senza fonti né soluzioni):
     - per ogni affermazione dice se la citazione la sostiene; un «no» boccia;
     - risponde alle domande leggendo solo il testo. La soglia passa **dal 100% al 90%**, per tema, sulla lezione di studio. Le domande mancate vanno nel rapporto come «coperte dal quiz», non nel testo;
     - sulla lezione in aula, che ha solo le slide, niente soglia di copertura: il verificatore controlla che ogni famiglia di casi dell'argomento abbia la sua slide e che nessuna frase a schermo dica più di quanto sostengono le fonti della slide;
   - **la tua lettura**: il pilota e il primo lotto li leggi tu prima che vadano avanti. Dopo, il gate più un mio controllo a campione.
5. **Slide e animazioni.**
   - La lezione in aula è già divisa in slide: sarà il builder, quando lo riapriremo, a mostrarle una per una, senza dividerle da sé.
   - Le figure sono quelle che ci sono (GIF del banco), più le scene animate SVG come quelle di oggi (`lib/aula/scenes.ts`), legate alla figura o alla slide.
   - Per ogni animazione nuova: anteprima in `/tmp/hiro-anteprime/`, tuo via, poi registrazione dei fotogrammi col bundle di produzione.
   - Finché il builder non cambia, le lezioni in aula si vedono solo nelle anteprime HTML.
6. **Dove vivono e come arrivano a staging e prod** (decisione 4): **file versionati nel repo**, uguali per tutte le autoscuole, validati con Zod da un test.
   - **Lezione in aula**: `content/aula-lezioni/chNN.json`. Arriva con il codice, col solito giro (branch, staging, prod). Niente migrazioni e niente copie fra database. Il rapporto del gate sta in `content/aula-lezioni/reports/`.
   - **Lezione di studio**: il file sta già nel repo (`content/quiz-theory/drafts/<tema>.json`, temi in `topics/chNN.json`), ma la sala quiz e l'app leggono la **versione pubblicata nel DB** (`QuizTheoryVersion`). Il gate la pubblica su dev; su staging e prod si carica con uno **script di pubblicazione dai file**. Lo script prende il file e il suo rapporto già passato (stesso hash), crea la versione nuova ed è idempotente. Si lancia dopo il deploy, come il passaggio di REG-978, con backup prima.

### Complicazioni tecniche vere, e come si risolvono

| Complicazione | Cosa vuol dire | Soluzione |
|---|---|---|
| **Limiti dell'abbonamento Claude Code** | Scrittura e verifica consumano la quota dell'abbonamento, che ha un tetto ogni 5 ore e uno settimanale. Il verificatore usa Opus con le figure ed è la parte che pesa. Con due testi per argomento le verifiche raddoppiano. Se finisce la quota il lavoro si ferma fino al reset: non si passa mai alle API a pagamento. | Lotti da 3–4 argomenti, un verificatore alla volta. Il gate deterministico gira prima e gratis, così il verificatore parte solo su bozze già pulite. Per i giudizi instabili la domanda si fa due volte, come oggi. Se un lotto sfora, si riprende al reset. |
| **Tempi reali** | Le fonti costano poco (6 s ad articolo). Per argomento: lezione di studio 2–3 ore, lezione in aula 1–2 ore, gate dei due testi 40–80 minuti, di più se boccia. Le animazioni sono la parte lenta (2–4 ore l'una). | Circa una giornata ad argomento, più le animazioni: vedi i tempi aggiornati sotto le Fasi. Le tue revisioni vanno a lotti, per non bloccare la pipeline. |
| **Dipendenze dai dati esistenti** | Servono il banco domande (`QuizQuestion` senza le ritirate), il legame codice → argomento (`QuizArgument`, già su dev, staging e prod) e le figure. Le GIF stanno in locale in `data/quiz-raw/avalla` (non versionate, servono al verificatore) e su R2. I 22 argomenti nuovi non hanno ancora i temi né le righe `QuizTheoryTopic`. | Si lavora sul DB dev, che ha già tutto. I temi nuovi nascono dai file `topics/chNN.json`, e lo script di pubblicazione crea le righe che mancano su staging e prod. Le figure si citano per chiave R2 (`quiz/images/NNN.gif`), uguale ovunque. Un test controlla che figure e codici citati esistano; se il listato cambia, dice quali lezioni ricontrollare. |
| **Migrazioni** | Lezione in aula: nessuna. Lezione di studio: le tabelle ci sono già (REG-978): versioni nuove e temi nuovi sono righe, non schema. | Nessuna migrazione prevista. Se servisse un campo nuovo (es. le note dei `claims` fuori da `sourceRefs`), solo colonne additive, migrate su staging e poi prod. |
| **Rischi sui contenuti già pubblicati** | Le 27 lezioni di studio sono in prod e le leggono gli allievi. (1) Se un'autoscuola le ha personalizzate, una versione base nuova le mostra «L'originale Reglo è cambiato» con il confronto. (2) Gli allievi a metà studio trovano il testo cambiato. (3) Le «Fonti» della sala quiz si leggono dai blocchi `rule` e, per la versione di Reglo, anche da `sourceRefs` (`collectSourceIds` in `quiz-theory-resolve.ts`); per le copie delle autoscuole solo dai `rule`. | (1) Prima del rilascio conto in prod quante copie personalizzate esistono (query di sola lettura); l'avviso è il comportamento voluto, e la loro copia resta finché non scelgono. (2) È un cambio di testo, non di quiz: progressi e storico non si toccano. (3) Per la versione di Reglo basta salvare i `claims` in `sourceRefs`: si legge già. Per le copie delle autoscuole le fonti si prendono dalla versione base da cui partono: piccola modifica a `collectSourceIds`, con un test. La vecchia versione resta nel DB (le versioni sono immutabili): tornare indietro è ripubblicarla. |
| **Diritti sulle immagini** | Le 413 GIF del banco vengono da un progetto di terzi senza licenza; il parere legale è ancora aperto (REG-978). Decisione 5: per ora si usano. | Rimandato per decisione di Tiziano. Le lezioni citano le figure per chiave, quindi sostituirle dopo con SVG nostri vuol dire cambiare i file delle figure, non i testi. Le scene animate sono già nostre. |
| **Correttezza** | Una frase discorsiva sbagliata è peggio di una citazione. | Ogni affermazione normativa ha la sua fonte verificata (`claims`). Le frasi a schermo non possono dire più di quanto dicono le fonti della slide: lo controlla il verificatore. Il pilota lo leggi tu. |

---

## Fasi

0. **Anteprima** (fatta): 3 slide della lezione in aula di Segnali di pericolo (stile di Aula) e un estratto della lezione di studio riscritta, in `/tmp/hiro-anteprime/aula-lezioni/`. Esito: decisioni 6 e 7.
0b. **Impaginazione della lezione di studio** (fatta, scelta B): 2 proposte per «Passaggi a livello» con lo stesso testo approvato, a 390 e 1440 px, in `/tmp/hiro-anteprime/aula-lezioni/studio-layout/`. Poi stop e scelta di Tiziano.
1. **Pilota argomento 2**: formato (schema Zod, `claims`), gate adeguato (90% sulla lezione di studio, controlli sulle slide), lezione di studio dei 13 temi e lezione in aula complete, rapporti, anteprime; poi la tua lettura.
2. **Argomenti 11 e 14** rifatti, tutti e due i testi, riusando le scene già fatte.
3. **Rilascio della lezione di studio** dei 3 argomenti: nuova impaginazione scelta in 0b (sala quiz e app), «Fonti» lette dal tema in sala quiz e nell'app, script di pubblicazione dai file, staging, QA, prod.
4. **Builder** (piano a parte, quando decidi tu): Aula proietta le lezioni in aula 1:1.
5. **Argomento 1 e segnaletica (3–10)**: fonti, temi, due testi, gate, animazioni scelte.
6. **Circolazione (12, 13, 15, 16, 17)**.
7. **Conducente e veicolo (18–25)**.
8. **Chiusura**: doc (`docs/features/reglo-aula.md`, `quiz-theory.md`, INDEX, impact-map).

Le fasi 5–7 si rilasciano a lotti, come la fase 3.

**Tempi aggiornati** (con la lezione di studio da riscrivere):
- pilota: 2–3 giorni;
- argomenti 11 e 14: 2–3 giorni;
- gli altri 22 argomenti: circa un giorno ciascuno, cioè circa 22 giorni lavorativi;
- in più le animazioni;
- in tutto **circa 6–7 settimane di calendario**.

## Decisioni di Tiziano
Le 5 domande hanno avuto risposta il 18/12/2026: vedi «Decisioni di Tiziano» in cima.

## Stato
- **Fatto**:
  - ricognizione e piano con le sezioni (a)–(e);
  - decisioni di Tiziano del 18/12 integrate (1–5, poi 6 e 7 sulla fase 0);
  - **fase 0** (18/12): anteprime in `/tmp/hiro-anteprime/aula-lezioni/` (`lezione-in-aula.html`, `lezione-di-studio.html`, catture in `shot/`). Slide approvate senza voce; testo di studio approvato, impaginazione da rifare;
  - via la voce dal piano: formato (b), esempio (c), pipeline e gate (e), fasi.
  - **fase 0b** (18/12): 2 impaginazioni in `/tmp/hiro-anteprime/aula-lezioni/studio-layout/`; scelta B «a passi», tolto il «N di 5».
  - **fase 1** (18/12), pilota argomento 2:
    - 1a formato e gate (`lib/aula/lesson-content.ts`, `scripts/aula-lezioni/gate.ts`, gate-v2 in `lib/autoscuole/quiz-theory-gate.ts`, citazioni in più pezzi « … » in `quoteFoundIn`);
    - 1b lezione di studio dei 13 temi riscritta (`format: "studio-v2"`): **13/13 passano il gate** su dev (versioni PUBLISHED sul DB dev). Copertura: 11 temi tra il 98 e il 100%, dosso 70/74, croce 37/38. Tutte le affermazioni sostenute (doppio giudizio). Rapporti in `content/quiz-theory/reports/`;
    - 1c lezione in aula `content/aula-lezioni/ch02.json`: 17 slide, 59 affermazioni, tutti i codici 02001–02054 coperti, **passa** (74/74 giudizi). Rapporto `content/aula-lezioni/reports/ch02.json`;
    - 1d anteprime generate dai file (`scripts/aula-lezioni/preview.ts`) in `/tmp/hiro-anteprime/aula-lezioni/pilota/` (13 temi a passi + lezione in aula).
    - 1e lettura di Tiziano (18/12): pilota approvato, 5 punti decisi (decisioni 10–15).
  - **fase 2** (18/12), tutte sul DB dev (versioni PUBLISHED), rapporti in `content/quiz-theory/reports/` e `content/aula-lezioni/reports/`:
    - 2a campo `sign.explanation` (schema, gate: obbligatorio in studio-v2, giudicato contro nome + claims con `signSupportItems`, fuori dal conto della lunghezza; foglio dell'anteprima; test; doc) e 45 spiegazioni per i segnali dell'argomento 2: **13/13 temi ripassano il gate** (4 spiegazioni riscritte dopo il verificatore);
    - 2b argomento 11: **7/7 temi** in studio-v2 passano (tutti al 100% delle domande); frasi delle scene `scena:11-pallone` e `scena:11-precedenza` mantenute alla lettera. Lezione in aula `content/aula-lezioni/ch11.json`: 11 slide, 26 claims, **passa** (35/35);
    - 2c argomento 14: **7/7 temi** passano (incroci a cinque strade 83/84, gli altri 100%); tenute tutte le figure con scena animata; didascalia della 648 corretta guardando la figura. Lezione in aula `ch14.json`: 12 slide, 16 claims, **passa** (26/26);
    - 2d anteprime a 1440 in `/tmp/hiro-anteprime/aula-lezioni/fase2/` (27 temi a passi in `studio/`, `aula-ch02/11/14.html`, catture in `shot/`); nell'anteprima delle slide le didascalie delle figure hanno altezza fissa (riquadri allineati).
  - **lettura della fase 2** (18/12): approvata, decisioni 16–19.
  - **fase 3** (18/12), rilascio su STAGING della lezione di studio dei 3 argomenti:
    - 3a API del tema: `quotes` (citazioni di regole e `claims`) per le «Fonti»; le copie delle autoscuole leggono i `sourceRefs` della versione base da cui partono (`collectQuotes`, `baseVersion` in `quiz-theory-resolve.ts`/`quiz-theory-service.ts`), test;
    - 3b sala quiz a passi (`components/sala-quiz/Theory.tsx`, `sala.module.css`): indice a sinistra, una sezione per schermata con scroll-snap, «Indietro»/«Avanti», riga di avanzamento sul piede, «Ricorda» in riquadro, «Fonti» e «Tema successivo» e «Fai il quiz del tema» all'ultimo passo; segnali toccabili con la spiegazione (`SignSheet`); prefetch del tema (niente scheletro); «Ripassa il tema» con gli stessi segnali e «Ricorda»; pagina del tema in Aula invariata (`LessonBody plain`);
    - 3c `scripts/quiz-theory/publish-from-files.ts` (rapporto passato + stesso blocksHash + claims nel rapporto + textHash delle fonti, idempotente, backup, prova a secco senza `--apply`);
    - 3d staging: merge di origin/staging, push ff `HEAD:staging` (429cd840), 27 temi pubblicati sul DB di staging (backup in `~/Developer/reglo/.claude-backups/piano008-publish-ep-rapid-firefly-asyv2n5f-pooler-20261218T1756/`); secondo giro: 27 già a posto.
    - **App mobile**: le lezioni di teoria nell'app non esistono ancora (piano mobile di REG-978, a parte). L'API porta già `explanation` e `quotes`: le userà l'app quando si faranno le schermate (decisione 15: sul telefono si rifanno dentro l'app).
    - 3e QA su staging a 1440 (Playwright headless, postazione di prova): lezione a passi, foglio del segnale, Fonti con le citazioni, ultimo passo, «Ripassa il tema» dal quiz (segnale e ritorno al foglio), nessun errore in console. Catture in `/tmp/hiro-anteprime/aula-lezioni/fase3/`. Fotogrammi sul bundle di produzione: zero blocchi del thread principale e zero task lunghi su apertura, Avanti, Indietro, indice e segnale; lo scorrimento avanza con 6–9 posizioni intermedie senza tornare indietro. Il Chrome headless però disegna a circa 15–20 fps anche a pagina ferma: i 60 fps veri si vedono solo a mano. Corretto l'allineamento delle figure dei segnali con il nome su due righe (a0bedacd).
- **Regola di Tiziano per tutte le fasi da qui in poi (18/12)**: ogni argomento aggiornato va portato su TUTTA la piattaforma web che lo tocca, nello stesso lotto: sala quiz (lezione di studio, Ripassa il tema, Fonti, segnali) E Aula (slide nuove al posto delle vecchie). Un argomento non è chiuso finché non è aggiornato in entrambi su staging. App mobile: non si tocca; si controlla solo se cambia qualcosa da sé tramite l'API (testi o campi nuovi) e, se sì, che non si rompa niente, e lo si segnala.
- **Criterio di qualità della lezione in aula (Tiziano, 18/12, vale per la fase 4 e tutte le successive)**: presentazioni di livello altissimo, sempre. Lunghe il giusto: né 173 slide né slide striminzite, quante ne servono per spiegare bene l'argomento. Animazioni belle come le scene già fatte col builder, stesso linguaggio: tavola grigia, auto con alone, passi numerati, movimenti fluidi. Dove una scena animata spiega meglio di una GIF statica, la scena nuova si fa, anche se allunga i tempi. Ogni slide deve sembrare fatta da uno studio: fluida e curata.
- **Fase 4 — piano** (18/12, in autonomia per decisione di Tiziano; la fase 3 resta su staging in attesa della sua verifica, niente prod):
  - **Cosa cambia**: per gli argomenti con un file `content/aula-lezioni/chNN.json` (oggi 2, 11, 14) «Presenta» proietta la lezione in aula, 1:1 con le anteprime approvate (palco 16:9, titolo, 2 righe o 3 punti, figure in fila con il nome, entrate sfalsate di Aula). Gli altri argomenti restano col builder dal testo di studio.
  - **Scene** già fatte: passi dentro la stessa slide (prima la slide, poi «Avanti» fa partire la scena in dissolvenza), così il conto resta 17/11/12. Le 2 animazioni nuove delle slide 3 e 9 dell'argomento 2 (decisione 12) restano da fare con anteprima.
  - **Slide «Quiz in classe»**: titolo al centro e il bottone nero che apre il foglio del quiz in classe (come la slide di fine tema di oggi).
  - **Fonti**: mai a schermo; pillola «Fonti» nei comandi che apre il foglio con le fonti della slide (frase della legge parola per parola).
  - **Presenta il tema**: le slide che spiegano i codici del tema (`codes` ∩ codici del tema in `topics/chNN.json`), con la copertina del tema e «Quiz in classe» sul tema; se nessuna slide lo copre, la lezione intera.
  - **Autoscuole con temi personalizzati**: lezione in aula uguale per tutte (la loro copia resta nella pagina del tema e in sala quiz). «Duplica come presentazione tua» invariata.
  - **Riprendi**: la posizione salvata ricorda il formato; quella della presentazione di prima sugli argomenti con la lezione nuova si ignora.
  - **Tornare indietro**: `?versione=testo` sull'indirizzo della presentazione riapre quella di prima (stesso builder di oggi); per spegnerla del tutto si toglie l'argomento da `AULA_LESSON_CHAPTERS` o si fa il revert. Niente DB, niente migrazioni: i file arrivano col codice.
- **Fase 4 fatta su staging** (18/12, commit 5161590b, dc3c06ec, c7b94e64, 3f79ad6c): Aula proietta la lezione in aula per 2, 11, 14 (17/11/12 slide), «Presenta il tema» con le slide del tema (es. curve: 3), «Fonti» dai comandi, «Quiz in classe» con «Inizia», «Riprendi» col formato, scene nuove `scena:02-dove` e `scena:02-binari` (board `road`) sulle slide 3 e 9 dell'argomento 2 (decisione 12), gate ch02 ripassato 75/75 (claim art. 147 aggiunta alla slide 9, punto «Banchina: cedevole, rischio fosso»). `?versione=testo` riapre la presentazione di prima (147 slide sull'argomento 2). Deploy verificato su staging.reglo.it; QA Playwright 1440 col titolare e2e, catture in `/tmp/hiro-anteprime/aula-lezioni/fase4/`; LoAF bloccanti 0 ms su 10 cambi slide (2 e 14). App mobile: la fase 4 non tocca nessuna API (niente da segnalare).
- **In corso**: **fase 5** (via di Tiziano del 18/12, in piena autonomia: argomento 1 poi 3–10, uno alla volta fino a staging con QA 1440, catture in `/tmp/hiro-anteprime/aula-lezioni/fase5/chNN/`). Fasi 3 e 4 su staging in attesa della verifica di Tiziano (niente prod).
  - Metodo: un agente per temi e fonti, agenti in parallelo per le lezioni di studio (guida 008), verificatore lanciato da me, poi lezione in aula, scene, registro e test, commit per argomento, merge di origin/staging, push ff su staging, `publish-from-files.ts` su staging (prima `fetch-sources.ts --db` con `.env.staging` per le fonti nuove), QA.
  - Scene: tavola nuova `plan` (pianta vista dall'alto con zone che si accendono una per passo e il nome accanto) in `lib/aula/scenes.ts` + `components/aula-v2/Scene.tsx`; argomento 1: `scena:01-parti`, `scena:01-corsie` (`lib/aula/scene-data-1.ts`).
  - **Argomento 1** (fatto in locale, 18/12): 12 temi (`topics/ch01.json`), 34 fonti nuove (CdS artt. 2, 3, 7, 9-bis, 9-ter, 15, 22, 41, 47, 50, 52, 53, 57, 58, 72, 80, 97, 114, 116, 124, 140, 144, 149, 161, 164, 168, 170, 171, 175, 176, 190; Reg. 46, 150). Lezioni di studio: **12/12 passano il gate** (11 al 100%, ciclomotori 39/40). Lezione in aula `ch01.json`: 20 slide, 64 claims, **passa** (82/82), scene `scena:01-parti` e `scena:01-corsie`.
  - **Correzione di Tiziano (18/12)**: niente blu nella grafica Reglo. Zona accesa delle piante in lime brand (`--lime`, bordo `--lime-ink`), etichetta attiva lime; nelle piante «noi» è l'auto bianca (mai nero a contatto col lime). Scene dell'argomento 11 ricolorate (persona verde, auto bianca). Restano blu solo le auto delle scene degli incroci (argomento 14), che ricalcano i colori delle figure ministeriali mostrate accanto: segnalato a Tiziano.
  - Slide con punti senza figure → schede affiancate (`lessonCards`), vale per tutte le lezioni in aula.
  - **Argomenti 1 e 3 su staging** (c3f2d72b, 18/12 sera): build Vercel READY; sul DB di staging pubblicati 12 + 11 temi (nei 9 temi dell'argomento 1 senza figure ora ci sono le figure ministeriali, gate ripassato). QA a 1440 su staging: Aula dell'argomento 1 (20 slide, 4 con figure nuove) e dell'argomento 3 (16 slide, scena `scena:03-validita`), sala quiz (elenco temi con miniature, lezione a passi, Ricorda, Fonti). Nessun errore in console. Postazione temporanea revocata. App mobile: nessuna API di teoria, quindi non cambia niente.
  - **Argomento 4 su staging** (47a3b070, 18/12, build READY, 11 temi + titolo dell'argomento 3 pubblicati sul DB di staging, QA 1440 pulito): 11 temi (423 domande, 7 fonti nuove: Reg. 121–123, CdS 6, 182, 184, 192), tutti passano il gate; lezione in aula 15 slide (58/58) con la scena nuova `scena:04-passaggio` e la scena della rotatoria dell'argomento 2. Ritocchi all'argomento 3 chiesti da Tiziano: segnale di sorpasso fedele nella scena, titolo «Divieti per auto, autobus e macchine agricole» (publish-from-files ora aggiorna anche il solo titolo).
  - **Argomento 5 su staging** (82e9d277, 18/12, build READY, 9 temi pubblicati sul DB di staging, QA 1440 pulito): 9 temi (242 domande, 7 fonti nuove: Reg. 110–114, 144, CdS 43), tutti passano; lezione in aula 15 slide (57/57) con la scena nuova `scena:05-strettoia` e la scena 615 dell'argomento 14 per la precedenza a destra.
  - **Argomento 6 su staging** (merge 1d40787e, 19/12, build READY, temi pubblicati sul DB di staging, QA 1440 pulito): 11 temi (257 domande, 19 fonti nuove: Reg. 137–155, CdS 42, 188), tutti passano; lezione in aula 17 slide (62/62) con due scene nuove, `scena:06-sorpasso` e `scena:06-preselezione`; la segnaletica a terra ora sta sopra la zona lime in tutte le piante.
  - **Argomento 7 su staging** (stesso ship del 6): 10 temi (251 domande, 19 fonti nuove: Reg. 158–169, 24, 181–183, CdS 12, 146, 180), tutti passano; lezione in aula 17 slide (67/67) con la scena nuova `scena:07-semaforo` e la scena 008 del passaggio a livello.
  - **Argomento 8** (19/12): 16 temi (598 domande, 15 fonti nuove: Reg. 124–136, 78, 30), tutti passano (uno a 49/50); lezione in aula 18 slide (74/74) con la scena nuova `scena:08-preavviso`. Il colore di fondo (Reg. art. 78) fa da filo conduttore.
  - **Argomento 9** (19/12): 8 temi (178 domande, 15 fonti nuove: Reg. 32–43, 170–177, CdS 21), tutti passano al 100%; lezione in aula 16 slide (58/58) con la scena nuova `scena:09-cantiere` (corsia chiusa, coni e barriera). 8 e 9 su staging il 19/12 (build reglo-af2hs74jr).
  - **Argomento 10** (19/12): 9 temi + intro (260 domande, 1 fonte nuova CdS 159), tutti passano al 100%; lezione in aula 16 slide (56/56 al primo giro) con la scena nuova `scena:10-inizio-fine`. Croce = festivi e martelli = lavorativi non hanno norma salvata: restano nei nomi delle figure, senza claim.
  - **Argomento 12** (19/12, fase 6): 6 temi + intro (134 domande, fonti nuove CdS 173 e 79), tutti al primo giro al 100%; nessuna domanda ha figure: miniature con segnali pertinenti di altri argomenti. Lezione in aula 12 slide (27/27) con `scena:12-distanza`. Reazione/frenatura/arresto non hanno claim (nessuna norma li definisce): li mostra solo la scena.
  - **Regola di Tiziano (19/12) sulle scene**: troppo poco una scena per argomento. Dal 13 in poi una scena animata in ogni tema dove un movimento o una sequenza spiegano meglio di una figura ferma (di solito 3–6 per argomento, livello del builder, niente riempitivi). Finiti 13, 15, 16, 17: secondo passaggio su 3, 4, 7, 8, 9, 10, 12 per aggiungere le scene che mancano, poi UN ship unico.
  - **Argomento 13** (19/12): 12 temi + intro (374 domande, fonti nuove Reg. 361, CdS 126-bis), tutti passano (retromarcia a 37/38: tolta una frase fuorviante sulla mezzeria); lezione in aula 18 slide (63/63) con 4 scene nuove (svolta a sinistra, cambio di corsia, immissione, inversione) + rotatoria 029.
  - **Argomento 15** (19/12): 7 temi + intro (155 domande, nessuna figura nelle domande: segnali pertinenti di altri argomenti), tutti passano; lezione in aula 16 slide (49/49 al primo giro) con 4 scene nuove (sorpasso, dosso, sorpasso a destra, chi è sorpassato) + `scena:06-sorpasso`.
  - **Argomento 16** (19/12): 8 temi + intro (183 domande, fonti nuove CdS 169, Reg. 381), tutti passano; lezione in aula 16 slide (60/60 al primo giro) con 3 scene nuove (dove sostare, portiera, piazzola).
  - **Secondo passaggio scene** (19/12): 8 scene nuove (`lib/aula/scene-data-pass2.ts`: 03 senso vietato, fine limite, divieto di sorpasso; 04 direzione obbligatoria; 07 giallo, svolta coi pedoni; 09 veicolo operativo; 12 sgombraneve) + riuso di 06-preselezione (8), 02-dove (10), 15-sorpasso (12); nuovi segnali in pianta. Ora: 3→4 scene, 4→3, 7→4, 8→2, 9→2, 10→2, 12→3. Lezioni in aula riverificate, tutte passano.
  - **Argomento 17** (19/12): 12 temi + intro (318 domande, fonti nuove CdS 61, 165, Reg. 357, 358), tutti passano; lezione in aula 18 slide (75/75) con 3 scene (triangolo, autostrada, ciclomotore). Scene: un veicolo a fine percorso resta visibile se il percorso finisce dentro il quadro (prima spariva: auto parcheggiate invisibili).
  - Nota di Tiziano (19/12): in sala quiz mai miniature dei temi vuote o grigie. L'altro terminale fa un meccanismo generale (fotogramma della scena di Aula del tema o mini-illustrazione nello stile delle scene dove il banco non ha figure): al prossimo merge di origin/staging usarlo anche per i temi di 5–17 senza figura.
  - Riavvio del Mac il 18/12 sera: /tmp cancellato. Script di cattura ricreati nello scratchpad (`qa.cjs`: Aula con login titolare; sala quiz con postazione temporanea di staging creata da `.qa-tmp/station.ts`, da revocare a fine QA: id 1e992d02-445e-44fe-9c11-febd7890a816).
  - Lezioni imparate col verificatore: in `plans/quiz/008-brief-temi-nuovi.md`. Il gate guarda l'hash dei blocchi: se cambiano solo le claims serve `--force`.
- **Fase 7 (argomenti 18–25)**, notte 18-19/12 in autonomia (brief di Hiro: decisioni di contenuto e design le prende Hiro, MAI produzione, ship su staging solo al suo via). Worktree `reglo-worktrees/aula-lezioni-fase7`, branch `plan/aula-lezioni-fase7`, catture in `/tmp/hiro-anteprime/aula-lezioni/fase7/chNN/`. In parallelo l'altro terminale fa 5–17 in `reglo-worktrees/aula-lezioni`: nei file comuni (registro, `AULA_LESSON_CHAPTERS`, `scenes.ts`, test, catalogo fonti) al merge si tiene l'unione.
  - **Argomento 18 «Uso delle luci» su staging** (5bca0e13, 19/12 notte: build Vercel READY, 9 temi pubblicati sul DB di staging con backup, QA 1440 pulito su Aula e sala quiz, catture in `/tmp/hiro-anteprime/aula-lezioni/fase7/ch18/staging/`, postazione temporanea revocata): 9 temi (`topics/ch18.json`, 174 domande), 4 fonti nuove (CdS artt. 151, 152, 153, 172). Lezioni di studio: **9/9 passano** (8 al 100%, «Luci in marcia, nebbia e sosta» 14/15). Lezione in aula `ch18.json`: 17 slide, 32 claims, **passa** (47/47). Scene nuove (motore: fari `beams` e frecce `blink` nello stato, `initial`, `stopAt` per veicolo): `scena:18-incrocio`, `scena:18-frecce`, `scena:18-quattro-frecce` (`lib/aula/scene-data-18.ts`).
  - Decisioni (Hiro/Claude): spie del cruscotto senza norma → claim del programma d'esame (all. II) e spiegazioni che riformulano solo il nome; la cintura nella slide «Guasti e cinture» poggia sull'art. 172 c. 1; il catadiottro non ha figura nel banco (la lezione di studio mostra il pannello retroriflettente 305 con didascalia che lo dice; la slide usa le schede senza figure).
  - **Correzioni di Tiziano (19/12) prima dello ship**: (1) spie nel loro colore vero nelle lezioni (sala quiz, pagina del tema, Aula): versioni colorate delle GIF del banco in `public/aula/spie/NNN.png` (solo il tratto nero cambia colore: abbaglianti blu, anabbaglianti e frecce verdi, il resto rosso), scelte da `lib/aula/lesson-figures.ts` (`lessonFigureUrl`) dove si firmano le figure delle lezioni; le figure delle DOMANDE restano quelle del banco. Didascalie solo col nome (nei 3 temi delle spie il nome dice cosa segnala la spia, senza colore né forma, altrimenti il verificatore boccia le spiegazioni). Nota: l'URL della spia colorata è relativo (`/aula/spie/…`): quando l'app mobile avrà le lezioni di teoria servirà l'indirizzo assoluto. (2) Slide «Catadiottri e targa»: scena nuova `scena:18-retro` (tavola `rear`: l'auto vista da dietro, luci di posizione, catadiottri illuminati dai fari di chi segue, luce della targa, un passo alla volta) al posto delle tre schede. Gate ripassati: 9/9 temi, lezione in aula 47/47.
  - **Argomento 19 «Cinture, casco e dispositivi di sicurezza» su staging** (merge 76e0a67f con gli argomenti 5–8 dell'altro terminale, conflitti risolti per unione; build READY, 5 temi pubblicati sul DB di staging con backup, QA 1440 pulito su Aula e sala quiz, catture in `/tmp/hiro-anteprime/aula-lezioni/fase7/ch19/staging/`, postazione revocata. In sala quiz l'argomento si chiama col nome ministeriale «Dispositivi di equipaggiamento: funzione ed uso»; 4 temi su 5 senza miniatura): 5 temi, 133 domande (cinture-di-sicurezza 30, bambini-in-auto 13, airbag-e-poggiatesta 18, casco 40, stivali-guanti-e-giacche-da-moto 32); fonti CdS 171, 172, 53 e programma d'esame (nessuna nuova da scaricare). Studio 5/5 col verificatore (4 al 100%, bambini 12/13: la 97040 «seggiolino davanti solo se c'è il comando per disattivare l'airbag» resta al quiz, la norma ammette anche la disattivazione automatica). Aula 13 slide, 20 claims, 31/31; tre scene su tavole disegnate nuove (`seat`, `rider`). Decisioni: (a) figure: il banco non ha figure di casco, stivali, guanti, seggiolini o airbag; scartato il segnale 064 (divieto ai motocicli) che l'agente aveva messo come «motociclista»: insegnerebbe un segnale sbagliato; la spia della cintura (707) solo nel tema delle cinture; gli altri temi di studio restano senza figura, in Aula ci sono le scene. (b) Casco a 40 domande tenuto in un tema solo (obbligo e uso si mescolano nei due codici). (c) art. 171 c. 2: lo snapshot Normattiva ha «un ... trasportato» (la norma dice «minore»): la claim si ferma alla sanzione, la responsabilità del conducente per il trasportato non è detta. (d) Punti della patente tolti a chi non usa il casco (domanda 97082, V): scritto come condotta senza claim (la tabella del 126-bis non è nello snapshot). Dubbi: tutta la cura del casco, airbag, poggiatesta e indumenti da moto sono condotta/funzionamento ricavati dalle risposte del banco.
  - **Miniature mai vuote (regola di Tiziano, 19/12)**: dove il banco non ha una figura, la miniatura del tema è il fotogramma fermo di una scena di Aula (`SceneStill`, `lib/aula/topic-covers.ts`: scelta per slug in `CHOSEN`, altrimenti la scena della prima slide che copre i codici del tema; inquadratura `coverView`). Scene solo-miniatura (`coverOnly`) in `lib/aula/scene-data-covers.ts`: tachimetro e cartelli dei limiti per l'11, il casco per il 19. Applicato a 11, 19, 20; il 18 ha già le spie. Il test `topic-covers.test.ts` fallisce se un tema con lezione di studio resta senza figura né scena: vale anche per gli argomenti dell'altro terminale. Catture in `/tmp/hiro-anteprime/aula-lezioni/fase7/miniature/`.
  - **Argomento 20 «Patenti di guida, punti e documenti» su staging insieme alle miniature** (merge c3c312e1 con gli argomenti 8 e 9 dell'altro terminale, unione su capitoli, scene, test e catalogo fonti; build READY, 191 fonti caricate e 9 temi pubblicati sul DB di staging, QA 1440 pulito su Aula (43 schermate) e sala quiz, miniature controllate in sala quiz per 11, 19 e 20; catture in `/tmp/hiro-anteprime/aula-lezioni/fase7/ch20/staging/`, postazione revocata; in sala quiz si chiama «Patenti di guida»; dubbi di contenuto approvati da Hiro): 9 temi (`topics/ch20.json`), 17 fonti nuove (CdS 93, 100, 115–130 circa: catalogo ricostruito per unione, 185 voci). Studio **9/9 passano** col verificatore (tutti al 100% delle domande). Aula `ch20.json`: 17 slide, 39 claims, **passa 54/54**. Tavole nuove `licence` (tessera rosa con categorie accese, punti, anni, rimorchio, timbro; vista «documenti» con carta di circolazione, assicurazione, patente e targa che si accendono da tenui) e `speedo` (tachimetro e cartelli dei limiti); scene `scena:20-*` in `lib/aula/scene-data-20.ts`. Decisioni: (a) la tabella dei punti del 126-bis non è nello snapshot: i punti per infrazione e il raddoppio per i neopatentati sono scritti come condotta, senza claim; (b) mancano anche gli artt. 213, 193 e 120: condotta; (c) «rifare l'esame» dopo ogni revoca (art. 130 c. 2: nuova patente per esame); (d) il «codice 96» non è scritto nella norma: si dice «apposito codice europeo»; (e) le claim dei quadricicli tengono la variante dei 50 cm³. Test di «Riprendi» spostati su un argomento finto (99): il 20 ora ha la lezione in aula.
  - Dubbi sui contenuti (frasi senza norma diretta, scritte come condotta/funzionamento): colori delle spie e dei catadiottri, luce bianca della targa, «gialle o arancioni di solito» per retronebbia e sbrinatore, «anabbaglianti anche con illuminazione pubblica» (dedotto dall'art. 153 c. 1), le frecce non si usano in curva/tornanti.
  - **Argomento 21 «Prevenire gli incidenti» pronto in locale (19/12)**: 7 temi (`topics/ch21.json`, 126 domande), nessuna fonte nuova. Studio **7/7 passano** col verificatore, tutti al 100% delle domande. Aula `ch21.json`: 16 slide, 39 claims, **passa 53/53**, 7 scene animate (una per tema, regola di Tiziano del 19/12: 3–6 scene per argomento dove movimento o sequenza spiegano meglio): `21-distanza`, `21-pioggia`, `21-neve`, `21-nebbia`, `21-incidente`, `21-portiera`, `21-rotaie`, col tempo nuovo sulla pianta (`weather`). Decisioni: (a) quasi tutto il tema è condotta (cause di incidenti, aquaplaning, guida su neve, gallerie, rotaie): claims solo su artt. 6, 141, 149, 152, 153, 157, 161, 162, 189 e Reg. 85, 88, 93, 122, 135; (b) il triangolo si presenta con le sue condizioni (fuori dai centri abitati, quando chi arriva da dietro non ti vede), la scena lo mette dopo una curva; (c) il banco non ha la figura del triangolo: tolto il pannello «incidente» (il verificatore boccia la sua spiegazione), la miniatura del tema è la spia delle quattro frecce; (d) motocicli con anabbaglianti «anche nei centri abitati» (art. 152): «di giorno» resta una deduzione nel testo.
  - **Argomento 22 «Idoneità alla guida e primo soccorso» pronto in locale (19/12)**: 7 temi (`topics/ch22.json`, 141 domande), 2 fonti nuove (CdS 186-bis, 187; il codice penale non è un tipo di fonte). Studio **7/7 passano** col verificatore, tutti al 100%. Aula `ch22.json`: 15 slide, 13 claims, **passa 26/26**, 6 scene: `22-riflessi`, `22-piazzola` (piante, `endStopped`), `22-shock`, `22-emorragia`, `22-incosciente`, `22-torace` (tavola nuova `patient`). Decisioni: (a) primo soccorso tutto condotta, l'unica claim è l'art. 189 c. 1 con le sue condizioni (incidente ricollegabile al tuo comportamento); «soccorrere è obbligatorio per legge» detto come condotta; in Aula le slide di primo soccorso hanno titoli sull'assistenza e la condotta sta nei passi delle scene; (b) programma d'esame 2.1.5 per la B (il 4.1.4 è per C e D); (c) obbligo di lenti col codice 01 senza fonte salvata: condotta; (d) bicicletta in ebbrezza: «chiunque guida» dell'art. 186, la bici è una deduzione nel testo; (e) miniature: i temi senza figura usano le scene (droghe e alcol condividono `22-riflessi`).
  - **21 e 22 su staging (19/12)**: merge 6371ce6e con gli argomenti 10 e 12 dell'altro terminale (unione su capitoli, scene, segnali `sosta-*` + `triangolo`, test, catalogo 198 fonti), 1937 test verdi, build Vercel success, 198 fonti caricate, 14 temi pubblicati v1, QA 1440 pulito (Aula 21 e 22, sala quiz pioggia e shock, miniature presenti per tutti i 14 temi). Postazione revocata. Da migliorare: le miniature delle scene del 22 sono inquadrate larghe (`coverView` da aggiungere col 23).
  - **Argomento 23 «Responsabilità e assicurazione» pronto in locale (19/12)**: 6 temi (`topics/ch23.json`, 145 domande; «Attenzione alla guida» da sola ha 54 domande, un solo codice 23015), 2 fonti nuove (CdS 193, 222). Studio **6/6 passano**, tutti al 100%. Aula `ch23.json`: 14 slide, 18 claims, **passa 30/30**, 5 scene: `23-sguardo`, `23-incrocio`, `23-sinistro`, `23-pirata`, `23-certificato`. Decisioni: (a) codice civile e Codice delle assicurazioni non sono tipi di fonte: responsabilità di conducente e proprietario, massimali, bonus malus, risarcimento diretto, fondo di garanzia, polizze furto/incendio sono condotta; le slide relative hanno a schermo solo ciò che dicono le claims (obbligo art. 193, dati ai danneggiati art. 189), il resto sta nei passi delle scene; (b) miniature: penale usa `20-sospensione`, civile e massimali condividono `23-sinistro`; (c) dubbi da rileggere: messaggio col cellulare da fermi all'incrocio (art. 173 dice «durante la marcia», reso come condotta), frasi sul fondo per i minorenni.
  - **Miniature del 22 strette** (nota di Tiziano 19/12): `coverView` sul soggetto per le 6 scene, `cover` sul passo con le auto ferme per riflessi e piazzola. Le schede mezze vuote (`lessonCards`) le sistema l'altro terminale per tutti gli argomenti: qui non si tocca il componente.
  - **23: tolta la spiegazione sui conducenti minorenni dal fondo di garanzia** (Hiro, 19/12: senza fonte non si scrive); quella domanda resta al quiz del tema (12/13, passa).
  - **Argomento 24 «Consumi, rumore e inquinamento» pronto in locale (19/12)** (nel listato «Limitazione dei consumi»): 5 temi (`topics/ch24.json`, 103 domande), 4 fonti nuove (CdS 78, 103, 155, 185; il 103 non serve, commi sulla demolizione abrogati, tolto dal tema). Studio **5/5 passano** al 100%. Aula `ch24.json`: 11 slide, 13 claims, **passa 22/22**, 5 scene col fumo dallo scarico (`state.smoke`, nuovo): `24-andatura`, `24-motore-spento`, `24-fumo-scuro`, `24-rifiuti`, `24-rumore` (miniatura). Regola applicata: senza fonte niente spiegazioni dedotte (tolto «(gli abbaglianti)»); consigli tecnici come condotta presa dalle domande.
  - **23 e 24 su staging (19/12)**: merge dbf42244 con gli argomenti 13, 15, 16, 17 dell'altro terminale (unione su capitoli, scene, test, piano), 2020 test verdi, build Vercel success, 210 fonti caricate, 11 temi pubblicati v1, QA 1440 pulito (Aula 23 e 24, sala quiz «Attenzione alla guida» e «Rumore dei veicoli», miniature presenti per tutti gli 11 temi). Postazione revocata.
- **Prossimo passo (fase 7)**: argomento 25 «Elementi costitutivi del veicolo importanti per la sicurezza».
- **Prossimo passo**: fase 5, argomenti 1, 3 e 4 fatti e su staging; 5, 6 e 7 su staging; 8 e 9 su staging (merge 0309f28c con l'argomento 19 dell'altro terminale, 24 temi pubblicati, QA 1440 pulito); 10 su staging (merge a4036e7e con l'argomento 20 e le miniature dai fotogrammi delle scene dell'altro terminale; i temi 5–10 hanno tutti una figura, il test delle miniature passa; ripristinati gli snapshot reg-art-176/178 tolti per errore nel commit del 9). Fase 6: 12 su staging (06f577d7, 6 temi pubblicati, QA 1440 pulito); 13 pronto in locale (5 scene); 15 pronto in locale (5 scene); 16 pronto in locale (3 scene); secondo passaggio fatto; 17 pronto in locale (3 scene). Fase 6 completa in locale: prossimo passo = ship unico su staging (13, 15, 16, 17 + secondo passaggio) dopo HIRO_PRONTO_SHIP e il via, poi il secondo passaggio scene su 3, 4, 7, 8, 9, 10, 12 e UN ship unico (12, 13, 15, 16, 17) stanotte in autonomia (ordine di Tiziano 18/12). La fase 7 (18–25) la fa l'altro terminale in `reglo-worktrees/aula-lezioni-fase7`: un ship alla volta, conflitti sui file comuni tenendo le voci di tutti e due. Lo stesso metodo, un argomento alla volta e su TUTTA la piattaforma web nello stesso lotto (regola di Tiziano): (1) temi e fonti (`content/quiz-theory/topics/chNN.json`, `sources/`), (2) lezione di studio studio-v2 con `sign.explanation` e gate (`scripts/quiz-theory/gate.ts`) con le guide 008, (3) lezione in aula `content/aula-lezioni/chNN.json` + gate `scripts/aula-lezioni/gate.ts` + scene nuove dove spiegano meglio (criterio di qualità), (4) acceso in `AULA_LESSON_CHAPTERS` e in `lesson-registry.ts`, (5) `publish-from-files.ts --chapters N` su staging, ship, QA 1440 (controlla anche le miniature dei temi in sala quiz: un tema senza figure ha la card vuota). Prod delle fasi 3–4 solo con l'ok di Tiziano: contare le copie personalizzate in prod (sola lettura), deploy del codice, `publish-from-files.ts --chapters 2,11,14` su `.env.prod` (prima a secco, poi `--apply`).
- **Pulizia fatta** (18/12): postazioni di prova «Anteprime piano 008» revocate (`revokedAt`) su dev (e7a8c93f…) e staging (ede1c578…), con le loro poche sessioni TOPIC anonime di prova; dev server :3637 spento.
- **Metodo che ha funzionato** (per le fasi 5–7): guide di scrittura in `plans/quiz/008-guida-lezione-di-studio.md` e `008-guida-lezione-in-aula.md` (scritte per l'argomento 2: per gli altri si cambiano argomento e scaletta): citazioni con il verbo che regge la regola, claim mai più larga della citazione, frasi senza norma come condotta e non come obbligo.
- **Decisioni**:
  - lezione di studio riscritta, lezione in aula separata;
  - lezione in aula = solo slide, niente testo per il docente;
  - lezione di studio impaginata «a passi» (B), una sezione per schermata;
  - nessun tetto rigido di slide;
  - gate al 90% sulla lezione di studio; sulla lezione in aula solo famiglie coperte e frasi sostenute dalle fonti (con le sole slide una soglia di copertura non ha senso);
  - file nel repo uguali per tutti;
  - SVG rimandati, si usano le GIF;
  - spiegazione di una frase per ogni segnale (`sign.explanation`), anche argomento 2;
  - anteprime e catture solo a 1440 px (decisione 15);
  - builder non toccato;
  - niente API a pagamento, solo `claude -p` in abbonamento;
  - nelle anteprime le scene nuove usano lo stesso linguaggio delle scene di oggi (tavola grigia, auto rossa con alone, passi numerati).
- **File toccati**: piano; fase 4: `lib/aula/{lesson-chapters,lesson-registry,live-presentation,lesson-content,resume,decks,scenes,scene-data-2-road}.ts`, `components/aula-v2/{SlideView,Present,Scene}.tsx`, `aula.module.css`, `app/[locale]/aula/presenta/[n]/page.tsx`, `content/aula-lezioni/ch02.json` e `reports/ch02.json`, test `tests/unit/aula/{lesson-registry,resume}.test.ts`, `docs/features/reglo-aula.md`; fase 3: `components/sala-quiz/{Theory.tsx,api.ts,Schede.tsx,sala.module.css}`, `components/aula-v2/Topic.tsx`, `lib/autoscuole/quiz-theory-{resolve,service}.ts`, `scripts/quiz-theory/publish-from-files.ts`, `tests/unit/autoscuole/quiz-theory-resolve.test.ts`, `docs/features/quiz-theory.md`; prima: `lib/autoscuole/quiz-theory-blocks.ts`; `content/quiz-theory/drafts/*` e `reports/*` (argomenti 2, 11, 14); `content/aula-lezioni/ch11.json`, `ch14.json` e `reports/`; `scripts/aula-lezioni/preview/aula.html`, `sheet.js`; guide 008; `lib/aula/lesson-content.ts`; `lib/autoscuole/quiz-theory-gate.ts`, `quiz-theory-text.ts`; `scripts/aula-lezioni/{gate,preview}.ts` e `preview/`; `scripts/quiz-theory/{gate,pack}.ts`; `content/quiz-theory/drafts/*` e `reports/*` (argomento 2); `content/aula-lezioni/ch02.json` e `reports/`; test `tests/unit/aula/lesson-content.test.ts`, `tests/unit/autoscuole/quiz-theory-{gate,text}.test.ts`; `docs/features/quiz-theory.md`.
