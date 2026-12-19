import "server-only";

import ch01 from "@/content/aula-lezioni/ch01.json";
import ch03 from "@/content/aula-lezioni/ch03.json";
import ch04 from "@/content/aula-lezioni/ch04.json";
import ch05 from "@/content/aula-lezioni/ch05.json";
import ch06 from "@/content/aula-lezioni/ch06.json";
import ch07 from "@/content/aula-lezioni/ch07.json";
import ch08 from "@/content/aula-lezioni/ch08.json";
import ch09 from "@/content/aula-lezioni/ch09.json";
import ch10 from "@/content/aula-lezioni/ch10.json";
import ch02 from "@/content/aula-lezioni/ch02.json";
import ch11 from "@/content/aula-lezioni/ch11.json";
import ch12 from "@/content/aula-lezioni/ch12.json";
import ch13 from "@/content/aula-lezioni/ch13.json";
import ch14 from "@/content/aula-lezioni/ch14.json";
import ch15 from "@/content/aula-lezioni/ch15.json";
import ch16 from "@/content/aula-lezioni/ch16.json";
import ch17 from "@/content/aula-lezioni/ch17.json";
import ch18 from "@/content/aula-lezioni/ch18.json";
import ch19 from "@/content/aula-lezioni/ch19.json";
import ch20 from "@/content/aula-lezioni/ch20.json";
import ch21 from "@/content/aula-lezioni/ch21.json";
import ch22 from "@/content/aula-lezioni/ch22.json";
import ch23 from "@/content/aula-lezioni/ch23.json";
import ch24 from "@/content/aula-lezioni/ch24.json";
import ch25 from "@/content/aula-lezioni/ch25.json";
import catalog from "@/content/quiz-theory/sources.catalog.json";
import topics01 from "@/content/quiz-theory/topics/ch01.json";
import topics03 from "@/content/quiz-theory/topics/ch03.json";
import topics04 from "@/content/quiz-theory/topics/ch04.json";
import topics05 from "@/content/quiz-theory/topics/ch05.json";
import topics06 from "@/content/quiz-theory/topics/ch06.json";
import topics07 from "@/content/quiz-theory/topics/ch07.json";
import topics08 from "@/content/quiz-theory/topics/ch08.json";
import topics09 from "@/content/quiz-theory/topics/ch09.json";
import topics10 from "@/content/quiz-theory/topics/ch10.json";
import topics02 from "@/content/quiz-theory/topics/ch02.json";
import topics11 from "@/content/quiz-theory/topics/ch11.json";
import topics12 from "@/content/quiz-theory/topics/ch12.json";
import topics13 from "@/content/quiz-theory/topics/ch13.json";
import topics14 from "@/content/quiz-theory/topics/ch14.json";
import topics15 from "@/content/quiz-theory/topics/ch15.json";
import topics16 from "@/content/quiz-theory/topics/ch16.json";
import topics17 from "@/content/quiz-theory/topics/ch17.json";
import topics18 from "@/content/quiz-theory/topics/ch18.json";
import topics19 from "@/content/quiz-theory/topics/ch19.json";
import topics20 from "@/content/quiz-theory/topics/ch20.json";
import topics21 from "@/content/quiz-theory/topics/ch21.json";
import topics22 from "@/content/quiz-theory/topics/ch22.json";
import topics23 from "@/content/quiz-theory/topics/ch23.json";
import topics24 from "@/content/quiz-theory/topics/ch24.json";
import topics25 from "@/content/quiz-theory/topics/ch25.json";
import { aulaLessonSchema, type AulaLesson } from "@/lib/aula/lesson-content";
import { hasAulaLesson } from "@/lib/aula/lesson-chapters";

/**
 * Piano 008, fase 4 — le lezioni in aula versionate nel repo, validate allo
 * stesso modo del gate. Si importano (non si leggono da disco): arrivano nel
 * bundle del server con il codice, uguali su dev, staging e prod.
 * Un argomento nuovo = il suo file qui sotto + il numero in AULA_LESSON_CHAPTERS.
 */
const FILES: Record<number, { lesson: unknown; topics: { topics: Array<{ slug: string; codes: string[] }> } }> = {
  1: { lesson: ch01, topics: topics01 },
  3: { lesson: ch03, topics: topics03 },
  4: { lesson: ch04, topics: topics04 },
  5: { lesson: ch05, topics: topics05 },
  6: { lesson: ch06, topics: topics06 },
  7: { lesson: ch07, topics: topics07 },
  8: { lesson: ch08, topics: topics08 },
  9: { lesson: ch09, topics: topics09 },
  10: { lesson: ch10, topics: topics10 },
  2: { lesson: ch02, topics: topics02 },
  11: { lesson: ch11, topics: topics11 },
  12: { lesson: ch12, topics: topics12 },
  13: { lesson: ch13, topics: topics13 },
  14: { lesson: ch14, topics: topics14 },
  15: { lesson: ch15, topics: topics15 },
  16: { lesson: ch16, topics: topics16 },
  17: { lesson: ch17, topics: topics17 },
  18: { lesson: ch18, topics: topics18 },
  19: { lesson: ch19, topics: topics19 },
  20: { lesson: ch20, topics: topics20 },
  21: { lesson: ch21, topics: topics21 },
  22: { lesson: ch22, topics: topics22 },
  23: { lesson: ch23, topics: topics23 },
  24: { lesson: ch24, topics: topics24 },
  25: { lesson: ch25, topics: topics25 },
};

const parsed = new Map<number, AulaLesson>();

/** La lezione in aula dell'argomento, se c'è ed è accesa. Un file non valido non fa mai cadere Aula: si torna al builder di prima. */
export function aulaLessonFor(chapterNumber: number): AulaLesson | null {
  if (!hasAulaLesson(chapterNumber)) return null;
  const hit = parsed.get(chapterNumber);
  if (hit) return hit;
  const file = FILES[chapterNumber];
  if (!file) return null;
  const r = aulaLessonSchema.safeParse(file.lesson);
  if (!r.success) {
    console.error(`[aula] lezione in aula ch${chapterNumber} non valida`, r.error.issues[0]);
    return null;
  }
  parsed.set(chapterNumber, r.data);
  return r.data;
}

/** Codici ministeriali di un tema (dai file dei temi). */
export function topicCodes(chapterNumber: number, slug: string): string[] {
  return FILES[chapterNumber]?.topics.topics.find((t) => t.slug === slug)?.codes ?? [];
}

/** Riferimento della fonte («D.Lgs. 285/1992 art. 141») dallo slug usato nei file. */
const REF_BY_SLUG = new Map((catalog as Array<{ slug: string; ref: string }>).map((c) => [c.slug, c.ref]));
export const sourceRefForSlug = (slug: string) => REF_BY_SLUG.get(slug) ?? null;

/** Per i test: argomenti che hanno il file. */
export const aulaLessonFileChapters = () => Object.keys(FILES).map(Number);
