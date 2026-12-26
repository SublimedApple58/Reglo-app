import { computeExamMirror } from "@/lib/autoscuole/case-exam-sync";
import { studentExamsOverview } from "@/lib/autoscuole/student-exams";

const now = new Date("2026-12-26T10:00:00Z");
const row = (type: string, iso: string, extra: Partial<{ status: string; examOutcome: string | null }> = {}) => ({
  type,
  status: extra.status ?? "scheduled",
  startsAt: new Date(iso),
  examOutcome: extra.examOutcome ?? null,
});

describe("REG-1005: specchio delle date d'esame", () => {
  it("prende il prossimo esame non annullato per tipo", () => {
    const m = computeExamMirror(
      [
        row("esame_teoria", "2027-01-14T00:00:00Z"),
        row("esame_teoria", "2027-01-10T00:00:00Z", { status: "cancelled" }),
        row("esame", "2027-03-01T09:00:00Z"),
      ],
      now,
      null,
    );
    expect(m.theoryExamAt?.toISOString()).toBe("2027-01-14T00:00:00.000Z");
    expect(m.drivingExamAt?.toISOString()).toBe("2027-03-01T09:00:00.000Z");
  });

  it("senza esami futuri resta l'ultimo passato; senza esami del tipo non tocca", () => {
    const m = computeExamMirror([row("esame_teoria", "2026-10-01T00:00:00Z")], now, null);
    expect(m.theoryExamAt?.toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(m.drivingExamAt).toBeUndefined();
  });

  it("solo annullati → null (la data non vale più)", () => {
    const m = computeExamMirror(
      [row("esame", "2027-01-01T00:00:00Z", { status: "cancelled" })],
      now,
      null,
    );
    expect(m.drivingExamAt).toBeNull();
  });

  it("tentativi: righe con esito dentro il percorso aperto", () => {
    const m = computeExamMirror(
      [
        row("esame_teoria", "2026-01-01T00:00:00Z", { examOutcome: "respinto" }),
        row("esame_teoria", "2026-06-01T00:00:00Z", { examOutcome: "assente" }),
        row("esame_teoria", "2026-07-01T00:00:00Z", { examOutcome: "idoneo" }),
        row("esame", "2026-11-01T00:00:00Z", { examOutcome: "respinto" }),
      ],
      now,
      new Date("2026-03-01T00:00:00Z"),
    );
    expect(m.theoryAttempts).toBe(2);
    expect(m.drivingAttempts).toBe(1);
  });
});

describe("REG-1005: esami dell'allievo per tipo", () => {
  it("prossimo per tipo, esiti con tentativo", () => {
    const base = { status: "scheduled", endsAt: null, cancelledAt: null, examOutcomeAt: null };
    const o = studentExamsOverview(
      [
        { ...base, id: "a", type: "esame_teoria", startsAt: new Date("2026-11-01T09:00:00Z"), examOutcome: "respinto" },
        { ...base, id: "b", type: "esame_teoria", startsAt: new Date("2027-01-14T00:00:00Z"), examOutcome: null },
        { ...base, id: "c", type: "guida", startsAt: new Date("2027-01-02T00:00:00Z"), examOutcome: null },
      ],
      now,
    );
    expect(o.nextTheoryExam?.appointmentId).toBe("b");
    expect(o.nextTheoryExam?.endsAt).toBeNull();
    expect(o.nextDrivingExam).toBeNull();
    expect(o.examResults).toEqual([
      expect.objectContaining({ appointmentId: "a", kind: "theory", outcome: "respinto", attempt: 1 }),
    ]);
  });
});
