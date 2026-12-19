import "server-only";

import { z } from "zod";
import { prisma } from "@/db/prisma";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import { lessonFigureUrl } from "@/lib/aula/lesson-figures";
import {
  collectTheoryImageKeys,
  theoryBlocksSchema,
  type TheoryBlocks,
} from "@/lib/autoscuole/quiz-theory-blocks";
import { collectSourceIds, sourceNotice } from "@/lib/autoscuole/quiz-theory-resolve";
import { assertSameAssets, cleanEditedBlocks, quizRefIds } from "@/lib/autoscuole/quiz-theory-edit";

/**
 * REG-978 fase 9 — Impostazioni › Lezioni di teoria: l'autoscuola riscrive un
 * tema con le sue parole (copia su modifica, `QuizTheoryCompanyTopic`). La
 * copia sta fuori dal gate (è responsabilità dell'autoscuola) e la vedono
 * tutti i suoi allievi, ovunque. Le funzioni ricevono l'autoscuola già
 * verificata (solo il titolare: `lib/actions/quiz-theory-settings.actions.ts`).
 *
 * - Primo «Salva» = nasce la copia, legata alla versione base aperta.
 * - «Ripristina originale» = la copia si cancella.
 * - L'originale cambia = `baseVersionId` diverso dalla versione pubblicata:
 *   «Usa il nuovo originale» (= ripristina) o «Tieni la mia» (la base diventa
 *   quella nuova e l'avviso sparisce fino al prossimo cambio).
 */

export const THEORY_LESSON_NOT_FOUND = "Questo tema non c'è più.";

// ── Elenco ────────────────────────────────────────────────────────────────────

export async function theoryLessonsForCompany(companyId: string) {
  const topics = await prisma.quizTheoryTopic.findMany({
    where: {
      kind: "TOPIC",
      OR: [{ publishedVersionId: { not: null } }, { companyCopies: { some: { companyId } } }],
    },
    orderBy: [{ chapter: { chapterNumber: "asc" } }, { order: "asc" }],
    select: {
      id: true,
      slug: true,
      title: true,
      publishedVersionId: true,
      publishedVersion: { select: { publishedAt: true } },
      chapter: { select: { chapterNumber: true, description: true } },
      companyCopies: {
        where: { companyId },
        select: { baseVersionId: true, updatedAt: true, updatedById: true },
      },
    },
  });
  const editorIds = Array.from(
    new Set(topics.flatMap((t) => t.companyCopies.map((c) => c.updatedById).filter(Boolean) as string[])),
  );
  const editors = editorIds.length
    ? await prisma.user.findMany({ where: { id: { in: editorIds } }, select: { id: true, name: true } })
    : [];
  const nameById = new Map(editors.map((u) => [u.id, u.name]));

  const chapters = new Map<
    number,
    { chapterNumber: number; description: string; topics: Array<Record<string, unknown>> }
  >();
  for (const t of topics) {
    const copy = t.companyCopies[0] ?? null;
    const entry = chapters.get(t.chapter.chapterNumber) ?? {
      chapterNumber: t.chapter.chapterNumber,
      description: t.chapter.description,
      topics: [],
    };
    entry.topics.push({
      id: t.id,
      slug: t.slug,
      title: t.title,
      customized: Boolean(copy),
      baseChanged: Boolean(copy && t.publishedVersionId && copy.baseVersionId !== t.publishedVersionId),
      baseChangedAt:
        copy && t.publishedVersionId && copy.baseVersionId !== t.publishedVersionId
          ? (t.publishedVersion?.publishedAt?.toISOString() ?? null)
          : null,
      updatedAt: copy?.updatedAt.toISOString() ?? null,
      updatedBy: copy?.updatedById ? (nameById.get(copy.updatedById) ?? null) : null,
    });
    chapters.set(t.chapter.chapterNumber, entry);
  }
  return Array.from(chapters.values()) as Array<{
    chapterNumber: number;
    description: string;
    topics: Array<{
      id: string;
      slug: string;
      title: string;
      customized: boolean;
      baseChanged: boolean;
      baseChangedAt: string | null;
      updatedAt: string | null;
      updatedBy: string | null;
    }>;
  }>;
}

// ── Editor ────────────────────────────────────────────────────────────────────

async function loadTopicForCompany(companyId: string, topicId: string) {
  const topic = await prisma.quizTheoryTopic.findFirst({
    where: { id: topicId, kind: "TOPIC" },
    select: {
      id: true,
      slug: true,
      title: true,
      chapter: { select: { chapterNumber: true, description: true } },
      publishedVersion: { select: { id: true, blocks: true, sourceRefs: true, publishedAt: true } },
      companyCopies: {
        where: { companyId },
        select: {
          id: true,
          blocks: true,
          baseVersionId: true,
          updatedAt: true,
          baseVersion: { select: { blocks: true } },
        },
      },
    },
  });
  if (!topic) throw new Error(THEORY_LESSON_NOT_FOUND);
  const copy = topic.companyCopies[0] ?? null;
  if (!topic.publishedVersion && !copy) throw new Error(THEORY_LESSON_NOT_FOUND);
  return { topic, copy };
}

const parseBlocks = (raw: unknown): TheoryBlocks | null => {
  const r = theoryBlocksSchema.safeParse(raw);
  return r.success ? r.data : null;
};

export async function theoryLessonEditor(companyId: string, topicId: string) {
  const { topic, copy } = await loadTopicForCompany(companyId, topicId);
  const published = topic.publishedVersion ? parseBlocks(topic.publishedVersion.blocks) : null;
  const mine = copy ? parseBlocks(copy.blocks) : null;
  const oldBase = copy ? parseBlocks(copy.baseVersion.blocks) : null;

  const all = [published, mine, oldBase].filter(Boolean) as TheoryBlocks[];
  const keys = Array.from(new Set(all.flatMap((b) => collectTheoryImageKeys(b))));
  const imageUrls = Object.fromEntries(
    await Promise.all(keys.map(async (k) => [k, await lessonFigureUrl(k)] as const)),
  );
  const sourceIds = Array.from(
    new Set([
      ...all.flatMap((b) => collectSourceIds(b)),
      ...(topic.publishedVersion ? collectSourceIds([], topic.publishedVersion.sourceRefs) : []),
    ]),
  );
  const questionIds = Array.from(new Set(all.flatMap((b) => quizRefIds(b))));
  const [sources, questions] = await Promise.all([
    sourceIds.length
      ? prisma.quizTheorySource.findMany({
          where: { id: { in: sourceIds } },
          select: { id: true, kind: true, title: true, ref: true, url: true, vigenteAl: true },
        })
      : Promise.resolve([]),
    questionIds.length
      ? prisma.quizQuestion.findMany({
          where: { id: { in: questionIds } },
          select: { id: true, questionText: true, correctAnswer: true },
        })
      : Promise.resolve([]),
  ]);

  const baseChanged = Boolean(copy && topic.publishedVersion && copy.baseVersionId !== topic.publishedVersion.id);
  return {
    topic: {
      id: topic.id,
      slug: topic.slug,
      title: topic.title,
      chapterNumber: topic.chapter.chapterNumber,
      chapterDescription: topic.chapter.description,
    },
    /** Versione base attuale (null se Reglo l'ha tolta). */
    original: published && topic.publishedVersion ? { versionId: topic.publishedVersion.id, blocks: published } : null,
    /** La copia dell'autoscuola, se c'è. */
    mine: mine && copy ? { baseVersionId: copy.baseVersionId, updatedAt: copy.updatedAt.toISOString(), blocks: mine } : null,
    baseChanged,
    baseChangedAt: baseChanged ? (topic.publishedVersion?.publishedAt?.toISOString() ?? null) : null,
    imageUrls,
    questions: Object.fromEntries(
      questions.map((q) => [q.id, { questionText: q.questionText, correctAnswer: q.correctAnswer }]),
    ) as Record<string, { questionText: string; correctAnswer: boolean }>,
    sources: sources.map((s) => ({
      id: s.id,
      title: s.title,
      ref: s.ref,
      url: s.url,
      vigenteAl: s.vigenteAl ? s.vigenteAl.toISOString().slice(0, 10) : null,
      notice: sourceNotice(s.kind),
    })),
  };
}

// ── Scritture ─────────────────────────────────────────────────────────────────

export const saveTheoryLessonSchema = z.object({
  topicId: z.string().uuid(),
  blocks: z.array(z.unknown()).max(60),
});

export async function saveTheoryLesson(
  companyId: string,
  userId: string,
  input: z.infer<typeof saveTheoryLessonSchema>,
) {
  const payload = saveTheoryLessonSchema.parse(input);
  const { topic, copy } = await loadTopicForCompany(companyId, payload.topicId);
  const parsed = theoryBlocksSchema.safeParse(cleanEditedBlocks(payload.blocks));
  if (!parsed.success) throw new Error("La lezione non è valida: controlla i testi.");

  // Le immagini e le fonti si possono togliere, non inventare: quelle ammesse
  // sono dell'originale attuale, della base della copia e della copia stessa.
  const allowed: TheoryBlocks = [
    ...(topic.publishedVersion ? (parseBlocks(topic.publishedVersion.blocks) ?? []) : []),
    ...(copy ? (parseBlocks(copy.baseVersion.blocks) ?? []) : []),
    ...(copy ? (parseBlocks(copy.blocks) ?? []) : []),
  ];
  assertSameAssets(parsed.data, allowed);

  if (copy) {
    await prisma.quizTheoryCompanyTopic.update({
      where: { id: copy.id },
      data: { blocks: parsed.data, updatedById: userId },
    });
  } else {
    if (!topic.publishedVersion) throw new Error(THEORY_LESSON_NOT_FOUND);
    await prisma.quizTheoryCompanyTopic.create({
      data: {
        companyId,
        topicId: topic.id,
        blocks: parsed.data,
        baseVersionId: topic.publishedVersion.id,
        updatedById: userId,
      },
    });
  }
  return { saved: true };
}

export const topicIdSchema = z.object({ topicId: z.string().uuid() });

/** «Ripristina originale» (e «Usa il nuovo originale»): la copia si cancella. */
export async function restoreTheoryLesson(companyId: string, input: z.infer<typeof topicIdSchema>) {
  const { topicId } = topicIdSchema.parse(input);
  const { topic } = await loadTopicForCompany(companyId, topicId);
  if (!topic.publishedVersion) {
    throw new Error("Reglo ha tolto l'originale di questo tema: la tua versione resta.");
  }
  await prisma.quizTheoryCompanyTopic.deleteMany({ where: { companyId, topicId } });
  return { restored: true };
}

/** «Tieni la mia»: la copia ora parte dall'originale nuovo, l'avviso sparisce. */
export async function keepTheoryLesson(companyId: string, input: z.infer<typeof topicIdSchema>) {
  const { topicId } = topicIdSchema.parse(input);
  const { topic, copy } = await loadTopicForCompany(companyId, topicId);
  if (!copy || !topic.publishedVersion) return { kept: false };
  await prisma.quizTheoryCompanyTopic.update({
    where: { id: copy.id },
    data: { baseVersionId: topic.publishedVersion.id },
  });
  return { kept: true };
}
