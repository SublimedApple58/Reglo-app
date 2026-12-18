# Guida: lezione di studio «studio-v2» (piano 008, argomento 2 Segnali di pericolo)

Lavori nel worktree `/Users/tizianodifelice/Developer/reglo/reglo-worktrees/aula-lezioni` (branch `plan/aula-lezioni-in-aula`). Il piano completo è `plans/quiz/008-aula-lezioni-in-aula.md`: leggi le sezioni «Decisioni di Tiziano» e «La lezione di studio riscritta».

## Cosa devi fare
Riscrivere i temi assegnati, uno per uno, sovrascrivendo `content/quiz-theory/drafts/<slug>.json`. Prima di sovrascrivere leggi la bozza attuale: è testo nostro (REG-978), già verificato sulle fonti. Prendine fatti, segnali e fonti, ma non il tono: oggi è un collage di citazioni lungo ~10.000 caratteri. Ora deve essere una lezione discorsiva per un ragazzo di 18 anni, di circa 1.500–2.500 caratteri.

## Da dove prendi i contenuti (e da dove MAI)
- Domande ministeriali e fonti del tema: `DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/pack.ts --topic <slug>`. Stampa le domande in vigore con la risposta V/F e il testo di legge salvato. Leggilo tutto, conviene salvarlo in un file.
- Bozza attuale del tema: `content/quiz-theory/drafts/<slug>.json`.
- MAI le spiegazioni di terzi (`QuizHint`, tabella nel DB, cartella `data/quiz-raw`), né manuali o siti. MAI API a pagamento.

## Forma del file (JSON)
```json
{
  "topicSlug": "<slug>",            // invariato
  "chapterNumber": 2,
  "title": "<titolo attuale>",      // invariato
  "generatedBy": "pipeline:claude-opus-5-5/studio-v2",
  "inputs": "<una riga: fonti e codici usati; nessuna spiegazione di terzi>",
  "basis": "law",                   // come nella bozza attuale
  "programRefs": [ ... ],           // copiali dalla bozza attuale
  "format": "studio-v2",
  "claims": [
    { "id": "pl-barriere-chiuse", "text": "Se le barriere sono chiuse o si stanno chiudendo non si attraversano i binari.", "source": "cds-art-147", "ref": "art. 147 c. 2", "quote": "<pezzo COPIATO LETTERALMENTE dal testo della fonte>" }
  ],
  "blocks": [ ... ]
}
```
### Blocchi, in quest'ordine
1. Uno o più `{"type":"text","text":"…"}` d'apertura: cosa sono e perché contano, con i loro segnali (`sign`). È il primo passo, sotto il titolo del tema.
2. Da 1 a 4 sezioni: `{"type":"heading","text":"Con le barriere"}` seguito da `text` (e `sign` se servono). Ogni titolo apre una schermata dell'app, quindi titoli di 2–5 parole, concreti.
3. L'ultima sezione è sempre `{"type":"heading","text":"Ricorda"}` + UN solo `{"type":"bullets","items":[…]}` da 2 a 4 punti brevi (le cose che fanno sbagliare di più).
- `{"type":"sign","r2Key":"quiz/images/NNN.gif","name":"Nome del segnale"}`: riusa quelli della bozza attuale (stesse chiavi), puoi aggiungere quelli delle figure delle domande.
- Limiti: ogni `text` al massimo 400 caratteri (spezza in più blocchi `text`, uno per paragrafo); ogni punto di `bullets` al massimo 300; da 2 a 6 titoli in tutto contando «Ricorda».
- Vietati: `rule` (le fonti ora stanno in `claims`), `quizTrap`, `quizRef`. Niente «Attenzione nei quiz».

## Come si scrive
- Si parla all'allievo: «tu», frasi brevi, verbi d'azione («Rallenta», «Guarda a destra»). Prima cosa vedi e cosa fai, poi il perché, poi un esempio di strada vera.
- Niente articoli di legge nel testo, niente elenchi di eccezioni messe in fila: chi studia deve capire, non memorizzare.
- Le trappole dei quiz entrano nel testo solo quando sono un concetto vero (es. distanza ≠ estesa, il disegno dice da che parte gira la PRIMA curva). Le trappole minori le copre il quiz del tema.
- Esempio di tono approvato da Tiziano (tema «Passaggi a livello»):
  > Il passaggio a livello è il punto in cui la strada attraversa la ferrovia. Ci sono due segnali che lo annunciano, di norma 150 metri prima: uno quando ci sono le barriere o le semibarriere, l'altro, con il treno a vapore, quando non ci sono.
  >
  > ## Con le barriere
  > Qui la chiusura la vedi arrivare. Con le barriere può esserci una luce rossa fissa; con le semibarriere ci sono due luci rosse che lampeggiano, una dopo l'altra. A volte suona anche un avvisatore acustico.
  > La regola è semplice: se le barriere sono chiuse, si stanno chiudendo o si stanno riaprendo, o se le luci o il suono sono in funzione, non entri sui binari. Ti fermi e aspetti.
  >
  > ## Ricorda
  > - Vicino al passaggio a livello rallenta sempre, non solo con la nebbia.
  > - Sui binari e vicino ai binari non puoi né fermarti né sostare.

## Le affermazioni con fonte (`claims`)
- Ogni affermazione normativa del testo (cosa indica un segnale, dove si mette, cosa si deve o non si deve fare) ha una `claim`. La condotta di buon senso che non ha norma (es. «guarda bene a destra e a sinistra») non ha bisogno di claim, ma deve essere coerente con le domande.
- `text`: l'affermazione, vicina alla frase della lezione. Non deve dire NIENTE in più della citazione: niente «sempre», «solo», «mai», numeri o casi che la citazione non dice. Un verificatore indipendente boccia ogni claim non sostenuta (due giudizi su due).
- `quote`: COPIATA LETTERALMENTE dal campo `text` della fonte (anche un pezzo di frase, ma parola per parola). Il gate la cerca nel testo salvato.
- `source`: lo slug del file in `content/quiz-theory/sources/`; `ref`: es. «art. 147 c. 2», «art. 87 c. 3».
- `id`: minuscole e trattini, unico nel tema (prefisso corto del tema).

## Il gate
- La lezione passa se un verificatore che legge SOLO la lezione (senza fonti) risponde giusto ad almeno il **90%** delle domande del tema. Punta a coprirne il 95% o più per avere margine: guarda le domande una per una e chiediti «leggendo solo la lezione, saprei rispondere?». Le figure delle domande sono i segnali: il nome del segnale e il suo `sign` devono bastare a riconoscerli.
- Nessuna sequenza di 8 parole uguale alle spiegazioni di terzi: scrivi con parole tue.
- Controllo deterministico, da far girare finché è pulito:
  `DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/gate.ts --topic <slug> --no-verifier`
  Deve dire: struttura ok, tutte le citazioni trovate, 0 sequenze dalle QuizHint (il «NON PASSA» per «verificatore non eseguito» è normale). Gli avvisi di lunghezza vanno risolti se sei molto sopra 2.500.
- NON lanciare il verificatore (senza `--no-verifier`) e non scrivere nel DB: lo faccio io.
- NON fare commit, push o altro con git. Non toccare file diversi dalle bozze assegnate.

## Cosa mi riporti
Per ogni tema: caratteri della lezione, numero di claims, esito del controllo deterministico, e le domande che secondo te la lezione NON copre (id e perché), se sono più del 5%.

## Aggiunta dopo il primo giro del verificatore (lezioni imparate)
1. **La citazione deve contenere ciò che regge l'affermazione**, soprattutto il verbo («è vietato», «deve essere usato per presegnalare», «hanno l'obbligo di»). Un frammento che elenca solo luoghi o casi senza il divieto/obbligo viene bocciato («la citazione non dice che è vietato»).
2. **Ora la citazione può avere più pezzi**, separati da ` … ` (spazio, puntini di sospensione, spazio): es. `"quote": "È vietato il sorpasso … dei veicoli fermi presso gli attraversamenti pedonali"`. Ogni pezzo deve stare nel testo della fonte, nell'ordine; il primo di almeno 12 caratteri. Usalo per unire soggetto e verbo lontani, non per montare frasi che la legge non dice.
3. **Il testo della claim non deve aggiungere nulla**: niente «solo», «sempre», nomi di segnali che la citazione non nomina (se la citazione dice «il segnale di cui ai commi 2 e 3», mettici anche il pezzo dei commi 2 e 3 che dice di che segnale si tratta, con ` … `), niente consigli di condotta («riduci la velocità») se la citazione non li dice. Se un consiglio non ha norma, toglilo dalla claim e lascialo solo nel testo della lezione.
4. **Le frasi normative senza fonte vanno sistemate**: o trovi la citazione in una delle fonti salvate (`content/quiz-theory/sources/`, anche di altri temi), o la riformuli come condotta di buon senso senza tono di obbligo, o la togli se non serve alle domande. Non inventare norme.
5. Domande lasciate al quiz: va bene fino al 10%, ma se la lezione può coprirne una in mezza frase senza appesantire, coprila.

## Aggiunta del 18/12 (decisioni 13–15 del piano): spiegazione dei segnali e argomenti 11 e 14
1. **Ogni `sign` ha una `explanation`**: una frase (al massimo 220 caratteri, meglio sotto i 140) che si legge nel foglio che si apre toccando il segnale. Dice cosa annuncia o cosa ti chiede quel segnale, con parole semplici. Esempio: `{"type":"sign","r2Key":"quiz/images/002.gif","name":"Dosso","explanation":"Avvisa che più avanti la strada sale e poi scende: oltre la cima non vedi chi arriva."}`.
   - Il gate la giudica: non deve dire niente in più del **nome del segnale** e delle **affermazioni (`claims`) del tema**. Se ti serve un fatto normativo che le claims non hanno, aggiungi la claim (con la sua citazione). Niente consigli di condotta senza claim («rallenta», «suona»): quelli restano nel testo della lezione.
   - Senza `explanation` il controllo deterministico boccia (`segnale «…» senza spiegazione`).
   - Non ripetere il nome come spiegazione («Segnale di dosso»): spiega.
2. **Fatti senza norma** (presi dalle domande del listato, senza fonte salvata): restano nel testo come indicazioni di condotta, senza claim e senza tono di obbligo.
3. **Argomenti 11 (Limiti di velocità) e 14 (Precedenza agli incroci)**: stessa forma e stesse regole. Le bozze attuali sono in formato vecchio (`rule`, `quizTrap`, citazioni a schermo): prendine fatti, figure e fonti, riscrivile in `studio-v2`. Le figure degli incroci (`image` con `caption`) restano `image`: la didascalia deve bastare a capire l'incrocio della domanda. I segnali (`sign`) che compaiono vanno con la loro `explanation`.
