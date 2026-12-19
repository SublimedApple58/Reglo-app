/**
 * REG-978 fase 7 — quale versione di un tema vede un'autoscuola, quali fonti
 * cita, quali domande sono «del tema».
 */
import {
  collectQuotes,
  collectSourceIds,
  countTopicQuestions,
  argumentKey,
  parseChapterNumber,
  parseTopicSlug,
  resolveTopicContent,
  sourceNotice,
  topicNeighbors,
  topicQuestionWhere,
} from "@/lib/autoscuole/quiz-theory-resolve";
import { NORMATTIVA_NOTICE, MIT_NOTICE } from "@/lib/autoscuole/quiz-theory-text";

const S1 = "00000000-0000-4000-8000-000000000001";
const S2 = "00000000-0000-4000-8000-000000000002";
const S3 = "00000000-0000-4000-8000-000000000003";

const baseBlocks = [
  { type: "heading", text: "Dossi" },
  { type: "rule", text: "Regola", source: { sourceId: S1, ref: "art. 1", quote: "Regola" } },
  { type: "sign", r2Key: "quiz/images/001.gif", name: "Dosso", figure: { sourceId: S2, ref: "fig. II.2" } },
  { type: "rule", text: "Altra", source: { sourceId: S1, ref: "art. 1 c. 2", quote: "Altra" } },
];
const published = {
  id: "v2",
  blocks: baseBlocks,
  sourceRefs: [{ sourceId: S1 }, { sourceId: S3, kind: "program" }],
  publishedAt: new Date("2026-12-17T10:00:00Z"),
};
const copyBlocks = [{ type: "text", text: "Le parole della nostra autoscuola." }];

describe("resolveTopicContent", () => {
  it("senza copia: la versione base pubblicata, con le fonti del programma", () => {
    const r = resolveTopicContent(published, null)!;
    expect(r.variant).toBe("base");
    expect(r.blocks).toHaveLength(4);
    expect(r.publishedVersionId).toBe("v2");
    expect(r.baseChanged).toBe(false);
    expect(r.sourceIds).toEqual([S1, S2, S3]);
  });

  it("con la copia dell'autoscuola: vince la copia", () => {
    const r = resolveTopicContent(published, {
      blocks: copyBlocks,
      baseVersionId: "v2",
      updatedAt: new Date("2026-12-18T08:00:00Z"),
    })!;
    expect(r.variant).toBe("company");
    expect(r.blocks).toEqual(copyBlocks);
    expect(r.baseChanged).toBe(false);
    expect(r.sourceIds).toEqual([]);
    expect(r.updatedAt?.toISOString()).toBe("2026-12-18T08:00:00.000Z");
  });

  it("la copia partita da una base vecchia segnala che l'originale è cambiato", () => {
    const r = resolveTopicContent(published, {
      blocks: copyBlocks,
      baseVersionId: "v1",
      updatedAt: new Date(),
    })!;
    expect(r.baseChanged).toBe(true);
  });

  it("copia non valida: si torna all'originale, mai una pagina rotta", () => {
    const r = resolveTopicContent(published, {
      blocks: [{ type: "boh" }],
      baseVersionId: "v2",
      updatedAt: new Date(),
    })!;
    expect(r.variant).toBe("base");
  });

  it("tema non più pubblicato da Reglo: la copia dell'autoscuola resta", () => {
    const r = resolveTopicContent(null, {
      blocks: copyBlocks,
      baseVersionId: "v1",
      updatedAt: new Date(),
    })!;
    expect(r.variant).toBe("company");
    expect(r.publishedVersionId).toBeNull();
    expect(r.baseChanged).toBe(false);
  });

  it("niente base e niente copia: il tema non si vede", () => {
    expect(resolveTopicContent(null, null)).toBeNull();
    expect(resolveTopicContent({ ...published, blocks: [] }, null)).toBeNull();
  });
});

describe("fonti delle copie e citazioni (piano 008)", () => {
  const claimRefs = [
    { sourceId: S1, ref: "art. 84 c. 1", quote: "Triangolo equilatero", kind: "claim" },
    { sourceId: S3, ref: "programma", quote: "Punto del programma", kind: "program" },
  ];

  it("la copia dell'autoscuola legge le fonti della versione base da cui è partita", () => {
    const r = resolveTopicContent(published, {
      blocks: copyBlocks,
      baseVersionId: "v1",
      updatedAt: new Date(),
      baseVersion: { sourceRefs: claimRefs },
    })!;
    expect(r.variant).toBe("company");
    expect(r.sourceIds).toEqual([S1, S3]);
    expect(r.quotes).toEqual([{ sourceId: S1, ref: "art. 84 c. 1", quote: "Triangolo equilatero" }]);
  });

  it("citazioni: regole e claims, mai il programma, niente doppioni", () => {
    const q = collectQuotes(baseBlocks as never, [
      ...claimRefs,
      { sourceId: S1, ref: "art. 1", quote: "Regola", kind: "rule" },
      null,
      { sourceId: S2 },
    ]);
    expect(q).toEqual([
      { sourceId: S1, ref: "art. 1", quote: "Regola" },
      { sourceId: S1, ref: "art. 1 c. 2", quote: "Altra" },
      { sourceId: S1, ref: "art. 84 c. 1", quote: "Triangolo equilatero" },
    ]);
  });
});

describe("collectSourceIds", () => {
  it("niente doppioni, ignora riferimenti senza id", () => {
    expect(collectSourceIds(baseBlocks as never, [{ sourceId: S1 }, { ref: "x" }, null, "x"])).toEqual([S1, S2]);
  });
});

describe("sourceNotice", () => {
  it("Normattiva per le leggi, MIT per gli atti del Ministero", () => {
    expect(sourceNotice("CDS")).toBe(NORMATTIVA_NOTICE);
    expect(sourceNotice("REGOLAMENTO")).toBe(NORMATTIVA_NOTICE);
    expect(sourceNotice("DLGS_59_2011")).toBe(NORMATTIVA_NOTICE);
    expect(sourceNotice("MIT_CIRCOLARE")).toBe(MIT_NOTICE);
    expect(sourceNotice("FIGURA")).toBeNull();
  });
});

describe("domande del tema", () => {
  const args = [
    { code: "02001", chapterId: "ch2" },
    { code: "02002", chapterId: "ch2" },
    { code: "01051", chapterId: "ch1" },
    { code: "02001", chapterId: "ch2" },
  ];

  it("filtro per codice nel suo capitolo, senza le ritirate", () => {
    expect(topicQuestionWhere(args)).toEqual({
      retiredAt: null,
      OR: [
        { chapterId: "ch2", argumentId: { in: ["02001", "02002"] } },
        { chapterId: "ch1", argumentId: { in: ["01051"] } },
      ],
    });
    expect(topicQuestionWhere([])).toBeNull();
  });

  it("conta ogni coppia codice/capitolo una volta sola", () => {
    const counts = new Map([
      [argumentKey("ch2", "02001"), 10],
      [argumentKey("ch2", "02002"), 4],
      [argumentKey("ch1", "01051"), 3],
      [argumentKey("ch3", "01051"), 99],
    ]);
    expect(countTopicQuestions(args, counts)).toBe(17);
  });
});

describe("navigazione e URL", () => {
  const list = [{ slug: "a" }, { slug: "b" }, { slug: "c" }];
  it("tema prima e dopo", () => {
    expect(topicNeighbors(list, "a")).toEqual({ prev: null, next: { slug: "b" } });
    expect(topicNeighbors(list, "b")).toEqual({ prev: { slug: "a" }, next: { slug: "c" } });
    expect(topicNeighbors(list, "z")).toEqual({ prev: null, next: null });
  });
  it("numero di argomento e slug validi", () => {
    expect(parseChapterNumber("14")).toBe(14);
    expect(parseChapterNumber("0")).toBeNull();
    expect(parseChapterNumber("1a")).toBeNull();
    expect(parseChapterNumber("123")).toBeNull();
    expect(parseTopicSlug("incroci-con-il-tram")).toBe("incroci-con-il-tram");
    expect(parseTopicSlug("Incroci")).toBeNull();
    expect(parseTopicSlug("../x")).toBeNull();
    expect(parseTopicSlug(undefined)).toBeNull();
  });
});
