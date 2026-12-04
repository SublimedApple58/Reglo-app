import { ANCHOR_MAX_M, passageNear, passageTimeMs } from "@/lib/autoscuole/road/marker-extent";

// Strada dritta verso est: un punto ogni ~10 m, uno al secondo.
const LAT = 42.66;
const STEP = 10 / (111_320 * Math.cos((LAT * Math.PI) / 180));
const line = (n: number, t0 = 0) =>
  Array.from({ length: n }, (_, i) => [LAT, 13.7 + i * STEP, t0 + i * 1000] as [number, number, number]);

describe("REG-832 — ora di una segnalazione aggiunta a guida finita", () => {
  it("è l'ora del passaggio più vicino, interpolata fra due punti", () => {
    const path = line(60, 1_000_000);
    expect(passageTimeMs(path, LAT, 13.7 + 30 * STEP)).toBeCloseTo(1_030_000, -2);
    expect(passageTimeMs(path, LAT, 13.7 + 30.5 * STEP)).toBeCloseTo(1_030_500, -2);
  });

  it("un punto di lato alla strada prende l'ora del tratto di fianco", () => {
    const path = line(60, 0);
    const side = LAT + 30 / 111_320; // 30 m a nord
    expect(passageTimeMs(path, side, 13.7 + 12 * STEP)).toBeCloseTo(12_000, -2);
  });

  it("strada fatta due volte: vale il primo passaggio", () => {
    const out = line(40, 0);
    const back = [...line(40, 0)].reverse().map((p, i) => [p[0], p[1], 40_000 + i * 1000] as [number, number, number]);
    expect(passageTimeMs([...out, ...back], LAT, 13.7 + 10 * STEP)).toBeCloseTo(10_000, -2);
  });

  it("senza ore o con meno di due punti non c'è un'ora", () => {
    expect(passageTimeMs([[LAT, 13.7]], LAT, 13.7)).toBeNull();
    expect(passageTimeMs([[LAT, 13.7], [LAT, 13.701]], LAT, 13.7)).toBeNull();
    expect(passageTimeMs([], LAT, 13.7)).toBeNull();
  });
});

describe("REG-834 — il mirino del web: ora e distanza dal percorso", () => {
  it("dà la stessa ora del server e la distanza dalla strada fatta", () => {
    const path = line(60, 1_000_000);
    const side = LAT + 30 / 111_320; // 30 m a nord
    const near = passageNear(path, side, 13.7 + 12 * STEP)!;
    expect(near.ms).toBe(passageTimeMs(path, side, 13.7 + 12 * STEP));
    expect(near.off).toBeGreaterThan(28);
    expect(near.off).toBeLessThan(ANCHOR_MAX_M);
  });

  it("lontano dal percorso la distanza supera la soglia", () => {
    const far = LAT + 120 / 111_320;
    expect(passageNear(line(60), far, 13.7 + 12 * STEP)!.off).toBeGreaterThan(ANCHOR_MAX_M);
  });

  it("senza ore non c'è un passaggio", () => {
    expect(passageNear([[LAT, 13.7], [LAT, 13.701]], LAT, 13.7)).toBeNull();
  });
});
