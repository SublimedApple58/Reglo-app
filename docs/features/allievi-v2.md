# Allievi web v2

Lista allievi e scheda allievo riprogettate (piano `plans/ui/003-allievi-v2.md`, dicembre 2026). È la pagina predefinita della scheda `?tab=students`, con lo stesso interruttore dell'Agenda v3 (`AutoscuoleTabsPage.tsx`):
- autoscuole: lista e scheda v2;
- consorziate senza Reglo: vista ridotta v2 (`StudentsV2Page affiliate`, `dialog/AffiliateDialog.tsx`);
- consorzi e consorziate con Reglo: la pagina di prima (`AutoscuoleStudentsPage`);
- `?v2=0` riapre la pagina di prima a chiunque.

## File (`components/students-v2/`)

| File | Cosa fa |
|------|---------|
| `StudentsV2Page.tsx` | Lista: fasi (Pratica, Patentati…), «Da fare», «Ex allievi» (dal 24/12/2026 «Pronti per l'esame» e «Guide da pagare» sono voci a casella di `StudentFilters`, col numero nella fase aperta, sommabili fra loro; «Da fare» è una lista con tre sezioni, «Fascicoli da approvare» (pronti, da guardare, in scadenza), «Cancellazioni tardive» e «In sospeso», `TodayView`: vuota non si mostra, oltre 5 righe ognuna ha il suo «Mostra tutte (n)» / «Nascondi» (`MoreRows` in `ui/v2/data.tsx`). «In sospeso» (`pendingOf` in `model.ts`) unisce i vecchi «Via in sospeso» e «In attesa dell'allievo»: una riga per allievo, vince la voce da rifare, chi ha qualcosa da confermare resta solo nella prima sezione; conta nel numero della pill ma non in `todo.count` né nella campanella. Col Gestionale, dopo i fascicoli, «Esami da prenotare» (REG-882 piano 023 fase 4, `todo.esamiDaPrenotare`): conta nella pill come «In sospeso»; la stessa voce va nella colonna «Da fare» della tabella della Pratica. La decisione è `agenda-v3/LatePanel.tsx`; lo storico di un allievo è in Guide › «Come va»), ricerca (`ExpandingSearch`, nel browser), filtri e ordine (`student-filters.ts`), selezione e blocco di massa, «Chiave di accesso» in testata. Apre la scheda (dialog) con `history.pushState`: la lista resta montata e visibile sotto |
| `model.ts`, `views.tsx`, `panels.tsx` | Dai dati alle righe, viste e skeleton (`StudentsPageSkeleton`), pannelli della lista (ex allievo, blocco di massa) e `StudentFilters`: filtri in menu + dialog stretto (Ordina per, Patente, Cambio, Istruttore e Luogo con «Senza…», Esame «Solo pronti»), stesso componente dell'Agenda (`agenda-v3/filter-menu.tsx`, piano 005) |
| `students-cache.ts` | Cache per autoscuola della GET `/api/autoscuole/students/bootstrap`; `prefetchStudents()` parte dal guscio delle schede |
| `profile-model.ts`, `profile-cache.ts` | Dati della scheda dalla GET `/api/autoscuole/students/[id]/profile`, cache per allievo, prefetch al passaggio sulla riga |
| `sheets.tsx` | Fogli nel pannello unico: Nuovo allievo (+ Benvenuto WhatsApp), Nuovo percorso, Chiave di accesso |
| `*.module.css` | Stili (token dell'Agenda v3, ombre delle card di Airbnb) |

## Scheda allievo: dialog con le pill (approvata da Tiziano, 23/12/2026)

La riga apre la scheda come grande dialog sopra la lista (1180 × 88vh, riferimento «dettagli stanza» di Airbnb). A sinistra l'identità, ferma; a destra la protagonista dello stato, sempre visibile, e sotto le pill (`UnderlineTabs`): Panoramica, Guide, Quiz, Fascicolo (col Gestionale); Guide e Quiz solo quando in quello stato hanno senso o c'è già qualcosa dentro. La scheda a pagina intera non c'è più.

| File (`components/students-v2/dialog/`) | Cosa fa |
|---|---|
| `ProfileDialog.tsx` | `ProfileDialog` (zoom dalla riga e ritorno, scrim, X, Esc, blocco dello scorrimento), `TabsLayer` (protagonista, pill e viste), `Layer` (sotto-viste, push), `useStack` (la loro pila), `Section`, `DialogFrame` |
| `StudentDialog.tsx` | Scheda allievo. Panoramica: card in evidenza (blocco, esame fissato, pronto per l'esame), Prossime guide con «Prenota guida» (secondario), Da pagare, Dati con «Modifica» |
| `DialogGuides.tsx` | Righe delle guide; sotto-viste «Tutte le guide» (filtri, mesi; «Tutte» e i totali = fatte + in programma, `lib/autoscuole/lesson-totals.ts`; annullate e assenti insieme in «Annullate»), guida aperta, Pagellino, Dove sbaglia |
| `DialogQuiz.tsx` | Vista Quiz dalla GET `/api/autoscuole/students/[id]/quiz` (preparazione protagonista, «Da rivedere» con le icone 3D dei capitoli, simulazioni) e sotto-vista «Sala quiz» |
| `DialogFascicolo.tsx` | Vista Fascicolo (card in evidenza, Dati, Documenti e firme, «Dai il via», «Blocca l'app»); la voce usa `EntryBody` di `FascicoloEntryDialog` |
| `AffiliateDialog.tsx`, `FormerDialog.tsx` | Stesso dialog, senza pill, per la consorziata senza Reglo e per gli ex allievi (`?former=<id>`) |
| `DialogSkeleton.tsx` | Skeleton totale con la stessa impalcatura, pill comprese |

- **URL**: `?student=<id>`; `&pane=lessons|quiz|fascicolo` è la pill aperta (la usano Road e i link). Indietro del browser chiude il dialog; la freccia ed Esc tornano di un livello.
- **Il punto della situazione** (`situation.ts`, puro, test `tests/unit/autoscuole/student-situation.test.ts`; approvato da Tiziano il 23/12/2026): dallo stato una sola protagonista sopra le pill, «Prossimi passi», e quali pill e righe si vedono. Vince la prima vera: documento da controllare → aspetta il via o app bloccata → In attesa (licenza, o Foglio rosa se le licenze sono finite) → Teoria (data da fissare, fissata, passata) → Foglio rosa (bloccato a mano, bloccato per guide non pagate, esame, esito da segnare, pronto, prossima guida) → Patentato.
  - Le azioni usano le condizioni del backend: «Assegna la licenza» solo In attesa o Teoria, con teoria attiva e licenze libere, mai se aspetta il via (consumerebbe la licenza ad app chiusa); «Dai il via» diventa «Passa a Foglio rosa» se si parte da Teoria e le licenze sono finite; «Scegli la data» solo se c'è una pratica dove scriverla (`updateStudentPhase` senza Gestionale e senza pratica la scarta in silenzio); «Segna pronto» a ore finite.
  - La CTA della protagonista è un'azione vera (`HeroAction`), mai una navigazione: documento da confermare ed esame fissato non hanno CTA, si aprono dai passi e da «Prossime guide».
  - «20 guide da pagare» è solo una segnalazione, senza CTA (Tiziano, 23/12/2026): le guide si segnano pagate aprendole. Il blocco cade alla rilettura del registro, se il debito è sotto soglia.
  - Senza niente da proporre (In attesa col fascicolo non letto, o fasi non lette) la protagonista non c'è e le pill salgono all'altezza dell'avatar, bordo alto con bordo alto (`.lead[data-bare]`).
  - Un blocco si vede sempre: è la protagonista in Foglio rosa (l'esame scende nei passi), un passo negli altri stati.
  - Colonna sinistra: in Teoria preparazione e domande dei quiz; ore e guide in Foglio rosa e Patentato; i numeri vuoti non ci sono. A obbligo raggiunto «12 ore · Obbligo raggiunto», mai «12 di 6».
  - «Prenota guida» solo in Foglio rosa con il via dato: negli altri casi si prenota dall'Agenda. Guide e quiz già fatti restano visibili in ogni fase.
- **Pill**: viste tutte montate, dissolvenza 180 ms, ognuna tiene il suo scorrimento; il dialog non cambia mai altezza.
- **Piede fisso solo nelle sotto-viste che salvano qualcosa** (guida, dati, nome): mai sulla scheda.
- Mai un `SidePanel` sopra il dialog: ogni apertura è un `Layer`. Restano finestre di conferma a parte «Annulla la guida», «Dai il via» e «Blocca l'app», condivise con Agenda e lista.
- Apertura e chiusura partono al tocco (stato locale); l'URL segue, perché il router ci mette di più.
- «Da pagare»: si segna pagata dentro la guida, una alla volta. Niente pagamento in blocco, nemmeno negli ex allievi.

## Rotte GET (solo lettura, niente migrazioni)

- `app/api/autoscuole/students/bootstrap/route.ts`: allievi, ex allievi, licenze quiz, istruttori, luoghi, `settings`, in parallelo.
- `app/api/autoscuole/students/[id]/profile/route.ts`: registro, crediti, disponibilità, firma e foto.
- `app/api/autoscuole/students/[id]/quiz/route.ts`: quiz e sala quiz.
- `app/api/autoscuole/students/affiliate/route.ts`: allievi del consorzio della consorziata.

## Regole

- Nessuna scrittura nuova lato server: fogli e tab chiamano le stesse server action della pagina di prima (pagamenti, presenza, crediti, blocchi, fascicolo, nuovo allievo, nuovo percorso, invito).
- Ogni scrittura aggiorna la riga in locale e poi rilegge in silenzio, senza skeleton.
- Un solo pannello laterale (kit dell'Agenda v3) per tutti i fogli; i selettori non si rimontano.
- Fuori per ora: «Restituisci il credito» su una tardiva già decisa (serve una scrittura nuova), «Esporta in Excel» (in attesa di Tiziano).

## Test

`tests/e2e/allievi-v2.auth.spec.ts` (sola lettura): lista → ricerca → scheda → pill Guide e una sotto-vista → ritorno con la ricerca intatta; foglio «Nuovo allievo»; «Chiave di accesso» col codice. Lo smoke `autoscuole-smoke.spec.ts` resta sulla pagina di prima con `?v2=0`.

## Collegamenti

- Agenda v3: «Prenota una guida» apre `?tab=agenda&newFor=<id>` con l'allievo già scelto; kit del pannello e `PresenceSeg` / `CancelSheet` da `components/agenda-v3/DetailPanel.tsx`.
- Fascicolo (`FascicoloEntryDialog.tsx`), ex allievi (`former-students.md`), filtri (`students-filters.md`), invito (`InviteCodeDialog`), nuovo percorso (`StartNewLicensePathDialog`).
