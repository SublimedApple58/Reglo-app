# Aspetto (Impostazioni account)

Pannello "Aspetto" (icona tavolozza) nell'overlay Impostazioni dell'account:
personalizzazione visiva dell'agenda. Tre sezioni: criterio colore dei blocchi
guida (durata | tipo patente), "Nome degli allievi" (REG-507) e "Istruttori in
agenda" — una sola lista dove si
trascina per l'**ordine delle colonne** (REG-449, 2026-09-13) e si tocca il
pallino per il **colore** (spostato qui da Gestisci istruttore, 2026-08-10). Il
colore istruttore tinge avatar/bande/stampa, NON i blocchi.

## Nome degli allievi (REG-507)

Terza sezione del pannello: **Nome e cognome** / **Cognome e nome**, setting per
autoscuola (`studentNameOrder` nel JSON `limits`, default `nome_cognome` — le
altre autoscuole non cambiano). Decide **sia** come si scrive il nome **sia**
l'ordine delle liste: chi legge "Rossi Mario" lo cerca alla R.

Fonte unica in `lib/autoscuole/student-name-order.ts` (client-safe):
`formatStudentName`, `formatStudentNameShort` (per il blocco agenda stretto,
abbrevia la parte *omessa*), `studentNameComparator`/`sortStudentsByName`
(`Intl.Collator` italiano, `sensitivity: "base"`: in produzione convivono
"VERONICA BILIOTTI" e "Luca rubino") e `asStudentNameOrder`.

**Dove è applicato: in tutta la web app.** Agenda (picker allievo, blocchi
settimana/giorno, popover di dettaglio, titoli, picker esame), lista Allievi,
Pratiche, dialog di riprogrammazione, Dashboard, Scadenze, Pagamenti,
Cancellazioni tardive, Annulla guida, Gestione guida di gruppo, Fuori
disponibilità, Statistiche quiz, e le pagine Consorzio (dettaglio autoscuola,
drawer allievo, Fatturazione). Ordinamento, ricerca e iniziali degli avatar
inclusi.

La **scrittura** su `User.name` resta sempre `Nome Cognome`: il setting è di
visualizzazione, non cambia il dato. E `studentMatchesQuery` è **indipendente
dall'ordine**, così chi scrive "Rossi Mario" lo trova anche dove l'app scrive
"Mario Rossi".

### Una sola fonte: il provider

`StudentNameOrderProvider` (`components/pages/Autoscuole/student-name-order-context.tsx`)
legge il setting **una volta sola** ed è montato in `AutoscuoleShell`; i
componenti lo consumano con `useStudentNameOrder()`. Fuori dal provider l'hook
torna il default, quindi un componente riusato altrove non esplode: al massimo
scrive "Nome Cognome".

> ⚠️ La pagina **Statistiche quiz** (`app/[locale]/autoscuole/quiz-stats`) vive
> FUORI da `AutoscuoleShell` e monta il provider per conto suo. Ogni nuova pagina
> fuori dallo shell che mostri nomi di allievi deve fare lo stesso.

### Perché "dati puliti" non esisteva

Il primo giro (22/09) aveva applicato l'ordine solo alle superfici che ricevono
già `firstName`/`lastName` separati, considerandole "a dati puliti" e lasciando
indietro quelle che mostrano il campo `name` grezzo. **Era una distinzione
sbagliata**: quei `firstName`/`lastName` li produce `parseNameParts`
(`lib/actions/autoscuole.actions.ts`) spezzando `User.name` sul primo spazio —
**la stessa identica euristica**, solo applicata prima, lato server. Le due
famiglie non avevano affidabilità diversa, e infatti il QA ha subito trovato la
tabella allievi del dettaglio autoscuola ancora in "Nome Cognome".
`splitStoredName` nel modulo condiviso è ora l'unico posto che indovina.


> ⚠️ **Debito noto.** `User.name` è **un unico campo di testo**: nome e cognome
> non esistono separati e si ricavano spezzando sul primo spazio. Sui nomi
> composti l'euristica sbaglia ("Maria Grazia Rossi" → nome *Maria*, cognome
> *Grazia Rossi*), e invertirli dà "Grazia Rossi Maria". In produzione sono
> **180 allievi su 1.288 (14%)** ad avere un nome di 3+ parole. Il modulo non
> risolve il problema: lo tiene in un posto solo. La correzione vera sono due
> colonne `firstName`/`lastName` con migrazione e backfill — vedi
> `plans/consorzio/002-richieste-federica.md`.

## Guide annullate (REG-623)

Riga «Mostra le guide annullate non ancora sostituite» (on/off, `cancelledLessonBlocks`
nel JSON `limits`, **default spento**) con anteprima del blocco rigato. Comportamento,
regola del sostituto e «Assegna sostituto» in
[cancelled-lesson-blocks.md](cancelled-lesson-blocks.md).

## Veicolo nei blocchi (REG-633)

Riga «Mostra il veicolo nei blocchi delle guide» (on/off, `agendaShowVehicle`
nel JSON `limits`, **default spento**), con anteprima di un blocco. Compare
**solo col modulo veicoli attivo** (`vehiclesEnabled`). Acceso, i blocchi guida
mostrano il **nome** del mezzo (mai la targa), troncato con ellissi se lungo;
una guida moto con altri mezzi diventa «Moto + moto extra + Auto al seguito»
(`agendaVehicleLabel` in `lib/autoscuole/agenda-vehicle-label.ts`, stessa
etichetta della home istruttore mobile).

- **Web**, Agenda v3 (`components/agenda-v3/`): accende la riga «Veicolo delle
  guide» di Vista (la scelta del singolo utente vince), in tutte e tre le viste.
- **Web**, agenda di consorzi e affiliate (`AutoscuoleAgendaPage`): colonne
  istruttore e vista Giorno.
- In entrambe (25/12/2026) il veicolo ha una riga sua ogni volta che nome, orario
  e veicolo entrano interi nell'altezza del blocco: a zoom 100% da 45 minuti in su (ora alta 86 px nella v3, 79 nell'altra).
  Nei blocchi più bassi: v3 solo nome e orario; agenda di consorzi e affiliate,
  accodato all'orario. Lì la patente ha una riga sua solo se entra anche lei,
  altrimenti va sulla riga dell'orario. Nella vista «colonne per Veicolo» del
  consorzio non si ripete (il mezzo è già l'intestazione).
- **Mobile**: `DayItinerary` (durata · veicolo) e griglia `WeeklyAgendaView`
  (terza riga, solo nei blocchi da un'ora in su). Allievo escluso. Interruttore
  in `Altro → Aspetto agenda`, sezione «Veicolo».
- Scritto da `updateAutoscuolaSettings` (web) e dall'endpoint scoped
  `PATCH /api/autoscuole/agenda-colors` (`updateAgendaColorSettings`, mobile,
  titolari e istruttori).
- Test: `tests/unit/autoscuole/agenda-vehicle-label.test.ts`.

## Patente nei blocchi (24/12/2026)

Riga «Patente nei blocchi» (on/off, `agendaShowLicense`, **default acceso**). Spenta,
i blocchi guida dell'agenda web (v3 e agenda di prima) non scrivono «B», «A2»…;
il colore per patente resta. I titoli degli esami («Esame B») non cambiano. Solo
web: l'app non la legge.

Ogni salvataggio del pannello chiama `refreshSettings()` (`agenda-cache.ts`): l'Agenda
v3 prende le preferenze nuove senza ricaricare la pagina.

## Data model

- Nessuna migrazione: `agendaColorCriterion` (valori `"durata"` default |
  `"patente"`), `agendaColorOverrides` (`{ durata?, patente?, eccezioni?:
  {key→hex} }`, colori personalizzati per voce) e `agendaColorExceptions`
  (`{key→boolean}`, on/off delle eccezioni pre-costruite) vivono nel JSON
  `CompanyService.limits`, normalizzati da `asAgendaColorCriterion` /
  `asAgendaColorOverrides` / `asAgendaColorExceptions` (chiavi note, default
  dal registry). Colore istruttore: `AutoscuolaInstructor.color`
  (vedi [instructor-colors.md](instructor-colors.md)).
- Ordine colonne: `agendaInstructorOrder` (array di id istruttore) nello stesso
  JSON `limits`, normalizzato da `asAgendaInstructorOrder`. Elenco anche
  **parziale**; array vuoto = ordine alfabetico (il comportamento storico).
- Ordine del nome allievo: `studentNameOrder` (`"nome_cognome"` default |
  `"cognome_nome"`) nello stesso JSON `limits`, normalizzato da
  `asStudentNameOrder`. Nessuna migrazione.
- Patente nei blocchi: `agendaShowLicense` (boolean, default `true`) nello stesso
  JSON `limits`. Nessuna migrazione.
- Veicolo nei blocchi: `agendaShowVehicle` (boolean, default `false`) nello
  stesso JSON `limits` (REG-633). Nessuna migrazione.

## Files

| File | Role |
|------|------|
| `lib/autoscuole/agenda-color-criterion.ts` | Costante `AGENDA_COLOR_CRITERIA`, tipo, default, normalizzatori + palette (`DURATION_COLOR_ENTRIES`, `LICENSE_COLOR_ENTRIES`, `durationColorEntry`, `licenseColorEntryForTag`) + `agendaBlockStyle(entry, overrideHex?)` (override → tinta alpha 0.20 **appiattita su bianco**, opaca, + custom property `--agenda-card-shadow` letta da `.agenda-card`, REG-468) — modulo client-safe, condiviso action↔UI |
| `lib/actions/autoscuole-settings.actions.ts` | `agendaColorCriterion` in patch schema, `AutoscuolaSettingsData`, `resolveAutoscuolaSettingsData`, `nextLimits` e risposta di `updateAutoscuolaSettings` |
| `lib/autoscuole/student-name-order.ts` | `STUDENT_NAME_ORDERS`, default, etichette, `asStudentNameOrder`, `formatStudentName`, `formatStudentNameShort`, `studentNameComparator`/`sortStudentsByName` — modulo client-safe condiviso action↔agenda↔liste↔pane (REG-507) |
| `lib/autoscuole/agenda-instructor-order.ts` | `asAgendaInstructorOrder` (normalizzatore), `agendaInstructorComparator` (ordinati per posizione, gli altri alfabetici in coda) e `sortInstructorsForAgenda` — modulo client-safe condiviso action↔agenda↔pane |
| `components/pages/Autoscuole/AspettoSettingsPane.tsx` | Il pannello: card radio criterio (anteprima chip override-aware) + link "Personalizza i colori" che apre on-demand la chip strip (una chip pillola per voce del criterio attivo, tap → `ColorSwatchPicker` via `renderTrigger`, reset "Colore standard") + lista "Istruttori in agenda": `Reorder`/`useDragControls` di `motion/react` (drag dalla sola maniglia, ↑/↓ da tastiera), auto-save al rilascio con rollback, link "Ripristina l'ordine alfabetico" + `ColorSwatchPicker` per riga (`taken`) |
| `components/pages/Autoscuole/AutoscuoleResourcesPage.tsx` | Wiring: `ConfigPane` union, `CONFIG_PANE_GROUPS` (gruppo Istruttori/Veicoli), `CONFIG_PANE_TITLES`, `PANES_NEEDING_RESOURCES`, `KeepAlivePane`; passa `instructors` + `changeInstructorColor` |
| `components/ui/proto-icons.tsx` | `PaletteProtoIcon` (tavolozza) |
| `components/ui/color-swatch-picker.tsx` | Esteso con `taken?: string[]` (swatch disabilitati se usati da altri) |
| `components/pages/Autoscuole/AutoscuoleAgendaPage.tsx` | Legge criterio+overrides al mount (`getAutoscuolaSettings`, cache Redis); `guideBlockColorStyle(item, licenseTag)` applica stile inline nei due siti di composizione (settimana `instrCardClass`, giorno `dayCardClass`) per ENTRAMBI i criteri; legenda dinamica override-aware |

## Behavior

- Criterio `"patente"`: SOLO le guide individuali normali prendono il colore
  della patente della guida, risolta via `licenseTagFor`/`studentLicenseById`
  (categoria allievo). Il cambio automatico NON cambia
  colore e non si scrive (REG-622): una B automatica è una B, la distingue il bordo (vedi
  sotto). Famiglie: B blu, BE indaco, AM lime,
  A1 smeraldo, A2 arancio, A rosa, C ambra, D fucsia, ADR ardesia, patente non
  impostata grigio. **REG-461**: una voce per OGNI patente gestita (anche
  CE/C1/C1E, DE/D1/D1E, CQC, ADR): le sotto-categorie hanno `parent` (C o D;
  la CQC merci ha C, la CQC persone — REG-766 — ha D) ed ereditano colore standard E override della madre finché non
  vengono personalizzate (`resolveColorOverride`). Nel pannello le chip sono
  raggruppate (`LICENSE_COLOR_GROUPS`: Auto, Moto, Camion, Autobus,
  Qualificazioni, Altro); la legenda agenda fonde nella riga della madre le
  sotto-categorie con lo stesso colore (`licenseLegendEntries`). Mirror mobile:
  `reglo-mobile/src/utils/agendaColors.ts`. Esami (viola), gruppi (teal/arancio), blocchi istruttore
  e stati no_show/cancelled (grigio) restano invariati.
- Colori personalizzabili per voce (entrambi i criteri): l'hex scelto dalla
  palette del picker viene declinato in tinta soft (alpha 0.20) + ombra in
  tinta così testo/badge restano leggibili; "Colore standard" rimuove
  l'override. I default replicano 1:1 le vecchie classi Tailwind.
- **REG-468 — contrasto blocco ↔ colonna istruttore**: ogni blocco dell'agenda
  (guide, esami, gruppi, blocchi istruttore, annullate) porta la classe
  `.agenda-card` (`assets/styles/globals.css`): solco bianco esterno 2px +
  alone scuro morbido + ombra in tinta (`--agenda-card-shadow`, inline per le
  guide via `agendaBlockStyle`, classe arbitraria per esami/gruppi/`blockTint`).
  **Nessun bordo disegnato**: la separazione è solo di profondità — un bordo in
  tinta era stato provato e scartato (feedback di Tiziano). L'unica eccezione è
  il contrassegno delle guide automatiche (REG-622, sotto). Prima i pastelli dei
  blocchi si fondevano con la banda della colonna (stessa famiglia di colore) e
  con gli override, che erano **translucidi** (rgba 0.20): ora la tinta override
  è appiattita su bianco, quindi opaca.
- **Eccezioni pre-costruite** (`AGENDA_COLOR_EXCEPTIONS`, registry nel modulo
  condiviso): regole toggleabili che VINCONO sul criterio (prima che matcha
  vince, in ordine di registry), ognuna con colore personalizzabile
  (namespace `eccezioni`) e con un campo `criteria` che dice in quali
  criteri ha senso (mostrata + applicata solo lì). Attuali: `exam_ready` (allievo "Pronto per
  l'esame" → viola, OFF, entrambi i criteri), `moto` (patente AM/A1/A2/A →
  stesso arancio per tutte, OFF, entrambi — nel criterio patente significa
  collassare le patenti moto in un colore unico). Match in
  `guideBlockColorStyle` via `studentColorFlagsById`
  (directory allievi: `licenseCategory`/`isMotoLicenseCategory`, `examReady`).
- **REG-622 — guide con mezzi automatici: un segno, non il colore** (2026-10-18; dal
  24/12/2026 «autom.» non si scrive più sui blocchi: lo dice solo il bordo, 1,5 px nell'Agenda v3).
  Prima avevano un ciano pieno (eccezione `automatic` nel criterio durata, voce
  `autom` nel criterio patente). Ora prendono il colore normale come tutte e,
  se è acceso "Contrassegna le guide con mezzi automatici" (sezione propria in
  Aspetto, sopra "Nome degli allievi"), un bordo interno 2px: nero `#111111` di
  default, colore scelto col `ColorSwatchPicker` (voce di reset "Nero
  (standard)", prop `resetHex`). Niente badge. Solo guide individuali normali
  (come prima: non esami, gruppi, annullate/assenti). Automatica = veicolo
  automatico OPPURE allievo sul percorso automatico (`isAutomaticLesson`).
  - Dati: `automaticLessonMarker` (bool) + `automaticLessonMarkerColor` (hex o
    null) in `CompanyService.limits`, niente migrazione. Lettura via
    `resolveAutomaticLessonMarker(limits)`: chi non li ha mai salvati eredita
    dai setting vecchi (spento solo se l'eccezione `automatic` era spenta;
    colore = override `eccezioni.automatic`, poi `patente.autom`). Ogni
    salvataggio di colori/settings li scrive espliciti (`automaticMarkerLimits`)
    perché la normalizzazione di eccezioni/overrides butta le chiavi vecchie.
  - Resa web: `.agenda-card` ha un primo strato `inset 0 0 0 2px
    var(--agenda-card-ring, transparent)`; `guideBlockColorStyle` aggiunge la
    variabile con `automaticMarkerStyle`. Il bordo vale anche sopra le eccezioni
    moto/esame. Legenda: riga "Bordo: guida con mezzo automatico" se acceso.
  - Mobile: stessa logica in `reglo-mobile/src/utils/agendaColors.ts`
    (`borderWidth` 2 + `borderColor` sui blocchi), riga nella schermata Aspetto
    agenda. Test: `tests/unit/autoscuole/automatic-lesson-marker.test.ts`,
    `tests/e2e/reg622-automatic-marker.auth.spec.ts`.
- Nel pannello le eccezioni sono nascoste dietro il link "Eccezioni" (badge
  col conteggio delle attive), accordion mutuamente esclusivo con
  "Personalizza i colori"; la lista mostra solo quelle del criterio attivo.
- La legenda mostra una sezione "Eccezioni" con le sole attive del criterio.
- La legenda agenda mostra i bucket durata oppure la palette patenti a
  seconda del criterio attivo, coi colori personalizzati applicati.
- **Ordine degli istruttori in agenda** (REG-449): l'ordine scelto nel pannello
  vale per tutta l'autoscuola e si applica a colonne vista Settimana, colonne
  vista Giorno, filtro "Istruttori", select istruttore dei dialoghi e anteprima
  di stampa. In `AutoscuoleAgendaPage` la lista `instructors` viene ordinata una
  volta sola (`sortInstructorsForAgenda`) e tutto il resto la eredita; le colonne
  della vista Settimana nascono invece dalle righe di
  `getInstructorAvailabilityForAgenda` e passano per lo stesso comparatore
  (`columnOrderComparator`). Casi limite: istruttore **nuovo** → in fondo, mai in
  mezzo; id di istruttore non più esistente → ignorato; filtro istruttori attivo →
  filtra soltanto, l'ordine relativo resta. La vista "colonne per Veicolo"
  (consorzio) non è toccata.
- ⚠️ La **palette colori posizionale** degli istruttori senza colore scelto resta
  agganciata all'**indice alfabetico** (due `sort` espliciti in agenda + stampa, e
  `alphaIndexById` nel pannello): riordinare le colonne non deve ricolorare
  nessuno.
- Setting a livello autoscuola (non per-utente); salvataggio auto-save con
  rollback su errore. Cache Redis limits invalidata da `updateAutoscuolaSettings`
  (l'agenda rilegge al mount successivo).
- In "Gestisci istruttore" (InstructorsTab) il picker colore NON esiste più.

## Mobile

L'endpoint `/api/autoscuole/settings` è **già completo per il mobile**: auth via
`requireServiceAccess` → `getActiveCompanyContext`, che accetta sia session web
sia bearer token mobile.

- **Ordine istruttori (REG-449)**: `agendaInstructorOrder` viaggia nello stesso
  payload GET ma il **mobile non lo consuma** (feature web-only per scelta: in
  app l'agenda istruttore è la propria, non una griglia di colonne). Se un domani
  servisse, basta ordinare la lista con `sortInstructorsForAgenda`.
- **Lettura (GET)**: `getAutoscuolaSettings` espone `agendaColorCriterion`,
  `agendaColorOverrides` e `agendaColorExceptions` a tutti i membri (nessun gate
  owner/admin), così anche un istruttore normale può leggere il criterio per il
  rendering. **Consumato dal mobile** (REG-403): la palette blocchi mobile è
  duplicata client-side in `reglo-mobile/src/utils/agendaColors.ts` (porta 1:1
  degli hex/soglie/eccezioni con resa "Airbnb soft" volutamente più soft del web)
  e legge questi campi via `AutoscuolaSettings`. Se cambiano hex/soglie/eccezioni
  o si aggiunge un criterio qui, aggiornare in parallelo quel file mobile.
- **Scrittura (PATCH)**: due strade sullo **stesso** JSON `limits`, dati coerenti.
  - **Web** (`AspettoSettingsPane`): `updateAutoscuolaSettings` (broad) —
    `canManageSettings = admin || isOwner`. Invariato.
  - **Mobile** (REG-403, pannello "Aspetto agenda"): endpoint **scoped**
    `PATCH /api/autoscuole/agenda-colors` → `updateAgendaColorSettings`, gate
    `canManageAgendaColors = admin || owner || instructor`. Scrive SOLO i 3 campi
    `agendaColor*` (nessun altro setting sensibile), quindi il permesso è allargato
    agli **istruttori** in sicurezza. Implementato in
    `reglo-mobile/src/screens/AppearanceSettingsScreen.tsx`. Per estendere l'editing
    agli istruttori **anche da web**, spostare le 3 chiamate del pane su questa
    action ed esporre il pane ai ruoli non-owner.
