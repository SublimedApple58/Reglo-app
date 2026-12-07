# REG-838 — Ore obbligatorie a minuti ovunque

## Cosa è stato fatto (stato: codice + typecheck + test, non ancora rilasciato)
- Regola unica in `lib/autoscuole/mandatory-lessons.ts`: `studentDrivingProgress` (contatore) e
  `mandatoryLessonIds` (flag `mandatoryLesson`, «Obbligatoria»). Tolto `isMandatoryLessonDuration`.
- `buildAppointmentGridFlags` usa i minuti del percorso in corso (fatte + in programma, fuori
  annullate/assenze/esami; posti di gruppo contano come nel contatore).
- Nuovo `GET /api/autoscuole/students/driving-progress` (`?studentId=`), campi in minuti + storici.
- App: «Obbligatoria» = solo flag BE (via la regola locale «< 8 h, ≥ 60'»); lista Allievi e scheda
  allievo leggono l'obbligo dal server; via `studentProgress` del foglio guida (contava guide,
  scaricava 500 guide a ogni apertura). `/completed-hours` resta per Road «Con chi guidi?» e app vecchie.
- Docs: web `appointments.md`, `INDEX.md`; mobile `impact-map.md`.

## Piano approvato (7/12/2026)
### Fase 0 — worktree `feat/reg-838-ore-minuti` (web da origin/staging, mobile da origin/master)
### Fase 1 — backend: regola unica, flag agenda a minuti, endpoint per l'app, test, docs
### Fase 2 — app: tipi/API, «Obbligatoria» dal flag, contatori dal server, gemello, docs
### Fase 3 — verifica: typecheck, lint, test unitari; screenshot solo al via di Tiziano

## Decisioni (Tiziano, 7/12/2026)
1. «Obbligatoria» conta solo il percorso in corso, come il contatore.
2. Contano guide fatte e in programma, fuori annullate e assenze.
3. Contatore app: solo guide completate, come il web.
4. «Obbligatoria» in app senza regola sua: legge il flag dell'API.

## Ancora da fare
- Screenshot ritagliati in /tmp/hiro-anteprime/reg-838/ (foglio guida «Obbligatoria», contatori).
- Rilascio: backend prima (staging → prod), poi OTA (l'app nuova chiama `/driving-progress`).
