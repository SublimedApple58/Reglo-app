import "server-only";

import { prisma } from "@/db/prisma";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import { blocksToSlides, sourceShortName } from "@/lib/aula/theory-slides";
import { sceneFor, sceneKeysForText } from "@/lib/aula/scenes";
import type { SlideBlock } from "@/lib/aula/slides";
import { theoryChapter, theoryForAula } from "@/lib/autoscuole/quiz-theory-service";
import type { LiveSlide, SlideAssets } from "@/components/aula-v2/SlideView";

/**
 * REG-978 piano 006 — la presentazione generata dal vivo dalla lezione
 * (copia dell'autoscuola o originale di Reglo): niente slide salvate, quello
 * che si corregge si vede subito in classe. Le figure del quiz con una scena
 * (lib/aula/scenes.ts) diventano la slide animata.
 */

/**
 * Una figura del quiz che ha la sua animazione diventa la slide animata. In
 * una slide con più figure (segnali in fila) ogni figura animata prende la sua
 * slide, dopo quella con le altre figure.
 */
export function toLive(blocks: SlideBlock[], chapterNumber?: number): LiveSlide[] {
  const images = blocks.filter((b) => b.type === "image") as Extract<SlideBlock, { type: "image" }>[];
  const heading = blocks.find((b) => b.type === "heading") as Extract<SlideBlock, { type: "heading" }> | undefined;
  // Scene legate a un paragrafo (argomento 11): dopo la slide che contiene la frase.
  const texts = blocks.flatMap((b) => (b.type === "text" ? [b.text] : b.type === "bullets" ? b.items : []));
  const byText: LiveSlide[] =
    chapterNumber === undefined
      ? []
      : sceneKeysForText(chapterNumber, texts).map((r2Key) => ({ kind: "scene", r2Key, heading: heading?.text ?? "" }));
  const animated = images.filter((im) => sceneFor(im.r2Key));
  if (!animated.length) return [{ kind: "blocks", blocks }, ...byText];
  const scenes: LiveSlide[] = animated.map((im) => ({ kind: "scene", r2Key: im.r2Key, heading: heading?.text ?? "" }));
  const rest = blocks.filter((b) => !(b.type === "image" && sceneFor(b.r2Key)));
  const hasOther = rest.some((b) => b.type !== "heading");
  return [...(hasOther ? [{ kind: "blocks", blocks: rest } as LiveSlide] : []), ...scenes, ...byText];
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
      for (const b of blocksToSlides(theory.intro, desc, names)) slides.push(...toLive(b, chapterNumber));
    }
  }
  theory.topics.forEach((t, i) => {
    const start = slides.length;
    slides.push({
      kind: "topicTitle",
      title: t.title,
      kicker: whole ? `Tema ${i + 1} di ${theory.topics.length}` : desc,
    });
    for (const b of blocksToSlides(t.blocks, t.title, names)) slides.push(...toLive(b, chapterNumber));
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
    // Le scene legate a un paragrafo non hanno una figura da firmare.
    if (sl.kind === "scene" && sl.r2Key.startsWith("quiz/")) keys.add(sl.r2Key);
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
