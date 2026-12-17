# Modulo «Reglo Gestionale» (REG-961)

Interruttore generale del gestionale: fascicolo digitale (Fase 1), cassa e fatture (Fase 2), pratiche con la Motorizzazione (Fase 3). Piani in `~/Developer/reglo/plans/gestionale/` (002, 003, 005).

**Regola (Tiziano, 8/12/2026): il gestionale non deve toccare l'esperienza attuale delle autoscuole.** Finché il modulo è spento l'autoscuola usa Reglo esattamente come oggi: nessuna sezione, nessuna route che risponde, nessuna notifica, nessun file scaricato diverso.

## Come funziona

- Flag `CompanyService.limits.gestionaleEnabled` del servizio AUTOSCUOLE (stesso pattern di `roadEnabled`). Nessuna migrazione: `limits` è JSON.
- **Si accende solo dal backoffice interno**: `/backoffice` › Autoscuole › «Gestisci» › card «Reglo Gestionale» › «Modulo attivo», poi «Salva modifiche». Le impostazioni della web app lo leggono soltanto.
- **Nasce spento per tutte.** Vale solo `=== true`; mai per un consorzio.
- **Standalone**: `isGestionaleEnabled` non guarda lo stato del servizio né gli altri moduli (Road, Aula, Segretaria). Una vista «solo gestionale» (come «solo Segretaria») non esiste ancora: si farà quando servirà.
- **Sotto-moduli** (002): «Fascicolo digitale» (F1.1) e «Cassa e fatture» (F2.1) esistono solo col Gestionale acceso.

## File

| File | Ruolo |
|---|---|
| `lib/services.ts` | `gestionaleEnabled` in `ServiceLimits`, `isGestionaleEnabled(services)` |
| `lib/service-access.ts` | `requireGestionaleAccess()`: prima riga di ogni route o action del gestionale (errore `GESTIONALE_NOT_ACTIVE`). Ogni membro dell'autoscuola, allievi compresi; i ruoli li controlla la singola route |
| `components/pages/Backoffice/BackofficeGestionaleCard.tsx` | Card dell'interruttore nel drawer dell'autoscuola (stesso schema di «Reglo Road»); dal REG-872 anche la scelta «Allievi già iscritti» |
| `lib/autoscuole/gestionale-switch-on.ts` | REG-872: scritture dell'accensione (in transazione) e `gestionaleSince` |
| `components/pages/Backoffice/BackofficeCompaniesPage.tsx` | Monta la card sotto «Reglo Road» |
| `tests/unit/services/gestionale-module.test.ts` | Spento di default, solo `true`, standalone, mai per i consorzi |

## Cosa c'è già dietro il modulo

| Cosa | Col modulo spento | Col modulo acceso |
|---|---|---|
| Variante «Portale» di foto e firma (REG-843, [student-photo-signature.md](student-photo-signature.md)) | File identico a prima: 72 dpi, obiettivo firma 35 KB | Limiti ufficiali Appendice B, 200 dpi, firma ≤ 20 KB. Pixel identici nei due casi |
| `/api/geo/*` elenco comuni e stati esteri (REG-879, [elenco-comuni.md](elenco-comuni.md)) | 403 «Modulo Gestionale non attivo» | Risponde |
| Specifiche Motorizzazione (REG-878, [motorizzazione.md](motorizzazione.md)) | Solo file nel repo, nessun codice le esegue | Idem |
| Fascicolo web della segreteria (REG-865/866/868/965, [fascicolo-web.md](fascicolo-web.md)) | Nessuna scheda, route 403, registrazione e «Primo accesso» come sempre, cambio fase senza controlli in più | Scheda «Fascicolo», «Da fare oggi», cancello dell'app, via solo a fascicolo completo, «Primo accesso» nel cancello |

## Regola per i task nuovi

Ogni route, action, job, notifica o sezione del gestionale controlla il modulo: `requireGestionaleAccess()` lato server, `isGestionaleEnabled()` per mostrare o nascondere interfaccia e per i job (che girano per tutte le autoscuole e devono saltare quelle col modulo spento). Se un cambiamento tocca qualcosa che le autoscuole usano già (come la variante Portale), il comportamento vecchio resta per chi ha il modulo spento.

## Cosa cambia per un'autoscuola che ha già il modulo acceso (REG-965)

- Un fascicolo con voci che mancano, da confermare o rimandate **non può più ricevere il via**: né dalla scheda, né in blocco, né col cambio fase dal Riepilogo (per chi ha il cancello chiuso).
- Chi è creato dalla segreteria e fa il «Primo accesso» aspetta la conferma, a meno che il fascicolo sia completo e caricato tutto da lei.
- Chi non è mai passato dal cancello (`dossierGate` null) continua a non essere bloccato.
- Una foto caricata dalla segreteria è già verificata.

## Pratica (REG-847)
Al salvataggio dal backoffice con il modulo acceso, `updateCompanyService` lancia
`convertCompanyCases` per l'autoscuola (idempotente): pratiche collegate ai
percorsi e stati nuovi. Da lì la pratica nasce e si chiude col percorso. Vedi
`cases-deadlines.md`.

Dal REG-872 il salvataggio e la conversione stanno in **una transazione**
(`applyGestionaleSwitchOn`, `lib/autoscuole/gestionale-switch-on.ts`): se la
conversione fallisce, il modulo non resta acceso a metà.

## Allievi già iscritti all'accensione (REG-872)
- `limits.gestionaleSince`: quando il modulo è stato acceso la prima volta. Lo
  scrive il server e non cambia più; le autoscuole accese prima ricevono l'8/12.
- `limits.gestionaleExistingStudents` (`skip` | `dossier`): per gli allievi che
  c'erano già, se lasciarli come sono o chiedere il fascicolo a tutti. Si cambia
  solo dal backoffice (card «Reglo Gestionale»); se manca, la sceglie una volta
  il titolare nella web app.
- Il contratto e la firma del genitore su carta dei già iscritti valgono come firmati.

Dettagli in [allievi-gia-iscritti.md](allievi-gia-iscritti.md).

## Salvataggio dei limits dal backoffice (fix 10/12/2026)
«Salva modifiche» rimanda TUTTI i limits dell'autoscuola, anche quelli scritti
altrove (es. `roadCustomMarkers`, array di oggetti dalle impostazioni Road).
Lo schema sta in `lib/backoffice/company-limits-schema.ts`: qualsiasi valore JSON
per le chiavi libere, tipi stretti per `gestionaleEnabled`,
`gestionaleExistingStudents` (REG-872), `roadEnabled`, `roadCustomMarkers`.
`gestionaleSince` il form lo rimanda, ma il server lo ignora e tiene il suo. Prima accettava solo array di stringhe/numeri e il
salvataggio falliva con «Invalid input» sulle autoscuole con segnalazioni Road
personalizzate. Test: `tests/unit/backoffice/company-limits-schema.test.ts`.

## Flusso unico di registrazione (10/12/2026)

Con il modulo acceso la registrazione dell'app continua con i passi del fascicolo (vedi `reglo-mobile/docs/features/flusso-unico.md`). L'app lo sa prima che esista l'account: `POST /api/mobile/auth/student-register/check` risponde `gestionale: true|false` e `POST /api/mobile/auth/first-access/start` idem. A modulo spento (o con un'app precedente, che ignora il campo) il percorso è quello di sempre.
