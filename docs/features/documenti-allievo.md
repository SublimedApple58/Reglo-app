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

Nessuna route in questo task: caricamento ed elenco arrivano con REG-849, sempre dietro il modulo Gestionale.
