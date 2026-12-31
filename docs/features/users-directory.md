# Users Directory (Utenti)

Gestione degli utenti della company (titolari, istruttori, allievi) dalla sezione **Utenti** della web app, più i flussi di registrazione/invito che creano account.

## Files

| File | Ruolo |
|------|-------|
| `lib/actions/user.actions.ts` | `getCompanyUsers`, `createCompanyUser`, `updateUser`, `deleteUser`, `signUpUser` |
| `lib/actions/invite.actions.ts` | `createCompanyInvite`, `acceptCompanyInvite*` (web), `inviteAutoscuolaStudent` |
| `lib/account-deletion.ts` | `deleteAndAnonymizeUserAccount`, `releaseEmailIfOrphaned` |
| `app/api/mobile/invites/[token]/open/route.ts` | Solo redirect alla pagina web dell'invito, per le mail già spedite (REG-812: l'accept da app e le rotte `accept`/`context`/`create` sono state tolte) |
| `app/api/mobile/auth/student-register/check/route.ts` | REG-812: controllo del codice di invito e dell'email prima della registrazione a passi |
| `app/api/mobile/auth/student-register/route.ts` | Registrazione allievo self-service con codice scuola |
| `components/pages/AdminUsers/*` | UI Directory: tabella, dialog crea utente, dialog invito |

## Delete & riuso email (importante)

`deleteUser` rimuove la membership dalla company; se l'utente non appartiene più a **nessuna** company, l'account viene anonimizzato da `deleteAndAnonymizeUserAccount` (email → `deleted+<id>@deleted.reglo.local`, password/telefono null, ruolo `deleted`, token mobile/sessioni cancellati, inviti pending annullati, record istruttore staccato). Questo libera l'email per una futura ri-creazione.

**Lazy release degli orfani**: account rimasti senza membership ma con l'email ancora "vera" (cancellazioni precedenti al fix di luglio 2026, o company sparite) vengono anonimizzati al volo da `releaseEmailIfOrphaned(email)` quando qualcuno prova a (ri)creare un account con quella email. Chiamato in **tutti** i punti di creazione account:

1. `createCompanyUser` (Directory → Crea utente)
2. `signUpUser` (signup pubblico titolare)
3. `acceptCompanyInviteAndRegister` (accept invito web, modalità registrazione)
4. `POST /api/mobile/auth/student-register` (registrazione allievo con codice scuola)

Un account con almeno una membership NON viene mai toccato: lì l'errore "Esiste già un account con questa email" è legittimo (per gli inviti l'utente esistente usa la modalità accesso).

Nota: durante l'accept di un invito, la release annulla momentaneamente l'invito pending (fa parte dell'anonimizzazione) ma il flusso lo marca subito `accepted` per id — comportamento atteso.

## Creazione allievo dalla Directory

`createCompanyUser` con ruolo `STUDENT` accetta anche (facoltativi):
- `licenseCategory` + `transmission` — il **percorso patente**, mostrato nel dialog "Crea utente" (default: `defaultLicenseCategory`/`defaultTransmission` dai settings dell'autoscuola, fallback B/manual — stessa logica della registrazione mobile `student-register`)
- `assignedInstructorId` — assegnazione a un **istruttore autonomo** (validato: stessa company + `autonomousMode: true`, come `assignStudentToInstructor`); il select compare solo se esistono istruttori autonomi

Il dialog (`AdminUsersCreateDialog`) mostra i campi solo quando il ruolo scelto è Allievo e la company ha AUTOSCUOLE attivo. `studentPhase`/`phaseClassifiedAt` restano ai default: il badge "Conferma fase" continua a chiedere la classificazione al titolare.

## Lista Utenti (visualizzazione + ordinamento)

Pagina `app/[locale]/user/(autoscuole)/autoscuole/utenti/page.tsx` (dal 23/12/2026; `/admin/users` reindirizza coi filtri) → `AdminUsersPage`, dati da `getCompanyUsers`.

- **Percorso patente in lista**: per le sole righe **allievo** compare, sotto il badge ruolo, il percorso patente compatto `<categoria> · <trasmissione>` (es. `B · Manuale`), formattato via `TRANSMISSION_LABELS` (`lib/autoscuole/license.ts`). `getCompanyUsers` espone `licenseCategory`/`transmission` dal `CompanyMember`; gli inviti pending non li hanno (null → niente riga).
- **Ordinamento**: in «Filtri» → «Ordina per» (`UserFilters.tsx`: «Più recenti» / «Nome»), come in Allievi → URL param `?sort=name` (default `recent` = per data di creazione desc). È **server-side** in `getCompanyUsers` (param `sort`), applicato sull'intera lista prima della paginazione (`localeCompare('it')`), così è corretto anche tra pagine. Cambiarlo riporta a `page=1`.

Nella lista **Allievi** (`AutoscuoleStudentsPage`) esiste lo stesso toggle A-Z ma **client-side** (la lista è già tutta in memoria): riordina per nome *dentro ogni fase* (attesa/teoria/pratica/patentati), default `recent`.

> Nota UI: il select "Istruttore assegnato" nel dettaglio allievo usa `SelectContent className="z-[200]"` per aprirsi **sopra** il `DetailPanel` (z-[200]); senza, il dropdown si apriva dietro il pannello e sembrava non rispondere al click (stessa convenzione di `date-picker`/`time-picker`).

## Connessioni

- **Istruttori**: `deleteUser` di un istruttore → record `AutoscuolaInstructor` `inactive` + `userId: null`, guide future annullate operativamente (`operationallyCancelAppointmentsByResource`), con notifica agli allievi. **REG-1012**: il dialogo «Eliminare …?» lo dice prima («Ha 12 guide e 2 esami in programma: verranno annullati e gli allievi riceveranno un avviso. Per evitarlo, prima spostali su un altro istruttore dall'agenda.»). Il conteggio arriva da `GET /api/autoscuole/company-users/[userId]`, chiesto all'apertura della scheda; la selezione è la stessa di `deleteUser` (`instructorRemovalAppointmentsWhere` + testo `removalImpactText` in `lib/autoscuole/instructor-removal-impact.ts`). Le ore svolte restano nel report Ore guida (vedi [instructor-hours.md](instructor-hours.md)).
- **Allievi**: gli allievi si gestiscono SOLO dalla Directory (le vecchie `createAutoscuolaStudent`/`importAutoscuolaStudents` sono disattivate e rimandano alla Directory).
- **Mobile self-deletion**: usa lo stesso `deleteAndAnonymizeUserAccount`.
- **Ex allievi (REG-629)**: prima di togliere la membership, l'allievo viene archiviato in `AutoscuolaFormerStudent` (nome, motivo, percorso) e resta visibile all'ufficio nel tab «Ex allievi». La cancellazione azzera anche `signatureKey` e cancella da R2 foto e firma. Vedi [former-students.md](former-students.md).
