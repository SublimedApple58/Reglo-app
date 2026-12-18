import { readdirSync, readFileSync, existsSync } from "fs";
import { join } from "path";
import { chosenTopicCovers, topicCoverScene } from "@/lib/aula/topic-covers";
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
