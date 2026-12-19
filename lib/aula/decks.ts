import "server-only";

import { prisma } from "@/db/prisma";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import { lessonFigureUrl } from "@/lib/aula/lesson-figures";
import { loadPackage } from "@/lib/aula/package-store";
import { toLive, type LivePresentation } from "@/lib/aula/live-presentation";
import { sceneFor } from "@/lib/aula/scenes";
import type { Slide, SlideBlock } from "@/lib/aula/slides";
import type { AulaContext } from "@/lib/aula/catalog";
import type { SlideAssets } from "@/components/aula-v2/SlideView";

/**
 * REG-978 piano 006, fase 5 — «Le tue presentazioni»: le lezioni a slide
 * dell'autoscuola (`AulaLesson` non modello, pacchetto su R2). Letture per le
 * pagine; le scritture stanno in `lib/actions/aula-decks.actions.ts`.
 */

export type DeckChapter = { chapterNumber: number; description: string };

export async function listDecks(ctx: AulaContext) {
  const [rows, chapters] = await Promise.all([
    prisma.aulaLesson.findMany({
      where: { companyId: ctx.companyId, isTemplate: false },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, chapterId: true, updatedAt: true },
    }),
    prisma.quizChapter.findMany({ select: { id: true, description: true } }),
  ]);
  const name = new Map(chapters.map((c) => [c.id, c.description]));
  const fmt = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    chapter: r.chapterId ? (name.get(r.chapterId) ?? null) : null,
    updated: `modificata il ${fmt.format(r.updatedAt)}`,
  }));
}

/** Gli argomenti del quiz, per il foglio «Argomento». */
export function quizChapters(): Promise<DeckChapter[]> {
  return prisma.quizChapter.findMany({
    orderBy: { chapterNumber: "asc" },
    select: { chapterNumber: true, description: true },
  });
}

/** Firme delle foto e testi delle domande usate nelle slide. */
export async function deckAssets(slides: SlideBlock[][], extraKeys: string[] = []): Promise<SlideAssets> {
  const keys = new Set(extraKeys);
  const qids = new Set<string>();
  for (const sl of slides)
    for (const b of sl) {
      if (b.type === "image") keys.add(b.r2Key);
      if (b.type === "quizRef") qids.add(b.questionId);
    }
  const images = Object.fromEntries(
    await Promise.all([...keys].map(async (k) => [k, await lessonFigureUrl(k)] as const)),
  );
  const qs = qids.size
    ? await prisma.quizQuestion.findMany({
        where: { id: { in: [...qids] } },
        select: { id: true, questionText: true, imageKey: true, correctAnswer: true },
      })
    : [];
  const questions = Object.fromEntries(
    await Promise.all(
      qs.map(
        async (q) =>
          [
            q.id,
            {
              questionText: q.questionText,
              imageUrl: q.imageKey ? await getSignedAssetUrl(q.imageKey) : null,
              correctAnswer: q.correctAnswer,
            },
          ] as const,
      ),
    ),
  );
  return { images, questions };
}

async function ownDeck(ctx: AulaContext, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const lesson = await prisma.aulaLesson.findFirst({
    where: { id, companyId: ctx.companyId, isTemplate: false },
  });
  if (!lesson) return null;
  const [pkg, chapter] = await Promise.all([
    loadPackage(lesson.packageR2Key),
    lesson.chapterId
      ? prisma.quizChapter.findUnique({
          where: { id: lesson.chapterId },
          select: { chapterNumber: true, description: true },
        })
      : null,
  ]);
  return { lesson, slides: pkg.slides as Slide[], chapter };
}

/** Una presentazione da modificare; null se non è dell'autoscuola. */
export async function deckForEditor(ctx: AulaContext, id: string) {
  const deck = await ownDeck(ctx, id);
  if (!deck) return null;
  const [assets, chapters] = await Promise.all([deckAssets(deck.slides), quizChapters()]);
  return {
    id: deck.lesson.id,
    title: deck.lesson.title,
    chapter: deck.chapter,
    slides: deck.slides,
    assets,
    chapters,
  };
}

/** La presentazione tua a schermo intero: le figure del quiz con una scena si animano. */
export async function deckPresentation(ctx: AulaContext, id: string): Promise<LivePresentation | null> {
  const deck = await ownDeck(ctx, id);
  if (!deck) return null;
  const slides = deck.slides.filter((sl) => sl.length > 0).flatMap((sl) => toLive(sl));
  if (!slides.length) return null;
  const sceneKeys = slides.flatMap((sl) => (sl.kind === "scene" && sceneFor(sl.r2Key) && sl.r2Key.startsWith("quiz/") ? [sl.r2Key] : []));
  return {
    format: "testo",
    chapterNumber: deck.chapter?.chapterNumber ?? 0,
    chapterTitle: deck.lesson.title,
    sections: [],
    slides,
    assets: await deckAssets(deck.slides, sceneKeys),
  };
}
