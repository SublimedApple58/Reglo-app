# Fascicolo web della segreteria (REG-865, REG-866, REG-868, REG-965)

La scheda «Fascicolo» del dettaglio allievo, la lista «Da fare», «Dai il via» (approvazione del fascicolo), «Chiedi di rifare» e, dal REG-965, il caricamento e la compilazione delle voci da parte della segreteria. Tutto dietro il modulo «Gestionale» ([gestionale-module.md](gestionale-module.md)): a modulo spento non c'è nessuna scheda, le route rispondono 403 e niente cambia. Solo titolare e admin.

Piano e decisioni: `plans/gestionale/reg-865-965-fascicolo-web.md`.

## Cosa vede la segreteria

- **Scheda «Fascicolo»** (`StudentFascicoloTab`, dentro il dettaglio allievo di `AutoscuoleStudentsPage`): una card in alto che dice una cosa sola (cosa c'è da confermare, cosa manca, oppure «Fascicolo completo» con «Dai il via»), poi tre gruppi di righe in sola lettura: dati, documenti, firme. Una riga si apre in una finestra (`FascicoloEntryDialog`) con immagini e campi.
- **«Da fare»** (`FascicoloTodoList`, in cima alla lista allievi): da dare il via, via in sospeso, da guardare, in scadenza, rimandate all'allievo.
- **«Dai il via»** (`GiveGoDialog`), anche per più allievi insieme.

## Lettura: una GET, una vista pura

| Cosa | Dove |
|---|---|
| `GET /api/students/{id}/fascicolo` → `{ fascicolo }` | `app/api/students/[studentUserId]/fascicolo/route.ts`. È una GET e non una server action: le action vanno in fila dietro a quelle della pagina, una GET parte subito |
| `GET /api/autoscuole/fascicolo-todo` → la lista «Da fare» | `app/api/autoscuole/fascicolo-todo/route.ts` |
| Query (una decina, qualunque sia il numero di allievi) | `lib/autoscuole/fascicolo/staff-rows.ts` (`fetchFascicoloRows`, `assembleStaffFascicolo`) |
| Immagini (URL firmati di 5 minuti) e nomi di chi ha confermato | `lib/autoscuole/fascicolo/load-staff-fascicolo.ts` (`loadStaffFascicolo`, `loadFascicoloTodo`, `loadGoReadiness`) |
| Vista, **file puro** | `lib/autoscuole/fascicolo/staff-view.ts` (`buildStaffFascicolo` → `StaffFascicolo`) |
| «Da fare», **file puro** | `lib/autoscuole/fascicolo/todo.ts` (`buildFascicoloTodo`) |

`StaffFascicolo` contiene: `lead` (la card), `sections` (le righe), `entries` (le finestre), `reviews` (da confermare, in ordine), `missing`, `sentBack`, `awaitingGo`, `studentPhase` e **`ready`**.

**`ready` = fascicolo completo**: niente da confermare, niente che manca, niente rimandato. È l'unica regola che decide se il via si può dare: la usano la card, «Da fare» e il server.

Dal REG-965 ogni voce ha la sua finestra **anche quando manca** (prima esisteva solo se l'allievo l'aveva caricata), con:
- `uploads`: gli spazi per le immagini (`slot`, `label`, `cta` «Carica» / «Sostituisci», `url`);
- `fields`: i campi, di tipo `text | date | place | country | choice | static`, su una griglia a 6 colonne (`cols`);
- voci di soli dati: `personal` («Dati anagrafici») e `residence` («Residenza»).

Le parole della card per ciò che manca: «Manca: x.», «Mancano: x, y.», «Manca anche: …». A fascicolo incompleto la card chiude con «Il via si dà a fascicolo completo.».

## Scritture

La finestra non scrive niente finché non si preme «Salva» (`fascicolo-save.ts`). Le scritture passano dalle route che usa anche l'app:

| Voce | Route |
|---|---|
| Dati anagrafici, residenza | `PATCH /api/students/{id}/personal-data` ([anagrafica-allievo.md](anagrafica-allievo.md)) |
| Documenti (immagini, numero, scadenza, conferma) | `PUT /api/students/{id}/documents/<voce>` ([documenti-allievo.md](documenti-allievo.md)) |
| Immagine di un documento **dal browser** (REG-965) | `POST /api/students/{id}/documents/uploads/file` |
| Certificato medico e ricevuta | `PUT /api/students/{id}/medical-certificate`, `…/medical-history`, documento `medical_receipt` ([certificato-medico.md](certificato-medico.md)) |
| Foto e firma (REG-965 anche la firma) | `POST /api/students/{id}/media/{photo\|signature}` ([student-photo-signature.md](student-photo-signature.md)) |
| Foto guardata, firma del genitore guardata, via | `lib/actions/autoscuole-fascicolo.actions.ts` (`verifyStudentPhoto`, `reviewGuardianSignature`, `approveStudentsDossier`) |
| «Chiedi di rifare» | `PUT` / `DELETE /api/students/{id}/redo/{target}` |

### Caricamento dal browser (REG-965)

L'app carica direttamente su R2 con l'URL firmato. Dal browser quel giro vorrebbe il CORS aperto sul bucket privato dei documenti, che resta chiuso: il file passa dal nostro server.

- `fascicolo-upload.ts`: accetta JPEG, PNG e WebP; sopra 3 MB l'immagine viene ridotta nel browser a JPEG con lato massimo 2400 px (`prepareImage`).
- `…/documents/uploads/file`: multipart, JPEG, PNG o WebP fino a 4 MB (limite del corpo su Vercel). Risponde `{ key }`; la chiave si collega al documento con la `PUT` di sempre.
- **Non accetta PDF né HEIC.** Se serviranno va aperto un altro giro di caricamento.

### Chi ha caricato

Migrazione additiva `20261210040000_reg965_uploaded_by`:

- `AutoscuolaDocument.frontUploadedById`, `backUploadedById`: scritti solo quando la chiave dell'immagine cambia davvero;
- `User.photoUploadedKey` / `photoUploadedById`, `User.signatureUploadedKey` / `signatureUploadedById`: l'autore vale solo se la chiave salvata è quella di adesso (`image`, `signatureKey`). Caricata per un'altra strada = autore sconosciuto.

Una foto caricata dalla segreteria è già verificata (`photoVerifiedKey`); nella scheda compare «Caricata dalla segreteria».

## Il cancello e «Dai il via» (REG-866, REG-965)

`lib/autoscuole/fascicolo/gate.ts`. Campi (migrazione `20261210030000_reg866_dossier_gate`): `CompanyMember.dossierGate` (`pending_review` | `approved` | null), `dossierApprovedAt`, `dossierApprovedById`; `AutoscuolaCase.enrolledAt` scritta all'approvazione.

- Chi **si registra dall'app** nasce «In attesa» con il cancello chiuso, qualunque sia «Chi si registra dall'app parte da». L'app non lo fa entrare nella home finché la segreteria non approva.
- Approvare e dare il via sono **un gesto solo**. L'impostazione decide la fase: Teoria o Foglio rosa → ci passa da solo; «In attesa» → la sceglie la segreteria (anche lasciarlo «In attesa»: approvato entra comunque nella home).
- Chi non è mai passato dal cancello (`dossierGate` null) non viene mai bloccato dall'app.
- **REG-872, allievi già iscritti all'accensione**: il cancello si **ricava** (`effectiveDossierGate`, `existing-students.ts`) dalla scelta dell'autoscuola. Con `skip` è sempre aperto (anche se un Primo accesso vecchio l'aveva chiuso). Con `dossier` è chiuso finché non c'è il via. Lo leggono la route dell'app, «Da fare», la scheda, «Dai il via» e il cambio fase. Le firme su carta valgono come fatte: contratto e, per i minorenni, firma del genitore. Vedi [allievi-gia-iscritti.md](allievi-gia-iscritti.md).

### Il via anche a fascicolo incompleto, e la revoca (REG-981)

Decisioni di Tiziano (17/12/2026), al posto della regola di REG-965 («il via solo a fascicolo completo»).

- **Server**: il via passa da tutte e tre le strade anche a fascicolo incompleto, e anche dopo una revoca:
  - `approveStudentsDossier` («Dai il via», singolo e in blocco): `loadGoReadiness` serve solo a scegliere la push. A fascicolo incompleto `fascicolo_approved` dice «Puoi entrare nell'app. Nel fascicolo manca ancora qualcosa: lo trovi in home.» con `data.incomplete: true`;
  - `updateStudentPhase` (cambio fase dal Riepilogo): apre il cancello senza leggere il fascicolo.
- **Revoca** (`revokeStudentDossierGo`, `revokeDossier` in `gate.ts`): cancello `pending_review`, approvazione svuotata, `dossierRevokedAt` / `dossierRevokedById` / `dossierRevokeNote` (facoltativa, max 300). Push `fascicolo_revoked` («L'autoscuola ha sospeso il tuo accesso: completa il fascicolo per rientrare.»). Solo a chi ha il via e il fascicolo attivo: non ai già iscritti con «Lasciali come sono» (REG-872). Restano fase, `enrolledAt` e guide prenotate. Al via successivo la revoca si svuota.
- **Vista della segreteria**: `StaffFascicolo.canRevoke` e `revoked` (`on`, `by`, `note`); in «Da fare» `sentBack[].canRevoke`.
- **App**: `GET /api/autoscuole/me/fascicolo` ha `access` (`waiting_go` / `inside` / `revoked`) e `outstanding` (`todo`, `redo`, `waiting`). Contratto: `plans/gestionale/reg-981-contratto-api.md`.
- **Pagina** (REG-981, Fase 3): «Dai il via» è acceso anche a fascicolo incompleto, solo dalla scheda (il dialog dice cosa manca, `goNote`); in «Da fare» il via in blocco resta per i soli completi e «Via in sospeso» apre il fascicolo. «Blocca app» (`BlockAppDialog`, revoca con nota) è un bottone secondario nella card della scheda e, da computer, nelle righe «In attesa dell'allievo»; solo se manca o è rimandato qualcosa (`canRevoke`, ricontrollato dal server). Dopo il blocco la card dice «App bloccata da Nome · data» con la nota. Con l'app bloccata il server rifiuta le nuove prenotazioni dell'allievo e, dal 17/12/2026, anche i quiz: avvio e risposte dall'app e dalla sala quiz, e l'accesso in sala col codice quiz (`APP_BLOCKED`, `lib/autoscuole/fascicolo/app-block.ts`; elenco degli endpoint nel contratto `plans/gestionale/reg-981-contratto-api.md` §6). Restano aperti il fascicolo, le guide già prenotate e le letture dei quiz (risultati, statistiche, teoria).
- Chi ha già una fase **la tiene** quando viene approvato (`keepsPhaseOnApproval`, in `gate-phase.ts`: file puro, lo importa anche il browser). Riceve la push `fascicolo_approved`, non un cambio fase.

### «Primo accesso» nel cancello (REG-965)

`lib/autoscuole/fascicolo/first-access-gate.ts`, chiamato da `POST /api/mobile/auth/first-access/complete` (dentro un try/catch: non blocca mai l'attivazione dell'account).

L'allievo **creato dalla segreteria** entra subito nell'app solo se, al primo accesso, il fascicolo è completo e caricato tutto dalla segreteria. Altrimenti il cancello si chiude (`pending_review`) e aspetta la conferma come chi si registra.

- Voci che contano (`FIRST_ACCESS_ITEMS`): dati anagrafici, codice fiscale, documento, residenza, foto e firma, certificato medico. Contratto e firma del genitore no.
- Una voce «da guardare» conta come presente. Un'immagine di autore sconosciuto non conta come dell'allievo.
- Si decide una volta sola: si scrive solo dove `dossierGate` è null.
- REG-872: non tocca i già iscritti all'accensione del modulo, che seguono la scelta dell'autoscuola.

## «Chiedi di rifare» (REG-865)

`lib/autoscuole/fascicolo/redo.ts` (puro), tabella `AutoscuolaDossierRedo` (migrazione `20261210020000_reg865_dossier_redo`).

La segreteria rimanda indietro una voce con uno o più motivi rapidi e una nota. Una richiesta **non si chiude con una chiamata**: quando nasce si salva l'impronta del contenuto della voce (`snapshot`); finché il contenuto è quello la voce è «da rifare» e conta come mancante. Quando l'allievo la rifà con le API di sempre il contenuto cambia e la richiesta si chiude da sola: la voce torna «in verifica». Rimandare gli stessi identici dati non la chiude.

Voci (`target`): `photo`, `signature`, `identity`, `residence_permit`, `health_card`, `medical_certificate`, `other:<chiave>`.

`PUT /api/students/{id}/redo/{target}` con `{ reasons: string[], note?: string }` (0–5 motivi della voce, nota fino a 300 caratteri, almeno uno dei due):
- 200 `{ redo: { target, reasons: [{ code, label }], note, message, requestedAt, requestedBy } }`;
- 400 dati non validi · 403 non è la segreteria o modulo spento · 404 allievo o voce sconosciuta · 409 `nothing_to_redo` (l'allievo non ha ancora caricato quella voce);
- rifarlo sulla stessa voce sostituisce la richiesta e rimanda la notifica.

`DELETE` → `{ ok: true }`: la segreteria ci ha ripensato.

Foto verificata (migrazione `20261210010000_reg865_photo_verified`): `User.photoVerifiedKey`, `photoVerifiedAt`, `photoVerifiedById`. La foto è verificata quando `photoVerifiedKey === User.image`: una foto nuova ha una chiave nuova e torna «in verifica» da sola.

## Richieste singole e attivazione per i già iscritti «non disturbarli» (piano gestionale/012)

Decisioni di Tiziano del 26/12/2026. Piano e contratto completo: `plans/gestionale/012-fascicolo-richieste-singole.md`.

- **Di default** un già iscritto con la scelta `skip` non sta nei «Da fare», scadenze comprese (`buildFascicoloTodo` salta `view.scope === "off"`). Nella scheda la tab Fascicolo dice «Fascicolo non attivo».
- **Richiesta singola** (scheda → voce): «Chiedi di rifare» come sempre. In più, «Chiedi di caricarla» per ciò che manca (`entry.askOptions`, solo se il fascicolo non vale tutto), con la sola nota. È una richiesta con l'impronta vuota (`MISSING_SNAPSHOT` in `redo.ts`): aperta finché la voce è vuota, poi da confermare, chiusa alla conferma come le altre.
- **Attivazione** (`POST /api/students/[id]/fascicolo/activation`):
  - `{ mode: "full" }` → `CompanyMember.dossierActivatedAt`. Il fascicolo vale tutto, il cancello resta aperto e «Blocca app» torna possibile (la revoca conta solo se è dopo l'attivazione);
  - `{ mode: "partial", targets, note }` → una richiesta per voce, mandate insieme (vista «Cosa chiedere», `AskView`).
  - In tutti e due i casi parte una sola push `fascicolo_activated` «Completa il tuo fascicolo».
- **Disattiva** (`DELETE` della stessa rotta): si può sempre. Azzera l'attivazione e chiude le richieste aperte, e l'allievo torna fuori dai «Da fare».
- **Stato** (`dossierScopeFor`, puro): `full` | `requests` (richieste vive) | `off`. Lo leggono la vista (`StaffFascicolo.scope`, `activation`, `requests`, `askable`) e `/me/fascicolo`.
- **App**: `GET /api/autoscuole/me/fascicolo?supports=requests` → `scope: "requests"` con solo le voci richieste; senza `supports` resta `{ enabled: false }`. Le voci da caricare stanno in `items[].requests` / `extraDocuments[].request` e in `outstanding.todo` (con `target`, `requestedAt`, `requestedBy`, `note`, `message`).
- **Push**: `fascicolo_redo` con `data.requestKind: "redo" | "missing"` (`data.kind` resta il tipo della push). Le stesse righe arrivano nel recupero (`/api/autoscuole/notifications`), più la riga `fascicolo_activated_<companyId>` per l'attivazione totale.
- **Tab nella scheda v2** (fix del 26/12, segnalazione di Tiziano): ogni riga di «Richieste» apre la sua voce (`requests[].entry`: `signature` → `photo`, `medical_certificate` → `medical`), cioè la stessa conferma di «Documenti e firme» (conferma / «Chiedi di rifare», ritiro se si aspetta l'allievo). Fuori dal fascicolo pieno (`scope` `requests` o `off`) la tab mostra solo ciò che è stato chiesto: niente «Dati» né «Documenti e firme», nemmeno nome e cognome (Tiziano, 26/12: «se non l'ho chiesto non lo devo vedere», stanno già nella scheda accanto). Chiesto tutto con «Chiedi altro» (`allAsked`: ogni voce richiedibile ha una richiesta viva) o «Attiva tutto il fascicolo» (`scope: full`): la tab si vede intera. «Richieste» elenca tutte le richieste, anche quella che la protagonista fa confermare (es. «Foto · Da confermare»), come righe che aprono la conferma della voce: con una sola richiesta la sezione non resta vuota (Tiziano, 26/12, revoca del «niente doppione» di `5d50bddf`). Il server toglie comunque i «Manca» non chiesti dalle sezioni (`FascicoloRow.missing` + `calm()` in `staff-view.ts`), per chi le legge ancora (tab vecchia). Col fascicolo pieno tutto come prima.
- **Una riga per voce e voci confermate** (fix/foto-fascicolo-app, 26/12, tre segnalazioni di Tiziano): `requests` ha una riga per VOCE, non per richiesta (`target` = la voce, `parts` = le richieste dentro). Il nome dice ciò che è stato chiesto davvero («Foto e firma», «Foto», «Firma») e lo stato (`value`, `strong`, `state` `open`/`resubmitted`/`done`) tiene conto di tutte le parti: una parte che aspetta l'allievo vince («Firma da caricare · oggi»), «Da confermare» solo quando non aspetta più niente, «Confermata/Confermato/Confermate» (`doneWord`) quando è tutto fatto. Le richieste a cui l'allievo ha risposto e che si sono chiuse col contenuto (foto confermata, firma fatta: `answeredRedos` in `redo.ts`) restano: per un già iscritto `scope` è `requests` se c'è una richiesta viva **o** una risposta, e «Fascicolo non attivo» vale solo se non è mai stato chiesto niente (testo senza maschile fisso: «Iscrizione di prima del gestionale: l'app non chiede niente a Serena.»). La riga confermata apre la voce (rivedere, sostituire, «Chiedi di rifare»); «Chiedi altro» resta. «Ritira le richieste» c'è solo con richieste vive e, come il ritiro di una voce, chiude solo quelle vive (`withdrawLiveRedos`, `lib/autoscuole/fascicolo/redo-withdraw.ts`): prima chiudeva ogni riga con `closedAt` vuoto e le voci confermate sparivano. Nelle sezioni (fascicolo pieno) la riga «Foto e firma» con la foto da confermare e la firma che manca dice «Manca la firma» (sotto «Foto da confermare»), e un documento a due facce col solo fronte «Manca il retro» (non il passaporto): una parte che manca vince su «Da confermare» anche in `followEntry`. Per un già iscritto contano solo le parti chieste.
- **Protagonista «da confermare»**: ha la CTA nera vera. Con una voce sola (`lead.cta`: «Conferma la foto», «Conferma il documento»…) apre la conferma della voce; dopo la conferma la protagonista passa da sola alla voce successiva. Con più voci (titolo «N voci da confermare») la CTA è «Vai al fascicolo» e porta alla tab Fascicolo (`reviewCtaTarget` in `components/students-v2/situation.ts`): è una decisione esplicita di Tiziano (26/12), un'eccezione alla regola «niente CTA di navigazione nella protagonista» che vale solo qui. Sulla tab Fascicolo la protagonista «da confermare» si ritira (`heroAwayOn`; `.heroFold` in `profile.module.css`: la riga della griglia va a 0 e la card sfuma in 240 ms, le pill salgono morbide), perché lì le voci sono già in «Richieste». Nella tab vecchia (`StudentFascicoloTab`, `?v2=0`) con più voci il bottone dice «Conferma le voci» e apre la prima. Il passo «Da confermare» non c'è più (sarebbe un doppione).
- **Voce aperta nel pannello**: l'immagine è alta al massimo 220 px (`--fasc-media-max`), così «Conferma» e «Chiedi di rifare» stanno sopra la piega a 1440×900.

## Contratto per l'app

`GET /api/autoscuole/me/fascicolo` (vedi [controlli-allievo.md](controlli-allievo.md)) risponde `{ enabled: false }` a modulo spento, e anche (REG-872) all'allievo già iscritto all'accensione quando l'autoscuola ha scelto di lasciarli come sono. Acceso:

```json
{ "enabled": true, "gate": "pending_review", "approvedAt": null, "done": 5, "total": 7, "complete": false, "items": [], "extraDocuments": [] }
```

- **`gate`**: `pending_review` = l'app tiene l'allievo su «In attesa di conferma»; `approved` = entra nella home. L'app guarda `gate`, non la fase.
- **`items[].redo`**: lista delle richieste aperte sulla voce (`target`, `field`, `reasons`, `note`, `message`, `requestedAt`, `requestedBy`). Con una richiesta aperta la voce è `state: "todo"`, `value: "Da rifare"`, e c'è anche una riga in `issues` con `code: "redo_requested"` e il `field` da riaprire.
- **`extraDocuments`** (REG-965): i documenti in più (`other:<chiave>`) rimandati indietro. `state: "todo"` = da ricaricare (con `redo`), `state: "review"` = ricaricato. Non sono voci del semaforo, ma `complete` è falso finché uno è `todo`.

| `target` | voce dell'app (`key`) | `field` |
|---|---|---|
| `photo` | `photo_signature` | `photo` |
| `signature` | `photo_signature` | `signature` |
| `identity` | `identity_document` | `identityDocument` |
| `residence_permit` | `identity_document` | `residencePermit` |
| `health_card` | `tax_code` | `taxCode` |
| `medical_certificate` | `medical_certificate` | `medicalCertificate` |
| `other:<chiave>` | nessuna: sta in `extraDocuments` | — |

Per rifare un documento l'app usa le route dei documenti: `GET /api/students/me/documents`, `POST …/documents/uploads`, `PUT …/documents/<voce>` (voce = `residence_permit` oppure `other%3A<chiave>`).

### Notifiche

| `kind` | Quando | `data` | Id nell'elenco |
|---|---|---|---|
| `fascicolo_redo` | la segreteria rimanda una voce | `{ redoId, item, field, target, message, requestedAt }` | `fascicolo_redo_<redoId>` |
| `fascicolo_approved` | approvato senza cambio fase | `{ companyId, approvedAt }` | `fascicolo_approved_<companyId>` |

Queste due vanno all'allievo. Al titolare vanno le righe `gestionale_todo` della campanella, ricavate da «Da fare»: ogni rotta che scrive sul fascicolo chiama `syncTodoAfterChange(companyId)`. Vedi [owner-notifications.md](owner-notifications.md).

Solo push. Il recupero nell'elenco dell'app (`GET /api/autoscuole/notifications`) le restituisce solo alle app che le dichiarano (`?supports=fascicolo_redo,fascicolo_approved`) e a modulo acceso: `lib/autoscuole/fascicolo/notifications.ts`. Una richiesta ritirata sparisce dall'elenco; una già rifatta resta. `fascicolo_approved` compare anche quando l'approvazione è arrivata con un cambio fase. Dettagli in [notifications.md](notifications.md).

## File

| File | Ruolo |
|---|---|
| `lib/autoscuole/fascicolo/staff-view.ts`, `todo.ts`, `redo.ts`, `redo-content.ts`, `gate-phase.ts` | Regole pure: vista, «Da fare», richieste di rifare, impronta del contenuto, fase all'approvazione |
| `lib/autoscuole/fascicolo/staff-rows.ts`, `load-staff-fascicolo.ts` | Letture |
| `lib/autoscuole/fascicolo/gate.ts`, `first-access-gate.ts` | Cancello, approvazione, «Primo accesso» |
| `lib/autoscuole/fascicolo/existing-students.ts`, `existing-students-server.ts` | REG-872: già iscritti all'accensione, cancello ricavato, contratto su carta |
| `lib/autoscuole/fascicolo/notifications.ts` | Recupero delle due push |
| `lib/actions/autoscuole-fascicolo.actions.ts` | Foto guardata, firma del genitore guardata, via; scelta del titolare sui già iscritti (REG-872) |
| `app/api/students/[studentUserId]/fascicolo`, `redo/[target]`, `documents/uploads/file`, `media/[kind]` | Route |
| `app/api/autoscuole/fascicolo-todo` | «Da fare» |
| `components/pages/Autoscuole/fascicolo/*` | `StudentFascicoloTab`, `FascicoloEntryDialog`, `FascicoloTodoList`, `GiveGoDialog`, `ExistingStudentsDialog` (REG-872), `fascicolo-save.ts`, `fascicolo-upload.ts`, `fascicolo-ui.tsx` |
| `components/ui/drag-segmented.tsx` | Segmented trascinabile; dal REG-965 accetta `value: null` (niente scelto) |

## Regole di interfaccia

- Righe in sola lettura; per cambiare un dato si apre la finestra.
- Una sola cosa protagonista: la card in alto.
- Niente scrive al tocco: le immagini scelte restano nel browser fino a «Salva».
- A 390 px «Salva» sta in un piede fisso sempre visibile; il piede esiste solo quando ha qualcosa dentro.
- Ciò che il server rifiuterebbe non si propone: «Dai il via» spento, «Chiedi di rifare» solo su voci che esistono.

## Test

- `tests/unit/autoscuole/fascicolo-staff.test.ts`: vista, `ready`, «Da fare»
- `tests/unit/autoscuole/fascicolo-gate.test.ts`, `fascicolo-first-access.test.ts`, `fascicolo-redo.test.ts`, `fascicolo-notifications.test.ts`, `fascicolo-route-status.test.ts`
- `tests/integration/autoscuole/reg981-go-and-revoke.test.ts`: il via a fascicolo incompleto (tre strade) e la revoca
- `tests/unit/autoscuole/fascicolo-access.test.ts`: `access` e `outstanding` per l'app
- `tests/integration/api/student-documents.test.ts`: chi ha caricato
- Prove dal browser (non in CI): `scripts/gestionale/reg965-prova.mjs` (locale, scrive sui dati di prova di `reg865-dati-prova.ts`), `reg965-catture-staging.mjs`

## Aperto

- Contratto e firma del genitore: contano per il via ma non per la regola del «Primo accesso».
- Caricamento dal web solo JPEG, PNG, WebP.
- Il cambio fase dal Riepilogo viene rifiutato con il messaggio, ma il comando non è spento nella pagina.
- «Primo accesso» e recupero delle notifiche non sono ancora stati provati da un'app vera.
