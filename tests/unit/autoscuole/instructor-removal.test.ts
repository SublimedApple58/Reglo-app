import {
  instructorRemovalAppointmentsWhere,
  removalImpactText,
  splitRemovalImpact,
} from "@/lib/autoscuole/instructor-removal-impact";
import { ownerHoursInstructorsWhere } from "@/lib/autoscuole/instructor-hours-scope";

describe("REG-1012 eliminazione istruttore: testo del dialogo", () => {
  it("niente da annullare → testo di sempre", () => {
    expect(removalImpactText({ lessons: 0, exams: 0 })).toBeNull();
  });
  it("guide ed esami: conteggio, avviso e consiglio", () => {
    expect(removalImpactText({ lessons: 12, exams: 2 })).toBe(
      "Ha 12 guide e 2 esami in programma: verranno annullati e gli allievi riceveranno un avviso. Per evitarlo, prima spostali su un altro istruttore dall'agenda.",
    );
  });
  it("singolare e femminile", () => {
    expect(removalImpactText({ lessons: 1, exams: 0 })).toBe(
      "Ha 1 guida in programma: verrà annullata e l'allievo riceverà un avviso. Per evitarlo, prima spostala su un altro istruttore dall'agenda.",
    );
    expect(removalImpactText({ lessons: 3, exams: 0 })).toContain("3 guide in programma: verranno annullate");
    expect(removalImpactText({ lessons: 0, exams: 1 })).toContain("1 esame in programma: verrà annullato");
  });
  it("esami contati a parte", () => {
    expect(splitRemovalImpact(["guida", "esame", null, "esame_teoria"])).toEqual({ lessons: 2, exams: 2 });
  });
  it("seleziona solo guide future ancora attive dell'istruttore", () => {
    const now = new Date("2026-12-30T10:00:00Z");
    expect(instructorRemovalAppointmentsWhere("c1", "i1", now)).toEqual({
      companyId: "c1",
      instructorId: "i1",
      startsAt: { gt: now },
      status: { in: ["scheduled", "confirmed", "checked_in"] },
    });
  });
});

describe("REG-1012 Ore guida: istruttori eliminati o disattivati", () => {
  it("include chi ha ore nel periodo, oltre allo staff attivo", () => {
    const start = new Date("2026-12-01T00:00:00Z");
    const end = new Date("2027-01-01T00:00:00Z");
    const where = ownerHoursInstructorsWhere({ companyId: "c1", start, end });
    expect(where.companyId).toBe("c1");
    const or = where.OR as Record<string, unknown>[];
    expect(or[0]).toMatchObject({ status: "active", userId: { not: null } });
    const counted = {
      companyId: "c1",
      status: { in: ["completed", "checked_in", "no_show"] },
      startsAt: { gte: start, lt: end },
    };
    expect(or[1]).toMatchObject({ appointments: { some: counted } });
    expect(or[2]).toMatchObject({ coAppointments: { some: { appointment: counted } } });
    // Nessun filtro su stato o utente fuori dal ramo «staff attivo».
    expect(where).not.toHaveProperty("status");
  });
});
