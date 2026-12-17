# REG-872 — Allievi già iscritti quando si accende il modulo Gestionale

Fonte: `~/Developer/reglo/plans/gestionale/010-allievi-esistenti-attivazione-modulo.md`. Vincono le «Decisioni di Tiziano (17/12/2026)».
Solo web e backend. Il mobile non si tocca: le modifiche all'app eventualmente necessarie si segnalano a Tiziano.

## Obiettivo
Per ogni autoscuola, una scelta su cosa fare con gli allievi già iscritti all'accensione del modulo:
- **«no»**: non vengono bloccati né disturbati;
- **«sì»**: compilano tutti il fascicolo.

Il contratto firmato su carta vale come firmato. Il gate del Primo accesso, il profilo e la conversione delle pratiche si sistemano di conseguenza. Tutto resta dietro il modulo Gestionale.

## Analisi di prodotto (17/12)

Ho letto il piano 010, `gate.ts`, `first-access-gate.ts`, `case-conversion.ts`, `backoffice.actions.ts`, `profile/route.ts`, `load-app-dossier.ts` e la route `me/fascicolo`. Ho guardato anche, in sola lettura, come l'app nuova (reg-966) e quella vecchia (master) leggono le risposte del server.

**In breve:** basta il server. Con le regole sotto l'app non va toccata. Non servono migrazioni: tutto sta nei `limits`, che sono già JSON, e nei campi che esistono già.

### La base comune: chi è «già iscritto»

- **Regola:** è già iscritto chi è un allievo dell'autoscuola creato **prima dell'accensione del modulo**, cioè con `CompanyMember.createdAt` precedente a quel momento.
- **Il momento dell'accensione** oggi non è salvato da nessuna parte. Lo aggiungo nei `limits` come `gestionaleSince`, scritto alla prima accensione.
- **Le 2 autoscuole già accese in prod** non hanno questa data. Per loro vale la data di rilascio del modulo (8/12).
- **La regola si calcola quando serve, non si scrive** sui singoli allievi. Quindi è reversibile cambiando la scelta.

### Punto per punto

| # | Cosa | Fisso o configurabile | Dove sta | Chi lo vede | Cosa riuso |
|---|---|---|---|---|---|
| 1 | Scelta «gli allievi già iscritti compilano il fascicolo? sì/no» | **Configurabile per autoscuola.** Finché nessuno sceglie vale «no», cioè come oggi | `limits.gestionaleExistingStudents` (`"skip"` o `"dossier"`, assente = non ancora scelto) | **Backoffice**: scelta nella card Gestionale. **Titolare web**: dialog «Come vuoi gestire gli allievi già iscritti?» che compare finché la scelta manca | `BackofficeGestionaleCard`, il montaggio del dialog delle novità in `AutoscuoleShell`, il salvataggio dei `limits` con invalidazione della cache |
| 1-no | Con «no» | Fisso | Server: la route `me/fascicolo` risponde `enabled:false` a quell'allievo | **Allievo app**: niente card del fascicolo, niente blocco. Le schermate dell'app nuova già si spengono con `enabled:false`. **Titolare web**: la scheda Fascicolo resta e la segreteria può compilare. Questi allievi però non finiscono in «Via in sospeso» | `enabled:false` è la risposta che oggi si dà a modulo spento |
| 1-sì | Con «sì» | Fisso | Il cancello si ricava: già iscritto e mai approvato vale `pending_review` | **Allievo app nuova**: entra nel flusso di iscrizione finché la segreteria non dà il via. **App vecchia**: nessun blocco, come oggi. **Titolare web**: tutti in «Da dare il via» o «Via in sospeso». La fase resta quella che hanno (`keepsPhaseOnApproval`) | `dossierGateOf`, `awaitsApproval`, «Dai il via» |
| 2 | Criticità A: il gate del Primo accesso | Segue la scelta | `first-access-gate.ts`: salta i già iscritti, la regola la decide il punto 1 | Allievo app | — |
| 3 | Criticità D: nome rifiutato | Fisso | `profile/route.ts`. Il cellulare si salva sempre. Il nome si blocca solo per un allievo che ha il fascicolo attivo (con «no» non si blocca neanche). Lo staff non è mai bloccato. Il 403 resta, con il messaggio «Il cellulare è salvato. Il nome lo cambia la segreteria» | Allievo, istruttore e titolare in app. L'app vecchia mostra già `err.message` | — |
| 4 | Conversione delle pratiche in una transazione | Fisso | `backoffice.actions.ts`: salvataggio del servizio e `convertCompanyCases` nella stessa `$transaction` (timeout 30 s) | Backoffice | `convertCompanyCases` accetta già un `TransactionClient` |
| 5 | Contratto su carta vale come firmato | **Fisso per tutti i già iscritti**, con «sì» e con «no» | `appDossierFromRows` riceve `contractOnPaper` e la voce «Contratto e privacy» risulta fatta. Nessuna riga finta nel registro delle firme | **Allievo**: non deve firmare il contratto di Reglo. **Titolare web**: nella scheda vede «Firmato su carta» | `load-app-dossier.ts`, usato sia dall'app sia da staff-view, quindi il risultato è uguale nei due posti |

### Facoltativi: secondo me convengono tutti e tre

| | Cosa | Consiglio | Costo |
|---|---|---|---|
| **G** | Nella conversione: foglio rosa ancora valido (`pinkSheetExpiresAt` futura) → pratica `pink_sheet` invece di `incomplete` | **Sì.** È una riga in più nell'SQL ed evita pratiche «da iniziare» sbagliate per chi ha già il foglio rosa | 1 pt |
| **I** | Foto vecchie considerate già viste: alla scelta, `photoVerifiedKey = image` dove è vuota, solo per i già iscritti | **Sì.** Una foto nuova torna «da guardare» da sola. Non serve UI | 1 pt |
| — | Riepilogo nella card prima di salvare, per esempio: «84 allievi già iscritti · 34 pratiche da convertire, 6 col foglio rosa · 52 foto» | **Sì, in forma leggera**: tre righe di testo, nessun dialog | 2 pt |

### Migrazioni

**Nessuna.** La scelta e `gestionaleSince` vanno nei `limits`, che sono JSON. Il resto usa campi che esistono già (`createdAt`, `dossierGate`, `photoVerifiedKey`).

C'è un'alternativa: una colonna additiva `CompanyMember.enrolledBeforeGestionaleAt`. Serve solo se vuoi gestire gli allievi importati dopo l'accensione (vedi la prima domanda sotto).

### Stima

| Parte | Punti |
|---|---|
| Regola server per 1, A, 5 + test unitari | 5 |
| Scelta nel backoffice e transazione (4) | 3 |
| Dialog del titolare | 3 |
| D | 1 |
| G + I + riepilogo | 4 |
| Documentazione e verifica a 390 px | 1 |
| **Totale** | **17** (13 senza i facoltativi) |

### Per il mobile, solo da verificare (nessuna modifica prevista)

- **Allievo in Pratica con «sì»:** l'app nuova deve gestire bene un allievo con fase PRATICA e cancello `pending_review`. È lo stesso caso del Primo accesso del REG-965, ma va provato.
- **Criticità F del piano 010** (la card del fascicolo che copre la prossima guida nella home Pratica) resta un lavoro dell'app. Con «no» però non si presenta più.

### Domande prima di partire

1. **Allievi importati dopo l'accensione**, per esempio un'autoscuola che accende il modulo e poi carica il suo elenco: contano come «già iscritti»? Con la regola sulla data no. Se sì, serve la colonna invece della data.
2. **Con «sì»**, i già iscritti devono essere **bloccati** finché la segreteria non dà il via, come ho scritto sopra seguendo il piano? Oppure basta **chiedere** il fascicolo con la card in home, senza blocco? Il blocco vuol dire che la segreteria deve dare il via a ognuno.
3. **Il dialog del titolare:** basta una scelta, cambiabile poi dal backoffice? Oppure vuoi la stessa scelta anche nelle impostazioni del titolare?

## Decisioni di Tiziano sulle domande (17/12)
1. **Già iscritto = solo la data di accensione**: `CompanyMember.createdAt` prima di `limits.gestionaleSince`. Niente colonna nuova, niente migrazioni.
2. **Con «sì» i già iscritti restano bloccati** (cancello `pending_review` ricavato) finché la segreteria non dà il via.
3. **La scelta si cambia solo dal backoffice.** Il titolare la fa una volta nel dialog; niente impostazioni lato titolare.
4. **Firma del genitore dei minorenni già iscritti (17/12): vale su carta**, come il contratto. Stessa regola, stesso punto (`signedOnPaperFor` in `existing-students.ts`), niente firme finte nel registro, stessa dicitura nella scheda della segreteria.
5. **Facoltativi G, I e riepilogo: per ora NO.** Tiziano non ha deciso: il codice resta pronto ad aggiungerli (conversione e scritture d'accensione in un punto solo, in transazione).

## Fasi
1. **Regola server.** Impostazione nei `limits`, definizione di «già iscritto», cancello ricavato al momento della lettura (A), contratto su carta (5), blocco del nome solo per gli allievi con il cellulare salvato comunque (D). Più test unitari.
2. **Accensione nel backoffice.** Scelta nella card Gestionale, `gestionaleSince` alla prima accensione, conversione in una transazione (4). G, I e riepilogo no per ora.
3. **Domanda al titolare** nella web app (dialog al primo accesso utile, finché la scelta manca).
4. **Documentazione, verifica a 390 px con Playwright e QA su staging.**

## Stato
- **Fatto:**
  - analisi di prodotto e risposte di Tiziano (17/12);
  - **Fase 1** (`ca8e563e`): regola server, A, contratto su carta, D;
  - **Fase 2** (`618f6272`): data di accensione, transazione, scelta nella card del backoffice;
  - **Fase 3, codice** (`73dd419a`): `chooseExistingStudentsMode`, `ExistingStudentsDialog`, montaggio in `AutoscuoleShell`, test;
  - **Fase 4, parte senza schermo** (17/12):
    - nuovo `docs/features/allievi-gia-iscritti.md`;
    - aggiornati `docs/INDEX.md`, `docs/impact-map.md` (sezione nuova e due collegamenti), `gestionale-module.md`, `fascicolo-web.md`, `cases-deadlines.md`, `anagrafica-allievo.md`, `genitore-contratto-consensi.md`;
  - **Firma del genitore su carta** (17/12, decisione 4):
    - `contractOnPaper*` rinominato in `signedOnPaper*` (vale per le due firme);
    - `appDossierFromRows` dà la voce «Firma del genitore» come firmata quando il genitore non ha firmato dal link;
    - la scheda ha `guardianOnPaper` con «Firmato su carta, prima del gestionale»;
    - test in `fascicolo-existing-students` e `fascicolo-staff`; unit 2043/2044 (`portal-variant`, timeout sotto carico) e integration 272/272 verdi; doc aggiornati.
- **In corso:** niente. Si aspetta il richiamo, quando la :3637 della sessione reg-978 è libera (circa un'ora dal 17/12, ore 12:30).
- **Prossimo passo (catture, una sessione sola):**
  1. `uptime`; controllare che non giri nessun altro dev server (`ps aux | grep "next dev"`).
  2. Forzatura locale in `components/Layout/AutoscuoleShell.tsx`: `asksExistingStudents` forzato a `true`, commento `// FORZATURA LOCALE REG-872 catture`. Sul DB dev il modulo è spento ovunque e i dati non si toccano. Per la card del backoffice non serve forzatura: i radio compaiono spuntando «Modulo attivo» nel drawer senza salvare (non salvare!).
  3. `NEXTAUTH_URL=http://127.0.0.1:3637 DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx next dev --turbopack -p 3637`; scaldare le route con curl.
  4. Sessione: `E2E_BASE_URL=http://127.0.0.1:3637 npx playwright test --project=setup` (titolare). Mai cat/grep larghi su `tests/e2e` o `docs/STAGING.md`, dove c'è la password. Il backoffice usa un login suo: vedi `docs/design-system.md` §8b e `scripts/backoffice-admin.ts`.
  5. Script `.mjs` dentro il repo (poi da cancellare):
     - dialog ritagliato sul `[data-testid=existing-students-dialog]` a 1280 e a 390, con e senza una scelta;
     - card del backoffice a 390, 768 e 1280;
     - controllo `scrollWidth === innerWidth` a 390;
     - immagini in `/tmp/hiro-anteprime/reg-872/`.
  6. Spegnere il proprio dev server; `git checkout -- components/Layout/AutoscuoleShell.tsx`; `git diff | grep FORZATURA` vuoto; cancellare lo script.
  7. Stampare HIRO_SHOT per ogni immagine, poi HIRO_FASE_FATTA 3/4. Il resto della Fase 4 (QA su staging) solo col via.
- **Decisioni:**
  - vedi «Decisioni di Tiziano sulle domande» e la Fase 1;
  - a modulo spento la scelta resta salvata ma i radio sono disattivati.
- **File toccati (Fase 2):**
  - nuovo: `lib/autoscuole/gestionale-switch-on.ts`;
  - modificati: `lib/actions/backoffice.actions.ts`, `lib/backoffice/company-limits-schema.ts`, `components/pages/Backoffice/BackofficeGestionaleCard.tsx`, `components/pages/Backoffice/BackofficeCompaniesPage.tsx`, `lib/autoscuole/fascicolo/existing-students.ts` (solo la nota sul genitore);
  - test: `tests/integration/autoscuole/reg847-gestionale-case-conversion.test.ts`.
