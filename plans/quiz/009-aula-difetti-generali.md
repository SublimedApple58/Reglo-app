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
- **Fatto**: merge di origin/staging (8d923e0c, argomento 25 e miniature 18-25 dell'altro terminale).
- **In corso**: fase 1.
- **Prossimo passo**: in `components/aula-v2/Scene.tsx` calcolare per ogni veicolo il tratto in cui sta tutto dentro il quadro e usarlo come inizio/fine dei movimenti.
- **Decisioni**: ritaglio del bianco delle GIF del ministero (tutte 250×250) calcolato una volta in `lib/quiz/figure-trim.json` da `scripts/quiz/figure-trim.py` (solo immagini di data/quiz-raw), poi inquadrato con un SVG `viewBox` in Aula e sala quiz.
- **Altre decisioni**: la correzione è nel motore (`SceneView`), non nei dati; le catture «prima» sono quelle del QA finale (`qa-finale/aula2`, staging).
- **File toccati**: —
