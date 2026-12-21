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
| `scripts/gestionale/reg882-*.ts` | Solo locale: login, esplorazione, lettura salvata su dev, Gestionale acceso su dev |

## Stato (21/12/2026)
- Login riuscito su «Reglo srl» (dev). Senza PIN si leggono solo utenza, uffici di Torino e avvisi della Motorizzazione (nessuno). Pratiche ed esami chiedono il PIN (pagina «SSO - Pin Validation»).
- Il lettore non scrive ancora `snapshot` da solo: la lettura del 21/12 è stata salvata con `reg882-snapshot-dev.ts`. Col PIN il lettore riempirà `sections`.
- Migrazioni: `20261221120000_reg882_portale_credential`, `20261221200000_reg882_portale_snapshot`, `20261221210000_reg983_portale_consent` (solo dev).
