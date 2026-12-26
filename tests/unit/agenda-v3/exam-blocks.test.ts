/**
 * REG-1005 — esami nella griglia dell'Agenda v3: la teoria ha il suo titolo e
 * il segno, non si fonde con la guida alla stessa ora e, senza accompagnatore,
 * va nella colonna «Senza accompagnatore».
 */
import { buildWeekModel, NO_INSTRUCTOR_COLUMN, NO_INSTRUCTOR_LABEL } from "@/components/agenda-v3/model";

const monday = new Date(2027, 0, 11);
const at = (h: number) => new Date(2027, 0, 11, h, 0).toISOString();
const exam = (id: string, type: string, instructor: { id: string; name: string } | null, studentId = `s-${id}`) => ({
  id,
  type,
  status: "scheduled",
  startsAt: at(10),
  endsAt: at(11),
  student: { id: studentId, firstName: "Allievo", lastName: id },
  instructor,
  coInstructors: [],
  vehicle: null,
  notes: null,
});

function model(appointments: unknown[]) {
  const boot = {
    appointments,
    students: [],
    instructors: [{ id: "i1", name: "Chiara Marini" }],
    vehicles: [],
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return buildWeekModel({ boot, availability: [] } as any, monday, null, "first_last" as any, new Set());
}

describe("esami in Agenda v3", () => {
  it("teoria e guida alla stessa ora con lo stesso istruttore restano due blocchi", () => {
    const m = model([exam("a", "esame", { id: "i1", name: "Chiara Marini" }), exam("b", "esame_teoria", { id: "i1", name: "Chiara Marini" })]);
    const blocks = m.cells.get("i1|2027-01-11") ?? [];
    expect(blocks).toHaveLength(2);
    const theory = blocks.find((b) => b.examKind === "theory");
    const driving = blocks.find((b) => b.examKind === "driving");
    expect(theory?.title).toBe("Esame teoria");
    expect(theory?.titleShort).toBe("Es. teoria");
    expect(driving?.title).toBe("Esame guida");
  });

  it("l'esame senza istruttore, di teoria o di guida, va nella colonna «Senza istruttore», per prima", () => {
    const m = model([exam("c", "esame_teoria", null), exam("d", "esame", null)]);
    expect(m.cells.get(`${NO_INSTRUCTOR_COLUMN}|2027-01-11`)).toHaveLength(2);
    expect(m.columns[0]).toEqual({ id: NO_INSTRUCTOR_COLUMN, name: NO_INSTRUCTOR_LABEL, color: null });
  });

  it("senza esami orfani la colonna non c'è", () => {
    const m = model([exam("d", "esame_teoria", { id: "i1", name: "Chiara Marini" })]);
    expect(m.columns.some((c) => c.id === NO_INSTRUCTOR_COLUMN)).toBe(false);
  });
});
