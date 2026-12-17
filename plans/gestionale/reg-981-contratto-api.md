# REG-981: contratto API per l'app (via a fascicolo incompleto e revoca del via)

Per la chat «Redesign UI mobile v2». Il backend è sul branch `feat/reg-981-via-fascicolo-incompleto` del repo web: non ancora su staging né in produzione.
Tutto vale solo a modulo Gestionale acceso. A modulo spento le risposte sono quelle di oggi.

## In breve: cosa cambia per l'allievo
- La segreteria può dare il via anche a **fascicolo incompleto**, anche con voci rimandate. L'allievo entra nell'app e in home deve vedere cosa gli manca.
- La segreteria può **bloccare l'app** («Blocca app», sul web; tecnicamente è la revoca del via). Si può solo se all'allievo manca o è rimandato qualcosa, non a fascicolo completo. L'allievo torna bloccato sul fascicolo (schermata di blocco, con la nota facoltativa della segreteria) finché non riceve di nuovo il via. Il via si può ridare anche a fascicolo incompleto.
- Il blocco non tocca la fase né le guide già prenotate. Il server rifiuta però le **nuove** prenotazioni (§6).

## 1. `GET /api/autoscuole/me/fascicolo`

Risposte invariate per `{ enabled: false }`, per gli errori (401/400/403/500) e per i campi di oggi (`done`, `total`, `complete`, `items`, `extraDocuments`, `gate`, `approvedAt`).
Con `enabled: true` si aggiungono due campi:

```ts
type DossierAccess = {
  /**
   * waiting_go = non ha mai avuto il via (cancello chiuso)
   * inside     = ha il via: usa l'app
   * revoked    = il via gli è stato tolto: l'app lo blocca sul fascicolo
   */
  status: "waiting_go" | "inside" | "revoked";
  /** Solo con status "revoked", altrimenti null. ISO 8601. */
  revokedAt: string | null;
  /** Nome di battesimo di chi ha tolto il via (es. "Giulia"); null se non si sa. */
  revokedBy: string | null;
  /** Nota facoltativa della segreteria, da mostrare nella schermata di blocco (max 300 caratteri). */
  revokeNote: string | null;
};

type DossierOutstanding = {
  /** true = c'è almeno una voce in todo, redo o waiting. */
  any: boolean;
  /** Voci da completare, NON rimandate. `field` = primo campo da aprire (link diretto REG-877), può essere null. */
  todo: Array<{ key: AppDossierItemKey; title: string; field: string | null }>;
  /**
   * Voci rimandate dalla segreteria e non ancora rifatte, comprese quelle dei
   * documenti in più (`key` = "other:<chiave>"). Stessi campi di AppDossierRedo:
   * target, field, reasons, note, message (frase pronta), requestedAt, requestedBy.
   */
  redo: Array<AppDossierRedo & { key: AppDossierItemKey | `other:${string}` }>;
  /** Voci che aspettano qualcun altro: oggi solo "guardian" (la firma del genitore). */
  waiting: Array<{ key: AppDossierItemKey; title: string }>;
};

// data: AppDossier & { gate; approvedAt; access: DossierAccess; outstanding: DossierOutstanding }
```

Regole:
- `gate` resta la fonte del blocco, come oggi: `pending_review` = l'app non fa entrare nella home. `access.status` dice **perché**:
  - `waiting_go`: attesa di conferma (la schermata di oggi);
  - `revoked`: schermata di blocco della revoca, con `revokeNote` se c'è.
- `access.status === "inside"` con `outstanding.any === true` = l'allievo è dentro con qualcosa da fare: da mostrare in home.
- Le voci in verifica (`state: "review"`, caricate e in mano alla segreteria) **non** sono in `outstanding`: all'allievo non tocca niente.
- `outstanding` si calcola a ogni lettura: quando l'allievo completa una voce, sparisce.
- `todo`, `redo` e `waiting` non si sovrappongono: una voce rimandata sta solo in `redo`.

Esempio: allievo dentro, con una voce mancante, una rimandata e la firma del genitore in attesa.
```json
{
  "success": true,
  "data": {
    "enabled": true, "done": 4, "total": 8, "complete": false,
    "items": ["…"], "extraDocuments": [],
    "gate": "approved", "approvedAt": "2026-12-17T10:00:00.000Z",
    "access": { "status": "inside", "revokedAt": null, "revokedBy": null, "revokeNote": null },
    "outstanding": {
      "any": true,
      "todo": [{ "key": "medical_certificate", "title": "Certificato medico", "field": "medicalCertificate" }],
      "redo": [{ "key": "photo_signature", "target": "photo", "field": "photo", "reasons": ["face_not_visible"],
                 "note": null, "message": "Foto da rifare: il viso non si vede bene.",
                 "requestedAt": "2026-12-17T09:00:00.000Z", "requestedBy": "Giulia" }],
      "waiting": [{ "key": "guardian", "title": "Firma del genitore" }]
    }
  }
}
```

Esempio: via tolto.
```json
"gate": "pending_review", "approvedAt": null,
"access": { "status": "revoked", "revokedAt": "2026-12-17T11:00:00.000Z", "revokedBy": "Giulia",
            "revokeNote": "Rimanda il certificato medico entro venerdì." }
```

## 2. Push

| kind | quando | title | body | data |
|---|---|---|---|---|
| `fascicolo_approved` (c'era già) | il via, completo | Fascicolo approvato | L'autoscuola ha approvato il tuo fascicolo: puoi entrare nell'app. | `{ companyId, approvedAt, incomplete: false }` |
| `fascicolo_approved` | il via, a fascicolo incompleto | Fascicolo approvato | Puoi entrare nell'app. Nel fascicolo manca ancora qualcosa: lo trovi in home. | `{ companyId, approvedAt, incomplete: true }` |
| `fascicolo_revoked` (**nuovo**) | via tolto | Accesso sospeso | L'autoscuola ha sospeso il tuo accesso: completa il fascicolo per rientrare. | `{ companyId, revokedAt, note: string \| null }` |

- `incomplete` è nuovo: le build vecchie lo ignorano.
- Il tocco su `fascicolo_revoked` va al fascicolo, cioè alla schermata di blocco.
- Testi approvati da Tiziano il 17/12, titolo «Accesso sospeso» compreso.

## 3. Elenco notifiche (recupero): `GET /api/autoscuole/notifications`

- Il nuovo kind arriva solo alle app che lo dichiarano: `?supports=…,fascicolo_revoked` (come per `fascicolo_redo` e `fascicolo_approved`).
- Riga: `id: "fascicolo_revoked_<companyId>"` (lo stesso id della push), `kind: "fascicolo_revoked"`, `data: { companyId, revokedAt, note }`, `createdAt = revokedAt`.
- C'è finché il via non torna. Al via successivo la revoca si svuota e compare di nuovo `fascicolo_approved_<companyId>` con la data nuova.
- Nel recupero `fascicolo_approved` **non** ha `incomplete`: c'è solo nella push. Per la home vale `outstanding`.

## 4. Build vecchie dell'app

- I campi nuovi vengono ignorati.
- Dopo una revoca una build vecchia vede `gate: "pending_review"` e mostra l'attesa di conferma che c'è oggi: niente si rompe.
- `fascicolo_revoked` non arriva nel recupero alle build che non lo dichiarano. La push arriva comunque: va verificato che una build vecchia non la mostri come riga vuota o non crashi su un kind sconosciuto.

## 5. Da fare lato mobile (checklist `reglo-mobile/docs/features/notifications.md`)
- Tipi in `regloApi.ts`: `DossierAccess`, `DossierOutstanding`, `incomplete` sulla push, il kind `fascicolo_revoked`.
- Home: card del fascicolo quando `access.status === "inside" && outstanding.any`.
- Schermata di blocco quando `access.status === "revoked"`, con `revokeNote` e `revokedBy`.
- `NotificationOverlay` e inbox: `fascicolo_revoked`, e `?supports=` con il kind nuovo.

## 6. App bloccata: il server rifiuta le azioni nuove (`APP_BLOCKED`)

Con `access.status === "revoked"` (modulo Gestionale acceso) il server rifiuta le azioni con cui l'allievo **prende una guida** e, da quando lo ha deciso Tiziano (17/12/2026), anche **i quiz**:

| Azione | Endpoint |
|---|---|
| Prenotare una guida | `POST /api/autoscuole/booking-requests` |
| Orari e giorni prenotabili | le letture degli slot liberi e della mappa dei giorni (`getAllAvailableSlots`, `getDateAvailabilityMap`) |
| Accettare un posto liberato | `POST /api/autoscuole/waitlist/offers/[offerId]/respond` |
| Accettare uno scambio | `POST /api/autoscuole/swap/offers/[offerId]/respond` (solo `accept`) |
| Accettare un posto in una guida di gruppo | la risposta all'invito della guida di gruppo (solo `accept`) |
| Avviare un quiz | `POST /api/autoscuole/quiz/sessions` (tutte le modalità) |
| Avviare una scheda | `POST /api/autoscuole/quiz/schede/[schedaId]/start` |
| Avviare una scheda d'esame | `POST /api/autoscuole/quiz/exam-schede/[schedaId]/start` |
| Rispondere a una domanda | `POST /api/autoscuole/quiz/sessions/[sessionId]/answer` (anche a sessione già aperta) |
| Sala quiz (web) | l'accesso col codice quiz (`POST /api/sala-quiz/accesso`, HTTP 403) e, per chi era già collegato, avvio e risposte (HTTP 403) |

Risposta (stessa forma degli altri rifiuti, HTTP come oggi per `success: false`):
```json
{ "success": false, "code": "APP_BLOCKED", "message": "L'autoscuola ha bloccato l'app: completa il fascicolo per rientrare." }
```

- Quiz: restano leggibili elenchi, statistiche, risultati e le lezioni di teoria; chiudere o abbandonare una sessione già aperta resta possibile. Il quiz anonimo della sala quiz (senza codice) non c'entra.
- Le guide già prenotate restano. Restano aperti anche il fascicolo e il suo caricamento (`/api/autoscuole/me/fascicolo` e i documenti): è da lì che l'allievo rientra.
- Il controllo si fa sul server: l'app con `revoked` mostra già la schermata di blocco, quindi in pratica il codice lo vedono le build vecchie o chi arriva lo stesso. Se arriva `APP_BLOCKED`, l'app rilegge `/api/autoscuole/me/fascicolo` e va sulla schermata di blocco.
- Chi non ha mai avuto il via (`waiting_go`) non riceve `APP_BLOCKED`: lì valgono i controlli di oggi (fase «In attesa»).
- Il testo del `message` lo vede l'allievo: approvato da Tiziano il 17/12/2026.

