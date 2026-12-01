# Permessi per ruolo su API e server action (REG-822)

`requireServiceAccess("AUTOSCUOLE")` dice solo che chi chiama è un **membro**
dell'autoscuola: titolari, istruttori **e allievi**. Non basta mai per una
rotta o una action dello staff. Le stesse action sono raggiungibili da due
strade (rotte `api/autoscuole/*` col token dell'app, server action dal web),
quindi **la guardia di ruolo sta nella action**, non nella rotta.

## Guardie condivise — `lib/autoscuole/access.ts`

| Helper | Chi passa |
|---|---|
| `isStaffMember(membership)` | titolare, istruttore-titolare, istruttore, admin |
| `isOwnerMember(membership)` | titolare, istruttore-titolare, admin |
| `isStudentMember(membership)` | allievo (un admin non è mai trattato da allievo) |
| `ROLE_FORBIDDEN_MESSAGE` | messaggio unico del rifiuto per ruolo |
| `actionHttpStatus(res)` | 200 / **403** se il rifiuto è per ruolo / 400 |

Le rotte sottili usano `actionHttpStatus(res)` al posto di
`res.success ? 200 : 400`: un rifiuto per ruolo esce come 403. L'app mobile
tratta in modo speciale solo il 401.

**Eccezione: le rotte `road/*` restano a 200/400.** La coda di caricamento di
Road nell'app (`src/road/uploader.ts`) scarta un'operazione rifiutata solo se
il server risponde 400: con un 403 la ritenterebbe all'infinito.

## Regole

- **Nuova action o rotta dello staff**: subito dopo `requireServiceAccess`,
  `if (!isStaffMember(membership)) return { success: false, message: ROLE_FORBIDDEN_MESSAGE }`.
  Solo titolare: `isOwnerMember`.
- **Rotta che l'app allievo usa**: niente 403, l'allievo riceve **solo i propri
  dati** nella stessa forma. Oggi: `GET students` (la sua riga), `GET instructors`
  (senza telefono, impostazioni, conteggi), `GET settings` (senza account Stripe,
  codici Fatture in Cloud, testo di benvenuto WhatsApp), `group-lessons/invites`
  e percorsi patente (solo i propri).
- **Mai fidarsi di uno `studentId` mandato dal client** quando chi chiama è un
  allievo: si usa `membership.userId`. Le action `swap/*` (Passaguida) ignorano
  lo `studentId` del body e rifiutano chi non è allievo.
- `requireConsortium()` e `requireAffiliateSchool()` rifiutano gli allievi:
  anche un consorzio ha allievi fra i membri.

## Cosa è stato chiuso (1/12/2026)

- Letture di tutta la scuola: pagamenti (4 rotte), pratiche, scadenze, blocchi
  istruttore (malattie e ferie), guide di gruppo, ultima nota, ore completate,
  veicoli, panoramica, eccezioni di disponibilità, settimane pubblicate,
  percorsi d'esame Road.
- Scritture: `PATCH appointments/[id]/status`, `POST cases`,
  `PATCH cases/[id]/status`, `POST vehicles`, `POST locations` → staff;
  `POST instructors` → titolare.
- Server action solo web: push a tutta la scuola, cancellazione dispositivi
  push, push di prova, ricevuta di prova, modelli e regole dei messaggi
  automatici → titolare; le letture (allievi con avanzamento, crediti, cruscotto
  istruttori, richiamate, disponibilità settimanali, annullamenti tardivi,
  codici invito, comunicazioni) → staff.
- Rimosse `getUserById` e `getAllUsers` da `user.actions.ts`: server action
  senza autenticazione che leggevano qualunque utente, non usate da nessuno.

## Aperto

- **Istruttore non titolare sui pagamenti**: oggi legge `payments/*`. Lasciato
  com'è (decisione di Tiziano, 1/12), da rivedere in un giro futuro.
- `GET user-photos` resta aperta a tutti i membri dell'autoscuola (avatar).

## Test

- `tests/integration/autoscuole/reg822-role-guards.test.ts` — ogni action come
  allievo, istruttore e titolare.
- `tests/integration/autoscuole/reg822-student-own-data.test.ts` — dati propri
  dell'allievo e Passaguida.
- `tests/integration/api/autoscuole-role-status.test.ts` — 403 dalle rotte.
- `tests/integration/api/autoscuole-payments-bootstrap.test.ts` — caso allievo.
