# Reglo Web — Design System Reference

> Fonte di verita per ogni lavoro UI nella web app.
> Leggi questo documento **prima** di scrivere qualsiasi codice UI.

---

## 0. Regole comuni a tutte le piattaforme Reglo

> **Blocco condiviso.** Queste regole sono identiche nei design system di
> tutte le repo Reglo: `docs/design-system.md` della web app `reglo/` e
> dell'app `reglo-mobile/`, `docs/regole-ui.md` del CRM `reglo-crm/` e del
> sito `reglo-landing/`. Se ne cambi una, aggiornala in tutti e quattro i file
> nello stesso giro.
> Dove una regola più vecchia di questo documento dice altro, vince questo
> blocco.

1. **Premium, mai «AI slop».** La qualità premium viene prima dell'aderenza
   rigida al design system: se un componente esistente produce un risultato
   mediocre, si migliora il componente, non si accetta il risultato.
2. **Bianco e nero.** Sfondo bianco puro (al massimo un bianco appena caldo),
   mai grigi o crema come fondo pagina. Testi e CTA neri. Il colore arriva solo
   da icone 3D colorate e foto.
3. **Niente blu né navy.** I blu scuri diventano nero, gli azzurri grigi
   neutri. Restano solo le tinte già approvate dove portano un dato (es.
   verde/rosa/giallo delle categorie in agenda, stati verde/rosso/ambra).
4. **Niente pillole, tag, badge, eyebrow decorativi**, niente pallini colorati
   con scritte maiuscole, niente chip messi a caso. L'informazione secondaria
   va in righe discrete o nella gerarchia tipografica.
5. **Niente scritte superflue**: niente sottotitoli, didascalie o righe di
   servizio sopra o sotto gli elementi se non sono indispensabili.
6. **Gerarchia a 3 livelli.** Livello 1: UNA sola cosa protagonista per
   schermata, in una card grande, scelta con una scala di priorità. Livello 2:
   al massimo 1–2 card piccole. Livello 3: solo righe, sezioni e tipografia.
   Mai muri di card.
7. **La «vita» si dosa per importanza.** Nessuna pagina asettica, ma più cura,
   3D e vivacità alle schermate chiave, meno alle secondarie. Micro-copy
   caldo, stati vuoti illustrati, piccoli momenti di gioia; mai pacchiano.
8. **Animazioni: niente compare o sparisce di botto.** Ogni cambio di stato,
   card, foglio, banner e lista è animato. Veloci e fluide: **200–300 ms**,
   easing morbido, spring molto smorzate, **nessun overshoot o rimbalzo
   visibile**. Mai animazioni lente.
9. **«Riduci movimento» non spegne niente.** `prefers-reduced-motion` non deve
   spegnere né ridurre animazioni e transizioni. Niente `useReducedMotion` per
   decidere se animare, niente `MotionConfig reducedMotion="user"`, niente
   media query `prefers-reduced-motion` che azzerano o accorciano le
   animazioni.
10. **Caricamenti**: skeleton sobri nello stile del prodotto ovunque ci siano
    dati o immagini. Contenuti e foto entrano con una dissolvenza veloce.
    Immagini in cache, con placeholder.
11. **Raggio coerente di bottoni e CTA** in tutto il prodotto: nel dubbio, la
    CTA più tonda che abbiamo (capsula).
12. **Liste e selezioni pensate per numeri reali** (decine di allievi, tante
    auto, migliaia di autoscuole): ricerca, suggeriti, sezioni. Mai chip o
    segmenti che non scalano.
13. **Mockup di dispositivi** nei materiali: realistici al 100% oppure niente
    cornice. Mai mockup approssimativi.
14. **Una correzione di UI è un principio**: si applica a tutto il prodotto
    (pagine, flussi, dialog, drawer simili), non solo all'esempio segnalato.
15. **L'anteprima di design approvata è la fonte di verità**: l'implementazione
    è identica 1:1 (impaginazione, forme, ombre, spazi, proporzioni,
    animazioni), tranne gli elementi finti del mockup (dati, status bar, testi
    segnaposto).

### 0.1 Regole della web app (valgono anche per CRM e sito)

- **Responsive e curata anche da telefono**: ogni pagina si controlla a
  **390 px** oltre che da desktop, in particolare il backoffice. Breakpoint,
  pattern e checklist in §8b.
- Le basi «clay leggero» del mobile sono già portate sui componenti condivisi
  (§4b): una pagina nuova si compone con quelli, non con stili fatti a mano.
- **Niente scroll della pagina nelle schermate a tutto schermo** (sala quiz,
  console del quiz in classe), a 1440 e a 390 (Tiziano, REG-982, 17/12/2026).
  Scorre solo il contenuto lungo dentro il suo riquadro (lista «In classe»,
  spiegazione), marcato `data-scroll-ok`; l'e2e controlla che nient'altro
  scorra.

### 0.3 Specchio dell'app mobile v2 (piano `plans/ui/006-web-specchio-mobile.md`, 22/12/2026)

> **Vince su §0.2 dove le due differiscono.** La web app è lo specchio
> dell'app mobile v2 (modello: app allievo). I valori vengono da
> `reglo-mobile/src/theme/v2.ts` e `src/components/v2/*`: se cambi un token
> qui, cambialo anche lì (e viceversa).

**Token** (`assets/styles/globals.css`, `@theme`):
| Cosa | Web | Mobile |
|---|---|---|
| Colori | `text-ink` #222, `text-ink-2` #6A6A6A, `text-ink-3` #929292, `text-ink-off` #B0B0B0, `bg-fill` #F2F2F2, `bg-fill-pressed` #E8E8E8, `bg-tile` #F7F7F7, `bg-line` #EBEBEB, `line-strong` #DDDDDD, `text-danger` #C13515, `bg-danger-soft` #FFF1EE, brand `bg-brand`/`text-brand-on`/`brand-soft`/`brand-edge` | `V2.*` |
| Raggi | `rounded-[var(--radius)]` 12 (CTA, bottoni, campi, miniature) · `rounded-card` 20 (card, righe-card, foto, dialog, drawer) · `rounded-hero` 24 (protagonista, card a filo) · `rounded-full` (avatar, segmentato, bottone `pill`) | `V2_RADIUS_SMALL`, `V2_RADIUS`, `V2_RADIUS_HERO` |
| Ombre | `shadow-[var(--shadow-v2-card)]` (+ `-hover`), `--shadow-float`, `--shadow-fab`, `--shadow-thumb`. Le righe non hanno ombra. `--shadow-card-primary` = card | `V2_SHADOW` |
| Testi | `text-t-large` 29.5/700 · `text-t-title` 25/600 · `text-t-step` 26/600 · `text-t-section` 18/600 · `text-t-stat` 20/600 · `text-t-subhead` 16/600 · `text-t-row` 16/600 · `text-t-body` 16/400 · `text-t-callout` 16/400 (22) · `text-t-strong` 14/600 · `text-t-meta` 14/400 · `text-t-caption` 13/600 · `text-t-foot` 13/400 · `text-t-btn` 16/600 · `text-t-btn-sm` 14/600 (portano interlinea, spaziatura e peso; colore a parte) | `V2_TYPE` |
| Movimento | curva `ease-v2` = `cubic-bezier(0.2,0,0,1)`; press 160, segmento 220, dissolvenza 200 (`.v2-fade`), entrata dei dati sul web = sola opacità 240 ms (`Reveal`, `.v2-enter`, `FadeIn`), senza scala, cascata né spostamenti (24/12/2026) | `V2_MOTION`, `V2_CASCADE` |

**Componenti** (`components/ui/v2/`, indice `index.ts`):
- `Icon3D` — gli stessi PNG del mobile (`public/images/v2/3d`, @2x/@3x): un concetto = una icona. Piccola nella riga-card, grande (170) nei momenti.
- `LineIcon` (`components/ui/line-icon.tsx`) — il set a linea del mobile copiato 1:1 (tratto 1,6). Per i comandi senza equivalente Tabler con `stroke={1.6}`.
- `Surface` — card a toni `hero` (24, p 24, ombra), `white` (20, p 8, ombra), `fill` (#F2F2F2 piatta), `outline` (filo #DDD, dentro dialog/drawer).
- `RowCard` / `RowCardStack` — riga-card: miniatura 64 (3D 40 nel quadratino #F7F7F7), titolo 14/600, una riga 13 grigia, chevron se si apre, `suggestion`, `selected`, `off`.
- `ListSection` / `ListRow` — righe del Profilo: alte 72, filo #EBEBEB, icona a linea 24, voce 16/400, valore a destra, chevron grigio; `detail` = righe del dettaglio senza fili.
- `EmptyState` (3D 72, titolo 18/600, riga 16 grigia) e `Moment` (3D 170, titolo 25/600, CTA 48 + secondario).
- `CloseGlyph` — la X nuda del mobile (12 × 12, tratto 1,5) in dialog e sheet.
- Skeleton (`skeleton-v2.tsx`): ossi #F2F2F2 che **respirano** (opacità 1 → 0,55, come `SkeletonPulse`), niente luccichio; forme `SkSectionTitle`, `SkList`, `SkTable`, `SkCard`, `SkText`.
- `Button`: CTA 48 (16/600), `size="sm"` 40 (14/600), `size="pill"` 40 a capsula; secondaria **grigio pieno #F2F2F2 senza bordo a ogni misura** (Tiziano, 23/12/2026: la variante `outline` non esiste più), alta come la CTA accanto; solo icona = tondo grigio (`size="icon"` 36, `iconLg` 48) o nudo (`IconBtn`). È l'unico bottone: `Btn` del kit, `Button` di Aula e sala quiz, `RowLink`, `AddButton`, `SecondaryButton` lo riusano; per i link `buttonVariants({ variant: "secondary" })`. Restano col filo solo scelte (`Tiles`, chip), campi e capsule-filtro; `destructive` bianca con filo e testo #C13515; spento #F2F2F2 con testo #B0B0B0; al tocco 0,97.
- `SegmentedControl`: capsula alta 40, binario #F2F2F2, cursore bianco con `--shadow-thumb`, voce accesa 600, scorrimento 220 ms.
- Dialog e alert: raggio 20, testata 60 con titolo 16/600 centrato e filo, piede con filo e CTA (= `FormSheet`).
- Menu a tendina (`components/ui/v2/menu.ts` = `RegloMenu` del mobile): `MENU_CARD` (raggio 16, ombra `--shadow-menu` 0/8/28 α.16, 8 sopra e sotto), `MENU_ITEM` (righe 48, 18 ai lati, icona a linea 22 + 12, voce 16/400, passaggio #F7F7F7 a tutta larghezza), `MENU_SEPARATOR` (filo #EBEBEB, 6 sopra e sotto), `MENU_TITLE` (13 grigio), `MENU_TRANSITION` (210 ms, curva v2). Su `DropdownMenu` di animate-ui passare `animateOnHover={false}` (niente evidenziatore che scivola). **Menu del profilo (Tiziano, 24/12/2026, modello Airbnb)**: quattro gruppi divisi da un filo (`MENU_LINE`, solo qui): strumenti (Reglo Aula, Ore guida, Invia comunicato), autoscuola (Impostazioni, Utenti), Reglo (Novità, Centro assistenza, Feedback), Esci. Tutte le voci uguali; niente promozioni.
- **Toast** (fix/toast-v2, 01/01/2027; `components/ui/toast.tsx`, `toaster.tsx`, `hooks/use-toast.ts`): una riga (al più due), nero morbido #222, testo bianco 15, raggio `--radius`, ombra corta 0/4/16 α.14, alto 48, X nuda a destra. Solo il messaggio utile: mai titoli generici («Operazione completata», «Errore»). Entra in 240 ms e esce in 200 (`.reglo-toast` in `globals.css`), anche con «Riduci movimento»; conferme 3 s, errori 5 s; una nuova conferma sostituisce quella aperta (sfuma solo il testo). Posizione: in basso al centro dell'area libera (a sinistra del pannello laterale aperto), sopra il piede di pannelli e dialog che arrivano in fondo e sopra la tab bar del telefono; mai sopra una CTA. Toccarlo non chiude niente: ogni «clic fuori» passa da `lib/ui/toast-guard.ts` (`guardToastOutside` nei componenti base, `isToastTarget` nei pannelli fatti a mano); un piede nuovo di pannello porta `data-panel-footer`.
- Popover v2: classe `.v2-pop` sul `Popover.Content` di Radix (entra da 0,96 in 200 ms dall'angolo del bottone, esce in 150). Raggio 20, ombra `--shadow-float`.

**Testata (fase 2).** Logo + nome dell'autoscuola (tendina «Le tue autoscuole» con `NameAvatar` 32 e la spunta), tab al centro, campanella (tondo #F2F2F2 40 con `LineIcon bell`) e il bottone del menu: tondo 40 con le iniziali dell'autoscuola sulla tinta viva (`NameAvatar`), come prima del 22/12 (Tiziano, 24/12/2026: la capsula hamburger + volto non gli piaceva). Notifiche = inbox del mobile: righe per giorno («Oggi», «Ieri», «Lunedì 26 ottobre»), volto 48, titolo 16/600 da leggere e 400 grigio letto, riga 14/18, ora a destra; vuoto con l'aeroplanino 96. Area personale (Impostazioni → «Il tuo profilo») = tab «Tu» del mobile: card protagonista col volto 104 e il tondino lime della fotocamera, poi `ListSection` «Account»; password in un dialog.

**Sezioni principali e secondarie (Tiziano, 23/12/2026).** La testata c'è solo in Agenda, Allievi, Road e Segretaria (sotto-pagine comprese) e nelle tab del consorzio. Tutte le altre pagine (Impostazioni, Utenti, Ore guida, Centro assistenza) hanno al suo posto `components/Layout/SecondaryHeader.tsx`, 1:1 con le Impostazioni di Airbnb: barra bianca a tutta larghezza da 96 più il filo #EBEBEB (`--secondary-bar` 97, 64 sul telefono), simbolo Reglo 32 a sinistra (non è un link) e «Fatto» 94×40 a destra, a 80 dai bordi (`--page-gutter`). «Fatto» riporta all'ultima schermata principale con indirizzo e scorrimento, o all'Agenda. Via anche la barra in basso sul telefono. Regole e transizione stanno in `lib/ui/section-nav.ts` + `AutoscuoleShell`: una pagina nuova si aggiunge a `SECONDARY_PAGES`, mai un «Fatto» fatto a mano. Passaggio: testata 200 ms al tocco, contenuto fuori in 110 e dentro in 200, solo opacità; dal codice si apre con `goToSection`.

**Navigazione senza fili (Tiziano, 23/12/2026).** Negli elenchi di voci (colonna delle Impostazioni, menu a tendina) niente divider: titoli di gruppo, spazio e fondo grigio sulla voce attiva (`ListSection nav`, `MENU_SEPARATOR` = 12 px vuoti). I fili #EBEBEB restano negli elenchi di dati e di impostazioni.

**Pagine elenco (fase 4).** Testata come Allievi: titolo 32/600 a sinistra, poi `ExpandingSearch` (la ricerca parte da sola 350 ms dopo l'ultimo tasto), bottoni secondari grigi (ordine, filtri con `LineIcon sliders`), «…» tondo grigio 48 (`iconLg`) e la CTA nera; il conteggio sta in una riga 14 grigia sotto il titolo. Righe intere cliccabili alte 76 con volto 40, nome 16/400, chevron a destra e tinta `tile` al passaggio (niente bottoni «Dettaglio», niente pillole di ruolo o stato: il ruolo è testo, «Invito da accettare» è l'unica riga in nero); pagine in fondo, «1 di 3» tra due frecce nude. Vuoto = `EmptyState`. Esempio: `components/pages/AdminUsers/AdminUsersPage.tsx`.

**Impostazioni, misure di Airbnb (Tiziano, 25/12/2026).** Prese col righello da «Impostazioni account», viewport 1710; costanti in `settings-v2/PaneSkeleton.tsx`, usate da pagina e skeleton. Colonna 27,8vw (max 476), 67 ai lati; titolo `text-t-step tracking-normal` (26/600), 24, voci alte 56 senza spazi, raggio 16, icona 24 a 16 dal bordo e a 16 dal testo, attiva #F2F2F2 e 600. Contenuto 695 centrato per TUTTI i riquadri, titolo 26 alla stessa altezza di quello della colonna; sezioni interne 22/26. Riga (`SettingRow`) = 24 · etichetta 16/20 a 600 · 4 · valore 14/18 grigio · 24 · filo: passo 91. Il comando della riga è un **link sottolineato 14/600** (`RowLink`, area di tocco 44), all'altezza dell'etichetta; i bottoni grigi restano solo a livello di sezione («Aggiungi luogo»). Prevale su quanto segue.

**Toolbar delle liste (Tiziano, 25/12/2026).** Lente, filtri e tre puntini sono icone nude 44 (`ExpandingSearch`, `FilterMenuButton`, `IconBtn`), mai un tondo grigio; l'ordinamento è la prima voce del menu «Filtri» («Ordina per»), mai un bottone a parte. Allievi e Utenti usano gli stessi componenti.

**Impostazioni (fase 5).** Sotto il titolo di una riga solo il valore, lo stato o una conseguenza non ovvia: mai una spiegazione di ciò che il titolo dice già (Tiziano, 23/12/2026); senza seconda riga `SettingRow` centra il comando. Barra laterale con le icone `LineIcon` 24 (stesse del tab «Tu» del mobile: person, info, pin, calendar, sliders, clipboard, flag, chart, bell, people, car, palette, phone, card, document; consorzio wallet), voce accesa su `tile` a 600, titolo 32/600. Le righe dentro le sezioni restano a filo #EBEBEB (impostazioni dell'account di Airbnb).

**Accesso e pagine esterne (fase 6).** Foto raggio 24, card della recensione 20 con `--shadow-float`; stati finali (invito scaduto, link genitore non valido, maggiorenne, accesso riservato) con un'icona 3D del set mobile sopra il titolo (busta, torta, telefono).

**Agenda (fase 7, allineamento del 24/12/2026).** Menu «…» come `RegloMenu`. Titolo del periodo 22/600, allineato al testo dei giorni della griglia (62 px dopo il margine; al margine sotto i 1100 px), e CTA 48 in una barra bassa (76 px): lo spazio va alle ore, a parità di finestra se ne vedono almeno quante prima del contenitore (24/12), segmentato standard da 40, giorni della Vista = pill nere, fogli raggio 20. **Blocchi**: tinta piena di «Aspetto agenda» (`--t`), ombra e riga dell'orario calcolate dalla stessa tinta, nome 15/600 (13 in Settimana), mai bordi. Aperto nel pannello = `.sel`, scala 1.04 e ombra più marcata, mai contorni. Cambio automatico: filo interno 1,5 px nel colore scelto in Aspetto (`.auto`), unico bordo ammesso; mai la scritta «autom.» sul blocco. La patente accanto all'orario si spegne da Aspetto («Patente nei blocchi»). Tratteggio in tinta solo per proposta e fuori orario. **Ore non disponibili** (e festivi) = come nell'app: grigio piatto `--off` #f7f7f7, spigoli vivi, righe delle ore sopra. **Cornice aperta** (proposta A, Tiziano 24/12, sostituisce la card): la griglia sta sul bianco della pagina, senza card, filo o ombra; in fondo sfuma, sotto la testata è netta. Ogni giorno è il titolo del suo gruppo (nome per esteso 18/600, «oggi» in capsula lime) sopra un filo #dddddd coi margini dei blocchi; sotto, con aria, i volti degli istruttori. Colonna ore 52 con 12 px prima della griglia. Solo la riga dell'ora, che si ferma ai margini di ogni colonna (`--inset`): nessun incrocio, niente che sporge. In Settimana fra un giorno e l'altro (mai fra istruttori) c'è un respiro bianco di 20 px (`DAY_GAP`) con un filo verticale #dddddd in mezzo, dalla testata al fondo: è l'unica linea verticale. Le colonne sono sempre intere: `fitColumns` allarga la colonna minima finché ne sta un numero tondo e lo scorrimento si aggancia alla colonna; durante un gesto l'aggancio è spento (`.free`) e alla fine `settle` posa la vista. **Testo nei blocchi stretti** (Settimana): orario 11,5 px senza spazi; mezz'ora = nome e orario su due righe; sigle patente lunghe a 10,5 px (`.evTag`). **Testate**: Giorno volto 36 + nome 16/400 come la lista Allievi; Settimana volto 28 con il nome sotto; «oggi» lime con `--brand-on`. Linea dell'ora come nell'app: filo 1,5 px `--now-line` (`--brand-on`), pallino lime 12 px con anello bianco di 2, dentro la colonna di oggi e sopra i blocchi. **Foglio di dettaglio**: titolo, quando, azioni secondarie, presenza e righe voce/valore a sinistra (Tiziano, 24/12: bocciate la card protagonista e i valori a destra). `PresenceSeg`: si tocca o si trascina, resta dov'è mentre salva e torna indietro se il salvataggio fallisce.

**Liste e tabelle sulla pagina bianca** (Tiziano, 24/12/2026, sostituisce «oggetti chiusi»). Mai un riquadro, un bordo o un'ombra attorno a un'intera lista o tabella: le righe stanno sulla pagina, come nelle liste di Airbnb e del mobile v2, separate da un filo #ebebeb; l'ultima non ce l'ha (`.v2-table`, skeleton `SkTable`). Il passaggio del mouse è la lastra `.v2-row`. **Una sola colonna, ovunque**: mai una lista su due colonne affiancate, nemmeno nei dialog, in Aula o in Sala quiz (le due card-scorciatoia della home e i campi dei moduli non sono liste). **Larghezza contenuta e centrata**: una pagina fatta di una lista si ferma a `--list-max` (1120 px, classe `.page-list` accanto a `.page-frame` o `.page-in-shell`), testata compresa; il titolo di una sezione sta sempre sopra le sue righe e senza righe la sezione non c'è. L'Agenda ha la sua cornice; il calendario del mese resta una griglia chiusa. Il backoffice interno è fuori da questa regola.

**Due soli modi di mostrare i dati** (Tiziano, 24/12/2026), in `components/ui/v2/data.tsx`; mai righe o tabelle fatte a mano.
- **Lista** (`DataList` + `DataRow`): volto 48, nome 16/400, UNA riga grigia 14, a destra UNA cosa sola: valore, azione o freccia. Quando di ognuno conta un solo dato o c'è un'azione da fare: In attesa, Teoria, Patentati, Pronti per l'esame, Guide da pagare, Da fare oggi, Ex allievi, Istruttori, Veicoli, Da richiamare.
- **Tabella** (`DataTable`): colonne ordinabili, volto 40, numeri a destra. Quando ci sono due o più dati da confrontare fra le righe: Pratica, Cancellazioni tardive, Utenti, Ore guida, Quiz Patente. Una colonna tutta vuota non c'è. Sul telefono diventa una lista.
- **Skeleton: uno per modo** (Tiziano, 24/12/2026), in `components/ui/skeleton-v2.tsx`: `SkList` per le liste, `SkTable` per le tabelle (intestazioni di colonna vere). Stessa altezza di riga, stessi fili e stessi token della vista vera; con la stessa `shape` passata a `DataList`/`DataTable` ricordano righe e colonne dell'ultima visita. Mai ossi di lista fatti a mano. I dati entrano insieme con `Reveal`.
- **«Da fare» di Allievi** (Teoria e Pratica) dice prima quante guide ha da pagare, poi l'altra urgenza (blocco, non usa l'app, pronto per l'esame).
- **«Mostra tutte» sul posto = `MoreRows`** (`components/ui/v2/data.tsx`; Tiziano, 24/12/2026): prime 5 righe, poi bottone secondario grigio «Mostra tutte (n)»; le altre si aprono in altezza e opacità (240/180 ms) e il bottone diventa «Nascondi». Mai link testuali né righe che compaiono di colpo; per un blocco intero (es. archiviati) `Expand`. Se invece l'elenco completo è un'altra vista, resta un bottone secondario che ci porta.
- **Spazi = token** in `globals.css`, misurati sul contenuto che si vede e applicati da `DataBody` e `DataSection`, mai margini a mano: `--sp-controls` (comandi → primo contenuto) 32, telefono 24; `--sp-title` (titolo → righe) 20; `--sp-section` (fra sezioni) 48, telefono 40; `--row-list` 76; `--row-table` 64.

**Web come il mobile (piano ui/007, 22/12/2026).** La web app usa gli stessi pezzi dell'app v2, in grande:
- **Schede di sezione** = capsule `FilterPills` del mobile (`UnderlineTabs` senza `fill`): alte 40, raggio 20, spente `#F0F0F0`, accesa `#222222` col testo bianco 600, colore in 200 ms. La linea sotto resta per le schede a larghezza uguale (`fill`, drawer) e per la **navigazione fra sezioni di una pagina** (`line`, scheda allievo): sotto la navigazione mai una seconda riga di capsule, i filtri stanno a destra del titolo della lista.
- **Segmentato** (presenza, esito, tipo): `SegmentedControl` com'è, binario `#F2F2F2` alto 40 e cursore bianco con ombra, trascinabile. Niente tinte verdi o rosa sul cursore, niente altezze su misura (23/12/2026).
- **CTA primaria (Tiziano, 23/12/2026)** = `brand` del mobile («Cerca orari») nelle sezioni principali: lime pieno `--brand`, testo e icona verde scuro `--brand-on` (#3D5A0B, calcolato come `onBrand` del mobile), 600, hover `--brand-hover`. La danno `Button` (default), `Btn variant="primary"` del kit, `LeadCard`, `LINK_PRIMARY`. **Lime SOLO per la CTA principale della pagina** nelle sezioni principali (Agenda, Allievi, Road, Segretaria), es. «Nuovo allievo»; in ogni foglio, pannello, dialog e popover la CTA è NERA #222 (Tiziano, 25/12/2026: lo fa il token su `[data-side-panel]`, `[role=dialog]`, `[role=alertdialog]`), e così nelle sezioni secondarie (tranne «Crea utente» in Utenti, lime con `data-page-cta`) a tutto schermo (Impostazioni con tutte le sottosezioni, Utenti, Ore guida, Centro assistenza) la CTA primaria è NERA #222 con testo bianco, sempre una sola per vista. Lo fa il token `--cta` (`data-section` messo da `AutoscuoleShell`): nei componenti si scrive `bg-cta text-cta-on hover:bg-cta-hover`, mai `bg-brand`, per una CTA. Mai a mano, una sola per schermata (pannelli compresi). Col pannello laterale aperto sulla sua primaria, quella della pagina dietro diventa grigia da sola (`data-cta` + `data-side-panel`, regola in `globals.css`). Le pill attive restano nere piene. Prevale sulle regole più vecchie che dicono «CTA nera».
- **Elenchi** = `DataList` o `DataTable` (vedi «Due soli modi»). Sotto il titolo grande una riga grigia «N … nell'autoscuola».
- **Scheda allievo** (review 23/12/2026): identità a sinistra senza card né bottoni, numeri in riga come la tab Quiz (`.qzTop`), non in una card.
- **Identità** (colonna «Tu», allievo delle affiliate) = `ProfileHeroCard`: card bianca raggio 24 con l'ombra delle card, volto 96 e nome 25/600 a sinistra, numeri 21/600 con etichetta 12/500 a destra separati da filetti `#DDDDDD`.
- **CTA della card protagonista (Tiziano, 23/12/2026)**: solo un'azione vera (Dai il via, Prenota l'esame), mai un redirect, un filtro o un «Vedi…». Senza un'azione che il server permette, la card resta senza CTA; la navigazione sta nelle righe sotto. Vale per `LeadCard`, la scheda allievo e ogni altra protagonista.
- **Numeri** (Road, Ore guida) = `StatBox`: card `#F7F7F7` raggio 20, colonne con filetto, numero 20/600 ed etichetta 13 grigia. Il totale protagonista è 56/600 con l'unità a 24.
- **Tessere** (scheda allievo) = riquadro `#F7F7F7` raggio 20 con l'icona 3D al centro e didascalia sotto (16/600 + 15 grigia).
- **Accesso** = icona 3D del benvenuto sopra il titolo (chiavi, penna, busta).
Le tavole affiancate mobile | web stanno in `/tmp/hiro-anteprime/web-come-mobile/`.

### 0.2 UI v2 «come Airbnb» (piano `plans/ui/001-web-ui-v2-airbnb.md`, dicembre 2026)

> **Vince su tutto ciò che segue in questo documento** (§2 colori, §3 pesi, §4
> raggi, §4b clay, §4b-bis capsule, §5 ombre): quelle sezioni descrivono lo
> stato di prima e restano per storia. Priorità di ogni lavoro di frontend:
> **fluidità**, poi **esperienza utente**, poi **aspetto Airbnb** (1:1 con la
> schermata Airbnb equivalente; se non c'è, col suo design system).
> Il backoffice interno (`backoffice/**`, `backoffice-sign-in`) è fuori dal
> perimetro v2 e resta com'è.

**Colori.** Testo e CTA `#222222` (`--primary`, `--navy-900`), secondari
`#6a6a6a`, fili `#ebebeb` (righe) e `#dddddd`/`#b0b0b0` (controlli). Il **lime
`--brand` (#C8F169) è solo il brand**: «oggi» nel calendario, badge delle
notifiche, linea dell'ora, voce attiva puntuale. Testo o icone sopra il lime
in `--brand-on` (verde scuro calcolato), mai nero. Tinte derivate solo con
`oklch(from var(--brand) …)`. Niente rosa, giallo, navy o blu
nell'interfaccia; i colori che sono **dati** (palette istruttori, tipi di
guida, stati) restano. Errori `#c13515`.

**Raggio unico.** `--radius` = **12px** per tutto: bottoni, CTA, campi, card,
dialog, menu, caselle di scelta. Tondi solo avatar, giorni del calendario e
il fondo al passaggio dei bottoni-icona. Niente capsule (la regola comune 11
qui vale come «un raggio solo»; da allineare nel blocco condiviso).

**Tipografia.** Testo regolare (400); **semibold (600) solo nei titoli** e
nelle CTA; mai 700/800. Titoli di pagina 32 semibold, di sezione 18
semibold, righe 16 regolare con descrizione 14 `#6a6a6a`.

**Controlli.**
| Elemento | Forma |
|---|---|
| Campo (`Input`, `Textarea`, `SelectTrigger`, data, ora, `PROTO_INPUT`, `SETTINGS_SELECT_TRIGGER`) | alto **48**, testo 16 regolare, filo 1px `#B0B0B0`, fuoco **2px `#222`** |
| `Button` primario | pieno `#222`, testo bianco 600, alto 48 nei form |
| `Button` secondario | grigio pieno `#F2F2F2`, testo `#222` |
| Casella di scelta (patenti, giorni) | bianca col raggio unico; spenta filo 1px `#dddddd` testo `#929292`; accesa filo **1,5px `#222`** testo `#222` |
| Segmentato (`SegmentedControl` unico, trascinabile) | binario `#F2F2F2`, indicatore bianco, niente bordo nero |
| Interruttore | piatto, acceso `#222` |
| X di dialog, sheet, drawer, popover | **nuda**, bersaglio 44, tondo `#F7F7F7` solo al passaggio |
| Ombre | piatte: filo 1px per le superfici, `0 8px 28px rgba(0,0,0,.18–.28)` solo per ciò che galleggia (menu, dialog, cartelli) |

Componenti vicini hanno la stessa altezza. Sempre componenti nostri, mai
quelli nativi del browser: form con `noValidate` e controllo nostro (niente
fumetti «Please fill out this field»), niente picker nativi né icona
orologio.

**Impaginazione.**
- **Righe piatte a filo** `#ebebeb` (stile Account Airbnb), niente riquadri
  bordati intorno a un solo gruppo di controlli, mai box nel box. Restano
  bordate solo le anteprime (es. «Come la vede l'istruttore») e le mappe.
- Righe intere cliccabili (hover `#F7F7F7`, Invio/Spazio, al più un chevron),
  mai un bottone «Dettaglio» per riga.
- **Niente pillole, tag, maiuscole, contatori sotto i titoli, righe di
  servizio**, icone 3D dentro le righe. Le informazioni secondarie sono testo.
- Errori **in riga** sotto il campo o sopra la CTA (icona + testo `#c13515`),
  mai riquadri rossi o verdi.
- Nelle Impostazioni una sola larghezza di contenuto (`SETTINGS_COLUMN`, 695
  dell'overlay) per tutte le sottopagine.
- **Flussi a passi centrati** (genitore, invito, onboarding): da `md` la CTA
  segue subito il contenuto; la barra fissa in fondo solo su telefono.
- Dati già in mano = niente skeleton; lo skeleton ha la forma vera e sfuma
  nei dati. Web v2: sistema unico `components/ui/skeleton-v2.tsx` (`SkBar`,
  `SkCircle`, `SkBlock`, `SkeletonSwap` = dissolvenza di 240 ms, contenuto
  montato sotto, niente spostamenti). Lo skeleton usa le classi della
  schermata vera; ciò che dipende dai dati (numero di colonne, larghezze)
  si ricorda dall'ultima visita. Esempio: `components/agenda-v3/AgendaSkeleton.tsx`.
  **Regola fissa (23/12/2026)**: skeleton TOTALE per ogni pagina e ogni tab
  (testata e filtri compresi), un solo stato di caricamento, una sola
  dissolvenza di opacità di 240 ms con `Reveal`, mai spostamenti dal basso né
  cascate. Gli ossi si fanno con `SkGhost` (testo trasparente dentro la classe
  vera): zero layout shift. Esempi: `StudentsSkeleton`, `DialogSkeleton`.
- **Ricerca nelle barre delle pagine**: sempre `ExpandingSearch`
  (`components/ui/expanding-search.tsx`), un bottone con la lente che si
  allarga; mai un campo sempre aperto. Dentro le viste di scelta (elenco in
  un foglio) il campo resta aperto e col fuoco.

**Prima di dire finito**: catture a 1440 (e 390 dove serve) di ogni
schermata toccata; `data-testid` e `aria-label` invariati.

---

## 1. Stack UI

- **Radix UI** — headless primitives (Dialog, DropdownMenu, Select, AlertDialog, etc.)
- **Tailwind CSS 4** — utility-first styling via CSS variables
- **CVA (Class Variance Authority)** — component variant management
- **shadcn/ui** pattern — components in `components/ui/`, composed from Radix + Tailwind
- **Icons:** `@tabler/icons-react` + `lucide-react`
- **Fonts:** `Geist Sans` (--font-geist-sans) + `Geist Mono` (--font-geist-mono)

---

## 2. Palette — bianco/nero (2026-09)

> **Superata in parte dalla UI v2 (§0.2)**: `--primary` oggi è `#222222`,
> si aggiunge il lime `--brand` come solo colore di marca.

> **Attenzione:** questa sezione fino al 2026-09-17 descriveva ancora il rosa
> `#EC4899` della prima versione, rimosso dal codice col redesign Airbnb di
> luglio (che aveva introdotto il navy `#1a1a2e`). Ora l'accento è **nero
> neutro**. Il mobile NON è allineato: vedi §10.

- **Volti** (Tiziano, 23/12/2026): UN componente, `NameAvatar` (`Face` del kit lo richiama). Foto se c'è (`src`, oppure da sola con `userId`/`instructorId`), sopra le iniziali 600 su tinta moderata (24/12/2026: fondo chiaro e poco saturo, iniziali nella stessa tinta scura; quelle vive del 23/12 erano troppo forti): corallo, ambra, verde foglia, terracotta, menta, lime (`lib/ui/avatar-tone.ts`), mai blu né grigi, iniziali nella stessa tinta scura. Allievi: tinta stabile dal nome. Istruttori: il colore impostato in Impostazioni → Aspetto, con la stessa misura moderata (`instructorTone`; `vividColor` resta ai blocchi), letto da `instructor-colors-store.ts`; senza colore impostato, dal nome.
- **Righe con hover o selezione** (Tiziano, 23/12/2026): classe `.v2-row` (`globals.css`), aperta/selezionata con `data-on`. La lastra esce di 16 px ai lati, ha angoli 14 e comprende la casella; mai il fondo sul `<tr>`. Righe vicine selezionate = una lastra sola.
- **Pill e segmentato** (Tiziano, 23/12/2026): pill nere (`UnderlineTabs`) per passare da una sottosezione all'altra; `SegmentedControl` per filtrare dentro una sezione, a destra del titolo della lista. Mai due file di pill.
- **Riga di una guida** (Tiziano, 23/12/2026): UN componente, `LessonItem` (`components/ui/v2/lesson-item.tsx`; una `DataRow`; skeleton `SkList face="tile"`). Quadratino 48 a sinistra (miniatura Road se c'è, altrimenti il giorno su #F2F2F2), titolo col giorno, sotto «orario · istruttore · veicolo», stato a destra. Mai colonne di tabella. Le righe che si aprono sul posto (`LessonRow`) usano lo stesso `LessonTile`.
- **Percorso Road**: nelle liste `road/RouteTile.tsx` (mappa inventata chiara, linea grafite, partenza vuota e arrivo lime col bordo bianco); in cima a un pannello `road/RouteCover.tsx`, la mappa VERA ferma con «Apri su Road» dentro la cornice.
- **Pannelli di dettaglio** (Tiziano, 23/12/2026): niente card «Da pagare» né CTA lime per il pagamento: riga «Pagamento · Da pagare · in sede» con «Segna pagata» secondario (`Row right`). Il lime resta al solo «Salva». Niente righe che ripetono la copertina: km e segnalazioni stanno sotto il titolo.
- **Impostazioni, skeleton**: uno per riquadro in `components/pages/Autoscuole/settings-v2/PaneSkeleton.tsx` (fatto con le righe vere). Un riquadro nuovo aggiunge lì la sua forma. Quante righe o se c'è la striscia si ricordano con `rememberShape`/`useShape` (`lib/ui/shape-memory.ts`: solo numeri, mai dati).
- **Impostazioni, letture**: `readSettings("…")` (`lib/autoscuole/settings-read.ts`, GET `/api/autoscuole/settings-read/[what]`), mai server action in lettura dal client: Next le mette in fila. Le letture ammesse stanno in `settings-reads.server.ts`.
- **Caricamenti**: `Reveal` con `keepMounted` tiene montato e invisibile ciò che si carica da sé (mappe, viste) e lo mostra in dissolvenza.
- **Righe di spiegazione**: solo se servono; corte e attaccate al titolo (`.psub` sotto `.ptitle`), mai una riga staccata sopra un elenco.
- **Scelte da un elenco lungo** (allievo, allievi): vista a parte nel pannello, con i suggeriti subito, prima di scrivere. Il modulo non si sposta mai mentre si cerca.
- **Testata**: simbolo del logo | nome dell'autoscuola (apre il cambio autoscuola), campanella in un tondo `#F2F2F2` da 40 px con il numero in un tondo nero sul bordo, avatar con le iniziali che apre il menu.

### Regola

Superfici neutre (bianco → grigi), **accento nero**, colore riservato a ciò che
porta informazione: verde/rosso/giallo per gli stati, e le palette **categoriche**
(colonne istruttore in agenda, blocchi guida per durata e per patente, avatar).
Quelle non vanno mai neutralizzate: il colore lì *è* il dato. Quando due palette
categoriche si sovrappongono (blocco sopra la colonna istruttore) la separazione
la fa la **profondità**, non un terzo colore e non un bordo: classe
`.agenda-card` = solco bianco esterno + alone scuro morbido + ombra in tinta
(REG-468, vedi
[features/appearance-settings.md](features/appearance-settings.md)).

### CSS Variables (`assets/styles/globals.css` → `:root`)

**Brand:**
| Variable | Hex | Uso |
|----------|-----|-----|
| `--primary` | `#111111` | CTA, tab attivo, FAB, focus ring, chart-1 |
| `--accent` | `#f7f7f7` | Superficie tenue, hover di riga |
| `--destructive` | `#c13515` | Errori, azioni distruttive |
| `--positive` | `#22C55E` | Successo, conferme |

Nero pieno `#000000` no: `#111111` lascia spazio a un hover **più chiaro**
(`#2b2b2b`) senza sembrare spento, e resta distinto dal testo `#222222`.

**Superfici:**
| Variable | Hex |
|----------|-----|
| `--background` | `#FFFFFF` |
| `--foreground` | `#222222` |
| `--card` | `#FFFFFF` |
| `--secondary` | `#f7f7f7` |
| `--muted` | `#f7f7f7` |
| `--muted-foreground` | `#6a6a6a` |
| `--border` | `#dddddd` |
| `--input` | `#dddddd` |
| `--ring` | `#222222` |

**Scala accento** (nome `navy-*` storico, valori neutri — rinominarla in `ink-*`
è un refactor a parte):
| Variable | Hex | Tailwind class | Uso |
|----------|-----|---------------|-----|
| `--navy-900` | `#111111` | `bg-navy-900` | CTA, testo enfatico |
| `--navy-800` | `#2b2b2b` | `bg-navy-800` | Hover della CTA |
| `--navy-700` | `#333333` | `bg-navy-700` | Toni medi |
| `--navy-100` | `#e3e3e3` | `bg-navy-100` | Bordi tenui |
| `--navy-50` | `#f0f0f0` | `bg-navy-50` | Superfici chiare, chip |

**Giallo** (`--yellow-*`) resta per gli highlight informativi. La scala
`--pink-*` è ancora definita ma **non più usata dal codice**.

---

### Palette del deck Reglo per grafici del backoffice (Round pre-seed, 2026-10-25)

Per i grafici del backoffice che devono sembrare «corporate, premium, tipo il deck» (riferimento: reglo-deck.vercel.app) si usa la palette del deck, non quella categorica dell'agenda: nero `#1a1a1a` e grigi caldi (`#5d574a`, `#a39a86`, `#cfc6b0`, `#ECE7DC`) come base, più pochi accenti — oro `#C9B27C`, salvia `#B5DBA0` / `#6FA05A`, rosso Reglo `#D7222B` (uno solo, per il dato che conta di più). **Niente blu né navy.** Superfici di supporto in grigio caldo appena accennato (`#f1efeb`), mai crema (bocciato). Esempio vivo: `components/pages/Backoffice/round/RoundPage.tsx`.

## 3. Typography

CSS utility classes definite in `globals.css`:

| Class | fontSize | fontWeight | letterSpacing | Uso |
|-------|----------|------------|---------------|-----|
| `.ds-title` | 28px | 700 | -0.3px | Titoli pagina |
| `.ds-subtitle` | 18px | 600 | — | Titoli sezione, card header |
| `.ds-body` | 15px | 500 | — | Testo corrente |
| `.ds-caption` | 12px | 600 | 0.4px | Badge, label piccole |

**Card title hierarchy:**
| Class | fontSize | lineHeight | fontWeight |
|-------|----------|------------|------------|
| `.ds-card-title-primary` | 30px | 34px | 700 |
| `.ds-card-title-secondary` | 22px | 27px | 700 |
| `.ds-card-title-tertiary` | 18px | 23px | 600 |

**Section header hierarchy:**
| Class | fontSize | lineHeight | fontWeight |
|-------|----------|------------|------------|
| `.ds-section-primary` | 22px | 27px | 700 |
| `.ds-section-secondary` | 19px | 24px | 700 |
| `.ds-section-tertiary` | 17px | 22px | 600 |

---

## 4. Border Radius

> **Superata dalla UI v2 (§0.2)**: `--radius` è **12px** e vale per tutto
> (campi alti 48, bottoni, card, dialog); niente capsule. Le tabelle qui sotto,
> e §4b/§4b-bis, descrivono lo stato di prima.

Definiti via `--radius: 0.875rem` (**14px**) in `:root`:

| Token | Valore | Tailwind class | Uso |
|-------|--------|---------------|-----|
| `--radius` | 14px | `rounded-lg` | Controlli standard |
| `calc(--radius - 2px)` | 12px | `rounded-md` | Elementi medi |
| `calc(--radius - 4px)` | 10px | `rounded-sm` | Elementi piccoli |
| `calc(--radius + 4px)` | 18px | `rounded-xl` | Contenitori |
| `9999px` | — | `rounded-full` | Pastiglie e chip |

> ⚠️ **Questa tabella diceva 20/18/16 e era sbagliata** (corretta il
> 2026-09-28): chi la leggeva per "allinearsi allo standard" prendeva il
> bersaglio sbagliato di 6px. I valori veri stanno in `assets/styles/globals.css`
> (`--radius` e i `--radius-*` del blocco `@theme`), non in `tailwind.config.ts`,
> che su Tailwind 4 è ormai vestigiale.
>
> **Dialog dell'agenda**: il guscio è `rounded-[20px]` — più largo della scala
> perché è una superficie che galleggia, non un controllo. Dentro si usano solo
> i token (`rounded-lg` campi, `rounded-md` riquadri, `rounded-full` pastiglie):
> prima convivevano 8, 9, 10, 12, 14, 18, 20 e 22px.

### Orari: scelte rapide + orario libero

`TimePickerInput` (`components/ui/time-picker.tsx`) ha colonne ore | minuti a
quarti (`minuteStep`). Con **`freeInput`** in cima al pannello c'è il campo
«Scrivi un orario», a fuoco all'apertura: «1450», «14:50», «14.50» o «950»,
Invio conferma; le colonne seguono l'orario solo quando è completo (HH:MM) e
un minuto fuori passo (es. 50) compare nella colonna al suo posto. Orario
impossibile o fuori da `minTime`/`maxTime` → bordo e messaggio `#C13515`.
Parsing in `lib/time-input.ts` (test `tests/unit/ui/time-input.test.ts`).
`freeInput` va **solo dove lo staff crea o sposta eventi** (guida, multipla,
esame, blocco, gruppi, malattia/ferie, modifica guida, proposta consorzio):
fasce di disponibilità e impostazioni restano a quarti, il backend le vuole a
multipli di 30' (`lesson-policy`). Le prenotazioni dell'allievo restano a slot.
E2e: `tests/e2e/orari-liberi.auth.spec.ts`. Mobile: `app/(tabs)/home/time-picker.tsx`
(segmentato 00·15·30·45·Altro + «Minuti esatti»).

### Campi di form: una forma sola

Ogni campo in cui si **scrive o si sceglie un valore** ha la stessa forma:
`rounded-lg` (**14px**) e altezza **`h-11` (44px)**. Vale per `Input`,
`Textarea`, `SelectTrigger`, `DatePickerInput`, `TimePickerInput`,
`StudentSearchSelect` e per i campi di ricerca rettangolari dentro i pannelli.

Non è solo il raggio: **conta anche l'altezza**. Lo stesso raggio su una scatola
più bassa sembra più rotondo, ed è esattamente da lì che nasceva la
segnalazione del 28/09/2026 — nel dialogo "Richiesta di guida" tre campi su
quattro erano già a 14px, ma alti 40, 40 e 44, e il time picker stava a 10px su
38. Sembravano quattro forme diverse.

Restano diversi **di proposito**:

| Elemento | Forma | Perché |
|---|---|---|
| Chip durata, toggle-chip, segmented pill | `rounded-full` | sono scelte, non campi: la forma li distingue. Chip solo dove le voci sono poche e fisse (regola comune 12) |
| Barre di ricerca a pillola (Consorzio, Backoffice, Studenti) | `rounded-full` / `[50px]` | pattern riconoscibile di filtro, non un campo di form |
| Bottoni (tutte le varianti) | `rounded-full` | sono azioni: sempre a capsula (REG-774) |
| Checkbox | `rounded-[6px]` | convenzione di piattaforma (REG-774) |
| Pannelli dropdown, popover, calendario | `rounded-xl` (18px) | superfici, non controlli |
| Cartelli e pannelli delle **Impostazioni** | 9 / 10 / 12px | linguaggio visivo proprio, lasciato intatto per decisione di Tiziano |

> Le Impostazioni includono anche **Prezzi consorzio** (`ConsorzioPrezziPane`,
> montato da `BookingsTab` sotto "Prenotazioni e allievi"): i suoi campi
> restano a 12px. Un giro li aveva portati a 14 e sono stati ripristinati il
> 28/09/2026. `ProposeSlotDialog` invece **non** è Impostazioni — si apre
> dall'agenda — e segue la regola dei campi.
| `9999px` | pill | `rounded-pill` | Capsule di bottoni e segmentati (niente badge decorativi: regola comune 4) |
| `35px` | card primary | `rounded-card-primary` | Card principali grandi |

---

## 4b. «Clay leggero» sul web (REG-774, 2026-11-23)

Le basi del design system del mobile (`reglo-mobile/docs/design-system.md`
§0) portate sui **componenti condivisi**, senza toccare la macrostruttura
(impostazioni Airbnb, layout, navigazione, drawer restano com'erano). Token in
`assets/styles/globals.css` (`@theme`): `rounded-clay` (28px) e le ombre
`shadow-clay-*` qui sotto. **Le ombre non si animano**: si scambiano al tocco;
si animano solo scala e colori (200 ms, `ease-out`, niente rimbalzo, mai spente
da «Riduci movimento»).

| Componente | Forma | Ombra |
|---|---|---|
| `Button` default (CTA) | capsula `#1e1e1e`, 600 | `shadow-clay-cta`; premuta `shadow-clay-cta-pressed` + scala .98; disabilitata `#d9d9d9` senza ombra |
| `Button` secondary | grigio pieno `#F2F2F2`, raggio 12 | nessuna ombra né filo |
| `Button` destructive | capsula bianca, testo `#c13515` | `shadow-clay-raise` |
| `Button` ghost / icon / link | tondi; il link è nero sottolineato | — |
| `Button loading` | i puntini (`LoadingDots`) al posto dell'etichetta, che resta invisibile e tiene la larghezza; niente sbiadito, niente clic | — |
| `Button size="bare"` | nessuna misura: le decide chi lo usa (bottoni nati a mano convertiti in REG-774) | — |
| `Input`, `Textarea`, `SelectTrigger`, `PROTO_*`, `SETTINGS_SELECT_TRIGGER` | bianco, `rounded-[14px]`, senza bordo | incavato `shadow-clay-sink`; focus/aperto `shadow-clay-focus` (bordo interno nero 1.5px) |
| `Dialog`, `AlertDialog` | `rounded-clay`; sotto 640px foglio dal basso 28/28/0/0 | `shadow-clay-overlay`; X tonda bianca 36px `shadow-clay-raise-sm` |
| `Toggle` (`components/ui/v2/toggle.tsx`) | = `Toggle` del mobile (§2.4): binario 48 × 32 a capsula, acceso `#222`, spento `#DDDDDD`, pallino bianco 28 con `--shadow-thumb` e la spunta `#222` quando è acceso; 220 ms, solo transform/colore/opacità | `decorative` / `ToggleGlyph` = solo disegno dentro una riga `role="switch"`. È l'UNICO interruttore della web app (dic 2026): `InlineToggle` e lo `.sw` del kit dell'Agenda sono stati tolti |
| `Checkbox` | 6px, nera piena | — |
| `Card` | `rounded-clay`, senza bordo | `shadow-clay-raise` |
| `SegmentedControl`, `SegmentedPill` | binario bianco incavato, cursore **nero** (come `ClaySegmented`) | `shadow-clay-sink` / `shadow-clay-ink-sm` (REG-776: l'ombra resta dentro il binario) |

**Niente blu nell'interfaccia**: i link sono neri sottolineati
(`inlineLinkClass` in `student-detail-ui.tsx`, ex `blueLinkClass`), icone ed
etichette del backoffice neutre. Restano i colori che sono **dati**: palette
istruttori, colori dei tipi di guida (compreso l'indaco della teoria), avatar,
fase «Teoria».

**Restano fuori (di proposito)**: i `<button>`/`<input>` fatti a mano nelle
pagine (chip di scelta, bottoni «Dettaglio», durate…), che si allineano quando
si ridisegna la pagina (es. REG-775, drawer allievo). Le CTA nere e gli
interruttori fatti a mano sono già stati portati su `Button`/`Toggle`.

### 4b-bis. Un raggio per ruolo (REG-776, 2026-11-24)

A parità di ruolo il raggio è lo stesso in tutta la web app; dove c'era da
scegliere, la CTA è la più tonda. I `<button>`/`<input>` fatti a mano rimasti
dopo REG-774 sono stati allineati a questa tabella (≈230 punti, macrostruttura
esclusa).

| Ruolo | Forma | Come |
|---|---|---|
| CTA (azione principale) | capsula nera | `<Button>`; attesa con `loading` |
| Bottone secondario | grigio pieno `#F2F2F2`, raggio 12 | `<Button variant="secondary">` |
| «Annulla» / «Indietro» nei footer | capsula senza fondo | `<Button variant="ghost">`, mai link sottolineato |
| Bottone solo icona (X, cestino, frecce, zoom, stampa…) | tondo | `rounded-full`; la X dei pannelli come quella dei `Dialog` (bianca 36px `shadow-clay-raise-sm`) |
| Campo (input, textarea, select, data, ora) | 14px incavato | `Input`, `PROTO_INPUT`, `DatePickerInput`, `TimePickerInput`: `rounded-[14px] shadow-clay-sink`, focus `shadow-clay-focus`, errore bordo interno `#C13515` |
| Ricerca nelle toolbar | capsula | `ExpandingSearch` |
| Card selezionabile (1 fra 2–4) | 14px | `SELECTABLE_CARD` + `SELECTABLE_CARD_ON` (bordo interno nero) / `SELECTABLE_CARD_OFF` (in rilievo), in `components/ui/proto-styles.ts` |
| Segmentato | capsula, cursore nero | `SegmentedPill` / `SegmentedControl`; `DurationField` usa lo stesso binario |
| Chip di scelta | capsula; accesa nera | pill di filtro (`UnderlineTabs`); `ToggleChip` tolto (dic 2026, senza usi) |
| Pannelli flottanti (`CreateEventPopover`) | `rounded-clay` | `shadow-clay-overlay`, come i `Dialog` |
| Tab bar (navigazione fra viste o sezioni) | testo + linea nera sotto | `UnderlineTabs` (REG-778): una sola in tutta l'app, vedi sotto |

Restano come sono: pagine, sezioni, card contenitore, menu e loro voci, righe
di lista, tabelle, skeleton, avatar, campioni colore, celle di calendario e
blocchi dell'agenda. Le righe di dettaglio (`DetailRow`) con un valore lungo
mandano a capo il valore, allineato a destra: l'etichetta tiene la sua
larghezza (max 60%).

**Tab bar: una sola (REG-778, 2026-11-24).** Ogni barra di schede orizzontali
è `components/ui/underline-tabs.tsx` (`UnderlineTabs`): testo 14px (attiva
600, le altre 500 grigie), linea grigia `#efefef` sotto e una linea nera di
2px che si allarga sotto la scheda attiva in 250 ms senza rimbalzo (si
restringe sotto quella lasciata). `fill` = schede a larghezza uguale (drawer
allievo); senza, schede a misura di testo che a 390px scorrono tenendo in vista
l'attiva. Con `href` le schede sono link (`aria-current`), altrimenti bottoni
`role="tab"`. La usano: drawer allievo (`DrawerTabs`), sotto-schede delle
Impostazioni (Prenotazioni e allievi, Promemoria, Segretaria, dettaglio
istruttore/veicolo, viste bloccate), menu sezioni delle Impostazioni sotto
`lg`, Road (`RoadTabs`), Finanza del backoffice. **Non** sono tab bar, e
restano segmentati: filtri e scelte di valore (fasi allievi, periodo agenda,
preset KPI, Lista/Cancellazioni tardive, Singolo/Multiplo, la modalità della
stampa sulla barra scura).

### 4c. Pagina a righe del dettaglio allievo (REG-775, 2026-11-23)

Il Riepilogo del drawer allievo (autoscuole e consorzio) è una **pagina
piatta**: primitivi in `components/pages/Autoscuole/student-detail-sheet.tsx`.

| Primitivo | Cosa fa |
|-----------|---------|
| `DrawerHeader` + `DrawerTabs` | testata compatta a sinistra: avatar 64, nome 22/600, una riga di stato in testo (niente pillole), azioni allineate al nome, schede con sottolineatura che scorre in 250 ms |
| `DetailSections` | separa le sezioni con una fascia `#f7f7f7` alta 8px a tutta larghezza (salta i figli nulli) |
| `DetailSection` | titolo 17/600 nero, nota a destra in grigio, nota sotto |
| `DetailRow` | etichetta + sottotitolo grigio, valore grigio a destra; con `onClick` diventa bottone con › (apre un dialog) |
| `DetailSwitchRow` | tutta la riga è `role="switch"`, `Toggle decorative`, salva subito |
| `DetailSelectRow` | riga che apre una `Select` Radix |
| `DetailFigure`, `DetailProgress`, `DetailStats` | numero grande, barra nera, fila di numeri |
| `PhoneRow`, `ClosedPathsSection`, `DetailBodySkeleton` | telefono modificabile, percorsi conclusi, skeleton a forma di sezioni |

Regole: ogni azione è una riga o un `Button` (mai link sottolineati sparsi);
gli stati sono testo grigio, non pillole; niente colori d'accento (anche
l'esame prenotato è una card bianca). Dal REG-823 anche l'elenco guide è senza pillole
(`student-lessons-ui.tsx`: `LessonRow`, `LessonFilters`, `LessonMonth`,
`LessonSection`, `LessonKeyRow`, `LessonScore`, `Fold`): stato e pagamento sono
due righe di testo a destra (nero solo ciò che è da incassare), i filtri una
riga di testo coi contatori. Dal REG-824 la riga chiusa è in sola lettura e i
controlli stanno nella guida aperta: `LessonField` (riga da 68px con filo),
`LessonPresence` (selettore incassato 236×42, raggio 13, cursore raggio 10 con
tinta tenue: verde `#e6f4ea`/`#1c6a3b`, rosa `#fbe9e8`/`#a5322b`),
`LessonPayment` (CTA nera `<Button size="bare">` con `lessonCtaSizeClass`, 38px;
azione secondaria `lessonQuietActionClass`; link piccoli `lessonMinorLinkClass`),
`LessonNote` (campo `#f6f6f6`, raggio 14), `LessonCheck` (casella 18px, raggio 6),
`lessonDangerLinkClass` (link rosso `#b3261e`). Capsule da 34px
(`lessonCapsuleClass`) restano per i bottoni secondari fuori dalle righe. `Pill` e `inlineLinkClass` restano solo nella scheda
Costi del consorzio.

## 5. Ombre

Definite in `tailwind.config.ts` e come CSS variables:

| Token | Valore | Tailwind class | Uso |
|-------|--------|---------------|-----|
| `shadow-card` | `0 2px 8px rgba(0,0,0,0.08)` | `shadow-card` | Card default |
| `shadow-card-primary` | `0 4px 12px rgba(0,0,0,0.12)` | `shadow-card-primary` | Card primary |
| `shadow-cta` | `0 6px 12px rgba(17,17,17,0.18)` | `shadow-cta` | CTA nera |
| `shadow-accent` | `0 10px 20px rgba(17,17,17,0.18)` | `shadow-accent` | Card in evidenza |
| `shadow-dropdown` | `0 8px 16px rgba(0,0,0,0.1)` | `shadow-dropdown` | Menu dropdown |
| `shadow-drawer` | `0 -6px 18px rgba(0,0,0,0.12)` | `shadow-drawer` | Sheet/drawer |
| `shadow-toast-*` | Vari per tone | `shadow-toast-success/danger/info` | Non più usati dal toast (v2 in §0.3) |

---

## 6. Motion

CSS variables per animazioni in `globals.css`:

| Variable | Durata | Uso |
|----------|--------|-----|
| `--motion-micro` | 100ms | Press, color change |
| `--motion-fast` | 160ms | Fade, toggle |
| `--motion-base` | 220ms | Standard transition |
| `--motion-emphasis` | 350ms | ⚠️ oltre la fascia 200–300 ms: non usarla nel codice nuovo |
| `--motion-dramatic` | 500ms | ⚠️ idem: solo per celebrazioni vere, mai per interfaccia |

**Utility classes:**
- `.reglo-interactive` — `transition: all var(--motion-base) ease-out`
- `.reglo-hover-lift` — hover: `translateY(-2px)` + `box-shadow: 0 8px 25px rgba(0,0,0,0.08)`
- `.reglo-focus-ring` — `focus-visible:ring-2 ring-primary/45`
- `.reglo-divider` — gradient divider da `transparent` via `border/70`

**Easing:** `cubic-bezier(0.33, 1, 0.68, 1)` (ease-out standard per tutte le transizioni)

**Durate (regola comune 8):** cambi di stato, entrate, dialog e pannelli in
**200–300 ms** (`--motion-base`), micro-interazioni 100–160 ms, senza
rimbalzo. Mai animazioni lente.

**Regola web:** animare solo `transform` e `opacity` per GPU compositing. Mai `width`, `height`, `padding`, `margin`.

### «Riduci movimento» non spegne niente (REGOLA FISSA di Tiziano, dal 2026-10-25)

`prefers-reduced-motion` / «Riduci movimento» del sistema **non deve mai spegnere né ridurre** animazioni e transizioni, in tutto lo sviluppo (web app, backoffice, pagine pubbliche).

- Niente `useReducedMotion()` per decidere se animare, niente `MotionConfig reducedMotion="user"`.
- Niente `@media (prefers-reduced-motion: reduce)` che azzeri o accorci `animation`/`transition`, niente classi Tailwind `motion-reduce:` / `motion-safe:`.
- Con `motion/react` lascia il default o, se serve essere espliciti, `<MotionConfig reducedMotion="never">`.
- **MapLibre** (mappe di Reglo Road) di suo salta `easeTo` / `flyTo` / `fitBounds` con «Riduci movimento» attivo: passa sempre `essential: true` (REG-644; in Road ci pensa `road-stage.ts`).
- Perché: con «Riduci movimento» attivo nel sistema e le transizioni spente l'interfaccia andava a scatti (hover della ciambella del Round pre-seed, 25/10).
- Codice nato prima della regola che la rispetta ancora (da allineare quando ci si passa): `BackofficeKpiPage.tsx`, `kpi/KpiPrimitives.tsx`, `Autoscuole/NeverAccessedNudge.tsx`, `Investor/InvestorKpiPage.tsx`, e le media query di `globals.css` fuori dal Round (es. il megafono).

---

## 7. Componenti (`components/ui/`)

45 file, pattern shadcn/ui. Principali:

| Componente | File | Pattern |
|-----------|------|---------|
| Button | `button.tsx` | CVA variants: default, destructive, secondary, ghost, link; size `bare`; prop `loading` (REG-774, §4b) |
| Card | `card.tsx` | Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter |
| Dialog | `dialog.tsx` | Radix Dialog with overlay |
| Sheet | `sheet.tsx` | Side panel (drawer) |
| Drawer | `drawer.tsx` | Bottom drawer (vaul) |
| Select | `select.tsx` | Radix Select with trigger + content |
| Input | `input.tsx` | Styled text input |
| Badge | `badge.tsx` | CVA variants: default, secondary, destructive, outline. ⚠️ Niente badge decorativi nel lavoro nuovo (regola comune 4): lo stato è testo |
| Table | `table.tsx` | Data table primitives |
| Sidebar | `sidebar.tsx` (21KB) | Complex sidebar with sections, collapsible |
| Filters | `filters.tsx` | Filter bar for data views |
| Tab bar | `underline-tabs.tsx` | `UnderlineTabs`, l'unica tab bar (§4b-bis) |
| Skeleton | `skeleton.tsx` | Loading placeholder |
| Toast/Toaster | `toast.tsx`, `toaster.tsx`, `feedback-toast.ts` | Notification toast system |

**Componenti specifici Reglo:**
- `service-gate.tsx` — role/service gating wrapper
- `resource-card.tsx` — card per risorse (istruttori, veicoli)
- `stat-metric.tsx` — metriche dashboard
- `toggle-chip.tsx` — chip toggle (analogo SelectableChip mobile)
- `v2/toggle.tsx` — interruttore unico (`Toggle`, `ToggleGlyph`), identico al mobile v2 §2.4
- `field-group.tsx` — form field grouping
- `page-states.tsx` — empty, error, loading states
- `page-skeleton.tsx` — full page skeleton
- `reglo-mark.tsx` — brand mark component
- `status-dot.tsx` — stato indicatore (⚠️ niente pallini colorati con scritte maiuscole: regola comune 4)

---

## 8. Layout

- Page shell: `AutoscuoleShell.tsx` wraps all autoscuole pages
- Sidebar: `AppSidebar.tsx` with `SideBarWrapper.tsx`
- Page content: `ClientPageWrapper.tsx` for margin/padding
- Header: `ClientHeader.tsx` with user menu

---

## 8b. Responsive e mobile (REGOLA PERMANENTE)

**Ogni modifica o pagina nuova deve essere responsive e curata anche da telefono (controllo a 390 px), non solo da desktop**, in particolare il backoffice interno. Su mobile deve sembrare un'app vera, non un sito rimpicciolito.

**Ambito:** tutta la web app (dal 2026-12-08, regola comune §0.1), con priorità al backoffice interno: `app/[locale]/backoffice/**`, `app/[locale]/backoffice-sign-in/**` e `components/pages/Backoffice/**`. Prima valeva solo per il backoffice.

> Adattamenti mobile già in prod fuori dal backoffice (commit `2e9fe67`, 25/10/2026): `Dialog` di `components/ui/dialog.tsx` come sheet dal basso sotto 640px (classe `reglo-dialog` in `globals.css`), tab bar in basso di `AutoscuoleNav` sotto `md`, agenda in vista Giorno su telefono, lista Allievi a card. Sono il punto di partenza per il resto della web app.

### Breakpoint (Tailwind di default)

| Nome | Da | Uso |
|------|----|-----|
| base | 0 | telefono (riferimento: **390px**, iPhone; minimo supportato 360px) |
| `sm` | 640px | telefono grande / orizzontale |
| `md` | 768px | tablet: da qui torna la navigazione desktop |
| `lg` | 1024px | laptop |
| `xl` | 1280px | desktop (riferimento) |

Si scrive **mobile-first**: classi base per il telefono, `md:`/`lg:` per allargare.

### Pattern

- **Navigazione** (`BackofficeHeader`): sotto `md` marchio + esci sulla prima riga, voci del menu a tutta larghezza sulla seconda, che scorrono in orizzontale invece di troncare.
- **Tabelle**: sotto `md` restano solo le colonne essenziali (`hidden md:table-cell` sulle altre); le informazioni chiave tolte (es. stato, accesso) vanno sotto il nome; le azioni restano raggiungibili (colonna azioni o tap sulla riga). Nomi con `whitespace-normal` sotto `md`.
- **Contatori / stat card**: griglia a 2 o 3 colonne compatte su telefono, non card impilate a tutta altezza.
- **Barre filtri e ricerca**: ricerca a tutta larghezza sotto `sm`, controlli segmentati in un contenitore `overflow-x-auto` senza scrollbar.
- **Dialog**: dentro lo schermo con bottone principale raggiungibile (il `Dialog` condiviso lo fa già sotto 640px).
- **Grafici**: scorrono in orizzontale dentro il loro contenitore (come il grafico Finanza, centrato sul mese in corso).
- **Decorazioni** posizionate fuori dal bordo (blob, glow): contenitore con `overflow-hidden`, altrimenti allargano la pagina.

### Minimi

- Target touch **≥ 44×44px** sotto `md` (icone comprese: area cliccabile, non il disegno).
- Testo ≥ 12px (meta), 14–16px corpo; gli `input` a **16px** su mobile (iOS altrimenti zooma).
- Gutter laterale 16px; nessun elemento oltre la larghezza dello schermo.
- `100dvh` invece di `100vh`.

### Prima di chiudere un lavoro di UI

1. Playwright a **390px**, **768px** e **1280px** sulle pagine toccate (anche dialog aperti). Login: admin QA su staging via `scripts/backoffice-admin.ts` (add/link, poi disable).
2. `document.documentElement.scrollWidth === innerWidth` a 390px: **zero scroll orizzontale**.
3. Nessuna etichetta troncata in modo da perdere significato (nomi allievi, tab, select).
4. Target touch ≥ 44px, testo leggibile, dialog dentro lo schermo con il bottone principale raggiungibile.
5. Screenshot a 390px allegati al task.

---

## 9. Regole e Divieti

### Da fare
- Usare CSS variables per tutti i colori (`bg-primary`, `text-foreground`, etc.)
- Usare le utility classes `ds-*` per typography
- Usare le shadow tokens (`shadow-card`, `shadow-cta`, etc.)
- Usare Radix UI per componenti interattivi (Dialog, DropdownMenu, etc.)
- Usare CVA per varianti componente
- Focus visible ring su tutti gli elementi interattivi (`.reglo-focus-ring`)
- Transizioni via `transform` e `opacity` only
- **Responsive**: ogni pagina/modifica curata anche a 390px, backoffice in particolare (vedi §8b)

### Da NON fare
- **Non** hardcodare hex — usare CSS variables (`var(--primary)`) o Tailwind classes (`bg-primary`)
- **Non** creare componenti UI da zero — usare quelli in `components/ui/`
- **Non** usare radii arbitrari — seguire la scala (`rounded-sm/md/lg/pill/card-primary`)
- **Non** animare `width`/`height`/`padding`/`margin` — usare `transform` e `opacity`
- **Non** spegnere né ridurre animazioni con `prefers-reduced-motion` («Riduci movimento») — regola fissa, vedi §6
- **Non** usare ombre inline — usare i preset (`shadow-card`, `shadow-cta`, etc.)

---

## 9b. Icone 3D condivise con il mobile (REG-672, 2026-10-30)

Le icone 3D esistono una volta sola: la tabella di corrispondenza è in
`reglo-mobile/docs/design-system.md` §0.9 «Icone condivise con la web app».
Prima di generarne una nuova (su web o mobile) si controlla lì.
Su scelta di Tiziano le auto Road (`public/images/road/cars/`), la stella
(`menu/feedback-mid.png`) e il razzo (`menu/dai-un-boost.png`) sono le copie
dei PNG mobile; il resto della tabella (calendario, campanella, sede,
malattia, aeroplanino, emblema Road) va dal web al mobile.

### Asset da tenere allineati fra web e mobile

Sono COPIE: cambiando un file da una parte va ricopiato dall'altra nello stesso commit di lavoro (il 29/11/2026 le auto di 3/4 del web erano rimaste alla versione vecchia per un mese). Sul web c'è un solo file per immagine, uguale al `@3x` della mobile.

| Cosa | Mobile (origine) | Web (copia) |
|---|---|---|
| Auto di 3/4, 10 tinte (la Fiat 500, dal 19/12/2026) | `assets/icons3d-ai/auto-<tinta>@3x.png` (rossa = `auto@3x.png`) | `public/images/road/cars/auto-34-<tinta>.png` |
| Auto dall'alto, 10 tinte | `assets/road/cars/auto-su-<tinta>@3x.png` | `public/images/road/cars/auto-su-<tinta>.png` |
| Esercizi del piazzale (REG-801) | `assets/road/yard/yard-<nome>@3x.png` | `public/images/road/yard-<nome>.png` |
| Segnalazioni Road, 12 (dal 19/12/2026, piano 021 fase 8 della mobile) | `assets/road/{s,f}-<nome>@3x.png` | `public/images/road/{s,f}-<nome>.png` (144 px) |
| Stella, razzo | vedi §0.9 della mobile | `public/images/menu/feedback-mid.png`, `dai-un-boost.png` |

Le chiavi delle tinte (`lib/autoscuole/road/car-colors.ts` ↔ `src/road/markerArt.ts`) sono contratto: un veicolo senza colore è bianco da entrambe le parti. Controllo rapido: `md5` del file web = `md5` del `@3x` mobile (verificato il 19/12/2026 per auto, esercizi e segnalazioni). Restano solo web la puntina `f-cus` (voci personalizzate) e `sede.png`.

## 10. Mapping Mobile ↔ Web

> **I token NON sono più allineati.** Il passaggio a bianco/nero del 2026-09-17
> ha riguardato **solo il web**, su richiesta esplicita. Il mobile è rimasto
> alla palette precedente. Quando il mobile verrà allineato, `colors.primary`
> in `reglo-mobile/src/theme/colors.ts` va portato a `#111111` e questa
> tabella riallineata.

| Mobile (`src/theme/`) | Web (CSS variable) | Valore web |
|-----------------------|-------------------|-----------|
| `colors.primary` | `--primary` | `#111111` (mobile: da allineare) |
| `colors.destructive` | `--destructive` | `#c13515` |
| `colors.positive` | `--positive` | `#22C55E` |
| `colors.textPrimary` | `--foreground` | `#222222` |
| `colors.textSecondary` | `--muted-foreground` | `#6a6a6a` |
| `colors.border` | `--border` | `#dddddd` |
| `colors.surface` | `--card` | `#FFFFFF` |
| `colors.background` | `--background` | `#FFFFFF` |
| `typography.title` (28/700) | `.ds-title` | 28px/700 |
| `typography.subtitle` (18/600) | `.ds-subtitle` | 18px/600 |
| `typography.body` (15/500) | `.ds-body` | 15px/500 |
| `typography.caption` (12/600) | `.ds-caption` | 12px/600 |
| `radii.sm` (20) | `--radius` | 14px (divergente) |
| `radii.lg` (35) | `--radius-card-primary` | 35px |
