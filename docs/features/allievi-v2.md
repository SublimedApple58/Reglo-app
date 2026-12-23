# Allievi web v2

Lista allievi e scheda allievo riprogettate (piano `plans/ui/003-allievi-v2.md`, dicembre 2026). È la pagina predefinita della scheda `?tab=students`, con lo stesso interruttore dell'Agenda v3 (`AutoscuoleTabsPage.tsx`):
- autoscuole: lista e scheda v2;
- consorziate senza Reglo: vista ridotta v2 (`StudentsV2Page affiliate`, `AffiliateProfile.tsx`);
- consorzi e consorziate con Reglo: la pagina di prima (`AutoscuoleStudentsPage`);
- `?v2=0` riapre la pagina di prima a chiunque.

## File (`components/students-v2/`)

| File | Cosa fa |
|------|---------|
| `StudentsV2Page.tsx` | Lista: fasi (Pratica, Patentati…), «Da fare oggi», «Cancellazioni tardive» (Da decidere / Decise), «Ex allievi», ricerca (`ExpandingSearch`, nel browser), filtri e ordine (`student-filters.ts`), selezione e blocco di massa, menu «···» (Seleziona allievi, Chiave di accesso). Apre la scheda con `history.pushState`: la lista resta montata e nascosta |
| `model.ts`, `views.tsx`, `panels.tsx` | Dai dati alle righe, viste e skeleton (`StudentsPageSkeleton`), pannelli della lista (tardive, ex allievo, blocco di massa) e `StudentFilters`: filtri in menu + dialog stretto (Ordina per, Patente, Cambio, Istruttore e Luogo con «Senza…», Esame «Solo pronti»), stesso componente dell'Agenda (`agenda-v3/filter-menu.tsx`, piano 005) |
| `students-cache.ts` | Cache per autoscuola della GET `/api/autoscuole/students/bootstrap`; `prefetchStudents()` parte dal guscio delle schede |
| `StudentProfile.tsx` | Scheda a pagina intera (`?student=`): identità senza scatola (avatar 88, nome, patente, poi Ore di guida / Guide / Fase come righe leggere; piano 005), Panoramica a tessere (Percorso, Prenotazioni, Crediti, Luoghi e disponibilità, Contatti e accesso, Documenti), card in evidenza, tab Guide / Fascicolo / Quiz (`&pane=lessons|fascicolo|quiz`, tab visitate restano montate) |
| `profile-model.ts`, `profile-cache.ts` | Dati della scheda dalla GET `/api/autoscuole/students/[id]/profile`, cache per allievo, prefetch al passaggio sulla riga |
| `ProfileGuides.tsx` | Tab Guide: filtri con conteggi, righe per mese, guida aperta (presenza e pagamento scrivono subito, nota e tipo con «Salva»), esame (Promossa / Bocciata) |
| `ProfileFascicolo.tsx` | Tab Fascicolo: card in evidenza, Dati, Documenti e firme, «Dai il via», «Blocca l'app»; la voce usa `EntryBody` di `FascicoloEntryDialog` |
| `ProfileQuiz.tsx` | Tab Quiz dalla GET `/api/autoscuole/students/[id]/quiz` (dettaglio e sala quiz). Dal 21/12/2026: preparazione alla teoria protagonista (barra lime), simulazioni e domande in righe; «Da rivedere» = card in griglia con l'icona 3D del capitolo (`quizChapterIconSrc`, `public/images/3d/chapters/chapter-NN.png`) su quadratino grigio tenue, nome, percentuale e barra lime sottile |
| `ProfileSkeleton.tsx` | Skeleton totale della scheda e delle tab Guide, Fascicolo, Quiz |
| `sheets.tsx` | Fogli nel pannello unico: Nuovo allievo (+ Benvenuto WhatsApp), Nuovo percorso, Chiave di accesso, Ex allievo |
| `AffiliateProfile.tsx` | Scheda ridotta della consorziata (Percorso, Contatti) dalla GET `/api/autoscuole/students/affiliate` |
| `*.module.css` | Stili (token dell'Agenda v3, ombre delle card di Airbnb) |

## Scheda allievo come dialog (PROVA del 23/12/2026, in attesa di Tiziano)

La riga apre la scheda come grande dialog sopra la lista (1180 × 88vh, riferimento «dettagli stanza» di Airbnb). La scheda a pagina intera descritta sotto resta nel codice e si riapre con `&scheda=pagina`; se la prova passa si cancella insieme a `Profile*.tsx`, sennò si torna a lei annullando i commit del dialog.

| File (`components/students-v2/dialog/`) | Cosa fa |
|---|---|
| `ProfileDialog.tsx` | `ProfileDialog` (zoom dalla riga e ritorno, scrim, X, Esc, blocco dello scorrimento), `Layer` (livelli della colonna destra, push), `useStack` (pila delle sotto-viste), `Section`, `DialogFrame` |
| `StudentDialog.tsx` | Scheda allievo: identità ferma a sinistra; a destra Prossime guide, Da pagare, Guide fatte, Quiz, Fascicolo, Dati; CTA unica «Prenota guida» nel piede |
| `DialogGuides.tsx`, `DialogQuiz.tsx`, `DialogFascicolo.tsx` | Sezioni e sotto-viste (Tutte le guide, guida, Pagellino, Dove sbaglia, Quiz, Sala quiz, Fascicolo, voce) |
| `AffiliateDialog.tsx`, `FormerDialog.tsx` | Stesso modello per la consorziata senza Reglo e per gli ex allievi (`?former=<id>`) |
| `DialogSkeleton.tsx` | Skeleton totale con la stessa impalcatura |

- URL `?student=<id>` (invariato: lo usano Road e i link); `&pane=lessons|fascicolo|quiz` apre già sulla sotto-vista. Indietro del browser chiude; la freccia ed Esc tornano di un livello.
- Mai un `SidePanel` sopra il dialog: ogni apertura è un `Layer`. Restano finestre di conferma a parte «Annulla la guida», «Dai il via» e «Blocca l'app», condivise con Agenda e lista.
- Una modifica ai contenuti va fatta in entrambe le versioni finché la prova è aperta.

## Scheda allievo a pagina intera (review 23/12/2026)

- **Caricamento**: `Reveal` + `ProfileSkeleton.tsx` per tutta la pagina, tab aperta compresa; cambiando tab prima che i dati ci siano, lo skeleton è solo quello della tab (`fascicoloLoaded`, `quizLoaded`, `evalSheetLoaded`, Road).
- **Panoramica**: numeri in riga, una sola card in evidenza (blocco, esame fissato, pronto per l'esame), «Da pagare» a righe: il tocco apre la guida nel pannello e si segna pagata lì, una alla volta. Niente pagamento in blocco, nemmeno negli ex allievi. Niente card Road.
- **Guide**: pagellino come contenuto (media, voci che vanno bene, le 5 più deboli), «Dove sbaglia» con i simboli di Road, poi la lista coi filtri a destra del titolo. La guida aperta (`openId`) e Road li tiene `StudentProfile`.

## Rotte GET (solo lettura, niente migrazioni)

- `app/api/autoscuole/students/bootstrap/route.ts`: allievi, ex allievi, tardive (da decidere e decise negli ultimi 60 giorni, `getDecidedLateCancellations`), licenze quiz, istruttori, luoghi, `settings`, in parallelo.
- `app/api/autoscuole/students/[id]/profile/route.ts`: registro, crediti, disponibilità, firma e foto.
- `app/api/autoscuole/students/[id]/quiz/route.ts`: quiz e sala quiz.
- `app/api/autoscuole/students/affiliate/route.ts`: allievi del consorzio della consorziata.

## Regole

- Nessuna scrittura nuova lato server: fogli e tab chiamano le stesse server action della pagina di prima (pagamenti, presenza, crediti, blocchi, fascicolo, nuovo allievo, nuovo percorso, invito).
- Ogni scrittura aggiorna la riga in locale e poi rilegge in silenzio, senza skeleton.
- Un solo pannello laterale (kit dell'Agenda v3) per tutti i fogli; i selettori non si rimontano.
- Fuori per ora: «Restituisci il credito» su una tardiva già decisa (serve una scrittura nuova), «Esporta in Excel» (in attesa di Tiziano).

## Test

`tests/e2e/allievi-v2.auth.spec.ts` (sola lettura): lista → ricerca → scheda → tab Guide → ritorno con la ricerca intatta; foglio «Nuovo allievo»; «Chiave di accesso» col codice. Lo smoke `autoscuole-smoke.spec.ts` resta sulla pagina di prima con `?v2=0`.

## Collegamenti

- Agenda v3: «Prenota una guida» apre `?tab=agenda&newFor=<id>` con l'allievo già scelto; kit del pannello e `PresenceSeg` / `CancelSheet` da `components/agenda-v3/DetailPanel.tsx`.
- Fascicolo (`FascicoloEntryDialog.tsx`), ex allievi (`former-students.md`), filtri (`students-filters.md`), invito (`InviteCodeDialog`), nuovo percorso (`StartNewLicensePathDialog`).
