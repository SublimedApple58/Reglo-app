# Lettura dei documenti dell'allievo, senza AI (REG-850, gestionale T-1.8)

**Decisione di Tiziano (8/12/2026): niente AI, niente servizi cloud.** Il telefono fa la «scansione fronte e retro» classica: lo scanner del sistema ritaglia e raddrizza (iOS VisionKit, Android ML Kit Document Scanner). Poi legge sul dispositivo il testo (Apple Vision / ML Kit Text Recognition) e i codici a barre. Al server arrivano **solo righe di testo e valori dei codici a barre**: le immagini dei documenti le carica, a parte, l'API dei documenti (T-1.7).

Sta tutto dietro il modulo «Gestionale» (REG-961): a modulo spento la route risponde 403.

## Cosa si legge

| Documento | Cosa legge | Da dove | Resta all'allievo |
|---|---|---|---|
| Tessera sanitaria | codice fiscale → sesso, data e luogo di nascita (comune alla data, o stato estero, dall'[elenco ufficiale](elenco-comuni.md)); nome e cognome stampati se le lettere tornano col codice | codice a barre Code 39 del fronte; testo del fronte | conferma; nome e cognome se il testo non si legge |
| Carta d'identità elettronica, passaporto, permesso di soggiorno elettronico | numero, scadenza, data di nascita, sesso, cittadinanza, nome e cognome (senza accenti) | MRZ del retro (TD1 3×30, TD3 2×44), con le cifre di controllo | ente e data di rilascio; grafia dei nomi |
| Patente UE | campi 1, 2, 3, 4a, 4b, 4c, 5 | testo stampato, senza verifica | conferma di tutto |
| Carta d'identità cartacea | solo nome e cognome se tornano col codice fiscale già noto | testo | tutto il resto, con la foto accanto |

## Affidabilità per campo

Ogni campo è `{ value, confidence, source }`:
- `high`: protetto da una cifra di controllo (MRZ, carattere di controllo del codice fiscale) o ricavato da un codice fiscale valido. Nome e cognome stampati che danno le stesse tre lettere del codice fiscale sono `high` anche loro.
- `medium`: letto, ma la grafia va guardata (nomi della MRZ: senza accenti né apostrofi).
- `low`: letto senza verifica (patente), oppure in contrasto col codice fiscale.

`source`: `barcode`, `mrz`, `tax_code` (ricavato dal codice), `text`.

Errori tipici dell'OCR corretti: `O`/`0`, `I`/`1`, `S`/`5`, `B`/`8`… nei campi numerici della MRZ e per posizione nel codice fiscale; `«` per `<`; code di `K` per `<`. Vince la variante che fa tornare la cifra di controllo, quindi niente viene inventato.

## Controlli (libreria REG-852)

- Codice fiscale ↔ MRZ o patente: `compareTaxCode` (cognome, nome, data, sesso) → `review`, e il campo scende a `low`.
- Luogo di nascita: `checkBirthPlace` (comuni soppressi e stati che non esistono più sono avvisi).
- Documento scaduto: `identity_document_expired` / `residence_permit_expired` (`error`).
- Propri della lettura (`notice`, salvo dove detto): `mrz_not_found`, `mrz_check_failed`, `document_kind_mismatch`, `tax_code_not_read`, `tax_code_differs_from_known` (`review`), `tax_code_omocode`.

I messaggi sono in `CHECK_MESSAGES` (`lib/autoscuole/student-checks/dossier.ts`).

## API

`POST /api/documents/read` (sessione web o bearer dell'app, ogni membro dell'autoscuola, allievi compresi).

```json
{ "kind": "health_card | identity_card | passport | residence_permit | driving_license | paper_identity_card",
  "barcodes": ["…"], "lines": ["…"],
  "known": { "taxCode": "…", "firstName": "…", "lastName": "…", "birthDate": "YYYY-MM-DD", "sex": "M|F" } }
```

Risposta `DocumentReading`: `{ kind, fields, mrz: { documentKind, fullyChecked } | null, findings: [{ code, severity, field, message }] }`. **Non salva niente**: il fascicolo si scrive quando l'allievo conferma (T-1.4, T-1.7).

## File

- `lib/autoscuole/document-reading/mrz.ts`: `findMrz`, `mrzCheckDigit`, `mrzDocumentKind` (I/C/ID → carta, P → passaporto, `IR`/`AR`/`CR` → permesso).
- `lib/autoscuole/document-reading/text.ts`: `findTaxCodes`, `namesMatchingTaxCode`, `readDrivingLicenseFields`, `titleCaseName`, `parsePrintedDate`.
- `lib/autoscuole/document-reading/read-document.ts`: `readDocument`, `taxCodeBirthDate` (secolo: dato noto o MRZ se tornano, altrimenti età ≥ 14), `birthPlaceFromCode`.
- `lib/gestionale/route-guard.ts`: `guardGestionaleRoute()` (403/401), usata anche da `lib/geo/route-guard.ts`.
- `app/api/documents/read/route.ts`.
- Test: `tests/unit/autoscuole/document-reading.test.ts`, `tests/integration/api/documents-read.test.ts`.

## Limiti noti

- Da provare su documenti veri: che il codice a barre della tessera venga letto bene dagli scanner di iOS e Android, e la qualità dell'OCR sulla MRZ dopo il ritaglio dello scanner.
- La patente non ha cifre di controllo: i campi sono solo suggerimenti.
- La cittadinanza non si deduce dal luogo di nascita: se il documento non la dice, la sceglie l'allievo.
