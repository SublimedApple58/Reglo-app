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
