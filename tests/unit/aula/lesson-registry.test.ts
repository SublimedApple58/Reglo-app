jest.mock("server-only", () => ({}));

import { aulaLessonFor, aulaLessonFileChapters, sourceRefForSlug, topicCodes } from "@/lib/aula/lesson-registry";
import { AULA_LESSON_CHAPTERS } from "@/lib/aula/lesson-chapters";
import { slidesForTopic } from "@/lib/aula/lesson-content";
import { sceneFor } from "@/lib/aula/scenes";
import t01 from "@/content/quiz-theory/topics/ch01.json";
import t03 from "@/content/quiz-theory/topics/ch03.json";
import t04 from "@/content/quiz-theory/topics/ch04.json";
import t05 from "@/content/quiz-theory/topics/ch05.json";
import t06 from "@/content/quiz-theory/topics/ch06.json";
import t07 from "@/content/quiz-theory/topics/ch07.json";
import t08 from "@/content/quiz-theory/topics/ch08.json";
import t09 from "@/content/quiz-theory/topics/ch09.json";
import t10 from "@/content/quiz-theory/topics/ch10.json";
import t02 from "@/content/quiz-theory/topics/ch02.json";
import t11 from "@/content/quiz-theory/topics/ch11.json";
import t12 from "@/content/quiz-theory/topics/ch12.json";
import t13 from "@/content/quiz-theory/topics/ch13.json";
import t14 from "@/content/quiz-theory/topics/ch14.json";
import t15 from "@/content/quiz-theory/topics/ch15.json";
import t16 from "@/content/quiz-theory/topics/ch16.json";
import t17 from "@/content/quiz-theory/topics/ch17.json";
import t18 from "@/content/quiz-theory/topics/ch18.json";
import t19 from "@/content/quiz-theory/topics/ch19.json";
import t20 from "@/content/quiz-theory/topics/ch20.json";
import t21 from "@/content/quiz-theory/topics/ch21.json";
import t22 from "@/content/quiz-theory/topics/ch22.json";
import t23 from "@/content/quiz-theory/topics/ch23.json";
import t24 from "@/content/quiz-theory/topics/ch24.json";
import t25 from "@/content/quiz-theory/topics/ch25.json";

const TOPICS: Record<number, { topics: { slug: string }[] }> = { 1: t01, 2: t02, 3: t03, 4: t04, 5: t05, 6: t06, 7: t07, 8: t08, 9: t09, 10: t10, 11: t11, 12: t12, 13: t13, 14: t14, 15: t15, 16: t16, 17: t17, 18: t18, 19: t19, 20: t20, 21: t21, 22: t22, 23: t23, 24: t24, 25: t25 };

describe("Aula: lezioni in aula (piano 008, fase 4)", () => {
  it("ogni argomento acceso ha il suo file valido, con 3-40 slide", () => {
    for (const n of AULA_LESSON_CHAPTERS) {
      expect(aulaLessonFileChapters()).toContain(n);
      const l = aulaLessonFor(n);
      expect(l?.chapterNumber).toBe(n);
      expect(l!.slides[0].kind).toBe("cover");
    }
    expect(aulaLessonFor(1)!.slides).toHaveLength(20);
    expect(aulaLessonFor(3)!.slides).toHaveLength(16);
    expect(aulaLessonFor(4)!.slides).toHaveLength(15);
    expect(aulaLessonFor(5)!.slides).toHaveLength(15);
    expect(aulaLessonFor(6)!.slides).toHaveLength(17);
    expect(aulaLessonFor(7)!.slides).toHaveLength(17);
    expect(aulaLessonFor(8)!.slides).toHaveLength(18);
    expect(aulaLessonFor(9)!.slides).toHaveLength(16);
    expect(aulaLessonFor(10)!.slides).toHaveLength(16);
    expect(aulaLessonFor(12)!.slides).toHaveLength(12);
    expect(aulaLessonFor(13)!.slides).toHaveLength(18);
    expect(aulaLessonFor(15)!.slides).toHaveLength(16);
    expect(aulaLessonFor(16)!.slides).toHaveLength(16);
    expect(aulaLessonFor(17)!.slides).toHaveLength(18);
    expect(aulaLessonFor(2)!.slides).toHaveLength(17);
    expect(aulaLessonFor(11)!.slides).toHaveLength(11);
    expect(aulaLessonFor(14)!.slides).toHaveLength(12);
    expect(aulaLessonFor(18)!.slides).toHaveLength(17);
    expect(aulaLessonFor(19)!.slides).toHaveLength(13);
    expect(aulaLessonFor(20)!.slides).toHaveLength(17);
    expect(aulaLessonFor(21)!.slides).toHaveLength(16);
    expect(aulaLessonFor(22)!.slides).toHaveLength(15);
    expect(aulaLessonFor(23)!.slides).toHaveLength(14);
    expect(aulaLessonFor(24)!.slides).toHaveLength(11);
    expect(aulaLessonFor(25)!.slides).toHaveLength(15);
    expect(aulaLessonFor(26)).toBeNull();
  });
  it("le scene e le fonti citate esistono", () => {
    for (const n of AULA_LESSON_CHAPTERS) {
      const l = aulaLessonFor(n)!;
      for (const sl of l.slides) if (sl.scene) expect(sceneFor(sl.scene)).not.toBeNull();
      for (const c of l.claims) expect(sourceRefForSlug(c.source)).not.toBeNull();
    }
  });
  it("ogni tema trova le sue slide", () => {
    for (const n of AULA_LESSON_CHAPTERS) {
      const l = aulaLessonFor(n)!;
      for (const t of TOPICS[n].topics) expect(slidesForTopic(l, topicCodes(n, t.slug)).length).toBeGreaterThan(0);
    }
  });
});
