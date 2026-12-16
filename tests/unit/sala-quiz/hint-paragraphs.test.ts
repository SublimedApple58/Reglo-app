import { hintParagraphs } from "@/components/sala-quiz/api";

describe("hintParagraphs (spiegazioni della sala quiz)", () => {
  it("separa i paragrafi del banco ministeriale (<br /> doppi) e unisce gli a capo singoli con uno spazio", () => {
    const html = "Primo pezzo.<br />\n<br />\nSecondo<br />pezzo.";
    expect(hintParagraphs(html)).toEqual(["Primo pezzo.", "Secondo pezzo."]);
  });

  it("non attacca le frasi dei blocchi <p> («margini.Va»)", () => {
    const html = "<p>Sta ai suoi margini.</p><p>Va posto a 150 metri.</p><div>Chi guida rallenta.</div>";
    expect(hintParagraphs(html)).toEqual(["Sta ai suoi margini.", "Va posto a 150 metri.", "Chi guida rallenta."]);
  });

  it("toglie i tag in linea senza spazi in più e decodifica le entità", () => {
    expect(hintParagraphs("Segnale <b>STOP</b>.&nbsp;E l&#39;altro &amp; poi")).toEqual(["Segnale STOP. E l'altro & poi"]);
  });
});
