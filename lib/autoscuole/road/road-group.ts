import { haversineMeters } from "@/lib/autoscuole/road/geo";

/**
 * REG-801 Road per le guide di gruppo — regole pure (niente DB).
 * Decisioni di Tiziano (29/11/2026), piano `plans/road/011-road-gruppo.md`:
 * - una sola sessione per uscita; segnalazioni, pagellino e resoconto per allievo;
 * - niente convoglio: il telefono dell'allievo non si traccia mai;
 * - gruppi auto: «chi guida adesso» a turni, l'allievo dopo vede solo i tratti
 *   in cui guidava lui;
 * - gruppi moto in Birilli: «piazzale», senza mappa né GPS; in Strada la mappa
 *   resta (l'istruttore è nell'auto al seguito, come REG-753).
 */

export type RoadSurface = "road" | "yard";
export const roadSurface = (v: unknown): RoadSurface => (v === "yard" ? "yard" : "road");

export type GroupKind = "standard" | "moto";
export const groupKind = (v: unknown): GroupKind => (v === "moto" ? "moto" : "standard");

/**
 * Dove si svolge l'uscita. Gruppo auto = strada. Gruppo moto: lo decide il tipo
 * («birilli» = piazzale, «strada» = strada); senza tipo lo sceglie l'istruttore
 * all'avvio (`requested`) e il tipo si salva sulla guida (`saveMotoLessonType`).
 * `null` = manca la scelta.
 */
export function resolveGroupSurface(
  group: { kind: string; motoLessonType: string | null },
  requested?: unknown,
): { surface: RoadSurface; saveMotoLessonType: "birilli" | "strada" | null } | null {
  if (groupKind(group.kind) !== "moto") return { surface: "road", saveMotoLessonType: null };
  if (group.motoLessonType === "birilli") return { surface: "yard", saveMotoLessonType: null };
  if (group.motoLessonType === "strada") return { surface: "road", saveMotoLessonType: null };
  if (requested === "yard") return { surface: "yard", saveMotoLessonType: "birilli" };
  if (requested === "road") return { surface: "road", saveMotoLessonType: "strada" };
  return null;
}

/** Chi può avviare Road sul gruppo: l'istruttore della guida o un collega (REG-585). */
export function canRunRoadGroup(
  group: { instructorId: string | null; coInstructorIds: readonly string[] },
  instructorId: string | null,
): boolean {
  if (!instructorId) return false;
  return group.instructorId === instructorId || group.coInstructorIds.includes(instructorId);
}

/** Stati di un posto da cui si può partire (come le guide singole). */
export const GROUP_SEAT_STARTABLE = ["scheduled", "confirmed", "checked_in"] as const;

export type GroupSeat = { id: string; studentId: string | null; status: string };

/**
 * «Chi c'è?» all'avvio: tutti presenti salvo quelli indicati. I posti annullati
 * non contano; un posto già segnato assente resta assente. `anchor` = il posto a
 * cui si àncora la sessione (id più piccolo fra i presenti: stabile).
 */
export function planGroupAttendance<T extends GroupSeat>(seats: readonly T[], absentIds: readonly string[] = []) {
  const absentSet = new Set(absentIds);
  const live = seats.filter((s) => s.studentId && s.status !== "cancelled");
  const present = live.filter(
    (s) => (GROUP_SEAT_STARTABLE as readonly string[]).includes(s.status) && !absentSet.has(s.id),
  );
  const absent = live.filter((s) => !present.includes(s) && (absentSet.has(s.id) || s.status === "no_show"));
  const anchor = present.length ? [...present].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0] : null;
  const unknown = absentIds.filter((id) => !live.some((s) => s.id === id));
  return { present, absent, anchor, unknown };
}

// ─── turni «chi guida adesso» (gruppi auto) ─────────────────────────────────

export type RoadTurn = { id: string; studentId: string; startedAt: Date; endedAt: Date | null };

/**
 * Cambio turno a `at`: chiude il turno aperto e ne apre uno per `studentId`
 * (null = nessuno alla guida: cambio in corso, sosta). Stesso allievo già alla
 * guida = niente da fare. Un cambio arrivato in ritardo (`at` prima dell'inizio
 * del turno aperto) si appoggia all'inizio di quel turno.
 */
export function planDriverSwitch(turns: readonly RoadTurn[], studentId: string | null, at: Date) {
  const open = turns.filter((t) => !t.endedAt);
  if (studentId && open.length === 1 && open[0].studentId === studentId) return { close: [], open: null, at };
  const when = open.reduce((max, t) => (t.startedAt > max ? t.startedAt : max), at);
  return {
    close: open.map((t) => t.id),
    open: studentId,
    at: when,
  };
}

/** I tratti di tempo `[fromMs, toMs]` in cui l'allievo guidava, uniti e in ordine. */
export function turnIntervals(
  turns: readonly Pick<RoadTurn, "studentId" | "startedAt" | "endedAt">[],
  studentId: string,
  sessionEnd: Date,
): Array<[number, number]> {
  const raw = turns
    .filter((t) => t.studentId === studentId)
    .map((t) => [t.startedAt.getTime(), Math.min((t.endedAt ?? sessionEnd).getTime(), sessionEnd.getTime())] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of raw) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export type TrackPoint = [number, number, number];

/**
 * La traccia dell'uscita (`[lat, lng, tMs]`) tagliata sui tratti dell'allievo:
 * un pezzo per tratto, solo quelli con almeno due punti.
 */
export function trackSegments(track: readonly TrackPoint[], intervals: readonly [number, number][]): TrackPoint[][] {
  const out: TrackPoint[][] = [];
  for (const [from, to] of intervals) {
    const piece = track.filter((p) => p[2] >= from && p[2] <= to);
    if (piece.length >= 2) out.push(piece);
  }
  return out;
}

/** Metri di una traccia a pezzi (i salti fra un pezzo e l'altro non contano). */
export function segmentsDistanceMeters(segments: readonly TrackPoint[][]): number {
  let m = 0;
  for (const seg of segments) {
    for (let i = 1; i < seg.length; i++) m += haversineMeters(seg[i - 1][0], seg[i - 1][1], seg[i][0], seg[i][1]);
  }
  return Math.round(m);
}

export const intervalsSeconds = (intervals: readonly [number, number][]) =>
  Math.round(intervals.reduce((s, [a, b]) => s + (b - a), 0) / 1000);

/**
 * Il resoconto di UN allievo dentro l'uscita.
 * - auto con turni: solo i tratti in cui guidava lui (decisione 2);
 * - senza turni (moto su strada, o auto senza cambi segnati): la traccia
 *   dell'uscita fra il suo arrivo e la sua uscita («Ha finito»);
 * - piazzale: niente traccia.
 */
export function studentShare(input: {
  surface: RoadSurface;
  track: readonly TrackPoint[];
  turns: readonly Pick<RoadTurn, "studentId" | "startedAt" | "endedAt">[];
  studentId: string;
  joinedAt: Date;
  leftAt: Date | null;
  sessionEnd: Date;
}) {
  const until = input.leftAt && input.leftAt < input.sessionEnd ? input.leftAt : input.sessionEnd;
  const window: [number, number] = [input.joinedAt.getTime(), until.getTime()];
  if (input.surface === "yard") {
    return { segments: [] as TrackPoint[][], distanceMeters: 0, durationSec: intervalsSeconds([window]), byTurns: false };
  }
  const hasTurns = input.turns.length > 0;
  const intervals = hasTurns ? turnIntervals(input.turns, input.studentId, until) : [window];
  const segments = trackSegments(input.track, intervals);
  return {
    segments,
    distanceMeters: segmentsDistanceMeters(segments),
    durationSec: intervalsSeconds(intervals),
    byTurns: hasTurns,
  };
}

/**
 * REG-801 (Tiziano 29/11): l'uscita intera vista dall'allievo, senza nessuno
 * dentro. `mine` = i suoi tratti come frazioni 0–1 della durata dell'uscita
 * (la striscia dei turni); vuoto quando non ci sono turni (moto, piazzale):
 * lì ha guidato per tutto il tempo e la striscia non dice niente.
 */
export function outingShare(input: {
  turns: readonly Pick<RoadTurn, "studentId" | "startedAt" | "endedAt">[];
  studentId: string;
  startedAt: Date;
  sessionEnd: Date;
  leftAt: Date | null;
}) {
  const from = input.startedAt.getTime();
  const to = input.sessionEnd.getTime();
  const total = Math.max(0, to - from);
  const until = input.leftAt && input.leftAt < input.sessionEnd ? input.leftAt : input.sessionEnd;
  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(((v - from) / total) * 1000) / 1000));
  const mine =
    total > 0 && input.turns.length > 0
      ? turnIntervals(input.turns, input.studentId, until)
          .map(([a, b]) => [clamp(a), clamp(b)] as [number, number])
          .filter(([a, b]) => b > a)
      : [];
  return { durationSec: Math.round(total / 1000), mine };
}

export type GroupAttendance = "present" | "absent" | "left";

/**
 * Presenza di un posto nell'uscita, per le liste: assente, uscito prima
 * («Ha finito» prima della fine dell'uscita), presente. A guida finita chi è
 * rimasto fino in fondo resta «presente».
 */
export function seatAttendance(
  seat: { status: string },
  participant: { leftAt: Date | null } | null,
  sessionEnd: Date | null = null,
): GroupAttendance {
  if (!participant) return "absent";
  if (seat.status === "no_show") return "absent";
  if (!participant.leftAt) return "present";
  return sessionEnd && participant.leftAt >= sessionEnd ? "present" : "left";
}
