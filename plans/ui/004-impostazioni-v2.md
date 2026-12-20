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

## Parte 2 — ogni pagina ripensata (Tiziano, 20/12/2026)

Dopo l'unificazione, tutte le pagine e le sotto-schede delle Impostazioni si rifanno una per una. Resta la navigazione di oggi: barra laterale, sotto-schede, lista → dettaglio. Il contenuto di ogni pagina invece si ripensa da capo: gerarchia, righe, modifica in linea, dialog e drawer come Airbnb.

**Priorità:** fluidità, poi esperienza, poi design copiato da Airbnb.

**Regole fisse:**
- nessuna funzione persa;
- niente pillole, eyebrow né righe di servizio;
- raggio unico;
- icone 3D riusate, mai generate;
- segmentati trascinabili;
- CTA coi tre puntini mentre caricano.

**Metodo, per ogni pagina:**
1. anteprime prima|dopo a 1440, con le schermate di oggi segnate da una X su ciò che si toglie o si sposta, e l'indicazione di dove finisce;
2. ok di Tiziano;
3. codice 1:1;
4. controllo a 390;
5. staging.

**Ordine:** Istruttori e Veicoli per primi, poi a scelta di Tiziano.

### Fasi della parte 2

6. Istruttori e Veicoli in codice 1:1 dalle tavole approvate il 20/12 (lista istruttori, scheda, settimana tipo, giorni speciali, malattia e ferie nel pannello laterale, lista veicoli, dettagli a righe in linea), poi staging come predefinita e confronto anteprima | staging.
7. Anteprime del resto del ramo: Gestione autonoma, Codice, editor «A pubblicazione», pannelli nuovo istruttore e nuovo veicolo, disponibilità del veicolo. Stop per l'approvazione.

### Inventario da spuntare (✓ = rifatta e su staging)

- [x] Il tuo profilo (`AutoscuoleAreaPersonalePage.tsx` › `ProfiloPane`): foto, Credenziali (Email, Password › reimposta con codice) — ritocchi, parte 1
- [ ] Informazioni aziendali (`tabs/BusinessInfoPane.tsx`, `settings/MaintenanceSection.tsx`)
  - [ ] Logo «Modifica foto»; righe in linea: Nome e cognome, Nome Autoscuola, Telefono; Email
  - [ ] Modalità manutenzione › dialog «Metti in manutenzione» (Solo te / Tutti, conferma col nome)
- [ ] Sede e luoghi (`locations/LocationsSection.tsx`)
  - [ ] Stato vuoto «Imposta la sede»; card Sede (Modifica) + Foto della sede
  - [ ] Altri luoghi guida (Aggiungi, Maps, Modifica, Elimina); «Luoghi diversi per tipo di patente»
  - [ ] Disponibilità per luogo (+ Pausa tra luoghi diversi)
  - [ ] Dialog luogo (`LocationFormDialog`: nome, indirizzo Google, indirizzo per gli allievi, patenti)
- [ ] Fatturazione e pagamenti, solo consorzio (`ConsorzioFatturazionePane.tsx`)
- [ ] Prenotazioni e allievi (`tabs/BookingsTab.tsx`)
  - [ ] Generali: guide a numero o a tempo (+ dialog `CreditUnitSwitchDialog`), prenotazione dall'app (Attiva / Solo eccezioni / Disattiva, per percorso, istruttori), settimane, apertura, orari tondi, festività
  - [ ] Limiti: stop last-minute, pausa, limite settimanale (gruppi), precedenza esame (riserva, sospendi oggi), fasce vuote, blocco per debito
  - [ ] Guide: scambi, annullamento da app, presenza automatica, guide di gruppo (visibili, moto)
  - [ ] App allievi: note e percorsi, scelta istruttore, fase di partenza
  - [ ] Crediti e annullamenti (`PaymentsSettingsPane.tsx`): crediti, servono crediti, unità, preavviso
  - [ ] Prezzi, solo consorzio (`ConsorzioPrezziPane.tsx`, `PricingApplyDialog`)
- [ ] Policy tipi guida (`tabs/SettingsTab.tsx`): abilita, almeno 1 per tipo, 7 tipi (Obbligatoria, Limite orario)
- [ ] Pagellino (`EvaluationSheetPane.tsx`): modello base / da zero, attivo, voci trascinabili, aggiungi, salva
- [ ] Reglo Road (`RoadSettingsPane.tsx`): blocco sede, il giro, guide in anticipo, segnalazioni base e tue, percorsi d'esame
- [ ] Sala quiz (`SalaQuizSettingsPane.tsx`): indirizzo, postazioni (scollega, collega con codice), rigenera schede
- [ ] Promemoria e notifiche (`tabs/SettingsTab.tsx`)
  - [ ] Allievi: 3 promemoria, 5 avvisi, solo nell'app (posti liberi per domani, posto liberato)
  - [ ] Istruttori: 6 righe con i canali
  - [ ] Manuale: benvenuto WhatsApp, Comunicato
  - [ ] Ultimi invii
- [ ] **Istruttori** (`tabs/InstructorsTab.tsx`, `InstructorPublicationEditor.tsx`, `instructor-qr/*`) ← per primi
  - [x] Lista + «Aggiungi istruttore» (fase 6; il pannello nuovo istruttore è in fase 7) (`AdminUsersCreateDialog`: nome, email, password)
  - [x] Dettaglio › Disponibilità (fase 6: «Chi decide gli orari», settimana tipo, giorni speciali; l'editor «A pubblicazione» è in fase 7): Predefinita / A pubblicazione (editor settimane, pubblica/ritira); Predefinito (orari diversi per giorno, giorni, fasce, luogo per fascia, rimuovi) / Calendario (giorni, fasce, ricorrenze, ripristina)
  - [x] Dettaglio › Malattia: date, mezza giornata con ora, aggiungi, registrate con rimuovi
  - [x] Dettaglio › Ferie: come Malattia (rimuovere non ripristina le guide cancellate)
  - [ ] Dettaglio › Gestione autonoma: orario di lavoro, modalità autonoma (durate, orari tondi, chi prenota, modalità prenotazione, 7 regole a tre stati, allievi assegnati, Parco Allievi)
  - [ ] Dettaglio › Codice (solo autonoma): chiave, QR, card da stampare
  - [ ] Consorziata senza Reglo: lista e dettaglio bloccati (`locked/LockedInstructors.tsx`)
- [ ] **Veicoli** (`tabs/VehiclesTab.tsx`; dettaglio in `AutoscuoleResourcesPage.tsx`) ← per primi
  - [x] Lista (fase 6; il pannello nuovo veicolo è in fase 7): Modulo veicoli, Scelta libera del percorso (+ percorso di default), Auto al seguito, righe, «Nuovo veicolo» (dialog: nome, targa, categoria, cambio)
  - [ ] Dettaglio › Disponibilità: segue l'istruttore, Predefinito / Calendario, rimuovi, salva
  - [x] Dettaglio › Dettagli: nome, targa, categoria, cambio, colore (Road), Aperto / Pool / Esclusivo + istruttori, segue l'istruttore, stato, disattiva/riattiva
- [ ] Aspetto (`AspettoSettingsPane.tsx`): criterio colori (personalizza, eccezioni, bordo), 3 interruttori, nome allievi, istruttori in agenda (ordine, colore, ripristina)
- [ ] Segretaria (`VoiceSettingsPane.tsx`): stato non attivo; Linea (numero, trasferimento, linea attiva, tutorial, disattiva); Comportamento; Orari e registrazioni; Istruzioni
- [x] Abbonamento (`AbbonamentoPane`): piano, Gestisci, acquisti una tantum — ritocchi, parte 1
- [x] Contratto e fattura (`DocumentiPane`): contratto, fatture, altri documenti — ritocchi, parte 1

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
- **«Fatto» (20/12)**: torna alla pagina da cui si sono aperte le Impostazioni, link diretto → Agenda (`lib/ui/settings-return.ts`, memoria del modulo aggiornata dal guscio). Su staging `28668bbb`, provato su dev e staging: da Allievi, dalla scheda allievo, da link diretto.
- **Fase 6, codice (20/12)**: Istruttori (lista, «Chi decide gli orari», settimana tipo, giorni speciali, malattia, ferie) e Veicoli (lista + Opzioni, Dettagli a righe) in codice 1:1 con le tavole; GET nuova `/api/autoscuole/instructors/overview` (sola lettura); nessuna action nuova. e2e aggiornati (`vehicles`, `reg705`, `reg724`, `instructor-qr`, smoke). Doc: `settings-overlay.md`, `availability.md`, `availability-by-location.md`, `vehicles.md`, `INDEX.md`, `impact-map.md`.
- **Fase 6 fatta (20/12)**: su staging `3ed900b2` (avanti veloce, niente migrazioni, Vercel success), predefinita senza parametri. Tavole anteprima | staging a 1440 in `/tmp/hiro-anteprime/web-v2/impostazioni/istruttori-veicoli/finale/` (staging = dati di staging; anteprima = dati di dev ricopiati). e2e verdi sul dev: `reg705`, `reg724` (giorni speciali; reso indipendente da Marco), `vehicles` (con `E2E_COMPANY_ID` di «Reglo E2E»). Corretto durante i test: il pannello dei giorni speciali aperto prima del caricamento ora si riallinea ai dati veri.
- **Fase 7, anteprime pronte (20/12)**: `src/f7.html` (in `/tmp/hiro-anteprime/web-v2/impostazioni/istruttori-veicoli/src/`, `?s=aut-1|aut-2|aut-3|aut-off|aut-panel|codice|pub|ist-nuovo|vei-nuovo|vei-disp|vei-segue`); tavole oggi | anteprima a 1440 in `/tmp/hiro-anteprime/web-v2/impostazioni/fase7/tavole/` (12). «Oggi» = catture vere su dev; anteprima = nomi del dev, valori simulati dove sul dev sono vuoti (allievi assegnati, regole a «Sì», settimane, colore del veicolo nuovo).
- **Fase 7 su staging (20/12, c94129b3, deploy Vercel ok)**: ✅ Gestione autonoma, ✅ Codice, ✅ «A pubblicazione», ✅ pannelli nuovo istruttore/veicolo, ✅ disponibilità del veicolo (scheduleByDay + giorni speciali; via il Calendario a due fasce), ✅ limite settimanale controllato. E2E veicoli e REG-724 verdi; QR non chiuso (dev lento), niente catture finali per ordine di Tiziano. Parco Allievi: blocco successivo.
- **Fase 8 su staging (20/12, 32534f45, deploy Vercel ok, niente migrazioni)**: ✅ Sede e luoghi (righe solo testo, «Aggiungi luogo»/«Modifica» nel pannello `locations/LocationPanel.tsx` al posto di `LocationFormDialog`), ✅ Prenotazioni e allievi (5 schede, pannelli prenotazione dall'app / modalità / aperte dal / festività, contatori − +, «Le guide si contano» segmentato col dialogo di passaggio), ✅ Policy tipi guida (`settings-v2/PolicyPane.tsx`, `saveLessonType` = una richiesta), ✅ durata 50 minuti (`BOOKABLE_LESSON_DURATIONS`, validazioni, incastro con impronta al quarto d'ora; c8ac2d4c). Atomi comuni in `settings-v2/atoms.tsx`. Unit autoscuola verdi (1587); e2e non lanciati (solo selettori aggiornati: smoke, impostazioni-autosave, reg656, reg705, reg725). Verificato headless sul dev, interruttori riportati com'erano.
- **Pannello laterale a 390 px** (8cf08268, solo sul ramo): nelle Impostazioni arriva fino in fondo.
- **Fase 9 su staging (20/12, 4645618d, deploy Vercel ok, niente migrazioni)**: ✅ Pagellino (salva subito, niente «Salva pagellino»), ✅ Reglo Road (pannelli «Guide partite in anticipo» e «Aggiungi/Rinomina segnalazione»), ✅ Sala quiz (card indirizzo, pannello codice, conferme con Sheet), ✅ Promemoria e notifiche (`settings-v2/RemindersPane.tsx`, tab Messaggi, canali nel pannello; via `WhatsAppWelcomeSection.tsx`), ✅ Aspetto (`settings-v2/AgendaColorPanel.tsx`, un solo «Salva»). Pannello a 390 px fino in fondo (8cf08268). tsc e lint puliti; e2e non lanciati (selettori aggiornati: sala-quiz, reg638-road, impostazioni-autosave). Sala quiz non verificata a schermo (teoria spenta sul dev).
- **In corso**: QA di Tiziano su staging (fasi 7, 8, 9, 10).
- **Fase 10 fatta (20/12)**: tavole approvate da Tiziano (decisioni: «Prenotare guide» una riga per `booking` + `voiceBookingEnabled`; «+» del Parco = «Assegna allievi» a scelta multipla; niente lime). Codice `dda0856d` su staging (avanti veloce, niente migrazioni, Vercel success), predefinito. Segretaria: pagina unica a sezioni, interruttori al tocco, testi/orari/numero nel pannello, conferma di disattivazione con `Sheet`. Parco: bolle `StudentAvatar`, fondo bianco, anello sulla scelta, «Togli a …»/«Assegna di nuovo», «+» → pannello «Assegna allievi» sopra il Parco (`SidePanel` con nuova prop `z`). Doc: nuova `voice-settings.md`, `voice-ai.md`, `instructor-clusters.md`, `settings-overlay.md`, `INDEX.md`; smoke Segretaria aggiornato. Verificato headless: Parco sul dev (catture in `fase10/finale/`); Segretaria attiva NON vista dal vivo (spenta sia sul dev sia su staging), solo tsc/lint e lettura del codice.
- **Doc allineate (20/12, `254d667f`)**: `impact-map.md` e `reglo-road.md` puntano a `locations/LocationPanel.tsx`; in `reglo-road.md` anche i pannelli di fase 9.
- **Da confermare con le anteprime (fase 7)**:
  - Gestione autonoma divisa in Guide / Prenotazioni / Allievi assegnati; durate come tessere a colonne uguali; le due scelte lunghe (prenotazione dall'app, modalità) diventano righe con «Modifica»; i campi del «Sì» compaiono sotto la riga;
  - allievi: lista degli assegnati + pannello «Assegna allievi» (ricerca, suggeriti, «Assegna N allievi» con un solo salvataggio invece del salvataggio a ogni clic);
  - Codice senza finestra: card visibile nella pagina con formato, sfondo, Scarica PNG / Stampa; link `/i/<chiave>` copiabile (nuovo); niente riquadro giallo;
  - «A pubblicazione»: settimane come schede, giorni come la settimana tipo e salvataggio a ogni modifica (oggi «Salva giorno»), «Copia la settimana prima» (nuovo), conferma prima di «Ritira»;
  - nuovo istruttore / nuovo veicolo nel pannello laterale; «Genera una password» (nuovo); dopo la creazione si apre la scheda; colore Road già alla creazione;
  - veicolo: settimana per giorno come l'istruttore (serve `scheduleByDay` nella action del veicolo) + giorni speciali (override giornalieri, già supportati per i veicoli); con «Orari dell'istruttore» acceso niente orari né giorni speciali (il motore li ignora davvero) e l'interruttore sta qui, non più in Dettagli › Chi lo usa.
- **Difetti di oggi trovati in ricognizione (da correggere con la fase 7)**: «Sì, ripristina» del Calendario veicolo non fa niente (settimana mai selezionata); il Calendario veicolo salva al massimo due fasce; il campo del limite settimanale non si aggiorna se il valore cambia da fuori.
- **Prossimo passo**: QA di Tiziano su staging delle fasi 7–10; per provare la Segretaria attiva serve un'autoscuola di staging con la segretaria accesa (o il permesso di accenderla su una di prova). Poi il blocco successivo del piano.
- **Decisioni**:
  - unificare senza chiedere pro e contro (Tiziano);
  - struttura invariata, solo ritocchi (Tiziano);
  - voci personali: profilo in testa, abbonamento e contratto in fondo, come su Airbnb (proposta, da confermare con le anteprime);
  - la pagina si apre su «Il tuo profilo» (proposta, da confermare con le anteprime).
- **File toccati**: questo piano, `AutoscuoleResourcesPage.tsx`, `AutoscuoleAreaPersonalePage.tsx` (solo pannelli esportati), `area-personale/page.tsx` (redirect), `AutoscuoleShell.tsx`, `tabs/BusinessInfoPane.tsx`, `tabs/SettingsTab.tsx`, `tabs/InstructorsTab.tsx`, `settings/MaintenanceSection.tsx`, `settings/RecentDeliveries.tsx`, `tests/e2e/autoscuole-smoke.spec.ts`, doc.
- **File che toccherà**: `components/pages/Autoscuole/AutoscuoleResourcesPage.tsx` (barra e guscio), `AutoscuoleAreaPersonalePage.tsx` (pannelli esportati), `app/[locale]/user/(autoscuole)/autoscuole/area-personale/page.tsx` (redirect), `components/Layout/AutoscuoleShell.tsx` (menu), `tabs/SettingsTab.tsx` e i pannelli delle righe.
