# Agenda web v3

Agenda del titolare riprogettata da zero (piano `plans/ui/002-agenda-v3.md`, dicembre 2026). È l'Agenda predefinita della scheda `?tab=agenda` per le autoscuole. Consorzi e affiliate col selettore «Consorzio» restano su `AutoscuoleAgendaPage`, perché la v3 non ha ancora le colonne per veicolo né le guide delle affiliate. Con `?v3=0` chiunque riapre la vecchia.

## File (`components/agenda-v3/`)

| File | Cosa fa |
|------|---------|
| `AgendaV3Page.tsx` | Toolbar, stato del pannello unico (`detail | move | new | request`), bozza in griglia, `?date=`, `?guideRequestId=` |
| `Grid.tsx` | Giorno, Settimana con tutti, Settimana di un istruttore. Gesti sul DOM (trascina, allunga, disegna, scorrimento ai bordi, quarti d'ora), `zoom` = altezza righe, `useHourZoom` = zoom con i gesti |
| `model.ts` | Dal bootstrap ai blocchi: colori di Aspetto, corsie, fasce fuori disponibilità |
| `agenda-cache.ts` | Cache per settimana e richieste (bootstrap, `GET /api/autoscuole/agenda/availability`, `GET /api/autoscuole/settings`, in parallelo: niente server action, che Next mette in fila). `prefetchAgenda()` parte dal guscio delle schede prima del codice dell'Agenda; impalcatura dell'ultima visita per lo skeleton (`reglo-agenda-v3-layout`) |
| `use-agenda-data.ts` | Hook della settimana sopra la cache: settimane vicine, rinfreschi silenziosi, «fuori disponibilità»; al primo caricamento aspetta anche le impostazioni (colori) |
| `AgendaSkeleton.tsx` | Skeleton con le classi e le misure della griglia vera (`AgendaGridSkeleton` sopra la griglia mentre arrivano i dati; `AgendaSkeleton` pagina intera mentre arriva il codice) |
| `DetailPanel.tsx` | Dettaglio di guida, esame, guida annullata (con «Assegna sostituto»), eventi, e `AgendaPanel` (un solo `SidePanel` per tutto) |
| `GroupPanel.tsx` | Guida di gruppo con la gestione completa (partecipanti, moto per posto con scambio, inviti, posti, veicoli, nota, riga «Con» = altri istruttori senza tetto con «Salva», REG-1013). Al posto di `GroupLessonManageDialog` |
| `MovePanel.tsx` | «Spostare la guida?» / «Cambiare la durata?» dopo un gesto, e «Sposta» dal pannello |
| `NewPanel.tsx` | «Nuova guida» singola e multipla («Ripeti ogni settimana», prova a vuoto `checkAutoscuolaAppointmentBatch`) |
| `NewOthers.tsx` | Nuovo esame, nuovo blocco (con ricorrenza), nuova guida di gruppo (riga «Con»: principale + quanti colleghi si vuole, `coInstructorIds` di `createGroupLesson`, REG-1013) |
| `LatePanel.tsx` | La decisione su una cancellazione tardiva («Segna da pagare» / «Non far pagare», coi crediti «Trattieni» / «Restituisci»; mai «addebita»: non parte nessun prelievo). L'elenco non è più in Agenda (24/12/2026): sta in Allievi › «Da fare», nella campanella e nella scheda allievo (`LateDecisionPanel`, `LateOneView`). Nel dettaglio, in ordine, Prenotata il (`createdAt`), Guida prevista, Annullata il, Preavviso. Una guida passata registrata a posteriori ha `createdAt` dopo l'inizio: lo dice «Registrata dopo la guida». `useLateData` legge `GET /api/autoscuole/late-cancellations` (admin e titolari, 403 agli altri) e scrive con `resolveLateCancellation`. Una copia sola dei dati per tutte le pagine. In Agenda si apre solo da «Penale: Da decidere» di una guida annullata |
| `RequestPanel.tsx` | Richiesta guida del consorzio: accetta, proponi un altro orario, rifiuta |
| `OutsideSheet.tsx` | «N in sospeso» (REG-882 piano 023): esami del Portale non in agenda («Mettilo in agenda» → «Nuovo esame» già compilato) e «Guide fuori orario»: tieni o cancella, con conferma nella riga (stesse rotte di `OutOfAvailabilitySheet`, che resta per l'Agenda di prima). Il link nella testata è uno solo: «N in sospeso» |
| `portale-agenda.ts` | REG-882 piano 023: GET `/api/autoscuole/portale/agenda` (sedute per «Nuovo esame», esami del Portale non in agenda), avviata con l'agenda, in cache; solo col Gestionale |
| `toolbar.tsx` | Filtri salvati nel browser (`reglo-agenda-v3-filters`): `AgendaFilters` (Istruttore, Veicolo, Tipo di guida, Stato con «Mostra le guide annullate», Vista con settimana/giorni/orario), ricerca, menu «…», legenda, dati di stampa |
| `filter-menu.tsx` | Filtri condivisi con Allievi (piano 005): bottone «Filtri» col pallino → menu con un filtro per riga e cosa è scelto → dialog stretto (`Sheet narrow`) con «Azzera» e la CTA nera «Mostra N …» contata sulla bozza; «Rimuovi filtri» in fondo al menu. Come i filtri di prod (`filters/ToolbarFilters.tsx`), ripuliti in v2 |
| `panel-kit.tsx`, `kit.tsx`, `agenda.module.css` | Pezzi comuni e token (Aula/sala quiz) |

## Regole
- Nessuna azione nuova lato server (eccetto la correzione delle guide passate per l'istruttore, sotto): la v3 usa le stesse server action dell'Agenda di prima. Le aggiunte del 20/12:
  - `notifyStudent` facoltativo su `annulAutoscuolaAppointment` e `rescheduleAutoscuolaAppointment`;
  - `instructorId` su `rescheduleAutoscuolaAppointment` (non per gruppi ed esami);
  - numeri al posto dei Decimal in `updateAutoscuolaAppointmentDetails`.
- Pannello unico: dettaglio, sposta, nuova e richiesta sono lo stesso `SidePanel`, cambia solo il contenuto (in dissolvenza).
- `SidePanel` (kit) si chiude con la X, con Esc e con un clic in un punto qualsiasi fuori (piano 005, 20/12/2026). Non chiude: clic dentro menu, tendine, calendari o dialog aperti sopra (`[role=dialog|menu|listbox]`, popper Radix, `data-keep-panel`), né un clic che apre un altro contenuto nel pannello (cambia `contentKey`). Vale per tutti i pannelli laterali v2 (Agenda, Allievi, Istruttori, Impostazioni).
- Le regole di precompilazione sono quelle dell'Agenda di prima, esportate e non copiate (`resolveCreateVehicleId`, `vehicleOfferedInCreate`, `vehicleUsableInCreate` da `AutoscuoleAgendaPage`; `resolvePrefilledLocation`, `resolveGroupPrefilledLocation`).
- Conferme del server (passato, limite settimanale, pausa, crediti): fogli del kit, mai `window.confirm`.
- e2e: gli smoke aprono la v3 (`data-testid="autoscuole-agenda-page"`). Gli spec dell'Agenda di prima puntano a `?v3=0`.
- Cambio di tipo in «Nuova …»: la chiave del pannello non contiene il tipo (`new:<sotto-vista>`), così il pannello non sfuma; `TypeFade` del kit sfuma solo i campi e l'etichetta del bottone.
- Titolo del periodo: a cavallo di mese i mesi si abbreviano («28 dic – 2 gen»), il testo non si taglia mai.
- Dentro i blocchi (fix Robatto, 22/12/2026):
  - guide moto, singole e di gruppo, con il tipo impostato: una riga sempre visibile (non dipende da Vista) con icona a linea e «Birilli»/«Strada» (`GridBlock.motoType`, dalle singole `motoLessonType`, dai gruppi `groupLessonMotoType`);
  - «Allievi» di Vista: un allievo per riga (`GridBlock.peopleList`) finché c'è spazio, poi «+N altri»; mai una lista troncata a metà;
  - ore non disponibili: velo grigio pieno (`.off`, dal 24/12/2026 senza diagonali), le ore libere restano bianche;
  - default di Vista per autoscuola: `limits.agendaBlockDetails` (acceso per Macchiavello e Robatto), accende veicolo, allievi e note; la scelta del singolo utente vince.
  - veicolo (25/12/2026): lo accende anche `agendaShowVehicle` (Aspetto). Da un'ora in su, con le righe al 100% (da 50 minuti al 120%, da 45 al 134%), ha sempre una riga sua sotto l'orario: se coi margini normali non entra, il blocco usa quelli stretti (`squeeze` in `Grid.tsx`); se c'è posto per una riga sola viene prima di «Birilli»/«Strada».
- Zoom delle ore (25/12/2026), solo Agenda v3: pinch sul trackpad, ctrl/cmd + rotella sulla griglia, o «Altezza righe» − / + nel menu «…». Livelli `HOUR_LEVELS` 45 / 64 / 77 / 86 px l'ora (`agenda-cache.ts`): il gesto è continuo e al rilascio si aggancia al più vicino; l'ora sotto il puntatore resta ferma (coi bottoni, quella al centro). Le misure verticali sono in ore (`vh()` = `calc(var(--hh) * …)`): durante il gesto `useHourZoom` scrive solo `--hh` e lo scorrimento, React ridisegna una volta sola a griglia ferma. Quindi in `Grid.tsx` mai `top`/`height` in px calcolati da `HH`. Salvato nel browser con i filtri (`zoom`, rapporto con `HOUR_PX`).
- Gruppi, nota per allievo (`GroupPanel`, `SeatNote`): sotto ogni partecipante «Aggiungi nota» o la nota in grigio; il tocco apre il campo nella riga (altezza che scorre, 180 ms) e «Salva» scrive `notes` sul posto con `updateAutoscuolaAppointmentDetails`, come il vecchio `GroupLessonManageDialog`.
- Fix New Drive (22/12/2026):
  - durate di «Nuova guida» e «Gruppo» = quelle configurate (`lessonDurations` in `panel-kit`: istruttore autonomo → `bookingSlotDurations` dell'autoscuola → `BOOKABLE_LESSON_DURATIONS`), dal campo `bookingDurations` del bootstrap; una durata fuori lista compare in fondo già scelta (`durationOptions`);
  - «Sposta»: Giorno, Inizio e Fine in vista nel pannello (`WhenFields`); se il giorno esce dalla settimana visibile l'agenda ci va (`setAnchor`);
  - blocchi: seconda riga sempre «inizio – fine · patente» (`GridBlock.license`); nelle colonne strette della Settimana a più istruttori forma compatta «9:00–9:50 · B», troncata coi puntini;
  - `rescheduleAutoscuolaAppointment`: anche l'istruttore corregge orario e durata delle SUE guide passate o già fatte (presente/completata/assente), come il titolare (correzione dello storico, nessun avviso all'allievo, niente controllo di fascia oraria). Le guide dei colleghi restano rifiutate.
- Guide dei colleghi (23/12/2026): per l'istruttore semplice (`INSTRUCTOR`, non admin) le guide di un altro istruttore non hanno «Sposta» né trascinamento o allungamento (`GridBlock.locked`, `BlockHit.locked`), come rifiuta `rescheduleAutoscuolaAppointment`. Il dato arriva da `viewer.moveOnlyInstructorId` della rotta bootstrap, calcolato fuori dalla cache (che è per autoscuola). Titolare e titolare-istruttore invariati; gruppi, esami ed eventi non cambiano.
