/**
 * REG-1005 — «Il tuo percorso»: le tappe della pratica di un allievo in una
 * risposta sola, già ordinata (spec mobile
 * `reglo-mobile/plans/allievi/005-spec-timeline-backend.md`).
 *
 * `composeTimeline` è puro (ordine, `next`, tentativi): lo provano i test.
 * `buildStudentTimeline` legge le fonti che già esistono (pratica, percorsi,
 * esami e guide in agenda, presenze di teoria, fascicolo) in parallelo.
 *
 * Scelte rispetto alla spec:
 * - `theory_ready` non si manda: la regola non è ancora definita;
 * - le guide obbligatorie da noi sono ORE (REG-838), non tipi: `count` è in
 *   ore (anche mezz'ore, es. 3.5 su 6) e `missing` resta null;
 * - `theory_lessons` c'è solo se l'allievo ha almeno una presenza (Aula usata).
 */
import { prisma as defaultPrisma } from "@/db/prisma";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { ANY_EXAM_TYPES, isTheoryExam } from "@/lib/autoscuole/exam-kind";
import { asExamOutcome, examAttemptNumbers } from "@/lib/autoscuole/exam-outcome";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";
import { currentPath, closedPathsNewestFirst, openPath, pathForDate, pathLabel } from "@/lib/autoscuole/license-paths";
import { creditedMinutes, lessonMinutes, REQUIRED_DRIVING_MINUTES } from "@/lib/autoscuole/mandatory-lessons";

export type TimelineKind =
  | "enrollment"
  | "dossier_complete"
  | "theory_lessons"
  | "theory_ready"
  | "theory_exam"
  | "pink_sheet"
  | "first_lesson"
  | "required_lessons"
  | "driving_ready"
  | "driving_exam"
  | "license";

export type TimelineState = "done" | "next" | "upcoming";

export type TimelineItem = {
  id: string;
  kind: TimelineKind;
  at: string | null;
  state: TimelineState;
  beforeReglo?: boolean;
  attempt?: number;
  outcome?: "passed" | "failed" | null;
  timeTbd?: boolean;
  place?: string | null;
  instructorName?: string | null;
  schoolName?: string | null;
  count?: { done: number; total: number } | null;
  missing?: string[] | null;
  validUntil?: string | null;
  expired?: boolean;
  deadline?: string | null;
  markedBy?: { name: string; at: string } | null;
  ref?: { type: "exam" | "lesson"; id: string } | null;
};

export type TimelinePath = { id: string; label: string; items: TimelineItem[] };
export type TimelinePayload = { now: string; paths: TimelinePath[] };

/** L'ordine della pratica: per le tappe senza data e a parità di giorno (prima la causa, poi l'effetto). */
const PRACTICE_ORDER: TimelineKind[] = [
  "enrollment",
  "dossier_complete",
  "theory_lessons",
  "theory_ready",
  "theory_exam",
  "pink_sheet",
  "first_lesson",
  "required_lessons",
  "driving_ready",
  "driving_exam",
  "license",
];
const rank = (k: TimelineKind) => PRACTICE_ORDER.indexOf(k);
const dayOf = (iso: string) => iso.slice(0, 10);

/** Una tappa prima dell'ordine: `done` dice solo se è fatta; `next` lo decide l'ordine. */
export type DraftItem = Omit<TimelineItem, "state"> & { done: boolean };

/**
 * Ordine della spec: fatte (le «prima di Reglo» e senza data in cima) per data,
 * poi future con data, poi future senza data nell'ordine della pratica. Stesso
 * giorno: ordine della pratica, poi l'ora. `next` = la prima non fatta.
 */
export function orderTimeline(items: DraftItem[]): TimelineItem[] {
  const byDate = (a: DraftItem, b: DraftItem) => {
    const da = dayOf(a.at!);
    const db = dayOf(b.at!);
    if (da !== db) return da < db ? -1 : 1;
    if (rank(a.kind) !== rank(b.kind)) return rank(a.kind) - rank(b.kind);
    if (a.at !== b.at) return a.at! < b.at! ? -1 : 1;
    return (a.attempt ?? 0) - (b.attempt ?? 0);
  };
  const byPractice = (a: DraftItem, b: DraftItem) => rank(a.kind) - rank(b.kind) || (a.attempt ?? 0) - (b.attempt ?? 0);
  const doneUndated = items.filter((i) => i.done && !i.at).sort(byPractice);
  const doneDated = items.filter((i) => i.done && i.at).sort(byDate);
  const futureDated = items.filter((i) => !i.done && i.at).sort(byDate);
  const futureUndated = items.filter((i) => !i.done && !i.at).sort(byPractice);
  let nextGiven = false;
  return [...doneUndated, ...doneDated, ...futureDated, ...futureUndated].map(({ done, ...rest }) => {
    let state: TimelineState = "done";
    if (!done) {
      state = nextGiven ? "upcoming" : "next";
      nextGiven = true;
    }
    return { ...rest, state };
  });
}

/* ── composizione ─────────────────────────────────────────────────────── */

export type ExamRow = {
  id: string;
  type: string;
  status: string;
  startsAt: Date;
  endsAt: Date | null;
  cancelledAt: Date | null;
  examOutcome: string | null;
  examOutcomeAt: Date | null;
  location: { name: string | null } | null;
};
export type LessonRow = { id: string; startsAt: Date; endsAt: Date | null; status: string; instructor: { name: string | null } | null };

export type TimelineInput = {
  now: Date;
  viewer: "student" | "staff";
  schoolName: string | null;
  enrolledAt: Date | null;
  /** null = modulo Gestionale spento: la tappa del fascicolo non c'è. */
  dossier: { approvedAt: Date | null } | null;
  theoryAttendance: Date[];
  exams: ExamRow[];
  /** Guide (non esami) del percorso: completate e in programma. */
  lessons: LessonRow[];
  pinkSheet: { issuedAt: Date | null; expiresAt: Date | null };
  examReady: { at: Date | null; byName: string | null } | null;
  obtainedAt: Date | null;
};

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function examItems(kind: "theory_exam" | "driving_exam", rows: ExamRow[], now: Date, closedBeforeReglo: boolean): DraftItem[] {
  const own = rows.filter((r) => isTheoryExam(r.type) === (kind === "theory_exam") && r.status !== "cancelled" && !r.cancelledAt);
  const attempts = examAttemptNumbers(own);
  const byTime = [...own].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  // un esame senza esito resta solo se è l'ultimo: quelli vecchi rimasti senza esito non sono tentativi
  const lastOpen = [...byTime].reverse().find((r) => !asExamOutcome(r.examOutcome));
  const sorted = byTime.filter((r) => asExamOutcome(r.examOutcome) || r === lastOpen);
  const out: DraftItem[] = [];
  let n = 0;
  let passed = false;
  for (const r of sorted) {
    const outcome = asExamOutcome(r.examOutcome);
    if (outcome) n = attempts.get(r.id) ?? n + 1;
    if (passed) continue; // dopo l'idoneo non ci sono altri tentativi
    if (outcome === "idoneo") passed = true;
    out.push({
      id: `exam:${r.id}`,
      kind,
      at: r.startsAt.toISOString(),
      done: Boolean(outcome),
      attempt: outcome ? n : n + 1,
      outcome: outcome ? (outcome === "idoneo" ? "passed" : "failed") : null,
      ...(r.endsAt === null ? { timeTbd: true } : {}),
      place: r.location?.name ?? null,
      ref: { type: "exam", id: r.id },
    });
  }
  const open = out.some((i) => !i.done);
  if (passed || open) return out;
  // nessun esame da fare in agenda: il prossimo tentativo senza data (o «prima di Reglo» se la pratica è già oltre)
  if (closedBeforeReglo && out.length === 0) return [{ id: `${kind}:before`, kind, at: null, done: true, beforeReglo: true, outcome: "passed" }];
  out.push({ id: `${kind}:${n + 1}`, kind, at: null, done: false, attempt: n + 1 });
  void now;
  return out;
}

export function composeTimeline(input: TimelineInput): DraftItem[] {
  const { now } = input;
  const items: DraftItem[] = [];
  // l'iscrizione viene prima di tutto: allievi creati dopo le prime guide (importati) non la spostano in mezzo
  const firstActivity = [...input.exams, ...input.lessons].reduce<Date | null>((min, r) => (!min || r.startsAt < min ? r.startsAt : min), null);
  const enrolledAt = input.enrolledAt && firstActivity && firstActivity < input.enrolledAt ? firstActivity : input.enrolledAt;
  items.push({ id: "enrollment", kind: "enrollment", at: iso(enrolledAt), done: true, schoolName: input.schoolName, ...(enrolledAt ? {} : { beforeReglo: true }) });

  if (input.dossier) {
    items.push({ id: "dossier", kind: "dossier_complete", at: iso(input.dossier.approvedAt), done: Boolean(input.dossier.approvedAt) });
  }

  const theory = examItems("theory_exam", input.exams, now, Boolean(input.pinkSheet.issuedAt) || Boolean(input.obtainedAt));
  const theoryPassed = theory.find((i) => i.outcome === "passed");

  if (input.theoryAttendance.length > 0) {
    const last = input.theoryAttendance.reduce((a, b) => (a > b ? a : b));
    const done = Boolean(theoryPassed);
    items.push({
      id: "theory-lessons",
      kind: "theory_lessons",
      at: done ? last.toISOString() : null,
      done,
      count: { done: input.theoryAttendance.length, total: input.theoryAttendance.length },
    });
  }
  items.push(...theory);

  const issued = input.pinkSheet.issuedAt ?? (theoryPassed?.at && !theoryPassed.beforeReglo ? new Date(theoryPassed.at) : null);
  const expiresAt = input.pinkSheet.expiresAt;
  if (issued || theoryPassed) {
    items.push({
      id: "pink:1",
      kind: "pink_sheet",
      at: iso(issued),
      done: true,
      ...(issued ? {} : { beforeReglo: true }),
      validUntil: iso(expiresAt),
      expired: Boolean(expiresAt && expiresAt < now && !input.obtainedAt),
    });
  } else {
    items.push({ id: "pink:1", kind: "pink_sheet", at: null, done: false });
  }

  const completed = input.lessons.filter((l) => l.status === "completed").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const first = completed[0];
  if (first) {
    items.push({ id: "first-lesson", kind: "first_lesson", at: first.startsAt.toISOString(), done: true, instructorName: first.instructor?.name ?? null, ref: { type: "lesson", id: first.id } });
  } else {
    const booked = input.lessons
      .filter((l) => l.status !== "cancelled" && l.status !== "no_show" && l.startsAt > now)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
    items.push({
      id: "first-lesson",
      kind: "first_lesson",
      at: iso(booked?.startsAt),
      done: false,
      instructorName: booked?.instructor?.name ?? null,
      ref: booked ? { type: "lesson", id: booked.id } : null,
    });
  }

  // guide obbligatorie: a ore; la data è quella della guida che completa l'obbligo
  let sum = 0;
  let reachedAt: Date | null = null;
  for (const l of completed) {
    sum += lessonMinutes(l);
    if (!reachedAt && creditedMinutes(sum) >= REQUIRED_DRIVING_MINUTES) reachedAt = l.startsAt;
  }
  const hoursDone = Math.min(REQUIRED_DRIVING_MINUTES, creditedMinutes(sum)) / 60;
  const drivingPassedEarly = Boolean(input.obtainedAt);
  items.push({
    id: "required",
    kind: "required_lessons",
    at: iso(reachedAt),
    done: Boolean(reachedAt) || drivingPassedEarly,
    ...(!reachedAt && drivingPassedEarly ? { beforeReglo: true } : {}),
    count: { done: hoursDone, total: REQUIRED_DRIVING_MINUTES / 60 },
    missing: null,
  });

  const driving = examItems("driving_exam", input.exams, now, Boolean(input.obtainedAt));
  const drivingPassed = driving.find((i) => i.outcome === "passed");

  if (input.viewer === "staff" && input.examReady && (input.examReady.at || !drivingPassed)) {
    const at = input.examReady.at;
    items.push({
      id: "driving-ready",
      kind: "driving_ready",
      at: iso(at),
      done: Boolean(at),
      markedBy: at && input.examReady.byName ? { name: input.examReady.byName, at: at.toISOString() } : null,
    });
  }
  items.push(...driving);

  const licenseAt = input.obtainedAt ?? (drivingPassed?.at ? new Date(drivingPassed.at) : null);
  items.push({
    id: "license",
    kind: "license",
    at: iso(licenseAt),
    done: Boolean(licenseAt) || Boolean(drivingPassed),
    ...(licenseAt ? {} : { deadline: iso(expiresAt) }),
  });
  return items;
}

/* ── caricamento ──────────────────────────────────────────────────────── */

type PrismaLike = typeof defaultPrisma;

/**
 * La timeline di un allievo. Il chiamante ha già controllato chi chiede
 * (l'allievo per sé, lo staff della stessa autoscuola). Null se l'allievo non
 * è dell'autoscuola.
 */
export async function buildStudentTimeline(
  companyId: string,
  studentId: string,
  { viewer, prisma = defaultPrisma, now = new Date() }: { viewer: "student" | "staff"; prisma?: PrismaLike; now?: Date },
): Promise<TimelinePayload | null> {
  const [member, company, limits, paths, cases, exams, lessons, attendance] = await Promise.all([
    prisma.companyMember.findFirst({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
      select: { createdAt: true, dossierApprovedAt: true, examReady: true, examReadyAt: true, examReadyBy: true, licenseCategory: true, transmission: true },
    }),
    prisma.company.findUnique({ where: { id: companyId }, select: { name: true } }),
    getCachedCompanyServiceLimits(companyId) as Promise<Record<string, unknown> | null>,
    prisma.autoscuolaLicensePath.findMany({
      where: { companyId, studentId },
      select: { id: true, licenseCategory: true, transmission: true, status: true, startedAt: true, closedAt: true, obtainedAt: true },
    }),
    prisma.autoscuolaCase.findMany({
      where: { companyId, studentId },
      select: { licensePathId: true, enrolledAt: true, pinkSheetIssuedAt: true, pinkSheetExpiresAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.autoscuolaAppointment.findMany({
      where: { companyId, studentId, type: { in: [...ANY_EXAM_TYPES] } },
      select: { id: true, type: true, status: true, startsAt: true, endsAt: true, cancelledAt: true, examOutcome: true, examOutcomeAt: true, location: { select: { name: true } } },
    }),
    prisma.autoscuolaAppointment.findMany({
      where: { companyId, studentId, type: { notIn: [...ANY_EXAM_TYPES] }, status: { notIn: ["cancelled"] } },
      select: { id: true, startsAt: true, endsAt: true, status: true, instructor: { select: { name: true } } },
      orderBy: { startsAt: "asc" },
      take: 400,
    }),
    prisma.autoscuolaTheoryAttendance.findMany({
      where: { companyId, studentId, status: "present" },
      select: { block: { select: { startsAt: true } } },
      take: 500,
    }),
  ]);
  if (!member) return null;
  const readyBy =
    viewer === "staff" && member.examReady && member.examReadyBy
      ? await prisma.user.findUnique({ where: { id: member.examReadyBy }, select: { name: true } })
      : null;

  const open = openPath(paths);
  const ordered = [...(open ? [open] : []), ...closedPathsNewestFirst(paths.filter((p) => p !== open))];
  const list = ordered.length ? ordered : [null];
  const current = currentPath(paths);
  const inPath = <T extends { startsAt: Date }>(rows: T[], path: (typeof paths)[number] | null) =>
    path && paths.length > 1 ? rows.filter((r) => pathForDate(paths, r.startsAt)?.id === path.id) : rows;

  const out: TimelinePath[] = list.map((path) => {
    const theCase = (path && cases.find((c) => c.licensePathId === path.id)) ?? (path === current || !path ? cases[0] : null) ?? null;
    const items = composeTimeline({
      now,
      viewer,
      schoolName: company?.name ?? null,
      enrolledAt: theCase?.enrolledAt ?? (path === current || !path ? member.createdAt : path?.startedAt ?? null),
      dossier: isGestionaleEnabledInLimits(limits) && (path === current || !path) ? { approvedAt: member.dossierApprovedAt } : null,
      theoryAttendance: path === current || !path ? attendance.map((a) => a.block.startsAt) : [],
      exams: inPath(exams, path),
      lessons: inPath(lessons, path),
      pinkSheet: { issuedAt: theCase?.pinkSheetIssuedAt ?? null, expiresAt: theCase?.pinkSheetExpiresAt ?? null },
      examReady: path === current || !path ? { at: member.examReady ? member.examReadyAt : null, byName: readyBy?.name ?? null } : null,
      obtainedAt: path?.obtainedAt ?? null,
    });
    const label = path ? pathLabel(path) : pathLabel({ licenseCategory: member.licenseCategory, transmission: member.transmission });
    return { id: path?.id ?? "default", label: label === "—" ? "Patente" : `Patente ${label}`, items: orderTimeline(items) };
  });
  return { now: now.toISOString(), paths: out };
}
