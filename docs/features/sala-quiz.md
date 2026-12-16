# Sala quiz (REG-975)

Pagina web pubblica per i PC della sala quiz dell'autoscuola: `/sala-quiz`.

- Il PC si collega **una volta** all'autoscuola con un codice a 6 cifre.
- Chi si siede fa i quiz **anche senza account**: simulazione, schede d'esame, esercitazione, schede per argomento.
- L'allievo può **collegare il suo profilo** in pochi secondi: scrive il telefono (o l'email) e inserisce il codice che gli arriva nell'app Reglo. Così i quiz finiscono nel suo profilo e li ritrova nell'app.
- Si esce con «Esci». Il profilo si chiude anche da solo per inattività.

Esiste solo con il **modulo Teoria** acceso (`phasesEnabled` contiene `TEORIA`) e non con la manutenzione «tutti» (`maintenanceScope = EVERYONE`).

Piano e decisioni: `plans/quiz/001-quiz-web-sala.md`.

## Regole di prodotto

| Tema | Regola |
|---|---|
| Anonimo | Non consuma posti quiz e non ha limiti. Le sessioni sono `QuizSession` con `studentId = null` e `stationId`: non toccano statistiche, cache né KPI. «Ripassa i tuoi errori» e le statistiche chiedono il profilo. |
| Collegare il profilo | Solo per un allievo (`autoscuolaRole = STUDENT`) di quell'autoscuola che ha già il posto quiz (`quizSeatGrantedAt`). Altrimenti compare «Non hai ancora i quiz attivi: chiedi in segreteria», e si continua in anonimo. La sala quiz **non assegna mai** posti. |
| Ricerca dell'allievo | Per `loginPhone` oppure per `phone` normalizzato in E.164 (o per email), solo fra gli allievi dell'autoscuola della postazione. |
| Codice di accesso | 6 cifre, hash bcrypt, vale 5 minuti, 5 tentativi. Fra due richieste passano almeno 30 s. Al massimo 5 codici a testa e 20 per postazione ogni 15 minuti. |
| Invio del codice | Push nell'app **senza `data.kind`**: l'app mostra il banner anche in primo piano e al tocco non apre niente, quindi nessuna modifica al mobile. In più un'email, se l'allievo ne ha una vera (`isUndeliverableEmail`). Se non c'è nessun canale: «apri l'app Reglo… attiva le notifiche». Su staging gli invii sono no-op come ovunque. |
| Sessione dell'allievo | Cookie httpOnly. Scade dopo 10 minuti senza richieste, comunque dopo 4 ore. Una persona per postazione: un nuovo accesso chiude il precedente. Posto quiz e ruolo si ricontrollano a ogni richiesta. |
| Inattività (pagina) | Fuori dai quiz, dopo 3 minuti senza tocchi compare «Sei ancora qui?» con 30 secondi, poi si esce. Durante un quiz non si interrompe niente. Se la sessione scade lo stesso, la pagina manda `x-sala-allievo: 1` e il server risponde `NOT_LINKED` invece di passare in silenzio all'anonimo. |
| Postazione | Cookie httpOnly di 1 anno, rinnovato a ogni uso. Il codice di collegamento dura 15 minuti e si usa una volta sola. Ne vale uno alla volta per autoscuola. Max 10 tentativi ogni 15 minuti per IP. Il titolare la scollega dalle impostazioni, e chi era collegato lì esce subito. |

I quiz funzionano esattamente come nell'app, perché usano lo stesso servizio `lib/autoscuole/quiz-service.ts`:

- **EXAM**: in fila, senza correzione, 20 minuti, si chiude alla 4ª risposta sbagliata.
- **SCHEDA_ESAME**: come l'esame, senza chiusura anticipata.
- **SCHEDA**: correzione subito, 2 secondi prima di andare avanti, griglia libera, cronometro, si chiude alla 4ª sbagliata, si riprende da dov'eri (solo con il profilo).
- **PRACTICE / CHAPTER / REVIEW**: correzione subito.

Se il banco quiz è vuoto (un DB senza `scripts/quiz-seed.ts` e `scripts/quiz-schede-seed.ts`), il servizio rifiuta l'avvio con «I quiz non sono ancora disponibili» (`QUIZ_NOT_AVAILABLE`) invece di creare una sessione a 0 domande. Vale per l'app, il web e la sala quiz. Le schede sono uniche per tutti: non dipendono né dall'autoscuola né dall'allievo.

## File

| File | Cosa |
|---|---|
| `lib/autoscuole/quiz-service.ts` | Servizio quiz unico con un «attore» (`{ companyId, studentId \| null, stationId }`). Lo usano le action dell'app/web e le API della sala. |
| `lib/actions/autoscuole-quiz.actions.ts` | Involucri sottili sopra il servizio. Stessi nomi e stesse risposte di prima. |
| `lib/sala-quiz/server.ts` | Postazione e cookie, collegamento con codice, codice di accesso (richiesta e verifica), sessione dell'allievo, `isSalaQuizAvailable`, `resolveActor`. |
| `app/api/sala-quiz/[...path]/route.ts` | API pubbliche protette dal cookie della postazione. Accesso: `stato`, `postazione/collega`, `accesso/codice`, `accesso/verifica`, `esci`. Quiz: `capitoli`, `statistiche`, `argomenti`, `argomenti/:id/schede`, `schede-esame`, `sessioni`, `schede/:id/avvia`, `schede-esame/:id/avvia`, `sessioni/:id/(risposta\|chiudi\|abbandona)`, `sessioni/:id`. |
| `lib/actions/sala-quiz.actions.ts` | Per il titolare: `getSalaQuizSettings`, `createSalaQuizPairingCode`, `revokeSalaQuizStation`. |
| `app/[locale]/sala-quiz/page.tsx` | Pagina pubblica (noindex), fuori dal guscio della web app. `/sala-quiz` è in `publicRoutes` (`lib/constants/index.ts`). |
| `components/sala-quiz/*` | La pagina. `SalaQuizApp.tsx` (schermate e inattività), `Pairing`, `Home` (anonima e dell'allievo), `LinkSheet`, `Quiz`, `Result`, `Schede`, `ui.tsx` (kit), `sala.module.css` (token), `api.ts`, `format.ts`. |
| `components/pages/Autoscuole/SalaQuizSettingsPane.tsx` | Impostazioni › Sala quiz: indirizzo, «Collega una postazione», elenco con «Scollega». La voce compare solo con `isTheoryEnabled` (`lib/services.ts`). |
| `public/images/sala-quiz/*` | Icone 3D (telefono, trofeo, piantina, orologio), riusate dall'app. Postazione: `chiave-3d.png`; «in pausa» e «quiz non attivi»: `barriera-3d.png` (niente blu, niente auto). |
| `tests/e2e/sala-quiz.auth.spec.ts` | Giro essenziale: codice dalle impostazioni, collegamento del PC, quiz in anonimo, profilo (con `E2E_SALA_STUDENT` e `SALA_QUIZ_DEV_CODE`), uscita, «Scollega». |

## Modelli (migrazione `20261216010000_reg975_sala_quiz`, additiva)

| Modello | Cosa contiene |
|---|---|
| `QuizSession` | `studentId` diventa facoltativo (null = anonimo). Si aggiunge `stationId` (SetNull). |
| `QuizStation` | Postazione: `companyId`, `name` («Postazione N»), `tokenHash`, `lastSeenAt`, `revokedAt`. |
| `QuizStationPairingCode` | Codice di collegamento: `codeHash` sha256, `expiresAt`, `usedAt`. |
| `QuizStationLoginCode` | Codice di accesso: `codeHash` bcrypt, `attempts`, `expiresAt`, `usedAt`. |
| `QuizStationSession` | Allievo collegato: `tokenHash`, `lastActivityAt`, `expiresAt`, `endedAt`. |

Le sessioni anonime sono **escluse** dove si contano allievi:

- panoramica quiz del titolare (`getQuizStudentsOverview`);
- KPI backoffice «Sessioni quiz avviate» (`lib/backoffice/kpi-compute.ts`).

Tutte le altre letture filtrano già per `studentId`.

## Sviluppo

`SALA_QUIZ_DEV_CODE=246810`, letto **solo** con `NODE_ENV=development` (`next dev`), fissa tutti i codici (collegamento e accesso) e non invia niente. Serve a e2e e catture. In produzione è ignorato.

## Collegamenti

| Con cosa | Come |
|---|---|
| Quiz Teoria | Stesso servizio e stesse tabelle. Le sessioni fatte col profilo compaiono nell'app (storico, statistiche, schede) e nel dettaglio allievo del titolare. |
| Student Phase + Quiz Seats | Serve `quizSeatGrantedAt` per collegarsi. Il modulo Teoria accende tutto. |
| Push / Email | Codice di accesso. |
| Allievo col telefono | `loginPhone` per trovare l'allievo. |
| Impostazioni | Voce «Sala quiz». |
| Mobile | Nessuna modifica: la push senza `kind` mostra solo il banner. |
