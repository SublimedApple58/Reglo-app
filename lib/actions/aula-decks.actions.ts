"use server";

import { z } from "zod";
import { prisma } from "@/db/prisma";
import { formatError } from "@/lib/utils";
import { requireAulaTeacher } from "@/lib/aula/access";
import { AUTOSCUOLE_CACHE_SEGMENTS, invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";
import { companyPackageKey, loadPackage, savePackage } from "@/lib/aula/package-store";
import { AULA_PACKAGE_VERSION, collectQuizRefIds, slidePackageSchema, slideSchema } from "@/lib/aula/slides";
import { theoryChapter } from "@/lib/autoscuole/quiz-theory-service";
import { createAulaLessonFromTheory } from "@/lib/actions/aula.actions";
import { claimJoinCode, createSession } from "@/lib/aula/live-state";
import { linkQuizToLesson, teacherRunningLesson } from "@/lib/aula/lesson-session";
import { getSignedAssetUrl } from "@/lib/storage/r2";

/**
 * REG-978 piano 006, fase 5 — «Le tue presentazioni» (Aula v2): crea, salva
 * (nome, argomento e slide insieme), duplica un argomento, quiz in classe
 * dalle domande delle slide. Titolare e istruttore, come l'editor di prima.
 */

const touch = (companyId: string) =>
  invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AULA] });

async function chapterIdFor(chapterNumber: number | null) {
  if (chapterNumber === null) return null;
  const ch = await prisma.quizChapter.findFirst({ where: { chapterNumber }, select: { id: true } });
  if (!ch) throw new Error("Argomento non trovato.");
  return ch.id;
}

async function ownLesson(companyId: string, id: string) {
  const lesson = await prisma.aulaLesson.findFirst({ where: { id, companyId, isTemplate: false } });
  if (!lesson) throw new Error("LESSON_NOT_EDITABLE");
  return lesson;
}

/** «Nuova presentazione»: una slide con il titolo, pronta da riempire. */
export async function createAulaDeck() {
  try {
    const { membership } = await requireAulaTeacher();
    const title = "Nuova presentazione";
    const created = await prisma.aulaLesson.create({
      data: { companyId: membership.companyId, title, isTemplate: false, packageR2Key: "" },
    });
    const key = companyPackageKey(membership.companyId, created.id);
    try {
      await savePackage(key, { version: AULA_PACKAGE_VERSION, slides: [[{ type: "heading", text: title }]] });
    } catch (err) {
      await prisma.aulaLesson.delete({ where: { id: created.id } }).catch(() => {});
      throw err;
    }
    await prisma.aulaLesson.update({ where: { id: created.id }, data: { packageR2Key: key } });
    await touch(membership.companyId);
    return { success: true as const, data: { id: created.id } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const saveSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1, "Dai un nome alla presentazione.").max(200),
  chapterNumber: z.number().int().min(1).max(99).nullable(),
  slides: z.array(slideSchema).min(1, "Serve almeno una slide.").max(400),
});

/** «Salva»: nome, argomento e slide in una richiesta sola. */
export async function saveAulaDeck(input: z.infer<typeof saveSchema>) {
  try {
    const { membership } = await requireAulaTeacher();
    const parsed = saveSchema.parse(input);
    const lesson = await ownLesson(membership.companyId, parsed.id);
    const chapterId = await chapterIdFor(parsed.chapterNumber);
    const pkg = slidePackageSchema.parse({ version: AULA_PACKAGE_VERSION, slides: parsed.slides });
    await savePackage(lesson.packageR2Key, pkg);
    await prisma.aulaLesson.update({
      where: { id: lesson.id },
      data: { title: parsed.title, chapterId, updatedAt: new Date() },
    });
    await touch(membership.companyId);
    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** «Duplica come presentazione tua»: tutti i temi dell'argomento, copiati a slide. */
export async function duplicateAulaChapter(input: { chapterNumber: number }) {
  try {
    const { membership } = await requireAulaTeacher();
    const chapterNumber = z.number().int().min(1).max(99).parse(input.chapterNumber);
    const ch = await theoryChapter({ companyId: membership.companyId, studentId: null }, chapterNumber);
    const res = await createAulaLessonFromTheory({ chapterNumber, topicIds: ch.topics.map((t) => t.id) });
    if (!res.success || !res.data) throw new Error(res.message ?? "La copia non è riuscita. Riprova.");
    return { success: true as const, data: { id: res.data.id } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const deckQuizSchema = z.object({
  id: z.string().uuid(),
  mode: z.enum(["LIVE", "EXAM"]),
  count: z.union([z.literal(10), z.literal(20), z.literal(30)]),
});

/**
 * Quiz in classe da una presentazione: le domande scelte nelle slide; se non
 * ce ne sono, a caso dall'argomento della presentazione.
 */
export async function createAulaDeckLiveSession(input: z.infer<typeof deckQuizSchema>) {
  try {
    const { membership } = await requireAulaTeacher();
    const parsed = deckQuizSchema.parse(input);
    const lesson = await ownLesson(membership.companyId, parsed.id);
    const pkg = await loadPackage(lesson.packageR2Key);
    let questionIds = [...new Set(collectQuizRefIds(pkg))].slice(0, 30);
    if (!questionIds.length) {
      if (!lesson.chapterId) throw new Error("NO_CHAPTER_FOR_QUIZ");
      const rows = await prisma.quizQuestion.findMany({
        where: { chapterId: lesson.chapterId, retiredAt: null },
        select: { id: true },
      });
      for (let i = rows.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rows[i], rows[j]] = [rows[j], rows[i]];
      }
      questionIds = rows.slice(0, parsed.count).map((r) => r.id);
    }
    if (!questionIds.length) throw new Error("Qui non ci sono ancora domande.");
    const code = await claimJoinCode("quiz");
    const running = await teacherRunningLesson(membership.userId, membership.companyId);
    await createSession({
      code,
      lessonId: lesson.id,
      companyId: membership.companyId,
      title: lesson.title,
      chapterId: lesson.chapterId ?? null,
      blockId: running?.blockId ?? null,
      teacherId: membership.userId,
      mode: parsed.mode,
      questionIds,
      now: Date.now(),
    });
    // Le presentazioni del docente non contano per l'argomento (§7): il quiz si lega alla lezione e basta.
    if (running) {
      await linkQuizToLesson(running, code, null).catch((e) =>
        console.error("[aula-lesson] quiz non legato alla lezione", e),
      );
    }
    return { success: true as const, data: { code } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Domande di un argomento, per il blocco «Domanda» (con la figura, se c'è). */
export async function listAulaDeckQuestions(input: { chapterNumber: number }) {
  try {
    await requireAulaTeacher();
    const chapterNumber = z.number().int().min(1).max(99).parse(input.chapterNumber);
    const rows = await prisma.quizQuestion.findMany({
      where: { chapter: { chapterNumber }, retiredAt: null },
      orderBy: { externalId: "asc" },
      select: { id: true, questionText: true, imageKey: true, correctAnswer: true },
    });
    return {
      success: true as const,
      data: rows.map((q) => ({ id: q.id, text: q.questionText, imageKey: q.imageKey, correctAnswer: q.correctAnswer })),
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Figura e risposta di una domanda appena scelta, per vederla subito nella slide. */
export async function resolveAulaDeckQuestion(input: { id: string }) {
  try {
    await requireAulaTeacher();
    const id = z.string().uuid().parse(input.id);
    const q = await prisma.quizQuestion.findUnique({
      where: { id },
      select: { questionText: true, imageKey: true, correctAnswer: true },
    });
    if (!q) throw new Error("Domanda non trovata.");
    return {
      success: true as const,
      data: {
        questionText: q.questionText,
        imageUrl: q.imageKey ? await getSignedAssetUrl(q.imageKey) : null,
        correctAnswer: q.correctAnswer,
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}
