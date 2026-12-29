# Presenze alle lezioni teoriche (REG-1004)

Versione semplice, dicembre 2026. Piano: `plans/quiz/011-reg-1004-presenze-teoria.md`; grooming completo (con il livello «corsi» non fatto): `plans/grooming/REG-1004-presenze-teoria.md`.

## Cosa fa
- Il titolare (su tutte) o l'istruttore (sulle sue) segna i **presenti** di una lezione teorica dell'agenda: in creazione (riga «Presenti» quando il tipo è «Lezione teorica») e nel pannello della lezione (riga «Presenti · …», un solo «Salva» insieme a nota e motivo).
- Sempre attive, mai obbligatorie, nessuna impostazione. Si possono segnare anche su lezioni future.
- **QR del quiz in Aula**: un allievo che entra **dall'app con il suo account** nel quiz in classe del docente, tra 15 minuti prima dell'inizio e la fine di una sua lezione teorica, diventa presenza `proposed`. Nel pannello arriva già spuntato con «Dal quiz in aula» e il «Salva» lo conferma; togliendo la spunta si scarta. Chi entra dal web col nome non conta. La proposta non blocca mai l'ingresso nel quiz e non abbassa mai una presenza confermata.
- Scheda allievo web, tab «Quiz»: sezione «Lezioni di teoria · N» in sola lettura (ultime tre, «Vedi tutte»). Se l'allievo non fa quiz ma ha presenze, il tab compare con solo quella sezione.
- L'allievo vede solo le presenze confermate (API pronte; la UI mobile è di un'altra chat).
- **REG-1009 (28/12/2026)**: le lezioni seguite dell'allievo portano il capitolo (`chapter`, REG-1006) e il quiz in Aula fatto durante la lezione (`aulaQuiz`); nuova GET delle **prossime lezioni** dell'autoscuola (intera, non la sede: il blocco non ha un luogo; `location` già nel contratto, oggi sempre `null`). Nessuna notifica nuova. La nota della lezione (`description`) la vedono tutti gli allievi dell'autoscuola: sotto il campo «Nota» del modulo staff (creazione, pannello della lezione, pannello blocco) c'è la riga grigia «La nota la vedono anche gli allievi» (`THEORY_NOTE_HINT` in `panel-kit.tsx`).

Fuori: corsi con monte ore, assenti e giustificati, attestati, promemoria, stampa, notifica al collega.

## Dati
`AutoscuolaTheoryAttendance` (migrazione `20261226180000_theory_attendance`, additiva): `blockId` → `AutoscuolaInstructorBlock` (cascade: eliminare la lezione cancella le presenze, e il foglio «Elimina» lo dice), `studentId` → `User`, `status` `present|proposed`, `source` `manual|aula_qr`, `markedByUserId`/`markedAt`. Unica per `(blockId, studentId)`. Ricorrenza: le presenze stanno sulla singola occorrenza; in creazione vanno solo sulla prima.

## File
- `lib/autoscuole/theory-attendance.ts`: `planAttendanceReplace`, `pickLessonForAula` (pure, testate), `replaceTheoryAttendance`, `readTheoryLessonAttendance`, `listStudentTheoryAttendance` (con `chapter` e `aulaQuiz`), `matchAulaQuizzes` (pura), `listUpcomingTheoryLessons` (REG-1009), `proposeTheoryAttendanceFromAula`.
- `lib/actions/theory-attendance.actions.ts`: `getTheoryLessonAttendance`, `saveTheoryLessonAttendance`, `getStudentTheoryLessons`, `getMyTheoryAttendance`, `getMyUpcomingTheoryLessons` (REG-1009).
- `lib/actions/autoscuole.actions.ts`: `createInstructorBlock` e `updateInstructorBlock` accettano `studentIds` (solo per `reason = "theory_lesson"`).
- `lib/aula/live-app.ts`: `appJoinLive` chiama la proposta.
- Web: `components/agenda-v3/theory-attendance.ts` (ordine dell'elenco: già spuntati, fase Teoria, altri, patentati; cache della GET), `NewOthers.tsx` (`useNewBlock`, `StudentPicker` esportato), `DetailPanel.tsx` (`useBlock`), `components/students-v2/dialog/DialogQuiz.tsx` (`TheoryLessons`), `StudentDialog.tsx` (tab Quiz anche con sole presenze).
- Test: `tests/unit/theory-attendance.test.ts`, `tests/integration/autoscuole/reg1009-theory-lessons-student.test.ts` (le due GET dell'allievo).

## API
| Metodo e rotta | Chi | Cosa |
|---|---|---|
| `GET /api/autoscuole/theory-lessons/[blockId]/attendance` | staff | lezione + righe (`present`/`proposed`, origine, «segnato da · quando»), `presentCount` |
| `PUT /api/autoscuole/theory-lessons/[blockId]/attendance` `{ studentIds }` | titolare; istruttore sulle sue | sostituzione completa: elencati = `present` (i proposti si confermano), gli altri si tolgono |
| `PATCH /api/autoscuole/instructor-blocks/[id]` `{ studentIds }` | come la modifica del blocco | stesso effetto, insieme agli altri campi |
| `POST /api/autoscuole/instructor-blocks` `{ …, studentIds }` | come la creazione | presenti sulla prima occorrenza |
| `GET /api/autoscuole/me/theory-attendance` | allievo (staff 403) | `{ count, lessons: [{ blockId, startsAt, endsAt, description, instructor: { id, name }, chapter: { id, chapterNumber, title } \| null, aulaQuiz: { sessionId, correctCount, totalQuestions } \| null }] }`, solo confermate, dalla più recente. `aulaQuiz` = la `QuizSession` `AULA` `completed` dell'allievo abbinata per orario (la sessione non registra il docente). Ogni quiz va a UNA sola lezione: prima quella in cui cade dentro l'orario vero (se due si toccano, es. 10–11 e 11–12, quella iniziata per ultima), solo come ripiego quella che inizia entro 15 minuti; più quiz sulla stessa lezione → l'ultimo (`matchAulaQuizzes`) |
| `GET /api/autoscuole/me/theory-lessons/upcoming` | allievo (staff 403) | `{ lessons: [{ blockId, startsAt, endsAt, description, instructor, chapter \| null, location: null }] }`: blocchi `theory_lesson` della company con `endsAt ≥ adesso` e `startsAt ≤ adesso + 30 giorni`, `startsAt` crescente, massimo 20 |
| `GET /api/autoscuole/students/[id]/theory-attendance` | staff (o l'allievo stesso) | stesso elenco per la scheda allievo dell'app |
| `GET /api/autoscuole/students/[id]/quiz` | staff | ora porta anche `theoryLessons` (tab Quiz web, una sola GET) |

## Collegamenti
- **Lezione teorica** (`lezione-teorica.md`): le presenze vivono sul blocco.
- **Reglo Aula** (`reglo-aula.md`): `appJoinLive` propone la presenza; usa `teacherId` della sessione = `AutoscuolaInstructor.userId`.
- **Allievi web v2** (`allievi-v2.md`): tab «Quiz».
- **Agenda web v3** (`agenda-v3.md`): creazione e pannello della lezione.

## Lezioni di teoria v2 (29/12/2026)
- Nuova origine `aula_checkin` (entrato col QR della lezione in Aula, presenza subito confermata). Il PUT accetta anche `{ add, remove }` (differenza: i check-in arrivati intanto restano). D3: presenze solo da 30' prima dell'inizio (`TOO_EARLY`).
- Pannello della lezione: riga «Ci saranno» (chi ha detto «ci sarò»), «Presenti» spenta con «Dalle HH:MM» prima della finestra, appello a tre gruppi (In aula · Hanno detto «ci sarò» · Altri allievi in teoria) riletto ogni 10 s.
- Lezioni seguite: in più `topics` (capitoli e temi trattati) e `presence` (origine, ora, chi l'ha segnata); scheda allievo con l'origine a destra e «N volte ha detto «ci sarò» e non è venuto» (`theoryNoShows`).
Dettagli: [lezioni-teoria-v2.md](lezioni-teoria-v2.md).
