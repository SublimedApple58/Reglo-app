import {
  REQUIRED_DRIVING_MINUTES,
  REQUIRED_LESSONS_COUNT,
  creditedMinutes,
  lessonMinutes,
  mandatoryHoursProgress,
  mandatoryLessonIds,
  studentDrivingProgress,
} from "@/lib/autoscuole/mandatory-lessons";

const at = (iso: string) => new Date(iso);
const lesson = (startIso: string, minutes: number | null) => ({
  startsAt: at(startIso),
  endsAt:
    minutes === null
      ? null
      : new Date(at(startIso).getTime() + minutes * 60 * 1000),
});
const lessons = (...minutes: Array<number | null>) =>
  minutes.map((m, i) => lesson(`2026-09-${String(10 + i).padStart(2, "0")}T09:00:00Z`, m));

describe("guide obbligatorie — contatore a ore (segnalazione Ricca)", () => {
  it("la soglia è di 6 ore", () => {
    expect(REQUIRED_DRIVING_MINUTES).toBe(360);
  });

  it("quattro mezz'ore fanno 2 ore (prima: 0/6)", () => {
    expect(mandatoryHoursProgress(lessons(30, 30, 30, 30)).completedMinutes).toBe(120);
  });

  it("una mezz'ora vale mezz'ora, non una guida", () => {
    expect(mandatoryHoursProgress(lessons(30)).completedMinutes).toBe(30);
  });

  it("le guide Road a fine reale contano (55' e 65' = 2 ore)", () => {
    expect(mandatoryHoursProgress(lessons(55, 65)).completedMinutes).toBe(120);
  });

  it("un'ora Road da 55' vale un'ora (tolleranza 5')", () => {
    expect(creditedMinutes(55)).toBe(60);
    expect(creditedMinutes(50)).toBe(30);
    expect(creditedMinutes(7)).toBe(0);
  });

  it("completa a 6 ore e non va sotto zero il residuo", () => {
    const done = mandatoryHoursProgress(lessons(60, 60, 60, 60, 60, 60, 60));
    expect(done.isCompleted).toBe(true);
    expect(done.remainingMinutes).toBe(0);
    const half = mandatoryHoursProgress(lessons(60, 60, 30));
    expect(half).toEqual({
      completedMinutes: 150,
      requiredMinutes: 360,
      remainingMinutes: 210,
      isCompleted: false,
    });
  });

  it("soglia diversa (es. 8 ore) senza toccare il calcolo", () => {
    expect(mandatoryHoursProgress(lessons(60, 60, 60, 60, 60, 60), 480).isCompleted).toBe(false);
  });

  it("ignora guide senza fine o con fine prima dell'inizio", () => {
    expect(lessonMinutes(lesson("2026-09-18T09:00:00Z", null))).toBe(0);
    expect(lessonMinutes(lesson("2026-09-18T09:00:00Z", -60))).toBe(0);
  });
});

// REG-838 — la scritta «Obbligatoria» (flag `mandatoryLesson`) segue la stessa
// regola a minuti del contatore.
const guide = (
  id: string,
  startIso: string,
  minutes: number | null,
  status = "scheduled",
) => ({ id, status, ...lesson(startIso, minutes) });
const day = (i: number) => `2026-11-${String(1 + i).padStart(2, "0")}T09:00:00Z`;
const series = (minutes: number[], status = "scheduled") =>
  minutes.map((m, i) => guide(`g${i + 1}`, day(i), m, status));

describe("guide obbligatorie — quali guide (REG-838)", () => {
  it("due guide da 30' sono riconosciute (prima no)", () => {
    expect([...mandatoryLessonIds(series([30, 30]), [])]).toEqual(["g1", "g2"]);
  });

  it("12 mezz'ore sono tutte obbligatorie, la tredicesima no", () => {
    const ids = mandatoryLessonIds(series(Array(13).fill(30)), []);
    expect(ids.size).toBe(12);
    expect(ids.has("g13")).toBe(false);
  });

  it("6 guide da 60' esatte: obbligatorie, la settima no", () => {
    const ids = mandatoryLessonIds(series(Array(7).fill(60)), []);
    expect(ids.size).toBe(6);
    expect(ids.has("g7")).toBe(false);
  });

  it("le guide da 90' contano i loro minuti: 4 obbligatorie, la quinta no", () => {
    const ids = mandatoryLessonIds(series([90, 90, 90, 90, 90]), []);
    expect([...ids]).toEqual(["g1", "g2", "g3", "g4"]);
  });

  it("guide Road da 55': sei fanno 6 ore come nel contatore (tolleranza 5')", () => {
    const ids = mandatoryLessonIds(series(Array(8).fill(55)), []);
    // 6 × 55' = 330' → nel contatore 5,5 h: la settima serve ancora.
    expect(ids.size).toBe(7);
    expect(ids.has("g8")).toBe(false);
  });

  it("annullate e assenze non consumano ore e non sono obbligatorie", () => {
    const guides = [
      guide("a", day(0), 60, "cancelled"),
      guide("b", day(1), 60, "no_show"),
      ...series(Array(6).fill(60)),
      guide("dopo", day(20), 60),
    ];
    const ids = mandatoryLessonIds(guides, []);
    expect(ids.has("a")).toBe(false);
    expect(ids.has("b")).toBe(false);
    expect(ids.size).toBe(6);
    expect(ids.has("dopo")).toBe(false);
  });

  it("contano fatte e in programma, in ordine di data", () => {
    const guides = [
      guide("futura", "2026-12-20T09:00:00Z", 60),
      ...series(Array(6).fill(60), "completed"),
    ];
    // Le sei fatte (novembre) riempiono l'obbligo: la futura non è obbligatoria.
    expect(mandatoryLessonIds(guides, []).has("futura")).toBe(false);
  });

  it("conta solo il percorso in corso: con la seconda patente l'obbligo riparte", () => {
    const paths = [
      { id: "B", status: "obtained", startedAt: at("2026-01-01T00:00:00Z") },
      { id: "A", status: "active", startedAt: at("2026-10-31T00:00:00Z") },
    ];
    const guides = [
      ...Array.from({ length: 6 }, (_, i) =>
        guide(`vecchia${i}`, `2026-03-${String(10 + i)}T09:00:00Z`, 60, "completed"),
      ),
      ...series([60, 60]),
    ];
    const ids = mandatoryLessonIds(guides, paths);
    expect([...ids].sort()).toEqual(["g1", "g2"]);
  });
});

describe("avanzamento dell'obbligo (scheda web e API app, REG-838)", () => {
  it("minuti a mezz'ore e campi storici a conteggio", () => {
    expect(studentDrivingProgress(lessons(30, 30, 60), [])).toEqual({
      completedMinutes: 120,
      requiredMinutes: REQUIRED_DRIVING_MINUTES,
      remainingMinutes: 240,
      isCompleted: false,
      completedLessons: 3,
      requiredLessons: REQUIRED_LESSONS_COUNT,
      remaining: 3,
    });
  });

  it("conta solo il percorso in corso", () => {
    const paths = [
      { id: "B", status: "obtained", startedAt: at("2026-01-01T00:00:00Z") },
      { id: "A", status: "active", startedAt: at("2026-09-12T00:00:00Z") },
    ];
    // lessons() parte dal 10/09: le prime due cadono nel percorso B.
    const progress = studentDrivingProgress(lessons(60, 60, 30, 30), paths);
    expect(progress.completedMinutes).toBe(60);
    expect(progress.completedLessons).toBe(2);
  });
});
