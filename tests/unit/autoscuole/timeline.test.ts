import { composeTimeline, orderTimeline, type ExamRow, type TimelineInput } from "@/lib/autoscuole/timeline";

jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({ getCachedCompanyServiceLimits: jest.fn() }));

const d = (s: string) => new Date(s);
const exam = (id: string, type: "esame" | "esame_teoria", at: string, outcome: string | null, endsAt: string | null = at): ExamRow => ({
  id, type, status: "scheduled", startsAt: d(at), endsAt: endsAt ? d(endsAt) : null, cancelledAt: null, examOutcome: outcome, examOutcomeAt: null, location: { name: "Motorizzazione di Torino" },
});
const lesson = (id: string, at: string, status = "completed") => ({ id, startsAt: d(at), endsAt: new Date(d(at).getTime() + 60 * 60000), status, instructor: { name: "Luca Bianchi" } });

const base = (over: Partial<TimelineInput> = {}): TimelineInput => ({
  now: d("2026-12-27T10:00:00Z"),
  viewer: "student",
  schoolName: "Autoscuola Reglo",
  enrolledAt: d("2026-09-14T00:00:00Z"),
  dossier: { approvedAt: d("2026-10-12T00:00:00Z") },
  theoryAttendance: [],
  exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g1", "esame", "2027-01-14T08:30:00Z", null)],
  lessons: ["2026-12-01T14:00:00Z", "2026-12-03T14:00:00Z", "2026-12-05T14:00:00Z", "2026-12-08T14:00:00Z", "2026-12-10T14:00:00Z", "2026-12-21T14:00:00Z"].map((at, i) => lesson(`l${i}`, at)),
  pinkSheet: { issuedAt: null, expiresAt: d("2027-11-26T00:00:00Z") },
  examReady: { at: d("2026-12-22T09:00:00Z"), byName: "Luca Bianchi" },
  obtainedAt: null,
  ...over,
});
const kinds = (input: TimelineInput) => orderTimeline(composeTimeline(input)).map((i) => `${i.kind}:${i.state}`);

describe("timeline", () => {
  it("allievo in pratica: ordine della spec, una sola next (l'esame di guida fissato)", () => {
    expect(kinds(base())).toEqual([
      "enrollment:done", "dossier_complete:done", "theory_exam:done", "pink_sheet:done", "first_lesson:done", "required_lessons:done", "driving_exam:next", "license:upcoming",
    ]);
    const items = orderTimeline(composeTimeline(base()));
    expect(items.find((i) => i.kind === "license")?.deadline).toBe("2027-11-26T00:00:00.000Z");
    expect(items.find((i) => i.kind === "required_lessons")?.count).toEqual({ done: 6, total: 6 });
  });

  it("stesso giorno: prima l'esame di teoria, poi il foglio rosa", () => {
    const items = orderTimeline(composeTimeline(base({ pinkSheet: { issuedAt: d("2026-11-26T00:00:00Z"), expiresAt: null } })));
    const i = items.findIndex((x) => x.kind === "theory_exam");
    expect(items[i + 1].kind).toBe("pink_sheet");
  });

  it("bocciato: tentativo 1 fatto e respinto, tentativo 2 senza data è la next", () => {
    const items = orderTimeline(composeTimeline(base({ exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g1", "esame", "2026-12-20T08:30:00Z", "respinto")] })));
    const driving = items.filter((i) => i.kind === "driving_exam");
    expect(driving.map((i) => [i.attempt, i.outcome ?? null, i.state])).toEqual([[1, "failed", "done"], [2, null, "next"]]);
  });

  it("patentato: tutto fatto, nessuna next", () => {
    const items = orderTimeline(composeTimeline(base({ exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g1", "esame", "2026-12-20T08:30:00Z", "idoneo")], obtainedAt: d("2026-12-20T08:30:00Z") })));
    expect(items.every((i) => i.state === "done")).toBe(true);
  });

  it("«pronto per l'esame di guida» solo allo staff, con chi l'ha segnato", () => {
    expect(kinds(base())).not.toContain("driving_ready:done");
    const staff = orderTimeline(composeTimeline(base({ viewer: "staff" })));
    expect(staff.find((i) => i.kind === "driving_ready")?.markedBy?.name).toBe("Luca Bianchi");
  });

  it("esame senza ora: timeTbd", () => {
    const items = orderTimeline(composeTimeline(base({ exams: [exam("t1", "esame_teoria", "2027-01-10T00:00:00Z", null, null)], lessons: [], pinkSheet: { issuedAt: null, expiresAt: null } })));
    expect(items.find((i) => i.kind === "theory_exam")).toMatchObject({ timeTbd: true, state: "next" });
  });

  it("esami vecchi senza esito: resta solo l'ultimo; l'iscrizione mai dopo la prima guida", () => {
    const items = orderTimeline(composeTimeline(base({
      enrolledAt: d("2026-12-02T00:00:00Z"),
      exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g0", "esame", "2026-07-14T08:30:00Z", null), exam("g1", "esame", "2027-01-14T08:30:00Z", null)],
    })));
    expect(items.filter((i) => i.kind === "driving_exam").map((i) => i.ref?.id)).toEqual(["g1"]);
    expect(items[0].kind).toBe("enrollment");
  });
});
