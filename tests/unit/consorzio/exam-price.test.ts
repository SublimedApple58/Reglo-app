/** REG-1005: due tariffe d'esame nel consorzio; la teoria vuota vale come la guida. */
import { examPrice, parseConsorzioPricing } from "@/lib/consorzio/pricing";

const readConsorzioPricing = (raw: Record<string, unknown>) => parseConsorzioPricing({ consorzioPricing: raw });

describe("tariffa d'esame del consorzio", () => {
  it("la guida usa examFee, la teoria la sua tariffa", () => {
    const p = { ...readConsorzioPricing({}), examFee: 80, examFeeTheory: 40 };
    expect(examPrice(p, "esame")).toBe(80);
    expect(examPrice(p, "esame_teoria")).toBe(40);
  });
  it("teoria senza tariffa propria = guida; niente tariffe = 0", () => {
    expect(examPrice({ ...readConsorzioPricing({}), examFee: 80 }, "esame_teoria")).toBe(80);
    expect(examPrice(readConsorzioPricing({}), "esame_teoria")).toBe(0);
  });
  it("legge examFeeTheory dal JSON salvato", () => {
    expect(readConsorzioPricing({ examFee: 70, examFeeTheory: 35 }).examFeeTheory).toBe(35);
    expect(readConsorzioPricing({ examFee: 70 }).examFeeTheory).toBeNull();
  });
});
