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

## Argomenti 11 e 14 (fase 2, 18/12)
Stesse regole; cambiano file (`content/aula-lezioni/ch11.json`, `ch14.json`), codici (`content/quiz-theory/topics/ch11.json`, `ch14.json`) e scaletta. Le claims si riusano dalle lezioni di studio dei temi già riscritte (`content/quiz-theory/drafts/*.json` con `chapterNumber` 11 o 14, `format: "studio-v2"`). Decisioni del pilota: le slide dicono solo ciò che le fonti dicono alla lettera; i fatti senza norma non vanno a schermo come obblighi.

### Scaletta argomento 11 «Limiti di velocità» (circa 10–12 slide)
1. `cover`; 2. `concept` «Il limite è un massimo»: la velocità la regoli tu (strada, traffico, veicolo, visibilità); 3. `family` «Quando rallenti o ti fermi» (scena `scena:11-pallone`); 4. `family` «I limiti per strada» (autostrada, extraurbane principali e secondarie, centri abitati; pioggia/neve); 5. `family` «Rimorchi e veicoli pesanti»; 6. `family` «Neopatentati»; 7. `family` «Agli incroci» (scena `scena:11-precedenza`); 8. `family` «Discese e passaggi a livello»; poi `recap` e `quiz`. Una slide in più solo se una famiglia è troppo carica (es. i limiti per strada su due slide).

### Scaletta argomento 14 «Precedenza agli incroci» (circa 12–15 slide)
1. `cover`; 2. `concept` «La regola: chi viene da destra»; 3. `concept` «Svoltare a sinistra»; poi `family` per tema: incroci a tre strade, a quattro strade, a cinque o più strade, con il tram, con i segnali (stop, dare precedenza), con lo spartitraffico, autobus/filobus/mezzi pesanti; poi `recap` e `quiz`.
- Qui le figure protagoniste sono gli incroci del banco: `figures` con `quiz/images/NNN.gif` e un `name` breve («Incrocio a T, A svolta a sinistra»). Le scene animate di Aula esistono per queste figure: `scene: "quiz/images/NNN.gif"` con NNN tra 604 606 607 608 610 613 615 616 617 618 620 631 632 633 634 636 637 639 640 642 643 644 646 647 648 650 651 652 655 659 660 661 662 663 664. Una scena per slide `family`, scelta tra le figure usate dalla lezione di studio del tema.
