# Genitore, contratto, firme e consensi (REG-848, gestionale T-1.6)

Modelli e logica per le scelte 7.3 (firma con codice SMS fatto da noi) e 7.6 (genitore con link, senza account) del 002, F1.9–F1.11. **Solo tabelle nuove**: nessuna autoscuola senza modulo Gestionale le vede o le riempie. Route e schermate arrivano con REG-859 (firma), REG-861 (pagina del genitore), REG-864 (editor del contratto), REG-858/860 (app).

## Tabelle

| Modello | Cosa | Note |
|---|---|---|
| `AutoscuolaStudentGuardian` | genitore o tutore di un minorenne: anagrafica (stessi nomi di `User`, REG-845), cellulare, email, stato `invited` / `completed` | uno per allievo e autoscuola; link salvato **solo come impronta** (`linkTokenHash`, SHA-256) con scadenza a 14 giorni |
| `AutoscuolaContractTemplate` | contratto (`contract`) e informativa (`privacy`) dell'autoscuola, a versioni; consensi facoltativi della versione | una versione pubblicata non si cambia: se ne fa una nuova |
| `AutoscuolaSignature` | registro delle firme: chi (allievo o genitore), cosa (`contract`, `privacy`, `tt2112`), quale versione, telefono verificato, IP, user agent, ora, PDF su R2 con impronta SHA-256 | `caseId` per la domanda TT 2112 (F1.19, interruttore spento) |
| `AutoscuolaStudentConsent` | una riga per ogni scelta (tipo, sì/no, versione dell'informativa, da dove, chi) | lo stato di oggi è l'ultima riga per tipo |
| `AutoscuolaDocument.guardianId` | il documento del genitore (`holder = guardian`, REG-846) | |

Il consenso WhatsApp di oggi (`User.whatsappConsentAt`, REG-500) **resta dov'è**. Si allineerà a `AutoscuolaStudentConsent` solo per le autoscuole col modulo, quando l'app scriverà i consensi (REG-858).

## Logica (`lib/autoscuole/enrollment`)

- `createGuardianLink`, `isGuardianLinkValid`, `hashGuardianToken`: link a 256 bit, confronto a tempo costante, scadenza.
- `currentTemplate`, `nextTemplateVersion`, `needsSignature`: versione in vigore; si rifirma quando ne esce una nuova.
- `pdfFingerprint`: impronta del PDF firmato.
- `BASE_CONSENTS` (`privacy` obbligatorio, `whatsapp`, `photo_social`), `currentConsents`, `missingRequiredConsents`.
- `isGuardianComplete`: dati, telefono, documento e firma del contratto in vigore.

## File

- `prisma/migrations/20261209130000_reg848_guardian_contract_consent/`
- `lib/autoscuole/enrollment/index.ts`
- Test: `tests/unit/autoscuole/enrollment.test.ts`

## REG-860 — l'allievo indica il genitore, il link parte per SMS

Solo a modulo Gestionale acceso e solo per i minorenni (`isMinorOn` sulla data di nascita dell'allievo, giorno di Roma).

- `GET /api/students/[studentUserId]/guardian` (`me` per l'allievo) → `{ required, guardian }`; `guardian.status` = `pending` (dati salvati, SMS non partito) / `invited` / `completed`, più `resendAvailableAt`.
- `PUT …/guardian { name, phone }` → controlla nome e cognome (`splitFullName`, il genitore li corregge dalla sua pagina) e cellulare (`checkGuardianPhone`: E.164, senza prefisso +39, niente fissi italiani, non il numero dell'allievo); crea un link nuovo, ne salva l'impronta e manda l'SMS. 409 se maggiorenne o se il genitore ha già firmato; 422 con `field` sui dati sbagliati.
- `POST …/guardian/link` → «Rimanda il link»: link nuovo (il vecchio smette di valere), al massimo uno al minuto (429 con `resendAvailableAt`).
- **SMS** (`lib/sms/telnyx-sms.ts › sendSms`): Telnyx con un **nome mittente** (i nostri numeri sono fissi e non mandano SMS). Variabili `TELNYX_SMS_SENDER` (es. `Reglo`, registrato presso AGCOM tramite Telnyx) e `TELNYX_SMS_MESSAGING_PROFILE_ID` (o `TELNYX_MESSAGING_PROFILE_ID`). Senza mittente le route rispondono **503** e il genitore resta `pending`: niente dice «mandato» se non è partito niente. Se Telnyx rifiuta: 502, stesso effetto. Su staging l'invio è saltato (`delivery: "skipped"`) e il flusso si prova lo stesso. Lo stesso `sendSms` serve al codice di firma (REG-859).
- Testo (`guardianSmsText`, solo caratteri GSM): «Per l'iscrizione di Sara a Autoscuola … serve la firma di un genitore. Apri il link: https://app.reglo.it/genitore/<token>».
- **Pagina del link** `app/[locale]/genitore/[token]/page.tsx`, pubblica (`middleware.ts`, `/genitore/`): per ora **provvisoria**, «Pagina in arrivo» (o «Link non valido» se il token è sbagliato o scaduto). REG-861 la sostituisce con la pagina vera.
- **Solo minorenni, sempre sulla data di oggi** (`isMinorOn(birthDate, romeToday())`): GET dice `required`, PUT risponde 409 `not_minor`, «Rimanda il link» 404. Se l'allievo **compie 18 anni a metà**, dal compleanno la voce «Firma del genitore» sparisce dal fascicolo (non conta più per il completo), PUT e «Rimanda» rifiutano. La riga del genitore e il link già mandato restano (14 giorni): **REG-861** deve controllare l'età anche dalla pagina del genitore e dire che la firma non serve più; firma l'allievo stesso (REG-858). Test: `app-dossier.test.ts` («compie 18 anni a metà»).
- Il fascicolo dell'app mostra «Firma del genitore · In attesa / Link mandato a Marco» quando lo stato è `invited` (REG-862).

File: `lib/autoscuole/enrollment/guardian.ts` (logica pura), `lib/autoscuole/enrollment/guardian-service.ts` (DB + invio), `app/api/students/[studentUserId]/guardian/route.ts`, `app/api/students/[studentUserId]/guardian/link/route.ts`, `app/[locale]/genitore/[token]/page.tsx`, `lib/sms/telnyx-sms.ts`. Test: `tests/unit/autoscuole/guardian.test.ts`.

## REG-861 — pagina del genitore (prima parte: link, età, dati, documento)

Pagina aperta dal link, 1:1 con le anteprime approvate g01–g02 (`plans/gestionale/anteprime-approvate/reg-844/genitore.html`). Pubblica, senza login: la protegge il token (se ne salva solo l'impronta). **Niente AI e niente lettura automatica** (scelta 7.7): il documento si fotografa e si scrive a mano.

- **Accesso** (`resolveGuardianLink`, a ogni pagina e a ogni chiamata): link valido e non scaduto, **modulo Gestionale acceso** sull'autoscuola, firma non già fatta, **allievo ancora minorenne oggi** (`isMinorOn(…, romeToday())`). Altrimenti uno stato finale centrato (composto accanto a g04): «Link non valido», «La tua firma non serve più» (l'allievo ha compiuto 18 anni: firma lui, REG-858), «Hai già firmato». Le route rispondono 404 `state: invalid` o 409 `state: adult | completed` e la pagina passa a quello stato.
- **Passi**: g01 arrivo → «I tuoi dati» (nome, cognome, codice fiscale; senza anteprima) → «Il tuo documento» (tipo con segmentato trascinabile Carta d'identità / Passaporto / Patente, foto fronte e retro, il passaporto solo la pagina con la foto, numero, scadenza; senza anteprima) → g02 «Sono giusti?» (sottotitolo «Controllali prima di firmare.», non «Li abbiamo letti»: niente si legge) → firma (**da fare**: per ora «Questo passo arriva a breve»).
- **Ogni passo salva prima di andare avanti**: chi chiude e riapre il link riparte dal primo passo non fatto (`resumeStep`). Cambiare il documento toglie la conferma; «Sono giusti» la mette (`confirmedAt`, `confirmedById` null: l'ha confermato il genitore).
- **Controlli** (`checkGuardianData`, `checkGuardianDocument`): codice fiscale con carattere di controllo e coerente con nome e cognome, genitore maggiorenne (data dal codice); data di nascita e sesso si salvano dal codice. Documento: foto (retro tranne il passaporto), numero di almeno 5 caratteri, non scaduto.
- **Foto**: il browser le riduce (lato lungo 2000 px, JPEG) e le manda alla route, che controlla i primi byte e le scrive su R2 nella cartella privata del fascicolo dell'allievo (`documentKeyPrefix`). Così niente CORS sul bucket. Si vedono solo con URL firmati di 5 minuti.
- **Route** (`app/api/genitore/[token]/…`, fuori dal middleware come tutte le `/api`): `GET` stato, `PUT dati`, `PUT documento` (`document` oppure `confirm`), `POST documento/foto`. Guardia comune in `guard.ts`.

File: `lib/autoscuole/enrollment/guardian-page.ts` (logica pura), `lib/autoscuole/enrollment/guardian-page-service.ts` (DB, R2), `app/api/genitore/[token]/**`, `app/[locale]/genitore/[token]/{page,guardian-flow,parts,end-state,loading}.tsx`. Test: `tests/unit/autoscuole/guardian-page.test.ts`.

> Prove in locale con `.env.staging`: quel file non ha `R2_DOCUMENTS_BUCKET`, quindi le foto finiscono nel bucket generale (`reglo-assets`), non in quello privato di staging. Per le prove in locale aggiungere la variabile o cancellare i file dopo.
