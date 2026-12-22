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
- **Fatto**: piano; tab centrali con le icone 3D del set mobile (Road = spillo), su staging (deploy success). Simulatore spento.
- **In corso**: Blocco A.
- **Prossimo passo**: Blocco A — rifare «Il tuo profilo» e la barra delle Impostazioni con la testata e la card profilo del mobile.
- **Decisioni**:
  - Niente build, export o simulatore per i riferimenti (disco pieno il 22/12): solo catture esistenti e codice.
  - Nome: «Segretaria» ovunque (tab, pagina, menu); «AI» tolto dal titolo, resta nella descrizione.
- **File toccati**: —
