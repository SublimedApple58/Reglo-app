# Piano 009 — Aula e sala quiz: difetti generali del QA finale

Obiettivo: risolvere nel motore delle scene e nei componenti (MAI nei file `scene-data-NN`, che sono di «Reglo Aula fase 7») i difetti generali del QA finale del 19/12 (`/tmp/hiro-anteprime/aula-lezioni/qa-finale/elenco.md`):
1. tavola vuota a fine scena (veicoli usciti);
2. passo 0 senza soggetto (veicoli non ancora entrati);
3. pillole/etichette tagliate dal bordo, «Riguarda» sotto il bordo;
4. figure del ministero con pannelli/scritte illeggibili (Aula e sala quiz);
5. miniature doppie (ch06, 07, 15, 16, 17) e quasi grigie (ch11, 18, 22, 23, 24) in sala quiz.
I casi che richiedono di cambiare i dati di una scena si elencano per l'altro terminale. Priorità: fluidità, movimenti morbidi. Branch `plan/aula-lezioni-in-aula`, worktree `reglo-worktrees/aula-lezioni`.

## Fasi
1. **Motore delle scene**: veicoli sempre dentro la tavola (all'inizio fermi al bordo d'ingresso, alla fine fermi al bordo d'uscita, chi viene raggiunto da un altro sullo stesso punto esce morbido); etichette tenute dentro i bordi; «Riguarda» sempre visibile. Test.
2. **Figure e miniature**: figure del ministero leggibili (misura minima / ingrandimento) in Aula e sala quiz; miniature doppie e grigie con una regola generale. Test.
3. **Difetti del motore segnalati da fase 7** (dettagli in `reglo-worktrees/aula-lezioni-fase7/plans/quiz/009-aula-qa-finale-scene.md`, righe 46-51): ch14 8/12 riquadro della figura sopra il triangolo di P (emptyCorner) e verso del triangolo; ch14 7/12 moto M sotto il cerchio della lettera; ch18 10/17 pallini delle frecce troppo piccoli; ch21 11/16 portiera senza disegno che si apre; ch22 12-13/15 mano e posizione semiseduta del ferito (`patient`).
4. **Verifica**: merge di origin/staging (tenendo lo scorrimento dei passi di fase 7), test, catture prima|dopo a 1440 a scena ferma sulle 50 scene in `/tmp/hiro-anteprime/aula-lezioni/qa-generali/`, elenco dei casi da passare all'altro terminale, HIRO_PRONTO_SHIP.

## Stato
- **Fatto**:
  - merge di origin/staging (argomento 25 e miniature 18-25 dell'altro terminale).
  - **Fase 1** (motore): `lib/aula/scene-motion.ts` (`sceneGoals`, `moversAt`) calcola per ogni veicolo il tratto in cui sta tutto dentro la tavola. Prima del via il veicolo aspetta al bordo d'ingresso: se in coda non starebbe tutto dentro, resta fuori. Alla fine resta fermo all'uscita; se un altro si ferma sullo stesso punto, esce dal quadro nello stesso passo. Il treno è escluso.
  - Nuovo componente `Pill`: la larghezza viene dal testo misurato e la pillola resta sempre dentro il quadro. Anche i pannelli dei segnali a bordo strada non escono più dal quadro.
  - Test `tests/unit/aula/scene-motion.test.ts`, su tutte le scene.
  - Catture con la build di produzione locale (`next start` :3637 con .env.staging e AUTH_TRUST_HOST): tavole vuote a fine scena da 50/77 a 0, etichette tagliate da 61 a 0, 0 errori in console. Fogli in `/tmp/hiro-anteprime/aula-lezioni/qa-generali/prima-dopo-NN.png`.
  - **Fase 1**: ricontrollato ch03 3 e ch21 14 (un passo in meno nelle catture «dopo»): erano artefatti di cattura. In entrambe le scene un passo cambia solo lo stato e dura 2,6 s, e lo script ripremeva «Avanti» troppo presto. Il motore non toglie il movimento a nessun passo, verificato su tutte le scene. Lo script ora aspetta 4,5 s prima di ripremere.
  - **Fase 2** (figure e miniature):
    - `QuizFigure` inquadra le GIF del ministero sul disegno, in sala quiz (caselle dei segnali, figure, foglio del segnale, miniature) e in Aula (figure delle slide, riquadro della figura nella scena).
    - Figure composte (disegno sotto il 60% del GIF, 101 su 353): casella larga due colonne 5:3 in sala quiz e più larga in Aula.
    - Il foglio del segnale toccato passa da 220 a 340 px.
    - Miniature: `distinctTopicCovers` dà a ogni tema la prima figura non ancora usata nell'argomento, altrimenti la sua scena. Le miniature-scena senza `coverView` si stringono sul soggetto del passo (`autoCoverView` in `Scene.tsx`).
- **Fatto, fase 3** (catture in `/tmp/hiro-anteprime/aula-lezioni/qa-generali/f3/` e `sala3/`):
  - ch14 8: i triangoli puntano verso chi arriva e la figura evita i segnali (`giveSigns` in `scene-geometry`).
  - ch14 7: la lettera dei veicoli piccoli sta di lato (`tagOffset`).
  - ch18 10: frecce più grandi, con alone.
  - ch21 11: portiera che si apre (`doorOf`: una persona che parte da dentro un'auto).
  - ch22: mano di chi soccorre e zaino allineato al busto.
  - ch02: figura più stretta sulla rotatoria (`sceneFigCompact`).
  - ch19: pantaloni protettivi insieme alla giacca.
  - ch22 13: collo, la testa resta attaccata al busto sollevato.
  - Sala quiz ch03: gli intervalli («8-20») non vanno più a capo sul trattino (`keepRanges` in `Theory.tsx`, nel componente, niente DB).
  - Sala quiz ch16 t06 «BUS»: lo risolve la figura inquadrata della fase 2, da verificare nella cattura.
  - Sala quiz ch22: «Se l'incidente è legato a come guidavi…» resta solo in «Ferite, emorragie e occhi»; riscritte le aperture di `shock-e-incoscienza` e `fratture-torace-e-ustioni` (bozze). Gate su dev in corso, poi `publish-from-files.ts --topic` su staging; prod solo al via.
- **Fase 3, altro**: pillole mai sovrapposte (`lib/aula/scene-pills.ts`, si sposta solo 22-incosciente); soccorritore intero inginocchiato dietro al ferito (`Rescuer`: corpo dietro, braccio col gomito e mano sopra), in emorragia e incosciente; figure della sala quiz a tutta colonna (max 560×440). Gate dei due temi del ch22 passato su dev (31/31 e 21/21, `claude -p` in abbonamento) e pubblicato su staging (backup in `.claude-backups/piano008-publish-…T0449` e `…T0450`).
- **Fatto, fase 4** (19/12):
  - Merge di origin/staging (ced5313d, con 25eaa4f7 della fase 7), senza conflitti. `ALL` ha 29 voci, nessun SignGlyph doppio, `AULA_LESSON_CHAPTERS` va da 1 a 25.
  - Typecheck e lint puliti. Test unit 2698/2699: fallisce solo portal-variant, che rilanciato da solo passa 7/7.
  - Catture con la build di produzione locale, argomenti 1-25, in `/tmp/hiro-anteprime/aula-lezioni/qa-generali/finale/`.
    - Aula: 810 stati; 0 errori in console, 0 etichette tagliate, 0/85 tavole vuote a fine scena.
    - Sala quiz: 0 errori.
    - «FIGURA_SENZA_IMMAGINE» e «MINIATURA_VUOTA» sono falsi allarmi: lo script cerca `img`, ma ora la figura è `svg.qfig`. Ricontrollato a occhio.
  - Fogli prima|dopo: Aula `finale/prima-dopo-01..11.png` (55 scene), sala quiz `finale/sala-prima-dopo-01..06.png`.
  - Postazione di staging revocata, server :3637 spento.
- **Fatto, ship su staging** (19/12): 2047ee9e pushato su staging in fast-forward. Deploy Vercel riuscito. Controllo a 1440 su staging.reglo.it, foto in `/tmp/hiro-anteprime/aula-lezioni/qa-generali/staging/`: ch22 Aula 37 stati, nessun errore, soccorritore a posto; sala quiz ch16 t06 con la figura BUS larga, ch22 a posto. Postazione temporanea revocata.
- **Fatto, produzione** (19/12, via di Hiro, autorizzata da Tiziano):
  - main = staging = 5c552291, merge di staging senza squash. Nessuna migrazione. Deploy Vercel di produzione riuscito.
  - Teoria in prod: backup delle fonti in `~/Developer/reglo/backups/quiz-theory-source-prod-20261219T0737.json`. Poi `fetch-sources.ts --db` dai file (46 → 210 fonti, le 46 già presenti erano uguali).
  - Pubblicazione: `publish-from-files.ts --chapters 1..25 --apply`, 229 temi (202 prima versione, 27 nuove versioni dei temi vecchi). Backup in `~/Developer/reglo/backups/quiz-theory-publish-prod-20261219T0738/`. Rilanciata, dà 229 già a posto.
  - Sala quiz in prod ch16 e ch22 a 1440 con postazione temporanea (creata e poi cancellata), foto in `/tmp/hiro-anteprime/aula-lezioni/qa-generali/prod/sala/`.
  - Aula in prod: non c'è un account di prova, il controllo con login lo fa Tiziano.
- **Prossimo passo**: niente; resta il controllo di Aula in prod da parte di Tiziano.
- **Fase 3, aggiunte di Hiro (19/12)**:
  - ch02 14/17: il riquadro della figura copre la rotatoria.
  - ch19: le gambe del motociclista restano grigie.
  - Testi della sala quiz nel database:
    - didascalie spezzate nel ch03;
    - «BUS» illeggibile nel ch16;
    - la stessa frase che apre tre introduzioni nel ch22.
  - I testi si correggono su staging con lo stesso script e flusso della pubblicazione; in prod solo al via per la produzione.
- **Da passare a fase 7 (servono dati)**: ch17 «Traino di un veicolo in avaria» (figura 302 come «Sistemare il carico») e «Rimorchio: regole…» (070 come «Guidare con il rimorchio»). Hanno una sola figura e nessuna scena: serve una scena o una figura in più.
- **Verificato alla fase 4**: coda del ch15 12 e «Riguarda» dentro la pagina (0 etichette tagliate).
- **Decisioni**:
  - la correzione sta nel motore (`SceneView` + `scene-motion.ts`), non nei dati;
  - le catture «prima» sono quelle del QA finale (`qa-finale/aula2`, staging);
  - il ritaglio del bianco delle GIF del ministero (tutte 250×250) si calcola una volta in `lib/quiz/figure-trim.json` da `scripts/quiz/figure-trim.py`, che legge solo le immagini di data/quiz-raw; la figura si inquadra con un SVG `viewBox`.
- **File toccati**: `components/aula-v2/Scene.tsx`, `lib/aula/scene-motion.ts`, `tests/unit/aula/scene-motion.test.ts`; fase 2: `components/sala-quiz/QuizFigure.tsx`, `components/sala-quiz/Theory.tsx`, `components/sala-quiz/sala.module.css`, `components/aula-v2/SlideView.tsx`, `components/aula-v2/aula.module.css`, `lib/quiz/figure-trim.json`, `scripts/quiz/figure-trim.py`, `lib/aula/topic-covers.ts`, `lib/autoscuole/quiz-theory-service.ts`, `tests/unit/aula/topic-covers.test.ts`.
