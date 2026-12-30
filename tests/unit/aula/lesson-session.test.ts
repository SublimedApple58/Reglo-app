jest.mock("server-only", () => ({}));

import { createFakeRedis, type FakeRedis } from "./fake-redis";
import { createFakeLessonDb, type FakeLessonDb } from "./fake-lesson-db";

let fake: FakeRedis;
let fdb: FakeLessonDb;
jest.mock("@/lib/cache/redis", () => ({ getRedis: () => fake }));
jest.mock("@/db/prisma", () => ({
  prisma: new Proxy({}, { get: (_t, key: string) => (fdb.db as Record<string, unknown>)[key] }),
}));
jest.mock("@/lib/aula/lesson-push", () => ({
  notifyLessonChanged: jest.fn(),
  inviteConnectedToQuiz: jest.fn(),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { AGENDA: "agenda", PAYMENTS: "payments" },
  invalidateAutoscuoleCache: jest.fn(async () => undefined),
}));

import {
  LessonError,
  agendaLessonProposal,
  aulaLessonHome,
  currentLesson,
  endLessonForDeletedBlock,
  heartbeat,
  instructorsNow,
  patchLessonEndsAt,
  setLessonView,
  signalLessonChapter,
  startAgendaLesson,
  startLessonNow,
  syncLessonFromAgenda,
  takeLessonConsole,
  terminateLesson,
  lessonSummary,
  type AulaTeacher,
} from "@/lib/aula/lesson-session";
import { getLessonState, studentLessonCode, connectStudent } from "@/lib/aula/lesson-state";
import { notifyLessonChanged } from "@/lib/aula/lesson-push";
import { chapterSchema } from "@/lib/aula/lesson-schemas";

const at = (hhmm: string, ss = "00") => new Date(`2026-12-29T${hhmm}:${ss}+01:00`);
/** Sposta l'orologio (anche quello delle TTL del Redis finto) e restituisce l'istante. */
const tick = (hhmm: string, ss = "00") => {
  const d = at(hhmm, ss);
  jest.setSystemTime(d);
  return d;
};

const COMPANY = "c0000000-0000-4000-8000-000000000001";
const owner: AulaTeacher = { userId: "u-owner", companyId: COMPANY, isOwner: true };
const luca: AulaTeacher = { userId: "u-luca", companyId: COMPANY, isOwner: false };
const chiara: AulaTeacher = { userId: "u-chiara", companyId: COMPANY, isOwner: false };

let lucaId: string;
let chiaraId: string;
let ch3: string;
let ch5: string;
let req = 0;
const rid = () => `request-${++req}-xxxxxxxx`;

async function expectLessonError(p: Promise<unknown>, code: string, extra?: Record<string, unknown>) {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(LessonError);
    expect((e as LessonError).code).toBe(code);
    if (extra) expect((e as LessonError).extra).toMatchObject(extra);
    return e as LessonError;
  }
  throw new Error(`atteso ${code}, nessun errore`);
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
  tick("17:00");
  fake = createFakeRedis();
  fdb = createFakeLessonDb();
  lucaId = fdb.addInstructor({ companyId: COMPANY, userId: "u-luca", name: "Luca Ferrari" }).id as string;
  chiaraId = fdb.addInstructor({ companyId: COMPANY, userId: "u-chiara", name: "Chiara Marino" }).id as string;
  ch3 = fdb.addChapter({ chapterNumber: 3, description: "Segnali di pericolo" }).id as string;
  ch5 = fdb.addChapter({ chapterNumber: 5, description: "Segnali di obbligo" }).id as string;
});

afterEach(() => jest.useRealTimers());

describe("instructors-now", () => {
  it("il titolare vede tutti, con chi è occupato e fino a quando è disponibile", async () => {
    fdb.addAppointment({ companyId: COMPANY, instructorId: lucaId, startsAt: at("16:30"), endsAt: at("17:30") });
    fdb.addAppointment({ companyId: COMPANY, instructorId: lucaId, startsAt: at("17:30"), endsAt: at("18:00") });
    fdb.addBlock({ companyId: COMPANY, instructorId: chiaraId, startsAt: at("18:30"), endsAt: at("19:30"), reason: "Riunione" });
    const res = await instructorsNow(owner, at("17:00"));
    const byName = Object.fromEntries(res.instructors.map((i) => [i.name, i]));
    // Guide attaccate: «In guida fino alle 18:00», non alle 17:30.
    expect(byName["Luca Ferrari"].busy).toEqual({ kind: "guida", until: at("18:00").toISOString() });
    expect(byName["Luca Ferrari"].endsAtRange).toBeNull();
    expect(byName["Chiara Marino"]).toMatchObject({
      busy: null,
      freeUntil: at("18:30").toISOString(),
      endsAtRange: { min: at("17:30").toISOString(), max: at("18:30").toISOString() },
    });
  });

  it("l'istruttore vede solo sé stesso", async () => {
    const res = await instructorsNow(luca, at("17:00"));
    expect(res.instructors.map((i) => i.name)).toEqual(["Luca Ferrari"]);
    expect(res.instructors[0]).toMatchObject({ isMe: true, freeUntil: null });
    expect(res.instructors[0].endsAtRange?.max).toBe(at("19:00").toISOString());
  });
});

describe("start-now", () => {
  it("crea il blocco al volo, senza argomento, e avvia la sessione", async () => {
    const r = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, at("17:00", "35"));
    const block = fdb.blocks.find((b) => b.id === r.blockId)!;
    expect(block).toMatchObject({ origin: "aula", reason: "theory_lesson", chapterId: null, instructorId: lucaId });
    expect(block.startsAt).toEqual(at("17:00"));
    expect(block.endsAt).toEqual(at("18:30"));
    expect(block.attendanceTakenAt).toBeTruthy();
    const state = await getLessonState(r.code);
    expect(state).toMatchObject({ status: "RUNNING", topicChapterId: null, origin: "aula", teacherUserId: "u-luca" });
    expect(await fake.get(`aula:code:${r.code}`)).toBe("lesson");
  });

  it("doppio clic: la stessa richiesta riceve la stessa lezione, un solo blocco", async () => {
    const id = rid();
    const a = await startLessonNow(luca, { endsAt: at("18:00"), requestId: id }, at("17:00"));
    const b = await startLessonNow(luca, { endsAt: at("18:00"), requestId: id }, at("17:00"));
    expect(b).toEqual(a);
    expect(fdb.blocks).toHaveLength(1);
  });

  it("una lezione alla volta per docente: TEACHER_HAS_LESSON porta il codice", async () => {
    const a = await startLessonNow(luca, { endsAt: at("18:00"), requestId: rid() }, at("17:00"));
    await expectLessonError(
      startLessonNow(luca, { endsAt: at("18:00"), requestId: rid() }, at("17:01")),
      "TEACHER_HAS_LESSON",
      { code: a.code },
    );
  });

  it("istruttore occupato adesso: INSTRUCTOR_BUSY con cosa e fino a quando", async () => {
    fdb.addAppointment({ companyId: COMPANY, instructorId: lucaId, startsAt: at("16:30"), endsAt: at("17:30") });
    await expectLessonError(
      startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, at("17:00")),
      "INSTRUCTOR_BUSY",
      { kind: "guida", until: at("17:30").toISOString() },
    );
    expect(fdb.blocks).toHaveLength(0);
  });

  it("impegno arrivato nel frattempo prima della fine scelta: INSTRUCTOR_BUSY col nuovo limite", async () => {
    fdb.addAppointment({ companyId: COMPANY, instructorId: lucaId, startsAt: at("18:00"), endsAt: at("19:00") });
    await expectLessonError(
      startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, at("17:00")),
      "INSTRUCTOR_BUSY",
      { freeUntil: at("18:00").toISOString(), endsAtRange: { max: at("18:00").toISOString() } },
    );
  });

  it("meno di 30' liberi: TOO_LITTLE_TIME", async () => {
    fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("17:20"), endsAt: at("18:00"), reason: "ferie" });
    await expectLessonError(startLessonNow(luca, { endsAt: at("17:30"), requestId: rid() }, at("17:00")), "TOO_LITTLE_TIME");
  });

  it("oltre le 2 h o prima dei 30': INVALID_ENDS_AT", async () => {
    await expectLessonError(startLessonNow(luca, { endsAt: at("19:15"), requestId: rid() }, at("17:00")), "INVALID_ENDS_AT");
    await expectLessonError(startLessonNow(luca, { endsAt: at("17:15"), requestId: rid() }, at("17:00")), "INVALID_ENDS_AT");
  });

  it("solo il titolare avvia per un altro istruttore", async () => {
    await expectLessonError(
      startLessonNow(luca, { instructorId: chiaraId, endsAt: at("18:00"), requestId: rid() }, at("17:00")),
      "NOT_OWNER",
    );
    const r = await startLessonNow(owner, { instructorId: chiaraId, endsAt: at("18:00"), requestId: rid() }, at("17:00"));
    expect(fdb.blocks.find((b) => b.id === r.blockId)?.instructorId).toBe(chiaraId);
  });

  it("due docenti sullo stesso istruttore: vince il primo, il secondo vede «in lezione»", async () => {
    await startLessonNow(owner, { instructorId: lucaId, endsAt: at("18:00"), requestId: rid() }, at("17:00"));
    await expectLessonError(
      startLessonNow(luca, { endsAt: at("18:00"), requestId: rid() }, at("17:00")),
      "INSTRUCTOR_BUSY",
      { kind: "lezione", until: at("18:00").toISOString() },
    );
  });
});

describe("Avvia lezione dall'agenda", () => {
  const agendaBlock = (extra: Record<string, unknown> = {}) =>
    fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("18:00"), endsAt: at("19:00"), ...extra });

  it("da 30' prima; scrive avvio, registro e argomento scelto", async () => {
    const block = agendaBlock({ chapterId: ch3 });
    await expectLessonError(startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("17:29")), "TOO_EARLY");
    const r = await startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("17:30"));
    expect(block).toMatchObject({ topicSource: "chosen" });
    expect(block.aulaStartedAt).toEqual(at("17:30"));
    expect(block.attendanceTakenAt).toEqual(at("17:30"));
    const state = await getLessonState(r.code);
    expect(state).toMatchObject({ origin: "agenda", topicChapterId: ch3, topicSource: "chosen", endsAt: at("19:00").getTime() });
  });

  it("riaperta dallo stesso docente = la stessa lezione; da un altro = LESSON_TAKEN", async () => {
    const block = agendaBlock();
    const a = await startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("18:00"));
    const b = await startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("18:01"));
    expect(b.code).toBe(a.code);
    await expectLessonError(startAgendaLesson(owner, { blockId: block.id as string, requestId: rid() }, at("18:01")), "LESSON_TAKEN");
  });

  it("l'istruttore non avvia la lezione di un collega; dopo la fine non si avvia più", async () => {
    const block = agendaBlock();
    await expectLessonError(startAgendaLesson(chiara, { blockId: block.id as string, requestId: rid() }, tick("18:00")), "FORBIDDEN");
    await expectLessonError(startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("19:01")), "LESSON_OVER");
  });
});

describe("argomento live", () => {
  it("senza argomento: il primo capitolo aperto, poi segue l'ultimo; uscire non lo azzera", async () => {
    const { code } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    const s0 = await getLessonState(code);
    const a = await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 3 }, tick("17:02"));
    expect(a.topic).toEqual({
      chapterId: ch3,
      number: 3,
      title: "Segnali di pericolo",
      source: "live",
      since: at("17:02").toISOString(),
    });
    expect(a.rev).toBeGreaterThan(s0!.rev);
    const b = await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch5 }, tick("17:10"));
    expect(b.topic?.number).toBe(5);
    const c = await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: null }, tick("17:12"));
    expect(c.topic?.number).toBe(5);
    expect(c.rev).toBe(b.rev);
  });

  it("argomento scelto: resta quello anche se il docente presenta altro", async () => {
    const block = fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("17:00"), endsAt: at("18:00"), chapterId: ch3 });
    const { code } = await startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("17:00"));
    const s = await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 5 }, tick("17:05"));
    expect(s.topic).toMatchObject({ number: 3, source: "chosen" });
  });

  it("la segreteria sceglie l'argomento a lezione in corso: vince e da lì non cambia", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 3 }, tick("17:02"));
    await syncLessonFromAgenda(blockId, { chapterId: ch5 }, tick("17:05"));
    const s = await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 3 }, tick("17:06"));
    expect(s.topic).toMatchObject({ number: 5, source: "chosen" });
  });

  it("il tema aperto: nuovo fa salire rev e manda l'aggiornamento; uguale o assente no; il cambio di capitolo lo azzera", async () => {
    fdb.addTheme({ chapterId: ch3, slug: "curva-pericolosa", title: "Curva pericolosa" });
    fdb.addTheme({ chapterId: ch3, slug: "strada-sdrucciolevole", title: "Strada sdrucciolevole" });
    fdb.addTheme({ chapterId: ch5, slug: "direzione-obbligatoria", title: "Direzione obbligatoria" });
    const notify = notifyLessonChanged as jest.Mock;
    const { code } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    const tab = "tab-aaaaaaaa";

    // Capitolo e tema nello stesso segnale: una sola salita di rev, una sola push.
    notify.mockClear();
    const a = await signalLessonChapter(luca, code, { tabId: tab, chapterId: ch3, topicSlug: "curva-pericolosa" }, tick("17:02"));
    expect((await getLessonState(code))?.topicThemeSlug).toBe("curva-pericolosa");
    expect(notify).toHaveBeenCalledTimes(1);

    // Stesso tema, o tema assente (si torna al capitolo): niente cambia.
    notify.mockClear();
    const b = await signalLessonChapter(luca, code, { tabId: tab, chapterId: ch3, topicSlug: "curva-pericolosa" }, tick("17:03"));
    const c = await signalLessonChapter(luca, code, { tabId: tab, chapterId: ch3 }, tick("17:04"));
    expect([b.rev, c.rev]).toEqual([a.rev, a.rev]);
    expect((await getLessonState(code))?.topicThemeSlug).toBe("curva-pericolosa");
    expect(notify).not.toHaveBeenCalled();

    // Tema nuovo nello stesso capitolo: rev sale, push.
    const d = await signalLessonChapter(luca, code, { tabId: tab, chapterId: ch3, topicSlug: "strada-sdrucciolevole" }, tick("17:05"));
    expect(d.rev).toBeGreaterThan(a.rev);
    expect((await getLessonState(code))?.topicThemeSlug).toBe("strada-sdrucciolevole");
    expect(notify).toHaveBeenCalledTimes(1);

    // Tema che non esiste: si ignora, il capitolo vale lo stesso.
    const e = await signalLessonChapter(luca, code, { tabId: tab, chapterId: ch3, topicSlug: "non-esiste" }, tick("17:06"));
    expect(e.rev).toBe(d.rev);

    // Cambio di capitolo senza tema: il tema di prima si azzera.
    await signalLessonChapter(luca, code, { tabId: tab, chapterId: ch5 }, tick("17:08"));
    expect(await getLessonState(code)).toMatchObject({ topicChapterId: ch5, topicThemeSlug: null });

    // Un tema del capitolo nuovo si riprende subito.
    await signalLessonChapter(luca, code, { tabId: tab, chapterId: ch5, topicSlug: "direzione-obbligatoria" }, tick("17:09"));
    expect((await getLessonState(code))?.topicThemeSlug).toBe("direzione-obbligatoria");
  });

  it("il tema conta solo se è del capitolo che è argomento (argomento scelto)", async () => {
    fdb.addTheme({ chapterId: ch3, slug: "curva-pericolosa", title: "Curva pericolosa" });
    fdb.addTheme({ chapterId: ch5, slug: "direzione-obbligatoria", title: "Direzione obbligatoria" });
    const block = fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("17:00"), endsAt: at("18:00"), chapterId: ch3 });
    const { code, blockId } = await startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("17:00"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch5, topicSlug: "direzione-obbligatoria" }, tick("17:02"));
    expect((await getLessonState(code))?.topicThemeSlug ?? null).toBeNull();
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch3, topicSlug: "curva-pericolosa" }, tick("17:03"));
    expect((await getLessonState(code))?.topicThemeSlug).toBe("curva-pericolosa");
    await syncLessonFromAgenda(blockId, { chapterId: ch5 }, tick("17:05"));
    expect(await getLessonState(code)).toMatchObject({ topicChapterId: ch5, topicThemeSlug: null });
  });

  it("la route accetta topicSlug (facoltativo) e resta compatibile senza", () => {
    expect(chapterSchema.parse({ tabId: "tab-aaaaaaaa", chapterId: ch3, topicSlug: " curva-pericolosa " })).toMatchObject({
      topicSlug: "curva-pericolosa",
    });
    expect(chapterSchema.parse({ tabId: "tab-aaaaaaaa", chapterNumber: 3 }).topicSlug).toBeUndefined();
  });

  it("capitolo che non esiste: CHAPTER_NOT_FOUND", async () => {
    const { code } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    await expectLessonError(signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 77 }, at("17:01")), "CHAPTER_NOT_FOUND");
  });
});

describe("console: una sola scheda guida la lezione", () => {
  it("la seconda scheda vede «other», «Continua qui» le passa la guida", async () => {
    const { code } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    expect((await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: {} }, tick("17:00", "20"))).console).toBe("mine");
    expect((await heartbeat(luca, code, { tabId: "tab-bbbbbbbb", foreground: true, secs: {} }, tick("17:00", "30"))).console).toBe("other");
    await expectLessonError(
      setLessonView(luca, code, { tabId: "tab-bbbbbbbb", view: { kind: "present", chapterId: ch3, slide: 4 } }, at("17:00", "31")),
      "CONSOLE_TAKEN",
    );
    expect((await takeLessonConsole(luca, code, "tab-bbbbbbbb", tick("17:01"))).console).toBe("mine");
    expect((await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: {} }, tick("17:01", "10"))).console).toBe("other");
    await setLessonView(luca, code, { tabId: "tab-bbbbbbbb", view: { kind: "present", chapterId: ch3, slide: 4 } }, tick("17:01", "20"));
    // Refresh: la lezione riprende alla stessa slide.
    const cur = await currentLesson(luca, tick("17:01", "30"), "tab-bbbbbbbb");
    expect(cur?.view).toEqual({ kind: "present", chapterId: ch3, slide: 4 });
    expect(cur?.console).toBe("mine");
  });

  it("solo il docente della sessione la guida", async () => {
    const { code } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    await expectLessonError(heartbeat(owner, code, { tabId: "tab-cccccccc", foreground: true, secs: {} }, at("17:01")), "FORBIDDEN");
  });
});

describe("secondi per capitolo", () => {
  it("solo in primo piano e mai più del tempo reale trascorso", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 3 }, tick("17:00"));
    await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: { [ch3]: 90 } }, tick("17:00", "20"));
    // In background il tempo non si conta, né si recupera dopo.
    await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: false, secs: { [ch3]: 60 } }, tick("17:01", "20"));
    await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: { [ch5]: 600 } }, tick("17:01", "50"));
    fdb.attendance.push({ blockId, studentId: "s1", status: "present" });
    const summary = await terminateLesson(luca, code, tick("17:20"));
    expect(summary.chapters).toEqual([
      { chapterId: ch3, number: 3, title: "Segnali di pericolo", secs: 20, slides: 0, quiz: null },
      { chapterId: ch5, number: 5, title: "Segnali di obbligo", secs: 30, slides: 0, quiz: null },
    ]);
    expect(fdb.blocks.find((b) => b.id === blockId)?.chapterSecs).toEqual({ [ch3]: 20, [ch5]: 30 });
  });
});

describe("«Termina»", () => {
  it("lezione da Aula: fine vera, argomento col più tempo, docente libero", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    await connectStudent(code, { userId: "s1", name: "Sara B." }, at("17:01").getTime(), 3600);
    fdb.attendance.push({ blockId, studentId: "s1", status: "present" });
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 3 }, tick("17:02"));
    await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: { [ch3]: 30 } }, tick("17:02", "30"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 5 }, tick("17:03"));
    const summary = await terminateLesson(luca, code, tick("17:40", "10"));
    const block = fdb.blocks.find((b) => b.id === blockId)!;
    expect(block.endsAt).toEqual(at("17:41"));
    expect(block.aulaEndedAt).toEqual(at("17:40", "10"));
    // L'argomento live era il 5, ma il più tempo è sul 3.
    expect(block).toMatchObject({ chapterId: ch3, topicSource: "live" });
    expect(summary).toMatchObject({ presentCount: 1, topic: { number: 3, source: "live" } });
    expect(await studentLessonCode("s1")).toBeNull();
    expect(await currentLesson(luca, at("17:41"))).toBeNull();
    // Il docente è di nuovo libero di avviarne un'altra.
    await expect(startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:45"))).resolves.toBeTruthy();
    await expectLessonError(terminateLesson(luca, code, at("17:46")), "SESSION_ENDED");
  });

  it("lezione dall'agenda: il blocco non si accorcia e l'argomento scelto resta", async () => {
    const block = fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("17:00"), endsAt: at("18:00"), chapterId: ch3 });
    const { code } = await startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("17:00"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 5 }, tick("17:01"));
    await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: { [ch5]: 40 } }, tick("17:02"));
    await terminateLesson(luca, code, tick("17:30"));
    expect(block.endsAt).toEqual(at("18:00"));
    expect(block).toMatchObject({ chapterId: ch3, topicSource: "chosen" });
  });

  it("lezione senza capitoli aperti: resta senza argomento", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    fdb.attendance.push({ blockId, studentId: "s1", status: "present" });
    const summary = await terminateLesson(luca, code, tick("17:30"));
    expect(summary.topic).toBeNull();
    expect(fdb.blocks.find((b) => b.id === blockId)).toMatchObject({ chapterId: null, topicSource: null });
  });
});

describe("lezione al volo senza allievi: nessuna traccia in agenda", () => {
  it("«Termina» senza nessuno entrato toglie il blocco", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    await terminateLesson(luca, code, tick("17:20"));
    expect(fdb.blocks.find((b) => b.id === blockId)).toBeUndefined();
  });

  it("chiusura automatica (console sparita) senza nessuno: anche qui il blocco sparisce", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("17:30"), requestId: rid() }, tick("17:00"));
    expect(await currentLesson(luca, tick("20:00"))).toBeNull();
    expect((await getLessonState(code))?.status).toBe("ENDED");
    expect(fdb.blocks.find((b) => b.id === blockId)).toBeUndefined();
  });

  it("chi è entrato e poi uscito tiene la lezione; un quiz giocato pure", async () => {
    const a = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    fdb.attendance.push({ blockId: a.blockId, studentId: "s1", status: "present" });
    await terminateLesson(luca, a.code, tick("17:20"));
    expect(fdb.blocks.find((b) => b.id === a.blockId)).toMatchObject({ aulaEndedAt: at("17:20") });

    const b = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:30"));
    fdb.quizSessions.push({ blockId: b.blockId, mode: "AULA", studentId: "s2", chapterId: null, startedAt: at("17:32"), totalQuestions: 10, correctCount: 7, wrongCount: 3 });
    await terminateLesson(luca, b.code, tick("17:40"));
    expect(fdb.blocks.find((x) => x.id === b.blockId)).toBeDefined();
  });

  it("una lezione che era già in agenda resta anche se non entra nessuno", async () => {
    const block = fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("17:00"), endsAt: at("18:30") });
    const { code } = await startAgendaLesson(luca, { blockId: block.id, requestId: rid() }, tick("17:00"));
    await terminateLesson(luca, code, tick("17:20"));
    expect(fdb.blocks.find((b) => b.id === block.id)).toMatchObject({ aulaEndedAt: at("17:20") });
  });
});

describe("fine prevista, allungamento e conflitti", () => {
  it("dopo la fine con la console viva si allunga di 15' alla volta, fermo prima della guida", async () => {
    const block = fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("18:00"), endsAt: at("19:00") });
    fdb.addAppointment({ companyId: COMPANY, instructorId: lucaId, startsAt: at("19:20"), endsAt: at("20:00") });
    const { code } = await startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("18:00"));
    const before = await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: {} }, tick("18:45"));
    expect(before.warning).toBeNull(); // più di 10' alla fine: non si guarda nemmeno il DB
    const warn = await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: {} }, tick("18:51"));
    expect(warn.warning).toEqual({ kind: "guida", startsAt: at("19:20").toISOString() });
    expect(warn.endsAt).toBe(at("19:00").toISOString());

    const s1 = await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: {} }, tick("19:00", "10"));
    expect(s1.endsAt).toBe(at("19:15").toISOString());
    expect(s1.rev).toBeGreaterThan(warn.rev);
    expect(block.endsAt).toEqual(at("19:15"));
    const s2 = await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: {} }, tick("19:15", "05"));
    expect(s2.endsAt).toBe(at("19:20").toISOString());
    const s3 = await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: {} }, tick("19:25"));
    expect(s3.endsAt).toBe(at("19:20").toISOString());
    expect(s3.status).toBe("RUNNING"); // il countdown non chiude mai la lezione
    // «Termina» in sforamento: non oltre l'inizio della guida.
    await terminateLesson(luca, code, tick("19:28"));
    expect(block.endsAt).toEqual(at("19:20"));
  });

  it("«Termina» mai premuto: chiusura forzata alla lettura, 30' dopo la fine", async () => {
    const block = fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("17:00"), endsAt: at("18:00") });
    const { code } = await startAgendaLesson(luca, { blockId: block.id as string, requestId: rid() }, tick("17:00"));
    await connectStudent(code, { userId: "s1", name: "Sara B." }, at("17:05").getTime(), 7200);
    await heartbeat(luca, code, { tabId: "tab-aaaaaaaa", foreground: true, secs: {} }, tick("17:10"));
    expect(await currentLesson(luca, tick("18:29"))).not.toBeNull();
    expect(await currentLesson(luca, tick("18:30", "01"))).toBeNull();
    expect(block.aulaEndedAt).toEqual(at("18:30", "01"));
    expect(block.endsAt).toEqual(at("18:00"));
    expect(await studentLessonCode("s1")).toBeNull();
    expect((await getLessonState(code))?.status).toBe("ENDED");
  });

  it("cambio della fine dal countdown: limiti veri e INSTRUCTOR_BUSY col nuovo limite", async () => {
    fdb.addAppointment({ companyId: COMPANY, instructorId: lucaId, startsAt: at("19:00"), endsAt: at("20:00") });
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:00"), requestId: rid() }, tick("17:00"));
    const before = await getLessonState(code);
    const s = await patchLessonEndsAt(luca, code, { endsAt: at("18:45") }, tick("17:30"));
    expect(s.endsAt).toBe(at("18:45").toISOString());
    expect(s.plannedEndsAt).toBe(at("18:45").toISOString());
    expect(s.rev).toBeGreaterThan(before!.rev);
    expect(fdb.blocks.find((b) => b.id === blockId)?.endsAt).toEqual(at("18:45"));
    await expectLessonError(patchLessonEndsAt(luca, code, { endsAt: at("19:15") }, at("17:31")), "INSTRUCTOR_BUSY", {
      kind: "guida",
      freeUntil: at("19:00").toISOString(),
    });
    await expectLessonError(patchLessonEndsAt(luca, code, { endsAt: at("17:33") }, at("17:31")), "INVALID_ENDS_AT");
  });

  it("la fine cambiata in agenda a lezione aperta arriva ad Aula", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:00"), requestId: rid() }, tick("17:00"));
    await syncLessonFromAgenda(blockId, { endsAt: at("18:30") }, tick("17:10"));
    expect((await getLessonState(code))?.endsAt).toBe(at("18:30").getTime());
  });

  it("lezione eliminata dall'agenda mentre è aperta: la sessione si chiude", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:00"), requestId: rid() }, tick("17:00"));
    await connectStudent(code, { userId: "s1", name: "Sara B." }, at("17:05").getTime(), 7200);
    await endLessonForDeletedBlock(blockId, tick("17:10"));
    expect((await getLessonState(code))?.status).toBe("ENDED");
    expect(await studentLessonCode("s1")).toBeNull();
    expect(await currentLesson(luca, at("17:11"))).toBeNull();
  });
});

describe("collegati", () => {
  it("un allievo è collegato a una sola lezione: il check-in in un'altra lo toglie dalla prima", async () => {
    const a = await startLessonNow(luca, { endsAt: at("18:00"), requestId: rid() }, tick("17:00"));
    const b = await startLessonNow(chiara, { endsAt: at("18:00"), requestId: rid() }, tick("17:00"));
    await connectStudent(a.code, { userId: "s1", name: "Sara B." }, at("17:01").getTime(), 7200);
    const left = await connectStudent(b.code, { userId: "s1", name: "Sara B." }, at("17:02").getTime(), 7200);
    expect(left).toBe(a.code);
    expect((await currentLesson(luca, at("17:03")))?.present.count).toBe(0);
    expect((await currentLesson(chiara, at("17:03")))?.present).toEqual({ count: 1, students: [{ userId: "s1", name: "Sara B." }] });
  });
});

describe("home di Aula (Fase 4)", () => {
  const lesson = (instructorId: string, from: string, to: string, extra: Record<string, unknown> = {}) =>
    fdb.addBlock({ companyId: COMPANY, instructorId, startsAt: at(from), endsAt: at(to), reason: "theory_lesson", ...extra });

  it("propone la lezione da 30' prima fino alla fine, col capitolo scelto e i «ci sarò»", async () => {
    const b = lesson(lucaId, "18:00", "19:30", { chapterId: ch3 });
    fdb.rsvps.push({ id: "r1", companyId: COMPANY, blockId: b.id, studentId: "s1" });
    fdb.rsvps.push({ id: "r2", companyId: COMPANY, blockId: b.id, studentId: "s2" });
    expect(await agendaLessonProposal(luca, at("17:29"))).toBeNull();
    expect(await agendaLessonProposal(luca, at("17:30"))).toEqual({
      blockId: b.id,
      startsAt: at("18:00").toISOString(),
      endsAt: at("19:30").toISOString(),
      instructorName: "Luca Ferrari",
      chapter: { number: 3, title: "Segnali di pericolo" },
      going: 2,
    });
    expect(await agendaLessonProposal(luca, at("19:30"))).toBeNull();
  });

  it("l'istruttore vede solo le sue; il titolare tutte; le lezioni al volo e quelle terminate no", async () => {
    const mine = lesson(lucaId, "18:00", "19:00");
    lesson(chiaraId, "17:45", "19:00");
    lesson(lucaId, "17:40", "19:00", { origin: "aula" });
    lesson(lucaId, "17:50", "19:00", { aulaEndedAt: at("17:55") });
    expect((await agendaLessonProposal(luca, at("17:58")))?.blockId).toBe(mine.id);
    expect((await agendaLessonProposal(owner, at("17:58")))?.instructorName).toBe("Chiara Marino");
  });

  it("avviata da un altro docente: non si propone; avviata da me: la home ha la lezione e niente proposta", async () => {
    const b = lesson(lucaId, "18:00", "19:00");
    await startAgendaLesson(owner, { blockId: b.id, requestId: rid() }, tick("17:55"));
    expect(await agendaLessonProposal(luca, at("17:56"))).toBeNull();
    const home = await aulaLessonHome(owner, at("17:56"));
    expect(home.agenda).toBeNull();
    expect(home.lesson).toMatchObject({ blockId: b.id, lessonStartsAt: at("18:00").toISOString(), instructorName: "Luca Ferrari" });
  });

  it("il segnale del capitolo dice quale capitolo è aperto anche con l'argomento scelto", async () => {
    const b = lesson(lucaId, "18:00", "19:00", { chapterId: ch3 });
    const { code } = await startAgendaLesson(luca, { blockId: b.id, requestId: rid() }, tick("17:55"));
    const res = await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 5 }, tick("18:01"));
    // L'id viene dalla cache dei capitoli (fra i test può essere quello di un giro prima): conta il numero.
    const opened = (res as unknown as { opened: { number: number; chapterId: string } }).opened;
    expect(opened.number).toBe(5);
    expect(typeof opened.chapterId).toBe("string");
    expect(res.topic).toMatchObject({ number: 3, source: "chosen" });
  });
});

describe("«Lezione finita» (05-lezione-finita-v3)", () => {
  it("con i quiz: numeri, capitoli con slide e %, i migliori 3; senza prossima lezione", async () => {
    const { code, blockId } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 3 }, tick("17:00", "05"));
    for (const n of [1, 2, 3, 3]) {
      await setLessonView(luca, code, { tabId: "tab-aaaaaaaa", view: { kind: "present", slide: n, path: `/presenta/3?slide=${n}` } }, tick("17:01", String(10 + n)));
    }
    fdb.users.push(
      { id: "s1", name: "Davide Fabbri", firstName: "Davide", lastName: "Fabbri" },
      { id: "s2", name: "Giulia Longo", firstName: null, lastName: null },
      { id: "s3", name: "Sofia", firstName: null, lastName: null },
      { id: "s4", name: "Anna Verdi", firstName: "Anna", lastName: "Verdi" },
    );
    const quiz = (studentId: string, chapterId: string, startedAt: Date, correct: number, wrong: number) =>
      fdb.quizSessions.push({ blockId, mode: "AULA", studentId, chapterId, startedAt, totalQuestions: 10, correctCount: correct, wrongCount: wrong });
    const q1 = at("17:20");
    const q2 = at("17:40");
    quiz("s1", ch3, q1, 9, 1);
    quiz("s2", ch3, q1, 8, 2);
    quiz("s3", ch3, q1, 6, 4);
    quiz("s4", ch3, q1, 2, 8);
    quiz("s1", ch5, q2, 10, 0);
    quiz("s3", ch5, q2, 7, 3);
    fdb.quizSessions.push({ blockId: "altro", mode: "AULA", studentId: "s2", chapterId: ch3, startedAt: q1, totalQuestions: 10, correctCount: 10, wrongCount: 0 });
    fdb.addBlock({ companyId: COMPANY, instructorId: chiaraId, startsAt: at("18:00", "00"), endsAt: at("19:00") });

    const summary = await terminateLesson(luca, code, tick("17:50"));
    expect(summary).toMatchObject({ slidesPresented: 3, instructorName: "Luca Ferrari", durationSecs: 50 * 60 });
    expect(summary.chapters.map((c) => [c.number, c.slides, c.quiz])).toEqual([
      [3, 3, { questions: 10, correctPct: 63 }],
      [5, 0, { questions: 10, correctPct: 85 }],
    ]);
    expect(summary.quizzes).toEqual({
      count: 2,
      correctPct: 70,
      best: [
        { studentId: "s1", name: "Davide F.", correct: 19, total: 20 },
        { studentId: "s3", name: "Sofia", correct: 13, total: 20 },
        { studentId: "s2", name: "Giulia L.", correct: 8, total: 10 },
      ],
    });
    expect(summary.nextLesson).toBeNull();
    // Dopo un refresh lo stesso riepilogo, dal GET.
    await expect(lessonSummary(luca, code, tick("17:55"))).resolves.toMatchObject({ quizzes: { count: 2 }, slidesPresented: 3 });
  });

  it("senza quiz: durata e slide, e la prossima lezione coi «ci saranno»", async () => {
    const { code } = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, tick("17:00"));
    const next = fdb.addBlock({ companyId: COMPANY, instructorId: chiaraId, chapterId: ch5, startsAt: at("19:00"), endsAt: at("20:00") });
    fdb.addBlock({ companyId: COMPANY, instructorId: chiaraId, startsAt: at("21:00"), endsAt: at("22:00") });
    fdb.rsvps.push({ id: "r1", blockId: next.id, studentId: "s1" }, { id: "r2", blockId: next.id, studentId: "s2" });
    await expectLessonError(lessonSummary(luca, code, tick("17:30")), "NOT_ENDED");
    const summary = await terminateLesson(luca, code, tick("18:34"));
    expect(summary.quizzes).toBeNull();
    expect(summary.nextLesson).toMatchObject({
      blockId: next.id,
      chapter: { number: 5, title: "Segnali di obbligo" },
      instructorName: "Chiara Marino",
      going: 2,
    });
  });
});
