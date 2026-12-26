/**
 * REG-1005 — esami nella griglia dell'Agenda v3: la teoria ha il suo titolo e
 * il segno, non si fonde con la guida alla stessa ora e, senza accompagnatore,
 * è un impegno: sta nell'agenda «Impegni», non fra gli istruttori. I conflitti
 * con le guide dello stesso allievo diventano un avviso su entrambi i blocchi.
 */
import { buildWeekModel, COMMITMENTS_COLUMN, type AgendaMode } from "@/components/agenda-v3/model";

const monday = new Date(2027, 0, 11);
const at = (h: number) => new Date(2027, 0, 11, h, 0).toISOString();
const exam = (id: string, type: string, instructor: { id: string; name: string } | null, studentId = `s-${id}`, h = 10) => ({
  id,
  type,
  status: "scheduled",
  startsAt: at(h),
  endsAt: at(h + 1),
  student: { id: studentId, firstName: "Allievo", lastName: id },
  instructor,
  coInstructors: [],
  vehicle: null,
  notes: null,
});

const lesson = (id: string, studentId: string, from: number, to: number) => ({
  id,
  type: "guida",
  status: "scheduled",
  startsAt: new Date(2027, 0, 11, Math.floor(from), (from % 1) * 60).toISOString(),
  endsAt: new Date(2027, 0, 11, Math.floor(to), (to % 1) * 60).toISOString(),
  student: { id: studentId, firstName: "Antonio", lastName: "Sala" },
  instructor: { id: "i1", name: "Chiara Marini" },
  coInstructors: [],
  vehicle: null,
  notes: null,
});

function model(appointments: unknown[], mode: AgendaMode = "instructors") {
  const boot = {
    appointments,
    students: [],
    instructors: [{ id: "i1", name: "Chiara Marini" }],
    vehicles: [],
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return buildWeekModel({ boot, availability: [] } as any, monday, null, "first_last" as any, new Set(), mode);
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

  it("l'esame senza istruttore, di teoria o di guida, sta nell'agenda «Impegni» e non fra gli istruttori", () => {
    const rows = [exam("c", "esame_teoria", null), exam("d", "esame", null), exam("e", "esame", { id: "i1", name: "Chiara Marini" })];
    const ins = model(rows);
    expect(ins.columns.some((c) => c.id === COMMITMENTS_COLUMN)).toBe(false);
    expect(ins.cells.get("i1|2027-01-11")).toHaveLength(1);
    const imp = model(rows, "commitments");
    expect(imp.columns).toEqual([{ id: COMMITMENTS_COLUMN, name: "Impegni", color: null }]);
    expect(imp.cells.get(`${COMMITMENTS_COLUMN}|2027-01-11`)).toHaveLength(2);
    expect(imp.off).toBeNull();
  });

  it("nell'agenda «Impegni» non entrano guide né blocchi degli istruttori", () => {
    const imp = model([lesson("g", "s-x", 9, 10)], "commitments");
    expect([...imp.cells.values()].flat()).toHaveLength(0);
  });

  it("esame e guida dello stesso allievo sovrapposti: avviso su entrambi", () => {
    const rows = [exam("t", "esame_teoria", null, "s-ant", 20), lesson("g", "s-ant", 19, 20.5)];
    const block = model(rows, "commitments").cells.get(`${COMMITMENTS_COLUMN}|2027-01-11`)?.[0];
    expect(block?.warn).toBe("Antonio S. è in guida fino alle 20:30");
    const guide = model(rows).cells.get("i1|2027-01-11")?.find((b) => b.kind === "guida");
    expect(guide?.warn).toBe("All'esame di teoria alle 20:00");
  });

  it("senza sovrapposizione niente avviso", () => {
    const rows = [exam("t", "esame_teoria", null, "s-ant", 20), lesson("g", "s-ant", 18, 19)];
    expect(model(rows, "commitments").cells.get(`${COMMITMENTS_COLUMN}|2027-01-11`)?.[0].warn).toBeNull();
    expect(model(rows).cells.get("i1|2027-01-11")?.[0].warn).toBeNull();
  });
});
