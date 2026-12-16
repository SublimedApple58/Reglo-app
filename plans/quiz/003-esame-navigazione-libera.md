# REG-977 — Sala quiz web: simulazione d'esame a navigazione libera

Obiettivo: nella simulazione d'esame (EXAM) e nelle schede d'esame (SCHEDA_ESAME) della sala quiz web
si va avanti e indietro tra le domande, si cambia risposta fino a «Consegna», a tempo scaduto si consegna da sé.
Come all'esame vero. Timer invariato.

## Fasi

1. **Backend: risposta d'esame sovrascrivibile** — `answerQuiz` con opzione `allowChange` (passata solo dalla rotta
   sala quiz, l'app resta com'è): per EXAM/SCHEDA_ESAME aggiorna la risposta già data invece di crearne un'altra,
   corregge giuste/sbagliate per differenza, statistiche per domanda senza contare due volte, niente chiusura
   anticipata alla 4ª sbagliata. Alla consegna le domande senza risposta contano come errori per «superato».
2. **Anteprime UI** — griglia numerata cliccabile, piede con Indietro / Avanti / Consegna, foglio di conferma;
   1440×900, 1366×768, 1280×720 in /tmp/hiro-anteprime/reg-977/. Stop per l'ok.
3. **Web: Quiz.tsx + CSS** — dall'anteprima approvata, una richiesta alla volta per domanda, attesa delle
   risposte in volo prima della consegna, tastiera.
4. **Verifica e doc** — typecheck, lint, prova con Playwright sul dev (un solo server, spento a fine),
   `docs/features/sala-quiz.md`.

## Stato
- Fatto:
  - Fase 1 backend: `answerQuiz(actor, input, { allowChange })` (solo rotta sala quiz) sovrascrive la risposta d'esame,
    niente chiusura alla 4ª; `completeQuiz` vuote = errori (web e app). Verificato sul DB dev: una riga per domanda,
    conti allineati anche cambiando risposta.
  - Fase 2 anteprime approvate (16/12) con due scelte di Tiziano: «Consegna» solo all'ultima domanda o a risposte
    complete; griglia con risposta = pieno `--ink` #222 numero bianco (NIENTE lime, correzione successiva),
    senza = bianco bordo tenue, corrente = bordo 2px (con risposta: anello esterno distanziato).
  - Fase 3 UI: `Quiz.tsx`, `sala.module.css` (via `.segbar`, nuovi `.examDots/.examDot/.answered/.navBtn/.missingList`),
    `Result.tsx` («N errori e M senza risposta» all'esame). e2e `sala-quiz.auth.spec.ts` aggiornato.
  - Fase 4: tsc + lint ok; Playwright locale su DB dev a 1440×900, 1366×768, 1280×720: niente scroll, griglia
    su una riga, foglio, consegna, tastiera, esercitazione invariata. Dev server spento, DB dev pulito.
    Doc: `docs/features/sala-quiz.md`, `docs/features/quiz-theory.md`.
- In corso: ship su staging + verifica + catture dalla UI vera.
- Prossimo passo: dopo l'ok di Tiziano sulle catture staging → produzione (merge main, niente migrazioni, niente job).
- Decisioni (Tiziano, 16/12):
  1. Web: niente chiusura alla 4ª sbagliata in EXAM, esito solo alla consegna.
  2. Domande senza risposta = errori per «superato», web e telefono. `passed` è salvato alla consegna e nessuno lo
     ricalcola → le sessioni passate non cambiano.
  3. Tastiera all'esame: V/F risposta, ←/→ navigazione, Invio = Avanti (all'ultima non consegna).
  4. La riga «L'ultima: …» della home sala quiz resta com'era (conta anche esami dell'app chiusi alla 4ª, dove
     «senza risposta» sarebbe rumore).
- File toccati: `lib/autoscuole/quiz-service.ts`, `app/api/sala-quiz/[...path]/route.ts`,
  `components/sala-quiz/{Quiz.tsx,Result.tsx,sala.module.css}`, `tests/e2e/sala-quiz.auth.spec.ts`, doc sopra.
- Nessuna migrazione. App mobile: nessun codice cambiato (solo la regola di `completeQuiz` lato server).
