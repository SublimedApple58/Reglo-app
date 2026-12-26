# Documenti del fascicolo (REG-846, gestionale T-1.4)

`AutoscuolaDocument` esisteva ma non era mai stato usato (0 righe in prod, staging e dev l'8/12/2026). È stato **esteso solo aggiungendo colonne**: `name`, `status`, `fileUrl` ed `expiresAt` restano.

## Modello

| Campo | Contenuto |
|---|---|
| `kind` | `identity` · `health_card` · `residence_permit` · `medical_receipt` · `other` |
| `documentType` | per `identity`: `identity_card` · `paper_identity_card` · `passport` · `driving_license` |
| `number`, `issuer`, `issuedAt` (data), `expiresAt` | dati del documento |
| `frontKey`, `backKey` | immagini su R2 (le carica REG-849) |
| `readData`, `readAt` | lettura sul telefono (REG-850): campi con affidabilità e controlli |
| `confirmedAt`, `confirmedById` | chi ha confermato i dati e quando |
| `holder` | `student` o `guardian` (genitore dei minorenni, REG-848) |
| `requirementKey` | per i documenti aggiuntivi: la voce richiesta dall'autoscuola |
| `status` | `missing` · `review` · `ok` · `expired` (da `documentStatus`) |

Il certificato anamnestico **non è un documento**: la segreteria lo verifica e basta (REG-962). Del certificato medico si tiene solo la ricevuta, mai la diagnosi (REG-851).

## Documenti richiesti (`documentRequirements`)

- **sempre**: documento d'identità e tessera sanitaria;
- **cittadini extra-UE**: permesso di soggiorno (`needsResidencePermit`, REG-852);
- **certificato medico**: obbligatorio all'iscrizione oppure rimandabile, secondo l'impostazione dell'autoscuola (di base rimandabile);
- **minorenni**: documento d'identità del genitore (`holder = guardian`);
- **documenti aggiuntivi**: quelli dell'autoscuola, per tutte le patenti o solo per alcune (es. «Patente B già posseduta» per A2), eventualmente rimandabili.

Impostazioni in `CompanyService.limits.gestionaleDocuments` (`{ medicalCertificateAt, extra[] }`, schema `documentSettingsSchema`). Se mancano o sono scritte male valgono quelle di base. La pagina per modificarle è REG-863.

## File

- `lib/autoscuole/documents/index.ts`: `documentSettings`, `documentRequirements`, `documentStatus`, `documentFor`, `toDossierDocument`
- `prisma/migrations/20261209110000_reg846_autoscuola_document/`
- Test: `tests/unit/autoscuole/documents.test.ts`

## API (REG-849, solo a modulo Gestionale acceso, altrimenti 403)

Accesso: `resolveStudentAccess`. L'allievo usa `me`; la segreteria legge e scrive per gli allievi della sua autoscuola; gli istruttori solo leggono.

| Route | Cosa fa |
|---|---|
| `GET /api/students/{me\|id}/documents` | voci richieste, stato, dati e immagini (URL firmati di 5 minuti) |
| `POST /api/students/{me\|id}/documents/uploads` | `{ contentType, size }` → `{ key, uploadUrl, headers }`. Il telefono o il browser carica **direttamente su R2** con PUT, senza passare da Vercel (limite 4,5 MB). JPEG, PNG, HEIC/HEIF, WebP o PDF fino a 10 MB; tipo e dimensione fissati nella firma; il link vale 10 minuti. Un HEIC (anche dichiarato `image/jpeg`) si riconosce dai byte quando la chiave si collega con la `PUT …/documents/<voce>`: si collega il JPEG salvato accanto (`<uuid>.jpg` o `<uuid>-view.jpg`), l'originale resta su R2 (`ensureViewableKey`, `lib/storage/viewable-upload.ts`) |
| `PUT /api/students/{me\|id}/documents/<voce>` | voce = `identity`, `health_card`, `residence_permit`, `medical_receipt`, `guardian:identity`, `other:<chiave>`. Collega le immagini (`frontKey`, `backKey`: devono stare nella cartella dell'allievo ed essere già caricate, altrimenti 400 o 409), scrive i dati, `readData` della lettura sul telefono (REG-850) e `confirm`. Crea il documento se non c'è. Cambiare i dati senza `confirm` toglie la conferma |
| `POST /api/students/{me\|id}/documents/uploads/file` | REG-965, per il **browser**: multipart con `file` (JPEG, PNG, WebP o HEIC/HEIF fino a 4 MB; l'HEIC si salva com'è e si risponde la chiave del JPEG accanto, `storeViewableUpload`) → `{ key }`. Il file passa dal server perché il bucket privato non apre il CORS al caricamento dal browser; la chiave si collega con la `PUT` qui sopra. Niente PDF |

**Chi ha caricato (REG-965).** `AutoscuolaDocument.frontUploadedById` e `backUploadedById` (migrazione additiva `20261210040000_reg965_uploaded_by`): la `PUT` li scrive solo quando la chiave dell'immagine cambia davvero, con l'utente che sta chiamando. Li legge la regola del «Primo accesso» ([fascicolo-web.md](fascicolo-web.md)).

### File e privacy

`lib/storage/document-files.ts`:
- chiavi casuali `fascicolo/<autoscuola>/<allievo>/<uuid>.<ext>`;
- **mai** l'URL pubblico `R2_PUBLIC_BASE_URL`, solo URL firmati.

**Bucket privati (9/12/2026).** Sono stati creati `reglo-documents-staging` e `reglo-documents-prod`: senza dominio pubblico, con la CORS per PUT, GET e HEAD da `https://app.reglo.it` e `https://staging.reglo.it`. Su Vercel `R2_DOCUMENTS_BUCKET=reglo-documents-staging` è impostata **solo** sul custom environment `staging`. Il valore `reglo-documents-prod` per Production si imposta al rilascio. Finché manca, prod usa il bucket di sempre, che ha un dominio pubblico (`R2_PUBLIC_BASE_URL`) ed è condiviso tra staging e prod.

Prova su staging del 9/12 con un file finto, poi cancellato:
- il PUT firmato carica nel bucket nuovo e non in quello di sempre;
- il dominio pubblico risponde 404, senza firma 400, con l'URL firmato 200;
- un PUT di dimensione diversa da quella firmata viene rifiutato (403).

File delle route:
- `app/api/students/[studentUserId]/documents/route.ts`
- `.../documents/uploads/route.ts`
- `.../documents/[requirement]/route.ts`
- `.../documents/uploads/file/route.ts` (REG-965)
- `lib/autoscuole/documents/service.ts` (`loadStudentDocuments`, `requirementsFor`)
- Test: `tests/integration/api/student-documents.test.ts`
