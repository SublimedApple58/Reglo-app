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
- **Fatto**:
  - Blocco 1 Allievi (staging success): protagonista (esame di teoria vicino → pronti per l'esame → guide da pagare → in guida) + due secondarie (Da fare oggi, In attesa o altre fasi), righe a UNA riga su due elenchi, via email/barre/«da fare» in colonna; skeleton uguale. Tavola `giro2/1-allievi.png`.
  - Blocco 2 scheda allievo: protagonista sempre presente con icona 3D (esame, da pagare, prossima guida, nessuna guida → «Prenota una guida»), «Prossime guide» a righe con la data in tessera.
  - Blocco 3 Istruttori e Veicoli: `LeadCard`/`SideCard` nuovi in `components/ui/v2/lead.tsx`; protagonista (chi è senza orari / mezzi fermi / riepilogo), secondarie (ferie-malattia, gestione autonoma; auto, moto), righe su due elenchi; dettaglio che entra con zoom 0,98 + dissolvenza, lista che torna in dissolvenza.
  - Blocco 4 Ore guida: protagonista col totale 56, secondarie «agenda occupata» e «fuori orario», via la banda.
  - Blocco 5 Road: protagonista «in giro adesso» con l'icona 3D, secondarie «auto in sede» e «segnalazioni».
  - Blocco 6 Utenti: protagonista (inviti da accettare o totale), righe a una riga su due elenchi, email nel dettaglio. Segretaria (momento a tutta pagina), Sala quiz e Quiz dell'allievo avevano già protagonista e card del mobile: invariati.
  - Correzioni di Tiziano (22/12, valgono per tutto il giro): niente card fatte solo di numero + icona (tolte le secondarie su Allievi, Istruttori, Veicoli, Road; su Ore guida le misure stanno dentro la protagonista); righe a peso regolare con 2-3 informazioni (la cosa urgente prende il posto della patente/targa; istruttore, guide da pagare, uso del veicolo ed email nel dettaglio). Ore guida: il totale grande è etichettato «Svolte» (guide con la presenza segnata), la seconda misura «In agenda» (tutto il non annullato): così si capisce 0 h contro 11h 30m su staging, senza didascalie di servizio (Tiziano le odia).
  - Giro finale: scheda allievo con le sezioni in carosello di card piccole, Ore guida a righe con le barre piccole, nome intero nella protagonista Istruttori.
  - Regola di Tiziano (22/12): la card protagonista esiste SOLO se c'è qualcosa da fare o da sapere (esame vicino, pronti, da pagare; istruttori o mezzi senza orari, mezzi fermi; inviti da accettare). Senza niente di urgente: niente card, solo righe. Ore guida: totale e striscia senza card, come il mobile. Road: «Nessuna guida in corso» senza riga di servizio.
  - Blocco 7 giro finale (staging success, commit 07c24b0a): tavole `giro2/1-allievi, 2-scheda, 3-istruttori, 3-veicoli, 4-ore, 5-road, 6-utenti.png` riguardate, nessuna sembra più il PRIMA.
  - Secondo ritocco di Tiziano (22/12): scheda allievo con le sezioni a righe-card di Airbnb su 2 colonne (miniatura 3D nel quadratino grigio, titolo e una riga), «Prossime guide» SEMPRE (vuota = riga discreta con «Prenota una guida»), riga-card Road come il mobile; protagonista solo esame o da pagare. Ore guida: righe senza barre (le ore sono nel testo), «Giorno per giorno» («Settimana per settimana» sui periodi lunghi) accanto al totale (barre nere piene, giorni sotto; nascosto quando le svolte sono 0).
  - Terzo giro (22/12): Ore guida con solo «In agenda»; Segretaria con una riga sola; Sala quiz a riga-card e righe con i bottoni della web app (il `Btn` dell'Agenda fuori dall'Agenda è trasparente: le sue variabili esistono solo in `.root`/`.layer`); Impostazioni invariata (già come il Profilo mobile). Staging success d14e80b0, tavole `giro2/4-ore, 7-segretaria, 8-salaquiz, 9-impostazioni.png`.
  - Principio azioni (22/12): mai azioni a testo sottolineato. Bottone del kit Agenda con colori di riserva anche fuori dall'Agenda (`agenda.module.css`, staging success dd990e63). Impostazioni: `RowLink` (55 usi) e i link fatti a mano diventano bottoni secondari grigi (0113f4fd). Fuori dalle Impostazioni: Road (Riprova, Cambia, Apri in Road, Annulla, Azzera, Elimina) e scheda allievo (Rendi principale, Blocca l'app, copri col credito, Aggiungi telefono, download Originale/Portale, «Seleziona tutti», «Assegna nome») bottoni grigi; «Vedi guide», «Vedi», «Mostra archiviati» testo regolare senza sottolineatura. Restano link nel testo corrente (nomi di percorsi e tappe in Road), che non sono azioni.
- **In corso**: — (principio azioni su staging, staging success 06b527cd, cattura `giro2/12-scheda-bottoni.png`).
- **Prossimo passo**: piano chiuso su staging; aspettare il giro di Tiziano sulle tavole. Produzione solo col suo ok. Strumenti temporanei `*.tmp.*` nella radice del worktree da cancellare a fine lavori (non committati).
- **Decisioni**:
  - Righe su due elenchi affiancati a 1440, così la pagina non sembra una tabella né un telefono allargato.
  - Protagonista Allievi in ordine: esame di teoria nei prossimi 30 giorni → pronti per l'esame → guide da pagare → allievi in guida.
  - Card secondarie tolte e non trasformate: le capsule del mobile restano il filtro con i numeri, una card doppione no; `SideCard` tolta dal kit.
  - Blocchi 2–6 pubblicati insieme: Vercel impiega ~15 minuti per deploy di staging.
- **File toccati**: `students-v2/{views,StudentsV2Page,StudentProfile}.tsx`, `students-v2/{students,profile}.module.css`, `ui/v2/{lead.tsx,index.ts}`, `tabs/{Instructors,Vehicles}Tab.tsx`, `AutoscuoleOreGuidaPage.tsx`, `road/RoadLiveView.tsx`, `AdminUsers/AdminUsersPage.tsx`.
