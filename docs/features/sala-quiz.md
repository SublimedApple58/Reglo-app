# Sala quiz (REG-975)

Pagina web pubblica per i PC della sala quiz dell'autoscuola: `/sala-quiz`.

- Il PC si collega **una volta** all'autoscuola con un codice a 6 cifre.
- Chi si siede fa i quiz **anche senza account**: simulazione, schede d'esame, esercitazione, schede per argomento.
- L'allievo può **collegare il suo profilo** in pochi secondi: scrive il suo **codice quiz personale** (6 caratteri) ed entra subito. Così i quiz finiscono nel suo profilo e li ritrova nell'app.
- Si esce con «Esci». Il profilo si chiude anche da solo per inattività.

Esiste solo con il **modulo Teoria** acceso (`phasesEnabled` contiene `TEORIA`) e non con la manutenzione «tutti» (`maintenanceScope = EVERYONE`).

Piano e decisioni: `plans/quiz/001-quiz-web-sala.md`.

## Regole di prodotto

| Tema | Regola |
|---|---|
| Anonimo | Non consuma posti quiz e non ha limiti. Le sessioni sono `QuizSession` con `studentId = null` e `stationId`: non toccano statistiche, cache né KPI. «Ripassa i tuoi errori» e le statistiche chiedono il profilo. |
| Collegare il profilo | Solo per un allievo (`autoscuolaRole = STUDENT`) di quell'autoscuola che ha già il posto quiz (`quizSeatGrantedAt`). Altrimenti compare «Non hai ancora i quiz attivi: chiedi in segreteria», e si continua in anonimo. La sala quiz **non assegna mai** posti. |
| Codice quiz | `CompanyMember.quizCode`: 6 caratteri da `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (niente 0/O, 1/I/L), unico nell'autoscuola, maiuscole e minuscole indifferenti. Uno per allievo e per autoscuola. Si crea alla prima lettura (sezione «Sala quiz» del tab Quiz, `GET /api/mobile/me` → `quizCode`) solo per chi ha il posto quiz. Salvato in chiaro perché l'app lo deve mostrare. |
| Accesso col codice | `POST accesso` `{ code }`: l'allievo entra subito, niente SMS, push o email (dal 16/12/2026; prima telefono + codice inviato). Cercato solo nell'autoscuola della postazione. Contano solo i codici sbagliati: max 10 per postazione e 20 per IP ogni 15 minuti (Redis, `isRateLimited` + `hitRateLimit`). |
| Chi vede il codice | Solo il titolare (`OWNER`), nel tab Quiz dell'allievo, con «Nuovo codice»: il vecchio smette di valere e chi era collegato in sala esce. Non il titolare-istruttore né l'istruttore (scelta di Tiziano). L'allievo lo vedrà nell'app (modifica mobile a parte). |
| App bloccata (REG-981) | Se la segreteria ha bloccato l'app all'allievo («Blocca app» del fascicolo), l'accesso col codice risponde 403 `APP_BLOCKED` e, per chi era già collegato, avvio e risposte dei quiz pure (controllo in `quiz-service.ts`, lo stesso dell'app). Il quiz anonimo non c'entra. |
| Sessione dell'allievo | Cookie httpOnly. Scade dopo 10 minuti senza richieste, comunque dopo 4 ore. Una persona per postazione: un nuovo accesso chiude il precedente. Posto quiz e ruolo si ricontrollano a ogni richiesta. |
| Inattività (pagina) | Fuori dai quiz, dopo 3 minuti senza tocchi compare «Sei ancora qui?» con 30 secondi, poi si esce. Durante un quiz non si interrompe niente. Se la sessione scade lo stesso, la pagina manda `x-sala-allievo: 1` e il server risponde `NOT_LINKED` invece di passare in silenzio all'anonimo. |
| Postazione | Cookie httpOnly di 1 anno, rinnovato a ogni uso. Il codice di collegamento dura 15 minuti e si usa una volta sola. Ne vale uno alla volta per autoscuola. Max 10 tentativi ogni 15 minuti per IP. Il titolare la scollega dalle impostazioni, e chi era collegato lì esce subito. |

**Una sola altezza** (Tiziano, 16/12/2026): la pagina non scorre mai. `.root` è alto `100dvh`; testate (`.top`, `.qbar`), avanzamento e piede (`.bottombar`) sono fermi. Nella domanda (`.qstage`, container `size`) immagine, testo e risposte si misurano sull'altezza che resta; una spiegazione lunga scorre solo nel suo riquadro. Gli elenchi più lunghi dello schermo scorrono solo nella zona `.screen` sotto la testata. Sotto 860 px (telefono) la domanda va in colonna e scorre la sua zona.

**Icone degli argomenti**: le stesse dell'app (`quizChapterIconSrc`, `lib/autoscuole/quiz-chapter-icons.ts`), ovunque compare un argomento: elenchi della home, titolo delle schede di un argomento, testata della domanda, «Per argomento» del risultato.

I quiz usano lo stesso servizio dell'app, `lib/autoscuole/quiz-service.ts`. Funzionano come nell'app, tranne l'esame:

- **EXAM e SCHEDA_ESAME** (REG-977, 16/12/2026): come all'esame vero. Senza correzione, 20 minuti. Si va avanti e indietro («Indietro»/«Avanti», frecce ←/→, Invio = Avanti) e dalla griglia numerata. La risposta (V/F) si cambia finché non si consegna. «Consegna» compare all'ultima domanda o quando hai risposto a tutte. Se mancano risposte, un foglio le elenca («Mancano N risposte», i numeri riportano alla domanda). A tempo scaduto si consegna da sé. Nessuna chiusura alla 4ª sbagliata: l'esito arriva alla consegna, e le domande senza risposta contano come errori (anche nell'app). Griglia come le date del calendario Airbnb: con risposta = pieno `--ink` col numero bianco, senza = bianco col bordo tenue, corrente = bordo da 2px (con risposta: anello esterno distanziato).
  - Backend: la rotta `sessioni/:id/risposta` passa `allowChange` ad `answerQuiz`. All'esame la risposta già data si **sovrascrive**: una riga `QuizAnswer` per domanda, giuste/sbagliate e `QuizStudentQuestionStat.timesCorrect` spostati per differenza, `timesAnswered` non ricontato. L'app non passa l'opzione e resta in fila con la chiusura alla 4ª.
  - Le risposte partono una dopo l'altra (catena di promesse in `Quiz.tsx`), così l'ultima scelta vince; la consegna aspetta quelle in volo.
- **SCHEDA**: correzione subito, 2 secondi prima di andare avanti, griglia libera, cronometro, si chiude alla 4ª sbagliata, si riprende da dov'eri (solo con il profilo).
- **PRACTICE / CHAPTER / REVIEW**: correzione subito.

**Schede rigenerabili** (giri, `QuizSchedaSet`): il titolare (`OWNER`, non il titolare-istruttore) rigenera in Impostazioni › Sala quiz › «Schede» quelle di chi usa la sala senza profilo, e nel tab Quiz dell'allievo › «Sala quiz» quelle del singolo allievo. Senza giro valgono le schede standard.

- Giro nuovo = 312 schede con le regole di sempre e domande in ordine nuovo (`lib/autoscuole/quiz-schede-generator.ts`), scritte in una sola transazione col vecchio giro marcato `replacedAt`.
- Schede già fatte: restano nello storico con le loro domande. Statistiche per domanda, «Ripassa i tuoi errori» e percentuali per argomento non cambiano. I contatori «fatte» ripartono dal giro nuovo.
- Scheda **in corso** di un giro vecchio: resta al suo posto nell'elenco finché l'allievo non la finisce; il giro nuovo vale dalla scheda dopo (scelta di Tiziano).
- App mobile: **nessuna modifica**. Legge le schede dagli stessi endpoint con la stessa forma; dopo una rigenerazione vede le schede nuove (id diversi) solo perché il titolare l'ha chiesto.
- Un giro è di chi l'ha ricevuto: avviare una scheda di un giro altrui risponde «Scheda non trovata».

Se il banco quiz è vuoto (un DB senza `scripts/quiz-seed.ts` e `scripts/quiz-schede-seed.ts`), il servizio rifiuta l'avvio con «I quiz non sono ancora disponibili» (`QUIZ_NOT_AVAILABLE`) invece di creare una sessione a 0 domande. Vale per l'app, il web e la sala quiz. Le schede sono uniche per tutti: non dipendono né dall'autoscuola né dall'allievo.

**Spiegazioni**: `hintParagraphs` (`components/sala-quiz/api.ts`) le rende come testo, mai HTML iniettato. `<br />` singolo = spazio, doppio = paragrafo; i blocchi (`<p>`, `<div>`, `<li>`…) vanno a capo come in `RenderHtml` dell'app, così le frasi non si attaccano; i tag in linea si tolgono. Il banco di oggi usa solo `<br />`. Test: `tests/unit/sala-quiz/hint-paragraphs.test.ts`.

## File

| File | Cosa |
|---|---|
| `lib/autoscuole/quiz-service.ts` | Servizio quiz unico con un «attore» (`{ companyId, studentId \| null, stationId }`). Lo usano le action dell'app/web e le API della sala. |
| `lib/actions/autoscuole-quiz.actions.ts` | Involucri sottili sopra il servizio. Stessi nomi e stesse risposte di prima. |
| `lib/sala-quiz/server.ts` | Postazione e cookie, collegamento con codice, accesso col codice quiz (`loginWithQuizCode`), sessione dell'allievo, `isSalaQuizAvailable`, `resolveActor`. |
| `lib/sala-quiz/quiz-code.ts` · `quiz-code-format.ts` | Codice quiz: creazione alla prima lettura (`ensureQuizCode`), `regenerateQuizCode`; formato e normalizzazione condivisi con le pagine. |
| `app/api/sala-quiz/[...path]/route.ts` | API pubbliche protette dal cookie della postazione. Accesso: `stato`, `postazione/collega`, `accesso`, `esci`. Quiz: `capitoli`, `statistiche`, `argomenti`, `argomenti/:id/schede`, `schede-esame`, `sessioni`, `schede/:id/avvia`, `schede-esame/:id/avvia`, `sessioni/:id/(risposta\|chiudi\|abbandona)`, `sessioni/:id`. Teoria (REG-978): `teoria`, `teoria/:numero`, `teoria/:numero/temi/:slug`; quiz del tema = `sessioni` con `{ mode: "TOPIC", topicId }`. |
| `lib/actions/sala-quiz.actions.ts` | Per il titolare: `getSalaQuizSettings`, `createSalaQuizPairingCode`, `revokeSalaQuizStation`. Solo `OWNER`: `getStudentSalaQuiz`, `regenerateStudentQuizCode`, `regenerateStudentSchede`, `regenerateSalaQuizSchede`. |
| `components/pages/Autoscuole/StudentSalaQuizSection.tsx` | Tab Quiz dell'allievo › «Sala quiz»: codice quiz con «Nuovo codice» e schede con «Rigenera le schede». Compare solo al titolare. |
| `app/[locale]/sala-quiz/page.tsx` | Pagina pubblica (noindex), fuori dal guscio della web app. `/sala-quiz` è in `publicRoutes` (`lib/constants/index.ts`). |
| `components/sala-quiz/*` | La pagina. `SalaQuizApp.tsx` (schermate e inattività), `Pairing`, `Home` (anonima e dell'allievo), `LinkSheet`, `Quiz`, `Result`, `Schede`, `ui.tsx` (kit), `sala.module.css` (token), `api.ts`, `format.ts`. |
| `components/sala-quiz/Theory.tsx` | Lezioni di teoria (REG-978): `TopicGrid` (temi dell'argomento, tab «Studia» di `Schede.tsx`; «Esercitati» = schede), `TopicView` (lezione + card «Quiz del tema» + «Fonti della lezione»; a ≤860 px barra fissa «Fai il quiz»), `LessonBody` (blocchi in tipografia, segnali in galleria, fonte sotto la regola), `SourcesSheet`, `LessonSheet` («Ripassa il tema» dalla correzione e dal risultato, sopra il quiz). Selettore trascinabile `Segmented` in `ui.tsx`. |
| `components/pages/Autoscuole/SalaQuizSettingsPane.tsx` | Impostazioni › Sala quiz: indirizzo (senza «https://», «Copia» e «Apri», due righe con icona: F11 e chiusura dopo 3 minuti), «Collega una postazione», elenco con «Scollega», «Schede» con quante sono, quando sono state rigenerate e «Rigenera» (solo `OWNER`; senza schede la sezione non si mostra). La voce compare solo con `isTheoryEnabled` (`lib/services.ts`). |
| `public/images/sala-quiz/*` | Icone 3D (telefono, trofeo, piantina, orologio), riusate dall'app. Postazione: `chiave-3d.png`; «in pausa» e «quiz non attivi»: `barriera-3d.png` (niente blu, niente auto). |
| `tests/e2e/sala-quiz.auth.spec.ts` | Giro essenziale: codice dalle impostazioni, collegamento del PC, quiz in anonimo, profilo (con `E2E_SALA_STUDENT` e `SALA_QUIZ_DEV_CODE`), uscita, «Scollega». |

## Modelli (migrazione `20261216010000_reg975_sala_quiz`, additiva)

| Modello | Cosa contiene |
|---|---|
| `QuizSession` | `studentId` diventa facoltativo (null = anonimo). Si aggiunge `stationId` (SetNull). |
| `QuizStation` | Postazione: `companyId`, `name` («Postazione N»), `tokenHash`, `lastSeenAt`, `revokedAt`. |
| `QuizStationPairingCode` | Codice di collegamento: `codeHash` sha256, `expiresAt`, `usedAt`. |
| `QuizStationLoginCode` | Codice di accesso via push/email: **non più usato** dal 16/12/2026 (resta la tabella, vuota). |
| `CompanyMember.quizCode` | Codice quiz personale (migrazione `20261216020000_reg975_quiz_code`, additiva). |
| `QuizSchedaSet` + `QuizScheda.setId` | Giri di schede (migrazione `20261216030000_reg975_quiz_scheda_sets`): tabella e colonna nuove; i due indici unici delle schede sono ricreati allargati al giro (NULLS NOT DISTINCT), nessun dato toccato. |
| `QuizStationSession` | Allievo collegato: `tokenHash`, `lastActivityAt`, `expiresAt`, `endedAt`. |

Le sessioni anonime sono **escluse** dove si contano allievi:

- panoramica quiz del titolare (`getQuizStudentsOverview`);
- KPI backoffice «Sessioni quiz avviate» (`lib/backoffice/kpi-compute.ts`).

Tutte le altre letture filtrano già per `studentId`.

## Sviluppo

`SALA_QUIZ_DEV_CODE=246810`, letto **solo** con `NODE_ENV=development` (`next dev`), fissa il codice per collegare una postazione. Serve a e2e e catture. In produzione è ignorato. Per il profilo nell'e2e: `E2E_SALA_QUIZ_CODE` = codice quiz di un allievo di prova con il posto quiz.

### Prova in produzione senza lasciare dati

In prod `SALA_QUIZ_DEV_CODE` non vale e collegare una postazione dalle Impostazioni lascerebbe righe dell'autoscuola. Per uno smoke:

1. Sul DB prod (`DIRECT_URL` di `.env.prod`) inserisci un codice di collegamento che scade presto, per **Autoscuola Reglo** (`2473cba9-6b1a-4d53-a856-edf029a2ff49`):
   `INSERT INTO "QuizStationPairingCode" ("companyId","codeHash","expiresAt") VALUES ('<companyId>', '<sha256 delle 6 cifre>', now() + interval '10 minutes') RETURNING id;`
2. Playwright (`@playwright/test`, `channel: "chrome"`) su `https://app.reglo.it/it/sala-quiz`: scrivi le 6 cifre, `sala-pair`, poi solo prove **anonime** (esercitazione, `sala-answer-true`, `sala-next`). Mai collegare il profilo di un allievo vero.
3. Pulizia, in una transazione:
   `DELETE FROM "QuizSession" WHERE "studentId" IS NULL AND "stationId" IN (SELECT id FROM "QuizStation" WHERE "companyId"='<companyId>');`
   `DELETE FROM "QuizStation" WHERE "companyId"='<companyId>';` (porta via sessioni e codici della postazione)
   `DELETE FROM "QuizStationPairingCode" WHERE id='<id del passo 1>';`
   Prima controlla che le postazioni dell'autoscuola siano solo quella di prova: quando la userà davvero, filtra per `id` della postazione invece che per `companyId`.
4. Verifica: le tabelle nuove tornano come prima (conta `QuizStation`, `QuizStationSession`, `QuizSession` con `studentId` nullo).

## Collegamenti

| Con cosa | Come |
|---|---|
| Quiz Teoria | Stesso servizio e stesse tabelle. Le sessioni fatte col profilo compaiono nell'app (storico, statistiche, schede) e nel dettaglio allievo del titolare. |
| Student Phase + Quiz Seats | Serve `quizSeatGrantedAt` per collegarsi. Il modulo Teoria accende tutto. |
| Allievo col telefono | `loginPhone` per trovare l'allievo. |
| Impostazioni | Voce «Sala quiz». |
| Mobile | `GET /api/mobile/me` restituisce `quizCode` (null per chi non è allievo con il posto quiz): l'app lo mostrerà nel profilo dell'allievo (modifica mobile a parte, vedi `plans/quiz/002-sala-quiz-schede-e-codice.md`). |
