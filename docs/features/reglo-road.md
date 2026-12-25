# Reglo Road — Guida in diretta (REG-638)

Modulo che le autoscuole attivano: durante una guida il telefono dell'istruttore entra in **modalità Road** (mappa a tutto schermo, GPS, percorso, segnalazioni degli errori dell'allievo sul punto esatto, pagellino, Termina guida, riepilogo) e in web app l'autoscuola vede **dal vivo** tutte le auto in guida. Niente dashcam né AI: le segnalazioni le mette l'istruttore a mano.

Piano e decisioni di prodotto: `plans/road/001-reglo-road.md`. Anteprime approvate (prototipi HTML): `/tmp/hiro-anteprime/reg-638/proto/`.


> **Liste web (23/12/2026)**: Oggi, Storico e Percorsi d'esame sono righe (`LessonItem` in `components/ui/v2/lesson-item.tsx`) dentro i gruppi di `RoadGroup` (`road/road-frame.tsx`): giorno, parte del giorno o esaminatore a sinistra. `getRoadToday` e `getRoadHistory` restituiscono anche `thumb` (miniatura della traccia, da `sessionThumbs`; vuota per la guida in corso).

## Regole di prodotto
- **Interruttore**: `CompanyService.limits.roadEnabled` (nasce spento, vale solo `=== true`), si accende **solo dal backoffice** (drawer «Gestisci» di `BackofficeCompaniesPage.tsx`). Esposto read-only in `AutoscuolaSettingsData.roadEnabled` (`GET /api/autoscuole/settings`).
- **Guide singole** (`isRoadEligibleLesson`: niente esami, per quelli c'è Road Exam) e, da REG-801, **guide di gruppo** con una sessione per uscita: vedi «Road per le guide di gruppo» in fondo.
- **Moto singole (REG-753, 27/11/2026)**: ammesse (veicolo AM/A1/A2/A); l'istruttore segue nell'auto al seguito col telefono, quindi GPS, km e segnalazioni sono quelli dell'auto. Le moto «birilli» restano idonee (invito e avvio): la guida porta `motoLessonType` e l'app, prima di partire, chiede «Vuoi passarla a Strada?» con tre scelte: «Passa a Strada e avvia» (`PATCH /api/autoscuole/appointments/[id] { motoLessonType: "strada" }`, endpoint già esistente: dal REG-753 la rotta inoltra anche `motoLessonType`, prima lo perdeva), «Avvia come Birilli» (tipo invariato), «Annulla». Passare a Strada non è obbligatorio. La guida (`Lesson`) porta `vehicle.licenseCategory` (la mobile ci riconosce la moto) e `followVehicle` (`{id,name,plate}` dalla riga `role="follow"` di `AutoscuolaAppointmentVehicle`, o `null`). «Auto in sede» conta impegnata anche l'auto al seguito di una sessione aperta. Road libero (`/road/free`) resta solo auto.
- **Ingresso**: l'invito si apre 15 min prima dell'inizio (`ROAD_ENTRY_OPENS_MIN`); entrare porta la guida a `checked_in`.
- **«Termina guida»** = sessione chiusa **e guida `completed` subito**.
- **Allievo**: vede percorso e segnalazioni (a guida finita) solo se è attivo `limits.studentNotesEnabled` («Mostra note e percorsi nell'app allievi»).
- **Segnalazioni**: lista base uguale per tutti (`ROAD_BASE_MARKERS` in `lib/autoscuole/road/catalog.ts`) + voci custom per autoscuola in `limits.roadCustomMarkers` = `[{ id, label }]` (max 12, label max 40), modificabili dal titolare via `updateAutoscuolaSettings` (`roadCustomMarkers`). Nel DB `RoadMarker.kind` = chiave base o `custom:<id>`, e `label` è la copia del nome (lo storico non cambia se la voce viene rinominata/tolta).
- **Privacy**: GPS acceso solo a sessione attiva; guide singole e di gruppo si chiudono da sole a fine prevista + 15 min (REG-836, sezione in fondo); Road Exam dimenticato aperto chiuso come `abandoned` a fine + 30 min; percorsi e segnalazioni cancellati dopo **12 mesi**. Tutto nel job Trigger `autoscuole-road-maintenance` (ogni 15 min).
- **Pagellino**: indipendente da Road. Nel riepilogo compare `evaluation` (voci e punteggi) se esiste; da Road si apre il pagellino esistente.

## Modello dati (migrazione `20261030120000_reglo_road`, solo additiva)
- `RoadSession` — una per guida (`appointmentId` unico): `status` active|completed|abandoned, `startedAt/endedAt`, `distanceMeters`, `durationSec`, `pointCount`, `lastSeq`, `last*` (ultima posizione/velocità/direzione/via/ora).
- `RoadPointBatch` — lotti di punti `@@unique(sessionId, seq)` → upload idempotente. Punto = `[tMs, lat, lng, speedMs|null, heading|null, accuracyM|null]`.
- `RoadMarker` — segnalazione: `clientId` unico (idempotenza dalla coda offline), `kind`, `label`, `note?`, `lat/lng`, `street?`, `recordedAt`.

I km si sommano a ogni lotto (fix con accuratezza > 50 m e salti > 180 km/h scartati) e si **ricalcolano da zero** alla chiusura, su tutto il percorso in ordine.

## API (`app/api/autoscuole/road/**`, Bearer mobile o cookie web)
Tutte rispondono `{ success: true, data } | { success: false, message, code? }` (400 se errore). Codici: `ROAD_DISABLED`, `FORBIDDEN`, `NOT_FOUND`, `NOT_ELIGIBLE`, `TOO_EARLY`, `SESSION_CLOSED`. Il testo di `NOT_ELIGIBLE` all'avvio di una guida viene da `roadNotEligibleMessage` (esame → «Avvia Road Exam», gruppo → scheda del gruppo, altrimenti «guide singole con un allievo, in auto o in moto»); la guida libera in moto risponde «per ora solo in auto, prenotala in agenda» (segnalazione Ricca 11/12/2026: il vecchio «solo in auto» faceva credere che Road non andasse con le moto).

| Metodo | Path | Chi | Cosa |
|---|---|---|---|
| GET | `/road/state` | istruttore | `{ roadEnabled, planEnabled, planAlertsEnabled, catalog: { base: [{key,label}], custom: [{id,label}] }, activeSession: Session+{lesson} \| null, eligibleLesson: Lesson \| null }` |
| POST | `/road/sessions` `{ appointmentId, plan? }` | istruttore della guida | crea o **riprende** (`resumed: true`) → `Session + { lesson, resumed }` |
| GET | `/road/sessions/[id]` | istruttore della guida, titolare | `Detail` |
| POST | `/road/sessions/[id]/points` `{ seq, points, street? }` | istruttore | `{ accepted, duplicate?, late?, reason? }` — guida chiusa da meno di 2 h: lotto accettato in ritardo (`late:true`, REG-691: km, punti e tappe raggiunte ricalcolati, traccia pulita rifatta alla lettura, fine della guida abbandonata spostata sull'ultimo punto); oltre: `accepted:false, reason:"SESSION_CLOSED"` — REG-699: `eta?` (ms) = rientro stimato dal telefono, salvato in `RoadSession.lastEtaAt` (fuori da [adesso − 5 min, adesso + 6 h] → null) |
| POST | `/road/sessions/[id]/markers` `{ clientId, kind, label?, note?, lat, lng, street?, shape?, radiusM?, recordedAt? }` | istruttore | `Marker` (idempotente su clientId; accettato fino a 2 h dopo la chiusura; R7 `shape: "zone"` + `radiusM` 50/100/200, altrimenti punto) |
| DELETE | `/road/sessions/[id]/markers/[markerId\|clientId]` | istruttore della guida o titolare | `{ removed: true }` («Annulla», e R3: «Elimina» sempre) |
| PATCH | `/road/sessions/[id]/markers/[markerId\|clientId]` `{ sentiment?, kind?, note?, lat?, lng?, street?, shape?, radiusM?, recordedAt? }` | istruttore della guida o titolare | segnalazione aggiornata (REG-696: «qui / 10 s fa» del toast; Road novembre R3: **sempre**, senza limite di tempo, anche dal web; `kind` ricalcola l'etichetta; spostata a mano senza `street` → via da Places `searchNearby`, `street-at.ts`) |
| POST | `/road/sessions/[id]/hotspot-checks` `{ clientId, hotspotKey, kind, label, lat, lng, outcome: "better"\|"worse", recordedAt }` | istruttore | `{ id, clientId }` ripasso «Meglio / No» su un punto critico dell'allievo (REG-677; idempotente su clientId, fino a 2 h dopo la chiusura) |
| DELETE | `/road/sessions/[id]/hotspot-checks/[checkId\|clientId]` | istruttore | `{ removed: true }` («Annulla», REG-677) |
| POST | `/road/sessions/[id]/end` `{ endedAt? }` | istruttore | chiude + guida `completed` → `Detail`. REG-714: `endedAt` = ora del tocco sul telefono (anche arrivata dopo dalla coda offline), tenuta fra inizio e adesso (`resolveEndedAt`, `geo.ts`); senza vale adesso. Già completata = `Detail` (idempotente). Chiusa come `abandoned` dal job + `endedAt` = torna `completed` con quell'ora (guida completata, Road libero accorciato, giro raggiunto, traccia pulita) |
| GET | `/road/sessions/[id]/track?afterSeq=n` | titolare | `{ lastSeq, points: [[lat,lng,tMs]] }` (solo lotti nuovi) |
| GET | `/road/appointments/[appointmentId]` | allievo (con setting), istruttore, titolare | `Detail \| null` |
| GET | `/road/live` | titolare | `{ now, base: {name,lat,lng}\|null, sessions: [Session+{lesson, markerCount, markerKinds, recentMarkers}], atBase: [{id,name,plate,carColor,freeUntil}] }` |
| GET | `/road/today` | titolare | `[Lesson + { road: Session+{markerCount, markerKinds} \| null }]` guide singole in auto di oggi (Europa/Roma) |
| GET | `/road/history?from&to&instructorId&studentId&cursor&limit` | titolare | `{ items: [Session+{lesson, markerCount, markerKinds}], nextCursor }` |
| GET | `/road/plan?studentId&durationMin&lat&lng` | istruttore | `{ planEnabled, planAlertsEnabled, plan: { stops: PlanStop[], minutes } \| null, studentHotspots }` (REG-648) |
| POST | `/road/plan/route` `{ start: {lat,lng}, stops, optimize? }` | istruttore | `{ line: [[lat,lng]] \| null, lengthMeters, order: string[], end: {lat,lng} \| null, steps: RoadStep[] }` linea suggerita chiusa in sede, ordine delle tappe (REG-648, REG-653), svolte (REG-676) |

Tipi:
- `Lesson` = `{ appointmentId, startsAt, endsAt, status, student: {id,name}|null, instructor: {id,name,color,phone}|null, vehicle: {id,name,plate}|null, carColor }` — `phone` serve al «Chiama» del titolare; all'allievo arriva sempre `null`. `carColor` = chiave della variante colore dell'auto 3D, già risolta dal server (vedi «Colore delle auto»).
- `Session` = `{ id, appointmentId, status, startedAt, endedAt, distanceMeters, durationSec, lastSeq, last: {lat,lng,speed,heading,street,at}|null, plan: { stops, minutes, chosenAt } | null, planReached: { reached: string[], total } | null }` (`plan`/`planReached` da REG-648; all'allievo arrivano sempre `null`)
- `Marker` = `{ id, clientId, kind, label, note, lat, lng, street, recordedAt }`
- `Detail` = `Session + { lesson, markers: Marker[], hotspotChecks: HotspotCheck[], track: [[lat,lng,tMs]], evaluation?: { items: [{label, scaleMax, score, notApplicable}], updatedAt } | null }`
- `HotspotCheck` = `{ id, clientId, hotspotKey, kind, label, lat, lng, outcome: "better"|"worse", recordedAt }` (REG-677)
- `RoadStep` = `{ lat, lng, maneuver, text }` (REG-676)

«Titolare» = membership `admin` o ruolo OWNER/INSTRUCTOR_OWNER.

## File
- `lib/autoscuole/road/catalog.ts` — catalogo segnalazioni, parse custom, etichette.
- `lib/autoscuole/road/geo.ts` — punti, distanza (haversine con filtri).
- `lib/autoscuole/road/service.ts` — tutta la logica delle route (auth, regole).
  ⚠️ Si porta dietro l'autenticazione (`requireServiceAccess` → `@/auth` → `next-auth`): ogni modulo che la importa (`hotspots-service`, `lesson-plan-service`, `plan-service`) non si carica in uno script fuori da Next senza dirottare `next-auth`. Come fare: `docs/STAGING.md` › Reglo Road › «Script che chiamano i service Road».
- `lib/autoscuole/road/maintenance.ts` — chiusura sessioni orfane + retention (prisma iniettato, usato dal job).
- `lib/autoscuole/road/auto-end.ts` — REG-836: regole pure della chiusura automatica (fine prevista, scadenza, «Continua», taglio dei punti).
- `trigger/autoscuole-road-maintenance.ts` — job ogni 15 min (va in prod con `pnpm trigger:deploy:prod`, **dopo** `migrate:prod`).
- `app/api/autoscuole/road/**` — route sottili.
- Backoffice: card «Reglo Road» in `components/pages/Backoffice/BackofficeCompaniesPage.tsx`.
- Navigazione web (REG-716): e2e `tests/e2e/reg716-road-nav.auth.spec.ts` (tab, ritorno ai filtri, su/giù, scheda allievo con URL, Storico a 390 px).
- Test: `tests/unit/road/road-geo.test.ts`, e2e web `tests/e2e/reg638-road.auth.spec.ts`.

## Web (titolare)
Visibile solo con `isRoadEnabled(services)` (`lib/services.ts`: `roadEnabled === true` e mai per consorzio / solo Segretaria / consorziata senza Reglo). Senza modulo le pagine rimandano all'agenda.

- **Barra**: voce «Road» tra Allievi e Segretaria (`AutoscuoleNav.tsx`, icona `public/images/nav/road-3d.png`), pagina vera `/[locale]/user/autoscuole/road` come la Segretaria.
- **Cornice unica (piano `plans/road/012-road-web-v2.md`, 25/12/2026)**. Una colonna da 420 px e **una sola mappa, sempre montata**, per le quattro schede e per le pagine figlie. A 1440×900 e 1280×800 la pagina non scorre: scorre la colonna. La mappa mostra e inquadra sempre ciò di cui parla la colonna.
  - `RoadShell.tsx` sta nel `layout.tsx` di `road/`; le `page.tsx` tornano `null`. Tiene la guardia sul modulo, l'indirizzo (`pushState`: il clic vale subito, Next lo segue), la mappa, le schede montate, lo scroll del telefono, lo skeleton totale con una sola dissolvenza.
  - `road-frame.tsx`: i pezzi della cornice. `useRoad()` (`go`, `goBack`, `openSession`, `stage`), `useRoadReady`, `RoadPane` / `RoadFadeStack` (dissolvenze), `RoadActions` (i «Filtri» in testata), `RoadFoot` (la CTA principale in un piede fisso in fondo alla colonna, mai attaccata alle pill: «Nuovo percorso», «Salva percorso»), `RoadOverlay` (ciò che galleggia sulla mappa), `RoadPanel` (il `SidePanel` del kit fuori dalla maschera della colonna), `RoadGroup`, `RoadChips`, skeleton. Per i dettagli: `RoadHead` (nome, sotto due righe calme), `RoadSection` (un filo, il titolo, un'azione leggera `RoadTextAction`), `RoadFineprint` (note di servizio in fondo).
  - `road-stage.ts`: **il palco della mappa**. Le viste non toccano MapLibre: dichiarano cosa vogliono con `useRoadLines` (linee, chiave nuova = dissolvenza), `useRoadMarkers` (segnaposti per chiave) e `useRoadLook` (inquadratura; stessa `scene` = la mappa non si muove, così il dal vivo non riporta via chi l'ha spostata a mano). `camera.release()` quando la mappa la muove chi la usa (mirino, sposta). `mainArea` scarta dall'inquadratura i percorsi a più di 25 km dagli altri.
  - `road-filters.tsx`: «Filtri» in testata (menu del kit) e le etichette dei filtri attivi.
- **Schede** (`?view=`, `today` di partenza; il vecchio `live` porta a `today`):
  - **Oggi** `RoadTodayView.tsx`: «In giro adesso» (auto 3D, via o «Ultimo segnale N min fa», minuti), «Più tardi» o «Prossime guide», «Finite», «In sede». Un clic apre la guida, senza card in mezzo. `GET /road/live` ogni 5 s e `/road/today` ogni 30 s, solo a scheda visibile; percorsi con la calamita (`live-snap.ts`).
  - **Storico** `RoadHistoryView.tsx`: filtri nell'URL (`instructor`, `student`, `days` = `7|30|90|all`), gruppi per giorno, km a destra. Sulla mappa i percorsi in elenco; al passaggio del mouse si accende il suo.
  - **Punti critici** `RoadHotspotsView.tsx`: sulla mappa il cartello stesso col numero di errori; scelto cresce su una pedana lime. Percorsi d'esame tratteggiati sotto (Tiziano: restano). Niente aloni, numeri di posizione né legenda. Il punto aperto sta in `?point=`.
  - **Percorsi d'esame** `RoadExamRoutesSection.tsx`: un clic sulla riga lo mostra sulla mappa; «Modifica», «Assegna esaminatori» e «Archivia» nel menu «…».
- **Navigazione** `road-nav.ts` + `road-nav-ui.tsx`: un solo ritorno (`RoadBackLink`, `?from=&back=`), su/giù e tasti J/K sulla lista di partenza (`rememberList`), link incrociati `studentHref`, `hotspotHref`, `routeEditorHref`.
- **Dettaglio** `RoadSessions.tsx` + `RoadSessionDetail.tsx` (`road/[sessionId]`). La riga in alto (ritorno, su/giù con la posizione nel suggerimento, «…») è di `RoadSessions` e resta ferma passando da una guida all'altra: sfuma solo il contenuto. Tre livelli: il nome da solo in primo piano; poi «Segnalazioni» (con «Aggiungi» come testo) e «Pagellino» («4 su 5»); in fondo e in piccolo mezzo, pagellino non compilato e chiusura automatica. Niente riquadri grigi. Gruppi: si sceglie l'allievo dall'elenco, «Mostra tutti» torna all'uscita intera. Guida in corso: km/h, rientro, segnale perso, «Chiama». In piazzale o senza tracciato la mappa mostra la sede. Stessa impaginazione per il punto critico e la testata dell'editor.
- **Fluidità (piano 012, secondo giro)**: fa fede `window.location`, mai l'URL di `useSearchParams` (con clic rapidi arriva in ritardo e riaccendeva la pill vecchia). La mappa la muove **solo** `RoadCamera` (`look`, `glide`, `follow`, `zoomBy`): un movimento alla volta, che si devia da dov'è con la velocità che ha; mai `easeTo`/`flyTo`/`fitBounds` in Road. Le linee hanno sorgenti separate per sfondo e primo piano: il mouse su una riga riscrive solo la sua. `load()` restituisce lo stesso oggetto se i dati non sono cambiati.
- **Mappa** `road-map.ts` + `road-map-style.ts`: `maplibre-gl` 4.7 con import dinamico, tile **solo** OpenFreeMap, stile nostro «il plastico»: inclinata, edifici in rilievo, alberelli (`relief: true`, solo Road). Scheda allievo e copertine usano la stessa città piatta. Tracciati neutri grafite (`ROUTE_INK`, `ROUTE_SOFT`) con alone bianco; lime solo su arrivo, posizione attuale e scelta, sempre staccato dallo scuro da un bordo bianco. Nomi delle vie da vicino, sempre nell'editor. Attribuzione OpenStreetMap / OpenMapTiles / OpenFreeMap **obbligatoria e visibile** (in Road la scrive la cornice). Gotcha: il contenitore riceve `position:relative` da MapLibre; la radice di un `Marker` non deve avere `position`/`transform` propri.
- **Simboli** `lib/autoscuole/road/symbols.ts`: chiave base → `public/images/road/*.png` (stop→s-stop, precedenza→s-prec, distanza→s-dist, velocita→f-vel, semaforo→f-sem, rotonda→f-rot, svolta→f-svo, corsia→f-cor, pedoni→f-ped, specchietti→f-spe, parcheggio→f-par, altro→f-alt, `custom:*`→f-cus). Client tipizzato delle API: `lib/autoscuole/road/client.ts`.
- **Impostazioni** › «Reglo Road» (`RoadSettingsPane.tsx`, voce in `AutoscuoleResourcesPage.tsx`, senza badge dal REG-716, solo con modulo acceso): griglia delle 12 segnalazioni base (sola lettura) e «Le tue segnalazioni» (aggiungi / rinomina / togli, max 12, label max 40, id `crypto.randomUUID().slice(0,8)`), salvataggio immediato con toast. In cima «Il giro» con i due interruttori (REG-651). I percorsi d'esame stanno solo in Road. Dal piano 004 fase 9 (20/12/2026): «Guide partite in anticipo › Quando finiscono» si sceglie in un pannello laterale; «Aggiungi» e «Rinomina» delle segnalazioni stanno nel pannello `SettingsSidePanel` (nomi doppi fermati nel modulo), «Togli segnalazione» dai tre puntini. I pannelli delle Impostazioni (luoghi compresi, `locations/LocationPanel.tsx`) sono tutti `SettingsSidePanel`. › Prenotazioni e allievi › App allievi: il toggle si chiama «Mostra note e percorsi nell'app allievi».
- **Dati di prova (solo dev)**: `scripts/seed-reg638-road.ts` (3 guide in corso con percorsi veri di Torino da `scripts/fixtures/reg638-routes.json`, guide di oggi, storico, pagellino; `--drive` muove le auto per ~60 s, `--cleanup` toglie tutto).

## Colore delle auto (2026-10-27)

- **Setting**: `AutoscuolaVehicle.color` (nullable, migrazione `20261031120000_reglo_road_vehicle_color`), campo «Colore» nella scheda veicolo (Impostazioni › Veicoli › Dettagli), visibile solo con Road acceso. Componente `components/pages/Autoscuole/road/VehicleColorField.tsx`, salvato da `updateAutoscuolaVehicle` (`color`: chiave o `null`).
- **Palette**: `lib/autoscuole/road/car-colors.ts` — 10 chiavi (bianco, argento, grigio, nero, rosso, arancio, giallo, verde, azzurro, blu). Le chiavi sono contratto con la mobile.
- **Risoluzione** (`resolveCarColor`): colore del veicolo → variante più vicina alla tinta dell'istruttore (solo varianti colorate) → bianco. Lato server in `lessonDTO` e in `atBase`.
- **Immagini**: varianti pre-generate (niente filtri CSS) in `public/images/road/cars/auto-{su,34}-<chiave>.png`; helper web `roadCarImages(key)` in `symbols.ts`. Mobile: `assets/road/cars/`, stesse chiavi. Generate ricolorando solo la carrozzeria dell'auto bianca (ombre e riflessi conservati; vetri, gomme, cerchioni e insegna intatti). **Dal 30/10/2026 (REG-672) sono le STESSE della mobile** (3/4 240×195, dall'alto 90×138), scelta di Tiziano. Dal 19/12/2026 sono la Fiat 500 in stile Airbnb: 3/4 = `reglo-mobile/assets/icons3d-ai/auto-<chiave>@3x.png`, dall'alto = `reglo-mobile/assets/road/cars/auto-su-<chiave>@3x.png`.
- **Icona nav «Road»**: `public/images/nav/road-3d.png` = segnaposto rosso su tratto di strada (Gemini, stile icone 3D della barra), 128px.

## QA 27/10 sera — segno, minuti di guida, Road nel dettaglio allievo

- **Punto o zona (Road novembre R7, Tiziano 10/11/2026)**: la «zona» NON è un cerchio ma un **tratto della strada percorsa** lungo `extentM` = 50 | 100 | 200 m, centrato sul punto (null = punto). Migrazione `20261113090000_road_marker_extent` (`RoadMarker.extentM Int?`, `extent Json?`). Regole pure in `lib/autoscuole/road/marker-extent.ts` (gemella mobile `src/road/markerExtent.ts`): ancora = punto della traccia più vicino NEL TEMPO a `recordedAt`; spostata a mano oltre 40 m = passaggio più vicino nello spazio entro 40 m, altrimenti punto; ai capi della traccia il tratto si accorcia. `extent` si salva a «Termina guida» (dopo la traccia pulita), quando cambia lunghezza o posizione a guida finita e per le zone arrivate dalla coda a guida chiusa; nel dettaglio di una guida finita senza `extent` si calcola al volo (senza scrivere). Nei punti critici dell'autoscuola conta il centro (lat/lng); nei punti dell'allievo anche il tratto (vedi `buildStudentHotspots`, fix 11/11); il dettaglio del punto critico dà `extents` (tratti delle guide visibili) e il web li disegna (`upsertExtents` in `road-map.ts`). Ogni scrittura su una segnalazione invalida la cache Redis dei punti critici (`invalidateRoadHotspots`).
- **Modifica dal web (R3, 10/11/2026)**: nel dettaglio guida ogni segnalazione ha «⋯» → `RoadMarkerEditor` (giudizio, tipo, nota, Dove = Punto/50/100/200 m, «Sposta sulla mappa» = un clic sulla mappa con banner ed Esc, «Elimina» con conferma); `roadApi.updateMarker` / `removeMarker`; la lista dice «Tratto 100 m». Dal REG-834 anche «Aggiungi segnalazione», l'avviso sulle guide dei colleghi e la firma (vedi la sezione REG-832).
- **Segno delle segnalazioni**: `RoadMarker.sentiment` (`"good"` | `"bad"` | null, migrazione `20261031130000_reglo_road_marker_sentiment`). `POST /markers` accetta `sentiment`; `normalizeSentiment` in `catalog.ts`. Le liste (live/today/history) hanno `markerGood` / `markerBad` oltre a `markerCount`. Web: segnaposto con bordo verde/rosso (`.road-sg.good/.bad`), `SymbolTile sentiment`, `SentimentCounts`, `MarkerPill good/bad`.
- **Minuti di guida**: `drivingSeconds(startedAt, end, lessonStartsAt)` in `geo.ts` — dall'inizio della guida se in Road si entra dopo. Calcolato alla lettura in `sessionDTO` (vale anche per sessioni già chiuse) e salvato in `finalizeRoadSession`.
- **REG-823 (02/12/2026)**: nel dettaglio allievo web Road non ha più una tab: `StudentRoad.tsx` espone `StudentRoadCard` (card compatta in cima alla tab «Guide», che si apre su `AllRoutesMap` con i punti critici numerati sopra) e `LessonRoadSection` (percorso della singola guida dentro la riga aperta, `roadApi.session`). `useStudentRoad` dà anche `colorByLesson` (lo stesso colore su mappa, miniatura e percorso). L'attribuzione delle mappe parte chiusa sulla «i» (`collapseAttribution`). Quanto segue descrive la versione precedente dove non coincide.
- **Road nel dettaglio allievo (web)**: `GET /road/students/[id]` → `getRoadForStudent` (titolare: tutte; istruttore: le sue; con miniatura `thumb` ≤ 60 punti). Dal REG-660 (30/10, per il foglio «Road di <allievo>» dell'app, piano `plans/road/005-road-mobile-redesign.md`) risponde `{ items, briefing, hotspots }`: ogni guida ha anche `startedAt` (c'era già da `sessionDTO`) ed `evaluation: { done, total } | null` (voci valutate o «non applicabile» su voci attive, `evaluationProgress`; null col pagellino spento); `hotspots` = i suoi errori ripetuti (`loadStudentHotspots`, import dinamico per evitare il giro di import con `lesson-plan-service`). Solo campi aggiunti. Test: e2e `reg660-road-student.auth.spec.ts`. `components/pages/Autoscuole/road/StudentRoad.tsx` (dal REG-716/REG-720, 04/11): `useStudentRoad` → `{ data, byLesson }`; **tab «Road»** nel drawer di `AutoscuoleStudentsPage` (con Road acceso, dalla fase pratica; `StudentRoadTab`): 3 numeri (guide in Road, km, da migliorare), andamento delle ultime 3 guide, «Dove sbaglia» (mini-mappa con aloni + i suoi punti, ognuno → il punto critico dell'autoscuola corrispondente se c'è), «Ultime guide» (5, miniatura SVG `RouteThumb` di `RoadExamRoutesSection`) → dettaglio con `from=student` (il ritorno riapre la scheda su Road), «Tutte le guide di <nome> in Road» → Storico filtrato. In «Note» sotto la guida resta una riga di testo `StudentRoadLine` («Percorso Road · km · da migliorare ›») che apre il dettaglio; la striscia con la mappa e il pannello duplicato sono stati tolti. **La scheda ha un URL**: `?tab=students&student=<id>&pane=summary|quiz|lessons|notes|road` (letto all'apertura, scritto con `router.replace` solo quando scheda o tab cambiano davvero: al montaggio comanda l'URL). Nella tab Note tipi di guida e link sono neri/grigi, niente tag e link blu.
  - **Tutti i percorsi** (Ricca punto 6, 07/11): sotto i numeri la mappa (`AllRoutesMap`): le miniature di tutte le guide in un'unica sorgente GeoJSON, un colore per guida (`ROUTE_COLORS`: palette istruttori dell'agenda senza blu/azzurro/indaco/ciano, tono 600), le recenti più spesse e piene sopra, le vecchie più sottili e trasparenti; fascia invisibile da 14 px per prenderle col mouse. Sotto la mappa l'elenco compatto delle guide (pallino del colore, data · ora · istruttore dal registro `instructorByLesson`, km; 6 + «Mostra tutte»): passando su una riga o su una traccia quella si accende sopra (`upsertRoute` + `raiseRoute`) e le altre si attenuano in 220 ms; sulla mappa anche l'etichetta data · ora · km; il clic apre il dettaglio (`from=student`). Inquadra solo le tracce entro 25 km dal centro mediano (`framedTracks`: un GPS impazzito non allarga la vista). Rotella disattivata (scorre la scheda), zoom coi pulsanti. Titolare/istruttore: stesso filtro di `GET /road/students/[id]`. Il pagellino resta solo nella tab Note (decisione di Tiziano, 07/11).
- **Storico in guida (Ricca 8+9, 07/11)**: `GET /road/students/[id]/history` → `getRoadStudentHistory`: le ultime `HISTORY_SESSIONS` (5) guide concluse dell'allievo **di tutti gli istruttori** (come briefing e punti critici: servono a chi lo porta oggi), per istruttori e titolari dell'autoscuola, mai per l'allievo. Ogni voce `{ id, startedAt, track: [[lat,lng]] }`: traccia pulita (`readCleanTrack`) sfoltita con Douglas-Peucker a 4 m e al massimo 400 punti (`historyLine`, `lib/autoscuole/road/history-line.ts`); niente segnalazioni né km. Le tracce con meno di 2 punti restano fuori. Test: `tests/unit/road/road-history-line.test.ts`. Usata dal tasto «Storico» della guida dal vivo nell'app.

## Road libero — «Avvia guida» senza guida in agenda (piano A, 28/10)

Piano approvato: `plans/road/002-road-libero.md` (accesso A2, tab «Road»).

- **Nessuna impostazione** (decisione di Tiziano, 28/10): se Road è acceso per l'autoscuola, la tab «Road» e «Avvia guida» ci sono sempre. `GET /road/state` espone ancora `freeStartEnabled` (= `roadEnabled`) solo per le app 2.4.0 che lo leggono.
- **`GET /road/free`** → durate dell'istruttore (cluster → autoscuola), auto (pool + esclusive sue, niente moto; `busy` + `busyWith` = istruttore se impegnate adesso; `mine` = esclusiva o preferita dell'istruttore → «la tua»), `blockedStudentIds` (prenotazioni bloccate adesso, la mobile lo scrive nella lista allievi), `defaultVehicleId` (esclusiva → preferita → ultima usata → prima libera), allievi recenti, `currentLesson` (la sua guida di adesso), `todayCount`, `nextLessonAt`, `toClose` (ultima sua guida finita da ≤ 12 h col pagellino acceso e **nessuna** voce votata — da Road novembre R1, 10/11/2026; prima bastava una voce mancante e l'app lo richiedeva alla guida dopo).
- **`POST /road/free { studentId, vehicleId, durationMin, confirmWeeklyLimit?, confirmNoBuffer? }`** → crea la guida VERA passando da `createAutoscuolaAppointment` (stessi controlli dell'agenda: conflitti istruttore/allievo/veicolo, crediti, pagamento, limite settimanale, pausa), da adesso al minuto, `status: checked_in`, poi `bookingSource: "road"`, e apre la sessione Road (`startRoadSession`). Codici: `ROAD_DISABLED`, `ACTIVE_SESSION`, `CURRENT_LESSON` (+ `lesson`: la mobile propone «Entra in Road» su quella), `STUDENT_BLOCKED_CONFIRM` (allievo con prenotazioni bloccate: come in agenda per REG-499 non blocca, si conferma con `confirmStudentBlocked`; dal 28/10, prima bloccava), `VEHICLE_RESERVED`, `NOT_ELIGIBLE`, `WEEKLY_LIMIT_CONFIRM` / `LESSON_BUFFER_CONFIRM` (la mobile chiede «Procedi comunque» e richiama col flag).
- **Fine**: vedi «Fine guida e agenda» qui sotto (REG-723: vale per tutte le guide Road). **Prezzo e crediti restano quelli fissati alla creazione** con la durata scelta (scelta voluta: ricalcolare dopo toccherebbe pagamenti già registrati).

### Fine guida e agenda (REG-723, decisione di Tiziano 05/11/2026)

«Termina guida» allinea l'agenda all'orario reale per **tutte** le guide Road, libere e prenotate (`alignLessonEndToRoad` in `lib/autoscuole/road/lesson-end.ts`, chiamata da `endRoadSession`):
- `endsAt` = ora reale arrotondata per eccesso ai 5', almeno 5' dopo l'inizio: si **accorcia** se la guida finisce prima, si **allunga** se sfora, ma al massimo fino all'inizio del prossimo impegno dell'istruttore (guida non annullata o blocco, la sua pausa esclusa);
- la pausa dopo la guida (REG-484, blocco `lesson_buffer` nato sulla fine prenotata) slitta con la stessa durata; se finirebbe sopra l'impegno dopo si accorcia, se non resta spazio si cancella;
- l'orario reale resta su `RoadSession.endedAt`; prezzo e crediti non cambiano.
- **Avvio in anticipo** (REG-728, segnalazione Ricca 06/11): se la guida parte in Road PRIMA dell'inizio prenotato, l'inizio va all'avvio reale (`roadLessonStart`: arrotondato per difetto ai 5'); la fine NON scala con l'anticipo, è l'orario reale di chiusura come sopra (9:00–10:00 avviata alle 8:45 e chiusa alle 9:50 → 8:45–9:50, 65'). La durata che ne esce è quella che conta per le ore obbligatorie (REG-726, `lib/autoscuole/mandatory-lessons.ts`). In ritardo l'inizio non cambia. Durante la guida il mobile conta il residuo sulla fine prenotata (la fine vera la decide la chiusura).
- Caso che l'ha fatto nascere (prod, 04/11): guida 18:43–19:13 terminata alle 19:28 → restava 18:43–19:13 con la pausa 19:13–19:18 mentre si guidava. Ora: 18:43–19:30, pausa 19:30–19:35. Test: `tests/unit/road/road-lesson-end.test.ts`.
- **Agenda web**: i blocchi delle guide nate da Road hanno «Road ·» nella riga dell'orario (`bookingSource` ora viaggia nel bootstrap agenda). KPI backoffice: `road` conta come «Staff (agenda)».
- Test: `tests/unit/road/road-free-start.test.ts`.

## Percorsi d'esame e giro — modello e API (REG-641, 29/10)

Piano: `plans/road/003-punti-critici-e-giro.md` (punti critici, percorsi d'esame, giro della prossima guida; task REG-641 → REG-651).

- **Migrazione `20261103120000_road_exam_routes`** (solo additiva):
  - tabella `RoadExamRoute` — percorso d'esame dell'autoscuola: `name`, `examSite?`, `licenseCategories[]`, `waypoints` (punti messi dal titolare, per riaprire l'editor), `path` (linea che segue le strade, semplificata a ~10 m), `lengthMeters`, `sourceSessionId?` (guida Road di origine, senza FK: le sessioni si cancellano dopo 12 mesi, il percorso resta), `createdById?`, `archivedAt?`. Non scade, si archivia.
  - colonne `RoadSession.plan` / `RoadSession.planReached` (Json, nullable): tappe del giro scelte alla partenza e quelle raggiunte (le scrive REG-648).
- **Logica pura** `lib/autoscuole/road/exam-routes.ts`: `parseExamRouteInput` (crea / modifica parziale; max 25 punti, nome ≤ 60, sede ≤ 80, patenti maiuscole senza doppioni), `simplifyPath` (Douglas-Peucker in metri), `pathLengthMeters`. La linea si semplifica e la lunghezza si ricalcola **sempre sul server**.
- **Service** `lib/autoscuole/road/exam-routes-service.ts` (usa `roadContext` / `canSeeAll` esportati da `service.ts`): leggere = titolare e istruttori (servono a punti critici e giro); scrivere = solo titolare/admin; tutto spento senza Road.

| Metodo | Path | Chi | Cosa |
|---|---|---|---|
| GET | `/road/exam-routes?archived=1` | titolare, istruttore | percorsi attivi (con `archived=1` anche gli archiviati, solo titolare) |
| POST | `/road/exam-routes` `{ name, examSite?, licenseCategories?, waypoints, path, sourceSessionId? }` | titolare | crea → `RoadExamRouteDTO` |
| PATCH | `/road/exam-routes/[id]` (campi parziali, `restore: true` toglie dall'archivio) | titolare | modifica |
| DELETE | `/road/exam-routes/[id]` | titolare | archivia → `{ archived: true }` |

Codici: `ROAD_DISABLED`, `FORBIDDEN`, `INVALID`, `NOT_FOUND`. Test: `tests/unit/road/road-exam-routes.test.ts`, e2e API `tests/e2e/reg641-road-exam-routes.auth.spec.ts`. 

### Aggancio alle strade e scorciatoia da guida Road (REG-642, 29/10)

- **`lib/autoscuole/road/snap.ts`** — `snapWaypoints(waypoints)`: ogni tratto fra due punti consecutivi diventa la strada in auto (Google Routes API `computeRoutes`, `TRAFFIC_UNAWARE`, punti intermedi come tappe → una «leg» per tratto; chiave server `GOOGLE_MAPS_API_KEY`, la stessa del proxy Places, abilitata il 29/10). Ogni tratto è semplificato a ~10 m.
- **Costo contenuto** (si paga a richiesta):
  - cache Redis per tratto `road:snap:v1:<lat,lng>><lat,lng>` (coordinate a 5 decimali ≈ 1 m, TTL 90 giorni; niente companyId né APP_ENV perché le strade sono uguali in ogni ambiente) → spostare un punto ricalcola solo i due tratti che lo toccano;
  - i tratti mancanti consecutivi vanno in una richiesta sola, al massimo 10 intermedi (oltre Google applica la tariffa Advanced): `planSnapRuns`;
  - il client (editor REG-645) chiama solo quando un punto viene lasciato o al salvataggio, con debounce, mai al movimento del mouse.
- Errori espliciti, mai una linea dritta salvata di nascosto: `SNAP_UNAVAILABLE` (Google non risponde, timeout 10 s, chiave assente), `NO_ROUTE` (nessuna strada in auto fra due punti).
- Scorciatoia: `examRouteFromSession` prende il tracciato GPS (`loadRoadTrack`) fra `fromMs` e `toMs` (istanti dei punti, quelli del `track` del dettaglio sessione; assenti = tutta la guida) → `path` semplificata + `waypoints` (≤ 25, `waypointsFromTrack` con tolleranza crescente) per riaprirla nell'editor.

| Metodo | Path | Chi | Cosa |
|---|---|---|---|
| POST | `/road/exam-routes/snap` `{ waypoints }` | titolare | `{ segments: LatLng[][], path, lengthMeters }` (la `path` si passa così com'è al POST/PATCH) |
| POST | `/road/exam-routes/from-session` `{ sessionId, fromMs?, toMs? }` | titolare | bozza `{ sourceSessionId, waypoints, path, lengthMeters }` |

Codici in più: `SNAP_UNAVAILABLE`, `NO_ROUTE`. Test: `tests/unit/road/road-snap.test.ts` (Google e cache finti: raggruppamento, solo i tratti toccati, errori), e2e `tests/e2e/reg642-road-snap.auth.spec.ts` (una chiamata vera, la seconda dalla cache).

### Punti critici — calcolo e API (REG-643, 29/10)

- **Logica pura** `lib/autoscuole/road/hotspots.ts`:
  - `clusterMarkers`: segnalazioni «da migliorare» (`sentiment = bad`) dello stesso tipo entro **60 m** dal centro del gruppo; raggruppamento goloso e deterministico (ordine di tempo, poi id), il centro è la media. **La via non divide i gruppi**: a un incrocio la stessa manovra finisce ora su una via ora sull'altra; la via più frequente dà il nome.
  - soglia fissa **≥ 3 errori da ≥ 2 allievi** (`HOTSPOT_MIN_ERRORS` / `HOTSPOT_MIN_STUDENTS`);
  - `examRoutes`: percorsi d'esame attivi che passano a ≤ **50 m** dal centro (`distanceToPathMeters`);
  - `key` = `tipo~lat~lng` (centro a 4 decimali); `findHotspot` la ritrova anche se il centro si è spostato di poco (stesso tipo, entro 60 m);
  - `parseHotspotFilters`: periodo mai oltre i 12 mesi di conservazione (default: ultimi 12 mesi), `instructorId` uuid, `license` maiuscola, `kind`.
- **Service** `lib/autoscuole/road/hotspots-service.ts`: titolare/admin = tutta l'autoscuola; **istruttore** = stessa mappa aggregata, ma nel dettaglio solo le guide sue (`hiddenSessions` conta le altre); allievo = `FORBIDDEN`. Funziona con cookie web e con token mobile (REG-646).
- **Cache**: lista in Redis 10 min per autoscuola + filtri nel nuovo segmento `AUTOSCUOLE_CACHE_SEGMENTS.ROAD`; i percorsi d'esame (crea / modifica / archivia) lo invalidano, così il segno «sul percorso d'esame» è subito giusto. Il dettaglio si calcola al tocco.

| Metodo | Path | Chi | Cosa |
|---|---|---|---|
| GET | `/road/hotspots?from&to&instructorId&license&kind` | titolare, istruttore | `{ from, to, hotspots: Hotspot[], totalErrors, examRoutes }` (`totalErrors` conta anche le segnalazioni sotto soglia: serve allo stato vuoto) |
| GET | `/road/hotspots/[key]` (stessi filtri) | titolare, istruttore | `{ hotspot, sessions[{ id, startedAt, student, instructor, errors, lastAt }], students[{ id, name, errors }], hiddenSessions }` |

`Hotspot` = `{ key, kind, label, lat, lng, street, errors, students, sessions, lastAt, examRoutes[{ id, name }] }`, ordinati per errori, poi allievi, poi il più recente. Test: `tests/unit/road/road-hotspots.test.ts`, e2e `tests/e2e/reg643-road-hotspots.auth.spec.ts` (servono i dati di prova di `scripts/seed-road-hotspots.ts`, vedi `docs/STAGING.md` › Reglo Road su staging).

### Punti critici — vista web (REG-644, 29/10)

Vedi la riga «Punti critici» nella sezione Web. File: `components/pages/Autoscuole/road/RoadHotspotsView.tsx`, client `roadApi.hotspots` / `hotspot` / `examRoutes` (`lib/autoscuole/road/client.ts`). Test: e2e `tests/e2e/reg644-road-hotspots-web.auth.spec.ts` (dati di prova `scripts/seed-road-hotspots.ts`). Screenshot: Chromium headless non ha WebGL, per vedere la mappa serve `--use-angle=swiftshader --enable-unsafe-swiftshader`.

### Percorsi d'esame — editor web (REG-645, 29/10)

- **Lista** nella tab Road › «Percorsi d'esame» (`?view=routes`, `road/RoadExamRoutesSection.tsx`; fino al REG-716 stava in Impostazioni › Reglo Road): miniatura della forma, nome, sede · patenti · km; modifica (→ editor), archivia; «Archiviati (n)» apre l'elenco con «Ripristina» (`PATCH { restore: true }`); «Nuovo percorso». Stato vuoto che spiega anche la scorciatoia.
- **Editor** (dal piano 012 nella colonna della cornice, con la mappa condivisa e «Salva percorso» sempre in vista) `road/RoadExamRouteEditor.tsx`, rotta `road/percorsi/[id]` (`nuovo` = nuovo; `nuovo?session=&fromMs=&toMs=` = da una guida; altrimenti l'id da modificare), guardia `RoadExamRouteEditorPage.tsx` (MapLibre solo nel browser). Pagina figlia della tab «Percorsi d'esame»: ritorno «‹ Percorsi d'esame» (da una guida: «‹ Guida»), salva / archivia / annulla tornano a `?view=routes`. Clic sulla mappa = punto in fondo; clic sulla linea = punto in mezzo a quel tratto; trascina per spostare; X nella lista o Canc per togliere. Max 25 punti. Primo punto «P» (partenza), ultimo «A» (arrivo). Nome, sede d'esame, patenti (dai veicoli dell'autoscuola). Sede dell'autoscuola come riferimento (`GET /road/live` → `base`).
- **Aggancio e costo Google** (logica pura `lib/autoscuole/road/exam-route-editor.ts`): il client tiene i tratti agganciati per coppia di punti (`legKey`). Si chiama `POST /road/exam-routes/snap` solo 350 ms dopo che un punto è stato lasciato/aggiunto/tolto o al salvataggio, **mai durante il trascinamento** (lì i tratti toccati si disegnano dritti e tratteggiati, senza rete), e solo con i punti dei tratti mancanti (`missingLegRuns`: un pezzo consecutivo = una richiesta). Riaprendo un percorso la linea salvata si divide per punto (`splitPathAtWaypoints`), così spostare un punto ricalcola solo i suoi due tratti. Lato server resta la cache Redis per tratto (REG-642). Errore di Google = messaggio con «Riprova», niente linea dritta salvata.
- **Salvataggio**: `POST /road/exam-routes` o `PATCH /road/exam-routes/[id]` con `waypoints` + `path` (tratti uniti, il server semplifica a ~10 m e ricalcola i km). Se la geometria non è stata toccata (percorso riaperto o bozza da guida) si salva la linea così com'è, senza chiamare Google.
- **Scorciatoia** dal dettaglio guida: menu «…» › «Usa come percorso d'esame» → due maniglie «Inizio» / «Fine» che scorrono sul tracciato (`nearestIndex`), card con km e orari del tratto → «Continua» apre l'editor con la bozza di `POST /road/exam-routes/from-session`.
- Animazioni 200–260 ms `cubic-bezier(0.2,0,0,1)` (puntine, card, righe), mai spente da «Riduci movimento» (MapLibre `essential: true`). A 390 px: mappa sopra, pannello sotto, card del tratto compatta.
- Test: unit `tests/unit/road/road-exam-route-editor.test.ts`, e2e `tests/e2e/reg645-road-exam-route-editor.auth.spec.ts` (chiama davvero Google Routes per pochi tratti; archivia il percorso creato).

### Giro della prossima guida — motore (REG-647, 29/10)

Solo backend, nessuna API ancora: la espone REG-648 (che controlla ruolo, allievo dell'autoscuola e interruttori prima di chiamare qui).

- **Logica pura** `lib/autoscuole/road/lesson-plan.ts`:
  - `buildStudentHotspots(markers, checks?, { lastSessionId? })`: **punti critici dell'allievo**, cioè i SUOI errori ripetuti (segnalazioni «da migliorare» raggruppate come `clusterMarkers`, stesso tipo entro 60 m dal centro **o entro 25 m dal tratto di una zona** (`STUDENT_HOTSPOT_ZONE_M`, fix 11/11), in almeno 2 guide diverse). Con `lastSessionId` (solo `computeLessonPlan`, cioè la guida: ultima sessione non attiva dell'allievo) restano anche i punti con segnalazioni di quella guida, pure se segnati una volta: `repeated: false`, `lastGuide: true`. `planCandidates` usa solo i `repeated` (niente tappe dalla sola ultima guida). Ogni punto porta `extentM` / `extent` della zona più recente (null = punto); `loadStudentMarkers` legge `extentM` + `extent` (`storedExtent`). La scheda allievo (`loadStudentHotspots`) resta sui soli ripetuti. Mai quelli dell'autoscuola. Servono alla tappa 1 e alla mappa in Road (REG-652). `studentErrorKinds` = i suoi tipi di errore dal più frequente.
  - `examRouteCoverage(path, tracks)`: quota del percorso d'esame (campionato ogni 10 m) passata entro 30 m dai tracciati delle sue guide; griglia di celle per restare veloce.
  - `buildLessonPlan(input)`: max 3 tappe per priorità: 1) punti dell'allievo (max 2 se ci sono le altre fonti); 2) punto critico dell'autoscuola per il suo errore più frequente, non già tra le sue tappe; 3) percorso d'esame meno coperto (sotto l'80%), tappa all'inizio del percorso, da lì si riparte dalla fine. Ordine «più vicina prima» dalla partenza (senza partenza: ordine di priorità). Minuti in linea d'aria a 25 km/h, 5 min di lavoro per tappa (il percorso d'esame: la sua lunghezza a 25 km/h); si tolgono le tappe meno importanti finché andata + lavoro + ritorno stanno nella durata della guida.
  - Ogni tappa (`PlanStop`): `key` (chiave del punto critico o `exam:<id>`, per `planReached`), `source`, `kind`, `title` (via o nome), `reason` («Precedenza da migliorare 3 volte in 2 guide», «Qui sbagliano in tanti: stop, 7 errori di 4 allievi», «Percorso d'esame fatto al 20%»), `minutes`, `lat/lng`, `endLat/endLng` per il percorso d'esame.
- **Loader** `lib/autoscuole/road/lesson-plan-service.ts`: `computeLessonPlan({ companyId, studentId, durationMin, start })` → `{ plan, studentHotspots }`; `loadStudentHotspots` per la sola mappa. Legge le segnalazioni «da migliorare» dell'allievo (12 mesi), i punti critici dell'autoscuola con `companyHotspots` (`hotspots-service.ts`, stessa cache della lista senza filtri) e, se ci sono percorsi d'esame, i tracciati delle ultime 30 guide dell'allievo (un punto ogni 3). Copertura in cache 10 minuti nel segmento `road`, chiave = allievo + guide + percorsi con `updatedAt`.
- Verificato su staging (Autoscuola Reglo, sola lettura): circa 0,7 s a freddo e 0,1 s dopo.
- Test: `tests/unit/road/road-lesson-plan.test.ts`.

### Giro della prossima guida — API, salvataggio e interruttori (REG-648, 29/10)

- **Interruttori** in `limits` (niente migrazione), **accesi se assenti**: `roadPlanEnabled` («Proponi il giro della prossima guida») e `roadPlanAlertsEnabled` («Avvisi delle tappe durante la guida»). `planSettings(limits)` in `lesson-plan.ts`. Esposti in `AutoscuolaSettingsData` e salvati da `updateAutoscuolaSettings` (UI web in REG-651); la mobile li legge da `/road/state` (`planEnabled`, `planAlertsEnabled`).
- **`GET /road/plan`** (`plan-service.ts › getRoadPlan`, solo istruttore, allievo dell'autoscuola, durata 15–240): giro proposto (`computeLessonPlan`) + `studentHotspots` (i suoi errori ripetuti + tutti quelli dell'ultima guida, con `extentM`/`extent`, per la mappa e gli avvisi in Road REG-652). Con «Proponi il giro» spento `plan: null`, i punti dell'allievo restano. Partenza = `lat/lng` del telefono, o la sede se mancano.
- **`POST /road/plan/route`** (`getRoadPlanRoute`): la **navigazione suggerita**. Pezzi (`planRoutePieces`): tratti partenza → tappe agganciati con `snapWaypoints` (Routes API + cache per tratto `road:snap:v1:*` di REG-642), i percorsi d'esame si usano come sono salvati e si riparte dalla loro fine. Una partenza entro 150 m dalla sede diventa la sede (`planStart`), così i tratti pescano dalla cache. La mobile la chiede **una volta** alla partenza; Google giù o nessuna strada = `line: null` (risposta riuscita, niente errore a schermo).
- **Salvataggio**: `POST /road/sessions` e `POST /road/free` accettano `plan` (le tappe scelte, come arrivano da `/road/plan`). `parseStoredPlan` tiene solo i campi noti, max 3 tappe; vuoto/assente = senza giro, malformato o interruttore spento = si parte senza giro (mai un errore). In ripresa di sessione il giro non si riscrive.
- **Esito**: a «Termina guida» `savePlanReached` scrive `RoadSession.planReached` = `{ reached: [key], total }`: tappa raggiunta se il tracciato passa entro 40 m; percorso d'esame se il tracciato lo copre almeno al 60%. Le sessioni chiuse come abbandonate dal job non lo calcolano.
- **Allievo**: non vede il giro (`plan`/`planReached` azzerati in `getRoadForAppointment`).
- Modifica al piano: il giro non entra in `/road/free` né in `eligibleLesson` (vedi registro del piano 003).
- Test: unit `tests/unit/road/road-lesson-plan.test.ts`; e2e `tests/e2e/reg648-road-plan.auth.spec.ts` (istruttore con token mobile, sola lettura; la linea chiama Google per pochi tratti).

### Giro chiuso in sede, ordine ottimizzato, sede geocodificata (REG-653, 29/10)

- **Sede** (`headquarters.ts › roadHeadquarters`): la `AutoscuolaLocation` di default non archiviata. Senza coordinate ma con l'indirizzo: geocodifica con **Places API (New) `places:searchText`** (stessa API e chiave server del proxy Places, niente Geocoding API da abilitare), cache Redis `road:geocode:v1:<indirizzo>` 90 giorni (il «non trovato» 1 giorno, un errore di Google non va in cache) e salvataggio sulla sede solo se indirizzo e coordinate non sono cambiati nel frattempo (`updateMany` condizionato). Niente ripieghi su altri luoghi (tolti in REG-655, vedi sotto).
- **Sede a portata** (`planEnd`, `PLAN_HQ_MAX_M` = 15 km): oltre 15 km dalla partenza la sede non chiude il giro (coordinate sbagliate, luogo di un'altra città, istruttore fuori zona), altrimenti il ritorno mangerebbe la guida e il giro resterebbe vuoto. Su staging è il caso normale: sede a Milano, dati a Torino (`docs/STAGING.md`).
- **Minuti e ordine della card** (`buildLessonPlan` con `end`): il giro conta il ritorno in **sede** (non più alla partenza; senza sede finisce all'ultima tappa). L'ordine è quello che fa meno strada in linea d'aria partenza → tappe → sede, provando tutte le combinazioni (max 3 tappe); a parità comincia dalla più vicina.
- **Linea** (`planRoutePieces(..., end)`): partenza → tappe (percorso d'esame come blocco: si entra dall'inizio, si riparte dalla fine) → sede.
- **Ordine sulle strade vere** (`plan-route.ts › optimizeStopOrder`): alla partenza una `computeRoutes` con `optimizeWaypointOrder` (tariffa più alta, quindi solo con sede e ≥ 2 tappe), ordine in cache `road:order:v1:<punti>` 90 giorni; i tratti della risposta vanno nella cache per tratto `road:snap:v1:*` (tranne quelli che escono dall'ingresso di un percorso d'esame), così la linea che segue non rifà richieste. Errore = ordine dato. `applyStopOrder` usa l'ordine di Google solo se è una permutazione valida.
- **`POST /road/plan/route`** ora restituisce `order` (chiavi delle tappe nell'ordine della linea) ed `end` (la sede usata, o null). Per il riaggancio (REG-654): `start` = posizione attuale, `stops` = solo le tappe rimaste (anche `[]`: dritti in sede), `optimize: false` (nessuna richiesta di ottimizzazione).
- Test: unit in `road-lesson-plan.test.ts` (ordine con ritorno, `planEnd`, pezzi chiusi in sede, ottimizzazione con fetch finto, cache dei tratti, geocodifica); e2e `reg648-road-plan.auth.spec.ts` esteso (Torino: `end: null`; riaggancio con ordine dato; vicino alla sede di Milano senza tappe: la linea arriva in sede).

### La sede è una sola (REG-655, 29/10) — piano `plans/road/004-sede-unica.md`
- **Sede = solo `AutoscuolaLocation` con `isDefault`, non archiviata.** `roadHeadquarters` non ripiega più su un altro luogo (prima: senza sede il primo luogo per nome, con la sede senza coordinate il primo luogo che le aveva). Resta la geocodifica dell'indirizzo della sede. Senza sede la linea del giro finisce all'ultima tappa.
- **Mappa live** (`getRoadLive`): `base` = la sede vera con le coordinate (prima un luogo qualsiasi, anche archiviato); `places` = gli altri luoghi non archiviati con le coordinate, per il segnaposto diverso (REG-657). La tab Road mobile (`headquarters` di `GET /road/free`) legge già solo la sede vera, ora anche non archiviata.
- **`GET /road/headquarters`** (`getRoadHeadquartersStatus`): `{ roadEnabled, missing, canEdit }`. `missing` = Road acceso e `roadHeadquarters` null; `canEdit` = titolare o admin. Lo legge il foglio della sede sulla web (REG-656): bloccante per chi può modificare, avviso per gli altri.
- Test: `road-headquarters.test.ts` (solo la sede vera, niente ripieghi, geocodifica dell'indirizzo).

### Foglio della sede (REG-656, 29/10)
- **`RoadHeadquartersGate.tsx`** (`components/pages/Autoscuole/road/`), montato in `app/[locale]/user/(autoscuole)/autoscuole/road/layout.tsx` (tutte le pagine Road: viste, dettaglio guida, editor dei percorsi) e in cima a `RoadSettingsPane`. Legge `GET /road/headquarters`; con `missing`:
  - **titolare** (`canEdit` = `isOwner`): foglio **bloccante** (niente X, Esc e clic fuori bloccati), si chiude solo a sede salvata. Indirizzo con l'autocompletamento Places (hook `locations/use-places-autocomplete.ts`, estratto dal vecchio `LocationFormDialog`, oggi condiviso con il pannello laterale dei luoghi `locations/LocationPanel.tsx`) oppure «Usa la mia posizione attuale» (solo se il browser ha `geolocation`): coordinate del browser + indirizzo più vicino da **`POST /api/places/nearby`** (Places API (New) `searchNearby`, raggio 80 m, stessa chiave; `lib/places/nearby-address.ts › pickStreetAddress` preferisce via e numero alla sola zona; se Google non risponde l'indirizzo sono le coordinate). Salva con `updateDefaultAutoscuolaLocation` (posizione precisa, nome della sede che c'è già, `sedeName`).
  - **altri** (admin Reglo; le pagine Road web sono già solo titolare/admin): avviso «Manca l'indirizzo della sede», si chiude, una volta per sessione (`sessionStorage` `reglo:road-hq-notice`).
- Sotto 640 px il foglio è lo sheet dal basso di `reglo-dialog`. Test: e2e `reg656-road-sede-gate.auth.spec.ts` (spegne «Posizione precisa» sulla sede di staging, foglio in Impostazioni e in Road, Esc non chiude, posizione → indirizzo, ricerca, salvataggio con la posizione: la sede di staging resta a 45.4654, 9.1859); unit `road-nearby-address.test.ts`.

### Segnaposto dei luoghi e partenza (REG-657, 29/10)
- **Mappa di Oggi** (`RoadTodayView`) ed **editor dei percorsi** (`RoadExamRouteEditor`): oltre alla sede (edificio 3D `ROAD_IMAGES.base`, etichetta nera `.road-sede`) i luoghi di `GET /road/live › places` con `placeMarkerElement` (`road-map.ts`): tondo bianco col glifo «map-pin» monocromatico e il nome sotto su fondo chiaro (`.road-luogo` in `RoadMarkerStyles`), senza clic. Nella legenda della mappa live compare «Luogo» quando ce n'è almeno uno. L'inquadratura iniziale non cambia (percorsi e sede).
- **Dettaglio guida** (`RoadSessionDetail`): la partenza è il punto `.road-start` con l'etichetta bianca «Partenza HH:MM» (`.road-start-lab`); prima aveva l'icona della sede, e una guida partita da un luogo sembrava partire dalla sede.
- Test: e2e `reg657-road-segnaposto-luoghi.auth.spec.ts` (una sede, un `.road-luogo` per luogo, nel dettaglio nessuna `.road-sede`).

### Riaggancio in guida (REG-654, mobile, 29/10)

Nessuna modifica al backend: l'app istruttore richiama `POST /road/plan/route` con `optimize: false` quando l'istruttore esce dalla linea (oltre 50 m per 12 s), al massimo una volta ogni 45 s e solo se l'auto si è spostata, con le sole tappe rimaste (le tappe saltate apposta si lasciano perdere). L'esito (`planReached`) resta quello calcolato dal server sul tracciato. Dettagli in `reglo-mobile/docs/features/reglo-road.md` › «Riaggancio dopo una deviazione».

### Interruttori e giro nel dettaglio guida, web (REG-651, 29/10)

- **Impostazioni › Reglo Road › «Il giro»** (`RoadSettingsPane.tsx`, in cima): due righe con `InlineToggle`, salvate al tocco con `updateAutoscuolaSettings({ roadPlanEnabled })` / `({ roadPlanAlertsEnabled })`, accese se assenti. Con il giro spento gli avvisi restano com'erano ma non si toccano (contano solo col giro). Test id `road-plan-settings`, `road-plan-toggle`, `road-plan-alerts-toggle`.
- **Dettaglio guida** (`RoadSessionDetail.tsx › RoadPlanBlock`, tra i numeri e le segnalazioni, solo se la guida aveva un giro): «Giro» con le tappe numerate nell'ordine scelto alla partenza, il motivo e, a guida chiusa, «Raggiunta» / «Non raggiunta» (da `planReached`; in testa «N tappe raggiunte su M»); a guida in corso «N tappe · circa M min». `RoadSession` del client (`client.ts`) ha ora `plan` e `planReached`.
- Test: e2e `reg651-road-plan-settings.auth.spec.ts` (avvisi spenti restano dopo il reload, giro spento = avvisi bloccati, poi tutto riacceso).

### Tracce pulite, sulle strade, con le soste (REG-665, 30/10) — piano `plans/road/006-road-qa2.md`
- **Perché**: il GPS da fermo «balla» di qualche metro a ogni fix; in sede o in sosta il percorso diventava un groviglio (QA di Tiziano, 30/10).
- **`lib/autoscuole/road/clean-track.ts`** (puro + fetch Google): via fix con precisione > 25 m e salti > 50 m/s; auto ferma (entro 30 m per ≥ 2 min, un fix «scappato» per meno di 60 s non interrompe) = due punti nello stesso posto (arrivo e ripartenza); ferma ≥ 5 min = **sosta** `{lat,lng,startMs,endMs,minutes}`. Poi Google Roads `snapToRoads` (`interpolate=true`) sulla traccia diradata a ~1 punto ogni 30 m, pezzi da 100 punti con un punto in comune. Fra due punti dati, se la linea di Google devia (> 1,5× la traccia pulita + 40 m) o taglia dritto (< 0,6× − 40 m), lì restano i punti puliti; punto agganciato a > 40 m da quello dato = torna al dato. Google che non risponde = traccia solo pulita con `retryAfter` (+24 h).
- **Dove vive**: `RoadSession.cleanTrack` (JSONB, migrazione `20261104120000_road_clean_track`): `{v, snapped, path:[[lat,lng,tMs]], stops, distanceMeters, thumb, retryAfter?}`. La scrive solo `saveRoadCleanTrack` (`maintenance.ts`, prisma iniettato), che sovrascrive anche `distanceMeters` (i km del GPS da fermo erano gonfiati). Guida in corso: solo pulita, mai salvata. `CLEAN_TRACK_VERSION` cambiata = la ricalcola il job.
- **Una volta sola, mai in lettura (REG-713, 04/11)**: prima la prima apertura del dettaglio (web, app, allievo) ricalcolava e riscriveva i km e chiamava Google Roads, e i km cambiavano sotto gli occhi (1,9 → 1,6). Ora:
  - «Termina guida» (`endRoadSession`) → `saveRoadCleanTrack` con Google (Google giù = pulita con `retryAfter` +24 h);
  - lotto arrivato in ritardo (`appendLatePoints`) → `saveRoadCleanTrack(..., { snap: false })`: pulita senza Google, km puliti subito, `retryAfter = adesso`;
  - job Trigger `autoscuole-road-maintenance` (ogni 15 min) → `runRoadCleanTracks`: guide finite negli ultimi 7 giorni (`ROAD_CLEAN_TRACK_DAYS`) senza traccia, con versione vecchia o con aggancio da riprovare (`retryAfter` passato), max 25 per giro, in ordine di fine. Copre anche le guide chiuse come abbandonate dal job;
  - lettura (`readCleanTrack` in `service.ts`, usata da `buildDetail`): la traccia salvata così com'è (`storedCleanTrack`, anche se l'aggancio è da riprovare); senza, pulita al volo e non salvata. Niente scritture, niente Google. I km del dettaglio sono **sempre** `RoadSession.distanceMeters`, gli stessi di storico, liste, riepilogo e app;
  - ⚠️ il job cambiato arriva in produzione solo con `pnpm trigger:deploy:prod` (niente staging per i job). Finché non è deployato, le guide abbandonate e quelle con aggancio fallito restano con la traccia pulita al volo e i km del GPS: niente errori, solo niente aggancio.
- **API**: il dettaglio (`buildDetail`: sessione, guida, allievo) restituisce `track` = la linea pulita (stessa forma `[lat,lng,tMs]`) e `stops`. Le liste (`getRoadForStudent`, guide recenti della tab Road) leggono solo `cleanTrack->'thumb'` (SQL), senza caricare il percorso; senza traccia salvata, miniatura pulita al volo senza Google. `getRoadTrackDelta` (mappa live web) resta grezzo.
- **Web**: `RoadSessionDetail` disegna le soste (punto nero + etichetta «Sosta X min», stile `road-stop`).
- **Script** (guide più vecchie dei 7 giorni del job): `scripts/road/backfill-clean-tracks.ts [--company <id>] [--prod --yes]` calcola le tracce delle sessioni finite che non ce l'hanno o che vanno riprovate (`needsRebuild`), con i punti in ordine di tempo come a fine guida, e riscrive anche i km. Con la calamita non chiama Google.
- **Costo**: Roads API ~10 $/1000 richieste; 6–8 richieste per un'ora di guida, una volta sola.

### Giro modificato salvato sul server (REG-668, 30/10)
- **Perché**: il giro modificato nel foglio «Il giro» (REG-667) viveva solo nella memoria dell'app e si perdeva riavviandola.
- **Dove vive**: tabella `RoadLessonPlan` (migrazione additiva `20261105120000_road_lesson_plan`), una riga per guida (`appointmentId` chiave): `stops` (stessa forma di `RoadSession.plan.stops`, nell'ordine dell'istruttore), `minutes`, `updatedById`, `updatedAt`.
- **API** (`lib/autoscuole/road/saved-plan-service.ts`, route `app/api/autoscuole/road/plan/saved/route.ts`): `GET ?appointmentId` → `{ saved: {stops, minutes, updatedAt} | null }`; `PUT {appointmentId, stops, minutes}` (validato con `parseStoredPlan`, max 3 tappe) → upsert; `DELETE ?appointmentId` = «Torna al giro suggerito».
- **Chi**: l'istruttore della guida o il titolare/admin (`canSeeAll`). Si scrive solo su guide in programma (`ROAD_ELIGIBLE_STATUSES`) e non ancora partite in Road (`STARTED`).
- **Giro di base che cambia**: quello salvato è una fotografia e resta com'è finché non si torna al suggerito.
- **Partenza in Road**: `startRoadSession`, con il giro acceso (il telefono manda un giro), usa quello salvato per la guida e lo segna `plan.custom = true`, così la mobile non riottimizza l'ordine. «Senza giro» resta senza giro.

### Svolte del giro (REG-676)
- **Perché**: navigazione passo passo in Road sulla linea suggerita del giro.
- **`snap.ts › snapWaypointsWithSteps`**: come `snapWaypoints`, ma la richiesta `computeRoutes` chiede anche `routes.legs.steps.navigationInstruction,startLocation,distanceMeters` (stessa richiesta, campi in più). Ogni passo → `RoadStep` `{ lat, lng, maneuver, text }`: posizione d'inizio della manovra, `maneuver` = valore di Google (TURN_RIGHT, ROUNDABOUT_LEFT, NAME_CHANGE…, `STRAIGHT` se manca), `text` = prima riga dell'istruzione in italiano. Via i passi DEPART (`legSteps`).
- **Cache**: le svolte per tratto in `road:steps:v1:<lat,lng>><lat,lng>` (stesse chiavi per coordinate e TTL 90 giorni della linea). Un tratto «manca» se manca la linea o le svolte; quelli richiesti rinfrescano entrambe. Stesso raggruppamento (max 10 intermedi per richiesta). `snapWaypoints` / `fetchLegsFromGoogle` (editor dei percorsi d'esame) non cambiano.
- **Ottimizzazione** (`plan-route.ts`): la richiesta con `optimizeWaypointOrder` porta anche le svolte e semina `road:steps:v1:*` con le stesse regole dei tratti (`stepsToCache`), così la linea con le svolte che segue non rifà richieste.
- **`POST /road/plan/route`** → `steps: RoadStep[]` in ordine di linea; i percorsi d'esame non ne portano. Qualunque errore (o `line: null`) = `steps: []`, mai un errore per la mobile.
- Test: `road-snap.test.ts` (parsing, cache mancante solo per le svolte, raggruppamento, errori), `road-lesson-plan.test.ts` (`stepsToCache`, semina in `optimizeStopOrder`).

### Ripasso sui punti critici dell'allievo (REG-677)
- **Cosa**: passando su un suo punto critico l'istruttore tocca «Meglio» (questa volta meglio) o «No» (ancora no), con «Annulla».
- **Modello** (migrazione additiva `20261106120000_road_hotspot_checks`, solo tabella nuova): `RoadHotspotCheck` — `companyId`, `sessionId` (FK con cascade: si cancella con la sessione, quindi con la retention 12 mesi di `runRoadMaintenance`, nient'altro da toccare), `studentId?` (dalla sessione), `clientId` unico (idempotenza), copia del punto `hotspotKey`/`kind`/`label`/`lat`/`lng`, `outcome` `better|worse`, `recordedAt`. Indici `(sessionId, recordedAt)`, `(companyId, studentId, recordedAt)`.
- **API** (`service.ts › addRoadHotspotCheck` / `removeRoadHotspotCheck`, stesse regole delle segnalazioni: istruttore della guida o admin, accettato fino a 2 h dopo la chiusura). Codici: `INVALID`, `SESSION_CLOSED`, `NOT_FOUND`, `FORBIDDEN`.
- **Punti dell'allievo** (`lesson-plan.ts › buildStudentHotspots(markers, checks?)`, loader `loadStudentHotspots` / `computeLessonPlan` che leggono i ripassi dell'allievo nei 12 mesi): `StudentHotspot` ha in più
  - `note` = la nota più recente non vuota dell'istruttore sulle segnalazioni del punto;
  - `checks: { better, worse }`, `lastCheck: { outcome, at } | null`: ogni ripasso va al solo punto più vicino dello stesso tipo entro 60 m dal centro (`assignChecks`);
  - `status`: storia del punto in ordine di tempo (segnalazione «da migliorare» e «No» = errore, «Meglio» = meglio; a pari istante l'errore dopo); «Meglio» di fila dopo l'ultimo errore: 0 `open`, 1 `improving`, ≥ 2 `overcome` (`hotspotStatus`).
  Arrivano in `GET /road/plan › studentHotspots` e `GET /road/students/[id] › hotspots`.
- **Giro**: un punto `overcome` non diventa una tappa (resta sulla mappa) e non lascia il posto al punto dell'autoscuola dello stesso tipo lì vicino.
- **Riepilogo e dettaglio**: `Detail.hotspotChecks` (in ordine di tempo) in `GET /road/sessions/[id]`, `POST /road/sessions/[id]/end` e `GET /road/appointments/[id]`. Web: blocco «Ripassi sui punti critici» in `RoadSessionDetail` (sotto le segnalazioni, solo se ce ne sono; «Meglio» / «Ancora no» in testo semplice).
- Test: `road-lesson-plan.test.ts` (stato, assegnazione, nota, tappe senza i punti superati).


## REG-699 — orario di rientro in «Dal vivo»
- Il telefono stima il rientro (solo con il giro: distanza che manca sulla linea / velocità media della guida, 15–50 km/h) e lo manda col lotto di punti (`eta`). Il server lo tiene in `RoadSession.lastEtaAt` (migrazione additiva `20261107120000_road_session_eta`) e lo espone come `etaAt` nelle sessioni attive.
- `components/pages/Autoscuole/road/RoadLiveReturn.tsx` (`returnInfo`): nella riga dell'auto e nella card «Rientro 10:52 · 3 min oltre»; senza giro «Mancano 12 min» / «3 min oltre la fine». Oltre la fine il testo passa al nero, niente colori.

## REG-722 — la «calamita»: linea agganciata alle strade OSM, dal vivo e a fine guida (senza Google)
- **Perché**: la linea dal vivo era GPS grezzo e l'aggancio a fine guida costava Google Roads (~0,065 € a guida). Ora telefono, «Dal vivo» web e fine guida usano la stessa calamita sulle strade di OpenStreetMap, senza costi a chiamata. Piano e misure: fase 0 su una guida reale a Teramo (scarto da Google 0,2 m di mediana, 0 salti).
- **Celle** (`lib/autoscuole/road/osm-cells.ts`, puro): griglia fissa 0,05° × 0,07° (~5,5 km), chiave `<iy>_<ix>`. File binario compatto (varint, microgradi, id/tipo/senso unico/layer/ponte-galleria per strada); una strada che attraversa più celle sta in ognuna, il grafo la tiene una volta (id). Le strade si collegano dove condividono il nodo OSM (stesse coordinate). Teramo, 20 km di raggio: 0,41 MB.
- **Calamita** (`lib/autoscuole/road/osm-match.ts`, puro, copiato in `reglo-mobile/src/road/osmMatch.ts`): HMM/Viterbi. Candidati = archi entro 30 m (σ 5 m), direzione di marcia contro verso dell'arco (sensi unici: un arco per verso), continuità sul grafo (|strada percorsa − linea d'aria| / 6 m), inversione a U ammessa ovunque con 25 m di penalità (alla partenza e all'arrivo di ogni passo: senza, la linea faceva il giro dell'isolato o arrivava al vicolo cieco). Dal vivo `RoadMatcher` conferma un fix 4 s dopo (`LIVE_LAG_MS`): `push` → `{ committed, provisional }`; `matchTrack` = Viterbi su tutta la traccia (fine guida). Fix senza strade entro 30 m = restano grezzi. `jumps` conta i cambi di strada non collegati.
- **Dove stanno**: R2 (bucket unico per tutti gli ambienti) `road/osm/v1/<cella>.bin`. `lib/autoscuole/road/osm-store.ts` (senza `server-only`, lo usa anche il job) legge con cache in memoria; `GET /api/autoscuole/road/osm/v1/<cella>` (Road acceso; 404 = zona non coperta; cache 30 giorni, la versione è nel percorso).
- **Fine guida**: `buildCleanTrack` → pulizia come prima, poi `matchTrack` sul grafo delle celle sotto la traccia (`osmGraphForTrack`, 300 m di margine) → `cleanTrack.source = "osm"`. Senza celle o R2 giù = traccia solo pulita con `retryAfter` +24 h (la riprova il job). **Google Roads resta come ripiego** dietro `ROAD_SNAP_GOOGLE_FALLBACK` (spento, `source: "google"`): si toglie dopo le prove con guide vere. `CLEAN_TRACK_VERSION` invariata: le guide vecchie restano agganciate a Google.
- **«Dal vivo» web**: `components/pages/Autoscuole/road/live-snap.ts` (`LiveSnap`): celle scaricate a richiesta, una calamita per auto alimentata dai delta di `track?afterSeq`; la linea disegnata è confermata + provvisoria, l'auto sta in fondo alla linea. Zona senza celle = GPS come prima.
- **Celle a mano**: `scripts/road/build-osm-cells.ts --box s,w,n,e | --overpass-file | --geojsonseq` (`--out`, `--upload --yes`). Teramo (73 celle) caricate il 04/11 per le prove.
- **Job mensile** `trigger/autoscuole-road-osm-cells.ts` (`autoscuole-road-osm-cells`, `0 3 2 * *`, large-1x (4 vCPU, 8 GB, ~1 € a giro), disco 10 GB, durata max 3 h): Geofabrik Italia (~2 GB) → `osmium tags-filter` strade in auto → blocchi da 20 × 14 celle (`osmCellBlocks` in `osm-cells-build.ts`; `osmium extract -s smart` + `export geojsonseq`, file del blocco cancellati appena caricato) → R2. Nel log: all'inizio il limite heap di Node (`heapLimitMB`); per blocco le fasi (estratto, lette le strade, caricato) con celle, disco libero, memoria. osmium entra nell'immagine Trigger con `aptGet` in `trigger.config.ts` (`@trigger.dev/build`). **Deployato** con i deploy Trigger dal 04/11 (`dirs: ["trigger"]`: ogni deploy porta tutti i task); variabili `R2_*` presenti su Trigger.
- **Ripartenza** (24/11/2026): task manuale `autoscuole-road-osm-cells-from` con payload `{ fromLat, fromLng? }` (es. `{ "fromLat": 41.2, "fromLng": 12.5 }`) — riparte dalla fascia che contiene `fromLat` e, nella prima fascia, dal blocco che contiene `fromLng`. Trigger non permette di alzare l'heap di Node per un solo task (`NODE_OPTIONS` varrebbe per tutti): si alza la macchina. Il primo giro (24/11, `run_06h0s03iueki2k0mfjg635n7a2`) è stato ucciso da un segnale esterno dopo 63 min (Trigger: «did not run out of memory»), con le celle scritte fino a 41,2°. Il secondo (24/11, `run_06h0t8tmn8004hbi4veo6hgca2`, da 41,2°, medium-2x) è morto allo stesso modo sul blocco 7 della fascia 41,2°–42,2° (Roma), dopo i blocchi 1–6: da lì large-1x. Il terzo (24/11, `run_06h0thcs84b1dfa106a0d9fha2`, large-1x, `{ fromLat: 41.2, fromLng: 12.5 }`) è finito: Italia coperta tutta (≈ 1,5 $).
- **Guide già fatte agganciate** (25/11/2026): `backfill-clean-tracks.ts --company <id> --prod --yes` su Ricca (70 guide agganciate, km 1.783 → 1.801, +1 %) e Solferino (5 guide). Le guide degli ultimi 7 giorni le aggancia il job di manutenzione; restano solo pulite 5 prove di Ricca da 0 m (1–2 punti).
- **Misura**: `scripts/road/measure-osm-match.ts --cells <dir> --raw lotti.json --clean clean.json` (file esportati in sola lettura). Test: `tests/unit/road/road-osm-match.test.ts` (controviale, inversioni, carreggiate a senso unico, ritardo 4 s = fine guida, celle).

## Ricca — «Guide avviate in anticipo» (07/11/2026)

- Impostazioni › Reglo Road (`RoadSettingsPane`, `ChoiceRow`): «Orari reali» (DEFAULT, comportamento REG-728) o «Mantieni la durata prenotata». Salvata in `limits.roadEarlyKeepDuration` (JSON dei limiti, nessuna migrazione; `updateAutoscuolaSettings`).
- `lib/autoscuole/road/lesson-end.ts`: `roadEarlyKeepsDuration(limits)`, `roadDriveEnd(...)`; `alignLessonEndToRoad(..., keepDuration)` con la durata tenuta: guida 9:00–10:00 partita alle 8:45 → 8:45–9:45 anche se chiusa prima; se si sfora, orario reale fino al prossimo impegno; la pausa slitta come sempre. Solo per avvii in anticipo.
- Guida in corso (`getRoadState`, avvio, ripresa): `lesson.roadEndsAt` (`liveLessonDTO`) = la fine che l'app usa per residuo e avvisi. Test: `tests/unit/road/road-lesson-end.test.ts` (sezione «Mantieni la durata prenotata»).
- Nessun job Trigger.dev toccato.


## Road Exam (Road novembre R4, backend 10/11/2026)

Decisioni di Tiziano: nessun account per l'esaminatore (restano i nomi liberi di REG-640); **solo il tracciato** (niente segnalazioni, ripassi, pagellino); avviano l'istruttore dell'esame, i co-istruttori e il titolare (esame senza istruttore = qualunque istruttore); due esaminatori = il percorso sta sotto entrambi; i percorsi senza esaminatore li assegna il titolare a mano. Piano: `plans/road/010-road-novembre.md`.

- **Migrazione** `20261114090000_road_exam` (solo aggiunte): `RoadSession.mode` (`"lesson"` default | `"exam"`), `examiners String[]`, `startedById` (+ indice `companyId, startedById, status`); `RoadExamRoute.examiners String[]`, `origin` (`"drawn"` default | `"exam"`), `examAt`.
- **Regole pure**: `lib/autoscuole/road/road-exam.ts` (`canStartRoadExam`, `examAnchorRow`, `examRouteName`, `groupExamRoutesByExaminer`, `examStopFromRoute`, `planWithExamStop`). Test: `tests/unit/road/road-exam.test.ts`.
- **Avvio** `POST /api/autoscuole/road/exam` `{ appointmentIds }` → `startRoadExamSession`: righe tutte `esame`, stesso orario, solo il giorno dell'esame (Roma). Sessione ancorata alla riga non annullata con l'id più piccolo, `studentId` null, `mode "exam"`, `startedById` = chi avvia (il titolare può non avere la scheda istruttore: `getRoadState` e `loadOwnSession` lo riconoscono da `startedById`). Già avviata su una riga dell'esame = ripresa. Chiude come abbandonata un'altra sessione attiva della stessa persona.
- **DTO**: `mode`, `examiners` nella sessione; in esame `lesson.student = null` e `lesson.exam = { appointmentIds, studentCount, place, examiners }` (righe dello stesso orario e istruttore). Vale per stato, dettaglio, «Dal vivo», storico, ultime guide. `toClose` (pagellino) ignora gli esami.
- **Durante**: punti GPS come una guida; segnalazioni e ripassi rifiutati (`EXAM_MODE`).
- **Fine** (`endRoadSession`): niente `completed` sull'esame né riallineo d'agenda; traccia pulita, poi `saveExamRouteFromSession` crea UNA volta il `RoadExamRoute` (`origin "exam"`, nome «Esame 12 nov · Rossi», esaminatori letti dalle righe in quel momento, `examSite` = luogo dell'esame, `sourceSessionId`). Meno di 2 punti = nessun percorso. Una sessione d'esame chiusa dal job come abbandonata NON crea il percorso (il job Trigger non è stato toccato): il titolare lo ricava con «Da una guida Road» (REG-642).
- **Percorsi per esaminatore**: `GET /api/autoscuole/road/exam-routes?by=examiner` → gruppi `{ key, name, lastExamAt, routes }` (minuscole per la chiave, grafia più recente per il nome, «Senza esaminatore» = `key ""` in fondo). Il DTO dei percorsi ha `examiners`, `origin`, `examAt`; il titolare assegna con `PATCH /exam-routes/[id] { examiners }`.
- **Via di partenza** (migrazione `20261115090000_road_exam_route_start_street`, solo aggiunta): `RoadExamRoute.startStreet` = via del primo punto del percorso (`streetAt`, Places + cache Redis), scritta quando il percorso nasce (Road Exam o titolare) o cambia `path`; i percorsi senza la ricevono alla prima lettura dell'elenco (max 10 per volta). In guida la card «Togli» mostra «Parte da Via … · 1,6 km» (senza via: km e luogo).
- **Prova il percorso** (R4c) `PUT /api/autoscuole/road/sessions/[id]/plan` `{ examRouteId | null }` → `setRoadSessionExamRoute`: solo guide attive (non esami); la tappa la costruisce il server dal percorso salvato, sostituisce un altro percorso d'esame nel giro e va in fondo (giro pieno = cede l'ultima tappa), `custom: true`. A fine guida la copertura passa da `planReached` come sempre.
- **Web** (`RoadExamRoutesSection`): percorsi raggruppati per esaminatore (iniziali nell'intestazione, «N percorsi · ultimo esame …», «Senza esaminatore» in fondo, stessa funzione pura `groupExamRoutesByExaminer`); le righe dei percorsi registrati dicono «Registrato con Road Exam». Il titolare (`company.role === "admin"`) assegna gli esaminatori ai percorsi senza esaminatore con «Assegna» (pannello: nome libero + «Già usati», `PATCH /exam-routes/[id] { examiners }`).
- **Mobile**: vedi `reglo-mobile/docs/features/reglo-road.md` § R4.

## Road per le guide di gruppo (REG-801, backend 29/11/2026)

Piano e decisioni di Tiziano: `plans/road/011-road-gruppo.md`. **Niente convoglio** (il telefono dell'allievo non si traccia mai); gruppi auto con **«chi guida adesso»** a turni (l'allievo dopo vede solo i tratti in cui guidava lui); gruppi moto in Birilli = **piazzale**, senza mappa né GPS (in Strada la mappa resta, come REG-753). Fisso: nessuna impostazione nuova. Fatto finora: solo backend (sotto-task 1 e 2); app e web arrivano dopo le anteprime.

- **Migrazione** `20261129120000_road_group` (solo aggiunte): `RoadSession.groupLessonId` (unico: una sessione per uscita, FK `SetNull`), `RoadSession.surface` (`"road"` default | `"yard"`), `RoadSession.mode` ora anche `"group"`; `RoadMarker.studentId` (+ indice `companyId, studentId, recordedAt`); tabelle `RoadSessionParticipant` (un posto presente: `appointmentId` unico, `joinedAt`, `leftAt`) e `RoadSessionTurn` (turno al volante: `studentId`, `startedAt`, `endedAt`). Tutte a cascata con la sessione, quindi con la retention di 12 mesi. **Job Trigger non toccato**: `runRoadMaintenance` chiude le uscite dimenticate dal posto-àncora, che porta gli orari del gruppo.
- **Sessione**: una per guida di gruppo. `appointmentId` = posto-àncora (id più piccolo fra i presenti), `studentId` null, `instructorId` e `startedById` = chi avvia (istruttore della guida o collega REG-585, il primo che parte), `vehicleId` = auto del gruppo o auto al seguito. In tutti i DTO `mode: "group"`, `surface`, `groupLessonId`; `lesson.student = null` e `lesson.group = { groupLessonId, kind, motoLessonType, surface, capacity, participantCount }`; tipo moto e auto al seguito vengono dal contenitore.
- **Strada o piazzale** (`resolveGroupSurface`): gruppo auto = strada; gruppo moto `birilli` = piazzale, `strada` = strada; senza tipo lo sceglie l'istruttore all'avvio (`surface`) e la scelta si salva su `AutoscuolaGroupLesson.motoLessonType`.
- **Regole pure**: `lib/autoscuole/road/road-group.ts` (`resolveGroupSurface`, `canRunRoadGroup`, `planGroupAttendance`, `planDriverSwitch`, `turnIntervals`, `trackSegments`, `studentShare`, `seatAttendance`). Test: `tests/unit/road/road-group.test.ts`.
- **File**: `group-data.ts` (letture/scritture senza autenticazione: roster, `findEligibleGroupLesson`, `finishGroupSession`, `alignGroupLessonToRoad`), `group-service.ts` (avvio, presenze, turni; importa `service.ts`, mai il contrario).

| Metodo | Path | Chi | Cosa |
|---|---|---|---|
| GET | `/road/state` | istruttore | in più `eligibleGroupLesson` (campo a parte: le app vecchie vedono solo le singole) = `lesson.group` + `startsAt, endsAt, instructor, vehicle, followVehicle, carColor, seats: [{appointmentId, studentId, name, status, vehicle}]` (`vehicle.color` = variante colore già risolta, per la moto 3D dell'allievo in piazzale; anche in `participants[].vehicle`) `, needsSurface, session: { id, startedBy } \| null` (`session` = già avviata da un collega); `catalog.yard` = esercizi del piazzale |
| POST | `/road/group` `{ groupLessonId, absentAppointmentIds?, surface? }` | istruttore della guida o collega | avvia o riprende (`resumed`) → `Detail` di gruppo. Presenti → `checked_in`, assenti → `no_show` (pagamenti non toccati). Codici: `ROAD_DISABLED`, `FORBIDDEN`, `NOT_FOUND`, `NOT_ELIGIBLE`, `TOO_EARLY`, `SURFACE_REQUIRED`, `GROUP_STARTED` (avviata da un collega), `INVALID` |
| PUT | `/road/sessions/[id]/participants` `{ appointmentId, state: "present"\|"absent"\|"left", at? }` | chi l'ha avviata, admin | presenze a guida in corso: arrivato in ritardo / assente (solo senza segnalazioni: `HAS_MARKERS`, e mai l'ultimo: `LAST_PARTICIPANT`) / «Ha finito» (`leftAt = at`, posto `completed`, turno chiuso) → `Detail` |
| PUT | `/road/sessions/[id]/driver` `{ studentId \| null, at? }` | chi l'ha avviata, admin | «chi guida adesso»: chiude il turno aperto e apre il nuovo a `at` (l'ora del tocco, fra inizio e adesso); null = nessuno alla guida → `Detail` |
| POST | `/road/sessions/[id]/markers` | come sempre | nei gruppi `studentId` obbligatorio e partecipante (`STUDENT_REQUIRED`, `NOT_PRESENT`); in piazzale valgono solo `yard:<esercizio>` e `custom:*`, `lat/lng` facoltativi (posizione del luogo della guida o della sede), niente «zona» |
| PATCH | `/road/sessions/[id]/markers/[id]` | come sempre | in più `studentId` (la segnalazione passa a un altro partecipante) |
| POST | `/road/sessions/[id]/end` | come sempre | chi è ancora dentro esce adesso, turni chiusi, posti presenti `completed`; l'agenda segue l'orario reale sul posto-àncora (regole REG-723) e contenitore + altri posti prendono gli stessi orari; in piazzale niente traccia |
| GET | `/road/sessions/[id]` | istruttore, titolare | `Detail` + `participants: [{ appointmentId, studentId, name, attendance: "present"\|"absent"\|"left", joinedAt, leftAt, vehicle, evaluation }]` (il pagellino è per posto; `evaluation` della sessione è null) + `turns: [{ id, studentId, startedAt, endedAt }]` |
| GET | `/road/appointments/[posto]` | allievo (con setting, a guida finita), istruttore, titolare | **la parte di quell'allievo** (anche per il posto-àncora): le sue segnalazioni, `track` = i suoi tratti di fila, `segments` = gli stessi staccati, km e minuti dei suoi tratti, `participants` = solo lui, `turns` = solo i suoi; niente nomi né errori degli altri. Auto con turni: i tratti in cui guidava; senza turni (moto su strada): la traccia dell'uscita finché c'era; piazzale: niente traccia |
| GET | `/road/students/[id]` | istruttore, titolare | `items` include le uscite di gruppo chiuse dell'allievo con i SUOI numeri (`appointmentId` = il suo posto, `mode: "group"`) |

- **Segnalazioni e punti critici**: l'allievo è `RoadMarker.studentId` (nelle singole si scrive l'allievo della sessione; sulle segnalazioni vecchie è null e vale `RoadSession.studentId`). `hotspots-service.ts` e `lesson-plan-service.ts` contano per l'allievo della segnalazione ed **escludono il piazzale** (`session.surface = "yard"`). Nel dettaglio di un punto critico le guide di gruppo hanno `student: null` (gli allievi stanno in `students`).
- **Piazzale**: voci `ROAD_YARD_MARKERS` in `catalog.ts` (slalom, otto, frenata, equilibrio a bassa velocità, partenza e arresto, altro), `kind = "yard:<chiave>"`. ⚠️ Lista **proposta, da confermare con Tiziano alle anteprime**.
- **Fuori dalla prima versione**: giro, avvisi e ripassi dei punti critici in gruppo (`POST …/hotspot-checks` → `GROUP_MODE`); promemoria pagellino `toClose` (solo guide singole); `Dal vivo` / `Oggi` / `Storico` web mostrano già la sessione di gruppo con `lesson.group`, ma la grafica è il sotto-task 8.
- **Provato** (29/11, API su DB dev, «Autoscuola Reglo», dati di prova rimossi): gruppo auto con assente, ripresa, turni Alice → Bruno → Alice (2 tratti + 1, km divisi), arrivo in ritardo, «Ha finito», fine con orari allineati; gruppo moto senza tipo → `SURFACE_REQUIRED` → piazzale (tipo salvato `birilli`), esercizi senza posizione, voce stradale rifiutata, cambio allievo di una segnalazione.

### Road di gruppo sul web (REG-801, sotto-task 8-9, 29/11/2026 — approvato, in staging dal 30/11; prod da fare)

- **Backend per le liste**: `lesson.group` porta anche `names` (gli allievi dell'uscita) e `driver` (chi guida adesso, turno aperto). Mai all'allievo: `studentDetail` lascia solo il suo nome e toglie `driver`. `GET /road/today` include le guide di gruppo di oggi (una riga per uscita, `student: null`, `group` con gli iscritti). `GET /road/history?studentId=` trova anche le uscite di gruppo a cui l'allievo ha partecipato. Gli elementi di gruppo di `GET /road/students/[id]` hanno `who` = l'allievo. Il posto porta `vehicle.color` (variante già risolta, null senza colore sul veicolo).
- **Oggi** (`RoadTodayView`): un mezzo per gruppo, etichetta «Chiara · Bruno N.» (chi guida) o «Chiara · Gruppo 3»; nella lista «Alla guida Bruno» (senza turno aperto: i nomi). Un'uscita in piazzale non ha posizione: resta nella lista («In piazzale · …»), non sulla mappa.
- **Oggi** (`RoadTodayView`): singole e gruppi insieme, in ordine d'orario; la riga di gruppo ha i nomi sotto.
- **Storico** (`RoadHistoryView`): una riga per uscita («Guida di gruppo», «con Chiara · Francesco e Alice»); in piazzale niente km.
- **Dettaglio** (`RoadSessionDetail`): selettore a tab sottolineate «Tutti · <allievo>…» (`?who=<studentId>` nell'URL per aprirlo già su uno). Con un allievo: l'uscita in chiaro e i suoi tratti pieni (`studentShare` di `road-group.ts`, lato client), i suoi numeri, le sue segnalazioni, il suo pagellino. Con «Tutti»: card «Gli allievi» (minuti alla guida, segnalazioni, pagellino; assenti in grigio) e il nome dell'allievo in ogni segnalazione. In piazzale la mappa non c'è e i numeri sono minuti e segnalazioni.
- **Scheda allievo › Road** (`StudentRoad`): le uscite di gruppo stanno fra le «Ultime guide» con i SUOI numeri («di gruppo» / «di gruppo, in piazzale») e aprono il dettaglio già su di lui.
- **Simboli**: `roadMarkerSymbol("yard:<chiave>")` → `public/images/road/yard-*.png` (copie dei `@3x` dell'app, set del 19/12/2026: slalom = capitolo 9, frenata = capitolo 25, equilibrio/otto/partenza generate).

### L'uscita di gruppo vista dall'allievo (REG-801, approvato il 30/11, in staging; prod da fare)
`GET /road/appointments/:posto` per l'allievo aggiunge `outing`: il giro intero dell'uscita senza tempi (`track`, vuoto in piazzale), `present` (in quanti erano), `durationSec` e `mine` (i suoi turni come frazioni 0–1 della durata, `outingShare` in `road-group.ts`; vuoto senza turni). Nessun nome, nessuna segnalazione e nessun turno degli altri: la regola dei posti anonimi resta.

## REG-829 — «Le tue ultime guide» solo con un percorso (03/12/2026)

Tab Road dell'app istruttore, `recentSessions` di `GET /road/free-options` (`roadTabExtras`): entravano anche le sessioni Road avviate e chiuse senza tracciato (telefono fermo, GPS spento: 0 km), cioè guide di fatto senza Road. Ora la lista la costruisce `recentSessionsWithTrack` (`lib/autoscuole/road/service.ts`): solo sessioni su strada con un percorso, secondo `thumbHasTrack` di `clean-track.ts` (almeno 2 punti e un'ampiezza di ~50 m, la stessa regola di `trackRegion` nell'app). Il filtro sta nel backend, così le righe restano 5 e vale per le app già installate. La query scarta `pointCount < 2` e il piazzale, poi si legge a blocchi di 15 finché ci sono 5 righe buone (al massimo 4 blocchi). L'ordine è per orario della guida in agenda (`appointment.startsAt`, quello che la riga mostra), poi per avvio di Road: un esame registrato prima del suo orario non finisce più sotto guide più vecchie. `toClose` (promemoria pagellino) NON segue il filtro (Tiziano 3/12): guarda l'ultima sessione in assoluto, anche senza percorso, e porta dentro `session` (stesso DTO di una riga di `recentSessions`), perché l'app non la trova più nella lista. Le app senza l'aggiornamento mostrano il promemoria solo se la guida è anche in lista. Test: `tests/unit/road/road-clean-track.test.ts`.

## REG-832 — la guida Road si modifica anche dopo (backend, 3/12/2026)

Decisioni di Tiziano (3/12): a guida finita le segnalazioni si aggiungono, si spostano e si eliminano sempre; anche quelle delle guide dei colleghi, con avviso e notifica come nel foglio guida (REG-830); l'allievo non riceve niente; resta la riga «Modificata da Nome · data». Qui il backend; app e web a parte.

- **Aggiungere a guida finita**: `POST /road/sessions/[id]/markers` con `manual: true` vale sempre, senza le 2 ore (che restano per la coda offline). L'ora (`recordedAt`) non la manda l'app: è quella del passaggio più vicino sul percorso (`passageTimeMs` in `marker-extent.ts`; strada fatta due volte = primo passaggio; senza percorso con le ore = fine della guida). In Road Exam resta rifiutata.
- **Guide dei colleghi** (`loadOwnSession(ctx, id, { read | confirm })`): a guida finita un istruttore legge il percorso di un collega (`GET /road/appointments/[id]`, `GET /road/sessions/[id]`, e `GET /road/students/[id]` ora elenca tutte le guide dell'allievo, non solo le sue). Per scrivere serve `confirmOtherInstructor: true` nel body di POST e PATCH, `?confirmOtherInstructor=1` sulla DELETE. Senza: `code: "OTHER_INSTRUCTOR_CONFIRM"` + `instructorName` (l'app mostra l'avviso). Guida in corso di un collega: rifiuto di sempre. Titolare e titolare-istruttore: mai avviso.
- **Notifica al collega**: stessa di REG-830 (`lesson_edited_by_colleague`, riga `AutoscuolaAppointmentColleagueEdit` con `fields: ["road"]`, testo «<Nome> ha modificato le segnalazioni della guida di …»). Le modifiche si salvano una alla volta, quindi **una notifica ogni 30 minuti** per guida e collega (`noteColleagueRoadEdit`). Uscite di gruppo: niente notifica. Le app vecchie leggono la riga come «ha modificato la guida di …».
- **Firma** (migrazione `20261203170000_reg832_road_marker_edit`, additiva): `RoadMarker.editedByUserId` / `editedAt`, scritte quando la guida è chiusa **e** chi modifica non è l'istruttore della guida, oppure sono passate più di 2 ore dalla fine (le correzioni fatte subito nel riepilogo non lasciano firma). `Marker.edited = { by, at, added } | null`: `added` = nata a guida finita («Aggiunta da …»), `by` = nome del profilo istruttore (`staffDisplayNames`). All'allievo arriva sempre `null`. Un'eliminazione non lascia traccia sulla guida (resta solo la notifica al collega).
- **Per l'app**: `GET /road/appointments/[id]` (staff, guida singola) porta `edit: { allowed, otherInstructor }`: `allowed` = guida finita e non Road Exam; `otherInstructor` = serve l'avviso prima di toccare le segnalazioni. Un'aggiunta a mano senza `street` la prende da Places, come «Sposta».
- Test: `tests/unit/road/road-marker-passage.test.ts`, `tests/unit/lesson-sheet/lesson-sheet-text.test.ts`.

### REG-834 — la stessa cosa dal web (4/12/2026)

Anteprima approvata da Tiziano il 4/12 (`/tmp/hiro-anteprime/reg-834/`). Nel dettaglio guida (`RoadSessionDetail.tsx`):
- **«Aggiungi segnalazione»** (bottone secondario in fondo alla card «Segnalazioni», `RoadMarkerAdd.tsx`) solo se `GET /road/sessions/[id]` dà `edit.allowed` (guida singola finita, non Road Exam; mai nei gruppi). Passo 1 «Dove è successo?»: mirino fermo al centro della mappa, si muove la mappa; la card dice la via, presa dalle segnalazioni che ce l'hanno già (`streetFromMarkers`, `marker-street.ts`: una entro 40 m, altrimenti una della stessa guida a ±90 s e entro 400 m; è la via del telefono, la stessa delle righe), solo se manca `GET /road/street?lat&lng` → `getRoadStreetAt` (segnalazioni dell'autoscuola entro 40 m, poi Places `streetAt`; stesso ordine al salvataggio di un'aggiunta senza via) e «Passato qui alle HH:MM» da `passageNear` (`marker-extent.ts`, gemella di quella dell'app, stessa regola di `passageTimeMs`); oltre `ANCHOR_MAX_M` (40 m) «Fuori dal percorso» e «Metti qui» spento. Passo 2 nella colonna: giudizio (default «Da migliorare») e griglia dei tipi (base + dell'autoscuola); un clic salva con `POST /markers { manual: true }`, poi si apre il pannello di modifica sulla segnalazione nuova (nota e tratto da lì). Esc / «Annulla» / X chiudono.
- **Guide dei colleghi**: `GET /road/sessions/[id]` porta anche `edit: { allowed, otherInstructor }` (come `/road/appointments/[id]`). `useRoadColleagueConfirm` (`road-colleague.tsx`) mostra «Guida di <nome> — Questa guida non l'hai fatta tu. Vuoi modificarla lo stesso?» prima di aggiungere o aprire «⋯», una volta per guida; poi aggiunta, modifica, «Sposta sulla mappa» ed «Elimina» mandano `confirmOtherInstructor`. Se il server chiede comunque la conferma (`OTHER_INSTRUCTOR_CONFIRM`) l'avviso compare e la scrittura riparte. Titolare: mai.
- **Firma**: nel pannello di modifica, sopra «Sposta sulla mappa» / «Elimina», «Aggiunta da / Modificata da Nome · 4 dic, 15:12» (`roadEditSignature`, da `marker.edited`). Non nella riga della lista.

## REG-836 — Road si chiude da sola (3/12/2026)

Segnalazione Robatto: il GPS aveva registrato anche il rientro a casa dell'istruttrice. Prima il GPS si spegneva solo con «Termina guida»; il job chiudeva come `abandoned` a fine + 30 min ma il telefono non lo veniva a sapere, e i punti «in ritardo» spostavano la fine in avanti senza limite (una sessione del 28/11 è finita 2 h 36 min dopo la fine prenotata).

Decisioni di Tiziano:
- la sessione si chiude a **fine prevista + 15 minuti**; fine prevista = la più tarda tra la fine prenotata e l'avvio reale + la durata prenotata (una guida partita in ritardo non viene tagliata);
- «Continua 15 min» sposta la scadenza di 15 minuti;
- **in agenda resta la fine prenotata**: la chiusura automatica non chiama `alignLessonEndToRoad`;
- vale per guide singole e di gruppo (anche in piazzale); **esami esclusi**.

Come funziona:
- **Dati** (migrazione `20261203210000_reg836_road_auto_end`, solo additiva): `RoadSession.autoEndAt` (scadenza spostata da «Continua», null = quella calcolata) e `RoadSession.autoClosed`.
- **Regole pure** in `lib/autoscuole/road/auto-end.ts`: `roadExpectedEnd`, `roadAutoEndAt`, `extendRoadAutoEnd`, `splitPointsAt`, `roadAutoEnds`.
- **Chiusura** = `autoCloseRoadSession` (`maintenance.ts`): sessione `completed` con `autoClosed: true` e `endedAt` = la scadenza, guida `completed` (nei gruppi `finishGroupSession`: presenti completati, turni chiusi), orari dell'agenda intatti. La chiude chi arriva prima:
  1. `appendRoadPoints`: al primo lotto dopo la scadenza (orologio del server) salva i punti fino alla scadenza e chiude. Se nel lotto c'erano punti oltre, risponde `{ accepted: false, reason: "AUTO_ENDED" }`: il telefono spegne il GPS (le app già installate lo fanno da sempre per `accepted: false`);
  2. `getRoadState`: all'apertura dell'app la sessione scaduta si chiude e `activeSession` torna `null`;
  3. `POST /road/sessions/[id]/end { endedAt, auto: true }`: il telefono ha chiuso da solo (anche dalla coda offline);
  4. il job `autoscuole-road-maintenance` (rete di sicurezza: telefono spento o senza rete), che poi rinfresca l'agenda delle autoscuole toccate.
- **Punti dopo la chiusura** (`appendLatePoints` + `latePointsCutoff`): per una sessione chiusa da sola valgono solo i punti fino alla sua fine; per una `abandoned` fino a quando si sarebbe chiusa da sola (esami: fine + 30 min). Oltre: scartati e `accepted: false`. Le sessioni chiuse con «Termina» restano come prima (REG-691).
- **«Termina» vince**: una chiusura a mano arrivata dopo (coda offline, REG-714) su una sessione chiusa da sola la riporta «chiusa a mano» con l'ora del telefono (mai oltre la scadenza) e allinea l'agenda come sempre.
- **Per l'app**: `lesson.roadAutoEndAt` (ISO) in `/road/state`, avvio, ripresa e nel dettaglio di una sessione attiva (le uscite di gruppo partono da lì); assente negli esami. `autoClosed` su ogni sessione («Chiusa da sola alle …»).

| Metodo | Path | Chi | Cosa |
|---|---|---|---|
| POST | `/road/sessions/[id]/extend` | istruttore della guida | «Continua 15 min». Body `{ from }` = la scadenza che l'app mostrava: se è già cambiata non si sposta due volte (`extended: false`; senza `from` conta solo negli ultimi 20 minuti). Risponde `{ roadAutoEndAt, extended }`; a scadenza passata `SESSION_CLOSED`; in Road Exam `EXAM_MODE`. |

Rilascio: la migrazione prima del codice; il job va in produzione con `pnpm trigger:deploy:prod` **subito dopo** il deploy web. Finché gira il job vecchio, una guida partita tardi o prolungata con «Continua» oltre fine prenotata + 30 min verrebbe ancora chiusa come `abandoned` (i suoi punti restano accettati fino alla scadenza nuova e «Termina» la completa).

Test: `tests/unit/road/road-auto-end.test.ts` (regole e job), `tests/unit/road/road-auto-end-service.test.ts` (lotti, punti in ritardo, «Continua», chiusura dal telefono).

## UI v2, piano 005 (20/12/2026, worktree `web-v2`, branch `feat/web-ui-v2`)

> **Superato in parte dal piano 012 (25/12/2026)**: struttura delle schede, mappa, filtri, dettaglio ed editor sono descritti sopra in «Web (titolare)». `RoadToolbar`, `FilterButton`, `RoadFiltersSheet`, `RowsSkeleton`, `markerSummary`, `RoadLiveView`, `AutoscuoleRoadPage` non ci sono più.

- **Auto 3D nelle righe** (Tiziano, 20/12/2026): `RoadCarThumb` in `road-ui.tsx` = PNG 3/4 del colore del veicolo (`roadCarImages`) su quadratino grigio tenue 56 px, a sinistra delle righe di Dal vivo (grigia con segnale perso), «In sede», Oggi e Storico; skeleton `RowsSkeleton car`. Sulle mappe restano le auto viste dall'alto.

La sezione Road è stata rifatta nello stile UI v2 come Allievi, Agenda v3 e Impostazioni (`plans/ui/005-giro-finale-v2.md`). Niente backend né API toccati, nessuna funzione tolta. **A differenza di Agenda e Allievi, Road è rifatta sul posto: non c'è un `?v2=0` che riapra la vecchia.**

**File nuovi**
- `road/road-v2.tsx`: i pezzi comuni delle schede. Contiene:
  - `ROAD_VARS`, le variabili del kit sulla radice delle pagine;
  - le costanti di stile `ROAD_CARD`, `ROAD_FLOAT`, `ROAD_ROW`, `LINK_PRIMARY`, `LINK_SECONDARY`, `LINK_SECONDARY` e `FADE` (200 ms, solo opacità);
  - `RoadToolbar`, cioè la barra della vista: i numeri a sinistra, i comandi a destra;
  - `FilterButton`: «Filtri» con il numero dei filtri attivi, `data-testid="road-filters"`;
  - `RoadFiltersSheet`: il foglio «Filtri» del kit.
    - Le scelte corte stanno in un `SegmentedControl`.
    - Istruttore, allievo, patente e tipo di errore si scelgono in una vista a parte, con la ricerca aperta e i suggeriti in cima.
    - Ogni filtro vale al tocco. In fondo ci sono «Cancella tutto» e il bottone «Mostra le guide» / «Mostra i punti» (`data-testid="road-filters-done"`).
  - `RoadEmpty` e `RoadError` per gli stati vuoti e d'errore;
  - `RowsSkeleton`, lo skeleton v2 con l'impalcatura vera delle righe;
  - `RoadSectionTitle`, il titolo di sezione da 18 px con la nota attaccata;
  - `markerSummary`, che scrive «3 segnalazioni · 1 da migliorare».
- `road/road-cache.ts`: una cache nel modulo con deduplica delle richieste in volo.
  - Funzioni: `peek`, `load`, `remember` e `forget`.
  - Caricatori: `loadToday`, `loadRoutes`, `loadHistory(filtri)`, più le opzioni dei filtri `loadInstructorOptions`, `loadStudentOptions` e `loadLicenseOptions`.
  - `prefetchRoad()` scarica in parallelo, all'apertura di Road, Oggi, Percorsi e Storico a 30 giorni.
  - Dopo il salvataggio o l'archiviazione di un percorso, l'editor svuota la cache (`forget("routes")`).

**Comportamento**
- **Testata e schede**: titolo 32/600 e «Impostazioni» con il filo; a 390 px c'è solo l'icona.
  - Le schede sono la `UnderlineTabs` grande (16 px) e tengono `road-tab-*` e `aria-current`.
  - Il sottotitolo resta solo per i lettori di schermo (`road-subtitle`).
- **Viste montate**: una scheda già visitata resta montata (`hidden`) ed entra in dissolvenza. Tornandoci la si ritrova com'era, senza skeleton e senza nuove richieste.
  - Ogni scheda ricorda il suo URL (filtri dello Storico, punto critico aperto) e il link della scheda riporta lì.
  - Le viste ricevono `active`. Dal vivo e Oggi fermano il polling quando non sono visibili.
  - Le mappe di Dal vivo e Punti critici fanno `resize()` al ritorno e inquadrano solo se il riquadro ha una misura (con la scheda nascosta misura 0).
- **Righe**: righe piatte a filo alte 76 px, con hover `#f7f7f7`, `NameAvatar` e i numeri in testo.
  - Al posto della pillola con i simboli c'è la riga «N segnalazioni · N da migliorare».
  - Le auto 3D non stanno più nelle righe: restano sulla mappa.
  - A 390 px giorno, km e segnalazioni scendono in una riga sotto il nome.
- **Storico**: i filtri (`instructor`, `student`, `days`) restano nell'URL e si cambiano dal foglio «Filtri».
  - Nella barra della vista: periodo, nomi dei filtri e totali (`road-history-totals`).
  - «Carica altre» è un `Btn` con i tre puntini mentre carica.
- **Punti critici**:
  - Periodo, istruttore, patente (solo se le patenti sono più d'una) e tipo di errore stanno nel foglio «Filtri».
  - Lista e pannello del punto seguono lo stile v2.
  - Rosso e arancio restano, perché sono il dato della mappa.
- **Percorsi d'esame**: «Nuovo percorso» è la CTA nera nella barra; la riga intera apre l'editor.
  - Il link steso sulla riga mantiene `aria-label="Modifica <nome>"`.
  - Il menu «…» del kit (`road-exam-more`) contiene «Modifica», «Assegna esaminatori» (solo il titolare, gruppo «Senza esaminatore») e «Archivia».
  - Gli esaminatori si assegnano nel `SidePanel` del kit, con la casella `Check` e il volto.
  - «Archiviati (n)» è un `TextLink`; «Ripristina» è una `RowLink`.
- **Dettaglio guida**:
  - Il menu «…» è il `Menu` del kit (`road-detail-more`, `road-use-as-exam`).
  - «Apri in agenda» è un bottone secondario.
  - Il selettore dell'allievo nelle uscite di gruppo è un `SegmentedControl` (`road-detail-who`).
  - Le stelle del pagellino sono nere.
  - Le card sulla mappa (tratto d'esame, «Sposta», «Dove è successo?») usano `ROAD_FLOAT` e i `Btn` del kit.
  - **La modifica e l'aggiunta di una segnalazione si aprono nel `SidePanel` del kit**, e la mappa non chiude il pannello (`data-keep-panel`). Mentre si sceglie sulla mappa (sposta, mirino) il pannello si toglie di mezzo.
    - Nell'editor, giudizio e tratto sono `SegmentedControl`: il cursore va dove tocchi e torna indietro se il server rifiuta.
    - Il tipo si sceglie in una vista a parte (`Choice`) invece che con la tendina nativa.
    - La nota resta salvata all'uscita dal campo.
  - «Elimina segnalazione» e l'avviso «Guida di <collega>» (`road-colleague-confirm`) sono il `Sheet` del kit.
- **Editor percorso**:
  - I campi v2 sono alti 48 px, con filo `#b0b0b0` e, a fuoco, filo pieno 2 px `#222`.
  - «Salva percorso» è un `Btn` nero; «Archivia percorso» è una `RowLink`.
  - Il pallino verde di «Segue le strade» è stato tolto.
- **Foglio della sede** (`RoadHeadquartersGate`): resta il Dialog bloccante; campi, suggerimenti e testi sono passati alla v2.
- **Scheda allievo** (`LessonRoadSection`): «Apri in Road» è un link sottolineato v2 (`lesson-road-open`).
- `road-ui.tsx`: tolti `Car3D`, `PinIcon` e `MarkerPill`, che non usava più nessuno. `RoadMapFallback` mostra uno skeleton mentre la mappa carica.
- `StudentRoadCard`, usata solo dalla scheda allievo vecchia, non è cambiata.
