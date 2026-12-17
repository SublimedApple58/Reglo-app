import { assertSameAssets, cleanEditedBlocks } from "@/lib/autoscuole/quiz-theory-edit";
import { theoryBlocksSchema, type TheoryBlocks } from "@/lib/autoscuole/quiz-theory-blocks";

const SRC = "11111111-1111-4111-8111-111111111111";
const Q = "22222222-2222-4222-8222-222222222222";

const original: TheoryBlocks = [
  { type: "heading", text: "Dosso" },
  { type: "rule", text: "Regola.", source: { sourceId: SRC, ref: "art. 1", quote: "x" } },
  { type: "sign", r2Key: "quiz/images/1.gif", name: "Dosso" },
  { type: "quizRef", questionId: Q },
];

describe("cleanEditedBlocks", () => {
  it("toglie testi e voci vuote e accorcia gli spazi", () => {
    const out = cleanEditedBlocks([
      { type: "text", text: "  ciao  " },
      { type: "text", text: "   " },
      { type: "bullets", items: ["a", " ", ""] },
      { type: "bullets", items: [" "] },
      { type: "image", r2Key: "k", caption: "  " },
      null,
    ]);
    expect(out).toEqual([
      { type: "text", text: "ciao" },
      { type: "bullets", items: ["a"] },
      { type: "image", r2Key: "k", caption: undefined },
    ]);
    expect(theoryBlocksSchema.safeParse(out).success).toBe(true);
  });

  it("un segnale senza nome resta valido", () => {
    expect(cleanEditedBlocks([{ type: "sign", r2Key: "k", name: "" }])).toEqual([
      { type: "sign", r2Key: "k", name: "Segnale" },
    ]);
  });
});

describe("assertSameAssets", () => {
  it("accetta testi riscritti e blocchi tolti", () => {
    expect(() =>
      assertSameAssets([{ type: "text", text: "Mio" }, original[1], original[2]], original),
    ).not.toThrow();
  });

  it("rifiuta immagini, fonti e domande inventate", () => {
    expect(() => assertSameAssets([{ type: "sign", r2Key: "altro.gif", name: "x" }], original)).toThrow(
      "Immagine non valida.",
    );
    expect(() =>
      assertSameAssets(
        [{ type: "rule", text: "r", source: { sourceId: Q, ref: "a", quote: "q" } }],
        original,
      ),
    ).toThrow("Fonte non valida.");
    expect(() => assertSameAssets([{ type: "quizRef", questionId: SRC }], original)).toThrow(
      "Domanda non valida.",
    );
  });
});
