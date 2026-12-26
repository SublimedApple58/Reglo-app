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

## Contratto API (per la chat mobile), versione finale del 26/12

Allineato alla proposta della chat mobile (`reglo-mobile-worktrees/fascicolo-rifare/plans/design-system/018-richieste-gia-iscritti.md`).

### Come l'app dichiara che sa gestire le richieste
- **Niente header di versione.** L'app non ne manda nessuno (manda solo `x-reglo-company-id`). Inoltre `runtimeVersion = appVersion`, quindi un OTA non cambia la versione: due 2.5.1 con e senza la feature sarebbero indistinguibili.
- Si usa lo stesso schema delle notifiche (`?supports=…`, REG-965): **`GET /api/autoscuole/me/fascicolo?supports=requests`**. Senza il parametro, cioè le app installate oggi, la risposta resta quella di oggi.

### `GET /api/autoscuole/me/fascicolo`, l'unica rotta del fascicolo dell'app
| Allievo | senza `supports=requests` (app di oggi) | con `supports=requests` |
|---|---|---|
| modulo Gestionale spento | `{ enabled: false }` | `{ enabled: false }` |
| nuovo iscritto, scelta `dossier`, oppure fascicolo **attivato** | risposta di oggi (REG-981) | risposta di oggi + `scope: "full"` |
| già iscritto `skip`, nessuna richiesta **aperta** | `{ enabled: false }` | `{ enabled: false }` |
| già iscritto `skip`, almeno una richiesta **aperta** | `{ enabled: false }` | forma `scope: "requests"` qui sotto |

```ts
// già iscritto «non disturbarli» con richieste aperte, app con supports=requests
{
  enabled: true,
  scope: "requests",
  gate: "approved",
  approvedAt: null,
  access: { status: "inside", revokedAt: null, revokedBy: null, revokeNote: null },
  items: AppDossierItem[],               // SOLO le voci con una richiesta aperta (shape di oggi)
  extraDocuments: AppExtraDocument[],    // SOLO gli `other:<chiave>` richiesti
  done: number, total: number, complete: boolean, // su quelle voci
  outstanding: {
    any: boolean,
    // DA RIFARE (c'era, la segreteria lo rimanda): shape di oggi, AppDossierRedo + key
    redo: Array<{ key, target, field, reasons: {code,label}[], note, message, requestedAt, requestedBy }>,
    // DA CARICARE (mancava, la segreteria lo chiede): shape di oggi + i campi della richiesta
    todo: Array<{
      key: AppDossierItemKey | `other:${string}`,
      title: string,
      field: string | null,
      target: RedoTarget,               // nuovo
      requestedAt: string | null,       // nuovo, ISO; null = voce mancante non richiesta (solo con scope "full")
      requestedBy: string | null,       // nuovo, nome di battesimo
      note: string | null,              // nuovo
      message: string | null,           // nuovo, frase pronta: «Certificato medico da caricare. <nota>»
    }>,
    waiting: [],                        // sempre vuoto con scope "requests"
  },
}
```
- **Voci chiedibili** (Tiziano, 26/12: tutte, da rifare e mancanti): `photo`, `signature`, `identity`, `residence_permit`, `health_card`, `medical_certificate`, `other:<chiave>`. Per la mappa voce → campo si usa `REDO_APP_TARGETS`. Anagrafica, residenza, contratto e genitore non sono richieste singole: per i già iscritti valgono su carta.
- **Rifatta / caricata**: la voce esce da `items`/`outstanding` subito (l'allievo non vede «in verifica»). Senza richieste ancora aperte la risposta torna `{ enabled: false }`, anche se la segreteria deve ancora guardare. Se la segreteria rimanda di nuovo, la voce rientra.
- I campi nuovi di `todo` ci sono anche con `scope: "full"` (null quando nessuno l'ha chiesta). Le app li leggono in modo tollerante.

### Push e recupero
- Una sola famiglia: push **`fascicolo_redo`** (handler e recupero di oggi). Nel `data` di oggi (`redoId, item, field, target, message, requestedAt`) entra **`kind: "redo" | "missing"`**.
  - `redo`: titolo «Una cosa da rifare» (invariato).
  - `missing`: titolo «Una cosa da caricare», `message` «Foto da caricare. <nota>».
- `GET /api/autoscuole/notifications?supports=fascicolo_redo`: stesse righe, con `kind`.
- Le app di oggi che ricevono la push di un già iscritto ottengono `enabled: false` e restano sulla Home (fix del 26/12): niente skeleton, nessun danno. Le app nuove aprono dritto il passo.
- Attivazione del fascicolo: push nuova **`fascicolo_activated`**, «Completa il tuo fascicolo», con riga di recupero se l'app la dichiara in `supports`. Solo se Tiziano la vuole (domanda 3).

## Fasi
1. **Backend: modello e regole.** Migrazione additiva; `dossierActiveFor` con attivazione e richieste; stato `off/requests/full` in un file puro, con test; `redoState` per `missing`.
2. **Backend: rotte.** PUT `redo/[target]` anche per voci mancanti (`kind` nel body) e per i già iscritti; POST/DELETE `fascicolo/activation`; `/me/fascicolo` col contratto sopra; push e recupero notifiche; test delle rotte.
3. **Backend: «Da fare».** Skip esclusi di default; con richieste in «In sospeso» («Foto da caricare · da 2 giorni»); rifatte in «Fascicoli da approvare»; attivati come gli altri ma senza «via».
4. **Anteprime web** (prima del codice UI): protagonista della scheda nei 3 stati, voce mancante con «Chiedi di caricarla», riga «In sospeso»; la scheda di oggi con la X su ciò che cambia. Stop per il via di Tiziano.
5. **Web UI** dalle anteprime approvate: protagonista, voce aperta, attivazione, skeleton totale invariato; registrazione delle transizioni col bundle di produzione.
6. **Docs e staging.** `fascicolo-web.md`, `allievi-gia-iscritti.md`, impact-map, contratto in `plans/gestionale/` per il mobile; merge di staging, ship, migrazione su staging, QA. Stop: la prod la decide Tiziano.

## Domande aperte (per Tiziano)
1. ~~Quali voci~~: deciso, tutte quelle con un passo nell'app (le 6 + documenti in più), da rifare e da caricare.
2. **«Ne esce quando ha risposto»**: proposta. Esce da «In sospeso» appena carica; se la voce va guardata passa in «Fascicoli da approvare» finché la segreteria non conferma (la firma no, esce e basta).
3. **Fascicolo attivato:** l'allievo resta dentro l'app, con il cancello aperto (proposta), oppure aspetta il via come con la scelta `dossier`? Al momento dell'attivazione gli si manda la push?
4. **Scadenze** (documenti, certificato) dei già iscritti `skip`: le togliamo anche quelle dai «Da fare» (proposta: sì, se non c'è richiesta né attivazione)?
5. Attivazione reversibile («Disattiva il fascicolo») solo se non c'è niente in sospeso?

## Stato
- **Fatto:** ricognizione (diagnosi, `me/fascicolo`, `redo/[target]`, `redo.ts`, `staff-rows.ts`, `staff-view.ts` lead, `todo.ts`, `pendingOf`, recupero notifiche); piano.
- **In corso:** niente, in attesa del via e delle risposte alle domande aperte.
- **Contratto:** finale il 26/12, allineato al piano mobile 018 (capability `?supports=requests`, niente header di versione).
- **Prossimo passo:** fase 1. Migrazione `add_dossier_activation_and_redo_kind` (2 colonne su `CompanyMember`, 1 su `AutoscuolaDossierRedo`), poi `dossierScopeFor()` puro in `lib/autoscuole/fascicolo/existing-students.ts` con test.
- **Decisioni:** nessuna impostazione nuova: il default nasce dalla scelta `skip` che c'è già. Le richieste per le voci mancanti stanno nella stessa tabella delle redo (`kind`), così push, recupero e chiusura automatica restano uno solo. La forma `scope: "requests"` va solo alle app che la dichiarano (`?supports=requests`); alle app di oggi resta `enabled: false`, perché il loro cancello o `useContinueDossier` potrebbero aprire il percorso. La richiesta aperta di serena diventa valida da sola: nessuna scrittura in prod.
- **File toccati:** questo piano.
