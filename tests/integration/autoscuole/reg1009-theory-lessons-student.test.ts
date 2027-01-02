/* eslint-disable @typescript-eslint/no-explicit-any -- Prisma finto in memoria: argomenti liberi */
/**
 * REG-1009 — lezioni di teoria per l'allievo.
 *  - GET /api/autoscuole/me/theory-attendance → ogni lezione ha `chapter` e `aulaQuiz` (o null)
 *  - GET /api/autoscuole/me/theory-lessons/upcoming → lezioni dell'autoscuola in corso o entro
 *    30 giorni, dalla più vicina, massimo 20, `location` sempre null
 *  - lo staff riceve 403 su entrambe
 *
 * Prisma finto in memoria che rispetta i filtri usati (company, reason, finestra di date,
 * ordine, take): così il test controlla la query vera, non una risposta preconfezionata.
 */

const C = "00000000-0000-4000-8000-0000000000c1";
const OTHER_C = "00000000-0000-4000-8000-0000000000c2";
const ME = "00000000-0000-4000-8000-0000000000a1";
const CH3 = { id: "00000000-0000-4000-8000-000000000ch3", chapterNumber: 3, description: "Segnali di pericolo " };
const INSTR = { id: "00000000-0000-4000-8000-0000000000i1", name: "Mario Rossi" };
const NOW = new Date("2026-12-28T10:00:00.000Z");
const H = 3600_000;
const D = 24 * H;

let membership: Record<string, unknown> = {};
type Block = { id: string; companyId: string; reason: string | null; startsAt: Date; endsAt: Date; description: string | null; chapterId: string | null; aulaEndedAt?: Date | null };
const db = {
  blocks: [] as Block[],
  attendance: [] as any[],
  sessions: [] as any[],
  rsvps: [] as any[],
  weak: [] as { chapterId: string; answered: bigint; correct: bigint }[],
};

jest.mock("next/server", () => ({
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }) },
  after: jest.fn(),
}));
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => String(e), cn: () => "" }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({ membership })),
}));

const inRange = (v: Date, r: any) =>
  (!r?.gte || v.getTime() >= r.gte.getTime()) && (!r?.lte || v.getTime() <= r.lte.getTime());
const shapeBlock = (b: Block) => ({
  id: b.id,
  startsAt: b.startsAt,
  endsAt: b.endsAt,
  aulaEndedAt: b.aulaEndedAt ?? null,
  description: b.description,
  instructor: INSTR,
  chapter: b.chapterId === CH3.id ? CH3 : null,
});

jest.mock("@/db/prisma", () => ({
  prisma: {
    autoscuolaInstructorBlock: {
      findMany: jest.fn(async ({ where, take }: any) =>
        db.blocks
          .filter(
            (b) =>
              b.companyId === where.companyId &&
              b.reason === where.reason &&
              (where.aulaEndedAt !== null || !b.aulaEndedAt) &&
              inRange(b.endsAt, where.endsAt) &&
              inRange(b.startsAt, where.startsAt),
          )
          .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
          .slice(0, take)
          .map(shapeBlock),
      ),
    },
    autoscuolaTheoryAttendance: {
      findMany: jest.fn(async ({ where }: any) =>
        db.attendance
          .filter((a) => a.companyId === where.companyId && a.studentId === where.studentId && a.status === where.status)
          .map((a) => db.blocks.find((b) => b.id === a.blockId)!)
          .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
          .map((b) => ({ block: shapeBlock(b) })),
      ),
    },
    // Lezioni v2: «ci sarò» e capitoli da rinforzare dell'allievo.
    autoscuolaTheoryRsvp: {
      findMany: jest.fn(async ({ where }: any) =>
        db.rsvps.filter((r) => r.studentId === where.studentId && where.blockId.in.includes(r.blockId)),
      ),
    },
    $queryRaw: jest.fn(async () => db.weak),
    quizSession: {
      findMany: jest.fn(async ({ where }: any) =>
        db.sessions.filter(
          (s) =>
            s.companyId === where.companyId &&
            s.studentId === where.studentId &&
            s.mode === where.mode &&
            s.status === where.status &&
            inRange(s.startedAt, where.startedAt),
        ),
      ),
    },
  },
}));

import { GET as getAttendance } from "@/app/api/autoscuole/me/theory-attendance/route";
import { GET as getUpcoming } from "@/app/api/autoscuole/me/theory-lessons/upcoming/route";

const student = { companyId: C, userId: ME, role: "member", autoscuolaRole: "STUDENT" };
const instructor = { companyId: C, userId: "u-i", role: "member", autoscuolaRole: "INSTRUCTOR" };
const owner = { companyId: C, userId: "u-o", role: "admin", autoscuolaRole: "OWNER" };

let seq = 0;
const block = (startOffsetMs: number, extra: Partial<Block> = {}): Block => {
  const startsAt = new Date(NOW.getTime() + startOffsetMs);
  const b: Block = {
    id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
    companyId: C,
    reason: "theory_lesson",
    startsAt,
    endsAt: new Date(startsAt.getTime() + H),
    description: null,
    chapterId: null,
    ...extra,
  };
  db.blocks.push(b);
  return b;
};

beforeAll(() => jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate"] }));
afterAll(() => jest.useRealTimers());
beforeEach(() => {
  db.blocks = [];
  db.attendance = [];
  db.sessions = [];
  db.rsvps = [];
  db.weak = [];
  seq = 0;
  membership = student;
});

describe("GET /me/theory-lessons/upcoming", () => {
  it("staff → 403", async () => {
    for (const m of [instructor, owner]) {
      membership = m;
      const res: any = await getUpcoming();
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    }
  });

  it("finestra: in corso sì, finite no, oltre 30 giorni no; solo lezioni teoriche della propria autoscuola", async () => {
    const ongoing = block(-30 * 60_000, { chapterId: CH3.id, description: "Portate il libro" });
    block(-2 * H); // finita (endsAt = now − 1h)
    const later = block(29 * D);
    block(31 * D); // oltre la finestra
    block(1 * D, { reason: null }); // blocco qualsiasi
    block(1 * D, { reason: "ferie" });
    block(2 * D, { companyId: OTHER_C }); // altra autoscuola

    const res: any = await getUpcoming();
    expect(res.status).toBe(200);
    const lessons = res.body.data.lessons;
    expect(lessons.map((l: any) => l.blockId)).toEqual([ongoing.id, later.id]);
    expect(lessons[0]).toEqual({
      blockId: ongoing.id,
      startsAt: ongoing.startsAt.toISOString(),
      endsAt: ongoing.endsAt.toISOString(),
      description: "Portate il libro",
      instructor: { ...INSTR, avatarUrl: null }, // docente senza foto (02/01/2027: avatarUrl additivo)
      chapter: { id: CH3.id, chapterNumber: 3, title: "Segnali di pericolo" },
      location: null,
      going: false,
      recommended: false,
      live: false,
    });
    expect(lessons[1].chapter).toBeNull();
    expect(lessons[1].location).toBeNull();
  });

  it("lezioni v2: «ci sarò» dell'allievo e lezione consigliata sui capitoli da rinforzare", async () => {
    const withChapter = block(2 * D, { chapterId: CH3.id });
    const plain = block(3 * D);
    db.rsvps.push({ blockId: plain.id, studentId: ME });
    db.weak.push({ chapterId: CH3.id, answered: BigInt(40), correct: BigInt(20) });
    const res: any = await getUpcoming();
    const byId = Object.fromEntries(res.body.data.lessons.map((l: any) => [l.blockId, l]));
    expect(byId[withChapter.id]).toMatchObject({ going: false, recommended: true });
    expect(byId[plain.id]).toMatchObject({ going: true, recommended: false });
  });

  it("massimo 20, dalla più vicina", async () => {
    for (let i = 25; i >= 1; i--) block(i * D);
    const res: any = await getUpcoming();
    const lessons = res.body.data.lessons;
    expect(lessons).toHaveLength(20);
    const starts = lessons.map((l: any) => Date.parse(l.startsAt));
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(starts[0]).toBe(NOW.getTime() + 1 * D);
  });
});

describe("lezione chiusa in Aula prima della fine del blocco (bug 30/12/2026)", () => {
  it("non è più «in programma» e tra le seguite ha la fine reale (aulaEndedAt), già passata", async () => {
    // Avviata da Aula 11' fa, chiusa 1' fa: il blocco resta lungo 15' e finisce fra 4'.
    const closed = block(-11 * 60_000, { aulaEndedAt: new Date(NOW.getTime() - 60_000) });
    closed.endsAt = new Date(NOW.getTime() + 4 * 60_000);
    const open = block(-5 * 60_000); // in corso dall'agenda, mai chiusa
    db.attendance.push({ companyId: C, studentId: ME, status: "present", blockId: closed.id });

    const up: any = await getUpcoming();
    expect(up.body.data.lessons.map((l: any) => l.blockId)).toEqual([open.id]);

    const att: any = await getAttendance();
    const lesson = att.body.data.lessons.find((l: any) => l.blockId === closed.id);
    expect(lesson.endsAt).toBe(new Date(NOW.getTime() - 60_000).toISOString());
    expect(Date.parse(lesson.endsAt)).toBeLessThan(NOW.getTime());
  });

  it("senza chiusura in Aula la fine resta quella del blocco", async () => {
    const past = block(-3 * H);
    db.attendance.push({ companyId: C, studentId: ME, status: "present", blockId: past.id });
    const att: any = await getAttendance();
    expect(att.body.data.lessons[0].endsAt).toBe(past.endsAt.toISOString());
  });
});

describe("GET /me/theory-attendance", () => {
  it("staff → 403", async () => {
    membership = instructor;
    const res: any = await getAttendance();
    expect(res.status).toBe(403);
  });

  it("capitolo valorizzato o null; quiz in aula abbinato alla finestra della lezione", async () => {
    const withChapter = block(-3 * D, { chapterId: CH3.id });
    const without = block(-1 * D);
    for (const b of [withChapter, without]) db.attendance.push({ companyId: C, studentId: ME, status: "present", blockId: b.id });
    const sess = (startedAt: Date, extra: Record<string, unknown> = {}) =>
      db.sessions.push({
        id: `00000000-0000-4000-8000-0000000s${String(db.sessions.length).padStart(4, "0")}`,
        companyId: C,
        studentId: ME,
        mode: "AULA",
        status: "completed",
        correctCount: 9,
        totalQuestions: 10,
        startedAt,
        ...extra,
      });
    // due quiz nella lezione col capitolo: vince l'ultimo; uno 10 min prima dell'inizio vale
    sess(new Date(withChapter.startsAt.getTime() - 10 * 60_000), { correctCount: 5 });
    sess(new Date(withChapter.startsAt.getTime() + 20 * 60_000), { correctCount: 9 });
    // fuori dalla finestra della seconda lezione: non si abbina
    sess(new Date(without.startsAt.getTime() - 30 * 60_000));

    const res: any = await getAttendance();
    expect(res.status).toBe(200);
    const { count, lessons } = res.body.data;
    expect(count).toBe(2);
    expect(lessons.map((l: any) => l.blockId)).toEqual([without.id, withChapter.id]);
    expect(lessons[0].chapter).toBeNull();
    expect(lessons[0].aulaQuiz).toBeNull();
    expect(lessons[1].chapter).toEqual({ id: CH3.id, chapterNumber: 3, title: "Segnali di pericolo" });
    expect(lessons[1].aulaQuiz).toEqual({ sessionId: db.sessions[1].id, correctCount: 9, totalQuestions: 10 });
  });

  it("lezioni attaccate 10–11 e 11–12: ogni quiz va a una sola lezione, prima l'orario vero", async () => {
    const day = Date.UTC(2026, 11, 20); // 20/12, lezioni passate
    const at = (h: number) => day + h * H - NOW.getTime();
    const a = block(at(10)); // 10:00–11:00
    const b = block(at(11)); // 11:00–12:00
    for (const x of [a, b]) db.attendance.push({ companyId: C, studentId: ME, status: "present", blockId: x.id });
    const sess = (h: number, m: number, correctCount: number) =>
      db.sessions.push({
        id: `00000000-0000-4000-8000-0000000t${String(db.sessions.length).padStart(4, "0")}`,
        companyId: C,
        studentId: ME,
        mode: "AULA",
        status: "completed",
        correctCount,
        totalQuestions: 10,
        startedAt: new Date(day + h * H + m * 60_000),
      });
    sess(10, 50, 7); // dentro la 10–11 e nei 15 min prima della 11–12: va SOLO alla 10–11

    let lessons: any[] = ((await getAttendance()) as any).body.data.lessons;
    const byId = (id: string) => lessons.find((l) => l.blockId === id);
    expect(byId(a.id).aulaQuiz).toEqual({ sessionId: db.sessions[0].id, correctCount: 7, totalQuestions: 10 });
    expect(byId(b.id).aulaQuiz).toBeNull();

    sess(11, 0, 8); // sul confine: vince la lezione appena iniziata (11–12)
    lessons = ((await getAttendance()) as any).body.data.lessons;
    expect(byId(a.id).aulaQuiz.sessionId).toBe(db.sessions[0].id);
    expect(byId(b.id).aulaQuiz).toEqual({ sessionId: db.sessions[1].id, correctCount: 8, totalQuestions: 10 });
  });

  it("ripiego dei 15 minuti: un quiz poco prima dell'inizio va alla lezione che sta per iniziare", async () => {
    const l = block(-2 * D);
    db.attendance.push({ companyId: C, studentId: ME, status: "present", blockId: l.id });
    db.sessions.push({
      id: "00000000-0000-4000-8000-0000000u0001",
      companyId: C,
      studentId: ME,
      mode: "AULA",
      status: "completed",
      correctCount: 6,
      totalQuestions: 10,
      startedAt: new Date(l.startsAt.getTime() - 10 * 60_000),
    });
    const lessons: any[] = ((await getAttendance()) as any).body.data.lessons;
    expect(lessons[0].aulaQuiz).toEqual({ sessionId: "00000000-0000-4000-8000-0000000u0001", correctCount: 6, totalQuestions: 10 });
  });
});
