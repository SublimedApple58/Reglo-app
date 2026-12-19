import { readdirSync, readFileSync, existsSync } from "fs";
import { join } from "path";
import { chosenTopicCovers, topicCoverOverride, topicCoverScene } from "@/lib/aula/topic-covers";
import { coverStep, sceneFor } from "@/lib/aula/scenes";

/**
 * Regola di Tiziano (19/12/2026): mai miniature vuote. Ogni tema con una
 * lezione di studio ha una figura del banco nel contenuto, oppure una scena
 * di Aula che fa da miniatura (scelta in `lib/aula/topic-covers.ts` o presa
 * dalla slide che copre i suoi codici).
 */
const ROOT = join(__dirname, "../../../content/quiz-theory");

const topics = readdirSync(join(ROOT, "topics"))
  .filter((f) => /^ch\d+\.json$/.test(f))
  .flatMap((f) => {
    const t = JSON.parse(readFileSync(join(ROOT, "topics", f), "utf8")) as {
      chapterNumber: number;
      topics: { slug: string }[];
    };
    return t.topics.map((x) => ({ chapter: t.chapterNumber, slug: x.slug }));
  })
  .filter((t) => existsSync(join(ROOT, "drafts", `${t.slug}.json`)));

describe("miniature dei temi", () => {
  it.each(topics.map((t) => [t.chapter, t.slug] as const))("argomento %i, tema %s: figura o scena", (chapter, slug) => {
    const draft = JSON.parse(readFileSync(join(ROOT, "drafts", `${slug}.json`), "utf8")) as {
      blocks: { type: string }[];
    };
    const hasFigure = draft.blocks.some((b) => b.type === "sign" || b.type === "image");
    if (!hasFigure) expect(topicCoverScene(chapter, slug)).not.toBeNull();
  });

  it("le scene scelte a mano esistono e hanno un passo da mostrare", () => {
    for (const [slug, key] of Object.entries(chosenTopicCovers())) {
      const scene = sceneFor(key);
      expect({ slug, ok: !!scene }).toEqual({ slug, ok: true });
      expect(coverStep(scene!)).toBeGreaterThan(0);
    }
  });
});

/**
 * Nota di Hiro (19/12/2026): negli argomenti 18–25 ogni tema ha una miniatura
 * sua, mai la stessa di un altro tema dello stesso argomento.
 */
describe("miniature diverse nello stesso argomento (18–25)", () => {
  const firstFigure = (o: unknown): string | null => {
    if (!o || typeof o !== "object") return null;
    const b = o as { type?: string; r2Key?: string };
    if ((b.type === "sign" || b.type === "image") && b.r2Key) return b.r2Key;
    for (const v of Array.isArray(o) ? o : Object.values(o)) {
      const k = firstFigure(v);
      if (k) return k;
    }
    return null;
  };
  for (let ch = 18; ch <= 25; ch++) {
    it(`argomento ${ch}`, () => {
      const topics = JSON.parse(readFileSync(join(ROOT, `topics/ch${ch}.json`), "utf8")).topics as Array<{ slug: string }>;
      const covers = topics.map((t) => {
        const draft = JSON.parse(readFileSync(join(ROOT, `drafts/${t.slug}.json`), "utf8"));
        const fig = topicCoverOverride(t.slug) ? null : firstFigure(draft.blocks ?? draft);
        return fig ?? topicCoverScene(ch, t.slug);
      });
      expect(covers.every(Boolean)).toBe(true);
      expect(new Set(covers).size).toBe(covers.length);
    });
  }
});

/** Piano 009, fase 2: nello stesso argomento due temi non hanno mai la stessa miniatura. */
describe("miniature mai doppie (regola generale)", () => {
  // Importata qui per non toccare gli import in cima al file.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { distinctTopicCovers } = require("@/lib/aula/topic-covers") as typeof import("@/lib/aula/topic-covers");
  it("il secondo tema con la stessa prima figura prende la sua figura successiva", () => {
    const out = distinctTopicCovers(
      [
        { id: "a", slug: "a", figures: ["quiz/images/1.gif", "quiz/images/2.gif"] },
        { id: "b", slug: "b", figures: ["quiz/images/1.gif", "quiz/images/3.gif"] },
      ],
      () => null,
    );
    expect(out.get("a")).toBe("quiz/images/1.gif");
    expect(out.get("b")).toBe("quiz/images/3.gif");
  });
  it("se tutte le sue figure sono già usate passa alla sua scena, altrimenti tiene la prima", () => {
    const topics = [
      { id: "a", slug: "a", figures: ["quiz/images/1.gif"] },
      { id: "b", slug: "b", figures: ["quiz/images/1.gif"] },
      { id: "c", slug: "c", figures: ["quiz/images/1.gif"] },
    ];
    const out = distinctTopicCovers(topics, (slug) => (slug === "b" ? "scena:x" : null));
    expect(out.get("b")).toBeNull();
    expect(out.get("c")).toBe("quiz/images/1.gif");
  });
  it("i temi senza figure usano la scena", () => {
    expect(distinctTopicCovers([{ id: "a", slug: "a", figures: [] }], () => "scena:x").get("a")).toBeNull();
  });
});
