/** Lezioni v2 — temi trattati (M11-M) e gruppi dell'appello (06-C). */
jest.mock("server-only", () => ({}));
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/aula/live-presentation", () => ({ livePresentation: jest.fn() }));

import { buildCovered } from "@/lib/aula/lesson-topics";
import { lessonChapters } from "@/lib/autoscuole/theory-attendance";
import { rollGroups } from "@/components/agenda-v3/theory-attendance";

const chapters = new Map([
  [2, { id: "c2", number: 2, title: "Segnali di pericolo", topics: [{ slug: "curva", title: "Curva pericolosa" }, { slug: "dosso", title: "Dosso" }] }],
  [3, { id: "c3", number: 3, title: "Segnali di divieto", topics: [{ slug: "sosta", title: "Divieto di sosta" }] }],
]);
const sections = new Map([[2, [{ slug: "curva", title: "Curva pericolosa", start: 0, slides: 3 }, { slug: "dosso", title: "Dosso", start: 3, slides: 2 }]]]);

it("capitoli dal più presentato, temi dalle sezioni, dal tema scelto e dalla pagina del tema", () => {
  const out = buildCovered({
    seen: [
      { path: "/presenta/2", slide: 1, at: 1 },
      { path: "/presenta/2", slide: 2, at: 2 },
      { path: "/presenta/2", slide: 4, at: 3 },
      { path: "/presenta/3?tema=sosta", slide: 1, at: 4 },
      { path: "/argomenti/2/temi/dosso", slide: 0, at: 5 },
    ],
    chapters,
    sections,
    chapterSecs: { c2: 600, c3: 120 },
    quizChapterIds: [],
  });
  expect(out.map((c) => c.chapterId)).toEqual(["c2", "c3"]);
  expect(out[0].topics).toEqual([
    { slug: "curva", title: "Curva pericolosa", slides: 2 },
    { slug: "dosso", title: "Dosso", slides: 1 },
  ]);
  expect(out[1]).toMatchObject({ slides: 1, secs: 120, topics: [{ slug: "sosta", slides: 1 }] });
});

it("un capitolo solo aperto o del quiz c'è, senza temi", () => {
  const out = buildCovered({ seen: [], chapters, sections, chapterSecs: {}, quizChapterIds: ["c3"] });
  expect(out).toEqual([{ chapterId: "c3", number: 3, title: "Segnali di divieto", secs: 0, slides: 0, topics: [] }]);
});

it("senza temi salvati vale il capitolo scelto", () => {
  expect(lessonChapters(null, { id: "c2", chapterNumber: 2, title: "Segnali di pericolo" })).toEqual([
    { chapterId: "c2", chapterNumber: 2, title: "Segnali di pericolo", secs: 0, slides: 0, topics: [] },
  ]);
  expect(lessonChapters([{ chapterId: "c3", number: 3, title: "X", secs: 5, slides: 1, topics: [{ slug: "s", title: "T", slides: 1 }] }], null)[0]).toMatchObject({
    chapterNumber: 3,
    topics: [{ title: "T" }],
  });
});

it("appello: in aula, poi «ci sarò» non ancora entrati, poi gli altri", () => {
  const att = {
    rows: [{ studentId: "a" }],
    going: [{ studentId: "a" }, { studentId: "b" }],
  } as unknown as Parameters<typeof rollGroups>[0];
  const g = rollGroups(att, [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }]);
  expect(g).toEqual({ inRoom: ["a"], going: ["b"], others: ["c"] });
});
