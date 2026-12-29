# Portale dell'Automobilista — collegamento in sola lettura (REG-882, REG-983)

Reglo entra nel Portale dell'Automobilista (www.ilportaledellautomobilista.it) con le credenziali dell'autoscuola e **legge soltanto**. Solo a modulo Gestionale acceso, solo il titolare. Piano: `~/Developer/reglo/plans/gestionale/011-roadmap-portale.md`; informativa per il legale: `012-informativa-portale.md`; scrittura (solo piano): `013-scrittura-portale.md`.

## Regole fisse
- **Solo lettura.** La rete del lettore lascia passare GET/HEAD; POST ammessi: login (una volta, armato prima del clic), sensore del firewall (`/<uuid>` del dominio del Portale), passaggio SSO `DispatcherEntry_executeDispatch` (una volta per apertura di un'applicazione, se chi esplora lo concede). Tutto il resto è bloccato e annotato.
- **Un login per giro**, nessun retry; al primo 403/challenge del firewall ci si ferma (`firewall-blocked`, non conta come credenziali errate). Credenziali respinte → `lastCheckOk=false` e il lettore non riparte finché il titolare non risalva.
- **Consenso prima di tutto (REG-983)**: senza consenso attivo (versione corrente del testo) niente salvataggio credenziali e il lettore rifiuta. La revoca cancella credenziali e dati letti nella stessa transazione.
- **PIN dell'utenza (dal 22/12, regola di Tiziano): mai nel DB, in file, log o output.** In locale sta solo nel Portachiavi di macOS (servizio `reglo-portale-pin-reg882`); il lettore lo riceve da `pinProvider` al momento dell'invio del form PIN e non lo conserva. Un solo invio del form PIN per app, POST ammesso solo verso l'action di quel form.
- **Stop espliciti (O1):** dopo login e PIN si aspetta fino a 90 s (`AUTH_WAIT_MS`); `credentials-rejected`, `account-locked`, `password-expired`, `login-timeout`, `pin-rejected`, `pin-locked`, `pin-timeout` → `lastCheckOk=false` e nessun nuovo tentativo (`lib/portale/login-outcome.ts`).
- **Dati dell'autoscuola pilota mai su dev/staging:** la lettura col PIN resta in memoria (`lib/portale/reading/collect.ts` → riepilogo di soli numeri); `applyPortaleReading` rifiuta senza `PORTALE_APPLY_READING=1`. La ricognizione esporta solo la struttura mascherata (`lib/portale/structure.ts`: etichette, nomi dei campi, righe contate, forma dei valori).
- Password (e PIN, se un giorno lo si salverà): AES-256-GCM con `PORTALE_CREDENTIALS_KEY` (env, mai committata), mai nei log, mai verso il client.

## File
| File | Ruolo |
|---|---|
| `prisma/schema.prisma` (`PortaleCredential`, `PortaleConsent`) | Credenziali cifrate + ultimo esito + `snapshot`/`snapshotAt`; storico dei consensi |
| `lib/portale/credentials.ts` | Cifratura, stato per il client (con `consent`), `recordPortaleCheck`, `recordPortaleSnapshot` |
| `lib/portale/consent.ts`, `lib/portale/consent-text.ts` | Consenso attivo/accetta/revoca; testo versionato (fonte unica, copia in plans/012) |
| `lib/portale/snapshot.ts` | Tipo della lettura: uffici, avvisi, `sections` (pratiche/foglio rosa/esami, dietro il PIN) |
| `lib/portale/reader.ts` | Lettore Playwright headless (profilo persistente, UA normale), `dry-run` / `login`, `afterLogin` |
| `lib/actions/portale.actions.ts` | Salva/togli credenziali, accetta/revoca consenso (solo titolare, Gestionale acceso) |
| `app/api/autoscuole/portale/route.ts` | GET stato (mai segreti) |
| `components/pages/Autoscuole/PortaleSettingsPane.tsx` | Impostazioni › Portale: consenso → credenziali → vista (card PIN, Accesso, Uffici, sezioni lette) |
| `scripts/gestionale/reg882-*.ts` | Solo locale: login, esplorazione, lettura salvata su dev, Gestionale acceso su dev; `reg882-catture-pratica.mjs` catture della pratica |
| `prisma/schema.prisma` (`PortaleConfig`, `PortaleSubmission`, `AutoscuolaInstructor.firstName/lastName`, `AutoscuolaVehicle.insuranceExpiresAt/revisionExpiresAt`) | Piano 014: codici dell'autoscuola, registro degli invii (vuoto finché non c'è un invio), dati per le esercitazioni |
| `lib/portale/config-rules.ts` (puro), `lib/portale/config.ts` | Codici dell'autoscuola: formati dai WSDL (ufficio 2, operatore 4, CIA `X999`, provincia sigla), modo di pagamento; `savePortaleConfigAction` |
| `lib/portale/preview.ts` (puro) | Forma comune delle anteprime (`PortalePreview`: gruppi, campi, righe di ciò che manca, invio spento) e aiuti condivisi |
| `lib/portale/driving-lessons/build.ts`, `lib/portale/exam-booking/build.ts` (puri) | Esercitazioni di guida (`inserimentoEsercitazioniGuida`, ore obbligatorie B: 4 extraurbane, 1 autostrada, 1 notturna) e prenotazione dell'esame (teoria senza foglio rosa, guida con; requisiti: richiesta attiva, foglio rosa valido, 6 guide, un mese dal foglio rosa) |
| `components/pages/Autoscuole/instructors-v2/DataTab.tsx`, `vehicles-v2/VehicleDetails.tsx` | Scheda «Dati» dell'istruttore (nome e cognome, solo col Gestionale) e riga «Scadenze» del veicolo |
| `lib/portale/exam-request/build.ts` (puro), `load.ts` | Richiesta d'esame dal fascicolo, campo per campo come andrà sul Portale (WSDL `DatiRichiestaEsameInserimento*`), controllo «pronto per il Portale», invio sempre spento in questo lotto |
| `app/api/students/[studentUserId]/portale-pratica/route.ts` | GET della richiesta d'esame (segreteria, Gestionale acceso) |
| `components/students-v2/ProfilePortalePratica.tsx`, `pratica.module.css` | Allievi v2 › Fascicolo: «Pratica sul Portale» (card, righe di ciò che manca, anteprima con «Invia al Portale» spento) |
| `lib/portale/login-outcome.ts` (puro) | Classifica il testo dopo login/PIN: credenziali errate, utenza bloccata, password scaduta, PIN errato/bloccato |
| `lib/portale/structure.ts` (puro) | Struttura delle pagine senza dati personali (W0) |
| `lib/portale/reading/collect.ts` (puro) | Tabelle → lettura in memoria → riepilogo di numeri |
| `scripts/gestionale/reg882-portale-w0.ts` | Ricognizione W0: un login, PIN dal Portachiavi, solo GET sicuri, esce solo struttura e numeri |
| `tests/helpers/portale/portale-finto.ts`, `tests/integration/portale/reader-finto.test.ts` | Portale finto locale (REG-987) e lettore provato contro di lui: login, PIN, firewall, errori, POST bloccati |
| `lib/portale/submit/target.ts` (puro) | Unica destinazione degli invii: `PORTALE_FINTO_ORIGIN` su `http://127.0.0.1:<porta>`, mai in produzione/Vercel, dominio vero rifiutato |
| `lib/portale/submit/run.ts`, `hash.ts`, `view.ts` (puro), `state.ts` | Giro d'invio sul Portale finto (accesso, form, controllo dei valori, conferma, ricevuta), «Cerca sul Portale» dopo un esito incerto, frasi e passi per la UI, bottone acceso solo col Portale finto |
| `app/api/students/[studentUserId]/portale-pratica/{invio,verifica,ricevuta}/route.ts` | Avvio dell'invio (solo titolare, uno alla volta per autoscuola, 409 senza Portale finto), ricerca dopo esito incerto, cattura della ricevuta finta |
| `scripts/gestionale/portale-finto.ts`, `reg882-dati-invio.ts`, `reg882-catture-invio.mjs` | Portale finto su :3883, dati di prova su «Fascicolo Prova» (seed/reset/cleanup), prova dalla UI dei 4 esiti con catture |
| `lib/portale/reading/parse.ts` (puro), `map.ts` (puro), `apply.ts` | Lettore col PIN: tabelle estratte dalla pagina (`TABLE_EXTRACTOR`) → richieste, fogli rosa, esercitazioni, prenotazioni; abbinamento alle pratiche (marca → CF → nome unico); `applyPortaleReading` scrive pratiche e `snapshot.sections`. Colonne sanitarie mai lette |

## Pratica sul Portale (piano 014, lotto pre-PIN)
- Nella tab Fascicolo di Allievi v2, sotto «Dati» e «Documenti e firme»: card «Richiesta d'esame · Patente X» con stato e campi compilati, poi una riga per ogni cosa che manca (prima ciò che blocca; si apre la voce del fascicolo o le Impostazioni › Portale).
- L'anteprima mostra i gruppi Pratica, Richiedente, Residenza, Certificato medico, Patente e «Controlli di Reglo» (documento d'identità: non va sul Portale). Strada: con protocollo del certificato medico = `…CertificatoMedico…` (solo CF + protocollo + codici + categorie + residenza), senza = strada completa (servono codice del medico e validità, che oggi non raccogliamo).
- «Invia al Portale» è spento e dice perché, tranne in locale col Portale finto acceso (`PORTALE_FINTO_ORIGIN`): lì parte il flusso d'invio (vedi sotto). Mai verso il Portale vero.
- Tre pratiche nella stessa sezione (GET `portale-pratica` → `{ previews }`): richiesta d'esame, esercitazioni di guida (solo B), prenotazione dell'esame. Protagonista la prima non fatta e già a questo passo (card + righe); le altre in righe calme. Stesso foglio per tutte.
- Le righe «Impostazioni» portano a `?tab=settings&pane=portale&sub=codici` (pannello dei codici aperto, anche prima del consenso: i codici non sono credenziali), `pane=instructors`, `pane=vehicles`.
- Dati di prova su dev: `scripts/gestionale/reg882-dati-guide.ts seed|cleanup` (istruttore, veicolo, foglio rosa e 5 guide per Giulia in «Fascicolo Prova»).
- Le etichette sono quelle dei WSDL (🟡): si tarano in W0 sul form vero.
- Test: `tests/unit/portale/{config-rules,exam-request,reading}.test.ts`, fixture finte in `tests/unit/portale/fixtures/`.

## Invio nel fascicolo (piano 013 I1–I4, SOLO Portale finto)
- Registro `PortaleSubmission` (migrazione additiva `20261222180000_reg882_portale_submission_steps`, finora solo dev): `pending` → `sent` | `rejected` | `unknown` | `stopped`; `void` = verificato non arrivato. `unknown` non si rimanda mai da solo.
- Foglio della pratica con 8 stati (tavola approvata da Hiro per il locale, ok finale di Tiziano al rientro): pronta col costo accanto al bottone, conferma in una finestra sopra il foglio, invio in corso coi passi veri (lettura ogni 0,7 s, si può chiudere), ricevuta, «Da correggere» (testo del Portale + frase nostra + campo), «Invio da verificare» + «Cerca sul Portale», «Accesso al Portale fermo». Cambio di stato = dissolvenza del solo contenuto (180 ms); tre puntini sul bottone occupato.
- Un rifiuto o un fermo valgono finché non cambiano i dati della pratica (impronta `dataHash`).
- Prova in locale: `PORTALE_FINTO_ORIGIN=http://127.0.0.1:3883` sul dev server + `scripts/gestionale/portale-finto.ts`, scenari con `POST /__scenario` (`submit: ok|reject|hang`, `pin: wrong`, `delay`).
- Kit: `.sheetWrap` con colonna `minmax(0, 1fr)`, così i fogli larghi (760) si stringono a 390 px.
- Test: `tests/unit/portale/{submit-view,submit-state}.test.ts`, `tests/integration/portale/submit-finto.test.ts`.

## Stato (22/12/2026)
- W0 ferma: due giri senza PIN inviato (16:58 timeout ricaricando la home dopo un login riuscito; 17:15 nessuna risposta al login entro 45 s). `lastCheckOk=false` lasciato così finché Tiziano non verifica l'utenza dal browser. Lo snapshot del 21/12 è stato cancellato da dev.
- Offline fatti O1 (stop espliciti, 90 s), O2 (Portale finto), O3 (lettura in memoria). Invio nel fascicolo I1–I3 fatto contro il Portale finto (sopra); tavola in `/tmp/hiro-anteprime/reg-882/invio/`.

## Stato (21/12/2026)
- Login riuscito su «Reglo srl» (dev). Senza PIN si leggono solo utenza, uffici di Torino e avvisi della Motorizzazione (nessuno). Pratiche ed esami chiedono il PIN (pagina «SSO - Pin Validation»).
- Il lettore non scrive ancora `snapshot` da solo: la lettura del 21/12 è stata salvata con `reg882-snapshot-dev.ts`. Col PIN il lettore riempirà `sections`.
- Migrazioni: `20261221120000_reg882_portale_credential`, `20261221200000_reg882_portale_snapshot`, `20261221210000_reg983_portale_consent`, `20261222000000_reg882_portale_pre_pin` (solo dev).
- Il lettore col PIN ha parser e mappatura pronti (`lib/portale/reading/*`), ma non è ancora agganciato al giro in `reader.ts`: si aggancia in W0 dopo aver visto le pagine vere.
- Bozza dell'informativa v2 «lettura e scrittura»: `plans/gestionale/012b-informativa-portale-v2.md`, non attiva.

## Orario dei login (23/12)

Login al Portale **solo di giorno** (8-20, ora di Roma), mai di notte: alle 1:50 del 23/12 il Portale rispondeva «Unknown LDAP exception» anche dal browser, mentre alle 10:42 la stessa utenza entrava. Il timeout del 22/12 pomeriggio era quasi certamente un Portale lento, non un problema dell'utenza. `scripts/gestionale/reg882-portale-w0.ts` si rifiuta di partire fuori orario. Prima di un login dal robot, il titolare deve essere uscito dalla sua sessione nel browser (mai due accessi insieme).

## W0 del 23/12 (primo accesso col PIN): cosa si sa

- **Sedute d'esame SUPE** (`/prenotazione/disponibilitaSessioneEsameEP/Read_initDiniego.action`, GET): tabella di 19 colonne, intestazioni vere in `tests/unit/portale/fixtures/portale-tables.ts` (`SEDUTE_ESAME`, valori inventati). Le legge `parseExamSessions` (`lib/portale/reading/parse.ts`): data, limite di prenotazione, esame, ufficio, posti e posti dell'autoscuola («Aut.»). Nessuna persona dentro. «F.O» e la colonna a due lettere senza nome restano da capire (🟡).
- **Liste con persone in SUPE** («Situazione Candidati», «Pren. Esame da Candidato»): la pagina si apre in GET ma la lista arriva solo con un **POST di ricerca** (form Struts con token anti-doppio-invio, bottone `action:ReadSituazioneCandidati_pagingSituazioneCandidati` / `action:Read_paging`). Il lettore oggi blocca ogni POST: serve un permesso puntuale per quei due.
- **«Richiesta patenti»**: dopo il PIN `index.jsp` diceva «momentaneamente non disponibile»; form e liste ancora sconosciuti.
- **403** su `Read_initActionSessioniQuizInterne.action` (sedute quiz in sede): probabile servizio non abilitato per l'autoscuola; da non aprire più.

## Percorso fisso di lettura (23/12, approvato da Hiro; sostituisce il W0)

`lib/portale/reading/percorso.ts` (`runPercorsoLettura`), lanciato da `scripts/gestionale/reg882-portale-percorso.ts --out <tmp> [--origin <Portale finto>]`. Un login, poi solo queste pagine in quest'ordine: «Richiesta patenti» (solo la pagina d'ingresso dopo il PIN; «non disponibile» = saltata) → SUPE menu → sedute d'esame (GET) → «Situazione Candidati» (GET + UN POST «Ricerca», date: oggi → +60 giorni) → «Pren. Esame da Candidato» (GET + UN POST «Ricerca candidato», solo date) → «Verbali aperti/svolti» del conseguimento (GET).
- **Paletti:** a ogni pagina origine e percorso d'arrivo devono essere esattamente quelli attesi, altrimenti stop. Le pagine SUPE si aprono solo se la pagina precedente ha un link con href esatto. Per «Accesso ai servizi» e le voci delle due app si controlla il testo esatto della voce e l'origine del Portale; la pagina d'arrivo dell'app deve essere esattamente `index.jsp` / `LoadMenu_execute.action`.
- **POST di ricerca:** il lettore li fa passare con `armSearch` solo verso l'azione esatta, come navigazione, e solo se nel corpo c'è un unico bottone `action:…` uguale a quello atteso e di tipo `action:Read…_paging…` (`SEARCH_SUBMIT`). Ogni altro POST resta bloccato.
- **Punto 6:** se dopo «Ricerca candidato» compaiono bottoni, selezioni o form nuovi (es. «Prenota») non si toccano e il percorso finisce lì (`chiuso-al-6`).
- Prove: `tests/integration/portale/percorso-finto.test.ts` contro il Portale finto, che ora ha le pagine SUPE con i percorsi veri e gli scenari `supe: ok | booking | redirect | patenti-down`.

## W1 sedute d'esame (23/12, offline sulla struttura salvata)

- **Colonne** (forme reali del 23/12, 200 righe): «Data Ses.» e «Limite Pren.» `gg/mm/aaaa`; «Esame» una parola (tutte di guida); «F.O» una lettera; «Ufficio Prov.» sigla; «Loc.» codice numerico; «Aula», «Turni», «Esam.» numeri; «Cand. Poss.»/«Cand. Pren.» e «Cand. Poss. Aut.»/«Cand. Pren. Aut.» numeri (Aut. = autoscuola, 🟡); «Desc. Località» indirizzo della sede; «Stato» una parola. Non si leggono: selezione, icona, colonna a due lettere senza nome, «Turno per assenti» (sempre vuoto).
- **Mappatura:** `parseExamSessions` → `sessionsSection` (`lib/portale/reading/map.ts`): «Guida · 12/01/2027», sotto «3 posti liberi per l'autoscuola su 4 · prenotabile fino al 05/01 · sede». Le sedute non toccano le pratiche. Non ancora nella vista: serve una tavola (200 righe).
- **Da confermare nel giro di domani** (riepilogo `examSessionStatuses`, `examSessionFo`, `examSessionsRange` + controllo paginazione del passo 4): valori di «Stato» e «F.O», se 200 è un limite di pagina, significato delle colonne «Aut.».

## Worker del Portale (piano 013, «Worker del Portale sempre acceso»; SOLO Portale finto, niente deploy)
- **Fase 1 (164f9260):** `lib/portale/worker/server.ts` (endpoint interno a token `PORTALE_WORKER_TOKEN`: `/salute`, `/stato`, `/salute/portale`, `/lavori`, `/sessioni/:id/riparti`) e `lib/portale/worker/runtime.ts` (una `PortaleSession` con la sua coda per autoscuola; PIN dal segreto cifrato solo per la durata del lavoro). Test `tests/integration/portale/worker-finto.test.ts`.
- **Fase 2 (sessione cifrata):** `lib/portale/worker/session-store.ts`. Cookie e storage della sessione fuori dalla memoria del worker esistono SOLO cifrati: AES-256-GCM con `PORTALE_SESSION_KEY` (32 byte base64, diversa da `PORTALE_CREDENTIALS_KEY`, il worker non parte se sono uguali o se manca), AAD = autoscuola (uno stato copiato su un'altra autoscuola non si apre), IV nuovo a ogni salvataggio. Scadenza 12 h (`PORTALE_SESSION_MAX_AGE_MIN`): stato vecchio = cancellato. Stato illeggibile = nessuna sessione (il controllo nell'app decide se serve UN login). Backend scelto con `PORTALE_SESSION_STORE`:
  - `file` + `PORTALE_SESSION_DIR` (percorso assoluto, volume del worker): `<companyId>.sessione`, cartella 700, file 600, scrittura atomica;
  - `db`: tabella `PortaleSessionState` (una riga per autoscuola: `ciphertext`, `iv`, `tag`, `keyVersion`, `savedAt`), migrazione additiva `20261223200000_reg882_portale_session_state`, **applicata solo sul DB dev** (db execute + resolve), non su staging/prod.
  - Test: `tests/unit/portale/session-store.test.ts` (cifratura, chiavi, file, scadenza, DB con tabella finta) e in `worker-finto.test.ts` il riavvio del worker che riusa la sessione dal file cifrato senza login (e con un'altra chiave fa UN login). Andata e ritorno sulla tabella vera del DB dev con uno stato finto, riga cancellata subito.
- **Fase 3 (contenitore e avvio):** `lib/portale/worker/main.ts` (`startPortaleWorkerFromEnv`: controlla TUTTE le variabili prima di accendere il server, poi endpoint + runtime; `close()` chiude server, sessioni e browser; `closeOnSignals` per SIGTERM/SIGINT) e `scripts/portale-worker/avvio.ts` (punto d'ingresso). `pnpm worker:portale:build` lo impacchetta con esbuild in `dist/portale-worker/avvio.cjs` (il nostro codice dentro, i pacchetti npm fuori, `server-only` vuoto; `dist/portale-worker/` è in .gitignore); `pnpm worker:portale:start` lo lancia con Node. Contenitore: `docker/portale-worker/Dockerfile` (immagine ufficiale `mcr.microsoft.com/playwright:v1.58.2-noble`, versione legata a `@playwright/test` del lockfile; utente `pwuser`; HEALTHCHECK su `/salute`; `CMD node …` così SIGTERM arriva al worker) con le esclusioni in `docker/portale-worker/Dockerfile.dockerignore`; build dalla radice: `docker build -f docker/portale-worker/Dockerfile .`. **⚠️ Il Dockerfile non è MAI stato costruito** (sul Mac Docker non c'è, per scelta): si prova al primo deploy.
  - **Variabili del worker:** `PORTALE_WORKER_TOKEN` (≥ 32 caratteri, uguale in Reglo), `PORTALE_SESSION_KEY`, `PORTALE_SESSION_STORE` (`file`|`db`), `PORTALE_SESSION_DIR` (con `file`: volume scrivibile da `pwuser`), `PORTALE_SESSION_MAX_AGE_MIN` (facoltativa, 720), `PORTALE_CREDENTIALS_KEY` + `DATABASE_URL` (stato e PIN dell'autoscuola, cifrati come li salva Reglo), `PORT` (8080), `HOST` (0.0.0.0). `PORTALE_ORIGIN` solo per il Portale finto: accetta solo `http://` di loopback, altrimenti il worker non parte. Variabile sbagliata = uscita con codice 1 e una riga che dice quale.
  - **Prova:** `scripts/portale-worker/prova-finto.ts` (solo Portale finto): lettura con la funzione d'avvio (UN login, sessione cifrata su file), poi il PACCHETTO lanciato con `node` sulla stessa cartella e chiave: `/salute`, 401 senza token, controllo nell'app «viva/entrata» e lavoro «controllo» senza login nuovi, SIGTERM → codice 0, log senza PIN/password/token/chiave; 8 casi di variabili sbagliate → codice 1 sulla variabile giusta. Test `tests/unit/portale/worker-main.test.ts`.
- **Fase 4 (lato Reglo, solo Portale finto):** `lib/portale/worker/client.ts` (server-only; `portaleWorkerConfig`: worker acceso solo con `PORTALE_WORKER_URL` + `PORTALE_WORKER_TOKEN` ≥ 32, URL `https`, `http` solo loopback e mai su Vercel/staging/prod; configurazione sbagliata = worker ignorato con un avviso nel log; `enqueue`, `job`, `closeSession`, timeout 8 s, nessun secondo tentativo). **Senza le due variabili Reglo si comporta come prima.**
  - **«Aggiorna dal Portale»** (sezione Sedute d'esame): `POST /api/autoscuole/portale/aggiorna` (Gestionale acceso; con worker + credenziali + consenso mette in coda UNA «lettura» e ridà l'id, altrimenti `coda: false` e la pagina rilegge l'ultima lettura salvata) e `GET /api/autoscuole/portale/aggiorna/[id]` (solo stato e fine, mai l'esito; lavoro di un'altra autoscuola = 404). La pagina aspetta la fine (tre puntini sul bottone, controllo ogni 1,5 s, al massimo 5 minuti) e poi rilegge le sedute; errore = un toast. **La lettura non scrive ancora `examSessions`**: resta spento `PORTALE_APPLY_READING`, decisione a parte.
  - **Worker:** stesso lavoro della stessa autoscuola già in coda o in corso = stesso id (`giaInCoda`); due «letture» della stessa autoscuola almeno a `PORTALE_LETTURA_INTERVALLO_MIN` (predefinita 15) l'una dall'altra, altrimenti 429 con `riprovaTraSec`; `POST /sessioni/:companyId/chiudi` chiude la sessione e cancella lo stato salvato (file o DB). Prima di ogni lavoro il worker ricontrolla consenso e credenziali: se mancano chiude e cancella senza toccare il Portale.
  - **Revoca / «Togli credenziali»** (`portale.actions.ts`): dopo la cancellazione nel DB, `closePortaleWorkerSession` dice al worker di chiudere; se il worker non risponde l'azione riesce lo stesso (avviso nel log) e ci pensa il controllo prima del lavoro successivo.
  - **Prova:** test `tests/unit/portale/worker-client.test.ts`, `tests/unit/portale/aggiorna-route.test.ts`, `tests/integration/portale/worker-finto.test.ts` (doppioni, intervallo, chiudi, consenso revocato). Prova dalla UI con `scripts/gestionale/reg882-worker-cattura.mjs`: dev :3882 → pacchetto del worker :8090 (store `file`, DB dev) → Portale finto :3883, dati FINTI su «Fascicolo Prova» con `scripts/gestionale/reg882-worker-prova.ts seed|cleanup`.

## Bot del Portale (piani 015 e 016; SOLO Portale finto, niente login automatici sul vero)
Regole per chi ci lavora: `lib/portale/CLAUDE.md`. La tabella di copertura ricognizione → codice è nel piano `plans/gestionale/016-bot-allineato-alle-ricognizioni.md`.

| File | Ruolo |
|---|---|
| `lib/portale/bot/regole.ts` (puro) | Tasti, link e invii vietati; invii ammessi per nome (`INVII_DEL_BOT`); «nessun dato»; pagina «non è momentaneamente disponibile»; date del Portale; finestre di 7 giorni |
| `lib/portale/bot/esiti.ts` (puro) | **Catalogo unico** degli esiti (`CodiceEsito`), con causa e azione per chi chiama; esiti del login e del PIN; messaggi noti del Portale |
| `lib/portale/bot/escalation.ts` | `BotEscalation`: contesto e cattura MASCHERATA per l'agente supervisore |
| `lib/portale/bot/messaggi.ts` (puro) | Riscontro all'utente per ogni esito (non ancora collegato a schermate) |
| `lib/portale/bot/pagina.ts`, `ingresso.ts` | Clic, campi, tabelle, messaggi e controlli di ogni pagina; area riservata, ingresso nelle app col PIN, rientro una volta se l'app scade |
| `lib/portale/bot/esegui.ts` | `eseguiFlussoBot`: un flusso sulla sessione persistente, esito tipizzato con `azione`, `escalation` e `avvisi` |
| `lib/portale/bot/flussi/servizi.ts` | P0: mappa dei servizi e Info collegamento |
| `lib/portale/bot/flussi/pagamenti.ts` | P1: Verifica Pagamenti, I miei pagamenti (finestre di 7 giorni), IUV Disaggregati |
| `lib/portale/bot/flussi/supe.ts` | P2/P3: Situazione Candidati, Sessioni Approvate e dettaglio, Sessioni Quiz Interne, Guide - Orali - Scritti, Pren. Esame da Candidato (5 chiavi), verbali del candidato, anteprima della prenotazione fermata prima di «Conferma» |
| `lib/portale/bot/flussi/pratica.ts` | P4/P6: Richiesta Esame → Gestione (Marca Operativa, Patente, Codice Fiscale, con Stato Richiesta), dettaglio della pratica senza dati medici, foto e firma, Prenotazione → Gestione, Esercitazioni di Guida |
| `lib/portale/bot/flussi/verbali.ts` | P7: Verbali Svolti - Cons. |
| `tests/helpers/portale/portale-finto-bot.ts` | Pagine finte con etichette, percorsi e nomi dei bottoni del vero; trappole di scrittura in `scritture` |
| `tests/integration/portale/bot-finto.test.ts`, `tests/unit/portale/bot-*.test.ts` | Prove sul finto per ogni flusso, ogni esito e l'escalation |

- **Esiti.** Ogni stop è un `CodiceEsito`:
  - guasti del Portale (`portale-non-disponibile`, `sistema`, `dettaglio-non-aperto`): si riprova dopo, le credenziali restano intatte;
  - credenziali, utenza e PIN: stop finché il titolare non interviene;
  - `blocco` (403): stop di tutto;
  - errori nostri (`criteri-insufficienti`, `finestra-troppo-lunga`, `vietato`);
  - `non-prenotabile`: è un dato, non un errore;
  - all'agente: `escalation`, `captcha`, `login` dal motivo sconosciuto.
- **Escalation.** Pagina, messaggio o tabella mai visti fermano il bot. La `BotEscalation` contiene:
  - flusso, motivo e passi mascherati (anche le parole in maiuscolo fuori dal vocabolario del Portale);
  - percorso, titoli e struttura;
  - cattura PNG con la pagina coperta, solo in memoria.
  Consegna con `onEscalation`, senza nessun nuovo tentativo.
- **Da ricognire sul vero.** Righe di Sessioni Quiz Interne, Guide - Orali - Scritti ed Esercitazioni di Guida: sul vero si sono viste solo vuote, quindi una tabella piena va all'agente. Gli altri punti aperti stanno nel piano 016.

## Coda delle operazioni (piano 018, in costruzione)
Coda durevole **sopra** `PortaleSession`: decide *quando* si prova un'operazione (lettura o scrittura) e cosa fare dell'esito. Stato: Fase 3 (esecutore con letture e **scritture sicure**, scritture solo verso il Portale finto); interruttore generale = fase 4, UI = fase 5.
- **Modello**: `PortaleOperazione` (`prisma/schema.prisma`), additivo. Stati `in-coda | in-corso | fatta | da-verificare | da-sistemare | da-correggere | ferma | scaduta | annullata`. Chiave di unicità con indice unico parziale sugli stati attivi (migration `…_reg882_portale_operazione`): mai due operazioni attive con la stessa chiave.
- **Regole fisse** (`lib/portale/coda/`): `famiglie.ts` classifica ogni esito del catalogo (`bot/esiti.ts`) in A (Portale giù → riprogramma), B (403 → riprogramma + interruttore), C (credenziali → stop + avviso), D (errore nostro/dato → niente retry), E (esito previsto → finita); attese a scalare 5→5→10→15→30→60 (cap 60 min, 7 tentativi); orario 09:00–19:30; interruttore se **tutte** le autoscuole attive falliscono (pausa 15 min); urgenza (titolare o scrittura/scadenza<48 h); avvisi solo nel Gestionale; trasparenza = solo orario. `chiave.ts` calcola la chiave di unicità.
- **Registro** (`coda/repo.ts`): interfaccia `CodaRepo`, `prismaCodaRepo` (tabella) e `memoryCodaRepo` (prove, stesse regole dell'indice parziale). `prendi` è un passaggio condizionale `in-coda → in-corso`: due giri o due worker non prendono mai la stessa riga. Chiave occupata → `ChiaveOccupata`.
- **Esecutore** (`coda/esecutore.ts`, `createEsecutore`): `accoda` (operazioni uguali si fondono; una scrittura vuole allievo e `dataHash`, e un'altra scrittura della stessa pratica in volo con altri dati la blocca: `ScritturaInVolo`), `giro`, `annulla` (solo prima che parta), `segnaUrgente`, `recuperaInterrotte` (all'avvio le letture rimaste `in-corso` tornano in coda, le scritture vanno `da-verificare`). Un giro: avvisi «troppo a lungo» (2 h urgenti, 24 h altre, una volta); fuori orario niente; per autoscuola **una** operazione, urgenti prima, niente se ne ha una in corso o se l'ultima è partita da meno di 5 min (ritmo del vero); A → riprogrammata, oltre il tetto `ferma` + avviso, oltre la scadenza `scaduta`; B → anche le altre operazioni dell'account spostate allo stesso istante; C → `da-sistemare` + avviso, account fermo finché `PortaleCredential.updatedAt` non è più nuovo dello stop, poi riparte da solo con la scala da capo; D → `ferma` (mai un nuovo tentativo); E → `fatta`. Un'eccezione del tentativo = `escalation` (D).
- **Scritture** (piano 018 §3, fase 3): `Scrittore` (`hashAttuale`, `invia`, `verifica`) nell'esecutore. Regole fisse: (1) ogni tentativo dopo il primo comincia con una **verifica** sul Portale e, se la verifica non riesce, nessun invio; (2) prima di inviare si ricontrolla `dataHash` (cambiato o pratica sparita → `ferma` + avviso «dati cambiati»); (3) UN invio. Esiti dell'invio: `inviata` → fatta; `rifiutata` (EP…) → `da-correggere` + avviso; `incerta` (nessuna risposta dopo «Conferma», o un'eccezione a invio forse partito) → `da-verificare`, e da lì solo verifiche (scala, poi ogni ~60 min, nessun tetto, nessuna scadenza, non annullabile) finché la verifica non dice «non arrivata»; `non-partita` → come una lettura (famiglie). Verifica fallita su un'incerta: A/B → si riprova la verifica; C → `da-sistemare` (risalvate le credenziali si riparte dalla verifica); D → `ferma` + avviso «da verificare a mano». Pagamenti (`tipo = pagamento`): stessa verifica obbligatoria; incerto e non verificabile da 24 h (misurate dal primo tentativo) → resta `da-verificare` con UN avviso «pagamento sospeso» (nessun «troppo a lungo» al suo posto). Senza scrittore collegato le scritture in tabella si saltano intatte.
- **Invio e verifica sulla sessione** (`coda/scritture-finto.ts`, [FINTO]): flussi del bot sulla sessione unica (ingresso in «Richiesta patenti», modulo generico, `armSubmit` che sul dominio vero rifiuta sempre, «Cerca sul Portale» per codice fiscale). Dopo un'incerta la pagina appesa si lascia con una GET all'area riservata. Lo scrittore del runtime (`runtime.scrittore`) esiste solo con `origin` del finto e `datiScrittura`; nel worker (`main.ts`) oggi non è collegato: le scritture dalla coda non partono ancora da Reglo (collegamento a «Invia» con la UI, fase 5; pagine vere degli invii = W1).
- **Letture eseguibili** (`coda/letture.ts`): `servizi`, `sedute`, `situazione-candidati`, `verbali`, `pagamenti`, tutte flussi del bot (codici del catalogo). Parametri controllati **prima** di aprire la sessione (sbagliati = `vietato`, zero accessi al Portale). Non ancora: «Aggiorna dal Portale» (il percorso non dà ancora un codice del catalogo) e la ricerca della pratica.
- **Worker**: `runtime.eseguiOperazione` (consenso e credenziali ricontrollati, PIN solo per il tentativo); `PORTALE_CODA=on` accende i giri (`PORTALE_CODA_GIRO_SEC`, predefinita 60) sulla tabella; alla chiusura il tentativo in corso finisce prima di chiudere i browser. Su un tentativo deciso dalla coda (dopo un'attesa, o dopo le credenziali risalvate) la sessione ferma si riprende con `PortaleSession.riprendi()`: stesso browser, stessi cookie, nessun login lì.
- **Avvisi e risultato**: oggi `avvisa` e `onFatta` sono agganci (log); campanella del Gestionale e notifica «fatto dopo un'attesa» con la fase 5.
- **Prove**: `tests/unit/portale/coda-esecutore.test.ts`, `coda-scritture.test.ts`, `tests/integration/portale/coda-finto.test.ts`, `coda-scritture-finto.test.ts` (si contano le «Conferma» arrivate al finto: mai due per la stessa scrittura) (guasto → riprogrammata → riuscita, credenziali → stop e ripresa, messaggio ignoto → escalation, 403 → account fermo e ripresa).
- **Decisioni di prodotto**: `~/Developer/reglo/plans/gestionale/018-coda-operazioni-portale.md` §6.
