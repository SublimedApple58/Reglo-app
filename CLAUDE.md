# CLAUDE.md — Reglo (Web + Backend)

## Commands

| Command | Purpose |
|---------|---------|
| `pnpm dev` | Dev server + Trigger.dev worker (uses `.env.dev`) |
| `pnpm build` | Production build (dev env) |
| `pnpm build:prod` | Production build (prod env) |
| `pnpm lint` | ESLint |
| `pnpm test` | All Jest tests (unit + integration) |
| `pnpm test:unit` | Unit tests only |
| `pnpm test:integration` | Integration tests (runs in band) |
| `pnpm test:e2e` | Playwright E2E tests |
| `pnpm migrate:dev` | Prisma migrate (dev DB) |
| `pnpm migrate:prod` | Prisma migrate deploy (prod DB) |
| `pnpm studio:dev` | Prisma Studio (dev DB) |
| `pnpm studio:prod` | Prisma Studio (prod DB — read with care) |
| `pnpm db:dev:query "<SQL>"` | Read-only SQL query against dev DB |
| `pnpm db:prod:query "<SQL>"` | Read-only SQL query against prod DB |
| `pnpm trigger:dev` | Trigger.dev worker locale (ambiente `dev`, non deploya niente) |
| `pnpm trigger:deploy:prod` | Deploy dei job Trigger.dev — **va sempre in PRODUZIONE**, non esiste un equivalente staging (vedi sotto) |

After schema changes: `npx prisma generate`

## Git flow & Staging

Ambienti: **dev** (locale, `.env.dev`) → **staging** (branch `staging` → `staging.reglo.it`, DB Neon dedicato, `APP_ENV=staging` = invii esterni no-op, **CONDIVISO** con gli altri dev) → **prod** (`main` → `app.reglo.it`). Lavori grossi: **feature branch dedicato su entrambi i repo** (`reglo` + `reglo-mobile`), mai diretto su `main` finché non finito/approvato.

Flusso pre-rilascio (regola d'oro: `staging` è condiviso → **non shippare a freddo**):
1. `git fetch origin && git merge origin/staging` **nel tuo branch** → allinea migrazioni/commit altrui, risolvi conflitti.
2. `pnpm ship:staging` (merge feature→staging + push, Vercel rideploya) → `pnpm migrate:staging` se ci sono migrazioni nuove.
3. QA su `staging.reglo.it`.
4. Rilascio prod (solo con OK utente): merge → `main`, `pnpm migrate:prod`, `pnpm trigger:deploy:prod` se cambiano i job; mobile via OTA.

> ⚠️ **I job Trigger.dev non hanno uno staging.** Il progetto Trigger.dev è uno
> solo e `trigger:deploy:prod` è l'unico script rimasto: `trigger:deploy:dev` e
> `trigger:deploy:staging` esistevano ma deployavano nello stesso posto — cioè
> in produzione — e il 19/09/2026 hanno mandato in prod dei job che si
> aspettavano una colonna presente solo su dev e staging (REG-498). Sono stati
> rimossi. Quindi: **il passo 2 non deploya nessun job**, e i job nuovi o
> modificati arrivano in produzione solo al passo 4, insieme alla migrazione che
> gli serve.

Dettagli: [docs/architecture/git-flow.md](docs/architecture/git-flow.md) · staging operativo (account test, comandi, accesso): [docs/STAGING.md](docs/STAGING.md). Nuova integrazione "che invia" → guardala con `externalSendsDisabled()`.

## Conventions

- TypeScript strict mode, 2-space indentation
- `@/*` path alias for all imports
- Server actions (`"use server"`) for mutations, server components for data fetching
- Zod for input validation, `formatError()` for error responses
- Kebab-case file names, PascalCase component exports
- Short imperative commit messages, single-change scope
- UI: Radix UI + Tailwind CSS 4 + CVA. Colori (UI v2, dic 2026): bianco e neutri, testo `#222222`, CTA primaria lime `--brand` (#C8F169) con testo `--brand-on` nelle sezioni principali, nera #222 nelle secondarie a tutto schermo (token `--cta`); niente rosa, giallo, navy o blu nell'interfaccia (restano i colori che sono dati). Raggi come il mobile: `--radius` 12 per controlli, `rounded-card` 20 per card e dialog, `rounded-hero` 24 per la protagonista. Regole complete in `docs/design-system.md` §0.3 e §0.2
- Icons: set a linea del mobile `components/ui/line-icon.tsx` (prima scelta), poi `@tabler/icons-react` con `stroke={1.6}`; icone 3D solo `components/ui/v2/icon-3d.tsx` (stessi file del mobile)
- Env: `.env.dev`, `.env.staging`, `.env.prod` via `DOTENV_CONFIG_PATH`. Never commit `.env.*`. Staging = isolated DB + `APP_ENV=staging` (external sends no-op). See `docs/architecture/environments.md`.
- Run `pnpm lint` before PRs
- **«RIDUCI MOVIMENTO» NON SPEGNE NIENTE (regola fissa di Tiziano, 2026-10-25)**: in tutto lo sviluppo `prefers-reduced-motion` non deve mai spegnere né ridurre animazioni e transizioni. Niente `useReducedMotion()` per decidere se animare, niente `MotionConfig reducedMotion="user"`, niente media query `prefers-reduced-motion` che azzerino `animation`/`transition`, niente `motion-reduce:`. Dettagli e codice vecchio da allineare in `docs/design-system.md` §6.
- **UI v2, regole di Tiziano (20/12/2026, valgono per tutta la web app)**:
  - volti solo con `NameAvatar`: foto, altrimenti iniziali scure su tinta viva dal nome (mai blu né grigi); per gli istruttori il colore di Impostazioni → Aspetto;
  - pill per navigare tra sottosezioni, `SegmentedControl` per filtrare dentro una sezione; righe con hover o selezione = `.v2-row` (la lastra comprende la casella);
  - righe di spiegazione solo se servono, corte e attaccate al titolo;
  - un modulo non si sposta MAI mentre si cerca: le scelte da elenchi lunghi stanno in una vista a parte, con i suggeriti subito, prima di scrivere;
  - quando cambia una parte di un pannello sfuma solo quella, mai tutto il pannello;
  - ricerca nelle barre delle pagine = sempre `ExpandingSearch` (bottone con la lente che si allarga), mai un campo sempre aperto; nelle viste di scelta il campo resta aperto;
  - **CARICAMENTI (REGOLA FISSA, Tiziano 23/12/2026)**: ogni pagina e ogni tab che carica dati ha uno skeleton totale con la stessa impalcatura, testata e filtri compresi; un solo stato di caricamento; i dati entrano tutti insieme con una sola dissolvenza di opacità di 240 ms, senza spostamenti dal basso e senza layout shift; componente unico riusato (`Reveal` + `SkGhost` in `components/ui/skeleton-v2.tsx`; esempi: `StudentsSkeleton`, `components/students-v2/ProfileSkeleton.tsx`);
  - **UNA SOLA CTA PRIMARIA per schermata** (Tiziano 23/12/2026), pannelli e tab visibili compresi: se c'è già, le altre sono secondarie; negli stati vuoti l'azione è secondaria. La primaria è quella del mobile: lime pieno `--brand` con testo e icona verde scuro `--brand-on`, 600 (`Button` default, `Btn variant="primary"`). **Lime SOLO per la CTA principale della pagina** nelle sezioni principali (Agenda, Allievi, Road, Segretaria); in ogni foglio, pannello, dialog e popover (Tiziano 25/12/2026) e nelle sezioni secondarie a tutto schermo (Impostazioni con tutte le sottosezioni, Utenti salvo «Crea utente» che è lime, Ore guida, Centro assistenza) la CTA primaria è NERA #222 con testo bianco, sempre una sola per vista. Lo fa il token `--cta` (`data-section` messo da `AutoscuoleShell`): nei componenti si scrive `bg-cta text-cta-on hover:bg-cta-hover`, mai `bg-brand`, per una CTA; le pill attive restano nere piene. Niente azioni di massa su cose da controllare una per una (es. pagamenti);
  - **Mappe di Road** (Tiziano 25/12/2026): la mappa mostra e inquadra sempre ciò a cui si riferisce l'elenco (pill, filtro, riga scelta), con un movimento morbido e veloce. Segnaposti mai neri; tracciati e tratteggi neutri e sobri (grafite, sottili, alone bianco); lime solo come accento piccolo (arrivo, posizione, scelta), mai a contatto col nero;
  - bottone secondario = `Button variant="secondary"`, grigio pieno `#f2f2f2` raggio 12 senza bordo, alto come la CTA accanto; solo icona = tondo grigio o nudo; mai bianco col filo (Tiziano 23/12/2026);
  - nel client, dati da GET in parallelo e avviati presto, non da server action (Next le mette in fila);
  - tessere e card in evidenza con l'ombra delle card del mobile v2 (`shadow-[var(--shadow-v2-card)]` = `V2_SHADOW.card`, raggio `rounded-card` 20, protagonista `rounded-hero` 24); all'hover `--shadow-v2-card-hover` (200 ms). Token e componenti specchio del mobile in `docs/design-system.md` §0.3 (`components/ui/v2/`). Icone 3D della web app sulle card principali, a linea nei livelli secondari (righe, contatti): l'equilibrio di Aula e della sala quiz (Tiziano, 20/12/2026);
  - anteprime HTML: niente note di debug sulla tavola, barra in alto col solo simbolo (senza la scritta «Reglo»).
  - una sezione v2 arriva su staging già PREDEFINITA, senza parametri nell'URL, con lo stesso interruttore dell'Agenda v3 (consorzi e affiliate esclusi, `?v2=0`/`?v3=0` riapre la vecchia);
  - selettori che cambiano il modulo (tipo, tab): stesso componente sempre montato nella stessa posizione per tutti i rami, l'indicatore scorre al tocco e il contenuto arriva dopo in dissolvenza; mai un ramo che lo rimonta.
- **RESPONSIVE (regola permanente)**: ogni modifica o pagina nuova deve essere responsive e curata anche da telefono (controllo a 390px), in particolare il **backoffice interno** (`app/[locale]/backoffice/**`, `app/[locale]/backoffice-sign-in/**`, `components/pages/Backoffice/**`): niente scroll orizzontale della pagina, target touch ≥ 44px, tabelle → colonne essenziali o card sotto `md`, navigazione che scorre invece di troncare. Breakpoint, pattern e checklist in `docs/design-system.md` §8b.

## Documentation

All feature and architecture docs are in `docs/`. Read `docs/INDEX.md` to find the relevant feature.

**Design system:** `docs/design-system.md` — **OBBLIGATORIO leggerlo prima di ogni lavoro di UI** (pagina, componente, dialog, stile, animazione), a partire da §0 (regole comuni a tutte le piattaforme Reglo). CSS variables, Tailwind tokens, shadows, typography classes, component catalog.

### Action Flows

#### CREATE a new feature
1. Read `docs/INDEX.md` — check if a related feature already exists
2. Read `docs/impact-map.md` — identify which existing features your new feature will connect to
3. Read connected feature docs in `docs/features/` — understand interfaces and patterns
4. Implement the feature following existing patterns
5. Create `docs/features/<new-feature>.md` — document files, models, functions, connections
6. Update `docs/INDEX.md` — add the new feature entry
7. Update `docs/impact-map.md` — add connections from/to existing features

#### MODIFY an existing feature
1. Read `docs/INDEX.md` — find the feature file
2. Read `docs/features/<feature>.md` — understand all files involved
3. Read `docs/impact-map.md` — find connected features
4. Read each connected feature doc — understand what might break
5. Make the change
6. Verify connected features still work (check imports, types, function signatures in connected files)
7. Update `docs/features/<feature>.md` if the change alters files, models, or behavior

#### DELETE / REMOVE a feature
1. Read `docs/features/<feature>.md` — list ALL files involved
2. Read `docs/impact-map.md` — find ALL features that depend on this one
3. Read each connected feature doc — plan how to remove dependencies
4. Remove the feature code
5. Update connected features to remove references
6. Delete `docs/features/<feature>.md`
7. Update `docs/INDEX.md` and `docs/impact-map.md`

## Debugging on the production database

For investigating bugs reported by real autoscuole, query prod read-only:

```bash
# Inline query
pnpm db:prod:query "SELECT id, name, email FROM \"User\" WHERE email LIKE '%@reglo.it' LIMIT 5"

# From a file
pnpm db:prod:query --file scripts/queries/find-stale-appointments.sql
```

`scripts/db-query.mjs` enforces a leading-keyword guard: only `SELECT`, `WITH`, `EXPLAIN`, `SHOW` are allowed. `INSERT/UPDATE/DELETE/DROP/...` are refused with a clear error. Output is JSON (BigInt serialised as string) plus a row count on stderr.

For visual browsing of prod (read AND edit — use with care): `pnpm studio:prod`. Avoid edits unless explicitly told to do so by the user.

**When debugging on prod:**
1. Start by identifying the company: `pnpm db:prod:query "SELECT id, name FROM \"Company\" WHERE name ILIKE '%<keyword>%'"`.
2. Scope every follow-up query by `companyId` to avoid cross-tenant leakage in your reasoning.
3. Never propose or run a write against prod without showing the SQL to the user first and getting an explicit go-ahead.

## Agent Instructions

- Before planning, ask relevant technical questions to remove ambiguity.
- Organize plans into independent high-level steps.
- When backend changes require running scripts or migrations, explicitly say so.
- **Always follow the Action Flows above. Always consult docs/impact-map.md before completing a change.**
