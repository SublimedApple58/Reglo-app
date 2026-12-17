import {
  collectRuleSources,
  collectTheoryImageKeys,
  theoryBlocksSchema,
} from "@/lib/autoscuole/quiz-theory-blocks";

const SOURCE = "11111111-1111-4111-8111-111111111111";
const QUESTION = "22222222-2222-4222-8222-222222222222";

describe("quiz-theory-blocks", () => {
  const blocks = [
    { type: "heading", text: "Dosso" },
    { type: "sign", r2Key: "quiz/images/12.gif", name: "Dosso", figure: { sourceId: SOURCE, ref: "fig. II.2" } },
    { type: "text", text: "Indica un tratto di strada con un rilievo." },
    {
      type: "rule",
      text: "Il segnale si mette prima del dosso.",
      source: { sourceId: SOURCE, ref: "art. 85", quote: "il segnale DOSSO deve essere usato" },
    },
    { type: "bullets", items: ["Rallenta", "Non sorpassare"] },
    { type: "quizTrap", text: "Non vuol dire strada dissestata." },
    { type: "quizRef", questionId: QUESTION },
  ];

  it("accetta un tema valido e raccoglie fonti e immagini", () => {
    const parsed = theoryBlocksSchema.parse(blocks);
    expect(collectRuleSources(parsed)).toEqual([
      { sourceId: SOURCE, ref: "art. 85", quote: "il segnale DOSSO deve essere usato" },
    ]);
    expect(collectTheoryImageKeys(parsed)).toEqual(["quiz/images/12.gif"]);
  });

  it("rifiuta una regola senza fonte", () => {
    expect(theoryBlocksSchema.safeParse([{ type: "rule", text: "Regola" }]).success).toBe(false);
  });

  it("rifiuta testi troppo lunghi, troppi punti e temi vuoti", () => {
    expect(theoryBlocksSchema.safeParse([{ type: "text", text: "x".repeat(401) }]).success).toBe(false);
    expect(theoryBlocksSchema.safeParse([{ type: "bullets", items: ["a", "b", "c", "d", "e", "f"] }]).success).toBe(false);
    expect(theoryBlocksSchema.safeParse([]).success).toBe(false);
  });
});
