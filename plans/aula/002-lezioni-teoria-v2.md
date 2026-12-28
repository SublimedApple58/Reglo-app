# Lezioni di teoria v2 — web e backend (piano tecnico)

Spec di prodotto approvata: `~/Developer/reglo/plans/allievi/009-lezioni-teoria-v2-prodotto.md` (§3–§7, revisione
R0–R8, «Scelte di Tiziano» dal primo al quinto giro). Anteprime approvate, fonte di verità 1:1:
`/tmp/hiro-anteprime/lezioni-v2/web/` (v3 per avvio/menu/fine, v4 per 10 e 13, v5 per la 11, v6 per 12/14/15/16,
più le scelte v2 per 02, 04-A, 06-C, 07-A, 08-B e 09).
Branch `feat/lezioni-teoria-v2` (da `origin/staging` 9da3d35b), worktree `reglo-worktrees/lezioni-v2`.
Linear: non c'è un task dedicato (REG-1006, REG-1009 e REG-1010 sono già in prod e sono la base).

## Obiettivo
Lezione di teoria «vera» in Aula: avvio (dall'agenda o al volo), sala d'attesa col QR che ruota, check-in
dall'app = presenza, argomento live col tempo per capitolo, fine prevista con countdown e allungamento solo dopo,
quiz legato alla lezione, «Termina» con «Lezione finita». Lato allievo: «ci sarò», `theory-live` con `topic`,
`endsAt` e `rev`, e la push di aggiornamento per Live Activity e Android. Lato staff web: «ci saranno», appello
precompilato e a differenza. Promemoria Trigger per ultimi, spenti.

Priorità: fluidità, poi esperienza, poi design 1:1 con le anteprime.
Regole UI:
- una sola CTA piena per vista;
- skeleton totale con una dissolvenza di 240 ms;
- niente `useReducedMotion`;
- il lime solo dal token, mai a contatto col nero;
- niente testi superflui.

## Fasi
1. **Fondamenta dati e regole server.**
   - Migrazione additiva:
     - `AutoscuolaTheoryRsvp`;
     - sul blocco `aulaStartedAt`, `aulaEndedAt`, `attendanceTakenAt`, `topicSource`, `chapterSecs`, `origin`;
     - `QuizSession.blockId`;
     - `AutoscuolaMessageLog.blockId`.
   - Codici di Aula in un solo spazio, con `SET NX` e il generatore corretto.
   - Helper comune per i conflitti dell'istruttore e per «disponibile fino a».
   - D3 (presenze da 30' prima) controllata sul server.
   - PUT dell'appello a differenza (`add`/`remove`), compatibile con il corpo di oggi.
   - Test unitari.
2. **Sessione della lezione (backend).**
   - Stato Redis `aula:lesson:{code}`, avvio dall'agenda e `start-now` (lock per istruttore, `requestId`),
     `instructors-now`.
   - Fine prevista, `PATCH ends-at`, heartbeat:
     - allungamento dopo la fine;
     - permesso della console;
     - `view`;
     - secondi per capitolo.
   - Segnale del capitolo (`topic`), `GET lesson/current`, «Termina», chiusura forzata alla lettura, `rev` della
     sessione.
   - Test sulle regole di durata e su tutti i casi limite di §7.
3. **API allievo e push.**
   - Check-in col QR che ruota (HMAC a finestre di 30 s), che restituisce `topic` ed `endsAt`.
   - `GET /me/theory-live` (`?rev=` → 204), `leave`.
   - «Ci sarò» (`PUT`/`DELETE going`), con `going` e `recommended` nelle prossime lezioni.
   - Quiz con `blockId` e invito ai collegati.
   - Push di aggiornamento Android (dati) e iOS Live Activity: registrazione del token, invio APNs `liveactivity`
     con `topic` ed `endsAt`, che resta spento se manca la chiave.
   - La vecchia `join` con un codice di lezione risponde `409 UPDATE_APP`.
   - Test di integrazione.
4. **Aula: avvio e sala d'attesa.**
   - Card protagonista con il passaggio a card montata: lezione in arrivo, «Avvia una lezione», in corso,
     argomento live.
   - Foglio «Chi fa la lezione?» con «Fine prevista».
   - Sala d'attesa v2: QR che ruota, nomi in dissolvenza.
   - Ripresa dopo un refresh, «aperta in un'altra scheda».
5. **Aula: lezione in corso e fine.**
   - Capsula «Lezione» col menu (Mostra QR, Termina) e countdown, nella testata e nella presentazione:
     - quattro stati;
     - cambio della fine dal countdown;
     - riga d'avviso del conflitto.
   - Scorciatoia «Quiz su questo argomento», quiz legato alla lezione (04-A).
   - «Termina» e «Lezione finita» v3 (trofeo 3D del mobile in `public/images/3d/`).
6. **Web staff.**
   - «Ci saranno · N» nel pannello e sul blocco (07-A).
   - Appello C precompilato, a differenza e aggiornato ogni 10 s (06-C).
   - `aula-live` dal browser (08-B).
   - Origine delle presenze nella scheda allievo (09).
   - Docs: `reglo-aula`, `lezione-teorica`, `presenze-teoria`, INDEX, impact-map.
7. **Promemoria Trigger, solo codice.**
   - Sotto-task in `autoscuole-reminders` dietro `THEORY_V2_REMINDERS = false`, con la prova a secco nei log.
   - Annullata e spostata partono subito dall'azione.
   - **Nessun deploy di Trigger**: va in prod, quindi parte solo col via di Tiziano, dopo aver controllato lo
     schema di prod.
8. **Staging e QA.**
   - `merge origin/staging`, ship, `migrate:staging`, controllo del deploy vero.
   - QA a 1440 con Playwright su staging.
   - Catture finali affiancate alle anteprime in `/tmp/hiro-anteprime/lezioni-v2/finale/`.
   - Prod solo col via di Tiziano.

## Stato
- **Fatto:**
  - Worktree, `pnpm install`, env collegati, ricognizione del codice, piano.
  - Variante «capsula unita» (`14-unita-1-normale`, `14-unita-2-sforamento`), in attesa della scelta di Tiziano.
    Fino ad allora il codice segue le due capsule approvate.
  - **Fase 1 (fondamenta):**
    - migrazione `20261229100000_theory_lessons_v2`, applicata a mano sul DB di dev (`db execute` +
      `migrate resolve`, «up to date»);
    - schema: `AutoscuolaTheoryRsvp`; sul blocco `topicSource`, `chapterSecs`, `origin`, `aulaStartedAt`,
      `aulaEndedAt`, `attendanceTakenAt`; `QuizSession.blockId`; `AutoscuolaMessageLog.blockId` con indice
      `(blockId, kind, studentId)`;
    - codici di Aula: `generateJoinCode` con 32 simboli veri (`randomInt`), `claimJoinCode(kind)` con `SET NX` sul
      registro `aula:code:{code}`, `readCodeKind`, `touchJoinCode`. I due avvii di quiz di oggi lo usano;
    - helper `lib/autoscuole/instructor-commitments.ts`: `findInstructorConflict` (usato da `createInstructorBlock`
      e `updateInstructorBlock`, messaggi invariati), `listInstructorCommitments` (due query per tutti gli
      istruttori), `availabilityAt` (puro: `busy` / `freeUntil`), `blockKind`;
    - D3 sul server (`attendanceWindowOpen`, 30'): PUT dell'appello → `TOO_EARLY`, PATCH del blocco con
      `studentIds` → `TOO_EARLY`, creazione con presenti su una lezione futura → i presenti non si scrivono;
    - PUT dell'appello anche a differenza (`{ add, remove }`, `planAttendanceDiff`). `{ studentIds }` resta per
      l'app di oggi. Ogni salvataggio scrive `attendanceTakenAt`;
    - test: `tests/unit/aula/fake-redis.ts` (Redis finto per le prossime fasi), `join-codes.test.ts`,
      `theory-lessons-v2-foundations.test.ts`. Unit 3012/3012; integration 304/307, dove le 3 che falliscono sono
      di `student-documents.test.ts` (`client.send is not a function` sul mock di R2), un errore già presente che
      non tocca questi file.
- **In corso:** niente (fine Fase 1).
- **Prossimo passo (Fase 2):** `lib/aula/lesson-state.ts` con lo stato Redis `aula:lesson:{code}`
  (`blockId`, `companyId`, `teacherUserId`, `status`, `topicChapterId`, `topicSource`, `topicSince`, `view`, `endsAt`,
  `plannedEndsAt`, `rev`, `lastBeatAt`, `quizCode`), più `:chapterSecs`, `:present`, `:console`,
  `aula:teacher:{userId}`, `aula:student:{userId}`. Le regole pure di durata vanno in
  `lib/aula/lesson-timing.ts`: allungamento dopo la fine, tetto di 2 h, chiusura forzata, `endsAt` a «Termina».
  I test usano il Redis finto.
- **Decisioni:**
  - **Polling, non real-time** (R0).
  - **`rev` della sessione della lezione** = contatore Redis `INCR` a ogni cambio di `topic`, `endsAt`, quiz o
    stato.
  - **Live Activity**: nel codice non c'è niente di APNs. Il backend prepara il token e l'invio `liveactivity`,
    spento finché non c'è una chiave APNs (.p8) in env. **Chiave da chiedere a Tiziano alla Fase 3.**
  - Android: push solo dati via Expo, con `topic` ed `endsAt`.
  - **Countdown**: due capsule come l'anteprima approvata, finché Tiziano non sceglie la variante unita.
  - **Su staging gli invii esterni non partono**: le push si verificano dai log.
  - D3 in creazione: con una lezione futura i presenti scelti **non si scrivono** e non c'è errore. Nella
    Fase 6 la UI spegne la riga «Presenti» con «Dalle HH:MM».
- **File toccati:**
  - `prisma/schema.prisma`, `prisma/migrations/20261229100000_theory_lessons_v2/`;
  - `lib/aula/live-state.ts`, `lib/actions/aula.actions.ts`, `lib/actions/aula-decks.actions.ts`;
  - `lib/autoscuole/instructor-commitments.ts` (nuovo), `lib/autoscuole/theory-attendance.ts`;
  - `lib/actions/theory-attendance.actions.ts`, `lib/actions/autoscuole.actions.ts`;
  - `app/api/autoscuole/theory-lessons/[blockId]/attendance/route.ts`;
  - `tests/unit/aula/{fake-redis.ts,join-codes.test.ts,aula-decks-actions.test.ts}`,
    `tests/unit/theory-lessons-v2-foundations.test.ts`.
