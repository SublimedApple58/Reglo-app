/**
 * REG-1005 — «Il tuo percorso»: le tappe della pratica di un allievo in una
 * risposta sola, già ordinata (spec mobile
 * `reglo-mobile/plans/allievi/005-spec-timeline-backend.md`, casi reali in
 * `006-percorso-casi-reali.md`; doc `docs/features/student-timeline.md`).
 *
 * `composeTimeline` è puro (tappe, ordine, `next`, tentativi): lo provano i test.
 * `buildStudentTimeline` legge le fonti che già esistono (pratica, percorsi,
 * esami e guide in agenda, presenze di teoria, fascicolo, fase) in parallelo.
 *
 * Regole (Tiziano, 27/12/2026):
 * - mai una tappa «fatta» senza un dato vero dietro: il fascicolo è fatto solo
 *   se è completo davvero (`loadAppDossier`), mai per il via della segreteria;
 * - mai una tappa futura prima di eventi già passati: la data non sposta le
 *   tappe da fare, conta l'ordine della pratica;
 * - un fascicolo incompleto rimasto indietro (dopo di lui c'è già qualcosa di
 *   fatto) resta al suo posto con lo stato `incomplete`, e `next` è la tappa
 *   che l'allievo ha davanti;
 * - una tappa «Guide» (`driving_lessons`) al posto di prima guida e guide
 *   obbligatorie; teoria nascosta a chi l'ha fatta altrove;
 * - `theory_ready` non si manda: la regola non è ancora definita.
 */
import { prisma as defaultPrisma } from "@/db/prisma";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { documentSettings } from "@/lib/autoscuole/documents";
import { ANY_EXAM_TYPES, isTheoryExam } from "@/lib/autoscuole/exam-kind";
import { asExamOutcome, examAttemptNumbers } from "@/lib/autoscuole/exam-outcome";
import { dossierOutstanding } from "@/lib/autoscuole/fascicolo/access";
import { dossierActiveFor, existingStudentsPolicy, signedOnPaperFor } from "@/lib/autoscuole/fascicolo/existing-students";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";
import { currentPath, closedPathsNewestFirst, openPath, pathForDate, pathLabel } from "@/lib/autoscuole/license-paths";
import { loadAppDossier } from "@/lib/autoscuole/student-checks/load-app-dossier";

export type TimelineKind =
  | "enrollment"
  | "dossier_complete"
  | "theory_lessons"
  | "theory_ready"
  | "theory_exam"
  | "pink_sheet"
  | "driving_lessons"
  | "driving_ready"
  | "driving_exam"
  | "license";

/**
 * `incomplete`: tappa non fatta rimasta indietro (oggi solo il fascicolo):
 * dopo di lei nella pratica c'è già qualcosa di fatto. Sta al suo posto fra le
 * fatte, non è `next`.
 */
export type TimelineState = "done" | "incomplete" | "next" | "upcoming";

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
  /** Fascicolo: le cose che l'allievo deve ancora fare (da fare + da rifare); 0 se completo o tutto in verifica. */
  missingCount?: number;
  /** Guide: la prima guida fatta, o la prossima prenotata se non ce ne sono di fatte. */
  firstAt?: string | null;
  validUntil?: string | null;
  expired?: boolean;
  deadline?: string | null;
  markedBy?: { name: string; at: string } | null;
  ref?: { type: "exam" | "lesson"; id: string } | null;
};

export type TimelinePath = { id: string; label: string; items: TimelineItem[] };
export type TimelinePayload = { now: string; paths: TimelinePath[] };

/** L'ordine della pratica. */
const PRACTICE_ORDER: TimelineKind[] = [
  "enrollment",
  "dossier_complete",
  "theory_lessons",
  "theory_ready",
  "theory_exam",
  "pink_sheet",
  "driving_lessons",
  "driving_ready",
  "driving_exam",
  "license",
];
const rank = (k: TimelineKind) => PRACTICE_ORDER.indexOf(k);
const dayOf = (iso: string) => iso.slice(0, 10);
/** La data che ordina una tappa fatta: le Guide stanno dove sono cominciate. */
const sortAt = (i: DraftItem): string => (i.kind === "driving_lessons" && i.firstAt ? i.firstAt : i.at!);
/** Tappe che, non fatte, possono restare indietro (`incomplete`) invece di diventare `next`. */
const CAN_LAG: ReadonlySet<TimelineKind> = new Set(["dossier_complete"]);

/** Una tappa prima dell'ordine: `done` dice solo se è fatta; lo stato lo decide l'ordine. */
export type DraftItem = Omit<TimelineItem, "state"> & { done: boolean };

/**
 * 1. Le fatte con data, per data (stesso giorno: ordine della pratica, poi l'ora).
 *    Le Guide si mettono alla prima guida (`firstAt`): la loro data è l'ultima,
 *    che non deve spingerle dopo un esame fatto nel frattempo.
 * 2. Le fatte senza data e le `incomplete` vanno subito prima della prima tappa
 *    già messa che le segue nella pratica (in fondo se non ce n'è).
 * 3. Le non fatte, nell'ordine della pratica (tentativi per numero): la data
 *    non le sposta. `next` = la prima.
 * Una tappa che può restare indietro (`CAN_LAG`) è `incomplete` se dopo di lei
 * nella pratica c'è già una tappa fatta; altrimenti è una non fatta come le altre.
 */
export function orderTimeline(items: DraftItem[]): TimelineItem[] {
  const byDate = (a: DraftItem, b: DraftItem) => {
    const ka = sortAt(a);
    const kb = sortAt(b);
    const da = dayOf(ka);
    const db = dayOf(kb);
    if (da !== db) return da < db ? -1 : 1;
    if (rank(a.kind) !== rank(b.kind)) return rank(a.kind) - rank(b.kind);
    if (ka !== kb) return ka < kb ? -1 : 1;
    return (a.attempt ?? 0) - (b.attempt ?? 0);
  };
  const byPractice = (a: DraftItem, b: DraftItem) => rank(a.kind) - rank(b.kind) || (a.attempt ?? 0) - (b.attempt ?? 0);
  const done = items.filter((i) => i.done);
  const lastDoneRank = done.reduce((max, i) => Math.max(max, rank(i.kind)), -1);
  const lagging = new Set(items.filter((i) => !i.done && CAN_LAG.has(i.kind) && rank(i.kind) < lastDoneRank));

  const placed: Array<DraftItem & { lag?: boolean }> = done.filter((i) => i.at).sort(byDate);
  const loose = [...done.filter((i) => !i.at), ...lagging].sort(byPractice);
  for (const item of loose) {
    const at = placed.findIndex((p) => rank(p.kind) > rank(item.kind));
    const entry = lagging.has(item) ? { ...item, lag: true } : item;
    if (at === -1) placed.push(entry);
    else placed.splice(at, 0, entry);
  }
  const future = items.filter((i) => !i.done && !lagging.has(i)).sort(byPractice);

  let nextGiven = false;
  return [...placed, ...future].map((item) => {
    const { done: isDone, lag, ...rest } = item as DraftItem & { lag?: boolean };
    let state: TimelineState = "done";
    if (lag) state = "incomplete";
    else if (!isDone) {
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
export type StudentPhase = "AWAITING" | "TEORIA" | "PRATICA" | "PATENTATO";

export type TimelineInput = {
  now: Date;
  viewer: "student" | "staff";
  schoolName: string | null;
  enrolledAt: Date | null;
  /**
   * null = niente tappa del fascicolo (modulo Gestionale spento, già iscritto
   * «non disturbarli» non attivato, percorso chiuso). `complete` è la
   * completezza vera, non il via.
   */
  dossier: { complete: boolean; missingCount: number; completedAt: Date | null } | null;
  /** Fase dell'allievo; null per i percorsi chiusi (vale solo per quello di oggi). */
  studentPhase: StudentPhase | null;
  /** L'autoscuola ha la fase Teoria (`limits.phasesEnabled`). */
  theoryPhaseEnabled: boolean;
  theoryAttendance: Date[];
  exams: ExamRow[];
  /** Guide (non esami) del percorso: completate e in programma. */
  lessons: LessonRow[];
  pinkSheet: { issuedAt: Date | null; expiresAt: Date | null };
  examReady: { at: Date | null; byName: string | null } | null;
  obtainedAt: Date | null;
};

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function examItems(kind: "theory_exam" | "driving_exam", rows: ExamRow[], closedBeforeReglo: boolean): DraftItem[] {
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
  return out;
}

const PAST_THEORY: ReadonlySet<StudentPhase> = new Set(["PRATICA", "PATENTATO"]);

export function composeTimeline(input: TimelineInput): DraftItem[] {
  const { now } = input;
  const items: DraftItem[] = [];
  // l'iscrizione viene prima di tutto: allievi creati dopo le prime guide (importati) non la spostano in mezzo
  const firstActivity = [...input.exams, ...input.lessons].reduce<Date | null>((min, r) => (!min || r.startsAt < min ? r.startsAt : min), null);
  const enrolledAt = input.enrolledAt && firstActivity && firstActivity < input.enrolledAt ? firstActivity : input.enrolledAt;
  items.push({ id: "enrollment", kind: "enrollment", at: iso(enrolledAt), done: true, schoolName: input.schoolName, ...(enrolledAt ? {} : { beforeReglo: true }) });

  if (input.dossier) {
    const { complete, missingCount, completedAt } = input.dossier;
    items.push({ id: "dossier", kind: "dossier_complete", at: complete ? iso(completedAt) : null, done: complete, missingCount: complete ? 0 : missingCount });
  }

  const completed = input.lessons.filter((l) => l.status === "completed").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const pastTheory =
    (input.studentPhase !== null && PAST_THEORY.has(input.studentPhase)) ||
    completed.length > 0 ||
    Boolean(input.pinkSheet.issuedAt) ||
    Boolean(input.obtainedAt);

  // teoria: c'è se la fa con noi (dati in Aula o esami) o se tocca ancora farla
  const theoryExams = input.exams.some((e) => isTheoryExam(e.type) && e.status !== "cancelled" && !e.cancelledAt);
  const theoryData = input.theoryAttendance.length > 0 || theoryExams;
  const theoryAhead =
    input.studentPhase === "TEORIA" || (input.studentPhase === "AWAITING" && input.theoryPhaseEnabled);
  const showTheory = theoryData || (theoryAhead && !pastTheory);

  const theory = showTheory ? examItems("theory_exam", input.exams, pastTheory) : [];
  const theoryPassed = theory.find((i) => i.outcome === "passed");

  if (showTheory && input.theoryAttendance.length > 0) {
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

  // foglio rosa: la data se c'è; «già preso» se la pratica è già oltre (fase, guide, patente)
  const issued = input.pinkSheet.issuedAt ?? (theoryPassed?.at && !theoryPassed.beforeReglo ? new Date(theoryPassed.at) : null);
  const expiresAt = input.pinkSheet.expiresAt;
  if (issued || theoryPassed || pastTheory) {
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

  // guide: fatta con almeno una guida completata; data = l'ultima, firstAt = la prima
  const first = completed[0];
  const last = completed[completed.length - 1];
  if (first && last) {
    items.push({
      id: "driving-lessons",
      kind: "driving_lessons",
      at: last.startsAt.toISOString(),
      done: true,
      count: { done: completed.length, total: completed.length },
      firstAt: first.startsAt.toISOString(),
      ref: null,
    });
  } else {
    const booked = input.lessons
      .filter((l) => l.status !== "cancelled" && l.status !== "no_show" && l.startsAt > now)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
    items.push({
      id: "driving-lessons",
      kind: "driving_lessons",
      at: iso(booked?.startsAt),
      done: false,
      count: { done: 0, total: 0 },
      firstAt: iso(booked?.startsAt),
      instructorName: booked?.instructor?.name ?? null,
      ref: booked ? { type: "lesson", id: booked.id } : null,
    });
  }

  const driving = examItems("driving_exam", input.exams, Boolean(input.obtainedAt));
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
 * La tappa del fascicolo: la completezza vera (`loadAppDossier`, lo stesso
 * calcolo di `GET /me/fascicolo`), mai il via. Null a modulo Gestionale spento
 * e per il già iscritto «non disturbarli» non attivato (per lui il fascicolo
 * non c'è). La data è l'ultima conferma della segreteria fra documenti e firme.
 */
async function loadDossierStep(
  prisma: PrismaLike,
  companyId: string,
  studentId: string,
  member: { createdAt: Date; dossierActivatedAt: Date | null; dossierRevokedAt: Date | null; licenseCategory: string | null },
  limits: Record<string, unknown> | null,
): Promise<TimelineInput["dossier"]> {
  if (!isGestionaleEnabledInLimits(limits)) return null;
  const policy = existingStudentsPolicy(limits);
  if (!dossierActiveFor(member, policy)) return null;
  const extraLabels = Object.fromEntries(
    documentSettings(limits?.gestionaleDocuments).extra.map((extra) => [`other:${extra.key}`, extra.label]),
  );
  const app = await loadAppDossier(
    { companyId, studentId, licenseCategory: member.licenseCategory ?? null, extraLabels, signedOnPaper: signedOnPaperFor(member, policy) },
    prisma,
  );
  const outstanding = dossierOutstanding(app);
  if (!app.complete) return { complete: false, missingCount: outstanding.todo.length + outstanding.redo.length, completedAt: null };
  const [docs, signatures] = await Promise.all([
    prisma.autoscuolaDocument.aggregate({ where: { companyId, studentId, holder: "student" }, _max: { confirmedAt: true } }),
    prisma.autoscuolaSignature.aggregate({ where: { companyId, studentId }, _max: { reviewedAt: true } }),
  ]);
  const dates = [docs._max.confirmedAt, signatures._max.reviewedAt].filter((d): d is Date => Boolean(d));
  const completedAt = dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null;
  return { complete: true, missingCount: 0, completedAt };
}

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
      select: {
        createdAt: true,
        dossierActivatedAt: true,
        dossierRevokedAt: true,
        studentPhase: true,
        examReady: true,
        examReadyAt: true,
        examReadyBy: true,
        licenseCategory: true,
        transmission: true,
      },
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
      // REG-1010: solo lezioni già finite; una presenza segnata in anticipo
      // su una lezione futura non conta nella tappa «Presente a N lezioni».
      where: { companyId, studentId, status: "present", block: { endsAt: { lt: now } } },
      select: { block: { select: { startsAt: true } } },
      take: 500,
    }),
  ]);
  if (!member) return null;
  const [readyBy, dossier] = await Promise.all([
    viewer === "staff" && member.examReady && member.examReadyBy
      ? prisma.user.findUnique({ where: { id: member.examReadyBy }, select: { name: true } })
      : null,
    loadDossierStep(prisma, companyId, studentId, member, limits),
  ]);
  const phasesEnabled = limits?.phasesEnabled;
  const theoryPhaseEnabled = Array.isArray(phasesEnabled) && phasesEnabled.includes("TEORIA");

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
      dossier: path === current || !path ? dossier : null,
      studentPhase: path === current || !path ? member.studentPhase : null,
      theoryPhaseEnabled,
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
