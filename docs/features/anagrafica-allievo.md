# Anagrafica del fascicolo (REG-845, gestionale T-1.3)

I dati che il Ministero chiede e che oggi Reglo non ha (002 §8.1). Stanno su `User`, sono **tutti facoltativi** e restano vuoti per chi non ha il modulo «Gestionale»: `User.name` resta il nome mostrato ovunque, `User.address` (JSON libero) resta com'è.

## Campi (`User`)

| Campo | Contenuto | Regola |
|---|---|---|
| `firstName`, `lastName` | nome e cognome separati | ≤ 35 caratteri (`MINISTRY_LENGTHS`) |
| `taxCode` | codice fiscale, maiuscolo, senza spazi | forma e carattere di controllo (`parseTaxCode`, REG-852); indice `user_tax_code_idx` |
| `sex` | `M` / `F` | |
| `birthDate` | esisteva già | |
| `birthMunicipalityCode`, `birthProvince` | nati in Italia: codice catastale **alla data di nascita** e sigla | dall'[elenco ufficiale](elenco-comuni.md); la provincia si ricava, non si scrive |
| `birthCountry`, `birthForeignPlace` | nati all'estero: codice Z e località (≤ 60) | comune e stato si escludono a vicenda |
| `citizenship` | ISO 3166 alpha-3 | |
| `residenceProvince`, `residenceMunicipalityCode` | comune **di oggi** e sigla | provincia ricavata |
| `residenceStreetType`, `residenceStreet`, `residenceNumber`, `residencePostalCode` | toponimo ≤ 6, indirizzo ≤ 34, civico ≤ 6, CAP 5 cifre | |
| `personalDataConfirmedAt`, `personalDataConfirmedById` | chi ha confermato e quando | `confirm: true` nel PATCH |

Migrazione `20261209090000_reg845_user_personal_data`: solo `ADD COLUMN` e un indice.

## API (solo a modulo Gestionale acceso, altrimenti 403)

`GET` / `PATCH /api/students/{me|<id>}/personal-data`
- **allievo** (`me`): legge e scrive i suoi dati;
- **segreteria** (titolare, admin): ogni allievo della sua autoscuola, lettura e scrittura;
- **istruttore**: solo lettura;
- allievo di un'altra autoscuola: 404.

PATCH parziale (`personalDataPatchSchema`, `.strict()`): 400 se la forma non va, 422 con `code` e messaggio se il codice fiscale non è valido o il comune non è nell'elenco. La risposta è la vista (`personalDataView`):
- i campi, con i nomi di comuni e stati;
- `suggestedSplit`, la proposta di nome e cognome dal vecchio `name`, solo se sono vuoti. Si scrive solo quando l'allievo la conferma (T-1.31);
- `checks`, le voci `personal_data`, `tax_code` e `residence` del semaforo (REG-852).

Accesso comune a tutti i dati del fascicolo: `lib/gestionale/student-access.ts` (`resolveStudentAccess`).

## Nome e cognome: una sola fonte (REG-966)

`firstName` + `lastName` sono la fonte del nome; `User.name` (letto ovunque) è **derivato** e si riscrive solo da `lib/user-name.ts`, insieme alla copia `AutoscuolaInstructor.name`:

- `userNameFields(first, last)` → i tre campi insieme (primo accesso, onboarding, affiliati, profilo mobile);
- `userNameFieldsFromFull(full)` → per chi manda il nome tutto insieme (registrazione, vecchie app, impostazioni web): due parole si separano, altrimenti solo `name` e nome/cognome vuoti;
- `syncDerivedUserName(userId)` → dopo un `PATCH personal-data` che tocca nome o cognome; solo se ci sono entrambi.

`PATCH /api/mobile/profile` accetta `firstName` + `lastName` (o il vecchio `name`). A modulo Gestionale acceso un nome **diverso** da quello salvato è rifiutato con 403 `name_locked` («Il nome lo cambia la segreteria»); lo stesso nome rimandato dalle vecchie app insieme al cellulare passa. Dal REG-872 il blocco vale solo per gli allievi con il fascicolo attivo (mai per lo staff, né per i già iscritti quando l'autoscuola ha scelto di lasciarli come sono). Un cellulare cambiato insieme a un nome rifiutato si salva lo stesso: 403 con `phoneSaved: true` e «Il cellulare è salvato. …». `/api/mobile/me` e il login danno anche `firstName`/`lastName`.

Allineamento dei dati esistenti: `scripts/reg-966-align-user-names.mjs` (anteprima di default, `--apply` scrive, `--restore <file>` torna indietro; backup in `~/Developer/reglo/backups/reg-966/`). Regole: nome e cognome presenti → `name` ricomposto; solo `name` di due parole → separato; il resto non si tocca.

## File

- `lib/autoscuole/personal-data/index.ts`
- `lib/gestionale/student-access.ts`
- `app/api/students/[studentUserId]/personal-data/route.ts`
- Test: `tests/unit/autoscuole/personal-data.test.ts`, `tests/integration/api/personal-data.test.ts`

## Non ancora

- Lo stato della pratica (`applyCaseReadiness`) non si ricalcola a ogni salvataggio: lo farà chi costruisce il fascicolo intero (documenti e certificato, REG-846/851).
- Le schermate: app REG-853/855, web REG-865.
