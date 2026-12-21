# Portale dell'Automobilista — collegamento in sola lettura (REG-882, REG-983)

Reglo entra nel Portale dell'Automobilista (www.ilportaledellautomobilista.it) con le credenziali dell'autoscuola e **legge soltanto**. Solo a modulo Gestionale acceso, solo il titolare. Piano: `~/Developer/reglo/plans/gestionale/011-roadmap-portale.md`; informativa per il legale: `012-informativa-portale.md`; scrittura (solo piano): `013-scrittura-portale.md`.

## Regole fisse
- **Solo lettura.** La rete del lettore lascia passare GET/HEAD; POST ammessi: login (una volta, armato prima del clic), sensore del firewall (`/<uuid>` del dominio del Portale), passaggio SSO `DispatcherEntry_executeDispatch` (una volta per apertura di un'applicazione, se chi esplora lo concede). Tutto il resto è bloccato e annotato.
- **Un login per giro**, nessun retry; al primo 403/challenge del firewall ci si ferma (`firewall-blocked`, non conta come credenziali errate). Credenziali respinte → `lastCheckOk=false` e il lettore non riparte finché il titolare non risalva.
- **Consenso prima di tutto (REG-983)**: senza consenso attivo (versione corrente del testo) niente salvataggio credenziali e il lettore rifiuta. La revoca cancella credenziali e dati letti nella stessa transazione.
- Password e PIN: AES-256-GCM con `PORTALE_CREDENTIALS_KEY` (env, mai committata), mai nei log, mai verso il client.

## File
| File | Ruolo |
|---|---|
| `prisma/schema.prisma` (`PortaleCredential`, `PortaleConsent`) | Credenziali cifrate + ultimo esito + `snapshot`/`snapshotAt`; storico dei consensi |
| `lib/portale/credentials.ts` | Cifratura, stato per il client (con `consent`), `recordPortaleCheck`, `recordPortaleSnapshot` |
| `lib/portale/consent.ts`, `lib/portale/consent-text.ts` | Consenso attivo/accetta/revoca; testo versionato (fonte unica, copia in plans/012) |
| `lib/portale/snapshot.ts` | Tipo della lettura: uffici, avvisi, `sections` (pratiche/foglio rosa/esami, dietro il PIN) |
| `lib/portale/reader.ts` | Lettore Playwright headless (profilo persistente, UA normale), `dry-run` / `login`, `afterLogin` |
| `lib/actions/portale.actions.ts` | Salva/togli credenziali, accetta/revoca consenso (solo titolare, Gestionale acceso) |
| `app/api/autoscuole/portale/route.ts` | GET stato (mai segreti) |
| `components/pages/Autoscuole/PortaleSettingsPane.tsx` | Impostazioni › Portale: consenso → credenziali → vista (card PIN, Accesso, Uffici, sezioni lette) |
| `scripts/gestionale/reg882-*.ts` | Solo locale: login, esplorazione, lettura salvata su dev, Gestionale acceso su dev; `reg882-catture-pratica.mjs` catture della pratica |
| `prisma/schema.prisma` (`PortaleConfig`, `PortaleSubmission`, `AutoscuolaInstructor.firstName/lastName`, `AutoscuolaVehicle.insuranceExpiresAt/revisionExpiresAt`) | Piano 014: codici dell'autoscuola, registro degli invii (vuoto finché non c'è un invio), dati per le esercitazioni |
| `lib/portale/config-rules.ts` (puro), `lib/portale/config.ts` | Codici dell'autoscuola: formati dai WSDL (ufficio 2, operatore 4, CIA `X999`, provincia sigla), modo di pagamento; `savePortaleConfigAction` |
| `lib/portale/exam-request/build.ts` (puro), `load.ts` | Richiesta d'esame dal fascicolo, campo per campo come andrà sul Portale (WSDL `DatiRichiestaEsameInserimento*`), controllo «pronto per il Portale», invio sempre spento in questo lotto |
| `app/api/students/[studentUserId]/portale-pratica/route.ts` | GET della richiesta d'esame (segreteria, Gestionale acceso) |
| `components/students-v2/ProfilePortalePratica.tsx`, `pratica.module.css` | Allievi v2 › Fascicolo: «Pratica sul Portale» (card, righe di ciò che manca, anteprima con «Invia al Portale» spento) |
| `lib/portale/reading/parse.ts` (puro), `map.ts` (puro), `apply.ts` | Lettore col PIN: tabelle estratte dalla pagina (`TABLE_EXTRACTOR`) → richieste, fogli rosa, esercitazioni, prenotazioni; abbinamento alle pratiche (marca → CF → nome unico); `applyPortaleReading` scrive pratiche e `snapshot.sections`. Colonne sanitarie mai lette |

## Pratica sul Portale (piano 014, lotto pre-PIN)
- Nella tab Fascicolo di Allievi v2, sotto «Dati» e «Documenti e firme»: card «Richiesta d'esame · Patente X» con stato e campi compilati, poi una riga per ogni cosa che manca (prima ciò che blocca; si apre la voce del fascicolo o le Impostazioni › Portale).
- L'anteprima mostra i gruppi Pratica, Richiedente, Residenza, Certificato medico, Patente e «Controlli di Reglo» (documento d'identità: non va sul Portale). Strada: con protocollo del certificato medico = `…CertificatoMedico…` (solo CF + protocollo + codici + categorie + residenza), senza = strada completa (servono codice del medico e validità, che oggi non raccogliamo).
- «Invia al Portale» è sempre spento e dice perché. Nessun invio in questo lotto.
- Le etichette sono quelle dei WSDL (🟡): si tarano in W0 sul form vero.
- Test: `tests/unit/portale/{config-rules,exam-request,reading}.test.ts`, fixture finte in `tests/unit/portale/fixtures/`.

## Stato (21/12/2026)
- Login riuscito su «Reglo srl» (dev). Senza PIN si leggono solo utenza, uffici di Torino e avvisi della Motorizzazione (nessuno). Pratiche ed esami chiedono il PIN (pagina «SSO - Pin Validation»).
- Il lettore non scrive ancora `snapshot` da solo: la lettura del 21/12 è stata salvata con `reg882-snapshot-dev.ts`. Col PIN il lettore riempirà `sections`.
- Migrazioni: `20261221120000_reg882_portale_credential`, `20261221200000_reg882_portale_snapshot`, `20261221210000_reg983_portale_consent`, `20261222000000_reg882_portale_pre_pin` (solo dev).
- Il lettore col PIN ha parser e mappatura pronti (`lib/portale/reading/*`), ma non è ancora agganciato al giro in `reader.ts`: si aggancia in W0 dopo aver visto le pagine vere.
- Bozza dell'informativa v2 «lettura e scrittura»: `plans/gestionale/012b-informativa-portale-v2.md`, non attiva.
