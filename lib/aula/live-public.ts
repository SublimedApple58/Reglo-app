import "server-only";

import { prisma } from "@/db/prisma";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import { isEntryClosedByMaintenance, MAINTENANCE_PUBLIC_MESSAGE } from "@/lib/maintenance";
import {
  getAllAnswers,
  getAnswers,
  getPresence,
  getSession,
  joinParticipant,
  listParticipants,
  recordAnswer,
  setParticipantAway,
  touchParticipant,
  type AulaLiveMode,
  type AulaLiveState,
  type AulaParticipant,
  type AulaLiveStatus,
} from "@/lib/aula/live-state";
import { computePresence, type LivePresenceRow } from "@/lib/aula/live-presence";
import { QUIZ_IMAGE_CROP } from "@/lib/aula/quiz-image-crop";
import { hintParagraphs } from "@/components/sala-quiz/api";
import { hintBlocks, type HintBlock } from "@/lib/aula/hint-blocks";
import { reviewRows, type LiveReviewRow } from "@/lib/aula/live-review";

/**
 * Reglo Aula — logica pubblica del quiz live (lato studente + snapshot proiettore).
 * Nessuna auth: opera solo su Redis + lettura read-only di QuizQuestion.
 * Vedi docs/features/reglo-aula.md.
 */

export type LiveQuestionView = {
  id: string;
  text: string;
  imageUrl: string | null;
  /**
   * REG-982: riquadro utile della figura (senza il bianco interno), in px
   * dell'originale: [larghezza, altezza, x, y, larghezza utile, altezza utile].
   * Null se non c'è niente da togliere.
   */
  imageCrop: [number, number, number, number, number, number] | null;
  /**
   * REG-982 fase 4: la spiegazione della domanda, solo alla console e solo
   * dopo lo svelamento (prima non va anticipata). Null se la domanda non ne ha.
   */
  hint: { title: string; blocks: HintBlock[] } | null;
  /** Presente solo quando la domanda è in reveal. */
  correctAnswer: boolean | null;
};

export type LiveResultRow = {
  name: string;
  answered: boolean;
  answer: boolean | null;
  correct: boolean | null;
};

/** Fine quiz (REG-978): «Com'è andata», uguale nelle due modalità. */
export type LiveSummary = {
  total: number;
  /** Risposte giuste su tutte quelle attese (vuote = errori), in percentuale. */
  accuracy: number | null;
  /** Allievi con al massimo 1 errore. */
  atMostOneWrong: number;
  rows: { name: string; score: number; answered: number }[];
  /** Le domande più sbagliate (vuote comprese), al massimo 3. */
  hardest: { id: string; text: string; wrong: number }[];
  /**
   * REG-982 fase 5, solo per la console (null sul telefono): tutte le domande,
   * la più sbagliata per prima. `wrong` = chi ha sbagliato, vuote comprese,
   * in ordine alfabetico; `wrongChoice` = chi ha scelto la risposta sbagliata.
   */
  review: LiveReviewRow[] | null;
  /** Media dei punteggi, arrotondata (null se non c'è nessuno). */
  average: number | null;
};

export type { LiveReviewRow };

export type LiveSnapshot = {
  code: string;
  /** Da dove vengono le domande (REG-978); null per le sessioni vecchie. */
  title: string | null;
  /** Lezioni v2 (08-B): il quiz è dentro una lezione teorica (la presenza però si segna solo dall'app). */
  inLesson?: boolean;
  /** Nomi di chi è entrato, in ordine alfabetico (REG-978: la console li mostra). */
  names: string[];
  /** LIVE, domanda aperta: quanti hanno già risposto. */
  answeredCount: number | null;
  /** A quiz finito (ENDED), in tutte e due le modalità. */
  summary: LiveSummary | null;
  status: AulaLiveStatus;
  mode: AulaLiveMode;
  totalQuestions: number;
  currentIndex: number | null;
  participantCount: number;
  question: LiveQuestionView | null;
  /** Solo in QUESTION_REVEALED (LIVE): chi giusto/sbagliato/non-risposto. */
  reveal: {
    counts: { correct: number; wrong: number; noAnswer: number };
    results: LiveResultRow[];
  } | null;
  /** EXAM IN_PROGRESS: l'elenco completo delle domande da svolgere (no risposte). */
  questions: LiveQuestionView[] | null;
  /** EXAM IN_PROGRESS: avanzamento per il proiettore. */
  examProgress: { completed: number; answersReceived: number } | null;
  /** EXAM ENDED: classifica per studente (correzione di massa a schermo). */
  examResults: {
    total: number;
    rows: { name: string; score: number; answered: number }[];
  } | null;
  /**
   * REG-982, solo per la console (poll senza participantId): chi è in classe,
   * in ordine alfabetico, con il semaforo. Null sul telefono.
   */
  participants: LivePresenceRow[] | null;
  /** REG-982, tutte insieme in svolgimento: la domanda più indietro fra i presenti (da 0). */
  minQuestionIndex: number | null;
  /** Solo se chiamato con participantId: esito personale. */
  you:
    | {
        // LIVE
        answered?: boolean;
        answer?: boolean | null;
        correct?: boolean | null;
        // EXAM
        answers?: Record<string, boolean>;
        perQuestion?: Record<string, boolean>;
        score?: number;
        total?: number;
      }
    | null;
};

async function loadQuestion(
  questionId: string,
  revealed: boolean,
  /** Spiegazione: solo per la console (poll senza participantId) e solo se svelata. */
  withHint = false,
): Promise<LiveQuestionView | null> {
  const q = await prisma.quizQuestion.findUnique({
    where: { id: questionId },
    select: {
      id: true,
      questionText: true,
      imageKey: true,
      correctAnswer: true,
      ...(withHint && revealed ? { hint: { select: { title: true, descriptionHtml: true } } } : {}),
    },
  });
  if (!q) return null;
  return {
    id: q.id,
    text: q.questionText,
    imageUrl: q.imageKey ? await getSignedAssetUrl(q.imageKey) : null,
    imageCrop: q.imageKey ? (QUIZ_IMAGE_CROP[q.imageKey.split("/").pop()!] ?? null) : null,
    hint:
      "hint" in q && q.hint
        ? { title: q.hint.title, blocks: hintBlocks(hintParagraphs(q.hint.descriptionHtml)) }
        : null,
    correctAnswer: revealed ? q.correctAnswer : null,
  };
}

const namesOf = (participants: AulaParticipant[]) =>
  participants.map((p) => p.name).sort((a, b) => a.localeCompare(b, "it"));

/** «Com'è andata»: punteggi, classifica e le domande più sbagliate. */
async function buildSummary(
  code: string,
  session: AulaLiveState,
  participants: AulaParticipant[],
  /** Console (poll senza participantId): anche l'elenco per l'approfondimento. */
  forConsole = false,
): Promise<LiveSummary> {
  const ids = session.questionIds;
  const [allAnswers, rows] = await Promise.all([
    getAllAnswers(code, ids),
    prisma.quizQuestion.findMany({
      where: { id: { in: ids } },
      select: { id: true, questionText: true, correctAnswer: true },
    }),
  ]);
  const byId = new Map(rows.map((q) => [q.id, q]));
  const wrongBy = new Map<string, number>();
  const ranking = participants
    .map((p) => {
      let score = 0;
      let answered = 0;
      for (const qId of ids) {
        const a = allAnswers[qId];
        const has = !!a && Object.prototype.hasOwnProperty.call(a, p.participantId);
        if (has) answered += 1;
        if (has && a[p.participantId] === byId.get(qId)?.correctAnswer) score += 1;
        else wrongBy.set(qId, (wrongBy.get(qId) ?? 0) + 1);
      }
      return { name: p.name, score, answered };
    })
    .sort(
      session.mode === "EXAM"
        ? // «Tutte insieme»: più giuste, poi meno risposte sbagliate (le vuote non pesano), poi il nome.
          (a, b) =>
            b.score - a.score || a.answered - a.score - (b.answered - b.score) || a.name.localeCompare(b.name, "it")
        : (a, b) => b.score - a.score || a.name.localeCompare(b.name, "it"),
    );
  const total = ids.length;
  const expected = total * participants.length;
  const right = ranking.reduce((n, r) => n + r.score, 0);
  const hardest = ids
    .map((id) => ({ id, text: byId.get(id)?.questionText ?? "", wrong: wrongBy.get(id) ?? 0 }))
    .filter((q) => q.wrong > 0 && q.text)
    .sort((a, b) => b.wrong - a.wrong)
    .slice(0, 3);
  return {
    total,
    accuracy: expected ? Math.round((right / expected) * 100) : null,
    atMostOneWrong: ranking.filter((r) => total - r.score <= 1).length,
    rows: ranking,
    hardest,
    review: forConsole ? reviewRows(ids, byId, allAnswers, participants) : null,
    average: participants.length ? Math.round(right / participants.length) : null,
  };
}


/**
 * REG-982. Telefono (participantId): battito, e niente lista. Console: lista con
 * semaforo e domanda minima. `answers` = le risposte già lette dal chiamante.
 */
async function presenceFor(
  code: string,
  session: AulaLiveState,
  participants: AulaParticipant[],
  answers: Record<string, Record<string, boolean>>,
  participantId: string | undefined,
): Promise<Pick<LiveSnapshot, "participants" | "minQuestionIndex">> {
  const now = Date.now();
  if (participantId) {
    if (participants.some((p) => p.participantId === participantId)) {
      await touchParticipant(code, participantId, now).catch(() => {});
    }
    return { participants: null, minQuestionIndex: null };
  }
  const { seen, away } = await getPresence(code);
  return computePresence({
    mode: session.mode,
    status: session.status,
    questionIds: session.questionIds,
    currentQuestionId: session.currentQuestionId,
    participants,
    answers,
    seen,
    away,
    now,
  });
}

export async function buildLiveSnapshot(
  code: string,
  participantId?: string,
): Promise<LiveSnapshot | null> {
  const session = await getSession(code);
  if (!session) return null;
  return session.mode === "EXAM"
    ? buildExamSnapshot(code, session, participantId)
    : buildLiveModeSnapshot(code, session, participantId);
}

/** Snapshot della modalità LIVE (una domanda alla volta, reveal per domanda). */
async function buildLiveModeSnapshot(
  code: string,
  session: AulaLiveState,
  participantId?: string,
): Promise<LiveSnapshot> {
  const participants = await listParticipants(code);
  const revealed = session.status === "QUESTION_REVEALED";
  const showQuestion =
    (session.status === "QUESTION_OPEN" || revealed) &&
    !!session.currentQuestionId;

  const question = showQuestion
    ? await loadQuestion(session.currentQuestionId as string, revealed, !participantId)
    : null;

  const currentIndex = session.currentQuestionId
    ? session.questionIds.indexOf(session.currentQuestionId)
    : null;

  let reveal: LiveSnapshot["reveal"] = null;
  let you: LiveSnapshot["you"] = null;
  let answeredCount: number | null = null;
  const currentAnswers =
    question && (session.status === "QUESTION_OPEN" || revealed)
      ? await getAnswers(code, question.id)
      : null;

  if (session.status === "QUESTION_OPEN" && question) {
    const answers = currentAnswers ?? {};
    const ids = new Set(participants.map((p) => p.participantId));
    answeredCount = Object.keys(answers).filter((id) => ids.has(id)).length;
    if (participantId && Object.prototype.hasOwnProperty.call(answers, participantId)) {
      you = { answered: true, answer: answers[participantId], correct: null };
    }
  }

  if (revealed && question) {
    const answers = currentAnswers ?? {};
    const counts = { correct: 0, wrong: 0, noAnswer: 0 };
    const results: LiveResultRow[] = participants.map((p) => {
      const has = Object.prototype.hasOwnProperty.call(
        answers,
        p.participantId,
      );
      const answer = has ? answers[p.participantId] : null;
      const correct = has ? answer === question.correctAnswer : null;
      if (!has) counts.noAnswer += 1;
      else if (correct) counts.correct += 1;
      else counts.wrong += 1;
      return { name: p.name, answered: has, answer, correct };
    });
    reveal = { counts, results };

    if (participantId) {
      const has = Object.prototype.hasOwnProperty.call(answers, participantId);
      const answer = has ? answers[participantId] : null;
      you = {
        answered: has,
        answer,
        correct: has ? answer === question.correctAnswer : null,
      };
    }
  }

  return {
    code: session.code,
    title: session.title ?? null,
    inLesson: Boolean(session.blockId),
    names: namesOf(participants),
    answeredCount,
    summary: session.status === "ENDED" ? await buildSummary(code, session, participants, !participantId) : null,
    status: session.status,
    mode: "LIVE",
    // Chi ha risposto anche all'ultima domanda ha finito e non va in rosso: solo con l'ultima aperta servono
    // tutte le risposte (prima nessuno può aver finito). Il telefono non riceve la lista: niente letture in più.
    ...(await presenceFor(
      code,
      session,
      participants,
      !participantId && question && session.questionIds[session.questionIds.length - 1] === question.id
        ? { ...(await getAllAnswers(code, session.questionIds.slice(0, -1))), [question.id]: currentAnswers ?? {} }
        : question && currentAnswers
          ? { [question.id]: currentAnswers }
          : {},
      participantId,
    )),
    totalQuestions: session.questionIds.length,
    currentIndex: currentIndex !== null && currentIndex >= 0 ? currentIndex : null,
    participantCount: participants.length,
    question,
    reveal,
    questions: null,
    examProgress: null,
    examResults: null,
    you,
  };
}

/**
 * Snapshot della modalità EXAM (tutte le domande insieme; correzione di massa).
 * - LOBBY: solo QR (questions null).
 * - IN_PROGRESS: lista domande senza risposte + avanzamento; lo studente vede
 *   anche le proprie risposte già date.
 * - ENDED: classifica per studente a schermo; lo studente vede il proprio
 *   punteggio + correzione domanda per domanda (con le risposte corrette).
 */
async function buildExamSnapshot(
  code: string,
  session: AulaLiveState,
  participantId?: string,
): Promise<LiveSnapshot> {
  const participants = await listParticipants(code);
  const total = session.questionIds.length;
  const started = session.status === "IN_PROGRESS";
  const reviewing = session.status === "REVIEWING";
  const ended = session.status === "ENDED";
  // Bloccato = risposte definitive + correttezza nota (correzione o fine).
  const locked = reviewing || ended;

  // Domande: durante lo svolgimento (senza risposta) e quando bloccato (con risposta).
  const questions =
    started || locked
      ? (
          await Promise.all(
            session.questionIds.map((qId) => loadQuestion(qId, locked, !participantId)),
          )
        ).filter((q): q is LiveQuestionView => q !== null)
      : null;

  let examProgress: LiveSnapshot["examProgress"] = null;
  let examResults: LiveSnapshot["examResults"] = null;
  let you: LiveSnapshot["you"] = null;
  let question: LiveQuestionView | null = null;
  let reveal: LiveSnapshot["reveal"] = null;
  let currentIndex: number | null = null;
  let allAnswers: Record<string, Record<string, boolean>> = {};

  if (started || locked) {
    allAnswers = await getAllAnswers(code, session.questionIds);
    const correctById = new Map(
      (questions ?? []).map((q) => [q.id, q.correctAnswer]),
    );

    // Punteggio per partecipante (rivelato solo quando bloccato).
    const scoreFor = (pid: string) => {
      let score = 0;
      let answered = 0;
      for (const qId of session.questionIds) {
        const a = allAnswers[qId];
        if (a && Object.prototype.hasOwnProperty.call(a, pid)) {
          answered += 1;
          if (locked && a[pid] === correctById.get(qId)) score += 1;
        }
      }
      return { score, answered };
    };

    if (started) {
      let completed = 0;
      let answersReceived = 0;
      for (const p of participants) {
        const { answered } = scoreFor(p.participantId);
        answersReceived += answered;
        if (answered >= total && total > 0) completed += 1;
      }
      examProgress = { completed, answersReceived };
    }

    if (ended) {
      const rows = participants
        .map((p) => {
          const { score, answered } = scoreFor(p.participantId);
          return { name: p.name, score, answered };
        })
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
      examResults = { total, rows };
    }

    // Correzione a schermo: domanda corrente + chi giusto/sbagliato/non-risposto.
    if (reviewing && session.currentQuestionId) {
      currentIndex = session.questionIds.indexOf(session.currentQuestionId);
      question = questions?.find((q) => q.id === session.currentQuestionId) ?? null;
      if (question) {
        const a = allAnswers[question.id] ?? {};
        const counts = { correct: 0, wrong: 0, noAnswer: 0 };
        const results: LiveResultRow[] = participants.map((p) => {
          const has = Object.prototype.hasOwnProperty.call(a, p.participantId);
          const answer = has ? a[p.participantId] : null;
          const correct = has ? answer === question!.correctAnswer : null;
          if (!has) counts.noAnswer += 1;
          else if (correct) counts.correct += 1;
          else counts.wrong += 1;
          return { name: p.name, answered: has, answer, correct };
        });
        reveal = { counts, results };
      }
    }

    if (participantId) {
      const answers: Record<string, boolean> = {};
      const perQuestion: Record<string, boolean> = {};
      let score = 0;
      for (const qId of session.questionIds) {
        const a = allAnswers[qId];
        if (a && Object.prototype.hasOwnProperty.call(a, participantId)) {
          answers[qId] = a[participantId];
          if (locked) {
            const correct = a[participantId] === correctById.get(qId);
            perQuestion[qId] = correct;
            if (correct) score += 1;
          }
        }
      }
      you = locked ? { answers, perQuestion, score, total } : { answers };
    }
  }

  return {
    code: session.code,
    title: session.title ?? null,
    inLesson: Boolean(session.blockId),
    names: namesOf(participants),
    answeredCount: null,
    summary: ended ? await buildSummary(code, session, participants, !participantId) : null,
    status: session.status,
    mode: "EXAM",
    ...(await presenceFor(code, session, participants, allAnswers, participantId)),
    totalQuestions: total,
    currentIndex:
      currentIndex !== null && currentIndex >= 0 ? currentIndex : null,
    participantCount: participants.length,
    question,
    reveal,
    questions,
    examProgress,
    examResults,
    you,
  };
}

/** Autoscuola del docente: dalla sessione o, per le sessioni vecchie, dalla lezione. */
export async function sessionCompanyId(session: AulaLiveState): Promise<string | null> {
  if (session.companyId) return session.companyId;
  if (!session.lessonId) return null;
  const lesson = await prisma.aulaLesson.findUnique({
    where: { id: session.lessonId },
    select: { companyId: true },
  });
  return lesson?.companyId ?? null;
}

/**
 * REG-773: con l'autoscuola in manutenzione per tutti, l'Aula live non accetta
 * ingressi né risposte (la sessione non si cancella: riprende allo sblocco).
 */
export async function assertAulaOpen(session: AulaLiveState) {
  const companyId = await sessionCompanyId(session);
  if (!companyId) return;
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { maintenanceScope: true },
  });
  if (isEntryClosedByMaintenance(company?.maintenanceScope)) {
    throw new Error(MAINTENANCE_PUBLIC_MESSAGE);
  }
}

export async function joinLive(input: {
  code: string;
  name: string;
  rejoinToken?: string;
}) {
  const session = await getSession(input.code);
  if (!session || session.status === "ENDED") throw new Error("SESSION_NOT_FOUND");
  await assertAulaOpen(session);
  return joinParticipant(input);
}

export async function submitLiveAnswer(input: {
  code: string;
  participantId: string;
  answer: boolean;
  /** EXAM: la domanda a cui si risponde (in LIVE è quella corrente). */
  questionId?: string;
}) {
  const session = await getSession(input.code);
  if (!session) throw new Error("SESSION_NOT_FOUND");
  await assertAulaOpen(session);

  let questionId: string;
  if (session.mode === "EXAM") {
    // Tutte le domande sono aperte durante lo svolgimento; la risposta può
    // essere cambiata finché il quiz non viene terminato.
    if (session.status !== "IN_PROGRESS") throw new Error("EXAM_NOT_OPEN");
    if (!input.questionId || !session.questionIds.includes(input.questionId)) {
      throw new Error("INVALID_QUESTION");
    }
    questionId = input.questionId;
  } else {
    if (session.status !== "QUESTION_OPEN" || !session.currentQuestionId) {
      throw new Error("QUESTION_NOT_OPEN");
    }
    questionId = session.currentQuestionId;
  }

  await recordAnswer({
    code: input.code,
    questionId,
    participantId: input.participantId,
    answer: input.answer,
  });
}

/**
 * REG-982: il telefono segnala che è uscito dalla pagina (o che è tornato).
 * Pubblica come `answer`: sessione esistente e partecipante della sessione.
 * Niente controllo di manutenzione: non scrive niente che resti.
 */
export async function reportPresence(input: {
  code: string;
  participantId: string;
  away: boolean;
}) {
  const session = await getSession(input.code);
  if (!session) throw new Error("SESSION_NOT_FOUND");
  const participants = await listParticipants(input.code);
  if (!participants.some((p) => p.participantId === input.participantId)) {
    throw new Error("PARTICIPANT_NOT_FOUND");
  }
  await setParticipantAway(input.code, input.participantId, input.away, Date.now());
}
