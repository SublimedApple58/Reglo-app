/** Lezioni v2 — promemoria delle lezioni teoriche (Fase 7): regole pure. */
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/notify", () => ({ notifyAutoscuolaUser: jest.fn(), PUSH_ONLY: ["push"] }));

import {
  THEORY_V2_REMINDERS,
  cancelledTexts,
  dedupKey,
  movedText,
  planTheoryReminders,
  soonSendAt,
  type ReminderLesson,
} from "@/lib/autoscuole/theory-lesson-reminders";

// 29/12 e 30/12 sono d'inverno: Roma = UTC+1.
const rome = (day: string, hm: string) => new Date(`${day}T${hm}:00+01:00`);
const lesson = (over: Partial<ReminderLesson> = {}): ReminderLesson => ({
  id: "b1",
  companyId: "c1",
  startsAt: rome("2026-12-30", "18:00"),
  endsAt: rome("2026-12-30", "19:30"),
  origin: null,
  aulaStartedAt: null,
  aulaEndedAt: null,
  attendanceTakenAt: null,
  chapter: { chapterNumber: 2, title: "Segnali di pericolo" },
  rsvps: [{ studentId: "s1", createdAt: rome("2026-12-28", "10:00") }],
  present: [],
  ...over,
});

it("spenti nel codice", () => expect(THEORY_V2_REMINDERS).toBe(false));

it("sera prima alle 19:00, una push per allievo anche con più lezioni", () => {
  const now = rome("2026-12-29", "19:00");
  const one = planTheoryReminders([lesson()], now, new Set());
  expect(one).toHaveLength(1);
  expect(one[0]).toMatchObject({ kind: "theory_lesson_eve", title: "Domani c'è lezione", body: "Segnali di pericolo alle 18:00. Ti aspettiamo in aula." });
  const two = planTheoryReminders([lesson(), lesson({ id: "b2", startsAt: rome("2026-12-30", "10:00") })], now, new Set());
  expect(two).toHaveLength(1);
  expect(two[0].body).toBe("Domani hai 2 lezioni: 10:00 e 18:00.");
  expect(two[0].lessons.map((l) => l.id)).toEqual(["b2", "b1"]);
  expect(planTheoryReminders([lesson()], rome("2026-12-29", "19:01"), new Set())).toHaveLength(0);
  expect(planTheoryReminders([lesson({ origin: "aula" })], now, new Set())).toHaveLength(0);
});

it("senza argomento il testo dice «lezione di teoria»", () => {
  const out = planTheoryReminders([lesson({ chapter: null })], rome("2026-12-29", "19:00"), new Set());
  expect(out[0].body).toBe("Domani alle 18:00 c'è lezione di teoria.");
});

it("2 h prima, mai prima delle 07:30, solo se mancano 30'", () => {
  expect(soonSendAt(rome("2026-12-30", "18:00"))).toEqual(rome("2026-12-30", "16:00"));
  expect(soonSendAt(rome("2026-12-30", "09:00"))).toEqual(rome("2026-12-30", "07:30"));
  expect(soonSendAt(rome("2026-12-30", "07:45"))).toBeNull();
  const out = planTheoryReminders([lesson()], rome("2026-12-30", "16:03"), new Set());
  expect(out).toEqual([expect.objectContaining({ kind: "theory_lesson_soon", body: "Alle 18:00: Segnali di pericolo." })]);
  // «ci sarò» arrivato dopo l'ora del promemoria: niente
  const late = lesson({ rsvps: [{ studentId: "s1", createdAt: rome("2026-12-30", "16:30") }] });
  expect(planTheoryReminders([late], rome("2026-12-30", "16:03"), new Set())).toHaveLength(0);
  // già avviata in Aula: niente
  expect(planTheoryReminders([lesson({ aulaStartedAt: rome("2026-12-30", "15:50") })], rome("2026-12-30", "16:03"), new Set())).toHaveLength(0);
});

it("anti-doppioni: chiave con startsAt (spostata = riparte)", () => {
  const l = lesson();
  const sent = new Set([dedupKey("theory_lesson_soon", "b1", "s1", l.startsAt)]);
  expect(planTheoryReminders([l], rome("2026-12-30", "16:03"), sent)).toHaveLength(0);
  const moved = lesson({ startsAt: rome("2026-12-30", "18:30"), endsAt: rome("2026-12-30", "20:00") });
  expect(planTheoryReminders([moved], rome("2026-12-30", "16:33"), sent)).toHaveLength(1);
});

it("ripasso ai presenti 1 h dopo la fine vera; «persa» solo con un registro", () => {
  const ended = lesson({ present: ["s2"], aulaEndedAt: rome("2026-12-30", "19:10") });
  const review = planTheoryReminders([ended], rome("2026-12-30", "20:12"), new Set());
  expect(review).toEqual([expect.objectContaining({ kind: "theory_lesson_review", studentId: "s2", title: "Ripassa Segnali di pericolo" })]);
  // senza registro (né Aula né appello) nessuno è accusato di essere assente
  expect(planTheoryReminders([lesson()], rome("2026-12-30", "21:35"), new Set())).toHaveLength(0);
  const withRegister = lesson({ attendanceTakenAt: rome("2026-12-30", "18:10") });
  expect(planTheoryReminders([withRegister], rome("2026-12-30", "21:35"), new Set())).toEqual([
    expect.objectContaining({ kind: "theory_lesson_missed", studentId: "s1", title: "Te la sei persa?" }),
  ]);
  // senza argomento niente ripasso né «persa»
  expect(planTheoryReminders([lesson({ chapter: null, present: ["s2"] })], rome("2026-12-30", "20:35"), new Set())).toHaveLength(0);
});

it("annullata e spostata: testi", () => {
  const now = rome("2026-12-29", "12:00");
  const l = { id: "b1", companyId: "c1", startsAt: rome("2026-12-30", "18:00"), chapterTitle: "Segnali di pericolo" };
  expect(cancelledTexts([l], now)).toEqual({ title: "Lezione annullata", body: "Quella di domani alle 18:00 su Segnali di pericolo non si fa più." });
  expect(cancelledTexts([l, { ...l, id: "b2" }, { ...l, id: "b3" }], now).title).toBe("3 lezioni annullate");
  expect(movedText({ ...l, startsAt: rome("2027-01-07", "18:00") }, now)).toEqual({ title: "Lezione spostata", body: "Segnali di pericolo ora è giovedì 7 gennaio alle 18:00." });
});
