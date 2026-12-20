# Piano 003 — Sezione Allievi v2 (web, titolare)

Richiesta di Tiziano (via Hiro, 20/12/2026): la sezione Allievi oggi non funziona e va ripensata da zero, con lo stesso metodo dell'Agenda v3:
1. inventario completo, senza perdere nessuna funzione;
2. riprogettazione in stile Airbnb v2, con lime come brand dal token unico;
3. anteprime, che controlla Hiro.

**La scheda di dettaglio dell'allievo è il pezzo più importante**: va ripensata del tutto e fatta molto meglio di oggi, con più cura e più anteprime delle altre parti.

Vincoli fissi:
- niente pillole o etichette decorative;
- niente righe di servizio superflue;
- niente `prefers-reduced-motion` che spegne le animazioni;
- avatar a tinta dal nome (`NameAvatar`);
- spiegazioni corte e attaccate al titolo;
- scelte lunghe in una vista a parte con i suggeriti;
- un solo pannello per tutto, come nell'Agenda v3;
- prima la fluidità: niente skeleton se i dati ci sono, viste montate, dati prefetchati.

Branch e worktree: `feat/web-ui-v2` (`reglo-worktrees/web-v2`). Il modulo nuovo vive accanto al vecchio finché non è completo, come la v3.

## Fasi
1. **Inventario e anteprime della lista e della scheda**:
   - inventario completo (qui sotto);
   - catture di oggi, con una X su ciò che si toglie o si sposta e dove finisce;
   - anteprime HTML a 1440 della lista e della scheda allievo: più varianti per la scheda, una per ogni sezione importante.
2. **Anteprime di tutto il ramo**: ogni foglio e dialogo che si apre dalla lista e dalla scheda (nuovo allievo, fase, patente, nuovo percorso, crediti, blocco, fascicolo e sue voci, guide e guida aperta, esito esame, ex allievo, chiave di accesso, azioni di massa), più il telefono a 390.
3. **Struttura e lista**: modulo `components/students-v2/`, dati (stesse azioni, cache), lista con fasi, filtri, ricerca, ordinamento, selezione e azioni di massa, «Da fare oggi», cancellazioni tardive, ex allievi. Interruttore `?v2=1`.
4. **Scheda allievo, prima parte**: testata, percorso, prenotazioni, crediti, contatti, luoghi, documenti, percorsi chiusi.
5. **Scheda allievo, seconda parte**: guide (filtri, guida aperta con presenza, pagamento, pagellino, Road, esito esame, annulla), quiz e sala quiz, fascicolo con le sue voci.
6. **Fogli e dialoghi rimasti**: nuovo allievo con il benvenuto WhatsApp, avvia un nuovo percorso (oggi `StartNewLicensePathDialog`), chiave di accesso, ex allievo, blocco di massa, consorziata ridotta.
7. **Rifinitura e rilascio**: 390 px, transizioni, e2e dei flussi principali, doc della feature, v2 predefinita, staging (solo con l'ok).

## Inventario (20/12, da `AutoscuoleStudentsPage.tsx` = SP e file collegati)

### Lista (`?tab=students`)
- **Viste**: «Tutti» e «Da fare oggi · N», quest'ultima solo con il Gestionale (`FascicoloTodoList`, `GET /api/autoscuole/fascicolo-todo`). Sezioni di «Da fare oggi»: pronti con «Dai il via» / «Dai il via a tutti», «Da guardare», «In scadenza», «Via in sospeso», «In attesa dell'allievo». Il clic apre la scheda sul Fascicolo.
- **Fasi** con conteggi: In attesa e Teoria solo con la teoria attiva; Pratica sempre; Patentati ed Ex allievi solo se non vuote. In Pratica anche «Lista / Cancellazioni tardive · N».
- **Barra**:
  - pagine da 25;
  - ordine recenti o nome;
  - chiave di accesso (`InviteCodeDialog`: codice dell'autoscuola e per luogo, PDF con i QR);
  - nuovo allievo;
  - filtri Patente, Cambio, Luogo, Istruttore (salvati per autoscuola);
  - ricerca sul server (nel browser per la consorziata e per gli ex allievi).
- **Banner licenze quiz** in In attesa e Teoria: posti usati / totale, posti esauriti.
- **Righe**:
  - avatar con il pallino del debito, segno di chi non ha mai fatto accesso, «Bloccato fino al …» / «Pronto per l'esame», contatti da `md` in su;
  - In attesa: iscritto il …, «Assegna quiz»;
  - Teoria: conto alla rovescia all'esame;
  - Pratica: patente e istruttore, luogo (+N), ore fatte/obbligatorie (consorziata: N guide), barra «N pronti per l'esame» con «Solo pronti»;
  - Patentati: la parola «Patentato».
- **Cancellazioni tardive** (`getLateCancellations`, `resolveLateCancellation`): «Addebita» o «Trattieni il credito», e il gesto opposto.
- **Ex allievi**:
  - riepilogo da recuperare, debitori, senza nome;
  - righe con motivo e data di uscita, ultima guida, saldo, «Assegna nome»;
  - pannello `FormerStudentPanel`: saldo, anagrafica, storico, segna pagata, assegna nome.
- **Azioni di massa** (Teoria, Pratica, Patentati): selezione «tutti (N)» sull'intera lista filtrata, «Sblocca», «Blocca prenotazioni» a tempo indeterminato o fino a una data (`setStudentsBookingBlock`).
- **Nuovo allievo** (`createCompanyUser`, consorziata `createAffiliateStudent`):
  - nome, cognome, accesso con telefono (consenso WhatsApp) oppure con email e password;
  - patente, cambio, fase di partenza, istruttore;
  - poi il benvenuto WhatsApp per il titolare.
- **Stati vuoti** per fase, skeleton, cache per autoscuola.

### Scheda allievo (oggi `DetailPanel` 600 px, URL `?student=&pane=summary|fascicolo|quiz|lessons`)
- **Testata**:
  - foto (caricamento con `POST /api/students/{id}/media/photo`);
  - nome, «Prenotazioni bloccate»;
  - messaggio di benvenuto WhatsApp o «Aggiungi il numero» (solo il titolare).
- **Tab**: Riepilogo · Fascicolo (Gestionale) · Quiz · Guide (non in In attesa e Teoria). La consorziata vede solo il Riepilogo.
- **Riepilogo**:
  1. prossimo esame, con il link all'agenda;
  2. Percorso:
     - ore fatte/obbligatorie;
     - Patente (`updateStudentLicensePath`);
     - Fase e data esame teoria (`updateStudentPhase`);
     - licenza quiz;
     - «Pronto per l'esame» (`setStudentExamReady`);
     - «Avvia un nuovo percorso» (`startNewLicensePath`);
  3. Guide (contatori, da pagare, tipi completati);
  4. Prenotazioni:
     - prenota dall'app / blocco (`toggleStudentBookingBlock`, blocco automatico per debito);
     - esente dal limite settimanale;
     - priorità esame Auto / Sì / No;
     - guide di gruppo;
     - istruttore;
  5. Crediti (saldo, assegna/storna in numero o ore, ultimi 8 movimenti);
  6. disponibilità indicate dall'allievo (sola lettura);
  7. Luoghi (multipli con principale, o luogo di default);
  8. Contatti e accesso:
     - email;
     - telefono modificabile;
     - accesso all'app attivato il … / primo accesso da fare;
  9. Documenti (firma e foto, originale o formato Portale);
  10. percorsi chiusi con «Vedi guide».
- **Fascicolo**:
  - card review / go / complete, «Dai il via» (`approveStudentsDossier`), «Blocca app» (`revokeStudentDossierGo`);
  - sezioni Dati / Documenti / Firme;
  - ogni voce si apre in `FascicoloEntryDialog`, con «Conferma» / «Salva» e «Chiedi di rifare» e il suo ritiro.
- **Quiz**: prontezza, simulazioni, risposte, banca domande, sessioni, argomenti da rivedere, per argomento, recenti; più la Sala quiz.
- **Guide**:
  - Road («Dove sbaglia»), Pagellino, filtro per percorso;
  - filtri Tutte / Future / Da pagare / Completate / Annullate;
  - elenco per mese, con riga di sola lettura;
  - guida aperta:
    - Road e pagellino;
    - gruppo (`getGroupLesson`, esito del posto);
    - esito esame e numero patente;
    - presenza;
    - pagamento: pagata / da pagare, copri con credito, storico;
    - nota e tipo;
    - gestisci il gruppo;
    - annulla / rimuovi dallo storico.
- **Permessi**:
  - consorziata ridotta;
  - Gestionale;
  - Road;
  - modo di pagamento;
  - teoria;
  - limite, priorità, gruppi, istruttori autonomi, luoghi;
  - titolare (WhatsApp).
- **Da non rompere**:
  - l'URL `?tab=students&student=&pane=` (Road, Aula, Dashboard);
  - i componenti condivisi col Consorzio (`ConsorzioStudentDrawer`), l'Agenda vecchia (`ToolbarFilters`, `CancelAppointmentDialog`, `ExamOutcomePanel`) e l'Agenda v3 (`LessonPaymentTrail`).

## Stato
- **Fatto**:
  - inventario (20/12);
  - **Fase 1** (20/12): catture di oggi in `/tmp/hiro-anteprime/web-v2/allievi/oggi/`, oggi con le X (`allievi/oggi-con-x-*.png`), anteprime in `allievi/anteprima-*.png` (sorgente `allievi/src/allievi.html`).
- **Decisioni di Tiziano (20/12)**:
  - scheda allievo = **A, pagina intera** stile profilo Airbnb (D scartata);
  - ricerca della lista = bottone con la lente che si allarga, col componente unico `ExpandingSearch` (già fatto nel codice: Agenda v3, Allievi di oggi, Consorzio). Le ricerche dentro una vista di scelta restano campi aperti;
  - avatar tenui (fatto, su staging).
- **Fase 2 fatta (20/12)**: anteprime di tutto il ramo sulla scheda A, sorgente `allievi/src/allievi2.html` (`?s=<id>`), catture in `/tmp/hiro-anteprime/web-v2/allievi/fase2/<id>.png` con `agenda-v3/tools/allievi2.mjs`; indici `allievi/fase2-indice.png` e `allievi/fase2-telefono.png`. 36 schermate:
  - lista: `l-pratica`, `l-ricerca` (lente aperta), `l-menu` («···»: Seleziona allievi, Chiave di accesso, Esporta), `l-filtri` (con l'ordine), `l-oggi`, `l-tardive`, `l-ex` (col pannello), `l-selezione` (barra delle azioni di massa), `l-attesa` (licenze quiz), `l-nuovo`, `l-benvenuto`, `l-chiave`;
  - scheda: `a1` colonna unica (proposta), `a2` due colonne, `a3` tessere, `a-stati` (bloccato, pronta, esame fissato);
  - `g-lista`, `g-aperta`, `g-esame`, `f-lista`, `f-voce`, `q-quiz`;
  - fogli: `s-patente`, `s-fase`, `s-percorso`, `s-crediti`, `s-blocco`, `s-istruttore` (vista a parte coi suggeriti), `s-luoghi`, `s-telefono`, `s-whatsapp`, `s-prenota` (Nuova guida v3 con l'allievo scelto);
  - telefono: `m-lista`, `m-scheda`, `m-guida`, `m-crediti`.
- **Decisione di Tiziano (20/12, dopo la fase 2)**: Panoramica = **A3 tessere, piatte** come la pagina Account di Airbnb: niente ombra, bordo 1 px `#DDDDDD`, raggio `--radius`, icona a linea in alto, titolo e una riga sotto, hover appena accennato (sfondo `#F7F7F7`). Anche la card in evidenza («2 guide da pagare») è piatta, con lo stesso bordo. Ogni tessera apre il suo foglio. Resto del ramo approvato. Anteprime: niente note di debug, barra in alto col solo simbolo. Cattura: `allievi/fase2/a3-piatta.png` (prima: `a3-prima.png`).
- **Fase 3 fatta (20/12)**, lista dietro `?tab=students&v2=1`. Com'è fatta:
  - dati: una GET `/api/autoscuole/students/bootstrap` (allievi, ex allievi, cancellazioni tardive, licenze quiz, istruttori, luoghi in parallelo sul server) e `students-cache.ts` (cache per autoscuola, prefetch dal guscio delle schede); «Da fare oggi» resta sulla GET `fascicolo-todo`;
  - ricerca nel browser sulla lista intera (subito, senza giro al server), filtri e ordine salvati come oggi (`student-filters.ts`);
  - viste: fasi, «Da fare oggi», «Cancellazioni tardive», «Ex allievi»; selezione e blocco di massa;
  - fino alle fasi 4 e 6 restano i pezzi di oggi: la riga apre la scheda di oggi (`?student=`), «Nuovo allievo» apre il modulo di oggi, «Chiave di accesso» usa `InviteCodeDialog` e il pannello dell'ex allievo usa `FormerStudentPanel`;
  - «Esporta in Excel» dell'anteprima non esiste oggi: non lo aggiungo senza un ok, perché è una funzione nuova.
  - file: `components/students-v2/` (`StudentsV2Page.tsx`, `model.ts`, `views.tsx`, `panels.tsx`, `students-cache.ts`, `students.module.css`), `app/api/autoscuole/students/bootstrap/route.ts`; ponti in `AutoscuoleTabsPage.tsx` (interruttore, prefetch, skeleton) e in `AutoscuoleStudentsPage.tsx` (`?new=1` apre «Nuovo allievo»);
  - bottoni, pannello laterale e menu dal kit dell'Agenda v3; skeleton con le fasi dell'ultima visita (niente salti);
  - a 390 px: riga con nome e «Da fare» (anteprima m-lista), niente «···» (come l'anteprima: Seleziona e Chiave di accesso stanno solo da computer);
  - catture in `/tmp/hiro-anteprime/web-v2/allievi/fase3/` (dati del DB di dev: lì non ci sono Gestionale, patentati né ex allievi, quindi «Da fare oggi», Patentati ed Ex allievi non hanno cattura);
  - «Cancellazioni tardive» mostra solo «Da decidere»: `getLateCancellations` non restituisce quelle già decise, quindi il gruppo «Decise» dell'anteprima (con «Restituisci il credito») serve un dato nuovo dal server;
  - provati: riga → scheda di oggi e ritorno alla lista nuova, «Nuovo allievo» → modulo di oggi e ritorno, cache al ritorno (dati subito), console pulita.
- **Fix fuori fase (20/12)**: i «2 Issues» in console di Allievi erano `latitude`/`longitude` Decimal di Prisma passati al client da `getAutoscuolaLocations` (commit 95874258). Skeleton dell'Agenda guardato su staging (`/tmp/hiro-anteprime/web-v2/skeleton/stg-*-griglia.png`): funziona.
- **Fase 4 fatta (20/12)**, scheda allievo a pagina intera dietro `?v2=1&student=`. Com'è fatta:
  - dati: una GET `/api/autoscuole/students/[id]/profile` (registro, crediti, disponibilità, firma e foto in parallelo) e `profile-cache.ts` (cache per allievo, prefetch al passaggio sulla riga e al tocco); la GET della lista porta anche `settings` (limite settimanale, priorità esame, gruppi, luoghi) e `lateDecided`;
  - apertura con `history.pushState` (niente giro al server): la lista resta montata e nascosta, al ritorno è com'era (fase, filtri, ricerca, scorrimento) e riappare in dissolvenza; la scheda entra in 220 ms; la card d'identità si disegna subito dalla riga, le tessere si riempiono in dissolvenza senza spostamenti (skeleton con l'impalcatura vera);
  - Panoramica A3 piatta: card in evidenza (esame fissato, oppure guide da pagare con «Segna come pagate»), tessere Percorso, Prenotazioni, Crediti (solo con pagamenti automatici o crediti), Luoghi e disponibilità, Contatti e accesso, Documenti; ogni tessera apre il suo foglio nel pannello unico del kit: Percorso (con Patente, Fase ed esame di teoria, licenza quiz, Pronto per l'esame, percorsi chiusi), Prenotazioni (blocco con data, istruttore in vista a parte coi suggeriti, limite, gruppi, priorità), Crediti (assegna/togli, ultimi movimenti), Luoghi, Contatti (telefono), Documenti (scarica, cambia foto), Benvenuto WhatsApp;
  - testata: «Prenota una guida» apre la Nuova guida dell'Agenda v3 con l'allievo già scelto (`?tab=agenda&newFor=`), «Prenota l'esame» per chi è pronto, «Sblocca» per chi è bloccato a mano;
  - restavano di oggi fino alla fase 5: Guide, Fascicolo e Quiz; resta di oggi «Avvia un nuovo percorso» (dialogo di oggi, fase 6);
  - tardive «Decise»: `getDecidedLateCancellations` (sola lettura, ultimi 60 giorni, niente migrazioni), gruppo «Decise» con l'esito; «Restituisci il credito» su una già decisa resta fuori, perché servirebbe una scrittura nuova;
  - catture in `/tmp/hiro-anteprime/web-v2/allievi/fase4/` (`scheda-1440.png`, `scheda-390.png`, `fogli.png`, `frames.png`), dati del DB di dev.
- **Fase 4 su staging (20/12)**: commit `04a8771e` pushato su `staging` (avanti veloce, niente migrazioni) e anche su `origin/feat/web-ui-v2`. Verificato con login su staging.reglo.it: GET lista 200 (con `settings` e `lateDecided`), GET profilo 200, scheda che si apre dalla lista (`allievi/fase4/staging-scheda-1440.png`).
- **Riscontro di Tiziano sulla fase 4 (20/12)**: scheda ok e fedele ad A3. Ritocchi fatti:
  - nome su una riga a 1440 (`FitName`: parte da 28 px, scende fino a 22, poi puntini; card d'identità con padding 24 e colonna dei numeri a 104 px);
  - righe delle tessere su una riga con puntini; testi accorciati: «… · senza giorni» (Luoghi), «Mai entrato · …» (Contatti).
- **Icone 3D sulle tessere (Tiziano, 20/12, «troppo asettica, ci vuole equilibrio» come Aula e la sala quiz)**: le tessere della Panoramica hanno le icone 3D che c'erano già nella web app, a 56 px (48 a 390), precaricate dalla lista: Percorso `aula-presentazioni-3d`, Prenotazioni `nav/agenda-3d`, Crediti `salvadanaio-ambra`, Luoghi `nav/road-3d`, Contatti `aula-quiz-classe-3d`, Documenti `cartellina`. Righe dei contatti e livelli secondari a linea. Cattura `allievi/icone3d/scheda-1440.png`. Icone approvate da Tiziano. Poi «qualcosa con ombra»: tessere, card in evidenza e card delle tab con l'ombra di Airbnb `0 6px 16px rgba(0,0,0,0.12)`, bordo `rgba(0,0,0,0.04)`, hover che cresce in 200 ms; righe dei contatti piatte (cattura `allievi/icone3d/scheda-ombra-1440.png`). Staging solo con l'ok di Hiro.
- **Staging Smoke**: non è roba nostra. GitHub non avvia il job per un pagamento dell'account fallito o per il limite di spesa (annotazione «recent account payments have failed»). Riferito a Tiziano.
- **Aperto**:
  - «Avvia un nuovo percorso» con il dialogo di oggi: spostato nella fase 6;
  - «Restituisci il credito» su una tardiva già decisa: servirebbe una scrittura nuova lato server, non fatta;
  - «Esporta in Excel»: aspetta la decisione di Tiziano.
- **Fase 5 fatta (20/12)**, tab Guide, Fascicolo e Quiz nella scheda v2. Com'è fatta:
  - tab nell'URL (`&pane=lessons|fascicolo|quiz`, con `replaceState`: niente giro al server); una tab visitata resta montata e nascosta; i dati di Quiz e Fascicolo partono all'apertura della scheda, in parallelo; i pannelli delle tab stanno in un host fuori da `.page` (la sua animazione farebbe da contenitore ai `fixed`);
  - **Guide** (`ProfileGuides.tsx`): filtri con i conteggi (quelli a zero spariscono), righe per mese, in nero solo ciò che c'è da fare; card «Dove sbaglia» e «Pagellino» quando ci sono dati. Guida aperta = `g-aperta`: card «Da pagare» con la CTA nera (scrive subito) e «Copri con un credito», Presenza (scrive subito, chi l'ha segnata sotto), righe Percorso Road, Pagellino, Pagamento, Tipo, Gruppo, Nota, «Salva» spento finché non cambia niente; «···» con «Apri in agenda» e «Annulla la guida». Esame = `g-esame`: solo «Promossa»/«Bocciata» (decisione del 20/12), con Promossa numero della patente e «X passa in Patentati»;
  - **Quiz** (`ProfileQuiz.tsx`, GET nuova `/api/autoscuole/students/[id]/quiz` con dettaglio e sala in parallelo): tre card, «Da rivedere», «Ultime simulazioni», riga «In sala quiz» che apre il pannello con codice e schede (rigenera con conferma); senza licenza: card «Assegna la licenza»;
  - **Fascicolo** (`ProfileFascicolo.tsx`): card in evidenza (voce da guardare, oppure «Dai il via»), «Dati» e «Documenti e firme», in fondo il via e «Blocca l'app»; la voce si apre nel pannello con il corpo di oggi (`EntryBody` esportato con `inPanel`); «Dai il via» e «Blocca l'app» usano i dialoghi della lista;
  - ogni scrittura aggiorna la riga in locale e poi rilegge in silenzio (niente skeleton, niente ricarica): provato su dev «Segna come pagata» → filtro «Da pagare 2→1», riga «Presente», e ritorno «Segna da pagare» → di nuovo 2, Panoramica «2 guide da pagare»; ritorno alla lista allo stesso scorrimento;
  - catture in `/tmp/hiro-anteprime/web-v2/allievi/fase5/`: Guide e guida aperta con dati di dev (allievo20); Fascicolo e Quiz con dati simulati nella cattura (sul DB di dev il Gestionale è spento e l'autoscuola di prova non ha sessioni quiz), mock in `fase5/mock/`.
- **Fase 5 su staging (20/12)**, approvata da Tiziano con le ombre: riquadro di caricamento del fascicolo bianco con bordo tratteggiato tenue, immagine su `#F7F7F7` (niente crema, `d46300a1`), pushato su `staging`; verificato con login (GET lista, profilo e quiz 200, `allievi/fase5/staging-*.png`).
- **Allievi v2 predefinita (20/12, Tiziano)**: stesso interruttore dell'Agenda v3, niente più `?v2=1`; consorzi e affiliate restano sulla pagina di prima, `?v2=0` la riapre. Commit `564c768f` su `staging` (ramo `chore/allievi-v2-default` da `origin/staging`, solo l'interruttore), verificato su staging.reglo.it senza parametri: lista nuova e scheda a pagina intera, console pulita (`allievi/default/staging-*.png`). Nel ramo, col merge di staging, la consorziata ridotta v2 resta dietro `?v2=1` finché Tiziano non la approva.
- **Fuori fase, Agenda v3 (20/12)**: nel pannello «Nuovo», passando da o verso «Guida» il segmentato si rimontava (Guida metteva titolo e segmentato sciolti, gli altri tipi dentro un frammento). Ora la testa è la stessa per tutti i tipi, l'indicatore si sposta al tocco e il modulo arriva in `startTransition` e sfuma. Prova `agenda-v3/tools/newseg.mjs` su dev e su staging: stesso nodo e indicatore che scorre in tutti e sei i passaggi. Su `staging` (`814165e9`, cherry-pick di `814165e9` del ramo).
- **Fase 6 fatta (20/12)**, tutto nel pannello unico del kit, niente dialoghi di oggi:
  - **Nuovo allievo** (`sheets.tsx`, `useNewStudent`): Nome e Cognome affiancati, «Accede con» Telefono/Email (segmentato), +39 come prefisso, «Avvisi delle guide su WhatsApp», patenti comuni più «Altre» in vista a parte, cambio, «Parte da» (solo con la teoria, REG-815: Teoria senza licenze = In attesa) e Istruttore in viste a parte; `?new=1` apre lo stesso foglio. Dopo l'aggiunta col telefono: passo **Benvenuto** («Marta Serra è dentro», messaggio, «Più tardi» / «Apri WhatsApp»);
  - **Nuovo percorso** (nella scheda, dal foglio Percorso; via `StartNewLicensePathDialog`): «Com'è finito il B» (il server lo chiede) con il numero di patente, patenti che si prendono dopo più «Altre», cambio, «Parte da», cosa si azzera e cosa resta in agenda (REG-835), CTA «Avvia il percorso A2»;
  - **Chiave di accesso** (via `InviteCodeDialog`): codice grande, codici per sede in chiaro (tocco = copia), riga «Chiavi degli istruttori», nota legale piccola, «Copia» e «Scarica i QR in PDF»; dati precaricati al passaggio sul «···»;
  - **Ex allievo** (via `FormerStudentPanel`): testata, card «N guide da pagare» con «Segna come pagate», righe (Motivo, Patente, Iscritto dal, Guide fatte ›, Nome ›), guide per mese con Da pagare/Tutte, guida singola, assegna nome; precaricato al passaggio sulla riga;
  - **Blocco di massa**: c'era già dalla fase 3 (data col `DatePickerInput` del kit, non nativo);
  - **Consorziata ridotta** (`AffiliateProfile.tsx`, GET `/api/autoscuole/students/affiliate`): stessa lista (Pratica/Patentati, niente barra delle ore senza obbligo) e scheda a pagina intera con Percorso (Patente, Fase, Guide col consorzio) e Contatti; Nuovo allievo solo col telefono;
  - scostamenti dalle anteprime, voluti: niente «Motivo» nel blocco di massa (l'azione non lo prende); l'ex allievo mostra le guide da pagare, non gli euro (il dato non c'è); nel nuovo percorso niente interruttore dei crediti (restano sempre all'allievo); i codici per sede in chiaro e non dietro «Mostra»;
  - catture in `/tmp/hiro-anteprime/web-v2/allievi/fase6/` a 1440 e 390. Dati di dev: nuovo allievo, chiave, selezione, blocco di massa, nuovo percorso (allievo20). Dati **simulati** (forzature locali mai committate, `forzature-f6.patch`, e GET intercettate nella cattura): benvenuto, ex allievo (Federico Rinaldi e altri finti), consorziata (allievi di dev mostrati come consorziata);
  - provati su dev: apertura di ogni foglio, codice dell'invito in 1,3 s (subito se precaricato), console pulita; non provati per non sporcare il DB: creazione vera di un allievo e avvio vero di un percorso.
- **Fase 7 fatta (20/12)**:
  - controllo a 390 di lista, Nuovo allievo, scheda, fogli (Percorso, Nuovo percorso, Prenotazioni, Luoghi, Contatti, Documenti) e tab Guide/Quiz: niente scorrimento orizzontale né elementi fuori schermo, niente da correggere (`allievi/fase7/`, dati di dev);
  - consorziata ridotta v2 PREDEFINITA (Tiziano, 20/12): `affiliateV2` senza `?v2=1`, `?v2=0` riapre la vecchia;
  - e2e `tests/e2e/allievi-v2.auth.spec.ts` (sola lettura: lista → ricerca → scheda → Guide → ritorno; Nuovo allievo; Chiave di accesso): 3/3 su dev e su staging. Lo smoke `autoscuole-smoke.spec.ts` apre la pagina di prima con `?v2=0`;
  - doc `docs/features/allievi-v2.md`, righe in `docs/INDEX.md` e `docs/impact-map.md`.
- **Fasi 6 e 7 su staging (20/12)**: merge di `origin/staging` (già allineato), push avanti veloce `d7307aa4` su `staging` e su `origin/feat/web-ui-v2`, niente migrazioni; deploy Vercel `success`; verificato con login: lista nuova e scheda a pagina intera senza parametri, console pulita; catture `allievi/stg-f6-{nuovo-allievo,chiave,nuovo-percorso}-1440.png` (dati di staging). La vista della consorziata su staging non è stata guardata (nessun account consorziata nella sessione).
- **In corso**: niente. Piano chiuso salvo i punti aperti.
- **Prossimo passo**: piano 004 Impostazioni (`plans/ui/004-impostazioni-v2.md`). Prod solo con l'ok.
- **File toccati**: questo piano; fase 7: `AutoscuoleTabsPage.tsx`, `tests/e2e/allievi-v2.auth.spec.ts`, `tests/e2e/autoscuole-smoke.spec.ts`, `docs/features/allievi-v2.md`, `docs/INDEX.md`, `docs/impact-map.md`; fase 3 come sopra; fase 4: `components/students-v2/` (`StudentProfile.tsx`, `profile-model.ts`, `profile-cache.ts`, `profile.module.css`, `views.tsx`, `StudentsV2Page.tsx`, `model.ts`), `app/api/autoscuole/students/[id]/profile/route.ts`, `app/api/autoscuole/students/bootstrap/route.ts`, `lib/actions/autoscuole.actions.ts` (`getDecidedLateCancellations`), `components/agenda-v3/AgendaV3Page.tsx` (`newFor`), `AutoscuoleTabsPage.tsx` (ponte); `lib/actions/autoscuola-locations.actions.ts` (fix Decimal); fase 5: `components/students-v2/` (`ProfileGuides.tsx`, `ProfileQuiz.tsx`, `ProfileFascicolo.tsx`, `tabs.module.css`, `StudentProfile.tsx`, `StudentsV2Page.tsx`), `app/api/autoscuole/students/[id]/quiz/route.ts`, `components/agenda-v3/DetailPanel.tsx` (export `PresenceSeg`, `CancelSheet`), `components/pages/Autoscuole/fascicolo/FascicoloEntryDialog.tsx` (`EntryBody` esportato, `inPanel`), `AutoscuoleTabsPage.tsx` (niente più `&pane` verso la scheda di oggi); fase 6: `components/students-v2/` (`sheets.tsx`, `AffiliateProfile.tsx`, `StudentProfile.tsx`, `StudentsV2Page.tsx`, `views.tsx`, `model.ts`, `students-cache.ts`, `students.module.css`), `app/api/autoscuole/students/affiliate/route.ts`, `app/api/autoscuole/students/bootstrap/route.ts`, `AutoscuoleTabsPage.tsx`; fuori fase: `components/agenda-v3/NewPanel.tsx`, `components/pages/Autoscuole/fascicolo/FascicoloEntryDialog.tsx`.
