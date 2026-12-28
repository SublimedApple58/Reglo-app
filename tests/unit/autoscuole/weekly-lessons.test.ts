import {
  countStudentWeeklyLessons,
  countsTowardWeeklyLimit,
  studentWeeklyUsageByWeek,
  weekBoundsRome,
  weekKeyRome,
  weeklyLimitWeeks,
  weeklyLimitCountsGroupLessons,
} from "@/lib/autoscuole/weekly-lessons";

/** REG-781: conteggio settimanale unico (solo guide di guida). REG-1007: settimana in ora italiana. */
describe("weekBoundsRome", () => {
  it("parte dal lunedì 00:00 di Roma (inverno: 23:00 UTC della domenica) e dura 7 giorni", () => {
    const { weekStart, weekEnd } = weekBoundsRome(new Date("2026-11-26T15:30:00Z")); // giovedì
    expect(weekStart.toISOString()).toBe("2026-11-22T23:00:00.000Z");
    expect(weekEnd.toISOString()).toBe("2026-11-29T23:00:00.000Z");
  });

  it("la domenica sera appartiene alla settimana iniziata il lunedì prima", () => {
    const { weekStart } = weekBoundsRome(new Date("2026-11-29T20:00:00Z")); // dom 21:00 a Roma
    expect(weekStart.toISOString()).toBe("2026-11-22T23:00:00.000Z");
  });

  it("lunedì 00:30 di Roma è già la settimana nuova (inverno)", () => {
    const at = new Date("2026-11-29T23:30:00Z"); // lun 30/11 00:30 a Roma
    expect(weekKeyRome(at)).toBe("2026-11-30");
    expect(weekBoundsRome(at).weekStart.toISOString()).toBe("2026-11-29T23:00:00.000Z");
  });

  it("lunedì 00:30 di Roma è già la settimana nuova (estate)", () => {
    const at = new Date("2026-06-28T22:30:00Z"); // lun 29/06 00:30 a Roma
    expect(weekKeyRome(at)).toBe("2026-06-29");
    expect(weekBoundsRome(at).weekStart.toISOString()).toBe("2026-06-28T22:00:00.000Z");
  });

  it("la settimana del cambio d'ora dura 167 ore (marzo)", () => {
    const { weekStart, weekEnd } = weekBoundsRome(new Date("2027-03-25T10:00:00Z"));
    expect(weekStart.toISOString()).toBe("2027-03-21T23:00:00.000Z");
    expect(weekEnd.toISOString()).toBe("2027-03-28T22:00:00.000Z");
  });
});

describe("weeklyLimitCountsGroupLessons (impostazione, default sì)", () => {
  it.each([
    [undefined, true],
    [{}, true],
    [{ weeklyLimitCountsGroupLessons: true }, true],
    [{ weeklyLimitCountsGroupLessons: false }, false],
    [{ weeklyLimitCountsGroupLessons: "no" }, true],
  ])("%j → %s", (limits, expected) => {
    expect(weeklyLimitCountsGroupLessons(limits as Record<string, unknown> | undefined)).toBe(expected);
  });
});

describe("countsTowardWeeklyLimit", () => {
  const group = { type: "group_lesson", groupLessonId: "g1" };
  it.each([
    [{ type: "guida" }, true],
    [{ type: "autostrada" }, true],
    [{ type: "esame" }, false],
    [{ type: " Esame " }, false],
    [group, true],
    [{ type: null }, true],
  ])("con le guide di gruppo che contano: %j → %s", (appointment, expected) => {
    expect(countsTowardWeeklyLimit(appointment)).toBe(expected);
  });

  it("con l'impostazione spenta il posto di gruppo non conta, l'esame mai", () => {
    expect(countsTowardWeeklyLimit(group, { includeGroupLessons: false })).toBe(false);
    expect(countsTowardWeeklyLimit({ type: "guida" }, { includeGroupLessons: false })).toBe(true);
    expect(countsTowardWeeklyLimit({ type: "esame" }, { includeGroupLessons: true })).toBe(false);
  });
});

describe("countStudentWeeklyLessons", () => {
  const makeClient = (rows: Array<{ startsAt: Date; endsAt: Date | null }>) => {
    const findMany = jest.fn().mockResolvedValue(rows);
    return { client: { autoscuolaAppointment: { findMany } } as never, findMany };
  };

  it("esclude esami e annullate, conta i posti di gruppo (default) e somma i minuti", async () => {
    const { client, findMany } = makeClient([
      { startsAt: new Date("2026-11-24T08:00:00Z"), endsAt: new Date("2026-11-24T09:00:00Z") },
      { startsAt: new Date("2026-11-25T08:00:00Z"), endsAt: new Date("2026-11-25T10:00:00Z") },
      { startsAt: new Date("2026-11-26T08:00:00Z"), endsAt: null },
    ]);

    const result = await countStudentWeeklyLessons({
      companyId: "c1",
      studentId: "s1",
      at: new Date("2026-11-26T12:00:00Z"),
      client,
    });

    expect(result).toEqual({ lessons: 3, minutes: 60 + 120 + 60 });
    const where = findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      companyId: "c1",
      studentId: "s1",
      status: { notIn: ["cancelled"] },
      NOT: { type: { in: ["esame", "esame_teoria"] } },
      startsAt: {
        gte: new Date("2026-11-22T23:00:00.000Z"),
        lt: new Date("2026-11-29T23:00:00.000Z"),
      },
    });
    expect(where.id).toBeUndefined();
    expect(where).not.toHaveProperty("groupLessonId");
  });

  it("con «Le guide di gruppo contano» spenta esclude i posti di gruppo", async () => {
    const { client, findMany } = makeClient([]);
    await countStudentWeeklyLessons({
      companyId: "c1",
      studentId: "s1",
      at: new Date("2026-11-26T12:00:00Z"),
      includeGroupLessons: false,
      client,
    });
    expect(findMany.mock.calls[0][0].where.groupLessonId).toBeNull();
  });

  it("esclude la guida che si sta spostando o scambiando", async () => {
    const { client, findMany } = makeClient([]);
    await countStudentWeeklyLessons({
      companyId: "c1",
      studentId: "s1",
      at: new Date("2026-11-26T12:00:00Z"),
      excludeAppointmentId: "a1",
      client,
    });
    expect(findMany.mock.calls[0][0].where.id).toEqual({ not: "a1" });
  });
});

/** Settimane piene per il calendario dell'app (date-availability). */
describe("studentWeeklyUsageByWeek + weeklyLimitWeeks", () => {
  const rows = [
    { startsAt: new Date("2026-11-30T09:00:00Z"), endsAt: new Date("2026-11-30T10:00:00Z") }, // lun, già fatta
    { startsAt: new Date("2026-12-02T09:45:00Z"), endsAt: new Date("2026-12-02T10:45:00Z") }, // mer
    { startsAt: new Date("2026-12-09T09:00:00Z"), endsAt: null }, // settimana dopo, senza fine = 60 min
  ];
  const client = { autoscuolaAppointment: { findMany: jest.fn().mockResolvedValue(rows) } } as never;

  it("la chiave della settimana è il lunedì di Roma", () => {
    expect(weekKeyRome(new Date("2026-12-06T22:00:00Z"))).toBe("2026-11-30"); // dom 23:00 a Roma
    expect(weekKeyRome(new Date("2026-12-06T23:00:00Z"))).toBe("2026-12-07"); // lun 00:00 a Roma
  });

  it("raggruppa per settimana e chiede settimane intere", async () => {
    const usage = await studentWeeklyUsageByWeek({
      companyId: "c1",
      studentId: "s1",
      from: new Date("2026-12-02T23:00:00Z"),
      to: new Date("2026-12-20T12:00:00Z"),
      client,
    });
    expect(usage).toEqual({
      "2026-11-30": { lessons: 2, minutes: 120 },
      "2026-12-07": { lessons: 1, minutes: 60 },
    });
    const where = (client as { autoscuolaAppointment: { findMany: jest.Mock } }).autoscuolaAppointment.findMany.mock
      .calls[0][0].where;
    expect(where.startsAt.gte.toISOString()).toBe("2026-11-29T23:00:00.000Z");
    expect(where.startsAt.lt.toISOString()).toBe("2026-12-20T23:00:00.000Z");
    expect(where.status).toEqual({ notIn: ["cancelled"] });
  });

  it("a guide: piena quando una in più supera il limite", () => {
    const out = weeklyLimitWeeks(
      { unit: "lessons", lessons: 2, minutes: 240 },
      { "2026-11-30": { lessons: 2, minutes: 120 }, "2026-12-07": { lessons: 1, minutes: 60 } },
      { lessons: 1, minutes: 30 },
    );
    expect(out.weeks["2026-11-30"].full).toBe(true);
    expect(out.weeks["2026-12-07"].full).toBe(false);
    expect(out).toMatchObject({ unit: "lessons", lessons: 2 });
  });

  it("a ore: piena quando non ci sta nemmeno la guida più corta", () => {
    const usage = { "2026-11-30": { lessons: 2, minutes: 120 } };
    expect(weeklyLimitWeeks({ unit: "minutes", lessons: 2, minutes: 150 }, usage, { lessons: 1, minutes: 30 }).weeks["2026-11-30"].full).toBe(false);
    expect(weeklyLimitWeeks({ unit: "minutes", lessons: 2, minutes: 140 }, usage, { lessons: 1, minutes: 30 }).weeks["2026-11-30"].full).toBe(true);
  });
});
