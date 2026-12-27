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
- Prossimo passo: attendere la scelta di Tiziano sulla variante (A/B/C), poi Fase 2.
- Decisioni: vedi sopra.
- File toccati: —
