import { composeTimeline, orderTimeline, type ExamRow, type TimelineInput } from "@/lib/autoscuole/timeline";

jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({ getCachedCompanyServiceLimits: jest.fn() }));

const d = (s: string) => new Date(s);
const exam = (id: string, type: "esame" | "esame_teoria", at: string, outcome: string | null, endsAt: string | null = at): ExamRow => ({
  id, type, status: "scheduled", startsAt: d(at), endsAt: endsAt ? d(endsAt) : null, cancelledAt: null, examOutcome: outcome, examOutcomeAt: null, location: { name: "Motorizzazione di Torino" },
});
const lesson = (id: string, at: string, status = "completed") => ({ id, startsAt: d(at), endsAt: new Date(d(at).getTime() + 60 * 60000), status, instructor: { name: "Luca Bianchi" } });
const lessons = (dates: string[]) => dates.map((at, i) => lesson(`l${i}`, at));
const complete = { complete: true, missingCount: 0, completedAt: d("2026-10-12T00:00:00Z") };
const missing6 = { complete: false, missingCount: 6, completedAt: null };

/** A2: percorso completo con noi, in pratica, esame di guida fissato. */
const base = (over: Partial<TimelineInput> = {}): TimelineInput => ({
  now: d("2026-12-27T10:00:00Z"),
  viewer: "student",
  schoolName: "Autoscuola Reglo",
  enrolledAt: d("2026-09-14T00:00:00Z"),
  dossier: complete,
  studentPhase: "PRATICA",
  theoryPhaseEnabled: true,
  theoryAttendance: [d("2026-10-20T16:00:00Z"), d("2026-11-03T16:00:00Z")],
  exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g1", "esame", "2027-01-14T08:30:00Z", null)],
  lessons: lessons(["2026-12-01T14:00:00Z", "2026-12-03T14:00:00Z", "2026-12-05T14:00:00Z", "2026-12-08T14:00:00Z", "2026-12-10T14:00:00Z", "2026-12-21T14:00:00Z"]),
  pinkSheet: { issuedAt: null, expiresAt: d("2027-11-26T00:00:00Z") },
  examReady: { at: d("2026-12-22T09:00:00Z"), byName: "Luca Bianchi" },
  obtainedAt: null,
  ...over,
});
const ordered = (input: TimelineInput) => orderTimeline(composeTimeline(input));
const kinds = (input: TimelineInput) => ordered(input).map((i) => `${i.kind}:${i.state}`);

describe("timeline — casi reali (piano 006)", () => {
  it("A. a metà teoria: la prossima sono le lezioni di teoria", () => {
    expect(kinds(base({ studentPhase: "TEORIA", exams: [], lessons: [], pinkSheet: { issuedAt: null, expiresAt: null } }))).toEqual([
      "enrollment:done", "dossier_complete:done", "theory_lessons:next", "theory_exam:upcoming", "pink_sheet:upcoming",
      "driving_lessons:upcoming", "driving_exam:upcoming", "license:upcoming",
    ]);
  });

  it("A2. in pratica: tutto fatto fino alle guide, la prossima è l'esame di guida", () => {
    expect(kinds(base())).toEqual([
      "enrollment:done", "dossier_complete:done", "theory_lessons:done", "theory_exam:done", "pink_sheet:done",
      "driving_lessons:done", "driving_exam:next", "license:upcoming",
    ]);
    const items = ordered(base());
    expect(items.find((i) => i.kind === "driving_lessons")).toMatchObject({
      at: "2026-12-21T14:00:00.000Z", firstAt: "2026-12-01T14:00:00.000Z", count: { done: 6, total: 6 },
    });
    expect(items.find((i) => i.kind === "license")?.deadline).toBe("2027-11-26T00:00:00.000Z");
    expect(items.find((i) => i.kind === "pink_sheet")?.at).toBe("2026-11-26T08:00:00.000Z");
  });

  it("B. via dato a fascicolo incompleto, niente di fatto dopo: il fascicolo è la prossima", () => {
    const items = ordered(base({ dossier: missing6, studentPhase: "TEORIA", theoryAttendance: [], exams: [], lessons: [], pinkSheet: { issuedAt: null, expiresAt: null } }));
    expect(items.map((i) => `${i.kind}:${i.state}`)).toEqual([
      "enrollment:done", "dossier_complete:next", "theory_exam:upcoming", "pink_sheet:upcoming", "driving_lessons:upcoming", "driving_exam:upcoming", "license:upcoming",
    ]);
    expect(items[1]).toMatchObject({ missingCount: 6, at: null });
  });

  it("B. il via non basta: senza completezza la tappa non è fatta", () => {
    const items = ordered(base({ dossier: missing6 }));
    expect(items.find((i) => i.kind === "dossier_complete")?.state).toBe("incomplete");
  });

  it("C. parte dalla pratica: foglio rosa «già preso», teoria nascosta, prossima la prima guida prenotata", () => {
    const items = ordered(base({
      theoryAttendance: [], exams: [], pinkSheet: { issuedAt: null, expiresAt: null }, examReady: null,
      lessons: [lesson("b1", "2027-01-02T09:00:00Z", "scheduled")],
    }));
    expect(items.map((i) => `${i.kind}:${i.state}`)).toEqual([
      "enrollment:done", "dossier_complete:done", "pink_sheet:done", "driving_lessons:next", "driving_exam:upcoming", "license:upcoming",
    ]);
    expect(items.find((i) => i.kind === "pink_sheet")).toMatchObject({ at: null, beforeReglo: true });
    expect(items.find((i) => i.kind === "driving_lessons")).toMatchObject({
      firstAt: "2027-01-02T09:00:00.000Z", ref: { type: "lesson", id: "b1" }, count: { done: 0, total: 0 },
    });
  });

  it("C. con la data del foglio rosa scritta dalla segreteria la tappa la porta", () => {
    const items = ordered(base({ theoryAttendance: [], exams: [], pinkSheet: { issuedAt: d("2026-06-10T00:00:00Z"), expiresAt: null } }));
    expect(items.find((i) => i.kind === "pink_sheet")).toMatchObject({ at: "2026-06-10T00:00:00.000Z", state: "done" });
    expect(items.some((i) => i.kind.startsWith("theory"))).toBe(false);
  });

  it("D. esame di guida fissato dopo poche guide: Guide fatta, esame prossima, nessun conto delle ore", () => {
    const items = ordered(base({ lessons: lessons(["2026-12-01T14:00:00Z", "2026-12-03T14:00:00Z"]) }));
    expect(items.map((i) => `${i.kind}:${i.state}`).slice(-3)).toEqual(["driving_lessons:done", "driving_exam:next", "license:upcoming"]);
    expect(items.find((i) => i.kind === "driving_lessons")?.count).toEqual({ done: 2, total: 2 });
  });

  it("E/F. senza Gestionale o già iscritto non attivato (dossier null): niente tappa del fascicolo", () => {
    expect(kinds(base({ dossier: null }))).not.toContain("dossier_complete:done");
    expect(ordered(base({ dossier: null })).some((i) => i.kind === "dossier_complete")).toBe(false);
  });

  it("G. in attesa del via: fascicolo prossima, teoria solo con la fase Teoria accesa", () => {
    const awaiting = { dossier: missing6, studentPhase: "AWAITING" as const, theoryAttendance: [], exams: [], lessons: [], pinkSheet: { issuedAt: null, expiresAt: null }, examReady: null };
    expect(kinds(base(awaiting))).toEqual([
      "enrollment:done", "dossier_complete:next", "theory_exam:upcoming", "pink_sheet:upcoming", "driving_lessons:upcoming", "driving_exam:upcoming", "license:upcoming",
    ]);
    expect(kinds(base({ ...awaiting, theoryPhaseEnabled: false }))).not.toContain("theory_exam:upcoming");
  });

  it("H. bocciato: tentativo 1 fatto e respinto, tentativo 2 senza data è la prossima", () => {
    const items = ordered(base({ exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g1", "esame", "2026-12-20T08:30:00Z", "respinto")] }));
    const driving = items.filter((i) => i.kind === "driving_exam");
    expect(driving.map((i) => [i.attempt, i.outcome ?? null, i.state])).toEqual([[1, "failed", "done"], [2, null, "next"]]);
  });

  it("I. patentato: tutto fatto, nessuna prossima", () => {
    const items = ordered(base({
      studentPhase: "PATENTATO",
      exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g1", "esame", "2026-12-20T08:30:00Z", "idoneo")],
      obtainedAt: d("2026-12-20T08:30:00Z"),
    }));
    expect(items.every((i) => i.state === "done")).toBe(true);
    expect(items[items.length - 1]).toMatchObject({ kind: "license", at: "2026-12-20T08:30:00.000Z" });
  });

  it("allievo18 (B + C + D): fascicolo incompleto al suo posto, prossima l'esame di guida del 14/1", () => {
    const items = ordered(base({
      enrolledAt: d("2026-06-24T00:00:00Z"),
      dossier: missing6,
      theoryAttendance: [],
      exams: [exam("g1", "esame", "2027-01-14T08:30:00Z", null)],
      lessons: lessons(["2026-06-23T14:00:00Z", "2026-07-02T14:00:00Z", "2026-07-20T14:00:00Z", "2026-08-05T14:00:00Z", "2026-09-10T14:00:00Z",
        "2026-09-24T14:00:00Z", "2026-10-08T14:00:00Z", "2026-10-22T14:00:00Z", "2026-11-10T14:00:00Z"]),
      pinkSheet: { issuedAt: null, expiresAt: null },
      examReady: null,
    }));
    expect(items.map((i) => `${i.kind}:${i.state}`)).toEqual([
      "enrollment:done", "dossier_complete:incomplete", "pink_sheet:done", "driving_lessons:done", "driving_exam:next", "license:upcoming",
    ]);
    expect(items[0].at).toBe("2026-06-23T14:00:00.000Z"); // mai dopo la prima guida
    expect(items[1]).toMatchObject({ missingCount: 6, at: null });
    expect(items[3]).toMatchObject({ at: "2026-11-10T14:00:00.000Z", firstAt: "2026-06-23T14:00:00.000Z", count: { done: 9, total: 9 } });
    expect(items[4]).toMatchObject({ at: "2027-01-14T08:30:00.000Z", attempt: 1 });
  });
});

describe("timeline — regole", () => {
  it("bocciato e altre guide dopo: le Guide restano prima del primo esame", () => {
    const items = ordered(base({
      exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g1", "esame", "2026-12-04T08:30:00Z", "respinto")],
    }));
    expect(items.map((i) => `${i.kind}:${i.state}`).slice(-4)).toEqual(["driving_lessons:done", "driving_exam:done", "driving_exam:next", "license:upcoming"]);
  });

  it("le tappe da fare seguono la pratica: un esame con la data non scavalca quelle senza", () => {
    const items = ordered(base({ studentPhase: "TEORIA", theoryAttendance: [], lessons: [], exams: [exam("g1", "esame", "2027-01-14T08:30:00Z", null)], pinkSheet: { issuedAt: null, expiresAt: null } }));
    expect(items.map((i) => i.kind)).toEqual(["enrollment", "dossier_complete", "theory_exam", "pink_sheet", "driving_lessons", "driving_exam", "license"]);
  });

  it("fascicolo completato dopo la prima guida: sta alla sua data", () => {
    const items = ordered(base({ dossier: { complete: true, missingCount: 0, completedAt: d("2026-12-04T00:00:00Z") }, theoryAttendance: [], exams: [], pinkSheet: { issuedAt: null, expiresAt: null } }));
    expect(items.map((i) => i.kind).slice(0, 4)).toEqual(["enrollment", "pink_sheet", "driving_lessons", "dossier_complete"]);
  });

  it("presenze in Aula ma già in pratica senza esame registrato: teoria fatta prima di Reglo, nessuna next indietro", () => {
    const items = ordered(base({ exams: [exam("g1", "esame", "2027-01-14T08:30:00Z", null)] }));
    expect(items.find((i) => i.kind === "theory_exam")).toMatchObject({ state: "done", beforeReglo: true });
    expect(items.find((i) => i.state === "next")?.kind).toBe("driving_exam");
  });

  it("stesso giorno: prima l'esame di teoria, poi il foglio rosa", () => {
    const items = ordered(base({ pinkSheet: { issuedAt: d("2026-11-26T00:00:00Z"), expiresAt: null } }));
    const i = items.findIndex((x) => x.kind === "theory_exam");
    expect(items[i + 1].kind).toBe("pink_sheet");
  });

  it("«pronto per l'esame di guida» solo allo staff, con chi l'ha segnato", () => {
    expect(kinds(base())).not.toContain("driving_ready:done");
    expect(ordered(base({ viewer: "staff" })).find((i) => i.kind === "driving_ready")?.markedBy?.name).toBe("Luca Bianchi");
  });

  it("esame senza ora: timeTbd", () => {
    const items = ordered(base({ studentPhase: "TEORIA", theoryAttendance: [], exams: [exam("t1", "esame_teoria", "2027-01-10T00:00:00Z", null, null)], lessons: [], pinkSheet: { issuedAt: null, expiresAt: null } }));
    expect(items.find((i) => i.kind === "theory_exam")).toMatchObject({ timeTbd: true, state: "next" });
  });

  it("esami vecchi senza esito: resta solo l'ultimo; l'iscrizione mai dopo la prima guida", () => {
    const items = ordered(base({
      enrolledAt: d("2026-12-02T00:00:00Z"),
      exams: [exam("t1", "esame_teoria", "2026-11-26T08:00:00Z", "idoneo"), exam("g0", "esame", "2026-07-14T08:30:00Z", null), exam("g1", "esame", "2027-01-14T08:30:00Z", null)],
    }));
    expect(items.filter((i) => i.kind === "driving_exam").map((i) => i.ref?.id)).toEqual(["g1"]);
    expect(items[0].kind).toBe("enrollment");
  });
});

describe("buildStudentTimeline — presenze di teoria (REG-1010)", () => {
  it("conta solo le presenze di lezioni già finite", async () => {
    const { buildStudentTimeline } = await import("@/lib/autoscuole/timeline");
    const { getCachedCompanyServiceLimits } = await import("@/lib/autoscuole/cached-service");
    (getCachedCompanyServiceLimits as jest.Mock).mockResolvedValue({ phasesEnabled: ["TEORIA"] });
    const now = d("2026-12-27T10:00:00Z");
    const findAttendance = jest.fn().mockResolvedValue([{ block: { startsAt: d("2026-12-20T16:00:00Z") } }]);
    const fake = {
      companyMember: { findFirst: jest.fn().mockResolvedValue({ createdAt: d("2026-09-14T00:00:00Z"), dossierActivatedAt: null, dossierRevokedAt: null, studentPhase: "TEORIA", examReady: false, examReadyAt: null, examReadyBy: null, licenseCategory: "B", transmission: null }) },
      company: { findUnique: jest.fn().mockResolvedValue({ name: "Autoscuola Reglo" }) },
      autoscuolaLicensePath: { findMany: jest.fn().mockResolvedValue([]) },
      autoscuolaCase: { findMany: jest.fn().mockResolvedValue([]) },
      autoscuolaAppointment: { findMany: jest.fn().mockResolvedValue([]) },
      autoscuolaTheoryAttendance: { findMany: findAttendance },
    };
    const res = await buildStudentTimeline("c1", "s1", { viewer: "student", now, prisma: fake as never });
    expect(findAttendance.mock.calls[0][0].where).toEqual({ companyId: "c1", studentId: "s1", status: "present", block: { endsAt: { lt: now } } });
    const theory = res?.paths[0].items.find((i) => i.kind === "theory_lessons");
    expect(theory?.count).toEqual({ done: 1, total: 1 });
  });
});
