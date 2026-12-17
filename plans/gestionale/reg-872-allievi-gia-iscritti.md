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
4. **Facoltativi G, I e riepilogo: per ora NO.** Tiziano non ha deciso: il codice resta pronto ad aggiungerli (conversione e scritture d'accensione in un punto solo, in transazione).

## Fasi
1. **Regola server.** Impostazione nei `limits`, definizione di «già iscritto», cancello ricavato al momento della lettura (A), contratto su carta (5), blocco del nome solo per gli allievi con il cellulare salvato comunque (D). Più test unitari.
2. **Accensione nel backoffice.** Scelta nella card Gestionale, `gestionaleSince` alla prima accensione, conversione in una transazione (4). G, I e riepilogo no per ora.
3. **Domanda al titolare** nella web app (dialog al primo accesso utile, finché la scelta manca).
4. **Documentazione, verifica a 390 px con Playwright e QA su staging.**

## Stato
- **Fatto:**
  - analisi di prodotto e risposte di Tiziano (17/12);
  - **Fase 1** (17/12, `ca8e563e`): regola server dei già iscritti, A, contratto su carta, D e test;
  - **Fase 2** (17/12): accensione nel backoffice.
    - `lib/autoscuole/gestionale-switch-on.ts`: un punto solo per le scritture dell'accensione (`applyGestionaleSwitchOn`, oggi la conversione delle pratiche; lì andranno G e I) e `withGestionaleSince`.
    - `updateCompanyService` in una `prisma.$transaction` (timeout 30 s); la cache si invalida dopo il commit.
    - `gestionaleSince` lo scrive il server alla prima accensione e non cambia più. Un'autoscuola già accesa senza data riceve l'8/12.
    - Card Gestionale: scelta «Allievi già iscritti» con i radio Radix, animata con l'interruttore. Lo schema dei limits accetta solo `skip`/`dossier`.
    - Test: `reg847-gestionale-case-conversion` (transazione, data, scelta). Unit 2039/2040 (`portal-variant` va in timeout solo sotto carico, da solo passa) e integration 267/267 verdi; typecheck e lint puliti.
    - Controllato: tutti gli altri salvataggi dei `limits` copiano gli esistenti, quindi la data non si perde.
- **In corso:** niente. Si aspetta il via per la Fase 3.
- **Prossimo passo (Fase 3):** dialog del titolare nella web app.
  - Montarlo in `components/Layout/AutoscuoleShell.tsx` sul modello del dialog delle novità, ma con lo stato sul server, non in localStorage.
  - Si mostra solo al titolare (OWNER), con il modulo acceso e `gestionaleExistingStudents` assente.
  - Azione server riservata al titolare che scrive la scelta solo se manca (`updateMany`/lettura in transazione) e invalida la cache SETTINGS.
  - Due opzioni come nel backoffice; CTA con `LoadingDots`; `Dialog` condiviso (a 390 px diventa un foglio dal basso).
- **Decisioni:**
  - vedi «Decisioni di Tiziano sulle domande» e la Fase 1;
  - a modulo spento la scelta resta salvata ma i radio sono disattivati.
- **Aperto:** la firma del genitore dei minorenni già iscritti resta com'è finché Tiziano non decide. Il punto unico dove aggiungerla è segnato in `existing-students.ts`, accanto a `contractOnPaperFor`.
- **File toccati (Fase 2):**
  - nuovo: `lib/autoscuole/gestionale-switch-on.ts`;
  - modificati: `lib/actions/backoffice.actions.ts`, `lib/backoffice/company-limits-schema.ts`, `components/pages/Backoffice/BackofficeGestionaleCard.tsx`, `components/pages/Backoffice/BackofficeCompaniesPage.tsx`, `lib/autoscuole/fascicolo/existing-students.ts` (solo la nota sul genitore);
  - test: `tests/integration/autoscuole/reg847-gestionale-case-conversion.test.ts`.
