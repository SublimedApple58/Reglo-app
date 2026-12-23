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
- **Fatto** (su staging, ultimo commit `f6671865`, deploy verificato il 23/12):
  - Impostazioni: navigazione laterale senza card del profilo e senza chevron, sotto la testata della web app (via «Fatto»).
  - Istruttori e Veicoli: elenco a sinistra e scheda a destra, sempre una aperta; le opzioni dei veicoli sono una voce dell'elenco.
  - Sala quiz: postazioni in tabella.
  - Segretaria spenta: due colonne, con una chiamata d'esempio a destra.
  - Road dal vivo: elenco «In giro adesso» accanto alla mappa; lo stato vuoto è una riga.
  - Ore guida: cruscotto con numeri in riga, grafico largo e tabella ordinabile; la card delle cancellazioni tardive è diventata una colonna.
  - Utenti: tabella con gli inviti in cima.
  - Allievi: tabella con colonne ordinabili.
  - Scheda allievo: righe «voce · valore · Modifica» che aprono il pannello laterale.
  - Ovunque la card in evidenza è una striscia sul desktop (`LeadCard`, lead di Allievi, «Da pagare» della scheda).
- **In corso**: — (catture di tutte le schermate in `/tmp/hiro-anteprime/web-desktop/`).
- **Prossimo passo**: aspettare il giudizio di Tiziano sulle catture. Restano da valutare la Segretaria accesa (elenco chiamate e dettaglio) e la colonna d'identità della scheda allievo, che oggi è ancora la card del profilo.
- **Decisioni**:
  - `useIsDesktop` (`lib/ui/use-is-desktop.ts`, ≥1024) sceglie tra tabella e righe; sotto `lg` resta tutto come il mobile.
  - Le aperture della scheda restano nel `SidePanel` laterale già esistente.
  - Le pagine overlay (Impostazioni, Ore guida) partono sotto la testata, a `top-16 md:top-[84px]`.
- **File toccati**:
  - `AutoscuoleResourcesPage.tsx`, `tabs/InstructorsTab.tsx`, `tabs/VehiclesTab.tsx`, `SalaQuizSettingsPane.tsx`
  - `VoiceInactiveState.tsx`, `AutoscuoleVoicePage.tsx`, `VoiceSettingsPane.tsx`
  - `road/RoadLiveView.tsx`, `AutoscuoleOreGuidaPage.tsx`, `AdminUsers/AdminUsersPage.tsx`
  - `students-v2/views.tsx`, `students.module.css`, `StudentProfile.tsx`, `profile.module.css`
  - `ui/v2/lead.tsx`, `BusinessInfoPane.tsx`, `MaintenanceSection.tsx`
