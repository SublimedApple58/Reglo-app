# Allievi già iscritti all'accensione del Gestionale (REG-872)

Cosa succede agli allievi che un'autoscuola ha già quando accende il modulo «Gestionale» ([gestionale-module.md](gestionale-module.md)). È tutto dietro il modulo: a modulo spento niente cambia.

- Piano e analisi: `plans/gestionale/reg-872-allievi-gia-iscritti.md`.
- Ricognizione di partenza: `~/Developer/reglo/plans/gestionale/010-allievi-esistenti-attivazione-modulo.md`.
- Decisioni di Tiziano del 17/12/2026.

## Le regole

- **Già iscritto** = allievo dell'autoscuola creato **prima dell'accensione**: `CompanyMember.createdAt` < `limits.gestionaleSince`. Conta solo la data. Non si scrive nessun segno sugli allievi: tutto si ricava alla lettura, quindi cambiare la scelta non lascia tracce da ripulire.
- **La scelta è per autoscuola** e sta in `limits.gestionaleExistingStudents`:

  | Valore | Per i già iscritti |
  |---|---|
  | `skip` («Lasciali come sono») | Non sono bloccati né disturbati. L'app non mostra il fascicolo (`enabled:false`). Il Primo accesso non chiude il cancello. Non finiscono in «Via in sospeso». Il nome si cambia ancora dall'app. La segreteria può completare il fascicolo dal web |
  | `dossier` («Fascicolo a tutti») | Compilano il fascicolo nell'app e **restano bloccati** (cancello `pending_review` ricavato) finché la segreteria non dà il via. Il via si può dare anche a fascicolo incompleto, solo dalla scheda (REG-981, come per chi si registra); «Blocca app» lo toglie finché manca qualcosa |
  | assente | Vale `skip`. Il titolare la sceglie nella web app (vedi sotto) |

- **Le firme su carta valgono come fatte** per tutti i già iscritti, con tutte e due le scelte (`signedOnPaperFor`, un punto solo):
  - «Contratto e privacy»: l'app non chiede di firmare il contratto di Reglo;
  - «Firma del genitore» dei minorenni (decisione del 17/12): non si chiede il link al genitore. Se il genitore ha già firmato anche dal link vale quella firma, con la sua verifica;
  - nel registro delle firme non si scrive niente;
  - nella scheda della segreteria tutte e due le righe dicono «Firmato su carta, prima del gestionale».
- **Gli allievi creati dalla segreteria e mai entrati** seguono la stessa scelta, se sono stati creati prima dell'accensione. Se sono stati creati dopo, seguono le regole di sempre del Primo accesso (REG-965).
- **Chi si iscrive dopo l'accensione** segue le regole di sempre (REG-866/965), qualunque sia la scelta.
- **Il nome nel profilo** (`PATCH /api/mobile/profile`) è bloccato solo per un allievo con il fascicolo attivo, mai per lo staff. Se arrivano insieme un nome rifiutato e un cellulare cambiato (le app vecchie li mandano sempre insieme), il cellulare si salva lo stesso. La risposta resta `403 name_locked` con `phoneSaved: true` e il messaggio «Il cellulare è salvato. Il nome lo cambia la segreteria: chiedi lì.».

## Dove si sceglie

- **Backoffice**: card «Reglo Gestionale», sezione «Allievi già iscritti». È visibile col modulo acceso, con le opzioni «Lasciali come sono» e «Fascicolo a tutti». È **l'unico posto dove si cambia**.
- **Web app del titolare**: il dialog «Come vuoi gestire gli allievi già iscritti?» (`ExistingStudentsDialog`), montato in `AutoscuoleShell`.
  - Compare al titolare o admin, col modulo acceso, finché la scelta manca, e mai sopra l'annuncio delle novità.
  - Si sceglie una volta: se la scelta c'è già, l'azione non la sovrascrive.
  - Chiuso senza scegliere, ricompare al prossimo accesso (sessionStorage per autoscuola).

## L'accensione dal backoffice

`updateCompanyService` (`lib/actions/backoffice.actions.ts`):
- salva il servizio e fa le scritture dell'accensione in **una transazione** (`prisma.$transaction`, timeout 30 s). Se la conversione delle pratiche fallisce non resta né il modulo acceso né le pratiche a metà; si riprova risalvando. La cache SETTINGS si invalida dopo il commit;
- le scritture dell'accensione stanno in un punto solo, `applyGestionaleSwitchOn` (`lib/autoscuole/gestionale-switch-on.ts`). Oggi c'è solo `convertCompanyCases`; lì andranno i facoltativi se approvati;
- **`gestionaleSince`** lo scrive il server alla prima accensione (`withGestionaleSince`) e non cambia più: né se il form ne manda un'altra, né spegnendo e riaccendendo il modulo. Le autoscuole già accese prima del REG-872 non hanno la data e al primo salvataggio ricevono l'8/12/2026 (rilascio REG-961), non il giorno del salvataggio. Finché non vengono risalvate vale lo stesso ripiego (`GESTIONALE_SINCE_FALLBACK`).

## File

| File | Ruolo |
|---|---|
| `lib/autoscuole/fascicolo/existing-students.ts` | **Puro** (lo importa anche il browser): `existingStudentsPolicy`, `existingStudentsChoice`, `isExistingStudent`, `dossierActiveFor`, `signedOnPaperFor`, `effectiveDossierGate`, `withEffectiveGate`, `GESTIONALE_SINCE_FALLBACK` |
| `lib/autoscuole/fascicolo/existing-students-server.ts` | Le stesse regole lette dalla cache delle impostazioni: `loadExistingStudentsPolicy` (null a modulo spento), `loadEffectiveDossierGate`, `loadSignedOnPaper` |
| `lib/autoscuole/gestionale-switch-on.ts` | `applyGestionaleSwitchOn`, `withGestionaleSince` |
| `app/api/autoscuole/me/fascicolo/route.ts` | `enabled:false` al già iscritto con `skip`; `gate` ricavato |
| `lib/autoscuole/fascicolo/first-access-gate.ts` | Salta i già iscritti |
| `lib/autoscuole/fascicolo/staff-rows.ts`, `staff-view.ts` | Cancello ricavato per «Da fare oggi» e la scheda; righe «Firmato su carta, prima del gestionale» per contratto e genitore (`contract.onPaper`, `guardianOnPaper`) |
| `lib/actions/autoscuole-fascicolo.actions.ts` | `approveStudentsDossier` col cancello ricavato; `chooseExistingStudentsMode` (dialog del titolare) |
| `lib/actions/autoscuole.actions.ts` | `updateStudentPhase` col cancello ricavato (`loadEffectiveDossierGate`) |
| `lib/autoscuole/student-checks/load-app-dossier.ts` | `signedOnPaper` → voci «Contratto e privacy» e (minorenni) «Firma del genitore» fatte |
| `lib/autoscuole/enrollment/student-contract-service.ts` | Stato del contratto: `signed` vero e `onPaper: true` per il già iscritto |
| `app/api/mobile/profile/route.ts` | Nome bloccato solo per gli allievi col fascicolo attivo; cellulare salvato comunque |
| `lib/services.ts`, `lib/backoffice/company-limits-schema.ts` | `gestionaleSince`, `gestionaleExistingStudents` (`skip` \| `dossier`) |
| `components/pages/Backoffice/BackofficeGestionaleCard.tsx` | Scelta nel backoffice |
| `components/pages/Autoscuole/fascicolo/ExistingStudentsDialog.tsx`, `components/Layout/AutoscuoleShell.tsx` | Dialog del titolare |

Nessuna migrazione: tutto sta nei `limits` (JSON) e nei campi già presenti.

## Contratto con l'app (nessuna modifica all'app richiesta)

- `GET /api/autoscuole/me/fascicolo`:
  - già iscritto con `skip`: `{ enabled: false }`, come a modulo spento; l'app nuova già nasconde card e passi;
  - già iscritto con `dossier`: `gate: "pending_review"` finché non c'è il via.
- `GET /api/students/me/contract`: nuovo campo `onPaper` (in più, le app che non lo conoscono lo ignorano).
- La voce «Firma del genitore» del minorenne già iscritto arriva `done`: l'app nuova salta il passo del genitore da sola.
- `PATCH /api/mobile/profile`: nuovo campo `phoneSaved` nel 403 (l'app vecchia mostra già `message`).
- **Da provare con l'app nuova** (chi segue il mobile): un allievo in Pratica col cancello `pending_review` ricavato (scelta `dossier`) deve passare dal flusso di iscrizione come chi è creato dalla segreteria (REG-965).

## Richieste singole e attivazione (piano gestionale/012, 26/12/2026)
Con la scelta `skip` la segreteria può comunque chiedere singole voci a un già iscritto (da rifare o da caricare), oppure attivargli il fascicolo, tutto o solo alcune voci. Si può sempre disattivare. Regole in `existing-students.ts` (`dossierScopeFor`, `canToggleDossier`, `dossierActiveFor` con `dossierActivatedAt`); dettagli in `fascicolo-web.md`, sezione «Richieste singole e attivazione».

## Test

- `tests/unit/autoscuole/fascicolo-existing-students.test.ts`: regole pure, firme su carta (contratto e genitore) nel fascicolo dell'app
- `tests/unit/autoscuole/fascicolo-first-access.test.ts`, `fascicolo-route-status.test.ts`, `fascicolo-staff.test.ts`, `load-app-dossier.test.ts`
- `tests/integration/api/mobile-profile-name.test.ts`: punto D
- `tests/integration/autoscuole/reg981-go-and-revoke.test.ts`: cambio fase col cancello ricavato
- `tests/integration/autoscuole/reg847-gestionale-case-conversion.test.ts`: transazione, `gestionaleSince`, scelta nel backoffice
- `tests/integration/autoscuole/reg872-existing-students-choice.test.ts`: scelta del titolare

## Aperto

- **Facoltativi non fatti** (decisione rimandata):
  - G: stato della pratica ricavato dal foglio rosa;
  - I: foto vecchie considerate già viste;
  - riepilogo all'accensione nel backoffice.
- **Allievi importati dopo l'accensione**: contano come nuovi (decisione del 17/12: conta solo la data).
