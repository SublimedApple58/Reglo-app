/* eslint-disable @typescript-eslint/no-explicit-any -- mock di Prisma: argomenti liberi */
/**
 * Piano mobile 027, fase 3 — GET /api/autoscuole/quiz/ricerca:
 *  - accessi come /quiz/teoria (allievi e staff), 403 APP_BLOCKED per l'allievo bloccato;
 *  - solo domande non ritirate, in tuple, ordinate per capitolo ed externalId;
 *  - `topic` = slug solo se il tema è visibile all'autoscuola;
 *  - spiegazioni in testo semplice, solo quelle usate;
 *  - ETag + 304, `version` stabile e legata al contenuto;
 *  - peso compresso sotto i 400 KB con una banca grande come quella vera.
 */
import { gzipSync } from "node:zlib";

const world = {
  member: { companyId: "c1", userId: "s1", autoscuolaRole: "STUDENT" as string | null, role: "member" },
  blocked: false,
  noAccess: false,
  questions: [] as any[],
  hints: [] as any[],
  args: [] as any[],
  topics: [] as Array<{ id: string; slug: string; kind: string; published: boolean; copies: string[] }>,
  chapters: [
    { id: "ch1", chapterNumber: 1 },
    { id: "ch2", chapterNumber: 2 },
  ],
};
const blockedCalls: Array<[string, string]> = [];
const topicWhere: any[] = [];

jest.mock("@/lib/autoscuole/fascicolo/app-block", () => {
  const actual = jest.requireActual("@/lib/autoscuole/fascicolo/app-block");
  return {
    ...actual,
    assertStudentAppNotBlocked: async (companyId: string, studentId: string) => {
      blockedCalls.push([companyId, studentId]);
      if (world.blocked) throw new actual.AppBlockedError();
    },
  };
});
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => (e instanceof Error ? e.message : String(e)) }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => {
    if (world.noAccess) throw new Error("Non autorizzato");
    return { membership: world.member };
  }),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { QUIZ: "quiz" },
  buildAutoscuoleCacheKey: jest.fn(),
  hashCacheInput: jest.fn(),
  readAutoscuoleCache: jest.fn(),
  writeAutoscuoleCache: jest.fn(),
}));
jest.mock("@/lib/autoscuole/quiz-service", () => ({}));
jest.mock("@/lib/autoscuole/quiz-theory-service", () => ({
  visibleTopicWhere: (companyId: string) => ({
    OR: [{ publishedVersionId: { not: null } }, { companyCopies: { some: { companyId } } }],
  }),
}));
jest.mock("@/db/prisma", () => ({
  prisma: {
    quizChapter: { findMany: async () => world.chapters },
    quizQuestion: {
      findMany: async (args: any) => {
        expect(args.where).toEqual({ retiredAt: null });
        return world.questions.filter((q) => !q.retiredAt);
      },
    },
    quizHint: { findMany: async () => world.hints },
    quizArgument: { findMany: async () => world.args },
    quizTheoryTopic: {
      findMany: async (args: any) => {
        topicWhere.push(args.where);
        const companyId = args.where.OR[1].companyCopies.some.companyId;
        return world.topics
          .filter((t) => t.kind === args.where.kind && (t.published || t.copies.includes(companyId)))
          .map((t) => ({ id: t.id, slug: t.slug }));
      },
    },
  },
}));

import { GET } from "@/app/api/autoscuole/quiz/ricerca/route";
import { hintHtmlToText, resetQuizSearchPackCache } from "@/lib/autoscuole/quiz-search-pack";

const URL_ = "https://app.test/api/autoscuole/quiz/ricerca";
const get = (headers: Record<string, string> = {}) => GET(new Request(URL_, { headers }));

function q(externalId: number, chapterId: string, argumentId: string, extra: Record<string, unknown> = {}) {
  return {
    externalId,
    questionText: `Domanda ${externalId}`,
    correctAnswer: externalId % 2 === 0,
    chapterId,
    argumentId,
    imageKey: null,
    hintId: null,
    retiredAt: null,
    ...extra,
  };
}

beforeEach(() => {
  process.env.R2_PUBLIC_BASE_URL = "https://pub-test.r2.dev/";
  resetQuizSearchPackCache();
  blockedCalls.length = 0;
  topicWhere.length = 0;
  world.member = { companyId: "c1", userId: "s1", autoscuolaRole: "STUDENT", role: "member" };
  world.blocked = false;
  world.noAccess = false;
  world.hints = [
    { id: "h1", externalId: 402, title: "Piazzola", descriptionHtml: "Indica una piazzola.<br />\n<br />\nNon &egrave; vero&nbsp;che&hellip;" },
    { id: "h2", externalId: 9, title: "Mai usata", descriptionHtml: "x" },
  ];
  world.questions = [
    q(30, "ch2", "B1", { hintId: "h1", imageKey: "quiz/images/094.gif" }),
    q(5, "ch1", "A1", { imageKey: "quiz/images/094.gif" }),
    q(2, "ch1", "A2"),
    q(1, "ch1", "A3", { retiredAt: new Date() }),
  ];
  world.args = [
    { code: "A1", chapterId: "ch1", topicId: "t-pub" },
    { code: "A2", chapterId: "ch1", topicId: "t-hidden" },
    { code: "B1", chapterId: "ch2", topicId: "t-copy" },
  ];
  world.topics = [
    { id: "t-pub", slug: "segnali-di-obbligo", kind: "TOPIC", published: true, copies: [] },
    { id: "t-hidden", slug: "bozza", kind: "TOPIC", published: false, copies: [] },
    { id: "t-copy", slug: "copia-c1", kind: "TOPIC", published: false, copies: ["c1"] },
  ];
});

describe("GET /api/autoscuole/quiz/ricerca — accessi", () => {
  test("allievo non bloccato: 200, controllo del blocco fatto", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(blockedCalls).toEqual([["c1", "s1"]]);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  test("allievo con l'app bloccata: 403 APP_BLOCKED, niente ETag", async () => {
    world.blocked = true;
    const res = await get();
    expect(res.status).toBe(403);
    expect(res.headers.get("etag")).toBeNull();
    expect(await res.json()).toMatchObject({ success: false, code: "APP_BLOCKED" });
  });

  test("staff (titolare, istruttore): 200 senza controllo del blocco", async () => {
    for (const role of ["OWNER", "INSTRUCTOR"]) {
      world.member = { companyId: "c1", userId: "u9", autoscuolaRole: role, role: "member" };
      world.blocked = true;
      const res = await get();
      expect(res.status).toBe(200);
    }
    expect(blockedCalls).toEqual([]);
  });

  test("senza accesso al servizio: 400 come /quiz/teoria", async () => {
    world.noAccess = true;
    const res = await get();
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false });
  });
});

describe("contenuto del pacchetto", () => {
  test("tuple ordinate, ritirate escluse, figure e spiegazioni usate", async () => {
    const { data } = await (await get()).json();
    expect(data.mediaBase).toBe("https://pub-test.r2.dev/");
    expect(data.questions).toEqual([
      [2, "Domanda 2", 1, 1, null, null, null],
      [5, "Domanda 5", 0, 1, "segnali-di-obbligo", "quiz/images/094.gif", null],
      [30, "Domanda 30", 1, 2, "copia-c1", "quiz/images/094.gif", 402],
    ]);
    expect(Object.keys(data.figures)).toEqual(["quiz/images/094.gif"]);
    expect(data.figures["quiz/images/094.gif"]).toHaveProperty("composite");
    expect(data.figures["quiz/images/094.gif"]).toHaveProperty("crop");
    expect(data.hints).toEqual([[402, "Piazzola", "Indica una piazzola.\n\nNon è vero che…"]]);
    expect(Object.keys(data).sort()).toEqual(["figures", "hints", "mediaBase", "questions", "version"]);
  });

  test("topic: tema nascosto → null; copia di un'ALTRA autoscuola → null", async () => {
    world.member = { companyId: "c2", userId: "s2", autoscuolaRole: "STUDENT", role: "member" };
    const { data } = await (await get()).json();
    const topics = Object.fromEntries(data.questions.map((r: any[]) => [r[0], r[4]]));
    expect(topics).toEqual({ 2: null, 5: "segnali-di-obbligo", 30: null });
    expect(topicWhere[0].kind).toBe("TOPIC");
  });

  test("tema reso visibile → lo slug compare e la versione cambia", async () => {
    const before = (await (await get()).json()).data;
    world.topics[1].published = true;
    const after = (await (await get()).json()).data;
    expect(after.questions[0][4]).toBe("bozza");
    expect(after.version).not.toBe(before.version);
  });
});

describe("ETag e version", () => {
  test("200 con ETag, poi 304 senza corpo con If-None-Match", async () => {
    const first = await get();
    const etag = first.headers.get("etag");
    expect(etag).toMatch(/^W\/".+"$/);
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    const second = await get({ "if-none-match": etag! });
    expect(second.status).toBe(304);
    expect(await second.text()).toBe("");
  });

  test("ETag vecchio → 200 col pacchetto nuovo", async () => {
    const res = await get({ "if-none-match": 'W/"vecchio"' });
    expect(res.status).toBe(200);
  });

  test("version stabile se il contenuto non cambia, diversa se cambia una domanda", async () => {
    const a = (await (await get()).json()).data.version;
    resetQuizSearchPackCache();
    const b = (await (await get()).json()).data.version;
    expect(a).toBe(b);
    world.questions[0].questionText = "Testo corretto";
    resetQuizSearchPackCache();
    const c = (await (await get()).json()).data.version;
    expect(c).not.toBe(a);
  });

  test("stessa autoscuola, allievi diversi: stesso ETag (nessun dato personale)", async () => {
    const a = (await get()).headers.get("etag");
    world.member = { companyId: "c1", userId: "s7", autoscuolaRole: "STUDENT", role: "member" };
    const b = (await get()).headers.get("etag");
    expect(a).toBe(b);
  });
});

describe("peso", () => {
  test("una banca grande come quella vera sta sotto i 400 KB compressi", async () => {
    // 7.200 domande, 460 spiegazioni, 420 figure, testo italiano realistico.
    const words =
      "il conducente deve sempre moderare la velocità quando il segnale indica un pericolo sulla strada extraurbana nei centri abitati in prossimità di incroci veicoli pedoni corsia carreggiata sorpasso precedenza divieto obbligo autostrada sosta fermata pannello integrativo distanza metri patente".split(
        " ",
      );
    let seed = 7;
    const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const sentence = (n: number) =>
      Array.from({ length: n }, () => words[Math.floor(rnd() * words.length)]).join(" ");
    world.hints = Array.from({ length: 460 }, (_, i) => ({
      id: `h${i}`,
      externalId: 1000 + i,
      title: sentence(4),
      descriptionHtml: `${sentence(25)}.<br />\n<br />\n${sentence(20)}.<br />\n<br />\n- ${sentence(12)}`,
    }));
    world.questions = Array.from({ length: 7200 }, (_, i) =>
      q(i + 1, i % 2 ? "ch1" : "ch2", "A1", {
        questionText: sentence(14 + (i % 10)),
        imageKey: i % 3 ? null : `quiz/images/${i % 420}.gif`,
        hintId: `h${i % 460}`,
      }),
    );
    const res = await get();
    const raw = Buffer.from(await res.arrayBuffer());
    const gz = gzipSync(raw).length;
    expect(gz).toBeLessThan(400 * 1024);
  });
});

describe("hintHtmlToText", () => {
  test("tag, entità, righe vuote multiple, spazi in testa e in coda", () => {
    expect(hintHtmlToText("  <br />\n<br />\nL&#39;idoneit&agrave;<p>uno</p><p>due</p>\n\n\n\n<b>tre</b>  ")).toBe(
      "L'idoneità\nuno\n\ndue\n\ntre",
    );
    expect(hintHtmlToText("a&nbsp;&amp;&lt;b&gt;\u0092c")).toBe("a &<b>’c");
  });
});
