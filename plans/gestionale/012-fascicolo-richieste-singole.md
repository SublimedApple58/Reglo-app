# Fascicolo: richieste singole ai già iscritti «non disturbarli»

Ramo `feat/fascicolo-richieste-singole` (web + backend, da `origin/staging`). Il mobile lo fa un'altra chat e si allinea al §Contratto.
Origine: diagnosi `/tmp/hiro-anteprime/fascicolo-rifare/diagnosi.md` (caso serena ruggiero, Autoscuola Reglo). Decisione di Tiziano, «strada 2»: niente obblighi, solo richieste singole.

## Obiettivo
Per i già iscritti in un'autoscuola con `gestionaleExistingStudents = "skip"`:
1. di default non compaiono nei «Da fare» del web;
2. dalla scheda allievo web la segreteria chiede a mano una voce: da rifare se c'è già, da caricare se manca. In alternativa attiva tutto il fascicolo per quell'allievo;
3. con almeno una richiesta aperta, o con il fascicolo attivato, l'allievo entra nei «Da fare» come «in attesa di riscontro» su quella voce e ne esce quando ha risposto;
4. la scheda dice chiaro se il fascicolo è attivo e cosa si aspetta;
5. per il server chi ha richieste aperte non ha più il «fascicolo spento»: l'app riceve SOLO le richieste aperte.

A modulo Gestionale spento non cambia niente. Lo stesso vale per i nuovi iscritti e per le autoscuole con la scelta `dossier`.

## Risposte punto per punto

| # | Fisso o configurabile | Dove sta | Ruolo · piattaforma | Cosa si riusa |
|---|---|---|---|---|
| 1 | Fisso. Si ricava dalla scelta per autoscuola che c'è già (`skip`/`dossier`, REG-872). Nessuna impostazione nuova | `loadFascicoloTodo` (`load-staff-fascicolo.ts`) + `buildFascicoloTodo` (`todo.ts`) | titolare/admin · web | `dossierActive` di `staff-rows.ts:230` |
| 2 | Per allievo, a mano | rotta `redo/[target]` (PUT esteso alle voci mancanti) + rotta nuova `fascicolo/activation` (POST/DELETE) | titolare/admin · web (scheda allievo) | `AutoscuolaDossierRedo`, `redo.ts` (motivi, frase, stati), `redoContentOf`, `FascicoloEntryDialog` («Chiedi di rifare») |
| 3 | Fisso | `buildFascicoloTodo` → `sentBack`/`toReview` → `pendingOf` (`model.ts:224`) | titolare/admin · web | «In sospeso» e «Fascicoli da approvare» di oggi |
| 4 | Fisso | protagonista della scheda (`lead` di `staff-view.ts`) | titolare/admin · web | `FascicoloLead`, `DialogFascicolo` |
| 5 | Fisso | `GET /api/autoscuole/me/fascicolo` + `dossierActiveFor` (`existing-students.ts`) | allievo · mobile (lo consuma) | `loadAppDossier`, `dossierOutstanding`, push `fascicolo_redo` + recupero in `/api/autoscuole/notifications` |

## Modello (migrazione solo additiva)
- `CompanyMember.dossierActivatedAt DateTime?` e `dossierActivatedById Uuid?`: «Attiva il fascicolo» per un singolo già iscritto. `dossierActiveFor` diventa: non già iscritto, oppure `dossier`, oppure attivato. Attivare **non chiude il cancello**: l'allievo resta dentro. Per bloccarlo resta «Blocca app» (REG-981), che con l'attivazione torna possibile.
- `AutoscuolaDossierRedo.kind String @default("redo")`: `redo` (rifare ciò che c'è) | `missing` (caricare ciò che manca, `snapshot = ""`). Stati: `missing` resta aperta finché la voce non c'è. Quando arriva diventa `resubmitted` (la firma no) e si chiude alla conferma della segreteria, come le redo di oggi.
- Stato del fascicolo per allievo (ricavato, mai scritto): `full` (nuovo iscritto, `dossier` o attivato) | `requests` (skip con almeno una richiesta `open`/`resubmitted`) | `off` (skip senza richieste).

## Contratto API (per la chat mobile)

### `GET /api/autoscuole/me/fascicolo`, l'unica rotta del fascicolo dell'app
- Modulo spento → `{ enabled: false }` (invariato).
- Stato `off` → `{ enabled: false }` (invariato: home e notifiche come oggi).
- Stato `full` → la risposta di oggi, più `scope: "full"` e `requests: []`.
- Stato `requests` (il caso nuovo):
```ts
{
  enabled: true,
  scope: "requests",               // nuovo; le app vecchie lo ignorano
  // SOLO le voci toccate da una richiesta aperta (le app vecchie vedono già solo quelle)
  items: AppDossierItem[],         // es. solo "photo_signature" per una richiesta su photo
  extraDocuments: AppExtraDocument[], // solo gli `other:<chiave>` richiesti
  done: number, total: number, complete: boolean, // calcolati su quelle voci
  gate: "approved",                // sempre dentro: niente cancello
  approvedAt: null,
  access: { status: "inside", revokedAt: null, revokedBy: null, revokeNote: null },
  outstanding: DossierOutstanding, // solo dalle richieste
  requests: Array<{
    id: string;                    // = redoId della push
    target: "photo" | "signature" | "identity" | "residence_permit" | "health_card" | "medical_certificate" | `other:${string}`;
    kind: "redo" | "missing";      // rifare ciò che c'è | caricare ciò che manca
    state: "open" | "resubmitted"; // resubmitted = rifatta, la sta guardando la segreteria
    item: AppDossierItemKey | null;// voce dell'app da aprire (null per other:)
    field: string | null;          // campo da aprire (link diretto REG-877)
    title: string;                 // «Foto», «Carta d'identità», nome del documento in più
    reasons: Array<{ code: string; label: string }>; // vuoto per `missing` senza motivi
    note: string | null;
    message: string;               // frase pronta: «Foto da rifare: …» / «Foto da caricare. …»
    requestedAt: string;           // ISO
    requestedBy: string | null;    // nome di battesimo
  }>;
}
```
- Quando l'ultima richiesta si chiude (rifatta e confermata, oppure ritirata) torna `{ enabled: false }`.
- `requests` c'è anche con `scope: "full"`: sono le richieste aperte che oggi stanno in `outstanding.redo`, più le nuove `missing`.

### Push e notifiche
- Richiesta `redo`: push `fascicolo_redo`, invariata (titolo «Una cosa da rifare», `data` di oggi) con in più `data.kind: "redo"`.
- Richiesta `missing`: stessa push `fascicolo_redo`, così le app di oggi la aprono già sul passo. Titolo «Una cosa da caricare», `data.kind: "missing"`, `message` «Foto da caricare. <nota>».
- Recupero in `GET /api/autoscuole/notifications?supports=fascicolo_redo`: stesse righe, con `kind` nei dati.
- Attivazione del fascicolo: push nuova `fascicolo_activated` («Completa il tuo fascicolo»), da confermare (vedi domande).
- La push parte solo se l'allievo, dopo la richiesta, ha `enabled: true`. Sempre vero, perché la richiesta lo porta a `requests`. È il guasto di serena, chiuso alla radice.

## Fasi
1. **Backend: modello e regole.** Migrazione additiva; `dossierActiveFor` con attivazione e richieste; stato `off/requests/full` in un file puro, con test; `redoState` per `missing`.
2. **Backend: rotte.** PUT `redo/[target]` anche per voci mancanti (`kind` nel body) e per i già iscritti; POST/DELETE `fascicolo/activation`; `/me/fascicolo` col contratto sopra; push e recupero notifiche; test delle rotte.
3. **Backend: «Da fare».** Skip esclusi di default; con richieste in «In sospeso» («Foto da caricare · da 2 giorni»); rifatte in «Fascicoli da approvare»; attivati come gli altri ma senza «via».
4. **Anteprime web** (prima del codice UI): protagonista della scheda nei 3 stati, voce mancante con «Chiedi di caricarla», riga «In sospeso»; la scheda di oggi con la X su ciò che cambia. Stop per il via di Tiziano.
5. **Web UI** dalle anteprime approvate: protagonista, voce aperta, attivazione, skeleton totale invariato; registrazione delle transizioni col bundle di produzione.
6. **Docs e staging.** `fascicolo-web.md`, `allievi-gia-iscritti.md`, impact-map, contratto in `plans/gestionale/` per il mobile; merge di staging, ship, migrazione su staging, QA. Stop: la prod la decide Tiziano.

## Domande aperte (per Tiziano)
1. **Quali voci si possono chiedere?** Proposta: le 6 di oggi + i documenti in più. Restano fuori anagrafica, residenza, contratto e genitore, che per i già iscritti valgono su carta.
2. **«Ne esce quando ha risposto»**: proposta. Esce da «In sospeso» appena carica; se la voce va guardata passa in «Fascicoli da approvare» finché la segreteria non conferma (la firma no, esce e basta).
3. **Fascicolo attivato:** l'allievo resta dentro l'app, con il cancello aperto (proposta), oppure aspetta il via come con la scelta `dossier`? Al momento dell'attivazione gli si manda la push?
4. **Scadenze** (documenti, certificato) dei già iscritti `skip`: le togliamo anche quelle dai «Da fare» (proposta: sì, se non c'è richiesta né attivazione)?
5. Attivazione reversibile («Disattiva il fascicolo») solo se non c'è niente in sospeso?

## Stato
- **Fatto:** ricognizione (diagnosi, `me/fascicolo`, `redo/[target]`, `redo.ts`, `staff-rows.ts`, `staff-view.ts` lead, `todo.ts`, `pendingOf`, recupero notifiche); piano.
- **In corso:** niente, in attesa del via e delle risposte alle domande aperte.
- **Prossimo passo:** fase 1. Migrazione `add_dossier_activation_and_redo_kind` (2 colonne su `CompanyMember`, 1 su `AutoscuolaDossierRedo`), poi `dossierScopeFor()` puro in `lib/autoscuole/fascicolo/existing-students.ts` con test.
- **Decisioni:** nessuna impostazione nuova: il default nasce dalla scelta `skip` che c'è già. Le richieste per le voci mancanti stanno nella stessa tabella delle redo (`kind`), così push, recupero e chiusura automatica restano uno solo. `/me/fascicolo` filtra le voci lato server, così anche le app vecchie mostrano solo le richieste. La richiesta aperta di serena diventa valida da sola: nessuna scrittura in prod.
- **File toccati:** questo piano.
