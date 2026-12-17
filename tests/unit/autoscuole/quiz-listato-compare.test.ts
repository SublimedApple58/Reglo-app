import { compareBank, matchKey } from "@/scripts/quiz-listato/compare";
import { parseListatoText } from "@/scripts/quiz-listato/parse";

const row = (externalId: number, text: string, answer: boolean, imageKey: string | null, argumentId = "03014") => ({
  id: `id-${externalId}`,
  externalId,
  argumentId,
  chapter: 3,
  text,
  answer,
  imageKey,
  retiredAt: null,
});

describe("listato ministeriale (REG-979)", () => {
  it("legge numero, quesito, testo su più righe e risposta", () => {
    const raw = [
      "Quesito n° 4118 - Segnali di divieto",
      "19689          Il segnale raffigurato vieta il transito ai                 FALSO",
      "               quadricicli a motore",
      "19690   Il segnale raffigurato vieta il transito agli autocarri    VERO",
    ].join("\n");
    expect(parseListatoText(raw)).toEqual([
      { n: 19689, quesito: 4118, argomento: "Segnali di divieto", text: "Il segnale raffigurato vieta il transito ai quadricicli a motore", answer: false },
      { n: 19690, quesito: 4118, argomento: "Segnali di divieto", text: "Il segnale raffigurato vieta il transito agli autocarri", answer: true },
    ]);
  });

  it("apostrofi e spazi persi non contano", () => {
    expect(matchKey(" Lansia può ridurre")).toBe(matchKey("L’ansia può ridurre"));
    expect(matchKey("dei veicoli D, EeS")).toBe(matchKey("dei veicoli D, E e S"));
  });

  it("con un testo ripetuto ritira la copia della figura che il listato non ha più", () => {
    const listato = [
      { n: 1, quesito: 10, argomento: "", text: "Vieta il transito ai quadricicli", answer: false },
      { n: 2, quesito: 10, argomento: "", text: "Indica un divieto di sorpasso", answer: false },
      { n: 3, quesito: 20, argomento: "", text: "Indica la fine del divieto", answer: true },
      { n: 4, quesito: 10, argomento: "", text: "Si trova sulle strade extraurbane", answer: true },
    ];
    const db = [
      row(1, "Vieta il transito ai quadricicli", false, "a.gif", "03014"),
      row(2, "Indica un divieto di sorpasso", false, "a.gif", "03014"),
      row(3, "Vieta il transito ai quadricicli", false, "b.gif", "03021"),
      row(4, "Indica la fine del divieto", true, "b.gif", "03021"),
      row(5, "Si trova su strade extraurbane", true, "a.gif", "03014"),
    ];
    const r = compareBank(db, listato);
    expect(r.retired.map((q) => q.externalId)).toEqual([3, 5]);
    expect(r.answerChanged).toEqual([]);
    expect(r.added).toEqual([listato[3]]);
  });
});
