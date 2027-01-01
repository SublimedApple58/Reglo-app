/**
 * DB finto in memoria per i test della sessione della lezione (lezioni v2): solo i modelli e i filtri che usano
 * `lesson-session.ts` e `instructor-commitments.ts` (uguaglianza, `lt/gt/gte/lte`, `in`, `not`, `notIn`, `OR`).
 * I `coInstructors` non ci sono: `some` è sempre falso.
 */
type Row = Record<string, unknown>;

const matchValue = (value: unknown, cond: unknown): boolean => {
  if (cond === null || typeof cond !== "object" || cond instanceof Date) {
    if (cond instanceof Date) return value instanceof Date && value.getTime() === cond.getTime();
    return value === cond;
  }
  const c = cond as Record<string, unknown>;
  const v = value instanceof Date ? value.getTime() : value;
  const n = (x: unknown) => (x instanceof Date ? x.getTime() : x) as number;
  if ("some" in c) return false;
  if ("lt" in c && !((v as number) < n(c.lt))) return false;
  if ("lte" in c && !((v as number) <= n(c.lte))) return false;
  if ("gt" in c && !((v as number) > n(c.gt))) return false;
  if ("gte" in c && !((v as number) >= n(c.gte))) return false;
  if ("in" in c && !(c.in as unknown[]).includes(value)) return false;
  if ("notIn" in c && (c.notIn as unknown[]).includes(value)) return false;
  if ("not" in c && matchValue(value, c.not)) return false;
  return true;
};

export const matches = (row: Row, where: Row = {}): boolean =>
  Object.entries(where).every(([key, cond]) => {
    if (key === "OR") return (cond as Row[]).some((w) => matches(row, w));
    if (key === "AND") return (cond as Row[]).every((w) => matches(row, w));
    return matchValue(row[key], cond);
  });

let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;

export function createFakeLessonDb() {
  const instructors: Row[] = [];
  const blocks: Row[] = [];
  const appointments: Row[] = [];
  const chapters: Row[] = [];
  const attendance: Row[] = [];
  const rsvps: Row[] = [];
  const members: Row[] = [];
  const companies: Row[] = [];
  const users: Row[] = [];
  const quizSessions: Row[] = [];
  const themes: Row[] = [];

  const withInstructor = (b: Row) => ({
    ...b,
    instructor: { userId: instructors.find((i) => i.id === b.instructorId)?.userId ?? null },
  });
  const rich = (b: Row) => {
    const ins = instructors.find((i) => i.id === b.instructorId);
    const ch = chapters.find((c) => c.id === b.chapterId);
    return {
      ...b,
      instructor: { userId: ins?.userId ?? null, name: ins?.name ?? "" },
      chapter: ch ? { chapterNumber: ch.chapterNumber, description: ch.description } : null,
      _count: { rsvps: rsvps.filter((r) => r.blockId === b.id).length },
    };
  };
  const byStart = (a: Row, b: Row) => (a.startsAt as Date).getTime() - (b.startsAt as Date).getTime();

  const db = {
    autoscuolaInstructor: {
      findMany: async ({ where }: { where: Row }) => instructors.filter((i) => matches(i, where)),
      findFirst: async ({ where }: { where: Row }) => instructors.find((i) => matches(i, where)) ?? null,
      findUnique: async ({ where }: { where: Row }) => instructors.find((i) => matches(i, where)) ?? null,
    },
    autoscuolaInstructorBlock: {
      findFirst: async ({ where }: { where: Row }) => {
        const b = blocks.filter((x) => matches(x, where)).sort(byStart)[0];
        return b ? rich(b) : null;
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const b = blocks.find((x) => x.id === where.id);
        return b ? withInstructor(b) : null;
      },
      findMany: async ({ where }: { where: Row }) => {
        // Filtro sulla relazione `instructor: { userId }` e campi letti dalla home di Aula (nome, capitolo, «ci sarò»).
        const { instructor: rel, ...rest } = where as { instructor?: { userId?: string } } & Row;
        return blocks
          .filter((x) => matches(x, rest))
          .map(rich)
          .filter((b) => !rel?.userId || b.instructor.userId === rel.userId)
          .sort(byStart);
      },
      create: async ({ data }: { data: Row }) => {
        const row = { id: uuid(), chapterId: null, topicSource: null, aulaEndedAt: null, ...data };
        blocks.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Row }) => {
        const b = blocks.find((x) => x.id === where.id);
        if (!b) throw new Error("Record to update not found");
        Object.assign(b, data);
        return b;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const i = blocks.findIndex((x) => x.id === where.id);
        if (i < 0) throw new Error("Record to delete not found");
        return blocks.splice(i, 1)[0];
      },
    },
    autoscuolaAppointment: {
      findFirst: async ({ where }: { where: Row }) =>
        appointments.filter((x) => matches(x, where)).sort(byStart)[0] ?? null,
      findMany: async ({ where }: { where: Row }) =>
        appointments.filter((x) => matches(x, where)).map((a) => ({ ...a, coInstructors: [] })),
    },
    quizChapter: {
      findUnique: async ({ where }: { where: Row }) => chapters.find((c) => matches(c, where)) ?? null,
      findMany: async ({ where }: { where: Row }) => chapters.filter((c) => matches(c, where)),
    },
    quizTheoryTopic: {
      findUnique: async ({ where }: { where: { chapterId_slug: Row } }) =>
        themes.find((t) => matches(t, where.chapterId_slug)) ?? null,
      findMany: async ({ where }: { where: Row }) => themes.filter((t) => matches(t, where)),
    },

    quizSession: {
      findMany: async ({ where }: { where: Row }) => quizSessions.filter((q) => matches(q, where)),
      count: async ({ where }: { where: Row }) => quizSessions.filter((q) => matches(q, where)).length,
    },
    autoscuolaTheoryAttendance: {
      count: async ({ where }: { where: Row }) => attendance.filter((a) => matches(a, where)).length,
      findUnique: async ({ where }: { where: { blockId_studentId: Row } }) =>
        attendance.find((a) => matches(a, where.blockId_studentId)) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Row }) => {
        const a = attendance.find((x) => x.id === where.id)!;
        Object.assign(a, data);
        return a;
      },
      create: async ({ data }: { data: Row }) => {
        const row = { id: uuid(), ...data };
        attendance.push(row);
        return row;
      },
    },
    autoscuolaTheoryRsvp: {
      findMany: async ({ where }: { where: Row }) => rsvps.filter((r) => matches(r, where)),
      upsert: async ({ where, create }: { where: { blockId_studentId: Row }; create: Row }) => {
        const found = rsvps.find((r) => matches(r, where.blockId_studentId));
        if (found) return found;
        const row = { id: uuid(), ...create };
        rsvps.push(row);
        return row;
      },
      deleteMany: async ({ where }: { where: Row }) => {
        const before = rsvps.length;
        for (let i = rsvps.length - 1; i >= 0; i--) if (matches(rsvps[i], where)) rsvps.splice(i, 1);
        return { count: before - rsvps.length };
      },
    },
    companyMember: {
      findFirst: async ({ where }: { where: Row }) => {
        const m = members.find((x) => matches(x, where));
        return m ? { ...m, company: companies.find((c) => c.id === m.companyId) ?? null } : null;
      },
      findMany: async ({ where }: { where: Row }) => members.filter((x) => matches(x, where)),
    },
    company: {
      findUnique: async ({ where }: { where: { id: string } }) => companies.find((c) => c.id === where.id) ?? null,
    },
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => users.find((u) => u.id === where.id) ?? null,
      findMany: async ({ where }: { where: Row }) => users.filter((u) => matches(u, where)),
    },
    $queryRaw: async () => [],
    $transaction: async <T>(run: (tx: unknown) => Promise<T>) => run(db),
  };

  return {
    db,
    instructors,
    blocks,
    appointments,
    chapters,
    attendance,
    rsvps,
    members,
    companies,
    users,
    quizSessions,
    themes,
    addInstructor: (row: Row): Row & { id: string } => {
      const r = { id: uuid(), status: "active", color: null, ...row };
      instructors.push(r);
      return r;
    },
    addBlock: (row: Row): Row & { id: string } => {
      const r = {
        id: uuid(),
        reason: "theory_lesson",
        chapterId: null,
        topicSource: null,
        origin: null,
        aulaStartedAt: null,
        aulaEndedAt: null,
        attendanceTakenAt: null,
        ...row,
      };
      blocks.push(r);
      return r;
    },
    addAppointment: (row: Row) => {
      const r = { id: uuid(), status: "scheduled", ...row };
      appointments.push(r);
      return r;
    },
    addChapter: (row: Row): Row & { id: string } => {
      const r = { id: uuid(), ...row };
      chapters.push(r);
      return r;
    },
    /** Un tema del capitolo (`QuizTheoryTopic`): `{ chapterId, slug, title }`. */
    addTheme: (row: Row): Row & { id: string } => {
      const r = { id: uuid(), ...row };
      themes.push(r);
      return r;
    },
  };
}

export type FakeLessonDb = ReturnType<typeof createFakeLessonDb>;
