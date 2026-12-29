jest.mock("server-only", () => ({}));

import { createFakeRedis, type FakeRedis } from "./fake-redis";
import { createFakeLessonDb, type FakeLessonDb } from "./fake-lesson-db";

let fake: FakeRedis;
let fdb: FakeLessonDb;
const pending: Promise<unknown>[] = [];

jest.mock("@/lib/cache/redis", () => ({ getRedis: () => fake }));
jest.mock("@/db/prisma", () => ({
  prisma: new Proxy({}, { get: (_t, key: string) => (fdb.db as Record<string, unknown>)[key] }),
}));
jest.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => pending.push(fn()) }));
jest.mock("@/lib/autoscuole/push", () => ({ sendAutoscuolaPushToUsers: jest.fn(async () => ({ sent: 1 })) }));

import { sendAutoscuolaPushToUsers } from "@/lib/autoscuole/push";
import { inviteConnectedToQuiz, notifyLessonChanged } from "@/lib/aula/lesson-push";
import { liveActivityPushEnabled, sendLiveActivityPushes } from "@/lib/push/apns-live-activity";
import {
  connectStudent,
  createLessonState,
  disconnectStudent,
  markLessonEnded,
  setActivityToken,
} from "@/lib/aula/lesson-state";

const flush = async () => {
  await Promise.all(pending.splice(0));
};

const CODE = "LEZ234";

async function lessonWithTwoStudents() {
  const now = Date.now();
  await createLessonState(
    {
      code: CODE,
      blockId: "b1",
      companyId: "c1",
      teacherUserId: "u-luca",
      instructorId: "i1",
      instructorName: "Luca Ferrari",
      origin: "aula",
      topicChapterId: null,
      topicSource: null,
      topicSince: null,
      startedAt: now,
      endsAt: now + 3_600_000,
      plannedEndsAt: now + 3_600_000,
    },
    now,
  );
  await connectStudent(CODE, { userId: "s1", name: "Sara B." }, now, 3600);
  await connectStudent(CODE, { userId: "s2", name: "Marco R." }, now, 3600);
  await setActivityToken(CODE, "s1", "ab".repeat(32), 3600);
}

beforeEach(() => {
  fake = createFakeRedis();
  fdb = createFakeLessonDb();
  delete process.env.LIVE_ACTIVITY_PUSH_ENABLED;
  delete process.env.APNS_KEY_P8;
  delete process.env.THEORY_LIVE_ANDROID_PUSH;
  jest.mocked(sendAutoscuolaPushToUsers).mockClear();
});

describe("APNs Live Activity", () => {
  it("spento senza chiave o senza interruttore: prova a secco, nessuna connessione", async () => {
    expect(liveActivityPushEnabled()).toBe(false);
    process.env.LIVE_ACTIVITY_PUSH_ENABLED = "1";
    expect(liveActivityPushEnabled()).toBe(false); // manca la chiave
    const res = await sendLiveActivityPushes([{ token: "ab".repeat(32), event: "update", contentState: {} }]);
    expect(res).toEqual({ sent: 0, failed: 0, invalidTokens: [], dryRun: true });
  });
});

describe("push di aggiornamento della lezione", () => {
  it("Android spento di default: nessuna push dati a chi ha l'app di oggi", async () => {
    await lessonWithTwoStudents();
    notifyLessonChanged(CODE);
    await flush();
    expect(sendAutoscuolaPushToUsers).not.toHaveBeenCalled();
  });

  it("Android acceso: push di soli dati ai collegati, con titolo, ora di fine e rev", async () => {
    process.env.THEORY_LIVE_ANDROID_PUSH = "1";
    await lessonWithTwoStudents();
    notifyLessonChanged(CODE);
    await flush();
    expect(sendAutoscuolaPushToUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: ["s1", "s2"],
        platforms: ["android"],
        silent: true,
        data: expect.objectContaining({ kind: "theory_live_update", code: CODE, title: "Lezione di teoria", icon: "lavagna" }),
      }),
    );
  });

  it("lezione finita: `theory_live_end` ai collegati di prima", async () => {
    process.env.THEORY_LIVE_ANDROID_PUSH = "1";
    await lessonWithTwoStudents();
    await markLessonEnded(CODE, Date.now());
    notifyLessonChanged(CODE);
    await flush();
    expect(jest.mocked(sendAutoscuolaPushToUsers).mock.calls[0][0].data).toMatchObject({ kind: "theory_live_end" });
  });

  it("invito al quiz: con la Live Activity spenta arriva la push normale a tutti i collegati", async () => {
    await lessonWithTwoStudents();
    inviteConnectedToQuiz(CODE, "QUIZ23");
    await flush();
    expect(sendAutoscuolaPushToUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: ["s1", "s2"],
        title: "Il quiz sta iniziando",
        body: "Lezione di teoria",
        data: expect.objectContaining({ kind: "aula_quiz_started", code: "QUIZ23", lessonCode: CODE }),
      }),
    );
  });

  it("REG-604: l'invito al quiz va SOLO a chi è collegato a quella lezione, sempre, senza impostazioni", async () => {
    await lessonWithTwoStudents();
    // s2 esce dalla lezione; s3 è collegato a un'altra lezione; s4 è presente in appello ma non collegato.
    await disconnectStudent(CODE, "s2");
    const now = Date.now();
    await createLessonState(
      {
        code: "ALT234",
        blockId: "b2",
        companyId: "c1",
        teacherUserId: "u-chiara",
        instructorId: "i2",
        instructorName: "Chiara Marino",
        origin: "aula",
        topicChapterId: null,
        topicSource: null,
        topicSince: null,
        startedAt: now,
        endsAt: now + 3_600_000,
        plannedEndsAt: now + 3_600_000,
      },
      now,
    );
    await connectStudent("ALT234", { userId: "s3", name: "Irene T." }, now, 3600);
    fdb.attendance.push({ id: "a4", companyId: "c1", blockId: "b1", studentId: "s4", status: "present" });

    for (const android of [false, true]) {
      jest.mocked(sendAutoscuolaPushToUsers).mockClear();
      if (android) process.env.THEORY_LIVE_ANDROID_PUSH = "1";
      inviteConnectedToQuiz(CODE, "QUIZ23");
      await flush();
      const calls = jest.mocked(sendAutoscuolaPushToUsers).mock.calls.map((c) => c[0]);
      expect(calls.length).toBeGreaterThan(0);
      for (const call of calls) expect(call.userIds).toEqual(["s1"]);
    }
  });

  it("REG-604: senza collegati l'invito al quiz non parte", async () => {
    await lessonWithTwoStudents();
    await disconnectStudent(CODE, "s1");
    await disconnectStudent(CODE, "s2");
    inviteConnectedToQuiz(CODE, "QUIZ23");
    await flush();
    expect(sendAutoscuolaPushToUsers).not.toHaveBeenCalled();
  });
});
