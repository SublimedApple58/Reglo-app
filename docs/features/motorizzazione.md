# Motorizzazione (web service «Prenota Patente»)

Integrazione con i web service del CED della Motorizzazione per la pratica d'esame, il foglio rosa e le esercitazioni di guida. Progetto: `~/Developer/reglo/plans/gestionale/003-integrazione-motorizzazione-progetto.md` (fuori dal repo). Task su Linear nel progetto «Reglo gestionale» (Fase 3).

**Stato (8/12/2026):** ci sono solo le specifiche ufficiali (REG-878). Tutta l'integrazione starà sotto il modulo «Gestionale» (REG-961, [gestionale-module.md](gestionale-module.md)): ogni route, action e job partirà da `requireGestionaleAccess()` / `isGestionaleEnabled()`. Nessun codice dell'app chiama ancora il Ministero. La documentazione completa della feature è il task REG-933.

## File

| File | Ruolo |
|---|---|
| `lib/integrations/motorizzazione/specs/wsdl/**/*.wsdl` | I 200 WSDL ufficiali, estratti byte per byte dalle specifiche MIT v1.1 |
| `lib/integrations/motorizzazione/specs/manifest.json` | Fonte (URL + sha256 del docx), impronta, operazioni ed elementi Request/Response di ogni servizio |
| `lib/integrations/motorizzazione/specs/README.md` | Come leggerle, come validare un XML con `xmllint`, servizi dell'MVP, trappole note |
| `scripts/motorizzazione/extract-wsdl.mjs` | Rigenera i WSDL dal docx (`--docx <file>` per una copia locale, `--check` per verificare) |
| `tests/unit/motorizzazione/specs-manifest.test.ts` | 200 servizi, impronte, servizi dell'MVP presenti |

## Regole

- Gli indirizzi nei WSDL sono interni al Ministero: il client userà sempre indirizzi scelti per ambiente (003 §2.1).
- Tipi e validazione si generano dal WSDL del servizio chiamato: 13 tipi con lo stesso nome cambiano tra WSDL diversi.
- Limiti di foto e firma (Appendice B): `lib/portal-image-specs.ts` (vedi [student-photo-signature.md](student-photo-signature.md)).
