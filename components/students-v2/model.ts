/**
 * Allievi v2 (piano plans/ui/003-allievi-v2.md) — il modello della lista: tipi,
 * fasi, filtri, ricerca, ordine e la colonna «Da fare». Niente React qui.
 *
 * Le regole sono quelle della lista di oggi (`AutoscuoleStudentsPage`): stessi
 * campi, stessi filtri (REG-469, «Senza luogo» / «Senza istruttore» = `NO_VALUE`),
 * stessa divisione in fasi.
 */

import { blockUntilInstantToDateLabel } from "@/lib/autoscuole/booking-block";
import { pathLabel } from "@/lib/autoscuole/license-paths";
import type { StudentLicensePathDto } from "@/lib/actions/autoscuole-license-paths.actions";
import type { FormerStudentRow } from "@/lib/actions/autoscuole-former-students.actions";
import type { FascicoloTodo, TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import type { PersistedStudentFilters } from "@/lib/autoscuole/student-filters";
import {
  formatStudentName,
  studentNameComparator,
  type StudentNameOrder,
} from "@/lib/autoscuole/student-name-order";

export const NO_VALUE = "__none__";

export type Student = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  status: string;
  createdAt: string;
  loginPhone?: string | null;
  activatedAt?: string | null;
  bookingBlocked?: boolean;
  bookingBlockReason?: "manual" | "unpaid_threshold" | null;
  bookingBlockUntil?: string | null;
  neverAccessed?: boolean;
  assignedInstructorId?: string | null;
  studentPhase?: "AWAITING" | "TEORIA" | "PRATICA" | "PATENTATO";
  licenseCategory?: string | null;
  transmission?: string | null;
  examReady?: boolean;
  examReadyAt?: string | null;
  defaultLocationId?: string | null;
  defaultLocationName?: string | null;
  locationIds?: string[];
  manualUnpaid?: number;
  manualUnpaidLabel?: string;
  theoryExamAt?: string | null;
  licensePaths?: StudentLicensePathDto[];
  summary: {
    completedLessons: number;
    requiredLessons: number;
    remaining: number;
    isCompleted: boolean;
    completedMinutes?: number;
    requiredMinutes?: number;
    remainingMinutes?: number;
  };
};

export type QuizCtx = {
  quizSeats: number;
  used: number;
  available: number;
  phasesEnabled: Array<"TEORIA" | "PRATICA">;
  signupStartPhase: "AWAITING" | "TEORIA" | "PRATICA";
};

export type Instructor = { id: string; name: string; autonomousMode?: boolean; inviteCode?: string | null };
export type Place = { id: string; name: string; isDefault?: boolean };

export type StudentsBoot = {
  students: Student[];
  former: FormerStudentRow[];
  quiz: QuizCtx | null;
  instructors: Instructor[];
  locations: Place[];
  payment: {
    autoPaymentsEnabled?: boolean;
    lessonCreditFlowEnabled?: boolean;
    lessonCreditsRequired?: boolean;
    lessonCreditUnit?: "lessons" | "minutes";
  } | null;
  settings?: {
    weeklyLimit: boolean;
    /** Blocco automatico per guide da pagare acceso (`limits.autoBookingBlockEnabled`). */
    unpaidAutoBlock?: boolean;
    examPriority: boolean;
    groupLessons: boolean;
    availabilityByLocation: boolean;
    defaultLicense?: string;
    defaultTransmission?: string;
  } | null;
};

/* ── viste ──────────────────────────────────────────────────────────────── */

export type View = "oggi" | "attesa" | "teoria" | "pratica" | "patentati" | "ex";
export type PhaseView = "attesa" | "teoria" | "pratica" | "patentati";
export const PHASE_OF: Record<PhaseView, NonNullable<Student["studentPhase"]>> = {
  attesa: "AWAITING",
  teoria: "TEORIA",
  pratica: "PRATICA",
  patentati: "PATENTATO",
};
export const isPhaseView = (v: View): v is PhaseView => v in PHASE_OF;
/** Si selezionano (e si bloccano) solo le fasi in cui si prenota: non «In attesa». */
export const SELECTABLE: ReadonlySet<View> = new Set<View>(["teoria", "pratica", "patentati"]);

export const phaseOf = (s: Student) => s.studentPhase ?? "PRATICA";

/* ── filtri, ricerca, ordine ────────────────────────────────────────────── */

export type Sort = "recent" | "name";
/** `onlyReady` e `onlyUnpaid` non si salvano: li accende il pulsante filtri, per la sessione. */
export type ListFilters = PersistedStudentFilters & { onlyReady: boolean; onlyUnpaid?: boolean };

export const filterCount = (f: ListFilters) =>
  f.license.length + f.transmission.length + f.location.length + f.instructor.length + (f.onlyReady ? 1 : 0) + (f.onlyUnpaid ? 1 : 0);

export function applyFilters(list: Student[], f: ListFilters): Student[] {
  if (!filterCount(f)) return list;
  return list.filter(
    (s) =>
      (!f.license.length || f.license.includes(s.licenseCategory ?? "")) &&
      (!f.transmission.length || f.transmission.includes(s.transmission ?? "")) &&
      (!f.location.length || f.location.includes(s.defaultLocationId ?? NO_VALUE)) &&
      (!f.instructor.length || f.instructor.includes(s.assignedInstructorId ?? NO_VALUE)) &&
      // pronti per l'esame di guida: solo in Pratica
      (!f.onlyReady || (phaseOf(s) === "PRATICA" && Boolean(s.examReady))) &&
      (!f.onlyUnpaid || (s.manualUnpaid ?? 0) > 0),
  );
}

/** Nome (nei due ordini), email e telefono, senza spazi nel numero. */
export function matchesQuery(s: Student, q: string): boolean {
  const term = q.trim().toLowerCase();
  if (!term) return true;
  const first = s.firstName.trim().toLowerCase();
  const last = s.lastName.trim().toLowerCase();
  if (`${first} ${last}`.includes(term) || `${last} ${first}`.includes(term)) return true;
  if (s.email?.toLowerCase().includes(term)) return true;
  const digits = term.replace(/[\s+]/g, "");
  if (digits.length >= 3 && /^\d+$/.test(digits)) {
    return [s.phone, s.loginPhone].some((p) => p?.replace(/\D/g, "").includes(digits));
  }
  return false;
}

export function byPhase(list: Student[], sort: Sort, order: StudentNameOrder) {
  const groups: Record<PhaseView, Student[]> = { attesa: [], teoria: [], pratica: [], patentati: [] };
  for (const s of list) {
    const p = phaseOf(s);
    if (p === "AWAITING") groups.attesa.push(s);
    else if (p === "TEORIA") groups.teoria.push(s);
    else if (p === "PATENTATO") groups.patentati.push(s);
    else groups.pratica.push(s);
  }
  if (sort === "name") {
    const cmp = studentNameComparator<Student>(order);
    for (const k of Object.keys(groups) as PhaseView[]) groups[k].sort(cmp);
  }
  return groups;
}

/* ── righe ──────────────────────────────────────────────────────────────── */

export const nameOf = (s: Student, order: StudentNameOrder) => formatStudentName(s, order) || "Senza nome";

/** «B · Manuale · Luca Ferrari» */
export function rowSub(s: Student, instructors: Map<string, string>) {
  const license = s.licenseCategory ? pathLabel(s) : null;
  const instructor = s.assignedInstructorId ? instructors.get(s.assignedInstructorId) ?? null : null;
  return [license, instructor].filter(Boolean).join(" · ");
}

/** Telefono se c'è, altrimenti email. */
export const contactOf = (s: Student) => s.phone || s.loginPhone || s.email || "";

/** Ore fatte e obbligatorie (a mezz'ore); senza obbligo in ore, le guide. */
export function hoursOf(s: Student): { label: string; ratio: number; goal: boolean } {
  const { completedMinutes, requiredMinutes, completedLessons, requiredLessons } = s.summary;
  if (requiredMinutes != null && completedMinutes != null) {
    const h = (m: number) => {
      const v = Math.round((m / 60) * 2) / 2;
      return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(".", ",");
    };
    return {
      label: requiredMinutes > 0 && completedMinutes >= requiredMinutes ? `${h(completedMinutes)} h` : `${h(completedMinutes)} di ${h(requiredMinutes)} h`,
      ratio: requiredMinutes > 0 ? Math.min(1, completedMinutes / requiredMinutes) : 0,
      goal: requiredMinutes > 0,
    };
  }
  return {
    label: requiredLessons > 0 && completedLessons < requiredLessons ? `${completedLessons} di ${requiredLessons} guide` : `${completedLessons} guide`,
    ratio: requiredLessons > 0 ? Math.min(1, completedLessons / requiredLessons) : 0,
    goal: requiredLessons > 0,
  };
}

/**
 * La colonna «Da fare»: una cosa sola, la più urgente. In nero ciò che chiede
 * un gesto; in grigio ciò che è solo uno stato.
 */
export function todoOf(s: Student): { label: string; strong: boolean } | null {
  if ((s.manualUnpaid ?? 0) > 0) {
    const n = s.manualUnpaid ?? 0;
    return { label: s.manualUnpaidLabel || (n === 1 ? "1 guida da pagare" : `${n} guide da pagare`), strong: true };
  }
  if (s.neverAccessed) return { label: "Non usa ancora l'app", strong: true };
  if (s.examReady && phaseOf(s) === "PRATICA") return { label: "Pronto per l'esame", strong: true };
  if (s.bookingBlocked) {
    const until = blockUntilInstantToDateLabel(s.bookingBlockUntil, { short: true });
    if (s.bookingBlockReason === "unpaid_threshold") return { label: "Bloccato per guide non pagate", strong: false };
    return { label: until ? `Bloccato fino al ${until}` : "Prenotazioni bloccate", strong: false };
  }
  return null;
}

/**
 * «In sospeso» (Tiziano, 24/12/2026): la prossima mossa è dell'allievo. Una riga per
 * allievo: prima chi deve rifare una voce, dal più vecchio, poi chi aspetta il via col
 * fascicolo incompleto. Chi ha qualcosa da confermare sta già in «Fascicoli da approvare».
 */
export function pendingOf(todo: FascicoloTodo): Array<TodoPerson & { why: string }> {
  const inReview = new Set(todo.toReview.map((p) => p.studentId));
  const redo = new Map<string, FascicoloTodo["sentBack"]>();
  for (const p of todo.sentBack) {
    if (!inReview.has(p.studentId)) redo.set(p.studentId, [...(redo.get(p.studentId) ?? []), p]);
  }
  return [
    ...[...redo.values()].map((items) => {
      // «Foto da rifare: il viso non si vede bene.» → «Foto da rifare» (piano 012: anche «Foto da caricare»): il resto è nel fascicolo
      const verb = (w: string) => (/ da caricare[:.]/.test(w) ? "da caricare" : "da rifare");
      const verbs = new Set(items.map((i) => verb(i.what)));
      const what =
        items.length > 1
          ? verbs.size === 1
            ? `${items.length} voci ${[...verbs][0]}`
            : `${items.length} richieste`
          : items[0].what.replace(/( da (?:rifare|caricare))[:.][\s\S]*$/, "$1");
      return { ...items[0], why: `${what} · ${items[0].since.toLowerCase()}` };
    }),
    ...todo.notReady.filter((p) => !redo.has(p.studentId)).map((p) => ({ ...p, why: p.what })),
  ];
}

/** Esame di teoria: «Teoria tra 12 giorni · 8 gen», «Teoria oggi», «Teoria da fissare». */
export function theoryOf(s: Student): { label: string; strong: boolean } {
  if (!s.theoryExamAt) return { label: "Teoria da fissare", strong: false };
  const exam = new Date(s.theoryExamAt);
  if (Number.isNaN(exam.getTime())) return { label: "Teoria da fissare", strong: false };
  const now = new Date();
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(exam.getFullYear(), exam.getMonth(), exam.getDate()).getTime();
  const days = Math.round((b - a) / 86_400_000);
  const date = exam.toLocaleDateString("it-IT", { day: "numeric", month: "short" });
  if (days < 0) return { label: `Esame teoria · ${date}`, strong: false };
  if (days === 0) return { label: "Teoria oggi", strong: true };
  if (days === 1) return { label: "Teoria domani", strong: true };
  return { label: `Teoria tra ${days} giorni · ${date}`, strong: days <= 7 };
}

export const dayMonth = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("it-IT", { day: "numeric", month: "long" });
};
