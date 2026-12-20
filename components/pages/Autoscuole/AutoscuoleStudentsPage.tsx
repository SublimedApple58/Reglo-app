"use client";

import React from "react";
import { ArrowDownAZ, Ban, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, KeyRound, Lock, LockOpen, MapPin, Ticket, UserPlus, UserRoundPlus, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { SELECTABLE_CARD, SELECTABLE_CARD_OFF, SELECTABLE_CARD_ON } from "@/components/ui/proto-styles";
import {
  evaluationSummary,
  evaluationSummaryLabel,
  studentEvaluationLevels,
  type StudentEvaluationLevels,
} from "@/lib/autoscuole/evaluation-sheet";
import { getEvaluationSheet } from "@/lib/actions/autoscuole-evaluation.actions";
import { getQuizStudentDetailForStaff } from "@/lib/actions/autoscuole-quiz.actions";
import {
  StudentQuizPanel,
  type StudentQuizDetail,
} from "@/components/pages/Autoscuole/StudentQuizPanel";
import { PageWrapper } from "@/components/Layout/PageWrapper";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedPill } from "@/components/ui/segmented-pill";
import type { PaymentHistoryEvent } from "@/lib/autoscuole/payment-history";
import { PaymentHistoryLink, paymentTrailSummary } from "./LessonPaymentTrail";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { normalizeLoginPhone } from "@/lib/users/login-phone";
import {
  CancelAppointmentDialog,
  type CancelDialogTarget,
  type CancelFault,
  type LateOutcome,
} from "@/components/pages/Autoscuole/CancelAppointmentDialog";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { DetailPanel } from "@/components/ui/detail-panel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { WhatsAppConsentField } from "@/components/pages/Autoscuole/WhatsAppConsentField";
import { DatePickerInput } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  adjustAutoscuolaStudentLessonCredits,
  getAutoscuolaStudentDrivingRegister,
  getAutoscuolaStudentLessonCredits,
  getAutoscuolaStudentsWithProgress,
  getAutoscuolaInstructors,
  getAutoscuolaVehicles,
  assignStudentToInstructor,
  getCompanyInviteCode,
  getPaymentMode,
  toggleStudentBookingBlock,
  setStudentsBookingBlock,
  toggleWeeklyBookingLimitExempt,
  setExamPriorityOverride,
  setStudentExamReady,
  setStudentDefaultLocation,
  setManualPaymentStatus,
  updateStudentGroupLessonOptIn,
  updateStudentPhone,
  updateAutoscuolaAppointmentDetails,
  updateAutoscuolaAppointmentStatus,
  hardCleanupAutoscuolaAppointment,
  annulAutoscuolaAppointment,
  coverAppointmentWithLessonCredit,
} from "@/lib/actions/autoscuole.actions";
import {
  getAutoscuolaSettings,
  getQuizSeatsContext,
  grantQuizSeat,
} from "@/lib/actions/autoscuole-settings.actions";
import { getAutoscuolaLocations } from "@/lib/actions/autoscuola-locations.actions";
import { setStudentLocations } from "@/lib/actions/autoscuole-student-locations.actions";
import { availabilityByLocationEnabled } from "@/lib/autoscuole/location-availability";
import { StudentLocationsPicker } from "./locations/StudentLocationsPicker";
import { StudentMediaSection } from "@/components/pages/Autoscuole/StudentMediaSection";
import {
  ClosedPathsSection,
  DetailAddButton,
  DetailBodySkeleton,
  DetailFigure,
  DetailProgress,
  DetailRow,
  DetailRows,
  DetailSection,
  DetailSections,
  DetailSelectRow,
  DetailStats,
  DetailSwitchRow,
  DrawerHeader,
  DrawerTabs,
  PhoneRow,
  drawerBodyClass,
} from "@/components/pages/Autoscuole/student-detail-sheet";
import { useUserPhotoUrl, invalidateUserPhoto } from "@/components/ui/user-photo";
import { ChangeStudentPhaseDialog } from "@/components/pages/Autoscuole/dialogs/ChangeStudentPhaseDialog";
import {
  ExamOutcomePanel,
  type ExamOutcomeRow,
} from "@/components/pages/Autoscuole/ExamOutcomePanel";
import { EXAM_OUTCOME_LABELS, asExamOutcome, canRecordExamOutcome } from "@/lib/autoscuole/exam-outcome";
import { EditStudentLicenseDialog } from "@/components/pages/Autoscuole/dialogs/EditStudentLicenseDialog";
import { StartNewLicensePathDialog } from "@/components/pages/Autoscuole/dialogs/StartNewLicensePathDialog";
import {
  closedPathsNewestFirst,
  openPath,
  pathForDate,
  pathLabel,
  currentPath,
  lessonsPathFilterId,
  ALL_LESSON_PATHS,
} from "@/lib/autoscuole/license-paths";
import type { StudentLicensePathDto } from "@/lib/actions/autoscuole-license-paths.actions";
import { InviteCodeDialog, type LocationInviteCodes } from "@/components/pages/Autoscuole/dialogs/InviteCodeDialog";
import { getLocationInviteCodes } from "@/lib/actions/autoscuole-location-invites.actions";
import {
  FormerStudentPanel,
  FormerStudentsRows,
  FormerStudentsSummary,
} from "@/components/pages/Autoscuole/FormerStudents";
import {
  getAutoscuolaFormerStudents,
  type FormerStudentRow,
} from "@/lib/actions/autoscuole-former-students.actions";
import { ToolbarFilters } from "@/components/pages/Autoscuole/filters/ToolbarFilters";
import {
  formatStudentName,
  studentInitials,
  studentNameComparator,
  type StudentNameOrder,
} from "@/lib/autoscuole/student-name-order";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import {
  LICENSE_CATEGORIES,
  LICENSE_CATEGORY_LABELS,
  TRANSMISSIONS,
  TRANSMISSION_LABELS,
  licenseCategoryShort,
  licensePathPhrase,
  type Transmission,
} from "@/lib/autoscuole/license";
import { createCompanyUser } from "@/lib/actions/user.actions";
import {
  createAffiliateStudent,
  listAffiliateStudents,
  setAffiliateStudentLicense,
  setAffiliateStudentPhase,
  updateAffiliateStudentPhone,
} from "@/lib/actions/affiliate.actions";
import { useAtomValue } from "jotai";
import { companyAtom } from "@/atoms/company.store";
import {
  LEGACY_STUDENT_FILTERS_KEY,
  parseStudentFilters,
  pruneStudentAttributeFilters,
  studentFiltersKey,
} from "@/lib/autoscuole/student-filters";
import {
  StudentAddedWelcomeStep,
  StudentWhatsAppButton,
  prefetchWhatsAppWelcomeContext,
} from "@/components/pages/Autoscuole/StudentWhatsAppButton";
import { LicenseCategorySelectItems } from "./LicenseCategorySelectItems";
import { Skeleton } from "@/components/ui/skeleton";
import { FadeIn } from "@/components/ui/fade-in";
import { LoadingDots } from "@/components/ui/loading-dots";
import { AutoscuoleLateCancellationsPanel } from "./AutoscuoleLateCancellationsPanel";
import { NeverAccessedListMark } from "./NeverAccessedNudge";
import { StudentAvailabilitySection, useStudentAvailabilityForStaff } from "./StudentAvailabilitySection";
import { isLessonUnpaid } from "@/lib/autoscuole/lesson-unpaid";
import { formatLessonDuration } from "@/lib/autoscuole/lesson-duration";
import { useAtomValue as useAtomValueRoad } from "jotai";
import { companyAtom as companyAtomRoad } from "@/atoms/company.store";
import { isGestionaleEnabled, isRoadEnabled } from "@/lib/services";
import { StudentFascicoloTab } from "./fascicolo/StudentFascicoloTab";
import { FascicoloTodoList } from "./fascicolo/FascicoloTodoList";
import { GiveGoDialog } from "./fascicolo/GiveGoDialog";
import type { FascicoloTodo, TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { LessonRoadSection, StudentRoadCard, useStudentRoad } from "./road/StudentRoad";
import { RouteThumb } from "./road/RoadExamRoutesSection";
import { km as roadKm } from "./road/road-ui";
import {
  Fold,
  FoldChevron,
  LessonCheck,
  LessonField,
  LessonFilters,
  LessonKeyRow,
  LessonMonth,
  LessonNote,
  LessonPayment,
  LessonPresence,
  LessonGroupLine,
  LessonRow,
  LessonScore,
  LessonSection,
  groupByMonth,
  lessonCapsuleClass,
  lessonCtaSizeClass,
  lessonDangerLinkClass,
  lessonGhostClass,
  lessonMinorLinkClass,
  lessonQuietActionClass,
} from "./student-lessons-ui";
import { StudentGroupLesson } from "./student-group-lesson";
import { GroupLessonManageDialog } from "./dialogs/GroupLessonManageDialog";
import {
  formatCreditDelta,
  formatCredits,
  formatUnpaid,
  type LessonCreditUnit,
} from "@/lib/autoscuole/lesson-credit-unit";
import { lessonMinutes, parseHoursInput } from "@/lib/autoscuole/weekly-limit";
import { usePathname as useRoadPathname, useRouter as useRoadRouter, useSearchParams as useRoadSearchParams } from "next/navigation";
import {
  blockUntilDateToInstant,
  blockUntilInstantToDateLabel,
} from "@/lib/autoscuole/booking-block";
import {
  Pill,
  StudentAvatar,
  avatarColor,
  initialsOf,
  sectionLabelClass,
  type PillTone,
} from "./student-detail-ui";

type StudentProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  status: string;
  createdAt: string | Date;
  /** Solo allievi creati col telefono: numero con cui entrano nell'app. */
  loginPhone?: string | null;
  /** Quando hanno fatto il «Primo accesso»; null = account ancora da attivare. */
  activatedAt?: string | null;
};

/** Valore «Senza luogo» / «Senza istruttore» dei filtri (REG-469). */
const NO_VALUE = "__none__";

type Student = StudentProfile & {
  bookingBlocked?: boolean;
  bookingBlockReason?: "manual" | "unpaid_threshold" | null;
  /** Scadenza del blocco manuale (REG-442). Null = blocco indefinito. */
  bookingBlockUntil?: string | null;
  // Account creato dal titolare ma mai usato (nessun accesso in app) → non
  // riceve promemoria. Guida l'indicatore "cellulare-divieto" nella lista.
  neverAccessed?: boolean;
  assignedInstructorId?: string | null;
  studentPhase?: "AWAITING" | "TEORIA" | "PRATICA" | "PATENTATO";
  licenseCategory?: string | null;
  transmission?: string | null;
  examReady?: boolean;
  examReadyAt?: string | null;
  // Luogo di default (REG-392): mostrato nella lista + modificabile nella scheda.
  defaultLocationId?: string | null;
  defaultLocationName?: string | null;
  /** REG-705: luoghi dove fa guida (vuoto = tutti). */
  locationIds?: string[];
  manualUnpaid?: number;
  /** REG-840: «2 guide da pagare» / «1 h 30 da pagare», dal server. */
  manualUnpaidLabel?: string;
  theoryExamAt?: string | null;
  activeCase: {
    id: string;
    status: string;
    category: string | null;
  } | null;
  /** REG-458 — percorsi patente, dal più vecchio al più recente. */
  licensePaths?: StudentLicensePathDto[];
  summary: {
    completedLessons: number;
    requiredLessons: number;
    remaining: number;
    isCompleted: boolean;
    /** Obbligo in ore (minuti a mezz'ore). Assente per gli affiliati. */
    completedMinutes?: number;
    requiredMinutes?: number;
    remainingMinutes?: number;
  };
};

type ExtendedSummary = {
  booked: number;
  completed: number;
  cancelled: number;
  upcoming: number;
  manualUnpaid: number;
};

/**
 * Il pagellino come LIVELLO dell'allievo (Road novembre R2): per ogni voce
 * l'ultimo voto dato, con la data. REG-823: una riga in cima alla tab «Guide»
 * (media e voce da allenare) che si apre sulle voci, barre nere; quelle mai
 * valutate restano in fondo, in grigio.
 */
const LEVEL_MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
/** «oggi», «ieri», «3 nov» (+ anno se non è quest'anno). */
function levelDate(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return "oggi";
  if (diff === 1) return "ieri";
  return `${d.getDate()} ${LEVEL_MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

function PagellinoCard({
  levels,
  sheetItems,
  open,
  onToggle,
}: {
  levels: StudentEvaluationLevels;
  sheetItems: ReadonlyArray<{ id: string; label: string; scaleMax: number }>;
  open: boolean;
  onToggle: () => void;
}) {
  const fmt = (n: number) => n.toFixed(1).replace(".", ",");
  const rated = new Set(levels.items.map((i) => i.itemId));
  const never = sheetItems.filter((i) => !rated.has(i.id));
  const rows = [
    ...levels.items.map((item) => ({ key: item.itemId, label: item.label, archived: item.archived, item })),
    ...never.map((i) => ({ key: i.id, label: i.label, archived: false, item: null })),
  ];
  const counted = sheetItems.length
    ? `${levels.items.filter((i) => !i.archived).length} voci su ${sheetItems.length} valutate`
    : `${levels.items.length} voci valutate`;
  return (
    <section className="mt-3 rounded-[var(--radius)] border border-[#ebebeb] bg-white" data-testid="student-pagellino">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        data-testid="student-pagellino-toggle"
        className="grid w-full cursor-pointer grid-cols-[36px_minmax(0,1fr)_auto_18px] items-center gap-3 px-4 py-3 text-left"
      >
        <span className="flex size-9 items-center justify-center rounded-[8px] bg-[#f7f7f7]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/menu/feedback-mid.png" alt="" className="size-7 object-contain" />
        </span>
        <span className="min-w-0">
          <b className="block text-[16px] font-semibold text-[#222222]">Pagellino</b>
          <span className="mt-px block truncate text-[13px] text-[#6a6a6a]">
            {levels.weakest
              ? `Da allenare: ${levels.weakest.label}`
              : levels.average == null
                ? "Scale diverse: livello per voce"
                : counted}
          </span>
        </span>
        {levels.average != null ? (
          <span className="text-[20px] font-semibold tracking-[-0.6px] tabular-nums text-[#222222]">
            {fmt(levels.average)}
            <small className="ml-0.5 text-[13px] font-medium tracking-normal text-[#6a6a6a]">/{levels.scaleMax}</small>
          </span>
        ) : (
          <span />
        )}
        <FoldChevron open={open} />
      </button>
      <Fold open={open}>
        <div className="grid grid-cols-2 gap-x-7 px-[18px] pb-3 tabular-nums">
          {rows.map((row) => (
            <div
              key={row.key}
              className="grid grid-cols-[minmax(0,1fr)_auto_30px] items-center gap-x-2 gap-y-1.5 py-[9px]"
              data-testid="student-pagellino-row"
            >
              <span
                className={cn("truncate text-[13.5px] font-medium", row.item ? "text-[#222222]" : "text-[#a8a8a8]")}
                title={row.archived ? `${row.label} (non più in uso)` : undefined}
              >
                {row.label}
                {row.archived ? <span className="font-normal text-[#a8a8a8]"> (non più in uso)</span> : null}
              </span>
              <span className="text-[12px] text-[#929292]">
                {row.item ? levelDate(row.item.lastAt) : "mai valutata"}
              </span>
              <span
                className={cn(
                  "text-right text-[13.5px]",
                  row.item ? "font-semibold text-[#222222]" : "font-medium text-[#a8a8a8]",
                )}
              >
                {row.item ? `${row.item.score}/${row.item.scaleMax}` : "—"}
              </span>
              <span className="col-span-3 h-[5px] overflow-hidden rounded-full bg-[#e6e6e6]">
                {row.item ? (
                  <span
                    className="block h-full rounded-full bg-[#222222]"
                    style={{ width: `${(row.item.score / row.item.scaleMax) * 100}%` }}
                  />
                ) : null}
              </span>
            </div>
          ))}
          {levels.weakest && levels.average != null ? (
            <p className="col-span-2 pt-1 text-[12px] text-[#929292]">{counted}</p>
          ) : null}
        </div>
      </Fold>
    </section>
  );
}

type LessonEntry = {
  id: string;
  type: string;
  types?: string[];
  rating?: number | null;
  status: string;
  startsAt: string | Date;
  /** REG-840: fine vera (per il debito a tempo, come `lessonMinutes` sul server). */
  endsAt?: string | Date | null;
  durationMinutes: number;
  /** REG-760: false se la guida non ha un orario di fine (esame da fissare). */
  durationKnown?: boolean;
  instructorName: string | null;
  vehicleName: string | null;
  cancelledAt: string | Date | null;
  cancellationKind: string | null;
  cancellationReason: string | null;
  penaltyCutoffAt: string | Date | null;
  penaltyAmount: number | null;
  paymentRequired: boolean;
  manualPaymentStatus: string | null;
  creditApplied: boolean;
  /** REG-637: chi/quando sullo stato pagamento, dal più recente. */
  paymentHistory?: PaymentHistoryEvent[];
  lateCancellationAction: string | null;
  /** Esito esame: "idoneo" | "respinto" | null = non ancora registrato. */
  examOutcome?: string | null;
  notes: string | null;
  createdAt: string | Date | null;
  /** Set when this lesson was a group lesson: seats filled / capacity + kind. */
  group: { id?: string; filled: number; capacity: number; kind: string } | null;
  /**
   * Pagellino della guida (REG-443): una riga per voce valutata. Vuoto sulle
   * guide precedenti alla feature — lì resta la sola stellina complessiva.
   */
  evaluations?: Array<{
    itemId: string;
    label: string;
    scaleMax: number;
    score: number | null;
    notApplicable?: boolean;
  }>;
};

/** Filtri client-side del tab Guide del drawer allievo. */
type LessonFilter = "all" | "upcoming" | "unpaid" | "completed" | "cancelled";

/** «14 giugno 2026» — le date dello storico percorsi. */
/** Minuti dell'obbligo in ore all'italiana: 150 → "2,5", 360 → "6". */
const formatDrivingHours = (minutes: number): string =>
  (minutes / 60).toLocaleString("it-IT", { maximumFractionDigits: 1 });

const drivingHoursRemainingLabel = (minutes: number): string => {
  if (minutes === 30) return "Manca mezz'ora";
  if (minutes === 60) return "Manca 1 ora";
  return `Mancano ${formatDrivingHours(minutes)} ore`;
};

const EXAM_WEEKDAYS = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const EXAM_MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/**
 * R6 (Road novembre): l'esame di guida prenotato in cima al riepilogo
 * dell'allievo. REG-775: card bianca del design system, niente viola
 * (resta l'icona 3D dell'esame).
 * Un esame senza orario (REG-604) ha `endsAt` null: niente ora.
 */
function NextExamCard({
  exam,
  onOpenAgenda,
}: {
  exam: NonNullable<StudentRegister["nextExam"]>;
  onOpenAgenda: () => void;
}) {
  const d = new Date(exam.startsAt);
  const now = new Date();
  const dayMs = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((dayMs(d) - dayMs(now)) / 86_400_000);
  const countdown = days <= 0 ? "oggi" : days === 1 ? "domani" : `tra ${days} giorni`;
  const year = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : "";
  const day = `${EXAM_WEEKDAYS[d.getDay()]} ${d.getDate()} ${EXAM_MONTHS[d.getMonth()]}${year}`;
  const time = exam.endsAt
    ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
    : null;
  const rows = [
    exam.place ? ["Luogo", exam.place] : null,
    exam.examiners.length ? [exam.examiners.length === 1 ? "Esaminatore" : "Esaminatori", exam.examiners.join(", ")] : null,
    exam.instructorName ? ["Istruttore", exam.instructorName] : null,
  ].filter((r): r is string[] => r !== null);
  return (
    <div
      className="mb-7 flex items-start gap-4 rounded-clay bg-white p-5 shadow-clay-raise max-[420px]:gap-3 max-[420px]:p-4"
      data-testid="student-next-exam"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/3d/esame-3d.png" alt="" width={52} height={52} className="size-[52px] shrink-0 max-[420px]:size-11" />
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-semibold tracking-[-0.2px] text-foreground">Esame di guida</p>
        <p className="mt-0.5 text-[15px] font-medium text-foreground">
          {day}
          {time ? `, ${time}` : ""}
          <span className="text-[#6a6a6a]"> · {countdown}</span>
        </p>
        {!time ? <p className="text-[13px] font-medium text-[#6a6a6a]">Orario da definire</p> : null}
        {rows.length ? (
          <div className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13.5px]">
            {rows.map(([label, value]) => (
              <React.Fragment key={label}>
                <span className="font-medium text-[#929292]">{label}</span>
                <span className="min-w-0 font-medium text-foreground">{value}</span>
              </React.Fragment>
            ))}
          </div>
        ) : null}
        <Button type="button" variant="outline" size="sm" className="mt-4" onClick={onOpenAgenda}>
          Apri in agenda
        </Button>
      </div>
    </div>
  );
}

type StudentRegister = {
  student: StudentProfile;
  bookingBlocked?: boolean;
  bookingBlockReason?: "manual" | "unpaid_threshold" | null;
  bookingBlockUntil?: string | null;
  weeklyBookingLimitExempt?: boolean;
  examPriorityOverride?: boolean | null;
  examPriorityActive?: boolean;
  examDate?: string | null;
  studentPhase?: "AWAITING" | "TEORIA" | "PRATICA" | "PATENTATO";
  examReady?: boolean;
  examReadyAt?: string | null;
  licenseCategory?: string | null;
  transmission?: string | null;
  groupLessonsOptIn?: boolean;
  quizSeatGrantedAt?: string | null;
  theoryExamAt?: string | null;
  /** R6 (Road novembre): prossimo esame di guida prenotato. */
  nextExam?: {
    appointmentId: string;
    startsAt: string;
    endsAt: string | null;
    place: string | null;
    examiners: string[];
    instructorName: string | null;
  } | null;
  activeCase: {
    id: string;
    status: string;
    category: string | null;
  } | null;
  /** REG-458 — percorsi patente, dal più vecchio al più recente. */
  licensePaths?: StudentLicensePathDto[];
  summary: {
    completedLessons: number;
    requiredLessons: number;
    remaining: number;
    isCompleted: boolean;
    /** Obbligo in ore (minuti a mezz'ore). Assente per gli affiliati. */
    completedMinutes?: number;
    requiredMinutes?: number;
    remainingMinutes?: number;
  };
  extendedSummary?: ExtendedSummary;
  byLessonType: Array<{
    type: string;
    count: number;
  }>;
  lessons: LessonEntry[];
  /** Numero di patente conseguita (sta sull'allievo, non sull'esame). */
  licenseNumber?: string | null;
};

type StudentCredits = {
  student: StudentProfile;
  availableCredits: number;
  /** REG-783: unità del saldo e saldo a parole («5 ore e 30», «3 guide»). */
  unit: LessonCreditUnit;
  availableCreditsLabel: string;
  ledger: Array<{
    id: string;
    appointmentId: string | null;
    appointment?: { startsAt: string | Date; endsAt: string | Date | null } | null;
    delta: number;
    unit: LessonCreditUnit;
    reason: string;
    actorUserId: string | null;
    actorName: string | null;
    createdAt: string | Date;
  }>;
};

type PaymentModeState = {
  auto: boolean;
  credits: boolean;
  creditsRequired: boolean;
  /** REG-840: «Le guide si contano», anche per il debito. */
  countUnit: LessonCreditUnit;
};

const LESSON_TYPE_LABELS: Record<string, string> = {
  manovre: "Manovre",
  urbano: "Urbano",
  extraurbano: "Extraurbano",
  notturna: "Notturna",
  autostrada: "Autostrada",
  parcheggio: "Parcheggio",
  altro: "Altro",
  guida: "Guida",
  esame: "Esame",
};

const STATUS_LABELS: Record<string, string> = {
  completed: "Completata",
  checked_in: "Presente",
  no_show: "Assente",
  scheduled: "Programmato",
  confirmed: "Programmato",
  cancelled: "Annullata",
  proposal: "Proposta",
  // REG-824: guida finita senza esito, prima usciva «Pending Review».
  pending_review: "Presenza da segnare",
};

const formatLabel = (value: string) =>
  value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatLessonType = (value: string) =>
  LESSON_TYPE_LABELS[value] ?? formatLabel(value);

// Attività selezionabili come "tipo di guida effettuata" (no guida/esame/gruppo).
const EDITABLE_LESSON_TYPES = [
  "manovre",
  "urbano",
  "extraurbano",
  "notturna",
  "autostrada",
  "parcheggio",
  "altro",
];
// La valutazione è ammessa dal BE solo su guide effettuate.

// Esito derivato dallo stato (mirror EditAppointmentDialog): Presente = presente/
// completata, Assente = no_show, altrimenti nessun esito (guida non effettuata).
type Outcome = "checked_in" | "no_show" | null;
const outcomeFromStatus = (status: string | null | undefined): Outcome => {
  const s = (status ?? "").toLowerCase();
  if (s === "checked_in" || s === "completed") return "checked_in";
  if (s === "no_show") return "no_show";
  return null;
};

const formatStatus = (value: string) =>
  STATUS_LABELS[value] ?? formatLabel(value);

const CREDIT_REASON_LABELS: Record<string, string> = {
  manual_grant: "Ricarica",
  manual_revoke: "Storno",
  booking_consume: "Guida prenotata",
  cancel_refund: "Guida annullata",
  swap_refund: "Guida ceduta in uno scambio",
  swap_consume: "Guida presa in uno scambio",
  duration_change: "Durata cambiata",
};

const formatCreditReason = (value: string) =>
  CREDIT_REASON_LABELS[value] ?? formatLabel(value);

type CreditLedgerRow = {
  id: string;
  label: string;
  description: string;
  value: string;
  positive: boolean;
};

/**
 * REG-783: righe dello storico crediti. I due movimenti di un passaggio di
 * unità (−prima, +dopo) diventano una riga sola «3 guide → 3 ore».
 */
const buildCreditLedgerRows = (ledger: StudentCredits["ledger"]): CreditLedgerRow[] => {
  const rows: CreditLedgerRow[] = [];
  const when = (entry: StudentCredits["ledger"][number]) =>
    `${formatDate(entry.createdAt, true)}${entry.actorName ? ` · ${entry.actorName}` : ""}`;
  for (let i = 0; i < ledger.length; i += 1) {
    const entry = ledger[i];
    if (entry.reason === "unit_conversion") {
      const next = ledger[i + 1];
      const pair =
        next?.reason === "unit_conversion" &&
        new Date(next.createdAt).getTime() === new Date(entry.createdAt).getTime()
          ? next
          : null;
      if (pair) i += 1;
      const from = [entry, pair].find((e) => e && e.delta < 0) ?? null;
      const to = [entry, pair].find((e) => e && e.delta > 0) ?? null;
      const fromUnit = from?.unit ?? (to?.unit === "minutes" ? "lessons" : "minutes");
      const toUnit: LessonCreditUnit = to?.unit ?? (fromUnit === "minutes" ? "lessons" : "minutes");
      rows.push({
        id: entry.id,
        label: toUnit === "minutes" ? "Passaggio alle ore" : "Passaggio alle guide",
        description: when(entry),
        value: `${formatCredits(fromUnit, Math.abs(from?.delta ?? 0))} → ${formatCredits(toUnit, to?.delta ?? 0)}`,
        positive: true,
      });
      continue;
    }
    const duration =
      entry.appointment && entry.appointment.endsAt
        ? lessonMinutes(new Date(entry.appointment.startsAt), new Date(entry.appointment.endsAt))
        : null;
    rows.push({
      id: entry.id,
      label: formatCreditReason(entry.reason),
      description: `${duration && entry.reason !== "duration_change" ? `Guida da ${duration} minuti · ` : ""}${when(entry)}`,
      value: formatCreditDelta(entry.unit, entry.delta),
      positive: entry.delta >= 0,
    });
  }
  return rows;
};

const formatDate = (value: string | Date, withTime = false) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("it-IT", withTime ? {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  } : {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

/* ── Redesign helpers ─────────────────────────────────────────────── */

const PHASE_BADGES: Record<NonNullable<Student["studentPhase"]>, { label: string; tone: PillTone }> = {
  AWAITING: { label: "In attesa", tone: "amber" },
  TEORIA: { label: "Teoria", tone: "blue" },
  PRATICA: { label: "Foglio rosa", tone: "pink" },
  PATENTATO: { label: "Patentato", tone: "green" },
};

/** "pronto oggi" / "pronto da N giorni" a partire da examReadyAt (ISO). */
function daysReadyLabel(examReadyAt?: string | null): string | null {
  if (!examReadyAt) return null;
  const then = new Date(examReadyAt);
  if (Number.isNaN(then.getTime())) return null;
  const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
  if (days <= 0) return "pronto da oggi";
  if (days === 1) return "pronto da 1 giorno";
  return `pronto da ${days} giorni`;
}

/** CTA outline compatta delle liste (stile "Dettaglio" del proto) */
const listButtonClass =
  "cursor-pointer select-none whitespace-nowrap rounded-[8px] border border-[#dddddd] bg-white px-3.5 py-[7px] text-[13px] font-medium text-[#222222] transition-colors hover:border-[#cdcdcd] hover:bg-[#f2f2f2] disabled:cursor-default disabled:opacity-50";

/**
 * Storico guide: sempre cronologico, le più recenti in cima (REG-584).
 * Vale sia per il tab "Guide" sia per il tab "Note": sono due viste dello
 * stesso elenco, quindi devono scorrere nello stesso ordine.
 */
const lessonStartMs = (lesson: { startsAt: string | Date }) =>
  (lesson.startsAt instanceof Date ? lesson.startsAt : new Date(lesson.startsAt)).getTime();

const byMostRecentFirst = <T extends { startsAt: string | Date }>(a: T, b: T) =>
  lessonStartMs(b) - lessonStartMs(a);

/** "Preavviso dato" = quanto tempo prima dell'inizio guida è arrivato l'annullamento. */
const formatNoticeGiven = (startsAt: Date, cancelledAt: Date) => {
  const mins = Math.max(0, Math.round((startsAt.getTime() - cancelledAt.getTime()) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}min`;
  if (h > 0) return `${h}h`;
  return `${m}min`;
};

/** Skeleton primo caricamento: rispecchia la vera lista allievi (toolbar + righe hairline con avatar, testo, pill e bottone) */
function StudentListSkeleton() {
  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex items-center gap-2.5">
        <Skeleton className="h-9 w-64 rounded-full" />
        <div className="flex-1" />
        <Skeleton className="size-9 rounded-full" />
        <Skeleton className="size-9 rounded-full" />
      </div>
      {/* Righe lista */}
      <div>
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-t border-[#ebebeb] px-4 py-3.5 md:grid md:grid-cols-[2fr_1.5fr_1fr_1fr_110px] md:px-6 md:py-5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-36 max-w-full rounded" />
                <Skeleton className="h-3 w-24 max-w-full rounded" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-40 max-w-full rounded" />
            <Skeleton className="h-3.5 w-24 max-w-full rounded" />
            <Skeleton className="h-6 w-20 rounded-full" />
            <div className="flex justify-end">
              <Skeleton className="h-[34px] w-[86px] rounded-[8px]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const getTheoryCountdown = (theoryExamAt: string | null | undefined) => {
  if (!theoryExamAt) return null;
  const exam = new Date(theoryExamAt);
  if (Number.isNaN(exam.getTime())) return null;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfExam = new Date(exam.getFullYear(), exam.getMonth(), exam.getDate());
  const days = Math.round((startOfExam.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));
  let label: string;
  let tone: "imminent" | "soon" | "later" | "expired";
  if (days < 0) {
    label = "Passato";
    tone = "expired";
  } else if (days === 0) {
    label = "Oggi";
    tone = "imminent";
  } else if (days === 1) {
    label = "Domani";
    tone = "imminent";
  } else if (days <= 7) {
    label = `Fra ${days} gg`;
    tone = "imminent";
  } else if (days <= 30) {
    label = `Fra ${days} gg`;
    tone = "soon";
  } else {
    label = `Fra ${days} gg`;
    tone = "later";
  }
  const dateText = exam.toLocaleDateString("it-IT", { day: "2-digit", month: "short", year: "numeric" });
  return { label, tone, dateText };
};

/** Pallino stato pagamenti accanto all'avatar (soglie invariate) */
const unpaidDotColor = (manualUnpaid: number) =>
  manualUnpaid >= 5 ? "#C13515" : manualUnpaid >= 2 ? "#E07912" : "#F5B700";

function EmptyList({
  title = "Nessun risultato",
  subtitle = "Nessun allievo trovato",
  onClearFilters,
}: {
  title?: string;
  subtitle?: string;
  /** REG-841 — la lista è vuota per i filtri: si tolgono da qui. */
  onClearFilters?: () => void;
}) {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center border-t border-[#ebebeb] text-center">
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" className="mb-3">
        <circle cx="14" cy="14" r="9" stroke="#dddddd" strokeWidth="2" />
        <path d="M21 21l6 6" stroke="#dddddd" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <p className="mb-1 text-sm font-semibold text-foreground">{title}</p>
      <p className="text-[13px] font-medium text-[#929292]">{subtitle}</p>
      {onClearFilters ? (
        <Button type="button" variant="outline" size="sm" className="mt-4" onClick={onClearFilters}>
          Rimuovi filtri
        </Button>
      ) : null}
    </div>
  );
}

const PAGE_SIZE = 25;

/** Pagina corrente della lista, con la pagina clampata al range disponibile. */
function pageSlice<T>(list: T[], page: number): T[] {
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const clamped = Math.min(Math.max(1, page), totalPages);
  return list.slice((clamped - 1) * PAGE_SIZE, clamped * PAGE_SIZE);
}

/** Navigazione pagine "‹ 01 / N ›" in alto a sinistra della tabella (come Utenti). */
function TablePager({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="flex shrink-0 select-none items-center gap-2 text-[13px] font-medium text-[#929292]">
      <button
        type="button"
        onClick={() => onPage(page - 1)}
        disabled={page <= 1}
        aria-label="Pagina precedente"
        className="cursor-pointer px-0.5 text-[#929292] transition-colors hover:text-foreground disabled:cursor-default disabled:opacity-40"
      >
        <ChevronLeft className="size-4" strokeWidth={1.8} />
      </button>
      <span>
        {String(page).padStart(2, "0")} / {Math.max(totalPages, 1)}
      </span>
      <button
        type="button"
        onClick={() => onPage(page + 1)}
        disabled={page >= totalPages}
        aria-label="Pagina successiva"
        className="cursor-pointer px-0.5 text-[#929292] transition-colors hover:text-navy-900 disabled:cursor-default disabled:opacity-40"
      >
        <ChevronRight className="size-4" strokeWidth={1.8} />
      </button>
    </div>
  );
}

/** "ex" = ex allievi (REG-629): non è una fase, ma vive accanto alle fasi. */
type PhaseTab = "attesa" | "teoria" | "pratica" | "patentati" | "ex";
/** Tab del drawer allievo. "quiz" = REG-445. */
/** REG-823: Note e Road non sono più tab, vivono dentro «Guide». */
/** "fascicolo" = REG-865, solo a modulo «Gestionale» acceso. */
type DrawerTab = "summary" | "fascicolo" | "quiz" | "lessons";
const DRAWER_TABS: DrawerTab[] = ["summary", "fascicolo", "quiz", "lessons"];
/** I link vecchi (`pane=notes`, `pane=road`) aprono la tab che li ha assorbiti. */
const drawerTabFromUrl = (pane: string | null): DrawerTab | undefined =>
  pane === "notes" || pane === "road" ? "lessons" : DRAWER_TABS.find((t) => t === pane);
type PraticaSubTab = "lista" | "cancellazioni";


/**
 * Ultima lista intera (senza ricerca) per autoscuola, viva finché la scheda
 * resta caricata nel browser. Tornando su Allievi (es. da Reglo Aula) la lista
 * compare subito da qui e si aggiorna sotto, senza skeleton né bianco.
 */
let studentListCache: { companyId: string; rows: Student[] } | null = null;

export function AutoscuoleStudentsPage({
  tabs,
  affiliate = false,
}: {
  tabs?: React.ReactNode;
  /**
   * Vista ridotta di una consorziata **senza Reglo** (REG-429).
   *
   * È la STESSA pagina, non una copia: cambia solo da dove arrivano gli allievi
   * (la company del consorzio, filtrati sulla scuola — `affiliate.actions.ts`)
   * e quali funzioni sono disponibili. Tutto ciò che il servizio spento non
   * può alimentare — progressi, pagellini, crediti, quiz, blocchi, istruttori,
   * luoghi — non si monta e, soprattutto, non chiama action chiuse: sarebbe un
   * SERVICE_NOT_ACTIVE in faccia al titolare a ogni apertura.
   */
  affiliate?: boolean;
} = {}) {
  const studentNameOrder = useStudentNameOrder();
  const toast = useFeedbackToast();
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [searchOpen, setSearchOpen] = React.useState(false);

  // Filtri multi-selezione (REG-469): array vuoto = filtro spento. Stesso
  // controllo dell'agenda (`ToolbarFilters`), stessa persistenza.
  const [licenseFilter, setLicenseFilter] = React.useState<string[]>([]);
  const [transmissionFilter, setTransmissionFilter] = React.useState<string[]>([]);
  const [locationFilter, setLocationFilter] = React.useState<string[]>([]);
  const [studentInstructorFilter, setStudentInstructorFilter] = React.useState<string[]>([]);

  // I filtri salvati si leggono dopo il mount (sul server localStorage non
  // esiste) e sono per autoscuola (REG-841): `filtersCompanyId` dice di quale
  // autoscuola sono quelli in stato, e finché non coincide non si scrive niente,
  // così cambiando autoscuola non si copiano i filtri dell'una nell'altra.
  const filtersCompanyIdCurrent = useAtomValue(companyAtom)?.id ?? null;
  const [filtersCompanyId, setFiltersCompanyId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!filtersCompanyIdCurrent) return;
    let saved = parseStudentFilters(null);
    try {
      window.localStorage.removeItem(LEGACY_STUDENT_FILTERS_KEY);
      saved = parseStudentFilters(
        window.localStorage.getItem(studentFiltersKey(filtersCompanyIdCurrent)),
      );
    } catch {
      /* localStorage non disponibile: nessun filtro */
    }
    setLicenseFilter(saved.license);
    setTransmissionFilter(saved.transmission);
    setLocationFilter(saved.location);
    setStudentInstructorFilter(saved.instructor);
    setFiltersCompanyId(filtersCompanyIdCurrent);
  }, [filtersCompanyIdCurrent]);

  React.useEffect(() => {
    if (!filtersCompanyId || filtersCompanyId !== filtersCompanyIdCurrent) return;
    try {
      window.localStorage.setItem(
        studentFiltersKey(filtersCompanyId),
        JSON.stringify({
          license: licenseFilter,
          transmission: transmissionFilter,
          location: locationFilter,
          instructor: studentInstructorFilter,
        }),
      );
    } catch {
      /* localStorage non disponibile: ignora */
    }
  }, [
    filtersCompanyId,
    filtersCompanyIdCurrent,
    licenseFilter,
    transmissionFilter,
    locationFilter,
    studentInstructorFilter,
  ]);
  // Ordinamento lista allievi: "recent" (ordine server, default) o "name" (A-Z
  // dentro ogni fase). Client-side: la lista è già tutta in memoria.
  const [sortMode, setSortMode] = React.useState<"recent" | "name">("recent");
  // Filtro "solo pronti all'esame" nella lista pratica (chicca titolare).
  const [praticaOnlyReady, setPraticaOnlyReady] = React.useState(false);
  const cacheCompany = useAtomValue(companyAtom);
  const cachedList =
    studentListCache && cacheCompany && !affiliate && studentListCache.companyId === cacheCompany.id
      ? studentListCache
      : null;
  const [students, setStudents] = React.useState<Student[]>(() => cachedList?.rows ?? []);
  // REG-841 — di quale autoscuola è la lista in `students`, e se è intera (senza
  // ricerca): solo su quella si può dire «questa patente non ce l'ha nessuno».
  const [studentsScope, setStudentsScope] = React.useState<{
    companyId: string;
    complete: boolean;
  } | null>(() => (cachedList ? { companyId: cachedList.companyId, complete: true } : null));
  // Copia stabile della lista: la scheda della vista ridotta si compone da qui
  // (vedi loadRegister) senza rendere `loadRegister` dipendente dallo stato.
  const studentsRef = React.useRef<Student[]>([]);
  React.useEffect(() => {
    studentsRef.current = students;
  }, [students]);
  const [loading, setLoading] = React.useState(() => !cachedList);
  const startedFromCache = React.useRef(cachedList !== null);
  const [searching, setSearching] = React.useState(false);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [selectedStudentId, setSelectedStudentId] = React.useState<string | null>(null);
  const [register, setRegister] = React.useState<StudentRegister | null>(null);
  /**
   * REG-458 — quale percorso si sta guardando nel tab Guide. `null` = nessuna
   * scelta fatta, quindi vale il default (il percorso corrente);
   * `ALL_LESSON_PATHS` = l'utente ha chiesto di vedere tutto; altrimenti l'id
   * del percorso scelto. I tre valori servono distinti: con un semplice
   * `string | null` il default si riapplicherebbe subito dopo «Mostra tutte»,
   * rendendo quel pulsante apparentemente rotto.
   */
  const [lessonsPathChoice, setLessonsPathChoice] = React.useState<string | null>(null);
  /** Voci attive del pagellino: danno l'ordine alla media per voce e dicono
   *  quante voci non sono mai state valutate. Company-level → una fetch sola. */
  const [evalSheetItems, setEvalSheetItems] = React.useState<
    Array<{ id: string; label: string; scaleMax: number }>
  >([]);
  const [registerLoading, setRegisterLoading] = React.useState(false);
  const [weeklyLimitActive, setWeeklyLimitActive] = React.useState(false);
  const [groupLessonsEnabledGlobal, setGroupLessonsEnabledGlobal] = React.useState(false);
  const [groupOptInSaving, setGroupOptInSaving] = React.useState(false);
  const [examPriorityEnabledGlobal, setExamPriorityEnabledGlobal] = React.useState(false);
  const [exemptSaving, setExemptSaving] = React.useState(false);
  const [examPrioritySaving, setExamPrioritySaving] = React.useState(false);
  const [examReadySaving, setExamReadySaving] = React.useState(false);
  // Luoghi guida (REG-392): per il selettore "Luogo di default" nella scheda allievo.
  const [locations, setLocations] = React.useState<
    Array<{ id: string; name: string; isDefault: boolean; isPrecise: boolean; address: string | null }>
  >([]);
  const [defaultLocationSaving, setDefaultLocationSaving] = React.useState(false);
  // REG-705: con «Disponibilità per luogo» accesa la scheda mostra i luoghi
  // a scelta multipla al posto del solo luogo di default.
  const [availabilityByLocationStored, setAvailabilityByLocationStored] = React.useState(false);
  const [studentLocationsSaving, setStudentLocationsSaving] = React.useState(false);
  const registerRequestRef = React.useRef(0);
  const [credits, setCredits] = React.useState<StudentCredits | null>(null);
  const [creditsLoading, setCreditsLoading] = React.useState(false);
  const [creditsSaving, setCreditsSaving] = React.useState<"grant" | "revoke" | null>(null);
  const [creditsInput, setCreditsInput] = React.useState("1");
  const creditsRequestRef = React.useRef(0);

  const [inviteCode, setInviteCode] = React.useState<string | null>(null);
  const [inviteCodeOpen, setInviteCodeOpen] = React.useState(false);
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);
  // REG-706: codici per luogo del modale «Chiave di accesso».
  const [locationCodes, setLocationCodes] = React.useState<LocationInviteCodes>(null);

  // Crea account allievo
  const company = useAtomValue(companyAtom);
  // UI v2: il testo del benvenuto arriva prima che si apra una scheda (niente segnaposto sotto il nome).
  React.useEffect(() => {
    if (company?.role === "admin") prefetchWhatsAppWelcomeContext();
  }, [company?.role]);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createSaving, setCreateSaving] = React.useState(false);
  // REG-767: allievo appena creato col telefono → la modale resta aperta sulla
  // conferma col messaggio di benvenuto (solo titolare e segreteria).
  const [createdWelcome, setCreatedWelcome] = React.useState<{
    firstName: string;
    lastName: string;
    phone: string;
    licenseCategory: string;
  } | null>(null);
  const emptyCreateForm = React.useMemo(
    () => ({
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      phone: "",
      whatsappConsent: true,
      licenseCategory: "B",
      transmission: "manual",
      assignedInstructorId: "__none__",
      studentPhase: "PRATICA" as "AWAITING" | "TEORIA" | "PRATICA",
      // Telefono: il titolare scrive solo anagrafica e numero, il resto lo
      // completa l'allievo al «Primo accesso». Email: account classico.
      loginMethod: "phone" as "phone" | "email",
    }),
    [],
  );
  const [createForm, setCreateForm] = React.useState(emptyCreateForm);
  const [licenseDefaults, setLicenseDefaults] = React.useState<{
    licenseCategory: string;
    transmission: string;
  }>({ licenseCategory: "B", transmission: "manual" });

  // Payment mode
  const [paymentMode, setPaymentMode] = React.useState<PaymentModeState | null>(null);
  const manualMode = paymentMode !== null && (
    (!paymentMode.auto && !paymentMode.credits) ||
    (paymentMode.credits && !paymentMode.creditsRequired)
  );
  const countUnit: LessonCreditUnit = paymentMode?.countUnit ?? "lessons";
  // REG-840: il debito dell'allievo aperto, anche in minuti. Si ricalcola dalle
  // guide della scheda, così resta giusto quando si segna una guida pagata.
  const registerUnpaid = React.useMemo(() => {
    const unpaid = (register?.lessons ?? []).filter((l) => isLessonUnpaid(l, manualMode));
    // Stessa durata del server (`lessonMinutes`): fine vera, 60 se manca.
    const minutesOf = (l: LessonEntry) =>
      l.endsAt && l.durationKnown !== false ? lessonMinutes(new Date(l.startsAt), new Date(l.endsAt)) : 60;
    return { count: unpaid.length, minutes: unpaid.reduce((sum, l) => sum + minutesOf(l), 0) };
  }, [register?.lessons, manualMode]);

  // Instructor clusters
  const [instructorMap, setInstructorMap] = React.useState<Map<string, string>>(new Map());
  const [autonomousInstructors, setAutonomousInstructors] = React.useState<
    Array<{ id: string; name: string; inviteCode: string | null }>
  >([]);
  const [assigningSaving, setAssigningSaving] = React.useState(false);

  // Tabs
  const [phaseTab, setPhaseTab] = React.useState<PhaseTab>("pratica");
  const [praticaSubTab, setPraticaSubTab] = React.useState<PraticaSubTab>("lista");
  const [lateCancellationsCount, setLateCancellationsCount] = React.useState(0);
  const [pages, setPages] = React.useState<Record<PhaseTab, number>>({
    attesa: 1,
    teoria: 1,
    pratica: 1,
    patentati: 1,
    ex: 1,
  });

  // ── Selezione multipla + blocco prenotazioni in bulk (REG-442) ──────────
  // La selezione vive sul tab corrente: cambiare tab o ricerca la azzera, così
  // non si agisce mai su allievi che non si stanno guardando.
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkDialogOpen, setBulkDialogOpen] = React.useState(false);
  const [bulkAction, setBulkAction] = React.useState<"block" | "unblock">("block");
  const [bulkUntilMode, setBulkUntilMode] = React.useState<"indefinite" | "date">(
    "indefinite",
  );
  const [bulkUntil, setBulkUntil] = React.useState("");
  const [bulkSaving, setBulkSaving] = React.useState(false);

  // Panel tabs
  const [drawerTab, setDrawerTab] = React.useState<DrawerTab>("summary");
  // REG-823: Road nella scheda allievo vive dentro la tab «Guide».
  const companyForRoad = useAtomValueRoad(companyAtomRoad);
  const roadEnabled = isRoadEnabled(companyForRoad?.services ?? null);
  // REG-865: fascicolo e «Da fare oggi» esistono solo a modulo «Gestionale»
  // acceso. A modulo spento la pagina resta identica e non parte niente.
  const gestionaleEnabled = isGestionaleEnabled(companyForRoad?.services ?? null) && !affiliate;
  // REG-868: «Da fare oggi» è una scheda della pagina Allievi, non una voce
  // della barra in alto. Il numero accanto arriva con la lista (una lettura).
  const [listView, setListView] = React.useState<"all" | "todo">("all");
  const [todo, setTodo] = React.useState<FascicoloTodo | null>(null);
  const [todoError, setTodoError] = React.useState<string | null>(null);
  const [giveGoStudents, setGiveGoStudents] = React.useState<TodoPerson[] | null>(null);
  // Dopo un via la scheda «Fascicolo» si rilegge anche se la fase non cambia
  // (approvato e lasciato «In attesa»).
  const [fascicoloTick, setFascicoloTick] = React.useState(0);
  // Una GET (non un'azione del server, che resterebbe in fila dietro alle
  // altre della pagina). Una lettura già partita non si scarta e non si
  // raddoppia: se nel frattempo qualcosa è cambiato (`again`), al suo ritorno
  // se ne fa un'altra, una sola.
  const todoLoadRef = React.useRef<{ running: boolean; again: boolean }>({ running: false, again: false });
  const loadTodo = React.useCallback(async () => {
    if (!gestionaleEnabled) return;
    const state = todoLoadRef.current;
    if (state.running) {
      state.again = true;
      return;
    }
    state.running = true;
    try {
      do {
        state.again = false;
        let next: FascicoloTodo | null = null;
        try {
          const response = await fetch("/api/autoscuole/fascicolo-todo", { cache: "no-store" });
          const payload = (await response.json().catch(() => null)) as { todo?: FascicoloTodo } | null;
          if (response.ok && payload?.todo) next = payload.todo;
        } catch {
          // Rete caduta: sotto resta il messaggio con «Riprova».
        }
        if (next) {
          setTodo(next);
          setTodoError(null);
        } else {
          setTodoError("Non siamo riusciti a leggere le cose da fare.");
        }
      } while (state.again);
    } finally {
      state.running = false;
    }
  }, [gestionaleEnabled]);
  React.useEffect(() => {
    void loadTodo();
  }, [loadTodo]);
  const studentRoad = useStudentRoad(
    selectedStudentId,
    roadEnabled && !affiliate && drawerTab === "lessons",
  );
  // Situazione quiz (REG-445): caricata pigramente all'apertura del tab "Quiz",
  // così il dettaglio di un allievo in PRATICA non paga una query che non guarda.
  const [quizDetail, setQuizDetail] = React.useState<StudentQuizDetail | null>(null);
  const [quizDetailLoading, setQuizDetailLoading] = React.useState(false);
  const quizDetailRequestRef = React.useRef(0);
  /** Allievo per cui la situazione quiz è già stata richiesta: evita che un
   *  errore di rete faccia ripartire la fetch a ogni render. */
  const quizRequestedForRef = React.useRef<string | null>(null);
  // Foto profilo dell'allievo: sostituisce le iniziali nell'avatar del drawer.
  const [drawerPhotoUrl, setDrawerPhotoUrl] = React.useState<string | null>(null);
  const [drawerPhotoUploading, setDrawerPhotoUploading] = React.useState(false);
  const [mediaRefreshKey, setMediaRefreshKey] = React.useState(0);
  const drawerPhotoInputRef = React.useRef<HTMLInputElement | null>(null);
  const [lessonFilter, setLessonFilter] = React.useState<LessonFilter>("all");

  // Booking block toggle
  const [blockSaving, setBlockSaving] = React.useState(false);

  // Phase change dialog
  const [phaseDialogOpen, setPhaseDialogOpen] = React.useState(false);
  const [newPathDialogOpen, setNewPathDialogOpen] = React.useState(false);
  const [licenseDialogOpen, setLicenseDialogOpen] = React.useState(false);

  // Inline edit del telefono allievo (Anagrafica)
  const [editingPhone, setEditingPhone] = React.useState(false);
  const [phoneDraft, setPhoneDraft] = React.useState("");
  const [phoneSaving, setPhoneSaving] = React.useState(false);

  // Inline edit dei dettagli di una guida dallo storico (tab Note): tipo,
  // valutazione e note insieme.
  // Pagellino (REG-443): riga dello storico espansa per consultare tutte le
  // voci. Una sola alla volta, come il resto della lista.
  // REG-823: una sola guida aperta alla volta (una sola mappa viva).
  const [openLessonId, setOpenLessonId] = React.useState<string | null>(null);
  // REG-833 — «Gestisci il gruppo» dalla guida aperta: la stessa finestra dell'agenda.
  const [manageGroupLessonId, setManageGroupLessonId] = React.useState<string | null>(null);
  const [groupRefreshKey, setGroupRefreshKey] = React.useState(0);
  const [vehiclesEnabledGlobal, setVehiclesEnabledGlobal] = React.useState(false);
  const [groupVehicleOptions, setGroupVehicleOptions] = React.useState<Array<{ id: string; name: string }>>([]);
  const [pagellinoOpen, setPagellinoOpen] = React.useState(false);
  /** La scelta aperta dentro la guida: presenza o tipo. */
  React.useEffect(() => {
    setOpenLessonId(null);
    setPagellinoOpen(false);
  }, [selectedStudentId]);
  // Esame di cui si sta registrando l'esito: la modalina è la stessa dell'agenda.
  const [outcomeLessonId, setOutcomeLessonId] = React.useState<string | null>(null);
  /**
   * Il numero di patente vive sull'ALLIEVO, quindi si mostra sotto UN solo
   * esame: il più recente fra gli idonei. Scriverlo sotto tutti farebbe
   * comparire lo stesso numero due volte a chi ha preso la B e poi la CQC.
   */
  const latestIdoneoLessonId = React.useMemo(() => {
    if (!register?.lessons) return null;
    const idonei = register.lessons.filter(
      (l) => l.type === "esame" && asExamOutcome(l.examOutcome) === "idoneo",
    );
    if (idonei.length === 0) return null;
    return idonei.reduce((latest, l) =>
      new Date(l.startsAt).getTime() > new Date(latest.startsAt).getTime() ? l : latest,
    ).id;
  }, [register]);
  const [noteSaving, setNoteSaving] = React.useState<string | null>(null);

  // Quiz seats context (banner + AWAITING grant button)
  type QuizCtx = {
    quizSeats: number;
    used: number;
    available: number;
    phasesEnabled: ("TEORIA" | "PRATICA")[];
    /** REG-815: fase di partenza di chi si registra dall'app. */
    signupStartPhase: "AWAITING" | "TEORIA" | "PRATICA";
  };
  const [quizCtx, setQuizCtx] = React.useState<QuizCtx | null>(null);
  const [grantSavingId, setGrantSavingId] = React.useState<string | null>(null);
  const theoryPhaseEnabled = quizCtx?.phasesEnabled.includes("TEORIA") ?? false;

  const refreshQuizCtx = React.useCallback(async () => {
    const res = await getQuizSeatsContext();
    if (res.success) {
      setQuizCtx({
        quizSeats: res.data.quizSeats,
        used: res.data.used,
        available: res.data.available,
        phasesEnabled: res.data.phasesEnabled,
        signupStartPhase: res.data.signupStartPhase,
      });
    }
  }, []);

  React.useEffect(() => {
    void refreshQuizCtx();
  }, [refreshQuizCtx]);

  const handleGrantSeat = async (studentId: string) => {
    setGrantSavingId(studentId);
    try {
      const res = await grantQuizSeat({ studentId });
      if (!res.success) {
        toast.error({ description: res.message ?? "Impossibile assegnare la licenza." });
        return;
      }
      toast.success({ description: res.message ?? "Licenza assegnata." });
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId ? { ...s, studentPhase: "TEORIA" } : s,
        ),
      );
      if (register && register.student.id === studentId) {
        setRegister((prev) => (prev ? { ...prev, studentPhase: "TEORIA" } : prev));
      }
      await refreshQuizCtx();
    } finally {
      setGrantSavingId(null);
    }
  };

  /**
   * Opzioni dei filtri (REG-469).
   *
   * Patente e cambio si ricavano dagli allievi **non filtrati**: mostrano solo
   * quello che l'autoscuola ha davvero, e non si svuotano man mano che si
   * filtra. Luogo e istruttore vengono dalle rispettive anagrafiche, più la
   * voce "senza", che è una domanda che il titolare fa spesso ("chi non ha
   * ancora un istruttore?").
   */
  const filterGroups = React.useMemo(() => {
    const licenses = Array.from(
      new Set(students.map((s) => s.licenseCategory).filter(Boolean) as string[]),
    ).sort((a, b) => a.localeCompare(b, "it"));

    const transmissions = TRANSMISSIONS.filter((t) =>
      students.some((s) => s.transmission === t),
    );

    const instructorEntries = Array.from(instructorMap.entries()).sort((a, b) =>
      a[1].localeCompare(b[1], "it", { sensitivity: "base" }),
    );

    return [
      {
        kind: "license",
        label: "Patente",
        title: "Filtra per patente",
        options: licenses.map((value) => ({
          value,
          label: LICENSE_CATEGORY_LABELS[value as (typeof LICENSE_CATEGORIES)[number]] ?? value,
        })),
        value: licenseFilter,
      },
      {
        kind: "transmission",
        label: "Cambio",
        title: "Filtra per tipo di cambio",
        options: transmissions.map((value) => ({
          value,
          label: TRANSMISSION_LABELS[value],
        })),
        value: transmissionFilter,
      },
      ...(locations.length > 0
        ? [
            {
              kind: "location",
              label: "Luogo",
              title: "Filtra per luogo",
              options: [
                ...locations.map((l) => ({ value: l.id, label: l.name })),
                { value: NO_VALUE, label: "Senza luogo" },
              ],
              value: locationFilter,
            },
          ]
        : []),
      ...(instructorEntries.length > 0
        ? [
            {
              kind: "instructor",
              label: "Istruttore",
              title: "Filtra per istruttore",
              options: [
                ...instructorEntries.map(([id, name]) => ({ value: id, label: name })),
                { value: NO_VALUE, label: "Senza istruttore" },
              ],
              value: studentInstructorFilter,
            },
          ]
        : []),
    ];
  }, [
    students,
    instructorMap,
    locations,
    licenseFilter,
    transmissionFilter,
    locationFilter,
    studentInstructorFilter,
  ]);

  // Toglie dai filtri salvati gli id che non esistono più (luogo archiviato,
  // istruttore rimosso, cambio autoscuola): un filtro fantasma svuoterebbe la
  // lista senza che si capisca perché.
  React.useEffect(() => {
    if (locations.length > 0) {
      setLocationFilter((prev) => {
        const valid = prev.filter(
          (id) => id === NO_VALUE || locations.some((l) => l.id === id),
        );
        return valid.length === prev.length ? prev : valid;
      });
    }
    if (instructorMap.size > 0) {
      setStudentInstructorFilter((prev) => {
        const valid = prev.filter((id) => id === NO_VALUE || instructorMap.has(id));
        return valid.length === prev.length ? prev : valid;
      });
    }
  }, [locations, instructorMap]);

  // REG-841 — all'apertura toglie anche patente e cambio che nessun allievo
  // dell'autoscuola ha (es. «0 di 27 allievi» per un filtro rimasto salvato).
  // Una volta per autoscuola, sulla prima lista intera: dopo, le opzioni del
  // dialog vengono già dagli allievi e un valore fantasma non si può scegliere.
  const prunedFiltersCompanyRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!filtersCompanyId || !studentsScope?.complete) return;
    if (studentsScope.companyId !== filtersCompanyId) return;
    if (prunedFiltersCompanyRef.current === filtersCompanyId) return;
    prunedFiltersCompanyRef.current = filtersCompanyId;
    const current = {
      license: licenseFilter,
      transmission: transmissionFilter,
      location: locationFilter,
      instructor: studentInstructorFilter,
    };
    const pruned = pruneStudentAttributeFilters(current, students);
    if (pruned === current) return;
    setLicenseFilter(pruned.license);
    setTransmissionFilter(pruned.transmission);
  }, [
    filtersCompanyId,
    studentsScope,
    students,
    licenseFilter,
    transmissionFilter,
    locationFilter,
    studentInstructorFilter,
  ]);

  const applyStudentFilter = React.useCallback((kind: string, value: string[]) => {
    if (kind === "license") setLicenseFilter(value);
    else if (kind === "transmission") setTransmissionFilter(value);
    else if (kind === "location") setLocationFilter(value);
    else if (kind === "instructor") setStudentInstructorFilter(value);
  }, []);

  const filtersActive =
    licenseFilter.length > 0 ||
    transmissionFilter.length > 0 ||
    locationFilter.length > 0 ||
    studentInstructorFilter.length > 0;

  /** "Non c'è nessuno" vs "l'hai nascosto tu": sono due cose diverse. */
  const emptyListSubtitle = React.useCallback(
    (whenEmpty: string) => {
      if (debouncedSearch) return "Nessun allievo trovato";
      if (filtersActive) return "Nessun allievo con questi filtri";
      return whenEmpty;
    },
    [debouncedSearch, filtersActive],
  );

  const clearStudentFilters = React.useCallback(() => {
    setLicenseFilter([]);
    setTransmissionFilter([]);
    setLocationFilter([]);
    setStudentInstructorFilter([]);
  }, []);

  /** Lista vuota: il testo giusto e, se sono i filtri a svuotarla (non la
   *  ricerca), il pulsante per toglierli (REG-841). */
  const emptyListProps = (whenEmpty: string) => ({
    subtitle: emptyListSubtitle(whenEmpty),
    onClearFilters: !debouncedSearch && filtersActive ? clearStudentFilters : undefined,
  });

  /**
   * Allievi che passano i filtri. Sta **prima** del raggruppamento per fase,
   * così contatori dei tab, paginazione e selezione multipla vedono tutti la
   * stessa lista senza doverlo sapere.
   */
  const filteredStudents = React.useMemo(() => {
    const hasFilters =
      licenseFilter.length > 0 ||
      transmissionFilter.length > 0 ||
      locationFilter.length > 0 ||
      studentInstructorFilter.length > 0;
    if (!hasFilters) return students;

    return students.filter((student) => {
      if (licenseFilter.length > 0 && !licenseFilter.includes(student.licenseCategory ?? "")) {
        return false;
      }
      if (
        transmissionFilter.length > 0 &&
        !transmissionFilter.includes(student.transmission ?? "")
      ) {
        return false;
      }
      if (
        locationFilter.length > 0 &&
        !locationFilter.includes(student.defaultLocationId ?? NO_VALUE)
      ) {
        return false;
      }
      if (
        studentInstructorFilter.length > 0 &&
        !studentInstructorFilter.includes(student.assignedInstructorId ?? NO_VALUE)
      ) {
        return false;
      }
      return true;
    });
  }, [students, licenseFilter, transmissionFilter, locationFilter, studentInstructorFilter]);

  // Group students by phase
  const studentsByPhase = React.useMemo(() => {
    const groups = {
      awaiting: [] as Student[],
      teoria: [] as Student[],
      pratica: [] as Student[],
      patentato: [] as Student[],
    };
    for (const s of filteredStudents) {
      const phase = s.studentPhase ?? "PRATICA";
      if (phase === "AWAITING") groups.awaiting.push(s);
      else if (phase === "TEORIA") groups.teoria.push(s);
      else if (phase === "PATENTATO") groups.patentato.push(s);
      else groups.pratica.push(s);
    }
    if (sortMode === "name") {
      const byName = studentNameComparator<Student>(studentNameOrder);
      groups.awaiting.sort(byName);
      groups.teoria.sort(byName);
      groups.pratica.sort(byName);
      groups.patentato.sort(byName);
    }
    return groups;
  }, [filteredStudents, sortMode, studentNameOrder]);

  /**
   * Lista su cui agisce la selezione multipla: quella effettivamente a schermo,
   * filtri inclusi. Il tab "In attesa" resta fuori — un allievo non ancora
   * attivato non può prenotare, bloccarlo non vuol dire niente.
   */
  const selectableList = React.useMemo<Student[]>(() => {
    if (phaseTab === "teoria") return studentsByPhase.teoria;
    if (phaseTab === "patentati") return studentsByPhase.patentato;
    if (phaseTab === "pratica" && praticaSubTab === "lista") {
      return praticaOnlyReady
        ? studentsByPhase.pratica.filter((student) => student.examReady)
        : studentsByPhase.pratica;
    }
    return [];
  }, [phaseTab, praticaSubTab, praticaOnlyReady, studentsByPhase]);

  const selectionEnabled = !affiliate && selectableList.length > 0;
  const selectedStudents = React.useMemo(
    () => selectableList.filter((student) => selectedIds.has(student.id)),
    [selectableList, selectedIds],
  );
  const selectedBlockedCount = selectedStudents.filter((s) => s.bookingBlocked).length;

  const toggleRowSelection = React.useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = React.useCallback(() => {
    setSelectedIds((prev) =>
      prev.size === selectableList.length
        ? new Set()
        : new Set(selectableList.map((student) => student.id)),
    );
  }, [selectableList]);

  const openBulkDialog = React.useCallback((action: "block" | "unblock") => {
    setBulkAction(action);
    setBulkUntilMode("indefinite");
    setBulkUntil("");
    setBulkDialogOpen(true);
  }, []);

  /** Applica blocco/sblocco a tutti i selezionati in una sola chiamata. */
  const submitBulkBlock = React.useCallback(async () => {
    const ids = selectedStudents.map((student) => student.id);
    if (!ids.length || bulkSaving) return;
    const blocked = bulkAction === "block";
    const useDate = blocked && bulkUntilMode === "date";
    if (useDate && !bulkUntil) {
      toast.error({ description: "Scegli la data di fine blocco." });
      return;
    }
    setBulkSaving(true);
    const res = await setStudentsBookingBlock({
      studentIds: ids,
      blocked,
      until: useDate ? bulkUntil : null,
    });
    setBulkSaving(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Errore aggiornamento blocco." });
      return;
    }
    toast.success({ description: res.message ?? "Stato aggiornato." });
    // Stessa conversione del server (helper puro condiviso): la lista mostra
    // subito "fino al …" senza aspettare un refetch.
    const untilIso =
      useDate && bulkUntil ? blockUntilDateToInstant(bulkUntil)?.toISOString() ?? null : null;
    const idSet = new Set(ids);
    const patch = {
      bookingBlocked: blocked,
      bookingBlockReason: blocked ? ("manual" as const) : null,
      bookingBlockUntil: blocked ? untilIso : null,
    };
    setStudents((prev) =>
      prev.map((student) => (idSet.has(student.id) ? { ...student, ...patch } : student)),
    );
    // Se il drawer è aperto su uno dei selezionati, allinea anche quello.
    setRegister((prev) => (prev && idSet.has(prev.student.id) ? { ...prev, ...patch } : prev));
    setSelectedIds(new Set());
    setBulkDialogOpen(false);
  }, [bulkAction, bulkSaving, bulkUntil, bulkUntilMode, selectedStudents, toast]);

  // Manual payment toggle
  const [paymentSaving, setPaymentSaving] = React.useState<string | null>(null);
  // Dialogo annulla (future) / rimuovi (passate) dal dettaglio allievo.
  const [dialogTarget, setDialogTarget] = React.useState<CancelDialogTarget | null>(null);
  const [cancelBusy, setCancelBusy] = React.useState(false);

  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  React.useEffect(() => {
    setPages({ attesa: 1, teoria: 1, pratica: 1, patentati: 1, ex: 1 });
  }, [debouncedSearch]);

  // Cambio tab / ricerca / sotto-tab → via la selezione (vedi sopra).
  React.useEffect(() => {
    setSelectedIds(new Set());
  }, [debouncedSearch, phaseTab, praticaSubTab, praticaOnlyReady]);

  const load = React.useCallback(async (isSearch = false, silent = false) => {
    // Finché non sappiamo di che company si tratta non si chiama niente: il
    // fallback "servizio attivo" di `isServiceActive` farebbe partire la lista
    // normale anche a una consorziata senza Reglo, che si prenderebbe un
    // SERVICE_NOT_ACTIVE (REG-429).
    if (!company) return;
    if (silent) {
      /* lista dalla cache già a schermo: si aggiorna sotto, senza skeleton */
    } else if (isSearch) setSearching(true);
    else setLoading(true);
    const res = affiliate
      ? await listAffiliateStudents()
      : await getAutoscuolaStudentsWithProgress(debouncedSearch);
    if (!res.success || !res.data) {
      toast.error({
        description: res.message ?? "Impossibile caricare gli allievi.",
      });
      setLoading(false);
      setSearching(false);
      return;
    }
    let rows = (
      affiliate
        ? (res.data as { students: unknown[] }).students
        : res.data
    ) as Student[];
    if (affiliate && debouncedSearch.trim()) {
      // La lista della vista ridotta arriva intera (sono poche anagrafiche):
      // la ricerca si fa qui invece di aggiungere un giro al server.
      const term = debouncedSearch.trim().toLowerCase();
      rows = rows.filter((student) =>
        [student.firstName, student.lastName, student.email, student.phone]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term)),
      );
    }
    setStudents(rows);
    setStudentsScope({ companyId: company.id, complete: !debouncedSearch.trim() });
    if (!affiliate && !debouncedSearch.trim()) studentListCache = { companyId: company.id, rows };
    setLoading(false);
    setSearching(false);
  }, [affiliate, company, debouncedSearch, toast]);

  // REG-629 — ex allievi: li restituisce solo all'ufficio (per gli altri la
  // lista è vuota e il tab non compare). La vista ridotta non li ha.
  const [formerStudents, setFormerStudents] = React.useState<FormerStudentRow[]>([]);
  const [formerPanel, setFormerPanel] = React.useState<{ userId: string; assignName: boolean } | null>(null);
  const loadFormerStudents = React.useCallback(async () => {
    if (!company || affiliate) return;
    const res = await getAutoscuolaFormerStudents();
    if (res.success) setFormerStudents(res.data);
  }, [affiliate, company]);
  React.useEffect(() => {
    void loadFormerStudents();
  }, [loadFormerStudents]);
  const visibleFormerStudents = React.useMemo(() => {
    const term = debouncedSearch.trim().toLowerCase();
    const list = term
      ? formerStudents.filter((row) => (row.name ?? "").toLowerCase().includes(term))
      : formerStudents;
    return sortMode === "name"
      ? [...list].sort((a, b) => (a.name ?? "~").localeCompare(b.name ?? "~", "it"))
      : list;
  }, [debouncedSearch, formerStudents, sortMode]);

  const selectedStudent = React.useMemo(
    () => students.find((student) => student.id === selectedStudentId) ?? null,
    [selectedStudentId, students],
  );
  // REG-802: disponibilità dell'allievo aperto (sezione in sola lettura).
  const staffAvailability = useStudentAvailabilityForStaff(selectedStudentId);

  const loadRegister = React.useCallback(
    async (studentId: string) => {
      const requestId = registerRequestRef.current + 1;
      registerRequestRef.current = requestId;
      setRegisterLoading(true);
      setRegister(null);
      // Vista ridotta: il registro guide è del consorzio, non suo. La scheda si
      // compone dalla riga già in elenco — nessuna action, nessuna attesa.
      if (affiliate) {
        const row = studentsRef.current.find((student) => student.id === studentId);
        if (row) {
          setRegister({
            student: row,
            studentPhase: row.studentPhase,
            licenseCategory: row.licenseCategory,
            transmission: row.transmission,
            activeCase: null,
            summary: row.summary,
            byLessonType: [],
            lessons: [],
          });
        }
        setRegisterLoading(false);
        return;
      }
      const res = await getAutoscuolaStudentDrivingRegister(studentId);
      if (requestId !== registerRequestRef.current) return;
      if (!res.success || !res.data) {
        toast.error({
          description: res.message ?? "Impossibile caricare il registro guide.",
        });
        setRegisterLoading(false);
        return;
      }
      setRegister(res.data as StudentRegister);
      setRegisterLoading(false);
    },
    [affiliate, toast],
  );

  // REG-833 — i veicoli servono solo alla finestra «Gestisci il gruppo»: si leggono alla prima apertura.
  const groupVehiclesLoadedRef = React.useRef(false);
  React.useEffect(() => {
    if (!manageGroupLessonId || !vehiclesEnabledGlobal || groupVehiclesLoadedRef.current) return;
    groupVehiclesLoadedRef.current = true;
    getAutoscuolaVehicles().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        setGroupVehicleOptions(
          (res.data as Array<{ id: string; name?: string | null; status?: string }>)
            .filter((v) => v.status === "active")
            .map((v) => ({ id: v.id, name: v.name ?? "Veicolo" })),
        );
      }
    });
  }, [manageGroupLessonId, vehiclesEnabledGlobal]);

  /** REG-833 — rilegge il registro senza svuotare la scheda (dopo «Gestisci il gruppo»). */
  const refreshRegisterQuietly = React.useCallback(async (studentId: string) => {
    const requestId = registerRequestRef.current + 1;
    registerRequestRef.current = requestId;
    const res = await getAutoscuolaStudentDrivingRegister(studentId);
    if (requestId !== registerRequestRef.current) return;
    if (res.success && res.data) setRegister(res.data as StudentRegister);
  }, []);

  const loadCredits = React.useCallback(
    async (studentId: string) => {
      const requestId = creditsRequestRef.current + 1;
      creditsRequestRef.current = requestId;
      setCreditsLoading(true);
      setCredits(null);
      const res = await getAutoscuolaStudentLessonCredits(studentId);
      if (requestId !== creditsRequestRef.current) return;
      if (!res.success || !res.data) {
        toast.error({
          description: res.message ?? "Impossibile caricare i crediti guida.",
        });
        setCreditsLoading(false);
        return;
      }
      setCredits(res.data as StudentCredits);
      setCreditsLoading(false);
    },
    [toast],
  );

  React.useEffect(() => {
    setEditingPhone(false);
  }, [selectedStudentId]);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      const res = await getEvaluationSheet();
      // Le voci servono a ORDINARE la media e a distinguere quelle davvero
      // archiviate: si leggono anche a pagellino spento. Filtrandole su
      // `enabled` ogni voce risultava sconosciuta e la card le marcava tutte
      // "(non più in uso)" pur essendo vive. Senza voci configurate la card
      // non compare comunque, perché la media nasce dai voti delle guide.
      if (alive && res.success) setEvalSheetItems(res.data.items);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const startEditPhone = () => {
    setPhoneDraft(register?.student.phone ?? "");
    setEditingPhone(true);
  };
  const saveStudentPhone = async () => {
    if (!register || phoneSaving) return;
    setPhoneSaving(true);
    const res = affiliate
      ? await updateAffiliateStudentPhone({ userId: register.student.id, phone: phoneDraft })
      : await updateStudentPhone({ studentId: register.student.id, phone: phoneDraft });
    setPhoneSaving(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile aggiornare il numero." });
      return;
    }
    const newPhone = affiliate
      ? phoneDraft.trim()
      : (("data" in res ? res.data?.phone : null) ?? null);
    setRegister((prev) => (prev ? { ...prev, student: { ...prev.student, phone: newPhone } } : prev));
    setEditingPhone(false);
    toast.success({ description: res.message ?? "Numero aggiornato." });
    // Aggiorna la lista (indicatore "mai in app" / telefono) senza flicker.
    void load();
  };

  // Dettagli di una guida (tipo/valutazione/note) modificabili dallo storico.
  const lessonInitialTypes = (lesson: { types?: string[] | null; type?: string | null }) =>
    (lesson.types?.length ? lesson.types : lesson.type ? [lesson.type] : []).filter((t) =>
      EDITABLE_LESSON_TYPES.includes(t),
    );
  type EditableLesson = {
    id: string;
    notes?: string | null;
    types?: string[] | null;
    type?: string | null;
    rating?: number | null;
    status?: string | null;
  };
  const patchLesson = (lessonId: string, patch: Partial<LessonEntry>) =>
    setRegister((prev) =>
      prev
        ? { ...prev, lessons: prev.lessons.map((l) => (l.id === lessonId ? { ...l, ...patch } : l)) }
        : prev,
    );
  /** La nota della guida: il campo si salva da sé quando si esce (REG-824). */
  const saveNote = async (lesson: EditableLesson, text: string) => {
    if (noteSaving) return;
    const trimmed = text.trim();
    if (trimmed === (lesson.notes ?? "").trim()) return; // niente da salvare
    setNoteSaving(lesson.id);
    const res = await updateAutoscuolaAppointmentDetails({ appointmentId: lesson.id, notes: trimmed });
    setNoteSaving(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare i dettagli." });
      return;
    }
    patchLesson(lesson.id, { notes: trimmed || null });
    toast.success({ description: "Dettagli salvati." });
  };
  /** Presente / Assente: il BE fa past→completed e il riaccredito su no_show. */
  const saveLessonOutcome = async (lesson: EditableLesson, outcome: "checked_in" | "no_show") => {
    if (noteSaving) return;
    if (outcomeFromStatus(lesson.status) === outcome) return;
    setNoteSaving(lesson.id);
    const res = await updateAutoscuolaAppointmentStatus({ appointmentId: lesson.id, status: outcome });
    setNoteSaving(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile aggiornare l'esito." });
      return;
    }
    patchLesson(lesson.id, { status: outcome });
    toast.success({ description: "Dettagli salvati." });
  };
  /** Tipo di guida effettuata: più voci; l'ultima rimasta non si toglie (il BE vuole almeno un tipo). */
  const toggleLessonType = async (lesson: EditableLesson, type: string) => {
    if (noteSaving) return;
    const current = lessonInitialTypes(lesson);
    const next = current.includes(type) ? current.filter((t) => t !== type) : [...current, type];
    if (!next.length) return;
    setNoteSaving(lesson.id);
    const res = await updateAutoscuolaAppointmentDetails({
      appointmentId: lesson.id,
      lessonTypes: next,
      lessonType: next[0],
    });
    setNoteSaving(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare i dettagli." });
      return;
    }
    patchLesson(lesson.id, { types: next, type: next[0] });
  };

  /**
   * Situazione quiz dell'allievo (REG-445). Chiamata solo quando il tab "Quiz"
   * è davvero aperto: gli altri tab non devono pagarne il costo.
   */
  const loadQuizDetail = React.useCallback(
    async (studentId: string) => {
      const requestId = quizDetailRequestRef.current + 1;
      quizDetailRequestRef.current = requestId;
      quizRequestedForRef.current = studentId;
      setQuizDetailLoading(true);
      setQuizDetail(null);
      const res = await getQuizStudentDetailForStaff(studentId);
      if (requestId !== quizDetailRequestRef.current) return;
      if (!res.success || !res.data) {
        toast.error({
          description: res.message ?? "Impossibile caricare la situazione quiz.",
        });
        setQuizDetailLoading(false);
        return;
      }
      setQuizDetail(res.data as StudentQuizDetail);
      setQuizDetailLoading(false);
    },
    [toast],
  );

  const openStudentDetail = React.useCallback(
    (studentId: string) => {
      setSelectedStudentId(studentId);
      setDrawerTab("summary");
      setDrawerPhotoUrl(null);
      setLessonFilter("all");
      setQuizDetail(null);
      quizDetailRequestRef.current += 1;
      quizRequestedForRef.current = null;
      setQuizDetailLoading(false);
      setPanelOpen(true);
      void loadRegister(studentId);
      void loadCredits(studentId);
    },
    [loadCredits, loadRegister],
  );

  const closeStudentDetail = React.useCallback(() => {
    setPanelOpen(false);
    registerRequestRef.current += 1;
    setSelectedStudentId(null);
    setRegister(null);
    setRegisterLoading(false);
    creditsRequestRef.current += 1;
    setCredits(null);
    setCreditsLoading(false);
    setCreditsSaving(null);
    setCreditsInput("1");
    setDrawerTab("summary");
    setDrawerPhotoUrl(null);
    quizDetailRequestRef.current += 1;
    quizRequestedForRef.current = null;
    setQuizDetail(null);
    setQuizDetailLoading(false);
  }, []);

  // REG-720: la scheda aperta sta nell'URL (`?student=<id>&pane=road`), così
  // Road (dettaglio guida, punti critici) può portare dritto qui e il ritorno
  // del dettaglio riapre la stessa scheda sulla stessa tab.
  const roadSearchParams = useRoadSearchParams();
  const roadRouter = useRoadRouter();
  const roadPathname = useRoadPathname();
  const urlStudent = roadSearchParams.get("student");
  const urlPane = roadSearchParams.get("pane");
  React.useEffect(() => {
    if (urlStudent && urlStudent !== selectedStudentId) {
      openStudentDetail(urlStudent);
      const pane = drawerTabFromUrl(urlPane);
      if (pane) setDrawerTab(pane);
    } else if (!urlStudent && selectedStudentId) {
      closeStudentDetail();
    }
    // Solo quando cambia l'URL: i click aggiornano l'URL dall'effetto qui sotto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlStudent]);
  const lastSyncRef = React.useRef<{ sel: string | null; tab: DrawerTab } | null>(null);
  React.useEffect(() => {
    // Scrive l'URL solo quando scheda o tab cambiano davvero: al montaggio (e al
    // doppio giro degli effetti in dev) comanda l'URL, non lo stato vuoto.
    const prev = lastSyncRef.current;
    lastSyncRef.current = { sel: selectedStudentId, tab: drawerTab };
    if (!prev || (prev.sel === selectedStudentId && prev.tab === drawerTab)) return;
    const q = new URLSearchParams(window.location.search);
    if (selectedStudentId) {
      q.set("student", selectedStudentId);
      q.set("pane", drawerTab);
    } else {
      q.delete("student");
      q.delete("pane");
    }
    const next = q.toString();
    if (next !== window.location.search.replace(/^\?/, "")) {
      roadRouter.replace(next ? `${roadPathname}?${next}` : roadPathname, { scroll: false });
    }
  }, [selectedStudentId, drawerTab, roadRouter, roadPathname]);

  // Fetch pigra della situazione quiz: solo all'apertura del tab, una volta per
  // allievo. Senza fase teoria attiva il pannello è un placeholder puro e non
  // serve interrogare il backend.
  React.useEffect(() => {
    if (drawerTab !== "quiz" || !selectedStudentId || !theoryPhaseEnabled) return;
    if (quizRequestedForRef.current === selectedStudentId) return;
    void loadQuizDetail(selectedStudentId);
  }, [drawerTab, selectedStudentId, theoryPhaseEnabled, loadQuizDetail]);

  /**
   * Tab del drawer allievo per fase (REG-445).
   * - AWAITING/TEORIA: l'allievo non guida ancora → Riepilogo + Quiz, senza la
   *   reportistica guide/note che a quel punto sarebbe vuota.
   * - PRATICA/PATENTATO (dal foglio rosa in poi): Quiz resta e si AGGIUNGONO
   *   guide e note, quindi convivono.
   */
  // REG-458 — i percorsi patente dell'allievo aperto nel drawer.
  const licensePaths = React.useMemo<StudentLicensePathDto[]>(
    () => register?.licensePaths ?? [],
    [register],
  );
  const activeLicensePath = React.useMemo(
    () => openPath(licensePaths),
    [licensePaths],
  );
  const closedLicensePaths = React.useMemo(
    () => closedPathsNewestFirst(licensePaths),
    [licensePaths],
  );
  /**
   * A quale percorso appartiene una guida: dalla sua data, non da una colonna.
   * Con un percorso solo — cioè oggi, per tutti — la risposta è sempre quello.
   */
  const pathIdForLesson = React.useCallback(
    (startsAt: string | Date): string | null =>
      licensePaths.length ? pathForDate(licensePaths, startsAt)?.id ?? null : null,
    [licensePaths],
  );
  const lessonsCountForPath = React.useCallback(
    (pathId: string): number =>
      (register?.lessons ?? []).filter(
        (lesson) => pathIdForLesson(lesson.startsAt) === pathId,
      ).length,
    [register, pathIdForLesson],
  );
  /**
   * Il percorso «corrente»: quello in corso, oppure — se l'allievo e'
   * patentato e non ha ancora ripreso — l'ultimo chiuso. E' il default del
   * tab Guide: chi apre un allievo vuole vedere dove sta adesso, non dove
   * stava due patenti fa.
   */
  const currentLicensePath = React.useMemo(
    () => currentPath(licensePaths),
    [licensePaths],
  );
  /**
   * Il filtro vero del tab Guide, derivato dalla scelta.
   *
   * Con **un solo percorso non filtra e non si vede**: «solo le guide del
   * percorso B» e' una precisazione inutile quando B e' l'unico percorso che
   * esiste, ed e' il caso di quasi tutti gli allievi.
   */
  const lessonsPathFilter = React.useMemo(
    () => lessonsPathFilterId(licensePaths, lessonsPathChoice),
    [licensePaths, lessonsPathChoice],
  );
  /** La scelta decade quando si cambia allievo: torna a valere il default. */
  React.useEffect(() => {
    setLessonsPathChoice(null);
  }, [selectedStudentId]);

  const drawerTabs = React.useMemo(() => {
    // Vista ridotta: Quiz, Guide e Note sono del servizio attivo. Resta il
    // riepilogo, cioè l'anagrafica — l'unica cosa che questa scuola possiede.
    if (affiliate) return [{ key: "summary" as DrawerTab, label: "Riepilogo" }];
    const phase = register?.studentPhase ?? "PRATICA";
    const beforeDriving = phase === "AWAITING" || phase === "TEORIA";
    const tabs: Array<{ key: DrawerTab; label: string }> = [{ key: "summary", label: "Riepilogo" }];
    if (gestionaleEnabled) tabs.push({ key: "fascicolo", label: "Fascicolo" });
    tabs.push({ key: "quiz", label: "Quiz" });
    if (!beforeDriving) tabs.push({ key: "lessons", label: "Guide" });
    return tabs;
  }, [affiliate, gestionaleEnabled, register]);

  // La fase può cambiare col drawer aperto: se il tab attivo sparisce, torna al
  // riepilogo invece di mostrare un pannello vuoto.
  React.useEffect(() => {
    if (!drawerTabs.some((tab) => tab.key === drawerTab)) setDrawerTab("summary");
  }, [drawerTabs, drawerTab]);

  /** Upload foto profilo dal drawer (staff, al posto dell'allievo). */
  const handleDrawerPhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const studentId = selectedStudentId ?? register?.student.id;
    if (!file || !studentId || drawerPhotoUploading) return;
    setDrawerPhotoUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/students/${studentId}/media/photo`, {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: { url: string };
        message?: string;
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error({ description: json.message ?? "Caricamento non riuscito." });
        return;
      }
      setDrawerPhotoUrl(json.data.url);
      setMediaRefreshKey((k) => k + 1);
      invalidateUserPhoto(studentId);
      toast.success({ description: "Foto profilo aggiornata." });
    } catch {
      toast.error({ description: "Caricamento non riuscito." });
    } finally {
      setDrawerPhotoUploading(false);
    }
  };

  const handleAdjustCredits = React.useCallback(
    async (direction: "grant" | "revoke") => {
      if (!selectedStudentId || creditsSaving) return;
      // REG-783: a tempo si scrive in ore e minuti («2:30», «1,5») e si salva in minuti.
      const unit = credits?.unit ?? "lessons";
      let delta: number;
      if (unit === "minutes") {
        const minutes = parseHoursInput(creditsInput);
        if (!minutes) {
          toast.error({ description: "Scrivi le ore, per esempio 2 oppure 2:30." });
          return;
        }
        delta = minutes;
      } else {
        const parsedValue = Number(creditsInput);
        if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
          toast.error({ description: "Inserisci un numero crediti valido." });
          return;
        }
        delta = Math.max(1, Math.trunc(parsedValue));
      }
      setCreditsSaving(direction);
      const res = await adjustAutoscuolaStudentLessonCredits({
        studentId: selectedStudentId,
        delta,
        reason: direction === "grant" ? "manual_grant" : "manual_revoke",
        unit,
      });
      if (!res.success || !res.data) {
        toast.error({
          description: res.message ?? "Impossibile aggiornare i crediti.",
        });
        setCreditsSaving(null);
        return;
      }
      toast.success({
        description:
          res.message ??
          (direction === "grant" ? "Crediti assegnati." : "Crediti stornati."),
      });
      await loadCredits(selectedStudentId);
      setCreditsSaving(null);
    },
    [credits?.unit, creditsInput, creditsSaving, loadCredits, selectedStudentId, toast],
  );

  const handleToggleBlock = React.useCallback(
    async (blocked: boolean) => {
      if (!selectedStudentId || blockSaving) return;
      setBlockSaving(true);
      const res = await toggleStudentBookingBlock({
        studentId: selectedStudentId,
        blocked,
      });
      setBlockSaving(false);
      if (!res.success) {
        toast.error({ description: res.message ?? "Errore aggiornamento blocco." });
        return;
      }
      toast.success({ description: res.message ?? "Stato aggiornato." });
      // Update local register — un blocco manuale ha reason "manual", uno sblocco
      // manuale azzera la reason (torna gestibile dall'automatismo).
      // Il toggle singolo non chiede una data → blocco indefinito (la scadenza
      // eventualmente impostata in bulk va via).
      const nextReason = blocked ? "manual" : null;
      setRegister((prev) =>
        prev
          ? {
              ...prev,
              bookingBlocked: blocked,
              bookingBlockReason: nextReason,
              bookingBlockUntil: null,
            }
          : prev,
      );
      // Update student in table list
      setStudents((prev) =>
        prev.map((s) =>
          s.id === selectedStudentId
            ? {
                ...s,
                bookingBlocked: blocked,
                bookingBlockReason: nextReason,
                bookingBlockUntil: null,
              }
            : s,
        ),
      );
    },
    [selectedStudentId, blockSaving, toast],
  );

  // Luogo di default allievo (REG-392): imposta/azzera dalla scheda; aggiorna
  // sia il register aperto sia la riga nella lista.
  const handleSetDefaultLocation = React.useCallback(
    async (locationId: string | null) => {
      if (!selectedStudentId || defaultLocationSaving) return;
      setDefaultLocationSaving(true);
      const res = await setStudentDefaultLocation({
        studentId: selectedStudentId,
        locationId,
      });
      setDefaultLocationSaving(false);
      if (!res.success) {
        toast.error({ description: res.message ?? "Errore aggiornamento luogo." });
        return;
      }
      const nextDefaultId = res.data?.defaultLocation?.id ?? null;
      const name = nextDefaultId
        ? locations.find((l) => l.id === nextDefaultId)?.name ?? null
        : null;
      setStudents((prev) =>
        prev.map((s) =>
          s.id === selectedStudentId
            ? {
                ...s,
                defaultLocationId: nextDefaultId,
                defaultLocationName: name,
                ...(res.data?.locationIds ? { locationIds: res.data.locationIds } : {}),
              }
            : s,
        ),
      );
    },
    [selectedStudentId, defaultLocationSaving, locations, toast],
  );

  // Luoghi dell'allievo (REG-705): ogni spunta salva subito, come il resto
  // della scheda. Il principale lo riallinea il server (resta tra i luoghi).
  const handleToggleStudentLocation = React.useCallback(
    async (locationId: string) => {
      if (!selectedStudentId || studentLocationsSaving) return;
      const student = students.find((s) => s.id === selectedStudentId);
      const current = student?.locationIds ?? [];
      const next = current.includes(locationId)
        ? current.filter((id) => id !== locationId)
        : [...current, locationId];
      setStudentLocationsSaving(true);
      const res = await setStudentLocations({ studentId: selectedStudentId, locationIds: next });
      setStudentLocationsSaving(false);
      if (!res.success) {
        toast.error({ description: res.message ?? "Errore aggiornamento luoghi." });
        return;
      }
      const { locationIds, defaultLocationId } = res.data;
      const name = defaultLocationId
        ? locations.find((l) => l.id === defaultLocationId)?.name ?? null
        : null;
      setStudents((prev) =>
        prev.map((s) =>
          s.id === selectedStudentId
            ? { ...s, locationIds, defaultLocationId, defaultLocationName: name }
            : s,
        ),
      );
    },
    [selectedStudentId, studentLocationsSaving, students, locations, toast],
  );

  const handleSetManualPayment = React.useCallback(
    async (appointmentId: string, status: "paid" | "unpaid") => {
      if (paymentSaving) return;
      setPaymentSaving(appointmentId);
      const res = await setManualPaymentStatus({ appointmentId, status });
      setPaymentSaving(null);
      if (!res.success) {
        toast.error({ description: res.message ?? "Errore aggiornamento." });
        return;
      }
      toast.success({ description: res.message ?? "Stato aggiornato." });
      // Update register locally
      setRegister((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          extendedSummary: prev.extendedSummary
            ? {
                ...prev.extendedSummary,
                manualUnpaid:
                  status === "paid"
                    ? Math.max(0, prev.extendedSummary.manualUnpaid - 1)
                    : prev.extendedSummary.manualUnpaid + 1,
              }
            : prev.extendedSummary,
          lessons: prev.lessons.map((l) =>
            l.id === appointmentId
              ? {
                  ...l,
                  manualPaymentStatus: status,
                  // REG-637: l'evento scritto dal server, in testa allo storico.
                  paymentHistory: res.data?.paymentEvent
                    ? [res.data.paymentEvent, ...(l.paymentHistory ?? [])]
                    : l.paymentHistory,
                }
              : l,
          ),
        };
      });
    },
    [paymentSaving, toast],
  );

  // "Copri con credito": consuma 1 credito dell'allievo per coprire una guida
  // da pagare (tipicamente una guida di gruppo). Refetch registro + saldo crediti.
  const handleCoverWithCredit = React.useCallback(
    async (appointmentId: string) => {
      if (paymentSaving) return;
      setPaymentSaving(appointmentId);
      const res = await coverAppointmentWithLessonCredit({ appointmentId });
      setPaymentSaving(null);
      if (!res.success) {
        toast.error({ description: res.message ?? "Operazione non riuscita." });
        return;
      }
      toast.success({ description: res.message ?? "Guida coperta da un credito." });
      if (selectedStudentId) {
        await loadRegister(selectedStudentId);
        await loadCredits(selectedStudentId);
      }
    },
    [paymentSaving, toast, selectedStudentId, loadRegister, loadCredits],
  );

  // Annulla una guida futura (esito credito/penale gestito nel dialogo). No optimistic.
  const handleAnnul = React.useCallback(
    async (opts?: { lateOutcome?: LateOutcome; fault?: CancelFault }) => {
      if (!dialogTarget || cancelBusy) return;
      const studentId = register?.student.id;
      setCancelBusy(true);
      const res = await annulAutoscuolaAppointment({
        appointmentId: dialogTarget.appointmentId,
        lateOutcome: opts?.lateOutcome,
        fault: opts?.fault,
      });
      setCancelBusy(false);
      if (!res.success) {
        toast.error({ description: res.message ?? "Impossibile annullare la guida." });
        return;
      }
      setDialogTarget(null);
      toast.success({ description: res.message ?? "Guida annullata." });
      if (studentId) {
        await loadRegister(studentId);
        await loadCredits(studentId);
      }
    },
    [dialogTarget, register, cancelBusy, toast, loadRegister, loadCredits],
  );

  // Rimuove una guida passata dallo storico (opzioni ore/credito nel dialogo).
  const handleRemove = React.useCallback(
    async (opts: { keepInHours: boolean; refundCredit: boolean }) => {
      if (!dialogTarget || cancelBusy) return;
      const studentId = register?.student.id;
      setCancelBusy(true);
      const res = await hardCleanupAutoscuolaAppointment({
        appointmentId: dialogTarget.appointmentId,
        keepInHours: opts.keepInHours,
        refundCredit: opts.refundCredit,
      });
      setCancelBusy(false);
      if (!res.success) {
        toast.error({ description: res.message ?? "Impossibile rimuovere la guida." });
        return;
      }
      setDialogTarget(null);
      toast.success({ description: res.message ?? "Guida rimossa dallo storico." });
      if (studentId) {
        await loadRegister(studentId);
        await loadCredits(studentId);
      }
    },
    [dialogTarget, register, cancelBusy, toast, loadRegister, loadCredits],
  );

  const openCreateDialog = React.useCallback(() => {
    setCreateForm({
      ...emptyCreateForm,
      licenseCategory: licenseDefaults.licenseCategory,
      transmission: licenseDefaults.transmission,
      // Fase di partenza: la stessa di chi si registra dall'app (REG-815,
      // Impostazioni › App allievi). Teoria senza posti quiz → In attesa.
      studentPhase: !theoryPhaseEnabled
        ? "PRATICA"
        : !quizCtx
          ? "AWAITING"
          : quizCtx.signupStartPhase === "TEORIA" && quizCtx.available <= 0
            ? "AWAITING"
            : quizCtx.signupStartPhase,
    });
    setCreateOpen(true);
  }, [emptyCreateForm, licenseDefaults, quizCtx, theoryPhaseEnabled]);

  // Allievi v2, fase 3 (piano 003): «Nuovo allievo» della lista nuova apre questo
  // modulo con `?new=1` finché il suo foglio non arriva (fase 6). Si apre quando
  // le licenze quiz sono lette (decidono la fase di partenza); chiudendo si torna
  // alla lista nuova.
  const urlNew = roadSearchParams.get("new") === "1";
  const newOpenedRef = React.useRef(false);
  React.useEffect(() => {
    if (!urlNew || newOpenedRef.current || (theoryPhaseEnabled && !quizCtx)) return;
    newOpenedRef.current = true;
    openCreateDialog();
  }, [urlNew, quizCtx, theoryPhaseEnabled, openCreateDialog]);
  const leaveNewParam = React.useCallback(() => {
    if (!newOpenedRef.current) return;
    newOpenedRef.current = false;
    const q = new URLSearchParams(window.location.search);
    if (!q.has("new")) return;
    q.delete("new");
    roadRouter.replace(`${roadPathname}?${q.toString()}`, { scroll: false });
  }, [roadRouter, roadPathname]);
  const createWasOpen = React.useRef(false);
  React.useEffect(() => {
    if (createOpen) createWasOpen.current = true;
    else if (createWasOpen.current) {
      createWasOpen.current = false;
      leaveNewParam();
    }
  }, [createOpen, leaveNewParam]);

  const handleCreateStudent = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!company?.id || createSaving) return;
      const firstName = createForm.firstName.trim();
      const lastName = createForm.lastName.trim();
      // Vista ridotta: l'anagrafica nasce nel consorzio, senza credenziali —
      // stesso trattamento degli allievi creati dal consorzio (REG-464).
      if (affiliate) {
        if (!firstName || !lastName || createForm.phone.trim().length < 5) {
          toast.error({ description: "Nome, cognome e telefono sono obbligatori." });
          return;
        }
        setCreateSaving(true);
        const created = await createAffiliateStudent({
          firstName,
          lastName,
          phone: createForm.phone.trim(),
          whatsappConsent: createForm.whatsappConsent,
          licenseCategory: createForm.licenseCategory,
          transmission: createForm.transmission,
        });
        setCreateSaving(false);
        if (!created.success) {
          toast.error({ description: created.message ?? "Creazione non riuscita." });
          return;
        }
        toast.success({
          title: "Allievo aggiunto",
          description: `${formatStudentName({ firstName, lastName }, studentNameOrder)} è registrato presso il consorzio con la tua autoscuola.`,
        });
        setCreateOpen(false);
        setCreateForm(emptyCreateForm);
        void load(true);
        return;
      }
      // Con il telefono il titolare scrive solo anagrafica, numero e percorso:
      // email e password le sceglie l'allievo al «Primo accesso» nell'app.
      const withPhone = createForm.loginMethod === "phone";
      const email = createForm.email.trim();
      const loginPhone = withPhone ? normalizeLoginPhone(createForm.phone) : null;
      if (
        !firstName ||
        !lastName ||
        (withPhone ? !createForm.phone.trim() : !email || !createForm.password)
      ) {
        toast.error({ description: "Compila tutti i campi obbligatori." });
        return;
      }
      if (withPhone && !loginPhone) {
        toast.error({ description: "Numero non valido. Scrivi un cellulare, con il prefisso se è estero." });
        return;
      }
      setCreateSaving(true);
      const res = await createCompanyUser({
        companyId: company.id,
        name: `${firstName} ${lastName}`,
        ...(withPhone
          ? {
              phone: createForm.phone.trim(),
              loginWithPhone: true,
              whatsappConsent: createForm.whatsappConsent,
            }
          : { email, password: createForm.password }),
        autoscuolaRole: "STUDENT",
        licenseCategory: createForm.licenseCategory,
        transmission: createForm.transmission,
        assignedInstructorId:
          createForm.assignedInstructorId === "__none__" ? null : createForm.assignedInstructorId,
        studentPhase: createForm.studentPhase,
      });
      setCreateSaving(false);
      if (!res.success) {
        toast.error({ description: res.message ?? "Creazione non riuscita." });
        return;
      }
      if (withPhone && company?.role === "admin") {
        setCreatedWelcome({
          firstName,
          lastName,
          phone: createForm.phone.trim(),
          licenseCategory: createForm.licenseCategory,
        });
        // Come accede all'app resta nel toast: la conferma parla solo del benvenuto.
        toast.success({
          title: "Allievo creato",
          description: `${formatStudentName({ firstName, lastName }, studentNameOrder)} entra nell'app da «Primo accesso» con il numero ${formatLoginPhone(loginPhone ?? createForm.phone.trim())}.`,
        });
        setCreateForm(emptyCreateForm);
        void load(true);
        if (createForm.studentPhase === "TEORIA") void refreshQuizCtx();
        return;
      }
      toast.success({
        title: "Allievo creato",
        description: loginPhone
          ? `${formatStudentName({ firstName, lastName }, studentNameOrder)} entra nell'app da «Primo accesso» con il numero ${formatLoginPhone(loginPhone)}.`
          : `${formatStudentName({ firstName, lastName }, studentNameOrder)} può accedere all'app con la sua email.`,
      });
      setCreateOpen(false);
      setCreateForm(emptyCreateForm);
      void load(true);
      if (createForm.studentPhase === "TEORIA") void refreshQuizCtx();
    },
    [affiliate, company?.id, company?.role, createForm, createSaving, emptyCreateForm, load, refreshQuizCtx, toast, studentNameOrder],
  );

  const initialRef = React.useRef(true);
  React.useEffect(() => {
    if (initialRef.current) {
      initialRef.current = false;
      load(false, startedFromCache.current);
    } else {
      load(true);
    }
  }, [load]);

  React.useEffect(() => {
    // Vista ridotta: chiave d'accesso, luoghi, impostazioni, istruttori e
    // modalità di pagamento sono tutte dietro `requireServiceAccess`. Chiamarle
    // a servizio spento vuol dire cinque SERVICE_NOT_ACTIVE a ogni apertura.
    if (affiliate || !company) return;
    getCompanyInviteCode().then((res) => {
      if (res.success && res.data) setInviteCode(res.data);
    });
    getLocationInviteCodes().then((res) => {
      if (res.success && res.data) setLocationCodes(res.data);
    });
    getAutoscuolaLocations().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        setLocations(
          res.data.map((l: { id: string; name: string; isDefault?: boolean; isPrecise?: boolean; address?: string | null }) => ({
            id: l.id,
            name: l.name,
            isDefault: Boolean(l.isDefault),
            isPrecise: Boolean(l.isPrecise),
            address: l.address ?? null,
          })),
        );
      }
    });
    getAutoscuolaSettings().then((res) => {
      if (res.success && res.data) {
        setWeeklyLimitActive(res.data.weeklyBookingLimitEnabled ?? false);
        setExamPriorityEnabledGlobal(res.data.examPriorityEnabled ?? false);
        setGroupLessonsEnabledGlobal(res.data.groupLessonsEnabled === true);
        setVehiclesEnabledGlobal(res.data.vehiclesEnabled === true);
        setAvailabilityByLocationStored(res.data.availabilityByLocation === true);
        setLicenseDefaults({
          licenseCategory: res.data.defaultLicenseCategory ?? "B",
          transmission: res.data.defaultTransmission ?? "manual",
        });
      }
    });
    getAutoscuolaInstructors().then((res) => {
      if (res.success && res.data) {
        setInstructorMap(new Map(res.data.map((i: { id: string; name: string }) => [i.id, i.name])));
        setAutonomousInstructors(
          res.data
            .filter((i: { autonomousMode?: boolean }) => i.autonomousMode)
            .map((i: { id: string; name: string; inviteCode?: string | null }) => ({
              id: i.id,
              name: i.name,
              inviteCode: i.inviteCode ?? null,
            })),
        );
      }
    });
    getPaymentMode().then((res) => {
      if (res.success && res.data) {
        setPaymentMode({
          auto: res.data.autoPaymentsEnabled,
          credits: res.data.lessonCreditFlowEnabled,
          creditsRequired: res.data.lessonCreditsRequired ?? true,
          countUnit: res.data.lessonCreditUnit ?? "lessons",
        });
      }
    });
  }, [affiliate, company]);

  const phaseTabOptions = React.useMemo(() => {
    const options: Array<{ value: PhaseTab; label: string; count: number }> = [];
    if (theoryPhaseEnabled || studentsByPhase.awaiting.length > 0) {
      options.push({ value: "attesa", label: "In attesa", count: studentsByPhase.awaiting.length });
    }
    if (theoryPhaseEnabled || studentsByPhase.teoria.length > 0) {
      options.push({ value: "teoria", label: "Teoria", count: studentsByPhase.teoria.length });
    }
    options.push({ value: "pratica", label: "Pratica", count: studentsByPhase.pratica.length });
    if (studentsByPhase.patentato.length > 0) {
      options.push({ value: "patentati", label: "Patentati", count: studentsByPhase.patentato.length });
    }
    if (formerStudents.length > 0) {
      options.push({ value: "ex", label: "Ex allievi", count: formerStudents.length });
    }
    return options;
  }, [formerStudents.length, studentsByPhase, theoryPhaseEnabled]);

  // Se il tab attivo sparisce (es. nessun patentato dopo un refetch) torna a Pratica
  React.useEffect(() => {
    if (!phaseTabOptions.some((opt) => opt.value === phaseTab)) {
      setPhaseTab("pratica");
    }
  }, [phaseTab, phaseTabOptions]);

  // I luoghi o l'interruttore possono cambiare in Impostazioni: alla riapertura
  // del modale si ricaricano (intanto resta il dato precedente).
  React.useEffect(() => {
    if (!inviteCodeOpen || affiliate || !company) return;
    getLocationInviteCodes().then((res) => {
      if (res.success && res.data) setLocationCodes(res.data);
    });
  }, [inviteCodeOpen, affiliate, company]);

  const copyCode = React.useCallback((code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  }, []);

  /* ── Rows ────────────────────────────────────────────────────────── */

  /** Checkbox di riga della selezione multipla (REG-442). */
  const renderSelectCell = (student: Student) =>
    // Senza azioni di massa (vista ridotta) la colonna resta, vuota: i grid
    // template delle righe contano le colonne.
    affiliate ? (
      <div />
    ) : (
    <div className="-m-2 flex items-center justify-center p-2" onClick={stop} onKeyDown={stop}>
      <Checkbox
        checked={selectedIds.has(student.id)}
        onCheckedChange={() => toggleRowSelection(student.id)}
        aria-label={`Seleziona ${formatStudentName(student, studentNameOrder)}`}
        className="size-[18px] rounded-[5px] border-[#cfcfcf] data-[state=checked]:border-[#222222] data-[state=checked]:bg-[#222222]"
      />
    </div>
    );

  /**
   * Testata della selezione: "seleziona tutti" sull'intera lista filtrata del
   * tab (anche le pagine non visibili — il contatore nella barra in basso dice
   * sempre su quanti allievi si sta per agire).
   */
  const renderSelectionHeader = () => {
    const total = selectableList.length;
    const selected = selectedStudents.length;
    const allSelected = selected > 0 && selected === total;
    return (
      <div className="flex items-center gap-3 border-t border-[#ebebeb] bg-white px-6 py-3">
        <Checkbox
          checked={allSelected ? true : selected > 0 ? "indeterminate" : false}
          onCheckedChange={toggleSelectAll}
          aria-label="Seleziona tutti gli allievi"
          className="size-[18px] rounded-[5px] border-[#cfcfcf] data-[state=checked]:border-[#222222] data-[state=checked]:bg-[#222222] data-[state=indeterminate]:border-[#222222] data-[state=indeterminate]:bg-[#222222] data-[state=indeterminate]:text-white"
        />
        <button
          type="button"
          onClick={toggleSelectAll}
          className="cursor-pointer text-[13px] text-[#6a6a6a] transition-colors hover:text-[#222222]"
        >
          {selected > 0
            ? `${selected} ${selected === 1 ? "selezionato" : "selezionati"} su ${total}`
            : `Seleziona tutti (${total})`}
        </button>
      </div>
    );
  };

  /**
   * UI v2: la riga intera apre l'allievo (hover Airbnb), niente «Dettaglio»:
   * resta solo il chevron. I controlli dentro la riga fermano il clic.
   */
  const rowProps = (student: Student) => ({
    role: "button" as const,
    tabIndex: 0,
    "aria-label": `Apri ${formatStudentName(student, studentNameOrder)}`,
    onClick: () => openStudentDetail(student.id),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openStudentDetail(student.id);
      }
    },
  });
  const rowClass =
    "flex cursor-pointer items-center gap-3 border-t border-[#ebebeb] px-4 py-3 outline-none transition-colors duration-200 ease-out hover:bg-[#f7f7f7] focus-visible:bg-[#f7f7f7] md:grid md:px-6 md:py-4";
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const renderDetailButton = () => (
    <ChevronRight className="size-5 shrink-0 text-[#929292]" strokeWidth={1.6} aria-hidden />
  );
  /** Contatti in una colonna sola: email e, sotto, il telefono se c'è. */
  const renderContactCell = (student: Student) => (
    <div className="hidden min-w-0 pr-3 md:block">
      <div className="truncate text-[14px] text-[#222222]">{student.email}</div>
      {student.phone ? <div className="mt-0.5 truncate text-[13px] text-[#6a6a6a]">{student.phone}</div> : null}
    </div>
  );

  const renderNameCell = (
    student: Student,
    options?: { secondLine?: string | null; showDot?: boolean },
  ) => {
    // La scadenza del blocco (REG-442) va sulla riga secondaria, non nella pill:
    // una pill "Bloccato fino al 22 set" mangia il nome dell'allievo.
    const blockUntilLabel =
      student.bookingBlocked && student.bookingBlockUntil
        ? blockUntilInstantToDateLabel(student.bookingBlockUntil, { short: true })
        : null;
    const secondLine =
      [blockUntilLabel ? `fino al ${blockUntilLabel}` : null, options?.secondLine]
        .filter(Boolean)
        .join(" · ") || null;
    return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="relative shrink-0">
        <StudentAvatar student={student} nameOrder={studentNameOrder} />
        {options?.showDot && (student.manualUnpaid ?? 0) > 0 && (
          <span
            className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-white"
            style={{ backgroundColor: unpaidDotColor(student.manualUnpaid ?? 0) }}
            title={student.manualUnpaidLabel ?? `${student.manualUnpaid ?? 0} guide da pagare`}
          />
        )}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[15px] font-medium text-[#222222]">
            {formatStudentName(student, studentNameOrder)}
          </span>
          {student.neverAccessed ? (
            <span className="shrink-0">
              <NeverAccessedListMark
                hasPhone={Boolean(student.phone)}
                pendingActivation={Boolean(student.loginPhone && !student.activatedAt)}
              />
            </span>
          ) : null}
        </div>
        {secondLine || student.bookingBlocked || student.examReady ? (
          <p className="mt-0.5 truncate text-[13px] text-[#6a6a6a]">
            {student.bookingBlocked ? (
              <span className="text-[#c13515]">Bloccato{secondLine ? " · " : ""}</span>
            ) : student.examReady ? (
              <span className="text-[#222222]">Pronto per l&apos;esame{secondLine ? " · " : ""}</span>
            ) : null}
            {secondLine}
          </p>
        ) : null}
      </div>
    </div>
    );
  };

  const renderAttesaRows = () => {
    const list = studentsByPhase.awaiting;
    if (list.length === 0) {
      return <EmptyList {...emptyListProps("Nessun allievo in attesa di attivazione")} />;
    }
    const visible = pageSlice(list, pages.attesa);
    const noSeatsLeft = quizCtx !== null && quizCtx.available <= 0;
    return (
      <div>
        {visible.map((student) => {
          const isSaving = grantSavingId === student.id;
          return (
            <div
              key={student.id}
              {...rowProps(student)}
              className={cn(rowClass, "md:grid-cols-[2fr_1.5fr_1fr_auto]")}
            >
              {renderNameCell(student)}
              {renderContactCell(student)}
              <div className="hidden text-[14px] text-[#6a6a6a] md:block">Iscritto il {formatDate(student.createdAt)}</div>
              <div className="flex shrink-0 items-center justify-end gap-3" onClick={stop} onKeyDown={stop}>
                <button
                  type="button"
                  className={listButtonClass}
                  disabled={noSeatsLeft || isSaving}
                  title={noSeatsLeft ? "Nessuna licenza disponibile" : "Assegna una licenza quiz"}
                  onClick={() => void handleGrantSeat(student.id)}
                >
                  {isSaving ? "Assegno…" : "Assegna quiz"}
                </button>
                {renderDetailButton()}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderTeoriaRows = () => {
    const list = selectableList;
    if (list.length === 0) {
      return <EmptyList {...emptyListProps("Nessun allievo in fase teoria")} />;
    }
    const visible = pageSlice(list, pages.teoria);
    return (
      <div>
        {visible.map((student) => {
          const countdown = getTheoryCountdown(student.theoryExamAt);
          return (
            <div
              key={student.id}
              {...rowProps(student)}
              className={cn(rowClass, "md:grid-cols-[22px_2fr_1.6fr_1fr_24px]")}
            >
              {renderSelectCell(student)}
              {renderNameCell(student, { showDot: true })}
              {renderContactCell(student)}
              <div>
                {countdown ? (
                  <>
                    <p
                      className={cn(
                        "text-[14px]",
                        countdown.tone === "imminent" ? "text-[#c13515]" : "text-[#222222]",
                      )}
                    >
                      {countdown.label}
                    </p>
                    <p className="mt-0.5 text-[13px] text-[#6a6a6a]">Esame · {countdown.dateText}</p>
                  </>
                ) : (
                  <p className="text-[14px] text-[#6a6a6a]">Esame da fissare</p>
                )}
              </div>
              <div className="flex shrink-0 justify-end">
                {renderDetailButton()}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderPraticaRows = () => {
    const allPratica = studentsByPhase.pratica;
    if (allPratica.length === 0) {
      return <EmptyList {...emptyListProps("Nessun allievo in fase pratica")} />;
    }
    const readyCount = allPratica.filter((s) => s.examReady).length;
    const list = selectableList;
    const visible = pageSlice(list, pages.pratica);
    // La colonna «luogo» c'è solo se almeno un allievo a schermo ne ha uno.
    const hasLocations = visible.some((s) => s.defaultLocationName);
    return (
      <div>
        {readyCount > 0 && (
          <div className="flex items-center justify-between border-t border-[#ebebeb] bg-white px-6 py-3">
            <span className="text-[14px] text-[#222222]">
              {readyCount} {readyCount === 1 ? "allievo pronto" : "allievi pronti"} per l&apos;esame
            </span>
            <button
              type="button"
              onClick={() => {
                setPraticaOnlyReady((v) => !v);
                setPages((prev) => ({ ...prev, pratica: 1 }));
              }}
              className="cursor-pointer select-none text-[14px] font-medium text-[#222222] underline decoration-[1.5px] underline-offset-[3px] transition-colors hover:text-black"
            >
              {praticaOnlyReady ? "Mostra tutti" : "Solo pronti"}
            </button>
          </div>
        )}
        {visible.map((student) => {
          const licenseLabel = student.licenseCategory ? pathLabel(student) : null;
          const instructorLabel = student.assignedInstructorId
            ? instructorMap.get(student.assignedInstructorId) ?? null
            : null;
          const secondLine = [licenseLabel, instructorLabel].filter(Boolean).join(" · ") || null;
          return (
            <div
              key={student.id}
              {...rowProps(student)}
              className={cn(
                rowClass,
                hasLocations ? "md:grid-cols-[22px_2fr_1.6fr_1.1fr_0.8fr_24px]" : "md:grid-cols-[22px_2fr_1.6fr_0.8fr_24px]",
              )}
            >
              {renderSelectCell(student)}
              {renderNameCell(student, { showDot: true, secondLine })}
              {renderContactCell(student)}
              {/* Luogo di default (REG-392): colonna dedicata, vuota quando
                  l'allievo usa la sede (niente colonne di trattini). */}
              {hasLocations ? <div className="hidden min-w-0 md:block">
                {student.defaultLocationName ? (
                  <div className="flex items-center gap-1.5 text-[14px] text-[#222222]">
                    <MapPin className="size-3.5 shrink-0 text-[#9a9a9a]" strokeWidth={2} />
                    <span className="truncate">{student.defaultLocationName}</span>
                    {/* REG-705: gli altri luoghi dell'allievo, come numero. */}
                    {(student.locationIds?.length ?? 0) > 1 ? (
                      <span className="shrink-0 tabular-nums text-[#9a9a9a]">
                        +{(student.locationIds?.length ?? 1) - 1}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div> : null}
              <div>
                <p className="text-[14px] tabular-nums text-[#222222]">
                  {affiliate
                    ? `${student.summary.completedLessons} guide`
                    : `${formatDrivingHours(student.summary.completedMinutes ?? 0)}/${formatDrivingHours(student.summary.requiredMinutes ?? 0)} h`}
                </p>
              </div>
              <div className="flex shrink-0 justify-end">
                {renderDetailButton()}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderPatentatiRows = () => {
    const list = selectableList;
    if (list.length === 0) {
      return <EmptyList {...emptyListProps("Nessun allievo patentato")} />;
    }
    const visible = pageSlice(list, pages.patentati);
    return (
      <div>
        {visible.map((student) => (
          <div
            key={student.id}
            {...rowProps(student)}
            className={cn(rowClass, "md:grid-cols-[22px_2fr_1.6fr_1fr_24px]")}
          >
            {renderSelectCell(student)}
            {renderNameCell(student)}
            {renderContactCell(student)}
            <div className="hidden text-[14px] text-[#6a6a6a] md:block">Patentato</div>
            <div className="flex shrink-0 justify-end">
              {renderDetailButton()}
            </div>
          </div>
        ))}
      </div>
    );
  };

  /* ── Detail panel content ─────────────────────────────────────────── */

  const panelHeaderStudent = selectedStudent ?? register?.student ?? null;

  const renderPanelSummary = () => {
    if (!register) return null;
    const phaseBadge = PHASE_BADGES[register.studentPhase ?? "PRATICA"];
    const nextExam = register.nextExam ?? null;
    const completedMinutes = register.summary.completedMinutes ?? 0;
    const requiredMinutes = register.summary.requiredMinutes ?? 0;
    const readyLabel = daysReadyLabel(register.examReadyAt);
    const blockDescription = !register.bookingBlocked
      ? "Attive"
      : register.bookingBlockUntil
        ? `Bloccate fino al ${blockUntilInstantToDateLabel(register.bookingBlockUntil)}, poi si riattivano da sole`
        : register.bookingBlockReason === "unpaid_threshold"
          ? `Bloccate in automatico: ${formatUnpaid(countUnit, registerUnpaid)}`
          : "Bloccate";
    const priorityMode =
      register.examPriorityOverride === null || register.examPriorityOverride === undefined
        ? "Automatica"
        : register.examPriorityOverride
          ? "Forzata attiva"
          : "Forzata disattiva";
    const priorityValue: "auto" | "on" | "off" =
      register.examPriorityOverride === null || register.examPriorityOverride === undefined
        ? "auto"
        : register.examPriorityOverride
          ? "on"
          : "off";
    const theoryCountdown =
      register.studentPhase === "TEORIA" ? getTheoryCountdown(register.theoryExamAt) : null;

    return (
      <>
        {/* R6 (Road novembre): esame prenotato in cima. */}
        {nextExam ? (
          <NextExamCard
            exam={nextExam}
            onOpenAgenda={() => {
              const d = new Date(nextExam.startsAt);
              const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
              roadRouter.push(`${roadPathname}?tab=agenda&date=${ymd}`);
            }}
          />
        ) : null}

        <DetailSections>
          {/* Percorso: obbligo guide in grande, poi patente, fase e i segnali
              legati alla fase (licenza quiz, esame teorico, pronto per l'esame). */}
          <DetailSection testId="student-path">
            {!affiliate ? (
              <div className="pb-2">
                <DetailFigure
                  value={formatDrivingHours(completedMinutes)}
                  label={`di ${formatDrivingHours(requiredMinutes)} ore di guida obbligatorie`}
                />
                <DetailProgress ratio={completedMinutes / Math.max(1, requiredMinutes)} />
                <p className="text-[13px] font-medium text-[#6a6a6a]">
                  {register.summary.isCompleted
                    ? "Obbligo completato"
                    : drivingHoursRemainingLabel(register.summary.remainingMinutes ?? 0)}
                </p>
              </div>
            ) : null}
            <DetailRows>
              {/* REG-458 — il percorso vero; «Modifica» corregge quello in corso. */}
              <DetailRow
                label="Patente"
                description={activeLicensePath ? "Percorso in corso" : undefined}
                value={pathLabel(register)}
                onClick={() => setLicenseDialogOpen(true)}
                testId="student-license-row"
              />
              <DetailRow
                label="Fase"
                value={phaseBadge.label}
                onClick={() => setPhaseDialogOpen(true)}
                testId="student-phase-row"
              />
              {!affiliate && register.studentPhase === "AWAITING" ? (
                <DetailRow
                  label="Licenza quiz"
                  description={
                    quizCtx !== null && quizCtx.available <= 0
                      ? "Nessuna licenza quiz disponibile"
                      : "Assegnala per attivare la fase teoria"
                  }
                  right={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={grantSavingId === register.student.id}
                      disabled={quizCtx !== null && quizCtx.available <= 0}
                      onClick={() => void handleGrantSeat(register.student.id)}
                    >
                      Assegna quiz
                    </Button>
                  }
                />
              ) : null}
              {!affiliate && register.studentPhase === "TEORIA" ? (
                <DetailRow
                  label="Esame teorico"
                  description={theoryCountdown ? theoryCountdown.label : undefined}
                  value={theoryCountdown ? theoryCountdown.dateText : "Da fissare"}
                  onClick={() => setPhaseDialogOpen(true)}
                />
              ) : null}
              {/* Pronto per l'esame — segnale interno, solo in fase pratica */}
              {!affiliate && register.studentPhase === "PRATICA" ? (
                <DetailSwitchRow
                  label="Pronto per l'esame"
                  description={
                    register.examReady && readyLabel
                      ? readyLabel.charAt(0).toUpperCase() + readyLabel.slice(1)
                      : "Non segnato"
                  }
                  checked={Boolean(register.examReady)}
                  busy={examReadySaving}
                  testId="student-exam-ready"
                  onChange={async () => {
                    if (!selectedStudentId || examReadySaving) return;
                    const next = !register.examReady;
                    setExamReadySaving(true);
                    const res = await setStudentExamReady({
                      studentId: selectedStudentId,
                      ready: next,
                    });
                    setExamReadySaving(false);
                    if (!res.success) {
                      toast.error({ description: res.message ?? "Errore aggiornamento." });
                      return;
                    }
                    const nextAt = res.data?.examReadyAt ?? (next ? new Date().toISOString() : null);
                    setRegister((prev) =>
                      prev ? { ...prev, examReady: next, examReadyAt: nextAt } : prev,
                    );
                    setStudents((prev) =>
                      prev.map((s) =>
                        s.id === selectedStudentId
                          ? { ...s, examReady: next, examReadyAt: nextAt }
                          : s,
                      ),
                    );
                    toast.success({
                      description: next
                        ? "Allievo segnato pronto per l'esame."
                        : "Rimosso dai pronti.",
                    });
                  }}
                />
              ) : null}
            </DetailRows>
            {/* Correggere e ricominciare sono due gesti diversi: averli confusi
                in uno solo e' cio' che faceva perdere la patente precedente. */}
            {!affiliate ? (
              <DetailAddButton onClick={() => setNewPathDialogOpen(true)}>
                Avvia un nuovo percorso
              </DetailAddButton>
            ) : null}
          </DetailSection>

          {/* Riepilogo guide — modalità manuale; i tipi completati sempre */}
          {!affiliate &&
          ((manualMode && register.extendedSummary) || register.byLessonType.length > 0) ? (
            <DetailSection title="Guide">
              {manualMode && register.extendedSummary ? (
                <DetailStats
                  items={[
                    { label: "Prenotate", value: register.extendedSummary.booked },
                    { label: "Completate", value: register.extendedSummary.completed },
                    { label: "Annullate", value: register.extendedSummary.cancelled },
                    { label: "In programma", value: register.extendedSummary.upcoming },
                  ]}
                />
              ) : null}
              <DetailRows
                className={cn(
                  manualMode && register.extendedSummary && "border-t border-[#efefef]",
                )}
              >
                {manualMode && register.extendedSummary && register.extendedSummary.manualUnpaid > 0 ? (
                  <DetailRow
                    label="Da pagare"
                    value={
                      <span className="text-foreground">
                        {countUnit === "minutes"
                          ? formatLessonDuration(registerUnpaid.minutes)
                          : register.extendedSummary.manualUnpaid === 1
                            ? "1 guida"
                            : `${register.extendedSummary.manualUnpaid} guide`}
                      </span>
                    }
                  />
                ) : null}
                {register.byLessonType.length > 0 ? (
                  <DetailRow
                    label="Tipi completati"
                    value={register.byLessonType.map((item, index) => (
                      // Ogni tipo resta intero: si va a capo solo fra un tipo e l'altro.
                      <React.Fragment key={item.type}>
                        {index > 0 ? " · " : null}
                        <span className="whitespace-nowrap">
                          {formatLessonType(item.type)} {item.count}
                        </span>
                      </React.Fragment>
                    ))}
                  />
                ) : null}
              </DetailRows>
            </DetailSection>
          ) : null}

          {/* Prenotazioni: blocco, limite settimanale, priorità esame, guide
              di gruppo, istruttore. Ogni interruttore salva subito. */}
          {!affiliate ? (
            <DetailSection title="Prenotazioni" testId="student-bookings">
              <DetailRows>
                <DetailSwitchRow
                  label="Prenota dall'app"
                  description={blockDescription}
                  checked={!register.bookingBlocked}
                  busy={blockSaving}
                  testId="student-booking-block"
                  onChange={() => void handleToggleBlock(!register.bookingBlocked)}
                />
                {weeklyLimitActive ? (
                  <DetailSwitchRow
                    label="Esente dal limite settimanale"
                    description={
                      register.weeklyBookingLimitExempt
                        ? "Può prenotare oltre il limite"
                        : countUnit === "minutes"
                          ? "Conta nel limite di ore a settimana"
                          : "Conta nel limite di guide a settimana"
                    }
                    checked={Boolean(register.weeklyBookingLimitExempt)}
                    busy={exemptSaving}
                    testId="student-weekly-exempt"
                    onChange={async () => {
                      if (!selectedStudentId || exemptSaving) return;
                      setExemptSaving(true);
                      const res = await toggleWeeklyBookingLimitExempt({
                        studentId: selectedStudentId,
                        exempt: !register.weeklyBookingLimitExempt,
                      });
                      setExemptSaving(false);
                      if (!res.success) {
                        toast.error({ description: res.message ?? "Errore aggiornamento." });
                        return;
                      }
                      setRegister((prev) => prev ? { ...prev, weeklyBookingLimitExempt: !prev.weeklyBookingLimitExempt } : prev);
                      toast.success({ description: register.weeklyBookingLimitExempt ? "Limite riattivato." : "Allievo esente dal limite." });
                    }}
                  />
                ) : null}
                {weeklyLimitActive && examPriorityEnabledGlobal ? (
                  <DetailRow
                    label="Priorità esame"
                    description={`${priorityMode} · ${register.examPriorityActive ? "ora attiva" : "nessuna priorità"}`}
                    right={
                      <SegmentedPill
                        size="sm"
                        className={cn(examPrioritySaving && "pointer-events-none opacity-50")}
                        value={priorityValue}
                        options={[
                          { value: "auto", label: "Auto" },
                          { value: "on", label: "Sì" },
                          { value: "off", label: "No" },
                        ]}
                        onChange={async (next) => {
                          const override = next === "auto" ? null : next === "on";
                          if (!selectedStudentId || examPrioritySaving) return;
                          if (register.examPriorityOverride === override) return;
                          setExamPrioritySaving(true);
                          const res = await setExamPriorityOverride({
                            studentId: selectedStudentId,
                            override,
                          });
                          setExamPrioritySaving(false);
                          if (!res.success) {
                            toast.error({ description: res.message ?? "Errore aggiornamento." });
                            return;
                          }
                          setRegister((prev) =>
                            prev ? { ...prev, examPriorityOverride: override } : prev,
                          );
                          toast.success({ description: "Priorità esame aggiornata." });
                        }}
                      />
                    }
                  />
                ) : null}
                {groupLessonsEnabledGlobal ? (
                  <DetailSwitchRow
                    label="Guide di gruppo"
                    description={
                      (register.groupLessonsOptIn ?? false)
                        ? "Può partecipare alle guide di gruppo"
                        : "Non partecipa alle guide di gruppo"
                    }
                    checked={register.groupLessonsOptIn ?? false}
                    busy={groupOptInSaving}
                    testId="student-group-optin"
                    onChange={async () => {
                      if (groupOptInSaving) return;
                      const next = !(register.groupLessonsOptIn ?? false);
                      setGroupOptInSaving(true);
                      try {
                        const res = await updateStudentGroupLessonOptIn({
                          studentId: register.student.id,
                          optIn: next,
                        });
                        if (res.success) {
                          setRegister((prev) =>
                            prev ? { ...prev, groupLessonsOptIn: next } : prev,
                          );
                          toast.success({ description: res.message ?? "Aggiornato." });
                        } else {
                          toast.error({ description: res.message ?? "Errore." });
                        }
                      } catch {
                        toast.error({ description: "Errore aggiornamento." });
                      } finally {
                        setGroupOptInSaving(false);
                      }
                    }}
                  />
                ) : null}
                {autonomousInstructors.length > 0 ? (
                  <Select
                    value={selectedStudent?.assignedInstructorId ?? "__none__"}
                    onValueChange={async (value) => {
                      if (!selectedStudentId || assigningSaving) return;
                      setAssigningSaving(true);
                      const instrId = value === "__none__" ? null : value;
                      const res = await assignStudentToInstructor({
                        studentId: selectedStudentId,
                        instructorId: instrId,
                      });
                      setAssigningSaving(false);
                      if (!res.success) {
                        toast.error({ description: res.message ?? "Errore." });
                        return;
                      }
                      setStudents((prev) =>
                        prev.map((s) =>
                          s.id === selectedStudentId
                            ? { ...s, assignedInstructorId: instrId }
                            : s,
                        ),
                      );
                      toast.success({
                        description: instrId
                          ? `Assegnato a ${instructorMap.get(instrId) ?? "istruttore"}.`
                          : "Rimosso dall'istruttore.",
                      });
                    }}
                  >
                    <DetailSelectRow
                      label="Istruttore"
                      placeholder="Nessuno"
                      disabled={assigningSaving}
                      testId="student-instructor-row"
                    />
                    {/* z-[200]: il dropdown deve stare sopra il DetailPanel (z-[200]). */}
                    <SelectContent className="z-[200]" align="end">
                      <SelectItem value="__none__">Nessuno (pool generale)</SelectItem>
                      {autonomousInstructors.map((instr) => (
                        <SelectItem key={instr.id} value={instr.id}>
                          {instr.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </DetailRows>
            </DetailSection>
          ) : null}

          {/* Crediti guida — non in modalità manuale */}
          {!affiliate && (paymentMode?.auto || paymentMode?.credits) ? (
            <DetailSection title="Crediti" testId="student-credits">
              {creditsLoading ? (
                <div className="space-y-3 py-3">
                  <Skeleton className="h-9 w-32" />
                  <Skeleton className="h-12 w-full rounded-[var(--radius)]" />
                </div>
              ) : (
                <>
                  <div className="py-3">
                    {credits?.unit === "minutes" ? (
                      <DetailFigure value={credits.availableCreditsLabel} label="di guida" />
                    ) : (
                      <DetailFigure
                        value={credits?.availableCredits ?? 0}
                        label={(credits?.availableCredits ?? 0) === 1 ? "credito disponibile" : "crediti disponibili"}
                      />
                    )}
                    <div className="mt-4 flex flex-wrap items-start gap-2.5">
                      {credits?.unit === "minutes" ? (
                        <div className="min-w-0 flex-1 basis-[140px]">
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={creditsInput}
                            onChange={(event) => setCreditsInput(event.target.value)}
                            className="h-12"
                            placeholder="Ore, es. 2:30"
                            aria-label="Ore da assegnare o stornare"
                            data-testid="student-credits-hours"
                          />
                          <p className="mt-1.5 text-xs font-medium text-[#929292]">
                            {(() => {
                              const minutes = parseHoursInput(creditsInput);
                              if (!minutes) return "Scrivi le ore: 2, 1,5 oppure 2:30";
                              const h = Math.floor(minutes / 60);
                              const m = minutes % 60;
                              const hours = h === 0 ? "" : h === 1 ? "1 ora" : `${h} ore`;
                              return [hours, m ? `${m} minuti` : ""].filter(Boolean).join(" e ");
                            })()}
                          </p>
                        </div>
                      ) : (
                        <Input
                          type="number"
                          min={1}
                          step={1}
                          value={creditsInput}
                          onChange={(event) => setCreditsInput(event.target.value)}
                          className="h-12 min-w-0 flex-1 basis-[120px]"
                          placeholder="Crediti"
                          aria-label="Crediti da assegnare o stornare"
                        />
                      )}
                      <div className="flex gap-2.5">
                        <Button
                          onClick={() => void handleAdjustCredits("grant")}
                          loading={creditsSaving === "grant"}
                          disabled={creditsSaving !== null}
                        >
                          Assegna
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => void handleAdjustCredits("revoke")}
                          loading={creditsSaving === "revoke"}
                          disabled={creditsSaving !== null}
                        >
                          Storna
                        </Button>
                      </div>
                    </div>
                  </div>
                  {credits?.ledger.length ? (
                    <DetailRows className="border-t border-[#efefef]">
                      {buildCreditLedgerRows(credits.ledger).slice(0, 8).map((row) => (
                        <DetailRow
                          key={row.id}
                          label={row.label}
                          description={row.description}
                          value={
                            <span
                              className={cn(
                                "tabular-nums",
                                row.positive ? "font-semibold text-foreground" : "text-[#6a6a6a]",
                              )}
                            >
                              {row.value}
                            </span>
                          }
                        />
                      ))}
                    </DetailRows>
                  ) : (
                    <p className="text-[13px] font-medium text-[#929292]">
                      Nessun movimento crediti disponibile.
                    </p>
                  )}
                </>
              )}
            </DetailSection>
          ) : null}

          {/* REG-802: disponibilità indicate dall'allievo (sola lettura). */}
          {affiliate || !selectedStudent || !staffAvailability.ready ? null : (
            <StudentAvailabilitySection data={staffAvailability.data} firstName={selectedStudent.firstName} />
          )}

          {/* Luoghi (REG-705) o luogo di default (REG-392): precompila il
              Luogo quando si prenota una guida per questo allievo. */}
          {affiliate ? null : availabilityByLocationEnabled(availabilityByLocationStored, locations.length) ? (
            <StudentLocationsPicker
              locations={locations}
              selectedIds={selectedStudent?.locationIds ?? []}
              primaryId={selectedStudent?.defaultLocationId ?? null}
              saving={studentLocationsSaving || defaultLocationSaving}
              onToggle={handleToggleStudentLocation}
              onSetPrimary={(id) => void handleSetDefaultLocation(id)}
            />
          ) : locations.length > 0 ? (
            <DetailSection
              title="Luogo"
              foot="Precompilato nel form di prenotazione guida quando selezioni questo allievo."
            >
              <Select
                value={selectedStudent?.defaultLocationId ?? "__none__"}
                onValueChange={(value) =>
                  handleSetDefaultLocation(value === "__none__" ? null : value)
                }
              >
                <DetailSelectRow
                  label="Luogo di default"
                  placeholder="Sede dell'autoscuola"
                  disabled={defaultLocationSaving}
                />
                <SelectContent className="z-[200]" align="end">
                  <SelectItem value="__none__">Sede dell&apos;autoscuola</SelectItem>
                  {locations
                    .filter((l) => !l.isDefault)
                    .map((loc) => (
                      <SelectItem key={loc.id} value={loc.id}>
                        {loc.name}
                        {loc.isPrecise ? " · Preciso" : " · Generico"}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </DetailSection>
          ) : null}

          {/* Contatti e accesso — il nome sta già nella testata (REG-775). */}
          <DetailSection title="Contatti e accesso" testId="student-contacts">
            <DetailRows>
              <DetailRow
                label="Email"
                value={<span className="break-all">{register.student.email || "—"}</span>}
              />
              <PhoneRow
                phone={register.student.phone}
                editing={editingPhone}
                draft={phoneDraft}
                saving={phoneSaving}
                onStart={startEditPhone}
                onDraftChange={setPhoneDraft}
                onSave={() => void saveStudentPhone()}
                onCancel={() => setEditingPhone(false)}
              />
              {register.student.loginPhone ? (
                <DetailRow
                  label="Accesso all'app"
                  description={
                    register.student.activatedAt
                      ? undefined
                      : `Nell'app tocca «Primo accesso» e scrive ${formatLoginPhone(register.student.loginPhone)}: poi sceglie email e password.`
                  }
                  value={
                    register.student.activatedAt
                      ? `Attivato il ${formatActivationDate(register.student.activatedAt)}`
                      : "Primo accesso da fare"
                  }
                />
              ) : null}
            </DetailRows>
          </DetailSection>

          {/* Firma e foto profilo da scaricare */}
          {!affiliate ? (
            <StudentMediaSection
              studentUserId={register.student.id}
              refreshKey={mediaRefreshKey}
              photoUrl={drawerPhotoUrl}
              onLoaded={(media) => setDrawerPhotoUrl(media.photoUrl)}
            />
          ) : null}

          {/* REG-458 — storico dei percorsi chiusi, solo se ce n'è almeno uno. */}
          {!affiliate && closedLicensePaths.length > 0 ? (
            <ClosedPathsSection
              paths={closedLicensePaths}
              lessonsCount={lessonsCountForPath}
              onOpenLessons={(pathId) => {
                setLessonsPathChoice(pathId);
                setDrawerTab("lessons");
              }}
            />
          ) : null}
        </DetailSections>
      </>
    );
  };

  const renderPanelLessons = () => {
    if (!register) return null;
    // REG-584: ordine cronologico puro, le più recenti in cima.
    const sortedLessons = [...register.lessons].sort(byMostRecentFirst);
    if (!sortedLessons.length) {
      return (
        <div className="pt-8 text-center">
          <p className="text-[13px] font-medium text-[#929292]">Nessuna guida registrata.</p>
        </div>
      );
    }
    const studentFullName = [register.student?.firstName, register.student?.lastName].filter(Boolean).join(" ");
    const levels = studentEvaluationLevels(sortedLessons, evalSheetItems);
    const roadItems = studentRoad.data?.items ?? [];

    // ── Filtri client-side (criteri logici sulle guide già caricate) ──
    const nowMs = Date.now();
    // "Da pagare" = solo guide EFFETTUATE non pagate (o annullate con penale non
    // pagata). NON le future programmate (anche se marcate da pagare) e NON quelle
    // coperte da credito (già saldate col pacchetto crediti → mostrano "Coperta da
    // credito", non devono rientrare qui). Stessa definizione usata dal bottone.
    // Predicato condiviso con il blocco per debito (REG-634).
    const lessonUnpaid = (l: LessonEntry) => isLessonUnpaid(l, manualMode);
    const predicates: Record<LessonFilter, (l: LessonEntry) => boolean> = {
      all: () => true,
      upcoming: (l) => ["scheduled", "confirmed"].includes(l.status) && lessonStartMs(l) > nowMs,
      unpaid: lessonUnpaid,
      completed: (l) => ["completed", "checked_in"].includes(l.status),
      cancelled: (l) => ["cancelled", "no_show"].includes(l.status),
    };
    // "Da pagare" ha senso solo in modalità pagamento manuale.
    const filterDefs: Array<{ value: LessonFilter; label: string }> = [
      { value: "all", label: "Tutte" },
      { value: "upcoming", label: "Future" },
      ...(manualMode ? [{ value: "unpaid" as LessonFilter, label: "Da pagare" }] : []),
      { value: "completed", label: "Completate" },
      { value: "cancelled", label: "Annullate" },
    ];
    const activeFilter = filterDefs.some((f) => f.value === lessonFilter) ? lessonFilter : "all";
    // REG-458 — «Vedi guide» dallo storico restringe la lista a quel percorso.
    // Il percorso di una guida si ricava dalla sua data, non da una colonna.
    const pathFiltered = lessonsPathFilter
      ? sortedLessons.filter((lesson) => pathIdForLesson(lesson.startsAt) === lessonsPathFilter)
      : sortedLessons;
    const filteredLessons = pathFiltered.filter(predicates[activeFilter]);
    const filteredPath = lessonsPathFilter
      ? licensePaths.find((p) => p.id === lessonsPathFilter) ?? null
      : null;
    // Il banner compare SOLO con piu' di un percorso: e' l'unico caso in cui
    // «quali guide sto guardando» sia una domanda vera.
    const showPathBanner = licensePaths.length > 1;

    const renderLesson = (lesson: LessonEntry) => {
      const isCompleted = lesson.status === "completed";
      const isCheckedIn = lesson.status === "checked_in";
      const isCancelled = lesson.status === "cancelled";
      const isNoShow = lesson.status === "no_show";
      const creditsActiveNotRequired = paymentMode?.credits && !paymentMode?.creditsRequired;
      const creditsActiveRequired = paymentMode?.credits && paymentMode?.creditsRequired;
      const showPaymentToggle =
        manualMode &&
        !creditsActiveRequired &&
        (creditsActiveNotRequired
          ? (isCompleted || isCheckedIn)
          : (isCompleted || isCheckedIn || lesson.manualPaymentStatus === "unpaid"));
      const isPenaltyCharged =
        (isCancelled || isNoShow) &&
        lesson.lateCancellationAction === "charged" &&
        lesson.manualPaymentStatus === "unpaid";
      const isPenaltyPaid =
        (isCancelled || isNoShow) &&
        lesson.lateCancellationAction === "charged" &&
        lesson.manualPaymentStatus === "paid";
      const startDate = lesson.startsAt instanceof Date ? lesson.startsAt : new Date(lesson.startsAt);
      const endDate = new Date(startDate.getTime() + lesson.durationMinutes * 60000);
      const isExam = lesson.type === "esame";
      // Esami e guide di gruppo hanno flussi dedicati; le già-rimosse sono escluse.
      const canModify =
        !isExam && !lesson.group && lesson.cancellationKind !== "record_cleanup";
      const isFutureActive =
        ["scheduled", "confirmed"].includes(lesson.status) &&
        startDate.getTime() > Date.now();
      const buildDialogTarget = (isPast: boolean): CancelDialogTarget => ({
        appointmentId: lesson.id,
        studentName: register?.student?.firstName ?? null,
        startsAt: startDate,
        endsAt: endDate,
        isPast,
        creditApplied: lesson.creditApplied,
        paymentRequired: lesson.paymentRequired,
        penaltyCutoffAt: lesson.penaltyCutoffAt ? new Date(lesson.penaltyCutoffAt) : null,
        countsInHours: ["completed", "checked_in", "no_show"].includes(lesson.status),
      });
      // Preavviso dato per gli annullamenti dell'allievo (manual_cancel).
      const cancelledDate = lesson.cancelledAt
        ? lesson.cancelledAt instanceof Date
          ? lesson.cancelledAt
          : new Date(lesson.cancelledAt)
        : null;
      const cutoffDate = lesson.penaltyCutoffAt
        ? lesson.penaltyCutoffAt instanceof Date
          ? lesson.penaltyCutoffAt
          : new Date(lesson.penaltyCutoffAt)
        : null;
      const noticeLabel =
        lesson.cancellationKind === "manual_cancel" && cancelledDate
          ? formatNoticeGiven(startDate, cancelledDate)
          : null;
      const isLateCancellation =
        noticeLabel != null &&
        cancelledDate != null &&
        cutoffDate != null &&
        cancelledDate.getTime() > cutoffDate.getTime();

      // Il pagamento a parole: nero solo quando c'è qualcosa da incassare.
      const payment: { label: string; due: boolean } | null =
        isPenaltyCharged && !lesson.creditApplied
          ? { label: "Da pagare", due: true }
          : isPenaltyPaid
            ? { label: "Pagata", due: false }
            : lesson.creditApplied
              ? { label: "Coperta da credito", due: false }
              : manualMode && lesson.manualPaymentStatus === "paid"
                ? { label: "Pagata", due: false }
                : manualMode && (isCompleted || isCheckedIn)
                  ? { label: "Da pagare", due: true }
                  : null;
      const canTogglePayment =
        (showPaymentToggle || isPenaltyCharged || isPenaltyPaid) && !lesson.creditApplied;
      const canMarkPaid = canTogglePayment && lesson.manualPaymentStatus !== "paid";
      const canCoverWithCredit =
        canMarkPaid &&
        !isExam &&
        // I posti di gruppo non usano mai crediti (regola delle guide di gruppo).
        !lesson.group &&
        (credits?.availableCredits ?? 0) >= (credits?.unit === "minutes" ? Math.max(1, lesson.durationMinutes) : 1);

      const lessonStatus = (lesson.status ?? "").toLowerCase();
      // Esito impostabile su guide non annullate/proposte già iniziate (mirror
      // del "correctable"): permette di segnare effettuata e quindi valutare.
      // NON sulle guide di gruppo: la presenza lì è di gruppo (tutti insieme,
      // markGroupLessonAllPresent), non per-partecipante — e il type
      // "group_lesson" non è un tipo guida valido per il check-in.
      const canSetOutcome =
        lessonStatus !== "cancelled" &&
        lessonStatus !== "proposal" &&
        !lesson.group &&
        !isExam &&
        startDate.getTime() - 10 * 60 * 1000 <= Date.now();
      const canEditTypes = !lesson.group && !isExam;
      const outcome = outcomeFromStatus(lesson.status);
      // REG-824: una guida finita senza esito è una cosa da fare, in nero.
      // REG-833: vale anche per i posti di gruppo (prima restava «Programmato»).
      const groupAwaitsPresence =
        Boolean(lesson.group) &&
        ["scheduled", "confirmed"].includes(lessonStatus) &&
        endDate.getTime() <= Date.now();
      const needsPresence =
        lessonStatus === "pending_review" ||
        groupAwaitsPresence ||
        (canSetOutcome && !outcome && endDate.getTime() <= Date.now());
      const statusLabel = needsPresence
        ? "Presenza da segnare"
        : isFutureActive
          ? "In programma"
          : // Guida fatta: a destra la presenza, come nel selettore dentro (non «Completata»).
            outcome === "checked_in"
            ? "Presente"
            : formatStatus(lesson.status);
      const examOutcome = isExam ? asExamOutcome(lesson.examOutcome) : null;
      const canRecordOutcome =
        isExam &&
        !examOutcome &&
        canRecordExamOutcome({
          type: lesson.type,
          status: lesson.status,
          studentId: register?.student?.id ?? null,
          startsAt: startDate,
        });
      const licenseNumber =
        lesson.id === latestIdoneoLessonId && register?.licenseNumber ? register.licenseNumber : null;

      const road = studentRoad.byLesson.get(lesson.id) ?? null;
      const roadColor = studentRoad.colorByLesson.get(lesson.id) ?? "#222222";
      const evaluation = evaluationSummary(lesson.evaluations ?? []);
      const evaluationLabel = evaluationSummaryLabel(evaluation);
      const types = (lesson.types?.length ? lesson.types : [lesson.type]).filter((t: string) => t && t !== "guida");
      // REG-833: il gruppo ha una riga sua (`LessonGroupLine`); sotto restano chi e con cosa.
      const kind = lesson.group ? "" : types.map(formatLessonType).join(", ");
      const subtitle = (
        lesson.group
          ? [lesson.instructorName, lesson.vehicleName]
          : [lesson.instructorName || "Istruttore n/d", lesson.vehicleName || "Veicolo n/d", kind]
      )
        .filter(Boolean)
        .join(" · ");
      // Terza riga: cosa c'è dentro, senza doverla aprire.
      const meta = [
        examOutcome ? EXAM_OUTCOME_LABELS[examOutcome] : null,
        licenseNumber ? `Patente ${licenseNumber}` : null,
        noticeLabel ? `Preavviso di ${noticeLabel}${isLateCancellation ? ", tardiva" : ""}` : null,
        road
          ? road.surface === "yard"
            ? `${Math.round(road.durationSec / 60)} min in piazzale`
            : `${roadKm(road.distanceMeters)} km`
          : null,
        road ? (road.markerBad ? `${road.markerBad} da migliorare` : "nessun errore") : null,
        evaluationLabel ? evaluationLabel.replace("/", " su ") : null,
      ]
        .filter(Boolean)
        .join(" · ");
      const open = openLessonId === lesson.id;
      const saving = paymentSaving === lesson.id;
      const detailSaving = noteSaving === lesson.id;
      const currentTypes = lessonInitialTypes(lesson);
      const lessonLabel = `${startDate.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" })} · ${startDate.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`;
      // Pagamento nella guida aperta: stato chiuso («Pagata il …») o cosa da fare.
      const trail = paymentTrailSummary(lesson.paymentHistory, {
        manualPaymentStatus: lesson.manualPaymentStatus,
        creditApplied: lesson.creditApplied,
      });
      const settled = payment && !payment.due ? payment.label : null;
      const trailText = trail?.current
        ? settled
          ? trail.actorName
            ? `da ${trail.actorName}`
            : null
          : `${trail.label} il ${trail.day}${trail.actorName ? ` da ${trail.actorName}` : ""}`
        : null;
      // L'importo c'è solo sulle penali: il prezzo della guida non arriva alla scheda.
      const amount =
        (isPenaltyCharged || isPenaltyPaid) && lesson.penaltyAmount != null && lesson.penaltyAmount > 0
          ? new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(lesson.penaltyAmount)
          : null;
      const hasTop = Boolean(road) || Boolean(lesson.evaluations?.length) || lesson.rating != null;
      // Un posto annullato non è più nel gruppo: resta riconoscibile, ma dentro non c'è il gruppo da consultare.
      const groupId = isCancelled ? null : lesson.group?.id ?? null;

      return (
        <LessonRow
          key={lesson.id}
          testId="student-lesson-row"
          startsAt={startDate}
          off={isCancelled || isNoShow}
          title={
            <>
              {startDate.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}
              {lesson.durationKnown ? (
                <>
                  {" – "}
                  {endDate.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}
                  <span className="font-normal text-[#6a6a6a]"> · {formatLessonDuration(lesson.durationMinutes)}</span>
                </>
              ) : null}
            </>
          }
          lead={
            lesson.group ? (
              <LessonGroupLine
                label={lesson.group.kind === "moto" ? "Gruppo moto" : "Guida di gruppo"}
                seats={isCancelled ? null : `${lesson.group.filled} su ${lesson.group.capacity}`}
              />
            ) : null
          }
          subtitle={subtitle || null}
          meta={meta || null}
          thumb={
            road && road.thumb.length >= 2 ? (
              <RouteThumb path={road.thumb} parts={road.thumbParts} color={roadColor} width={60} height={45} />
            ) : null
          }
          statusTop={payment ? payment.label : statusLabel}
          statusTopQuiet={payment ? !payment.due : !needsPresence}
          statusBottom={payment ? statusLabel : null}
          statusBottomStrong={needsPresence}
          open={open}
          onToggle={() => setOpenLessonId(open ? null : lesson.id)}
        >
          {() => {
            // Le righe della guida aperta, nell'ordine: esame, presenza, pagamento.
            const fields: Array<(first: boolean) => React.ReactNode> = [];
            if (isExam) {
              fields.push((first) => (
                <LessonKeyRow
                  key="exam"
                  first={first}
                  label="Esito"
                  strong={Boolean(examOutcome)}
                  value={examOutcome ? EXAM_OUTCOME_LABELS[examOutcome] : "Da registrare"}
                  onClick={canRecordOutcome ? () => setOutcomeLessonId(lesson.id) : undefined}
                  open={false}
                  testId="lesson-exam-outcome"
                />
              ));
              if (licenseNumber) {
                fields.push(() => <LessonKeyRow key="license" label="Patente" value={licenseNumber} strong />);
              }
            }
            if (canSetOutcome) {
              fields.push((first) => (
                <LessonField key="outcome" first={first} label="Presenza">
                  <LessonPresence
                    value={outcome}
                    disabled={detailSaving}
                    onChange={(value) => void saveLessonOutcome(lesson, value)}
                  />
                </LessonField>
              ));
            }
            if (payment || canTogglePayment) {
              fields.push((first) => (
                <LessonPayment
                  key="payment"
                  first={first}
                  amount={amount}
                  settled={settled}
                  when={settled && trail?.current ? `il ${trail.day}` : null}
                  whenTitle={settled && trail?.current ? `${trail.day}, ${trail.time}` : undefined}
                  note={payment?.label ?? "Non richiesto"}
                  cta={
                    canMarkPaid ? (
                      <Button
                        size="bare"
                        className={lessonCtaSizeClass}
                        loading={saving}
                        data-testid="lesson-mark-paid"
                        onClick={() => void handleSetManualPayment(lesson.id, "paid")}
                      >
                        Segna pagata
                      </Button>
                    ) : null
                  }
                  quietAction={
                    canCoverWithCredit ? (
                      <button
                        type="button"
                        className={lessonQuietActionClass}
                        disabled={saving}
                        data-testid="lesson-cover-credit"
                        onClick={() => void handleCoverWithCredit(lesson.id)}
                      >
                        Copri con credito
                      </button>
                    ) : null
                  }
                  trail={trailText}
                  history={
                    (lesson.paymentHistory?.length ?? 0) >= 2 ? (
                      <PaymentHistoryLink
                        history={lesson.paymentHistory}
                        lessonLabel={lessonLabel}
                        className={lessonMinorLinkClass}
                      />
                    ) : null
                  }
                  undo={
                    canTogglePayment && !canMarkPaid ? (
                      <button
                        type="button"
                        className={lessonMinorLinkClass}
                        disabled={saving}
                        data-testid="lesson-mark-unpaid"
                        onClick={() => void handleSetManualPayment(lesson.id, "unpaid")}
                      >
                        Segna da pagare
                      </button>
                    ) : null
                  }
                />
              ));
            }
            return (
              <>
                {/* In cima, come prima: il percorso e il pagellino. */}
                {road && selectedStudentId ? (
                  <LessonRoadSection item={road} all={roadItems} color={roadColor} studentId={selectedStudentId} />
                ) : null}

                {lesson.evaluations?.length ? (
                  <LessonSection
                    first={!road}
                    title="Pagellino"
                    right={evaluationLabel ? evaluationLabel.replace("/", " su ") : undefined}
                    testId="lesson-evaluation"
                  >
                    {lesson.evaluations.map((row) => (
                      <LessonScore
                        key={row.itemId}
                        label={
                          row.notApplicable || row.score == null ? `${row.label} · non valutabile` : row.label
                        }
                        score={row.notApplicable ? null : row.score}
                        scaleMax={row.scaleMax}
                      />
                    ))}
                  </LessonSection>
                ) : lesson.rating != null ? (
                  // Voto storico a stellina singola: solo sulle guide senza pagellino.
                  <LessonSection first={!road} title="Valutazione">
                    <LessonScore label="Voto della guida" score={lesson.rating} scaleMax={5} />
                  </LessonSection>
                ) : null}

                {/* REG-833: chi c'era nel gruppo, istruttori e veicolo, presenza di questo allievo. */}
                {groupId && lesson.group && selectedStudentId ? (
                  <StudentGroupLesson
                    groupLessonId={groupId}
                    appointmentId={lesson.id}
                    studentId={selectedStudentId}
                    filled={lesson.group.filled}
                    capacity={lesson.group.capacity}
                    first={!hasTop}
                    refreshKey={groupRefreshKey}
                    onOpenStudent={openStudentDetail}
                    onOutcomeSaved={(status) => {
                      patchLesson(lesson.id, { status });
                      toast.success({ description: "Dettagli salvati." });
                    }}
                    onError={(message) => toast.error({ description: message })}
                  />
                ) : null}

                {fields.length ? (
                  <div className={cn(hasTop && !groupId && "mt-4")}>
                    {fields.map((field, index) => field(index === 0 && !hasTop && !groupId))}
                  </div>
                ) : null}

                <div className={cn(fields.length && "border-t border-[#eeeeee]")}>
                  <LessonNote
                    value={lesson.notes ?? ""}
                    disabled={detailSaving}
                    onSave={(text) => void saveNote(lesson, text)}
                  />
                </div>

                {canEditTypes ? (
                  <div data-testid="lesson-types">
                    <p className="pb-1 pt-[18px] text-[12.5px] font-medium text-[#8a8a8a]">Tipo di guida</p>
                    <div className="flex flex-wrap gap-x-[22px]">
                      {EDITABLE_LESSON_TYPES.map((t) => (
                        <LessonCheck
                          key={t}
                          checked={currentTypes.includes(t)}
                          disabled={detailSaving}
                          onClick={() => void toggleLessonType(lesson, t)}
                        >
                          {formatLessonType(t)}
                        </LessonCheck>
                      ))}
                    </div>
                  </div>
                ) : null}

                {groupId ? (
                  <div className="pt-[18px]">
                    <button
                      type="button"
                      className={lessonCapsuleClass}
                      data-testid="lesson-manage-group"
                      onClick={() => setManageGroupLessonId(groupId)}
                    >
                      Gestisci il gruppo
                    </button>
                  </div>
                ) : null}

                {canModify ? (
                  <div className="pt-3.5">
                    <button
                      type="button"
                      className={lessonDangerLinkClass}
                      disabled={cancelBusy}
                      data-testid={isFutureActive ? "lesson-cancel" : "lesson-remove"}
                      onClick={() => setDialogTarget(buildDialogTarget(!isFutureActive))}
                    >
                      {isFutureActive ? "Annulla guida" : "Rimuovi dallo storico"}
                    </button>
                  </div>
                ) : null}
              </>
            );
          }}
        </LessonRow>
      );
    };

    return (
      <div data-testid="student-lessons-panel">
        {roadEnabled && !affiliate && selectedStudentId ? (
          <StudentRoadCard studentId={selectedStudentId} studentName={studentFullName} data={studentRoad.data} />
        ) : null}
        {levels ? (
          <PagellinoCard
            levels={levels}
            sheetItems={evalSheetItems}
            open={pagellinoOpen}
            onToggle={() => setPagellinoOpen((v) => !v)}
          />
        ) : null}

        {showPathBanner && (
          <div
            data-testid="lessons-path-banner"
            className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] bg-[#f7f7f7] px-4 py-2.5"
          >
            <p className="text-[13.5px] text-[#222222]">
              {filteredPath ? (
                <>
                  Solo le guide del percorso{" "}
                  <span className="font-semibold">
                    {licenseCategoryShort(filteredPath.licenseCategory) || "—"}
                  </span>
                </>
              ) : (
                "Tutte le guide, di tutti i percorsi"
              )}
            </p>
            <button
              type="button"
              className={cn(lessonGhostClass, "-mr-2.5 text-[#222222]")}
              onClick={() =>
                setLessonsPathChoice(
                  filteredPath
                    ? ALL_LESSON_PATHS
                    : currentLicensePath?.id ?? ALL_LESSON_PATHS,
                )
              }
            >
              {filteredPath
                ? "Mostra tutte"
                : `Solo il percorso ${licenseCategoryShort(currentLicensePath?.licenseCategory) || "attuale"}`}
            </button>
          </div>
        )}
        <LessonFilters
          className="pt-6"
          value={activeFilter}
          onChange={setLessonFilter}
          options={filterDefs.map((f) => ({
            value: f.value,
            label: f.label,
            count: pathFiltered.filter(predicates[f.value]).length,
          }))}
        />
        {filteredLessons.length === 0 ? (
          <div className="pt-8 text-center">
            <p className="text-[13px] font-medium text-[#929292]">
              {filteredPath && pathFiltered.length === 0 && sortedLessons.length > 0
                ? "Nessuna guida in questo percorso. Le altre sono sotto «Mostra tutte»."
                : "Nessuna guida per questo filtro."}
            </p>
          </div>
        ) : (
          groupByMonth(filteredLessons, (l) => l.startsAt).map((group) => (
            <React.Fragment key={group.key}>
              <LessonMonth>{group.label}</LessonMonth>
              {group.rows.map(renderLesson)}
            </React.Fragment>
          ))
        )}
        <GroupLessonManageDialog
          open={manageGroupLessonId !== null}
          onOpenChange={(next) => {
            if (!next) setManageGroupLessonId(null);
          }}
          groupLessonId={manageGroupLessonId}
          instructors={[...instructorMap].map(([id, name]) => ({ id, name }))}
          vehicles={groupVehicleOptions}
          vehiclesEnabled={vehiclesEnabledGlobal}
          onChanged={() => {
            setGroupRefreshKey((k) => k + 1);
            if (selectedStudentId) void refreshRegisterQuietly(selectedStudentId);
          }}
        />
        <CancelAppointmentDialog
          target={dialogTarget}
          busy={cancelBusy}
          onClose={() => {
            if (!cancelBusy) setDialogTarget(null);
          }}
          onAnnul={(opts) => void handleAnnul(opts)}
          onRemove={(opts) => void handleRemove(opts)}
        />
      </div>
    );
  };

  return (
    <PageWrapper
      title="Allievi"
      subTitle="Allievi sincronizzati dalla Directory utenti."
      hideHero
    >
      <div className="relative w-full space-y-5" data-testid="autoscuole-students-page">
        {tabs}

        <div className="mx-auto max-w-7xl space-y-6">
          <PageHeader
            title="Allievi"
          />

          {gestionaleEnabled ? (
            <UnderlineTabs
              ariaLabel="Viste degli allievi"
              testId="students-view-tabs"
              className="!mt-1.5"
              value={listView}
              onChange={(next) => {
                setListView(next);
                // Già letta: si mostra subito e si aggiorna in silenzio.
                if (next === "todo" && todo) void loadTodo();
              }}
              items={[
                { key: "all" as const, label: "Tutti", testId: "students-view-all" },
                {
                  key: "todo" as const,
                  label: todo && todo.count > 0 ? `Da fare oggi · ${todo.count}` : "Da fare oggi",
                  testId: "students-view-todo",
                },
              ]}
            />
          ) : null}

          {listView === "todo" && gestionaleEnabled ? (
            <FascicoloTodoList
              todo={todo}
              error={todoError}
              nameOrder={studentNameOrder}
              onRetry={() => void loadTodo()}
              onOpenStudent={(studentId) => {
                openStudentDetail(studentId);
                setDrawerTab("fascicolo");
              }}
              onGiveGo={setGiveGoStudents}
              onChanged={() => {
                setFascicoloTick((tick) => tick + 1);
                void loadTodo();
                void load();
              }}
            />
          ) : loading ? (
            <StudentListSkeleton />
          ) : (
            <FadeIn className="space-y-6">
              {/* ── Toolbar ── */}
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Paginazione tabella, primo elemento a sinistra (come Utenti) */}
                {!(phaseTab === "pratica" && praticaSubTab === "cancellazioni") &&
                  (() => {
                    const activeList =
                      phaseTab === "ex"
                        ? visibleFormerStudents
                        : phaseTab === "attesa"
                        ? studentsByPhase.awaiting
                        : phaseTab === "teoria"
                          ? studentsByPhase.teoria
                          : phaseTab === "pratica"
                            ? (praticaOnlyReady
                                ? studentsByPhase.pratica.filter((s) => s.examReady)
                                : studentsByPhase.pratica)
                            : studentsByPhase.patentato;
                    const totalPages = Math.max(1, Math.ceil(activeList.length / PAGE_SIZE));
                    const page = Math.min(Math.max(1, pages[phaseTab]), totalPages);
                    return (
                      <TablePager
                        page={page}
                        totalPages={totalPages}
                        onPage={(next) =>
                          setPages((prev) => ({
                            ...prev,
                            [phaseTab]: Math.min(Math.max(1, next), totalPages),
                          }))
                        }
                      />
                    );
                  })()}
                <SegmentedPill
                  value={phaseTab}
                  onChange={(next) => setPhaseTab(next)}
                  options={phaseTabOptions}
                />
                {phaseTab === "pratica" && !affiliate && (
                  <>
                    <div className="mx-1 hidden h-5 w-px shrink-0 bg-[#dddddd] sm:block" />
                    {/* REG-776: lo stesso segmentato delle fasi, non due bottoni sciolti. */}
                    <SegmentedPill
                      value={praticaSubTab}
                      onChange={(next) => setPraticaSubTab(next)}
                      options={[
                        { value: "lista" as const, label: "Lista" },
                        {
                          value: "cancellazioni" as const,
                          label: "Cancellazioni tardive",
                          count: lateCancellationsCount > 0 ? lateCancellationsCount : undefined,
                        },
                      ]}
                    />
                  </>
                )}

                <div className="flex-1" />

                {/* Ordina A-Z (dentro ogni fase) */}
                <button
                  type="button"
                  title={sortMode === "name" ? "Ordina per più recenti" : "Ordina A-Z"}
                  aria-pressed={sortMode === "name"}
                  onClick={() => {
                    setSortMode((prev) => (prev === "name" ? "recent" : "name"));
                    setPages({ attesa: 1, teoria: 1, pratica: 1, patentati: 1, ex: 1 });
                  }}
                  className={cn(
                    "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors",
                    sortMode === "name"
                      ? "bg-[#f0f0f0] text-foreground"
                      : "text-[#929292] hover:text-foreground",
                  )}
                >
                  <ArrowDownAZ className="size-[21px]" strokeWidth={1.8} />
                </button>

                {inviteCode && (
                  <button
                    type="button"
                    title="Chiave di accesso"
                    onClick={() => setInviteCodeOpen(true)}
                    className="flex size-9 shrink-0 cursor-pointer items-center justify-center text-[#929292] transition-colors hover:text-foreground"
                  >
                    <KeyRound className="size-[21px]" strokeWidth={1.8} />
                  </button>
                )}
                <button
                  type="button"
                  title={affiliate ? "Aggiungi allievo" : "Nuovo allievo"}
                  onClick={openCreateDialog}
                  className="flex size-9 shrink-0 cursor-pointer items-center justify-center text-[#929292] transition-colors hover:text-foreground"
                >
                  <UserRoundPlus className="size-[21px]" strokeWidth={1.8} />
                </button>
                {phaseTab !== "ex" && (
                  <ToolbarFilters
                    groups={filterGroups}
                    onApply={applyStudentFilter}
                    onClearAll={clearStudentFilters}
                  />
                )}
                <ExpandingSearch
                  open={searchOpen}
                  onOpenChange={setSearchOpen}
                  value={search}
                  onChange={setSearch}
                  placeholder="Cerca allievi"
                />
              </div>

              {/* ── Banner licenze quiz ── */}
              {quizCtx && theoryPhaseEnabled && (phaseTab === "attesa" || phaseTab === "teoria") && (
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[#dddddd] bg-white px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-full bg-[#f7f7f7]">
                      <Ticket className="size-4 text-[#6a6a6a]" aria-hidden />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Licenze Quiz Teoria</p>
                      <p className="text-[12px] font-medium text-[#929292]">
                        {quizCtx.signupStartPhase === "TEORIA"
                          ? "Chi si registra dall'app riceve subito una licenza"
                          : quizCtx.signupStartPhase === "PRATICA"
                            ? "Chi si registra dall'app parte in Foglio rosa, senza licenza"
                            : "Chi si registra dall'app entra in attesa: le licenze le assegni tu"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-[11px] font-medium text-[#929292]">Posti usati</p>
                      <p
                        className={cn(
                          "text-base font-semibold tabular-nums",
                          quizCtx.available <= 0 ? "text-[#c13515]" : "text-foreground",
                        )}
                      >
                        {quizCtx.used} <span className="font-medium text-[#929292]">/ {quizCtx.quizSeats}</span>
                      </p>
                    </div>
                    {quizCtx.available <= 0 && <Pill tone="red">Posti esauriti</Pill>}
                  </div>
                </section>
              )}

              {/* ── Content ── */}
              <div className="relative">
                <div className={cn("transition-opacity", searching && "pointer-events-none opacity-60")}>
                  {selectionEnabled && renderSelectionHeader()}
                  {phaseTab === "attesa" && renderAttesaRows()}
                  {phaseTab === "teoria" && renderTeoriaRows()}
                  {phaseTab === "pratica" && praticaSubTab === "lista" && renderPraticaRows()}
                  {phaseTab === "pratica" && praticaSubTab === "cancellazioni" && (
                    <AutoscuoleLateCancellationsPanel onCountChange={setLateCancellationsCount} />
                  )}
                  {phaseTab === "patentati" && renderPatentatiRows()}
                  {phaseTab === "ex" &&
                    (visibleFormerStudents.length === 0 ? (
                      <EmptyList subtitle="Nessun ex allievo trovato" />
                    ) : (
                      <div className="space-y-5">
                        <FormerStudentsSummary rows={formerStudents} />
                        <FormerStudentsRows
                          rows={pageSlice(visibleFormerStudents, pages.ex)}
                          listButtonClass={listButtonClass}
                          onOpen={(userId, opts) =>
                            setFormerPanel({ userId, assignName: Boolean(opts?.assignName) })
                          }
                        />
                      </div>
                    ))}
                </div>
              </div>
            </FadeIn>
          )}
        </div>
      </div>

      {/* ── Barra azione flottante: selezione multipla (REG-442) ── */}
      {selectedStudents.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-7 z-50 flex justify-center px-6">
          <div className="pointer-events-auto flex items-center gap-2 rounded-pill bg-[#222222] py-2 pl-5 pr-2 shadow-accent">
            <span className="mr-1 text-[13px] font-semibold text-white">
              {selectedStudents.length}{" "}
              {selectedStudents.length === 1 ? "allievo selezionato" : "allievi selezionati"}
            </span>
            {selectedBlockedCount > 0 && (
              <button
                type="button"
                onClick={() => openBulkDialog("unblock")}
                className="flex cursor-pointer items-center gap-1.5 rounded-pill px-3.5 py-2 text-[13px] font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                <LockOpen className="size-4" strokeWidth={1.9} />
                Sblocca
              </button>
            )}
            <button
              type="button"
              onClick={() => openBulkDialog("block")}
              className="flex cursor-pointer items-center gap-1.5 rounded-pill bg-white px-3.5 py-2 text-[13px] font-semibold text-[#222222] transition-colors hover:bg-[#ececec]"
            >
              <Ban className="size-4" strokeWidth={1.9} />
              Blocca prenotazioni
            </button>
            <button
              type="button"
              aria-label="Annulla selezione"
              onClick={() => setSelectedIds(new Set())}
              className="flex size-8 cursor-pointer items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}

      {/* ── Dialog: conferma blocco/sblocco in bulk ── */}
      <Dialog open={bulkDialogOpen} onOpenChange={(open) => !bulkSaving && setBulkDialogOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {bulkAction === "block" ? "Blocca prenotazioni" : "Riattiva prenotazioni"}
            </DialogTitle>
            <DialogDescription>
              {bulkAction === "block"
                ? `${selectedStudents.length === 1 ? "L'allievo selezionato non potrà" : `I ${selectedStudents.length} allievi selezionati non potranno`} più prenotare guide dall'app.`
                : `${selectedStudents.length === 1 ? "L'allievo selezionato potrà" : `I ${selectedStudents.length} allievi selezionati potranno`} di nuovo prenotare guide dall'app.`}
            </DialogDescription>
          </DialogHeader>

          {/* Chi è coinvolto: nomi in chiaro, non solo un numero. */}
          <div className="rounded-[var(--radius)] bg-[#f7f7f7] px-4 py-3 text-[13px] font-medium leading-relaxed text-[#4a4a4a]">
            {selectedStudents
              .slice(0, 6)
              .map((student) => formatStudentName(student, studentNameOrder))
              .join(", ")}
            {selectedStudents.length > 6 && (
              <span className="text-[#929292]">
                {" "}
                e altri {selectedStudents.length - 6}
              </span>
            )}
          </div>

          {bulkAction === "block" && (
            <div className="space-y-2">
              <p className={sectionLabelClass}>Durata del blocco</p>
              {([
                {
                  key: "indefinite" as const,
                  title: "A tempo indeterminato",
                  hint: "Resta attivo finché non lo togli a mano.",
                },
                {
                  key: "date" as const,
                  title: "Fino a una data",
                  hint: "Si riattiva da solo il giorno dopo.",
                },
              ]).map((option) => {
                const active = bulkUntilMode === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setBulkUntilMode(option.key)}
                    className={cn(
                      SELECTABLE_CARD,
                      "flex w-full items-start gap-3 px-4 py-3",
                      active ? SELECTABLE_CARD_ON : SELECTABLE_CARD_OFF,
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border transition-colors",
                        active ? "border-[#222222]" : "border-[#cfcfcf]",
                      )}
                    >
                      {active && <span className="size-2.5 rounded-full bg-[#222222]" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-foreground">
                        {option.title}
                      </span>
                      <span className="mt-0.5 block text-[12px] font-medium text-[#929292]">
                        {option.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
              {bulkUntilMode === "date" && (
                <div className="pt-1">
                  <Label className="mb-1.5 block text-[12px] font-medium text-[#929292]">
                    Ultimo giorno di blocco
                  </Label>
                  <DatePickerInput
                    value={bulkUntil}
                    onChange={setBulkUntil}
                    placeholder="Scegli la data"
                    // Un blocco "fino a ieri" non esiste: il server lo rifiuta,
                    // il calendario nemmeno lo propone.
                    minDate={new Date()}
                  />
                  <p className="mt-1.5 text-[12px] font-medium text-[#929292]">
                    Il giorno scelto è ancora bloccato: le prenotazioni si riaprono la
                    mattina dopo.
                  </p>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              disabled={bulkSaving}
              onClick={() => setBulkDialogOpen(false)}
            >
              Annulla
            </Button>
            <Button disabled={bulkSaving} onClick={() => void submitBulkBlock()}>
              {bulkSaving
                ? "Applico…"
                : bulkAction === "block"
                  ? `Blocca ${selectedStudents.length} ${selectedStudents.length === 1 ? "allievo" : "allievi"}`
                  : `Riattiva ${selectedStudents.length} ${selectedStudents.length === 1 ? "allievo" : "allievi"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog: crea account allievo ── */}
      <Dialog
        open={createOpen}
        onOpenChange={(next) => {
          setCreateOpen(next);
          if (!next) setCreatedWelcome(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {createdWelcome ? (
            <>
              <DialogTitle className="sr-only">Allievo aggiunto</DialogTitle>
              <DialogDescription className="sr-only">
                {formatStudentName(createdWelcome, studentNameOrder)} entra nell&apos;app da «Primo accesso» con il suo numero.
              </DialogDescription>
              <StudentAddedWelcomeStep
                className="pb-1 pt-4"
                canWrite
                student={createdWelcome}
                onDone={() => {
                  setCreateOpen(false);
                  setCreatedWelcome(null);
                }}
              />
            </>
          ) : (
          <>
          <DialogHeader>
            <DialogTitle>{affiliate ? "Aggiungi allievo" : "Nuovo allievo"}</DialogTitle>
            <DialogDescription>
              {affiliate
                ? "Nome, cognome e telefono. L'allievo viene registrato presso il consorzio con la tua autoscuola e non riceve accesso all'app."
                : createForm.loginMethod === "phone"
                  ? "Bastano nome, cognome e telefono. Email e password le sceglie l'allievo al primo accesso nell'app."
                  : "Crea direttamente l'account: l'allievo accede all'app con email e password scelte qui."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateStudent} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="create-first-name">Nome</Label>
                <Input
                  id="create-first-name"
                  placeholder="Mario"
                  value={createForm.firstName}
                  onChange={(event) => setCreateForm((p) => ({ ...p, firstName: event.target.value }))}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="create-last-name">Cognome</Label>
                <Input
                  id="create-last-name"
                  placeholder="Rossi"
                  value={createForm.lastName}
                  onChange={(event) => setCreateForm((p) => ({ ...p, lastName: event.target.value }))}
                  required
                />
              </div>
            </div>
            {affiliate ? (
              <div className="space-y-2">
                <Label htmlFor="create-phone">Telefono</Label>
                <Input
                  id="create-phone"
                  placeholder="340 11 22 33"
                  value={createForm.phone}
                  onChange={(event) => setCreateForm((p) => ({ ...p, phone: event.target.value }))}
                  required
                />
                <WhatsAppConsentField
                  id="create-whatsapp-consent"
                  checked={createForm.whatsappConsent}
                  onCheckedChange={(next) => setCreateForm((p) => ({ ...p, whatsappConsent: next }))}
                />
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label>Accesso all&apos;app</Label>
                  <SegmentedControl
                    fluid
                    className="flex w-full"
                    value={createForm.loginMethod}
                    onChange={(value) => setCreateForm((p) => ({ ...p, loginMethod: value }))}
                    options={[
                      { value: "phone", label: "Telefono" },
                      { value: "email", label: "Email e password" },
                    ]}
                  />
                </div>
                {createForm.loginMethod === "phone" ? (
                  <div className="space-y-2">
                    <Label htmlFor="create-login-phone">Telefono</Label>
                    <Input
                      id="create-login-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      placeholder="333 123 4567"
                      value={createForm.phone}
                      onChange={(event) => setCreateForm((p) => ({ ...p, phone: event.target.value }))}
                      required
                    />
                    <CreateLoginPhoneHint raw={createForm.phone} />
                    <WhatsAppConsentField
                      id="create-login-whatsapp-consent"
                      checked={createForm.whatsappConsent}
                      onCheckedChange={(next) => setCreateForm((p) => ({ ...p, whatsappConsent: next }))}
                    />
                  </div>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="create-email">Email</Label>
                      <Input
                        id="create-email"
                        type="email"
                        placeholder="allievo@esempio.com"
                        value={createForm.email}
                        onChange={(event) => setCreateForm((p) => ({ ...p, email: event.target.value }))}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="create-password">Password</Label>
                      <Input
                        id="create-password"
                        type="password"
                        placeholder="••••••••"
                        value={createForm.password}
                        onChange={(event) => setCreateForm((p) => ({ ...p, password: event.target.value }))}
                        required
                        minLength={6}
                      />
                    </div>
                  </>
                )}
              </>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Categoria patente</Label>
                <Select
                  value={createForm.licenseCategory}
                  onValueChange={(value) => setCreateForm((p) => ({ ...p, licenseCategory: value }))}
                >
                  <SelectTrigger className="cursor-pointer">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <LicenseCategorySelectItems className="cursor-pointer" />
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Cambio</Label>
                <Select
                  value={createForm.transmission}
                  onValueChange={(value) => setCreateForm((p) => ({ ...p, transmission: value }))}
                >
                  <SelectTrigger className="cursor-pointer">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TRANSMISSIONS.map((t) => (
                      <SelectItem key={t} value={t} className="cursor-pointer">
                        {TRANSMISSION_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {theoryPhaseEnabled && (
              <div className="space-y-2">
                <Label>Fase di partenza</Label>
                <Select
                  value={createForm.studentPhase}
                  onValueChange={(value) =>
                    setCreateForm((p) => ({ ...p, studentPhase: value as "AWAITING" | "TEORIA" | "PRATICA" }))
                  }
                >
                  <SelectTrigger className="cursor-pointer">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="AWAITING" className="cursor-pointer">In attesa</SelectItem>
                    <SelectItem
                      value="TEORIA"
                      className="cursor-pointer"
                      disabled={quizCtx !== null && quizCtx.available <= 0}
                    >
                      Teoria{quizCtx !== null && quizCtx.available <= 0 ? " — posti quiz esauriti" : ""}
                    </SelectItem>
                    <SelectItem value="PRATICA" className="cursor-pointer">Foglio rosa</SelectItem>
                  </SelectContent>
                </Select>
                {quizCtx && (
                  <p className="text-xs text-muted-foreground">
                    Teoria consuma una licenza quiz ({quizCtx.available} disponibil{quizCtx.available === 1 ? "e" : "i"}).
                  </p>
                )}
              </div>
            )}
            {autonomousInstructors.length > 0 && (
              <div className="space-y-2">
                <Label>Istruttore assegnato (facoltativo)</Label>
                <Select
                  value={createForm.assignedInstructorId}
                  onValueChange={(value) => setCreateForm((p) => ({ ...p, assignedInstructorId: value }))}
                >
                  <SelectTrigger className="cursor-pointer">
                    <SelectValue placeholder="Nessun istruttore" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="cursor-pointer">
                      Nessuno (pool generale)
                    </SelectItem>
                    {autonomousInstructors.map((instr) => (
                      <SelectItem key={instr.id} value={instr.id} className="cursor-pointer">
                        {instr.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <DialogFooter>
              <Button type="submit" disabled={createSaving} className="w-full sm:w-auto">
                {createSaving ? (
                  <LoadingDots />
                ) : (
                  <>
                    <UserPlus className="mr-2 h-4 w-4" />
                    {affiliate
                      ? "Aggiungi allievo"
                      : createForm.loginMethod === "phone"
                        ? "Crea allievo"
                        : "Crea account"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
          </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Dialog: chiave di accesso (REG-407) ── */}
      <InviteCodeDialog
        open={inviteCodeOpen}
        onOpenChange={setInviteCodeOpen}
        inviteCode={inviteCode}
        autonomousInstructors={autonomousInstructors}
        copiedCode={copiedCode}
        onCopy={copyCode}
        locationCodes={locationCodes}
      />

      {/* Modalina "Registra esito": stesso componente dell'agenda, affiancato al
          drawer (largo 600) invece che al pannello esame. */}
      {(() => {
        const lesson = register?.lessons?.find((l) => l.id === outcomeLessonId);
        const student = register?.student;
        if (!lesson || !student) return null;
        const rows: ExamOutcomeRow[] = [
          {
            appointmentId: lesson.id,
            studentId: student.id,
            name: formatStudentName(student, studentNameOrder),
            subtitle: register?.licenseCategory
              ? licensePathPhrase(register.licenseCategory, register.transmission)
              : null,
            initials: studentInitials(student, studentNameOrder),
            examReady: Boolean(register?.examReady),
            outcome: asExamOutcome(lesson.examOutcome),
          },
        ];
        return (
          <ExamOutcomePanel
            open
            onClose={() => setOutcomeLessonId(null)}
            subtitle={`Esame del ${new Date(lesson.startsAt).toLocaleDateString("it-IT", { day: "numeric", month: "long" })}`}
            rows={rows}
            searchable={false}
            licenseNumberByStudent={{ [student.id]: register?.licenseNumber ?? null }}
            onRegistered={() => void loadRegister(student.id)}
            className="fixed right-[calc(min(600px,100vw)+14px)] top-[110px] z-[210]"
          />
        );
      })()}

      {/* ── Detail panel ── */}
      <FormerStudentPanel
        userId={formerPanel?.userId ?? null}
        focusAssignName={formerPanel?.assignName ?? false}
        onClose={() => setFormerPanel(null)}
        onChanged={() => void loadFormerStudents()}
      />

      {gestionaleEnabled ? (
        <GiveGoDialog
          students={giveGoStudents ?? []}
          open={giveGoStudents !== null}
          onOpenChange={(next) => {
            if (!next) setGiveGoStudents(null);
          }}
          phasesEnabled={quizCtx?.phasesEnabled ?? ["PRATICA"]}
          // Stessa regola del server (`approvalPhaseFromSettings`): senza
          // Teoria si parte dal Foglio rosa; con «In attesa» si sceglie.
          // Finché le impostazioni non sono arrivate non si indovina.
          forcedPhase={
            !quizCtx
              ? undefined
              : !quizCtx.phasesEnabled.includes("TEORIA")
                ? "PRATICA"
                : quizCtx.signupStartPhase === "AWAITING"
                  ? null
                  : quizCtx.signupStartPhase
          }
          quizSeatsAvailable={quizCtx?.available ?? 0}
          onDone={(doneIds) => {
            setFascicoloTick((tick) => tick + 1);
            void loadTodo();
            void load();
            void refreshQuizCtx();
            // Il via dato dalla scheda aperta: fase e schede si aggiornano lì.
            if (selectedStudentId && doneIds.includes(selectedStudentId)) {
              void refreshRegisterQuietly(selectedStudentId);
            }
          }}
        />
      ) : null}

      <DetailPanel
        open={panelOpen}
        onOpenChange={(next) => {
          if (!next) closeStudentDetail();
        }}
        testId="student-detail-panel"
      >
        <DrawerHeader
          onClose={closeStudentDetail}
          avatar={
            panelHeaderStudent ? (
              <div className="relative">
                <input
                  ref={drawerPhotoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleDrawerPhotoChange}
                />
                {/* Foto e firma sono del servizio attivo: nella vista ridotta
                    l'avatar resta, il caricamento no. Lo scarico della foto
                    sta in «Documenti» (REG-775). */}
                <button
                  type="button"
                  onClick={() => {
                    if (affiliate) return;
                    drawerPhotoInputRef.current?.click();
                  }}
                  className={affiliate ? "block cursor-default" : "block cursor-pointer"}
                  title={affiliate ? undefined : "Modifica foto profilo"}
                >
                  <StudentAvatar
                    student={panelHeaderStudent}
                    size={64}
                    photoUrl={drawerPhotoUrl}
                    nameOrder={studentNameOrder}
                  />
                </button>
                {!affiliate && (
                  <button
                    type="button"
                    aria-label="Modifica foto profilo"
                    onClick={() => drawerPhotoInputRef.current?.click()}
                    className="absolute -bottom-1 -right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-full bg-white shadow-clay-raise-sm transition-transform duration-200 active:scale-[0.94]"
                  >
                    {drawerPhotoUploading ? (
                      <LoadingDots className="min-h-3 scale-75 text-foreground" />
                    ) : (
                      <Camera className="size-3.5 text-foreground" strokeWidth={1.8} />
                    )}
                  </button>
                )}
              </div>
            ) : (
              <Skeleton className="size-16 rounded-full" />
            )
          }
          name={
            panelHeaderStudent
              ? formatStudentName(panelHeaderStudent, studentNameOrder)
              : "Dettaglio allievo"
          }
          // UI v2: niente sottotitolo sotto il nome, patente e fase sono le
          // prime righe del Riepilogo (era una riga doppia).
          status={
            (register?.bookingBlocked ?? selectedStudent?.bookingBlocked) ? (
              <p className="flex items-center gap-1.5 text-[14px] text-[#c13515]">
                <Lock className="size-3.5" strokeWidth={1.8} aria-hidden />
                Prenotazioni bloccate
              </p>
            ) : null
          }
          actions={
            (register || selectedStudent) && !affiliate ? (
              // REG-767: messaggio di benvenuto su WhatsApp, solo titolare e segreteria.
              // UI v2: con i dati della riga della lista compare subito, senza far scendere le schede.
              <StudentWhatsAppButton
                align="start"
                canWrite={company?.role === "admin"}
                student={{
                  phone: register?.student.phone ?? selectedStudent?.phone,
                  firstName: register?.student.firstName ?? selectedStudent?.firstName ?? "",
                  lastName: register?.student.lastName ?? selectedStudent?.lastName ?? "",
                  licenseCategory:
                    activeLicensePath?.licenseCategory ?? register?.licenseCategory ?? selectedStudent?.licenseCategory,
                }}
                onAddPhone={() => {
                  setDrawerTab("summary");
                  startEditPhone();
                }}
              />
            ) : null
          }
          tabs={<DrawerTabs tabs={drawerTabs} value={drawerTab} onChange={setDrawerTab} />}
        />

        <div className={drawerBodyClass}>
          {registerLoading ? (
            <DetailBodySkeleton />
          ) : register ? (
            <>
              {drawerTab === "summary" && renderPanelSummary()}
              {drawerTab === "fascicolo" && gestionaleEnabled && (
                <StudentFascicoloTab
                  studentId={register.student.id}
                  reloadKey={`${register.studentPhase}:${fascicoloTick}`}
                  onGiveGo={({ goNote }) =>
                    setGiveGoStudents([
                      {
                        studentId: register.student.id,
                        name: formatStudentName(register.student, studentNameOrder),
                        firstName: register.student.firstName,
                        lastName: register.student.lastName,
                        phase: register.studentPhase ?? null,
                        goNote,
                      },
                    ])
                  }
                  onChanged={() => void loadTodo()}
                />
              )}
              {drawerTab === "quiz" && (
                <StudentQuizPanel
                  studentId={selectedStudentId}
                  loading={quizDetailLoading}
                  detail={quizDetail}
                  theoryPhaseEnabled={quizCtx === null ? null : theoryPhaseEnabled}
                />
              )}
              {drawerTab === "lessons" && renderPanelLessons()}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Seleziona un allievo per visualizzare il registro guide.
            </p>
          )}
        </div>
      </DetailPanel>

      {register && selectedStudentId && (
        <ChangeStudentPhaseDialog
          open={phaseDialogOpen}
          onOpenChange={setPhaseDialogOpen}
          studentId={selectedStudentId}
          studentName={formatStudentName(register.student, studentNameOrder)}
          currentPhase={register.studentPhase ?? "PRATICA"}
          currentTheoryExamAt={register.theoryExamAt ?? null}
          // Vista ridotta: le fasi sono quelle del CONSORZIO, che non ha la
          // teoria attiva → Foglio rosa e Patentato (stesse del suo drawer).
          phasesEnabled={affiliate ? ["PRATICA"] : quizCtx?.phasesEnabled}
          hasQuizSeat={Boolean(register.quizSeatGrantedAt)}
          quizSeatsAvailable={quizCtx?.available ?? 0}
          save={
            affiliate
              ? ({ studentId, phase }) => setAffiliateStudentPhase({ userId: studentId, phase })
              : undefined
          }
          onSuccess={({ phase, theoryExamAt, grantedSeat }) => {
            void loadTodo();
            setRegister((prev) =>
              prev
                ? {
                    ...prev,
                    studentPhase: phase,
                    theoryExamAt,
                    ...(grantedSeat && { quizSeatGrantedAt: new Date().toISOString() }),
                  }
                : prev,
            );
            setStudents((prev) =>
              prev.map((s) =>
                s.id === selectedStudentId ? { ...s, studentPhase: phase } : s,
              ),
            );
            if (grantedSeat) {
              refreshQuizCtx();
            }
          }}
        />
      )}
      {register && selectedStudentId && (
        <EditStudentLicenseDialog
          open={licenseDialogOpen}
          onOpenChange={setLicenseDialogOpen}
          studentId={selectedStudentId}
          studentName={formatStudentName(register.student, studentNameOrder)}
          currentLicenseCategory={register.licenseCategory ?? null}
          currentTransmission={register.transmission ?? null}
          save={
            affiliate
              ? ({ studentId, licenseCategory, transmission }) =>
                  setAffiliateStudentLicense({ userId: studentId, licenseCategory, transmission })
              : undefined
          }
          onSuccess={({ licenseCategory, transmission }) => {
            setRegister((prev) =>
              prev ? { ...prev, licenseCategory, transmission } : prev,
            );
            setStudents((prev) =>
              prev.map((s) =>
                s.id === selectedStudentId
                  ? { ...s, licenseCategory, transmission }
                  : s,
              ),
            );
          }}
        />
      )}

      {/* REG-458 — «Avvia nuovo percorso». Non è disponibile nella vista ridotta
          della consorziata: lì l'allievo vive nella company del consorzio. */}
      {!affiliate && selectedStudentId && register && (
        <StartNewLicensePathDialog
          open={newPathDialogOpen}
          onOpenChange={setNewPathDialogOpen}
          studentId={selectedStudentId}
          studentName={formatStudentName(register.student, studentNameOrder)}
          currentPath={
            activeLicensePath
              ? {
                  licenseCategory: activeLicensePath.licenseCategory,
                  transmission: activeLicensePath.transmission,
                  startedAt: activeLicensePath.startedAt,
                  licenseNumber: activeLicensePath.licenseNumber,
                }
              : null
          }
          theoryPhaseEnabled={theoryPhaseEnabled}
          onSuccess={() => {
            // Cambia troppo in una volta (percorso, fase, obbligo, storico):
            // si ricarica dal backend invece di indovinare lo stato nuovo.
            void loadRegister(selectedStudentId);
            void load();
          }}
        />
      )}
    </PageWrapper>
  );
}

/** `+393331234567` → `+39 333 123 4567`: come l'allievo vedrà il suo numero di accesso. */
function formatLoginPhone(e164: string): string {
  if (e164.startsWith("+39") && e164.length >= 12) {
    const rest = e164.slice(3);
    return `+39 ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`;
  }
  return e164;
}

/**
 * Sotto il campo telefono: il numero esatto con cui l'allievo entrerà, così la
 * segreteria vede subito se l'ha scritto giusto (o se manca il prefisso estero).
 */
function CreateLoginPhoneHint({ raw }: { raw: string }) {
  const typed = raw.trim();
  const loginPhone = typed ? normalizeLoginPhone(typed) : null;
  if (!typed) {
    return (
      <p className="text-xs text-muted-foreground">
        L&apos;allievo lo scrive in «Primo accesso» nell&apos;app. Per un numero estero aggiungi il prefisso.
      </p>
    );
  }
  if (!loginPhone) {
    return <p className="text-xs text-destructive">Numero non valido: controlla le cifre o aggiungi il prefisso.</p>;
  }
  return (
    <p className="text-xs text-muted-foreground">
      Accederà con <span className="font-medium tabular-nums text-foreground">{formatLoginPhone(loginPhone)}</span>
    </p>
  );
}

/** «9 novembre 2026» — quando l'allievo ha fatto il primo accesso. */
function formatActivationDate(iso: string): string {
  return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}
