import { reviewRows } from "@/lib/aula/live-review";

const people = [
  { participantId: "p1", name: "Marco" },
  { participantId: "p2", name: "Anna" },
  { participantId: "p3", name: "Davide" },
  { participantId: "p4", name: "Bianca" },
];
const byId = new Map([
  ["q1", { questionText: "Prima", correctAnswer: true }],
  ["q2", { questionText: "Seconda", correctAnswer: false }],
  ["q3", { questionText: "Terza", correctAnswer: true }],
]);

describe("reviewRows (REG-982 fase 5)", () => {
  it("mette prima la più sbagliata; le vuote contano come errori ma non come scelta sbagliata", () => {
    const rows = reviewRows(
      ["q1", "q2", "q3"],
      byId,
      {
        q1: { p1: true, p2: true, p3: true, p4: true },
        q2: { p1: true, p2: false }, // p1 sbaglia, p3 e p4 non rispondono
        q3: { p1: false, p2: true, p3: true, p4: true },
      },
      people,
    );
    expect(rows.map((r) => r.n)).toEqual([2, 3, 1]);
    expect(rows[0]).toMatchObject({ id: "q2", pct: 25, wrong: ["Bianca", "Davide", "Marco"], wrongChoice: 1 });
    expect(rows[1]).toMatchObject({ pct: 75, wrong: ["Marco"], wrongChoice: 1 });
    expect(rows[2]).toMatchObject({ pct: 100, wrong: [], wrongChoice: 0 });
  });

  it("a pari merito tiene l'ordine del quiz", () => {
    const rows = reviewRows(["q3", "q1"], byId, { q1: { p1: false }, q3: { p1: false } }, people.slice(0, 1));
    expect(rows.map((r) => r.id)).toEqual(["q3", "q1"]);
  });
});
