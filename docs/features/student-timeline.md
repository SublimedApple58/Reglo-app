# «Il tuo percorso» — timeline dell'allievo (REG-1005)

Le tappe della pratica di un allievo, già ordinate, in una risposta sola. L'app le disegna nell'ordine in cui arrivano.

## Endpoint

| Route | Chi | Note |
|---|---|---|
| `GET /api/autoscuole/me/timeline` | l'allievo per sé | `viewer: "student"` |
| `GET /api/autoscuole/students/[id]/timeline` | staff della stessa autoscuola | `viewer: "staff"`: in più la tappa `driving_ready` |

Oggi le legge solo l'app (`reglo-mobile`); la web app non le usa.

## File

- `lib/autoscuole/timeline.ts`: `composeTimeline` (puro: tappe e campi), `orderTimeline` (puro: ordine e stato), `buildStudentTimeline` (lettura dal DB, un percorso per `AutoscuolaLicensePath`), `loadDossierStep` (fascicolo).
- `tests/unit/autoscuole/timeline.test.ts`: casi A–I del piano mobile `plans/allievi/006-percorso-casi-reali.md` più allievo18.

## Contratto

`{ now, paths: [{ id, label, items: TimelineItem[] }] }`. Ogni item: `id`, `kind`, `at` (ISO o null), `state`, più i campi della tappa.

`state`: `done` · `incomplete` (non fatta e rimasta indietro: dopo di lei c'è già qualcosa di fatto; oggi solo il fascicolo) · `next` (una sola: la tappa che l'allievo ha davanti) · `upcoming`.

| `kind` | Si vede quando | Fatta quando | `at` | Campi |
|---|---|---|---|---|
| `enrollment` | sempre | sempre | `case.enrolledAt` o `member.createdAt`, mai dopo la prima guida o esame | `schoolName`, `beforeReglo` |
| `dossier_complete` | Gestionale acceso e fascicolo attivo (`dossierActiveFor`), solo sul percorso di oggi | `loadAppDossier().complete`: la completezza vera, **mai il via** (`dossierApprovedAt`, che dal REG-981 si dà anche a fascicolo incompleto) | ultima conferma della segreteria (`AutoscuolaDocument.confirmedAt`, `AutoscuolaSignature.reviewedAt`); null se non fatta | `missingCount` = da fare + da rifare (`dossierOutstanding`); 0 con tutto in verifica |
| `theory_lessons` | almeno una presenza in Aula (solo lezioni già finite, REG-1010) | esame di teoria superato | ultima presenza | `count` |
| `theory_exam` | presenze o esami di teoria registrati; oppure fase TEORIA, o AWAITING con la fase Teoria accesa, se la pratica non è già oltre | esito idoneo (o «prima di Reglo» se la pratica è oltre senza esame registrato) | giorno dell'esame | `attempt`, `outcome`, `timeTbd`, `place`, `ref` |
| `pink_sheet` | sempre | `pinkSheetIssuedAt`, teoria superata, fase PRATICA/PATENTATO, una guida completata o patente | data di rilascio o dell'esame; altrimenti null con `beforeReglo: true` («Già preso») | `validUntil`, `expired` |
| `driving_lessons` | sempre | almeno una guida completata | ultima guida completata (non fatta: la prossima prenotata) | `count {done, total}`, `firstAt` (prima guida fatta, o prossima prenotata), `ref`/`instructorName` della prenotata |
| `driving_ready` | solo staff | `examReady` | `examReadyAt` | `markedBy` |
| `driving_exam` | sempre | esito idoneo | giorno dell'esame | come `theory_exam` |
| `license` | sempre | `obtainedAt` o esame di guida superato | quel giorno | `deadline` (scadenza foglio rosa) |

Tolti il 27/12/2026 (prima che l'app con la timeline uscisse in OTA): `first_lesson` (assorbita in `driving_lessons.firstAt`) e `required_lessons` (niente conto delle ore: l'esame si prenota quando si vuole).

## Regole dell'ordine (`orderTimeline`)

1. Le fatte con data, per data; stesso giorno: ordine della pratica, poi l'ora. `driving_lessons` si ordina con `firstAt`.
2. Le fatte senza data e le `incomplete` vanno subito prima della prima tappa già messa che le segue nella pratica.
3. Le non fatte, nell'ordine della pratica (tentativi per numero): la data non le sposta. La prima è `next`.

Un fascicolo incompleto è `next` solo se dopo di lui non c'è niente di fatto (in attesa del via); altrimenti è `incomplete` al suo posto e `next` è la tappa che l'allievo ha davanti (decisione di Tiziano, 27/12/2026).
