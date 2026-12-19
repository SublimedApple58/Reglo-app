import "server-only";

import { prisma } from "@/db/prisma";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import { lessonFigureUrl } from "@/lib/aula/lesson-figures";
import { blocksToSlides, sourceShortName } from "@/lib/aula/theory-slides";
import { sceneFor, sceneKeysForText } from "@/lib/aula/scenes";
import type { SlideBlock } from "@/lib/aula/slides";
import { theoryChapter, theoryForAula } from "@/lib/autoscuole/quiz-theory-service";
import type { LessonSource, LiveSlide, SlideAssets } from "@/components/aula-v2/SlideView";
import { slidesForTopic, type AulaLesson } from "@/lib/aula/lesson-content";
import type { AulaPresentationFormat } from "@/lib/aula/lesson-chapters";
import { aulaLessonFor, sourceRefForSlug, topicCodes } from "@/lib/aula/lesson-registry";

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
  /** «lezione» = la lezione in aula (piano 008); «testo» = generata dal testo di studio. */
  format: AulaPresentationFormat;
  chapterNumber: number;
  chapterTitle: string;
  sections: Array<{ slug: string; title: string; start: number; slides: number }>;
  slides: LiveSlide[];
  assets: SlideAssets;
};

/**
 * La presentazione di un argomento o di un tema. Se l'argomento ha la sua
 * lezione in aula (piano 008) si proietta quella; `format: "testo"` riapre la
 * presentazione di prima, generata dal testo di studio.
 */
export async function livePresentation(
  companyId: string,
  chapterNumber: number,
  topicSlug: string | null,
  opts: { format?: AulaPresentationFormat } = {},
): Promise<LivePresentation> {
  const lesson = opts.format === "testo" ? null : aulaLessonFor(chapterNumber);
  if (lesson) return lessonPresentation(companyId, lesson, topicSlug);
  return textPresentation(companyId, chapterNumber, topicSlug);
}

async function lessonPresentation(
  companyId: string,
  lesson: AulaLesson,
  topicSlug: string | null,
): Promise<LivePresentation> {
  const chapterNumber = lesson.chapterNumber;
  const ch = await theoryChapter({ companyId, studentId: null }, chapterNumber);
  const desc = ch.chapter.description;
  const topic = topicSlug ? ch.topics.find((t) => t.slug === topicSlug) ?? null : null;
  const picked = topic ? slidesForTopic(lesson, topicCodes(chapterNumber, topic.slug)) : [];
  const quiz = lesson.slides.find((sl) => sl.kind === "quiz");
  const chosen = topic && picked.length ? [...picked, ...(quiz ? [quiz] : [])] : lesson.slides;

  // Fonti della slide: le affermazioni che la sostengono, con la frase della legge.
  const claims = new Map(lesson.claims.map((c) => [c.id, c]));
  const refs = new Set<string>();
  for (const c of lesson.claims) {
    const r = sourceRefForSlug(c.source);
    if (r) refs.add(r);
  }
  const rows = refs.size
    ? await prisma.quizTheorySource.findMany({ where: { ref: { in: [...refs] } }, select: { ref: true, title: true } })
    : [];
  const titleByRef = new Map(rows.map((r) => [r.ref, r.title]));
  const sourcesOf = (ids: string[] | undefined): LessonSource[] => {
    const out: LessonSource[] = [];
    for (const id of ids ?? []) {
      const c = claims.get(id);
      if (!c) continue;
      const ref = sourceRefForSlug(c.source);
      const title = (ref && titleByRef.get(ref)) ?? ref ?? c.source;
      if (!out.some((x) => x.title === title && x.quote === c.quote)) out.push({ title, ref: c.ref, quote: c.quote });
    }
    return out;
  };

  const slides: LiveSlide[] = [];
  if (topic && picked.length) slides.push({ kind: "topicTitle", title: topic.title, kicker: desc });
  for (const sl of chosen) {
    slides.push({
      kind: "lesson",
      role: sl.kind,
      title: sl.title,
      text: sl.text,
      points: sl.points,
      figures: sl.figures ?? [],
      scene: sl.scene && sceneFor(sl.scene) ? sl.scene : undefined,
      aside: sl.aside && sceneFor(sl.aside) ? sl.aside : undefined,
      asideStep: sl.asideStep,
      sources: sourcesOf(sl.claims),
    });
  }

  const keys = new Set<string>();
  for (const sl of slides) {
    if (sl.kind !== "lesson") continue;
    for (const f of sl.figures) keys.add(f.r2Key);
    if (sl.scene?.startsWith("quiz/")) keys.add(sl.scene);
  }
  const images = Object.fromEntries(
    await Promise.all([...keys].map(async (k) => [k, await lessonFigureUrl(k)] as const)),
  );
  return {
    format: "lezione",
    chapterNumber,
    chapterTitle: desc,
    sections: topic && picked.length ? [{ slug: topic.slug, title: topic.title, start: 0, slides: slides.length }] : [],
    slides,
    assets: { images, questions: {} },
  };
}

/** La presentazione di prima: generata dal vivo dal testo di studio. */
async function textPresentation(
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

  return { format: "testo", chapterNumber, chapterTitle: desc, sections, slides, assets: { images, questions } };
}
