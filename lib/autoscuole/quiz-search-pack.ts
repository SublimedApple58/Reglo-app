import "server-only";

import { createHash } from "node:crypto";
import { prisma } from "@/db/prisma";
import { argumentKey } from "@/lib/autoscuole/quiz-theory-resolve";
import { visibleTopicWhere } from "@/lib/autoscuole/quiz-theory-service";
import { figureTrim, isCompositeFigure, type FigureCrop } from "@/lib/quiz/figure-media";

/**
 * Piano mobile 027, fase 3 — il pacchetto della ricerca della teoria per l'app
 * (`GET /api/autoscuole/quiz/ricerca`). Uguale per tutti gli allievi di
 * un'autoscuola, nessun dato personale: l'app lo scarica una volta (ETag) e
 * cerca in locale fra domande e spiegazioni. Tuple al posto degli oggetti per
 * stare sotto i 400 KB compressi. Gli argomenti e i temi NON ci sono: l'app li
 * ha già da `/quiz/teoria`.
 */

export type QuizSearchQuestion = [
  id: number,
  text: string,
  answer: 0 | 1,
  chapter: number,
  topic: string | null,
  img: string | null,
  hint: number | null,
];

export type QuizSearchHint = [id: number, title: string, text: string];

export type QuizSearchPack = {
  version: string;
  mediaBase: string;
  figures: Record<string, { crop: FigureCrop | null; composite: boolean }>;
  questions: QuizSearchQuestion[];
  hints: QuizSearchHint[];
};

/** Caratteri Windows-1252 letti male nella banca del ministero (come la sala quiz). */
const CP1252: Record<string, string> = {
  "\u0085": "…",
  "\u0091": "‘",
  "\u0092": "’",
  "\u0093": "“",
  "\u0094": "”",
  "\u0095": "•",
  "\u0096": "–",
  "\u0097": "—",
};

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  agrave: "à",
  egrave: "è",
  eacute: "é",
  igrave: "ì",
  ograve: "ò",
  ugrave: "ù",
  Agrave: "À",
  Egrave: "È",
  Eacute: "É",
  laquo: "«",
  raquo: "»",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  deg: "°",
  euro: "€",
};

/**
 * `descriptionHtml` in testo semplice: <br>/<p> (e gli altri blocchi) → a capo,
 * tag tolti, entità decodificate, righe vuote multiple ridotte a una sola
 * («\n\n»), spazi in testa e in coda tolti.
 */
export function hintHtmlToText(html: string): string {
  return html
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|blockquote|tr|table)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : m;
      }
      return NAMED_ENTITIES[e] ?? m;
    })
    .replace(/[\u0085\u0091-\u0097]/g, (c) => CP1252[c] ?? "")
    .replace(/ /g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Origine pubblica delle figure (R2), con la barra finale: url = mediaBase + key. */
export function quizMediaBase(): string {
  const base = (process.env.R2_PUBLIC_BASE_URL ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}/` : "";
}

type SourceQuestion = {
  externalId: number;
  questionText: string;
  correctAnswer: boolean;
  chapterId: string;
  argumentId: string;
  imageKey: string | null;
  hintId: string | null;
};

export type SearchPackSource = {
  chapters: { id: string; chapterNumber: number }[];
  /** Domande NON ritirate. */
  questions: SourceQuestion[];
  hints: { id: string; externalId: number; title: string; descriptionHtml: string }[];
  /** (capitolo, codice) → tema. */
  arguments: { code: string; chapterId: string; topicId: string | null }[];
  /** Temi (kind TOPIC) visibili all'autoscuola, come nell'elenco di `/quiz/teoria`. */
  visibleTopics: { id: string; slug: string }[];
  mediaBase: string;
};

/** Il pacchetto dai dati grezzi: puro, testato. `version` = impronta del resto. */
export function buildQuizSearchPack(src: SearchPackSource): QuizSearchPack {
  const chapterNumber = new Map(src.chapters.map((c) => [c.id, c.chapterNumber]));
  const visibleSlug = new Map(src.visibleTopics.map((t) => [t.id, t.slug]));
  const topicByArgument = new Map<string, string>();
  for (const a of src.arguments) {
    const slug = a.topicId ? visibleSlug.get(a.topicId) : undefined;
    if (slug) topicByArgument.set(argumentKey(a.chapterId, a.code), slug);
  }
  const hintById = new Map(src.hints.map((h) => [h.id, h]));

  const rows = src.questions
    .filter((q) => chapterNumber.has(q.chapterId))
    .map((q) => ({ q, chapter: chapterNumber.get(q.chapterId)! }))
    .sort((a, b) => a.chapter - b.chapter || a.q.externalId - b.q.externalId);

  const figures: QuizSearchPack["figures"] = {};
  const usedHints = new Map<number, QuizSearchHint>();
  const questions: QuizSearchQuestion[] = rows.map(({ q, chapter }) => {
    const img = q.imageKey ? q.imageKey.replace(/^\/+/, "") : null;
    if (img && !figures[img]) figures[img] = { crop: figureTrim(img), composite: isCompositeFigure(img) };
    const hint = q.hintId ? hintById.get(q.hintId) : undefined;
    if (hint && !usedHints.has(hint.externalId)) {
      usedHints.set(hint.externalId, [hint.externalId, hint.title, hintHtmlToText(hint.descriptionHtml)]);
    }
    return [
      q.externalId,
      q.questionText,
      q.correctAnswer ? 1 : 0,
      chapter,
      topicByArgument.get(argumentKey(q.chapterId, q.argumentId)) ?? null,
      img,
      hint ? hint.externalId : null,
    ];
  });
  const hints = [...usedHints.values()].sort((a, b) => a[0] - b[0]);

  const content = { mediaBase: src.mediaBase, figures, questions, hints };
  const version = createHash("sha1").update(JSON.stringify(content)).digest("hex").slice(0, 16);
  return { version, ...content };
}

// ── Lettura dal DB ────────────────────────────────────────────────────────────

/**
 * La parte uguale per tutte le autoscuole (domande, spiegazioni, legami
 * argomento → tema) cambia solo quando si importa un listato: la si tiene in
 * memoria qualche minuto, così il 304 dell'app non rilegge 7.000 righe.
 */
const SHARED_TTL_MS = 5 * 60 * 1000;
let shared: { at: number; data: Promise<Omit<SearchPackSource, "visibleTopics" | "mediaBase">> } | null = null;

async function loadShared() {
  const [chapters, questions, hints, args] = await Promise.all([
    prisma.quizChapter.findMany({ select: { id: true, chapterNumber: true } }),
    prisma.quizQuestion.findMany({
      where: { retiredAt: null },
      select: {
        externalId: true,
        questionText: true,
        correctAnswer: true,
        chapterId: true,
        argumentId: true,
        imageKey: true,
        hintId: true,
      },
    }),
    prisma.quizHint.findMany({ select: { id: true, externalId: true, title: true, descriptionHtml: true } }),
    prisma.quizArgument.findMany({ select: { code: true, chapterId: true, topicId: true } }),
  ]);
  return { chapters, questions, hints, arguments: args };
}

function sharedSource() {
  const now = Date.now();
  if (!shared || now - shared.at > SHARED_TTL_MS) {
    const data = loadShared();
    shared = { at: now, data };
    data.catch(() => {
      if (shared?.data === data) shared = null;
    });
  }
  return shared.data;
}

/** Solo per i test. */
export function resetQuizSearchPackCache() {
  shared = null;
}

export async function quizSearchPack(companyId: string): Promise<QuizSearchPack> {
  const [base, visibleTopics] = await Promise.all([
    sharedSource(),
    // Stesso filtro dell'elenco di `/quiz/teoria` (`theoryOverview`).
    prisma.quizTheoryTopic.findMany({
      where: { kind: "TOPIC", ...visibleTopicWhere(companyId) },
      select: { id: true, slug: true },
    }),
  ]);
  return buildQuizSearchPack({ ...base, visibleTopics, mediaBase: quizMediaBase() });
}
