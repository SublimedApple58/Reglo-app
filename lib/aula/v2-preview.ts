import "server-only";

import { prisma } from "@/db/prisma";
import { requireUserAndCompany } from "@/lib/auth-guard";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import { blocksToSlides, sourceShortName } from "@/lib/aula/theory-slides";
import { sceneFor } from "@/lib/aula/scenes";
import type { SlideBlock } from "@/lib/aula/slides";
import { theoryChapter, theoryForAula } from "@/lib/autoscuole/quiz-theory-service";
import type { LiveSlide, SlideAssets } from "@/components/aula-v2/SlideView";

/**
 * REG-978 piano 006, fase 2 — dati veri per le anteprime di Aula v2
 * (solo lettura, nessuna scrittura). Da sostituire nelle fasi 3–5.
 */

export async function previewContext(locale = "it") {
  const { membership } = await requireUserAndCompany(locale);
  const company = await prisma.company.findUnique({
    where: { id: membership.companyId },
    select: { name: true },
  });
  return {
    companyId: membership.companyId,
    school: company?.name ?? "",
    actor: { companyId: membership.companyId, studentId: null },
  };
}

/** Una figura del quiz che ha la sua animazione diventa la slide animata. */
function toLive(blocks: SlideBlock[]): LiveSlide {
  const images = blocks.filter((b) => b.type === "image") as Extract<SlideBlock, { type: "image" }>[];
  const heading = blocks.find((b) => b.type === "heading") as Extract<SlideBlock, { type: "heading" }> | undefined;
  if (images.length === 1 && sceneFor(images[0].r2Key)) {
    return { kind: "scene", r2Key: images[0].r2Key, heading: heading?.text ?? "" };
  }
  return { kind: "blocks", blocks };
}

export type LivePresentation = {
  chapterNumber: number;
  chapterTitle: string;
  sections: Array<{ slug: string; title: string; start: number; slides: number }>;
  slides: LiveSlide[];
  assets: SlideAssets;
};

/** La presentazione generata dal vivo: argomento intero o un solo tema. */
export async function livePresentation(
  companyId: string,
  chapterNumber: number,
  topicSlug: string | null,
): Promise<LivePresentation> {
  const ch = await theoryChapter({ companyId, studentId: null }, chapterNumber);
  const wanted = topicSlug ? ch.topics.filter((t) => t.slug === topicSlug) : ch.topics;
  const theory = await theoryForAula(
    companyId,
    chapterNumber,
    wanted.map((t) => t.id),
  );
  const slugById = new Map(ch.topics.map((t) => [t.id, t.slug]));
  const names = new Map(theory.sources.map((src) => [src.id, sourceShortName(src.kind, src.title)]));
  const desc = theory.chapter.description;

  const slides: LiveSlide[] = [];
  const sections: LivePresentation["sections"] = [];
  const whole = !topicSlug;
  if (whole) {
    slides.push({
      kind: "cover",
      chapterNumber,
      title: desc,
      sub: theory.topics.length === 1 ? "1 tema" : `${theory.topics.length} temi`,
    });
    if (theory.intro) {
      for (const b of blocksToSlides(theory.intro, desc, names)) slides.push(toLive(b));
    }
  }
  theory.topics.forEach((t, i) => {
    const start = slides.length;
    slides.push({
      kind: "topicTitle",
      title: t.title,
      kicker: whole ? `Tema ${i + 1} di ${theory.topics.length}` : desc,
    });
    for (const b of blocksToSlides(t.blocks, t.title, names)) slides.push(toLive(b));
    slides.push({
      kind: "end",
      topicTitle: t.title,
      nextTitle: whole ? (theory.topics[i + 1]?.title ?? null) : null,
    });
    sections.push({ slug: slugById.get(t.id) ?? "", title: t.title, start, slides: slides.length - start });
  });

  const keys = new Set<string>();
  const qids = new Set<string>();
  for (const sl of slides) {
    if (sl.kind === "scene") keys.add(sl.r2Key);
    if (sl.kind !== "blocks") continue;
    for (const b of sl.blocks) {
      if (b.type === "image") keys.add(b.r2Key);
      if (b.type === "quizRef") qids.add(b.questionId);
    }
  }
  const images = Object.fromEntries(
    await Promise.all([...keys].map(async (k) => [k, await getSignedAssetUrl(k)] as const)),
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

  return { chapterNumber, chapterTitle: desc, sections, slides, assets: { images, questions } };
}

/** Domande vere con figura per le anteprime del quiz in classe. */
export async function sampleQuestions(chapterNumber: number, take = 10) {
  const chapter = await prisma.quizChapter.findUnique({ where: { chapterNumber }, select: { id: true } });
  if (!chapter) return [];
  const rows = await prisma.quizQuestion.findMany({
    where: { chapterId: chapter.id, retiredAt: null, imageKey: { not: null } },
    select: { id: true, questionText: true, imageKey: true, correctAnswer: true },
    orderBy: { id: "asc" },
    take,
  });
  return Promise.all(
    rows.map(async (q) => ({
      id: q.id,
      questionText: q.questionText,
      imageUrl: q.imageKey ? await getSignedAssetUrl(q.imageKey) : null,
      correctAnswer: q.correctAnswer,
    })),
  );
}
