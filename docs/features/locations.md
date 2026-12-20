# Sede e luoghi guida

Sede dell'autoscuola (luogo di default di ogni guida) + luoghi extra da cui le guide possono partire. Gestiti dal pane Impostazioni → "Sede e luoghi"; mostrati agli allievi nel dettaglio della guida (Google Maps se posizione precisa).

## Modello dati (Prisma)

`AutoscuolaLocation`: `companyId`, `name`, `isDefault` (la sede, una per company), `isPrecise`, `address`, `latitude`/`longitude` (Decimal), `placeId` (Google), `createdByUserId` SetNull, **`licenseCategories String[]`** (REG-409: tipi di patente serviti dal luogo), **`licenseTransmissions Json`** (REG-725: cambio per patente, `{ "B": "automatic" }`, assente = entrambi; migrazione additiva `20261110120000_location_license_transmissions`).

## REG-725 (05/11/2026) — stessa patente in più luoghi + cambio per patente

**Supera l'esclusività descritta più sotto** (le righe «Esclusività» e
«Acceso, l'esclusività resta» sono storia). Piano: `plans/autoscuole/reg-725-luoghi-patenti-cambio.md`.

- **Dato**: `licenseTransmissions` accanto a `licenseCategories`. Unico punto di
  scrittura `setLocationLicenseCategories`: non toglie più niente agli altri
  luoghi, tiene solo i cambi delle patenti presenti (CQC/ADR mai) e, se il
  client non manda i cambi, conserva quelli salvati. Archiviare azzera entrambi.
- **Regola** (`location-for-license.ts`, decisioni di Tiziano): «compatibile» =
  il luogo fa patente E cambio della guida (veicolo scelto, altrimenti percorso
  dell'allievo; cambio ignoto = qualsiasi). Una patente che non è assegnata a
  nessun luogo vale ovunque → chi non usa la funzione ha la regola di prima.
  1. principale dell'allievo se compatibile; 2. l'unico compatibile tra i suoi
  luoghi (REG-705); 3. l'unico compatibile dell'autoscuola; 4. più compatibili:
  sede se è tra questi, altrimenti **nessuna precompilazione**; 5. nessun
  compatibile: sede. Gruppi: compatibile con TUTTI i veicoli; default degli
  allievi solo se concordi e compatibile.
- **Backend** (prenotazione allievo, lista d'attesa, gruppo senza luogo): stessa
  regola, al passo 4 ambiguo → sede (serve sempre un valore). Il luogo della
  fascia (REG-705) resta prima di tutto.
- **UI web**: modale con «Patenti e cambio» (`LicenseTransmissionPicker.tsx`:
  tasti squadrati, riga del cambio Entrambi · Manuale · Automatico, «Anche su …»
  / «Solo qui»); la modale ha intestazione e piede fissi e il corpo scorre (anche
  a 390px e in finestre basse: sotto 760px di altezza l'illustrazione si
  rimpicciolisce, sotto 600 sparisce). Card: riga di testo «Patenti  B solo
  automatico · A1» al posto delle etichette. Agenda e guide di gruppo: se la
  scelta è ambigua il campo resta vuoto («Scegli il luogo») e il menu mostra
  prima «Fanno B manuale», poi «Altri luoghi».
- **Mobile**: `reglo-mobile/src/utils/locationForLicense.ts` è la copia 1:1 del
  resolver; il `BookingForm` la applica (vedi doc mobile).
- **E2E**: `tests/e2e/reg725-luoghi-patenti-cambio.auth.spec.ts`.

## Luogo per tipo di patente (REG-409) — OPZIONALE da ottobre 2026

Il titolare assegna a ogni luogo (sede compresa) uno o più **tipi di patente**;
creando una guida il campo "Luogo" si precompila di conseguenza.

### L'interruttore

In fondo al pane "Sede e luoghi" c'è **"Luoghi diversi per tipo di patente"**
(`limits.locationsByLicense`, nessuna migrazione). Spento — che è il caso della
quasi totalità delle autoscuole — **ogni luogo vale per tutte le patenti** e la
precedenza si accorcia a *default dell'allievo → sede*.

Perché è nato: in produzione, a ottobre 2026, **solo 2 luoghi su tutte le
autoscuole** avevano delle patenti assegnate, e in entrambi i casi stavano su un
luogo secondario mentre la sede non ne aveva nessuna — con l'effetto che ogni
guida di quella patente si precompilava fuori sede. L'esclusività (una categoria
in un luogo solo) era una gabbia: chi fa la B in due posti non poteva dirlo.

- **Default senza scelta esplicita**: la chiave nei limits nasce assente, e
  allora lo stato si **deduce dai luoghi** — acceso se almeno uno ha delle
  patenti assegnate (`locationsByLicenseEnabled`, modulo puro). Così le due
  autoscuole che lo usavano continuano esattamente come prima **senza che
  nessuno abbia toccato i loro dati**, e tutte le altre partono spente. Dal
  primo salvataggio in poi il valore è esplicito.
- **Spegnere non cancella niente**: le categorie restano in database e tornano
  identiche riaccendendo. La modale, da spenta, **omette** `licenseCategories`
  dal salvataggio (`undefined`, non `[]`) — mandare una lista vuota
  cancellerebbe assegnazioni che l'utente non ha mai visto.
- **Un punto solo di applicazione**: `listLocationsForCompany` è l'unica porta da
  cui i luoghi raggiungono i client (pane, agenda web, dialog guide di gruppo,
  mobile) e da spenta restituisce le categorie **vuote**. Nessun consumatore sa
  che l'interruttore esiste. Lo stesso filtro è applicato nei due resolver
  server-side (`resolveStudentBookingLocationId`,
  `resolveGroupLessonLocationId`), che leggono i luoghi per conto loro.
  Chi aggiunge un terzo lettore di luoghi deve passare da
  `withoutLicenseCategories`, o il flag lo salta.
- **Acceso, l'esclusività resta** (decisione di prodotto, ottobre 2026): una
  categoria in un luogo solo, altrimenti il precompile diventerebbe
  indeterminato — con la B su due luoghi nessuno saprebbe spiegare perché esce
  l'uno invece dell'altro.
- `getAutoscuolaSettings` espone il valore **grezzo** (`boolean | null`), non lo
  stato effettivo: dedurlo richiederebbe una query sui luoghi, e quella funzione
  sta nel percorso caldo di quasi ogni schermata. Lo stato lo calcola chi ha già
  i luoghi in mano, con la stessa funzione pura del server.

- **Esclusività**: una categoria appartiene a UN solo luogo per company —
  altrimenti il precompile sarebbe ambiguo. Applicata in transazione da
  `setLocationLicenseCategories` (`lib/autoscuole/locations.ts`): assegnare una
  categoria a un luogo la TOGLIE agli altri. Il picker mostra le categorie già
  prese in grigio (cliccabili: selezionarle le sposta).
- **Archiviazione**: `softDeleteLocation` azzera `licenseCategories`, altrimenti
  un luogo eliminato terrebbe in ostaggio la categoria.
- **Resolver** (puro, testato): `lib/autoscuole/location-for-license.ts`.
  - `lessonLicenseCategory(student, vehicle)` — la patente della guida è quella
    del **veicolo** se selezionato (è il veicolo a fare la guida: un allievo A2
    su una moto A1 fa una guida A1), altrimenti il percorso dell'allievo.
  - `resolvePrefilledLocationId(...)` — **precedenza**:
    1. luogo di default dell'ALLIEVO (REG-392, `CompanyMember.defaultLocationId`,
       solo se il luogo esiste ancora)
    2. luogo assegnato alla PATENTE della guida
    3. SEDE (`isDefault`)
  - Doppia assegnazione (possibile solo per scrittura concorrente): vince il
    primo della lista, che arriva ordinata `isDefault desc, name asc` → esito
    deterministico, mai casuale.
- **Guide di GRUPPO** (follow-up 2026-09-19): fino a ieri non avevano proprio il
  campo Luogo — né a schema né in UI — quindi finivano sempre in sede. Ora
  `AutoscuolaGroupLesson.locationId` (migrazione
  `20260919090000_group_lesson_location`, additiva e nullable) tiene il luogo a
  livello di **container** — un gruppo è un evento solo, in un posto solo — e
  il luogo viene **copiato su ogni posto** (`AutoscuolaAppointment.locationId`)
  nei 3 punti che creano una seat (`createGroupLesson`,
  `addGroupLessonParticipant`, `respondGroupLessonInvite`): è dalla seat che
  l'allievo lo vede, perché app e dettaglio guida leggono
  `AutoscuolaAppointment.location`.
  - **Precedenza al plurale** (`resolveGroupPrefilledLocationId`, puro e
    testato): un gruppo ha più allievi e, in moto, più veicoli, quindi la regola
    della guida singola si legge così: **default degli allievi pre-inseriti se
    sono concordi** (chi non ne ha uno non esprime preferenza e non blocca gli
    altri) → **luogo della patente se i veicoli concordano** → **sede**. A
    preferenze in conflitto si scende al gradino dopo invece di sceglierne una
    a caso.
  - **Quale patente in moto**: quella della **flotta**, mai l'auto al seguito —
    è un accessorio di categoria B e manderebbe ogni gruppo moto al luogo della
    B. Flotta mista che punta a luoghi diversi → sede.
  - **Il backend risolve anche senza il campo**: `createGroupLesson` accetta
    `locationId` opzionale e, se manca, applica la stessa precedenza via
    `resolveGroupLessonLocationId` (`lib/autoscuole/locations.ts`). Così un
    client che non lo manda (mobile, dove il campo non c'è ancora) non ricade
    automaticamente in sede.
  - **UI**: select "Luogo" nel `GroupLessonCreateDialog`, sotto i veicoli. Si
    ricalcola al cambio di veicolo/flotta/allievi finché non lo si tocca a mano
    (`locationTouchedRef`), stesso patto dell'agenda. Le guide di gruppo
    **vuote** portano il loro luogo anche nella riga sintetica `gl-empty:`
    dell'agenda, che prima aveva `location: null` per definizione.
  - **Non ancora modificabile dopo la creazione**: `updateGroupLesson` non tocca
    il luogo (e il dialog di gestione non lo mostra). Per cambiarlo si passa
    dalla singola seat.
- **Granularità** (superata da REG-725, ora c'è il cambio): solo la categoria patente, nessuna distinzione manuale/
  automatico ("B" copre entrambi). Anche in agenda la B automatica ha il colore
  della B: la distingue il bordo (REG-622).
- **Agenda web** (`AutoscuoleAgendaPage`): ricalcolo al cambio **allievo**
  (sempre, azzerando il flag) e al cambio **veicolo** (solo se il titolare non
  ha scelto il Luogo a mano — `createLocationTouchedRef`). Toccare il select
  alza il flag; cambiare allievo lo azzera (cambio di contesto completo).
- **Prenotazione dell'allievo da app** (follow-up 2026-09-19): non ha un campo
  Luogo, ma non finisce più sempre in sede — `createBookingRequest` e
  `respondWaitlistOffer` applicano la **stessa precedenza** via
  `resolveStudentBookingLocationId` (`lib/autoscuole/locations.ts`), che carica
  luoghi + `CompanyMember.defaultLocationId`/`licenseCategory` e delega al
  resolver puro. La patente della guida viene dal **veicolo assegnato dal
  matcher**; senza veicolo (o col modulo Veicoli spento) si ricade sul percorso
  dell'allievo.
- **Mobile** (superato da REG-725, ora implementato): NON implementato, al contrario di quanto diceva questa pagina
  fino a ottobre 2026. In `reglo-mobile/src` non esiste `utils/locationForLicense.ts`
  e non c'è **nessuna** occorrenza di `licenseCategories`: il `BookingForm`
  mobile non applica la precedenza per patente. Quando la guida la crea il
  mobile senza mandare il luogo, a risolvere è il backend
  (`resolveGroupLessonLocationId` / `resolveStudentBookingLocationId`), che ha
  la regola giusta — quindi il buco si vede solo nel campo precompilato a
  schermo, non nel dato salvato.

## Foto della sede (REG-639, ottobre 2026)

La copertina che gli istruttori vedono nell'app mobile, in testa a
**Disponibilità**. La carica il **titolare** dal pane Impostazioni → «Sede e
luoghi», card «Foto della sede» in cima (`locations/SedeCoverCard.tsx`).

- **Solo la sede** (`isDefault`): gli altri luoghi sono parcheggi e punti di
  ritrovo, non sedi, e non hanno il riquadro. Nessun campo «tipo» sui luoghi:
  la distinzione è `isDefault`.
- **Dato**: `AutoscuolaLocation.coverPhotoKey` (migrazione additiva
  `20261101120000_location_cover_photo`), chiave R2
  `companies/{companyId}/locations/{locationId}/cover-{uuid}.jpg`.
- **Route**: `POST /api/uploads/location-cover` (form `file`) carica o
  sostituisce, `DELETE` rimuove. Solo titolare (`isOwner`), sempre sulla sede
  dell'autoscuola attiva. Logica in `lib/autoscuole/location-cover.ts`.
- **Peso**: il browser rimpicciolisce a 2000 px JPEG prima di inviare (limite
  4,5 MB del body Vercel; la route accetta max 4 MB); il server normalizza con
  `sharp` (rotazione EXIF, metadati e GPS tolti, JPEG 1600 px q82).
- **URL che non scade**: `getSignedAssetUrl` restituisce l'URL pubblico R2
  (`R2_PUBLIC_BASE_URL` è impostato in tutti gli ambienti). Ogni caricamento ha
  una chiave nuova (cache immutabile senza rischio di foto vecchia); la chiave
  precedente viene cancellata da R2 (best-effort).
- **Lettori**: `getAutoscuolaLocations` aggiunge `coverPhotoUrl` a ogni luogo
  (pane web); `/api/mobile/me` aggiunge `coverPhotoUrl` a ogni company
  (`resolveCoverPhotoUrls`): foto del luogo di default del membro
  (`CompanyMember.defaultLocationId`) se ne ha una, altrimenti della sede,
  altrimenti `null` → l'app usa il segnaposto `SEDE_COVER_FALLBACK`. Nessuna
  assegnazione istruttore→sede (decisione di Tiziano 28/10).

## Backend — API routes

- `GET/POST /api/autoscuole/locations` — lista / crea luogo custom
- `PATCH/DELETE /api/autoscuole/locations/[id]` — modifica / elimina luogo custom
- `PUT /api/autoscuole/locations/default` — upsert della sede (solo titolare)

Create/update/default accettano `licenseCategories?: LicenseCategory[]`
(validato su `LICENSE_CATEGORIES`); ometterlo lascia le categorie invariate.

## Web (pane Impostazioni, redesign 2026-07-12 dal proto #config-tab-sede)

- `components/pages/Autoscuole/locations/LocationsSection.tsx` — pane: onboarding se la sede manca O non è mai stata configurata (illustrazione `public/images/settings/sede-autoscuola.png` 172px + CTA navy "Imposta la sede"), poi card "Sede dell'autoscuola" (link Modifica sottolineato, hover thickness 2) + card "Altri luoghi guida" (Aggiungi, righe #fafafa con pin navy, bottoncini 32px Maps/matita/cestino, empty state grigio).
- Sezione **"Tipi di patente"** nella modale (REG-409), in fondo, dopo
  l'Indirizzo. Il resto della modale NON è toccato.
  - I gruppi (`licenseCategoryGroupsForMode`, in `lib/autoscuole/license.ts` —
    Auto/Moto/Camion/Autobus + Qualificazioni per i consorzi) si **impacchettano
    in orizzontale** (`flex-wrap` sulle celle, non una colonna di sezioni): le 10
    patenti stanno in due righe. Regge anche la lista consorzio.
  - **Palette neutra** (richiesta esplicita, 2026-09-18: niente arcobaleno).
    Non selezionata = tasto su fondo tenue `#f4f5f7` — la superficie dei campi
    della modale — **senza bordo**: a 28px di altezza il contorno fa più rumore
    del contenuto. Selezionata = accento nero `#111111` + ombra in tinta scura
    (la regola "la separazione la fa la profondità", in monocromatico).
    Già assegnata a un altro luogo = tratteggio diagonale grigio + tooltip col
    nome del luogo; resta cliccabile e selezionarla sposta la patente qui.
  - **Contatore** `N ASSEGNATE` in linea col titolo e **hint contestuale** di una
    riga sola che NOMINA la prima patente presa da un altro luogo (`firstTaken`),
    invece di ripetere la regola in astratto. Senza conflitti l'hint ricorda che
    il luogo di default dell'allievo ha la precedenza.
  - Il riquadro riusa il bordo del box "Posizione precisa" (`1.5px #ededed`,
    radius 12): nessun contenitore nuovo.
  - **Storia**: la prima versione era una colonna di gruppi con chip outline e
    tre righe di spiegazione (bocciata: banale e dispersiva); la seconda usava i
    colori patente di `LICENSE_COLOR_ENTRIES` (bocciata: troppo colore). Se
    qualcuno ci ritorna sopra, il vincolo è: denso, neutro, niente tinte.
- Le card della lista mostrano i tag delle patenti assegnate; il segnaposto
  "Nessuna patente assegnata" compare SOLO se almeno un luogo ha delle categorie,
  così chi non usa la funzione non vede placeholder vuoti.
- La lista categorie dipende da `consortium`, passato
  `AutoscuoleResourcesPage` → `SettingsTab` → `LocationsSection`.
- `components/pages/Autoscuole/locations/LocationPanel.tsx` — (piano 004 fase 8, 20/12/2026, sostituisce `LocationFormDialog`) pannello laterale `SettingsSidePanel` per «Aggiungi luogo», «Modifica luogo» e «Sede»: Nome flottante, Indirizzo con autocomplete Places (`use-places-autocomplete.ts`) e suggerimenti in sovrapposizione sotto il campo (solo testo, niente spillo), patenti a tessere 4 per riga e «Cambio» (`LicenseTransmissionPicker.tsx`: segmentato unico Manuale | Automatico | Tutti e due, «Diverso per patente» apre una riga per patente, aperta da sola se i cambi salvati sono diversi). Niente interruttore «Posizione precisa»: indirizzo scelto dai suggerimenti = posizione precisa, campo vuoto = posizione generica (stessi valori inviati alle API). CTA nera «Aggiungi luogo» / «Salva» (`data-testid="location-panel-save"`). La pagina (`LocationsSection.tsx`) ha tre sezioni: «Sede» (foto `SedeCoverCard` 300×200 + righe Indirizzo/Patenti), «Luoghi guida» (righe di solo testo, «Modifica» + menu ⋯ con «Apri in Google Maps» ed «Elimina luogo», conferma prima di eliminare) e «Opzioni» (interruttori; pausa tra luoghi con contatore `Stepper`, in `LocationAvailabilityCard.tsx`).
- Voce sidebar Impostazioni: icona `FoldedMapIcon` SVG inline (mappa piegata SQUADRATA del proto; lucide `Map` è la variante arrotondata, sbagliata).
- **Gotcha onboarding**: la registrazione (company.actions / user.actions) crea SEMPRE una sede default automatica `Sede {nome}` senza indirizzo → `!sede` non basta. "Non configurata" = niente address/placeId/isPrecise E `updatedAt - createdAt < 5s`; qualsiasi salvataggio dal dialog bumpa `updatedAt` e fa sparire l'onboarding per sempre.

## Gotcha

- L'import lucide `Map` va aliasato (`Map as MapIcon`) in AutoscuoleResourcesPage: il file usa `new Map()` e l'import shadowerebbe il costruttore.
- "Posizione generica" = `isPrecise:false`: niente indirizzo/coordinate salvate (il form li azzera al submit).
- La validazione richiede coordinate agganciate da un suggerimento Places: digitare l'indirizzo senza selezionarlo non abilita il Salva.

## Connessioni

- **Appointments/booking**: il luogo è selezionabile su guide e prenotazioni (default = sede).
- **Vehicles / License**: la patente della guida (e quindi il luogo precompilato) dipende dal veicolo scelto — chi tocca `licenseCategory` sui veicoli tocca anche questo.
- **Mobile**: il dettaglio guida mostra il luogo; con `isPrecise` apre Google Maps. Il `BookingForm` precompila solo il luogo di default dell'allievo: la precedenza per patente non è implementata sul mobile (vedi sopra), a risolverla è il backend.
- **Disponibilità per luogo (REG-705)**: archiviare un luogo lo toglie dai luoghi degli allievi (`detachArchivedLocationFromMembers`). Vedi [availability-by-location.md](availability-by-location.md).
