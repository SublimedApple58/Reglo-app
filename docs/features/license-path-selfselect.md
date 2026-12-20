# Percorso patente — auto-selezione all'allievo self-registered (REG-410)

Quando un allievo si registra **in autonomia** dal mobile (self sign-up), al **primo accesso** deve scegliere da sé il proprio percorso patente (categoria + cambio). Gli allievi aggiunti manualmente dallo staff (web / inviti) **non** sono coinvolti: continuano ad avere la licenza impostata dal titolare.

## Modello dati

`prisma/schema.prisma` → `model CompanyMember`:

- `selfRegistered Boolean @default(false)` — `true` **solo** per chi si registra via `POST /api/mobile/auth/student-register`. Ogni altro percorso di creazione membership (staff web, inviti email, ecc.) resta `false`. Nessun backfill: tutti i membri esistenti restano `false` → mai gated.
- `licenseCategory String?` / `transmission String?` (già esistenti) — restano il luogo dove vive il percorso patente. Per un self sign-up ora nascono **NULL** (vedi sotto): è il NULL che, insieme a `selfRegistered`, attiva il gate.

Migrazione: `prisma/migrations/20260828000000_add_company_member_self_registered/` — `ALTER TABLE "CompanyMember" ADD COLUMN "selfRegistered" BOOLEAN NOT NULL DEFAULT false;` (additiva, no backfill).

Tassonomia condivisa: `lib/autoscuole/license.ts` → nuova costante `STUDENT_LICENSE_CATEGORIES = ['B','AMQ','B1','AM','A1','A2','A']` (i quadricicli dal 03/10/2026, REG-588) (+ type guard `isStudentLicenseCategory`). È il sottoinsieme di `LICENSE_CATEGORIES` che l'allievo può scegliere da sé (le pro/rimorchio BE/C/CE/D/DE restano staff-only). `TRANSMISSIONS` (`manual|automatic`) vale per **tutte** le categorie (auto e moto).

## File chiave

| Scope | File |
|------|------|
| Schema + migration | `prisma/schema.prisma`, `prisma/migrations/20260828000000_add_company_member_self_registered/` |
| Tassonomia | `lib/autoscuole/license.ts` (`STUDENT_LICENSE_CATEGORIES`, `isStudentLicenseCategory`) |
| Marca il self sign-up | `app/api/mobile/auth/student-register/route.ts` (`selfRegistered: true`; seed licenza/cambio **solo** in `fixed_default`) |
| Espone il flag al mobile | `app/api/autoscuole/me/route.ts` (campo `needsLicensePath`) |
| Endpoint self-set | `app/api/autoscuole/me/license-path/route.ts` (`PATCH`, self-scoped) |
| Setter owner (invariato) | `lib/actions/autoscuole.actions.ts` → `updateStudentLicensePath` |
| Setting `licensePathMode` (REG-424) | `lib/actions/autoscuole-settings.actions.ts` (schema/tipo/resolver/merge/backfill) |
| Toggle UI (REG-424) | `components/pages/Autoscuole/tabs/VehiclesTab.tsx`, `components/pages/Autoscuole/AutoscuoleResourcesPage.tsx` |

## Comportamento

### 1. Registrazione self (`student-register`)
La membership nasce con `selfRegistered: true`. Il seed della licenza dipende dal setting `licensePathMode` (vedi §"Modalità percorso patente"):
- **`student_choice`** (default): `licenseCategory`/`transmission` **non impostati** (NULL) → il NULL, con `selfRegistered`, attiva il gate mobile.
- **`fixed_default`**: `licenseCategory`/`transmission` seminati subito dai default azienda (`limits.defaultLicenseCategory` → fallback `B`, `limits.defaultTransmission` → fallback `manual`) → `needsLicensePath` è `false`, il gate **non** compare.

Il resto della logica (fase AWAITING/TEORIA/PRATICA, quiz seat, `AutoscuolaCase`) è invariato. Vale anche per chi si registra con **codice istruttore** (self sign-up a tutti gli effetti).

### 2. `GET /api/autoscuole/me`
Aggiunge al payload:
```ts
needsLicensePath: boolean   // membership.selfRegistered === true && !membership.licenseCategory
```
Additivo/retro-compat: i client vecchi lo ignorano. `membership` arriva già completa da `getActiveCompanyContext` (nessun `select` esplicito → include `selfRegistered`).

### 3. `PATCH /api/autoscuole/me/license-path` (nuovo, self-scoped)
- Solo `autoscuolaRole === "STUDENT"` (403 altrimenti).
- Solo `selfRegistered === true` (403 altrimenti — il percorso degli allievi manuali resta in mano allo staff).
- Body: `{ licenseCategory: STUDENT_LICENSE_CATEGORIES, transmission?: TRANSMISSIONS }`. Il `transmission` è valido per **tutte** le categorie; default difensivo `manual` se assente (il mobile lo invia sempre).
- **Idempotente**: se `licenseCategory` è già valorizzata (es. lo staff l'ha impostata nel frattempo) → no-op, risponde `needsLicensePath:false` senza sovrascrivere.
- Effetto: `updateMany` su `CompanyMember` (companyId+userId+STUDENT) → `licenseCategory` + `transmission`. Nessuna invalidazione cache extra (stesso pattern di `updateStudentLicensePath`).

## Guardia backend booking (server-side backstop, fix 2026-08-28)

Il gate mobile è client-side: un'app su bundle vecchio (rollout OTA in corso) o un client che salta il gate potrebbe prenotare senza percorso patente. Inoltre il titolare può avanzare la fase da web (AWAITING → PRATICA) senza che l'allievo abbia mai scelto. Perciò `ensureStudentCanBookFromApp` (`lib/actions/autoscuole-availability.actions.ts`) ora **blocca la prenotazione** quando `selfRegistered && !licenseCategory`, **in ogni fase prenotabile** (dopo i check AWAITING/TEORIA, quindi copre PRATICA/PATENTATO). Messaggio: *"Seleziona il tuo percorso patente nell'app prima di prenotare le guide."* È **non bypassabile**: cambiare fase da web non sblocca la prenotazione finché la licenza è NULL. Copre tutti i 3 call-site (slot disponibili + richiesta prenotazione). Non tocca gli allievi manuali (`selfRegistered=false`), gestiti dallo staff.

## Modalità percorso patente (REG-424)

Setting a livello autoscuola `licensePathMode: 'fixed_default' | 'student_choice'` (default **`student_choice`** → zero regressioni, comportamento REG-410 invariato). Vive in `CompanyService.limits` (JSON, no colonna Prisma), stesso plumbing degli altri setting veicoli.

- **`student_choice`**: l'allievo self-registered sceglie il percorso al primo accesso (gate mobile REG-410). È il comportamento storico.
- **`fixed_default`**: al self sign-up viene assegnato d'ufficio il "Percorso patente di default" (`limits.defaultLicenseCategory`/`defaultTransmission`); il gate mobile **non** compare, il titolare cambia a mano dalla scheda allievo.

**Transizione allievi esistenti**: passando a `fixed_default`, un `updateMany` fa **backfill** dei self-registered con `licenseCategory` NULL → assegna categoria+cambio di default (così non restano appesi al gate in una modalità che non li fa più scegliere). Idempotente, tocca solo `autoscuolaRole=STUDENT, selfRegistered=true, licenseCategory=null`.

**Plumbing** (`lib/actions/autoscuole-settings.actions.ts`): zod schema, tipo `AutoscuolaSettingsData`, resolver di lettura, merge in update, persistenza in `nextLimits`, backfill al passaggio a `fixed_default`.

**UI** (Impostazioni → Veicoli): toggle "Scelta libera del percorso patente" (`VehiclesTab.tsx`, wiring in `AutoscuoleResourcesPage.tsx`). Attivo = `student_choice`. La card "Percorso patente di default" è visibile **solo** in `fixed_default`, con collapse animato height+opacità (`AnimatePresence`/`motion.div`, stesso idioma usato allora da `VoiceSettingsPane`). Nessuna migrazione DB, nessuna OTA (comportamento mobile guidato dalla registrazione backend).

## Connessioni

- → **Booking Engine / Availability**: `ensureStudentCanBookFromApp` ora rifiuta i self-registered con `licenseCategory` NULL (oltre a AWAITING/TEORIA) → backstop server-side del gate mobile.
- → **Student Phase**: ortogonale alla fase. Il gate mobile è mostrato **prima** della home per-fase (a prescindere da AWAITING/TEORIA/PRATICA). L'avanzamento fase da web NON sblocca la prenotazione se manca la licenza. Vedi `features/student-phase.md`.
- → **Vehicles / License**: `licenseCategory`+`transmission` guidano lo slot-matching category-aware solo se `vehiclesEnabled`. Durante la finestra pre-selezione (NULL) il gate blocca comunque l'uso dell'app, quindi nessuna prenotazione avviene con licenza NULL.
- → **Users Directory / creazione manuale**: `createCompanyUser` e gli inviti **non** settano `selfRegistered` → mai gated (la licenza la mette lo staff). Vedi `features/student-phase.md` §"Creazione account allievo da web".
- → **Aspetto / Agenda**: la directory allievi bootstrap legge `licenseCategory`/`transmission` per il colore-per-patente; un self sign-up pre-selezione ha licenza NULL finché non sceglie (non ancora in agenda).
- → **Mobile**: gate bloccante `LicensePathGateScreen`. Vedi `reglo-mobile/docs/features/license-path-gate.md`.

## Nota prodotto (REG-410)
Il **tipo di cambio** è una scelta **obbligatoria** e prominente al pari della categoria (nessun default; la conferma è bloccata finché non sono scelti sia categoria sia cambio) — decisione di Tiziano 2026-08-28.

## REG-812 (27/11/2026)

In app il «gate» non è più una schermata dentro le tab: è lo step `license` dell'onboarding (`lib/autoscuole/student-onboarding.ts`), prima delle disponibilità. Regola, rotta di salvataggio e backstop sulla prenotazione non cambiano. Vedi `student-availability-onboarding.md`.
