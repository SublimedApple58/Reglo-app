# Elenco ufficiale di comuni, province e stati esteri (REG-879)

Un solo elenco, con ricerca, per scegliere un luogo **senza testo libero**: luogo di nascita e residenza del fascicolo allievo (Fase 1, REG-845 / REG-855) e, dopo, i dati da mandare alla Motorizzazione (`plans/gestionale/003` §5.3 punto 3). Si salva sempre un **codice**: catastale per i comuni (es. `H501`), codice Z dell'Agenzia delle Entrate per gli stati esteri (es. `Z404`). Sono i codici del codice fiscale.

## Regole di prodotto (Tiziano, 8/12/2026)

- **Residenza**: solo i comuni di oggi.
- **Luogo di nascita**: anche i comuni soppressi, fusi o rinominati, validi alla data di nascita, con il comune di oggi in cui sono confluiti («Rossano (CS) · oggi Corigliano-Rossano»). Il codice fiscale usa il catastale del comune di allora.
- **Stati esteri** nello stesso elenco, per chi è nato o risiede all'estero.

## File

| File | Ruolo |
|---|---|
| `lib/geo/data/italian-places.json` | Dati generati (1,4 MB, ~280 KB compressi): 19.268 righe di comuni (7.894 di oggi + periodi cessati dal 1900), 107 province, 209 stati esteri. Righe a tuple: i nomi delle colonne sono in `columns` |
| `scripts/geo/build-italian-places.mjs` | Rigenera il JSON dalle fonti (`--dir <cartella>` per usare file già scaricati) |
| `lib/geo/italian-places.ts` | `searchComuni`, `getComune`, `listProvince`, `getProvincia`, `searchStatiEsteri`, `getStatoEstero`, `normalizePlaceText` |
| `app/api/geo/comuni/route.ts` | `GET ?q=&uso=nascita\|residenza&data=AAAA-MM-GG` → `{ comuni }`; `GET ?catastale=&data=` → `{ comune }` |
| `app/api/geo/stati-esteri/route.ts` | `GET ?q=&uso=` → `{ stati }`; `GET ?codice=Z…` → `{ stato }` |
| `lib/geo/route-guard.ts` | Guardia comune: 403 a modulo Gestionale spento, 401 senza accesso |
| `app/api/geo/province/route.ts` | `GET` → `{ province: [{ sigla, nome, regione }] }` |
| `tests/unit/geo/italian-places.test.ts`, `tests/integration/api/geo-places.test.ts` | Casi veri (Rossano → Corigliano-Rossano, Camairago MI → LO → Castelgerundo, Abano → Abano Terme, Bozen) |

Le route passano da `guardGeoRoute()` (`lib/geo/route-guard.ts`) → `requireGestionaleAccess()`: solo col **modulo Gestionale acceso** (REG-961, [gestionale-module.md](gestionale-module.md)), altrimenti 403; senza sessione o token 401. Ogni membro dell'autoscuola, allievi compresi, da web (sessione) o app (bearer). Il middleware non tocca `/api`.

## Ricerca

- Senza accenti né apostrofi («cantu» trova Cantù), per inizio di parola («s donato»), con la sigla della provincia («san donato mi»), nel nome dell'altra lingua («bozen»). Minimo 2 caratteri, massimo 50 risultati (default 20). ~1 ms a ricerca, tutto in memoria.
- Ordine: nome identico, poi nomi che cominciano con la ricerca, poi parole, poi «contiene»; a parità prima i comuni di oggi e i nomi più corti.
- `uso=nascita` con `data`: solo i comuni validi quel giorno, con la provincia di allora. Senza `data`: un risultato per comune (il periodo più recente).
- `oggi` è valorizzato solo se il comune è cessato **e** qualcosa è cambiato (altro comune, altro nome o altra provincia).

## Fonti

| Fonte | Cosa dà |
|---|---|
| ANPR, `ANPR_archivio_comuni.csv` (agg. giugno 2026) | Base: codice catastale, codice ISTAT, nome, altra denominazione, sigla provincia, date di istituzione e cessazione |
| ANPR, `tabella_2_statiesteri.xlsx` (gen. 2024) | Stati esteri: codice Z, nome, ISO3, validità, ammesso per nascita / residenza |
| ISTAT, `Elenco-comuni-italiani.csv` (gen. 2024) | Nomi con maiuscole e accenti, nomi e regioni delle province |
| ISTAT, `Elenco-comuni-soppressi.zip` (gen. 2024) | Il comune in cui è confluito un comune soppresso, per l'«oggi» |

URL e impronte sha256 dell'ultima generazione stanno in `sources` dentro il JSON. Le sigle sarde sono quelle del 2016 (SU, CA, SS, NU, OR), uguali in ANPR e ISTAT: eventuali riordini successivi arriveranno con l'aggiornamento delle fonti.

**Aggiornamento**: rigenerare quando ANPR aggiorna l'archivio (fusioni di comuni, di solito a gennaio), controllare il diff dei conteggi stampati dallo script e far girare i test.

## Limiti noti

- **Fusioni dopo gennaio 2024** (es. Castegnero e Nanto 2026, Lirio 2026): il comune soppresso c'è, ma senza «oggi» finché ISTAT non aggiorna l'elenco dei soppressi. Stesso caso per gli scorpori (un comune diviso fra più comuni) e per i comuni della provincia di Pola cessati nel 1977. In tutto 54 comuni cessati dal 1950 senza «oggi».
- **Stati esteri cessati** (Jugoslavia, URSS, Cecoslovacchia…): la tabella ANPR non li ha. Chi è nato lì prima della dissoluzione può avere nel codice fiscale un codice Z che qui non c'è: il controllo del codice fiscale (REG-852) deve trattarlo come avviso, non come errore.
- Il formato di comune e provincia atteso dal Ministero (sigla? nome? codice?) non è scritto nei WSDL (sono `string`): domanda 12 al CED. Qui ci sono tutti e tre.
