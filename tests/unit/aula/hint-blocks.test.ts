import { hintBlocks } from "@/lib/aula/hint-blocks";
import { hintParagraphs } from "@/components/sala-quiz/api";

describe("spiegazione della console (REG-982 fase 4)", () => {
  it("raccoglie le righe con il trattino in un elenco", () => {
    const html =
      "Si ha l'obbligo di dare la PRECEDENZA a DESTRA:<br />\n<br />\n- negli incroci privi di segnalazioni<br />\n<br />\n- in presenza del segnale<br /><br />Poi un paragrafo.";
    expect(hintBlocks(hintParagraphs(html))).toEqual([
      { kind: "p", text: "Si ha l'obbligo di dare la PRECEDENZA a DESTRA:" },
      { kind: "list", items: ["negli incroci privi di segnalazioni", "in presenza del segnale"] },
      { kind: "p", text: "Poi un paragrafo." },
    ]);
  });

  it("non scambia per voce un trattino senza spazio", () => {
    expect(hintBlocks(["-5 gradi"])).toEqual([{ kind: "p", text: "-5 gradi" }]);
  });

  it("corregge i caratteri Windows-1252 letti male", () => {
    expect(hintParagraphs("la retromarcia o l\u0092inversione \u0093così\u0094\u0085")).toEqual([
      "la retromarcia o l’inversione “così”…",
    ]);
  });
});
