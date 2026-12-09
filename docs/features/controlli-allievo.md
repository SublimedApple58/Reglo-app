# Controlli sui dati dell'allievo (libreria comune, REG-852)

Gestionale **T-1.10**. Un controllo, una sola implementazione: la usano il
fascicolo (Fase 1) e la Motorizzazione (003 #13, che aggiunge solo i controlli
d'invio: XML, doppioni sul Ministero, credito, collegamento). Riferimenti:
`plans/gestionale/002-fase1-fase2-analisi-prodotto.md` §4.1, §8.3;
`plans/gestionale/003-integrazione-motorizzazione-progetto.md` §5.3.

**Inerte a modulo «Gestionale» spento**: la libreria è pura e nessun flusso la
chiama ancora (i dati arrivano con T-1.3 anagrafica, T-1.4 documenti, T-1.9
certificato). L'unica scrittura, `applyCaseReadiness`, non fa niente se
`limits.gestionaleEnabled` non è `true`.

## Gravità e semaforo
| Gravità | Semaforo | Ferma `ready`? | Esempi |
|---|---|---|---|
| `error` | ❌ mancante / scaduto / non valido | sì | documento scaduto, visita oltre 3 mesi, foto fuori misura, genitore mancante |
| `review` | 🟡 da guardare | sì, finché la segreteria non conferma (`confirmedCodes`) | codice fiscale diverso da nome, data, sesso o luogo |
| `notice` | avviso | no | omocodia, stato estero cessato, comune cessato senza «oggi», età sotto il minimo, documento che scade entro 30 giorni |

Voci del fascicolo (`DOSSIER_ITEMS`): dati personali, codice fiscale,
residenza, documento d'identità, permesso di soggiorno (solo extra UE/SEE/CH),
certificato medico, foto, firma, genitore (solo minorenni), percorso. Ogni voce è
`ok` / `review` / `missing`; `done`/`total` danno il «6 su 8».

## Regole
- **Codice fiscale**: forma, carattere di controllo, omocodia (avviso), coerenza
  con cognome, nome, data, sesso (🟡) e luogo (🟡; codice Z che l'elenco non ha =
  stato cessato = avviso).
- **Luogo di nascita**: dall'elenco REG-879 (`lib/geo/italian-places.ts`), valido
  alla data di nascita. Comuni cessati senza «oggi» e stati esteri non più
  esistenti = **avviso, mai errore** (Tiziano, 8/12/2026).
- **Residenza**: comune di oggi, CAP a 5 cifre, toponimo ≤ 6, indirizzo ≤ 34,
  civico ≤ 6 (limiti del Ministero). Nome e cognome ≤ 35.
- **Età** (art. 115 CdS, `MIN_AGE_BY_CATEGORY`): AM/AMQ 14; A1, B1 16; A2, B, BE,
  C1, C1E 18; A 24 (20 con A2 da 2 anni); C, CE 21 (18 con CQC); D1, D1E 21; D, DE
  24 (21 con CQC). Sotto il minimo è **solo un avviso** (ci si iscrive anche mesi
  prima). Diventerà bloccante all'invio solo quando sarà chiaro da quando si può
  presentare la domanda: domanda 19 del 003 §8. CQC, CQCP, ADR: nessuna età.
- **Minorenne** (< 18 anni oggi) → serve il genitore, `completed`.
- **Documento / permesso**: numero e scadenza presenti, non scaduto.
- **Certificato medico**: protocollo, chi ha visitato, visita non nel futuro e
  entro 3 mesi (6 con la commissione), certificato non scaduto.
- **Foto e firma**: `checkPortalImage` con le misure dell'Appendice B
  (`lib/portal-image-specs.ts`).
- Le date sono `YYYY-MM-DD`; «oggi» lo passa chi chiama, in ora di Roma.

## Scrittura sulla pratica
`applyCaseReadiness(db, { caseId, companyId }, evaluation)`:
- modulo spento → niente;
- pratica `incomplete`/`ready` → stato, `readinessIssues`, `readyAt` (la prima
  volta che è diventata pronta; null se smette);
- pratica in uno stato di F3 → solo `readinessIssues`.
`readinessIssues` = `ReadinessIssue[]` (`code`, `severity`, `item`, `field`,
`actor`, `message`): `field` è la destinazione del link «Correggi» (T-1.37), `actor`
dice chi deve agire (allievo, genitore, segreteria).

## File
- `lib/autoscuole/student-checks/` — `types.ts`, `tax-code.ts`, `places.ts`,
  `age.ts`, `dossier.ts` (`evaluateDossier`, messaggi), `readiness.ts`
  (`applyCaseReadiness`), `index.ts` (solo la parte pura)
- Test: `tests/unit/autoscuole/student-checks.test.ts`

## Connected features
- **Pratica** (`cases-deadlines.md`, REG-847) — scrive `ready`/`readyAt`/`readinessIssues`.
- **Elenco comuni** (`elenco-comuni.md`, REG-879) — luogo di nascita e residenza.
- **Foto e firma Portale** — `lib/portal-image-specs.ts`.
- **Motorizzazione (F3)** — 003 #13 la riusa per i controlli prima dell'invio.

## Il fascicolo nell'app (REG-862, REG-877)
`GET /api/autoscuole/me/fascicolo` (solo allievi, altri ruoli 403; senza login 401,
manutenzione o servizio spento 400 col messaggio, errori inattesi 500 «Errore interno.»)
→ `{ enabled: false }` a modulo «Gestionale» spento; acceso → `buildAppDossier`
(`lib/autoscuole/student-checks/app-dossier.ts`, puro): le otto voci delle
anteprime REG-844 (dati anagrafici, codice fiscale, documento con il permesso di
soggiorno quando serve, residenza, foto e firma, certificato medico, contratto e
privacy, firma del genitore solo per i minorenni), ognuna con `state`
(`done`/`todo`/`waiting`/`review`), riga di dettaglio, parola a destra, `fields`
e `issues[].field` = destinazione dei link diretti dell'app
(`/fascicolo/<voce>?campo=<field>`, REG-877). Oggi i dati arrivano da
`User` (anagrafica di REG-845: nome, cognome, codice fiscale, sesso, nascita,
cittadinanza, residenza — dal 9/12/2026; più `image`/`signatureKey`) e dai campi
`medical*` della pratica; documenti, genitore e contratto (REG-848, per ora
sempre «Da firmare») si aggiungono nella route quando ci sono. «Dati anagrafici»
chiede anche la cittadinanza: dopo la sola tessera (REG-853) resta da fare
finché non arriva il passo della residenza (REG-855). Foto e firma
contano se ci sono; la conformità al Portale arriva con le misure salvate
(T-1.14). Solo lettura: non scrive la pratica.
