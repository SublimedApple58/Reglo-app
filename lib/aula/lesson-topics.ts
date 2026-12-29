import "server-only";

import { prisma } from "@/db/prisma";
import { livePresentation } from "@/lib/aula/live-presentation";

/**
 * Lezioni v2 — gli argomenti (temi) trattati in una lezione, per «Lezione seguita» (M11-M, spec 009 §3.9) e la
 * scheda allievo. Si calcolano a «Termina» dalle slide presentate e dalle pagine dei temi aperte, e si salvano sul
 * blocco (`aulaTopics`): Redis dopo 2 h non c'è più.
 *
 * Ordine: dei capitoli e dei temi, prima quello con più slide (il tempo vero non si misura per tema), a parità il
 * primo visto. La regola dei nomi (più temi dello stesso capitolo → una riga col capitolo) la applica l'app.
 */

import type { CoveredChapter } from "@/lib/aula/lesson-covered";

export { parseCovered, type CoveredChapter, type CoveredTopic } from "@/lib/aula/lesson-covered";

type Seen = { path: string; slide: number; at: number };
type Section = { slug: string; title: string; start: number; slides: number };
type ChapterInfo = { id: string; number: number; title: string; topics: { slug: string; title: string }[] };

/** Puro: dalle slide viste ai capitoli coi temi. `sections[n]` = temi della presentazione completa del capitolo n. */
export function buildCovered(input: {
  seen: Seen[];
  chapters: Map<number, ChapterInfo>;
  sections: Map<number, Section[]>;
  chapterSecs: Record<string, number>;
  /** Capitoli dei quiz in lezione (id). */
  quizChapterIds: string[];
}): CoveredChapter[] {
  type Acc = { slides: number; first: number; topics: Map<string, { title: string; slides: number; first: number }> };
  const acc = new Map<number, Acc>();
  const get = (n: number) => {
    const cur = acc.get(n) ?? { slides: 0, first: Infinity, topics: new Map() };
    acc.set(n, cur);
    return cur;
  };
  const addTopic = (a: Acc, slug: string, title: string, at: number, slide: boolean) => {
    const t = a.topics.get(slug) ?? { title, slides: 0, first: Infinity };
    if (slide) t.slides += 1;
    t.first = Math.min(t.first, at);
    a.topics.set(slug, t);
  };

  for (const s of input.seen) {
    const [path, query] = s.path.split("?");
    let m = path.match(/^\/presenta\/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      const ch = input.chapters.get(n);
      if (!ch) continue;
      const a = get(n);
      a.slides += 1;
      a.first = Math.min(a.first, s.at);
      const tema = new URLSearchParams(query ?? "").get("tema");
      if (tema) {
        const title = ch.topics.find((t) => t.slug === tema)?.title;
        if (title) addTopic(a, tema, title, s.at, true);
        continue;
      }
      const sec = (input.sections.get(n) ?? []).find((x) => s.slide - 1 >= x.start && s.slide - 1 < x.start + x.slides);
      if (sec) addTopic(a, sec.slug, sec.title, s.at, true);
      continue;
    }
    m = path.match(/^\/argomenti\/(\d+)\/temi\/([^/]+)$/);
    if (m) {
      const n = Number(m[1]);
      const ch = input.chapters.get(n);
      const slug = decodeURIComponent(m[2]);
      const title = ch?.topics.find((t) => t.slug === slug)?.title;
      if (!ch || !title) continue;
      const a = get(n);
      a.first = Math.min(a.first, s.at);
      addTopic(a, slug, title, s.at, false);
    }
  }

  const byId = new Map([...input.chapters.values()].map((c) => [c.id, c]));
  for (const id of [...Object.keys(input.chapterSecs), ...input.quizChapterIds]) {
    const c = byId.get(id);
    if (c) get(c.number);
  }

  return [...acc.entries()]
    .map(([n, a]) => {
      const c = input.chapters.get(n)!;
      return {
        chapterId: c.id,
        number: n,
        title: c.title,
        secs: input.chapterSecs[c.id] ?? 0,
        slides: a.slides,
        first: a.first,
        topics: [...a.topics.entries()]
          .sort((x, y) => y[1].slides - x[1].slides || x[1].first - y[1].first)
          .map(([slug, t]) => ({ slug, title: t.title, slides: t.slides })),
      };
    })
    .sort((x, y) => y.secs - x.secs || y.slides - x.slides || x.first - y.first)
    .map(({ first: _f, ...c }) => c);
}

/** Lettura per la chiusura: capitoli e temi dal DB, sezioni dalla presentazione completa del capitolo. */
export async function loadCovered(input: {
  companyId: string;
  seen: Seen[];
  chapterSecs: Record<string, number>;
  quizChapterIds: string[];
}): Promise<CoveredChapter[]> {
  const numbers = new Set<number>();
  for (const s of input.seen) {
    const m = s.path.match(/^\/(?:presenta|argomenti)\/(\d+)/);
    if (m) numbers.add(Number(m[1]));
  }
  const ids = [...new Set([...Object.keys(input.chapterSecs), ...input.quizChapterIds])];
  const rows = await prisma.quizChapter.findMany({
    where: { OR: [{ chapterNumber: { in: [...numbers] } }, { id: { in: ids } }] },
    select: { id: true, chapterNumber: true, description: true },
  });
  if (!rows.length) return [];
  const topics = await prisma.quizTheoryTopic.findMany({
    where: { chapterId: { in: rows.map((r) => r.id) } },
    select: { chapterId: true, slug: true, title: true },
  });
  const chapters = new Map<number, ChapterInfo>(
    rows.map((r) => [
      r.chapterNumber,
      {
        id: r.id,
        number: r.chapterNumber,
        title: r.description.trim(),
        topics: topics.filter((t) => t.chapterId === r.id).map((t) => ({ slug: t.slug, title: t.title })),
      },
    ]),
  );
  // Solo per i capitoli presentati per intero serve sapere dove inizia ogni tema.
  const full = new Set<number>();
  for (const s of input.seen) {
    const m = s.path.match(/^\/presenta\/(\d+)$/);
    if (m) full.add(Number(m[1]));
  }
  const sections = new Map<number, Section[]>();
  await Promise.all(
    [...full].map(async (n) => {
      try {
        sections.set(n, (await livePresentation(input.companyId, n, null)).sections);
      } catch {
        /* senza sezioni il capitolo resta, coi temi aperti a parte */
      }
    }),
  );
  return buildCovered({ seen: input.seen, chapters, sections, chapterSecs: input.chapterSecs, quizChapterIds: input.quizChapterIds });
}
