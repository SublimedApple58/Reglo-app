# Certificato medico senza AI (REG-851, gestionale T-1.9)

Decisioni di Tiziano (8/12/2026): **niente AI**; il protocollo della ricevuta si scrive a mano con la foto accanto, oppure Reglo lo cerca alla Motorizzazione (`ricercaCertificatoMedicoAgenzia`, quando F3 sarà collegata); scadenza 3/6 mesi; **mai la diagnosi**.

## Dove stanno i dati

Sulla pratica (`AutoscuolaCase`, REG-847), una per percorso patente aperto. Nessuna migrazione: i campi c'erano già.

| Campo | Contenuto |
|---|---|
| `medicalProtocol` | protocollo della ricevuta, maiuscolo, senza spazi (4–40 caratteri: lettere, cifre, `/ . -`) |
| `medicalVisitAt` | data della visita (mai nel futuro) |
| `medicalDoctorType` | `monocratic` (medico) o `commission` (commissione medica locale) |
| `medicalExpiresAt` | **calcolata**, mai scritta a mano: visita + 3 mesi (medico) o + 6 mesi (commissione) |
| `medicalRestrictions` | `{ codes: [...] }`: solo **codici armonizzati UE** della patente (es. `01.01` lenti, `78` cambio automatico). Niente testo libero, quindi niente diagnosi |

La foto della ricevuta è il documento `medical_receipt` (REG-846/849). Se chiederlo all'iscrizione o più avanti lo decide l'autoscuola (`limits.gestionaleDocuments.medicalCertificateAt`).

## API (solo a modulo Gestionale acceso, altrimenti 403)

`GET` / `PUT /api/students/{me|id}/medical-certificate`
- **GET**: `{ certificates: [...] }`, uno per pratica aperta, con lo stato della voce `medical_certificate` (REG-852) e `lookupAvailable: false` (la ricerca alla Motorizzazione arriva con F3).
- **PUT**: `{ caseId?, protocol?, visitAt?, doctorType?, restrictionCodes? }`. Con più pratiche aperte serve `caseId` (409); senza pratiche risponde 404; visita nel futuro 422; campi sconosciuti 400.

Allievo e segreteria scrivono, gli istruttori leggono (`resolveStudentAccess`).

## File

- `lib/autoscuole/medical-certificate/index.ts`
- `app/api/students/[studentUserId]/medical-certificate/route.ts`
- Test: `tests/unit/autoscuole/medical-certificate.test.ts`, `tests/integration/api/medical-certificate.test.ts`

## Collegati

- **REG-962, certificato anamnestico** del medico curante: la segreteria lo verifica a mano e mette la spunta. Sulla pratica restano solo `medicalHistoryVerifiedAt` e `medicalHistoryVerifiedById` (migrazione `20261209150000_reg962_medical_history`): **il contenuto non si salva mai**.
  - `GET /api/students/{me|id}/medical-history`: per ogni pratica aperta, quando e da chi è stato verificato; lo vedono allievo, segreteria e istruttori.
  - `PUT { caseId?, verified }`: solo la segreteria. Né l'allievo su di sé né l'istruttore possono metterla. Campi in più (es. note) danno 400.
  - File: `app/api/students/[studentUserId]/medical-history/route.ts`, test `tests/integration/api/medical-history.test.ts`.
- REG-963: visita medica in sede.
- REG-964: prima fase del certificato dall'autoscuola, via web service.
