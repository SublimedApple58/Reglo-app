"use server";

import { z } from "zod";
import { prisma } from "@/db/prisma";
import { formatError } from "@/lib/utils";
import { requireAulaTeacher } from "@/lib/aula/access";
import { scheduleAulaHistorySave } from "@/lib/aula/live-history";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  invalidateAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import {
  companyPackageKey,
  deletePackage,
  putAsset,
  savePackage,
} from "@/lib/aula/package-store";
import {
  AULA_PACKAGE_VERSION,
  slidePackageSchema,
} from "@/lib/aula/slides";
import { sourceShortName, theoryToSlides } from "@/lib/aula/theory-slides";
import {
  theoryClassQuizPool,
  theoryForAula,
} from "@/lib/autoscuole/quiz-theory-service";
import {
  createSession,
  endSession,
  claimJoinCode,
  getSession,
  openQuestion,
  revealQuestion,
  setReviewQuestion,
  startExam,
} from "@/lib/aula/live-state";
import { linkQuizToLesson, markLessonQuizSaved, teacherRunningLesson, unlinkQuizFromLesson } from "@/lib/aula/lesson-session";

/**
 * Reglo Aula — server actions (console docente).
 * Gate: servizio AUTOSCUOLE attivo + flag `aulaEnabled` + ruolo owner/instructor.
 * Le slide vivono su R2 (pacchetto .rppt); il quiz live tutto in Redis.
 * Vedi docs/features/reglo-aula.md.
 */

// ── Presentazioni (le tue) ────────────────────────────────────────────────────

const createFromTheorySchema = z.object({
  chapterNumber: z.number().int().min(1).max(99),
  topicIds: z.array(z.string().uuid()).min(1).max(60),
});

/**
 * «Crea presentazione da questo argomento»: i temi scelti diventano slide in
 * una lezione nuova dell'autoscuola. Le slide sono una copia: si modificano
 * nell'editor senza toccare la lezione di teoria (e viceversa).
 */
export async function createAulaLessonFromTheory(
  input: z.infer<typeof createFromTheorySchema>,
) {
  try {
    const { membership } = await requireAulaTeacher();
    const parsed = createFromTheorySchema.parse(input);
    const theory = await theoryForAula(
      membership.companyId,
      parsed.chapterNumber,
      parsed.topicIds,
    );
    if (theory.topics.length === 0) throw new Error("AULA_THEORY_EMPTY");

    const slides = theoryToSlides({
      chapter: theory.chapter,
      intro: theory.intro,
      topics: theory.topics,
      sourceNames: new Map(
        theory.sources.map((s) => [s.id, sourceShortName(s.kind, s.title)]),
      ),
    });
    const pkg = slidePackageSchema.parse({ version: AULA_PACKAGE_VERSION, slides });
    const title =
      theory.topics.length === 1 ? theory.topics[0].title : theory.chapter.description;

    const created = await prisma.aulaLesson.create({
      data: {
        companyId: membership.companyId,
        chapterId: theory.chapter.id,
        title: title.slice(0, 200),
        isTemplate: false,
        // key provvisoria: la rimpiazziamo con quella definitiva basata sull'id
        packageR2Key: "",
      },
    });
    const destKey = companyPackageKey(membership.companyId, created.id);
    try {
      await savePackage(destKey, pkg);
    } catch (err) {
      // Senza pacchetto la lezione aprirebbe un editor rotto: via la riga.
      await prisma.aulaLesson.delete({ where: { id: created.id } }).catch(() => {});
      throw err;
    }
    const updated = await prisma.aulaLesson.update({
      where: { id: created.id },
      data: { packageR2Key: destKey },
    });

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AULA],
    });
    return { success: true, data: updated };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/** Elimina una lezione della company (non i template). Rimuove riga + pacchetto R2. */
export async function deleteAulaLesson(rawLessonId: string) {
  try {
    const lessonId = z.string().uuid().parse(rawLessonId);
    const { membership } = await requireAulaTeacher();
    // Solo lezioni della propria company e non template: i template globali
    // (companyId null) non si eliminano dalla console autoscuola.
    const lesson = await prisma.aulaLesson.findFirst({
      where: { id: lessonId, companyId: membership.companyId, isTemplate: false },
    });
    if (!lesson) throw new Error("LESSON_NOT_EDITABLE");

    // Prima il DB, poi R2 best-effort: se cancellassimo prima da R2 e la
    // delete DB fallisse, resterebbe una lezione orfana senza pacchetto
    // (editor rotto). Un pacchetto orfano su R2 è invece innocuo.
    await prisma.aulaLesson.delete({ where: { id: lesson.id } });
    try {
      await deletePackage(lesson.packageR2Key);
    } catch (err) {
      console.error("[aula] delete package R2 failed (row already deleted)", err);
    }

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AULA],
    });
    return { success: true };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

const uploadImageSchema = z.object({
  base64: z.string().min(1),
  ext: z.string().min(1).max(8),
  contentType: z.string().min(1).max(100),
});

export async function uploadAulaImage(input: z.infer<typeof uploadImageSchema>) {
  try {
    const { membership } = await requireAulaTeacher();
    const { base64, ext, contentType } = uploadImageSchema.parse(input);
    const bytes = Buffer.from(base64, "base64");
    const r2Key = await putAsset(membership.companyId, bytes, ext, contentType);
    return { success: true, data: { r2Key } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── Quiz live (solo Redis) ────────────────────────────────────────────────────

// REG-978 (Aula v2): quiz in classe dalle lezioni di Reglo, senza presentazione.
const createTheorySessionSchema = z.object({
  chapterNumber: z.number().int().min(1).max(99),
  topicSlug: z.string().min(1).max(200).nullish(),
  count: z.union([z.literal(10), z.literal(20), z.literal(30)]),
  mode: z.enum(["LIVE", "EXAM"]),
});

export async function createAulaTheoryLiveSession(
  input: z.infer<typeof createTheorySessionSchema>,
) {
  try {
    const { membership } = await requireAulaTeacher();
    const parsed = createTheorySessionSchema.parse(input);
    const { title, where, chapterId, topicId } = await theoryClassQuizPool(
      { companyId: membership.companyId, studentId: null },
      parsed.chapterNumber,
      parsed.topicSlug ?? null,
    );
    const rows = await prisma.quizQuestion.findMany({ where, select: { id: true } });
    for (let i = rows.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rows[i], rows[j]] = [rows[j], rows[i]];
    }
    const questionIds = rows.slice(0, parsed.count).map((r) => r.id);
    if (questionIds.length === 0) throw new Error("Qui non ci sono ancora domande.");

    const code = await claimJoinCode("quiz");
    // Lezioni v2 (§3.7): con una lezione aperta il quiz nasce legato a lei e invita i collegati.
    const lesson = await teacherRunningLesson(membership.userId, membership.companyId);
    await createSession({
      code,
      lessonId: null,
      companyId: membership.companyId,
      title,
      topicId,
      chapterId,
      blockId: lesson?.blockId ?? null,
      teacherId: membership.userId,
      mode: parsed.mode,
      questionIds,
      now: Date.now(),
    });
    // Un quiz su quel solo capitolo vale come «capitolo aperto» per l'argomento live.
    if (lesson) {
      await linkQuizToLesson(lesson, code, chapterId ?? null).catch((e) =>
        console.error("[aula-lesson] quiz non legato alla lezione", e),
      );
    }
    return { success: true as const, data: { code } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Chiude il quiz e, dopo la risposta, salva i risultati degli allievi entrati dall'app (piano 010). */
async function endAndSave(code: string) {
  const state = await endSession(code);
  const blockId = state.blockId;
  scheduleAulaHistorySave(code, blockId ? () => markLessonQuizSaved(blockId, code) : undefined);
  if (blockId) await unlinkQuizFromLesson(blockId, code);
  return state;
}

async function requireSessionTeacher(code: string) {
  const { membership } = await requireAulaTeacher();
  const session = await getSession(code);
  if (!session) throw new Error("SESSION_NOT_FOUND");
  if (session.teacherId !== membership.userId) throw new Error("FORBIDDEN");
  return session;
}

/** Apre la prossima domanda della sessione (in base all'indice corrente). */
export async function openNextAulaQuestion(code: string) {
  try {
    const session = await requireSessionTeacher(code);
    const currentIndex = session.currentQuestionId
      ? session.questionIds.indexOf(session.currentQuestionId)
      : -1;
    const nextIndex = currentIndex + 1;
    const nextId = session.questionIds[nextIndex];
    if (!nextId) {
      const state = await endAndSave(code);
      return { success: true, data: { state, finished: true } };
    }
    const state = await openQuestion(code, nextId);
    return { success: true, data: { state, finished: false } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/** EXAM: avvia lo svolgimento (apre tutte le domande contemporaneamente). */
export async function startAulaExam(code: string) {
  try {
    const session = await requireSessionTeacher(code);
    if (session.mode !== "EXAM") throw new Error("NOT_EXAM_MODE");
    const state = await startExam(code);
    return { success: true, data: state };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/** EXAM: avvia la correzione a schermo dalla prima domanda. */
export async function startAulaExamReview(code: string) {
  try {
    const session = await requireSessionTeacher(code);
    if (session.mode !== "EXAM") throw new Error("NOT_EXAM_MODE");
    const first = session.questionIds[0];
    if (!first) {
      const state = await endAndSave(code);
      return { success: true, data: { state, finished: true } };
    }
    const state = await setReviewQuestion(code, first);
    // Le risposte sono definitive da qui: si salvano già nello storico.
    scheduleAulaHistorySave(code);
    return { success: true, data: { state, finished: false } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/** EXAM: passa alla prossima domanda in correzione (o termina → classifica). */
export async function nextAulaExamReview(code: string) {
  try {
    const session = await requireSessionTeacher(code);
    if (session.mode !== "EXAM") throw new Error("NOT_EXAM_MODE");
    const currentIndex = session.currentQuestionId
      ? session.questionIds.indexOf(session.currentQuestionId)
      : -1;
    const nextId = session.questionIds[currentIndex + 1];
    if (!nextId) {
      const state = await endAndSave(code);
      return { success: true, data: { state, finished: true } };
    }
    const state = await setReviewQuestion(code, nextId);
    return { success: true, data: { state, finished: false } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function revealAulaQuestion(code: string) {
  try {
    await requireSessionTeacher(code);
    const state = await revealQuestion(code);
    return { success: true, data: state };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function endAulaLiveSession(code: string) {
  try {
    await requireSessionTeacher(code);
    const state = await endAndSave(code);
    return { success: true, data: state };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── Helper condiviso: immagini firmate ────────────────────────────────────────

export async function resolveAulaImageUrl(imageKey: string | null) {
  if (!imageKey) return null;
  return getSignedAssetUrl(imageKey);
}
