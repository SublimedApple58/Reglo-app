# Genitore, contratto, firme e consensi (REG-848, gestionale T-1.6)

Modelli e logica per le scelte 7.3 (firma con registro delle prove; dal 9/12 il genitore firma dal suo link senza codice) e 7.6 (genitore con link, senza account) del 002, F1.9–F1.11. **Solo tabelle nuove**: nessuna autoscuola senza modulo Gestionale le vede o le riempie. Route e schermate arrivano con REG-859 (firma), REG-861 (pagina del genitore), REG-864 (editor del contratto), REG-858/860 (app).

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

- `stableGuardianLink`, `guardianLinkSecret`, `isGuardianLinkValid`, `hashGuardianToken`: link stabile a 256 bit (HMAC), confronto a tempo costante, scadenza a 30 giorni (REG-860).
- `currentTemplate`, `nextTemplateVersion`, `needsSignature`: versione in vigore; si rifirma quando ne esce una nuova.
- `pdfFingerprint`: impronta del PDF firmato.
- `BASE_CONSENTS` (`privacy` obbligatorio, `whatsapp`, `photo_social`), `currentConsents`, `missingRequiredConsents`.
- `isGuardianComplete`: dati, telefono, documento e firma del contratto in vigore.

## File

- `prisma/migrations/20261209130000_reg848_guardian_contract_consent/`
- `lib/autoscuole/enrollment/index.ts`
- Test: `tests/unit/autoscuole/enrollment.test.ts`

## REG-860 — l'allievo indica il genitore e gli manda il link

**Decisione di Tiziano del 9/12: niente SMS nostri.** Il link lo manda l'allievo dall'app, con la condivisione del telefono (WhatsApp, Messaggi…). Il cellulare del genitore non serve più. Solo a modulo Gestionale acceso e solo per i minorenni (`isMinorOn` sulla data di nascita dell'allievo, giorno di Roma).

- `GET /api/students/[studentUserId]/guardian` (`me` per l'allievo) → `{ required, guardian: { name, status, linkExpiresAt, completedAt } }`; `status` = `invited` (link pronto, in attesa della firma) o `completed`. Righe vecchie `pending` contano come `invited`.
- `PUT …/guardian { name }` → controlla nome e cognome (`splitFullName`; il genitore li corregge dalla sua pagina), salva e restituisce `{ guardian, share: { url, text } }`. 409 se maggiorenne (`not_minor`) o se il genitore ha già firmato; 422 con `field` sul nome.
- `POST …/guardian/link` → «Condividi di nuovo»: **lo stesso link**, scadenza spostata a 30 giorni da oggi. Sempre disponibile (niente attesa). 404 senza genitore o se maggiorenne.
- **Link stabile** (`stableGuardianLink`): HMAC-SHA256 di `GUARDIAN_LINK_SECRET` (se manca, `NEXTAUTH_SECRET`, con un prefisso proprio) su id del genitore + `invitedAt`. Si può rifare quando serve, sul DB resta solo l'impronta (`linkTokenHash`), quindi la pagina lo trova come prima. Cambiare il segreto fa scadere tutti i link condivisi. Senza segreto le route rispondono 503.
- **Testo** (`guardianShareText`, parla l'allievo): «Per la mia iscrizione a Autoscuola … serve la tua firma: https://app.reglo.it/genitore/<token>».
- **Solo minorenni, sempre sulla data di oggi**: se l'allievo **compie 18 anni a metà**, dal compleanno la voce «Firma del genitore» sparisce dal fascicolo, PUT e «Condividi di nuovo» rifiutano, e la pagina del genitore (REG-861) dice «La tua firma non serve più». Test: `app-dossier.test.ts` («compie 18 anni a metà»).
- Il fascicolo dell'app mostra «Firma del genitore · In attesa della firma di Marco» quando lo stato è `invited` (REG-862).
- **Telnyx tolto** (`lib/sms/telnyx-sms.ts` cancellato): non è mai andato in prod.

File: `lib/autoscuole/enrollment/guardian.ts` (logica pura), `lib/autoscuole/enrollment/guardian-service.ts` (DB, link), `app/api/students/[studentUserId]/guardian/route.ts`, `app/api/students/[studentUserId]/guardian/link/route.ts`. Test: `tests/unit/autoscuole/guardian.test.ts`, `enrollment.test.ts`.

## REG-861 — pagina del genitore

Pagina aperta dal link, 1:1 con le anteprime approvate g01–g02 (`plans/gestionale/anteprime-approvate/reg-844/genitore.html`). Pubblica, senza login: la protegge il token (se ne salva solo l'impronta). **Niente AI e niente lettura automatica** (scelta 7.7): il documento si fotografa e si scrive a mano.

- **Accesso** (`resolveGuardianLink`, a ogni pagina e a ogni chiamata): link valido e non scaduto, **modulo Gestionale acceso** sull'autoscuola, firma non già fatta, **allievo ancora minorenne oggi** (`isMinorOn(…, romeToday())`). Altrimenti uno stato finale centrato (composto accanto a g04): «Link non valido», «La tua firma non serve più» (l'allievo ha compiuto 18 anni: firma lui, REG-858), «Hai già firmato». Le route rispondono 404 `state: invalid` o 409 `state: adult | completed` e la pagina passa a quello stato.
- **Passi**: g01 arrivo → «I tuoi dati» (nome, cognome, codice fiscale; senza anteprima) → «Il tuo documento» (tipo con segmentato trascinabile Carta d'identità / Passaporto / Patente, foto fronte e retro, il passaporto solo la pagina con la foto, numero, scadenza; senza anteprima) → g02 «Sono giusti?» (sottotitolo «Controllali prima di firmare.», non «Li abbiamo letti»: niente si legge) → g03 firma → g04.
- **Ogni passo salva prima di andare avanti**: chi chiude e riapre il link riparte dal primo passo non fatto (`resumeStep`). Cambiare il documento toglie la conferma; «Sono giusti» la mette (`confirmedAt`, `confirmedById` null: l'ha confermato il genitore).
- **Controlli** (`checkGuardianData`, `checkGuardianDocument`): codice fiscale con carattere di controllo e coerente con nome e cognome, genitore maggiorenne (data dal codice); data di nascita e sesso si salvano dal codice. Documento: foto (retro tranne il passaporto), numero di almeno 5 caratteri, non scaduto.
- **Foto**: il browser le riduce (lato lungo 2000 px, JPEG) e le manda alla route, che controlla i primi byte e le scrive su R2 nella cartella privata del fascicolo dell'allievo (`documentKeyPrefix`). Così niente CORS sul bucket. Si vedono solo con URL firmati di 5 minuti.
- **Firma (g03, decisione del 9/12: niente codice)**: «Contratto e privacy · N pagine» apre il testo in un foglio dal basso; la casella «Sono il genitore (o il tutore) di Sara, ho letto il contratto e acconsento all'iscrizione.»; «Firma» spento finché non è spuntata. `signAsGuardian` in una transazione: chiude il genitore (`completed`, una volta sola anche con due tocchi), scrive in `AutoscuolaSignature` una riga per contratto e informativa in vigore (`signerType guardian`, `method link_confirm`, `phone` null, versione, `textSha256` del testo firmato, IP, browser, ora) e il consenso `privacy` (`source guardian_page`). Niente consensi facoltativi. Il PDF firmato resta a REG-859.
- **Da guardare per la segreteria**: la firma del genitore ha `reviewedAt` null finché la segreteria non confronta foto del documento e dati. `evaluateDossier` dà la 🟡 `guardian_signature_review` (`severity review`, blocca «pronto per la Motorizzazione» finché non si conferma); nell'app dell'allievo la voce resta «In verifica». Il bottone per segnarla vista arriva con la scheda «Fascicolo» (REG-865).
- **Contratto non pubblicato**: dati e documento si fanno, g03 dice «L'autoscuola sta preparando il contratto. Riapri questo link quando te lo dicono.» senza bottone. Su staging c'è un **contratto di prova** (testo base Reglo) su «Autoscuola Reglo»; in prod la firma si sblocca quando l'autoscuola pubblica il suo.
- **Non blocca l'allievo**: la firma mancante è solo una voce «In attesa» nel fascicolo; gli altri passi e il resto dell'app vanno avanti. La firma del genitore conta anche per la voce «Contratto» dell'allievo minorenne (le firme si leggono per allievo, chiunque abbia firmato).
- **g04**: «Grazie, Marco · Il fascicolo di Sara è completo ed è arrivato all'autoscuola» solo quando ogni voce dell'allievo è fatta o in verifica (`familyDossierComplete`); altrimenti «La tua parte è fatta». Riaprire il link dopo la firma mostra di nuovo g04.
- **Route** (`app/api/genitore/[token]/…`, fuori dal middleware come tutte le `/api`): `GET` stato, `PUT dati`, `PUT documento` (`document` oppure `confirm`), `POST documento/foto`, `POST firma { accept: true }`. Guardia comune in `guard.ts`.
- Migrazione `20261209180000_reg861_guardian_signature` (additiva): `phone` facoltativo, `method`, `textSha256`, `reviewedAt`, `reviewedById`.

File: `lib/autoscuole/enrollment/guardian-page.ts` (logica pura), `lib/autoscuole/enrollment/guardian-page-service.ts` (DB, R2), `app/api/genitore/[token]/**`, `app/[locale]/genitore/[token]/{page,guardian-flow,parts,end-state,loading}.tsx`, `lib/autoscuole/student-checks/{dossier,load-app-dossier}.ts` (🟡 e «In verifica»). Test: `tests/unit/autoscuole/guardian-page.test.ts`, `student-checks.guardian-review.test.ts`.

> Prove in locale con `.env.staging`: quel file non ha `R2_DOCUMENTS_BUCKET`, quindi le foto finiscono nel bucket generale (`reglo-assets`), non in quello privato di staging. Per le prove in locale aggiungere la variabile o cancellare i file dopo.

## REG-858 — l'allievo firma contratto e privacy nell'app

Decisione del 9/12, come per il genitore: **niente codice SMS**. L'allievo legge contratto e informativa in un foglio e firma con la casella di conferma.

- `lib/autoscuole/enrollment/contract-templates.ts`: `loadPublishedContract` (ultime versioni pubblicate) e `contractView` (`{ pages, docs }`), condivisi con la pagina del genitore.
- `lib/autoscuole/enrollment/student-contract-service.ts`: `studentContractState` e `signAsStudent`. Nel registro `AutoscuolaSignature`: `signerType student`, `method app_confirm`, versioni, `textSha256`, IP, user agent più il dispositivo mandato dall'app (`app: …`), ora. Consenso privacy con `source app`. Lucchetto di transazione sull'allievo: due tocchi = una firma.
- `app/api/students/[studentUserId]/contract/route.ts`:
  - GET → `{ contract | null, signed, signedAt, onPaper, minor, guardian }`. `onPaper` (REG-872): allievo già iscritto all'accensione del Gestionale, contratto firmato su carta. Vale come firmato (`signed: true`, `signedAt: null`). Per i minorenni già iscritti anche la firma del genitore vale su carta: nel fascicolo la voce «Firma del genitore» è fatta senza link, e nel registro non si scrive niente. Vedi [allievi-gia-iscritti.md](allievi-gia-iscritti.md);
  - POST `{ accept: true, device? }`: firma solo l'allievo stesso (403 alla segreteria), 409 `not_published` / `signed`.
- **Minorenne**: firma la sua parte. «Contratto e privacy» conta **solo la firma dell'allievo**; quella del genitore è la voce «Firma del genitore». Se manca, il ragazzo non resta bloccato.
- **Contratto non pubblicato**: la voce è `waiting` («In preparazione»), senza errori. Il passo dell'app lo dice e non propone la firma.

## Testi base di Reglo (10/12, decisione di Tiziano)

Contratto e informativa **base** di Reglo valgono per ogni autoscuola che non ha pubblicato testi suoi: `lib/autoscuole/enrollment/base-contract.ts` (`BASE_CONTRACT`, `BASE_PRIVACY`, `BASE_CONTRACT_VERSION = 1`, fonte `plans/gestionale/rilascio/*-base.md`). `loadPublishedContract` e il controllo del fascicolo (`load-app-dossier.ts`) usano `withBaseFallback` tipo per tipo: un testo pubblicato dall'autoscuola prende il posto di quello base. Quindi il contratto c'è sempre e «In preparazione» non compare più.

Registro firme: una firma del testo base ha `templateId` null, `templateVersion` = versione base e `textSha256` del testo firmato; quella del testo dell'autoscuola ha il suo `templateId`. `needsSignature` confronta solo firme della stessa fonte (base con base, autoscuola con autoscuola): quando l'autoscuola pubblica il suo testo, chi aveva firmato il base deve rifirmare. Cambiare il testo base = alzare `BASE_CONTRACT_VERSION` (le impronte già registrate restano verificabili con la storia git). Nessuna modifica all'app.
