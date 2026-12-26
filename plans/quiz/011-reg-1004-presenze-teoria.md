# REG-1004 — Presenze alle lezioni teoriche (versione semplice)

Approvato da Tiziano il 26/12/2026. Grooming completo: `plans/grooming/REG-1004-presenze-teoria.md` (qui la versione semplificata).
Branch `feat/reg-1004-presenze-teoria`, worktree `reglo-worktrees/reg-1004`. Si va fino a staging, non in prod.

## Obiettivo
Il titolare o il docente segna chi era presente a una lezione teorica dell'agenda v3 (in creazione e in modifica). Il QR del quiz in Aula propone le presenze e il docente le conferma. L'allievo vede le sue presenze (solo API, la UI mobile la fa un'altra chat). La scheda allievo web ha la sezione «Lezioni di teoria».
Fuori dal lavoro: corsi con monte ore, assenti e giustificati, attestati, promemoria, stampa, notifica al collega, UI mobile.

## Decisioni
- Tabella `AutoscuolaTheoryAttendance` (blockId, studentId, status `present|proposed`, source `manual|aula_qr`, markedBy/markedAt), unica per (blockId, studentId), cascade col blocco. Migrazione solo additiva.
- Presenze sempre attive, nessuna impostazione. Segnabili anche su lezioni future (ok di Tiziano). Permessi come la modifica del blocco.
- Ricorrenza: i presenti scelti in creazione vanno solo sulla prima occorrenza.
- QR: in `appJoinLive`, solo allievo autenticato dall'app; lezione teorica della stessa autoscuola con istruttore.userId = teacherId, adesso ∈ [inizio−15 min, fine]. Crea `proposed`, mai abbassa un `present`, mai blocca l'ingresso.
- PUT = sostituzione completa: gli elencati diventano `present`, gli altri si tolgono.
- La sezione della scheda allievo sta nel tab «Quiz» (ok di Tiziano), nascosta se le lezioni sono 0.

## Fasi (una sola sessione)
1. Schema + migrazione + lib `lib/autoscuole/theory-attendance.ts` + test
2. API: GET/PUT `theory-lessons/[blockId]/attendance`, GET `me/theory-attendance`, GET `students/[id]/theory-attendance`; create/update del blocco con `studentIds`; QR in `appJoinLive`
3. Anteprima HTML (/tmp/hiro-anteprime/reg-1004/)
4. UI web: creazione e pannello in agenda v3, sezione della scheda allievo
5. Verifica Playwright, documenti, merge di origin/staging, ship su staging, migrazione su staging, verifica del deploy

## Stato
- Fatto: piano
- In corso: fase 1
- Prossimo passo: schema Prisma
- File toccati: —
