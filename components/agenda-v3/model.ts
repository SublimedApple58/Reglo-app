/**
 * Agenda v3 — dai dati della settimana ai blocchi della griglia.
 *
 * Funzioni pure, con le stesse regole dell'Agenda di oggi
 * (AutoscuoleAgendaPage, «AAP»), così la v3 mostra esattamente le stesse cose:
 * - guide annullate e pulizie dello storico fuori (AAP `filtered`), tranne i
 *   blocchi «guida annullata» se l'autoscuola li tiene (`findCancelledLessonBlocks`);
 * - una guida compare nella colonna dell'istruttore e in quella di ogni collega
 *   (`coInstructors`);
 * - un esame = un blocco per orario + istruttore, anche nelle colonne degli
 *   accompagnatori; la guida di gruppo = un blocco per `groupLessonId`;
 * - fine mancante = 30 minuti (AAP `getAppointmentEnd`);
 * - colori dal criterio di «Aspetto agenda» (eccezioni, patente o durata) e
 *   bordo delle guide automatiche (AAP `guideBlockColorStyle`).
 * In più, rispetto a oggi: i blocchi che si sovrappongono si affiancano.
 */

import type { AgendaBootstrapPayload } from "@/components/pages/Autoscuole/AutoscuoleAgendaPage";
import {
  AGENDA_COLOR_EXCEPTIONS,
  DEFAULT_AUTOMATIC_MARKER_COLOR,
  durationColorEntry,
  licenseColorEntryForTag,
  resolveColorOverride,
} from "@/lib/autoscuole/agenda-color-criterion";
import { agendaVehicleLabel } from "@/lib/autoscuole/agenda-vehicle-label";
import { asMotoLessonType, type MotoLessonType } from "@/lib/autoscuole/moto-lesson-type";
import { agendaInstructorComparator } from "@/lib/autoscuole/agenda-instructor-order";
import { findCancelledLessonBlocks } from "@/lib/autoscuole/cancelled-lesson-blocks";
import { isMotoLicenseCategory, licenseBlockTag } from "@/lib/autoscuole/license";
import { examKindOf, examLabel, examNounFor, isAnyExam, type ExamKind } from "@/lib/autoscuole/exam-kind";

/**
 * Agenda «Impegni» (REG-1005, scelta di Tiziano del 26/12): accanto
 * all'agenda degli istruttori c'è un calendario classico con gli impegni
 * dell'autoscuola che non occupano né istruttori né auto. Oggi sono gli esami
 * senza accompagnatore (teoria o guida); domani visite mediche e simili: un
 * tipo nuovo entra da `isCommitment` e dal suo blocco, la vista non cambia.
 *
 * Il calendario è la stessa griglia con UNA colonna: la settimana diventa
 * sette giorni con le ore, il giorno una colonna sola. In quella colonna non
 * si disegnano guide e non si trascina dentro niente che venga da fuori.
 */
export const COMMITMENTS_COLUMN = "_impegni";
export type AgendaMode = "instructors" | "commitments";
import { pathForDate } from "@/lib/autoscuole/license-paths";
import {
  formatStudentName,
  formatStudentNameShort,
  type StudentNameOrder,
} from "@/lib/autoscuole/student-name-order";
import type { AgendaSettings, AvailabilityRow, WeekData } from "./use-agenda-data";

type Appointment = AgendaBootstrapPayload["appointments"][number];
type Student = AgendaBootstrapPayload["students"][number] & {
  examReady?: boolean;
  licenseHistory?: { licenseCategory: string | null; transmission: string | null; startedAt: string }[];
};

export type BlockKind =
  | "guida"
  | "gruppo"
  | "esame"
  | "blocco"
  | "teoria"
  | "annullata"
  | "proposta"
  | "assente"
  | "attesa"
  | "rifiutata"
  | "occupato"
  | "altre";

export type GridBlock = {
  key: string;
  /** Chiave della cosa (guida, esame, gruppo…), uguale in ogni colonna e giorno in cui compare. */
  baseKey: string;
  kind: BlockKind;
  /** Nome per esteso (Giorno, Settimana di un istruttore). */
  title: string;
  /** Nome breve (Settimana con tutti): «Giulia R.». */
  titleShort: string;
  /** «08:00 – 09:00», «Tutto il giorno», «Orario da definire». */
  range: string;
  /** Guida di un collega vista da un istruttore semplice: niente «Sposta» né trascinamento (il server la rifiuterebbe). */
  locked?: boolean;
  /** Patente della guida («B», «A2»…), accanto all'orario; assente se spenta in Aspetto. */
  license?: string | null;
  /** «08:00»: l'ora d'inizio, per i blocchi stretti. */
  startLabel: string;
  /** Minuti dalla mezzanotte, già tagliati sul giorno. */
  startMin: number;
  endMin: number;
  /** Colore di «Aspetto agenda» (hex), reso vivo in CSS. */
  tint?: string;
  /** Bordo delle guide col cambio automatico: il colore scelto in Aspetto. */
  ring?: string;
  /** Guida fuori dalla disponibilità dell'istruttore. */
  outside?: boolean;
  appointmentIds: string[];
  /** Righe facoltative dentro il blocco (Filtri → Vista): veicolo, allievi coinvolti, inizio della nota. */
  vehicle?: string | null;
  people?: string | null;
  note?: string | null;
  /** Allievi uno per riga (gruppi ed esami), per «Allievi» di Vista. */
  peopleList?: string[];
  /** Guide moto (singole e di gruppo): «birilli» / «strada», riga sempre visibile. */
  motoType?: MotoLessonType | null;
  /** Esami (REG-1005): teoria o guida (REG-1006: senza segni, solo la tinta). */
  examKind?: ExamKind;
  /** Lezione teorica (REG-1006): argomento sotto il titolo, presenti in coda all'orario. */
  topic?: string | null;
  tail?: string | null;
  /** Conflitto con un allievo (REG-1005): «Antonio S. è in guida fino alle 20:30». Solo avviso. */
  warn?: string | null;
  lane: number;
  lanes: number;
};

export type DayInfo = { ymd: string; date: Date; note: string | null; holiday: string | null };
export type Column = { id: string; name: string; color?: string | null };

export type WeekModel = {
  columns: Column[];
  days: DayInfo[];
  /** `${instructorId}|${ymd}` → blocchi con le corsie già calcolate. */
  cells: Map<string, GridBlock[]>;
  /** `${instructorId}|${ymd}` → fasce NON disponibili (minuti); assente = nessuna disponibilità impostata. */
  off: Map<string, Array<[number, number]>> | null;
  /** Ore visibili: 7–21, allargate se una guida esce da lì. */
  h0: number;
  h1: number;
  count: number;
};

/* ── date ─────────────────────────────────────────────────────────────── */

export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Lunedì della settimana del giorno (la domenica appartiene alla settimana che finisce). */
export const mondayOf = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
/**
 * Lunedì della Settimana «da lunedì» da mostrare per un giorno. Di domenica è
 * quella che INIZIA domani: all'autoscuola serve guardare avanti (Tiziano,
 * 20/12/2026). L'Agenda di oggi invece mostra la settimana appena finita.
 */
export const weekStartFor = (d: Date) => (d.getDay() === 0 ? addDays(startOfDay(d), 1) : mondayOf(d));

const toDate = (v: string | Date) => (v instanceof Date ? v : new Date(v));
const pad = (n: number) => String(n).padStart(2, "0");
export const hm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(Math.round(min % 60))}`;
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

const SLOT_MINUTES = 30;
const endOf = (a: { startsAt: string | Date; endsAt?: string | Date | null }) => {
  const end = a.endsAt ? toDate(a.endsAt) : null;
  if (end && !Number.isNaN(end.getTime())) return end;
  return new Date(toDate(a.startsAt).getTime() + SLOT_MINUTES * 60_000);
};

/* ── etichette ────────────────────────────────────────────────────────── */

export function blockReasonLabel(reason: string | null | undefined) {
  switch (reason) {
    case "sick_leave":
      return "Malattia";
    case "ferie":
      return "Ferie";
    case "theory_lesson":
      return "Lezione teorica";
    case "lesson_buffer":
      return "Pausa";
    case "":
    case null:
    case undefined:
      return "Blocco";
    default:
      return reason;
  }
}

/** Tipo di blocco dallo stato (AAP `getStatusMeta`). */
function kindForStatus(status: string): BlockKind {
  const s = status.toLowerCase();
  if (s === "no_show") return "assente";
  if (s.includes("proposal")) return "proposta";
  if (s === "consortium_pending") return "attesa";
  if (s === "consortium_rejected") return "rifiutata";
  if (s === "consortium_cancelled") return "annullata";
  if (s === "consortium_busy") return "occupato";
  return "guida";
}
const USES_STATUS_TINT = new Set(["no_show", "cancelled", "consortium_pending", "consortium_rejected", "consortium_cancelled", "consortium_busy"]);

/* ── colori (AAP guideBlockColorStyle) ────────────────────────────────── */

const EXAM_TINT = "#F5F0FF";
const GROUP_TINT = "#ECFDF5";
const GROUP_MOTO_TINT = "#FFEDD5";

function makeColorer(settings: AgendaSettings | null, students: Student[]) {
  const flags = new Map<string, { moto: boolean; examReady: boolean }>();
  const license = new Map<string, string>();
  const history = new Map<string, NonNullable<Student["licenseHistory"]>>();
  for (const s of students) {
    flags.set(s.id, { moto: isMotoLicenseCategory(s.licenseCategory), examReady: Boolean(s.examReady) });
    if (s.licenseCategory) license.set(s.id, licenseBlockTag(s.licenseCategory));
    if (s.licenseHistory?.length) history.set(s.id, s.licenseHistory);
  }
  const licenseTagFor = (a: Appointment): string | null => {
    if (a.type === "group_lesson") return null;
    const h = history.get(a.student.id);
    if (h) {
      const path = pathForDate(h, a.startsAt);
      if (path?.licenseCategory) return licenseBlockTag(path.licenseCategory);
    }
    return license.get(a.student.id) ?? null;
  };
  const criterion = settings?.agendaColorCriterion ?? "durata";
  const overrides = settings?.agendaColorOverrides ?? {};
  const exceptions = settings?.agendaColorExceptions ?? {};

  const marker = settings?.automaticLessonMarker ? settings.automaticLessonMarkerColor ?? DEFAULT_AUTOMATIC_MARKER_COLOR : undefined;

  const colorOf = (a: Appointment, minutes: number): { tint: string; ring?: string } => {
    const automatic = a.vehicle?.transmission === "automatic" || a.student?.transmission === "automatic";
    const f = flags.get(a.student.id);
    let tint: string | null = null;
    for (const exc of AGENDA_COLOR_EXCEPTIONS) {
      if (!exc.criteria.includes(criterion) || !exceptions[exc.key]) continue;
      const hit = exc.key === "moto" ? Boolean(f?.moto) : exc.key === "exam_ready" ? Boolean(f?.examReady) : false;
      if (hit) {
        tint = overrides.eccezioni?.[exc.key] ?? exc.entry.bgHex;
        break;
      }
    }
    if (!tint && criterion === "patente") {
      const entry = licenseColorEntryForTag(licenseTagFor(a));
      tint = resolveColorOverride(entry, overrides.patente) ?? entry.bgHex;
    }
    if (!tint) {
      const entry = durationColorEntry(Math.round(minutes));
      tint = overrides.durata?.[entry.key] ?? entry.bgHex;
    }
    return { tint, ring: automatic ? marker : undefined };
  };
  return Object.assign(colorOf, { licenseTagFor });
}

/* ── corsie: i blocchi che si sovrappongono si affiancano ─────────────── */

function layLanes(list: GridBlock[]) {
  list.sort((a, b) => a.startMin - b.startMin || b.endMin - b.startMin - (a.endMin - a.startMin));
  let cluster: GridBlock[] = [];
  let clusterEnd = -1;
  let lanesEnd: number[] = [];
  const close = () => {
    for (const b of cluster) b.lanes = lanesEnd.length;
    cluster = [];
    lanesEnd = [];
  };
  for (const b of list) {
    if (b.startMin >= clusterEnd && cluster.length) close();
    let lane = lanesEnd.findIndex((end) => end <= b.startMin);
    if (lane === -1) {
      lane = lanesEnd.length;
      lanesEnd.push(b.endMin);
    } else lanesEnd[lane] = b.endMin;
    b.lane = lane;
    cluster.push(b);
    clusterEnd = Math.max(clusterEnd, b.endMin);
  }
  close();
  return list;
}

/* ── modello della settimana ──────────────────────────────────────────── */

/**
 * Nuova guida (REG-1005): l'esame dello stesso allievo che si sovrappone alla
 * bozza, per l'avviso «Antonio è all'esame di teoria dalle 20:00». Solo avviso:
 * la guida si crea lo stesso.
 */
export function examClashFor(appointments: Appointment[], studentId: string | null, day: string, startMin: number, endMin: number) {
  if (!studentId) return null;
  const [y, m, d] = day.split("-").map(Number);
  const s0 = new Date(y, m - 1, d, 0, startMin).getTime();
  const e0 = new Date(y, m - 1, d, 0, endMin).getTime();
  const hit = appointments.find(
    (a) =>
      isAnyExam(a.type) &&
      a.status !== "cancelled" &&
      a.endsAt &&
      a.student?.id === studentId &&
      toDate(a.startsAt).getTime() < e0 &&
      endOf(a).getTime() > s0,
  );
  if (!hit) return null;
  return { noun: examNounFor(examKindOf(hit.type) ?? "driving"), at: hm(minutesOf(toDate(hit.startsAt))) };
}

/** Un esame che non occupa nessun istruttore è un impegno dell'autoscuola. */
export function isCommitment(rows: Appointment[]) {
  return rows.every((r) => !r.instructor?.id && !(r.coInstructors ?? []).length);
}

export function buildWeekModel(
  week: WeekData,
  weekFrom: Date,
  settings: AgendaSettings | null,
  nameOrder: StudentNameOrder,
  outsideIds: Set<string>,
  mode: AgendaMode = "instructors",
): WeekModel {
  const { boot, availability } = week;
  const commitments = mode === "commitments";
  const students = boot.students as Student[];
  const colorFor = makeColorer(settings, students);
  // null = chi guarda sposta tutto (titolare, admin); altrimenti l'id del suo istruttore ("" = nessuno)
  const moveOnly = boot.viewer?.moveOnlyInstructorId ?? null;

  /* giorni: 7 da lunedì; la vista sceglie quali mostrare */
  const holidays = new Map((boot.holidays ?? []).map((h) => [ymd(toDate(h.date)), h.label ?? "Festivo"]));
  const notes = new Map((boot.dayNotes ?? []).map((n) => [n.date, n.text]));
  const days: DayInfo[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekFrom, i);
    const key = ymd(date);
    return { ymd: key, date, note: notes.get(key) ?? null, holiday: holidays.get(key) ?? null };
  });
  const dayKeys = new Set(days.map((d) => d.ymd));

  const cells = new Map<string, GridBlock[]>();
  let minMin = 7 * 60;
  let maxMin = 21 * 60;
  let count = 0;

  /** Mette un blocco in ogni giorno che tocca, tagliato sul giorno. */
  const place = (
    instructorIds: string[],
    start: Date,
    end: Date,
    make: (startMin: number, endMin: number, wholeDay: boolean) => Omit<GridBlock, "baseKey" | "startMin" | "endMin" | "lane" | "lanes">,
  ) => {
    for (let d = startOfDay(start); d < end; d = addDays(d, 1)) {
      const key = ymd(d);
      if (!dayKeys.has(key)) continue;
      const dayEnd = addDays(d, 1);
      const s = start > d ? minutesOf(start) : 0;
      const e = end < dayEnd ? minutesOf(end) || 24 * 60 : 24 * 60;
      if (e <= s) continue;
      const made = make(s, e, s === 0 && e === 24 * 60);
      const block = { ...made, baseKey: made.key, startMin: s, endMin: e, lane: 0, lanes: 1 };
      if (block.kind !== "blocco") {
        minMin = Math.min(minMin, s);
        maxMin = Math.max(maxMin, e);
      }
      for (const id of new Set(instructorIds)) {
        const cell = `${id}|${key}`;
        const list = cells.get(cell) ?? [];
        list.push({ ...block, key: `${block.key}|${id}|${key}` });
        cells.set(cell, list);
      }
    }
  };
  const noteOf = (n: string | null | undefined) => n?.replace(/\s+/g, " ").trim() || null;
  const listOf = (rows: Appointment[]) => rows.map((r) => formatStudentName(r.student, nameOrder));
  const namesOf = (rows: Appointment[]) => listOf(rows).join(", ") || null;
  const rangeLabel = (s: number, e: number, whole: boolean) => (whole ? "Tutto il giorno" : `${hm(s)} – ${hm(e)}`);

  /* guide, gruppi, esami (AAP regularAppointments / examGroups) */
  const exams = new Map<string, Appointment[]>();
  const groups = new Map<string, Appointment[]>();
  const regular: Appointment[] = [];
  for (const a of boot.appointments) {
    if (isAnyExam(a.type) && a.status !== "cancelled") {
      // la teoria e la guida alla stessa ora con lo stesso istruttore restano due esami
      const kindTag = examKindOf(a.type) === "theory" ? "t|" : "";
      const key = `${kindTag}${toDate(a.startsAt).toISOString()}|${a.endsAt ? toDate(a.endsAt).toISOString() : ""}|${a.instructor?.id ?? "none"}`;
      exams.set(key, [...(exams.get(key) ?? []), a]);
    } else if (a.type === "group_lesson" && a.status !== "cancelled" && a.groupLessonId) {
      groups.set(a.groupLessonId, [...(groups.get(a.groupLessonId) ?? []), a]);
    } else regular.push(a);
  }

  /* conflitti con gli allievi (REG-1005): un esame e una guida dello stesso
     allievo che si sovrappongono restano dove sono, con un avviso su entrambi */
  type Span = { s: number; e: number; label: string };
  const examsOf = new Map<string, Span[]>();
  const lessonsOf = new Map<string, Span[]>();
  const push = (m: Map<string, Span[]>, id: string, x: Span) => m.set(id, [...(m.get(id) ?? []), x]);
  for (const rows of exams.values())
    for (const r of rows) {
      if (!r.endsAt || String(r.student.id).startsWith("exam-empty")) continue;
      push(examsOf, r.student.id, { s: toDate(r.startsAt).getTime(), e: endOf(r).getTime(), label: examNounFor(examKindOf(r.type) ?? "driving") });
    }
  const lessonRows = [
    ...regular.filter((a) => (a.status ?? "").toLowerCase() !== "cancelled" && a.cancellationKind !== "record_cleanup" && kindForStatus(a.status ?? "") === "guida"),
    ...[...groups.values()].flat().filter((r) => !String(r.id).startsWith("gl-empty:")),
  ];
  for (const a of lessonRows) if (a.student?.id) push(lessonsOf, a.student.id, { s: toDate(a.startsAt).getTime(), e: endOf(a).getTime(), label: formatStudentNameShort(a.student, nameOrder) });
  const clock = (ms: number) => hm(minutesOf(new Date(ms)));
  /** Sulla guida: «All'esame di teoria alle 20:00». */
  const lessonWarn = (a: Appointment) => {
    const s0 = toDate(a.startsAt).getTime();
    const e0 = endOf(a).getTime();
    const x = (examsOf.get(a.student?.id ?? "") ?? []).find((x) => x.s < e0 && x.e > s0);
    return x ? `All'${x.label} alle ${clock(x.s)}` : null;
  };
  /** Sull'esame: «Antonio S. è in guida fino alle 20:30». */
  const examWarn = (rows: Appointment[]) => {
    for (const r of rows) {
      if (!r.endsAt) continue;
      const s0 = toDate(r.startsAt).getTime();
      const e0 = endOf(r).getTime();
      const x = (lessonsOf.get(r.student.id) ?? []).find((x) => x.s < e0 && x.e > s0);
      if (x) return x.s <= s0 ? `${x.label} è in guida fino alle ${clock(x.e)}` : `${x.label} ha una guida alle ${clock(x.s)}`;
    }
    return null;
  };

  for (const a of commitments ? [] : regular) {
    const status = (a.status ?? "").toLowerCase();
    if (status === "cancelled" || a.cancellationKind === "record_cleanup") continue;
    const ids = [a.instructor?.id, ...(a.coInstructors ?? []).map((c) => c.id)].filter(Boolean) as string[];
    if (!ids.length) continue;
    const start = toDate(a.startsAt);
    const end = endOf(a);
    const kind = kindForStatus(status);
    // istruttore semplice: sposta solo le sue guide (rescheduleAutoscuolaAppointment, «Puoi spostare solo le tue guide»)
    const locked = moveOnly != null && a.instructor?.id !== moveOnly;
    const color = USES_STATUS_TINT.has(status) ? null : colorFor(a, (end.getTime() - start.getTime()) / 60_000);
    count += 1;
    place(ids, start, end, (s, e, whole) => ({
      key: a.id,
      kind,
      title: formatStudentName(a.student, nameOrder),
      titleShort: formatStudentNameShort(a.student, nameOrder),
      range: rangeLabel(s, e, whole),
      startLabel: hm(s),
      tint: color?.tint,
      ring: color?.ring,
      outside: outsideIds.has(a.id),
      appointmentIds: [a.id],
      vehicle: boot.vehiclesEnabled === false ? null : agendaVehicleLabel(a),
      note: noteOf(a.notes),
      motoType: asMotoLessonType(a.motoLessonType),
      license: settings?.agendaShowLicense === false ? null : colorFor.licenseTagFor(a),
      locked,
      warn: kind === "guida" ? lessonWarn(a) : null,
    }));
  }

  for (const [glId, rows] of commitments ? [] : groups) {
    const rep = rows[0];
    const filled = rows.filter((r) => !String(r.id).startsWith("gl-empty:")).length;
    const moto = rep.groupLessonKind === "moto";
    const label = `${moto ? "Gruppo moto" : "Gruppo"} · ${filled}/${rep.groupLessonCapacity ?? 3}`;
    const ids = [rep.instructor?.id, ...(rep.coInstructors ?? []).map((c) => c.id)].filter(Boolean) as string[];
    if (!ids.length) continue;
    count += 1;
    place(ids, toDate(rep.startsAt), endOf(rep), (s, e, whole) => ({
      key: `gl:${glId}`,
      kind: "gruppo",
      title: label,
      titleShort: label,
      range: rangeLabel(s, e, whole),
      startLabel: hm(s),
      tint: moto ? GROUP_MOTO_TINT : GROUP_TINT,
      appointmentIds: rows.map((r) => r.id),
      people: namesOf(rows.filter((r) => !String(r.id).startsWith("gl-empty:"))),
      peopleList: listOf(rows.filter((r) => !String(r.id).startsWith("gl-empty:"))),
      note: noteOf(rep.notes),
      motoType: moto ? asMotoLessonType(rep.groupLessonMotoType) : null,
    }));
  }

  for (const [key, rows] of exams) {
    const first = rows[0];
    const ids = new Set<string>();
    if (first.instructor?.id) ids.add(first.instructor.id);
    for (const r of rows) for (const co of r.coInstructors ?? []) ids.add(co.id);
    // senza nessun istruttore l'esame è un impegno: sta nell'agenda «Impegni», non tra gli istruttori
    if (commitments !== isCommitment(rows)) continue;
    if (commitments) ids.add(COMMITMENTS_COLUMN);
    const examKind = examKindOf(first.type) ?? "driving";
    const real = rows.filter((r) => !String(r.student.id).startsWith("exam-empty"));
    const cats = new Set(real.map((r) => students.find((s) => s.id === r.student.id)?.licenseCategory).filter(Boolean));
    const cat = examKind === "driving" && cats.size === 1 ? ` ${[...cats][0]}` : "";
    const title = `${examLabel(examKind, "cell")}${cat}`;
    const titleShort = `${examLabel(examKind, "short")}${cat}`;
    const short = real.length === 1 ? formatStudentNameShort(real[0].student, nameOrder) : real.length ? `${real.length} allievi` : "Nessun allievo";
    const hasTime = Boolean(first.endsAt);
    const start = toDate(first.startsAt);
    // esame senza orario: in cima al giorno, mezz'ora, «Orario da definire»
    const end = hasTime ? endOf(first) : new Date(start.getTime() + SLOT_MINUTES * 60_000);
    count += 1;
    place([...ids], start, end, (s, e, whole) => ({
      key: `ex:${key}`,
      kind: "esame",
      examKind,
      title,
      titleShort,
      range: hasTime ? `${rangeLabel(s, e, whole)} · ${short}` : "Orario da definire",
      startLabel: hasTime ? hm(s) : "Orario da definire",
      tint: EXAM_TINT,
      appointmentIds: rows.map((r) => r.id),
      people: namesOf(real),
      peopleList: listOf(real),
      note: noteOf(first.notes),
      warn: examWarn(real),
    }));
  }

  /* guide annullate che restano in agenda (impostazione dell'autoscuola) */
  if (settings?.cancelledLessonBlocks && !commitments) {
    for (const b of findCancelledLessonBlocks(boot.appointments)) {
      const a = b.appointment;
      place([b.instructorId], toDate(a.startsAt), a.endsAt ? toDate(a.endsAt) : new Date(toDate(a.startsAt).getTime() + 3_600_000), (s, e, whole) => ({
        key: `cx:${a.id}`,
        kind: "annullata",
        title: formatStudentName(a.student, nameOrder),
        titleShort: formatStudentNameShort(a.student, nameOrder),
        range: rangeLabel(s, e, whole),
        startLabel: hm(s),
        appointmentIds: b.ids,
      }));
    }
  }

  /* eventi bloccanti (già uno per ricorrenza) */
  for (const raw of commitments ? [] : boot.instructorBlocks ?? []) {
    const b = raw as {
      id: string;
      instructorId: string;
      startsAt: string;
      endsAt: string;
      reason: string | null;
      chapter?: { title: string } | null;
      presentCount?: number;
      goingCount?: number;
      /** Lezione di teoria passata (fine reale): niente «ci sarò» sul blocco. */
      ended?: boolean;
    };
    const label = blockReasonLabel(b.reason);
    const theory = b.reason === "theory_lesson";
    const present = b.presentCount ?? 0;
    // Lezioni v2 (07-A): «Teoria · 12» = chi ha detto «ci sarò», finché non ci sono presenti e solo prima della fine
    // (Tiziano 29/12/2026: una lezione passata mostra solo i presenti).
    const going = theory && !present && !b.ended ? b.goingCount ?? 0 : 0;
    place([b.instructorId], toDate(b.startsAt), toDate(b.endsAt), (s, e, whole) => ({
      key: `bl:${b.id}`,
      kind: theory ? "teoria" : "blocco",
      title: going ? `${label} · ${going}` : label,
      titleShort: theory ? (going ? `Teoria · ${going}` : "Teoria") : label,
      range: rangeLabel(s, e, whole),
      startLabel: whole ? "Tutto il giorno" : hm(s),
      appointmentIds: [],
      ...(theory
        ? { topic: b.chapter?.title ?? null, tail: present ? `${present} ${present === 1 ? "presente" : "presenti"}` : null }
        : null),
    }));
  }

  /* colonne: le righe di disponibilità (istruttori attivi), altrimenti gli
     istruttori del bootstrap; più chiunque abbia qualcosa in agenda */
  const byId = new Map<string, Column>();
  const source = availability.length
    ? availability.map((r) => ({ id: r.instructorId, name: r.instructorName }))
    : boot.instructors.map((i) => ({ id: i.id, name: i.name }));
  const colorOf = new Map(boot.instructors.map((i) => [i.id, i.color ?? null]));
  for (const c of source) byId.set(c.id, { ...c, color: colorOf.get(c.id) ?? null });
  for (const cell of cells.keys()) {
    const id = cell.split("|")[0];
    if (id === COMMITMENTS_COLUMN) continue;
    if (!byId.has(id)) {
      const found =
        boot.instructors.find((i) => i.id === id) ??
        boot.appointments.flatMap((a) => [a.instructor, ...(a.coInstructors ?? [])]).find((x) => x?.id === id);
      byId.set(id, { id, name: found?.name ?? "Istruttore", color: colorOf.get(id) ?? null });
    }
  }
  const columns = commitments
    ? [{ id: COMMITMENTS_COLUMN, name: "Impegni", color: null }]
    : [...byId.values()].sort(agendaInstructorComparator(settings?.agendaInstructorOrder ?? []));

  /* fuori disponibilità: complemento delle fasce, solo se l'autoscuola le usa */
  const off = commitments ? null : availabilityOff(availability, days);

  for (const list of cells.values()) layLanes(list);
  const h0 = Math.max(0, Math.floor(minMin / 60));
  const h1 = Math.min(24, Math.ceil(maxMin / 60));
  return { columns, days, cells, off, h0, h1, count };
}

function availabilityOff(availability: AvailabilityRow[], days: DayInfo[]) {
  const hasAny = availability.some((r) => Object.keys(r.days).length > 0);
  if (!hasAny) return null;
  const off = new Map<string, Array<[number, number]>>();
  for (const r of availability) {
    for (const d of days) {
      const ranges = [...(r.days[d.ymd] ?? [])].sort((a, b) => a.startMinutes - b.startMinutes);
      const gaps: Array<[number, number]> = [];
      let cursor = 0;
      for (const x of ranges) {
        if (x.startMinutes > cursor) gaps.push([cursor, x.startMinutes]);
        cursor = Math.max(cursor, x.endMinutes);
      }
      if (cursor < 24 * 60) gaps.push([cursor, 24 * 60]);
      off.set(`${r.instructorId}|${d.ymd}`, gaps);
    }
  }
  return off;
}

/** Un giorno della settimana si vede se è tra i giorni scelti o se ha qualcosa. */
export function visibleDays(model: WeekModel, weekdays: number[]) {
  return model.days.filter(
    (d) =>
      weekdays.includes(d.date.getDay()) ||
      model.columns.some((c) => (model.cells.get(`${c.id}|${d.ymd}`) ?? []).some((b) => b.kind !== "blocco")),
  );
}

/** Stessa impalcatura mentre la settimana arriva: colonne di prima, nessun blocco. */
export function emptyWeekModel(weekFrom: Date, columns: Column[]): WeekModel {
  return {
    columns,
    days: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(weekFrom, i);
      return { ymd: ymd(date), date, note: null, holiday: null };
    }),
    cells: new Map(),
    off: null,
    h0: 7,
    h1: 21,
    count: 0,
  };
}

/**
 * Tetto alle corsie: oltre `max` guide affiancate il blocco diventa illeggibile
 * (in Settimana una corsia sarebbe di 18 px). Le ultime si raccolgono in un
 * blocco «+N» nell'ultima corsia, che porta al Giorno.
 */
export function capLanes(blocks: GridBlock[], max: number): GridBlock[] {
  if (!blocks.some((b) => b.lanes > max)) return blocks;
  const out: GridBlock[] = [];
  const hidden = new Map<string, GridBlock[]>();
  // i cluster si riconoscono dal primo blocco: stesso `lanes` e sovrapposizione a catena
  let clusterId = 0;
  let clusterEnd = -1;
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin);
  for (const b of sorted) {
    if (b.startMin >= clusterEnd) clusterId += 1;
    clusterEnd = Math.max(clusterEnd, b.endMin);
    if (b.lanes <= max) {
      out.push(b);
      continue;
    }
    if (b.lane < max - 1) out.push({ ...b, lanes: max });
    else hidden.set(String(clusterId), [...(hidden.get(String(clusterId)) ?? []), b]);
  }
  for (const [id, list] of hidden) {
    const s = Math.min(...list.map((b) => b.startMin));
    const e = Math.max(...list.map((b) => b.endMin));
    out.push({
      key: `more:${id}:${list[0].key}`,
      baseKey: `more:${id}:${list[0].key}`,
      kind: "altre",
      title: `+${list.length}`,
      titleShort: `+${list.length}`,
      range: list.length === 1 ? "altra guida" : "altre guide",
      startLabel: list.length === 1 ? "altra" : "altre",
      startMin: s,
      endMin: e,
      appointmentIds: list.flatMap((b) => b.appointmentIds),
      lane: max - 1,
      lanes: max,
    });
  }
  return out;
}
