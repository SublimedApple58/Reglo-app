# Piano ui/008 — Secondo giro: la gerarchia del mobile su ogni pagina

## Obiettivo
Dopo il piano 007 (22/12/2026) Tiziano trova ancora pagine «ritoccate»: Allievi è una tabella (email, barre, «guide da pagare» in colonna), mentre il mobile ha una card protagonista in cima e righe semplici. Tornando deve vedere un'app DIVERSA.

Regola per ogni pagina principale (Allievi, scheda allievo, Istruttori, Veicoli, Ore guida, Road, Segretaria, Sala quiz/Aula, Impostazioni, Utenti):
1. UNA card protagonista grande con la cosa più importante della pagina;
2. al massimo 1–2 card secondarie;
3. righe senza colonne-tabella (volto/foto + nome + UNA riga); email, barre e colonne tecniche passano nel dettaglio.

Dove il mobile è più ricco (home allievo, Teoria, Quiz, Guide, Tu), la web lo riprende davvero: card con foto o icone 3D, caroselli di card piccole come Airbnb, momenti a tutta pagina negli stati vuoti. I dettagli si aprono come fogli o pannelli, con zoom o dissolvenza morbida. Gli skeleton hanno la stessa impalcatura della pagina.

Tutte le funzioni restano: filtri, ricerca, azioni, selezione.

**Criterio di fatto**: per ogni pagina una tavola PRIMA | DOPO | MOBILE in `/tmp/hiro-anteprime/web-come-mobile/giro2/`. Se il DOPO sembra ancora il PRIMA, si rifà. Staging a blocchi, deploy dell'ambiente staging verificato, MAI produzione, HIRO_SHOT a ogni blocco, di fila senza domande.

## Fasi (blocchi)
1. **Allievi** (lista): protagonista (prossimo esame / pronti per l'esame / guide da pagare), due card secondarie (Da fare oggi, In attesa), righe volto + nome + una riga su due colonne, skeleton uguale.
2. **Scheda allievo**: protagonista in cima alla colonna destra (la cosa da fare), carosello di card piccole per le sezioni, righe.
3. **Istruttori e Veicoli**: protagonista (chi manca di orari / veicoli da impostare, oppure il riepilogo), righe a due colonne, dettaglio che entra in dissolvenza.
4. **Ore guida**: protagonista col totale e l'occupazione, card piccole per istruttore in carosello/griglia leggera.
5. **Road**: protagonista «In giro adesso» sopra la mappa, card secondarie.
6. **Segretaria, Sala quiz/Aula, Utenti, Impostazioni**: protagonista + righe; stati vuoti a tutta pagina.
7. **Giro finale** sulle tavole PRIMA | DOPO | MOBILE.

## Stato
- **Fatto**: —
- **In corso**: Blocco 1 — Allievi.
- **Prossimo passo**: card protagonista e secondarie sopra le fasi, righe a due colonne senza colonne tecniche.
- **Decisioni**:
  - Righe su due colonne a 1440 (stessa riga del mobile, due elenchi affiancati), così la pagina non sembra una tabella né un telefono allargato.
  - Protagonista Allievi, in ordine: esame di teoria più vicino nei prossimi 30 giorni → allievi pronti per l'esame → guide da pagare → allievi in guida.
- **File toccati**: —
