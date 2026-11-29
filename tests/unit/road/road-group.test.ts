import { isYardKind, resolveMarkerLabel, ROAD_YARD_MARKERS } from "@/lib/autoscuole/road/catalog";
import { roadSessionMode } from "@/lib/autoscuole/road/road-exam";
import {
  outingShare,
  canRunRoadGroup,
  planDriverSwitch,
  planGroupAttendance,
  resolveGroupSurface,
  seatAttendance,
  segmentsDistanceMeters,
  studentShare,
  trackSegments,
  turnIntervals,
  type RoadTurn,
  type TrackPoint,
} from "@/lib/autoscuole/road/road-group";

const at = (min: number) => new Date(Date.UTC(2026, 10, 29, 9, min, 0));

describe("REG-801 Road di gruppo — strada o piazzale", () => {
  it("gruppo auto: sempre strada, niente da salvare", () => {
    expect(resolveGroupSurface({ kind: "standard", motoLessonType: null })).toEqual({ surface: "road", saveMotoLessonType: null });
    expect(resolveGroupSurface({ kind: "standard", motoLessonType: null }, "yard")?.surface).toBe("road");
  });
  it("gruppo moto: Birilli = piazzale, Strada = strada (la richiesta non conta)", () => {
    expect(resolveGroupSurface({ kind: "moto", motoLessonType: "birilli" }, "road")).toEqual({ surface: "yard", saveMotoLessonType: null });
    expect(resolveGroupSurface({ kind: "moto", motoLessonType: "strada" }, "yard")).toEqual({ surface: "road", saveMotoLessonType: null });
  });
  it("gruppo moto senza tipo: sceglie l'istruttore e il tipo si salva", () => {
    expect(resolveGroupSurface({ kind: "moto", motoLessonType: null })).toBeNull();
    expect(resolveGroupSurface({ kind: "moto", motoLessonType: null }, "yard")).toEqual({ surface: "yard", saveMotoLessonType: "birilli" });
    expect(resolveGroupSurface({ kind: "moto", motoLessonType: null }, "road")).toEqual({ surface: "road", saveMotoLessonType: "strada" });
  });
  it("la sessione di gruppo ha il suo modo", () => {
    expect(roadSessionMode("group")).toBe("group");
    expect(roadSessionMode("exam")).toBe("exam");
    expect(roadSessionMode("altro")).toBe("lesson");
  });
});

describe("REG-801 Road di gruppo — chi avvia e chi c'è", () => {
  it("avviano l'istruttore della guida e i colleghi, gli altri no", () => {
    const g = { instructorId: "i1", coInstructorIds: ["i2"] };
    expect(canRunRoadGroup(g, "i1")).toBe(true);
    expect(canRunRoadGroup(g, "i2")).toBe(true);
    expect(canRunRoadGroup(g, "i3")).toBe(false);
    expect(canRunRoadGroup(g, null)).toBe(false);
  });

  const seats = [
    { id: "c", studentId: "s3", status: "scheduled" },
    { id: "a", studentId: "s1", status: "confirmed" },
    { id: "b", studentId: "s2", status: "checked_in" },
    { id: "x", studentId: "s9", status: "cancelled" },
  ];
  it("tutti presenti di default; l'àncora è il posto con l'id più piccolo", () => {
    const plan = planGroupAttendance(seats);
    expect(plan.present.map((s) => s.id).sort()).toEqual(["a", "b", "c"]);
    expect(plan.absent).toEqual([]);
    expect(plan.anchor?.id).toBe("a");
  });
  it("gli assenti escono e l'àncora passa al primo presente", () => {
    const plan = planGroupAttendance(seats, ["a"]);
    expect(plan.present.map((s) => s.id).sort()).toEqual(["b", "c"]);
    expect(plan.absent.map((s) => s.id)).toEqual(["a"]);
    expect(plan.anchor?.id).toBe("b");
  });
  it("un posto annullato o sconosciuto fra gli assenti si segnala", () => {
    expect(planGroupAttendance(seats, ["x", "zzz"]).unknown).toEqual(["x", "zzz"]);
  });
  it("chi era già assente resta assente; tutti assenti = nessuna àncora", () => {
    const plan = planGroupAttendance([{ id: "a", studentId: "s1", status: "no_show" }, { id: "b", studentId: "s2", status: "scheduled" }], ["b"]);
    expect(plan.present).toEqual([]);
    expect(plan.absent.map((s) => s.id).sort()).toEqual(["a", "b"]);
    expect(plan.anchor).toBeNull();
  });
  it("presenza nelle liste: assente, uscito prima, presente", () => {
    expect(seatAttendance({ status: "no_show" }, null)).toBe("absent");
    expect(seatAttendance({ status: "checked_in" }, { leftAt: null })).toBe("present");
    expect(seatAttendance({ status: "completed" }, { leftAt: at(30) })).toBe("left");
    // A guida finita: chi è uscito prima resta «uscito», chi c'era fino in fondo «presente».
    expect(seatAttendance({ status: "completed" }, { leftAt: at(30) }, at(60))).toBe("left");
    expect(seatAttendance({ status: "completed" }, { leftAt: at(60) }, at(60))).toBe("present");
  });
});

describe("REG-801 Road di gruppo — «chi guida adesso»", () => {
  const turn = (id: string, studentId: string, from: number, to: number | null): RoadTurn => ({
    id,
    studentId,
    startedAt: at(from),
    endedAt: to == null ? null : at(to),
  });

  it("primo turno: si apre e basta", () => {
    expect(planDriverSwitch([], "s1", at(0))).toEqual({ close: [], open: "s1", at: at(0) });
  });
  it("cambio: chiude il turno aperto e apre il nuovo alla stessa ora", () => {
    expect(planDriverSwitch([turn("t1", "s1", 0, null)], "s2", at(20))).toEqual({ close: ["t1"], open: "s2", at: at(20) });
  });
  it("stesso allievo già alla guida: niente da fare", () => {
    expect(planDriverSwitch([turn("t1", "s1", 0, null)], "s1", at(20))).toEqual({ close: [], open: null, at: at(20) });
  });
  it("nessuno alla guida: chiude soltanto", () => {
    expect(planDriverSwitch([turn("t1", "s1", 0, null)], null, at(20))).toEqual({ close: ["t1"], open: null, at: at(20) });
  });
  it("un cambio arrivato in ritardo non va prima dell'inizio del turno aperto", () => {
    expect(planDriverSwitch([turn("t1", "s1", 10, null)], "s2", at(5)).at).toEqual(at(10));
  });

  it("i tratti di un allievo: uniti, in ordine, il turno aperto arriva alla fine", () => {
    const turns = [turn("t3", "s1", 40, null), turn("t1", "s1", 0, 10), turn("t2", "s2", 10, 40), turn("t4", "s1", 10, 12)];
    expect(turnIntervals(turns, "s1", at(55))).toEqual([
      [at(0).getTime(), at(12).getTime()],
      [at(40).getTime(), at(55).getTime()],
    ]);
    expect(turnIntervals(turns, "s2", at(55))).toEqual([[at(10).getTime(), at(40).getTime()]]);
    expect(turnIntervals(turns, "s3", at(55))).toEqual([]);
  });
});

describe("REG-801 Road di gruppo — la parte di ogni allievo", () => {
  // Un punto al minuto verso nord: ~111 m fra un punto e l'altro.
  const track: TrackPoint[] = Array.from({ length: 61 }, (_, i) => [45 + i * 0.001, 9, at(i).getTime()]);
  const turns = [
    { studentId: "s1", startedAt: at(0), endedAt: at(20) },
    { studentId: "s2", startedAt: at(20), endedAt: at(40) },
    { studentId: "s1", startedAt: at(40), endedAt: null },
  ];
  const base = { surface: "road" as const, track, joinedAt: at(0), leftAt: null, sessionEnd: at(60) };

  it("auto con turni: solo i tratti in cui guidava lui, staccati", () => {
    const mine = studentShare({ ...base, turns, studentId: "s1" });
    expect(mine.byTurns).toBe(true);
    expect(mine.segments).toHaveLength(2);
    expect(mine.segments[0][0][2]).toBe(at(0).getTime());
    expect(mine.segments[0].at(-1)?.[2]).toBe(at(20).getTime());
    expect(mine.segments[1][0][2]).toBe(at(40).getTime());
    expect(mine.durationSec).toBe(40 * 60);
    // 20 + 20 tratti da ~111 m: il salto fra i due pezzi non conta.
    expect(mine.distanceMeters).toBeGreaterThan(4300);
    expect(mine.distanceMeters).toBeLessThan(4600);

    const other = studentShare({ ...base, turns, studentId: "s2" });
    expect(other.segments).toHaveLength(1);
    expect(other.durationSec).toBe(20 * 60);
  });
  it("chi non ha mai guidato non ha tratti", () => {
    const none = studentShare({ ...base, turns, studentId: "s3" });
    expect(none.segments).toEqual([]);
    expect(none.distanceMeters).toBe(0);
    expect(none.durationSec).toBe(0);
  });
  it("senza turni (moto su strada): la traccia dell'uscita finché c'era", () => {
    const moto = studentShare({ ...base, turns: [], studentId: "s1", joinedAt: at(10), leftAt: at(30) });
    expect(moto.byTurns).toBe(false);
    expect(moto.segments).toHaveLength(1);
    expect(moto.segments[0][0][2]).toBe(at(10).getTime());
    expect(moto.segments[0].at(-1)?.[2]).toBe(at(30).getTime());
    expect(moto.durationSec).toBe(20 * 60);
  });
  it("«Ha finito» taglia anche il turno aperto", () => {
    const left = studentShare({ ...base, turns, studentId: "s1", leftAt: at(50) });
    expect(left.segments[1].at(-1)?.[2]).toBe(at(50).getTime());
    expect(left.durationSec).toBe(30 * 60);
  });
  it("piazzale: niente traccia né km, restano i minuti", () => {
    const yard = studentShare({ ...base, surface: "yard", turns: [], studentId: "s1" });
    expect(yard.segments).toEqual([]);
    expect(yard.distanceMeters).toBe(0);
    expect(yard.durationSec).toBe(60 * 60);
  });
  it("un tratto con un punto solo non è un tratto", () => {
    expect(trackSegments(track, [[at(5).getTime(), at(5).getTime() + 1000]])).toEqual([]);
    expect(segmentsDistanceMeters([])).toBe(0);
  });
});

describe("REG-801 Piazzale — voci delle segnalazioni", () => {
  it("gli esercizi hanno la loro etichetta", () => {
    expect(isYardKind("yard:slalom")).toBe(true);
    expect(isYardKind("stop")).toBe(false);
    for (const m of ROAD_YARD_MARKERS) expect(resolveMarkerLabel(`yard:${m.key}`, [])).toBe(m.label);
  });
  it("un esercizio sconosciuto non passa; le voci di sempre restano", () => {
    expect(resolveMarkerLabel("yard:impennata", [], "Impennata")).toBeNull();
    expect(resolveMarkerLabel("stop", [])).toBe("Stop");
    expect(resolveMarkerLabel("custom:ab", [{ id: "ab", label: "Casco" }])).toBe("Casco");
  });
});

describe("REG-801 — l'uscita vista dall'allievo (striscia dei turni)", () => {
  const turns = [
    { studentId: "s1", startedAt: at(0), endedAt: at(15) },
    { studentId: "s2", startedAt: at(15), endedAt: at(45) },
    { studentId: "s1", startedAt: at(45), endedAt: null },
  ];
  it("i suoi turni come frazioni della durata dell'uscita", () => {
    const o = outingShare({ turns, studentId: "s1", startedAt: at(0), sessionEnd: at(60), leftAt: null });
    expect(o.durationSec).toBe(3600);
    expect(o.mine).toEqual([
      [0, 0.25],
      [0.75, 1],
    ]);
  });
  it("«Ha finito» chiude il turno aperto prima della fine", () => {
    const o = outingShare({ turns, studentId: "s1", startedAt: at(0), sessionEnd: at(60), leftAt: at(51) });
    expect(o.mine[1]).toEqual([0.75, 0.85]);
  });
  it("senza turni (moto, piazzale) la striscia non c'è", () => {
    const o = outingShare({ turns: [], studentId: "s1", startedAt: at(0), sessionEnd: at(60), leftAt: null });
    expect(o).toEqual({ durationSec: 3600, mine: [] });
  });
});
