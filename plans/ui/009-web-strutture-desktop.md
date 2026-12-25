# Piano ui/009 — Web: equivalente desktop del mobile, non il mobile allargato

Correzione di Tiziano (23/12/2026). Web e mobile sono lo stesso prodotto, con lo stesso linguaggio visivo: card, righe, tipografia, icone, ombre, testi, gerarchia. La web però usa strutture da desktop. Si tolgono i pattern del telefono:
- card del profilo in testa;
- colonna singola stretta a tutta pagina;
- fogli dal basso;
- navigazione a cascata, dove sul desktop serve una navigazione laterale con il contenuto a destra.

Regole: priorità a fluidità, esperienza e Airbnb. Niente pillole né scritte di servizio. Il colore brand si prende solo dal token. Solo staging, MAI produzione.

Flusso per schermata: commit → fetch e merge di origin/staging → ship su staging → deploy verificato → cattura a 1440 in `/tmp/hiro-anteprime/web-desktop/<nome>.png` → HIRO_SHOT → si passa subito alla successiva (via di Tiziano: niente attesa tra le schermate).

## Fasi
1. **Impostazioni**: navigazione laterale con le sole sezioni, senza card del profilo; testata della web app al posto del «Fatto» da foglio; contenuto a destra.
2. **Istruttori / Veicoli**: elenco a sinistra e dettaglio a destra nella stessa vista, al posto della cascata.
3. **Sala quiz**: postazioni in tabella.
4. **Segretaria**: due colonne (testo e CTA, esempio concreto); da accesa, elenco a sinistra e dettaglio a destra.
5. **Road dal vivo**: elenco a sinistra e mappa larga a destra.
6. **Allievi**: tabella con colonne ordinabili e filtri; l'urgente in striscia o colonna.
7. **Scheda allievo**: identità a sinistra compatta; sezioni vere a destra; aperture dalle righe in pannello laterale.
8. **Ore guida**: cruscotto (numeri in alto, grafico largo, tabella istruttori).
9. **Utenti** e il resto.

## Fasi aggiunte (decisioni di Tiziano, 23/12)
10. **Cornice unica**: un solo token per margini (80 px sul desktop) e larghezza massima, su tutte le pagine tranne l'Agenda.
11. **Segretaria accesa**: chiamate da richiamare a sinistra, chiamata aperta a destra (dati finti solo sul dev locale, poi ripuliti).
12. **Scheda allievo, altre schede**: Guide, Fascicolo, Quiz.
13. **Pannelli laterali** aperti dalle righe.
14. **Altre sezioni delle Impostazioni**.
15. **Notifiche**.
16. **Istruttori e Veicoli nel dettaglio**.
17. **Componenti base identici al mobile v2** (priorità di Tiziano, 23/12): un solo `Toggle` come il mobile al posto di ogni switch, poi Segmented, pill di filtro, bottoni, campi, casella, X e freccia indietro confrontati con `reglo-mobile/docs/design-system.md` §2.
La card d'identità della scheda allievo resta com'è (schema profilo desktop di Airbnb).

## Principi di Tiziano

Criterio di accettazione di ogni pagina da qui in avanti: prima di mostrarla o pubblicarla si controlla punto per punto (23/12/2026).

1. **Fluidità prima di tutto.** La pagina compare tutta insieme e calma: uno skeleton totale (testata, ricerca e filtri compresi), poi i dati con UNA sola dissolvenza di opacità di circa 240 ms. Niente pezzi già carichi accanto allo skeleton, niente ingressi dal basso, niente lag né layout shift.
2. **Calma visiva.** Una sola cosa forte per schermata. Il lime è brand e non decorazione: si sente in un punto preciso (CTA principale), mai a colata su righe, banner, caselle o sfondi.
3. **Ogni elemento deve servire a chi lavora.** Si tolgono le azioni senza contesto (es. «Segna come pagate» senza vedere le guide), le card che rimandano solo a una tab, i banner per i filtri, le etichette e le righe di servizio.
4. **Filtri come filtri.** Una pill, non una card o un banner; quando è attiva è nera piena e si toglie con la X.
5. **Gerarchia delle CTA.** CTA principale lime pieno con testo verde scuro (come «Cerca orari» sul mobile); pill attive nere piene; il resto grigio, link o solo icona. Le azioni ovvie stanno in un'icona (chiave, lente, filtri).
6. **Web e mobile sono lo stesso prodotto.** Stesso linguaggio, stessi colori e stesse azioni, ma con strutture da desktop.
7. **La tab Quiz della scheda allievo è il modello di qualità della web:** spazio, numeri in riga, leggibilità.
8. **Una correzione è un principio.** Va applicata a tutte le schermate simili, senza che Tiziano debba ripeterla.

## Stato
- **Fatto** (su staging, ultimo commit di codice `0698089b`, deploy verificato il 23/12):
  - Fasi 1–9 (vedi sotto).
  - Fase 10: `--page-gutter`, `--shell-pad`, `--page-max` in `globals.css`, con le classi `.page-frame` (overlay) e `.page-in-shell` (pagine dentro la shell).
  - Fase 11: Segretaria accesa a due colonne, cattura dal dev locale.
  - Fasi 1–9 in dettaglio:
  - Impostazioni: navigazione laterale senza card del profilo e senza chevron, sotto la testata della web app (via «Fatto»).
  - Istruttori e Veicoli: elenco a sinistra e scheda a destra, sempre una aperta; le opzioni dei veicoli sono una voce dell'elenco.
  - Sala quiz: postazioni in tabella.
  - Segretaria spenta: due colonne, con una chiamata d'esempio a destra.
  - Road dal vivo: elenco «In giro adesso» accanto alla mappa; lo stato vuoto è una riga.
  - Ore guida: cruscotto con numeri in riga, grafico largo e tabella ordinabile; la card delle cancellazioni tardive è diventata una colonna.
  - Utenti: tabella con gli inviti in cima.
  - Allievi: tabella con colonne ordinabili.
  - Scheda allievo: righe «voce · valore · Modifica» che aprono il pannello laterale.
  - Ovunque la card in evidenza è una striscia sul desktop (`LeadCard`, lead di Allievi, «Da pagare» della scheda).
  - Fase 12: scheda Guide (tabella, righe «Vedi» al posto delle card Road/Pagellino, filtri con `UnderlineTabs`), Quiz (KPI in riga, «0» senza «· 0 passate»), Fascicolo (deploy `75e803e7`).
  - Bug «Vedi la pratica» / «Vedi chi» della striscia di Allievi: ora filtrano l'elenco (pronti per l'esame / con guide da pagare).
  - Fase 14 (in parte): Prenotazioni (spazio sotto le sotto-schede), Abbonamento senza piano come riga, bottoni «Aggiungi» grigi secondari (deploy `d9594d1c`).
  - Controllo bottoni morti chiuso: morti veri «Vedi la pratica» / «Vedi chi» (Allievi), «Imposta gli orari» (Istruttori, Veicoli, scheda già aperta), «Copia gli orari» e «Mese precedente» solo sbiaditi; il resto erano schede attive, selettori file, menu Radix e maniglie. Deploy `3e01f0cd`.
  - Fase 13 (pannello guida), 15 (Notifiche aprono l'Agenda sul giorno), 16 (Istruttori e Veicoli) verificate su staging.
  - Fase 17: `components/ui/v2/toggle.tsx` unico (via `InlineToggle`, `ToggleChip` e lo `.sw` del kit); segmentato, pill, `Btn` del kit, campi, casella, X e freccia allineati (commit `7e3af5c5`).
  - Review 02 di Tiziano (23/12): scheda allievo rifatta (testata, numeri, da pagare a righe, tab Guide), segmentato unico, hover sobri, una sola CTA primaria per pagina, pill attive di nuovo nere, skeleton totale con `Reveal` anche per scheda e tab.
  - Correzioni di Tiziano delle 04:44 (23/12): riga selezionata con la casella dentro (`.v2-row`), «Usa l'app» / «Non usa ancora l'app», pill per le sottosezioni e segmentato per i filtri, miniature Road in lista e copertina con «Apri su Road», card del via in una riga, volti vivi (`NameAvatar` unico, istruttori col colore delle Impostazioni).
  - Tab Guide senza salto alla prima apertura; Road con testata, chip, colonne da desktop e skeleton totale (`road-frame.tsx`).
  - Correzioni di Tiziano delle 05:08 (23/12): `LessonItem` unico per le guide (tab Guide, Panoramica, ex allievi; `LessonTile` in Consorzio e scheda vecchia), mappa vera in copertina (`RouteCover`), pagamento come riga nei pannelli guida (scheda, Agenda, ex allievi), via il lime dai percorsi.
  - Segretaria: una GET sola (`/api/autoscuole/voice/overview`), skeleton totale, elenco e chiamata aperta, pannello sul telefono; il «Saluto» si cambia solo in Impostazioni → Segretaria.
  - Impostazioni (tutti i riquadri), Istruttori, Veicoli, Sala quiz, Ore guida, Utenti e Notifiche: skeleton totale con le misure vere (`PaneSkeleton`), una sola dissolvenza, letture in parallelo (`readSettings`), via i contatori sotto i titoli. Telefono: striscia di Istruttori/Veicoli, testata di Utenti e pannello Notifiche sistemati a 390.
  - Agenda: skeleton già totale, dissolvenza portata a 240 ms. CTA lime vista a schermo su staging in Aula (home, argomento, presentazioni), dialoghi Crea utente e Aggiungi istruttore, accesso al backoffice.
  - Rifinitura finale (23/12): secondari grigio pieno in tutta la web app con un `Button` solo (via `outline`; `Btn` del kit, Aula, sala quiz, `RowLink`, `AddButton` lo riusano), soli icona tondi grigi o nudi; Impostazioni senza righe di servizio in tutte le sottosezioni, skeleton allineati.
  - Fase 18 (23/12): scheda allievo, vista consorziata ed ex allievi come grande dialog sopra la lista (`components/students-v2/dialog/`). Approvata da Tiziano.
  - Fase 19 (23/12): pill in cima alla colonna destra (Panoramica, Guide, Quiz, Fascicolo), via la CTA fissa «Prenota guida» (ora secondario in Prossime guide), piede solo dove si salva. Cancellati la scheda a pagina, `useFormer` e il parametro `scheda`; e2e Allievi e Road riparati.
  - Fase 20 (23/12): scheda «intelligente» (`components/students-v2/situation.ts`): una sola protagonista per stato, «Prossimi passi», via sezioni e azioni senza senso. Tabella approvata da Tiziano; niente «Prenota guida» in Attesa, Teoria, Patentato e finché aspetta il via. Rifiniture: blocco per guide non pagate protagonista sopra l'esame, numeri a sinistra secondo la fase, «Obbligo raggiunto», protagonista sempre visibile sopra le pill, che restano identiche (Tiziano: niente tab testuali), X da sola in alto.
  - CTA delle protagoniste solo azioni vere (23/12, Tiziano): scheda allievo (guide da pagare: solo segnalazione), lista Allievi, Veicoli, Segretaria, Sala quiz. Senza protagonista le pill stanno all'altezza dell'avatar.
  - Due difetti sistemati (23/12, via di Tiziano, `2b7248bb`): apertura delle Impostazioni con skeleton al clic (copertura del guscio) e una sola dissolvenza; data dell'esame di teoria del foglio Fase salvata davvero, con errore vero se rifiutata.
  - Fase 21 (23/12): principi di Allievi sulle altre sezioni, Segretaria esclusa. **Road**: Oggi, Storico e Percorsi a righe (`LessonItem`, miniatura vera, gruppi a sinistra con `RoadGroup`), via i fili, «Libera» solo con un orario, dettaglio senza doppioni. **Istruttori/Veicoli**: via la card «Imposta gli orari» (era un rimando), conseguenza sulla riga «Settimana tipo»; resta la card solo per riattivare l'unico mezzo fermo. **Sala quiz**: postazioni a righe. **Ore guida**: numeri senza fili, «Fuori orario» solo se c'è, intestazioni a filo dei numeri. **Utenti**: comandi solo icona, filtri come pill nere, colonne Stato e Patente solo se servono, pannello coi campi v2. **Notifiche**: volti vivi anche da lette, icona per il consorzio.
  - Fase 21 e i due difetti: su staging `26b5790b`, deploy verificato, e2e Allievi e Road 7/7.
  - Fase 22 (23/12, risposte di Tiziano): Utenti e Ore guida approvate. Istruttori e Veicoli come Allievi: elenco a tutta larghezza e scheda nel grande dialog con le pill (`DialogPanel` = i pannelli diventano livelli). Colonna delle Impostazioni = lista piatta, senza titoli di gruppo. Sala quiz: «Schede» con quante sono, nascosta se non ce ne sono.
  - Fase 23 (23/12, Tiziano): nelle sezioni secondarie a tutto schermo (Impostazioni, Utenti, Ore guida, Centro assistenza) la CTA è nera #222, mai lime; token `--cta` in `globals.css`, `data-section` da `AutoscuoleShell`.
  - Fasi 22 e 23 approvate da Tiziano il 23/12 (staging `32cdf5a1`).
  - Fase 24 (24/12): pulsante Impostazioni di nuovo tondo con le iniziali; Agenda allineata al DS v2 senza cambiare funzioni; la settimana ora si apre davvero su oggi (prima, a memoria vuota, restava su lunedì). SOLO in locale. Pulsante approvato da Tiziano.
  - Fase 24, secondo giro (24/12, «spingi di più»): blocchi con ombra in tinta e senza bordi, testate ariose, ore non disponibili a velo pieno, foglio con card di stato e righe come le Impostazioni, Presente/Assente che tiene la posizione mentre salva. SOLO in locale.
  - Fase 24, terzo giro (24/12, risposta di Tiziano): pannello di dettaglio tornato come su staging; via il segno del mezzo automatico; Agenda dentro una card chiusa (`.stage`), colonne sempre intere, linee tenui, fasce con gli angoli dei blocchi. Stesso principio (`.v2-tcard`) su Allievi, Ore guida, Utenti e sul mese dei Giorni speciali. SOLO in locale.
  - Fase 24, quarto giro (24/12): contenitore approvato; recuperato lo spazio (barra 76, margini minimi, testate più basse, colonna ore 44: più ore e colonne di staging); volti più moderati in `lib/ui/avatar-tone.ts`. APPROVATO da Tiziano.
  - Fase 24, chiusura (24/12): via «autom.» dai blocchi, torna il bordo dell'automatico (filo 1,5 px, colore di Aspetto); preferenza «Patente nei blocchi» in Aspetto (`limits.agendaShowLicense`, default accesa, niente migrazioni). Pubblicato su staging `b69257e1`; niente prod.
  - Fase 24, cornice A (24/12, scelta di Tiziano fra due proposte): Agenda aperta, giorno sopra il suo filo, colonna ore 52, via card, bordi e linee verticali; stesse colonne e ore di prima. Con lo stesso ship, richieste New Drive: testo dei blocchi stretti (nome e orario su due righe a 30', spazio alla patente); «Tutte» e i totali contano solo guide fatte e in programma (`lib/autoscuole/lesson-totals.ts`), annullate e assenti insieme in «Annullate». Su staging `aa249335`.
  - Fase 24, titolo del periodo (24/12, Tiziano): da 32 a 22 px, allineato al testo di «Giovedì 24». Approvato, staging `e9276fb4`.
  - Fase 24, ore non disponibili e linea dell'ora identiche all'app (24/12, Tiziano): valori da `WeeklyAgendaView.tsx` e `SchoolDayColumns.tsx`, token `--off`, `--now-*` in `agenda.module.css`; via la sfumatura sotto la testata, che velava il grigio. Approvato, staging `ac984843`.
  - Fase 24, confine fra i giorni (24/12, Tiziano: «non si distingue bene giorno per giorno»): respiro di 20 px e filo verticale fra i giorni in Settimana; `fitColumns` e `settle` tengono conto del respiro. Approvato, staging `3ad2a9b7`.
  - Fase 24, liste senza contenitore (24/12, Tiziano: il riquadro attorno alla lista è «orrendo», ed è un principio): via `.v2-tcard` da Allievi, Ore guida, Utenti e skeleton; via il riquadro da Quiz Patente, Dati anagrafici della scuola e Riepilogo costi del consorzio. Allievi su una colonna sola, sezioni titolo + righe (`Section`). Ex allievi: `dedupeFormerStudents` unisce le uscite ripetute senza guide. Backoffice escluso. Principio ribadito lo stesso giorno: colonna singola ovunque (anche Fascicolo nella scheda allievo, argomenti e temi di Aula e Sala quiz) e larghezza contenuta e centrata `--list-max` 1120 (Allievi, Utenti, Ore guida).
  - Fase 24, spazi e due soli modi (24/12, Tiziano: «meglio, ma ci sono 4 cose»): token `--sp-*` e `--row-*`, componenti `components/ui/v2/data.tsx` (`DataList`, `DataRow`, `DataTable`, `DataBody`, `DataSection`) su Allievi, Utenti, Ore guida, Quiz Patente, Istruttori, Veicoli, Segretaria. SOLO in locale.
  - Fase 24, liste uniche (24/12, `63444f02`): lista e tabella uniche in tutta la web app, skeleton ed entrata unici, «Da fare» dice le guide da pagare. SOLO in locale.
  - Fase 24, decisione su Allievi (24/12, Tiziano: A e B bocciate, ramo di prova cancellato): pill «Da fare», In attesa, Teoria, Pratica, Ex allievi; «Pronti per l'esame» e «Guide da pagare» nel pulsante filtri, col numero. SOLO in locale.
  - Menu del profilo stile Airbnb (24/12): quattro gruppi, «Novità» una voce sola con elenco, via «Inizia a guadagnare». SOLO in locale.
  - Fase 24, risposte di Tiziano (24/12): Allievi con 5 pill e filtri APPROVATO, menu del profilo APPROVATO. «Cancellazioni tardive» in Agenda (icona col numero, voce in «…», pannello unico) e «Da fare» in campanella + push per titolare e istruttore-titolare; una notifica risolta resta come «Risolta». Migrazione additiva `20261224200000_notification_todo_state` su dev e staging. Tutto su STAGING.
  - Fase 24, push (24/12, Tiziano): nessuna push per gli arretrati, solo per i «Da fare» nati dopo il primo allineamento. Niente prod per ora: Tiziano prova prima su staging.
  - Fase 24, «In sospeso» (24/12, Tiziano): terza sezione di «Da fare», unisce «Via in sospeso» e «In attesa dell'allievo» (`pendingOf`), una riga per allievo, conta nella pill. «Dai il via a tutti» resta fuori. Vista APPROVATA, la pill resta «Da fare», colonna singola; su staging.
  - Fase 25 (25/12, Tiziano): Impostazioni sulle misure di Airbnb (695, voci 56, titoli 26, comandi di riga a link); Utenti con puntini nudi e «Ordina per» nei filtri; CTA nere in ogni foglio e pannello, lime solo in pagina; pannello «Chiave di accesso» rifatto; tardive con i pagamenti automatici (`lib/autoscuole/late-payment.ts`: guida con la carta = preleva il job, «Non far pagare» ferma il prelievo).
- **In attesa di Tiziano**: controllo su staging di tardive e notifiche; poi l'eventuale prod (serve la migrazione prima del codice).
- **In corso**: fase 24 (cornice A) su staging. Cancellazioni tardive spostate dall'Agenda a campanella + Allievi › «Da fare» (due sezioni a titolo, niente pill) + scheda allievo, con push per le nuove e parole «Segna da pagare» / «Non far pagare»: ok di Tiziano (24/12), pubblicato su staging; «Mostra tutte» unico in tutta la web app (`MoreRows`). Prod solo col suo ok.
  - Scheda allievo per stato: approvata da Tiziano il 23/12 (staging `1b5e9785`).
  - Sezioni secondarie a tutto schermo con «Fatto», navigazioni senza fili, Utenti spostata sotto il guscio (`/user/autoscuole/utenti`): `lib/ui/section-nav.ts`, `AutoscuoleShell`.
  - Sezioni secondarie e navigazione senza fili: approvate da Tiziano il 23/12 (staging `48926fd8`).
  - `SecondaryHeader` 1:1 Airbnb: approvato da Tiziano il 23/12 (staging `6309fbaa`).
- **Prossimo passo**: Fase 26, produzione, dopo il controllo delle catture: rifare `git cherry` staging/main, `pnpm migrate:prod` (`20261224200000_notification_todo_state`), merge di staging in main, verifica su app.reglo.it, main e staging sullo stesso commit.
- **Decisioni**:
  - Dialog scheda: URL resta `?student=` (link esistenti); nessun pannello laterale sopra; Esc e freccia tornano di un livello, Indietro del browser chiude.
  - Restano col filo solo scelte (tessere, chip patente), campi, capsule-filtro di Allievi e Road e il menu profilo della testata.
  - Nelle Impostazioni la seconda riga resta solo se è valore, stato o conseguenza non ovvia.
  - `useIsDesktop` (`lib/ui/use-is-desktop.ts`, ≥1024) sceglie tra tabella e righe; sotto `lg` resta tutto come il mobile.
  - Dati finti per le catture solo sul DB dev, con lo script temporaneo `seedvoice.tmp.mjs` (seed/clean, ripristina gli interruttori e invalida la cache Redis); server dev del worktree sulla porta 3637.
  - Sezioni secondarie: `SecondaryHeader` 1:1 Airbnb, barra 96 + filo, simbolo a sinistra e «Fatto» a destra (Tiziano, 23/12, seconda correzione; supera il «Fatto» senza barra). Notifiche resta la tendina della campanella; Sala quiz, Istruttori e Veicoli sono dentro Impostazioni.
  - Pill (`UnderlineTabs`) = navigazione tra sottosezioni; `SegmentedControl` = filtro dentro una sezione (Tiziano, 23/12).
  - Niente colonne vuote: Tipo (Guide), Istruttore e Da fare (Allievi), Fuori orario (Ore guida) compaiono solo se qualcuno le ha.
  - Niente card fine a se stesse: senza contenuto diventano righe («Vedi», Abbonamento senza piano).
  - Un solo comando per riga: la riga apre il pannello, le azioni (es. «Elimina voce») stanno nel pannello.
  - I «Aggiungi» sono bottoni grigi secondari (h-10, radius 12, #f2f2f2).
  - Componenti base = mobile v2 anche dove toccano l'Agenda (Btn, Switch, X del kit): è un cambio di componente, non un ridisegno della pagina.
- **File toccati**:
  - `AutoscuoleResourcesPage.tsx`, `tabs/InstructorsTab.tsx`, `tabs/VehiclesTab.tsx`, `SalaQuizSettingsPane.tsx`
  - `VoiceInactiveState.tsx`, `AutoscuoleVoicePage.tsx`, `VoiceSettingsPane.tsx`
  - `road/RoadLiveView.tsx`, `AutoscuoleOreGuidaPage.tsx`, `AdminUsers/AdminUsersPage.tsx`
  - `students-v2/views.tsx`, `students.module.css`, `StudentProfile.tsx`, `profile.module.css`
  - `ui/v2/lead.tsx`, `BusinessInfoPane.tsx`, `MaintenanceSection.tsx`
