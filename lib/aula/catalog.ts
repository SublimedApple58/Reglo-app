import "server-only";

import { prisma } from "@/db/prisma";
import { isOwner } from "@/lib/autoscuole/roles";
import { requireAulaTeacher } from "@/lib/aula/access";
import { theoryChapter, theoryOverview, theoryTopic } from "@/lib/autoscuole/quiz-theory-service";
import { theoryLessonEditor, theoryLessonsForCompany } from "@/lib/autoscuole/quiz-theory-company";
import type { TheoryBlocks } from "@/lib/autoscuole/quiz-theory-blocks";
import type { TheoryBlock } from "@/components/sala-quiz/api";

/**
 * REG-978 piano 006, fase 3 — dati di Aula v2 sulle rotte vere: il catalogo
 * delle lezioni di Reglo nella versione che vede l'autoscuola (la sua copia o
 * l'originale), con lo stato di ogni tema. Le scritture sono in
 * `lib/actions/aula-theory.actions.ts`.
 */

export type AulaContext = {
  companyId: string;
  school: string;
  isOwner: boolean;
  actor: { companyId: string; studentId: null };
};

/** Chi entra in Aula (titolare o istruttore, `aulaEnabled`); lancia il codice d'errore se no. */
export async function aulaContext(): Promise<AulaContext> {
  const { membership, company } = await requireAulaTeacher();
  return {
    companyId: membership.companyId,
    school: company.name,
    isOwner: isOwner(membership.autoscuolaRole),
    actor: { companyId: membership.companyId, studentId: null },
  };
}

// ── Home ──────────────────────────────────────────────────────────────────────

export async function aulaHome(ctx: AulaContext) {
  const [overview, decks] = await Promise.all([
    theoryOverview(ctx.actor),
    prisma.aulaLesson.count({ where: { companyId: ctx.companyId, isTemplate: false } }),
  ]);
  return {
    chapters: overview.map((c) => ({
      chapterNumber: c.chapterNumber,
      description: c.description,
      topicCount: c.topics.length,
      firstSlug: c.topics[0]?.slug ?? null,
    })),
    decks,
  };
}

// ── Argomento ─────────────────────────────────────────────────────────────────

/**
 * Temi dell'argomento con «tua versione» e «Reglo l'ha aggiornata». La
 * seconda è una cosa da fare che spetta al titolare: all'istruttore non arriva.
 */
export async function aulaChapter(ctx: AulaContext, chapterNumber: number) {
  const [data, lessons] = await Promise.all([
    theoryChapter(ctx.actor, chapterNumber),
    ctx.isOwner ? theoryLessonsForCompany(ctx.companyId) : Promise.resolve([]),
  ]);
  const changed = new Set(
    lessons.flatMap((c) => c.topics.filter((t) => t.baseChanged).map((t) => t.id)),
  );
  return {
    chapter: data.chapter,
    topics: data.topics.map((t) => ({
      id: t.id,
      slug: t.slug,
      title: t.title,
      coverUrl: t.coverUrl,
      coverScene: t.coverScene,
      questionCount: t.questionCount,
      customized: t.customized,
      baseChanged: changed.has(t.id),
    })),
  };
}

// ── Tema ──────────────────────────────────────────────────────────────────────

/** Blocchi grezzi → blocchi per la pagina (immagini firmate, domande caricate). */
function toView(
  blocks: TheoryBlocks,
  imageUrls: Record<string, string | null>,
  questions: Record<string, { questionText: string; correctAnswer: boolean }>,
): TheoryBlock[] {
  return blocks.map((b): TheoryBlock => {
    if (b.type === "image" || b.type === "sign") return { ...b, imageUrl: imageUrls[b.r2Key] ?? null } as TheoryBlock;
    if (b.type === "quizRef") {
      const q = questions[b.questionId];
      return {
        type: "quizRef",
        questionId: b.questionId,
        question: q ? { id: b.questionId, questionText: q.questionText, imageUrl: null, correctAnswer: q.correctAnswer } : null,
      };
    }
    return b as TheoryBlock;
  });
}

/**
 * Il tema come lo leggono gli allievi, più lo stato della copia: se è la
 * versione dell'autoscuola e se Reglo ha cambiato l'originale. L'originale
 * attuale serve al confronto e c'è solo quando la copia esiste.
 */
export async function aulaTopic(ctx: AulaContext, chapterNumber: number, slug: string) {
  const data = await theoryTopic(ctx.actor, chapterNumber, slug);
  const mine = data.topic.variant === "company";
  let original: TheoryBlock[] | null = null;
  if (mine) {
    const ed = await theoryLessonEditor(ctx.companyId, data.topic.id);
    original = ed.original ? toView(ed.original.blocks, ed.imageUrls, ed.questions) : null;
  }
  return {
    data,
    lesson: { mine, baseChanged: mine && data.topic.baseChanged, original },
  };
}
