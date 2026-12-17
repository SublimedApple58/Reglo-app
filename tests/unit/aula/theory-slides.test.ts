import {
  blocksToSlides,
  MAX_SLIDES,
  ruleNote,
  sourceShortName,
  theoryToSlides,
} from "@/lib/aula/theory-slides";
import { slidePackageSchema } from "@/lib/aula/slides";
import type { TheoryBlocks } from "@/lib/autoscuole/quiz-theory-blocks";

const SRC = "2eda992e-ec73-428d-a69c-17437eb9832d";
const Q = "7d9f6a52-4d8e-4b8a-9d1e-3f2c1b0a9e8d";
const names = new Map([[SRC, "Codice della strada"]]);
const rule = (text: string, ref = "art. 142 c. 1") =>
  ({ type: "rule", text, source: { sourceId: SRC, ref, quote: "x" } }) as const;

describe("REG-978 fase 10 — teoria → slide di Aula", () => {
  it("nome breve della fonte e riga sotto la regola", () => {
    expect(sourceShortName("CDS", "D.Lgs. 285/1992 art. 142 — Limiti")).toBe("Codice della strada");
    expect(sourceShortName("FIGURA", "Fig. II.1")).toBe("Fig. II.1");
    expect(ruleNote({ sourceId: SRC, ref: "art. 142 c. 1", quote: "x" }, names)).toBe(
      "art. 142 c. 1 · Codice della strada",
    );
    expect(ruleNote({ sourceId: "altro", ref: "art. 9", quote: "x" }, names)).toBe("art. 9");
  });

  it("un testo d'apertura sta sotto il titolo del tema; ogni heading apre una slide", () => {
    const blocks: TheoryBlocks = [
      { type: "text", text: "Apertura" },
      { type: "heading", text: "I quattro limiti" },
      rule("130 in autostrada"),
      { type: "text", text: "Spiegazione" },
    ];
    expect(blocksToSlides(blocks, "Limiti per strada", names)).toEqual([
      [
        { type: "heading", text: "Limiti per strada" },
        { type: "text", text: "Apertura" },
      ],
      [
        { type: "heading", text: "I quattro limiti" },
        { type: "text", text: "130 in autostrada", note: "art. 142 c. 1 · Codice della strada" },
        { type: "text", text: "Spiegazione" },
      ],
    ]);
  });

  it("più di 3 testi: la slide continua con lo stesso titolo", () => {
    const blocks: TheoryBlocks = [
      { type: "heading", text: "Veicoli" },
      rule("a"),
      rule("b"),
      rule("c"),
      rule("d"),
    ];
    const slides = blocksToSlides(blocks, "T", names);
    expect(slides).toHaveLength(2);
    expect(slides[0]).toHaveLength(4);
    expect(slides[1][0]).toEqual({ type: "heading", text: "Veicoli" });
    expect(slides[1][1]).toMatchObject({ text: "d" });
  });

  it("testi lunghi: la slide va a capo prima di superare i caratteri", () => {
    const long = "x".repeat(300);
    const slides = blocksToSlides(
      [{ type: "heading", text: "H" }, { type: "text", text: long }, { type: "text", text: long }],
      "T",
      names,
    );
    expect(slides).toHaveLength(2);
  });

  it("segnali affiancati a gruppi di 3, col titolo del paragrafo", () => {
    const sign = (n: number) =>
      ({ type: "sign", r2Key: `quiz/images/${n}.gif`, name: `Segnale ${n}` }) as const;
    const slides = blocksToSlides(
      [{ type: "heading", text: "Segnali" }, sign(1), sign(2), sign(3), sign(4)],
      "T",
      names,
    );
    expect(slides).toEqual([
      [
        { type: "heading", text: "Segnali" },
        { type: "image", r2Key: "quiz/images/1.gif", caption: "Segnale 1" },
        { type: "image", r2Key: "quiz/images/2.gif", caption: "Segnale 2" },
        { type: "image", r2Key: "quiz/images/3.gif", caption: "Segnale 3" },
      ],
      [
        { type: "heading", text: "Segnali" },
        { type: "image", r2Key: "quiz/images/4.gif", caption: "Segnale 4" },
      ],
    ]);
  });

  it("segnale col nome uguale al titolo: niente didascalia doppia", () => {
    const slides = blocksToSlides(
      [
        { type: "heading", text: "Strada deformata" },
        { type: "sign", r2Key: "k", name: "Strada deformata" },
      ],
      "T",
      names,
    );
    expect(slides[0][1]).toEqual({ type: "image", r2Key: "k" });
  });

  it("tranelli insieme (max 2) in «Attenzione nei quiz», elenco finale «In breve», quizRef a sé", () => {
    const slides = blocksToSlides(
      [
        { type: "heading", text: "Limiti" },
        rule("50 in città"),
        { type: "quizTrap", text: "t1" },
        { type: "quizTrap", text: "t2" },
        { type: "quizTrap", text: "t3" },
        { type: "bullets", items: ["a", "b"] },
        { type: "quizRef", questionId: Q },
      ],
      "T",
      names,
    );
    expect(slides.map((s) => s[0])).toEqual([
      { type: "heading", text: "Limiti" },
      { type: "heading", text: "Attenzione nei quiz" },
      { type: "heading", text: "Attenzione nei quiz" },
      { type: "heading", text: "In breve" },
      { type: "quizRef", questionId: Q },
    ]);
    expect(slides[1]).toHaveLength(3);
    expect(slides[2]).toHaveLength(2);
  });

  it("elenco subito sotto un titolo: nella stessa slide", () => {
    expect(
      blocksToSlides(
        [
          { type: "heading", text: "Riassunto" },
          { type: "bullets", items: ["x"] },
        ],
        "T",
        names,
      ),
    ).toEqual([
      [
        { type: "heading", text: "Riassunto" },
        { type: "bullets", items: ["x"] },
      ],
    ]);
  });

  it("presentazione intera: copertina, separatore per tema, pacchetto valido", () => {
    const slides = theoryToSlides({
      chapter: { chapterNumber: 11, description: "Limiti di velocità" },
      intro: null,
      topics: [
        { title: "Limiti per strada", blocks: [{ type: "text", text: "a" }] },
        { title: "Regolare la velocità", blocks: [{ type: "heading", text: "h" }, rule("r")] },
      ],
      sourceNames: names,
    });
    expect(slides[0]).toEqual([
      { type: "heading", text: "Limiti di velocità" },
      { type: "text", text: "Argomento 11 · 2 temi" },
    ]);
    expect(slides[1]).toEqual([
      { type: "heading", text: "Limiti per strada" },
      { type: "text", text: "Tema 1 di 2" },
    ]);
    expect(slides[3][1]).toEqual({ type: "text", text: "Tema 2 di 2" });
    expect(slidePackageSchema.safeParse({ version: 1, slides }).success).toBe(true);
  });

  it("oltre il limite del pacchetto: errore leggibile", () => {
    const many = Array.from({ length: MAX_SLIDES }, () => ({
      title: "T",
      blocks: [{ type: "quizRef", questionId: Q }] as TheoryBlocks,
    }));
    expect(() =>
      theoryToSlides({
        chapter: { chapterNumber: 1, description: "X" },
        intro: null,
        topics: many,
        sourceNames: names,
      }),
    ).toThrow("AULA_THEORY_TOO_MANY_SLIDES");
  });
});
