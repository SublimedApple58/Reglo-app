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
