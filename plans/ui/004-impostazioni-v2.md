# Piano 004 — Impostazioni v2: un'unica pagina con l'Area personale

Ramo `feat/web-ui-v2` (worktree `reglo-worktrees/web-v2`). Staging solo con l'ok, MAI prod.

## Obiettivo

Decisione di Tiziano: «Area personale» e «Impostazioni dell'account» diventano una sola pagina, «Impostazioni dell'account». La struttura resta com'è (overlay con «Fatto», barra laterale a gruppi, sottopagine a righe). Si fanno solo ritocchi di dettaglio come nelle Impostazioni di Airbnb (font, pesi, misure, spazi, allineamenti). Nessuna funzione si perde.

## Dove finiscono le voci dell'Area personale

| Oggi (Area personale) | Dopo (Impostazioni dell'account) |
|---|---|
| Il tuo profilo (foto, email, reimposta password) | Prima voce del primo gruppo: **Il tuo profilo**, sopra «Informazioni aziendali» |
| Contratto e fattura (contratto, fatture, altri documenti) | Gruppo nuovo in fondo, dopo «Segretaria»: **Abbonamento**, **Contratto e fattura** |
| Abbonamento (piano, acquisti una tantum) | Stesso gruppo in fondo |
| Voce «Area personale» nel menu dell'avatar | Tolta: resta solo «Impostazioni dell'account» |
| `/user/autoscuole/area-personale` | Redirect a `?tab=settings&pane=profilo` (e `pane=documenti` / `pane=abbonamento`) |

- Chi oggi vede solo una parte delle Impostazioni continua a vedere le voci personali:
  - modalità «solo Segretaria»: Il tuo profilo, Segretaria, Abbonamento, Contratto e fattura;
  - consorziata senza Reglo: le tre voci personali restano aperte, perché oggi l'Area personale non è bloccata.
- La pagina si apre su «Il tuo profilo», la prima voce (come «Informazioni personali» su Airbnb). I link diretti con `?pane=` restano validi.

## Ritocchi (stessi valori in tutte le sottopagine)

1. **Barra laterale**: titolo a 28 px, peso 600, su una riga (a 32 va a capo nei 320 px della barra). Voci a 16 px regolari in #222, quella scelta a 600 su #F7F7F7. Oggi le voci sono a 17-18 px, peso 500, in #444, e la voce scelta sta su #F2F2F2 in Impostazioni e su #E8E8E8 in Area personale. Altezza 56, raggio 12, icona a linea 24, fili dei gruppi #EBEBEB.
2. **Titolo della sottopagina**: 32 px, peso 600, come «Informazioni personali» di Airbnb (oggi 24).
3. **Righe**: etichetta 16 regolare #222, valore 14 #6A6A6A, riga d'aiuto 14 #6A6A6A larga al massimo 560. Azione «Modifica / Aggiungi / Attiva» a 16 semibold sottolineata, allineata alla prima riga (oggi è a 14 e sta più in alto dell'etichetta). Righe alte 24 sopra e sotto, filo #EBEBEB.
4. **Il tuo profilo**: «Reimposta password» diventa un'azione di riga sottolineata come «Modifica» (oggi è un bottone bordato). Foto 128 col badge «Modifica» e nome sotto, come oggi. «Credenziali» diventa un titolo di sezione a 22/600.
5. **Contratto e fattura**: i documenti passano da riquadri bordati a righe col filo, come le altre sottopagine (regola della fase 6: via i riquadri). Icona del file a linea, scarica con la freccia a destra come azione della riga. Titoli dei gruppi («Fatture», «Altri documenti») a 18/600.
6. **Abbonamento**: le due card restano card, con l'ombra delle card v2 (`0 6px 16px rgba(0,0,0,0.12)`, bordo `rgba(0,0,0,0.04)`). Importi regolari, totale a 600, «Gestisci» a 16 sottolineato.
7. **«Fatto»** in alto a destra: lo stesso nelle due pagine di oggi, 14/500, alto 40, #F7F7F7. Torna dove si era prima di aprire le Impostazioni (oggi l'Area personale torna alla home e le Impostazioni all'Agenda).
8. **Contenuto**: una sola larghezza (860, quella delle Impostazioni) anche per le voci che arrivano dall'Area personale, che oggi sono strette a 680.

## Fasi

1. **Anteprime prima|dopo a 1440**: pagina unificata su «Il tuo profilo» e due sottopagine («Informazioni aziendali», «Abbonamento»), in `/tmp/hiro-anteprime/web-v2/impostazioni/`. Poi stop per il controllo.
2. **Unificazione**: voci personali nella barra delle Impostazioni (pannelli dell'Area personale spostati senza riscriverli, sempre montati come gli altri), redirect di `/area-personale`, menu dell'avatar, ruoli (solo Segretaria, consorziata).
3. **Ritocchi** di dettaglio su barra, titoli, righe e sottopagine (punti 1-8), senza toccare testid e aria-label.
4. **Controllo a 390, e2e, doc**: barra a tab sotto `lg` con le voci nuove; e2e del redirect e dell'apertura delle tre voci personali; aggiornare i doc delle Impostazioni e dell'Area personale.
5. **Staging** (solo con l'ok): merge di `origin/staging`, push avanti veloce, verifica con login.

## Stato
- **Fatto**: ricognizione (20/12). Catture di oggi in `/tmp/hiro-anteprime/web-v2/impostazioni/oggi/` (Impostazioni su Informazioni aziendali; Area personale: profilo, contratto, abbonamento; dati di dev).
- **Fase 1 fatta (20/12)**: anteprima HTML `/tmp/hiro-anteprime/web-v2/impostazioni/src/impostazioni.html` (`?s=profilo|business|abbonamento|documenti`), tavole prima|dopo a 1440 in `impostazioni/prima-dopo-{1-pagina-unificata,2-informazioni-aziendali,3-abbonamento,4-contratto}.png`. «Prima» = catture vere su dev; «dopo» = anteprima con gli stessi dati di dev ricopiati.
- **Anteprime approvate da Tiziano (20/12)**, anche la posizione delle voci e l'apertura su «Il tuo profilo».
- **Fasi 2-5 fatte (20/12)**, in un solo giro su richiesta di Hiro:
  - unificazione: `profilo`, `abbonamento`, `documenti` nel guscio (`PERSONAL_PANES`, sempre montati come gli altri); «solo Segretaria» vede profilo, Segretaria e abbonamento; consorziata senza Reglo con le voci personali aperte; `/area-personale` (anche con `?pane=`) → `?tab=settings&pane=…`; via «Area personale» dal menu dell'avatar;
  - ritocchi 1:1 con l'anteprima: barra (28/600 su una riga, voci 16 alte 56, scelta su #F7F7F7, icone a 1,6), titolo 32/600, «Fatto» 40 su #F7F7F7; azioni di riga a 16 semibold su tutte le sottopagine (Informazioni aziendali, Manutenzione, Prenotazioni, Istruttori, Ultimi invii, Veicoli); profilo con «Reimposta» come azione di riga; documenti a righe col filo; card dell'Abbonamento con l'ombra v2; una sola larghezza;
  - «Fatto» torna ancora all'Agenda (come oggi nelle Impostazioni): il ritorno a dove si era (punto 7) non l'ho fatto, è un comportamento nuovo;
  - smoke `autoscuole-smoke.spec.ts`: il vecchio link dell'Area personale arriva sul profilo; doc `settings-overlay.md`, `company-plan.md`, `company-documents.md`, `INDEX.md`, `impact-map.md`;
  - verificato su dev e su staging (`5b799b75`, avanti veloce, niente migrazioni, Vercel success): redirect, apertura sul profilo, le tre voci, nessuna «Area personale» nel menu, console pulita su staging. Catture in `impostazioni/finale/` (`stg-*` dati di staging, `dev-*` dati di dev), controllo `finale/controllo-anteprima-vs-codice.png`.
- **In corso**: niente.
- **Prossimo passo**: riscontro di Tiziano su staging. Prod solo con l'ok.
- **Decisioni**:
  - unificare senza chiedere pro e contro (Tiziano);
  - struttura invariata, solo ritocchi (Tiziano);
  - voci personali: profilo in testa, abbonamento e contratto in fondo, come su Airbnb (proposta, da confermare con le anteprime);
  - la pagina si apre su «Il tuo profilo» (proposta, da confermare con le anteprime).
- **File toccati**: questo piano, `AutoscuoleResourcesPage.tsx`, `AutoscuoleAreaPersonalePage.tsx` (solo pannelli esportati), `area-personale/page.tsx` (redirect), `AutoscuoleShell.tsx`, `tabs/BusinessInfoPane.tsx`, `tabs/SettingsTab.tsx`, `tabs/InstructorsTab.tsx`, `settings/MaintenanceSection.tsx`, `settings/RecentDeliveries.tsx`, `tests/e2e/autoscuole-smoke.spec.ts`, doc.
- **File che toccherà**: `components/pages/Autoscuole/AutoscuoleResourcesPage.tsx` (barra e guscio), `AutoscuoleAreaPersonalePage.tsx` (pannelli esportati), `app/[locale]/user/(autoscuole)/autoscuole/area-personale/page.tsx` (redirect), `components/Layout/AutoscuoleShell.tsx` (menu), `tabs/SettingsTab.tsx` e i pannelli delle righe.
