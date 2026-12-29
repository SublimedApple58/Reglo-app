# 006 — Web app = specchio dell'app mobile v2

Brief: `/tmp/hiro-anteprime/web-specchio/brief.md` (22/12/2026, Tiziano non reperibile: piena autonomia).
Worktree `reglo-worktrees/web-specchio`, branch `feat/web-specchio-mobile` da `origin/staging`. Pubblicazioni a blocchi su STAGING, MAI produzione.

## Obiettivo
La web app delle autoscuole deve sembrare lo stesso prodotto dell'app mobile v2 (modello: app allievo — teoria, quiz, guide, home, profilo): stessi token (colori, tipografia, raggi, ombre, spazi, movimento), stesse icone (set a linea del mobile + stesse icone 3D), stessi componenti (bottoni, card, righe, riga-card, skeleton, stati vuoti, fogli → dialog/drawer). Priorità: fluidità → esperienza → design. Agenda: solo ritocchi di coerenza.

## Ricognizione (22/12)
- Già allineato dalla v2 web (piani 001–005): Figtree, lime `--brand` unico con tinte calcolate, #222, Button piatto (48, raggio 12, puntini), segmentato unico trascinabile, X nuda, skeleton unico `skeleton-v2.tsx` con `SkeletonSwap`, dialog/drawer con testata e filo.
- Differenze col mobile (`reglo-mobile/src/theme/v2.ts`, DS §1–2):
  - **Raggi**: web tutto 12; mobile card/righe-card/foto 20, protagonista 24, piccoli (CTA, campi, miniature) 12.
  - **Ombre**: web card piatte (filo inset #ddd); mobile `card` morbida (filo 0/0/1 α.035 + 0/6/24 α.11), `float`, `fab`, `thumb`.
  - **Tipografia**: web misure sparse (15, 16, 18…); mobile scala `V2_TYPE` (largeTitle 29.5/700, title 25/600, sectionTitle 18/600, body 16/400, rowTitle 16/600, meta 14, footnote 13…).
  - **Colori**: mancano come token ink2 #6A6A6A, ink3 #929292, inkOff #B0B0B0, fill #F2F2F2, line #EBEBEB, lineStrong #DDDDDD, danger #C13515 (oggi esadecimali sparsi).
  - **Icone**: web @tabler/icons-react in 127 file; mobile `LineIcon` (set nostro, tratto 1,6) + Ionicons outline per i comandi. Icone 3D: mobile `assets/icons3d-ai/` (≈32 concetti @1x/2x/3x), web `public/images/3d|nav|settings` (set parziale, alcune diverse).
  - **Movimento**: mobile curva unica `cubic-bezier(0.2,0,0,1)`, press 160, fade 200, enter 280 con cascata 50 ms da scala 0,95.
  - **Componenti mancanti sul web**: Card a toni (hero/white/fill/outline), RowCard (miniatura 3D in quadratino), ListRow/ListSection (riga 72 con icona 24), EmptyState/Moment (3D 170 al centro), Skeleton a forme (SkRow ecc.).

## Fasi
1. **Fondamenta**: token v2 in `globals.css` + Tailwind (colori, raggi, ombre, tipografia, movimento); `LineIcon` portato 1:1; icone 3D del mobile copiate in `public/images/v2/`; componenti base allineati o nuovi (Card, RowCard, ListRow/ListSection, Skeleton a forme, EmptyState/Moment, Button taglie, Dialog/Drawer come FormSheet); doc del design system web. Ship staging.
2. **Shell + area personale / home**: header, menu, notifiche, area personale col linguaggio del Profilo mobile. Ship staging.
3. **Allievi + dettaglio allievo** (teoria, quiz, guide come l'app allievo) e tutto ciò che apre. Ship staging.
4. **Istruttori, veicoli, disponibilità, ore guida, comunicazioni, Road, assistenza**. Ship staging.
5. **Impostazioni** e sotto-sezioni (stile Profilo/«Tu» mobile). Ship staging.
6. **Accesso e pagine esterne**: sign-in/up, reset, invito, select-company, genitore. Ship staging.
7. **Agenda**: solo ritocchi di coerenza (icone, ombre, tipografia, pannelli), fix Robatto intatti. Ship staging.
8. **Rifinitura** (giro su tutte le pagine a 1440, coerenza, doc) e ship finale.
9. **Autovalutazione critica e correzioni** (chiesta il 22/12): con tutto su staging, giro dell'intera web app su staging.reglo.it a 1440 con Playwright autenticato, come titolare e come istruttore; confronto con l'app mobile v2 e con Airbnb; in fondo al piano la sezione «## Autovalutazione» con cosa non va o si può fare meglio (incoerenze, imprecisioni, cose meno intuitive di prima, fluidità); poi lo si sistema e si ripubblica su staging. Mai produzione.

## Stato
- **Fatto**: ricognizione, piano. **Fase 1 (fondamenta)** — commit `6077ce9d`, su STAGING il 22/12: token v2 in `globals.css` (`rounded-card` 20, `rounded-hero` 24, colori `ink-off`/`danger`/`danger-soft`/`tile`, ombre `--shadow-v2-card(-hover)`/`float`/`fab`/`thumb`, `--shadow-card-primary` = card del mobile, testi `text-t-*` = `V2_TYPE`, curva `ease-v2`, `.v2-enter`/`.v2-enter-fast`/`.v2-fade`, respiro `v2-pulse`); `LineIcon` copiato 1:1; 36 icone 3D del mobile in `public/images/v2/3d` (@2x/@3x); `components/ui/v2/` (Icon3D, Surface, RowCard, ListSection/ListRow, EmptyState, Moment, CloseGlyph, Pressable); skeleton che respira (niente luccichio) + forme `SkListRows`/`SkRowCards`/`SkCard`/`SkSectionTitle`; Button (40 `sm`, `pill`, secondaria bianca col filo alla misura CTA, destructive a filo rosso, spento #F2F2F2/#B0B0B0, 0,97); segmentato a capsula come il mobile; dialog/alert raggio 20 e testata 60; drawer raggio 20; X nuda = `CloseGlyph`; stati di pagina senza riquadri; ombre «0 6px 16px» delle tessere → card del mobile. Doc: design system §0.3, CLAUDE.md. tsc pulito, lint pulito, unit 2810/2810.
- **Fase 2 (shell + area personale)**: testata con token v2 (filo `line`, nome autoscuola con chevron e tendina «Le tue autoscuole» = menu v2 con `NameAvatar` 32 e spunta); bottone del menu come Airbnb (capsula bianca col filo: hamburger + volto); menu utente = `RegloMenu` del mobile (`components/ui/v2/menu.ts`: card 16, righe 48, voce 16/400, icone `LineIcon` sliders/people/clock/bell/chatDots/logout, Tabler per scuola/stella/chiave), niente evidenziatore che scivola, Novità come elenco (la più recente in nero), voci bloccate grigie; campanella `LineIcon bell` e popover = inbox del mobile (righe per giorno, volto 48, titolo 600→400 grigio quando letta, ora a destra, aeroplanino 96 da vuoto, skeleton al primo caricamento, `.v2-pop`); «Il tuo profilo» = tab «Tu» del mobile (card protagonista volto 104 + tondino lime con la fotocamera, nome 25/600, autoscuola 13 grigia; `ListSection` «Account» Nome/Email/Password; reimpostazione in un dialog); Abbonamento = protagonista «Il tuo piano» (raggio 24) con righe a linea e acquisti una tantum in `ListSection`; Contratto e fattura in `ListSection`/`ListRow` con download nudo; «riservato al titolare» = `EmptyState` (chiavi).
- **Fase 3 (allievi + dettaglio)**: la lista e la scheda erano già v2 (piani 003/005); allineate ai token del mobile: in `components/students-v2/*.module.css` tutte le card con l'ombra `--shadow-v2-card` (hover `-hover`), raggio `--r-card` 20 (tessere, card, chiavi, esame) e `--r-hero` 24 per le protagoniste («Da pagare», «aspetta il tuo via», preparazione quiz), via il filo rgba .04; tessere della Panoramica con le icone 3D del set mobile (ripasso, calendario, biglietto, telefono, cartellino; Luoghi tiene lo spillo rosso web); contatti a sinistra con `LineIcon` (mail, phone, pin); Guide: titoli dei mesi 18/600 neri come le sezioni del mobile; Quiz: foto dei capitoli raggio 20, «Ancora nessun quiz» = `EmptyState` (libri) senza riquadro grigio.
- **Fase 4 (pagine di lavoro)**: Utenti rifatta come Allievi (titolo 32, `ExpandingSearch` che cerca da sola, ordine/filtri secondari col filo, «…» e «Crea utente»; righe intere cliccabili con volto 40 e chevron, ruolo in testo, niente pillole né «Dettaglio»; pagine in fondo; vuoto `EmptyState`); Ore guida con titolo 32, «Esporta» secondaria, banda «Agenda occupata» protagonista raggio 24 e card istruttori 20 con l'ombra del mobile, vuoto `EmptyState`; Road: cornici della mappa e card dell'allievo raggio 20 senza filo; fascicolo: card con l'ombra del mobile; assistenza: card contatti con `LineIcon`. Istruttori, veicoli e disponibilità (dentro le Impostazioni) erano già v2.
- **Fase 5 (impostazioni)**: barra laterale con `LineIcon` 24 (le stesse del tab «Tu»), voce accesa su `tile`, «Fatto» coi token; tolto il badge (pillola). Le sezioni erano già nello stile delle impostazioni Airbnb.
- **Fase 6 (accesso)**: foto raggio 24, card recensione 20 con `--shadow-float`; invito scaduto (busta), link genitore non valido (busta) / maggiorenne (torta), accesso riservato (chiavi) con l'icona 3D sopra il titolo. Sign-in, sign-up e reset erano già v2.
- **Fase 7 (agenda)**: solo il menu «…» = `RegloMenu` (righe a filo, padding 18, ombra menu). Griglia, blocchi, pannelli e fix Robatto intatti.
- **Fase 8 (rifinitura)**: titolo della barra delle Impostazioni torna a 28 (a 32 toccava il bordo); voci del menu agenda con 10 px sopra e sotto per il sottotitolo; doc §0.3 aggiornata (pagine elenco, impostazioni, accesso, agenda). Tab con le icone 3D di `public/images/nav` confermate (category picker di Airbnb).
- **Fase 9 (autovalutazione)**: vedi «## Autovalutazione» in fondo.
- **In corso**: —
- **Prossimo passo**: nessuno nel piano: tutto su staging. Restano aperti i punti «Da decidere» dell'autovalutazione.
- **Decisioni**:
  - Raggi come il mobile: `--radius` resta 12 (controlli, CTA, campi, miniature); nuovi `--radius-card` 20 (card, righe-card, pannelli, dialog) e `--radius-hero` 24 (protagonista, card a filo nei fogli).
  - Ombre: i nomi `--shadow-card*` passano ai valori `V2_SHADOW.card`; aggiunti `--shadow-float`, `--shadow-fab`, `--shadow-thumb`.
  - Icone: il set a linea del mobile (`LineIcon`) portato identico in `components/ui/line-icon.tsx`; Tabler resta per i comandi senza equivalente, con tratto 1,6 come il mobile.
  - Icone 3D: si copiano i file del mobile (stesso set), niente icone nuove.
  - Skeleton: respiro in opacità come il mobile, il luccichio è tolto ovunque (`skeleton.tsx` e `skeleton-v2.tsx`).
  - Segmentato a capsula (mobile §1.4: «capsula» per segmentato e interruttore), voce accesa 600.
  - Dialog = FormSheet: raggio 20, testata 60; menu a tendina restano 12.
  - Menu a tendina = `RegloMenu` del mobile (raggio 16, righe 48), non più 12: la decisione «menu 12» della fase 1 è superata.
  - Tab centrali con le icone 3D di `public/images/nav` lasciate come sono (category picker di Airbnb, piaciute): il passaggio alle icone 3D del set mobile si valuta in rifinitura (fase 8), per non mischiare due set nella stessa barra.
  - Il titolo grande delle pagine di Impostazioni (32/600) resta alla fase 5.
  - Scheda allievo: l'identità a sinistra resta SENZA card (piano 005, Tiziano 20/12: la card stretta «metteva ansia»); niente `ProfileHeroCard` lì.
  - Titoli di sezione sul desktop restano 22/600 (misura di Airbnb web); i titoli di gruppo dentro una lista (mesi, giorni) 18/600 come il mobile.
  - I pannelli laterali delle tessere usano `SidePanel` del kit Agenda v3: si toccano solo nella fase 7, insieme all'agenda.
  - I `rounded-2xl/3xl` esistenti NON sono rimappati a livello di token (li usa anche il backoffice, fuori perimetro): si passa a `rounded-card`/`rounded-hero` pagina per pagina.
- **Verifica fasi 4–9**: commit `bf371158` (4), `8b7e7d7c` (5), `aa0d3bbb` (6), `a4fd97dd` (7), `c1052b92` (8), deploy Vercel success su staging il 22/12; catture in `/tmp/hiro-anteprime/web-specchio/fase-{4,5,6,7,9}/`.
- **Verifica fase 3**: commit `0287d154`, deploy Vercel success su staging il 22/12; catture `/tmp/hiro-anteprime/web-specchio/fase-3/scheda-{panoramica,guide}-1440.png` (prima: `fase-3/prima/`).
- **Verifica fase 2**: commit `e6db9f13` + `692209c2` (voci del menu a sinistra), deploy Vercel success su staging il 22/12; catture `/tmp/hiro-anteprime/web-specchio/fase-2/{profilo,menu,notifiche}-1440.png`.
- **Verifica fase 1**: deploy Vercel `6077ce9d` success, token `--shadow-v2-card` letto su staging.reglo.it; catture `/tmp/hiro-anteprime/web-specchio/fase-1/{allievi,allievi-filtri}-1440.png`.
- **Strumenti**: sessione staging `E2E_BASE_URL=https://staging.reglo.it E2E_COMPANY_ID=655e408a-72f4-4595-839b-9b92b1170d9e npx playwright test --project=setup` → `tests/e2e/.auth/owner.json` (ignorato da git). Catture: script `.mjs` temporaneo NELLA ROOT del worktree (import da `@playwright/test`, non `playwright`), `STATE=tests/e2e/.auth/owner.json`, viewport 1440 × 900, `addInitScript` che segna `reglo-news-seen:agenda-pausa-2026-07`, header `x-reglo-company-id` solo verso staging.reglo.it; cancellarlo dopo. Ship: `git fetch && git merge origin/staging`, `git merge-base --is-ancestor origin/staging HEAD && git push origin HEAD:staging`; esito deploy con `gh api repos/SublimedApple58/Reglo-app/commits/<sha>/status --jq .state`. Dipendenze già installate nel worktree (`pnpm install` fatto); `tsc` con `NODE_OPTIONS=--max-old-space-size=6144`.
- **File toccati fase 3**: `components/students-v2/{profile,tabs,students}.module.css`, `StudentProfile.tsx` (TILE_3D, LineIcon), `AffiliateProfile.tsx`, `ProfileQuiz.tsx`.
- **File toccati fase 2**: `components/Layout/{AutoscuoleShell,OwnerNotificationsBell}.tsx`, `components/pages/Autoscuole/AutoscuoleAreaPersonalePage.tsx`, `components/pages/Autoscuole/locked/LockedMenuItem.tsx`, `components/ui/v2/menu.ts`, `assets/styles/globals.css` (`--shadow-menu`, `.v2-pop`), `docs/design-system.md` §0.3.
- **File toccati fase 1**: `assets/styles/globals.css`, `components/ui/{button,dialog,alert-dialog,drawer,sheet,segmented-control,skeleton,skeleton-v2,page-states,line-icon}.tsx`, `components/ui/v2/*`, `public/images/v2/3d/*`, 8 file con l'ombra delle tessere in `components/pages/Autoscuole`, `docs/design-system.md`, `CLAUDE.md`, questo piano.


## Autovalutazione (22/12, fase 9)

Giro su staging.reglo.it a 1440 con Playwright autenticato. Titolare: Agenda, Allievi, Road, Segretaria, Utenti (+ pannello), Ore guida, Assistenza, tutte le sezioni delle Impostazioni, menu, notifiche, accesso. Istruttore semplice (`istruttore@reglo.it`): la web app lo porta, come previsto, ad «Accesso riservato» (è la sola schermata che vede).

**Trovato e sistemato**
1. «Accesso riservato» usava il telefono a disco rosso, che nella web app è l'icona della Segretaria: ora chiavi. «Sei entrato come …» era centrato sotto un testo allineato a sinistra: ora a sinistra.
2. Pannello di un utente: pillole «Istruttore»/«Attivo», X dentro un tondo grigio, titoletti 12 grigi. Ora ruolo in testo sotto il nome (25/600), «Invito da accettare» in nero solo se serve, X nuda (`CloseGlyph`), titoli di sezione 18/600 come il mobile.
3. Assistenza: le card dei contatti con l'ombra galleggiavano dentro la chat accanto a bolle col filo. Ora bolle Reglo piene `tile` raggio 20, le mie nere raggio 20, card dei contatti e percorso col filo `line` raggio 20, icone in tondi `fill`: un solo linguaggio dentro la conversazione.
4. Impostazioni: il titolo della barra a 32 toccava il bordo, riportato a 28 (fase 8).
5. Menu «…» dell'agenda: con righe a filo le voci col sottotitolo restavano strette, aggiunto respiro (fase 8).

**Visto e lasciato com'è (motivato)**
- Utenti: la ricerca cambia l'URL e rifà la lista sul server (350 ms dopo l'ultimo tasto); la lista resta a schermo attenuata, niente scatti. Una ricerca nel client servirebbe solo con tutti gli utenti già caricati (oggi sono a pagine).
- Road: in headless la mappa non parte (niente WebGL), noto da prima; la cornice è quella nuova.
- Titolo della barra Impostazioni (28) più piccolo del titolo della sezione (32): la sezione è la protagonista, come su Airbnb.

**Da decidere (Tiziano)**
- Tab centrali: icone 3D della web app (`public/images/nav`) o quelle del set mobile. Oggi restano le web, piaciute.
- «Segretaria AI» nella pagina e «Segretaria» nel tab: si può uniformare il nome.
