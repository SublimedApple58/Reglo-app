# Guida: lezione in aula dell'argomento 2 «Segnali di pericolo» (piano 008, passo 1c)

Worktree: `/Users/tizianodifelice/Developer/reglo/reglo-worktrees/aula-lezioni`. Leggi nel piano `plans/quiz/008-aula-lezioni-in-aula.md` le «Decisioni di Tiziano» (1–9), la sezione (b) «Il nuovo formato: lezione in aula» e la tabella (c) «Esempio: Segnali di pericolo». La tabella è la scaletta da seguire.

## Cosa produci
Un solo file: `content/aula-lezioni/ch02.json`, valido per lo schema `aulaLessonSchema` di `lib/aula/lesson-content.ts` (leggilo: campi, limiti, controlli di `checkAulaLesson`).

- **Solo slide**: niente testo per il docente, niente voce (decisione 6).
- **Forma**: copertina (`cover`) → «Come li riconosci» (`concept`) → «Dove li trovi» (`concept`) → una slide `family` per famiglia di casi (tabella c, righe 4–11) → «Le 3 cose da ricordare» (`recap`) → «Quiz in classe» (`quiz`). Circa 13 slide; puoi andare un po' oltre se una slide in più ha davvero senso, mai un dump.
- **A schermo**: `title` di 2–6 parole; poi `text` (al massimo 2 righe, circa 20 parole) OPPURE `points` (fino a 3 punti da 3–6 parole). Le figure sono protagoniste: `figures` fino a 4 segnali (`{ "r2Key": "quiz/images/NNN.gif", "name": "…" }`), presi dai blocchi `sign` delle lezioni di studio dei temi (`content/quiz-theory/drafts/*.json`).
- **Slide già approvate da Tiziano**, da tenere così:
  - «Come li riconosci»: «Triangolo con la punta in alto. Il disegno dentro dice qual è il pericolo.», figure Dosso (002), Curva a destra (004), Strada sdrucciolevole (024);
  - «Dove li trovi»: «Prima del pericolo, quando ancora non si vede.» (nell'anteprima era animata: per ora metti le figure dei pannelli distanza/estesa, 901 e 902);
  - «Quanto manca ai binari»: «Passaggio a livello senza barriere.» con i pannelli distanziometrici (013) e le croci (010, 011) (anche questa era animata).
- **Scene animate che esistono già** (campo `scene`): `quiz/images/008.gif` (passaggio a livello) e `quiz/images/029.gif` (rotatoria). Usale nella slide giusta. Non inventare altre chiavi di scena.
- **`codes`**: ogni slide `family` elenca i codici del listato che spiega. TUTTI i codici dell'argomento devono stare in almeno una slide (il gate lo controlla). I codici per tema sono in `content/quiz-theory/topics/ch02.json`.
- **`claims`**: ogni slide `concept`, `family` e `recap` ha almeno una affermazione con fonte. Riusa le claims già scritte nelle lezioni di studio dei temi (stesso `text`, `source`, `ref`, `quote`; cambia solo l'`id` se serve per evitare doppioni). Quelle lezioni stanno passando il gate in questo momento. Ogni claim deve essere usata da almeno una slide. La slide NON deve dire più delle sue claims: un verificatore lo controlla (es. «150 m» a schermo richiede la claim sui 150 m).
- Le trappole minori dei quiz non vanno in slide: le copre il «Quiz in classe».
- Tono: frasi brevi, verbi d'azione, si parla all'allievo.

## Controllo
`npx tsx scripts/aula-lezioni/gate.ts --chapter 2 --no-verifier` deve finire senza errori, tranne «verificatore non eseguito». Gli avvisi (parole, titoli) vanno risolti dove puoi. NON lanciare il verificatore (lo lancio io), niente git, niente API a pagamento, niente DB. Non leggere le spiegazioni di terzi (`QuizHint`).

## Cosa mi riporti
Elenco delle slide (numero, tipo, titolo, testo o punti a schermo, figure o scena), quante claims, esito del controllo, e qualsiasi scelta su cui hai avuto dubbi.
