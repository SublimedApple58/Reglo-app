import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import type { TheoryBlock } from "@/lib/autoscuole/quiz-theory-blocks";
import {
  argumentKey,
  countTopicQuestions,
  resolveTopicContent,
  sourceNotice,
  topicNeighbors,
  topicQuestionWhere,
  type ArgumentPair,
} from "@/lib/autoscuole/quiz-theory-resolve";
import type { QuizActor } from "@/lib/autoscuole/quiz-service";

/**
 * REG-978 fase 7 — lezioni di teoria, UN servizio per sala quiz, app e Aula
 * (come `quiz-service.ts` per i quiz). Riceve l'attore già verificato.
 *
 * Ogni autoscuola vede, tema per tema, la SUA copia se l'ha personalizzata,
 * altrimenti la versione base pubblicata da Reglo (`resolveTopicContent`).
 * Niente cache: poche righe per richiesta, e le versioni base le pubblica lo
 * script del gate, che non saprebbe quale cache svuotare.
 */

export const THEORY_TOPIC_NOT_FOUND = "Questa lezione non c'è.";

/** Un tema si vede se Reglo l'ha pubblicato o se l'autoscuola ne ha una copia. */
function visibleTopicWhere(companyId: string): Prisma.QuizTheoryTopicWhereInput {
  return {
    OR: [{ publishedVersionId: { not: null } }, { companyCopies: { some: { companyId } } }],
  };
}

const TOPIC_LIST_SELECT = (companyId: string) =>
  ({
    id: true,
    kind: true,
    slug: true,
    title: true,
    order: true,
    chapterId: true,
    arguments: { select: { code: true, chapterId: true } },
    companyCopies: { where: { companyId }, select: { id: true } },
  }) satisfies Prisma.QuizTheoryTopicSelect;

/** Prima immagine (segnale o figura) del contenuto che l'autoscuola vede: la miniatura del tema. */
async function topicCovers(companyId: string, topicIds: string[]) {
  if (topicIds.length === 0) return new Map<string, string | null>();
  const rows = await prisma.quizTheoryTopic.findMany({
    where: { id: { in: topicIds } },
    select: {
      id: true,
      publishedVersion: { select: { id: true, blocks: true, sourceRefs: true, publishedAt: true } },
      companyCopies: {
        where: { companyId },
        select: { blocks: true, baseVersionId: true, updatedAt: true },
      },
    },
  });
  const entries = await Promise.all(
    rows.map(async (r) => {
      const resolved = resolveTopicContent(r.publishedVersion, r.companyCopies[0] ?? null);
      const first = resolved?.blocks.find((b) => b.type === "sign" || b.type === "image");
      const key = first && (first.type === "sign" || first.type === "image") ? first.r2Key : null;
      return [r.id, key ? await getSignedAssetUrl(key) : null] as const;
    }),
  );
  return new Map(entries);
}

/** Domande non ritirate per (capitolo, codice). */
async function questionCountsByArgument(chapterIds?: string[]) {
  const rows = await prisma.quizQuestion.groupBy({
    by: ["chapterId", "argumentId"],
    where: { retiredAt: null, ...(chapterIds ? { chapterId: { in: chapterIds } } : {}) },
    _count: { _all: true },
  });
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (r.argumentId) counts.set(argumentKey(r.chapterId, r.argumentId), r._count._all);
  }
  return counts;
}

/**
 * Per l'allievo: per ogni (capitolo, codice) quante domande ha già fatto e a
 * quante ha risposto giusto almeno una volta. Anonimo: niente.
 */
async function studentProgressByArgument(actor: QuizActor, chapterIds: string[]) {
  if (!actor.studentId) return null;
  const stats = await prisma.quizStudentQuestionStat.findMany({
    where: {
      companyId: actor.companyId,
      studentId: actor.studentId,
      question: { retiredAt: null, chapterId: { in: chapterIds } },
    },
    select: {
      timesCorrect: true,
      question: { select: { chapterId: true, argumentId: true } },
    },
  });
  const map = new Map<string, { attempted: number; correct: number }>();
  for (const s of stats) {
    if (!s.question.argumentId) continue;
    const key = argumentKey(s.question.chapterId, s.question.argumentId);
    const e = map.get(key) ?? { attempted: 0, correct: 0 };
    e.attempted += 1;
    if (s.timesCorrect > 0) e.correct += 1;
    map.set(key, e);
  }
  return map;
}

function topicProgress(
  args: ArgumentPair[],
  progress: Map<string, { attempted: number; correct: number }> | null,
) {
  if (!progress) return null;
  const seen = new Set<string>();
  let attempted = 0;
  let correct = 0;
  for (const a of args) {
    const key = argumentKey(a.chapterId, a.code);
    if (seen.has(key)) continue;
    seen.add(key);
    attempted += progress.get(key)?.attempted ?? 0;
    correct += progress.get(key)?.correct ?? 0;
  }
  return { attemptedCount: attempted, correctCount: correct };
}

// ── Elenco: argomenti con i loro temi ─────────────────────────────────────────

export async function theoryOverview(actor: QuizActor) {
  const [chapters, topics, counts] = await Promise.all([
    prisma.quizChapter.findMany({
      orderBy: { chapterNumber: "asc" },
      select: { id: true, chapterNumber: true, description: true },
    }),
    prisma.quizTheoryTopic.findMany({
      where: { kind: "TOPIC", ...visibleTopicWhere(actor.companyId) },
      orderBy: { order: "asc" },
      select: TOPIC_LIST_SELECT(actor.companyId),
    }),
    questionCountsByArgument(),
  ]);
  return chapters.map((ch) => {
    const own = topics.filter((t) => t.chapterId === ch.id);
    return {
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      description: ch.description,
      topics: own.map((t) => ({
        id: t.id,
        slug: t.slug,
        title: t.title,
        order: t.order,
        questionCount: countTopicQuestions(t.arguments, counts),
        customized: t.companyCopies.length > 0,
      })),
    };
  });
}

// ── Lezione di un argomento ───────────────────────────────────────────────────

async function chapterByNumber(chapterNumber: number) {
  const chapter = await prisma.quizChapter.findUnique({
    where: { chapterNumber },
    select: { id: true, chapterNumber: true, description: true },
  });
  if (!chapter) throw new Error(THEORY_TOPIC_NOT_FOUND);
  return chapter;
}

export async function theoryChapter(actor: QuizActor, chapterNumber: number) {
  const chapter = await chapterByNumber(chapterNumber);
  const [topics, counts, progress, chapterQuestions] = await Promise.all([
    prisma.quizTheoryTopic.findMany({
      where: { chapterId: chapter.id, ...visibleTopicWhere(actor.companyId) },
      orderBy: { order: "asc" },
      select: TOPIC_LIST_SELECT(actor.companyId),
    }),
    questionCountsByArgument([chapter.id]),
    studentProgressByArgument(actor, [chapter.id]),
    prisma.quizQuestion.count({ where: { chapterId: chapter.id, retiredAt: null } }),
  ]);

  const intro = topics.find((t) => t.kind === "INTRO") ?? null;
  const list = topics.filter((t) => t.kind === "TOPIC");
  const covers = await topicCovers(
    actor.companyId,
    list.map((t) => t.id),
  );

  return {
    chapter: { ...chapter, totalQuestions: chapterQuestions },
    intro: intro ? await renderTopic(actor, intro.id) : null,
    topics: list.map((t) => ({
      id: t.id,
      slug: t.slug,
      title: t.title,
      order: t.order,
      questionCount: countTopicQuestions(t.arguments, counts),
      customized: t.companyCopies.length > 0,
      progress: topicProgress(t.arguments, progress),
      coverUrl: covers.get(t.id) ?? null,
    })),
  };
}

// ── Un tema ───────────────────────────────────────────────────────────────────

/** Blocco pronto per la pagina: immagini firmate, domande dei quizRef caricate. */
export type TheoryBlockView =
  | Exclude<TheoryBlock, { type: "image" } | { type: "sign" } | { type: "quizRef" }>
  | (Extract<TheoryBlock, { type: "image" }> & { imageUrl: string | null })
  | (Extract<TheoryBlock, { type: "sign" }> & { imageUrl: string | null })
  | {
      type: "quizRef";
      questionId: string;
      question: {
        id: string;
        questionText: string;
        imageUrl: string | null;
        correctAnswer: boolean;
      } | null;
    };

async function renderTopic(actor: QuizActor, topicId: string) {
  const topic = await prisma.quizTheoryTopic.findUnique({
    where: { id: topicId },
    select: {
      id: true,
      slug: true,
      title: true,
      kind: true,
      publishedVersion: {
        select: { id: true, blocks: true, sourceRefs: true, publishedAt: true },
      },
      companyCopies: {
        where: { companyId: actor.companyId },
        select: { blocks: true, baseVersionId: true, updatedAt: true },
      },
    },
  });
  if (!topic) return null;
  const resolved = resolveTopicContent(topic.publishedVersion, topic.companyCopies[0] ?? null);
  if (!resolved) return null;

  const quizRefIds = resolved.blocks.flatMap((b) => (b.type === "quizRef" ? [b.questionId] : []));
  const [sources, refQuestions] = await Promise.all([
    resolved.sourceIds.length
      ? prisma.quizTheorySource.findMany({
          where: { id: { in: resolved.sourceIds } },
          select: { id: true, kind: true, title: true, ref: true, url: true, vigenteAl: true },
        })
      : Promise.resolve([]),
    quizRefIds.length
      ? prisma.quizQuestion.findMany({
          where: { id: { in: quizRefIds }, retiredAt: null },
          select: { id: true, questionText: true, imageKey: true, correctAnswer: true },
        })
      : Promise.resolve([]),
  ]);
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  const questionById = new Map(refQuestions.map((q) => [q.id, q]));

  const blocks: TheoryBlockView[] = await Promise.all(
    resolved.blocks.map(async (b): Promise<TheoryBlockView> => {
      if (b.type === "image" || b.type === "sign") {
        return { ...b, imageUrl: await getSignedAssetUrl(b.r2Key) };
      }
      if (b.type === "quizRef") {
        const q = questionById.get(b.questionId);
        return {
          type: "quizRef",
          questionId: b.questionId,
          question: q
            ? {
                id: q.id,
                questionText: q.questionText,
                imageUrl: q.imageKey ? await getSignedAssetUrl(q.imageKey) : null,
                correctAnswer: q.correctAnswer,
              }
            : null,
        };
      }
      return b;
    }),
  );

  return {
    id: topic.id,
    slug: topic.slug,
    title: topic.title,
    variant: resolved.variant,
    baseChanged: resolved.baseChanged,
    updatedAt: resolved.updatedAt?.toISOString() ?? null,
    blocks,
    sources: resolved.sourceIds.flatMap((id) => {
      const s = sourceById.get(id);
      return s
        ? [
            {
              id: s.id,
              title: s.title,
              ref: s.ref,
              url: s.url,
              vigenteAl: s.vigenteAl ? s.vigenteAl.toISOString().slice(0, 10) : null,
              notice: sourceNotice(s.kind),
            },
          ]
        : [];
    }),
  };
}

export async function theoryTopic(actor: QuizActor, chapterNumber: number, slug: string) {
  const chapter = await chapterByNumber(chapterNumber);
  const list = await prisma.quizTheoryTopic.findMany({
    where: { chapterId: chapter.id, kind: "TOPIC", ...visibleTopicWhere(actor.companyId) },
    orderBy: { order: "asc" },
    select: TOPIC_LIST_SELECT(actor.companyId),
  });
  const current = list.find((t) => t.slug === slug);
  if (!current) throw new Error(THEORY_TOPIC_NOT_FOUND);

  const [page, counts, progress] = await Promise.all([
    renderTopic(actor, current.id),
    questionCountsByArgument(Array.from(new Set(current.arguments.map((a) => a.chapterId)))),
    studentProgressByArgument(
      actor,
      Array.from(new Set(current.arguments.map((a) => a.chapterId))),
    ),
  ]);
  if (!page) throw new Error(THEORY_TOPIC_NOT_FOUND);

  const { prev, next } = topicNeighbors(list, slug);
  const link = (t: (typeof list)[number] | null) => (t ? { slug: t.slug, title: t.title } : null);

  return {
    chapter,
    topic: {
      ...page,
      order: current.order,
      position: list.indexOf(current) + 1,
      topicCount: list.length,
      questionCount: countTopicQuestions(current.arguments, counts),
      progress: topicProgress(current.arguments, progress),
    },
    prev: link(prev),
    next: link(next),
  };
}

// ── Quiz del tema ─────────────────────────────────────────────────────────────

/**
 * Domande di un tema visibile all'autoscuola (per la modalità TOPIC).
 * Errore se il tema non si vede o non ha domande.
 */
export async function topicQuizPool(actor: QuizActor, topicId: string) {
  const topic = await prisma.quizTheoryTopic.findFirst({
    where: { id: topicId, kind: "TOPIC", ...visibleTopicWhere(actor.companyId) },
    select: { id: true, chapterId: true, arguments: { select: { code: true, chapterId: true } } },
  });
  if (!topic) throw new Error(THEORY_TOPIC_NOT_FOUND);
  const where = topicQuestionWhere(topic.arguments);
  if (!where) throw new Error("Questo tema non ha ancora quiz.");
  return { topicId: topic.id, chapterId: topic.chapterId, where };
}

/**
 * REG-978, quiz in classe di Aula: le domande di un tema (per slug) o di tutto
 * l'argomento, solo fra quelle visibili all'autoscuola.
 */
export async function theoryClassQuizPool(
  actor: QuizActor,
  chapterNumber: number,
  slug: string | null,
): Promise<{ title: string; where: Prisma.QuizQuestionWhereInput }> {
  const chapter = await chapterByNumber(chapterNumber);
  if (!slug) {
    return { title: chapter.description, where: { chapterId: chapter.id, retiredAt: null } };
  }
  const topic = await prisma.quizTheoryTopic.findFirst({
    where: { chapterId: chapter.id, slug, kind: "TOPIC", ...visibleTopicWhere(actor.companyId) },
    select: { id: true, title: true },
  });
  if (!topic) throw new Error(THEORY_TOPIC_NOT_FOUND);
  const pool = await topicQuizPool(actor, topic.id);
  return { title: topic.title, where: pool.where };
}

export type TheoryTopicLink = { chapterNumber: number; slug: string; title: string };

/**
 * Per «Ripassa il tema» dalla correzione: il tema (visibile all'autoscuola)
 * di ogni domanda, dal suo codice ministeriale nel suo capitolo.
 */
export async function theoryTopicsForQuestions(
  companyId: string,
  questions: Array<{ id: string; argumentId: string | null; chapterId: string }>,
): Promise<Map<string, TheoryTopicLink>> {
  const result = new Map<string, TheoryTopicLink>();
  const withCode = questions.filter((q) => q.argumentId);
  if (withCode.length === 0) return result;
  const args = await prisma.quizArgument.findMany({
    where: {
      code: { in: Array.from(new Set(withCode.map((q) => q.argumentId!))) },
      chapterId: { in: Array.from(new Set(withCode.map((q) => q.chapterId))) },
      topic: { is: { kind: "TOPIC", ...visibleTopicWhere(companyId) } },
    },
    select: {
      code: true,
      chapterId: true,
      topic: { select: { slug: true, title: true, chapter: { select: { chapterNumber: true } } } },
    },
  });
  const byKey = new Map(args.map((a) => [argumentKey(a.chapterId, a.code), a.topic]));
  for (const q of withCode) {
    const t = byKey.get(argumentKey(q.chapterId, q.argumentId!));
    if (t) result.set(q.id, { chapterNumber: t.chapter.chapterNumber, slug: t.slug, title: t.title });
  }
  return result;
}

// ── Aula: «Crea presentazione da questo argomento» (fase 10) ──────────────────

const RESOLVE_SELECT = (companyId: string) =>
  ({
    publishedVersion: { select: { id: true, blocks: true, sourceRefs: true, publishedAt: true } },
    companyCopies: {
      where: { companyId },
      select: { blocks: true, baseVersionId: true, updatedAt: true },
    },
  }) satisfies Prisma.QuizTheoryTopicSelect;

/** Argomenti con lezioni che l'autoscuola vede, con i loro temi (per il dialog di Aula). */
export async function theoryChaptersForAula(companyId: string) {
  const topics = await prisma.quizTheoryTopic.findMany({
    where: { kind: "TOPIC", ...visibleTopicWhere(companyId) },
    orderBy: [{ chapter: { chapterNumber: "asc" } }, { order: "asc" }],
    select: {
      id: true,
      title: true,
      chapter: { select: { id: true, chapterNumber: true, description: true } },
      companyCopies: { where: { companyId }, select: { id: true } },
    },
  });
  const chapters = new Map<
    number,
    {
      chapterId: string;
      chapterNumber: number;
      description: string;
      topics: Array<{ id: string; title: string; customized: boolean }>;
    }
  >();
  for (const t of topics) {
    const entry = chapters.get(t.chapter.chapterNumber) ?? {
      chapterId: t.chapter.id,
      chapterNumber: t.chapter.chapterNumber,
      description: t.chapter.description,
      topics: [],
    };
    entry.topics.push({ id: t.id, title: t.title, customized: t.companyCopies.length > 0 });
    chapters.set(t.chapter.chapterNumber, entry);
  }
  return Array.from(chapters.values());
}

/**
 * Contenuto per la presentazione: i temi scelti (nell'ordine di studio) nella
 * versione che l'autoscuola vede, l'introduzione dell'argomento se c'è e i
 * nomi delle fonti citate. Temi non visibili o di un altro argomento: ignorati.
 */
export async function theoryForAula(companyId: string, chapterNumber: number, topicIds: string[]) {
  const chapter = await chapterByNumber(chapterNumber);
  const wanted = new Set(topicIds);
  const rows = await prisma.quizTheoryTopic.findMany({
    where: { chapterId: chapter.id, ...visibleTopicWhere(companyId) },
    orderBy: { order: "asc" },
    select: { id: true, kind: true, title: true, ...RESOLVE_SELECT(companyId) },
  });
  const resolved = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    content: resolveTopicContent(r.publishedVersion, r.companyCopies[0] ?? null),
  }));
  const intro = resolved.find((r) => r.kind === "INTRO" && r.content)?.content ?? null;
  const topics = resolved.filter((r) => r.kind === "TOPIC" && r.content && wanted.has(r.id));

  const sourceIds = Array.from(
    new Set([intro, ...topics.map((t) => t.content)].flatMap((c) => c?.sourceIds ?? [])),
  );
  const sources = sourceIds.length
    ? await prisma.quizTheorySource.findMany({
        where: { id: { in: sourceIds } },
        select: { id: true, kind: true, title: true },
      })
    : [];

  return {
    chapter: { id: chapter.id, chapterNumber: chapter.chapterNumber, description: chapter.description },
    intro: intro?.blocks ?? null,
    topics: topics.map((t) => ({ id: t.id, title: t.title, blocks: t.content!.blocks })),
    sources,
  };
}
