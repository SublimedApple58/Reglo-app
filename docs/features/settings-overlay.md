# Impostazioni dell'account (overlay)

L'overlay a tutto schermo che si apre con `?tab=settings` (menu account →
«Impostazioni»). Codice: `components/pages/Autoscuole/AutoscuoleResourcesPage.tsx`;
le sezioni stanno in `tabs/*`, `VoiceSettingsPane.tsx`, `AspettoSettingsPane.tsx`,
`EvaluationSheetPane.tsx`, `RoadSettingsPane.tsx`, `locked/*` (consorziata senza Reglo).

Dal 23/12/2026 è una **sezione secondaria**: sta sotto `SecondaryHeader` (simbolo e «Fatto») e «Fatto»
(del guscio, `lib/ui/section-nav.ts`) riporta alla schermata principale di partenza. Le voci della colonna
non hanno fili (`ListSection nav`).

## Sezioni

Dal piano 004 (20/12/2026) l'**Area personale** è dentro questa pagina: nel menu dell'avatar resta solo «Impostazioni dell'account».
- Primo gruppo: **Il tuo profilo** (`profilo`: foto, email, reimposta password), Informazioni aziendali, Sede e luoghi.
- Ultimo gruppo, dopo Segretaria: **Abbonamento** (`abbonamento`) e **Contratto e fattura** (`documenti`).
- I tre pannelli stanno in `AutoscuoleAreaPersonalePage.tsx` (`ProfiloPane`, `AbbonamentoPane`, `DocumentiPane`), che non è più una pagina.
- `/user/autoscuole/area-personale` reindirizza a `?tab=settings&pane=profilo`; con `?pane=abbonamento|documenti|contratto` va alla voce corrispondente.
- Le voci personali (`PERSONAL_PANES`) ci sono per tutti: con «solo Segretaria» la barra mostra profilo, Segretaria e le voci dell'abbonamento; per la consorziata senza Reglo sono aperte (`AFFILIATE_OPEN_PANES`).
- Misure come le Impostazioni di Airbnb: titolo della barra 28/600 su una riga, voci 16 regolari #222 alte 56 (scelta 600 su #F7F7F7), titolo della sezione 32/600, azioni di riga 16 semibold sottolineate.

Sidebar a sinistra da `lg` in su; sotto `lg` le stesse voci sono una tab bar
(`UnderlineTabs`, design-system §4b-bis). Le sezioni restano montate quando
sono nascoste (`KeepAlivePane`): il cambio sezione è istantaneo.

## Posizione nell'URL (REG-778, 2026-11-24)

`/user/autoscuole?tab=settings&pane=<sezione>&sub=<sotto-scheda>`

- Senza `pane` si apre su **Il tuo profilo** (`profilo`, piano 004), anche con
  «solo Segretaria» e per la consorziata senza Reglo; una sezione non permessa
  torna al profilo.
  `pane=students` e `pane=payments` (link vecchi) portano a `bookings`.
- Cambio sezione = **push** (l'indietro del browser torna alla sezione di
  prima); cambio sotto-scheda = **replace** (al refresh si resta lì, l'indietro
  non ripercorre ogni scheda).
- Si scrive con `window.history` (`settings/settings-url.ts` →
  `writeSettingsUrl`): Next aggiorna `useSearchParams` senza giro sul server.
- Sotto-schede nell'URL con `useSettingsSubTab(keys, fallback)`: legge e scrive
  `sub` solo la sezione a schermo (`SettingsPaneActiveContext`, fornito da
  `KeepAlivePane`). Oggi: Prenotazioni e allievi (`generali`, `limiti`,
  `guide`, `app`, `crediti`/`prezzi`), Promemoria (`allievi`, `istruttori`,
  `mano`, `log`), Segretaria (`linea`, `comportamento`, `orari`, `istruzioni`).
  La scheda di default non compare nell'URL.
- Il dettaglio di un istruttore o di un veicolo (e le sue schede) non è
  nell'URL.

## Link in ingresso

`NovitaDialog`, `InviteCodeDialog`, `StudentWhatsAppButton` (`pane=reminders`
+ ancora del benvenuto → scheda «Manuale»), `AutoscuoleVoicePage`
(`pane=voice`), `AutoscuoleRoadPage` (`pane=road`), redirect di
`/user/settings` (`pane=business`) e `/user/autoscuole/settings`.

## Istruttori e Veicoli v2 (piano `plans/ui/004-impostazioni-v2.md`, fase 6, 20/12/2026)

Rifatte 1:1 sulle tavole approvate da Tiziano. Nessuna scrittura nuova: stesse
action e stesse route di prima.

**Forma dal 23/12/2026 (Tiziano):** un elenco a tutta larghezza a righe (volto o
miniatura, nome, una riga sotto) e la scheda nello stesso grande dialog degli
allievi (`components/students-v2/dialog/ProfileDialog.tsx`): identità a sinistra,
pill in cima a destra. Mai elenco e scheda affiancati. I pannelli di modifica nati
qui (`DialogPanel`: assenze, giorni speciali, gestione autonoma) dentro il dialog
diventano un livello con la freccia indietro. Le viste non in vista si montano a
zoom finito (`useAfterZoom`); Indietro del browser chiude la scheda
(`useCloseOnHistory`). La colonna delle Impostazioni è una lista piatta, senza
titoli di gruppo.

**Istruttori** (`tabs/InstructorsTab.tsx` + `components/pages/Autoscuole/instructors-v2/`)
- Elenco a righe: avatar (`NameAvatar` o foto), nome, sotto settimana tipo
  («Lun–Ven · 08:00–13:00», «A pubblicazione», «Orari da impostare» in nero),
  prossima assenza. Email e assenze arrivano da GET
  `/api/autoscuole/instructors/overview` (cache di modulo in `overview.ts`,
  prefetch all'apertura delle Impostazioni). La lista resta montata sotto la
  scheda.
- Scheda: dialog con pill Disponibilità, Malattia, Ferie, Gestione autonoma, Codice
  (l'ultima solo per chi gestisce i propri allievi).
- Disponibilità: «Chi decide gli orari» (`SegmentedControl` Predefinita /
  A pubblicazione, salva `settings.availabilityMode`); con la predefinita
  `WeekEditor.tsx` (un giorno per riga, più fasce, copia sui giorni attivi,
  salvataggio a ogni modifica; condiviso se i giorni sono uguali, per giorno
  altrimenti: l'interruttore «Orari diversi per giorno» non c'è più) e
  `SpecialDays.tsx` (mese a griglia, tocco o trascinamento su più giorni,
  `SidePanel` con Disponibile/Non disponibile, fasce, luogo della fascia,
  «Ripeti ogni settimana» = override ricorrente, «Torna alla settimana tipo»;
  scrive solo con «Salva»). Ex «Calendario» del vecchio Predefinito.
- Malattia e Ferie: `AbsenceTab.tsx` (periodi in corso/in arrivo e passati,
  pannello con calendario a intervallo e mezza giornata).
- Gestione autonoma e Codice: invariate (fase 7 del piano).

**Veicoli** (`tabs/VehiclesTab.tsx` + `vehicles-v2/VehicleDetails.tsx`)
- Elenco a righe: miniatura (auto 3D di Reglo Road del colore del veicolo, o
  della tinta dell'istruttore esclusivo; moto 3D), nome, sotto targa e patente; lo
  stato urgente in nero al posto della targa. Uso e orari stanno nella scheda.
  Le opzioni (modulo veicoli, scelta libera del percorso + percorso di default,
  auto al seguito per le moto) stanno in fondo in «Opzioni».
- Dettagli: righe con «Modifica» sul posto, una alla volta, ognuna salva solo
  i suoi campi (`saveVehiclePatch` → `updateAutoscuolaVehicle`): nome, targa,
  patente e cambio, colore su Reglo Road (solo con Road), «Chi lo usa»
  (Aperto/Pool/Esclusivo + «Orari dell'istruttore»), stato, disattiva/riattiva.
- Disponibilità del veicolo: invariata (fase 7).

testId per gli e2e: `instructor-row`, `instructor-detail`, `week-editor`,
`special-days`, `special-day-panel`, `vehicle-card`, `vehicle-row-<campo>`,
`vehicle-mode-*`, `vehicle-exclusive-instructor`, `vehicle-save`.

## Sede e luoghi, Prenotazioni e allievi, Policy tipi guida v2 (piano 004, fase 8, 20/12/2026)

Stesso stile di Istruttori e Veicoli: righe con «Modifica» che aprono il pannello laterale (`settings-v2/atoms.tsx` → `SettingsSidePanel`), numeri a contatore − + (`Stepper`, salvati 600 ms dopo l'ultimo clic con `useDebouncedCommit`), campi dipendenti sotto l'interruttore con dissolvenza.

- **Policy tipi guida** (`settings-v2/PolicyPane.tsx`): spenta = una riga sola; accesa = «Almeno una guida per tipo obbligatorio» e una riga per tipo con il riassunto («Obbligatoria · lun–ven, 18:00–23:00»). «Modifica» apre il pannello con obbligatoria, «A ogni ora | In una fascia», giorni e orario; obbligatoria e fascia si salvano insieme con un «Salva» (`saveLessonType` in `AutoscuoleResourcesPage.tsx`, una richiesta). testId `policy-pane`, `policy-type-<tipo>`.
- **Sede e luoghi** e **Prenotazioni e allievi**: vedi i file in `locations/` e `tabs/BookingsTab.tsx`; luoghi e indirizzi solo testo con gerarchia, senza icone di posizione (decisione di Tiziano).
- Atomi comuni (`SettingRow`, `Tiles`, `PanelTitle`, `FADE`, `TIME_FIELD`) spostati da Gestione autonoma in `settings-v2/atoms.tsx`.

## Pagellino, Reglo Road, Sala quiz, Promemoria e notifiche, Aspetto v2 (piano 004, fase 9, 20/12/2026)

Stesso linguaggio delle fasi 6–8: righe con «Modifica» e pannello laterale (`settings-v2/atoms.tsx` › `SettingsSidePanel`).

- **Pagellino** (`EvaluationSheetPane.tsx`): voci in righe con maniglia, «N stelline», «Modifica» e tre puntini. Il pannello ha nome, stelline (3 | 5) e «Come la vede l'istruttore». Ogni modifica (salva del pannello, elimina, riordino, interruttore) salva subito l'elenco intero con `saveEvaluationSheet`: non c'è più «Salva pagellino».
- **Reglo Road** (`RoadSettingsPane.tsx`): «Quando finiscono» (guide partite in anticipo) apre un pannello con le due scelte; «Aggiungi»/«Rinomina» delle segnalazioni nel pannello, con il controllo dei nomi doppi già nel modulo.
- **Sala quiz** (`SalaQuizSettingsPane.tsx`): card con l'indirizzo; il codice di collegamento si crea all'apertura del pannello «Collega una postazione»; «Scollega» e «Rigenera» chiedono conferma con `Sheet` dell'Agenda v3.
- **Promemoria e notifiche** (`settings-v2/RemindersPane.tsx`, richiamato da `tabs/SettingsTab.tsx`): tab Allievi | Istruttori | Messaggi | Ultimi invii. Ogni messaggio è una riga col sommario («60 minuti prima · app»); il pannello ha attivo, quando e «Dove arriva» (caselle `Check leading` del kit). Canali spenti = messaggio spento, come prima. Tolte le righe che non si potevano cambiare («Partono sempre»). Il messaggio di benvenuto si modifica nel pannello (prima `settings/WhatsAppWelcomeSection.tsx`, eliminato). `settings/RecentDeliveries.tsx` rifatto come lista semplice.
- **Aspetto** (`AspettoSettingsPane.tsx` + `settings-v2/AgendaColorPanel.tsx`): «Colore delle guide» in un pannello (per durata | per patente, colori, eccezioni) che salva tutto con un solo «Salva»; bordo dei mezzi automatici come riga «Bordo nero · Cambia»; nome degli allievi con segmentato; istruttori in agenda con maniglia e pallino colore a destra.

## Segretaria e Parco Allievi v2 (piano 004, fase 10, 20/12/2026)

- **Segretaria** (`VoiceSettingsPane.tsx`): una pagina sola a sezioni al posto delle quattro schede (`?sub=` non serve più); interruttori al tocco, numero di trasferimento, orari, saluto, trasferimento e istruzioni nel `SettingsSidePanel` con un solo «Salva»; «Prenotare guide» = una riga per `booking` + `voiceBookingEnabled`; linea in configurazione senza avviso giallo; conferma di disattivazione con `Sheet`. Dettagli: [voice-settings.md](voice-settings.md).
- **Parco Allievi** (Istruttori › istruttore › Gestione autonoma): via pastelli e navy, il «+» apre «Assegna allievi». Dettagli in [instructor-clusters.md](instructor-clusters.md).
- `SidePanel` del kit accetta `z` (livello) per aprirsi sopra un overlay; `SecondaryButton` accetta `className`.

## Caricamento (23/12/2026)

- Le letture passano da `readSettings(what)` → GET `/api/autoscuole/settings-read/[what]`: partono in parallelo e due riquadri che chiedono la stessa cosa fanno una richiesta sola. Permessi e dati sono quelli delle action esistenti (`lib/autoscuole/settings-reads.server.ts`). Le scritture restano server action. Le date arrivano come testo ISO.
- Restano server action in lettura: disponibilità del giorno (`getAvailabilitySlots`) e raggiungibilità dei canali (`getChannelReachAction`).
- Skeleton: `settings-v2/PaneSkeleton.tsx`, uno per riquadro, più `SettingsPageSkeleton` mentre arriva il codice della pagina. Un solo `Reveal` per riquadro.
