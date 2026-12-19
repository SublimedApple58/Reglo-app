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
- **In corso**: fase 2, già preparato e non committato: `lib/quiz/figure-trim.json`, `scripts/quiz/figure-trim.py`, `components/sala-quiz/QuizFigure.tsx`.
- **Prossimo passo**: usare `QuizFigure` nelle caselle dei segnali e nelle figure della sala quiz (`Theory.tsx`) e di Aula (`SlideView.tsx` figure e schede, riquadro `sceneFigure` di `Scene.tsx`), aggiornare i selettori CSS `img` → `img, svg`; poi le miniature doppie e grigie.
- **Da verificare alla fase 4**: la correzione della coda (ch15 12) con una nuova build; «Riguarda» sotto il bordo dopo lo scorrimento dei passi di fase 7.
- **Decisioni**:
  - la correzione sta nel motore (`SceneView` + `scene-motion.ts`), non nei dati;
  - le catture «prima» sono quelle del QA finale (`qa-finale/aula2`, staging);
  - il ritaglio del bianco delle GIF del ministero (tutte 250×250) si calcola una volta in `lib/quiz/figure-trim.json` da `scripts/quiz/figure-trim.py`, che legge solo le immagini di data/quiz-raw; la figura si inquadra con un SVG `viewBox`.
- **File toccati**: `components/aula-v2/Scene.tsx`, `lib/aula/scene-motion.ts`, `tests/unit/aula/scene-motion.test.ts`.
