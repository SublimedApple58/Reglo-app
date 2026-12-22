# Piano ui/009 — Web: equivalente desktop del mobile, non il mobile allargato

Correzione di Tiziano (23/12/2026). Web e mobile sono lo stesso prodotto, con lo stesso linguaggio visivo: card, righe, tipografia, icone, ombre, testi, gerarchia. La web però usa strutture da desktop. Si tolgono i pattern del telefono:
- card del profilo in testa;
- colonna singola stretta a tutta pagina;
- fogli dal basso;
- navigazione a cascata, dove sul desktop serve una navigazione laterale con il contenuto a destra.

Regole: priorità a fluidità, esperienza e Airbnb. Niente pillole né scritte di servizio. Il colore brand si prende solo dal token. Solo staging, MAI produzione.

Flusso per schermata: commit → fetch e merge di origin/staging → ship su staging → deploy verificato → cattura a 1440 in `/tmp/hiro-anteprime/web-desktop/<nome>.png` → HIRO_SHOT → si passa subito alla successiva (via di Tiziano: niente attesa tra le schermate).

## Fasi
1. **Impostazioni**: navigazione laterale con le sole sezioni, senza card del profilo; testata della web app al posto del «Fatto» da foglio; contenuto a destra.
2. **Istruttori / Veicoli**: elenco a sinistra e dettaglio a destra nella stessa vista, al posto della cascata.
3. **Sala quiz**: postazioni in tabella.
4. **Segretaria**: due colonne (testo e CTA, esempio concreto); da accesa, elenco a sinistra e dettaglio a destra.
5. **Road dal vivo**: elenco a sinistra e mappa larga a destra.
6. **Allievi**: tabella con colonne ordinabili e filtri; l'urgente in striscia o colonna.
7. **Scheda allievo**: identità a sinistra compatta; sezioni vere a destra; aperture dalle righe in pannello laterale.
8. **Ore guida**: cruscotto (numeri in alto, grafico largo, tabella istruttori).
9. **Utenti** e il resto.

## Stato
- **Fatto**: —
- **In corso**: Fase 1, Impostazioni.
- **Prossimo passo**: in `AutoscuoleResourcesPage.tsx`, overlay sotto la testata dell'app, via card del profilo e «Fatto»; ship e cattura.
- **Decisioni**: il piano 008 (gerarchia: card protagonista solo se c'è da fare, righe a peso regolare, azioni come bottoni grigi) resta valido; questo piano cambia solo le strutture.
- **File toccati**: —
