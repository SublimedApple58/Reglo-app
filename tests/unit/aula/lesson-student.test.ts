jest.mock("server-only", () => ({}));

import { createFakeRedis, type FakeRedis } from "./fake-redis";
import { createFakeLessonDb, matches, type FakeLessonDb } from "./fake-lesson-db";

let fake: FakeRedis;
let fdb: FakeLessonDb;
const membership = {
  userId: "s1",
  companyId: "",
  role: "member",
  autoscuolaRole: "STUDENT" as string,
  studentPhase: "TEORIA" as string,
};

jest.mock("@/lib/cache/redis", () => ({ getRedis: () => fake }));
jest.mock("@/db/prisma", () => ({
  prisma: new Proxy({}, { get: (_t, key: string) => (fdb.db as Record<string, unknown>)[key] }),
}));
jest.mock("@/lib/service-access", () => ({ requireServiceAccess: jest.fn(async () => ({ membership })) }));
jest.mock("@/lib/autoscuole/fascicolo/app-block", () => {
  class AppBlockedError extends Error {
    code = "APP_BLOCKED";
  }
  return { AppBlockedError, assertStudentAppNotBlocked: jest.fn(async () => undefined) };
});
jest.mock("@/lib/aula/lesson-push", () => ({ notifyLessonChanged: jest.fn(), inviteConnectedToQuiz: jest.fn() }));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { AGENDA: "agenda", PAYMENTS: "payments" },
  invalidateAutoscuoleCache: jest.fn(async () => undefined),
}));

import { withPastLessonTimelines } from "@/lib/aula/lesson-past";
import { PIN_ALPHABET, lessonQrToken, normalizePin, verifyLessonPin, verifyLessonQrToken } from "@/lib/aula/lesson-qr";
import {
  NOT_IN_THEORY_MESSAGE,
  PIN_FAIL_LIMIT,
  checkInToLesson,
  checkInWithPin,
  connectFromLessonQuiz,
  leaveTheoryLive,
  myTheoryLive,
  registerLiveActivityToken,
  setTheoryLessonGoing,
} from "@/lib/aula/lesson-student";
import {
  linkQuizToLesson,
  markLessonQuizSaved,
  signalLessonChapter,
  startAgendaLesson,
  startLessonNow,
  terminateLesson,
  unlinkQuizFromLesson,
  type AulaTeacher,
} from "@/lib/aula/lesson-session";
import { getLessonState, listActivityTokens, nextTopicHistory, studentLessonCode } from "@/lib/aula/lesson-state";
import { buildTheoryLive } from "@/lib/aula/lesson-live";
import { appJoinLive, AulaAppError } from "@/lib/aula/live-app";
import { claimJoinCode, createSession, joinParticipant, joinParticipantAsUser } from "@/lib/aula/live-state";
import { pickWeakChapters } from "@/lib/autoscuole/theory-attendance";
import { inviteConnectedToQuiz, notifyLessonChanged } from "@/lib/aula/lesson-push";

const at = (hhmm: string, ss = "00") => new Date(`2026-12-29T${hhmm}:${ss}+01:00`);
const tick = (hhmm: string, ss = "00") => {
  const d = at(hhmm, ss);
  jest.setSystemTime(d);
  return d;
};

const COMPANY = "c0000000-0000-4000-8000-000000000001";
const OTHER = "c0000000-0000-4000-8000-000000000002";
const luca: AulaTeacher = { userId: "u-luca", companyId: COMPANY, isOwner: false };
let lucaId: string;
let ch3: string;
let req = 0;
const rid = () => `request-${++req}-xxxxxxxx`;

async function expectAppError(p: Promise<unknown>, code: string, extra?: Record<string, unknown>) {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AulaAppError);
    expect((e as AulaAppError).code).toBe(code);
    if (extra) expect((e as AulaAppError).extra).toMatchObject(extra);
    return e as AulaAppError;
  }
  throw new Error(`atteso ${code}, nessun errore`);
}

/** Lezione al volo delle 17:00 di Luca, con il token del QR di adesso. */
async function openLesson(now = tick("17:00")) {
  const r = await startLessonNow(luca, { endsAt: at("18:30"), requestId: rid() }, now);
  return { ...r, token: lessonQrToken(r.code, now.getTime()).token };
}

beforeAll(() => {
  process.env.AULA_QR_SECRET = "segreto-di-prova";
});

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
  tick("17:00");
  fake = createFakeRedis();
  fdb = createFakeLessonDb();
  membership.userId = "s1";
  membership.companyId = COMPANY;
  membership.autoscuolaRole = "STUDENT";
  membership.studentPhase = "TEORIA";
  fdb.companies.push({ id: COMPANY, name: "Autoscuola Centro", maintenanceScope: null });
  fdb.companies.push({ id: OTHER, name: "Autoscuola Lido", maintenanceScope: null });
  fdb.users.push({ id: "s1", name: "Sara Bianchi", firstName: "Sara", lastName: "Bianchi" });
  lucaId = fdb.addInstructor({ companyId: COMPANY, userId: "u-luca", name: "Luca Ferrari" }).id;
  ch3 = fdb.addChapter({ chapterNumber: 3, description: "Segnali di pericolo" }).id;
});

afterEach(() => jest.useRealTimers());

describe("QR che ruota", () => {
  it("vale nella sua finestra e in quella dopo, poi no", () => {
    const t0 = at("17:00", "05").getTime();
    const { token } = lessonQrToken("ABC234", t0);
    expect(verifyLessonQrToken("ABC234", token, t0)).toBe(true);
    expect(verifyLessonQrToken("ABC234", token, t0 + 30_000)).toBe(true);
    expect(verifyLessonQrToken("ABC234", token, t0 + 61_000)).toBe(false);
    expect(verifyLessonQrToken("XYZ234", token, t0)).toBe(false);
    expect(verifyLessonQrToken("ABC234", null, t0)).toBe(false);
  });
});

describe("check-in", () => {
  it("registra la presenza confermata, collega e risponde con topic, endsAt e rev", async () => {
    const { code, token, blockId } = await openLesson();
    const live = await checkInToLesson(code, token, tick("17:00", "20"));
    expect(live).toMatchObject({
      code,
      blockId,
      title: "Lezione di teoria",
      topic: null,
      endsAt: at("18:30").toISOString(),
      instructor: { name: "Luca Ferrari" },
    });
    expect(fdb.attendance).toEqual([
      expect.objectContaining({ blockId, studentId: "s1", status: "present", source: "aula_checkin" }),
    ]);
    expect(await studentLessonCode("s1")).toBe(code);
    // Rientrare (riapertura dell'app) non chiede di nuovo il QR e non duplica la presenza.
    await checkInToLesson(code, null, tick("17:20"));
    expect(fdb.attendance).toHaveLength(1);
  });

  it("una foto del QR girata dopo un minuto non vale; senza token non si entra", async () => {
    const { code, token } = await openLesson();
    await expectAppError(checkInToLesson(code, token, tick("17:01", "05")), "QR_EXPIRED");
    await expectAppError(checkInToLesson(code, null, at("17:01", "05")), "QR_EXPIRED");
    expect(fdb.attendance).toHaveLength(0);
  });

  it("un «proposto» del vecchio QR diventa presente; un presente resta com'era", async () => {
    const { code, token, blockId } = await openLesson();
    fdb.attendance.push({ id: "a1", blockId, studentId: "s1", status: "proposed", source: "aula_qr" });
    await checkInToLesson(code, token, at("17:00", "10"));
    expect(fdb.attendance[0]).toMatchObject({ status: "present", source: "aula_checkin" });
  });

  it("altra autoscuola: OTHER_COMPANY, o SWITCH_COMPANY se l'allievo è iscritto anche lì", async () => {
    const { code, token } = await openLesson();
    membership.companyId = OTHER;
    await expectAppError(checkInToLesson(code, token, at("17:00", "10")), "OTHER_COMPANY");
    fdb.members.push({ userId: "s1", companyId: COMPANY, autoscuolaRole: "STUDENT" });
    await expectAppError(checkInToLesson(code, token, at("17:00", "10")), "SWITCH_COMPANY", {
      companyId: COMPANY,
      companyName: "Autoscuola Centro",
    });
  });

  it("lezione finita: SESSION_ENDED; codice di un quiz: IS_QUIZ; staff: NOT_A_STUDENT", async () => {
    const { code, token } = await openLesson();
    await terminateLesson(luca, code, tick("17:20"));
    await expectAppError(checkInToLesson(code, token, at("17:20", "10")), "SESSION_ENDED");
    const quiz = await claimJoinCode("quiz");
    await expectAppError(checkInToLesson(quiz, null, at("17:21")), "IS_QUIZ");
    membership.autoscuolaRole = "INSTRUCTOR";
    await expectAppError(checkInToLesson(code, token, at("17:21")), "NOT_A_STUDENT");
  });
});

describe("theory-live", () => {
  it("null da scollegati; poi la lezione; con lo stesso rev «unchanged»; il cambio di argomento cambia rev", async () => {
    const { code, token } = await openLesson();
    expect(await myTheoryLive(null, at("17:00", "10"))).toEqual({ kind: "none" });
    await checkInToLesson(code, token, at("17:00", "10"));
    const first = await myTheoryLive(null, at("17:01"));
    expect(first.kind).toBe("live");
    const rev = first.kind === "live" ? first.live.rev : "";
    expect(await myTheoryLive(rev, at("17:01", "05"))).toEqual({ kind: "unchanged" });
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterNumber: 3 }, tick("17:02"));
    const after = await myTheoryLive(rev, at("17:02", "05"));
    expect(after.kind === "live" && after.live.topic).toEqual({
      chapterId: ch3,
      number: 3,
      title: "Segnali di pericolo",
      icon: "chapter-3",
      source: "live",
      theme: null,
    });
    expect(after.kind === "live" && after.live.title).toBe("Segnali di pericolo");
  });

  it("topic.theme: il tema aperto dal docente, { slug, title }; il cambio di capitolo lo riporta a null", async () => {
    fdb.addTheme({ chapterId: ch3, slug: "curva-pericolosa", title: "Curva pericolosa " });
    const { code, token } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch3, topicSlug: "curva-pericolosa" }, tick("17:02"));
    const live = await myTheoryLive(null, at("17:02", "05"));
    expect(live.kind === "live" && live.live.topic?.theme).toEqual({ slug: "curva-pericolosa", title: "Curva pericolosa" });
    // Il titolo della lezione resta il capitolo: il tema è un dettaglio in più.
    expect(live.kind === "live" && live.live.title).toBe("Segnali di pericolo");
    const ch5 = fdb.addChapter({ chapterNumber: 5, description: "Segnali di obbligo" }).id as string;
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch5 }, tick("17:05"));
    const after = await myTheoryLive(null, at("17:05", "05"));
    expect(after.kind === "live" && after.live.topic).toMatchObject({ number: 5, theme: null });
  });

  it("instructor (30/12, additivo): { name, id, avatarUrl } del docente della lezione; senza foto avatarUrl null", async () => {
    const { code, token } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    const live = await myTheoryLive(null, at("17:01"));
    expect(live.kind === "live" && live.live.instructor).toEqual({ name: "Luca Ferrari", id: lucaId, avatarUrl: null });
  });

  it("instructor.avatarUrl: la foto del profilo dell'utente collegato all'istruttore", async () => {
    const marta = fdb.addInstructor({
      companyId: COMPANY,
      userId: "u-marta",
      name: "Marta Neri",
      user: { image: "https://cdn.example/marta.jpg", imageAvatar: null },
    }).id;
    const marta2: AulaTeacher = { userId: "u-marta", companyId: COMPANY, isOwner: false };
    const now = tick("17:00");
    const r = await startLessonNow(marta2, { endsAt: at("18:30"), requestId: rid() }, now);
    await checkInToLesson(r.code, lessonQrToken(r.code, now.getTime()).token, at("17:00", "10"));
    const live = await myTheoryLive(null, at("17:01"));
    expect(live.kind === "live" && live.live.instructor).toEqual({
      name: "Marta Neri",
      id: marta,
      avatarUrl: "https://cdn.example/marta.jpg",
    });
  });

  it("«Esci dalla lezione»: si scollega, la presenza resta", async () => {
    const { code, token } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    await leaveTheoryLive();
    expect(await myTheoryLive(null, at("17:05"))).toEqual({ kind: "none" });
    expect(fdb.attendance[0]).toMatchObject({ status: "present" });
  });

  it("dopo la chiusura forzata l'allievo non è più in lezione", async () => {
    const { code, token } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    expect(await myTheoryLive(null, tick("19:01"))).toEqual({ kind: "none" });
  });

  it("token della Live Activity solo da collegati", async () => {
    const { code, token } = await openLesson();
    await expectAppError(registerLiveActivityToken("ab".repeat(32), at("17:00", "05")), "NOT_IN_LESSON");
    await checkInToLesson(code, token, at("17:00", "10"));
    await registerLiveActivityToken("ab".repeat(32), at("17:00", "20"));
    expect(await listActivityTokens(code)).toEqual({ s1: "ab".repeat(32) });
    await leaveTheoryLive();
    expect(await listActivityTokens(code)).toEqual({});
  });
});

describe("quiz nella lezione", () => {
  it("nasce legato: quiz nello stato, argomento dal suo capitolo, invito ai collegati; chiuso torna «in lezione»", async () => {
    const { code, token, blockId } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    const quizCode = await claimJoinCode("quiz");
    await createSession({ code: quizCode, lessonId: null, companyId: COMPANY, chapterId: ch3, blockId, teacherId: "u-luca", mode: "LIVE", questionIds: ["q1"], now: Date.now() });
    const lesson = (await getLessonState(code))!;
    await linkQuizToLesson(lesson, quizCode, ch3, tick("17:10"));
    const live = await myTheoryLive(null, at("17:10", "05"));
    expect(live.kind === "live" && live.live.quiz).toEqual({ code: quizCode, status: "LOBBY", joined: 0, questionCount: 1, participants: [] });
    // `quiz.joined` (29/12): quanti sono già nel quiz, app e browser insieme.
    await joinParticipant({ code: quizCode, name: "Davide F." });
    await joinParticipant({ code: quizCode, name: "Sara R." });
    const joined = await myTheoryLive(null, at("17:11", "05"));
    expect(joined.kind === "live" && joined.live.quiz?.joined).toBe(2);
    expect(live.kind === "live" && live.live.topic?.number).toBe(3);
    expect(inviteConnectedToQuiz).toHaveBeenCalledWith(code, quizCode);
    expect(notifyLessonChanged).toHaveBeenCalledWith(code);
    await unlinkQuizFromLesson(blockId, quizCode, tick("17:20"));
    expect((await getLessonState(code))?.quizCode).toBeNull();
  });

  it("quiz.participants (31/12): gli ultimi 3 compagni entrati dall'app, chi legge escluso; joined è il totale vero", async () => {
    const { code, token, blockId } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    const quizCode = await claimJoinCode("quiz");
    await createSession({ code: quizCode, lessonId: null, companyId: COMPANY, chapterId: ch3, blockId, teacherId: "u-luca", mode: "LIVE", questionIds: ["q1"], now: Date.now() });
    await linkQuizToLesson((await getLessonState(code))!, quizCode, ch3, tick("17:10"));
    const empty = await myTheoryLive(null, at("17:10", "05"));
    expect(empty.kind === "live" && empty.live.quiz).toMatchObject({ joined: 0, participants: [] });

    fdb.users.push(
      { id: "qp-anna", name: "Anna Verdi", firstName: "Anna", image: "https://cdn.example/anna.jpg", imageAvatar: null },
      { id: "qp-bruno", name: "Bruno Neri", firstName: "Bruno", image: null, imageAvatar: null },
      { id: "qp-carla", name: "Carla Rossi", firstName: null, image: null, imageAvatar: null },
      { id: "qp-dario", name: "Dario Gallo", firstName: "Dario", image: null, imageAvatar: null },
    );
    let clock = Date.now();
    const nowSpy = jest.spyOn(Date, "now").mockImplementation(() => (clock += 1_000));
    try {
      for (const id of ["qp-anna", "qp-bruno"]) await joinParticipantAsUser({ code: quizCode, userId: id, names: [id] });
      await joinParticipant({ code: quizCode, name: "Ospite dal browser" });
      // chi legge (s1) entra anche lui: non si conta e non compare
      await joinParticipantAsUser({ code: quizCode, userId: "s1", names: ["Sara B."] });
      for (const id of ["qp-carla", "qp-dario"]) await joinParticipantAsUser({ code: quizCode, userId: id, names: [id] });
    } finally {
      nowSpy.mockRestore();
    }

    const live = await myTheoryLive(null, at("17:11"));
    expect(live.kind === "live" && live.live.quiz?.joined).toBe(5);
    expect(live.kind === "live" && live.live.quiz?.participants).toEqual([
      { id: "qp-dario", firstName: "Dario", avatarUrl: null },
      // senza firstName: la prima parola del nome
      { id: "qp-carla", firstName: "Carla", avatarUrl: null },
      { id: "qp-bruno", firstName: "Bruno", avatarUrl: null },
    ]);
    // il rev cambia quando entra qualcuno, e senza cambi la stessa richiesta risponde «invariato»
    if (live.kind !== "live") throw new Error("live atteso");
    expect(live.live.rev).not.toBe(empty.kind === "live" && empty.live.rev);
    expect((await myTheoryLive(live.live.rev, at("17:11", "05"))).kind).toBe("unchanged");
    await joinParticipant({ code: quizCode, name: "Altro ospite" });
    const after = await myTheoryLive(live.live.rev, at("17:11", "10"));
    expect(after.kind).toBe("live");
    expect(after.kind === "live" && after.live.quiz?.joined).toBe(6);
  });

  it("quiz.participants: la foto firmata del profilo; fuori dal quiz quiz è null", async () => {
    const { code, token, blockId } = await openLesson();
    const outside = await checkInToLesson(code, token, at("17:00", "10"));
    expect(outside.quiz).toBeNull();
    const quizCode = await claimJoinCode("quiz");
    await createSession({ code: quizCode, lessonId: null, companyId: COMPANY, chapterId: ch3, blockId, teacherId: "u-luca", mode: "LIVE", questionIds: ["q1"], now: Date.now() });
    await linkQuizToLesson((await getLessonState(code))!, quizCode, ch3, tick("17:10"));
    fdb.users.push({ id: "qp-elena", name: "Elena Riva", firstName: "Elena", image: "https://cdn.example/elena.jpg", imageAvatar: null });
    await joinParticipantAsUser({ code: quizCode, userId: "qp-elena", names: ["Elena R."] });
    // anche la risposta del check-in (chi è già dentro rientra senza token)
    const live = await checkInToLesson(code, null, at("17:11"));
    expect(live.quiz?.participants).toEqual([{ id: "qp-elena", firstName: "Elena", avatarUrl: "https://cdn.example/elena.jpg" }]);
    expect(live.quiz?.joined).toBe(1);
  });

  it("D11: in pratica o già patentato niente check-in, con un messaggio chiaro", async () => {
    const { code, token } = await openLesson();
    for (const phase of ["PRATICA", "PATENTATO", "AWAITING"]) {
      membership.studentPhase = phase;
      const err = await expectAppError(checkInToLesson(code, token, at("17:00", "10")), "NOT_IN_THEORY");
      expect(err.status).toBe(403);
      expect(err.message).toBe(NOT_IN_THEORY_MESSAGE);
    }
    expect(fdb.attendance).toHaveLength(0);
    expect(await studentLessonCode("s1")).toBeNull();
  });

  it("D11: col QR del quiz chi non è in teoria gioca, ma non diventa presente né collegato", async () => {
    const { blockId } = await openLesson();
    fdb.members.push({ userId: "s2", companyId: COMPANY, autoscuolaRole: "STUDENT", studentPhase: "PRATICA" });
    expect(await connectFromLessonQuiz(blockId, { userId: "s2", companyId: COMPANY }, tick("17:30"))).toBe(false);
    expect(fdb.attendance).toHaveLength(0);
    expect(await studentLessonCode("s2")).toBeNull();
  });

  it("ritardatario col QR del quiz: presenza `aula_qr` e collegamento", async () => {
    const { code, blockId } = await openLesson();
    fdb.members.push({ userId: "s1", companyId: COMPANY, autoscuolaRole: "STUDENT", studentPhase: "TEORIA" });
    await connectFromLessonQuiz(blockId, { userId: "s1", companyId: COMPANY }, tick("17:30"));
    expect(fdb.attendance[0]).toMatchObject({ status: "present", source: "aula_qr" });
    expect(await studentLessonCode("s1")).toBe(code);
  });

  it("le app di prima con un codice di lezione: UPDATE_APP", async () => {
    const { code } = await openLesson();
    await expectAppError(appJoinLive(code), "UPDATE_APP");
  });
});

describe("«Ci sarò»", () => {
  it("si mette e si toglie fino all'inizio; dopo l'avvio ALREADY_STARTED", async () => {
    const block = fdb.addBlock({ companyId: COMPANY, instructorId: lucaId, startsAt: at("18:00"), endsAt: at("19:00") });
    await setTheoryLessonGoing(block.id, true, at("17:00"));
    await setTheoryLessonGoing(block.id, true, at("17:01"));
    expect(fdb.rsvps).toHaveLength(1);
    await setTheoryLessonGoing(block.id, false, at("17:02"));
    expect(fdb.rsvps).toHaveLength(0);
    await startAgendaLesson(luca, { blockId: block.id, requestId: rid() }, tick("17:40"));
    await expectAppError(setTheoryLessonGoing(block.id, true, at("17:41")), "ALREADY_STARTED");
  });

  it("le lezioni avviate da Aula nascono già iniziate", async () => {
    const { blockId } = await openLesson();
    await expectAppError(setTheoryLessonGoing(blockId, true, at("16:00")), "ALREADY_STARTED");
  });

  it("capitoli da rinforzare: almeno 20 risposte e meno del 75%, i primi 3", () => {
    expect(
      pickWeakChapters([
        { chapterId: "a", answered: 19, correct: 0 },
        { chapterId: "b", answered: 40, correct: 30 },
        { chapterId: "c", answered: 40, correct: 29 },
        { chapterId: "d", answered: 20, correct: 4 },
        { chapterId: "e", answered: 30, correct: 15 },
        { chapterId: "f", answered: 30, correct: 20 },
      ]),
    ).toEqual(["d", "e", "f"]);
  });
});

describe("check-in col codice (al posto del QR)", () => {
  const pinAt = (code: string, d: Date) => lessonQrToken(code, d.getTime()).pin;

  it("il codice è di 6 caratteri senza ambigui, ruota col QR e vale anche la finestra prima", () => {
    const t0 = at("17:00", "05").getTime();
    const { pin } = lessonQrToken("ABC234", t0);
    expect(pin).toMatch(new RegExp(`^[${PIN_ALPHABET}]{6}$`));
    expect(pin).not.toMatch(/[ILO01]/);
    expect(verifyLessonPin("ABC234", pin, t0 + 30_000)).toBe(true);
    expect(verifyLessonPin("ABC234", pin, t0 + 61_000)).toBe(false);
    expect(verifyLessonPin("XYZ234", pin, t0)).toBe(false);
    expect(normalizePin(` ${pin.slice(0, 3).toLowerCase()} ${pin.slice(3)} `)).toBe(pin);
    expect(normalizePin("ABC10O")).toBeNull();
  });

  it("fa lo stesso check-in del QR, senza il codice della lezione; rientrare è un successo con already", async () => {
    const { code, blockId } = await openLesson();
    const now = tick("17:00", "20");
    const r = await checkInWithPin(pinAt(code, at("17:00", "05")), now);
    expect(r.already).toBe(false);
    expect(r.live).toMatchObject({ code, blockId, instructor: { name: "Luca Ferrari" } });
    expect(fdb.attendance).toEqual([
      expect.objectContaining({ blockId, studentId: "s1", status: "present", source: "aula_checkin" }),
    ]);
    expect(await studentLessonCode("s1")).toBe(code);
    const again = await checkInWithPin(pinAt(code, now), now);
    expect(again.already).toBe(true);
    expect(fdb.attendance).toHaveLength(1);
  });

  it("codice scaduto o sbagliato: CODE_INVALID; nessuna lezione: NO_LESSON; al quinto errore 429", async () => {
    await expectAppError(checkInWithPin("ABCDEF", tick("16:50")), "NO_LESSON");
    const { code } = await openLesson();
    const old = pinAt(code, at("17:00", "05"));
    await expectAppError(checkInWithPin(old, tick("17:01", "10")), "CODE_INVALID");
    await expectAppError(checkInWithPin("12", at("17:01", "10")), "CODE_INVALID");
    // Il NO_LESSON delle 16:50 è già scaduto (5 minuti): qui si contano i due sopra e questi.
    for (let i = 2; i < PIN_FAIL_LIMIT; i++) await expectAppError(checkInWithPin("ZZZZZZ", at("17:01", "10")), "CODE_INVALID");
    // Bloccato anche col codice giusto, con i secondi da aspettare.
    const err = await expectAppError(checkInWithPin(pinAt(code, at("17:01", "10")), at("17:01", "10")), "TOO_MANY_ATTEMPTS");
    expect(err.status).toBe(429);
    expect(Number(err.extra.retryAfter)).toBeGreaterThan(0);
    expect(fdb.attendance).toHaveLength(0);
  });

  it("lezione di un'altra autoscuola dove l'allievo è iscritto: SWITCH_COMPANY", async () => {
    const { code } = await openLesson();
    membership.companyId = OTHER;
    fdb.members.push({ userId: "s1", companyId: COMPANY, autoscuolaRole: "STUDENT" });
    await expectAppError(checkInWithPin(pinAt(code, at("17:00", "10")), at("17:00", "10")), "SWITCH_COMPANY", {
      companyId: COMPANY,
      companyName: "Autoscuola Centro",
    });
  });

  it("stessi controlli del QR: chi non è in teoria non entra", async () => {
    const { code } = await openLesson();
    membership.studentPhase = "PRATICA";
    await expectAppError(checkInWithPin(pinAt(code, at("17:00", "10")), at("17:00", "10")), "NOT_IN_THEORY");
  });
});

describe("quizzesDone (01/01/2027): i risultati dei quiz chiusi nella lezione", () => {
  /** Quiz legato alla lezione, poi chiuso dal docente; `answers` = risposte di s1 salvate nello storico (null = non ha risposto). */
  async function quizChiuso(blockId: string, code: string, ids: string[], answers: (boolean | null)[] | null, minute: string) {
    const quizCode = await claimJoinCode("quiz");
    await createSession({ code: quizCode, lessonId: null, companyId: COMPANY, chapterId: ch3, blockId, teacherId: "u-luca", mode: "EXAM", questionIds: ids, now: Date.now() });
    await linkQuizToLesson((await getLessonState(code))!, quizCode, ch3, tick(`17:${minute}`));
    const createdAt = (await getLessonState(code))!.quizLinks!.find((l) => l.code === quizCode)!.createdAt;
    await unlinkQuizFromLesson(blockId, quizCode, tick(`17:${minute}`, "30"));
    if (answers) {
      const given = ids.map((questionId, i) => ({ questionId, studentAnswer: answers[i] })).filter((a) => a.studentAnswer !== null);
      const correct = given.filter((a) => a.studentAnswer === questions.find((q) => q.id === a.questionId)!.correctAnswer).length;
      fdb.quizSessions.push({
        id: `qs-${quizCode}`, companyId: COMPANY, studentId: "s1", mode: "AULA", blockId, status: "completed",
        topicId: null, chapterId: ch3, questionIds: ids, totalQuestions: ids.length, correctCount: correct,
        startedAt: new Date(createdAt), completedAt: at(`17:${minute}`, "31"), answers: given,
      });
    }
    return quizCode;
  }

  let questions: Record<string, unknown>[] = [];
  beforeEach(() => {
    // Solo qui: nel DB finto condiviso `quizQuestion` farebbe entrare altri percorsi (groupBy) negli altri test.
    (fdb.db as Record<string, unknown>).quizQuestion = {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => questions.filter((q) => where.id.in.includes(q.id as string)),
    };
    const topic = (fdb.db as unknown as Record<string, Record<string, unknown>>).quizTheoryTopic;
    topic.findMany = async () => [];
    questions = [];
    questions.push(
      { id: "q1", questionText: "Il segnale indica una curva pericolosa a destra", correctAnswer: true, imageKey: "quiz/q1.png" },
      { id: "q2", questionText: "Si può sorpassare in curva", correctAnswer: false, imageKey: null },
      { id: "q3", questionText: "Il triangolo va messo a 50 m", correctAnswer: true, imageKey: null },
    );
  });

  it("chiuso dal docente: stesso code, voto e risposte in ordine; sale rev; chi non ha risposto = non fatto", async () => {
    const { code, token, blockId } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));

    const primo = await quizChiuso(blockId, code, ["q1", "q2", "q3"], [true, true, null], "10");
    // Chiuso ma non ancora salvato: niente quiz finiti (nessuna lettura del DB).
    const prima = await myTheoryLive(null, at("17:10", "40"));
    if (prima.kind !== "live") throw new Error("live atteso");
    expect(prima.live.quiz).toBeNull();
    expect(prima.live.quizzesDone).toEqual([]);

    await markLessonQuizSaved(blockId, primo, tick("17:10", "45"));
    expect((await myTheoryLive(prima.live.rev, at("17:10", "50"))).kind).toBe("live"); // rev cambiato: niente 204
    const dopo = await myTheoryLive(null, at("17:10", "50"));
    if (dopo.kind !== "live") throw new Error("live atteso");
    expect(dopo.live.quizzesDone).toHaveLength(1);
    const q = dopo.live.quizzesDone![0];
    expect(q).toMatchObject({ code: primo, questionCount: 3, correct: 1, topicTitle: "Segnali di pericolo" });
    expect(q.skipped).toBeUndefined();
    expect(q.answers).toEqual([
      { number: 1, question: "Il segnale indica una curva pericolosa a destra", given: true, correct: true, image: null }, // senza R2 nei test la firma non riesce
      { number: 2, question: "Si può sorpassare in curva", given: true, correct: false, image: null },
      { number: 3, question: "Il triangolo va messo a 50 m", given: null, correct: true, image: null },
    ]);
    expect(Date.parse(q.startedAt)).toBeLessThan(Date.parse(q.endedAt));

    // Secondo quiz: s1 non ha risposto a niente.
    const secondo = await quizChiuso(blockId, code, ["q2"], null, "20");
    await markLessonQuizSaved(blockId, secondo, tick("17:20", "45"));
    const due = await myTheoryLive(null, at("17:20", "50"));
    if (due.kind !== "live") throw new Error("live atteso");
    expect(due.live.quizzesDone!.map((d) => [d.code, d.correct, d.skipped ?? false])).toEqual([
      [primo, 1, false],
      [secondo, null, true],
    ]);
    expect(due.live.quizzesDone![1]).toMatchObject({ questionCount: 1, answers: null });
    const endedAt = Date.parse(due.live.quizzesDone![1].endedAt);
    expect(endedAt).toBe(at("17:20", "45").getTime());

    // Nelle push (nessun lettore) il campo manca.
    const push = await buildTheoryLive((await getLessonState(code))!);
    expect("quizzesDone" in push).toBe(false);
  });

  it("topics (01/01/2027): due argomenti con un quiz chiuso in mezzo; rev cambia; nelle push manca", async () => {
    fdb.addTheme({ chapterId: ch3, slug: "curva-pericolosa", title: "Curva pericolosa" });
    const { code, token, blockId } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch3 }, tick("17:02"));
    // il tema sul capitolo appena aperto completa lo stesso argomento
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch3, topicSlug: "curva-pericolosa" }, tick("17:03"));
    const quiz = await quizChiuso(blockId, code, ["q1", "q2"], [true, false], "10");
    await markLessonQuizSaved(blockId, quiz, tick("17:10", "45"));
    const prima = await myTheoryLive(null, at("17:11"));
    if (prima.kind !== "live") throw new Error("live atteso");
    const ch5 = fdb.addChapter({ chapterNumber: 5, description: "Segnali di obbligo" }).id as string;
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch5 }, tick("17:20"));
    const dopo = await myTheoryLive(prima.live.rev, at("17:20", "05"));
    if (dopo.kind !== "live") throw new Error("live atteso: rev cambiato");
    expect(dopo.live.topics).toEqual([
      {
        chapterId: ch3, number: 3, title: "Segnali di pericolo", icon: "chapter-3", source: "live",
        theme: { slug: "curva-pericolosa", title: "Curva pericolosa" }, startedAt: at("17:02").toISOString(),
      },
      { chapterId: ch5, number: 5, title: "Segnali di obbligo", icon: "chapter-5", source: "live", theme: null, startedAt: at("17:20").toISOString() },
    ]);
    expect(dopo.live.topic).toMatchObject({ number: 5 });
    expect(dopo.live.quizzesDone!.map((q) => [q.code, q.correct])).toEqual([[quiz, 2]]);
    const push = await buildTheoryLive((await getLessonState(code))!);
    expect("topics" in push).toBe(false);
  });

  it("lezione passata (02/01/2027): a «Termina» la cronologia va sul blocco; /me/theory-attendance manda topics e quizzesDone come theory-live", async () => {
    fdb.addTheme({ chapterId: ch3, slug: "curva-pericolosa", title: "Curva pericolosa" });
    const { code, token, blockId } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch3, topicSlug: "curva-pericolosa" }, tick("17:02"));
    const mio = await quizChiuso(blockId, code, ["q1", "q2"], [true, false], "10");
    await markLessonQuizSaved(blockId, mio, tick("17:10", "45"));
    // Un secondo quiz salvato solo per un compagno: per s1 è «non fatto».
    const altro = await quizChiuso(blockId, code, ["q1"], null, "12");
    const altroAt = new Date((await getLessonState(code))!.quizLinks!.find((l) => l.code === altro)!.createdAt);
    fdb.quizSessions.push({
      id: "qs-compagno", companyId: COMPANY, studentId: "s2", mode: "AULA", blockId, status: "completed",
      topicId: null, chapterId: ch3, questionIds: ["q1"], totalQuestions: 1, correctCount: 1,
      startedAt: altroAt, completedAt: at("17:12", "40"), answers: [{ questionId: "q1", studentAnswer: true }],
    });
    const ch5 = fdb.addChapter({ chapterNumber: 5, description: "Segnali di obbligo" }).id as string;
    await signalLessonChapter(luca, code, { tabId: "tab-aaaaaaaa", chapterId: ch5 }, tick("17:20"));
    const live = await myTheoryLive(null, at("17:20", "05"));
    if (live.kind !== "live") throw new Error("live atteso");
    await terminateLesson(luca, code, tick("17:25"));

    const block = fdb.blocks.find((b) => b.id === blockId)!;
    expect(block.aulaTopicHistory).toEqual([
      { chapterId: ch3, themeSlug: "curva-pericolosa", source: "live", at: at("17:02").getTime() },
      { chapterId: ch5, themeSlug: null, source: "live", at: at("17:20").getTime() },
    ]);

    // Redis sparito (dopo 2 h): conta solo il DB.
    const db = fdb.db as unknown as Record<string, Record<string, unknown>>;
    db.quizSession.groupBy = async ({ where }: { where: Record<string, unknown> }) => {
      const groups = new Map<string, { blockId: string; startedAt: Date; _max: { completedAt: Date | null; totalQuestions: number } }>();
      for (const q of fdb.quizSessions.filter((x) => matches(x, where))) {
        const key = `${q.blockId}:${(q.startedAt as Date).getTime()}`;
        const g = groups.get(key) ?? { blockId: q.blockId as string, startedAt: q.startedAt as Date, _max: { completedAt: null, totalQuestions: 0 } };
        const done = q.completedAt as Date;
        if (!g._max.completedAt || done > g._max.completedAt) g._max.completedAt = done;
        g._max.totalQuestions = Math.max(g._max.totalQuestions, q.totalQuestions as number);
        groups.set(key, g);
      }
      return [...groups.values()];
    };
    const [past] = await withPastLessonTimelines(COMPANY, "s1", [{ blockId, topics: [{ vecchio: true }] }]);
    expect(past.topics).toEqual(live.live.topics);
    expect(past.quizzesDone!.map((q) => [q.correct, q.skipped ?? false, q.questionCount])).toEqual([
      [2, false, 2],
      [null, true, 1],
    ]);
    const [fatto, saltato] = past.quizzesDone!;
    expect(fatto).toMatchObject({ code: `qs-${mio}`, endedAt: at("17:10", "31").toISOString() });
    expect(fatto.answers!.map((a) => [a.number, a.given, a.correct])).toEqual([[1, true, true], [2, false, false]]);
    expect(saltato).toMatchObject({ code: `aula-${altroAt.getTime()}`, startedAt: altroAt.toISOString(), endedAt: at("17:12", "40").toISOString(), answers: null });

    // Lezione chiusa prima (senza cronologia): solo l'argomento del blocco, con l'ora solo se scelto in agenda.
    block.aulaTopicHistory = null;
    block.chapterId = ch3;
    block.topicSource = "chosen";
    const [vecchia] = await withPastLessonTimelines(COMPANY, "s1", [{ blockId, topics: [] }]);
    expect(vecchia.topics).toEqual([
      { chapterId: ch3, number: 3, title: "Segnali di pericolo", icon: "chapter-3", source: "chosen", theme: null, startedAt: (block.startsAt as Date).toISOString() },
    ]);
    block.topicSource = "live";
    const [presa] = await withPastLessonTimelines(COMPANY, "s1", [{ blockId, topics: [] }]);
    expect(presa.topics![0]).not.toHaveProperty("startedAt");
    // Presa in Aula, senza capitolo sul blocco: il più seguito di `aulaTopics`, col tema se ne ha uno solo, senza ora.
    block.chapterId = null;
    block.topicSource = null;
    block.aulaTopics = [
      { chapterId: ch5, number: 5, title: "Segnali di obbligo", secs: 300, slides: 4, topics: [{ slug: "rotatoria", title: "Rotatoria", slides: 4 }] },
      { chapterId: ch3, number: 3, title: "Segnali di pericolo", secs: 60, slides: 1, topics: [] },
    ];
    const [daAula] = await withPastLessonTimelines(COMPANY, "s1", [{ blockId, topics: [] }]);
    expect(daAula.topics).toEqual([
      { chapterId: ch5, number: 5, title: "Segnali di obbligo", icon: "chapter-5", source: "live", theme: { slug: "rotatoria", title: "Rotatoria" } },
    ]);
    block.aulaTopics = null;
    const [niente] = await withPastLessonTimelines(COMPANY, "s1", [{ blockId, topics: [] }]);
    expect(niente.topics).toEqual([]);
  });

  it("il quiz ancora aperto non è fra i finiti", async () => {
    const { code, token, blockId } = await openLesson();
    await checkInToLesson(code, token, at("17:00", "10"));
    const primo = await quizChiuso(blockId, code, ["q1"], [true], "10");
    await markLessonQuizSaved(blockId, primo, tick("17:10", "45"));
    const aperto = await claimJoinCode("quiz");
    await createSession({ code: aperto, lessonId: null, companyId: COMPANY, chapterId: ch3, blockId, teacherId: "u-luca", mode: "LIVE", questionIds: ["q2"], now: Date.now() });
    await linkQuizToLesson((await getLessonState(code))!, aperto, ch3, tick("17:15"));
    const live = await myTheoryLive(null, at("17:15", "05"));
    if (live.kind !== "live") throw new Error("live atteso");
    expect(live.live.quiz?.code).toBe(aperto);
    expect(live.live.quizzesDone!.map((d) => d.code)).toEqual([primo]);
  });
});

describe("nextTopicHistory (01/01/2027)", () => {
  const st = (topicChapterId: string | null, topicThemeSlug: string | null = null, topicSince: number | null = 1) => ({
    topicChapterId, topicThemeSlug, topicSource: "live" as const, topicSince,
  });
  it("capitolo nuovo = argomento nuovo; stesso argomento = niente; tema che completa l'ultimo", () => {
    let h = nextTopicHistory(null, st("A", null, 10), 10);
    expect(h).toEqual([{ chapterId: "A", themeSlug: null, source: "live", at: 10 }]);
    h = nextTopicHistory({ ...st("A", null, 10), topicHistory: h }, st("A", null, 10), 20);
    expect(h).toHaveLength(1);
    h = nextTopicHistory({ ...st("A", null, 10), topicHistory: h }, st("A", "t1", 10), 30);
    expect(h).toEqual([{ chapterId: "A", themeSlug: "t1", source: "live", at: 10 }]);
    h = nextTopicHistory({ ...st("A", "t1", 10), topicHistory: h }, st("A", "t2", 10), 40);
    expect(h.map((x) => [x.chapterId, x.themeSlug, x.at])).toEqual([["A", "t1", 10], ["A", "t2", 40]]);
    h = nextTopicHistory({ ...st("A", "t2", 10), topicHistory: h }, st("B", null, 50), 50);
    h = nextTopicHistory({ ...st("B", null, 50), topicHistory: h }, st("A", "t1", 60), 60);
    expect(h.map((x) => x.chapterId)).toEqual(["A", "A", "B", "A"]);
  });
  it("stato di prima senza cronologia: parte dall'argomento che aveva; senza argomento resta vuota", () => {
    expect(nextTopicHistory(st("A", "t1", 5), st("B", null, 9), 9).map((x) => [x.chapterId, x.at])).toEqual([["A", 5], ["B", 9]]);
    expect(nextTopicHistory(null, st(null, null, null), 1)).toEqual([]);
    expect(nextTopicHistory({ ...st("A"), topicHistory: [{ chapterId: "A", themeSlug: null, source: "live", at: 1 }] }, st(null, null, null), 2)).toHaveLength(1);
  });
});
