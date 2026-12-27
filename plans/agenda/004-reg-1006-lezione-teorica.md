# REG-1006 — La lezione teorica diventa un tipo a sé

Branch `feat/reg-1006-lezione-teorica` (da `origin/staging` del 27/12/2026, contiene REG-1005) · worktree `reglo-worktrees/reg-1006`.
Web + backend qui; il mobile lo fa un'altra chat sulla spec di fine piano (non si tocca `reglo-mobile`).
In prod DOPO REG-1005, portando su `main` solo i commit di questo task.

## Obiettivo
Oggi la lezione teorica è un blocco grigio col «Motivo» cambiabile. Diventa un tipo come Guida/Gruppo/Esame:
aspetto proprio in agenda (senza icone), pannello dedicato senza motivo, pill «Teoria» nel pannello Nuovo,
argomento dell'Aula collegato (facoltativo, modificabile dopo).

## Decisioni di Tiziano (27/12)
- Pill «Teoria» a sé (Guida · Gruppo · Esame · Teoria · Blocco); via «Lezione teorica» da Blocco.
- Argomento collegato all'Aula subito, FACOLTATIVO e modificabile; migrazione additiva ok.
- NIENTE icona libro, né sulla lezione né sull'esame di teoria: aspetto con tinta, bordo, tipografia dai token.
- Niente pillole decorative, una sola CTA piena, animazioni veloci e morbide.

## Fasi
1. Anteprime: 2-3 varianti dell'aspetto in agenda + pannello di dettaglio (senza motivo, argomento facoltativo). Ok di Tiziano.
2. Backend: migrazione additiva `topicId` facoltativo sul blocco (→ `QuizTheoryTopic`); `reason` di una lezione non cambiabile (e un blocco non diventa lezione); topic in creazione/modifica/letture (bootstrap agenda, API blocchi).
3. Web: aspetto in agenda scelto (senza icone, anche esame teorico), pill «Teoria» con modulo unico, pannello dedicato.
4. Docs + spec mobile corta (API, comportamento, aspetto) per l'altra chat. Staging.

## Stato
- Fatto: worktree e piano.
- In corso: Fase 1, anteprime FATTE (/tmp/hiro-anteprime/reg-1006/1-agenda-varianti.png, 2-pannello-dettaglio.png): varianti A lavagna, B bianco col filo dell'istruttore, C lime tenue; argomento = riga piccola maiuscola «LEZIONE TEORICA» + titolo argomento. Pannello: Quando, blocco orario, Istruttore, Argomento (facoltativo, sotto-pagina con ricerca), Presenti, Nota; Salva nero spento + «Elimina lezione» secondario; niente Motivo.
- Correzioni già decise (27/12, da applicare alla ripartenza): via l'occhiello maiuscolo «LEZIONE TEORICA» dal blocco in agenda; via il sottotitolo «Ogni lunedì · 8 presenti» sotto il titolo del pannello; pagina Argomento con freccia indietro NUDA senza «Indietro» (come `StepBack` di REG-1005).
- 27/12: Tiziano sceglie lo STILE C (tinta tenue piena + testo scuro della stessa tinta); anteprime in 3 tinte (`3-agenda-tinte.png`: C1 lime, C2 sabbia #efe7d8/#4f3c1c, C3 terracotta #f6dcd2/#6a2c1c), titolo «Lezione teorica», sotto argomento e orario · presenti. Pannello approvato; icona dell'argomento = icona del CAPITOLO (`quizChapterIconSrc(chapterNumber)`, 3D Fluent PNG, stessa di Aula/sala quiz/app) in quadratino #f2f2f2, nella riga Argomento e nella lista (`4-pannello-icone.png`).
- 27/12: tinta C1 LIME approvata. Pannello approvato con: lista argomenti ariosa (righe tipo Profilo Airbnb), icona NUDA senza quadratino (anche riga Argomento e «Nessun argomento» senza riquadro). Via allo sviluppo Fasi 2-4 di fila + 2 catture staging + spec mobile.
- Fatto Fase 2: migrazione `20261227200000_theory_lesson_topic` (applicata a mano su dev + resolve), `topicId` in create/update (solo lezioni, tema TOPIC verificato), `theoryReasonChangeError`, bootstrap agenda con `topic {id,title,chapterNumber,chapterTitle}` + `presentCount`, GET instructor-blocks con `topic`, nuovo `GET /api/autoscuole/theory-lessons/topics` → `{recent, all}`; test `tests/unit/theory-lesson-topics.test.ts, components/agenda-v3/{model.ts,Grid.tsx,agenda.module.css,NewPanel.tsx,NewOthers.tsx,DetailPanel.tsx,TheoryLessonPanel.tsx,theory-topic.tsx}`.
- Fatto Fase 3: blocco lime C1 (`.kTeoria`, titolo, argomento `.evTopic`, «N presenti» in coda all'orario), libro tolto dall'esame di teoria, pill «Teoria» (`useNewTheory`, modulo unico), «Lezione teorica» tolta da Blocco, pannello `TheoryLessonPanel.tsx` (Quando + orario, Istruttore solo titolare, Argomento, Presenti, Nota; Salva + «Elimina lezione»), sotto-pagina `theory-topic.tsx` ariosa con icona nuda. Backend: `instructorId` nella PATCH (solo lezioni, solo titolare/admin, conflitti sul nuovo istruttore).
- In corso: Fase 4 (docs, spec mobile, staging, catture).
- Decisioni: vedi sopra.
- File toccati: prisma/schema.prisma, migrazione, lib/actions/autoscuole.actions.ts, lib/autoscuole/theory-lesson-topics.ts, app/api/autoscuole/theory-lessons/topics/route.ts, app/api/autoscuole/instructor-blocks/route.ts, tests/unit/theory-lesson-topics.test.ts, components/agenda-v3/{model.ts,Grid.tsx,agenda.module.css,NewPanel.tsx,NewOthers.tsx,DetailPanel.tsx,TheoryLessonPanel.tsx,theory-topic.tsx}
