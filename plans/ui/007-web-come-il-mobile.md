# Piano ui/007 — La web app come l'app mobile v2

## Obiettivo
Richiesta di Tiziano (22/12/2026, dopo il piano 006): la web app deve sembrare **lo stesso prodotto** dell'app mobile v2. Il piano 006 ha allineato token e ritoccato pagine «già v2»: non basta, e le pagine «già v2» non contano come fatte.

Per ogni pagina della web app (titolare e istruttore): si trova la schermata gemella del mobile v2 (modello principale: app allievo — Home, Teoria, Quiz, Guide, Tu; poi app istruttore); si RIPROGETTA la pagina web come versione desktop di quella mobile (stessa impaginazione e gerarchia, stesse card, testate, righe, sezioni, icone 3D, testi), adattata a 1440 con più respiro; tutte le funzioni restano. **Criterio di fatto**: una tavola AFFIANCATA mobile | web in `/tmp/hiro-anteprime/web-come-mobile/` dove si vede che è lo stesso prodotto.

Riferimenti mobile (niente build né export, niente simulatore): catture esistenti in `/tmp/hiro-anteprime/` (teoria-app, 023-home, profilo-allievo, giro-iphone-1812, prova-iphone-1812, stampa-mobile), codice di `reglo-mobile-worktrees/ui-v2-maplibre` (solo lettura) e `reglo-mobile/docs/design-system.md`.

Priorità: fluidità, esperienza, Airbnb; animazioni web più libere. Agenda: direzione approvata, solo coerenza. Staging a blocchi (merge `origin/staging`, deploy verificato, MAI produzione), HIRO_SHOT della tavola a ogni blocco. Di fila, senza fermarsi.

## Linguaggio del mobile v2 (da riportare sul web)
- Testata di pagina: titolo grande 29–32/700 nero, sottotitolo grigio 15 sotto («3 di 252 schede fatte»).
- Ricerca: capsula grande grigio chiaro con la lente, sempre in alto sotto il titolo nelle liste.
- Striscia di numeri: card grigia `#F7F7F7` raggio 20 con 3 colonne (numero 20/600, etichetta 13 grigia) separate da filetti.
- Griglie: tessere grigie `#F7F7F7` raggio 20 con l'icona 3D al centro, didascalia SOTTO (titolo 15/600, riga 13 grigia), come le card di Airbnb.
- Profilo: card protagonista bianca con ombra, volto + nome a sinistra, numeri a destra (card host di Airbnb).
- Sezioni: titolo 22/600 («Da rivedere», «Le ultime prove», «Allenati»), poi righe con titolo 16, sotto 14 grigia, valore a destra e chevron.
- CTA: barra in fondo con la CTA (lime solo per la principale della barra fissa).

## Mappa pagine web → schermate mobile
| Web | Mobile v2 |
|---|---|
| Impostazioni → Il tuo profilo, menu, notifiche | Tu/Profilo (`MoreScreen`, `ProfileHeroCard`), `NotificationInboxScreen` |
| Allievi (lista) | Allievi dell'istruttore (`InstructorNotesScreen`) + «Tutti gli argomenti» (titolo, sottotitolo, ricerca, striscia) |
| Scheda allievo | `StudentNotesDetailScreen` + app allievo (Profilo, Guide, Teoria/argomenti, Quiz/risultati) |
| Istruttori, Veicoli, Luoghi, Ore guida, Pagellino, Aspetto | `InstructorManageScreen`, `OwnerVehiclesScreen`, `LocationsScreen`, `InstructorHoursScreen`, `EvaluationSheetScreen`, `AppearanceSettingsScreen` |
| Road | tab Guida (`drive`), mappa punti critici |
| Accesso e pagine esterne | `AuthWelcomeScreen`/`LoginScreen`, `PasswordResetScreen`, `CompanySelectScreen`, `RoleBlockedScreen` |
| Segretaria, Assistenza, Utenti, Abbonamento, Sala quiz | senza gemella: pezzi del mobile (titolo grande, striscia, tessere 3D, righe) |
| Agenda | agenda istruttore (solo coerenza) |

## Fasi (blocchi)
1. **Blocco A — Tu**: Impostazioni come la tab Profilo/Tu (testata grande, card profilo con numeri, sezioni a righe), menu, notifiche. Tavola. Staging.
2. **Blocco B — Allievi**: lista come «Tutti gli argomenti» (titolo + sottotitolo, ricerca a capsula, striscia di numeri, righe); scheda come la scheda del mobile. Tavole. Staging.
3. **Blocco C — Risorse**: istruttori, veicoli, luoghi, ore guida, pagellino, aspetto. Tavole. Staging.
4. **Blocco D — Road**. Tavola. Staging.
5. **Blocco E — Accesso e pagine esterne**. Tavola. Staging.
6. **Blocco F — Senza gemella**: segretaria, assistenza, utenti, abbonamento, sala quiz. Tavole. Staging.
7. **Blocco G — Agenda**: coerenza. Tavola. Staging.
8. **Giro finale** sulle tavole: ciò che non sembra lo stesso prodotto si rifà. Staging.

## Stato
- **Fatto**:
  - piano; tab centrali con le icone 3D del set mobile (Road = spillo). Simulatore spento.
  - **Blocco A — Tu** (staging, deploy staging success): colonna «Tu» con titolo, card profilo orizzontale come `ProfileHeroCard` (volto e nome, istruttori e veicoli), sezioni a righe; «Il tuo profilo» a sezioni «Contatti» (foto, nome, email, password) e «Autoscuola»; «Segretaria» senza AI. Tavola `web-come-mobile/A-tu.png`.
  - **Blocco B — Allievi** (staging, deploy staging success): fasi a capsula come `FilterPills`, righe senza fili né intestazioni con volto 48; scheda con card d'identità `ProfileHeroCard`, righe di dettaglio, schede a capsula, tessere grigie con l'icona 3D e la didascalia sotto. Tavole `B-allievi.png`, `B-scheda.png` (mobile ricostruito dal codice: non c'erano catture della lista istruttore).
  - **Blocco C — Risorse** (staging success): Istruttori e Veicoli a righe del mobile (volto/foto, sotto settimana o targa·patente·uso, chevron, niente colonne, sottotitolo «N … nell'autoscuola»), moto con l'icona 3D; Sede e luoghi con la copertina larga «Sede principale» e «Altri luoghi» a righe con chevron; voci del pagellino cliccabili con chevron; Ore guida col totale grande 56 e la striscia grigia «Negli orari / Fuori orario». Tavole `C-istruttori.png`, `C-luoghi.png`, `C-ore.png`.
  - **Blocco D — Road** (staging success): tutte le schede di sezione della web app (`UnderlineTabs` senza `fill`) sono ora le capsule `FilterPills` del mobile; Road con la striscia grigia dei numeri e righe senza fili. Tavola `D-road.png` (mappa catturata con SwiftShader).
  - **Blocco E — Accesso** (staging success): login, registrazione e recupero password con l'icona 3D del benvenuto mobile (chiavi, penna, busta) sopra il titolo; «Accesso riservato» e invito già con le icone 3D (piano 006). Tavola `E-accesso.png`.
  - **Blocco F — Senza gemella** (staging success): «Il tuo piano» con la testata `RowCard` (icona 3D certificato, Gestisci secondario vero); titolo «Segretaria» v2. Segretaria (stato vuoto con icona 3D), Sala quiz (card con icona 3D), Assistenza (bolle e card) e Utenti (piano 006) usano già i pezzi del mobile. Tavole `F-abbonamento.png`, `F-segretaria.png`.
  - **Blocco G — Agenda**: confronto con l'agenda mobile (`G-agenda.png`): già coerente (oggi nel tondo lime, fasce tratteggiate, volti nelle colonne, segmentato Giorno/Settimana); nessuna modifica, direzione approvata e fix Robatto intatti.
  - **Giro finale**: tavole A–G riguardate; controllata anche la scheda istruttore (capsule nelle schede). Regole nuove in `docs/design-system.md` §0.3 «Web come il mobile».
- **In corso**: —
- **Prossimo passo**: piano chiuso su staging. Resta da decidere con Tiziano: rilascio in produzione (mai senza il suo ok) ed eventuali pagine da ripassare dopo il suo giro sulle tavole.
- **Decisioni**:
  - Niente build, export o simulatore per i riferimenti (disco pieno il 22/12): solo catture esistenti e codice. Dove manca una cattura, il mobile si ricostruisce in HTML dal codice (`web-come-mobile/ref/`) e la tavola lo dice.
  - Nome: «Segretaria» ovunque (tab, pagina, menu); «AI» tolto dal titolo, resta nella descrizione.
  - Deploy verificato = deployment Vercel dell'ambiente **staging** per lo sha (non lo stato del commit, che segna la preview).
- **File toccati**: `AutoscuoleResourcesPage.tsx`, `AutoscuoleAreaPersonalePage.tsx`, `AutoscuoleVoicePage.tsx`, `VoiceInactiveState.tsx`, `students-v2/{students,profile}.module.css`, `students-v2/{views,StudentProfile}.tsx`, `tabs/{Instructors,Vehicles}Tab.tsx`, `locations/{LocationsSection,SedeCoverCard}.tsx`, `EvaluationSheetPane.tsx`, `AutoscuoleOreGuidaPage.tsx`, `ui/underline-tabs.tsx`, `road/RoadLiveView.tsx`, `(signin)/{sign-in,sign-up,reset-password}/page.tsx`, `VoiceInactiveState.tsx`, `docs/design-system.md`.
