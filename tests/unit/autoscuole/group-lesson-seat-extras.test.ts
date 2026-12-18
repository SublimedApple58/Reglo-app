import {
  groupSeatEvaluations,
  seatOutcomeFields,
} from "@/lib/autoscuole/group-lesson-seat-extras";

const row = (appointmentId: string, score: number | null, scaleMax = 5, notApplicable = false) => ({
  appointmentId,
  score,
  notApplicable,
  item: { scaleMax },
});

describe("guida di gruppo — pagellino per posto", () => {
  it("raggruppa le righe per posto e calcola la media", () => {
    const map = groupSeatEvaluations([row("a", 4), row("b", 2), row("a", 5), row("a", 3)]);
    expect(map.get("a")).toEqual({ ratedCount: 3, average: 4, scaleMax: 5 });
    expect(map.get("b")).toEqual({ ratedCount: 1, average: 2, scaleMax: 5 });
  });

  it("lascia fuori dalla mappa i posti senza valutazioni (→ null nella risposta)", () => {
    const map = groupSeatEvaluations([row("a", 4)]);
    expect(map.has("c")).toBe(false);
    expect(groupSeatEvaluations([]).size).toBe(0);
  });

  it("esclude le voci non valutabili da media e conteggio", () => {
    const map = groupSeatEvaluations([row("a", 4), row("a", null, 5, true)]);
    expect(map.get("a")).toEqual({ ratedCount: 1, average: 4, scaleMax: 5 });
  });

  it("tutte non valutabili: pagellino presente senza voto", () => {
    const map = groupSeatEvaluations([row("a", null, 5, true)]);
    expect(map.get("a")).toEqual({ ratedCount: 0, average: null, scaleMax: null });
  });

  it("scale miste: niente media, solo conteggio", () => {
    const map = groupSeatEvaluations([row("a", 3, 3), row("a", 5, 5)]);
    expect(map.get("a")).toEqual({ ratedCount: 2, average: null, scaleMax: null });
  });
});

describe("guida di gruppo — chi ha segnato la presenza", () => {
  const names = new Map([["u1", "Mario Rossi"]]);

  it("riporta nome e data come la guida singola", () => {
    expect(
      seatOutcomeFields({ outcomeByUserId: "u1", outcomeAt: new Date("2026-12-18T10:30:00.000Z") }, names),
    ).toEqual({ outcomeBy: { name: "Mario Rossi" }, outcomeAt: "2026-12-18T10:30:00.000Z" });
  });

  it("nome sconosciuto: outcomeBy con name null", () => {
    expect(seatOutcomeFields({ outcomeByUserId: "u9", outcomeAt: null }, names)).toEqual({
      outcomeBy: { name: null },
      outcomeAt: null,
    });
  });

  it("presenza mai segnata: entrambi null", () => {
    expect(seatOutcomeFields({ outcomeByUserId: null, outcomeAt: null }, names)).toEqual({
      outcomeBy: null,
      outcomeAt: null,
    });
  });
});
