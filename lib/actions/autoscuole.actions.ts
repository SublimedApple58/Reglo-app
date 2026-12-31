"use server";

import { theoryLessonEnded } from "@/lib/autoscuole/theory-lesson-ended";
import {
  countStudentWeeklyLessons,
  countsTowardWeeklyLimit,
  exceedsWeeklyLimit,
  formatWeeklyLimit,
  formatWeeklyUsage,
  lessonMinutes,
  weekBoundsRome,
  weeklyLimitCountsGroupLessons,
  weeklyLimitFrom,
} from "@/lib/autoscuole/weekly-lessons";
import { latePaymentOf } from "@/lib/autoscuole/late-payment";
import { CAR_COLOR_KEYS } from "@/lib/autoscuole/road/car-colors";
import { randomUUID } from "crypto";
import { after } from "next/server";
import { z } from "zod";
import { dayNoteKey } from "@/lib/autoscuole/day-notes";
import { displayEmail } from "@/lib/users/placeholder-email";

import { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { staffDisplayNames } from "@/lib/autoscuole/staff-display-name";
import { sendDynamicEmail } from "@/email";
import { formatError } from "@/lib/utils";
import { clampEvaluationScore } from "@/lib/autoscuole/evaluation-sheet";
import {
  groupSeatEvaluations,
  seatOutcomeFields,
  type SeatEvaluation,
} from "@/lib/autoscuole/group-lesson-seat-extras";
import { requireServiceAccess } from "@/lib/service-access";
import { notifyAutoscuolaCaseStatusChange } from "@/lib/autoscuole/communications";
import { BOOKING_SOURCE, staffBookingSource } from "@/lib/autoscuole/booking-source";
import { scheduleStudentBookingNotice } from "@/lib/autoscuole/student-booking-notice";
import { creationNoticeFor } from "@/lib/autoscuole/creation-notice-queue";
import { broadcastWaitlistOffer, buildAvailabilityResolver, getStudentBookingBlockStatus, cancelGroupLessonParticipantAppointment } from "@/lib/actions/autoscuole-availability.actions";
import { sendAutoscuolaPushToUsers } from "@/lib/autoscuole/push";
// REG-604: i testi di guide ed esami e l'unico punto di invio multicanale.
import {
  cancelledText,
  describeWhen,
  hasDefinedTime,
  isExamType,
  locationChangedText,
  movedText,
  examCreatedText,
  examTimeSetText,
} from "@/lib/autoscuole/exam-notifications";
import {
  EVENT_CHANNELS,
  EVENT_CHANNELS_WITH_WHATSAPP,
  notifyAutoscuolaUser,
  notifyAutoscuolaUsers,
  PUSH_ONLY,
} from "@/lib/autoscuole/notify";
import { firstNameFor } from "@/lib/autoscuole/whatsapp-delivery";
import { appointmentBusyInstructorIds } from "@/lib/autoscuole/appointment-busy";
import { fetchGroupLessonBusyRows } from "@/lib/autoscuole/group-lesson-busy";
import {
  isStaffLessonLocationAmbiguous,
  LOCATION_REQUIRED_MESSAGE,
  resolveGroupLessonLocation,
} from "@/lib/autoscuole/locations";
import { getLocationAvailabilityState } from "@/lib/autoscuole/member-locations";
import { assertCanWriteAvailability, isAvailabilityManager } from "@/lib/autoscuole/availability-access";
import {
  getMemberLocationIds,
  setStudentDefaultLocationKeepingInvariant,
} from "@/lib/autoscuole/member-locations";
import {
  applyRangeLocations,
  locatedRangeSchema,
  sanitizeScheduleByDayLocations,
} from "@/lib/autoscuole/range-locations";
import {
  EMPTY_OCCUPANCY,
  buildDeclaredIntervals,
  computeAgendaOccupancy,
  measurementWindow,
  romeNoonDays,
  splitBlocksByNature,
  type AgendaOccupancy,
  type Interval,
} from "@/lib/autoscuole/agenda-occupancy";
import { clampIntervals } from "@/lib/backoffice/agenda-saturation";
import {
  getBookingGovernanceForInstructor,
  isInstructorAppBookingEnabled,
} from "@/lib/autoscuole/booking-governance";
import {
  operationallyCancelAppointment,
  operationallyCancelAppointmentsByResource,
  removeAppointmentFromRecord,
  annulFutureAppointment,
  hardCleanupAppointmentsByStudent,
} from "@/lib/autoscuole/operational-cancellation";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  invalidateAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import { isInstructor, isOwner, isStudent } from "@/lib/autoscuole/roles";
import { findInstructorConflict } from "@/lib/autoscuole/instructor-commitments";
import { endLessonForDeletedBlock, syncLessonFromAgenda } from "@/lib/aula/lesson-session";
import { notifyTheoryLessonMoved, prepareTheoryLessonsCancelled } from "@/lib/autoscuole/theory-lesson-reminders";

/** Lezioni v2: le push di «Annullata» e «Spostata» partono dopo la risposta (la segreteria non le aspetta). */
function sendAfterResponse(label: string, fn: () => Promise<unknown>) {
  const run = () => fn().catch((error) => console.error(`[${label}]`, error));
  try {
    after(run);
  } catch {
    void run();
  }
}
import {
  attendanceOpensAt,
  attendanceWindowOpen,
  formatRomeTime,
  replaceTheoryAttendance,
  THEORY_LESSON_REASON,
} from "@/lib/autoscuole/theory-attendance";
import { theoryReasonChangeError } from "@/lib/autoscuole/theory-lesson-chapters";
import {
  CONCLUDED_INSTRUCTOR_CHANGE_DAYS,
  isConcludedForInstructorChange,
  isWithinConcludedInstructorChangeWindow,
} from "@/lib/autoscuole/concluded-instructor-change";
import { canManageLessonPayments } from "@/lib/autoscuole/lesson-payments";
import {
  loadPaymentHistories,
  toPaymentHistoryEvent,
  type PaymentHistoryEvent,
} from "@/lib/autoscuole/payment-history";
import { LICENSE_CATEGORIES, TRANSMISSIONS, isMotoLicenseCategory, vehicleServesLicense } from "@/lib/autoscuole/license";
import { exceedsMaxLessonDuration, LESSON_TOO_LONG_MESSAGE } from "@/lib/autoscuole/lesson-duration";
import {
  EXAM_OUTCOMES,
  asExamOutcome,
  examAttemptNumbers,
  isForwardPhase,
  pinkSheetExpiry,
  type ExamOutcome,
  canRecordExamOutcome,
  normalizeLicenseNumber,
  phaseAfterExamOutcome,
} from "@/lib/autoscuole/exam-outcome";
import {
  closeActivePath,
  ensureActivePath,
  syncMemberMirror,
  updateOpenPath,
} from "@/lib/autoscuole/license-path-writes";
import {
  F1_CASE_STATUSES,
  ensureCaseForPath,
  findCurrentCase,
  isCaseStatus,
  pickActiveCase,
  pickCurrentCase,
} from "@/lib/autoscuole/cases";
import { syncLateAfterChange } from "@/lib/autoscuole/late-notifications";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";
import { isGestionaleEnabled } from "@/lib/autoscuole/gestionale";
import { DOSSIER_GATE_PENDING, approveDossier } from "@/lib/autoscuole/fascicolo/gate";
import { loadEffectiveDossierGate } from "@/lib/autoscuole/fascicolo/existing-students-server";
import {
  licensesObtainedBeforeCurrent,
  openPath,
  pathForDate,
} from "@/lib/autoscuole/license-paths";
import { FOLLOW_CAR_CATEGORY, parseFollowCarRulesFromLimits, type FollowCarRules } from "@/lib/autoscuole/follow-car";
import { MOTO_LESSON_TYPES } from "@/lib/autoscuole/moto-lesson-type";
import {
  assignMotoForStudent,
  assignMotosToStudents,
  eligibleForMotoGroup,
  groupMotoFollowCarRequired,
  instructorCanUseVehicle,
  validateMotoGroupSetup,
  MOTO_GROUP_SETUP_MESSAGES,
  planMotoChange,
  MOTO_CHANGE_MESSAGES,
  type MotoSeat,
  type FleetVehicle,
} from "@/lib/autoscuole/group-moto";
import { findFreeGroupFollowCar, NO_FREE_FOLLOW_CAR_MESSAGE } from "@/lib/autoscuole/group-follow-assign";
import {
  buildAppointmentVehicleRows,
  reconcileAppointmentVehicles,
  resolveVehicleOwnerOnUpdate,
} from "@/lib/autoscuole/appointment-vehicles";
import {
  asSentence,
  busyVehicleIds,
  describeConflict,
  pickConflictingVehicle,
  type ConflictReason,
  type ReservedVehicle,
  type ReservedVehicleRole,
} from "@/lib/autoscuole/conflict-reason";
import {
  buildReservedVehicles,
  effectiveEntryNotes,
  effectiveFollowVehicleId,
  findGroupContainerConflict,
  scanEntryConflicts,
} from "@/lib/autoscuole/conflict-scan";
import { listFreeFollowCarsForSlots } from "@/lib/autoscuole/free-follow-cars";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import {
  createLessonBufferBlock,
  lacksRoomForLessonBuffer,
  resolveLessonBufferMinutes,
} from "@/lib/autoscuole/lesson-buffer";
import { parseInstructorSettings } from "@/lib/autoscuole/instructor-clusters";
import { generateInviteCode } from "@/lib/company/invite-code";
import { isSignupCodeTaken } from "@/lib/autoscuole/invite-codes";
import { notifyStudentPhaseChange } from "@/lib/autoscuole/student-phase-notifications";
import {
  processAutoscuolaAppointmentSettlementNow,
  adjustStudentLessonCredits,
  getAutoscuolaPaymentAppointmentLogs,
  getAutoscuolaPaymentsAppointments,
  getAutoscuolaPaymentsOverview,
  getAutoscuolaPaymentConfig,
  getStudentLessonCredits,
  getGroupLessonPrice,
  getGroupLessonPenaltySnapshot,
  prepareAppointmentPaymentSnapshot,
  refundLessonCreditIfEligible,
  applyLessonCreditToExistingAppointment,
  consumeLessonCreditIfAvailable,
  refundAppointmentCredit,
  syncAppointmentCreditToDuration,
  checkLessonCredits,
  lessonCreditsStaffTitle,
  lessonCreditsTitle,
} from "@/lib/autoscuole/payments";
import {
  creditCost,
  formatCredits,
  formatUnpaid,
  parseLessonCreditUnit,
  refundAmount,
  type UnpaidTotals,
} from "@/lib/autoscuole/lesson-credit-unit";
import { generateAndUploadReceipt } from "@/lib/autoscuole/receipt";
import {
  isCompanyManualMode,
  isLessonUnpaid,
  readAutoBlockSettings,
  reconcileUnpaidAutoBlock,
  getStudentsUnpaidTotals,
  type MemberBlockState,
} from "@/lib/autoscuole/unpaid-auto-block";
import { resolveStudentBookingPause } from "@/lib/autoscuole/student-booking-pause";
import {
  blockUntilDateToInstant,
  bookingBlockStops,
  isBookingBlockExpired,
  type BookingInitiator,
} from "@/lib/autoscuole/booking-block";
import { releaseExpiredManualBlocks } from "@/lib/autoscuole/booking-block-expiry";
import { examinersSchema, normalizeExaminers } from "@/lib/autoscuole/exam-examiners";
import {
  LESSON_ALL_ALLOWED_TYPES,
  getCompatibleLessonTypesForInterval,
  getLessonPolicyTypeLabel,
  getStudentLessonPolicyCoverage,
  isLessonAllowedType,
  isLessonPolicyType,
  isLessonTypeAllowedForInterval,
  isLessonTypesAllowedForInterval,
  validateLessonTypes,
  normalizeLessonType as normalizeLessonTypeFromPolicy,
  parseLessonPolicyFromLimits,
  normalizeBookingSlotDurations,
} from "@/lib/autoscuole/lesson-policy";
import {
  mandatoryLessonIds,
  studentDrivingProgress,
  type StudentDrivingProgress,
} from "@/lib/autoscuole/mandatory-lessons";
import { ROLE_FORBIDDEN_MESSAGE, isOwnerMember, isStaffMember } from "@/lib/autoscuole/access";
import { syncCaseExamDatesFor } from "@/lib/autoscuole/case-exam-sync";
import { studentExamsOverview } from "@/lib/autoscuole/student-exams";
import { notifyExamFailed } from "@/lib/autoscuole/exam-result-notifications";
import { isTheoryEnabled, normalizeCompanyServices } from "@/lib/services";
import { ownerHoursInstructorsWhere } from "@/lib/autoscuole/instructor-hours-scope";
import {
  ANY_EXAM_TYPES,
  DRIVING_EXAM_TYPE,
  THEORY_EXAM_TYPE,
  EXAM_KINDS,
  examKindOf,
  examTypeFor,
  isAnyExam,
  isDrivingExam,
  isTheoryExam,
  type ExamKind,
} from "@/lib/autoscuole/exam-kind";

const createStudentSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional().or(z.literal("")),
  status: z.string().optional(),
  notes: z.string().optional(),
});

const createCaseSchema = z.object({
  studentId: z.string().uuid(),
  category: z.string().optional(),
  // REG-847, modulo «Gestionale» acceso: solo gli stati del fascicolo
  // (`F1_CASE_STATUSES`), controllati in `createAutoscuolaCase`.
  status: z.string().optional(),
  theoryExamAt: z.string().optional(),
  drivingExamAt: z.string().optional(),
  pinkSheetExpiresAt: z.string().optional(),
  medicalExpiresAt: z.string().optional(),
});

const createAppointmentSchema = z.object({
  studentId: z.string().uuid(),
  caseId: z.string().uuid().optional().nullable(),
  type: z.string().optional(),
  types: z.array(z.string()).optional(),
  startsAt: z.string().min(1),
  endsAt: z.string().optional().nullable(),
  status: z.string().optional(),
  instructorId: z.string().uuid(),
  vehicleId: z.string().uuid().optional().nullable(),
  // Follow car (auto al seguito) for moto lessons, when the school requires it.
  followVehicleId: z.string().uuid().optional().nullable(),
  // Extra moto vehicles a moto guida may occupy beyond the primary one. Stored as
  // additional role="primary" join rows; not auto-assigned (manual add only).
  extraMotoVehicleIds: z.array(z.string().uuid()).optional(),
  // Tipo strutturato di una guida moto: birilli (area chiusa) vs strada.
  // Opzionale, solo per le guide moto (ignorato per le altre).
  motoLessonType: z.enum(MOTO_LESSON_TYPES).nullable().optional(),
  locationId: z.string().uuid().optional().nullable(),
  /** REG-725: flussi senza campo Luogo (Road «Avvia guida»): niente obbligo di scelta. */
  locationOptional: z.boolean().optional(),
  notes: z.string().optional(),
  skipWeeklyLimitCheck: z.boolean().optional(),
  skipConflictCheck: z.boolean().optional(),
  // Owner/instructor may knowingly log a lesson in the past (dopo conferma
  // esplicita lato client). Senza il flag il blocco resta attivo.
  allowPast: z.boolean().optional(),
  // REG-484: lo staff ha confermato "Non avrai tempo per una pausa" e vuole
  // procedere lo stesso. Senza il flag l'azione si ferma e chiede conferma.
  confirmNoBuffer: z.boolean().optional(),
  // REG-784: lo staff ha confermato di prenotare per un allievo senza crediti
  // sufficienti (la guida nasce «da pagare»).
  confirmLessonCredits: z.boolean().optional(),
});

const updateCaseStatusSchema = z.object({
  caseId: z.string().uuid(),
  // REG-847, modulo acceso: solo gli stati di `CASE_STATUSES` (controllo nell'azione).
  status: z.string().min(1),
});

const cancelAppointmentSchema = z.object({
  appointmentId: z.string().uuid(),
});

const deleteAppointmentSchema = z.object({
  appointmentId: z.string().uuid(),
});

const rescheduleAppointmentSchema = z.object({
  appointmentId: z.string().uuid(),
  startsAt: z.string().min(1),
  endsAt: z.string().optional().nullable(),
  /** Agenda v3, «Avvisa … con una notifica»: false = l'allievo non riceve niente (l'istruttore sì, come oggi). */
  notifyStudent: z.boolean().optional(),
  /**
   * Agenda v3: la guida trascinata nella colonna di un altro istruttore cambia
   * orario E istruttore in un colpo solo. I controlli (sovrapposizioni, blocchi,
   * slot) si fanno sul nuovo istruttore. Assente = resta quello di prima.
   */
  instructorId: z.string().uuid().optional(),
});

const RESCHEDULE_ALLOWED_STATUSES = new Set([
  "scheduled",
  "confirmed",
  "proposal",
]);

const ALLOWED_STATUS_TRANSITIONS = [
  "scheduled",
  "confirmed",
  "proposal",
  "checked_in",
  "no_show",
  "completed",
  "cancelled",
] as const;

const updateAppointmentStatusSchema = z.object({
  appointmentId: z.string().uuid(),
  status: z.enum(ALLOWED_STATUS_TRANSITIONS),
  lessonType: z.string().min(1).optional(),
  lessonTypes: z.array(z.string()).optional(),
  /** REG-830: l'istruttore ha confermato «questa guida non l'hai fatta tu». */
  confirmOtherInstructor: z.boolean().optional(),
});

const updateAppointmentDetailsSchema = z.object({
  appointmentId: z.string().uuid(),
  /** REG-830: come sopra; su una guida altrui valgono solo nota, tipo e pagellino. */
  confirmOtherInstructor: z.boolean().optional(),
  lessonType: z.string().optional(),
  lessonTypes: z.array(z.string()).optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  /**
   * Pagellino di valutazione (REG-443): un punteggio per voce, salvato nella
   * stessa richiesta dei dettagli guida così l'istruttore fa un solo "Salva".
   * Array vuoto = azzera i punteggi di questa guida.
   *
   * `notApplicable: true` = voce non valutabile SU QUESTA GUIDA: la riga si
   * salva comunque (senza punteggio) così lo storico distingue "escluso
   * apposta" da "voce aggiunta al pagellino dopo la guida".
   */
  evaluations: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        score: z.number().int().min(1).max(10).nullable().optional(),
        notApplicable: z.boolean().optional(),
      }),
    )
    .optional(),
  notes: z.string().nullable().optional(),
  locationId: z.string().uuid().nullable().optional(),
  /**
   * Reassign the appointment to a different company vehicle (or null to
   * unassign). Verified to belong to the company and be active. Vehicles are
   * company resources, so no per-instructor ownership check.
   */
  vehicleId: z.string().uuid().nullable().optional(),
  /**
   * Follow car (auto al seguito) for a moto lesson — the second reserved
   * vehicle. null clears it. Reconciled into the AutoscuolaAppointmentVehicle
   * join (role="follow") alongside the primary. Must differ from the primary
   * and belong to the company.
   */
  followVehicleId: z.string().uuid().nullable().optional(),
  /**
   * Extra moto vehicles occupied by a moto guida beyond the primary one. The
   * full set replaces the current extra motos (reconciled as role="primary" join
   * rows). Each must belong to the company, be a moto and differ from the primary.
   */
  extraMotoVehicleIds: z.array(z.string().uuid()).optional(),
  /**
   * Tipo strutturato di una guida moto: "birilli" (area chiusa, coni) vs
   * "strada". null lo azzera. Solo per le guide moto — le altre lo ignorano.
   */
  motoLessonType: z.enum(MOTO_LESSON_TYPES).nullable().optional(),
  /**
   * New instructor for the appointment (cluster-level reassignment).
   * Verified against availability: no overlapping appointments, no manual
   * block-slot, no company holiday on that day. The vehicle stays attached
   * and the student's assignedInstructorId is NOT touched (single-lesson
   * override, not a permanent reassignment).
   */
  instructorId: z.string().uuid().optional(),
  /**
   * Nuova durata della guida in minuti (endsAt = startsAt + durationMin). A
   * differenza del reschedule, lo start non cambia: modificare solo la durata è
   * consentito anche sulle guide passate (record fix) e agli istruttori. Se la
   * durata cresce su una guida futura, si ri-controllano i conflitti veicolo/
   * istruttore sull'intervallo esteso.
   */
  durationMin: z.number().int().positive().max(600).optional(),
});

const checkInstructorAvailabilitySchema = z.object({
  instructorId: z.string().uuid(),
  startsAt: z.string(),
  endsAt: z.string(),
  /** Exclude this appointment from overlap detection (the one being edited). */
  excludeAppointmentId: z.string().uuid().optional(),
});

const checkStudentSlotCancellationSchema = z.object({
  studentId: z.string().uuid(),
  startsAt: z.string(),
});

const createInstructorSchema = z.object({
  userId: z.string().uuid(),
  name: z.string().min(1).optional(),
  phone: z.string().optional(),
});

const createVehicleSchema = z.object({
  name: z.string().min(1),
  plate: z.string().optional(),
  licenseCategory: z.enum(LICENSE_CATEGORIES).optional(),
  transmission: z.enum(TRANSMISSIONS).optional(),
  // Usage mode at creation (optional). Exclusive owner, or an explicit shared
  // pool; omitting both leaves the vehicle "open to all" (the default).
  assignedInstructorId: z.string().uuid().nullable().optional(),
  poolInstructorIds: z.array(z.string().uuid()).optional(),
  followsInstructorAvailability: z.boolean().optional(),
});

const clusterStudentBookingExceptionsSchema = z.object({
  enabled: z.boolean(),
  slotFill: z.boolean(),
  groupSeats: z.boolean(),
  lastMinute: z.boolean(),
  lastMinuteHours: z.number().int().min(1).max(168),
});

const instructorSettingsSchema = z.object({
  bookingSlotDurations: z.array(z.number().int().min(30).max(120)).optional(),
  roundedHoursOnly: z.boolean().optional(),
  appBookingActors: z.enum(["students", "instructors", "both"]).optional(),
  // REG-426: per-license-path override of "chi prenota" on the instructor cluster.
  appBookingActorsByPath: z.object({
    moto: z.enum(["students", "instructors", "both"]).optional(),
    auto: z.enum(["students", "instructors", "both"]).optional(),
    pro: z.enum(["students", "instructors", "both"]).optional(),
  }).optional(),
  // Prenotazione allievi «solo eccezioni» del gruppo (assente = eredita).
  // Va nello schema: il web rimpiazza tutto il JSON e zod scarta le chiavi ignote.
  studentBookingExceptions: clusterStudentBookingExceptionsSchema.optional(),
  studentBookingExceptionsByPath: z.object({
    moto: clusterStudentBookingExceptionsSchema.optional(),
    auto: clusterStudentBookingExceptionsSchema.optional(),
    pro: clusterStudentBookingExceptionsSchema.optional(),
  }).optional(),
  instructorBookingMode: z.enum(["manual_full", "manual_engine"]).optional(),
  studentBookingMode: z.enum(["engine", "free_choice"]).optional(),
  swapEnabled: z.boolean().optional(),
  studentCancellationEnabled: z.boolean().optional(),
  swapNotifyMode: z.enum(["all", "available_only"]).optional(),
  bookingCutoffEnabled: z.boolean().optional(),
  bookingCutoffTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  weeklyBookingLimitEnabled: z.boolean().optional(),
  weeklyBookingLimit: z.number().int().min(1).max(50).optional(),
  emptySlotNotificationEnabled: z.boolean().optional(),
  emptySlotNotificationTarget: z.enum(["all", "availability_matching"]).optional(),
  emptySlotNotificationTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).optional(),
  restrictedTimeRangeEnabled: z.boolean().optional(),
  restrictedTimeRangeStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  restrictedTimeRangeEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  weeklyAbsenceEnabled: z.boolean().optional(),
  workingHoursStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  workingHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  availabilityMode: z.enum(["default", "publication"]).optional(),
}).optional();

const updateInstructorSchema = z.object({
  instructorId: z.string().uuid(),
  name: z.string().min(1).optional(),
  phone: z.string().optional().nullable(),
  status: z.string().optional(),
  userId: z.string().uuid().optional(),
  autonomousMode: z.boolean().optional(),
  // Display color (hex). Null = back to automatic palette.
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  settings: instructorSettingsSchema,
  assignStudentIds: z.array(z.string().uuid()).optional(),
  // Piano 014: nome e cognome separati per le esercitazioni sul Portale (WSDL: max 35).
  firstName: z.string().trim().max(35).nullable().optional(),
  lastName: z.string().trim().max(35).nullable().optional(),
});

const updateVehicleSchema = z.object({
  vehicleId: z.string().uuid(),
  name: z.string().min(1).optional(),
  plate: z.string().optional().nullable(),
  // active | inactive | maintenance.
  status: z.string().optional(),
  // Exclusive owner: null clears it, a uuid reserves the vehicle to that
  // instructor (an instructor may own several). Omitting leaves it untouched.
  assignedInstructorId: z.string().uuid().nullable().optional(),
  // Explicit shared pool (the instructors allowed to draw from this vehicle).
  // [] clears the pool (→ open to all); omitting leaves it untouched.
  poolInstructorIds: z.array(z.string().uuid()).optional(),
  followsInstructorAvailability: z.boolean().optional(),
  // License category + transmission this vehicle serves (Vehicles module).
  licenseCategory: z.enum(LICENSE_CATEGORIES).optional(),
  transmission: z.enum(TRANSMISSIONS).optional(),
  // Colore carrozzeria per Reglo Road (REG-638): null = tinta dell'istruttore.
  color: z.enum(CAR_COLOR_KEYS).nullable().optional(),
  // Piano 014: scadenze (AAAA-MM-GG), null = toglie.
  insuranceExpiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  revisionExpiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

const adjustStudentLessonCreditsSchema = z.object({
  studentId: z.string().uuid(),
  delta: z.number().int().refine((value) => value !== 0, {
    message: "Delta crediti non valido.",
  }),
  reason: z.enum(["manual_grant", "manual_revoke"]),
  /** REG-783: unità in cui il titolare ha scritto `delta` (minuti se a tempo). */
  unit: z.enum(["lessons", "minutes"]).optional(),
});

const importStudentsSchema = z.object({
  rows: z.array(
    z.object({
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      email: z.string().optional(),
      phone: z.string().optional(),
      status: z.string().optional(),
      notes: z.string().optional(),
    }),
  ),
});

const ensureAutoscuolaRole = (
  membership: { role: string; autoscuolaRole: string | null },
  allowed: string[],
) => {
  if (membership.role === "admin") return;
  const expanded = new Set(allowed);
  if (expanded.has("INSTRUCTOR") || expanded.has("OWNER")) {
    expanded.add("INSTRUCTOR_OWNER");
  }
  if (!membership.autoscuolaRole || !expanded.has(membership.autoscuolaRole)) {
    throw new Error("Operazione non consentita.");
  }
};

const canManageStudentCredits = (membership: {
  role: string;
  autoscuolaRole: string | null;
}) =>
  membership.role === "admin" ||
  isOwner(membership.autoscuolaRole);

const getOwnInstructorProfile = async (companyId: string, userId: string) =>
  prisma.autoscuolaInstructor.findFirst({
    where: {
      companyId,
      userId,
      status: { not: "inactive" },
    },
    select: { id: true },
  });

const LESSON_TYPE_OPTIONS = LESSON_ALL_ALLOWED_TYPES;
const LESSON_TYPE_SET = new Set<string>(LESSON_TYPE_OPTIONS);
const INSTRUCTOR_ALLOWED_STATUSES = new Set(["checked_in", "no_show"]);
const DRIVING_LESSON_EXCLUDED_TYPES = new Set<string>(ANY_EXAM_TYPES);
const OPERATIONAL_CANCELLABLE_STATUSES = [
  "scheduled",
  "confirmed",
  "checked_in",
] as const;

const normalizeStatus = (value: string) => value.trim().toLowerCase();
const normalizeLessonType = (value: string | null | undefined) =>
  normalizeLessonTypeFromPolicy(value);
const normalizeOptionalFilter = (value: string | null | undefined) => {
  const normalized = (value ?? "").trim().toLowerCase();
  if (!normalized || normalized === "all") return null;
  return normalized;
};
const toValidDate = (value: string | Date | null | undefined) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const isDrivingLessonType = (value: string | null | undefined) => {
  const normalized = normalizeLessonType(value);
  if (!normalized) return false;
  return !DRIVING_LESSON_EXCLUDED_TYPES.has(normalized);
};

const computeAppointmentEnd = (appointment: {
  startsAt: Date;
  endsAt: Date | null;
}) => appointment.endsAt ?? new Date(appointment.startsAt.getTime() + 30 * 60 * 1000);

const getInstructorWindowOpenTimeLabel = (startsAt: Date) =>
  new Date(startsAt.getTime() - 10 * 60 * 1000).toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Rome",
  });

const normalizeText = (value: string | null | undefined) => (value ?? "").trim();
const normalizeEmail = (value: string | null | undefined) =>
  normalizeText(value).toLowerCase();

const getLessonPolicyForCompany = async (companyId: string) => {
  const service = await prisma.companyService.findFirst({
    where: { companyId, serviceKey: "AUTOSCUOLE" },
    select: { limits: true },
  });
  return parseLessonPolicyFromLimits((service?.limits ?? {}) as Record<string, unknown>);
};

const formatLessonTypesList = (types: string[]) =>
  types.length
    ? types.map((type) => getLessonPolicyTypeLabel(type)).join(", ")
    : "nessun tipo disponibile";

const notifyStudentAppointmentCancelled = async ({
  companyId,
  actorUserId,
  appointment,
  cancellationKind,
  actorRole,
}: {
  companyId: string;
  actorUserId: string;
  appointment: {
    id: string;
    studentId: string;
    startsAt: Date;
    /** REG-604: senza questo il testo non sa se può scrivere l'orario. */
    endsAt: Date | null;
    /** REG-604: "guida" o "esame" cambia nome, titolo e riga finale. */
    type: string | null;
    instructorId: string | null;
  };
  cancellationKind: "manual_cancel" | "permanent_cancel";
  actorRole: "instructor" | "owner" | "admin";
}) => {
  if (actorUserId === appointment.studentId) return;

  const [studentUser, instructor] = await Promise.all([
    prisma.user.findUnique({
      where: { id: appointment.studentId },
      // `name` serve alla variabile `nome` del template WhatsApp.
      select: { name: true, email: true, phone: true },
    }),
    appointment.instructorId
      ? prisma.autoscuolaInstructor.findFirst({
          where: { id: appointment.instructorId, companyId },
          select: { name: true },
        })
      : Promise.resolve(null),
  ]);

  // Students in manual_full clusters cannot book from the app — omit the CTA.
  // Sugli esami la CTA non si calcola nemmeno: l'esame non se lo prenota
  // l'allievo, qualunque sia il cluster.
  const isExam = isExamType(appointment.type);
  let guideCta: string | undefined;
  if (!isExam) {
    const { isStudentInManualFullCluster } = await import("@/lib/autoscuole/instructor-clusters");
    const manualFull = await isStudentInManualFullCluster(companyId, appointment.studentId);
    guideCta = manualFull
      ? "L'istruttore ti contatterà per riprogrammarla."
      : "Prenota una nuova guida dall'app quando vuoi.";
  }

  const { title, body } = cancelledText(appointment, {
    actorRole,
    instructorName: instructor?.name ?? null,
    guideCta,
    permanent: cancellationKind === "permanent_cancel",
  });

  const cancelled = describeWhen(appointment);

  await notifyAutoscuolaUser({
    companyId,
    kind: "appointment_cancelled",
    audience: "student",
    supports: EVENT_CHANNELS_WITH_WHATSAPP,
    recipient: {
      userId: appointment.studentId,
      email: studentUser?.email,
      phone: studentUser?.phone,
    },
    whatsapp: {
      values: {
        nome: firstNameFor(studentUser ?? {}),
        appuntamento: `${cancelled.subject} di ${cancelled.when}`,
      },
    },
    title,
    body,
    appointmentId: appointment.id,
    data: {
      appointmentId: appointment.id,
      startsAt: appointment.startsAt.toISOString(),
      // REG-604: l'inbox mobile ricostruisce il sottotitolo da qui, non dal
      // testo. Senza questi due campi renderizzerebbe "00:00".
      isExam,
      timeSet: hasDefinedTime(appointment),
    },
  });
};

const formatAutoscuolaSlotLabel = (when: Date) => {
  const dateLabel = when.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Rome",
  });
  const timeLabel = when.toLocaleTimeString("it-IT", {
    timeZone: "Europe/Rome",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${dateLabel} alle ${timeLabel}`;
};

const notifyAppointmentRescheduled = async ({
  companyId,
  actorUserId,
  actorRole,
  appointment,
  oldStartsAt,
  oldEndsAt,
  notifyStudent = true,
}: {
  companyId: string;
  actorUserId: string;
  actorRole: "instructor" | "owner" | "admin";
  /** Agenda v3, «Avvisa … con una notifica» spento: tace solo verso l'allievo. */
  notifyStudent?: boolean;
  appointment: {
    id: string;
    studentId: string;
    startsAt: Date;
    endsAt: Date | null;
    type: string | null;
    instructorId: string | null;
  };
  oldStartsAt: Date;
  /** REG-604: serve a distinguere "spostato" da "orario appena definito". */
  oldEndsAt: Date | null;
}) => {
  const [studentUser, instructor] = await Promise.all([
    prisma.user.findUnique({
      where: { id: appointment.studentId },
      // `name` serve alla variabile `nome` del template WhatsApp.
      select: { name: true, email: true, phone: true },
    }),
    appointment.instructorId
      ? prisma.autoscuolaInstructor.findFirst({
          where: { id: appointment.instructorId, companyId },
          select: { id: true, name: true, userId: true },
        })
      : Promise.resolve(null),
  ]);

  const text = movedText(
    { type: appointment.type, startsAt: oldStartsAt, endsAt: oldEndsAt },
    appointment,
    { actorRole, instructorName: instructor?.name ?? null },
  );

  // Reschedule is informational (not a booking invitation), so we always
  // notify the student — even in manual_full clusters.
  const shouldNotifyStudent = notifyStudent && actorUserId !== appointment.studentId;

  // `null` = le due etichette coincidono (cambiata solo la durata, o esame
  // senza orario rimasto nello stesso giorno): mandare "spostato dal 14 al 14"
  // sarebbe peggio del silenzio.
  if (shouldNotifyStudent && text) {
    // Non si chiamano `before`/`after`: `after` è l'import di `next/server`
    // usato in questo file, e ombreggiarlo qui dentro è un tranello.
    const fromWhen = describeWhen({
      type: appointment.type,
      startsAt: oldStartsAt,
      endsAt: oldEndsAt,
    });
    const toWhen = describeWhen(appointment);
    await notifyAutoscuolaUser({
      companyId,
      kind: "appointment_rescheduled",
      audience: "student",
      supports: EVENT_CHANNELS_WITH_WHATSAPP,
      recipient: {
        userId: appointment.studentId,
        email: studentUser?.email,
        phone: studentUser?.phone,
      },
      whatsapp: {
        values: {
          nome: firstNameFor(studentUser ?? {}),
          appuntamento: toWhen.subject,
          prima: fromWhen.when,
          adesso: toWhen.when,
        },
      },
      title: text.title,
      body: text.body,
      appointmentId: appointment.id,
      data: {
        appointmentId: appointment.id,
        startsAt: appointment.startsAt.toISOString(),
        oldStartsAt: oldStartsAt.toISOString(),
        isExam: isExamType(appointment.type),
        timeSet: hasDefinedTime(appointment),
      },
    });
  }

  // Notify the instructor only when the segreteria/owner moved the lesson.
  if (
    (actorRole === "owner" || actorRole === "admin") &&
    instructor?.userId &&
    instructor.userId !== actorUserId &&
    text
  ) {
    const which = isExamType(appointment.type) ? "Un esame" : "Una guida";
    const from = describeWhen({ type: appointment.type, startsAt: oldStartsAt, endsAt: oldEndsAt });
    const to = describeWhen(appointment);
    const instructorUser = await prisma.user.findUnique({
      where: { id: instructor.userId },
      select: { email: true },
    });
    // REG-771: la riga «Guida spostata» degli Istruttori, non quella degli
    // allievi. `kind` resta `appointment_rescheduled`: è quello che legge il
    // mobile per la campanella. Niente WhatsApp: nessun modello per gli
    // istruttori.
    await notifyAutoscuolaUser({
      companyId,
      kind: "appointment_rescheduled",
      channelKey: "appointment_rescheduled_instructor",
      audience: "instructor",
      recipient: { userId: instructor.userId, email: instructorUser?.email },
      supports: EVENT_CHANNELS,
      title: text.title,
      body: `${which} è stato spostato dal ${from.when} al ${to.when}.`,
      appointmentId: appointment.id,
      data: {
        appointmentId: appointment.id,
        startsAt: appointment.startsAt.toISOString(),
        oldStartsAt: oldStartsAt.toISOString(),
        isExam: isExamType(appointment.type),
        timeSet: hasDefinedTime(appointment),
      },
    });
  }
};

const invalidateAgendaAndPaymentsCache = async (companyId: string) => {
  // passa di qui ogni annullo, presenza e decisione: le tardive in campanella seguono
  syncLateAfterChange(companyId);
  await invalidateAutoscuoleCache({
    companyId,
    segments: [
      AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
      AUTOSCUOLE_CACHE_SEGMENTS.PAYMENTS,
    ],
  });
};

const parseNameParts = (name: string | null, email: string) => {
  const cleanName = normalizeText(name).replace(/\s+/g, " ");
  if (cleanName) {
    const [firstName, ...rest] = cleanName.split(" ");
    const lastName = rest.join(" ").trim();
    return {
      firstName: firstName || "Allievo",
      lastName: lastName || "Reglo",
    };
  }

  const localPart = email.split("@")[0] || "allievo";
  return {
    firstName: localPart.slice(0, 1).toUpperCase() + localPart.slice(1),
    lastName: "Reglo",
  };
};

const matchesStudentQuery = (
  student: {
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
  },
  query?: string,
) => {
  const term = normalizeText(query).toLowerCase();
  if (!term) return true;
  return (
    normalizeText(student.firstName).toLowerCase().includes(term) ||
    normalizeText(student.lastName).toLowerCase().includes(term) ||
    normalizeText(student.email).toLowerCase().includes(term) ||
    normalizeText(student.phone).toLowerCase().includes(term)
  );
};

type UserSnapshot = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  /** Allievi creati col telefono: numero di accesso e attivazione (primo accesso). */
  loginPhone?: string | null;
  profileCompletedAt?: Date | null;
};

const toStudentProfile = (
  user: UserSnapshot,
  createdAt: Date,
  neverAccessedSet?: Set<string>,
) => {
  // Le email segnaposto (allievi senza indirizzo vero) non si mostrano: "—".
  const email = normalizeEmail(displayEmail(user.email));
  const nameParts = parseNameParts(user.name, email);
  return {
    id: user.id,
    firstName: nameParts.firstName,
    lastName: nameParts.lastName,
    email: email || null,
    phone: user.phone ?? null,
    status: "active",
    createdAt,
    // Solo per gli allievi creati col telefono: il titolare vede se hanno già
    // fatto il «Primo accesso» nell'app (lib/auth/first-access.ts).
    ...(user.loginPhone
      ? {
          loginPhone: user.loginPhone,
          activatedAt: user.profileCompletedAt ? user.profileCompletedAt.toISOString() : null,
        }
      : {}),
    // Present only when the caller resolved it (agenda directory + students list).
    ...(neverAccessedSet ? { neverAccessed: neverAccessedSet.has(user.id) } : {}),
  };
};

const STUDENT_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  loginPhone: true,
  profileCompletedAt: true,
} as const;

/**
 * Set of userIds that have NEVER accessed the mobile app — no `MobileAccessToken`
 * (minted on every mobile login/signup/invite-accept) AND no `MobilePushDevice`
 * (created on first app open with push registration). The presence of either row
 * proves the account was used at least once; the absence of both is our best
 * "never accessed" signal. Lets the web app flag students whose owner-created
 * account is still unused (they get no in-app reminders). Batched over the given
 * ids, mirroring how `buildAppointmentGridFlags` batches its lookups.
 */
async function buildNeverAccessedUserIds(userIds: string[]): Promise<Set<string>> {
  const ids = Array.from(new Set(userIds));
  if (ids.length === 0) return new Set<string>();
  const [tokens, devices] = await Promise.all([
    prisma.mobileAccessToken.findMany({
      where: { userId: { in: ids } },
      select: { userId: true },
      distinct: ["userId"],
    }),
    prisma.mobilePushDevice.findMany({
      where: { userId: { in: ids } },
      select: { userId: true },
      distinct: ["userId"],
    }),
  ]);
  const accessed = new Set<string>();
  for (const t of tokens) accessed.add(t.userId);
  for (const d of devices) accessed.add(d.userId);
  return new Set(ids.filter((id) => !accessed.has(id)));
}

const listDirectoryStudents = async (companyId: string) => {
  const members = await prisma.companyMember.findMany({
    where: {
      companyId,
      autoscuolaRole: "STUDENT",
    },
    include: {
      user: { select: STUDENT_USER_SELECT },
      // Luogo di default (REG-392): serve anche il NOME, non solo l'id — il
      // form di prenotazione mobile mostra la label del Luogo da questo campo.
      defaultLocation: { select: { id: true, name: true } },
      // Autoscuola consorziata dell'allievo: i picker dell'agenda consorzio
      // filtrano la lista allievi per autoscuola. Null per le company normali.
      consorzioSchool: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const neverAccessed = await buildNeverAccessedUserIds(
    members.map((member) => member.user.id),
  );

  // REG-458 — lo storico dei percorsi serve all'agenda per colorare una guida
  // con la patente che l'allievo stava facendo ALLORA, invece che con quella di
  // adesso (prima, cambiare percorso ricolorava all'indietro tutto lo storico).
  //
  // Viaggia **solo per chi ha piu' di un percorso**: l'agenda e' un percorso
  // caldo, e per tutti gli altri — cioe' oggi per tutti — la patente corrente
  // basta e il payload non cresce di un byte.
  const allPaths = await prisma.autoscuolaLicensePath.findMany({
    where: { companyId, studentId: { in: members.map((m) => m.userId) } },
    select: {
      studentId: true,
      licenseCategory: true,
      transmission: true,
      startedAt: true,
    },
    orderBy: { startedAt: "asc" },
  });
  const historyByStudent = new Map<
    string,
    { licenseCategory: string | null; transmission: string | null; startedAt: string }[]
  >();
  for (const path of allPaths) {
    const current = historyByStudent.get(path.studentId) ?? [];
    current.push({
      licenseCategory: path.licenseCategory,
      transmission: path.transmission,
      startedAt: path.startedAt.toISOString(),
    });
    historyByStudent.set(path.studentId, current);
  }

  // Luoghi dell'allievo (REG-705): assenti = tutti i luoghi.
  const memberLocations = await getMemberLocationIds(
    companyId,
    members.map((m) => m.userId),
  );

  return members.map((member) => ({
    ...toStudentProfile(member.user, member.createdAt, neverAccessed),
    assignedInstructorId: member.assignedInstructorId ?? null,
    // Pursued license path — surfaced so the booking pickers can show a badge
    // and validate vehicle⇄student eligibility (moto hierarchy).
    licenseCategory: member.licenseCategory ?? null,
    transmission: member.transmission ?? null,
    // Fase + flag "pronto esame": il picker esame differenzia i PRATICA pronti.
    studentPhase: member.studentPhase,
    examReady: member.examReady,
    examReadyAt: member.examReadyAt ? member.examReadyAt.toISOString() : null,
    // Numero di patente: serve alla modalina "Registra esito" aperta
    // dall'agenda, per rivedere quello già inserito invece di un campo vuoto.
    licenseNumber: member.licenseNumber ?? null,
    // Luogo di default (REG-392): id + NOME → prefill del campo Luogo (label
    // inclusa) alla selezione dell'allievo nel form di prenotazione.
    defaultLocationId: member.defaultLocationId ?? null,
    defaultLocationName: member.defaultLocation?.name ?? null,
    locationIds: memberLocations.get(member.userId) ?? [],
    consorzioSchoolId: member.consorzioSchoolId ?? null,
    consorzioSchoolName: member.consorzioSchool?.name ?? null,
    // Presente solo con piu' di un percorso alle spalle (vedi sopra).
    licenseHistory:
      (historyByStudent.get(member.userId)?.length ?? 0) > 1
        ? historyByStudent.get(member.userId)
        : undefined,
  }));
};

const buildStudentSearchWhere = (companyId: string, search?: string) => {
  const term = (search ?? "").trim();
  return {
    companyId,
    autoscuolaRole: "STUDENT" as const,
    ...(term
      ? {
          user: {
            OR: [
              { name: { contains: term, mode: "insensitive" as const } },
              { email: { contains: term, mode: "insensitive" as const } },
              { phone: { contains: term } },
            ],
          },
        }
      : {}),
  };
};

/**
 * REG-717: `inviteCode` (codice di invito personale dell'istruttore, REG-451)
 * esce solo quando lo chiede il titolare: la lista la leggono anche allievi e
 * istruttori dall'app (Home allievo, gestione guide), che non devono avere i
 * codici di tutti. L'istruttore legge il proprio da `instructor-settings`.
 */
const listAutoscuolaInstructorsReadOnly = async (
  companyId: string,
  { withInviteCode = false }: { withInviteCode?: boolean } = {},
) =>
  prisma.autoscuolaInstructor.findMany({
    omit: { inviteCode: !withInviteCode },
    where: {
      companyId,
      userId: { not: null },
      user: {
        companyMembers: {
          some: { companyId, autoscuolaRole: { in: ["INSTRUCTOR", "INSTRUCTOR_OWNER"] } },
        },
      },
    },
    include: {
      _count: { select: { assignedStudents: true } },
    },
    orderBy: { name: "asc" },
  });

const listAutoscuolaVehiclesReadOnly = async (companyId: string) =>
  prisma.autoscuolaVehicle.findMany({
    where: { companyId },
    orderBy: { name: "asc" },
    include: { poolMembers: { select: { instructorId: true } } },
  });

const mapCaseStudent = (student: UserSnapshot | null) => {
  // Studentless exam placeholder (an esame created before its participants are
  // known). Surface a synthetic "Esame" pseudo-student so downstream renderers
  // never dereference a null student; consumers detect it via the `exam-empty`
  // id prefix. See materializeExamSlot.
  if (!student) {
    return {
      id: "exam-empty",
      firstName: "Esame",
      lastName: "",
      email: null,
      phone: null,
    };
  }
  const email = normalizeEmail(student.email);
  const nameParts = parseNameParts(student.name, email);
  return {
    id: student.id,
    firstName: nameParts.firstName,
    lastName: nameParts.lastName,
    email: email || null,
    phone: student.phone ?? null,
  };
};

/**
 * REG-784 — crediti obbligatori: l'allievo che prenota da sé riceve
 * `LESSON_CREDITS_REQUIRED`; lo staff `LESSON_CREDITS_CONFIRM` finché non
 * conferma (`confirmLessonCredits`). Null = si può procedere.
 */
async function lessonCreditsGate({
  companyId,
  studentId,
  cost,
  isStudentActor,
  confirmed,
  lessonsCount = 1,
}: {
  companyId: string;
  studentId: string;
  cost: number;
  isStudentActor: boolean;
  confirmed: boolean;
  lessonsCount?: number;
}) {
  if (!isStudentActor && confirmed) return null;
  const check = await checkLessonCredits({ companyId, studentId, cost });
  if (check.enough) return null;
  if (isStudentActor) {
    return {
      success: false as const,
      code: "LESSON_CREDITS_REQUIRED" as const,
      message: `${lessonCreditsTitle(check)}. Ricarica in segreteria e prenoti.`,
      lessonCreditsData: { ...check, title: lessonCreditsTitle(check) },
    };
  }
  const student = await prisma.user.findUnique({ where: { id: studentId }, select: { name: true } });
  const firstName = student?.name?.trim().split(/\s+/)[0] ?? null;
  const title = lessonCreditsStaffTitle(check, firstName);
  return {
    success: false as const,
    code: "LESSON_CREDITS_CONFIRM" as const,
    // Il titolo va nell'avviso, il messaggio è la riga sotto.
    title,
    message: lessonsCount > 1 ? "Le guide resteranno da pagare." : "La guida resterà da pagare.",
    lessonCreditsData: { ...check, title },
  };
}

export async function getAutoscuolaOverview() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const now = new Date();
    const inSevenDays = new Date(now);
    inSevenDays.setDate(inSevenDays.getDate() + 7);

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(todayStart.getTime() + 86_400_000);

    const [
      studentsCount,
      todayAppointmentsCount,
      upcomingAppointmentsCount,
      activeInstructorsCount,
    ] = await Promise.all([
      prisma.companyMember.count({
        where: {
          companyId,
          autoscuolaRole: "STUDENT",
        },
      }),
      prisma.autoscuolaAppointment.count({
        where: {
          companyId,
          startsAt: { gte: todayStart, lt: todayEnd },
          status: { notIn: ["cancelled"] },
        },
      }),
      prisma.autoscuolaAppointment.count({
        where: {
          companyId,
          startsAt: { gte: now, lte: inSevenDays },
          status: { notIn: ["cancelled"] },
        },
      }),
      prisma.autoscuolaInstructor.count({
        where: {
          companyId,
          status: "active",
          userId: { not: null },
          user: {
            companyMembers: {
              some: { companyId, autoscuolaRole: { in: ["INSTRUCTOR", "INSTRUCTOR_OWNER"] } },
            },
          },
        },
      }),
    ]);

    return {
      success: true,
      data: {
        studentsCount,
        todayAppointmentsCount,
        upcomingAppointmentsCount,
        activeInstructorsCount,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * REG-623 — dati del riquadro "guida annullata": chi l'ha annullata (con il
 * ruolo, perché sull'appuntamento c'è solo l'id) e l'eventuale offerta del
 * posto partita con l'annullamento. Solo per le annullate dall'allievo o dalla
 * segreteria: due query in tutto, qualunque sia la settimana.
 */
async function buildAgendaCancellationInfo(
  companyId: string,
  appointments: Array<{
    id: string;
    status: string;
    studentId: string | null;
    slotId: string | null;
    cancelledAt: Date | null;
    cancelledByUserId: string | null;
    cancellationKind: string | null;
  }>,
) {
  const result = new Map<
    string,
    {
      cancelledBy: { name: string | null; role: "student" | "owner" | "instructor" | "staff" } | null;
      slotFillOffer: { sentAt: Date; expiresAt: Date; declined: number } | null;
    }
  >();
  const cancelled = appointments.filter(
    (a) =>
      a.status === "cancelled" &&
      (a.cancellationKind === "manual_cancel" || a.cancellationKind === "operational_cancel"),
  );
  if (!cancelled.length) return result;

  const actorIds = [
    ...new Set(
      cancelled
        .filter((a) => a.cancelledByUserId && a.cancelledByUserId !== a.studentId)
        .map((a) => a.cancelledByUserId as string),
    ),
  ];
  const slotIds = [...new Set(cancelled.map((a) => a.slotId).filter(Boolean) as string[])];
  const [members, offers] = await Promise.all([
    actorIds.length
      ? prisma.companyMember.findMany({
          where: { companyId, userId: { in: actorIds } },
          select: { userId: true, autoscuolaRole: true, user: { select: { name: true } } },
        })
      : Promise.resolve([]),
    slotIds.length
      ? prisma.autoscuolaWaitlistOffer.findMany({
          where: { companyId, slotId: { in: slotIds } },
          select: {
            slotId: true,
            sentAt: true,
            expiresAt: true,
            responses: { where: { status: "declined" }, select: { id: true } },
          },
          orderBy: { sentAt: "desc" },
        })
      : Promise.resolve([]),
  ]);
  const memberById = new Map(members.map((m) => [m.userId, m]));

  for (const a of cancelled) {
    let cancelledBy: { name: string | null; role: "student" | "owner" | "instructor" | "staff" } | null = null;
    if (a.cancelledByUserId && a.cancelledByUserId === a.studentId) {
      cancelledBy = { name: null, role: "student" };
    } else if (a.cancelledByUserId) {
      const member = memberById.get(a.cancelledByUserId);
      const role = member?.autoscuolaRole;
      cancelledBy = {
        name: member?.user.name ?? null,
        role:
          role === "OWNER" || role === "INSTRUCTOR_OWNER"
            ? "owner"
            : role === "INSTRUCTOR"
              ? "instructor"
              : "staff",
      };
    }
    // L'offerta è quella partita con QUESTO annullamento (stesso slot, dopo).
    const offer =
      a.slotId && a.cancelledAt
        ? offers.find(
            (o) => o.slotId === a.slotId && o.sentAt.getTime() >= a.cancelledAt!.getTime() - 60_000,
          ) ?? null
        : null;
    result.set(a.id, {
      cancelledBy,
      slotFillOffer: offer
        ? { sentAt: offer.sentAt, expiresAt: offer.expiresAt, declined: offer.responses.length }
        : null,
    });
  }
  return result;
}

export async function getAutoscuolaAgendaBootstrapAction(input: {
  from: string | Date;
  to: string | Date;
  instructorId?: string | null;
  vehicleId?: string | null;
  status?: string | null;
  type?: string | null;
  limit?: number | null;
}, options?: { companyId?: string }) {
  try {
    // REG-822: `options.companyId` arriva solo da codice server già autorizzato
    // (rotta bootstrap, KPI). Chiamata diretta come server action = solo staff.
    let companyId = options?.companyId;
    if (!companyId) {
      const { membership } = await requireServiceAccess("AUTOSCUOLE");
      if (!isStaffMember(membership)) {
        return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
      }
      companyId = membership.companyId;
    }
    const from = toValidDate(input.from);
    const to = toValidDate(input.to);
    if (!from || !to || to <= from) {
      return { success: false, message: "Intervallo agenda non valido." };
    }

    const normalizedStatus = normalizeOptionalFilter(input.status);
    const normalizedType = normalizeOptionalFilter(input.type);
    const limit =
      typeof input.limit === "number" && Number.isFinite(input.limit)
        ? Math.max(1, Math.min(600, Math.trunc(input.limit)))
        : 500;

    // Extended exam visibility for instructors:
    // - Non-autonomous instructor: sees ALL company exams
    // - Autonomous instructor: sees exams where they are the accompanying instructor
    //   OR where at least one involved student is in their cluster
    let examVisibilityClause: Prisma.AutoscuolaAppointmentWhereInput | null = null;
    if (input.instructorId) {
      const instructorRecord = await prisma.autoscuolaInstructor.findFirst({
        where: { id: input.instructorId, companyId },
        select: { id: true, autonomousMode: true },
      });
      if (instructorRecord) {
        if (instructorRecord.autonomousMode) {
          const clusterMembers = await prisma.companyMember.findMany({
            where: {
              companyId,
              autoscuolaRole: "STUDENT",
              assignedInstructorId: instructorRecord.id,
            },
            select: { userId: true },
          });
          const clusterStudentIds = clusterMembers.map((m) => m.userId);
          examVisibilityClause = {
            type: { in: [...ANY_EXAM_TYPES] },
            OR: [
              { instructorId: instructorRecord.id },
              // REG-585: anche gli esami in cui è istruttore aggiunto.
              { coInstructors: { some: { instructorId: instructorRecord.id } } },
              ...(clusterStudentIds.length
                ? [{ studentId: { in: clusterStudentIds } }]
                : []),
            ],
          };
        } else {
          // Non-autonomous: see all exams
          examVisibilityClause = { type: { in: [...ANY_EXAM_TYPES] } };
        }
      }
    }

    const baseWhere: Prisma.AutoscuolaAppointmentWhereInput = {
      companyId,
      startsAt: { gte: from, lt: to },
      ...(input.vehicleId ? { vehicleId: input.vehicleId } : {}),
      ...(normalizedStatus ? { status: normalizedStatus } : {}),
      ...(normalizedType ? { type: normalizedType } : {}),
    };
    // REG-585: "le mie guide" ora include quelle condivise con me da un collega.
    // È questo OR che le fa comparire in agenda all'istruttore aggiunto, sia sul
    // web sia sul mobile (che legge da questa stessa bootstrap).
    const minePredicate: Prisma.AutoscuolaAppointmentWhereInput[] = input.instructorId
      ? [
          { instructorId: input.instructorId },
          { coInstructors: { some: { instructorId: input.instructorId } } },
        ]
      : [];
    const appointmentsWhere: Prisma.AutoscuolaAppointmentWhereInput =
      input.instructorId && examVisibilityClause
        ? { ...baseWhere, OR: [...minePredicate, examVisibilityClause] }
        : input.instructorId
          ? { ...baseWhere, OR: minePredicate }
          : baseWhere;

    const [appointments, students, instructors, vehicles, instructorBlocks, holidays, agendaLimits, lastInstructorRows, lastVehicleByStudentRows, lastVehicleByInstructorRows, dayNotes] = await Promise.all([
      prisma.autoscuolaAppointment.findMany({
        where: appointmentsWhere,
        select: {
          id: true,
          companyId: true,
          studentId: true,
          caseId: true,
          slotId: true,
          type: true,
          types: true,
          rating: true,
          // Pagellino (REG-443): il dialog "Modifica guida" dell'agenda lo
          // compila, quindi i punteggi già dati devono arrivare col bootstrap.
          evaluations: {
            select: {
              score: true,
              notApplicable: true,
              item: { select: { id: true, label: true, scaleMax: true, position: true } },
            },
            orderBy: { item: { position: "asc" } },
          },
          notes: true,
          status: true,
          startsAt: true,
          endsAt: true,
          instructorId: true,
          vehicleId: true,
          locationId: true,
          groupLessonId: true,
          motoLessonType: true,
          // REG-638 Road libero: il blocco della guida nata da Road porta il segno «Road».
          bookingSource: true,
          // Economia dell'annullamento (REG-587): senza questi campi il dialogo
          // "Annulla guida" dell'agenda vedeva `penaltyCutoffAt` sempre null e
          // quindi NESSUN annullamento risultava tardivo — il ramo con la scelta
          // su credito/penale era irraggiungibile dall'agenda (funzionava solo
          // dal dettaglio allievo, che legge dal registro guide).
          penaltyCutoffAt: true,
          penaltyAmount: true,
          creditApplied: true,
          paymentRequired: true,
          // REG-585: istruttori aggiuntivi dell'esame. Viaggiano appiattiti come
          // `coInstructors: [{id, name}]` così agenda web e mobile possono
          // mettere la guida anche nella colonna del collega.
          coInstructors: { select: { instructor: { select: { id: true, name: true } } } },
          // Esito esame: il pannello di gestione lo mostra sulla riga dell'iscritto
          // e la modalina "Registra esito" ci si apre sopra. Viaggia con ...rest.
          examOutcome: true,
          // REG-640: esaminatori esterni, mostrati e modificati nel pannello esame.
          examiners: true,
          cancellationKind: true,
          cancellationReason: true,
          replacedByAppointmentId: true,
          // REG-623: il blocco "guida annullata" e il suo riquadro informazioni.
          cancelledAt: true,
          cancelledByUserId: true,
          lateCancellationAction: true,
          creditRefundedAt: true,
          agendaDismissedAt: true,
          // REG-624: la rotta bootstrap la lascia solo all'ufficio sul web.
          agendaNote: true,
          createdAt: true,
          updatedAt: true,
          student: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          instructor: {
            select: {
              id: true,
              name: true,
            },
          },
          vehicle: {
            select: {
              id: true,
              name: true,
              transmission: true,
              licenseCategory: true,
            },
          },
          // All reserved vehicles. Mapped below into `followVehicle` (the
          // role="follow" car) and `extraMotoVehicles` (extra role="primary"
          // motos beyond the representative `vehicleId`) for agenda rendering.
          appointmentVehicles: {
            select: {
              role: true,
              vehicleId: true,
              vehicle: {
                select: {
                  id: true,
                  name: true,
                  transmission: true,
                  licenseCategory: true,
                },
              },
            },
          },
          location: {
            select: {
              id: true,
              companyId: true,
              name: true,
              address: true,
              latitude: true,
              longitude: true,
              placeId: true,
              isDefault: true,
              isPrecise: true,
            },
          },
        },
        orderBy: { startsAt: "asc" },
        take: limit,
      }),
      listDirectoryStudents(companyId),
      listAutoscuolaInstructorsReadOnly(companyId),
      listAutoscuolaVehiclesReadOnly(companyId),
      prisma.autoscuolaInstructorBlock.findMany({
        where: {
          companyId,
          startsAt: { lt: to },
          endsAt: { gt: from },
          ...(input.instructorId ? { instructorId: input.instructorId } : {}),
        },
        select: {
          id: true,
          companyId: true,
          instructorId: true,
          startsAt: true,
          endsAt: true,
          reason: true,
          description: true,
          recurrenceGroupId: true,
          // REG-1006: argomento e quanti presenti, per il blocco in agenda.
          chapter: { select: { id: true, chapterNumber: true, description: true } },
          // Lezioni v2 (07-A): quanti hanno detto «ci sarò».
          _count: { select: { attendance: { where: { status: "present" } }, rsvps: true } },
          // Lezione passata → in agenda niente «ci sarò» (Tiziano 29/12/2026).
          aulaStartedAt: true,
          aulaEndedAt: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { startsAt: "asc" },
      }),
      prisma.autoscuolaHoliday.findMany({
        where: {
          companyId,
          date: { gte: from, lte: to },
        },
        select: {
          date: true,
          label: true,
        },
        orderBy: { date: "asc" },
      }),
      getCachedCompanyServiceLimits(companyId),
      // Ultimo istruttore con cui ogni allievo ha GIÀ guidato: preseleziona
      // l'istruttore nel form di creazione quando l'allievo non ne ha uno
      // assegnato. DISTINCT ON + indice su studentId: una riga per allievo.
      prisma.$queryRaw<Array<{ studentId: string; instructorId: string }>>`
        SELECT DISTINCT ON ("studentId") "studentId", "instructorId"
        FROM "AutoscuolaAppointment"
        WHERE "companyId" = ${companyId}::uuid
          AND "instructorId" IS NOT NULL
          AND "status" <> 'cancelled'
          AND "startsAt" <= NOW()
        ORDER BY "studentId", "startsAt" DESC
      `,
      // REG-586: ultimo veicolo DAVVERO usato, per allievo e per istruttore →
      // precompila il campo Veicolo nel form di creazione guida. Query separate
      // da quella qui sopra perché filtrano `vehicleId IS NOT NULL`: l'ultima
      // guida di un allievo può essere senza veicolo (scuola con i veicoli
      // spenti, esame), e in quel caso vogliamo comunque il veicolo precedente.
      // Entrambe coperte dagli indici [companyId, studentId, startsAt] e
      // [companyId, instructorId, startsAt].
      prisma.$queryRaw<Array<{ studentId: string; vehicleId: string }>>`
        SELECT DISTINCT ON ("studentId") "studentId", "vehicleId"
        FROM "AutoscuolaAppointment"
        WHERE "companyId" = ${companyId}::uuid
          AND "vehicleId" IS NOT NULL
          AND "status" <> 'cancelled'
          AND "startsAt" <= NOW()
        ORDER BY "studentId", "startsAt" DESC
      `,
      prisma.$queryRaw<Array<{ instructorId: string; vehicleId: string }>>`
        SELECT DISTINCT ON ("instructorId") "instructorId", "vehicleId"
        FROM "AutoscuolaAppointment"
        WHERE "companyId" = ${companyId}::uuid
          AND "instructorId" IS NOT NULL
          AND "vehicleId" IS NOT NULL
          AND "status" <> 'cancelled'
          AND "startsAt" <= NOW()
        ORDER BY "instructorId", "startsAt" DESC
      `,
      // REG-632: note del giorno. Solo per l'ufficio: la rotta bootstrap le
      // toglie agli altri dopo la cache (withOfficeNotes).
      prisma.autoscuolaDayNote.findMany({
        where: { companyId, date: { gte: from, lte: to } },
        select: { date: true, text: true },
        orderBy: { date: "asc" },
      }),
    ]);
    const agendaVehiclesEnabled =
      (agendaLimits as Record<string, unknown>).vehiclesEnabled !== false;
    const agendaGroupLessonsEnabled =
      (agendaLimits as Record<string, unknown>).groupLessonsEnabled === true;
    const agendaFollowCarRules = parseFollowCarRulesFromLimits(
      agendaLimits as Record<string, unknown>,
    );
    // Agenda v3: durate della «Nuova guida» = quelle prenotabili dell'autoscuola,
    // o dell'istruttore in gestione autonoma (stessa cascata di
    // resolveEffectiveBookingSettings). Lista vuota = non configurate.
    const agendaBookingDurations = {
      company: normalizeBookingSlotDurations(
        (agendaLimits as Record<string, unknown>).bookingSlotDurations,
        [],
      ),
      byInstructor: Object.fromEntries(
        instructors.flatMap((ins) => {
          if (!ins.autonomousMode) return [];
          const own = parseInstructorSettings(ins.settings).bookingSlotDurations;
          return own?.length ? [[ins.id, own] as const] : [];
        }),
      ) as Record<string, number[]>,
    };

    // Grid color flags (mandatoryLesson / examNextDay) — same annotation as
    // getAutoscuolaAppointmentsFiltered; the mobile grid reads agenda data
    // from THIS bootstrap, so they must be present here too.
    // Both derivations below depend ONLY on `appointments`, not on each other —
    // run them in one parallel wave instead of two sequential awaits.
    const agendaGlIds = [
      ...new Set(appointments.map((a) => a.groupLessonId).filter(Boolean) as string[]),
    ];
    const [gridFlags, agendaGlInfo, cancellationInfo] = await Promise.all([
      buildAppointmentGridFlags(companyId, appointments),
      // Group lesson capacity + kind per row: agenda consumers need the REAL
      // capacity (mobile seat dots) and the kind ("standard"|"moto") for the
      // dedicated moto-group colour.
      agendaGlIds.length
        ? prisma.autoscuolaGroupLesson
            .findMany({
              where: { id: { in: agendaGlIds } },
              select: { id: true, capacity: true, kind: true, motoLessonType: true },
            })
            .then((rows) => new Map(rows.map((g) => [g.id, g])))
        : Promise.resolve(new Map<string, { id: string; capacity: number; kind: string; motoLessonType: string | null }>()),
      buildAgendaCancellationInfo(companyId, appointments),
    ]);

    const mappedAppointments = appointments.map((appointment) => {
      const { appointmentVehicles, evaluations, ...rest } = appointment;
      // Auto al seguito: the role="follow" join's vehicle (null when none).
      // Ternary (not `?? null`) so the type stays nullable under the project's
      // non-strict index access, matching the gl-empty placeholder below.
      const followRow = appointmentVehicles.find((v) => v.role === "follow");
      const followVehicle = followRow ? followRow.vehicle : null;
      // Extra motos: role="primary" rows beyond the representative vehicleId.
      const extraMotoVehicles = appointmentVehicles
        .filter((v) => v.role === "primary" && v.vehicleId !== rest.vehicleId)
        .map((v) => v.vehicle);
      const { coInstructors, ...restNoCo } = rest;
      return {
        ...restNoCo,
        // REG-585: appiattito a [{id, name}] come `instructor`.
        coInstructors: (coInstructors ?? []).map((row) => row.instructor),
        // Decimal → number: passa da JSON (route API), e una stringa qui romperebbe
        // il `formatEuro` del dialogo di annullamento.
        penaltyAmount: rest.penaltyAmount != null ? Number(rest.penaltyAmount) : null,
        // Pagellino (REG-443) appiattito per il client: il dialog "Modifica
        // guida" lo mostra e lo compila.
        evaluations: (evaluations ?? []).map((e) => ({
          itemId: e.item.id,
          label: e.item.label,
          scaleMax: e.item.scaleMax,
          score: e.score,
          notApplicable: e.notApplicable,
        })),
        case: null,
        // Unique id per empty-exam placeholder (mirrors the gl-empty convention)
        // so the client can key/track it and the exam panel can filter it out.
        student: appointment.student
          ? mapCaseStudent(appointment.student)
          : { id: `exam-empty:${appointment.id}`, firstName: "Esame", lastName: "", email: null, phone: null },
        followVehicle,
        extraMotoVehicles,
        ...(gridFlags.get(appointment.id) ?? {}),
        groupLessonCapacity: appointment.groupLessonId
          ? agendaGlInfo.get(appointment.groupLessonId)?.capacity ?? null
          : null,
        groupLessonKind: appointment.groupLessonId
          ? agendaGlInfo.get(appointment.groupLessonId)?.kind ?? null
          : null,
        // Container-level moto lesson type (birilli/strada) for the agenda badge
        // on group-moto cards — the per-appointment motoLessonType stays null on
        // group seats (only individual lessons set it).
        groupLessonMotoType: appointment.groupLessonId
          ? agendaGlInfo.get(appointment.groupLessonId)?.motoLessonType ?? null
          : null,
        // REG-623: chi ha annullato e l'offerta del posto, solo sulle annullate.
        ...(cancellationInfo.get(appointment.id) ?? {}),
      };
    });

    // Empty group lessons (0 active participants) have no appointment rows, so
    // they'd be invisible in the agenda — and thus un-manageable / un-cancellable,
    // leaving their student invites orphaned. Synthesize ONE placeholder row per
    // empty, still-scheduled group lesson (id `gl-empty:<glId>`). Consumers
    // (web `regularAppointments`, mobile `weeklyAgenda`/`timelineItems`) treat a
    // `gl-empty:` row as 0 participants. Skip when filters exclude group lessons.
    const wantsGroupLessons =
      agendaGroupLessonsEnabled &&
      (!normalizedType || normalizedType === "group_lesson") &&
      (!normalizedStatus || normalizedStatus === "scheduled");
    if (wantsGroupLessons) {
      const emptyGroupLessons = await prisma.autoscuolaGroupLesson.findMany({
        where: {
          companyId,
          status: "scheduled",
          startsAt: { gte: from, lt: to },
          // REG-585: anche i gruppi in cui l'istruttore è aggiunto.
          ...(input.instructorId
            ? {
                OR: [
                  { instructorId: input.instructorId },
                  { coInstructors: { some: { instructorId: input.instructorId } } },
                ],
              }
            : {}),
          ...(input.vehicleId ? { vehicleId: input.vehicleId } : {}),
          appointments: { none: { status: { in: GROUP_LESSON_ACTIVE_STATUSES } } },
        },
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          notes: true,
          capacity: true,
          kind: true,
          motoLessonType: true,
          instructorId: true,
          vehicleId: true,
          locationId: true,
          instructor: { select: { id: true, name: true } },
          // REG-585: istruttori aggiuntivi del gruppo.
          coInstructors: { select: { instructor: { select: { id: true, name: true } } } },
          vehicle: { select: { id: true, name: true, transmission: true } },
          location: {
            select: {
              id: true,
              companyId: true,
              name: true,
              address: true,
              latitude: true,
              longitude: true,
              placeId: true,
              isDefault: true,
              isPrecise: true,
            },
          },
        },
        orderBy: { startsAt: "asc" },
      });
      for (const gl of emptyGroupLessons) {
        mappedAppointments.push({
          id: `gl-empty:${gl.id}`,
          companyId,
          studentId: "",
          caseId: null,
          slotId: null,
          type: "group_lesson",
          types: [],
          rating: null,
          // Economia annullamento (REG-587): un container di gruppo vuoto non
          // ha nulla in ballo — e comunque i gruppi hanno un flusso dedicato.
          penaltyCutoffAt: null,
          penaltyAmount: null,
          creditApplied: false,
          paymentRequired: false,
          // REG-585: il container porta i suoi istruttori aggiuntivi.
          coInstructors: gl.coInstructors.map((row) => row.instructor),
          evaluations: [],
          notes: gl.notes,
          status: "scheduled",
          startsAt: gl.startsAt,
          endsAt: gl.endsAt,
          instructorId: gl.instructorId,
          vehicleId: gl.vehicleId,
          // Il luogo del container: senza posti occupati non c'è nessuna riga
          // vera da cui leggerlo, ma la guida un luogo ce l'ha (REG-409).
          locationId: gl.locationId,
          groupLessonId: gl.id,
          motoLessonType: null,
          bookingSource: BOOKING_SOURCE.groupLesson,
          // Una guida di gruppo vuota non è un esame: nessun esito, mai.
          examOutcome: null,
          examiners: [],
          cancellationKind: null,
          cancellationReason: null,
          replacedByAppointmentId: null,
          cancelledAt: null,
          cancelledByUserId: null,
          lateCancellationAction: null,
          creditRefundedAt: null,
          agendaDismissedAt: null,
          agendaNote: null,
          createdAt: gl.startsAt,
          updatedAt: gl.startsAt,
          case: null,
          student: { id: `gl-empty:${gl.id}`, firstName: "Guida di gruppo", lastName: "", email: null, phone: null },
          instructor: gl.instructor,
          vehicle: gl.vehicle,
          followVehicle: null,
          extraMotoVehicles: [],
          location: gl.location,
          groupLessonCapacity: gl.capacity,
          groupLessonKind: gl.kind,
          groupLessonMotoType: gl.motoLessonType,
        } as (typeof mappedAppointments)[number]);
      }
    }

    const lastInstructorByStudent = new Map(
      lastInstructorRows.map((row) => [row.studentId, row.instructorId]),
    );
    const lastVehicleByStudent = new Map(
      lastVehicleByStudentRows.map((row) => [row.studentId, row.vehicleId]),
    );

    return {
      success: true,
      data: {
        appointments: mappedAppointments,
        students: students.map((student) => ({
          ...student,
          lastInstructorId: lastInstructorByStudent.get(student.id) ?? null,
          lastVehicleId: lastVehicleByStudent.get(student.id) ?? null,
        })),
        instructors,
        // Surface poolInstructorIds (from the poolMembers relation) so the web
        // agenda can filter vehicle pickers to what each instructor may use,
        // matching the mobile manage-lesson flow.
        vehicles: vehicles.map(({ poolMembers, ...v }) => ({
          ...v,
          poolInstructorIds: poolMembers.map((m) => m.instructorId),
        })),
        // REG-586: ultimo veicolo usato da ciascun istruttore (vedi sopra).
        lastVehicleByInstructor: lastVehicleByInstructorRows.map((row) => ({
          instructorId: row.instructorId,
          vehicleId: row.vehicleId,
        })),
        vehiclesEnabled: agendaVehiclesEnabled,
        groupLessonsEnabled: agendaGroupLessonsEnabled,
        followCarRules: agendaFollowCarRules,
        bookingDurations: agendaBookingDurations,
        // REG-1006: argomento (capitolo) appiattito + presenti confermati della lezione teorica.
        instructorBlocks: instructorBlocks.map(({ chapter, _count, aulaStartedAt, aulaEndedAt, ...b }) => ({
          ...b,
          ended: b.reason === "theory_lesson" ? theoryLessonEnded({ endsAt: b.endsAt, aulaStartedAt, aulaEndedAt }) : undefined,
          chapterId: chapter?.id ?? null,
          chapter: chapter ? { id: chapter.id, chapterNumber: chapter.chapterNumber, title: chapter.description } : null,
          presentCount: _count.attendance,
          goingCount: _count.rsvps,
        })),
        holidays: holidays.map((h) => ({
          date: h.date.toISOString(),
          label: h.label,
        })),
        dayNotes: dayNotes.map((n) => ({ date: dayNoteKey(n.date), text: n.text })),
        meta: {
          from,
          to,
          generatedAt: new Date(),
          count: mappedAppointments.length,
        },
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * Fascia di disponibilità per l'agenda. `locationName` (REG-705) c'è solo con
 * «Disponibilità per luogo» effettiva: stringa = luogo della fascia, `null` =
 * fascia senza luogo (vale per tutti i luoghi). A funzione spenta la chiave
 * manca e la risposta è identica a prima.
 */
export type AgendaAvailabilityRange = {
  startMinutes: number;
  endMinutes: number;
  locationName?: string | null;
  /** REG-717, come `locationName`: luogo della fascia (`null` = tutti). */
  locationId?: string | null;
  /** REG-717: la stessa fascia (stessi orari) c'è nella settimana tipo di quel giorno. */
  inWeekly?: boolean;
};

export async function getInstructorAvailabilityForAgenda(input: {
  from: string;
  to: string;
}): Promise<{
  success: boolean;
  data?: Array<{
    instructorId: string;
    instructorName: string;
    days: Record<string, AgendaAvailabilityRange[]>;
  }>;
  message?: string;
}> {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    const fromDate = toValidDate(input.from);
    const toDate = toValidDate(input.to);
    if (!fromDate || !toDate) {
      return { success: false, message: "Date non valide." };
    }

    const instructors = await prisma.autoscuolaInstructor.findMany({
      where: {
        companyId,
        status: { not: "inactive" },
        userId: { not: null },
        user: {
          companyMembers: {
            some: { companyId, autoscuolaRole: { in: ["INSTRUCTOR", "INSTRUCTOR_OWNER"] } },
          },
        },
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });

    if (!instructors.length) {
      return { success: true, data: [] };
    }

    const instructorIds = instructors.map((i) => i.id);

    const [resolver, locationState] = await Promise.all([
      buildAvailabilityResolver(companyId, "instructor", instructorIds, fromDate, toDate),
      getLocationAvailabilityState(companyId),
    ]);
    // Nomi dei luoghi attivi: un luogo archiviato su una fascia vecchia vale
    // come «tutti i luoghi», come nel motore di prenotazione.
    const locationNames = locationState.enabled
      ? new Map(
          (
            await prisma.autoscuolaLocation.findMany({
              where: { companyId, archivedAt: null },
              select: { id: true, name: true },
            })
          ).map((l) => [l.id, l.name]),
        )
      : null;

    const DOW_MAP: Record<string, number> = {
      Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
    };
    const dowFormatter = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      timeZone: "Europe/Rome",
    });

    // Build list of dates in range
    const dates: Date[] = [];
    const cursor = new Date(fromDate);
    while (cursor < toDate) {
      dates.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }

    const data: Array<{
      instructorId: string;
      instructorName: string;
      days: Record<string, AgendaAvailabilityRange[]>;
    }> = [];

    for (const instructor of instructors) {
      const days: Record<string, AgendaAvailabilityRange[]> = {};

      for (const date of dates) {
        const record = resolver.resolve(instructor.id, date);
        if (!record) continue;

        const romeDow = dowFormatter.format(date);
        const dayOfWeek = DOW_MAP[romeDow] ?? date.getDay();
        if (!record.daysOfWeek.includes(dayOfWeek)) continue;

        if (record.ranges.length > 0) {
          const ymd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
          // REG-717: fasce della settimana tipo per quel giorno (per «Ogni lunedì»).
          const fromOverride = locationNames ? resolver.hasOverride(instructor.id, date) : false;
          const weekly = fromOverride ? resolver.defaultMap.get(instructor.id) : undefined;
          const weeklyRanges = weekly
            ? weekly.rangesByDay
              ? (weekly.rangesByDay[dayOfWeek] ?? [])
              : weekly.daysOfWeek.includes(dayOfWeek)
                ? weekly.ranges
                : []
            : [];
          days[ymd] = record.ranges.map((r) => {
            const locationId = (r.locationId && locationNames?.get(r.locationId) && r.locationId) || null;
            return {
              startMinutes: r.startMinutes,
              endMinutes: r.endMinutes,
              ...(locationNames
                ? {
                    locationName: locationId ? locationNames.get(locationId)! : null,
                    locationId,
                    inWeekly:
                      !fromOverride ||
                      weeklyRanges.some(
                        (w) => w.startMinutes === r.startMinutes && w.endMinutes === r.endMinutes,
                      ),
                  }
                : {}),
            };
          });
        }
      }

      data.push({
        instructorId: instructor.id,
        instructorName: instructor.name,
        days,
      });
    }

    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaDeadlines() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const now = new Date();
    const soonThreshold = new Date(now);
    soonThreshold.setDate(soonThreshold.getDate() + 30);

    const cases = await prisma.autoscuolaCase.findMany({
      where: {
        companyId,
        OR: [
          { pinkSheetExpiresAt: { not: null } },
          { medicalExpiresAt: { not: null } },
        ],
      },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    });

    const items = cases.flatMap((item) => {
      const deadlines = [
        { type: "PINK_SHEET_EXPIRES", date: item.pinkSheetExpiresAt },
        { type: "MEDICAL_EXPIRES", date: item.medicalExpiresAt },
      ].filter((entry) => entry.date);

      return deadlines.map((entry) => {
        const deadlineDate = entry.date as Date;
        const studentProfile = mapCaseStudent(item.student);
        const status =
          deadlineDate < now
            ? "overdue"
            : deadlineDate <= soonThreshold
              ? "soon"
              : "ok";
        return {
          id: `${item.id}-${entry.type}`,
          caseId: item.id,
          studentId: item.studentId,
          studentName: `${studentProfile.firstName} ${studentProfile.lastName}`,
          deadlineType: entry.type,
          deadlineDate,
          status,
          caseStatus: item.status,
        };
      });
    });

    items.sort((a, b) => a.deadlineDate.getTime() - b.deadlineDate.getTime());

    return { success: true, data: items };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaStudents(search?: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    // REG-822: l'app allievo chiama questa rotta solo per ritrovare il proprio
    // profilo. Un allievo riceve quindi la sua riga e basta (stessa forma),
    // mai l'elenco della scuola con email, telefoni e numeri di patente.
    const members = await prisma.companyMember.findMany({
      where: isStaffMember(membership)
        ? buildStudentSearchWhere(companyId, search)
        : { companyId, autoscuolaRole: "STUDENT" as const, userId: membership.userId },
      include: {
        user: { select: STUDENT_USER_SELECT },
        // Luogo di default (REG-392): mostrato nel dettaglio allievo mobile e
        // usato per il prefill del form di prenotazione.
        defaultLocation: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    // REG-458 — le patenti conseguite nei percorsi PRECEDENTI a quello in
    // corso. Non tutte le conseguite: per un patentato con un percorso solo,
    // "ha gia' la B" accanto al chip "B · Manuale" e' la stessa cosa detta due
    // volte, e in produzione sono 71 allievi su 72. Qui interessa solo cio' che
    // la patente corrente NON dice gia'.
    const allPathsForHistory = await prisma.autoscuolaLicensePath.findMany({
      where: { companyId, studentId: { in: members.map((m) => m.userId) } },
      select: {
        id: true,
        studentId: true,
        licenseCategory: true,
        transmission: true,
        status: true,
        startedAt: true,
        obtainedAt: true,
        closedAt: true,
      },
    });
    const pathsByStudent = new Map<string, typeof allPathsForHistory>();
    for (const path of allPathsForHistory) {
      const list = pathsByStudent.get(path.studentId) ?? [];
      list.push(path);
      pathsByStudent.set(path.studentId, list);
    }
    const multiPathStudents = new Map<
      string,
      {
        id: string;
        licenseCategory: string | null;
        transmission: string | null;
        status: string;
        startedAt: string;
        closedAt: string | null;
        obtainedAt: string | null;
      }[]
    >();
    for (const [studentId, paths] of pathsByStudent) {
      if (paths.length < 2) continue;
      multiPathStudents.set(
        studentId,
        [...paths]
          .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
          .map((path) => ({
            id: path.id,
            licenseCategory: path.licenseCategory,
            transmission: path.transmission,
            status: path.status,
            startedAt: path.startedAt.toISOString(),
            closedAt: path.closedAt?.toISOString() ?? null,
            obtainedAt: path.obtainedAt?.toISOString() ?? null,
          })),
      );
    }
    const obtainedByStudent = new Map<
      string,
      { licenseCategory: string | null; transmission: string | null; obtainedAt: string | null }[]
    >();
    for (const [studentId, paths] of pathsByStudent) {
      const precedenti = licensesObtainedBeforeCurrent(paths);
      if (precedenti.length === 0) continue;
      obtainedByStudent.set(
        studentId,
        precedenti.map((path) => ({
          licenseCategory: path.licenseCategory,
          transmission: path.transmission,
          // In produzione 67 patentati su 72 non hanno mai avuto una data di
          // conseguimento: si ripiega sulla chiusura del percorso, e se manca
          // anche quella resta la sola categoria.
          obtainedAt: (path.obtainedAt ?? path.closedAt)?.toISOString() ?? null,
        })),
      );
    }
    // Luoghi dell'allievo (REG-705): assenti = tutti i luoghi.
    const memberLocations = await getMemberLocationIds(
      companyId,
      members.map((m) => m.userId),
    );
    return {
      success: true,
      data: members.map((m) => ({
        ...toStudentProfile(m.user, m.createdAt),
        assignedInstructorId: m.assignedInstructorId ?? null,
        studentPhase: m.studentPhase,
        /// Le conseguite PRIMA di quella in corso, dalla piu' recente.
        /// Assente per chi non ne ha, cioe' per quasi tutti.
        obtainedLicenses: obtainedByStudent.get(m.userId),
        /// Tutti i percorsi, solo per chi ne ha piu' di uno: serve all'app
        /// istruttore per capire a quale percorso appartiene una guida, che
        /// non ha una colonna per dirlo. Senza, lo storico guide mostrava le
        /// guide della patente precedente dentro il percorso nuovo.
        licensePaths: multiPathStudents.get(m.userId),
        licenseCategory: m.licenseCategory ?? null,
        transmission: m.transmission ?? null,
        groupLessonsOptIn: m.groupLessonsOptIn ?? false,
        examReady: m.examReady,
        examReadyAt: m.examReadyAt ? m.examReadyAt.toISOString() : null,
        // Serve alla modalina "Registra esito" aperta dall'agenda: senza, il
        // numero già registrato non si rivede riaprendo il pannello.
        licenseNumber: m.licenseNumber ?? null,
        defaultLocationId: m.defaultLocationId ?? null,
        defaultLocationName: m.defaultLocation?.name ?? null,
        locationIds: memberLocations.get(m.userId) ?? [],
      })),
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

type DrivingRegisterCaseRow = {
  id: string;
  studentId: string;
  licensePathId: string | null;
  status: string;
  category: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type DrivingRegisterPathRow = {
  id: string;
  studentId: string;
  licenseCategory: string | null;
  transmission: string | null;
  status: string;
  startedAt: Date;
  closedAt: Date | null;
  obtainedAt: Date | null;
  licenseNumber: string | null;
};

type DrivingRegisterLessonRow = {
  id: string;
  studentId: string;
  caseId: string | null;
  type: string;
  types?: string[];
  rating?: number | null;
  status: string;
  startsAt: Date;
  endsAt: Date | null;
  instructor?: { name: string } | null;
  vehicle?: { name: string } | null;
  manualPaymentStatus?: string | null;
  creditApplied?: boolean | null;
  lateCancellationAction?: string | null;
};

const buildDrivingRegisterData = ({
  cases,
  lessons,
  paths = [],
}: {
  cases: DrivingRegisterCaseRow[];
  lessons: DrivingRegisterLessonRow[];
  /** REG-458 — i percorsi patente dell'allievo. Vuoto = comportamento storico. */
  paths?: DrivingRegisterPathRow[];
}) => {
  // REG-847: la pratica del percorso aperto; senza pratiche collegate (modulo
  // «Gestionale» spento) la regola di prima: l'ultima pratica aperta.
  const activeCase = pickActiveCase(
    cases,
    paths.find((p) => p.status === "active")?.id ?? null,
  );

  const drivingLessons = [...lessons]
    .filter((lesson) => isDrivingLessonType(lesson.type))
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());

  // Progress must reflect the student's real completed lessons, even when
  // appointments are not linked to the currently active case (legacy/null caseId).
  const completedLessons = drivingLessons.filter(
    (lesson) => normalizeStatus(lesson.status) === "completed",
  );

  const byLessonTypeMap = new Map<string, number>();
  for (const lesson of completedLessons) {
    const allTypes = lesson.types?.length ? lesson.types : [lesson.type];
    for (const t of allTypes) {
      const normalizedType = normalizeLessonType(t) || "altro";
      byLessonTypeMap.set(
        normalizedType,
        (byLessonTypeMap.get(normalizedType) ?? 0) + 1,
      );
    }
  }

  const byLessonType = Array.from(byLessonTypeMap.entries())
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));

  // Obbligo: ORE guidate (tutte le guide completate, qualunque durata) del
  // percorso IN CORSO (REG-458), a mezz'ore — regola unica in
  // `mandatory-lessons.ts`, la stessa che l'app legge da
  // `/api/autoscuole/students/driving-progress` (REG-838). Senza percorso
  // aperto resta il conteggio di sempre. `byLessonType` qui sopra resta un
  // riepilogo dei tipi svolti.
  const progress = studentDrivingProgress(completedLessons, paths);

  return {
    activeCase: activeCase
      ? {
          id: activeCase.id,
          status: activeCase.status,
          category: activeCase.category,
        }
      : null,
    /// REG-458 — percorsi patente, dal piu' vecchio al piu' recente. Alimentano
    /// la sezione "Patenti conseguite" del dettaglio allievo e il
    /// raggruppamento del tab Guide.
    licensePaths: [...paths]
      .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
      .map((p) => ({
        id: p.id,
        licenseCategory: p.licenseCategory,
        transmission: p.transmission,
        status: p.status,
        startedAt: p.startedAt.toISOString(),
        closedAt: p.closedAt ? p.closedAt.toISOString() : null,
        obtainedAt: p.obtainedAt ? p.obtainedAt.toISOString() : null,
        licenseNumber: p.licenseNumber,
      })),
    // L'obbligo vero è in minuti a mezz'ore; `completedLessons` /
    // `requiredLessons` / `remaining` sono i campi storici a conteggio.
    summary: progress,
    byLessonType,
    lessons: drivingLessons.map((lesson) => {
      const end = computeAppointmentEnd({
        startsAt: lesson.startsAt,
        endsAt: lesson.endsAt,
      });
      const resolvedTypes = lesson.types?.length
        ? lesson.types.map((t) => normalizeLessonType(t) || "altro")
        : [normalizeLessonType(lesson.type) || "altro"];
      return {
        id: lesson.id,
        caseId: lesson.caseId,
        type: resolvedTypes[0],
        types: resolvedTypes,
        rating: lesson.rating ?? null,
        status: normalizeStatus(lesson.status),
        startsAt: lesson.startsAt,
        endsAt: end,
        durationMinutes: Math.max(
          30,
          Math.round((end.getTime() - lesson.startsAt.getTime()) / 60000),
        ),
        // REG-760: senza orario di fine (esame da fissare) la durata non è vera.
        durationKnown: lesson.endsAt != null,
        instructorName: lesson.instructor?.name ?? null,
        vehicleName: lesson.vehicle?.name ?? null,
      };
    }),
  };
};

export async function getAutoscuolaStudentsWithProgress(search?: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const members = await prisma.companyMember.findMany({
      where: buildStudentSearchWhere(companyId, search),
      include: {
        user: { select: STUDENT_USER_SELECT },
        // Luogo di default (REG-392): mostrato nella lista allievi + scheda.
        defaultLocation: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    const [neverAccessedSet, memberLocations] = await Promise.all([
      buildNeverAccessedUserIds(members.map((m) => m.user.id)),
      // Luoghi dell'allievo (REG-705): assenti = tutti i luoghi.
      getMemberLocationIds(
        companyId,
        members.map((m) => m.userId),
      ),
    ]);
    const students = members.map((m) => ({
      ...toStudentProfile(m.user, m.createdAt, neverAccessedSet),
      assignedInstructorId: m.assignedInstructorId ?? null,
      studentPhase: m.studentPhase,
      licenseCategory: m.licenseCategory ?? null,
      transmission: m.transmission ?? null,
      groupLessonsOptIn: m.groupLessonsOptIn ?? false,
      examReady: m.examReady,
      examReadyAt: m.examReadyAt ? m.examReadyAt.toISOString() : null,
      defaultLocationId: m.defaultLocationId ?? null,
      defaultLocationName: m.defaultLocation?.name ?? null,
      locationIds: memberLocations.get(m.userId) ?? [],
    }));
    if (!students.length) return { success: true, data: [] };

    // Blocchi a tempo scaduti (REG-442): ripuliscili DAVVERO prima di tutto il
    // resto, così l'automatismo per debito torna padrone di quelle righe e la
    // pill "Bloccato" sparisce dalla lista. Una sola updateMany, quasi sempre a
    // vuoto; lo stato in memoria viene allineato subito sotto.
    const blockExpiryNow = new Date();
    if (members.some((m) => isBookingBlockExpired(m, blockExpiryNow))) {
      await releaseExpiredManualBlocks({ companyId, now: blockExpiryNow });
    }

    const memberBlockStateMap = new Map<string, MemberBlockState>();
    const blockUntilMap = new Map<string, Date | null>();
    for (const m of members) {
      const expired = isBookingBlockExpired(m, blockExpiryNow);
      memberBlockStateMap.set(m.userId, {
        bookingBlocked: expired ? false : m.bookingBlocked,
        bookingBlockReason: expired
          ? null
          : (m.bookingBlockReason as MemberBlockState["bookingBlockReason"]) ?? null,
        unpaidBlockClearedAtCount: m.unpaidBlockClearedAtCount ?? null,
        unpaidBlockClearedAtMinutes: m.unpaidBlockClearedAtMinutes ?? null,
        unpaidAutoBlockExempt: m.unpaidAutoBlockExempt,
      });
      blockUntilMap.set(m.userId, expired ? null : m.bookingBlockUntil ?? null);
    }
    const autoBlockSettings = readAutoBlockSettings(
      await getCachedCompanyServiceLimits(companyId),
    );

    const studentIds = students.map((student) => student.id);

    const [cases, lessons, licensePaths] = await Promise.all([
      prisma.autoscuolaCase.findMany({
        where: {
          companyId,
          studentId: { in: studentIds },
        },
        select: {
          id: true,
          studentId: true,
          licensePathId: true,
          status: true,
          category: true,
          theoryExamAt: true,
          createdAt: true,
          updatedAt: true,
        },
        take: 2000,
      }),
      // REG-635 — la lista usa le guide solo per il contatore x/6, che conta
      // le guide completate con una fine registrata: si leggono solo quelle, e
      // tutte. Prima si caricavano tutte le guide degli allievi (annullate
      // comprese) con un tetto di 5000 per l'intera autoscuola, senza ordine:
      // oltre il tetto, ad allievi a caso mancavano guide nel conteggio.
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId: { in: studentIds },
          status: "completed",
          endsAt: { not: null },
        },
        select: {
          id: true,
          studentId: true,
          caseId: true,
          type: true,
          status: true,
          startsAt: true,
          endsAt: true,
        },
      }),
      // REG-458 — servono a contare l'obbligo sul percorso in corso invece che
      // su tutta la vita dell'allievo.
      prisma.autoscuolaLicensePath.findMany({
        where: { companyId, studentId: { in: studentIds } },
        select: {
          id: true,
          studentId: true,
          licenseCategory: true,
          transmission: true,
          status: true,
          startedAt: true,
          closedAt: true,
          obtainedAt: true,
          licenseNumber: true,
        },
        take: 5000,
      }),
    ]);

    // Debito per allievo (REG-634): stesso conteggio della prenotazione da app
    // e dello sblocco, letto a parte e senza tetto. Prima si contava sulle
    // guide qui sopra, troncate a 5000 per tutta l'autoscuola senza ordine.
    const unpaidTotals = await getStudentsUnpaidTotals(companyId, studentIds);
    const countUnit = autoBlockSettings.unit ?? "lessons";

    const casesByStudent = new Map<string, (typeof cases)[number][]>();
    for (const item of cases) {
      const current = casesByStudent.get(item.studentId) ?? [];
      current.push(item);
      casesByStudent.set(item.studentId, current);
    }

    const pathsByStudent = new Map<string, DrivingRegisterPathRow[]>();
    for (const item of licensePaths) {
      const current = pathsByStudent.get(item.studentId) ?? [];
      current.push(item);
      pathsByStudent.set(item.studentId, current);
    }

    const lessonsByStudent = new Map<string, DrivingRegisterLessonRow[]>();
    // Drop studentless exam placeholders (no student register); the typed
    // predicate also removes the nullable from studentId.
    const studentLessonRows = lessons.filter(
      (l): l is (typeof lessons)[number] & { studentId: string } => l.studentId != null,
    );
    for (const item of studentLessonRows) {
      const current = lessonsByStudent.get(item.studentId) ?? [];
      current.push(item);
      lessonsByStudent.set(item.studentId, current);
    }

    const rows = await Promise.all(
      students.map(async (student) => {
        const studentCases = casesByStudent.get(student.id) ?? [];
        const register = buildDrivingRegisterData({
          cases: studentCases,
          lessons: lessonsByStudent.get(student.id) ?? [],
          paths: pathsByStudent.get(student.id) ?? [],
        });
        const unpaid: UnpaidTotals = unpaidTotals.get(student.id) ?? { count: 0, minutes: 0 };
        const manualUnpaid = unpaid.count;
        // Riconcilia il blocco automatico per debito: usa il conteggio appena
        // calcolato (nessuna query extra) e persiste solo se lo stato cambia.
        const blockState = memberBlockStateMap.get(student.id) ?? {
          bookingBlocked: false,
          bookingBlockReason: null,
          unpaidBlockClearedAtCount: null,
          unpaidBlockClearedAtMinutes: null,
        };
        const nextBlock = await reconcileUnpaidAutoBlock({
          companyId,
          userId: student.id,
          state: blockState,
          unpaid,
          settings: autoBlockSettings,
        });
        // REG-847: la data dell'esame di teoria e' quella della pratica corrente.
        const theoryExamAt =
          pickCurrentCase(
            studentCases,
            (pathsByStudent.get(student.id) ?? []).find((p) => p.status === "active")?.id,
          )?.theoryExamAt ?? null;
        return {
          ...student,
          bookingBlocked: nextBlock.bookingBlocked,
          bookingBlockReason: nextBlock.bookingBlockReason,
          // La scadenza vale solo finché il blocco manuale resta in piedi.
          bookingBlockUntil:
            nextBlock.bookingBlocked && nextBlock.bookingBlockReason === "manual"
              ? blockUntilMap.get(student.id)?.toISOString() ?? null
              : null,
          activeCase: register.activeCase,
          licensePaths: register.licensePaths,
          summary: register.summary,
          manualUnpaid,
          // REG-840: il debito a parole nell'unità dell'autoscuola.
          manualUnpaidLabel: formatUnpaid(countUnit, unpaid),
          theoryExamAt: theoryExamAt ? theoryExamAt.toISOString() : null,
        };
      }),
    );

    return { success: true, data: rows };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function sendBroadcastPush(input: {
  title: string;
  body: string;
  role?: "OWNER" | "INSTRUCTOR" | "STUDENT" | null;
  /** Solo conteggio dei destinatari, nessun invio (app del titolare: «Arriva a N persone»). */
  dryRun?: boolean;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const where: Record<string, unknown> = { companyId: membership.companyId };
    if (input.role) where.autoscuolaRole = input.role;
    const members = await prisma.companyMember.findMany({
      where,
      select: { userId: true },
    });
    if (input.dryRun) {
      // Anche i conteggi per ruolo, così l'app cambia destinatari senza nuove richieste.
      const byRole = await prisma.companyMember.groupBy({
        by: ["autoscuolaRole"],
        where: { companyId: membership.companyId },
        _count: { _all: true },
      });
      const counts: Record<string, number> = { all: 0, OWNER: 0, INSTRUCTOR: 0, STUDENT: 0 };
      for (const row of byRole) {
        counts.all += row._count._all;
        if (row.autoscuolaRole && row.autoscuolaRole in counts) counts[row.autoscuolaRole] += row._count._all;
      }
      return {
        success: true,
        // Stessa forma dell'invio vero (campi vuoti), così chi legge il risultato non deve distinguere i casi.
        data: {
          targeted: members.length,
          sent: 0,
          failed: 0,
          skipped: 0,
          invalidated: 0,
          errorCodes: [] as string[],
          errorMessages: [] as string[],
          dryRun: true,
          counts,
        },
      };
    }
    if (!members.length) {
      return { success: false, message: "Nessun utente trovato." };
    }
    const result = await sendAutoscuolaPushToUsers({
      companyId: membership.companyId,
      userIds: members.map((m) => m.userId),
      title: input.title,
      body: input.body,
      data: { kind: "broadcast" },
    });
    return { success: true, data: { ...result, targeted: members.length } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function clearPushDevices() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const userIds = (await prisma.companyMember.findMany({
      where: { companyId: membership.companyId },
      select: { userId: true },
    })).map((m) => m.userId);
    const deleted = await prisma.mobilePushDevice.deleteMany({
      where: { userId: { in: userIds } },
    });
    return { success: true, data: { deleted: deleted.count } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function sendTestPushToStudent(studentId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const student = await prisma.companyMember.findFirst({
      where: { companyId: membership.companyId, userId: studentId },
      include: { user: { select: { name: true } } },
    });
    if (!student) {
      return { success: false, message: "Allievo non trovato." };
    }
    const result = await sendAutoscuolaPushToUsers({
      companyId: membership.companyId,
      userIds: [studentId],
      title: "🔔 Test notifica Reglo",
      body: "Se vedi questo messaggio, le notifiche push funzionano correttamente!",
      data: { kind: "test_push" },
    });
    return { success: true, data: result };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaStudentDrivingRegister(studentId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    // Il registro (note, penali, pagellini) è dello staff: un allievo, al più,
    // il proprio.
    if (isStudent(membership.autoscuolaRole) && studentId !== membership.userId) {
      return { success: false, message: "Allievo non trovato." };
    }

    const studentMembership = await prisma.companyMember.findFirst({
      where: {
        companyId,
        userId: studentId,
        autoscuolaRole: "STUDENT",
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            loginPhone: true,
            profileCompletedAt: true,
          },
        },
      },
    });

    if (!studentMembership) {
      return { success: false, message: "Allievo non trovato." };
    }

    const [cases, lessons, licensePaths] = await Promise.all([
      prisma.autoscuolaCase.findMany({
        where: { companyId, studentId },
        select: {
          id: true,
          studentId: true,
          licensePathId: true,
          status: true,
          category: true,
          theoryExamAt: true,
          pinkSheetIssuedAt: true,
          pinkSheetExpiresAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.autoscuolaAppointment.findMany({
        // record_cleanup = guida rimossa dal titolare ("Cancella"): sparisce
        // dallo storico (e quindi da "Tutte"/"Annullate") e da tutti i conteggi.
        // ATTENZIONE: in Prisma `{ not: "x" }` NON include le righe con valore
        // NULL (semantica SQL: `col <> 'x'` è NULL per col NULL). Le guide normali
        // hanno cancellationKind null → serve l'OR esplicito, altrimenti sparirebbero
        // TUTTE le guide non cancellate dallo storico di ogni allievo.
        where: {
          companyId,
          studentId,
          OR: [
            { cancellationKind: null },
            { cancellationKind: { not: "record_cleanup" } },
          ],
        },
        select: {
          id: true,
          studentId: true,
          caseId: true,
          type: true,
          types: true,
          rating: true,
          status: true,
          startsAt: true,
          endsAt: true,
          cancelledAt: true,
          cancellationKind: true,
          cancellationReason: true,
          penaltyCutoffAt: true,
          penaltyAmount: true,
          paymentRequired: true,
          manualPaymentStatus: true,
          creditApplied: true,
          lateCancellationAction: true,
          examOutcome: true,
          examOutcomeAt: true,
          notes: true,
          createdAt: true,
          groupLessonId: true,
          // R6 (Road novembre): esame prenotato in cima alla scheda.
          examiners: true,
          location: { select: { name: true } },
          instructor: { select: { name: true } },
          vehicle: { select: { name: true } },
          // Pagellino (REG-443): serve allo storico guide per mostrare tutte le
          // voci, non solo la stellina complessiva. Le guide precedenti alla
          // feature non hanno righe qui → array vuoto, storico invariato.
          evaluations: {
            select: {
              score: true,
              notApplicable: true,
              item: { select: { id: true, label: true, scaleMax: true, position: true } },
            },
            orderBy: { item: { position: "asc" } },
          },
        },
        orderBy: { startsAt: "desc" },
      }),
      // REG-458 — i percorsi patente alimentano sia il conteggio dell'obbligo
      // sul percorso in corso sia la sezione "Patenti conseguite" del drawer.
      prisma.autoscuolaLicensePath.findMany({
        where: { companyId, studentId },
        select: {
          id: true,
          studentId: true,
          licenseCategory: true,
          transmission: true,
          status: true,
          startedAt: true,
          closedAt: true,
          obtainedAt: true,
          licenseNumber: true,
        },
      }),
    ]);

    // Group-lesson fill (N/M) + kind, so the student history can flag which
    // lessons were group lessons and how many students were on them.
    const registerGlInfo = await fetchGroupLessonFill(lessons.map((l) => l.groupLessonId));
    // REG-637: storico pagamento (chi/quando) — solo per lo staff, l'allievo
    // non vede lo stato pagamento manuale.
    const paymentHistories = isStudent(membership.autoscuolaRole)
      ? new Map<string, PaymentHistoryEvent[]>()
      : await loadPaymentHistories(companyId, lessons.map((l) => l.id));

    // Query is scoped to a single studentId, so every row has that student; the
    // typed filter is a no-op at runtime that drops the nullable from the type.
    const lessonRows = lessons.filter(
      (l): l is (typeof lessons)[number] & { studentId: string } => l.studentId != null,
    );
    const register = buildDrivingRegisterData({
      cases,
      lessons: lessonRows,
      paths: licensePaths,
    });
    const student = toStudentProfile(studentMembership.user, studentMembership.createdAt);

    // Exam priority info
    const { getExamPriorityInfo } = await import("@/lib/autoscuole/exam-priority");
    const examPriorityInfo = await getExamPriorityInfo(companyId, studentId);

    const now = new Date();
    const booked = lessons.length;
    const completed = lessons.filter((l) => normalizeStatus(l.status) === "completed").length;
    const cancelled = lessons.filter((l) => normalizeStatus(l.status) === "cancelled").length;
    const upcoming = lessons.filter(
      (l) =>
        ["scheduled", "confirmed"].includes(normalizeStatus(l.status)) &&
        l.startsAt > now,
    ).length;
    const manualMode = isCompanyManualMode(
      await getAutoscuolaPaymentConfig({ companyId }),
    );
    const unpaidLessons = lessons.filter((l) => isLessonUnpaid(l, manualMode));
    const manualUnpaid = unpaidLessons.length;
    const unpaid: UnpaidTotals = {
      count: manualUnpaid,
      minutes: unpaidLessons.reduce((sum, l) => sum + lessonMinutes(l.startsAt, l.endsAt), 0),
    };
    const autoBlockSettings = readAutoBlockSettings(await getCachedCompanyServiceLimits(companyId));

    // Blocco manuale a tempo scaduto (REG-442) → rilascialo prima di passare la
    // parola all'automatismo per debito, che altrimenti vedrebbe ancora un
    // blocco "manual" e non toccherebbe la riga.
    const blockExpired = isBookingBlockExpired(studentMembership, now);
    if (blockExpired) {
      await releaseExpiredManualBlocks({ companyId, userId: studentId, now });
    }

    // Riconcilia il blocco automatico per debito con il conteggio appena calcolato.
    const autoBlock = await reconcileUnpaidAutoBlock({
      companyId,
      userId: studentId,
      state: {
        bookingBlocked: blockExpired ? false : studentMembership.bookingBlocked,
        bookingBlockReason: blockExpired
          ? null
          : (studentMembership.bookingBlockReason as MemberBlockState["bookingBlockReason"]) ??
            null,
        unpaidBlockClearedAtCount: studentMembership.unpaidBlockClearedAtCount ?? null,
        unpaidBlockClearedAtMinutes: studentMembership.unpaidBlockClearedAtMinutes ?? null,
        unpaidAutoBlockExempt: studentMembership.unpaidAutoBlockExempt,
      },
      unpaid,
      settings: autoBlockSettings,
    });

    // REG-847: la data dell'esame di teoria e' quella della pratica corrente.
    const currentCase = pickCurrentCase(
      cases,
      licensePaths.find((p) => p.status === "active")?.id,
    );
    const latestCaseTheoryExamAt = currentCase?.theoryExamAt ?? null;
    // REG-1005: esami per tipo, dall'agenda.
    const examsOverview = studentExamsOverview(lessons);

    return {
      success: true,
      data: {
        student,
        bookingBlocked: autoBlock.bookingBlocked,
        bookingBlockReason: autoBlock.bookingBlockReason,
        bookingBlockUntil:
          !blockExpired &&
          autoBlock.bookingBlocked &&
          autoBlock.bookingBlockReason === "manual" &&
          studentMembership.bookingBlockUntil
            ? studentMembership.bookingBlockUntil.toISOString()
            : null,
        weeklyBookingLimitExempt: studentMembership.weeklyBookingLimitExempt,
        unpaidAutoBlockExempt: studentMembership.unpaidAutoBlockExempt,
        examPriorityOverride: studentMembership.examPriorityOverride,
        examPriorityActive: examPriorityInfo.active,
        examDate: examPriorityInfo.examDate,
        studentPhase: studentMembership.studentPhase,
        examReady: studentMembership.examReady,
        examReadyAt: studentMembership.examReadyAt
          ? studentMembership.examReadyAt.toISOString()
          : null,
        // Chi l'ha segnato pronto (REG-882 piano 023: «Segnato pronto · Dal …, da …»). Solo nome, dentro l'autoscuola.
        examReadyByName:
          studentMembership.examReady && studentMembership.examReadyBy
            ? (await prisma.companyMember.findFirst({
                where: { companyId, userId: studentMembership.examReadyBy },
                select: { user: { select: { name: true } } },
              }))?.user.name ?? null
            : null,
        licenseCategory: studentMembership.licenseCategory ?? null,
        transmission: studentMembership.transmission ?? null,
        // Numero di patente: sta sull'ALLIEVO, non sull'esame. Lo storico guide
        // lo mostra sotto l'ultimo esame idoneo — non sotto tutti, altrimenti
        // chi ha preso B e poi CQC vedrebbe lo stesso numero due volte.
        licenseNumber: studentMembership.licenseNumber ?? null,
        groupLessonsOptIn: studentMembership.groupLessonsOptIn ?? false,
        quizSeatGrantedAt: studentMembership.quizSeatGrantedAt
          ? studentMembership.quizSeatGrantedAt.toISOString()
          : null,
        // R6 (Road novembre): il prossimo esame di guida prenotato (riga
        // `type: esame` non annullata e non ancora finita). Un esame senza
        // orario (REG-604) ha startsAt a mezzanotte ed endsAt null: vale
        // fino a fine giornata.
        nextExam: (() => {
          const now = Date.now();
          const next = lessons
            .filter(
              (l) =>
                isDrivingExam(l.type) &&
                l.status !== "cancelled" &&
                !l.cancelledAt &&
                (l.endsAt ? l.endsAt.getTime() : l.startsAt.getTime() + 24 * 60 * 60 * 1000) > now,
            )
            .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
          return next
            ? {
                appointmentId: next.id,
                startsAt: next.startsAt.toISOString(),
                endsAt: next.endsAt ? next.endsAt.toISOString() : null,
                place: next.location?.name ?? null,
                examiners: next.examiners ?? [],
                instructorName: next.instructor?.name ?? null,
              }
            : null;
        })(),
        theoryExamAt: latestCaseTheoryExamAt
          ? latestCaseTheoryExamAt.toISOString()
          : null,
        /// REG-1005: il prossimo esame di teoria (stessa forma di `nextExam`,
        /// che resta quello di guida per le app di prima) e gli esiti.
        nextTheoryExam: examsOverview.nextTheoryExam,
        nextDrivingExam: examsOverview.nextDrivingExam,
        examResults: examsOverview.examResults,
        pinkSheet: {
          issuedAt: currentCase?.pinkSheetIssuedAt?.toISOString() ?? null,
          expiresAt: currentCase?.pinkSheetExpiresAt?.toISOString() ?? null,
        },
        activeCase: register.activeCase,
        licensePaths: register.licensePaths,
        summary: register.summary,
        extendedSummary: { booked, completed, cancelled, upcoming, manualUnpaid },
        byLessonType: register.byLessonType,
        lessons: register.lessons.map((lesson) => {
          const raw = lessons.find((l) => l.id === lesson.id);
          return {
            ...lesson,
            cancelledAt: raw?.cancelledAt ?? null,
            cancellationKind: raw?.cancellationKind ?? null,
            cancellationReason: raw?.cancellationReason ?? null,
            penaltyCutoffAt: raw?.penaltyCutoffAt ?? null,
            penaltyAmount: raw?.penaltyAmount != null ? Number(raw.penaltyAmount) : null,
            paymentRequired: raw?.paymentRequired ?? false,
            manualPaymentStatus: raw?.manualPaymentStatus ?? null,
            creditApplied: raw?.creditApplied ?? false,
            lateCancellationAction: raw?.lateCancellationAction ?? null,
            examOutcome: raw?.examOutcome ?? null,
            notes: raw?.notes ?? null,
            createdAt: raw?.createdAt ?? null,
            // REG-833: con l'id del gruppo la scheda allievo può aprirne il dettaglio.
            group: (() => {
              const info = raw?.groupLessonId ? registerGlInfo.get(raw.groupLessonId) : null;
              return info && raw?.groupLessonId ? { ...info, id: raw.groupLessonId } : null;
            })(),
            paymentHistory: paymentHistories.get(lesson.id) ?? [],
            evaluations: (raw?.evaluations ?? []).map((e) => ({
              itemId: e.item.id,
              label: e.item.label,
              scaleMax: e.item.scaleMax,
              score: e.score,
              notApplicable: e.notApplicable,
            })),
          };
        }),
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaStudentLessonCredits(studentId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    const studentMembership = await prisma.companyMember.findFirst({
      where: {
        companyId,
        autoscuolaRole: "STUDENT",
        userId: studentId,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            loginPhone: true,
            profileCompletedAt: true,
          },
        },
      },
    });

    if (!studentMembership) {
      return { success: false, message: "Allievo non trovato." };
    }

    const credits = await getStudentLessonCredits({
      companyId,
      studentId,
      limit: 30,
    });

    return {
      success: true,
      data: {
        student: toStudentProfile(studentMembership.user, studentMembership.createdAt),
        availableCredits: credits.availableCredits,
        unit: credits.unit,
        availableCreditsLabel: credits.availableCreditsLabel,
        ledger: credits.ledger.map((entry) => ({
          ...entry,
          actorName: entry.actor?.name ?? null,
        })),
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function adjustAutoscuolaStudentLessonCredits(
  input: z.infer<typeof adjustStudentLessonCreditsSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageStudentCredits(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }

    const payload = adjustStudentLessonCreditsSchema.parse(input);
    const studentMembership = await prisma.companyMember.findFirst({
      where: {
        companyId: membership.companyId,
        autoscuolaRole: "STUDENT",
        userId: payload.studentId,
      },
      select: {
        userId: true,
      },
    });

    if (!studentMembership) {
      return { success: false, message: "Allievo non trovato." };
    }

    const normalizedDelta = payload.reason === "manual_grant"
      ? Math.abs(payload.delta)
      : -Math.abs(payload.delta);

    const result = await adjustStudentLessonCredits({
      companyId: membership.companyId,
      studentId: payload.studentId,
      delta: normalizedDelta,
      reason: payload.reason,
      actorUserId: membership.userId,
      unit: payload.unit,
    });

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [
        AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
        AUTOSCUOLE_CACHE_SEGMENTS.PAYMENTS,
      ],
    });

    return {
      success: true,
      data: {
        availableCredits: result.availableCredits,
        appliedDelta: result.appliedDelta,
      },
      message:
        result.appliedDelta === 0 && payload.reason === "manual_revoke"
          ? "Nessun credito disponibile da stornare."
          : payload.reason === "manual_grant"
            ? `Ricarica fatta: +${formatCredits(result.unit, Math.abs(result.appliedDelta))}.`
            : `Storno fatto: −${formatCredits(result.unit, Math.abs(result.appliedDelta))}.`,
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function createAutoscuolaStudent(input: z.infer<typeof createStudentSchema>) {
  try {
    await requireServiceAccess("AUTOSCUOLE");
    createStudentSchema.parse(input);
    return {
      success: false,
      message:
        "Gli allievi vengono gestiti dalla Directory utenti. Imposta il ruolo Allievo in Directory.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function importAutoscuolaStudents(input: z.infer<typeof importStudentsSchema>) {
  try {
    await requireServiceAccess("AUTOSCUOLE");
    importStudentsSchema.parse(input);
    return {
      success: false,
      message:
        "Import CSV disattivato: gli allievi si gestiscono dalla Directory utenti (ruolo Allievo).",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaCases() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    const cases = await prisma.autoscuolaCase.findMany({
      where: { companyId },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    });

    return {
      success: true,
      data: cases.map((item) => ({
        ...item,
        student: mapCaseStudent(item.student),
      })),
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function createAutoscuolaCase(input: z.infer<typeof createCaseSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const payload = createCaseSchema.parse(input);
    const studentMember = await prisma.companyMember.findFirst({
      where: {
        companyId,
        autoscuolaRole: "STUDENT",
        userId: payload.studentId,
      },
      select: { userId: true },
    });
    if (!studentMember) {
      return { success: false, message: "Allievo non valido per questa company." };
    }

    // REG-847, modulo «Gestionale» acceso: una pratica per percorso. Si prende
    // (o nasce) quella del percorso aperto e ci si scrivono i dati passati.
    // A modulo spento: come sempre, una riga nuova.
    const gestionale = await isGestionaleEnabled(companyId);
    if (
      gestionale &&
      payload.status &&
      !(F1_CASE_STATUSES as readonly string[]).includes(payload.status)
    ) {
      return { success: false, message: "Stato pratica non valido." };
    }
    const newCase = gestionale
      ? await prisma.$transaction(async (tx) => {
          const path = await ensureActivePath(tx, {
            companyId,
            studentId: payload.studentId,
          });
          return tx.autoscuolaCase.update({
            where: { licensePathId: path.id },
            data: {
              ...(payload.category !== undefined ? { category: payload.category || null } : {}),
              ...(payload.status ? { status: payload.status } : {}),
              ...(payload.theoryExamAt ? { theoryExamAt: new Date(payload.theoryExamAt) } : {}),
              ...(payload.drivingExamAt ? { drivingExamAt: new Date(payload.drivingExamAt) } : {}),
              ...(payload.pinkSheetExpiresAt
                ? { pinkSheetExpiresAt: new Date(payload.pinkSheetExpiresAt) }
                : {}),
              ...(payload.medicalExpiresAt
                ? { medicalExpiresAt: new Date(payload.medicalExpiresAt) }
                : {}),
            },
          });
        })
      : await prisma.autoscuolaCase.create({
          data: {
            companyId,
            studentId: payload.studentId,
            category: payload.category ?? null,
            status: payload.status ?? "iscritto",
            theoryExamAt: payload.theoryExamAt ? new Date(payload.theoryExamAt) : null,
            drivingExamAt: payload.drivingExamAt ? new Date(payload.drivingExamAt) : null,
            pinkSheetExpiresAt: payload.pinkSheetExpiresAt
              ? new Date(payload.pinkSheetExpiresAt)
              : null,
            medicalExpiresAt: payload.medicalExpiresAt
              ? new Date(payload.medicalExpiresAt)
              : null,
          },
        });

    syncTodoAfterChange(companyId);
    return { success: true, data: newCase };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaAppointments() {
  return getAutoscuolaAppointmentsFiltered();
}

/** Calendar day (YYYY-MM-DD) of a timestamp in the company timezone. */
const romeDayKey = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);

/** The calendar day after a YYYY-MM-DD key (DST-safe: pure date math). */
const nextDayKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
};

/**
 * Per-appointment flags for the agenda:
 *   - `mandatoryLesson`: the guide is within the student's mandatory driving
 *     HOURS (REG-838): walking the student's guides of the CURRENT license path
 *     chronologically (done + scheduled; cancelled, no-show and exams out), a
 *     guide is mandatory while the minutes before it have not yet reached
 *     `REQUIRED_DRIVING_HOURS`. Same rule as the student counter
 *     (`mandatoryLessonIds` in `mandatory-lessons.ts`). The app shows it as
 *     «Obbligatoria»; until REG-838 it was «the first 6 guides of exactly 60'».
 *   - `examNextDay`: the student has a driving exam the calendar day after
 *     this lesson (from `AutoscuolaCase.drivingExamAt` OR an exam-type
 *     appointment) — these guides are highlighted red in the grid.
 * Returns a map keyed by appointment id; only non-exam rows are annotated.
 */
const buildAppointmentGridFlags = async (
  companyId: string,
  appointments: Array<{
    id: string;
    // Null only for studentless exam placeholders, filtered out below.
    studentId: string | null;
    type: string | null;
    groupLessonId: string | null;
    startsAt: Date;
  }>,
): Promise<Map<string, { mandatoryLesson: boolean; examNextDay: boolean }>> => {
  const flags = new Map<string, { mandatoryLesson: boolean; examNextDay: boolean }>();
  const guides = appointments.filter((a) => !isAnyExam(a.type));
  if (!guides.length) return flags;
  const studentIds = [
    ...new Set(guides.map((a) => a.studentId).filter((id): id is string => id != null)),
  ];

  const [allGuides, paths, cases, examAppointments] = await Promise.all([
    // All the guides of the involved students (group seats included: their
    // minutes count toward the hours, as in the counter), to walk each
    // student's history chronologically.
    prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        studentId: { in: studentIds },
        type: { notIn: [...ANY_EXAM_TYPES] },
        status: { notIn: ["cancelled", "no_show"] },
      },
      select: { id: true, studentId: true, status: true, startsAt: true, endsAt: true },
    }),
    // REG-458: the hours are per license path (the one in progress).
    prisma.autoscuolaLicensePath.findMany({
      where: { companyId, studentId: { in: studentIds } },
      select: { id: true, studentId: true, status: true, startedAt: true },
    }),
    prisma.autoscuolaCase.findMany({
      where: { companyId, studentId: { in: studentIds }, drivingExamAt: { not: null } },
      select: { studentId: true, drivingExamAt: true },
    }),
    prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        studentId: { in: studentIds },
        type: DRIVING_EXAM_TYPE,
        status: { not: "cancelled" },
      },
      select: { studentId: true, startsAt: true },
    }),
  ]);

  const guidesByStudent = new Map<string, typeof allGuides>();
  for (const g of allGuides) {
    if (!g.studentId) continue; // studentless exam placeholder (not a guide)
    const list = guidesByStudent.get(g.studentId) ?? [];
    list.push(g);
    guidesByStudent.set(g.studentId, list);
  }
  const pathsByStudent = new Map<string, typeof paths>();
  for (const p of paths) {
    const list = pathsByStudent.get(p.studentId) ?? [];
    list.push(p);
    pathsByStudent.set(p.studentId, list);
  }
  const mandatoryIds = new Set<string>();
  for (const [studentId, list] of guidesByStudent) {
    for (const id of mandatoryLessonIds(list, pathsByStudent.get(studentId) ?? [])) {
      mandatoryIds.add(id);
    }
  }

  // Exam day keys per student (case date + exam appointments).
  const examDaysByStudent = new Map<string, Set<string>>();
  const addExamDay = (studentId: string, when: Date | null) => {
    if (!when) return;
    const set = examDaysByStudent.get(studentId) ?? new Set<string>();
    set.add(romeDayKey(when));
    examDaysByStudent.set(studentId, set);
  };
  for (const c of cases) addExamDay(c.studentId, c.drivingExamAt);
  for (const e of examAppointments) {
    if (e.studentId) addExamDay(e.studentId, e.startsAt); // null: studentless exam placeholder
  }

  for (const a of guides) {
    if (!a.studentId) continue; // studentless exam placeholder — not a guide
    const examDays = examDaysByStudent.get(a.studentId);
    flags.set(a.id, {
      mandatoryLesson: mandatoryIds.has(a.id),
      examNextDay: examDays ? examDays.has(nextDayKey(romeDayKey(a.startsAt))) : false,
    });
  }
  return flags;
};

export async function getAutoscuolaAppointmentsFiltered(input?: {
  from?: string | Date | null;
  to?: string | Date | null;
  studentId?: string | null;
  instructorId?: string | null;
  status?: string | null;
  type?: string | null;
  limit?: number | null;
  light?: boolean | null;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    const from = toValidDate(input?.from);
    const to = toValidDate(input?.to);
    const statusFilter = normalizeOptionalFilter(input?.status);
    const typeFilter = normalizeOptionalFilter(input?.type);
    const limit =
      typeof input?.limit === "number" && Number.isFinite(input.limit)
        ? Math.max(1, Math.min(500, Math.trunc(input.limit)))
        : 300; // safe default — prevents unbounded fetches when caller omits limit

    const where: {
      companyId: string;
      startsAt?: { gte?: Date; lt?: Date };
      studentId?: string;
      instructorId?: string;
      status?: string;
      type?: string;
    } = { companyId };

    if (from || to) {
      where.startsAt = {};
      if (from) where.startsAt.gte = from;
      if (to) where.startsAt.lt = to;
    }
    if (input?.studentId) where.studentId = input.studentId;
    if (input?.instructorId) where.instructorId = input.instructorId;
    if (statusFilter) where.status = statusFilter;
    if (typeFilter) where.type = typeFilter;

    // Un ALLIEVO vede solo le proprie guide, qualunque cosa chieda: il
    // `studentId` arriva dalla query string della route, quindi senza questa
    // riga un allievo poteva leggere note, penali e motivi di annullamento dei
    // compagni. Vale a maggior ragione ora che il payload porta il pagellino.
    const callerIsStudent = isStudent(membership.autoscuolaRole);
    if (callerIsStudent) where.studentId = membership.userId;

    // Il pagellino raggiunge l'allievo solo se l'autoscuola gli ha aperto le
    // note sul suo conto: stesso interruttore, nessun setting nuovo.
    const studentNotesEnabled = await (async () => {
      if (!callerIsStudent) return true;
      const service = await prisma.companyService.findFirst({
        where: { companyId, serviceKey: "AUTOSCUOLE" },
        select: { limits: true },
      });
      const limits = (service?.limits ?? {}) as Record<string, unknown>;
      return limits.studentNotesEnabled === true;
    })();

    if (input?.light) {
      const appointments = await prisma.autoscuolaAppointment.findMany({
        where,
        select: {
          id: true,
          companyId: true,
          studentId: true,
          caseId: true,
          slotId: true,
          type: true,
          types: true,
          rating: true,
          // Tipo guida moto individuale (birilli/strada): l'allievo lo vede sulla
          // card della sua guida moto prenotata in home (light branch usato da
          // AllievoHomeScreen). Sui gruppi resta null qui — il tipo del gruppo
          // arriva da groupLessonMotoType (fetchGroupLessonFill).
          motoLessonType: true,
          startsAt: true,
          endsAt: true,
          status: true,
          instructorId: true,
          vehicleId: true,
          locationId: true,
          groupLessonId: true,
          notes: true,
          cancelledAt: true,
          cancellationKind: true,
          cancellationReason: true,
          creditApplied: true,
          paymentRequired: true,
          penaltyAmount: true,
          penaltyCutoffAt: true,
          lateCancellationAction: true,
          replacedByAppointmentId: true,
          createdAt: true,
          updatedAt: true,
          student: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          instructor: {
            select: {
              id: true,
              companyId: true,
              userId: true,
              name: true,
              phone: true,
              status: true,
              createdAt: true,
              updatedAt: true,
            },
          },
          // REG-585/589: anche l'allievo vede chi accompagna il suo esame
          // insieme al principale (decisione di Tiziano, 2026-10-02).
          coInstructors: { select: { instructor: { select: { id: true, name: true } } } },
          vehicle: {
            select: {
              id: true,
              companyId: true,
              name: true,
              plate: true,
              status: true,
              createdAt: true,
              updatedAt: true,
            },
          },
          location: {
            select: {
              id: true,
              companyId: true,
              name: true,
              address: true,
              latitude: true,
              longitude: true,
              placeId: true,
              isDefault: true,
              isPrecise: true,
            },
          },
          // Pagellino: l'allievo lo vede nella sezione Note dell'app. Selezionato
          // sempre (uno spread condizionale qui rompe l'inferenza di Prisma) e
          // SCARTATO nel mapping se l'autoscuola non gli ha aperto le note: il
          // dato non esce comunque dal server.
          evaluations: {
            select: {
              score: true,
              notApplicable: true,
              item: {
                select: { id: true, label: true, scaleMax: true, position: true },
              },
            },
            orderBy: { item: { position: "asc" } },
          },
        },
        orderBy: { startsAt: "asc" },
        ...(limit ? { take: limit } : {}),
      });

      const gridFlags = await buildAppointmentGridFlags(companyId, appointments);
      const glInfo = await fetchGroupLessonFill(appointments.map((a) => a.groupLessonId));
      return {
        success: true,
        data: appointments.map((item) => {
          const gl = item.groupLessonId ? glInfo.get(item.groupLessonId) : null;
          const { coInstructors, ...rest } = item;
          return {
            ...rest,
            // Appiattito a [{id, name}] come nel ramo full e nella bootstrap.
            coInstructors: (coInstructors ?? []).map((row) => row.instructor),
            case: null,
            student: mapCaseStudent(item.student),
            ...(gridFlags.get(item.id) ?? {}),
            groupLessonCapacity: gl?.capacity ?? null,
            groupLessonKind: gl?.kind ?? null,
            groupLessonMotoType: gl?.motoLessonType ?? null,
            groupLessonFilled: gl?.filled ?? null,
            // Stessa forma del ramo full: l'app usa lo stesso aggregatore.
            evaluations: studentNotesEnabled
              ? (item.evaluations ?? []).map((e) => ({
                  itemId: e.item.id,
                  label: e.item.label,
                  scaleMax: e.item.scaleMax,
                  score: e.score,
                  notApplicable: e.notApplicable,
                }))
              : [],
          };
        }),
      };
    }

    const appointments = await prisma.autoscuolaAppointment.findMany({
      where,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
        case: true,
        instructor: true,
        // REG-589: stessa forma del ramo light e della bootstrap, cosi' chi
        // legge da qui non si ritrova il campo mancante senza accorgersene.
        coInstructors: { select: { instructor: { select: { id: true, name: true } } } },
        vehicle: true,
        location: true,
        // Pagellino (REG-443): lo storico guide lato scuola (app istruttore)
        // mostra tutte le voci. Solo su questo ramo: il ramo `light` serve
        // l'app ALLIEVO, che in v1 il pagellino non lo vede.
        evaluations: {
          select: {
            score: true,
            notApplicable: true,
            item: { select: { id: true, label: true, scaleMax: true, position: true } },
          },
          orderBy: { item: { position: "asc" } },
        },
      },
      orderBy: { startsAt: "asc" },
      ...(limit ? { take: limit } : {}),
    });

    const gridFlags = await buildAppointmentGridFlags(companyId, appointments);
    const glInfo = await fetchGroupLessonFill(appointments.map((a) => a.groupLessonId));
    // REG-637: storico pagamento solo sulla lista guide di UN allievo vista
    // dallo staff (schermata Pagamenti dell'app). Mai all'allievo, e mai
    // sull'agenda: lì non serve e costerebbe una lettura in più.
    const paymentHistories =
      input?.studentId && !callerIsStudent
        ? await loadPaymentHistories(companyId, appointments.map((a) => a.id))
        : null;
    // REG-830: chi ha segnato la presenza (riga sotto «Presenza» nell'app), col
    // nome da istruttore. Solo allo staff, come lo storico pagamenti.
    const outcomeNames = callerIsStudent
      ? null
      : await staffDisplayNames(companyId, appointments.map((a) => a.outcomeByUserId));
    return {
      success: true,
      data: appointments.map((item) => {
        const gl = item.groupLessonId ? glInfo.get(item.groupLessonId) : null;
        const { coInstructors, ...rest } = item;
        return {
          ...rest,
          ...(paymentHistories ? { paymentHistory: paymentHistories.get(item.id) ?? [] } : {}),
          outcomeBy:
            outcomeNames && item.outcomeByUserId
              ? { name: outcomeNames.get(item.outcomeByUserId) ?? null }
              : null,
          // Appiattito a [{id, name}] come negli altri rami.
          coInstructors: (coInstructors ?? []).map((row) => row.instructor),
          student: mapCaseStudent(item.student),
          ...(gridFlags.get(item.id) ?? {}),
          groupLessonCapacity: gl?.capacity ?? null,
          groupLessonKind: gl?.kind ?? null,
          groupLessonMotoType: gl?.motoLessonType ?? null,
          groupLessonFilled: gl?.filled ?? null,
          // Come il ramo light: all'allievo con le note spente niente pagellino.
          evaluations: studentNotesEnabled
            ? (item.evaluations ?? []).map((e) => ({
                itemId: e.item.id,
                label: e.item.label,
                scaleMax: e.item.scaleMax,
                score: e.score,
                notApplicable: e.notApplicable,
              }))
            : [],
        };
      }),
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaLatestStudentAppointmentNote(input: {
  studentId?: string | null;
  before?: string | Date | null;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const studentId = (input.studentId ?? "").trim();
    if (!studentId) {
      return { success: false, message: "Allievo non valido." };
    }
    const before = toValidDate(input.before) ?? new Date();

    const latestWithNote = await prisma.autoscuolaAppointment.findFirst({
      where: {
        companyId,
        studentId,
        startsAt: { lt: before },
        status: { not: "cancelled" },
        NOT: [{ notes: null }, { notes: "" }],
      },
      select: {
        id: true,
        startsAt: true,
        notes: true,
      },
      orderBy: { startsAt: "desc" },
    });

    return {
      success: true,
      data: latestWithNote
        ? {
            appointmentId: latestWithNote.id,
            startsAt: latestWithNote.startsAt,
            note: (latestWithNote.notes ?? "").trim(),
          }
        : null,
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * Quale dei `vehicleIds` e' gia' riservato in [startsAt, endsAt) da UN'ALTRA
 * guida (come `vehicleId` principale o via la join appointmentVehicles — auto
 * al seguito e moto aggiuntive comprese) o da un container di guida di gruppo.
 * Usata quando si MODIFICANO i veicoli di una guida; i percorsi di creazione
 * fanno la loro scansione combinata.
 *
 * REG-609: torna l'id del veicolo (e se l'impegno e' una guida di gruppo)
 * invece di un `true` muto, cosi' il messaggio puo' nominarlo.
 */
const findVehicleReservationConflict = async ({
  companyId,
  startsAt,
  endsAt,
  vehicleIds,
  excludeAppointmentId,
}: {
  companyId: string;
  startsAt: Date;
  endsAt: Date;
  vehicleIds: string[];
  excludeAppointmentId?: string;
}): Promise<{ vehicleId: string | null; inGroupLesson: boolean } | null> => {
  const reserved = Array.from(new Set(vehicleIds.filter(Boolean)));
  if (!reserved.length) return null;
  const [appointmentConflict, containerConflict] = await Promise.all([
    prisma.autoscuolaAppointment.findFirst({
      where: {
        companyId,
        status: { notIn: ["cancelled"] },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
        OR: [
          { vehicleId: { in: reserved } },
          { appointmentVehicles: { some: { vehicleId: { in: reserved } } } },
        ],
      },
      select: {
        id: true,
        vehicleId: true,
        appointmentVehicles: { select: { vehicleId: true } },
      },
    }),
    findGroupContainerConflict({ companyId, startsAt, endsAt, vehicleIds: reserved }),
  ]);
  // L'appuntamento vince sul container solo perche' e' il caso piu' comune:
  // il messaggio nomina comunque un veicolo davvero in conflitto.
  const blocking = appointmentConflict
    ? { row: appointmentConflict, inGroupLesson: false }
    : containerConflict
      ? { row: containerConflict, inGroupLesson: true }
      : null;
  if (!blocking) return null;
  const busy = new Set(busyVehicleIds(blocking.row));
  return {
    vehicleId: reserved.find((id) => busy.has(id)) ?? null,
    inGroupLesson: blocking.inGroupLesson,
  };
};

/** "17/10 09:00" — l'etichetta con cui i messaggi del batch nominano lo slot. */
const formatSlotLabel = (startsAt: Date) =>
  startsAt.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Rome",
  });

/**
 * Nome dei veicoli per id, per i messaggi di conflitto. Si chiama SOLO quando
 * un conflitto c'e' davvero: sul percorso felice non costa niente.
 */
const loadVehicleNames = async (companyId: string, vehicleIds: readonly string[]) => {
  const ids = Array.from(new Set(vehicleIds.filter(Boolean)));
  if (!ids.length) return new Map<string, string>();
  const rows = await prisma.autoscuolaVehicle.findMany({
    where: { id: { in: ids }, companyId },
    select: { id: true, name: true },
  });
  return new Map(rows.map((v) => [v.id, v.name]));
};

/**
 * La frase di conflitto gia' pronta: carica il nome del mezzo e lo infila
 * nella descrizione. Senza maiuscola iniziale ne' punto — chi la usa decide
 * se e' una frase a se' (`asSentence`) o la coda di "Conflitto per lo slot...".
 */
const conflictClause = async (companyId: string, reason: ConflictReason) => {
  if (reason.kind !== "vehicle") return describeConflict(reason);
  const names = await loadVehicleNames(companyId, [reason.vehicleId]);
  return describeConflict(reason, names.get(reason.vehicleId));
};

export async function createAutoscuolaAppointment(
  input: z.infer<typeof createAppointmentSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    const payload = createAppointmentSchema.parse(input);
    const requestedType = normalizeLessonType(payload.type);
    const requestedTypes = payload.types?.map(normalizeLessonType).filter(Boolean) ?? [];
    const isInstructorActor =
      isInstructor(membership.autoscuolaRole) && membership.role !== "admin";
    const isStudentActor =
      membership.autoscuolaRole === "STUDENT" && membership.role !== "admin";
    const isOwnerOrAdminActor =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);

    let resolvedInstructorId = payload.instructorId;
    if (isStudentActor) {
      // Governance resolved with cascade cluster → company for this student.
      // Prenotazione «solo eccezioni»: modalità aperta, oppure eccezione
      // «ultimo minuto» con la guida che inizia dentro la finestra.
      const { loadStudentBookingPolicies } = await import("@/lib/autoscuole/student-booking-policy-loader");
      const {
        canStudentUseBookingChannel,
        studentFreeBookingDeniedMessage,
        studentFreeBookingUntil,
        studentLastMinuteOutOfWindowMessage,
      } = await import("@/lib/autoscuole/student-booking-policy");
      const studentPolicy = (await loadStudentBookingPolicies(companyId, [payload.studentId])).get(payload.studentId);
      if (!studentPolicy || !canStudentUseBookingChannel({ ...studentPolicy, hold: null }, "free")) {
        return {
          success: false,
          message: studentPolicy
            ? studentFreeBookingDeniedMessage(studentPolicy)
            : "Allievo non valido.",
        };
      }
      const lastMinuteUntil = studentFreeBookingUntil(studentPolicy);
      if (lastMinuteUntil && new Date(payload.startsAt).getTime() >= lastMinuteUntil.getTime()) {
        return { success: false, message: studentLastMinuteOutOfWindowMessage(studentPolicy) };
      }
      if (payload.studentId !== membership.userId) {
        return {
          success: false,
          message: "Puoi prenotare solo per il tuo profilo allievo.",
        };
      }
    } else if (isInstructorActor) {
      const ownInstructor = await getOwnInstructorProfile(
        companyId,
        membership.userId,
      );
      if (!ownInstructor) {
        return {
          success: false,
          message: "Profilo istruttore non trovato per questo account.",
        };
      }
      resolvedInstructorId = ownInstructor.id;
      // Governance resolved with cascade cluster → company for this instructor.
      const governance = await getBookingGovernanceForInstructor(companyId, ownInstructor.id);
      if (!isInstructorAppBookingEnabled(governance)) {
        return {
          success: false,
          message: "La prenotazione da app è abilitata solo per allievi.",
        };
      }
    } else if (!isOwnerOrAdminActor) {
      return { success: false, message: "Operazione non consentita." };
    }

    // Instructor cluster lock enforcement for students
    if (isStudentActor) {
      const { resolveEffectiveBookingSettings } = await import("@/lib/autoscuole/instructor-clusters");
      const clusterSettings = await resolveEffectiveBookingSettings(companyId, payload.studentId, {
        bookingSlotDurations: [],
        roundedHoursOnly: false,
      });
      if (clusterSettings.isLockedToInstructor && clusterSettings.assignedInstructorId) {
        if (resolvedInstructorId !== clusterSettings.assignedInstructorId) {
          return {
            success: false,
            message: "Puoi prenotare solo con il tuo istruttore assegnato.",
          };
        }
      }
    }

    // Blocco prenotazioni: ferma solo l'auto-prenotazione dell'allievo — la
    // regola sta in `bookingBlockStops` (REG-499), che spiega anche perché
    // l'istruttore non va fermato. Lo stato serve comunque a tutti: per chi non
    // viene fermato diventa il warning qui sotto.
    const bookingInitiator: BookingInitiator = isStudentActor
      ? "student"
      : isInstructorActor
        ? "instructor"
        : "staff";
    const studentBlocked = await getStudentBookingBlockStatus(companyId, payload.studentId);
    if (studentBlocked && bookingBlockStops(bookingInitiator)) {
      return {
        success: false,
        message:
          "Le tue prenotazioni sono temporaneamente sospese. Contatta la segreteria.",
      };
    }

    // Weekly booking limit enforcement — cluster settings override company defaults
    const weeklyLimitSettings = await (async () => {
      const svc = await prisma.companyService.findFirst({
        where: { companyId, serviceKey: "AUTOSCUOLE" },
        select: { limits: true },
      });
      const lim = (svc?.limits ?? {}) as Record<string, unknown>;
      // Waterfall: the student's cluster (assigned autonomous instructor) wins
      // over the company default; an unset cluster value inherits the company.
      const { resolveEffectiveBookingSettings, buildCompanyBookingDefaults } = await import("@/lib/autoscuole/instructor-clusters");
      const effective = await resolveEffectiveBookingSettings(companyId, payload.studentId, buildCompanyBookingDefaults(lim));
      const enabled = effective.weeklyBookingLimitEnabled;
      const limit = effective.weeklyBookingLimit;
      // REG-782: guide o ore (minuti), secondo l'autoscuola o il cluster.
      const weeklyLimit = weeklyLimitFrom(effective);
      // Exam priority is a company-wide policy (not cluster-overridable).
      const examPriorityEnabled = lim.examPriorityEnabled === true;
      const examPriorityDaysBeforeExam =
        typeof lim.examPriorityDaysBeforeExam === "number" && lim.examPriorityDaysBeforeExam >= 1
          ? lim.examPriorityDaysBeforeExam
          : 14;
      return {
        enabled,
        limit,
        examPriorityEnabled,
        examPriorityDaysBeforeExam,
        countsGroupLessons: weeklyLimitCountsGroupLessons(lim),
        weeklyLimit,
      };
    })();

    // REG-781: un esame non conta nel limite, quindi non lo fa scattare.
    if (
      weeklyLimitSettings.enabled &&
      !payload.skipWeeklyLimitCheck &&
      countsTowardWeeklyLimit({ type: requestedType })
    ) {
      // Check if student is exempt
      const memberRecord = await prisma.companyMember.findFirst({
        where: { companyId, userId: payload.studentId },
        select: { weeklyBookingLimitExempt: true },
      });
      const isExempt = memberRecord?.weeklyBookingLimitExempt === true;

      if (!isExempt) {
        // Students with exam priority bypass the weekly limit entirely
        let bypassLimit = false;
        if (weeklyLimitSettings.examPriorityEnabled) {
          const { hasExamPriority } = await import("@/lib/autoscuole/exam-priority");
          bypassLimit = await hasExamPriority(
            companyId,
            payload.studentId,
            weeklyLimitSettings.examPriorityDaysBeforeExam,
          );
        }
        const effectiveLimit = weeklyLimitSettings.limit;
        if (bypassLimit) {
          // Skip count check — exam priority students have no weekly limit
        } else {

        // Guide di guida della settimana (lun–dom) dello slot prenotato, REG-781.
        const usage = await countStudentWeeklyLessons({
          companyId,
          studentId: payload.studentId,
          at: new Date(payload.startsAt),
          includeGroupLessons: weeklyLimitSettings.countsGroupLessons,
        });
        const limit = weeklyLimitSettings.weeklyLimit;
        const startsAtDate = new Date(payload.startsAt);
        const adding = {
          lessons: 1,
          minutes: lessonMinutes(startsAtDate, payload.endsAt ? new Date(payload.endsAt) : null),
        };

        if (exceedsWeeklyLimit(limit, usage, adding)) {
          if (isStudentActor) {
            return {
              success: false,
              message: `Hai raggiunto il limite di ${formatWeeklyLimit(limit)} a settimana. Non puoi prenotare altre guide per questa settimana.`,
              code: "WEEKLY_LIMIT_REACHED" as const,
            };
          }
          // Instructor or Admin: return warning but don't block (unless skipWeeklyLimitCheck is false and they haven't confirmed)
          if (isInstructorActor || isOwnerOrAdminActor) {
            return {
              success: false,
              message: `L'allievo supera il limite di ${formatWeeklyLimit(limit)} a settimana (ne ha già ${formatWeeklyUsage(limit, usage)}). Vuoi procedere comunque?`,
              code: "WEEKLY_LIMIT_CONFIRM" as const,
              weeklyLimitData: {
                current: usage.lessons,
                limit: effectiveLimit,
                unit: limit.unit,
                currentMinutes: usage.minutes,
                limitMinutes: limit.minutes,
              },
            };
          }
        }
        }  // end else (bypassLimit)
      }
    }

    // REG-784: crediti obbligatori. L'allievo senza crediti non prenota; lo
    // staff viene avvisato e può confermare (la guida nasce «da pagare»).
    // Gli esami non usano crediti.
    if (!isAnyExam(requestedType)) {
      const creditsBlock = await lessonCreditsGate({
        companyId,
        studentId: payload.studentId,
        cost: creditCost(
          (await getAutoscuolaPaymentConfig({ companyId })).lessonCreditUnit,
          new Date(payload.startsAt),
          payload.endsAt ? new Date(payload.endsAt) : null,
        ),
        isStudentActor,
        confirmed: payload.confirmLessonCredits === true,
      });
      if (creditsBlock) return creditsBlock;
    }

    // Proposte ritirate: una guida creata dall'istruttore è sempre confermata,
    // non si invia più alcuna "proposta" da accettare.
    const appointmentStatus = payload.status ?? "scheduled";

    const [student, instructor, vehicle, lessonPolicy] = await Promise.all([
      prisma.companyMember.findFirst({
        where: {
          companyId,
          autoscuolaRole: "STUDENT",
          userId: payload.studentId,
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
        },
      }),
      prisma.autoscuolaInstructor.findFirst({
        where: { id: resolvedInstructorId, companyId },
      }),
      payload.vehicleId
        ? prisma.autoscuolaVehicle.findFirst({
            where: { id: payload.vehicleId, companyId },
          })
        : Promise.resolve(null),
      getLessonPolicyForCompany(companyId),
    ]);

    if (!student || !instructor) {
      return {
        success: false,
        message: "Seleziona allievo e istruttore validi.",
      };
    }
    if (payload.vehicleId && !vehicle) {
      return {
        success: false,
        message: "Veicolo non valido.",
      };
    }

    // Follow car + extra motos: allowed ONLY when the primary vehicle is a
    // moto (a car guida carries a single vehicle), and each must be a
    // company-owned active vehicle — extras additionally must be motos.
    // Previously this path accepted them with NO validation at all.
    const singleExtraIds = [
      payload.followVehicleId,
      ...(payload.extraMotoVehicleIds ?? []),
    ].filter((id): id is string => Boolean(id));
    if (singleExtraIds.length) {
      if (!vehicle || !isMotoLicenseCategory(vehicle.licenseCategory)) {
        return {
          success: false,
          message: "Auto al seguito e moto aggiuntive sono consentite solo sulle guide in moto.",
        };
      }
      const extraVehicles = await prisma.autoscuolaVehicle.findMany({
        where: { id: { in: singleExtraIds }, companyId, status: "active" },
        select: { id: true, licenseCategory: true },
      });
      const validExtraIds = new Set(extraVehicles.map((v) => v.id));
      if (!singleExtraIds.every((id) => validExtraIds.has(id))) {
        return { success: false, message: "Veicolo aggiuntivo non valido." };
      }
      const extraMotoSet = new Set(payload.extraMotoVehicleIds ?? []);
      const motosValid = extraVehicles
        .filter((v) => extraMotoSet.has(v.id))
        .every((v) => isMotoLicenseCategory(v.licenseCategory));
      if (!motosValid) {
        return { success: false, message: "I veicoli aggiuntivi devono essere moto." };
      }
    }

    // REG-831: il tipo di guida non è mai obbligatorio, nemmeno con la policy
    // attiva. Se c'è si controlla, se manca la guida resta «guida».
    if (requestedType && !isLessonAllowedType(requestedType)) {
      return {
        success: false,
        message: "Tipo guida non valido.",
      };
    }
    if (requestedTypes.length && !requestedTypes.every(isLessonAllowedType)) {
      return {
        success: false,
        message: "Uno o più tipi guida non validi.",
      };
    }
    const resolvedType = requestedType || requestedTypes[0] || "guida";
    const resolvedTypes = requestedTypes.length ? requestedTypes : [resolvedType];

    const slotTime = new Date(payload.startsAt);
    if (Number.isNaN(slotTime.getTime())) {
      return { success: false, message: "Orario di inizio non valido." };
    }
    if (!payload.allowPast && slotTime.getTime() < Date.now()) {
      return {
        success: false,
        message: "Non puoi prenotare una guida nel passato.",
      };
    }
    const slotEnd = payload.endsAt
      ? new Date(payload.endsAt)
      : new Date(slotTime.getTime() + 30 * 60 * 1000);
    if (Number.isNaN(slotEnd.getTime()) || slotEnd <= slotTime) {
      return {
        success: false,
        message: "Orario di fine non valido.",
      };
    }
    if (exceedsMaxLessonDuration(slotTime, slotEnd)) {
      return { success: false, message: LESSON_TOO_LONG_MESSAGE };
    }
    const warnings: string[] = [];
    // Qui ci arriva solo chi il blocco non ferma (l'allievo bloccato è già
    // tornato indietro sopra): istruttore compreso, dal REG-499 — prenota, ma
    // che almeno sappia che quell'allievo è bloccato.
    if (studentBlocked) {
      warnings.push("Attenzione: l'allievo ha le prenotazioni bloccate.");
    }
    if (
      lessonPolicy.lessonPolicyEnabled &&
      lessonPolicy.lessonRequiredTypesEnabled &&
      lessonPolicy.lessonRequiredTypes.length
    ) {
      const coverage = await getStudentLessonPolicyCoverage({
        companyId,
        studentId: payload.studentId,
        policy: lessonPolicy,
      });
      const selectedPolicyTypes = resolvedTypes.filter(isLessonPolicyType);
      const coversAnyMissing = selectedPolicyTypes.some((t) => coverage.missingRequiredTypes.includes(t));
      if (
        coverage.missingRequiredTypes.length &&
        !coversAnyMissing
      ) {
        warnings.push(
          `Tipo guida non prioritario rispetto ai tipi ancora mancanti (${formatLessonTypesList(
            coverage.missingRequiredTypes,
          )}).`,
        );
      }
    }
    if (lessonPolicy.lessonPolicyEnabled) {
      const policyTypes = resolvedTypes.filter(isLessonPolicyType);
      const disallowed = policyTypes.filter(
        (t) => !isLessonTypeAllowedForInterval({ policy: lessonPolicy, lessonType: t, startsAt: slotTime, endsAt: slotEnd }),
      );
      if (disallowed.length) {
        warnings.push("Il tipo guida selezionato è fuori dalla finestra configurata.");
      }
    }

    const scanStart = new Date(slotTime);
    scanStart.setDate(scanStart.getDate() - 1);
    const scanEnd = new Date(slotEnd);
    scanEnd.setDate(scanEnd.getDate() + 1);

    // A lesson may reserve more than one vehicle (moto + follow car). Catch a
    // conflict on ANY reserved vehicle, whether the other appointment uses it as
    // its primary `vehicleId` or as a secondary (follow) row in the join.
    const reservedVehicles = buildReservedVehicles({
      primaryVehicleId: payload.vehicleId,
      extraMotoVehicleIds: payload.extraMotoVehicleIds,
      followVehicleId: payload.followVehicleId,
    });
    const reservedVehicleIds = reservedVehicles.map((v) => v.id);
    const conflictOr: Array<Record<string, unknown>> = [
      { instructorId: resolvedInstructorId },
      // REG-591: l'istruttore e' occupato anche quando ACCOMPAGNA la guida di
      // un collega (guida di gruppo o esame a due). Senza questo ramo il
      // controllo lo vedeva libero e si creava una doppia prenotazione.
      { coInstructors: { some: { instructorId: resolvedInstructorId } } },
    ];
    for (const vehicleId of reservedVehicleIds) {
      conflictOr.push({ vehicleId });
    }
    if (reservedVehicleIds.length) {
      conflictOr.push({
        appointmentVehicles: { some: { vehicleId: { in: reservedVehicleIds } } },
      });
    }
    // Same-student overlap: an allievo cannot have two engagements at the same
    // time, even with different instructor+vehicle. Checked in the same scan.
    if (payload.studentId) {
      conflictOr.push({ studentId: payload.studentId });
    }
    const conflicts = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        startsAt: { gte: scanStart, lt: scanEnd },
        status: { notIn: ["cancelled"] },
        OR: conflictOr,
      },
      // REG-609: senza la join non si distingue un'auto occupata come veicolo
      // principale da una occupata come auto al seguito di un collega.
      include: { appointmentVehicles: { select: { vehicleId: true } } },
    });
    const overlapsSlot = (item: { startsAt: Date; endsAt: Date | null }) => {
      const start = item.startsAt;
      const end = item.endsAt ?? new Date(start.getTime() + 30 * 60 * 1000);
      return start < slotEnd && end > slotTime;
    };
    // HARD block, non aggirabile con skipConflictCheck: il "prenota comunque"
    // serve a forzare su istruttore/veicolo, non a duplicare l'allievo
    // (segnalazione Macchiavello 29/07: stesso allievo, stessa ora, 2 istruttori).
    const studentConflict =
      payload.studentId &&
      conflicts.some(
        (item) => item.studentId === payload.studentId && overlapsSlot(item),
      );
    if (studentConflict) {
      return {
        success: false,
        message: "L'allievo ha già una guida o un esame in quell'orario.",
      };
    }
    const blockingAppointment = conflicts.find(
      (item) => item.studentId !== payload.studentId && overlapsSlot(item),
    );
    if (blockingAppointment && !payload.skipConflictCheck) {
      // REG-609: "istruttore o veicolo" non diceva niente a nessuno. Se a
      // bloccare e' un mezzo lo nominiamo; altrimenti e' l'istruttore.
      const busy = pickConflictingVehicle(
        reservedVehicles,
        busyVehicleIds(blockingAppointment),
      );
      const clause = await conflictClause(
        companyId,
        busy
          ? { kind: "vehicle", vehicleId: busy.id, role: busy.role }
          : { kind: "instructor" },
      );
      return { success: false, message: asSentence(clause) };
    }

    // Check overlap with instructor blocks (sick leave, unavailability, etc.)
    if (resolvedInstructorId) {
      const blockConflicts = await prisma.autoscuolaInstructorBlock.findMany({
        where: {
          companyId,
          instructorId: resolvedInstructorId,
          startsAt: { lt: slotEnd },
          endsAt: { gt: slotTime },
        },
        select: { id: true },
      });
      if (blockConflicts.length > 0) {
        return {
          success: false,
          message: "L'istruttore non è disponibile in quell'orario (slot bloccato).",
        };
      }
    }

    // Group-lesson containers reserve instructor + vehicles even with zero
    // participants (no appointment rows) — the scan above cannot see them.
    if (!payload.skipConflictCheck) {
      const containerConflict = await findGroupContainerConflict({
        companyId,
        startsAt: slotTime,
        endsAt: slotEnd,
        instructorId: resolvedInstructorId,
        vehicleIds: reservedVehicleIds,
      });
      if (containerConflict) {
        const busy = pickConflictingVehicle(
          reservedVehicles,
          busyVehicleIds(containerConflict),
        );
        const clause = await conflictClause(
          companyId,
          busy
            ? { kind: "vehicle", vehicleId: busy.id, role: busy.role, inGroupLesson: true }
            : { kind: "instructor", inGroupLesson: true },
        );
        return { success: false, message: asSentence(clause) };
      }
    }

    // Validate location ownership (must belong to same company, non-archived).
    // If caller didn't specify a location, fall back to the company default sede.
    let resolvedLocationId: string | null = payload.locationId ?? null;
    if (resolvedLocationId) {
      const loc = await prisma.autoscuolaLocation.findFirst({
        where: { id: resolvedLocationId, companyId, archivedAt: null },
        select: { id: true },
      });
      if (!loc) {
        return { success: false, message: "Luogo non valido per questa autoscuola." };
      }
    } else {
      // REG-725: senza luogo e con la scelta ambigua (più luoghi fanno patente
      // e cambio della guida, sede esclusa) si rifiuta, come fa la UI.
      if (
        !isAnyExam(requestedType) &&
        payload.locationOptional !== true &&
        (await isStaffLessonLocationAmbiguous({
          companyId,
          studentId: payload.studentId,
          vehicleId: payload.vehicleId ?? null,
        }))
      ) {
        return { success: false, message: LOCATION_REQUIRED_MESSAGE, code: "LOCATION_REQUIRED" };
      }
      const defaultLoc = await prisma.autoscuolaLocation.findFirst({
        where: { companyId, isDefault: true, archivedAt: null },
        select: { id: true },
      });
      resolvedLocationId = defaultLoc?.id ?? null;
    }

    // ── Pausa fra le guide (REG-484) ─────────────────────────────────────
    // Dopo la guida nasce un blocco-slot sull'istruttore, lungo quanto il
    // buffer dell'autoscuola. Se quella guida riempie esattamente il buco fra
    // due impegni, la pausa non ci sta: allo staff lo diciamo e chiediamo
    // conferma (all'allievo no — non decide lui l'agenda dell'istruttore).
    const lessonBufferMinutes = resolveLessonBufferMinutes(
      await getCachedCompanyServiceLimits(companyId),
    );
    if (lessonBufferMinutes > 0 && !isStudentActor && !payload.confirmNoBuffer) {
      const noRoom = await lacksRoomForLessonBuffer({
        companyId,
        instructorId: resolvedInstructorId,
        lessonEndsAt: slotEnd,
        bufferMinutes: lessonBufferMinutes,
      });
      if (noRoom) {
        return {
          success: false,
          message: "Non avrai tempo per una pausa. Vuoi procedere comunque?",
          code: "LESSON_BUFFER_CONFIRM" as const,
        };
      }
    }

    const appointmentId = randomUUID();
    // REG-758: l'avviso «guida fissata» va solo a chi non se l'è prenotata da sé.
    const creationNotice = isStudentActor
      ? null
      : await creationNoticeFor({ companyId, type: resolvedTypes[0], startsAt: slotTime });
    const appointment = await prisma.$transaction(async (tx) => {
      const paymentSnapshot = await prepareAppointmentPaymentSnapshot({
        prisma: tx as never,
        companyId,
        studentId: payload.studentId,
        startsAt: slotTime,
        endsAt: slotEnd,
        appointmentId,
        actorUserId: membership.userId,
      });

        return tx.autoscuolaAppointment.create({
          data: {
            id: appointmentId,
            companyId,
            studentId: payload.studentId,
            // L'allievo può prenotare anche da questa action (rotta
            // appointments, solo per sé): allora la fonte è la sua.
            bookingSource: isStudentActor
              ? BOOKING_SOURCE.studentSelf
              : staffBookingSource(isInstructorActor),
            creationNotice,
            caseId: payload.caseId || null,
            type: resolvedTypes[0],
            types: resolvedTypes,
            startsAt: slotTime,
            endsAt: slotEnd,
            status: appointmentStatus,
            instructorId: resolvedInstructorId,
            vehicleId: payload.vehicleId ?? null,
            motoLessonType: payload.motoLessonType ?? null,
            locationId: resolvedLocationId,
          notes: payload.notes ?? null,
          paymentRequired: paymentSnapshot.paymentRequired,
          paymentStatus: paymentSnapshot.paymentStatus,
          priceAmount: paymentSnapshot.priceAmount,
          penaltyAmount: paymentSnapshot.penaltyAmount,
          penaltyCutoffAt: paymentSnapshot.penaltyCutoffAt,
          paidAmount: paymentSnapshot.paidAmount,
          invoiceStatus: paymentSnapshot.invoiceStatus,
          creditApplied: paymentSnapshot.creditApplied,
          creditAmount: paymentSnapshot.creditAmount,
          creditUnit: paymentSnapshot.creditUnit,
          manualPaymentStatus: paymentSnapshot.manualPaymentStatus ?? null,
          // Reserve every vehicle this lesson uses (primary moto + any extra
          // motos + follow car), de-duped by vehicleId.
          ...(payload.vehicleId
            ? {
                appointmentVehicles: {
                  create: buildAppointmentVehicleRows({
                    primaryVehicleId: payload.vehicleId,
                    extraMotoVehicleIds: payload.extraMotoVehicleIds,
                    followVehicleId: payload.followVehicleId,
                  }),
                },
              }
            : {}),
        },
      });
    });

    // ── Pausa fra le guide (REG-484) ─────────────────────────────────────
    // Il blocco nasce subito dopo la guida, sull'istruttore. Se lo spazio non
    // c'è (guida che riempie esattamente il buco fra due impegni) il blocco
    // viene saltato: allo staff l'abbiamo già chiesto qui sopra.
    await createLessonBufferBlock({
      companyId,
      instructorId: resolvedInstructorId,
      endsAt: slotEnd,
      bufferMinutes: lessonBufferMinutes,
    });

    await invalidateAgendaAndPaymentsCache(companyId);
    // REG-742: l'allievo si è prenotato da solo (rotta appointments).
    if (isStudentActor) scheduleStudentBookingNotice(appointment.id);

    // Serialize Decimal fields for client component compatibility
    const serializedAppointment = {
      ...appointment,
      priceAmount: Number(appointment.priceAmount),
      penaltyAmount: Number(appointment.penaltyAmount),
      paidAmount: Number(appointment.paidAmount),
    };

    return {
      success: true,
      data: serializedAppointment,
      message: "Appuntamento creato.",
      ...(warnings.length ? { warnings } : {}),
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Batch appointment creation (multi-booking from instructor app)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Prova a vuoto della prenotazione multipla (REG-611)
// ---------------------------------------------------------------------------

const checkAppointmentBatchSchema = z.object({
  instructorId: z.string().uuid(),
  vehicleId: z.string().uuid().optional().nullable(),
  /** L'auto al seguito condivisa da tutte le date. */
  followVehicleId: z.string().uuid().optional().nullable(),
  extraMotoVehicleIds: z.array(z.string().uuid()).optional(),
  entries: z
    .array(
      z.object({
        startsAt: z.string().min(1),
        endsAt: z.string().min(1),
        /** Scelta solo per QUESTA data: assente = eredita, null = nessuna. */
        followVehicleId: z.string().uuid().nullable().optional(),
      }),
    )
    .min(1)
    .max(20),
});

export type BatchCheckEntry = {
  index: number;
  startsAt: string;
  endsAt: string;
  /** Il motivo per cui non va; assente = la data e' libera. */
  conflict?: {
    kind: "instructor" | "block" | "overlap" | "vehicle";
    /** Vero se a bloccare e' il contenitore di una guida di gruppo. */
    inGroupLesson?: boolean;
    role?: "primary" | "extra_moto" | "follow";
    vehicleId?: string;
    vehicleName?: string;
    /** La frase gia' pronta, le stesse parole dei messaggi di errore. */
    label: string;
  };
  /**
   * Le auto al seguito libere in QUESTO slot. Valorizzata solo quando il
   * conflitto e' sull'auto al seguito: e' l'unico caso in cui cambiare mezzo
   * risolve. Lista vuota = non c'e' nessuna auto libera a quell'ora.
   */
  freeFollowCars?: Array<{ id: string; name: string; transmission: string | null }>;
};

/**
 * Dice quali date della prenotazione multipla si possono creare e quali no,
 * **senza scrivere niente**.
 *
 * Nasce per REG-608: con una sola auto al seguito per tutte le date, bastava
 * che fosse occupata una volta per far fallire l'intera prenotazione, e il
 * messaggio non diceva nemmeno quale auto fosse. Qui si torna il quadro
 * completo piu' le auto libere in ciascuno slot problematico, cosi' si puo'
 * scegliere la sostituta invece di ricominciare da capo.
 *
 * NON controlla il limite settimanale: quella e' una conferma a parte che il
 * client gestisce gia' al momento della creazione vera.
 */
export async function checkAutoscuolaAppointmentBatch(
  input: z.infer<typeof checkAppointmentBatchSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    const payload = checkAppointmentBatchSchema.parse(input);

    const isInstructorActor =
      isInstructor(membership.autoscuolaRole) && membership.role !== "admin";
    const isOwnerOrAdminActor =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);
    if (!isInstructorActor && !isOwnerOrAdminActor) {
      return { success: false as const, message: "Operazione non consentita." };
    }

    // Un istruttore puo' interrogare solo la PROPRIA agenda: altrimenti la
    // prova a vuoto diventerebbe un modo per sbirciare quella dei colleghi.
    let resolvedInstructorId = payload.instructorId;
    if (isInstructorActor) {
      const ownInstructor = await getOwnInstructorProfile(companyId, membership.userId);
      if (!ownInstructor) {
        return {
          success: false as const,
          message: "Profilo istruttore non trovato per questo account.",
        };
      }
      resolvedInstructorId = ownInstructor.id;
    }

    const parsed = payload.entries.map((entry) => ({
      startsAt: new Date(entry.startsAt),
      endsAt: new Date(entry.endsAt),
      followVehicleId: effectiveFollowVehicleId(payload.followVehicleId, entry.followVehicleId),
    }));
    if (
      parsed.some(
        (e) =>
          Number.isNaN(e.startsAt.getTime()) ||
          Number.isNaN(e.endsAt.getTime()) ||
          e.endsAt <= e.startsAt,
      )
    ) {
      return { success: false as const, message: "Uno o più intervalli orari non validi." };
    }
    if (parsed.some((e) => exceedsMaxLessonDuration(e.startsAt, e.endsAt))) {
      return { success: false as const, message: LESSON_TOO_LONG_MESSAGE };
    }

    const conflicts = await scanEntryConflicts({
      companyId,
      instructorId: resolvedInstructorId,
      entries: parsed.map((entry) => ({
        startsAt: entry.startsAt,
        endsAt: entry.endsAt,
        reserved: buildReservedVehicles({
          primaryVehicleId: payload.vehicleId,
          extraMotoVehicleIds: payload.extraMotoVehicleIds,
          followVehicleId: entry.followVehicleId,
        }),
      })),
    });

    // Le auto libere servono SOLO dove il problema e' l'auto al seguito: su un
    // istruttore occupato o una moto presa, cambiare macchina non risolve.
    const followConflictIndexes = conflicts
      .map((c, index) => (c && c.kind === "vehicle" && c.role === "follow" ? index : -1))
      .filter((index) => index >= 0);
    const freeBySlot = await listFreeFollowCarsForSlots({
      companyId,
      slots: followConflictIndexes.map((index) => ({
        key: String(index),
        startsAt: parsed[index].startsAt,
        endsAt: parsed[index].endsAt,
      })),
    });

    const names = await loadVehicleNames(
      companyId,
      conflicts.flatMap((c) => (c && c.kind === "vehicle" ? [c.vehicleId] : [])),
    );

    const entries: BatchCheckEntry[] = parsed.map((entry, index) => {
      const conflict = conflicts[index];
      const base: BatchCheckEntry = {
        index,
        startsAt: entry.startsAt.toISOString(),
        endsAt: entry.endsAt.toISOString(),
      };
      if (!conflict) return base;
      if (conflict.kind === "overlap") {
        return {
          ...base,
          conflict: {
            kind: "overlap",
            label: "si sovrappone a un'altra guida di questa prenotazione",
          },
        };
      }
      const vehicleName =
        conflict.kind === "vehicle" ? names.get(conflict.vehicleId) : undefined;
      return {
        ...base,
        conflict: {
          kind: conflict.kind,
          ...(conflict.kind === "vehicle"
            ? { role: conflict.role, vehicleId: conflict.vehicleId, vehicleName }
            : {}),
          ...("inGroupLesson" in conflict ? { inGroupLesson: conflict.inGroupLesson } : {}),
          label: describeConflict(conflict, vehicleName),
        },
        ...(conflict.kind === "vehicle" && conflict.role === "follow"
          ? { freeFollowCars: freeBySlot.get(String(index)) ?? [] }
          : {}),
      };
    });

    // La scorciatoia: un'auto libera in TUTTE le date in conflitto si sceglie
    // con un clic solo. Se non ce n'e' nessuna, si decide data per data.
    const freeLists = followConflictIndexes.map((index) => freeBySlot.get(String(index)) ?? []);
    const suggestedForAll =
      freeLists.length > 0 && freeLists.every((list) => list.length > 0)
        ? (freeLists[0].find((car) =>
            freeLists.every((list) => list.some((c) => c.id === car.id)),
          ) ?? null)
        : null;

    return {
      success: true as const,
      data: {
        entries,
        freeCount: entries.filter((e) => !e.conflict).length,
        conflictCount: entries.filter((e) => e.conflict).length,
        suggestedForAll,
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const createAppointmentBatchSchema = z.object({
  studentId: z.string().uuid(),
  instructorId: z.string().uuid(),
  vehicleId: z.string().uuid().optional().nullable(),
  // L'auto al seguito e le moto aggiuntive valgono per tutte le date del
  // gruppo. REG-612: la SOLA auto al seguito si puo' poi cambiare data per
  // data (`entries[].followVehicleId`), perche' con un mezzo occupato in una
  // data sola saltava l'intera prenotazione.
  followVehicleId: z.string().uuid().optional().nullable(),
  extraMotoVehicleIds: z.array(z.string().uuid()).optional(),
  motoLessonType: z.enum(MOTO_LESSON_TYPES).nullable().optional(),
  locationId: z.string().uuid().optional().nullable(),
  type: z.string().optional(),
  types: z.array(z.string()).optional(),
  // REG-590: la nota del form si applica a OGNI guida del batch (gli altri
  // campi condivisi si comportano cosi'). Il form web ha il campo Note anche
  // in multipla: senza questo la nota sparirebbe in silenzio. REG-625: una
  // data con la sua `entries[].notes` usa quella al posto di questa.
  notes: z.string().optional(),
  skipWeeklyLimitCheck: z.boolean().optional(),
  // Vedi createAppointmentSchema.allowPast — consente di registrare slot passati
  // dopo conferma esplicita dell'utente.
  allowPast: z.boolean().optional(),
  // REG-784: vedi createAppointmentSchema.confirmLessonCredits.
  confirmLessonCredits: z.boolean().optional(),
  entries: z
    .array(
      z.object({
        startsAt: z.string().min(1),
        endsAt: z.string().min(1),
        /**
         * REG-612 — tre stati: assente = eredita l'auto al seguito condivisa,
         * `null` = questa guida va senza auto al seguito, id = quella auto.
         * "Assente" e "null" devono restare distinti: il primo segue il
         * gruppo, il secondo e' una scelta esplicita dell'utente.
         */
        followVehicleId: z.string().uuid().nullable().optional(),
        /**
         * REG-625 — nota di questa sola data: sostituisce `notes` del gruppo.
         * Assente o vuota = eredita la nota comune.
         */
        notes: z.string().max(2000).nullable().optional(),
      }),
    )
    .min(1)
    .max(20),
});

export async function createAutoscuolaAppointmentBatch(
  input: z.infer<typeof createAppointmentBatchSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    const payload = createAppointmentBatchSchema.parse(input);

    const isInstructorActor =
      isInstructor(membership.autoscuolaRole) && membership.role !== "admin";
    const isOwnerOrAdminActor =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);

    // Only instructors and admins/owners can batch-book
    if (!isInstructorActor && !isOwnerOrAdminActor) {
      return { success: false, message: "Operazione non consentita." };
    }

    let resolvedInstructorId = payload.instructorId;
    if (isInstructorActor) {
      const ownInstructor = await getOwnInstructorProfile(companyId, membership.userId);
      if (!ownInstructor) {
        return { success: false, message: "Profilo istruttore non trovato per questo account." };
      }
      resolvedInstructorId = ownInstructor.id;
      // Governance resolved with cascade cluster → company for this instructor.
      const governance = await getBookingGovernanceForInstructor(companyId, ownInstructor.id);
      if (!isInstructorAppBookingEnabled(governance)) {
        return {
          success: false,
          message: "La prenotazione da app è abilitata solo per allievi.",
        };
      }
    }

    const requestedType = normalizeLessonType(payload.type);
    const requestedTypes = payload.types?.map(normalizeLessonType).filter(Boolean) ?? [];
    const resolvedType = requestedType || requestedTypes[0] || "guida";
    const resolvedTypes = requestedTypes.length ? requestedTypes : [resolvedType];

    // ── Shared validation (1 time) ──
    const [student, instructor, vehicle, lessonPolicy] = await Promise.all([
      prisma.companyMember.findFirst({
        where: { companyId, autoscuolaRole: "STUDENT", userId: payload.studentId },
        include: { user: { select: { id: true, name: true, email: true, phone: true } } },
      }),
      prisma.autoscuolaInstructor.findFirst({
        where: { id: resolvedInstructorId, companyId },
      }),
      payload.vehicleId
        ? prisma.autoscuolaVehicle.findFirst({
            where: { id: payload.vehicleId, companyId },
          })
        : Promise.resolve(null),
      getLessonPolicyForCompany(companyId),
    ]);

    if (!student || !instructor) {
      return { success: false, message: "Seleziona allievo e istruttore validi." };
    }
    if (payload.vehicleId && !vehicle) {
      return { success: false, message: "Veicolo non valido." };
    }

    // Validate the extra vehicles (follow car + extra motos): they must belong to
    // the company and be active. Extra motos must additionally be motos.
    // REG-612: non basta piu' l'auto condivisa — ogni data puo' avere la sua,
    // e tutte vanno validate con le stesse regole.
    const followVehicleIdsInPlay = payload.entries.map((entry) =>
      effectiveFollowVehicleId(payload.followVehicleId, entry.followVehicleId),
    );
    const extraReservedIds = [
      ...followVehicleIdsInPlay,
      ...(payload.extraMotoVehicleIds ?? []),
    ].filter((id): id is string => Boolean(id));
    if (extraReservedIds.length) {
      // Same moto-only rule as the single create: follow car and extra motos
      // exist only on moto lessons (the primary must be a moto).
      if (!vehicle || !isMotoLicenseCategory(vehicle.licenseCategory)) {
        return {
          success: false,
          message: "Auto al seguito e moto aggiuntive sono consentite solo sulle guide in moto.",
        };
      }
      const extraVehicles = await prisma.autoscuolaVehicle.findMany({
        where: { id: { in: extraReservedIds }, companyId, status: "active" },
        select: { id: true, licenseCategory: true },
      });
      const validIds = new Set(extraVehicles.map((v) => v.id));
      if (!extraReservedIds.every((id) => validIds.has(id))) {
        return { success: false, message: "Veicolo aggiuntivo non valido." };
      }
      const extraMotoSet = new Set(payload.extraMotoVehicleIds ?? []);
      const motosValid = extraVehicles
        .filter((v) => extraMotoSet.has(v.id))
        .every((v) => isMotoLicenseCategory(v.licenseCategory));
      if (!motosValid) {
        return { success: false, message: "I veicoli aggiuntivi devono essere moto." };
      }
    }

    // Nessun controllo sul blocco prenotazioni: qui ci arrivano solo istruttore
    // e titolare/admin (guard sopra), e `bookingBlockStops` ferma solo
    // l'allievo che si prenota da sé (REG-499).

    // Lesson type validation
    // REG-831: il tipo non è mai obbligatorio; si controlla solo se c'è.
    if (requestedType && !isLessonAllowedType(requestedType)) {
      return { success: false, message: "Tipo guida non valido." };
    }
    if (requestedTypes.length && !requestedTypes.every(isLessonAllowedType)) {
      return { success: false, message: "Uno o più tipi guida non validi." };
    }

    // ── Parse & validate each entry ──
    const parsedEntries: Array<{
      startsAt: Date;
      endsAt: Date;
      followVehicleId: string | null;
      notes: string | null;
    }> = [];
    for (const entry of payload.entries) {
      const start = new Date(entry.startsAt);
      const end = new Date(entry.endsAt);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        return { success: false, message: "Uno o più intervalli orari non validi." };
      }
      if (exceedsMaxLessonDuration(start, end)) {
        return { success: false, message: LESSON_TOO_LONG_MESSAGE };
      }
      if (!payload.allowPast && start.getTime() < Date.now()) {
        return { success: false, message: "Non puoi prenotare una guida nel passato." };
      }
      parsedEntries.push({
        startsAt: start,
        endsAt: end,
        followVehicleId: effectiveFollowVehicleId(
          payload.followVehicleId,
          entry.followVehicleId,
        ),
        notes: effectiveEntryNotes(payload.notes, entry.notes),
      });
    }

    // ── Weekly limit check (aggregated across all entries) ──
    if (!payload.skipWeeklyLimitCheck) {
      const svc = await prisma.companyService.findFirst({
        where: { companyId, serviceKey: "AUTOSCUOLE" },
        select: { limits: true },
      });
      const lim = (svc?.limits ?? {}) as Record<string, unknown>;
      // Waterfall: the student's cluster (assigned autonomous instructor) wins
      // over the company default; an unset cluster value inherits the company.
      const { resolveEffectiveBookingSettings, buildCompanyBookingDefaults } = await import("@/lib/autoscuole/instructor-clusters");
      const effective = await resolveEffectiveBookingSettings(companyId, payload.studentId, buildCompanyBookingDefaults(lim));
      const limitEnabled = effective.weeklyBookingLimitEnabled;
      const weeklyLimit = effective.weeklyBookingLimit;
      // Exam priority is a company-wide policy (not cluster-overridable).
      const examPriorityEnabled = lim.examPriorityEnabled === true;
      const examPriorityDaysBeforeExam =
        typeof lim.examPriorityDaysBeforeExam === "number" && lim.examPriorityDaysBeforeExam >= 1
          ? lim.examPriorityDaysBeforeExam
          : 14;

      // REG-781: esami in serie non contano nel limite, quindi non lo fanno scattare.
      if (limitEnabled && countsTowardWeeklyLimit({ type: payload.type })) {
        const memberRecord = await prisma.companyMember.findFirst({
          where: { companyId, userId: payload.studentId },
          select: { weeklyBookingLimitExempt: true },
        });
        const isExempt = memberRecord?.weeklyBookingLimitExempt === true;

        if (!isExempt) {
          let bypassLimit = false;
          if (examPriorityEnabled) {
            const { hasExamPriority } = await import("@/lib/autoscuole/exam-priority");
            bypassLimit = await hasExamPriority(companyId, payload.studentId, examPriorityDaysBeforeExam);
          }

          if (!bypassLimit) {
            // Group entries by ISO week and check each
            // REG-782: guide o ore (minuti), secondo l'autoscuola o il cluster.
            const limit = weeklyLimitFrom(effective);
            const weekBuckets = new Map<string, { lessons: number; minutes: number }>();
            for (const entry of parsedEntries) {
              const key = weekBoundsRome(entry.startsAt).weekStart.toISOString();
              const bucket = weekBuckets.get(key) ?? { lessons: 0, minutes: 0 };
              bucket.lessons += 1;
              bucket.minutes += lessonMinutes(entry.startsAt, entry.endsAt);
              weekBuckets.set(key, bucket);
            }

            for (const [weekStartIso, adding] of weekBuckets) {
              const weekStart = new Date(weekStartIso);
              // Guide di guida già in quella settimana, REG-781.
              const usage = await countStudentWeeklyLessons({
                companyId,
                studentId: payload.studentId,
                at: weekStart,
                includeGroupLessons: weeklyLimitCountsGroupLessons(lim),
              });

              if (exceedsWeeklyLimit(limit, usage, adding)) {
                const weeklyLimitData = {
                  current: usage.lessons,
                  limit: weeklyLimit,
                  unit: limit.unit,
                  currentMinutes: usage.minutes,
                  limitMinutes: limit.minutes,
                };
                if (isInstructorActor) {
                  return {
                    success: false,
                    message: `L'allievo ha già ${formatWeeklyUsage(limit, usage)} nella settimana del ${weekStart.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", timeZone: "Europe/Rome" })}. Con queste ${adding.lessons} nuove si supera il limite di ${formatWeeklyLimit(limit)}. Vuoi procedere comunque?`,
                    code: "WEEKLY_LIMIT_CONFIRM" as const,
                    weeklyLimitData,
                  };
                }
                if (isOwnerOrAdminActor) {
                  return {
                    success: false,
                    message: `L'allievo supererebbe il limite di ${formatWeeklyLimit(limit)} a settimana. Vuoi procedere comunque?`,
                    code: "WEEKLY_LIMIT_CONFIRM" as const,
                    weeklyLimitData,
                  };
                }
              }
            }
          }
        }
      }
    }

    // ── Conflict detection (single query for all entries) ──
    // REG-611: il controllo sta tutto in `scanEntryConflicts`, condiviso con la
    // prova a vuoto, cosi' le due strade non possono dire cose diverse. Qui ci
    // si ferma alla prima data che non va: il tutto-o-niente non cambia.
    // REG-612: i mezzi si costruiscono PER DATA, perche' l'auto al seguito
    // puo' essere diversa su ognuna.
    const reservedByEntry = parsedEntries.map((entry) =>
      buildReservedVehicles({
        primaryVehicleId: payload.vehicleId,
        extraMotoVehicleIds: payload.extraMotoVehicleIds,
        followVehicleId: entry.followVehicleId,
      }),
    );
    const entryConflicts = await scanEntryConflicts({
      companyId,
      instructorId: resolvedInstructorId,
      entries: parsedEntries.map((entry, index) => ({
        startsAt: entry.startsAt,
        endsAt: entry.endsAt,
        reserved: reservedByEntry[index],
      })),
    });
    const firstBadIndex = entryConflicts.findIndex((c) => c !== null);
    if (firstBadIndex >= 0) {
      const reason = entryConflicts[firstBadIndex]!;
      if (reason.kind === "overlap") {
        return {
          success: false,
          message: "Due o più guide nella prenotazione si sovrappongono.",
        };
      }
      const clause = await conflictClause(companyId, reason);
      return {
        success: false,
        message: `Conflitto per lo slot del ${formatSlotLabel(
          parsedEntries[firstBadIndex].startsAt,
        )}: ${clause}.`,
      };
    }

    // Resolve location: explicit payload or company default sede
    let batchLocationId: string | null = payload.locationId ?? null;
    if (batchLocationId) {
      const loc = await prisma.autoscuolaLocation.findFirst({
        where: { id: batchLocationId, companyId, archivedAt: null },
        select: { id: true },
      });
      if (!loc) {
        return { success: false, message: "Luogo non valido per questa autoscuola." };
      }
    } else {
      // REG-725: stessa regola della guida singola.
      if (
        await isStaffLessonLocationAmbiguous({
          companyId,
          studentId: payload.studentId,
          vehicleId: payload.vehicleId ?? null,
        })
      ) {
        return { success: false, message: LOCATION_REQUIRED_MESSAGE, code: "LOCATION_REQUIRED" };
      }
      const defaultLoc = await prisma.autoscuolaLocation.findFirst({
        where: { companyId, isDefault: true, archivedAt: null },
        select: { id: true },
      });
      batchLocationId = defaultLoc?.id ?? null;
    }

    // REG-784: crediti obbligatori — il costo è la somma delle guide.
    if (!isAnyExam(resolvedTypes[0])) {
      const { lessonCreditUnit } = await getAutoscuolaPaymentConfig({ companyId });
      const creditsBlock = await lessonCreditsGate({
        companyId,
        studentId: payload.studentId,
        cost: parsedEntries.reduce((sum, e) => sum + creditCost(lessonCreditUnit, e.startsAt, e.endsAt), 0),
        isStudentActor: false,
        confirmed: payload.confirmLessonCredits === true,
        lessonsCount: parsedEntries.length,
      });
      if (creditsBlock) return creditsBlock;
    }

    // ── Atomic creation via transaction ──
    const entryIds = parsedEntries.map(() => randomUUID());
    // REG-758: la prenotazione multipla è sempre dello staff. Le date finiscono
    // in coda insieme e partono in un messaggio solo.
    const creationNotices = await Promise.all(
      parsedEntries.map((entry) =>
        creationNoticeFor({ companyId, type: resolvedTypes[0], startsAt: entry.startsAt }),
      ),
    );

    const appointments = await prisma.$transaction(async (tx) => {
      const results = [];
      for (let i = 0; i < parsedEntries.length; i++) {
        const entry = parsedEntries[i];
        // REG-784: uno snapshot per guida. Prima era uno solo copiato su tutte:
        // si scalava un credito e tutte risultavano pagate a credito.
        const paymentSnapshot = await prepareAppointmentPaymentSnapshot({
          prisma: tx as never,
          companyId,
          studentId: payload.studentId,
          startsAt: entry.startsAt,
          endsAt: entry.endsAt,
          appointmentId: entryIds[i],
          actorUserId: membership.userId,
        });
        const appt = await tx.autoscuolaAppointment.create({
          data: {
            id: entryIds[i],
            companyId,
            studentId: payload.studentId,
            bookingSource: staffBookingSource(isInstructorActor),
            creationNotice: creationNotices[i],
            type: resolvedTypes[0],
            types: resolvedTypes,
            startsAt: entry.startsAt,
            endsAt: entry.endsAt,
            status: "scheduled",
            instructorId: resolvedInstructorId,
            vehicleId: payload.vehicleId ?? null,
            motoLessonType: payload.motoLessonType ?? null,
            locationId: batchLocationId,
            notes: entry.notes,
            paymentRequired: paymentSnapshot.paymentRequired,
            paymentStatus: paymentSnapshot.paymentStatus,
            priceAmount: paymentSnapshot.priceAmount,
            penaltyAmount: paymentSnapshot.penaltyAmount,
            penaltyCutoffAt: paymentSnapshot.penaltyCutoffAt,
            paidAmount: paymentSnapshot.paidAmount,
            invoiceStatus: paymentSnapshot.invoiceStatus,
            creditApplied: paymentSnapshot.creditApplied,
            creditAmount: paymentSnapshot.creditAmount,
            creditUnit: paymentSnapshot.creditUnit,
            manualPaymentStatus: paymentSnapshot.manualPaymentStatus ?? null,
            // Riserva ogni mezzo di QUESTO slot (moto principale + moto
            // aggiuntive + auto al seguito), senza doppioni. REG-612: l'auto
            // al seguito e' quella della singola data, non piu' una sola per
            // tutta la prenotazione.
            ...(payload.vehicleId
              ? {
                  appointmentVehicles: {
                    create: buildAppointmentVehicleRows({
                      primaryVehicleId: payload.vehicleId,
                      extraMotoVehicleIds: payload.extraMotoVehicleIds,
                      followVehicleId: entry.followVehicleId,
                    }),
                  },
                }
              : {}),
          },
        });
        results.push(appt);
      }
      return results;
    });

    // Pausa fra le guide (REG-484): una per ogni guida del batch. Le guide
    // consecutive dello stesso batch si auto-troncano — la pausa si ferma
    // sulla guida successiva, quindi non nasce se non c'è spazio.
    const batchLessonBufferMinutes = resolveLessonBufferMinutes(
      await getCachedCompanyServiceLimits(companyId),
    );
    for (const appt of appointments) {
      await createLessonBufferBlock({
        companyId,
        instructorId: resolvedInstructorId,
        endsAt: appt.endsAt,
        bufferMinutes: batchLessonBufferMinutes,
      });
    }

    await invalidateAgendaAndPaymentsCache(companyId);

    const serialized = appointments.map((appt) => ({
      ...appt,
      priceAmount: Number(appt.priceAmount),
      penaltyAmount: Number(appt.penaltyAmount),
      paidAmount: Number(appt.paidAmount),
    }));

    return {
      success: true,
      message: `${appointments.length} guide create.`,
      data: { created: appointments.length, appointments: serialized },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * Owner-facing in-app notification (bell/inbox) created when a STUDENT cancels
 * their own guide. Display fields are snapshotted so the notification stays
 * readable even if the appointment/user is later removed. Best-effort: never
 * block or fail the cancellation because of a notification write.
 */
async function createStudentCancellationNotification(params: {
  companyId: string;
  appointment: {
    id: string;
    studentId: string | null;
    startsAt: Date;
    instructorId: string | null;
    type: string;
    types?: string[];
  };
}) {
  const { companyId, appointment } = params;
  if (!appointment.studentId) return;
  try {
    const [student, instructor] = await Promise.all([
      prisma.user.findUnique({
        where: { id: appointment.studentId },
        select: { name: true },
      }),
      appointment.instructorId
        ? prisma.autoscuolaInstructor.findUnique({
            where: { id: appointment.instructorId },
            select: { name: true },
          })
        : Promise.resolve(null),
    ]);
    await prisma.autoscuolaNotification.create({
      data: {
        companyId,
        kind: "student_cancellation",
        appointmentId: appointment.id,
        studentId: appointment.studentId,
        studentName: student?.name ?? null,
        startsAt: appointment.startsAt,
        instructorName: instructor?.name ?? null,
        lessonType: appointment.types?.[0] ?? appointment.type ?? null,
      },
    });
  } catch (error) {
    console.error("createStudentCancellationNotification failed", error);
  }
}

export async function cancelAutoscuolaAppointment(
  input: z.infer<typeof cancelAppointmentSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = cancelAppointmentSchema.parse(input);

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: payload.appointmentId, companyId: membership.companyId },
    });
    if (!appointment) {
      return { success: false, message: "Appuntamento non trovato." };
    }

    // Group-lesson seats have their own cancellation semantics (penalty
    // treatment + seat re-broadcast). A student may only withdraw their own seat.
    if (appointment.type === "group_lesson") {
      const isStaff =
        membership.role === "admin" ||
        isOwner(membership.autoscuolaRole) ||
        isInstructor(membership.autoscuolaRole);
      if (!isStaff && appointment.studentId !== membership.userId) {
        return { success: false, message: "Operazione non consentita." };
      }
      return await cancelGroupLessonParticipantAppointment({
        companyId: membership.companyId,
        appointmentId: appointment.id,
        actorUserId: membership.userId,
      });
    }

    if (membership.role !== "admin" && isInstructor(membership.autoscuolaRole)) {
      const ownInstructor = await getOwnInstructorProfile(
        membership.companyId,
        membership.userId,
      );
      if (!ownInstructor || appointment.instructorId !== ownInstructor.id) {
        return {
          success: false,
          message: "Puoi annullare solo le tue guide.",
        };
      }
      // Skip governance checks for exams — booking mode rules don't apply
      if (!isAnyExam(appointment.type)) {
        // Governance resolved with cascade cluster → company for this instructor.
        const governance = await getBookingGovernanceForInstructor(membership.companyId, ownInstructor.id);
        if (!isInstructorAppBookingEnabled(governance)) {
          return {
            success: false,
            message: "La prenotazione da app è abilitata solo per allievi.",
          };
        }
        // (Repositioning retired) Direct cancellation is allowed in every booking
        // mode — no longer redirected to "Cancella e riposiziona".
      }
    }

    // Block student cancellation if setting is disabled
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      const { getCachedCompanyServiceLimits } = await import("@/lib/autoscuole/cached-service");
      const { buildCompanyBookingDefaults, resolveEffectiveBookingSettings } = await import("@/lib/autoscuole/instructor-clusters");
      const limits = await getCachedCompanyServiceLimits(membership.companyId);
      const companyDefaults = buildCompanyBookingDefaults(limits);
      const effectiveSettings = await resolveEffectiveBookingSettings(
        membership.companyId,
        membership.userId,
        companyDefaults,
      );
      if (!effectiveSettings.studentCancellationEnabled) {
        return {
          success: false,
          message: "L'annullamento delle guide non è consentito. Contatta la tua autoscuola.",
        };
      }
    }

    await prisma.autoscuolaAppointment.update({
      where: { id: appointment.id },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelledByUserId: membership.userId,
        cancellationKind: "manual_cancel",
        cancellationReason: "manual_cancel",
      },
    });

    // Skip refund and notification for exams
    if (!isAnyExam(appointment.type)) {
    await refundLessonCreditIfEligible({
      appointmentId: appointment.id,
      cancelledByAutoscuola: false,
      actorUserId: membership.userId,
    });

    await notifyStudentAppointmentCancelled({
      companyId: membership.companyId,
      actorUserId: membership.userId,
      appointment: {
        id: appointment.id,
        // Non-null in this branch: guarded by the exam guard, and only
        // exam placeholders are studentless.
        studentId: appointment.studentId!,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
        type: appointment.type,
        instructorId: appointment.instructorId,
      },
      cancellationKind: "manual_cancel",
      actorRole: isInstructor(membership.autoscuolaRole) ? "instructor" : membership.role === "admin" ? "admin" : "owner",
    });
    }

    // Notify the autoscuola owner (bell/inbox) when a STUDENT cancels their own
    // upcoming guide. Staff/owner cancellations and exams are excluded; group
    // lessons take a different path earlier. Off the request's critical path.
    const isStudentActor =
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole);
    if (
      isStudentActor &&
      !isAnyExam(appointment.type) &&
      appointment.startsAt.getTime() > Date.now() &&
      // tardiva: in campanella c'è già la riga con la decisione, una sola per evento
      !(appointment.penaltyCutoffAt && appointment.penaltyCutoffAt.getTime() < Date.now())
    ) {
      after(() =>
        createStudentCancellationNotification({
          companyId: membership.companyId,
          appointment,
        }),
      );
    }

    if (appointment.slotId) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

      const rangeEnd =
        appointment.endsAt ??
        new Date(appointment.startsAt.getTime() + 30 * 60 * 1000);
      const ownerFilters = appointment.studentId
        ? [{ ownerType: "student", ownerId: appointment.studentId }]
        : [];
      if (appointment.instructorId) {
        ownerFilters.push({
          ownerType: "instructor",
          ownerId: appointment.instructorId,
        });
      }
      if (appointment.vehicleId) {
        ownerFilters.push({ ownerType: "vehicle", ownerId: appointment.vehicleId });
      }
      // Also release the slot rows of every linked vehicle (follow car, extra
      // motos) — they were left "booked" forever before.
      const linkedVehicles = await prisma.autoscuolaAppointmentVehicle.findMany({
        where: { appointmentId: appointment.id },
        select: { vehicleId: true },
      });
      for (const link of linkedVehicles) {
        if (link.vehicleId !== appointment.vehicleId) {
          ownerFilters.push({ ownerType: "vehicle", ownerId: link.vehicleId });
        }
      }

      await prisma.autoscuolaAvailabilitySlot.updateMany({
        where: {
          companyId: membership.companyId,
          status: "booked",
          startsAt: { gte: appointment.startsAt, lt: rangeEnd },
          OR: ownerFilters,
        },
        data: { status: "open" },
      });

      await broadcastWaitlistOffer({
        companyId: membership.companyId,
        slotId: appointment.slotId,
        startsAt: appointment.startsAt,
        expiresAt,
        excludeStudentIds: [appointment.studentId, membership.userId].filter(
          (x): x is string => x != null,
        ),
      });

      await invalidateAgendaAndPaymentsCache(membership.companyId);

      return {
        success: true,
        data: { rescheduled: false, broadcasted: true },
      };
    }

    await invalidateAgendaAndPaymentsCache(membership.companyId);

    return { success: true, data: { rescheduled: false } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * REG-623 — «Togli dall'agenda» sul blocco di una guida annullata. Solo
 * visivo: segna `agendaDismissedAt` e basta, la guida resta annullata e nello
 * storico esattamente com'era. Più id insieme perché un blocco può raccogliere
 * più annullate sovrapposte. Rifiuta le guide non annullate.
 */
export async function dismissCancelledAppointmentsFromAgenda(input: { appointmentIds: string[] }) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwner(membership.autoscuolaRole) && !isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
      return { success: false, message: "Operazione non consentita." };
    }
    const { appointmentIds } = z
      .object({ appointmentIds: z.array(z.string().uuid()).min(1).max(20) })
      .parse(input);
    const res = await prisma.autoscuolaAppointment.updateMany({
      where: {
        id: { in: appointmentIds },
        companyId: membership.companyId,
        status: "cancelled",
        agendaDismissedAt: null,
      },
      data: { agendaDismissedAt: new Date(), agendaDismissedByUserId: membership.userId },
    });
    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });
    return { success: true, data: { dismissed: res.count } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * REG-624 — nota dell'ufficio sul blocco di una guida annullata («proposta a
 * Rossi e Bianchi»). Solo titolare e segreteria. Si scrive su tutte le guide
 * del blocco, così resta anche se a mostrarsi è un'altra annullata
 * sovrapposta. Non serve cancellarla: sparisce col blocco quando lo slot si
 * riempie. Testo vuoto = nessuna nota.
 */
export async function updateCancelledLessonAgendaNote(input: { appointmentIds: string[]; note: string }) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwner(membership.autoscuolaRole) && membership.role !== "admin") {
      return { success: false, message: "La nota la scrive solo l'ufficio." };
    }
    const { appointmentIds, note } = z
      .object({
        appointmentIds: z.array(z.string().uuid()).min(1).max(20),
        note: z.string().max(500, "Nota troppo lunga (max 500 caratteri)."),
      })
      .parse(input);
    const agendaNote = note.trim() || null;
    const res = await prisma.autoscuolaAppointment.updateMany({
      where: { id: { in: appointmentIds }, companyId: membership.companyId, status: "cancelled" },
      data: { agendaNote },
    });
    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });
    return { success: true, data: { updated: res.count, agendaNote } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function permanentlyCancelAutoscuolaAppointment(
  input: z.infer<typeof cancelAppointmentSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = cancelAppointmentSchema.parse(input);

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: payload.appointmentId, companyId: membership.companyId },
    });
    if (!appointment) {
      return { success: false, message: "Appuntamento non trovato." };
    }

    // REG-795: titolare/admin su tutte le guide dell'autoscuola, istruttore
    // solo sulle sue (come `/cancel`), allievo mai.
    const isOwnerOrAdmin =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);
    if (!isOwnerOrAdmin) {
      if (!isInstructor(membership.autoscuolaRole)) {
        return { success: false, message: "Operazione non consentita." };
      }
      const ownInstructor = await getOwnInstructorProfile(
        membership.companyId,
        membership.userId,
      );
      if (!ownInstructor || appointment.instructorId !== ownInstructor.id) {
        return { success: false, message: "Puoi eliminare solo le tue guide." };
      }
    }

    await prisma.autoscuolaAppointment.update({
      where: { id: appointment.id },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelledByUserId: membership.userId,
        cancellationKind: "permanent_cancel",
        cancellationReason: "permanent_cancel",
      },
    });

    await refundLessonCreditIfEligible({
      appointmentId: appointment.id,
      cancelledByAutoscuola: true,
      actorUserId: membership.userId,
    });

    // Notify the student OUTSIDE the request path. The cancel itself is already
    // committed (the update above); push + email hit external providers and can
    // be slow enough to trip the mobile client's 15s timeout → a false
    // "Impossibile eliminare la guida" toast even though the delete succeeded.
    // after() runs the notification once the response has been sent.
    const cancelNotifyStudentId = appointment.studentId;
    if (cancelNotifyStudentId) {
      after(async () => {
        await notifyStudentAppointmentCancelled({
          companyId: membership.companyId,
          actorUserId: membership.userId,
          appointment: {
            id: appointment.id,
            studentId: cancelNotifyStudentId,
            startsAt: appointment.startsAt,
            endsAt: appointment.endsAt,
            type: appointment.type,
            instructorId: appointment.instructorId,
          },
          cancellationKind: "permanent_cancel",
          actorRole: isInstructor(membership.autoscuolaRole) ? "instructor" : membership.role === "admin" ? "admin" : "owner",
        });
      });
    }

    await invalidateAgendaAndPaymentsCache(membership.companyId);

    return { success: true, message: "Guida eliminata definitivamente." };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * "Rimuovi dallo storico" dal dettaglio allievo (web): toglie una guida dallo
 * storico e dall'agenda. Solo titolare/admin. Esami e guide di gruppo esclusi.
 * Opzioni scelte dal titolare in fase di rimozione:
 *  - keepInHours: mantiene la guida nel conteggio ore dell'istruttore.
 *  - refundCredit: restituisce il credito se la guida era coperta da un credito.
 */
const removeFromRecordSchema = z.object({
  appointmentId: z.string().uuid(),
  keepInHours: z.boolean().optional(),
  refundCredit: z.boolean().optional(),
});

export async function hardCleanupAutoscuolaAppointment(
  input: z.infer<typeof removeFromRecordSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const isOwnerOrAdmin =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);
    if (!isOwnerOrAdmin) {
      return {
        success: false,
        message: "Solo il titolare può rimuovere una guida dallo storico.",
      };
    }
    const payload = removeFromRecordSchema.parse(input);
    return await removeAppointmentFromRecord({
      companyId: membership.companyId,
      appointmentId: payload.appointmentId,
      actorUserId: membership.userId,
      keepInHours: payload.keepInHours ?? false,
      refundCredit: payload.refundCredit ?? false,
    });
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * "Annulla guida" (guide future) — dialogo unico dell'agenda / dettaglio allievo.
 * `lateOutcome` (solo se l'annullamento è tardivo): "penalize" | "waive" | "defer".
 * L'istruttore (non titolare) non decide l'esito economico: se tardivo va sempre
 * in coda "Cancellazioni tardive" (defer).
 */
const annulAppointmentSchema = z.object({
  appointmentId: z.string().uuid(),
  lateOutcome: z.enum(["penalize", "waive", "defer"]).optional(),
  /**
   * REG-587: di chi è l'imprevisto. "school" = nostro → nessuna penale, mai,
   * anche annullando all'ultimo. È una constatazione, non una scelta economica:
   * la può fare anche l'istruttore non titolare.
   */
  fault: z.enum(["student", "school"]).optional(),
  /** Agenda v3, «Avvisa … con una notifica»: false = l'allievo non riceve niente. */
  notifyStudent: z.boolean().optional(),
});

export async function annulAutoscuolaAppointment(
  input: z.infer<typeof annulAppointmentSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const isOwnerOrAdmin =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);
    const isInstructorActor =
      isInstructor(membership.autoscuolaRole) && membership.role !== "admin";
    if (!isOwnerOrAdmin && !isInstructorActor) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = annulAppointmentSchema.parse(input);
    // L'istruttore non titolare non può decidere addebito/rimborso sul tardivo;
    // può però dire di chi è l'imprevisto, che è un fatto, non una decisione.
    const lateOutcome = isOwnerOrAdmin ? payload.lateOutcome : "defer";
    return await annulFutureAppointment({
      companyId: membership.companyId,
      appointmentId: payload.appointmentId,
      actorUserId: membership.userId,
      lateOutcome,
      fault: payload.fault ?? "student",
      notifyStudent: payload.notifyStudent ?? true,
    });
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * "Cancella tutte" dal dettaglio allievo (web): rimuove tutte le guide future
 * ancora attive dell'allievo (esami/gruppi esclusi). Solo titolare/admin.
 */
export async function hardCleanupAutoscuolaAppointmentsByStudent(input: {
  studentId: string;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const isOwnerOrAdmin =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);
    if (!isOwnerOrAdmin) {
      return {
        success: false,
        message: "Solo il titolare può rimuovere le guide dallo storico.",
      };
    }
    const studentId = z.string().min(1).parse(input?.studentId);
    return await hardCleanupAppointmentsByStudent({
      companyId: membership.companyId,
      studentId,
      actorUserId: membership.userId,
    });
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function rescheduleAutoscuolaAppointment(
  input: z.infer<typeof rescheduleAppointmentSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    const payload = rescheduleAppointmentSchema.parse(input);

    const isInstructorActor =
      isInstructor(membership.autoscuolaRole) && membership.role !== "admin";
    const isStudentActor =
      membership.autoscuolaRole === "STUDENT" && membership.role !== "admin";
    const isOwnerOrAdminActor =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);

    if (isStudentActor) {
      return {
        success: false,
        message: "Gli allievi non possono spostare le guide dalla app.",
      };
    }
    if (!isInstructorActor && !isOwnerOrAdminActor) {
      return { success: false, message: "Operazione non consentita." };
    }

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: payload.appointmentId, companyId },
      select: {
        id: true,
        companyId: true,
        studentId: true,
        instructorId: true,
        vehicleId: true,
        startsAt: true,
        endsAt: true,
        status: true,
        type: true,
        types: true,
        slotId: true,
        groupLessonId: true,
      },
    });
    if (!appointment) {
      return { success: false, message: "Appuntamento non trovato." };
    }
    // A studentless exam placeholder is retimed from the exam panel
    // (updateExamTime), not this per-student reschedule flow.
    if (!appointment.studentId) {
      return { success: false, message: "Aggiungi un allievo all'esame prima di spostarlo." };
    }

    const currentStatus = normalizeStatus(appointment.status);
    // Owner/admin and the guide's OWN instructor can also re-time guides that
    // already happened (checked_in / completed / no_show): it's a record fix,
    // not a real move. The instructor-ownership check right below rejects any
    // guide that isn't theirs. Cancelled stays frozen for everyone.
    const allowedStatuses = isOwnerOrAdminActor || isInstructorActor
      ? new Set([...RESCHEDULE_ALLOWED_STATUSES, "checked_in", "completed", "no_show"])
      : RESCHEDULE_ALLOWED_STATUSES;
    if (!allowedStatuses.has(currentStatus)) {
      return {
        success: false,
        message:
          "Questa guida non può essere spostata: lo stato attuale non lo consente.",
        code: "APPOINTMENT_NOT_RESCHEDULABLE" as const,
      };
    }

    // Instructor actors can only move their own appointments.
    if (isInstructorActor) {
      const ownInstructor = await getOwnInstructorProfile(
        companyId,
        membership.userId,
      );
      if (!ownInstructor) {
        return {
          success: false,
          message: "Profilo istruttore non trovato per questo account.",
        };
      }
      if (appointment.instructorId !== ownInstructor.id) {
        return {
          success: false,
          message: "Puoi spostare solo le tue guide.",
        };
      }
    }

    // Agenda v3: cambio di istruttore insieme all'orario (stesse regole di
    // updateAutoscuolaAppointmentDetails: gruppi ed esami si cambiano dal loro foglio).
    const instructorChange =
      payload.instructorId !== undefined && payload.instructorId !== appointment.instructorId;
    if (instructorChange) {
      if (appointment.groupLessonId || isAnyExam(appointment.type)) {
        return {
          success: false,
          message: "L'istruttore di gruppi ed esami si cambia dal loro pannello.",
        };
      }
      const target = await prisma.autoscuolaInstructor.findFirst({
        where: { id: payload.instructorId, companyId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!target) {
        return { success: false, message: "Istruttore non valido per questa autoscuola." };
      }
    }
    const targetInstructorId = instructorChange ? payload.instructorId! : appointment.instructorId;

    const oldStartsAt = appointment.startsAt;
    /**
     * REG-604: `oldEndsAt` qui sotto è **defaultato** a mezz'ora per calcolare
     * la durata, quindi non distingue più «guida da 30 minuti» da «esame senza
     * orario». Il valore vero serve al testo della notifica: senza, un esame
     * senza orario sembrerebbe averlo e il messaggio scriverebbe «00:00».
     */
    const oldEndsAtRaw = appointment.endsAt;
    const oldEndsAt =
      appointment.endsAt ?? new Date(oldStartsAt.getTime() + 30 * 60 * 1000);
    const oldDurationMs = oldEndsAt.getTime() - oldStartsAt.getTime();

    const newStart = new Date(payload.startsAt);
    if (Number.isNaN(newStart.getTime())) {
      return { success: false, message: "Orario di inizio non valido." };
    }
    // A guide that already lives in the past (or is concluded) may be re-timed
    // to another past slot by owner/admin or by its own instructor (ownership
    // verified above) — record fix. What stays forbidden is dragging a FUTURE
    // guide into the past.
    const isRecordFix =
      (isOwnerOrAdminActor || isInstructorActor) &&
      (appointment.startsAt.getTime() < Date.now() ||
        ["checked_in", "completed", "no_show"].includes(currentStatus));
    if (newStart.getTime() < Date.now() && !isRecordFix) {
      return {
        success: false,
        message: "Non puoi spostare una guida nel passato.",
      };
    }
    const newEnd = payload.endsAt
      ? new Date(payload.endsAt)
      : new Date(newStart.getTime() + oldDurationMs);
    if (Number.isNaN(newEnd.getTime()) || newEnd <= newStart) {
      return { success: false, message: "Orario di fine non valido." };
    }

    // No-op: same start/end as before.
    if (
      !instructorChange &&
      newStart.getTime() === oldStartsAt.getTime() &&
      newEnd.getTime() === oldEndsAt.getTime()
    ) {
      return { success: false, message: "La guida è già in questo orario." };
    }

    // Load service limits once for cutoff / weekly-limit / exam-priority checks.
    const autoscuolaService = await prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const serviceLimits = (autoscuolaService?.limits ?? {}) as Record<string, unknown>;

    // Lesson policy window (instructor/student paths only; owner bypass matches create).
    // A record fix on a guide already done isn't a booking: no window check.
    if (!isOwnerOrAdminActor && !isRecordFix) {
      const lessonPolicy = await getLessonPolicyForCompany(companyId);
      if (lessonPolicy.lessonPolicyEnabled) {
        const types = (appointment.types?.length
          ? appointment.types
          : [appointment.type]).filter(isLessonPolicyType);
        if (types.length) {
          const allOk = isLessonTypesAllowedForInterval({
            policy: lessonPolicy,
            types,
            startsAt: newStart,
            endsAt: newEnd,
          });
          if (!allOk) {
            return {
              success: false,
              message:
                "Il tipo guida selezionato non è consentito nella fascia oraria scelta.",
              code: "LESSON_POLICY_WINDOW" as const,
            };
          }
        }
      }
    }

    // Booking cutoff intentionally does NOT apply here. The cutoff is a guard
    // against students booking close to the lesson day; instructors and owners
    // are immune by product design — they need to reschedule even on the same
    // day (e.g. to make room for another student). Students don't reach this
    // function anyway: they're blocked at the top of the action with
    // "Gli allievi non possono spostare le guide dalla app."

    // Weekly limit: only re-check when the new slot falls into a different ISO week.
    const oldWeekStart = weekBoundsRome(oldStartsAt).weekStart;
    const newWeekStart = weekBoundsRome(newStart).weekStart;
    const weekChanged = oldWeekStart.getTime() !== newWeekStart.getTime();

    // Waterfall: the student's cluster (assigned autonomous instructor) wins
    // over the company default; an unset cluster value inherits the company.
    const { resolveEffectiveBookingSettings: resolveRescheduleSettings, buildCompanyBookingDefaults: buildRescheduleDefaults } = await import("@/lib/autoscuole/instructor-clusters");
    const rescheduleEffective = await resolveRescheduleSettings(companyId, appointment.studentId, buildRescheduleDefaults(serviceLimits));
    const weeklyLimitEnabled = rescheduleEffective.weeklyBookingLimitEnabled;
    const weeklyLimit = rescheduleEffective.weeklyBookingLimit;
    // Exam priority is a company-wide policy (not cluster-overridable).
    const examPriorityEnabled = serviceLimits.examPriorityEnabled === true;
    const examPriorityDaysBeforeExam =
      typeof serviceLimits.examPriorityDaysBeforeExam === "number" &&
      serviceLimits.examPriorityDaysBeforeExam >= 1
        ? (serviceLimits.examPriorityDaysBeforeExam as number)
        : 14;

    const appointmentIsExam = isAnyExam(appointment.type);

    if (weeklyLimitEnabled && weekChanged && !appointmentIsExam) {
      const memberRecord = await prisma.companyMember.findFirst({
        where: { companyId, userId: appointment.studentId },
        select: { weeklyBookingLimitExempt: true },
      });
      const isExempt = memberRecord?.weeklyBookingLimitExempt === true;

      let bypassLimit = false;
      if (!isExempt && examPriorityEnabled) {
        const { hasExamPriority } = await import("@/lib/autoscuole/exam-priority");
        bypassLimit = await hasExamPriority(
          companyId,
          appointment.studentId,
          examPriorityDaysBeforeExam,
        );
      }

      if (!isExempt && !bypassLimit) {
        const usage = await countStudentWeeklyLessons({
          companyId,
          studentId: appointment.studentId,
          at: newWeekStart,
          excludeAppointmentId: appointment.id,
          includeGroupLessons: weeklyLimitCountsGroupLessons(serviceLimits),
        });
        // REG-782: guide o ore (minuti); la guida spostata porta la sua durata.
        const limit = weeklyLimitFrom(rescheduleEffective);
        if (exceedsWeeklyLimit(limit, usage, { lessons: 1, minutes: lessonMinutes(newStart, newEnd) })) {
          if (isInstructorActor) {
            return {
              success: false,
              message: `L'allievo ha già raggiunto il limite di ${formatWeeklyLimit(limit)} a settimana.`,
              code: "WEEKLY_LIMIT_REACHED" as const,
            };
          }
          // OWNER/ADMIN: surface the confirm signal, matching createAutoscuolaAppointment.
          return {
            success: false,
            message: `L'allievo supera il limite di ${formatWeeklyLimit(limit)} a settimana nella settimana scelta (ne ha già ${formatWeeklyUsage(limit, usage)}).`,
            code: "WEEKLY_LIMIT_CONFIRM" as const,
            weeklyLimitData: {
              current: usage.lessons,
              limit: weeklyLimit,
              unit: limit.unit,
              currentMinutes: usage.minutes,
              limitMinutes: limit.minutes,
            },
          };
        }
      }
    }

    // Exam-priority day block (only when moving across days; non-exam students only).
    const sameDay =
      oldStartsAt.toDateString() === newStart.toDateString();
    if (!sameDay && !appointmentIsExam && examPriorityEnabled) {
      const examBlockNonExam = serviceLimits.examPriorityBlockNonExam === true;
      const pausedUntilStr =
        typeof serviceLimits.examPriorityPausedUntil === "string"
          ? (serviceLimits.examPriorityPausedUntil as string)
          : null;
      const isPaused = Boolean(pausedUntilStr && new Date(pausedUntilStr) > new Date());
      if (examBlockNonExam && !isPaused) {
        const { getExamPriorityInfo, isDayBlockedByExamPriority } = await import(
          "@/lib/autoscuole/exam-priority"
        );
        const selfInfo = await getExamPriorityInfo(
          companyId,
          appointment.studentId,
          examPriorityDaysBeforeExam,
        );
        if (!selfInfo.active) {
          const { resolveEffectiveBookingSettings } = await import(
            "@/lib/autoscuole/instructor-clusters"
          );
          const clusterSettings = await resolveEffectiveBookingSettings(
            companyId,
            appointment.studentId,
            { bookingSlotDurations: [], roundedHoursOnly: false },
          );
          const studentMember = await prisma.companyMember.findFirst({
            where: {
              companyId,
              userId: appointment.studentId,
              autoscuolaRole: "STUDENT",
            },
            select: { assignedInstructorId: true },
          });
          const scope = clusterSettings.isLockedToInstructor
            ? studentMember?.assignedInstructorId ?? null
            : null;
          const dayStart = new Date(newStart);
          dayStart.setHours(0, 0, 0, 0);
          const dayEnd = new Date(dayStart);
          dayEnd.setDate(dayEnd.getDate() + 1);
          const blocked = await isDayBlockedByExamPriority({
            companyId,
            studentInstructorId: scope,
            dayStart,
            dayEnd,
            daysBeforeExam: examPriorityDaysBeforeExam,
            slotStartsAt: newStart,
          });
          if (blocked) {
            return {
              success: false,
              message: scope
                ? "Questo giorno è riservato agli allievi del tuo gruppo prossimi all'esame."
                : "Questo giorno è riservato agli allievi prossimi all'esame.",
              code: "EXAM_PRIORITY_DAY_BLOCKED" as const,
            };
          }
        }
      }
    }

    // Overlap check: appointments (other than current) and instructor blocks.
    const scanStart = new Date(newStart);
    scanStart.setDate(scanStart.getDate() - 1);
    const scanEnd = new Date(newEnd);
    scanEnd.setDate(scanEnd.getDate() + 1);

    const overlapOr: Array<Record<string, unknown>> = [];
    if (targetInstructorId) {
      overlapOr.push({ instructorId: targetInstructorId });
      // REG-591: e' occupato anche dove ACCOMPAGNA (guida di gruppo o esame a
      // due), non solo dove e' il principale.
      overlapOr.push({
        coInstructors: { some: { instructorId: targetInstructorId } },
      });
    }
    if (appointment.vehicleId) overlapOr.push({ vehicleId: appointment.vehicleId });
    // Same-student overlap: the allievo cannot end up with two engagements at
    // the same time, even with a different instructor+vehicle.
    overlapOr.push({ studentId: appointment.studentId });

    if (overlapOr.length) {
      const conflicts = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          id: { not: appointment.id },
          startsAt: { gte: scanStart, lt: scanEnd },
          status: { notIn: ["cancelled"] },
          OR: overlapOr,
        },
        select: {
          instructorId: true,
          vehicleId: true,
          studentId: true,
          startsAt: true,
          endsAt: true,
          coInstructors: { select: { instructorId: true } },
        },
      });
      const conflict = conflicts.find((item) => {
        const start = item.startsAt;
        const end = item.endsAt ?? new Date(start.getTime() + 30 * 60 * 1000);
        return start < newEnd && end > newStart;
      });
      if (conflict) {
        const byStudent = conflict.studentId === appointment.studentId;
        const byInstructor =
          !!targetInstructorId &&
          (conflict.instructorId === targetInstructorId ||
            (conflict.coInstructors ?? []).some(
              (c) => c.instructorId === targetInstructorId,
            ));
        return {
          success: false,
          message: byStudent
            ? "L'allievo ha già una guida o un esame in quell'orario."
            : byInstructor
              ? "L'istruttore ha già una guida in quel momento."
              : "Il veicolo è prenotato da un'altra guida in quel momento.",
          code: "OVERLAP_APPOINTMENT" as const,
        };
      }
    }

    if (targetInstructorId) {
      const blocks = await prisma.autoscuolaInstructorBlock.findMany({
        where: {
          companyId,
          instructorId: targetInstructorId,
          startsAt: { lt: newEnd },
          endsAt: { gt: newStart },
        },
        select: { startsAt: true, endsAt: true, reason: true },
      });
      if (blocks.length) {
        return {
          success: false,
          message:
            "L'istruttore non è disponibile in quel giorno/orario.",
          code: "OVERLAP_INSTRUCTOR_BLOCK" as const,
        };
      }
    }

    // Transactional update + slot reconciliation.
    const updated = await prisma.$transaction(async (tx) => {
      // Re-check status to guard against mid-flight cancellation/completion races.
      const current = await tx.autoscuolaAppointment.findUnique({
        where: { id: appointment.id },
        select: { status: true, startsAt: true, endsAt: true },
      });
      if (!current || !allowedStatuses.has(normalizeStatus(current.status))) {
        throw new Error("APPOINTMENT_NOT_RESCHEDULABLE");
      }

      // Try to link to an existing open slot at the new position (best-effort).
      let newSlotId: string | null = null;
      if (targetInstructorId) {
        const freshSlot = await tx.autoscuolaAvailabilitySlot.findFirst({
          where: {
            companyId,
            ownerType: "instructor",
            ownerId: targetInstructorId,
            startsAt: newStart,
            status: { in: ["open", "booked"] },
          },
          select: { id: true },
        });
        if (freshSlot) newSlotId = freshSlot.id;
      }

      const row = await tx.autoscuolaAppointment.update({
        where: { id: appointment.id },
        data: {
          startsAt: newStart,
          endsAt: newEnd,
          slotId: newSlotId,
          rescheduledAt: new Date(),
          rescheduledFromStartsAt: oldStartsAt,
          ...(instructorChange ? { instructorId: targetInstructorId } : {}),
        },
      });
      // REG-783: se cambia la durata di una guida pagata a minuti.
      await syncAppointmentCreditToDuration({
        prisma: tx as never,
        appointmentId: appointment.id,
        actorUserId: membership.userId,
      });

      // Release the old slot row(s): anything booked in the old range for this
      // student/instructor/vehicle should become open again.
      const rangeEnd = appointment.endsAt ?? new Date(oldStartsAt.getTime() + 30 * 60 * 1000);
      const ownerFilters: Array<{ ownerType: string; ownerId: string }> = [
        ...(appointment.studentId ? [{ ownerType: "student", ownerId: appointment.studentId }] : []),
      ];
      if (appointment.instructorId) {
        ownerFilters.push({ ownerType: "instructor", ownerId: appointment.instructorId });
      }
      if (appointment.vehicleId) {
        ownerFilters.push({ ownerType: "vehicle", ownerId: appointment.vehicleId });
      }
      // Release the slot rows of every linked vehicle too (follow car, extra motos).
      const linkedVehicles = await tx.autoscuolaAppointmentVehicle.findMany({
        where: { appointmentId: appointment.id },
        select: { vehicleId: true },
      });
      for (const link of linkedVehicles) {
        if (link.vehicleId !== appointment.vehicleId) {
          ownerFilters.push({ ownerType: "vehicle", ownerId: link.vehicleId });
        }
      }
      await tx.autoscuolaAvailabilitySlot.updateMany({
        where: {
          companyId,
          status: "booked",
          startsAt: { gte: oldStartsAt, lt: rangeEnd },
          OR: ownerFilters,
        },
        data: { status: "open" },
      });

      // If we linked a new slot, mark it booked.
      if (newSlotId) {
        await tx.autoscuolaAvailabilitySlot.update({
          where: { id: newSlotId },
          data: { status: "booked" },
        });
      }

      return row;
    });

    await invalidateAgendaAndPaymentsCache(companyId);

    // Fire-and-forget notifications (errors logged inside the helper).
    // Pure record fixes (past guide re-timed to another PAST slot) stay
    // silent: pinging the student "la tua guida è stata spostata" about a
    // lesson that already happened would only confuse them. Moving a past
    // guide to a FUTURE slot still notifies.
    const silentRecordFix = isRecordFix && newStart.getTime() < Date.now();
    const actorRole: "instructor" | "owner" | "admin" = isInstructorActor
      ? "instructor"
      : membership.role === "admin"
        ? "admin"
        : "owner";
    const reschedNotifyStudentId = updated.studentId;
    if (!silentRecordFix && reschedNotifyStudentId) await notifyAppointmentRescheduled({
      companyId,
      actorUserId: membership.userId,
      actorRole,
      appointment: {
        id: updated.id,
        studentId: reschedNotifyStudentId,
        startsAt: updated.startsAt,
        endsAt: updated.endsAt,
        type: updated.type,
        instructorId: updated.instructorId,
      },
      oldStartsAt,
      oldEndsAt: oldEndsAtRaw,
      notifyStudent: payload.notifyStudent ?? true,
    });

    const serializedAppointment = {
      ...updated,
      priceAmount: Number(updated.priceAmount),
      penaltyAmount: Number(updated.penaltyAmount),
      paidAmount: Number(updated.paidAmount),
    };

    return {
      success: true as const,
      data: serializedAppointment,
      message: "Guida spostata.",
    };
  } catch (error) {
    if (error instanceof Error && error.message === "APPOINTMENT_NOT_RESCHEDULABLE") {
      return {
        success: false,
        message: "La guida non è più spostabile.",
        code: "APPOINTMENT_NOT_RESCHEDULABLE" as const,
      };
    }
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaPaymentsOverviewAction() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const data = await getAutoscuolaPaymentsOverview({
      companyId: membership.companyId,
    });
    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaPaymentsAppointmentsAction(input?: {
  limit?: number;
  cursor?: string | null;
  paymentAttemptsLimit?: number;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const data = await getAutoscuolaPaymentsAppointments({
      companyId: membership.companyId,
      limit: input?.limit ?? 100,
      cursor: input?.cursor ?? null,
      paymentAttemptsLimit: input?.paymentAttemptsLimit ?? 5,
    });
    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaPaymentAppointmentLogsAction(appointmentId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const data = await getAutoscuolaPaymentAppointmentLogs({
      companyId: membership.companyId,
      appointmentId,
    });

    if (!data) {
      return { success: false, message: "Appuntamento non trovato." };
    }

    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function deleteAutoscuolaAppointment(
  input: z.infer<typeof deleteAppointmentSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const canDelete =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);
    if (!canDelete) {
      return {
        success: false,
        message: "Solo admin o titolare possono cancellare un evento.",
      };
    }

    const payload = deleteAppointmentSchema.parse(input);
    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: payload.appointmentId, companyId: membership.companyId },
    });
    if (!appointment) {
      return { success: false, message: "Appuntamento non trovato." };
    }
    const response = await operationallyCancelAppointment({
      companyId: membership.companyId,
      appointmentId: appointment.id,
      reason: "owner_delete",
      actorUserId: membership.userId,
    });

    if (!response.success) {
      return {
        success: false,
        message: response.message ?? "Impossibile cancellare la guida.",
      };
    }

    return {
      success: true,
      data: { deleted: false, cancelled: true },
      message: "Guida cancellata. Il credito è stato restituito all'allievo.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateAutoscuolaAppointmentStatus(
  input: z.infer<typeof updateAppointmentStatusSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const payload = updateAppointmentStatusSchema.parse(input);
    const nextStatus = normalizeStatus(payload.status);

    // Cancellations must use dedicated endpoints (/cancel, /permanent-cancel)
    if (nextStatus === "cancelled") {
      return {
        success: false,
        message: "Usa la funzione di annullamento dedicata per cancellare una guida.",
      };
    }

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: payload.appointmentId, companyId: membership.companyId },
      include: {
        instructor: { select: { id: true, userId: true } },
        // REG-585: su guide di gruppo ed esami condivisi anche i colleghi
        // segnano presenza/assenza.
        coInstructors: { select: { instructorId: true } },
      },
    });
    if (!appointment) {
      return { success: false, message: "Appuntamento non trovato." };
    }

    const currentStatus = normalizeStatus(appointment.status);

    // Block check-in / no-show on proposals — the student must accept first
    if (
      currentStatus === "proposal" &&
      (nextStatus === "checked_in" || nextStatus === "no_show")
    ) {
      return {
        success: false,
        message: "Non puoi segnare check-in o no-show su una guida proposta. L'allievo deve prima accettarla.",
      };
    }

    // Block check-in / no-show on cancelled appointments
    if (
      currentStatus === "cancelled" &&
      (nextStatus === "checked_in" || nextStatus === "no_show")
    ) {
      return {
        success: false,
        message: "Non puoi segnare check-in o assente su una guida già annullata.",
      };
    }

    if (isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
      const ownInstructor = await prisma.autoscuolaInstructor.findFirst({
        where: {
          companyId: membership.companyId,
          userId: membership.userId,
          status: { not: "inactive" },
        },
        select: { id: true },
      });

      if (!ownInstructor) {
        return {
          success: false,
          message: "Profilo istruttore non trovato per questo account.",
        };
      }

      const involved =
        appointment.instructorId === ownInstructor.id ||
        appointment.coInstructors.some((c) => c.instructorId === ownInstructor.id);
      // REG-830: la guida di un collega si può aggiornare, ma solo con la
      // conferma esplicita (l'avviso dell'app). Le app senza l'aggiornamento
      // non la mandano e ricevono il rifiuto di sempre.
      if (!involved && !payload.confirmOtherInstructor) {
        return {
          success: false,
          message: "Puoi aggiornare solo le tue guide.",
        };
      }

      if (!INSTRUCTOR_ALLOWED_STATUSES.has(nextStatus)) {
        return {
          success: false,
          message: "Come istruttore puoi segnare solo check-in o no-show.",
        };
      }
      const now = new Date();
      // Unica guardia: "troppo presto" (prima di 10 min dall'inizio non si segna
      // presenza/assenza). NESSUN limite superiore: l'istruttore può CORREGGERE
      // l'esito delle proprie guide anche a giornata/data passata — es. annullare
      // un'assenza messa per sbaglio. I pending_review restano senza finestra.
      if (currentStatus !== "pending_review") {
        const opensAt = new Date(appointment.startsAt.getTime() - 10 * 60 * 1000);
        if (now < opensAt) {
          return {
            success: false,
            message: `Azione disponibile dalle ${getInstructorWindowOpenTimeLabel(
              appointment.startsAt,
            )}.`,
          };
        }
      }
    }

    const requestedLessonType = normalizeLessonType(payload.lessonType);
    const requestedLessonTypes = payload.lessonTypes?.map(normalizeLessonType).filter(Boolean) ?? [];
    const appointmentLessonType = normalizeLessonType(appointment.type);
    const appointmentEnd = computeAppointmentEnd({
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
    });
    let enforceRequiredTypeSelection = false;
    let compatibleMissingTypes: string[] = [];

    if (isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
      const lessonPolicy = await getLessonPolicyForCompany(membership.companyId);
      const coverageStudentId = appointment.studentId;
      if (
        coverageStudentId &&
        lessonPolicy.lessonPolicyEnabled &&
        lessonPolicy.lessonRequiredTypesEnabled &&
        lessonPolicy.lessonRequiredTypes.length
      ) {
        const coverage = await getStudentLessonPolicyCoverage({
          companyId: membership.companyId,
          studentId: coverageStudentId,
          policy: lessonPolicy,
        });
        if (coverage.missingRequiredTypes.length) {
          enforceRequiredTypeSelection = true;
          compatibleMissingTypes = getCompatibleLessonTypesForInterval({
            policy: lessonPolicy,
            startsAt: appointment.startsAt,
            endsAt: appointmentEnd,
            candidateTypes: coverage.missingRequiredTypes,
          });
        }
      }
    }
    const updateData: {
      status: string;
      type?: string;
      types?: string[];
      cancelledAt?: Date | null;
      cancelledByUserId?: string | null;
      cancellationKind?: string | null;
      cancellationReason?: string | null;
      outcomeByUserId?: string | null;
      outcomeAt?: Date | null;
    } = {
      status: nextStatus,
    };
    const isOwnerPresetType =
      appointmentLessonType.length > 0 && appointmentLessonType !== "guida";
    const isInstructorTypeAllowed = (type: string) => {
      if (!enforceRequiredTypeSelection) return true;
      if (compatibleMissingTypes.includes(type)) return true;
      return isOwnerPresetType && type === appointmentLessonType;
    };

    // Resolve types array: prefer lessonTypes[], fallback to single lessonType
    const resolveTypes = (): string[] => {
      if (requestedLessonTypes.length) return requestedLessonTypes;
      if (requestedLessonType) return [requestedLessonType];
      return [];
    };

    if (nextStatus === "checked_in") {
      // REG-831: il tipo non è mai obbligatorio. Se l'istruttore non lo manda
      // la guida tiene quello che ha; se lo manda si controlla come sempre.
      const types = resolveTypes();
      if (types.length) {
        for (const t of types) {
          if (!LESSON_TYPE_SET.has(t)) {
            return { success: false, message: "Uno o più tipi guida non validi." };
          }
          if (!isInstructorTypeAllowed(t)) {
            return {
              success: false,
              message: `Seleziona un tipo guida compatibile (${formatLessonTypesList(
                compatibleMissingTypes,
              )}).`,
            };
          }
        }
        updateData.type = types[0];
        updateData.types = types;
      }
    } else if (nextStatus === "no_show") {
      const types = resolveTypes();
      if (types.length) {
        for (const t of types) {
          if (!LESSON_TYPE_SET.has(t)) {
            return { success: false, message: "Tipo guida non valido." };
          }
          if (!isInstructorTypeAllowed(t)) {
            return {
              success: false,
              message: `Tipo guida non compatibile (${formatLessonTypesList(
                compatibleMissingTypes,
              )}).`,
            };
          }
        }
        updateData.type = types[0];
        updateData.types = types;
      }
    } else {
      const types = resolveTypes();
      if (types.length) {
        for (const t of types) {
          if (!LESSON_TYPE_SET.has(t)) {
            return { success: false, message: "Tipo guida non valido." };
          }
          if (!isInstructorTypeAllowed(t)) {
            return {
              success: false,
              message: `Tipo guida non compatibile (${formatLessonTypesList(
                compatibleMissingTypes,
              )}).`,
            };
          }
        }
        updateData.type = types[0];
        updateData.types = types;
      }
    }

    // Auto-complete if marking checked_in on a past lesson
    if (nextStatus === "checked_in") {
      const endTime = appointment.endsAt ?? new Date(appointment.startsAt.getTime() + 60 * 60 * 1000);
      if (new Date() >= endTime) {
        updateData.status = "completed";
      }
    }

    // REG-830: chi ha segnato presente/assente e quando (riga sotto «Presenza»).
    // Solo quando l'esito cambia davvero: un doppio tocco non riscrive l'autore.
    if (nextStatus === "checked_in" || nextStatus === "no_show") {
      const wasPresent = currentStatus === "checked_in" || currentStatus === "completed";
      const outcomeChanged =
        nextStatus === "no_show" ? currentStatus !== "no_show" : !wasPresent;
      if (outcomeChanged || !appointment.outcomeByUserId) {
        updateData.outcomeByUserId = membership.userId;
        updateData.outcomeAt = new Date();
      }
    }

    const wasCancelled = normalizeStatus(appointment.status) === "cancelled";
    if (nextStatus === "cancelled") {
      updateData.cancelledAt = appointment.cancelledAt ?? new Date();
      // REG-623: il riquadro della guida annullata dice chi l'ha annullata;
      // questo era l'unico percorso che non lo registrava.
      updateData.cancelledByUserId = appointment.cancelledByUserId ?? membership.userId;
      updateData.cancellationKind = "manual_cancel";
      updateData.cancellationReason = "manual_cancel";
    }

    const updated = await prisma.autoscuolaAppointment.update({
      where: { id: payload.appointmentId, companyId: membership.companyId },
      data: updateData,
    });

    if (nextStatus === "checked_in") {
      // Try to apply lesson credit for appointments created without credits (optional credits flow)
      try {
        await applyLessonCreditToExistingAppointment({
          appointmentId: updated.id,
          actorUserId: membership.userId,
        });
      } catch (error) {
        console.error("Autoscuola credit apply at check-in error", error);
      }

      try {
        await processAutoscuolaAppointmentSettlementNow({
          appointmentId: updated.id,
        });
      } catch (error) {
        console.error("Autoscuola immediate settlement error", error);
      }
    }

    if (nextStatus === "cancelled" && !wasCancelled) {
      const cancelledByAutoscuola =
        membership.role === "admin" ||
        isOwner(membership.autoscuolaRole) ||
        isInstructor(membership.autoscuolaRole);
      await refundLessonCreditIfEligible({
        appointmentId: updated.id,
        cancelledByAutoscuola,
        actorUserId: membership.userId,
      });

      const manualCancelNotifyStudentId = updated.studentId;
      if (manualCancelNotifyStudentId) {
        await notifyStudentAppointmentCancelled({
          companyId: membership.companyId,
          actorUserId: membership.userId,
          appointment: {
            id: updated.id,
            studentId: manualCancelNotifyStudentId,
            startsAt: updated.startsAt,
            endsAt: updated.endsAt,
            type: updated.type,
            instructorId: updated.instructorId ?? null,
          },
          cancellationKind: "manual_cancel",
          actorRole: isInstructor(membership.autoscuolaRole) ? "instructor" : membership.role === "admin" ? "admin" : "owner",
        });
      }
    }

    // Reverse credits when reverting auto-checked-in appointment to no_show
    if (
      nextStatus === "no_show" &&
      (currentStatus === "checked_in" || currentStatus === "completed")
    ) {
      try {
        await refundLessonCreditIfEligible({
          appointmentId: updated.id,
          cancelledByAutoscuola: true,
          actorUserId: membership.userId,
        });
      } catch (error) {
        console.error(
          "Autoscuola credit refund on no_show reversal error",
          error,
        );
      }
    }

    await invalidateAgendaAndPaymentsCache(membership.companyId);

    return { success: true, data: updated };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateAutoscuolaAppointmentDetails(
  input: z.infer<typeof updateAppointmentDetailsSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    // REG-796: dettagli, note, voto e pagellino li modifica solo lo staff
    // (titolare/admin, o l'istruttore sulle sue guide qui sotto). L'allievo
    // non ha questa azione né in app né sul web.
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = updateAppointmentDetailsSchema.parse(input);

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: payload.appointmentId, companyId: membership.companyId },
    });
    if (!appointment) {
      return { success: false, message: "Appuntamento non trovato." };
    }

    if (isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
      const ownInstructor = await prisma.autoscuolaInstructor.findFirst({
        where: {
          companyId: membership.companyId,
          userId: membership.userId,
          status: { not: "inactive" },
        },
        select: { id: true },
      });

      if (!ownInstructor) {
        return {
          success: false,
          message: "Profilo istruttore non trovato per questo account.",
        };
      }

      if (appointment.instructorId !== ownInstructor.id) {
        // REG-830: con la conferma dell'app la guida di un collega si può
        // modificare, ma solo nei campi del foglio guida.
        if (!payload.confirmOtherInstructor) {
          return {
            success: false,
            message: "Puoi modificare solo le tue guide.",
          };
        }
        const beyondSheet =
          payload.locationId !== undefined ||
          payload.vehicleId !== undefined ||
          payload.followVehicleId !== undefined ||
          payload.extraMotoVehicleIds !== undefined ||
          payload.instructorId !== undefined ||
          payload.durationMin !== undefined ||
          payload.motoLessonType !== undefined;
        if (beyondSheet) {
          return {
            success: false,
            message: "Sulla guida di un collega puoi cambiare solo nota, tipo e pagellino.",
          };
        }
      }

      const appointmentStatus = normalizeStatus(appointment.status);
      if (appointmentStatus === "cancelled") {
        return { success: false, message: "Guida non modificabile." };
      }

      // Tipo guida / valutazione / note (e luogo / veicolo) restano modificabili
      // dall'istruttore proprietario anche sulle guide già concluse, senza limite
      // di fine giornata: una valutazione o una nota si aggiungono a posteriori.
      // Il cambio ISTRUTTORE resta comunque bloccato a valle per le guide concluse.
    }

    const updateData: { type?: string; types?: string[]; rating?: number | null; notes?: string | null; locationId?: string | null; vehicleId?: string | null; instructorId?: string; endsAt?: Date; motoLessonType?: string | null } = {};
    const appointmentLessonType = normalizeLessonType(appointment.type);
    const appointmentEnd = computeAppointmentEnd({
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
    });
    // Modifica durata: start invariato, endsAt = start + durationMin. Consentita
    // anche sul passato/concluso; il conflitto si ricontrolla più sotto solo se
    // la durata cresce su una guida futura.
    const currentDurationMin = Math.round(
      (appointmentEnd.getTime() - appointment.startsAt.getTime()) / 60000,
    );
    const durationChanged =
      payload.durationMin != null && payload.durationMin !== currentDurationMin;
    const newEndsAt = durationChanged
      ? new Date(appointment.startsAt.getTime() + payload.durationMin! * 60000)
      : null;
    if (newEndsAt) {
      updateData.endsAt = newEndsAt;
    }
    let enforceRequiredTypeSelection = false;
    let compatibleMissingTypes: string[] = [];
    const isInstructorRole =
      isInstructor(membership.autoscuolaRole) && membership.role !== "admin";

    if (isInstructorRole) {
      const lessonPolicy = await getLessonPolicyForCompany(membership.companyId);
      const coverageStudentId = appointment.studentId;
      if (
        coverageStudentId &&
        lessonPolicy.lessonPolicyEnabled &&
        lessonPolicy.lessonRequiredTypesEnabled &&
        lessonPolicy.lessonRequiredTypes.length
      ) {
        const coverage = await getStudentLessonPolicyCoverage({
          companyId: membership.companyId,
          studentId: coverageStudentId,
          policy: lessonPolicy,
        });
        if (coverage.missingRequiredTypes.length) {
          enforceRequiredTypeSelection = true;
          compatibleMissingTypes = getCompatibleLessonTypesForInterval({
            policy: lessonPolicy,
            startsAt: appointment.startsAt,
            endsAt: appointmentEnd,
            candidateTypes: coverage.missingRequiredTypes,
          });
        }
      }
    }
    const isOwnerPresetType =
      appointmentLessonType.length > 0 && appointmentLessonType !== "guida";
    const isInstructorTypeAllowed = (type: string) => {
      if (!enforceRequiredTypeSelection) return true;
      if (compatibleMissingTypes.includes(type)) return true;
      return isOwnerPresetType && type === appointmentLessonType;
    };

    // Handle types: prefer lessonTypes[], fallback to lessonType
    const requestedTypes = payload.lessonTypes?.map(normalizeLessonType).filter(Boolean) ?? [];
    if (requestedTypes.length) {
      for (const t of requestedTypes) {
        if (!LESSON_TYPE_SET.has(t)) {
          return { success: false, message: "Uno o più tipi guida non validi." };
        }
        if (isInstructorRole && !isInstructorTypeAllowed(t)) {
          return {
            success: false,
            message: `Tipo guida non compatibile (${formatLessonTypesList(
              compatibleMissingTypes,
            )}).`,
          };
        }
      }
      updateData.type = requestedTypes[0];
      updateData.types = requestedTypes;
    } else if (payload.lessonType !== undefined) {
      const normalizedLessonType = normalizeLessonType(payload.lessonType);
      if (!normalizedLessonType || !LESSON_TYPE_SET.has(normalizedLessonType)) {
        return { success: false, message: "Tipo guida non valido." };
      }
      if (isInstructorRole && !isInstructorTypeAllowed(normalizedLessonType)) {
        return {
          success: false,
          message: `Tipo guida non compatibile (${formatLessonTypesList(
            compatibleMissingTypes,
          )}).`,
        };
      }
      updateData.type = normalizedLessonType;
      updateData.types = [normalizedLessonType];
    }

    // Handle rating
    if (payload.rating !== undefined) {
      const appointmentStatus = normalizeStatus(appointment.status);
      if (!["checked_in", "completed", "no_show"].includes(appointmentStatus)) {
        return { success: false, message: "Puoi valutare solo guide già effettuate." };
      }
      updateData.rating = payload.rating;
    }

    if (payload.notes !== undefined) {
      const normalizedNotes = normalizeText(payload.notes);
      updateData.notes = normalizedNotes || null;
    }

    // Tipo guida moto (birilli/strada): metadato libero, nessun vincolo di
    // stato. null lo azzera. La UI lo invia solo per le guide moto.
    if (payload.motoLessonType !== undefined) {
      updateData.motoLessonType = payload.motoLessonType ?? null;
    }

    // Handle location change
    let locationChangedTo: { id: string; name: string; isDefault: boolean } | null = null;
    let locationChangedFrom: { id: string; name: string; isDefault: boolean } | null = null;
    if (payload.locationId !== undefined) {
      if (payload.locationId === null) {
        if (appointment.locationId !== null) {
          locationChangedFrom = await loadLocationSummary(appointment.locationId);
          updateData.locationId = null;
        }
      } else {
        if (payload.locationId !== appointment.locationId) {
          const newLoc = await prisma.autoscuolaLocation.findFirst({
            where: {
              id: payload.locationId,
              companyId: membership.companyId,
              archivedAt: null,
            },
            select: { id: true, name: true, isDefault: true },
          });
          if (!newLoc) {
            return {
              success: false,
              message: "Luogo non valido per questa autoscuola.",
            };
          }
          locationChangedTo = newLoc;
          if (appointment.locationId) {
            locationChangedFrom = await loadLocationSummary(appointment.locationId);
          }
          updateData.locationId = payload.locationId;
        }
      }
    }

    // Handle vehicle change. Vehicles are company resources, so we only verify
    // the vehicle belongs to the company and is active (same check as booking).
    // null = unassign ("Da assegnare").
    if (payload.vehicleId !== undefined) {
      if (payload.vehicleId === null) {
        if (appointment.vehicleId !== null) {
          updateData.vehicleId = null;
        }
      } else if (payload.vehicleId !== appointment.vehicleId) {
        const newVehicle = await prisma.autoscuolaVehicle.findFirst({
          where: { id: payload.vehicleId, companyId: membership.companyId, status: "active" },
          select: { id: true },
        });
        if (!newVehicle) {
          return {
            success: false,
            message: "Veicolo non valido per questa autoscuola.",
          };
        }
        updateData.vehicleId = payload.vehicleId;
      }
    }

    // Handle follow car (auto al seguito) change. Validate it belongs to the
    // company and is active; the reconcile step below keeps it consistent with
    // the primary (a follow without a primary is impossible). Like the primary,
    // vehicles are company resources so there's no per-instructor ownership.
    let followVehicleChanged = false;
    let desiredFollowVehicleId: string | null = null;
    if (payload.followVehicleId !== undefined) {
      if (payload.followVehicleId !== null) {
        const followVehicle = await prisma.autoscuolaVehicle.findFirst({
          where: {
            id: payload.followVehicleId,
            companyId: membership.companyId,
            status: "active",
          },
          select: { id: true },
        });
        if (!followVehicle) {
          return {
            success: false,
            message: "Auto al seguito non valida per questa autoscuola.",
          };
        }
      }
      desiredFollowVehicleId = payload.followVehicleId;
      followVehicleChanged = true;
    }

    // Handle extra moto vehicles (a moto guida occupying more than one moto). The
    // provided set REPLACES the current extras. Each must belong to the company,
    // be active and be a moto. Reconciled as additional role="primary" join rows.
    let extraMotosChanged = false;
    let desiredExtraMotoVehicleIds: string[] = [];
    if (payload.extraMotoVehicleIds !== undefined) {
      const uniqueIds = Array.from(new Set(payload.extraMotoVehicleIds));
      if (uniqueIds.length) {
        const motos = await prisma.autoscuolaVehicle.findMany({
          where: {
            id: { in: uniqueIds },
            companyId: membership.companyId,
            status: "active",
          },
          select: { id: true, licenseCategory: true },
        });
        const validIds = new Set(motos.map((m) => m.id));
        if (!uniqueIds.every((id) => validIds.has(id))) {
          return {
            success: false,
            message: "Veicolo moto extra non valido per questa autoscuola.",
          };
        }
        if (!motos.every((m) => isMotoLicenseCategory(m.licenseCategory))) {
          return {
            success: false,
            message: "I veicoli aggiuntivi devono essere moto.",
          };
        }
      }
      desiredExtraMotoVehicleIds = uniqueIds;
      extraMotosChanged = true;
    }

    // Handle instructor change (cluster-level single-lesson reassignment).
    // Allowed for owner/admin and for the current instructor "passing" the
    // lesson to a colleague. The student's assignedInstructorId is NOT
    // touched (decision: single-lesson override, not permanent re-assignment).
    // The vehicle stays attached (decision: vehicles are company resources,
    // not instructor-owned).
    if (payload.instructorId !== undefined && payload.instructorId !== appointment.instructorId) {
      // Annullate: mai. Concluse (completata/assente): solo il titolare/admin,
      // entro 30 giorni, per correggere un sostituto "al volo" (Macchiavello).
      // Gruppi ed esami si cambiano dal loro foglio, non posto per posto.
      const status = normalizeStatus(appointment.status);
      const concluded = isConcludedForInstructorChange(status);
      if (status === "cancelled") {
        return {
          success: false,
          message: "Non puoi cambiare l'istruttore di una guida annullata.",
        };
      }
      if (concluded) {
        const canManage = membership.role === "admin" || isOwner(membership.autoscuolaRole);
        if (!canManage || appointment.groupLessonId || isAnyExam(appointment.type)) {
          return {
            success: false,
            message: "Non puoi cambiare l'istruttore di una guida già conclusa.",
          };
        }
        if (!isWithinConcludedInstructorChangeWindow(appointment.startsAt)) {
          return {
            success: false,
            message: `L'istruttore di una guida conclusa si può cambiare solo entro ${CONCLUDED_INSTRUCTOR_CHANGE_DAYS} giorni dalla guida.`,
          };
        }
      }

      if (concluded) {
        // Sul passato la disponibilità non ha senso (il sostituto era spesso di
        // riposo o in permesso: è per questo che era libero). Resta il controllo
        // che l'istruttore sia di questa autoscuola e attivo.
        const instructor = await prisma.autoscuolaInstructor.findFirst({
          where: { id: payload.instructorId, companyId: membership.companyId, status: { not: "inactive" } },
          select: { id: true },
        });
        if (!instructor) {
          return { success: false, message: "Istruttore non valido per questa autoscuola." };
        }
      } else {
        const appointmentEndDate = computeAppointmentEnd({
          startsAt: appointment.startsAt,
          endsAt: appointment.endsAt,
        });
        const availability = await verifyInstructorAvailability({
          companyId: membership.companyId,
          instructorId: payload.instructorId,
          startsAt: appointment.startsAt,
          endsAt: appointmentEndDate,
          excludeAppointmentId: appointment.id,
        });
        if (!availability.available) {
          return {
            success: false,
            message: availability.detail,
            code: "INSTRUCTOR_UNAVAILABLE" as const,
          };
        }
      }

      // Push notification to the student about the instructor swap is deferred:
      // it would require a new notification kind on mobile + handler. For now
      // the change is silent server-side; the student will see the new
      // instructor next time the app refetches the appointment.
      updateData.instructorId = payload.instructorId;
    }

    // Whether the reserved vehicles (primary and/or follow car) need the join
    // table reconciled. The primary lives both on `appointment.vehicleId` and
    // as the role="primary" join row; the follow car is the role="follow" row.
    const primaryChanged = updateData.vehicleId !== undefined;
    const vehiclesNeedSync =
      primaryChanged || followVehicleChanged || extraMotosChanged;

    // Pagellino (REG-443): validato qui perché anche da solo è una modifica
    // salvabile (l'istruttore può toccare solo le stelline).
    const evaluationsProvided = payload.evaluations !== undefined;
    let evaluationRows: Array<{
      itemId: string;
      score: number | null;
      notApplicable: boolean;
    }> = [];
    if (evaluationsProvided && payload.evaluations!.length) {
      const items = await prisma.autoscuolaEvaluationItem.findMany({
        where: {
          companyId: membership.companyId,
          id: { in: payload.evaluations!.map((e) => e.itemId) },
        },
        select: { id: true, scaleMax: true },
      });
      const byId = new Map(items.map((i) => [i.id, i.scaleMax]));
      // Le voci di un'altra autoscuola (o sparite nel frattempo) vengono
      // ignorate invece di far fallire il salvataggio dell'istruttore.
      evaluationRows = payload
        .evaluations!.filter((e) => byId.has(e.itemId))
        // Una voce senza punteggio e senza flag non è una valutazione: la
        // scarto invece di inventarle un voto.
        .filter((e) => e.notApplicable === true || e.score != null)
        .map((e) =>
          e.notApplicable
            ? { itemId: e.itemId, score: null, notApplicable: true }
            : {
                itemId: e.itemId,
                score: clampEvaluationScore(e.score!, byId.get(e.itemId)!),
                notApplicable: false,
              },
        );
    }

    if (!Object.keys(updateData).length && !vehiclesNeedSync && !evaluationsProvided) {
      return { success: false, message: "Nessuna modifica da salvare." };
    }

    // Resolve the FINAL primary + follow + extra motos so reconcile (which wipes
    // and rewrites the rows) preserves whichever side the user didn't touch.
    const finalPrimaryVehicleId = primaryChanged
      ? updateData.vehicleId ?? null
      : appointment.vehicleId;
    let finalFollowVehicleId = desiredFollowVehicleId;
    if (vehiclesNeedSync && !followVehicleChanged) {
      const existingFollow = await prisma.autoscuolaAppointmentVehicle.findFirst({
        where: { appointmentId: appointment.id, role: "follow" },
        select: { vehicleId: true },
      });
      finalFollowVehicleId = existingFollow?.vehicleId ?? null;
    }
    let finalExtraMotoVehicleIds = desiredExtraMotoVehicleIds;
    if (vehiclesNeedSync && !extraMotosChanged) {
      // Preserve existing extra motos: every role="primary" row except the
      // representative primary. Exclude BOTH the new and the OLD primary:
      // filtering only the new one turned the previous vehicle into a ghost
      // "extra" on every primary change (guides showing two cars at
      // Autoscuola Robatto, 2026-07-06).
      const existingPrimaries =
        await prisma.autoscuolaAppointmentVehicle.findMany({
          where: { appointmentId: appointment.id, role: "primary" },
          select: { vehicleId: true },
        });
      finalExtraMotoVehicleIds = existingPrimaries
        .map((r) => r.vehicleId)
        .filter((id) => id !== finalPrimaryVehicleId && id !== appointment.vehicleId);
    }

    // Moto-only rule: extra motos and the follow car exist only when the FINAL
    // primary vehicle is a moto. Explicitly provided on a non-moto guida →
    // error; inherited ones (e.g. switching a moto guida onto a car) are
    // silently dropped by the reconcile below.
    if (vehiclesNeedSync && (finalExtraMotoVehicleIds.length || finalFollowVehicleId)) {
      const finalPrimary = finalPrimaryVehicleId
        ? await prisma.autoscuolaVehicle.findFirst({
            where: { id: finalPrimaryVehicleId, companyId: membership.companyId },
            select: { licenseCategory: true },
          })
        : null;
      const primaryIsMoto =
        !!finalPrimary && isMotoLicenseCategory(finalPrimary.licenseCategory);
      if (!primaryIsMoto) {
        if (extraMotosChanged && desiredExtraMotoVehicleIds.length) {
          return {
            success: false,
            message: "Le moto aggiuntive sono consentite solo sulle guide in moto.",
          };
        }
        if (followVehicleChanged && desiredFollowVehicleId) {
          return {
            success: false,
            message: "L'auto al seguito è consentita solo sulle guide in moto.",
          };
        }
        finalExtraMotoVehicleIds = [];
        finalFollowVehicleId = null;
      }
    }

    // Conflict check on the vehicles being ADDED by this edit: changing a
    // lesson's vehicle bypassed every overlap check (double-booked Yaris at
    // Robatto, 2026-07-03 — the create path would have blocked it). Only the
    // added ids are checked, so a pre-existing overlap on an untouched vehicle
    // never blocks unrelated edits; past lessons stay editable (record fixes).
    // REG-609: il ruolo di ogni mezzo, per nominarlo nel messaggio.
    const editRoleOf = (id: string): ReservedVehicleRole =>
      id === finalFollowVehicleId
        ? "follow"
        : finalExtraMotoVehicleIds.includes(id)
          ? "extra_moto"
          : "primary";

    if (vehiclesNeedSync && appointmentEnd.getTime() > Date.now()) {
      const currentRows = await prisma.autoscuolaAppointmentVehicle.findMany({
        where: { appointmentId: appointment.id },
        select: { vehicleId: true },
      });
      const currentReserved = new Set(
        [appointment.vehicleId, ...currentRows.map((r) => r.vehicleId)].filter(Boolean),
      );
      const addedVehicleIds = [
        finalPrimaryVehicleId,
        finalFollowVehicleId,
        ...finalExtraMotoVehicleIds,
      ].filter((id): id is string => Boolean(id) && !currentReserved.has(id as string));
      if (addedVehicleIds.length) {
        const conflict = await findVehicleReservationConflict({
          companyId: membership.companyId,
          startsAt: appointment.startsAt,
          endsAt: appointmentEnd,
          vehicleIds: addedVehicleIds,
          excludeAppointmentId: appointment.id,
        });
        if (conflict) {
          const clause = await conflictClause(
            membership.companyId,
            conflict.vehicleId
              ? {
                  kind: "vehicle",
                  vehicleId: conflict.vehicleId,
                  role: editRoleOf(conflict.vehicleId),
                  inGroupLesson: conflict.inGroupLesson,
                }
              : { kind: "instructor", inGroupLesson: conflict.inGroupLesson },
          );
          return {
            success: false,
            message: asSentence(clause),
            code: "VEHICLE_UNAVAILABLE" as const,
          };
        }
      }
    }

    // Durata cresciuta su una guida futura → l'intervallo esteso potrebbe
    // sovrapporsi ad altre guide. Ricontrolliamo veicoli (tutti quelli riservati)
    // e istruttore sul nuovo [start, newEnd). Sul passato o se accorciamo, nessun
    // blocco: è un record fix e l'intervallo non cresce oltre l'attuale.
    if (
      newEndsAt &&
      newEndsAt.getTime() > appointmentEnd.getTime() &&
      newEndsAt.getTime() > Date.now()
    ) {
      const reservedVehicleIds = [
        finalPrimaryVehicleId,
        finalFollowVehicleId,
        ...finalExtraMotoVehicleIds,
      ].filter((id): id is string => Boolean(id));
      if (reservedVehicleIds.length) {
        const conflict = await findVehicleReservationConflict({
          companyId: membership.companyId,
          startsAt: appointment.startsAt,
          endsAt: newEndsAt,
          vehicleIds: reservedVehicleIds,
          excludeAppointmentId: appointment.id,
        });
        if (conflict) {
          const clause = await conflictClause(
            membership.companyId,
            conflict.vehicleId
              ? {
                  kind: "vehicle",
                  vehicleId: conflict.vehicleId,
                  role: editRoleOf(conflict.vehicleId),
                  inGroupLesson: conflict.inGroupLesson,
                }
              : { kind: "instructor", inGroupLesson: conflict.inGroupLesson },
          );
          return {
            success: false,
            // La durata e' cresciuta: oltre al perche', si dice come uscirne.
            message: `${asSentence(clause)} Riduci la durata o cambia veicolo.`,
            code: "VEHICLE_UNAVAILABLE" as const,
          };
        }
      }
      const resolvedInstructorId = updateData.instructorId ?? appointment.instructorId;
      if (resolvedInstructorId) {
        const availability = await verifyInstructorAvailability({
          companyId: membership.companyId,
          instructorId: resolvedInstructorId,
          startsAt: appointment.startsAt,
          endsAt: newEndsAt,
          excludeAppointmentId: appointment.id,
        });
        if (!availability.available) {
          return {
            success: false,
            message:
              availability.detail ?? "L'istruttore non è libero per la durata estesa.",
          };
        }
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = Object.keys(updateData).length
        ? await tx.autoscuolaAppointment.update({
            where: { id: payload.appointmentId, companyId: membership.companyId },
            data: updateData,
          })
        : await tx.autoscuolaAppointment.findUniqueOrThrow({
            where: { id: payload.appointmentId },
          });
      // REG-783: se cambia la durata di una guida pagata a minuti.
      if (updateData.endsAt !== undefined) {
        await syncAppointmentCreditToDuration({
          prisma: tx as never,
          appointmentId: appointment.id,
          actorUserId: membership.userId,
        });
      }
      if (vehiclesNeedSync) {
        await reconcileAppointmentVehicles(
          tx,
          appointment.id,
          finalPrimaryVehicleId,
          finalFollowVehicleId,
          finalExtraMotoVehicleIds,
        );
      }
      if (evaluationsProvided) {
        // Sostituzione integrale: il foglio manda sempre tutte le voci, così
        // una voce tolta dal pagellino sparisce anche da questa guida.
        const keep = evaluationRows.map((e) => e.itemId);
        await tx.autoscuolaAppointmentEvaluation.deleteMany({
          where: {
            appointmentId: appointment.id,
            ...(keep.length ? { itemId: { notIn: keep } } : {}),
          },
        });
        for (const row of evaluationRows) {
          await tx.autoscuolaAppointmentEvaluation.upsert({
            where: {
              appointmentId_itemId: { appointmentId: appointment.id, itemId: row.itemId },
            },
            update: { score: row.score, notApplicable: row.notApplicable },
            create: {
              appointmentId: appointment.id,
              itemId: row.itemId,
              score: row.score,
              notApplicable: row.notApplicable,
            },
          });
        }
      }
      return row;
    });

    await invalidateAgendaAndPaymentsCache(membership.companyId);

    // Notify student about location change on future appointments
    if (
      updateData.locationId !== undefined &&
      appointment.startsAt.getTime() > Date.now() &&
      appointment.studentId !== membership.userId
    ) {
      const newName = locationChangedTo?.name ?? "Sede dell'autoscuola";
      const oldName = locationChangedFrom?.name ?? "Sede dell'autoscuola";
      // REG-604: questo punto non aveva alcun guard sugli esami — diceva «la
      // tua guida» e stampava data **e ora**. Ed è proprio il luogo la cosa
      // che l'autoscuola comunica a voce il giorno prima.
      const text = locationChangedText(appointment, newName);
      if (appointment.studentId) {
        // Il telefono non serviva: questo messaggio era solo push. Ora che ha
        // un template, va letto anche da chi l'app non ce l'ha — ed è proprio
        // il luogo la cosa che fa presentare un allievo nel posto sbagliato.
        const studentUser = await prisma.user.findUnique({
          where: { id: appointment.studentId },
          select: { name: true, email: true, phone: true },
        });
        const changedWhen = describeWhen(appointment);
        await notifyAutoscuolaUser({
          companyId: membership.companyId,
          kind: "appointment_location_changed",
          audience: "student",
          recipient: {
            userId: appointment.studentId,
            phone: studentUser?.phone,
          },
          // Niente email: questo avviso non ne ha mai mandata una, e aggiungerla
          // sarebbe un'altra decisione, non questa.
          supports: ["push", "whatsapp"],
          whatsapp: {
            values: {
              nome: firstNameFor(studentUser ?? {}),
              appuntamento: `${changedWhen.subject} di ${changedWhen.when}`,
              luogo: newName,
            },
          },
          title: text.title,
          body: text.body,
          appointmentId: appointment.id,
          data: {
            appointmentId: appointment.id,
            startsAt: appointment.startsAt.toISOString(),
            oldLocationName: oldName,
            newLocationName: newName,
            isExam: isExamType(appointment.type),
            timeSet: hasDefinedTime(appointment),
          },
        });
      }
    }

    // I Decimal non passano al browser (React li segnala): numeri come in rescheduleAutoscuolaAppointment.
    return {
      success: true,
      data: {
        ...updated,
        priceAmount: Number(updated.priceAmount),
        penaltyAmount: Number(updated.penaltyAmount),
        paidAmount: Number(updated.paidAmount),
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

async function loadLocationSummary(id: string) {
  return prisma.autoscuolaLocation.findUnique({
    where: { id },
    select: { id: true, name: true, isDefault: true },
  });
}


/**
 * Result of verifyInstructorAvailability(): either the instructor is available
 * for the given time range, or we have a structured reason why not. The
 * `detail` string is a human-friendly message ready to render in the UI.
 */
type InstructorAvailabilityResult =
  | { available: true }
  | {
      available: false;
      reason: "OVERLAP" | "BLOCK" | "HOLIDAY" | "INSTRUCTOR_INACTIVE";
      detail: string;
    };

/**
 * Check whether a target instructor is free for [startsAt, endsAt) inside a
 * specific company. Used by:
 *   - updateAutoscuolaAppointmentDetails when changing the assigned instructor
 *   - the /api/autoscuole/instructor-availability endpoint (live inline
 *     validation in the web edit dialog and the mobile picker sheet)
 *
 * Checks (in order, short-circuit):
 *   1. Instructor exists in company and is not inactive.
 *   2. No company holiday on that calendar day (Europe/Rome).
 *   3. No instructor block-slot overlapping the range.
 *   4. No other active (non-cancelled) appointment for the same instructor
 *      overlapping the range. excludeAppointmentId lets the caller skip the
 *      appointment currently being edited.
 *
 * Note: we intentionally do NOT verify that the range falls within the
 * instructor's weekly/daily availability — by product decision the titolare
 * may assign a guida to an instructor even outside their declared schedule
 * (e.g. to cover an emergency on a day the instructor doesn't normally work).
 */
async function verifyInstructorAvailability({
  companyId,
  instructorId,
  startsAt,
  endsAt,
  excludeAppointmentId,
}: {
  companyId: string;
  instructorId: string;
  startsAt: Date;
  endsAt: Date;
  excludeAppointmentId?: string;
}): Promise<InstructorAvailabilityResult> {
  if (endsAt <= startsAt) {
    return { available: false, reason: "OVERLAP", detail: "Intervallo non valido." };
  }

  // 1. Instructor exists + active
  const instructor = await prisma.autoscuolaInstructor.findFirst({
    where: { id: instructorId, companyId },
    select: { id: true, name: true, status: true },
  });
  if (!instructor) {
    return {
      available: false,
      reason: "INSTRUCTOR_INACTIVE",
      detail: "Istruttore non trovato in questa autoscuola.",
    };
  }
  if (instructor.status === "inactive") {
    return {
      available: false,
      reason: "INSTRUCTOR_INACTIVE",
      detail: `${instructor.name} non è attivo in questa autoscuola.`,
    };
  }

  // 2. Company holiday on that day (date is stored as @db.Date in Europe/Rome)
  // We approximate by checking the day of startsAt; appointments don't span days.
  const dayStart = new Date(
    Date.UTC(startsAt.getUTCFullYear(), startsAt.getUTCMonth(), startsAt.getUTCDate()),
  );
  const holiday = await prisma.autoscuolaHoliday.findFirst({
    where: { companyId, date: dayStart },
    select: { label: true, date: true },
  });
  if (holiday) {
    const dayStr = startsAt.toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "long",
      timeZone: "Europe/Rome",
    });
    return {
      available: false,
      reason: "HOLIDAY",
      detail: holiday.label
        ? `${dayStr} è dichiarato festivo (${holiday.label}).`
        : `${dayStr} è dichiarato festivo.`,
    };
  }

  // 3. Block-slot overlap
  const overlappingBlock = await prisma.autoscuolaInstructorBlock.findFirst({
    where: {
      companyId,
      instructorId,
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
    },
    select: { startsAt: true, endsAt: true, reason: true },
  });
  if (overlappingBlock) {
    const from = overlappingBlock.startsAt.toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Rome",
    });
    const to = overlappingBlock.endsAt.toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Rome",
    });
    const rawBlockReason = overlappingBlock.reason?.trim();
    const blockReasonLabel =
      rawBlockReason === "theory_lesson" ? "Lezione teorica"
      : rawBlockReason === "sick_leave" ? "Malattia"
      : rawBlockReason === "ferie" ? "Ferie"
      : rawBlockReason;
    const reasonSuffix = blockReasonLabel ? ` (${blockReasonLabel})` : "";
    return {
      available: false,
      reason: "BLOCK",
      detail: `${instructor.name} ha un blocco manuale dalle ${from} alle ${to}${reasonSuffix}.`,
    };
  }

  // 4. Overlapping active appointment
  const overlappingAppointment = await prisma.autoscuolaAppointment.findFirst({
    where: {
      companyId,
      instructorId,
      status: { notIn: ["cancelled"] },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
    },
    select: { startsAt: true, endsAt: true },
  });
  if (overlappingAppointment) {
    const overlapEnd = computeAppointmentEnd({
      startsAt: overlappingAppointment.startsAt,
      endsAt: overlappingAppointment.endsAt,
    });
    const from = overlappingAppointment.startsAt.toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Rome",
    });
    const to = overlapEnd.toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Rome",
    });
    return {
      available: false,
      reason: "OVERLAP",
      detail: `${instructor.name} ha già una guida dalle ${from} alle ${to}.`,
    };
  }

  return { available: true };
}

/**
 * Public action: check if an instructor is available for a given time range.
 * Mirrors the validation done inside updateAutoscuolaAppointmentDetails so the
 * UI can preview the verdict before the user commits.
 *
 * Authorization: owner, admin, or any instructor in the company.
 */
export async function checkInstructorAvailability(
  input: z.infer<typeof checkInstructorAvailabilitySchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = checkInstructorAvailabilitySchema.parse(input);

    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false, message: "Operazione non consentita." };
    }

    const startsAt = new Date(payload.startsAt);
    const endsAt = new Date(payload.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      return { success: false, message: "Date non valide." };
    }

    const result = await verifyInstructorAvailability({
      companyId: membership.companyId,
      instructorId: payload.instructorId,
      startsAt,
      endsAt,
      excludeAppointmentId: payload.excludeAppointmentId,
    });

    return { success: true, data: result };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * Did THIS student cancel a guida that started at THIS instant?
 * Powers the orange "l'allievo aveva annullato una guida in questo orario"
 * banner inside the web booking popover — purely informative, never blocks
 * the booking. Source = AutoscuolaNotification rows (kind
 * "student_cancellation"), i.e. only cancellations the student made themself.
 * Duration is ignored on purpose: we match on the start instant only.
 */
export async function checkStudentSlotCancellation(
  input: z.infer<typeof checkStudentSlotCancellationSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = checkStudentSlotCancellationSchema.parse(input);

    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false, message: "Operazione non consentita." };
    }

    const startsAt = new Date(payload.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      return { success: false, message: "Data non valida." };
    }
    // Match the whole minute so any seconds/millis drift between the stored
    // cancellation and the freshly-picked slot doesn't hide a real hit.
    const minuteStart = new Date(startsAt);
    minuteStart.setSeconds(0, 0);
    const minuteEnd = new Date(minuteStart.getTime() + 60_000);

    const hit = await prisma.autoscuolaNotification.findFirst({
      where: {
        companyId: membership.companyId,
        kind: "student_cancellation",
        studentId: payload.studentId,
        startsAt: { gte: minuteStart, lt: minuteEnd },
      },
      select: { id: true },
    });

    return { success: true, data: { hadCancellation: hit != null } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaInstructors() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const instructors = await listAutoscuolaInstructorsReadOnly(membership.companyId, {
      withInviteCode: isAvailabilityManager(membership),
    });

    // REG-822: all'allievo serve l'elenco solo per scegliere l'istruttore in
    // prenotazione. Riceve nome e stato, non telefono, impostazioni e conteggi.
    if (!isStaffMember(membership)) {
      return {
        success: true,
        data: instructors.map((instructor) => ({
          ...instructor,
          phone: null,
          settings: null,
          _count: { assignedStudents: 0 },
        })),
      };
    }

    return { success: true, data: instructors };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaInstructorsDashboard() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(todayStart.getTime() + 86_400_000);

    const [instructors, todayAppointments, blocks] = await Promise.all([
      listAutoscuolaInstructorsReadOnly(companyId),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          startsAt: { gte: todayStart, lt: todayEnd },
          status: { notIn: ["cancelled"] },
        },
        select: {
          instructorId: true,
          startsAt: true,
          endsAt: true,
          status: true,
          student: { select: { name: true } },
        },
        orderBy: { startsAt: "asc" },
      }),
      prisma.autoscuolaInstructorBlock.findMany({
        where: {
          companyId,
          startsAt: { lte: now },
          endsAt: { gte: now },
        },
        select: { instructorId: true, reason: true },
      }),
    ]);

    const blockedSet = new Map(blocks.map((b) => [b.instructorId, b.reason]));

    const data = instructors.map((inst) => {
      const myAppointments = todayAppointments.filter((a) => a.instructorId === inst.id);
      const current = myAppointments.find(
        (a) => a.startsAt <= now && a.endsAt != null && a.endsAt > now,
      );
      const next = myAppointments.find((a) => a.startsAt > now);
      const blockReason = blockedSet.get(inst.id) ?? null;

      let liveStatus: "busy" | "blocked" | "free" | "inactive" = "free";
      if (inst.status === "inactive") liveStatus = "inactive";
      else if (current) liveStatus = "busy";
      else if (blockReason !== null) liveStatus = "blocked";

      return {
        id: inst.id,
        name: inst.name,
        status: inst.status,
        liveStatus,
        blockReason,
        currentLesson: current
          ? {
              studentName: current.student?.name ?? null,
              endsAt: current.endsAt?.toISOString() ?? "",
            }
          : null,
        nextLesson: next
          ? {
              studentName: next.student?.name ?? null,
              startsAt: next.startsAt.toISOString(),
            }
          : null,
        todayCount: myAppointments.length,
      };
    });

    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function createAutoscuolaInstructor(
  input: z.infer<typeof createInstructorSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const payload = createInstructorSchema.parse(input);

    const member = await prisma.companyMember.findFirst({
      where: {
        companyId,
        userId: payload.userId,
        autoscuolaRole: { in: ["INSTRUCTOR", "INSTRUCTOR_OWNER"] },
      },
      include: { user: true },
    });
    if (!member) {
      return {
        success: false,
        message: "Seleziona un utente con ruolo istruttore.",
      };
    }

    const name =
      payload.name?.trim() ||
      member.user?.name ||
      member.user?.email?.split("@")[0] ||
      "Istruttore";

    const instructor = await prisma.autoscuolaInstructor.upsert({
      where: {
        companyId_userId: {
          companyId,
          userId: payload.userId,
        },
      },
      update: {
        name,
        phone: payload.phone ?? null,
        status: "active",
      },
      create: {
        companyId,
        userId: payload.userId,
        name,
        phone: payload.phone ?? null,
      },
    });

    await invalidateAutoscuoleCache({
      companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    return { success: true, data: instructor };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAutoscuolaVehicles() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const vehicles = await listAutoscuolaVehiclesReadOnly(membership.companyId);

    // Flatten pool membership into a plain id list for the client contract.
    const data = vehicles.map(({ poolMembers, ...vehicle }) => ({
      ...vehicle,
      poolInstructorIds: poolMembers.map((member) => member.instructorId),
    }));

    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

const setPreferredVehicleSchema = z.object({
  instructorId: z.string().uuid(),
  licenseCategory: z.enum(LICENSE_CATEGORIES),
  // null clears the preference for this (instructor, category).
  vehicleId: z.string().uuid().nullable(),
});

/**
 * Set (or clear) the preferred vehicle an instructor uses for a license
 * category — the tie-break when several compatible vehicles are free. Owners set
 * it for anyone; a plain instructor only for themselves.
 */
export async function setInstructorPreferredVehicle(
  input: z.infer<typeof setPreferredVehicleSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    ensureAutoscuolaRole(membership, ["OWNER", "INSTRUCTOR"]);
    const payload = setPreferredVehicleSchema.parse(input);
    const companyId = membership.companyId;

    const isOwnerActor =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);
    if (!isOwnerActor) {
      const own = await getOwnInstructorProfile(companyId, membership.userId);
      if (!own || own.id !== payload.instructorId) {
        return { success: false, message: "Puoi impostare solo le tue preferenze." };
      }
    }

    const instructor = await prisma.autoscuolaInstructor.findFirst({
      where: { id: payload.instructorId, companyId },
      select: { id: true },
    });
    if (!instructor) {
      return { success: false, message: "Istruttore non valido." };
    }

    if (payload.vehicleId === null) {
      await prisma.autoscuolaInstructorPreferredVehicle.deleteMany({
        where: {
          instructorId: payload.instructorId,
          licenseCategory: payload.licenseCategory,
        },
      });
    } else {
      const vehicle = await prisma.autoscuolaVehicle.findFirst({
        where: { id: payload.vehicleId, companyId },
        select: { id: true },
      });
      if (!vehicle) {
        return { success: false, message: "Veicolo non valido." };
      }
      await prisma.autoscuolaInstructorPreferredVehicle.upsert({
        where: {
          instructorId_licenseCategory: {
            instructorId: payload.instructorId,
            licenseCategory: payload.licenseCategory,
          },
        },
        create: {
          instructorId: payload.instructorId,
          licenseCategory: payload.licenseCategory,
          vehicleId: payload.vehicleId,
        },
        update: { vehicleId: payload.vehicleId },
      });
    }

    await invalidateAutoscuoleCache({
      companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });
    return { success: true };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function createAutoscuolaVehicle(
  input: z.infer<typeof createVehicleSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const payload = createVehicleSchema.parse(input);

    const desiredPool = payload.poolInstructorIds
      ? Array.from(new Set(payload.poolInstructorIds))
      : null;
    if (desiredPool && desiredPool.length) {
      const validCount = await prisma.autoscuolaInstructor.count({
        where: { companyId, id: { in: desiredPool } },
      });
      if (validCount !== desiredPool.length) {
        return { success: false, message: "Pool istruttori non valido." };
      }
    }

    const vehicle = await prisma.autoscuolaVehicle.create({
      data: {
        companyId,
        name: payload.name,
        plate: payload.plate || null,
        ...(payload.licenseCategory ? { licenseCategory: payload.licenseCategory } : {}),
        ...(payload.transmission ? { transmission: payload.transmission } : {}),
        ...(payload.assignedInstructorId
          ? { assignedInstructorId: payload.assignedInstructorId }
          : {}),
        ...(payload.followsInstructorAvailability !== undefined
          ? { followsInstructorAvailability: payload.followsInstructorAvailability }
          : {}),
        ...(desiredPool && desiredPool.length
          ? {
              poolMembers: {
                create: desiredPool.map((instructorId) => ({ instructorId })),
              },
            }
          : {}),
      },
    });

    await invalidateAutoscuoleCache({
      companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    return { success: true, data: vehicle };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateAutoscuolaInstructor(
  input: z.infer<typeof updateInstructorSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = updateInstructorSchema.parse(input);

    const existing = await prisma.autoscuolaInstructor.findFirst({
      where: { id: payload.instructorId, companyId: membership.companyId },
    });
    if (!existing) {
      return { success: false, message: "Istruttore non trovato." };
    }

    // Authorization:
    // - OWNER can edit any instructor
    // - INSTRUCTOR can edit ONLY their own cluster (settings + assignStudentIds only — not name/status/userId)
    const isOwnerOrAdmin = membership.role === "admin" || isOwner(membership.autoscuolaRole);
    const isSelfInstructor =
      isInstructor(membership.autoscuolaRole) && existing.userId === membership.userId;
    if (!isOwnerOrAdmin && !isSelfInstructor) {
      return { success: false, message: "Non autorizzato." };
    }
    if (isSelfInstructor && !isOwnerOrAdmin) {
      // Strip fields that only OWNER can change — instructor can only edit settings + assignStudentIds
      payload.name = undefined;
      payload.phone = undefined;
      payload.status = undefined;
      payload.userId = undefined;
      payload.autonomousMode = undefined;
      payload.color = undefined;
      payload.firstName = undefined;
      payload.lastName = undefined;
    }

    if (payload.userId) {
      const member = await prisma.companyMember.findFirst({
        where: {
          companyId: membership.companyId,
          userId: payload.userId,
          autoscuolaRole: { in: ["INSTRUCTOR", "INSTRUCTOR_OWNER"] },
        },
      });
      if (!member) {
        return {
          success: false,
          message: "Utente non valido per ruolo istruttore.",
        };
      }
    }

    const updated = await prisma.autoscuolaInstructor.update({
      where: { id: existing.id },
      data: {
        name: payload.name,
        phone: payload.phone ?? undefined,
        status: payload.status,
        userId: payload.userId ?? undefined,
        ...(payload.autonomousMode !== undefined ? { autonomousMode: payload.autonomousMode } : {}),
        ...(payload.color !== undefined ? { color: payload.color } : {}),
        ...(payload.firstName !== undefined ? { firstName: payload.firstName || null } : {}),
        ...(payload.lastName !== undefined ? { lastName: payload.lastName || null } : {}),
        ...(payload.settings !== undefined ? { settings: payload.settings ?? null } : {}),
      },
    });

    const shouldCancelImpacted =
      (existing.status !== "inactive" && updated.status === "inactive") ||
      (payload.userId !== undefined && payload.userId !== existing.userId);

    if (shouldCancelImpacted) {
      const impactedAppointments = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: membership.companyId,
          instructorId: existing.id,
          startsAt: { gt: new Date() },
          status: { in: [...OPERATIONAL_CANCELLABLE_STATUSES] },
        },
        select: { id: true },
      });

      await operationallyCancelAppointmentsByResource({
        companyId: membership.companyId,
        appointmentIds: impactedAppointments.map((item) => item.id),
        reason: updated.status === "inactive" ? "instructor_inactive" : "directory_instructor_removed",
        actorUserId: membership.userId,
      });
    }

    // If instructor became inactive, unassign all students
    if (existing.status !== "inactive" && updated.status === "inactive") {
      await prisma.companyMember.updateMany({
        where: {
          companyId: membership.companyId,
          assignedInstructorId: existing.id,
        },
        data: { assignedInstructorId: null },
      });
      // Release the fixed vehicle bound to this instructor (if any) so new
      // bookings fall back to the best-fit pool.
      await prisma.autoscuolaVehicle.updateMany({
        where: {
          companyId: membership.companyId,
          assignedInstructorId: existing.id,
        },
        data: { assignedInstructorId: null },
      });
    }

    // Handle student assignment changes
    if (payload.assignStudentIds !== undefined) {
      // Remove current assignments for this instructor
      await prisma.companyMember.updateMany({
        where: {
          companyId: membership.companyId,
          assignedInstructorId: existing.id,
        },
        data: { assignedInstructorId: null },
      });

      // Assign new students
      if (payload.assignStudentIds.length > 0) {
        await prisma.companyMember.updateMany({
          where: {
            companyId: membership.companyId,
            userId: { in: payload.assignStudentIds },
            autoscuolaRole: "STUDENT",
          },
          data: { assignedInstructorId: existing.id },
        });
      }
    }

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    return { success: true, data: updated };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateAutoscuolaVehicle(
  input: z.infer<typeof updateVehicleSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    ensureAutoscuolaRole(membership, ["OWNER", "INSTRUCTOR"]);
    const payload = updateVehicleSchema.parse(input);

    const existing = await prisma.autoscuolaVehicle.findFirst({
      where: { id: payload.vehicleId, companyId: membership.companyId },
    });
    if (!existing) {
      return { success: false, message: "Veicolo non trovato." };
    }

    const touchesAssignment =
      payload.assignedInstructorId !== undefined ||
      payload.followsInstructorAvailability !== undefined;
    const isOwnerActor =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);

    // Pool management is owner-only: a plain instructor manages only their own
    // exclusive assignment, not who else may draw from a shared vehicle.
    if (payload.poolInstructorIds !== undefined && !isOwnerActor) {
      return {
        success: false,
        message: "Solo il titolare può gestire il pool del veicolo.",
      };
    }

    // Self-service guard: a plain instructor can only set the EXCLUSIVE owner to
    // their own profile, and only touch a vehicle that is (or becomes) theirs.
    if (touchesAssignment && !isOwnerActor) {
      const ownInstructor = await getOwnInstructorProfile(
        membership.companyId,
        membership.userId,
      );
      if (!ownInstructor) {
        return { success: false, message: "Profilo istruttore non trovato." };
      }
      if (
        payload.assignedInstructorId !== undefined &&
        payload.assignedInstructorId !== null &&
        payload.assignedInstructorId !== ownInstructor.id
      ) {
        return {
          success: false,
          message: "Puoi assegnare il veicolo solo a te stesso.",
        };
      }
      const targetsOwn =
        existing.assignedInstructorId === ownInstructor.id ||
        payload.assignedInstructorId === ownInstructor.id;
      if (!targetsOwn) {
        return {
          success: false,
          message: "Puoi modificare solo il tuo veicolo esclusivo.",
        };
      }
    }

    // Validate the exclusive-owner instructor when binding the vehicle to one.
    if (payload.assignedInstructorId) {
      const targetInstructor = await prisma.autoscuolaInstructor.findFirst({
        where: {
          id: payload.assignedInstructorId,
          companyId: membership.companyId,
          status: { not: "inactive" },
        },
        select: { id: true },
      });
      if (!targetInstructor) {
        return { success: false, message: "Istruttore non valido." };
      }
    }

    // Validate the shared-pool instructors all belong to this company.
    const desiredPool = payload.poolInstructorIds
      ? Array.from(new Set(payload.poolInstructorIds))
      : null;
    if (desiredPool && desiredPool.length) {
      const validCount = await prisma.autoscuolaInstructor.count({
        where: { companyId: membership.companyId, id: { in: desiredPool } },
      });
      if (validCount !== desiredPool.length) {
        return { success: false, message: "Pool istruttori non valido." };
      }
    }

    // Deactivating ("inactive") releases the exclusive owner. "maintenance" is a
    // temporary stop: it is excluded from matching but KEEPS its assignment/pool
    // and does NOT cancel existing appointments.
    const nextStatus = payload.status ?? existing.status;
    // Rule #4 (maintenance vs inactive): inactive releases the exclusive owner;
    // maintenance keeps it. `undefined` = leave the column untouched.
    const nextOwner = resolveVehicleOwnerOnUpdate({
      nextStatus,
      payloadAssignedInstructorId: payload.assignedInstructorId,
    });

    const updateData = {
      name: payload.name,
      plate: payload.plate ?? undefined,
      status: payload.status,
      ...(nextOwner !== undefined ? { assignedInstructorId: nextOwner } : {}),
      ...(payload.followsInstructorAvailability !== undefined
        ? { followsInstructorAvailability: payload.followsInstructorAvailability }
        : {}),
      ...(payload.licenseCategory !== undefined
        ? { licenseCategory: payload.licenseCategory }
        : {}),
      ...(payload.transmission !== undefined
        ? { transmission: payload.transmission }
        : {}),
      ...(payload.color !== undefined ? { color: payload.color } : {}),
      ...(payload.insuranceExpiresAt !== undefined
        ? { insuranceExpiresAt: payload.insuranceExpiresAt ? new Date(`${payload.insuranceExpiresAt}T00:00:00.000Z`) : null }
        : {}),
      ...(payload.revisionExpiresAt !== undefined
        ? { revisionExpiresAt: payload.revisionExpiresAt ? new Date(`${payload.revisionExpiresAt}T00:00:00.000Z`) : null }
        : {}),
    };

    // No more 1:1 reassign: an instructor may own several exclusive vehicles.
    // When a pool list is provided, replace the vehicle's pool membership in the
    // same transaction.
    const updated = await prisma.$transaction(async (tx) => {
      const vehicle = await tx.autoscuolaVehicle.update({
        where: { id: existing.id },
        data: updateData,
      });
      if (desiredPool !== null) {
        await tx.autoscuolaVehiclePoolMember.deleteMany({
          where: { vehicleId: existing.id },
        });
        if (desiredPool.length) {
          await tx.autoscuolaVehiclePoolMember.createMany({
            data: desiredPool.map((instructorId) => ({
              vehicleId: existing.id,
              instructorId,
            })),
            skipDuplicates: true,
          });
        }
      }
      return vehicle;
    });

    const shouldCancelImpacted =
      existing.status !== "inactive" && updated.status === "inactive";

    if (shouldCancelImpacted) {
      const impactedAppointments = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: membership.companyId,
          vehicleId: existing.id,
          startsAt: { gt: new Date() },
          status: { in: [...OPERATIONAL_CANCELLABLE_STATUSES] },
        },
        select: { id: true },
      });

      await operationallyCancelAppointmentsByResource({
        companyId: membership.companyId,
        appointmentIds: impactedAppointments.map((item) => item.id),
        reason: "vehicle_inactive",
        actorUserId: membership.userId,
      });
    }

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    return { success: true, data: updated };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function deactivateAutoscuolaVehicle(vehicleId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    ensureAutoscuolaRole(membership, ["OWNER", "INSTRUCTOR"]);

    const existing = await prisma.autoscuolaVehicle.findFirst({
      where: { id: vehicleId, companyId: membership.companyId },
    });
    if (!existing) {
      return { success: false, message: "Veicolo non trovato." };
    }

    const updated = await prisma.autoscuolaVehicle.update({
      where: { id: existing.id },
      // Deactivating also clears any fixed-vehicle assignment.
      data: { status: "inactive", assignedInstructorId: null },
    });

    const impactedAppointments = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId: membership.companyId,
        vehicleId: existing.id,
        startsAt: { gt: new Date() },
        status: { in: [...OPERATIONAL_CANCELLABLE_STATUSES] },
      },
      select: { id: true },
    });

    await operationallyCancelAppointmentsByResource({
      companyId: membership.companyId,
      appointmentIds: impactedAppointments.map((item) => item.id),
      reason: "vehicle_inactive",
      actorUserId: membership.userId,
    });

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    return { success: true, data: updated };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

function slotKey(date: Date) {
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export async function updateAutoscuolaCaseStatus(
  input: z.infer<typeof updateCaseStatusSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const payload = updateCaseStatusSchema.parse(input);
    if (
      !isCaseStatus(payload.status) &&
      (await isGestionaleEnabled(membership.companyId))
    ) {
      return { success: false, message: "Stato pratica non valido." };
    }

    const updated = await prisma.autoscuolaCase.update({
      where: { id: payload.caseId, companyId: membership.companyId },
      data: { status: payload.status },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
      },
    });
    const studentProfile = mapCaseStudent(updated.student);

    await notifyAutoscuolaCaseStatusChange({
      companyId: membership.companyId,
      caseId: updated.id,
      status: updated.status,
      student: {
        id: studentProfile.id,
        firstName: studentProfile.firstName,
        lastName: studentProfile.lastName,
        email: studentProfile.email,
        phone: studentProfile.phone,
      },
    });

    return {
      success: true,
      data: {
        ...updated,
        student: studentProfile,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getVoiceCallbackTasks(status?: "pending" | "done" | "all") {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const statusFilter =
      !status || status === "all"
        ? undefined
        : status === "done"
          ? { in: ["done", "cancelled"] }
          : { notIn: ["done", "cancelled"] };

    const tasks = await prisma.autoscuolaVoiceCallbackTask.findMany({
      where: {
        companyId,
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      include: {
        student: { select: { id: true, name: true, email: true, phone: true } },
        call: {
          select: {
            id: true,
            startedAt: true,
            durationSec: true,
            recordingUrl: true,
            transcriptText: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return {
      success: true,
      data: tasks.map((t) => ({
        id: t.id,
        phoneNumber: t.phoneNumber,
        reason: t.reason,
        status: t.status,
        attemptCount: t.attemptCount,
        nextAttemptAt: t.nextAttemptAt?.toISOString() ?? null,
        createdAt: t.createdAt.toISOString(),
        student: t.student
          ? { id: t.student.id, name: t.student.name, email: t.student.email, phone: t.student.phone }
          : null,
        call: t.call
          ? {
              id: t.call.id,
              startedAt: t.call.startedAt.toISOString(),
              durationSec: t.call.durationSec,
              recordingUrl: t.call.recordingUrl,
              transcriptText: t.call.transcriptText,
            }
          : null,
      })),
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function markVoiceCallbackTaskDone(taskId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    await prisma.autoscuolaVoiceCallbackTask.updateMany({
      where: { id: taskId, companyId: membership.companyId },
      data: { status: "done" },
    });
    return { success: true };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ─── Instructor weekly availability helpers ───────────────────────────────────

export async function getAutoscuolaInstructorWeeklyAvailabilities() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const availabilities = await prisma.autoscuolaWeeklyAvailability.findMany({
      where: {
        companyId: membership.companyId,
        ownerType: "instructor",
      },
    });
    const map: Record<string, { daysOfWeek: number[]; startMinutes: number; endMinutes: number; ranges?: Array<{ startMinutes: number; endMinutes: number }>; rangesByDay?: Record<string, Array<{ startMinutes: number; endMinutes: number }>> }> =
      {};
    for (const availability of availabilities) {
      const ranges = Array.isArray(availability.ranges)
        ? (availability.ranges as Array<{ startMinutes: number; endMinutes: number }>)
        : undefined;
      // Per-weekday map (authoritative when present) — the publication editor
      // needs it to project the base schedule onto un-edited weeks.
      const rangesByDay =
        availability.rangesByDay && typeof availability.rangesByDay === "object" && !Array.isArray(availability.rangesByDay)
          ? (availability.rangesByDay as Record<string, Array<{ startMinutes: number; endMinutes: number }>>)
          : undefined;
      map[availability.ownerId] = {
        daysOfWeek: availability.daysOfWeek,
        startMinutes: availability.startMinutes,
        endMinutes: availability.endMinutes,
        ...(ranges?.length ? { ranges } : {}),
        ...(rangesByDay ? { rangesByDay } : {}),
      };
    }
    return { success: true as const, data: map };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// REG-705c: con il luogo opzionale della fascia (sanificato in scrittura; i
// veicoli non ne hanno mai).
const timeRangeSchema = locatedRangeSchema;

const setInstructorWeeklyAvailabilitySchema = z.object({
  instructorId: z.string().uuid(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)),
  startMinutes: z.number().int().min(0).max(1410),
  endMinutes: z.number().int().min(30).max(1440),
  ranges: z.array(timeRangeSchema).optional(),
  // Orari indipendenti per giorno ({ "1": [...], ... }, 0=Dom..6=Sab) — stessa
  // forma che scrive il mobile via `createAvailabilitySlots`. Quando presente è
  // AUTORITATIVO e finisce in `rangesByDay`; i campi piatti restano popolati col
  // giorno rappresentativo per i lettori legacy. Quando assente `rangesByDay`
  // viene AZZERATO (= salvataggio a orari condivisi), altrimenti un vecchio
  // per-giorno scritto dall'app continuerebbe a vincere sul salvataggio web.
  scheduleByDay: z
    .record(z.string().regex(/^[0-6]$/), z.array(timeRangeSchema))
    .optional(),
});

export async function setAutoscuolaInstructorWeeklyAvailability(
  input: z.infer<typeof setInstructorWeeklyAvailabilitySchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = setInstructorWeeklyAvailabilitySchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, "instructor", payload.instructorId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    const instructor = await prisma.autoscuolaInstructor.findFirst({
      where: { id: payload.instructorId, companyId },
    });
    if (!instructor) {
      return { success: false as const, message: "Istruttore non trovato." };
    }

    type Range = { startMinutes: number; endMinutes: number; locationId?: string | null };

    let daysOfWeek = Array.from(new Set(payload.daysOfWeek)).sort((a, b) => a - b);
    let rangesJson: Range[] = payload.ranges?.length
      ? payload.ranges
      : [{ startMinutes: payload.startMinutes, endMinutes: payload.endMinutes }];
    let startMinutes = payload.startMinutes;
    let endMinutes = payload.endMinutes;
    let rangesByDayJson: Record<string, Range[]> | null = null;

    if (payload.scheduleByDay) {
      const map: Record<string, Range[]> = {};
      const activeDays: number[] = [];
      for (const [day, dayRanges] of Object.entries(payload.scheduleByDay)) {
        const valid = ((dayRanges ?? []) as Range[]).filter((r) => r.endMinutes > r.startMinutes);
        if (valid.length) {
          map[day] = valid;
          activeDays.push(Number(day));
        }
      }
      if (!activeDays.length) {
        return { success: false as const, message: "Seleziona almeno un giorno." };
      }
      activeDays.sort((a, b) => a - b);
      const representative = map[String(activeDays[0])];
      rangesByDayJson = map;
      daysOfWeek = activeDays;
      rangesJson = representative;
      startMinutes = representative[0].startMinutes;
      endMinutes = representative[0].endMinutes;
    } else {
      if (!daysOfWeek.length) {
        return { success: false as const, message: "Seleziona almeno un giorno." };
      }
      if (payload.endMinutes <= payload.startMinutes) {
        return { success: false as const, message: "Intervallo orario non valido." };
      }
    }

    // REG-705c: tiene il luogo delle fasce solo se è un luogo attivo.
    {
      const clean = await sanitizeScheduleByDayLocations(
        companyId,
        "instructor",
        rangesByDayJson ?? {},
        rangesJson,
      );
      if (rangesByDayJson) rangesByDayJson = clean.scheduleByDay;
      rangesJson = clean.extra;
    }

    const availability = await prisma.autoscuolaWeeklyAvailability.upsert({
      where: {
        companyId_ownerType_ownerId: {
          companyId,
          ownerType: "instructor",
          ownerId: payload.instructorId,
        },
      },
      update: {
        daysOfWeek,
        startMinutes,
        endMinutes,
        ranges: rangesJson,
        rangesByDay: rangesByDayJson ?? Prisma.DbNull,
      },
      create: {
        companyId,
        ownerType: "instructor",
        ownerId: payload.instructorId,
        daysOfWeek,
        startMinutes,
        endMinutes,
        ranges: rangesJson,
        rangesByDay: rangesByDayJson ?? Prisma.DbNull,
      },
    });

    // Reset override-approved flag so out-of-availability appointments are re-detected
    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        instructorId: payload.instructorId,
        startsAt: { gt: new Date() },
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        availabilityOverrideApproved: true,
      },
      data: { availabilityOverrideApproved: false },
    });

    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

    // Return `ranges` too: the page stores this payload in its local map, and a
    // rangeless response made the dialog reopen with ONE flat band — re-saving
    // from there silently wiped the other bands (Reglo srl, 2026-07-07).
    return {
      success: true as const,
      data: {
        daysOfWeek: availability.daysOfWeek,
        startMinutes: availability.startMinutes,
        endMinutes: availability.endMinutes,
        ranges: rangesJson,
        // Stesso motivo dei `ranges`: la pagina rimette questo payload nella sua
        // mappa locale, quindi deve ricevere anche il per-giorno (o l'assenza).
        ...(rangesByDayJson ? { rangesByDay: rangesByDayJson } : {}),
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function deleteAutoscuolaInstructorWeeklyAvailability(instructorId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, "instructor", instructorId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    const instructor = await prisma.autoscuolaInstructor.findFirst({
      where: { id: instructorId, companyId },
    });
    if (!instructor) {
      return { success: false as const, message: "Istruttore non trovato." };
    }

    await prisma.autoscuolaWeeklyAvailability.deleteMany({
      where: { companyId, ownerType: "instructor", ownerId: instructorId },
    });

    // Reset override-approved flag so out-of-availability appointments are re-detected
    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        instructorId,
        startsAt: { gt: new Date() },
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        availabilityOverrideApproved: true,
      },
      data: { availabilityOverrideApproved: false },
    });

    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ─── Vehicle weekly availability helpers ──────────────────────────────────────

export async function getAutoscuolaVehicleWeeklyAvailabilities() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const availabilities = await prisma.autoscuolaWeeklyAvailability.findMany({
      where: {
        companyId: membership.companyId,
        ownerType: "vehicle",
      },
    });
    const map: Record<string, { daysOfWeek: number[]; startMinutes: number; endMinutes: number; ranges?: Array<{ startMinutes: number; endMinutes: number }>; rangesByDay?: Record<string, Array<{ startMinutes: number; endMinutes: number }>> }> =
      {};
    for (const availability of availabilities) {
      const ranges = Array.isArray(availability.ranges)
        ? (availability.ranges as Array<{ startMinutes: number; endMinutes: number }>)
        : undefined;
      // Per-weekday map (authoritative when present) — the publication editor
      // needs it to project the base schedule onto un-edited weeks.
      const rangesByDay =
        availability.rangesByDay && typeof availability.rangesByDay === "object" && !Array.isArray(availability.rangesByDay)
          ? (availability.rangesByDay as Record<string, Array<{ startMinutes: number; endMinutes: number }>>)
          : undefined;
      map[availability.ownerId] = {
        daysOfWeek: availability.daysOfWeek,
        startMinutes: availability.startMinutes,
        endMinutes: availability.endMinutes,
        ...(ranges?.length ? { ranges } : {}),
        ...(rangesByDay ? { rangesByDay } : {}),
      };
    }
    return { success: true as const, data: map };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const setVehicleWeeklyAvailabilitySchema = z.object({
  vehicleId: z.string().uuid(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)),
  startMinutes: z.number().int().min(0).max(1410),
  endMinutes: z.number().int().min(30).max(1440),
  ranges: z.array(timeRangeSchema).optional(),
  // Impostazioni v2 (piano 004, fase 7): orari per giorno anche per il veicolo,
  // stessa forma e stesse regole dell'istruttore. Presente = autoritativo
  // (`rangesByDay`); assente = orari condivisi e `rangesByDay` azzerato.
  scheduleByDay: z
    .record(z.string().regex(/^[0-6]$/), z.array(timeRangeSchema))
    .optional(),
});

export async function setAutoscuolaVehicleWeeklyAvailability(
  input: z.infer<typeof setVehicleWeeklyAvailabilitySchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = setVehicleWeeklyAvailabilitySchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, "vehicle", payload.vehicleId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    const vehicle = await prisma.autoscuolaVehicle.findFirst({
      where: { id: payload.vehicleId, companyId },
    });
    if (!vehicle) {
      return { success: false as const, message: "Veicolo non trovato." };
    }

    type Range = { startMinutes: number; endMinutes: number };
    let daysOfWeek = Array.from(new Set(payload.daysOfWeek)).sort((a, b) => a - b);
    let flat: Range[] = payload.ranges?.length
      ? payload.ranges
      : [{ startMinutes: payload.startMinutes, endMinutes: payload.endMinutes }];
    let startMinutes = payload.startMinutes;
    let endMinutes = payload.endMinutes;
    let rangesByDayJson: Record<string, Range[]> | null = null;

    if (payload.scheduleByDay) {
      const map: Record<string, Range[]> = {};
      const activeDays: number[] = [];
      for (const [day, dayRanges] of Object.entries(payload.scheduleByDay)) {
        // I veicoli non hanno luoghi (REG-705c): le fasce si salvano senza.
        const valid = applyRangeLocations(
          ((dayRanges ?? []) as Range[]).filter((r) => r.endMinutes > r.startMinutes),
          null,
        ) as Range[];
        if (valid.length) {
          map[day] = valid;
          activeDays.push(Number(day));
        }
      }
      if (!activeDays.length) {
        return { success: false as const, message: "Seleziona almeno un giorno." };
      }
      activeDays.sort((a, b) => a - b);
      const representative = map[String(activeDays[0])];
      rangesByDayJson = map;
      daysOfWeek = activeDays;
      flat = representative;
      startMinutes = representative[0].startMinutes;
      endMinutes = representative[0].endMinutes;
    } else {
      if (!daysOfWeek.length) {
        return { success: false as const, message: "Seleziona almeno un giorno." };
      }
      if (payload.endMinutes <= payload.startMinutes) {
        return { success: false as const, message: "Intervallo orario non valido." };
      }
    }

    // I veicoli non hanno luoghi (REG-705c): le fasce si salvano senza.
    const rangesJson = applyRangeLocations(flat, null);

    const availability = await prisma.autoscuolaWeeklyAvailability.upsert({
      where: {
        companyId_ownerType_ownerId: {
          companyId,
          ownerType: "vehicle",
          ownerId: payload.vehicleId,
        },
      },
      update: {
        daysOfWeek,
        startMinutes,
        endMinutes,
        ranges: rangesJson,
        rangesByDay: rangesByDayJson ?? Prisma.DbNull,
      },
      create: {
        companyId,
        ownerType: "vehicle",
        ownerId: payload.vehicleId,
        daysOfWeek,
        startMinutes,
        endMinutes,
        ranges: rangesJson,
        rangesByDay: rangesByDayJson ?? Prisma.DbNull,
      },
    });

    // Reset override-approved flag so out-of-availability appointments are re-detected
    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        vehicleId: payload.vehicleId,
        startsAt: { gt: new Date() },
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        availabilityOverrideApproved: true,
      },
      data: { availabilityOverrideApproved: false },
    });

    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

    // Same as the instructor variant: include `ranges` so the page's local map
    // doesn't lose the extra bands after a save (destructive on re-save).
    return {
      success: true as const,
      data: {
        daysOfWeek: availability.daysOfWeek,
        startMinutes: availability.startMinutes,
        endMinutes: availability.endMinutes,
        ranges: rangesJson,
        ...(rangesByDayJson ? { rangesByDay: rangesByDayJson } : {}),
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function deleteAutoscuolaVehicleWeeklyAvailability(vehicleId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, "vehicle", vehicleId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    const vehicle = await prisma.autoscuolaVehicle.findFirst({
      where: { id: vehicleId, companyId },
    });
    if (!vehicle) {
      return { success: false as const, message: "Veicolo non trovato." };
    }

    await prisma.autoscuolaWeeklyAvailability.deleteMany({
      where: { companyId, ownerType: "vehicle", ownerId: vehicleId },
    });

    // Reset override-approved flag so out-of-availability appointments are re-detected
    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        vehicleId,
        startsAt: { gt: new Date() },
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        availabilityOverrideApproved: true,
      },
      data: { availabilityOverrideApproved: false },
    });

    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ─── Test receipt helpers ─────────────────────────────────────────────────────

export async function getAutoscuolaStudentsList() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const members = await prisma.companyMember.findMany({
      where: { companyId: membership.companyId, role: { not: "admin" } },
      select: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    return {
      success: true as const,
      data: members
        .filter((m) => m.user != null)
        .map((m) => ({
          id: m.user!.id,
          name: m.user!.name ?? m.user!.email ?? "Senza nome",
          email: m.user!.email ?? "",
        })),
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const generateTestPaymentReceiptSchema = z.object({
  studentId: z.string().uuid(),
  amount: z.number().positive().max(9999),
  lessonType: z.string().min(1).max(50).default("urbano"),
});

export async function generateTestPaymentReceipt(
  input: z.infer<typeof generateTestPaymentReceiptSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const payload = generateTestPaymentReceiptSchema.parse(input);
    const companyId = membership.companyId;

    const [student, company] = await Promise.all([
      prisma.user.findFirst({
        where: { id: payload.studentId },
        select: { name: true, email: true },
      }),
      prisma.company.findFirst({
        where: { id: companyId },
        select: { name: true },
      }),
    ]);

    if (!student) throw new Error("Allievo non trovato.");
    if (!company) throw new Error("Autoscuola non trovata.");

    const startsAt = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago
    const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);
    const appointmentId = randomUUID();

    // Create a test appointment so the student sees it in the mobile app
    await prisma.$transaction(async (tx) => {
      await tx.autoscuolaAppointment.create({
        data: {
          id: appointmentId,
          companyId,
          studentId: payload.studentId,
          type: payload.lessonType,
          startsAt,
          endsAt,
          status: "completed",
          paymentRequired: true,
          paymentStatus: "paid",
          priceAmount: payload.amount,
          penaltyAmount: 0,
          paidAmount: payload.amount,
          invoiceStatus: "issued_stripe",
          notes: "[TEST] Ricevuta di prova generata dall'admin",
        },
      });
      await tx.autoscuolaAppointmentPayment.create({
        data: {
          companyId,
          studentId: payload.studentId,
          appointmentId,
          phase: "settlement",       // mapped to "Saldo" in the mobile app
          status: "succeeded",
          amount: payload.amount,    // Decimal in EUR, not cents
          paidAt: new Date(),
        },
      });
    });

    const receiptUrl = await generateAndUploadReceipt({
      appointmentId,
      companyName: company.name,
      studentName: student.name ?? student.email ?? "Studente",
      studentEmail: student.email ?? "",
      lessonType: payload.lessonType,
      startsAt,
      paidAmount: payload.amount,
      paidAt: new Date(),
    });

    return { success: true as const, data: { receiptUrl, appointmentId } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function getCompanyInviteCode() {
  try {
    const { activeCompanyId, membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const company = await prisma.company.findUnique({
      where: { id: activeCompanyId },
      select: { inviteCode: true },
    });
    if (company?.inviteCode) {
      return { success: true as const, data: company.inviteCode };
    }

    // Lazy backfill: some legacy companies were created before invite codes
    // existed. Generate one now, persist it, and return it. The collision
    // window on a 6-hex code is small but non-zero — retry on unique
    // violations with a fresh code (Prisma error P2002).
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateInviteCode();
      // Signup codes share one input field with instructor and location
      // (REG-706) invite codes: never mint a company code that would shadow
      // an existing one.
      if (await isSignupCodeTaken(candidate)) continue;
      try {
        // `updateMany` with `inviteCode: null` lets us write only if the row
        // is still without a code. If a concurrent request won the race the
        // count will be 0 and we re-read the winner below.
        const result = await prisma.company.updateMany({
          where: { id: activeCompanyId, inviteCode: null },
          data: { inviteCode: candidate },
        });
        if (result.count > 0) {
          return { success: true as const, data: candidate };
        }
        const fresh = await prisma.company.findUnique({
          where: { id: activeCompanyId },
          select: { inviteCode: true },
        });
        return { success: true as const, data: fresh?.inviteCode ?? null };
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === "P2002") {
          // Code collision with another company. Try again with a new code.
          continue;
        }
        throw err;
      }
    }
    return {
      success: false as const,
      message: "Impossibile generare un codice univoco. Riprova.",
      data: null,
    };
  } catch (error) {
    return { success: false as const, message: formatError(error), data: null };
  }
}

// ─── Instructor Blocks ──────────────────────────────────────────────────────

const createInstructorBlockSchema = z.object({
  instructorId: z.string().uuid().optional(),
  startsAt: z.string(),
  endsAt: z.string(),
  reason: z.string().optional(),
  description: z.string().max(500).optional(),
  recurring: z.boolean().optional(),
  recurringWeeks: z.number().int().min(2).max(52).optional(),
  /** REG-1004: presenti della lezione teorica (solo sulla prima occorrenza). */
  studentIds: z.array(z.string().uuid()).max(500).optional(),
  /** REG-1006: argomento = capitolo ministeriale (solo lezioni teoriche), facoltativo. */
  chapterId: z.string().uuid().nullable().optional(),
});

/** REG-1006: l'argomento (capitolo) esiste? */
async function theoryChapterExists(chapterId: string) {
  const c = await prisma.quizChapter.findUnique({ where: { id: chapterId }, select: { id: true } });
  return Boolean(c);
}

export async function createInstructorBlock(
  input: z.infer<typeof createInstructorBlockSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = createInstructorBlockSchema.parse(input);
    const isOwnerOrAdmin = membership.role === "admin" || isOwner(membership.autoscuolaRole);
    if (payload.chapterId && payload.reason !== THEORY_LESSON_REASON) {
      return { success: false as const, message: "L'argomento si sceglie solo per una lezione teorica." };
    }
    if (payload.chapterId && !(await theoryChapterExists(payload.chapterId))) {
      return { success: false as const, message: "Argomento non trovato." };
    }

    let resolvedInstructorId = payload.instructorId;

    if (!resolvedInstructorId) {
      // Instructor creating block for themselves
      const instructor = await prisma.autoscuolaInstructor.findFirst({
        where: {
          companyId: membership.companyId,
          userId: membership.userId,
          status: { not: "inactive" },
        },
        select: { id: true },
      });
      if (!instructor) {
        return { success: false as const, message: "Profilo istruttore non trovato." };
      }
      resolvedInstructorId = instructor.id;
    } else if (!isOwnerOrAdmin) {
      return { success: false as const, message: "Solo il titolare può creare blocchi per altri istruttori." };
    }

    // Verify the instructor exists in this company
    const targetInstructor = await prisma.autoscuolaInstructor.findFirst({
      where: { id: resolvedInstructorId, companyId: membership.companyId, status: { not: "inactive" } },
      select: { id: true },
    });
    if (!targetInstructor) {
      return { success: false as const, message: "Istruttore non trovato." };
    }

    const startsAt = new Date(payload.startsAt);
    const endsAt = new Date(payload.endsAt);
    const weeks = payload.recurring ? Math.min(52, payload.recurringWeeks ?? 12) : 1;
    const recurrenceGroupId = payload.recurring ? randomUUID() : null;
    const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

    // Format helpers always in Europe/Rome — otherwise the server (UTC) would
    // surface UTC hours to Italian users and produce a wildly confusing message
    // (e.g. "blocco delle 19:00" when the user just requested 21:00 CEST).
    const formatDayItaly = (d: Date) =>
      d.toLocaleDateString("it-IT", {
        day: "2-digit",
        month: "2-digit",
        timeZone: "Europe/Rome",
      });
    const formatTimeItaly = (d: Date) =>
      d.toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Rome",
      });

    // Check overlap for each week occurrence
    for (let i = 0; i < weeks; i++) {
      const blockStart = new Date(startsAt.getTime() + i * WEEK_MS);
      const blockEnd = new Date(endsAt.getTime() + i * WEEK_MS);

      const conflict = await findInstructorConflict(prisma, {
        companyId: membership.companyId,
        instructorId: targetInstructor.id,
        start: blockStart,
        end: blockEnd,
      });
      if (conflict) {
        const dayStr = formatDayItaly(blockStart);
        const requested = `${formatTimeItaly(blockStart)}–${formatTimeItaly(blockEnd)}`;
        const conflictTime = `${formatTimeItaly(conflict.startsAt)}–${formatTimeItaly(conflict.endsAt)}`;
        if (conflict.kind === "guida") {
          return {
            success: false as const,
            message: `Impossibile bloccare ${dayStr} ${requested}: c'è una guida programmata alle ${conflictTime}.`,
          };
        }
        // Traduci i sentinel-tipo in etichette leggibili (il resto è titolo libero).
        const reasonLabel =
          conflict.kind === "lezione" ? "Lezione teorica"
          : conflict.kind === "malattia" ? "Malattia"
          : conflict.kind === "ferie" ? "Ferie"
          : conflict.reason?.trim();
        const conflictLabel = reasonLabel ? `«${reasonLabel}» ${conflictTime}` : conflictTime;
        return {
          success: false as const,
          message: `Impossibile bloccare ${dayStr} ${requested}: si sovrappone al blocco ${conflictLabel}.`,
        };
      }
    }

    const blocks = await prisma.$transaction(
      Array.from({ length: weeks }, (_, i) =>
        prisma.autoscuolaInstructorBlock.create({
          data: {
            companyId: membership.companyId,
            instructorId: targetInstructor.id,
            startsAt: new Date(startsAt.getTime() + i * WEEK_MS),
            endsAt: new Date(endsAt.getTime() + i * WEEK_MS),
            reason: payload.reason ?? null,
            description: payload.description?.trim() || null,
            chapterId: payload.reason === THEORY_LESSON_REASON ? payload.chapterId ?? null : null,
            recurrenceGroupId,
          },
        }),
      ),
    );

    // REG-1004: i presenti scelti in creazione vanno solo sulla prima occorrenza.
    // Lezioni v2 (D3): solo se la lezione è già nella finestra delle presenze (da 30' prima).
    if (
      payload.reason === THEORY_LESSON_REASON &&
      payload.studentIds?.length &&
      blocks[0] &&
      attendanceWindowOpen(blocks[0].startsAt, new Date())
    ) {
      await replaceTheoryAttendance({
        companyId: membership.companyId,
        blockId: blocks[0].id,
        studentIds: payload.studentIds,
        markedByUserId: membership.userId,
      });
    }

    await invalidateAgendaAndPaymentsCache(membership.companyId);

    return { success: true as const, data: blocks[0], count: blocks.length };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const updateInstructorBlockSchema = z.object({
  blockId: z.string().uuid(),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  reason: z.string().optional(),
  description: z.string().max(500).nullable().optional(),
  /** REG-1004: presenti della lezione teorica (sostituzione completa). */
  studentIds: z.array(z.string().uuid()).max(500).optional(),
  /** REG-1006: argomento (capitolo) della lezione teorica; null lo toglie. */
  chapterId: z.string().uuid().nullable().optional(),
  /** REG-1006: istruttore della lezione teorica (solo titolare/admin). */
  instructorId: z.string().uuid().optional(),
});

/**
 * Modifica un SINGOLO blocco istruttore (orario e/o descrizione). Non tocca la
 * ricorrenza: se il blocco fa parte di un gruppo, cambia solo quell'occorrenza.
 * Usato dalla modifica delle lezioni teoriche (web + mobile via PATCH).
 */
export async function updateInstructorBlock(
  input: z.infer<typeof updateInstructorBlockSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = updateInstructorBlockSchema.parse(input);
    const isOwnerOrAdmin = membership.role === "admin" || isOwner(membership.autoscuolaRole);

    const block = await prisma.autoscuolaInstructorBlock.findFirst({
      where: { id: payload.blockId, companyId: membership.companyId },
    });
    if (!block) {
      return { success: false as const, message: "Blocco non trovato." };
    }

    // REG-1006: la lezione teorica è un tipo a sé. Il motivo non si cambia:
    // una lezione resta lezione e un blocco non diventa lezione.
    const isTheory = block.reason === THEORY_LESSON_REASON;
    const reasonError = theoryReasonChangeError(block.reason, payload.reason);
    if (reasonError) return { success: false as const, message: reasonError };
    if (payload.chapterId !== undefined && payload.chapterId !== null) {
      if (!isTheory) {
        return { success: false as const, message: "L'argomento si sceglie solo per una lezione teorica." };
      }
      if (!(await theoryChapterExists(payload.chapterId))) {
        return { success: false as const, message: "Argomento non trovato." };
      }
    }

    // Gli istruttori possono modificare solo i propri blocchi.
    if (!isOwnerOrAdmin) {
      const instructor = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId: membership.companyId, userId: membership.userId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!instructor || block.instructorId !== instructor.id) {
        return { success: false as const, message: "Non puoi modificare blocchi di altri istruttori." };
      }
    }

    // REG-1006: la lezione teorica può passare a un altro istruttore (solo titolare/admin).
    const nextInstructorId = payload.instructorId ?? block.instructorId;
    const instructorChanged = nextInstructorId !== block.instructorId;
    if (instructorChanged) {
      if (!isTheory || !isOwnerOrAdmin) {
        return { success: false as const, message: "L'istruttore si cambia solo sulle lezioni teoriche, dal titolare." };
      }
      const target = await prisma.autoscuolaInstructor.findFirst({
        where: { id: nextInstructorId, companyId: membership.companyId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!target) return { success: false as const, message: "Istruttore non trovato." };
    }

    const nextStart = payload.startsAt ? new Date(payload.startsAt) : block.startsAt;
    const nextEnd = payload.endsAt ? new Date(payload.endsAt) : block.endsAt;
    if (nextEnd <= nextStart) {
      return { success: false as const, message: "L'orario di fine deve essere successivo all'inizio." };
    }

    const timeChanged = payload.startsAt !== undefined || payload.endsAt !== undefined;
    if (timeChanged || instructorChanged) {
      const formatDayItaly = (d: Date) =>
        d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", timeZone: "Europe/Rome" });
      const formatTimeItaly = (d: Date) =>
        d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });

      // Stessi controlli di conflitto della creazione, escludendo il blocco stesso.
      const conflict = await findInstructorConflict(prisma, {
        companyId: membership.companyId,
        instructorId: nextInstructorId,
        start: nextStart,
        end: nextEnd,
        excludeBlockId: block.id,
      });
      if (conflict) {
        const dayStr = formatDayItaly(nextStart);
        const requested = `${formatTimeItaly(nextStart)}–${formatTimeItaly(nextEnd)}`;
        const conflictTime = `${formatTimeItaly(conflict.startsAt)}–${formatTimeItaly(conflict.endsAt)}`;
        if (conflict.kind === "guida") {
          return {
            success: false as const,
            message: `Impossibile spostare a ${dayStr} ${requested}: c'è una guida programmata alle ${conflictTime}.`,
          };
        }
        const reasonLabel =
          conflict.kind === "lezione" ? "Lezione teorica"
          : conflict.kind === "malattia" ? "Malattia"
          : conflict.kind === "ferie" ? "Ferie"
          : conflict.reason?.trim();
        const conflictLabel = reasonLabel ? `«${reasonLabel}» ${conflictTime}` : conflictTime;
        return {
          success: false as const,
          message: `Impossibile spostare a ${dayStr} ${requested}: si sovrappone al blocco ${conflictLabel}.`,
        };
      }
    }

    // Lezioni v2 (D3): niente presenze prima di 30' dall'inizio della lezione.
    if (payload.studentIds?.length && isTheory && !attendanceWindowOpen(nextStart, new Date())) {
      return {
        success: false as const,
        code: "TOO_EARLY" as const,
        message: `Le presenze si segnano dalle ${formatRomeTime(attendanceOpensAt(nextStart))}.`,
      };
    }

    const updated = await prisma.autoscuolaInstructorBlock.update({
      where: { id: block.id },
      data: {
        startsAt: nextStart,
        endsAt: nextEnd,
        ...(instructorChanged ? { instructorId: nextInstructorId } : {}),
        ...(payload.reason !== undefined ? { reason: payload.reason.trim() || null } : {}),
        ...(payload.description !== undefined
          ? { description: (payload.description ?? "").trim() || null }
          : {}),
        ...(payload.chapterId !== undefined && isTheory ? { chapterId: payload.chapterId } : {}),
        // Lezioni v2: un argomento scelto in agenda è `chosen` e da lì Aula non lo cambia più (§5.19).
        ...(payload.chapterId !== undefined && isTheory
          ? { topicSource: payload.chapterId ? "chosen" : null }
          : {}),
      },
    });

    // Lezioni v2: a lezione aperta in Aula vince la scelta della segreteria (argomento e fine).
    if (isTheory) {
      await syncLessonFromAgenda(block.id, {
        ...(payload.chapterId !== undefined ? { chapterId: payload.chapterId } : {}),
        ...(payload.endsAt !== undefined ? { endsAt: nextEnd } : {}),
      });
    }

    // Lezioni v2: lezione spostata → push a chi ha detto «ci sarò» (l'adesione resta, i promemoria si ricalcolano).
    if (isTheory && payload.startsAt !== undefined && nextStart.getTime() !== block.startsAt.getTime()) {
      const previous = block.startsAt;
      sendAfterResponse("theory-lesson-moved", () => notifyTheoryLessonMoved(block.id, previous));
    }

    if (payload.studentIds !== undefined && updated.reason === THEORY_LESSON_REASON) {
      await replaceTheoryAttendance({
        companyId: membership.companyId,
        blockId: block.id,
        studentIds: payload.studentIds,
        markedByUserId: membership.userId,
      });
    }

    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return { success: true as const, data: updated };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function deleteInstructorBlock(blockId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const isOwnerOrAdmin = membership.role === "admin" || isOwner(membership.autoscuolaRole);

    const block = await prisma.autoscuolaInstructorBlock.findFirst({
      where: {
        id: blockId,
        companyId: membership.companyId,
      },
    });

    if (!block) {
      return { success: false as const, message: "Blocco non trovato." };
    }

    // Instructors can only delete their own blocks
    if (!isOwnerOrAdmin) {
      const instructor = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId: membership.companyId, userId: membership.userId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!instructor || block.instructorId !== instructor.id) {
        return { success: false as const, message: "Non puoi eliminare blocchi di altri istruttori." };
      }
    }

    // Lezioni v2 (D12): gli iscritti si leggono prima, la cascade li cancella col blocco.
    const cancelled = block.reason === THEORY_LESSON_REASON ? await prepareTheoryLessonsCancelled([blockId]) : null;
    await prisma.autoscuolaInstructorBlock.delete({
      where: { id: blockId },
    });
    if (cancelled) sendAfterResponse("theory-lesson-cancelled", cancelled);
    // Lezioni v2 (§5.5): se la lezione era aperta in Aula, la sessione si chiude e scollega tutti.
    if (block.reason === THEORY_LESSON_REASON) await endLessonForDeletedBlock(blockId);

    await invalidateAgendaAndPaymentsCache(membership.companyId);

    return { success: true as const, data: { deleted: true } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Lista i blocchi malattia (reason "sick_leave") di un istruttore, dagli
 * ultimi 14 giorni in avanti — la vista dettaglio istruttore li raggruppa in
 * periodi contigui ("Assenze registrate"). */
export async function listInstructorSickLeaves(instructorId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const twoWeeksAgo = new Date();
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
    const blocks = await prisma.autoscuolaInstructorBlock.findMany({
      where: {
        companyId: membership.companyId,
        instructorId,
        reason: "sick_leave",
        endsAt: { gte: twoWeeksAgo },
      },
      select: { id: true, startsAt: true, endsAt: true },
      orderBy: { startsAt: "asc" },
    });
    return { success: true as const, data: blocks };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Rimuove un periodo di malattia (i blocchi giornalieri che lo compongono).
 * Non ripristina le guide già cancellate dal sick-leave. */
export async function deleteInstructorSickLeave(blockIds: string[]) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && !isOwner(membership.autoscuolaRole)) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    if (!blockIds.length) return { success: true as const, data: { deleted: 0 } };
    const result = await prisma.autoscuolaInstructorBlock.deleteMany({
      where: {
        companyId: membership.companyId,
        id: { in: blockIds },
        reason: "sick_leave",
      },
    });
    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return { success: true as const, data: { deleted: result.count } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function listInstructorFerie(instructorId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const twoWeeksAgo = new Date();
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
    const blocks = await prisma.autoscuolaInstructorBlock.findMany({
      where: {
        companyId: membership.companyId,
        instructorId,
        reason: "ferie",
        endsAt: { gte: twoWeeksAgo },
      },
      select: { id: true, startsAt: true, endsAt: true },
      orderBy: { startsAt: "asc" },
    });
    return { success: true as const, data: blocks };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Rimuove un periodo di ferie (i blocchi giornalieri che lo compongono).
 * Non ripristina le guide già cancellate. */
export async function deleteInstructorFerie(blockIds: string[]) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && !isOwner(membership.autoscuolaRole)) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    if (!blockIds.length) return { success: true as const, data: { deleted: 0 } };
    const result = await prisma.autoscuolaInstructorBlock.deleteMany({
      where: {
        companyId: membership.companyId,
        id: { in: blockIds },
        reason: "ferie",
      },
    });
    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return { success: true as const, data: { deleted: result.count } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function deleteInstructorBlockRecurrence(recurrenceGroupId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && membership.autoscuolaRole !== "OWNER") {
      return { success: false as const, message: "Operazione non consentita." };
    }

    // Lezioni v2 (D12): tutta la serie → una push sola per allievo («N lezioni annullate»).
    const series = await prisma.autoscuolaInstructorBlock.findMany({
      where: { companyId: membership.companyId, recurrenceGroupId, startsAt: { gte: new Date() }, reason: THEORY_LESSON_REASON },
      select: { id: true },
    });
    const cancelled = series.length ? await prepareTheoryLessonsCancelled(series.map((b) => b.id)) : null;
    const result = await prisma.autoscuolaInstructorBlock.deleteMany({
      where: {
        companyId: membership.companyId,
        recurrenceGroupId,
        startsAt: { gte: new Date() },
      },
    });
    if (cancelled) sendAfterResponse("theory-lesson-cancelled", cancelled);

    await invalidateAgendaAndPaymentsCache(membership.companyId);

    return { success: true as const, data: { deleted: result.count } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Booking block management
// ---------------------------------------------------------------------------

const toggleStudentBookingBlockSchema = z.object({
  studentId: z.string().uuid(),
  blocked: z.boolean(),
  /**
   * Ultimo giorno di blocco incluso (YYYY-MM-DD, REG-442). Null/omesso =
   * blocco indefinito, il comportamento storico. Ignorato su `blocked:false`.
   */
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data non valida.")
    .nullable()
    .optional(),
});

const setStudentsBookingBlockSchema = z.object({
  studentIds: z.array(z.string().uuid()).min(1).max(500),
  blocked: z.boolean(),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data non valida.")
    .nullable()
    .optional(),
});

const updateStudentPhaseSchema = z.object({
  studentId: z.string().uuid(),
  phase: z.enum(["AWAITING", "TEORIA", "PRATICA", "PATENTATO"]),
  theoryExamDate: z.string().optional().nullable(),
  grantSeat: z.boolean().optional(),
});

// The pursued license path is a separate attribute from the phase: it is known
// from the theory stage onward, so it is edited via its own dialog/action,
// independent of phase transitions.
const updateStudentLicensePathSchema = z.object({
  studentId: z.string().uuid(),
  licenseCategory: z.enum(LICENSE_CATEGORIES),
  transmission: z.enum(TRANSMISSIONS),
});

// Il titolare può aggiungere/modificare/cancellare il numero dell'allievo
// (utile quando l'account è stato creato da lui e non ha ancora l'app → così
// può avvisarlo su WhatsApp). Stringa vuota = cancella (→ null).
const updateStudentPhoneSchema = z.object({
  studentId: z.string().uuid(),
  phone: z.string().max(30),
});

/**
 * Cuore del blocco/sblocco manuale delle prenotazioni, per uno o N allievi.
 *
 * Il blocco/sblocco manuale del titolare convive con l'automatismo per debito
 * (stesso campo `bookingBlocked`). Marca l'origine per non entrare in conflitto:
 *  - BLOCCA a mano → reason="manual": l'automatismo non toccherà mai il record.
 *  - SBLOCCA a mano → reason=null + watermark = guide non pagate correnti, così
 *    l'automatismo non riblocca per lo stesso debito residuo (ribloccherà solo
 *    su un nuovo superamento della soglia).
 *
 * REG-442: il blocco può avere una scadenza (`until`, ultimo giorno incluso).
 * Null = indefinito. Lo sblocco azzera sempre la scadenza.
 */
async function applyStudentsBookingBlock(params: {
  companyId: string;
  studentIds: string[];
  blocked: boolean;
  until?: string | null;
}): Promise<
  | { ok: true; affected: number; blockUntil: Date | null }
  | { ok: false; message: string }
> {
  const { companyId, blocked } = params;

  // Solo allievi davvero di questa company: mai fidarsi degli id in input.
  const members = await prisma.companyMember.findMany({
    where: {
      companyId,
      userId: { in: params.studentIds },
      autoscuolaRole: "STUDENT",
    },
    select: { userId: true },
  });
  const studentIds = members.map((m) => m.userId);
  if (!studentIds.length) {
    return { ok: false, message: "Nessun allievo valido per questa autoscuola." };
  }

  if (blocked) {
    let blockUntil: Date | null = null;
    if (params.until) {
      blockUntil = blockUntilDateToInstant(params.until);
      if (!blockUntil) return { ok: false, message: "Data di fine blocco non valida." };
      if (blockUntil.getTime() <= Date.now()) {
        return { ok: false, message: "La data di fine blocco è già passata." };
      }
    }
    await prisma.companyMember.updateMany({
      where: { companyId, userId: { in: studentIds }, autoscuolaRole: "STUDENT" },
      data: {
        bookingBlocked: true,
        bookingBlockReason: "manual",
        bookingBlockUntil: blockUntil,
        unpaidBlockClearedAtCount: null,
        unpaidBlockClearedAtMinutes: null,
      },
    });
    return { ok: true, affected: studentIds.length, blockUntil };
  }

  // Sblocco: il watermark è per-allievo → conteggio batch (una sola lettura) e
  // una updateMany per ogni coppia distinta (guide, minuti), invece di N update
  // separate. REG-840: si salvano sempre tutte e due le unità, così cambiare
  // «Le guide si contano» non riblocca chi è stato sbloccato a mano.
  const totals = await getStudentsUnpaidTotals(companyId, studentIds);
  const byTotals = new Map<string, { count: number; minutes: number; ids: string[] }>();
  for (const id of studentIds) {
    const { count, minutes } = totals.get(id) ?? { count: 0, minutes: 0 };
    const key = `${count}:${minutes}`;
    const bucket = byTotals.get(key) ?? { count, minutes, ids: [] };
    bucket.ids.push(id);
    byTotals.set(key, bucket);
  }
  await prisma.$transaction(
    [...byTotals.values()].map(({ count, minutes, ids }) =>
      prisma.companyMember.updateMany({
        where: { companyId, userId: { in: ids }, autoscuolaRole: "STUDENT" },
        data: {
          bookingBlocked: false,
          bookingBlockReason: null,
          bookingBlockUntil: null,
          unpaidBlockClearedAtCount: count,
          unpaidBlockClearedAtMinutes: minutes,
        },
      }),
    ),
  );
  return { ok: true, affected: studentIds.length, blockUntil: null };
}

export async function toggleStudentBookingBlock(
  input: z.infer<typeof toggleStudentBookingBlockSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageStudentCredits(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = toggleStudentBookingBlockSchema.parse(input);

    const result = await applyStudentsBookingBlock({
      companyId: membership.companyId,
      studentIds: [payload.studentId],
      blocked: payload.blocked,
      until: payload.until ?? null,
    });
    if (!result.ok) return { success: false, message: result.message };

    return {
      success: true,
      data: {
        bookingBlocked: payload.blocked,
        bookingBlockUntil: result.blockUntil ? result.blockUntil.toISOString() : null,
      },
      message: payload.blocked
        ? "Prenotazioni bloccate per l'allievo."
        : "Prenotazioni riattivate per l'allievo.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * Blocco/sblocco prenotazioni in BULK dalla sezione Allievi (REG-442): stessa
 * semantica dell'azione singola, applicata a tutti gli allievi selezionati.
 */
export async function setStudentsBookingBlock(
  input: z.infer<typeof setStudentsBookingBlockSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageStudentCredits(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = setStudentsBookingBlockSchema.parse(input);

    const result = await applyStudentsBookingBlock({
      companyId: membership.companyId,
      studentIds: payload.studentIds,
      blocked: payload.blocked,
      until: payload.until ?? null,
    });
    if (!result.ok) return { success: false, message: result.message };

    const noun = result.affected === 1 ? "allievo" : "allievi";
    return {
      success: true,
      data: {
        updated: result.affected,
        bookingBlocked: payload.blocked,
        bookingBlockUntil: result.blockUntil ? result.blockUntil.toISOString() : null,
      },
      message: payload.blocked
        ? `Prenotazioni bloccate per ${result.affected} ${noun}.`
        : `Prenotazioni riattivate per ${result.affected} ${noun}.`,
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateStudentPhase(
  input: z.infer<typeof updateStudentPhaseSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageStudentCredits(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = updateStudentPhaseSchema.parse(input);

    const studentMember = await prisma.companyMember.findFirst({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      select: { studentPhase: true, quizSeatGrantedAt: true, dossierGate: true, dossierRevokedAt: true, dossierActivatedAt: true, createdAt: true },
    });
    if (!studentMember) {
      return { success: false, message: "Allievo non valido per questa company." };
    }
    syncTodoAfterChange(membership.companyId);
    // REG-872: il cancello da leggere (per i già iscritti all'accensione del
    // modulo conta la scelta dell'autoscuola). A modulo spento è quello scritto.
    const effectiveGate = await loadEffectiveDossierGate(membership.companyId, studentMember);

    // REG-981: il cambio fase dà il via anche a fascicolo incompleto (prima,
    // REG-965, solo a fascicolo completo). L'app dice all'allievo cosa manca.

    // Validate the target phase against the autoscuola's active phases.
    // PATENTATO is always allowed (terminal state). AWAITING is allowed only
    // when TEORIA is part of the offered journey.
    const autoscuolaService = await prisma.companyService.findFirst({
      where: {
        companyId: membership.companyId,
        serviceKey: "AUTOSCUOLE",
      },
      select: { limits: true },
    });
    const phasesEnabled: ("TEORIA" | "PRATICA")[] = (() => {
      const raw = (autoscuolaService?.limits as Record<string, unknown> | null)
        ?.phasesEnabled;
      if (!Array.isArray(raw)) return ["PRATICA"];
      return raw.filter(
        (p): p is "TEORIA" | "PRATICA" => p === "TEORIA" || p === "PRATICA",
      );
    })();

    if (payload.phase === "TEORIA" && !phasesEnabled.includes("TEORIA")) {
      return {
        success: false,
        message:
          "Impossibile passare in TEORIA: questa autoscuola non ha la fase teoria attiva.",
      };
    }
    if (payload.phase === "AWAITING" && !phasesEnabled.includes("TEORIA")) {
      return {
        success: false,
        message:
          "Lo stato 'In attesa' è disponibile solo per autoscuole con la fase teoria attiva.",
      };
    }
    if (payload.phase === "PRATICA" && !phasesEnabled.includes("PRATICA")) {
      return {
        success: false,
        message:
          "Impossibile passare in PRATICA: questa autoscuola non ha la fase pratica attiva.",
      };
    }

    // Guard: moving to TEORIA requires a quiz seat
    if (payload.phase === "TEORIA" && !studentMember.quizSeatGrantedAt) {
      if (!payload.grantSeat) {
        const limits = autoscuolaService?.limits as Record<string, unknown> | null;
        const quizSeats =
          typeof limits?.quizSeats === "number" && Number.isFinite(limits.quizSeats)
            ? Math.max(0, Math.floor(limits.quizSeats as number))
            : 0;
        const used = await prisma.companyMember.count({
          where: { companyId: membership.companyId, role: "member", quizSeatGrantedAt: { not: null } },
        });
        return {
          success: false,
          code: "SEAT_REQUIRED" as const,
          available: quizSeats - used,
          message: "L'allievo non ha una licenza quiz. Conferma l'assegnazione per procedere.",
        };
      }
      // grantSeat === true: verify availability and assign
      const limits = autoscuolaService?.limits as Record<string, unknown> | null;
      const quizSeats =
        typeof limits?.quizSeats === "number" && Number.isFinite(limits.quizSeats)
          ? Math.max(0, Math.floor(limits.quizSeats as number))
          : 0;
      const used = await prisma.companyMember.count({
        where: { companyId: membership.companyId, role: "member", quizSeatGrantedAt: { not: null } },
      });
      if (quizSeats - used <= 0) {
        return {
          success: false,
          message: "Nessuna licenza quiz disponibile. Acquista altre licenze per procedere.",
        };
      }
    }

    if (
      (payload.phase === "TEORIA" || payload.phase === "AWAITING") &&
      studentMember.studentPhase !== "TEORIA" &&
      studentMember.studentPhase !== "AWAITING"
    ) {
      const futureAppointments = await prisma.autoscuolaAppointment.count({
        where: {
          companyId: membership.companyId,
          studentId: payload.studentId,
          startsAt: { gte: new Date() },
          cancelledAt: null,
        },
      });
      if (futureAppointments > 0) {
        return {
          success: false,
          message: `Impossibile cambiare fase: ci sono ${futureAppointments} lezione/i futura/e prenotata/e. Cancellale prima di cambiare fase.`,
        };
      }
    }

    // La data dell'esame di teoria si scrive prima della fase: se non si può
    // salvare la richiesta fallisce intera, mai «Fase aggiornata» con la data persa.
    let savedTheoryExamAt: string | null | undefined;
    if (payload.theoryExamDate !== undefined) {
      const theoryExamAt = payload.theoryExamDate ? new Date(payload.theoryExamDate) : null;
      if (theoryExamAt && Number.isNaN(theoryExamAt.getTime())) {
        return { success: false, message: "La data dell'esame di teoria non è valida." };
      }
      // REG-847: la pratica del percorso aperto (senza pratiche collegate: la
      // creata per ultima, come prima).
      const scope = { companyId: membership.companyId, studentId: payload.studentId };
      let currentCase = await findCurrentCase(prisma, scope, { id: true });
      if (!currentCase && theoryExamAt) {
        if (payload.phase === "PATENTATO") {
          return {
            success: false,
            message: "L'allievo ha finito il percorso: la data dell'esame di teoria non si può salvare.",
          };
        }
        // Nessuna pratica (allievo creato dalla segreteria): nasce col percorso
        // aperto, anche a modulo «Gestionale» spento. Collegata al percorso, non
        // entra nel filtro delle guide di `getStudentLessonPolicyCoverage`.
        currentCase = await prisma.$transaction(async (tx) => {
          const path = await ensureActivePath(tx, scope);
          return ensureCaseForPath(tx, { ...scope, id: path.id, licenseCategory: path.licenseCategory, status: "active" });
        });
      }
      if (currentCase) {
        await prisma.autoscuolaCase.update({ where: { id: currentCase.id }, data: { theoryExamAt } });
      }
      savedTheoryExamAt = theoryExamAt?.toISOString() ?? null;
    }

    const now = new Date();
    await prisma.companyMember.updateMany({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      data: {
        studentPhase: payload.phase,
        // Mark this as an explicit titolare classification (clears the yellow
        // "Conferma fase" badge in the drawer).
        phaseClassifiedAt: now,
        // Grant quiz seat atomically when moving to TEORIA
        ...(payload.phase === "TEORIA" &&
          payload.grantSeat &&
          !studentMember.quizSeatGrantedAt && { quizSeatGrantedAt: now }),
        // "Pronto per l'esame" ha senso solo in PRATICA: uscendo dalla fase
        // (tipicamente → PATENTATO quando passa l'esame) lo azzeriamo.
        ...(payload.phase !== "PRATICA" && {
          examReady: false,
          examReadyAt: null,
          examReadyBy: null,
        }),
      },
    });

    // REG-866 — approvare il fascicolo e dare il via sono un gesto solo:
    // portare fuori da «In attesa» un allievo (o cambiare fase a chi ha il
    // cancello chiuso) lo approva e scrive la data di iscrizione sulla pratica.
    // Solo a modulo «Gestionale» acceso: a modulo spento resta tutto com'era.
    if (
      payload.phase !== "AWAITING" &&
      (studentMember.studentPhase === "AWAITING" || effectiveGate === DOSSIER_GATE_PENDING) &&
      (await isGestionaleEnabled(membership.companyId))
    ) {
      await approveDossier(prisma, {
        companyId: membership.companyId,
        studentId: payload.studentId,
        actorUserId: membership.userId,
        now,
      });
    }

    // Celebratory push to the student when the owner moves them forward
    // along the journey. The helper itself filters out non-celebratory
    // transitions (e.g. regressions to AWAITING) — fire-and-forget.
    void notifyStudentPhaseChange({
      companyId: membership.companyId,
      studentUserId: payload.studentId,
      fromPhase: studentMember.studentPhase as
        | "AWAITING"
        | "TEORIA"
        | "PRATICA"
        | "PATENTATO",
      toPhase: payload.phase,
    });

    return {
      success: true,
      // `undefined` = la data non era nella richiesta
      data: { phase: payload.phase, theoryExamAt: savedTheoryExamAt },
      message: "Fase aggiornata correttamente.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

const setExamOutcomeSchema = z.object({
  appointmentId: z.string().uuid(),
  /// null = cancella l'esito registrato per errore e riporta l'esame a "non
  /// ancora registrato". La fase dell'allievo NON viene riportata indietro: è
  /// una decisione che spetta al titolare, non un effetto collaterale.
  outcome: z.enum(EXAM_OUTCOMES).nullable(),
  /// `undefined` = non toccare il numero già registrato (è il caso di chi
  /// sceglie "Idoneo" senza digitare niente: il numero arriva spesso giorni
  /// dopo). `null` o stringa vuota = cancellalo davvero. Una stringa = scrivila.
  licenseNumber: z.string().max(40).nullable().optional(),
});

/**
 * Registra (o cancella) l'esito di un esame.
 *
 * **Punto unico.** La chiamano tutti e tre gli ingressi previsti — pannello
 * esame dell'agenda, tab Guide del dettaglio allievo (autoscuole e consorzio),
 * app istruttore. Se la logica si sdoppiasse, i tre posti divergerebbero al
 * primo ritocco: è esattamente com'è nato il crash di REG-511.
 *
 * Accessibile anche agli ISTRUTTORI, non solo al titolare: è l'istruttore che
 * accompagna l'esame e ne conosce l'esito per primo, e deve poterlo segnare
 * dall'app.
 */
export async function setExamOutcome(input: z.infer<typeof setExamOutcomeSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    ensureAutoscuolaRole(membership, ["OWNER", "INSTRUCTOR"]);
    const payload = setExamOutcomeSchema.parse(input);

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: payload.appointmentId, companyId: membership.companyId },
      select: {
        id: true,
        type: true,
        status: true,
        studentId: true,
        startsAt: true,
        examOutcome: true,
      },
    });
    if (!appointment) {
      return { success: false as const, message: "Esame non trovato." };
    }
    if (!canRecordExamOutcome(appointment)) {
      return {
        success: false as const,
        message: !isAnyExam(appointment.type)
          ? "Questo appuntamento non è un esame."
          : appointment.status === "cancelled"
            ? "L'esame è annullato: non si può registrarne l'esito."
            : !appointment.studentId
              ? "Questo esame non ha ancora iscritti."
              : "L'esame non è ancora iniziato.",
      };
    }
    const studentId = appointment.studentId as string;
    const companyId = membership.companyId;
    // REG-1005: gli effetti dipendono dall'esame. Guida: idoneo → PATENTATO,
    // chiude il percorso, numero patente. Teoria: idoneo → PRATICA e foglio
    // rosa; niente percorso chiuso, niente numero.
    const isTheory = isTheoryExam(appointment.type);
    const previousOutcome = asExamOutcome(appointment.examOutcome);

    const now = new Date();
    // Distinguere "non toccare" da "cancella" è ciò che permette di correggere
    // un numero digitato male: senza, si poteva solo sovrascriverlo.
    const touchesNumber = !isTheory && payload.licenseNumber !== undefined;
    const licenseNumber = payload.outcome
      ? normalizeLicenseNumber(payload.outcome, payload.licenseNumber, appointment.type)
      : null;

    await prisma.autoscuolaAppointment.update({
      where: { id: appointment.id },
      data: {
        examOutcome: payload.outcome,
        examOutcomeAt: payload.outcome ? now : null,
        examOutcomeByUserId: payload.outcome ? membership.userId : null,
      },
    });

    // Un idoneo fa avanzare la fase senza chiedere conferma (decisioni di
    // Tiziano: guida → PATENTATO il 23/09, teoria → PRATICA il 26/12). Mai
    // indietro: un idoneo di teoria segnato tardi su chi è già in PRATICA non
    // tocca niente.
    const nextPhase = payload.outcome
      ? phaseAfterExamOutcome(payload.outcome, appointment.type)
      : null;
    let promoted = false;
    let pinkSheetExpiresAt: Date | null = null;
    const student =
      nextPhase || touchesNumber || isTheory
        ? await prisma.companyMember.findFirst({
            where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
            select: { studentPhase: true },
          })
        : null;
    if (student && (nextPhase || touchesNumber)) {
      promoted =
        Boolean(nextPhase) && isForwardPhase(student.studentPhase, nextPhase as string);
      await prisma.$transaction(async (tx) => {
        if (nextPhase && promoted) {
          await tx.companyMember.updateMany({
            where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
            data: {
              studentPhase: nextPhase,
              phaseClassifiedAt: now,
              // "Pronto per l'esame" (di guida) non ha più senso: l'esame è
              // stato dato. Sulla teoria resta com'è.
              ...(isTheory ? {} : { examReady: false, examReadyAt: null, examReadyBy: null }),
            },
          });
        }

        // REG-458: un idoneo di GUIDA chiude il PERCORSO, non solo la fase.
        // Numero e data di conseguimento vanno sulla riga del percorso — e' li'
        // che restano quando l'allievo ne aprira' un secondo — e da li'
        // `closeActivePath` riallinea lo specchio su `CompanyMember`.
        //
        // `licenseNumber` assente (`touchesNumber` falso) = non toccare quello
        // gia' registrato: un idoneo scelto senza digitare niente non cancella
        // il numero inserito prima, svuotare il campo si'.
        if (payload.outcome === "idoneo" && !isTheory) {
          await ensureActivePath(tx, { companyId, studentId });
          await closeActivePath(tx, {
            companyId,
            studentId,
            outcome: "obtained",
            licenseNumber: touchesNumber ? licenseNumber : undefined,
            at: now,
          });
        } else if (touchesNumber) {
          // Respinto o esito rimosso: il percorso resta aperto, ma il numero
          // digitato per errore va comunque ripulito dove vive davvero.
          const open = await ensureActivePath(tx, { companyId, studentId });
          await tx.autoscuolaLicensePath.update({
            where: { id: open.id },
            data: { licenseNumber, obtainedAt: licenseNumber ? now : null },
          });
          await syncMemberMirror(tx, { companyId, studentId });
        }
      });
      if (promoted && nextPhase) {
        // TEORIA → PRATICA manda «🚗 Hai il foglio rosa!», guida → PATENTATO
        // «Sei patentato!»: nessun doppione con la notifica d'esito.
        void notifyStudentPhaseChange({
          companyId,
          studentUserId: studentId,
          fromPhase: student.studentPhase as "AWAITING" | "TEORIA" | "PRATICA" | "PATENTATO",
          toPhase: nextPhase,
        });
      }
    }

    // REG-1005: foglio rosa all'idoneo di teoria, sulla pratica del percorso
    // aperto (se c'è). Rilascio = giorno dell'esame, scadenza = +12 mesi
    // (`PINK_SHEET_VALIDITY_MONTHS`, da verificare per legge, D4). Togliendo
    // l'esito si toglie solo il foglio rosa nato da QUESTO esame.
    if (isTheory) {
      pinkSheetExpiresAt = await writePinkSheetFromTheoryExam({
        companyId,
        studentId,
        examStartsAt: appointment.startsAt,
        outcome: payload.outcome,
        previousOutcome,
      });
    }

    await syncCaseExamDatesFor(companyId, [studentId]);

    // Il numero del tentativo, per i messaggi e per l'app.
    const examRows = await prisma.autoscuolaAppointment.findMany({
      where: { companyId, studentId, type: appointment.type },
      select: { id: true, type: true, startsAt: true, examOutcome: true },
    });
    const attempt = examAttemptNumbers(examRows).get(appointment.id) ?? null;

    // REG-1005 (D5): il respinto avvisa l'allievo, una volta sola (non a ogni
    // nuovo salvataggio dello stesso esito).
    if (payload.outcome === "respinto" && previousOutcome !== "respinto") {
      const startsAt = appointment.startsAt;
      after(() =>
        notifyExamFailed({
          companyId,
          studentUserId: studentId,
          appointmentId: appointment.id,
          examType: appointment.type,
          startsAt,
          attempt,
        }),
      );
    }

    // L'agenda serve il bootstrap da una cache Redis: senza questo bump il
    // client rilegge il payload vecchio e l'esito appena salvato non si vede.
    // È il bug trovato in QA su staging il 23/09 — la action girava, la
    // modalina restava identica.
    await invalidateAutoscuoleCache({
      companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    const kind = examKindOf(appointment.type) ?? "driving";
    return {
      success: true as const,
      data: {
        outcome: payload.outcome,
        licenseNumber,
        promoted,
        examKind: kind,
        /** REG-1005: cosa è successo, per il messaggio del client. */
        effects: {
          phase: promoted ? nextPhase : null,
          pinkSheetExpiresAt: pinkSheetExpiresAt ? pinkSheetExpiresAt.toISOString() : null,
          attempt,
        },
      },
      message: examOutcomeMessage(kind, payload.outcome, promoted),
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

function examOutcomeMessage(
  kind: ExamKind,
  outcome: ExamOutcome | null,
  promoted: boolean,
): string {
  if (!outcome) return "Esito rimosso.";
  if (outcome === "assente") return "Assenza registrata.";
  if (outcome === "respinto") return "Esito registrato.";
  if (kind === "theory") {
    return promoted ? "Teoria superata. L'allievo è ora in pratica." : "Teoria superata.";
  }
  return promoted ? "Esame superato. L'allievo è ora patentato." : "Esame superato.";
}

/**
 * Foglio rosa dall'esito di teoria. Restituisce la scadenza scritta (null se
 * non scrive niente). Non crea pratiche: senza pratica il dato resta
 * nell'agenda (l'esame idoneo) e si potrà riportare dopo.
 */
async function writePinkSheetFromTheoryExam(params: {
  companyId: string;
  studentId: string;
  examStartsAt: Date;
  outcome: ExamOutcome | null;
  previousOutcome: ExamOutcome | null;
}): Promise<Date | null> {
  const { companyId, studentId, examStartsAt } = params;
  const theCase = await findCurrentCase(
    prisma,
    { companyId, studentId },
    { id: true, pinkSheetIssuedAt: true },
  );
  if (!theCase) return null;
  if (params.outcome === "idoneo") {
    const expiresAt = pinkSheetExpiry(examStartsAt);
    await prisma.autoscuolaCase.update({
      where: { id: theCase.id },
      data: { pinkSheetIssuedAt: examStartsAt, pinkSheetExpiresAt: expiresAt },
    });
    return expiresAt;
  }
  // Esito tolto o cambiato: si ripulisce solo il foglio rosa nato da questo esame.
  if (
    params.previousOutcome === "idoneo" &&
    theCase.pinkSheetIssuedAt?.getTime() === examStartsAt.getTime()
  ) {
    await prisma.autoscuolaCase.update({
      where: { id: theCase.id },
      data: { pinkSheetIssuedAt: null, pinkSheetExpiresAt: null },
    });
  }
  return null;
}

/**
 * Update the student's pursued license path (category + transmission).
 * Independent of the phase: the license is known from the theory stage onward,
 * so it has its own editor. Owner/admin only.
 */
export async function updateStudentLicensePath(
  input: z.infer<typeof updateStudentLicensePathSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageStudentCredits(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = updateStudentLicensePathSchema.parse(input);

    const exists = await prisma.companyMember.count({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
    });
    if (!exists) {
      return { success: false, message: "Allievo non valido per questa company." };
    }

    // REG-458 — questa e' la CORREZIONE del percorso in corso (categoria sbagliata,
    // cambio sbagliato), non l'inizio di uno nuovo: quello e' `startNewLicensePath`
    // e passa per un dialogo suo. Qui si riscrive la riga del percorso aperto e lo
    // specchio sull'allievo, nella stessa transazione.
    await prisma.$transaction(async (tx) =>
      updateOpenPath(tx, {
        companyId: membership.companyId,
        studentId: payload.studentId,
        licenseCategory: payload.licenseCategory,
        transmission: payload.transmission,
      }),
    );

    return {
      success: true,
      data: {
        licenseCategory: payload.licenseCategory,
        transmission: payload.transmission,
      },
      message: "Percorso patente aggiornato.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateStudentPhone(
  input: z.infer<typeof updateStudentPhoneSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageStudentCredits(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = updateStudentPhoneSchema.parse(input);

    // Il telefono è su User (globale), non su CompanyMember: prima verifica che
    // l'allievo sia davvero uno STUDENT di questa company, così non si può
    // toccare l'utenza di chiunque tramite il suo id.
    const member = await prisma.companyMember.findFirst({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      select: { userId: true },
    });
    if (!member) {
      return { success: false, message: "Allievo non valido per questa company." };
    }

    const trimmed = payload.phone.trim();
    if (trimmed && !/^[+()\-\s\d]{5,25}$/.test(trimmed)) {
      return { success: false, message: "Numero di telefono non valido." };
    }
    const phone = trimmed || null;

    await prisma.user.update({
      where: { id: payload.studentId },
      data: { phone },
    });

    return {
      success: true,
      data: { phone },
      message: phone ? "Numero aggiornato." : "Numero rimosso.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function assignStudentToInstructor(input: {
  studentId: string;
  instructorId: string | null;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    ensureAutoscuolaRole(membership, ["OWNER"]);

    if (input.instructorId) {
      const instructor = await prisma.autoscuolaInstructor.findFirst({
        where: { id: input.instructorId, companyId: membership.companyId, autonomousMode: true },
      });
      if (!instructor) {
        return { success: false, message: "Istruttore non valido o non autonomo." };
      }
    }

    await prisma.companyMember.updateMany({
      where: {
        companyId: membership.companyId,
        userId: input.studentId,
        autoscuolaRole: "STUDENT",
      },
      data: { assignedInstructorId: input.instructorId },
    });

    return { success: true, data: { assignedInstructorId: input.instructorId } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Exam events
// ---------------------------------------------------------------------------

/**
 * Attach exam rows to a slot honoring the "placeholder" model: an esame with
 * zero participants is stored as a SINGLE row with studentId = null (autoscuole
 * often create the exam before knowing who will sit it). Adding the first
 * student CONVERTS that placeholder instead of leaving a ghost row; further
 * students each get their own row. Every exam-create entry point (owner action,
 * instructor API route, single add) funnels through here so the invariant
 * "0 students ⇒ exactly 1 placeholder, ≥1 student ⇒ no placeholder" always holds.
 *
 * Slot identity = (companyId, type dell'esame, startsAt, endsAt, instructorId).
 * Returns the count of real (studentful) rows created/attached by this call.
 *
 * REG-1005: `kind` sceglie l'esame (default guida, come prima). L'esame di
 * teoria nasce senza esaminatori, colleghi né auto: l'accompagnatore è
 * facoltativo e, se manca, l'evento non occupa nessuno.
 */
export async function materializeExamSlot(params: {
  companyId: string;
  kind?: ExamKind;
  /**
   * REG-1005 (D8): auto dell'esame di guida, facoltativa. `undefined` = eredita
   * quella già sull'esame (allievo aggiunto dopo); `null` = nessuna auto.
   */
  vehicleId?: string | null;
  studentIds: string[];
  startsAt: Date;
  endsAt: Date | null;
  instructorId: string | null;
  /** REG-585: istruttori aggiuntivi, replicati su OGNI riga dell'esame. */
  coInstructorIds?: string[];
  notes: string | null;
  /**
   * REG-640: esaminatori esterni. `undefined` = "non li sto toccando": la riga
   * nuova eredita quelli già sull'esame, così un allievo aggiunto dopo (anche
   * da un client che non conosce il campo) non nasce senza esaminatore.
   */
  examiners?: string[];
}): Promise<number> {
  const { companyId, studentIds, startsAt, endsAt, instructorId, notes } = params;
  const kind: ExamKind = params.kind ?? "driving";
  const examType = examTypeFor(kind);
  const isTheory = kind === "theory";
  const sibling =
    params.examiners === undefined || params.vehicleId === undefined
      ? await prisma.autoscuolaAppointment.findFirst({
          where: {
            companyId,
            type: examType,
            startsAt,
            endsAt: endsAt ?? null,
            instructorId: instructorId ?? null,
            status: { not: "cancelled" },
          },
          select: { examiners: true, vehicleId: true },
        })
      : null;
  const examiners = isTheory
    ? []
    : params.examiners !== undefined
      ? normalizeExaminers(params.examiners)
      : sibling?.examiners ?? [];
  const vehicleId = isTheory
    ? null
    : params.vehicleId !== undefined
      ? params.vehicleId
      : sibling?.vehicleId ?? null;
  // Il principale non si duplica nel join: lì stanno solo i colleghi.
  const coInstructorIds = isTheory
    ? []
    : Array.from(
        new Set((params.coInstructorIds ?? []).filter((id) => id && id !== instructorId)),
      );

  const base = {
    companyId,
    bookingSource: BOOKING_SOURCE.exam,
    type: examType,
    startsAt,
    endsAt,
    status: "scheduled",
    instructorId: instructorId ?? null,
    vehicleId,
    paymentRequired: false,
    examiners,
    // Un esame è una riga PER ALLIEVO: gli istruttori aggiuntivi vanno su
    // tutte, altrimenti il collega vedrebbe solo una parte dei candidati.
    ...(coInstructorIds.length
      ? { coInstructors: { create: coInstructorIds.map((instructorId) => ({ instructorId })) } }
      : {}),
  };

  // Existing empty placeholder(s) for this exact slot, if any.
  const placeholders = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId,
      type: examType,
      studentId: null,
      startsAt,
      endsAt: endsAt ?? null,
      instructorId: instructorId ?? null,
      status: { not: "cancelled" },
    },
    select: { id: true },
  });

  // No students yet → ensure exactly one placeholder exists for the slot.
  if (studentIds.length === 0) {
    if (placeholders.length > 0) return 0;
    await prisma.autoscuolaAppointment.create({
      data: { ...base, studentId: null, notes: notes ?? null },
    });
    return 0;
  }

  // Convert placeholders into the first students; create rows for the rest;
  // drop any leftover placeholder (there should be at most one).
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  let i = 0;
  for (const ph of placeholders) {
    if (i < studentIds.length) {
      ops.push(
        prisma.autoscuolaAppointment.update({
          where: { id: ph.id },
          // Convert the placeholder into a real seat; refresh notes if provided
          // so a just-filled exam stays consistent with newly-created seats.
          data: {
            studentId: studentIds[i],
            ...(notes != null ? { notes } : {}),
            examiners,
            vehicleId,
            // REG-585: riallinea gli istruttori aggiuntivi del placeholder a
            // quelli richiesti ora (il titolare può averli cambiati nel mentre).
            coInstructors: {
              deleteMany: {},
              ...(coInstructorIds.length
                ? { create: coInstructorIds.map((instructorId) => ({ instructorId })) }
                : {}),
            },
          },
        }),
      );
      i++;
    } else {
      ops.push(prisma.autoscuolaAppointment.delete({ where: { id: ph.id } }));
    }
  }
  for (; i < studentIds.length; i++) {
    ops.push(
      prisma.autoscuolaAppointment.create({
        data: { ...base, studentId: studentIds[i], notes: notes ?? null },
      }),
    );
  }
  await prisma.$transaction(ops);
  return studentIds.length;
}

/**
 * REG-604: le notifiche del ciclo di vita dell'esame.
 *
 * Prima non esisteva niente: prenotare, ri-orarare, annullare un esame era
 * **muto** su tutti i canali. L'unica cosa che l'allievo riceveva erano i tre
 * promemoria, e l'orario lo leggeva nell'app — che è esattamente la
 * segnalazione di Macchiavello.
 *
 * Sta `after()` per lo stesso motivo dell'annullamento definitivo: un esame con
 * dieci candidati fa dieci invii su due canali, e il client mobile chiude a 15
 * secondi. L'operazione è già committata, la notifica non deve pesarci sopra.
 */
const notifyExamStudents = async ({
  companyId,
  studentIds,
  appointmentId,
  startsAt,
  endsAt,
  text,
  kind,
  reason,
  examType = DRIVING_EXAM_TYPE,
}: {
  companyId: string;
  studentIds: string[];
  appointmentId?: string | null;
  startsAt: Date;
  endsAt: Date | null;
  /** REG-1005: quale esame. Default guida (chiamanti di prima). */
  examType?: string;
  text: { title: string; body: string };
  kind: "exam_scheduled" | "appointment_cancelled" | "appointment_rescheduled";
  reason?: "created" | "time_set" | "time_cleared";
}) => {
  if (!studentIds.length) return;
  const users = await prisma.user.findMany({
    where: { id: { in: studentIds } },
    // `name` serve alla variabile `nome` dei template WhatsApp.
    select: { id: true, name: true, email: true, phone: true },
  });

  /**
   * WhatsApp solo per due dei tre `kind`, e il terzo non è una dimenticanza.
   *
   * - `exam_scheduled` → «il tuo esame di guida è fissato: …»
   * - `appointment_cancelled` → «… non si terrà più»
   * - `appointment_rescheduled` qui **non** vuol dire spostato: è l'orario che
   *   viene definito o ritirato a data invariata (`reason: "time_set"`, o
   *   `movedText` che sceglie da sé fra i tre casi). Il template approvato dice
   *   «si sposta: da X a Y», che in quel caso sarebbe falso. Resta push+email
   *   finché non ha un template suo.
   */
  const whatsappValues = (user: {
    name: string | null;
    email: string | null;
  }): Record<string, string> | null => {
    // REG-1005: i template approvati dicono «esame di guida». Per la teoria
    // niente WhatsApp finché Meta non approva un template suo: push + email.
    if (isTheoryExam(examType)) return null;
    const examWhen = describeWhen({ type: DRIVING_EXAM_TYPE, startsAt, endsAt });
    const nome = firstNameFor(user);
    if (kind === "exam_scheduled") return { nome, quando: examWhen.when };
    if (kind === "appointment_cancelled") {
      return { nome, appuntamento: `${examWhen.subject} di ${examWhen.when}` };
    }
    return null;
  };

  // Uno per uno e non `notifyAutoscuolaUsers`: le variabili del template
  // cambiano per destinatario (il nome), quindi un `input` condiviso non basta.
  for (const user of users) {
    const values = whatsappValues(user);
    await notifyAutoscuolaUser({
      companyId,
      kind,
      audience: "student",
      recipient: { userId: user.id, email: user.email, phone: user.phone },
      ...(values ? { supports: EVENT_CHANNELS_WITH_WHATSAPP, whatsapp: { values } } : {}),
      title: text.title,
      body: text.body,
      appointmentId: appointmentId ?? null,
      data: {
        startsAt: startsAt.toISOString(),
        isExam: true,
        examKind: examKindOf(examType) ?? "driving",
        timeSet: endsAt !== null,
        ...(reason ? { reason } : {}),
        ...(appointmentId ? { appointmentId } : {}),
      },
    });
  }
};

/**
 * «🎓 Esame fissato» — pubblica perché serve anche alla rotta mobile, dove il
 * ramo **istruttore** di `POST /api/autoscuole/exam` chiama
 * `materializeExamSlot` direttamente invece di passare da `createExamEvent`.
 * Senza questa, un esame creato dall'istruttore sarebbe rimasto muto mentre
 * quello creato dal titolare avvisava.
 */
export const notifyExamStudentsOnCreate = async ({
  companyId,
  studentIds,
  startsAt,
  endsAt,
  examKind = "driving",
}: {
  companyId: string;
  studentIds: string[];
  startsAt: Date;
  endsAt: Date | null;
  examKind?: ExamKind;
}) => {
  const examType = examTypeFor(examKind);
  return notifyExamStudents({
    companyId,
    studentIds,
    startsAt,
    endsAt,
    examType,
    kind: "exam_scheduled",
    reason: "created",
    text: examCreatedText({ type: examType, startsAt, endsAt }),
  });
};

const createExamEventSchema = z.object({
  studentIds: z.array(z.string().uuid()),
  startsAt: z.string(),
  endsAt: z.string().optional().nullable(),
  instructorId: z.string().uuid().optional().nullable(),
  /** REG-585: istruttori aggiuntivi. Nessun tetto al numero (scelta di Tiziano). */
  coInstructorIds: z.array(z.string().uuid()).optional(),
  notes: z.string().optional(),
  /** REG-640: esaminatori esterni, nomi liberi. */
  examiners: examinersSchema.optional(),
  /** REG-1005: quale esame. Assente = guida (client di prima). */
  kind: z.enum(EXAM_KINDS).optional(),
  /** REG-1005 (D8): auto dell'esame di guida, facoltativa. Ignorata sulla teoria. */
  vehicleId: z.string().uuid().optional().nullable(),
});

/**
 * REG-1005: controlli comuni a chi crea un esame (titolare dal web, istruttore
 * dall'app). L'esame di teoria esiste solo con la fase TEORIA accesa; l'auto
 * dell'esame di guida dev'essere dell'autoscuola, attiva e libera.
 */
export async function validateExamExtras(params: {
  companyId: string;
  services: unknown;
  kind: ExamKind;
  vehicleId: string | null | undefined;
  startsAt: Date;
  endsAt: Date | null;
}): Promise<string | null> {
  if (params.kind === "theory" && !isTheoryEnabled(normalizeCompanyServices(params.services as never))) {
    return "L'esame di teoria si usa con la fase Teoria attiva.";
  }
  if (params.kind === "theory" || !params.vehicleId) return null;
  const vehicle = await prisma.autoscuolaVehicle.findFirst({
    where: { id: params.vehicleId, companyId: params.companyId, status: { not: "inactive" } },
    select: { id: true },
  });
  if (!vehicle) return "Auto non trovata.";
  if (!params.endsAt) return null;
  const busy = await prisma.autoscuolaAppointment.findFirst({
    where: {
      companyId: params.companyId,
      vehicleId: params.vehicleId,
      status: { in: ["scheduled", "confirmed", "proposal", "checked_in"] },
      startsAt: { lt: params.endsAt },
      endsAt: { gt: params.startsAt },
      // Le righe dello stesso esame (un allievo aggiunto dopo) non sono un conflitto.
      NOT: { type: DRIVING_EXAM_TYPE, startsAt: params.startsAt, endsAt: params.endsAt },
    },
    select: { id: true },
  });
  return busy ? "L'auto ha già un impegno in quell'orario." : null;
}

export async function createExamEvent(
  input: z.infer<typeof createExamEventSchema>,
) {
  try {
    const context = await requireServiceAccess("AUTOSCUOLE");
    const { membership } = context;
    if (membership.role !== "admin" && membership.autoscuolaRole !== "OWNER") {
      return { success: false as const, message: "Solo il titolare può creare esami." };
    }
    const payload = createExamEventSchema.parse(input);
    const kind: ExamKind = payload.kind ?? "driving";
    const examType = examTypeFor(kind);
    const isTheory = kind === "theory";
    const companyId = membership.companyId;
    const startsAt = new Date(payload.startsAt);
    const hasTime = Boolean(payload.endsAt);
    const endsAt = hasTime ? new Date(payload.endsAt!) : null;

    if (Number.isNaN(startsAt.getTime())) {
      return { success: false as const, message: "Data non valida." };
    }
    if (hasTime && (Number.isNaN(endsAt!.getTime()) || endsAt! <= startsAt)) {
      return { success: false as const, message: "Orario non valido." };
    }

    // Validate instructor if provided
    if (payload.instructorId) {
      const instr = await prisma.autoscuolaInstructor.findFirst({
        where: { id: payload.instructorId, companyId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!instr) return { success: false as const, message: "Istruttore non trovato." };
    }
    // REG-585: stessi controlli sugli aggiuntivi. Il principale, se ripetuto,
    // viene semplicemente scartato invece di dare errore. REG-1005: la teoria
    // ha al più un accompagnatore, niente colleghi.
    const coInstructorIds = isTheory
      ? []
      : Array.from(
          new Set((payload.coInstructorIds ?? []).filter((id) => id !== payload.instructorId)),
        );
    const extrasError = await validateExamExtras({
      companyId,
      services: context.company.services,
      kind,
      vehicleId: payload.vehicleId,
      startsAt,
      endsAt,
    });
    if (extrasError) return { success: false as const, message: extrasError };
    if (coInstructorIds.length) {
      if (!payload.instructorId) {
        return {
          success: false as const,
          message: "Scegli prima l'istruttore principale dell'esame.",
        };
      }
      const found = await prisma.autoscuolaInstructor.findMany({
        where: { id: { in: coInstructorIds }, companyId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (found.length !== coInstructorIds.length) {
        return { success: false as const, message: "Istruttore aggiuntivo non trovato." };
      }
    }

    // Validate all students belong to this company
    const members = await prisma.companyMember.findMany({
      where: { companyId, userId: { in: payload.studentIds }, autoscuolaRole: "STUDENT" },
      select: { userId: true },
    });
    const validIds = new Set(members.map((m) => m.userId));
    const invalidIds = payload.studentIds.filter((id) => !validIds.has(id));
    if (invalidIds.length) {
      return { success: false as const, message: `${invalidIds.length} allievi non trovati.` };
    }

    // Overlap check only when time is specified
    if (hasTime && endsAt) {
      const activeStatuses = ["scheduled", "confirmed", "proposal", "checked_in"];
      const studentConflicts = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId: { in: payload.studentIds },
          status: { in: activeStatuses },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { studentId: true },
      });
      if (studentConflicts.length) {
        const count = new Set(studentConflicts.map((a) => a.studentId)).size;
        return {
          success: false as const,
          message: `${count} ${count === 1 ? "allievo ha" : "allievi hanno"} già un impegno in quell'orario.`,
        };
      }
      // REG-585: ogni istruttore dell'esame dev'essere libero, non solo il primo.
      const examInstructorIds = [payload.instructorId, ...coInstructorIds].filter(
        Boolean,
      ) as string[];
      for (const examInstructorId of examInstructorIds) {
        const instrConflict = await prisma.autoscuolaAppointment.findFirst({
          where: {
            companyId,
            OR: [
              { instructorId: examInstructorId },
              { coInstructors: { some: { instructorId: examInstructorId } } },
            ],
            status: { in: activeStatuses },
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
            // Exclude THIS exam's own rows (same slot+instructor): adding a
            // student to an exam the instructor already accompanies — incl. an
            // empty exam's placeholder — is not a real conflict.
            NOT: { type: examType, startsAt, endsAt },
          },
          select: { id: true },
        });
        if (instrConflict) {
          const who =
            examInstructorIds.length > 1
              ? (
                  await prisma.autoscuolaInstructor.findFirst({
                    where: { id: examInstructorId, companyId },
                    select: { name: true },
                  })
                )?.name ?? "Un istruttore"
              : "L'istruttore";
          return { success: false as const, message: `${who} ha già un impegno in quell'orario.` };
        }
      }
    }

    // Create one appointment per student — or a single studentless placeholder
    // when no students were selected (see materializeExamSlot).
    const count = await materializeExamSlot({
      companyId,
      kind,
      vehicleId: isTheory ? null : payload.vehicleId ?? null,
      studentIds: payload.studentIds,
      startsAt,
      endsAt,
      instructorId: payload.instructorId ?? null,
      coInstructorIds,
      notes: payload.notes ?? null,
      examiners: isTheory ? [] : payload.examiners,
    });

    await invalidateAgendaAndPaymentsCache(companyId);
    if (payload.studentIds.length) {
      await syncCaseExamDatesFor(companyId, payload.studentIds);
    }

    // REG-604: «🎓 Esame fissato». Prima di questo, prenotare un esame non
    // mandava niente a nessuno.
    if (payload.studentIds.length) {
      const examStudentIds = payload.studentIds;
      after(() =>
        notifyExamStudentsOnCreate({
          companyId,
          studentIds: examStudentIds,
          startsAt,
          endsAt,
          examKind: kind,
        }),
      );
    }

    return { success: true as const, data: { count, kind } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const addExamStudentSchema = z.object({
  studentId: z.string().uuid(),
  startsAt: z.string(),
  endsAt: z.string().optional().nullable(),
  instructorId: z.string().uuid().optional().nullable(),
  /**
   * REG-589: gli accompagnatori aggiuntivi dell'esame. Senza questo, un allievo
   * aggiunto DOPO nasceva con il solo principale e l'esame risultava condiviso
   * solo a metà (righe con il collega e righe senza).
   */
  coInstructorIds: z.array(z.string().uuid()).optional(),
  notes: z.string().optional(),
  /** REG-640: esaminatori esterni, nomi liberi. */
  examiners: examinersSchema.optional(),
  /** REG-1005: quale esame. Assente = guida. */
  kind: z.enum(EXAM_KINDS).optional(),
  /** REG-1005: assente = eredita l'auto dell'esame. */
  vehicleId: z.string().uuid().optional().nullable(),
});

export async function addExamStudent(
  input: z.infer<typeof addExamStudentSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && membership.autoscuolaRole !== "OWNER") {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = addExamStudentSchema.parse(input);
    const companyId = membership.companyId;

    const member = await prisma.companyMember.findFirst({
      where: { companyId, userId: payload.studentId, autoscuolaRole: "STUDENT" },
      select: { userId: true },
    });
    if (!member) return { success: false as const, message: "Allievo non trovato." };

    // Consumes a null placeholder for this slot if present (empty exam → first
    // student), otherwise adds a new row alongside the existing participants.
    const addKind: ExamKind = payload.kind ?? "driving";
    await materializeExamSlot({
      companyId,
      kind: addKind,
      vehicleId: payload.vehicleId,
      studentIds: [payload.studentId],
      startsAt: new Date(payload.startsAt),
      endsAt: payload.endsAt ? new Date(payload.endsAt) : null,
      instructorId: payload.instructorId ?? null,
      // REG-589: la riga nuova nasce con gli stessi accompagnatori delle altre.
      coInstructorIds: payload.coInstructorIds,
      notes: payload.notes ?? null,
      examiners: payload.examiners,
    });

    await invalidateAgendaAndPaymentsCache(companyId);
    await syncCaseExamDatesFor(companyId, [payload.studentId]);

    // REG-604: un allievo aggiunto a un esame già in agenda riceve lo stesso
    // «Esame fissato» di chi c'era dall'inizio — per lui la notizia è nuova.
    const addedStartsAt = new Date(payload.startsAt);
    const addedEndsAt = payload.endsAt ? new Date(payload.endsAt) : null;
    const addedStudentId = payload.studentId;
    after(() =>
      notifyExamStudentsOnCreate({
        companyId,
        studentIds: [addedStudentId],
        startsAt: addedStartsAt,
        endsAt: addedEndsAt,
        examKind: addKind,
      }),
    );

    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function removeExamStudent(appointmentId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && membership.autoscuolaRole !== "OWNER") {
      return { success: false as const, message: "Operazione non consentita." };
    }

    const appt = await prisma.autoscuolaAppointment.findFirst({
      where: { id: appointmentId, companyId: membership.companyId, type: { in: [...ANY_EXAM_TYPES] } },
      select: { id: true, studentId: true, startsAt: true, endsAt: true, type: true },
    });
    if (!appt) return { success: false as const, message: "Appuntamento esame non trovato." };

    await prisma.autoscuolaAppointment.delete({ where: { id: appointmentId } });
    await invalidateAgendaAndPaymentsCache(membership.companyId);
    await syncCaseExamDatesFor(membership.companyId, [appt.studentId]);

    // REG-604: la riga viene cancellata davvero (hard delete), e prima di oggi
    // l'allievo non lo sapeva. Dal suo punto di vista l'esame è annullato.
    const removedStudentId = appt.studentId;
    if (removedStudentId && appt.startsAt.getTime() > Date.now()) {
      const companyId = membership.companyId;
      after(() =>
        notifyExamStudents({
          companyId,
          studentIds: [removedStudentId],
          startsAt: appt.startsAt,
          endsAt: appt.endsAt,
          examType: appt.type,
          kind: "appointment_cancelled",
          text: cancelledText(appt),
        }),
      );
    }

    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const updateExamEventSchema = z.object({
  appointmentIds: z.array(z.string().uuid()).min(1),
  instructorId: z.string().uuid().optional().nullable(),
  /** REG-585: istruttori aggiuntivi. Assente = non toccarli. */
  coInstructorIds: z.array(z.string().uuid()).optional(),
});

export async function updateExamInstructor(
  input: z.infer<typeof updateExamEventSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const isStaffOwner = membership.role === "admin" || isOwner(membership.autoscuolaRole);
    if (!isStaffOwner && !isInstructor(membership.autoscuolaRole)) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = updateExamEventSchema.parse(input);

    const companyId = membership.companyId;

    // REG-585: anche l'istruttore puo' gestire i colleghi su un esame, ma solo
    // se e' LUI il principale — e su tutte le righe dell'esame, non su una
    // parte. Il titolare non ha questo vincolo.
    if (!isStaffOwner) {
      const ownInstructorId = await resolveOwnInstructorId(companyId, membership.userId);
      if (!ownInstructorId) {
        return { success: false as const, message: "Profilo istruttore non trovato." };
      }
      // REG-589: non basta essere il PRINCIPALE. Chi accompagna l'esame da
      // collega ci agisce con gli stessi permessi (deciso con Tiziano), quindi
      // vale anche l'essere già nel join.
      const mine = await prisma.autoscuolaAppointment.count({
        where: {
          id: { in: payload.appointmentIds },
          companyId,
          type: { in: [...ANY_EXAM_TYPES] },
          OR: [
            { instructorId: ownInstructorId },
            { coInstructors: { some: { instructorId: ownInstructorId } } },
          ],
        },
      });
      if (mine !== payload.appointmentIds.length) {
        return { success: false as const, message: "Puoi gestire solo gli esami che accompagni." };
      }
      // Un istruttore non puo' spostare l'esame a un collega: cambia solo i suoi
      // accompagnatori. Il principale resta lui.
      // Il principale lo cambia solo il titolare: un collega tocca solo la
      // lista degli accompagnatori.
      if (payload.instructorId !== undefined) {
        const principal = await prisma.autoscuolaAppointment.findFirst({
          where: { id: { in: payload.appointmentIds }, companyId, type: { in: [...ANY_EXAM_TYPES] } },
          select: { instructorId: true },
        });
        if (principal && payload.instructorId !== principal.instructorId) {
          return { success: false as const, message: "Non puoi cambiare l'istruttore principale." };
        }
      }
    }
    // REG-585: `coInstructorIds` assente = il chiamante non li sta toccando
    // (cambio del solo principale). Lista vuota = toglili tutti.
    const coInstructorIds =
      payload.coInstructorIds === undefined
        ? null
        : Array.from(
            new Set(payload.coInstructorIds.filter((id) => id !== payload.instructorId)),
          );

    if (coInstructorIds?.length) {
      // REG-1005: l'esame di teoria ha al più un accompagnatore.
      const theoryRows = await prisma.autoscuolaAppointment.count({
        where: { id: { in: payload.appointmentIds }, companyId, type: THEORY_EXAM_TYPE },
      });
      if (theoryRows) {
        return {
          success: false as const,
          message: "L'esame di teoria ha un solo accompagnatore.",
        };
      }
      const found = await prisma.autoscuolaInstructor.findMany({
        where: { id: { in: coInstructorIds }, companyId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (found.length !== coInstructorIds.length) {
        return { success: false as const, message: "Istruttore aggiuntivo non trovato." };
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.autoscuolaAppointment.updateMany({
        where: { id: { in: payload.appointmentIds }, companyId, type: { in: [...ANY_EXAM_TYPES] } },
        data: { instructorId: payload.instructorId ?? null },
      });
      if (coInstructorIds === null) {
        // Il chiamante non li sta toccando, ma se il nuovo principale era uno
        // dei colleghi va tolto dal join: se no comparirebbe due volte.
        if (payload.instructorId) {
          const own = await tx.autoscuolaAppointment.findMany({
            where: { id: { in: payload.appointmentIds }, companyId, type: { in: [...ANY_EXAM_TYPES] } },
            select: { id: true },
          });
          await tx.autoscuolaAppointmentInstructor.deleteMany({
            where: {
              appointmentId: { in: own.map((r) => r.id) },
              instructorId: payload.instructorId,
            },
          });
        }
        return;
      }
      // Le righe sono una per allievo: il join va riscritto su tutte.
      const rows = await tx.autoscuolaAppointment.findMany({
        where: { id: { in: payload.appointmentIds }, companyId, type: { in: [...ANY_EXAM_TYPES] } },
        select: { id: true },
      });
      await tx.autoscuolaAppointmentInstructor.deleteMany({
        where: { appointmentId: { in: rows.map((r) => r.id) } },
      });
      if (coInstructorIds.length) {
        await tx.autoscuolaAppointmentInstructor.createMany({
          data: rows.flatMap((r) =>
            coInstructorIds.map((instructorId) => ({ appointmentId: r.id, instructorId })),
          ),
          skipDuplicates: true,
        });
      }
    });

    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const updateExamTimeSchema = z.object({
  appointmentIds: z.array(z.string().uuid()).min(1),
  startsAt: z.string(),
  endsAt: z.string().optional().nullable(),
});

export async function updateExamTime(
  input: z.infer<typeof updateExamTimeSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      membership.autoscuolaRole !== "OWNER" &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = updateExamTimeSchema.parse(input);
    const startsAt = new Date(payload.startsAt);
    const hasTime = Boolean(payload.endsAt);
    const endsAt = hasTime ? new Date(payload.endsAt!) : null;

    if (Number.isNaN(startsAt.getTime())) {
      return { success: false as const, message: "Data non valida." };
    }
    if (hasTime && (Number.isNaN(endsAt!.getTime()) || endsAt! <= startsAt)) {
      return { success: false as const, message: "Orario non valido." };
    }

    /**
     * REG-604: le righe PRIMA dell'update.
     *
     * Era un `updateMany` cieco: non sapeva chi stesse spostando né da quale
     * orario, quindi non poteva avvisare nessuno. È questa la via che usa il
     * pannello esame del web (e `regloApi.updateExamTime` sul mobile) quando
     * l'autoscuola corregge l'orario — cioè il gesto che Macchiavello fa il
     * giorno prima, ogni volta.
     */
    const before = await prisma.autoscuolaAppointment.findMany({
      where: {
        id: { in: payload.appointmentIds },
        companyId: membership.companyId,
        type: { in: [...ANY_EXAM_TYPES] },
      },
      select: { id: true, studentId: true, startsAt: true, endsAt: true, type: true },
    });

    await prisma.autoscuolaAppointment.updateMany({
      where: { id: { in: payload.appointmentIds }, companyId: membership.companyId, type: { in: [...ANY_EXAM_TYPES] } },
      data: { startsAt, endsAt },
    });

    await invalidateAgendaAndPaymentsCache(membership.companyId);
    await syncCaseExamDatesFor(
      membership.companyId,
      before.map((row) => row.studentId),
    );

    const companyId = membership.companyId;
    const changed = before.filter(
      (row) =>
        row.studentId &&
        startsAt.getTime() > Date.now() &&
        (row.startsAt.getTime() !== startsAt.getTime() ||
          (row.endsAt?.getTime() ?? null) !== (endsAt?.getTime() ?? null)),
    );
    if (changed.length) {
      after(async () => {
        for (const row of changed) {
          // `movedText` decide da sé quale dei tre casi è: orario appena
          // definito, orario ritirato, o spostamento vero. E restituisce
          // `null` quando le due etichette coincidono — cambiata solo la
          // durata, o esame senza orario rimasto nello stesso giorno.
          const text = movedText(row, { type: row.type, startsAt, endsAt });
          if (!text) continue;
          const wasTimeless = row.endsAt === null;
          await notifyExamStudents({
            companyId,
            studentIds: [row.studentId!],
            appointmentId: row.id,
            startsAt,
            endsAt,
            examType: row.type,
            kind: wasTimeless && endsAt ? "exam_scheduled" : "appointment_rescheduled",
            reason: wasTimeless && endsAt ? "time_set" : undefined,
            text,
          });
        }
      });
    }

    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const updateExamDetailsSchema = z.object({
  appointmentIds: z.array(z.string().uuid()).min(1),
  notes: z.string().max(2000).nullable().optional(),
  /** REG-640: assente = non toccarli. */
  examiners: examinersSchema.optional(),
  /** REG-1005 (D8): auto dell'esame di guida. Assente = non toccarla, null = toglila. */
  vehicleId: z.string().uuid().nullable().optional(),
});

/**
 * Note ed esaminatori dell'esame, scritti su tutte le sue righe. Ogni campo
 * assente resta com'è: il web salva entrambi, il mobile può salvarne uno.
 */
export async function updateExamDetails(
  input: z.infer<typeof updateExamDetailsSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      membership.autoscuolaRole !== "OWNER" &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = updateExamDetailsSchema.parse(input);
    const data: Prisma.AutoscuolaAppointmentUncheckedUpdateManyInput = {};
    if (payload.notes !== undefined) {
      data.notes = payload.notes?.trim() ? payload.notes.trim() : null;
    }
    if (payload.examiners !== undefined) {
      data.examiners = normalizeExaminers(payload.examiners);
    }
    if (payload.vehicleId !== undefined) {
      const rows = await prisma.autoscuolaAppointment.findMany({
        where: {
          id: { in: payload.appointmentIds },
          companyId: membership.companyId,
          type: { in: [...ANY_EXAM_TYPES] },
        },
        select: { type: true, startsAt: true, endsAt: true },
      });
      if (rows.some((row) => !isDrivingExam(row.type))) {
        return { success: false as const, message: "L'auto si registra solo sull'esame di guida." };
      }
      if (payload.vehicleId && rows[0]) {
        const error = await validateExamExtras({
          companyId: membership.companyId,
          services: null,
          kind: "driving",
          vehicleId: payload.vehicleId,
          startsAt: rows[0].startsAt,
          endsAt: rows[0].endsAt,
        });
        if (error) return { success: false as const, message: error };
      }
      data.vehicleId = payload.vehicleId;
    }
    if (!Object.keys(data).length) return { success: true as const };

    await prisma.autoscuolaAppointment.updateMany({
      where: { id: { in: payload.appointmentIds }, companyId: membership.companyId, type: { in: [...ANY_EXAM_TYPES] } },
      data,
    });

    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/**
 * REG-640: i nomi di esaminatori che l'autoscuola ha già scritto, il più
 * recente prima — suggerimenti per non ribattere sempre lo stesso nome.
 * I doppioni con maiuscole diverse contano come uno (vince la grafia più
 * recente).
 */
export async function listExamExaminerSuggestions() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      membership.autoscuolaRole !== "OWNER" &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const rows = await prisma.$queryRaw<{ name: string; startsAt: Date }[]>`
      SELECT DISTINCT ON (lower(t.name)) t.name, t."startsAt"
      FROM (
        SELECT unnest(a."examiners") AS name, a."startsAt"
        FROM "AutoscuolaAppointment" a
        WHERE a."companyId" = ${membership.companyId}::uuid
          AND a."type" = 'esame'
          AND cardinality(a."examiners") > 0
      ) t
      ORDER BY lower(t.name), t."startsAt" DESC
    `;
    const names = rows
      .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
      .slice(0, 30)
      .map((r) => r.name);
    return { success: true as const, data: names };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function cancelExamEvent(appointmentIds: string[]) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && membership.autoscuolaRole !== "OWNER") {
      return { success: false as const, message: "Operazione non consentita." };
    }

    // REG-604: le righe servono PRIMA dell'update, per sapere chi avvisare e
    // con quale orario. L'updateMany cieco era anche il motivo per cui questo
    // annullamento non diceva niente a nessuno.
    const rows = await prisma.autoscuolaAppointment.findMany({
      where: {
        id: { in: appointmentIds },
        companyId: membership.companyId,
        type: { in: [...ANY_EXAM_TYPES] },
        status: { not: "cancelled" },
      },
      select: {
        id: true,
        studentId: true,
        startsAt: true,
        endsAt: true,
        type: true,
        examOutcome: true,
      },
    });

    // REG-1005 (1.6): un esame con un esito non si annulla. L'esito è un fatto
    // (idoneo, respinto, assente) e ha già spostato fase, foglio rosa e
    // tentativi: prima si toglie l'esito, poi si annulla. Caso nato in prod
    // (Scuola Guida Ricca, esame annullato con esito idoneo).
    if (rows.some((row) => row.examOutcome)) {
      return {
        success: false as const,
        message: "C'è già un esito: toglilo prima di annullare l'esame.",
      };
    }

    await prisma.autoscuolaAppointment.updateMany({
      where: { id: { in: appointmentIds }, companyId: membership.companyId, type: { in: [...ANY_EXAM_TYPES] } },
      data: { status: "cancelled", cancelledAt: new Date(), cancelledByUserId: membership.userId },
    });

    await invalidateAgendaAndPaymentsCache(membership.companyId);
    await syncCaseExamDatesFor(
      membership.companyId,
      rows.map((row) => row.studentId),
    );

    // Solo gli esami futuri: annullare a posteriori un esame già svolto è una
    // correzione di registro, e avvisare l'allievo lo confonderebbe.
    const toNotify = rows.filter(
      (row) => row.studentId && row.startsAt.getTime() > Date.now(),
    );
    if (toNotify.length) {
      const companyId = membership.companyId;
      after(async () => {
        for (const row of toNotify) {
          await notifyExamStudents({
            companyId,
            studentIds: [row.studentId!],
            appointmentId: row.id,
            startsAt: row.startsAt,
            endsAt: row.endsAt,
            examType: row.type,
            kind: "appointment_cancelled",
            text: cancelledText(row),
          });
        }
      });
    }

    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Group lessons (Guide di gruppo) — 1 instructor + 1 vehicle + up to N students.
// Participants are AutoscuolaAppointment rows (type="group_lesson", groupLessonId
// set), created as "da pagare" (no lesson credit consumed). The lesson container
// exists independently of its participants (open seats + invite flow).
// ---------------------------------------------------------------------------

const GROUP_LESSON_ACTIVE_STATUSES = ["scheduled", "confirmed", "proposal", "checked_in"];
// "Enrolled" = a student who occupies/occupied a seat, including PAST lessons.
// ACTIVE excludes the terminal/past statuses, so once a group lesson's time
// passes its seats vanish from roster/count queries (the bug where managing a
// past group lesson showed 0 participants). Note "pending_review": the auto
// cron (processAutoscuolaAutoPendingReview) rolls scheduled/confirmed seats to
// pending_review the moment the lesson ends — BEFORE anyone marks them
// completed/no_show — so it's the FIRST past state a seat lands in and MUST be
// counted as enrolled, else a past-but-unreviewed group lesson shows 0/3 in the
// manage dialog while the agenda still shows 3/3 (real Robatto bug, 2026-07-15).
// Use this for per-lesson roster, filled-seat counts and the enrolled-set; keep
// ACTIVE for booking/eligibility on still-scheduled lessons (where these past
// statuses never occur anyway).
const GROUP_LESSON_ENROLLED_STATUSES = [
  ...GROUP_LESSON_ACTIVE_STATUSES,
  "pending_review",
  "completed",
  "no_show",
];

// Enrolled seats still WITHOUT a presence outcome (attendance «pending»):
// ENROLLED minus the outcome statuses (checked_in/completed = present,
// no_show = absent). Used by «Segna tutti presenti» (REG-980).
const GROUP_LESSON_NO_OUTCOME_STATUSES = GROUP_LESSON_ENROLLED_STATUSES.filter(
  (s) => s !== "checked_in" && s !== "completed" && s !== "no_show",
);

// Presence outcome of a group-lesson seat, derived from its appointment status.
// "present" = checked_in/completed, "absent" = no_show, "pending" = the seat is
// still upcoming or (most often) past-but-unreviewed (pending_review).
type GroupLessonAttendance = "present" | "absent" | "pending";
function groupLessonAttendance(status: string): GroupLessonAttendance {
  const s = normalizeStatus(status);
  if (s === "completed" || s === "checked_in") return "present";
  if (s === "no_show") return "absent";
  return "pending";
}

type GroupLessonFill = { filled: number; capacity: number; kind: string; motoLessonType: string | null };
/**
 * For a set of appointment groupLessonIds, returns per-group seat fill (enrolled
 * count), capacity and kind — so a student's lesson history can flag "Guida di
 * gruppo · N/M". Function declaration (hoisted) so callers above may use it.
 */
async function fetchGroupLessonFill(
  groupLessonIds: Array<string | null | undefined>,
): Promise<Map<string, GroupLessonFill>> {
  const ids = [...new Set(groupLessonIds.filter(Boolean) as string[])];
  if (!ids.length) return new Map();
  const rows = await prisma.autoscuolaGroupLesson.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      capacity: true,
      kind: true,
      motoLessonType: true,
      _count: { select: { appointments: { where: { status: { in: GROUP_LESSON_ENROLLED_STATUSES } } } } },
    },
  });
  return new Map(rows.map((g) => [g.id, { filled: g._count.appointments, capacity: g.capacity, kind: g.kind, motoLessonType: g.motoLessonType }]));
}

const updateStudentGroupLessonOptInSchema = z.object({
  studentId: z.string().uuid(),
  optIn: z.boolean(),
});

export async function updateStudentGroupLessonOptIn(
  input: z.infer<typeof updateStudentGroupLessonOptInSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    // Owner/admin OR any instructor may toggle a student's group-lesson eligibility.
    if (
      !canManageStudentCredits(membership) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = updateStudentGroupLessonOptInSchema.parse(input);

    const updated = await prisma.companyMember.updateMany({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      data: { groupLessonsOptIn: payload.optIn },
    });
    if (!updated.count) {
      return { success: false, message: "Allievo non valido per questa company." };
    }

    return {
      success: true,
      data: { groupLessonsOptIn: payload.optIn },
      message: payload.optIn
        ? "Allievo abilitato alle guide di gruppo."
        : "Allievo disabilitato dalle guide di gruppo.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

type GroupLessonVehicleInfo = {
  id: string;
  licenseCategory: string | null;
  transmission: string | null;
} | null;

// Validates that every pre-added/invited student is a real STUDENT of the company,
// opted-in to group lessons, and (when the vehicles module is on) license-compatible
// with the lesson's vehicle. Returns the offending message or null when all pass.
async function validateGroupLessonStudents({
  companyId,
  studentIds,
  vehicle,
  vehiclesEnabled,
  skipVehicleLicense = false,
}: {
  companyId: string;
  studentIds: string[];
  vehicle: GroupLessonVehicleInfo;
  vehiclesEnabled: boolean;
  /** Moto groups validate the license per-assigned-moto (not the single shared
   *  vehicle), so the single-vehicle license check is skipped for them. */
  skipVehicleLicense?: boolean;
}): Promise<string | null> {
  if (!studentIds.length) return null;
  const members = await prisma.companyMember.findMany({
    where: { companyId, userId: { in: studentIds }, autoscuolaRole: "STUDENT" },
    select: { userId: true, groupLessonsOptIn: true, licenseCategory: true, transmission: true },
  });
  const byId = new Map(members.map((m) => [m.userId, m]));
  const notFound = studentIds.filter((id) => !byId.has(id));
  if (notFound.length) return `${notFound.length} allievi non trovati.`;

  const notOptedIn = studentIds.filter((id) => !byId.get(id)?.groupLessonsOptIn);
  if (notOptedIn.length) {
    return `${notOptedIn.length} ${notOptedIn.length === 1 ? "allievo non è abilitato" : "allievi non sono abilitati"} alle guide di gruppo.`;
  }

  if (vehiclesEnabled && vehicle && !skipVehicleLicense) {
    const licenseMismatch = studentIds.filter((id) => {
      const m = byId.get(id)!;
      return !vehicleServesLicense(vehicle, m);
    });
    if (licenseMismatch.length) {
      return `${licenseMismatch.length} ${licenseMismatch.length === 1 ? "allievo ha una patente" : "allievi hanno una patente"} non compatibile col veicolo della guida.`;
    }
  }
  return null;
}

// Returns the message of the first overlap conflict (instructor / vehicle(s) /
// any student) in [startsAt, endsAt), or null when the slot is free for all of
// them. `vehicleIds` is the full set the lesson reserves: for a standard group
// it's the single shared vehicle; for a moto group it's the whole fleet PLUS the
// shared follow car. Conflicts are checked against BOTH participant appointments
// (incl. their appointmentVehicles join rows) AND other group-lesson containers
// (whose fleet / follow car / vehicle may be reserved before all seats fill).
async function findGroupLessonOverlap({
  companyId,
  startsAt,
  endsAt,
  instructorId,
  coInstructorIds = [],
  vehicleIds,
  studentIds,
  excludeGroupLessonId,
  db = prisma,
}: {
  companyId: string;
  startsAt: Date;
  endsAt: Date;
  instructorId: string | null;
  /**
   * REG-585: istruttori AGGIUNTIVI. Vanno verificati uno per uno come il
   * principale — Tiziano: "il co-istruttore deve essere libero in quell'orario".
   */
  coInstructorIds?: string[];
  vehicleIds: string[];
  studentIds: string[];
  excludeGroupLessonId?: string;
  /** Pass the transaction client to re-check under the creation lock. */
  db?: Prisma.TransactionClient;
}): Promise<string | null> {
  const baseWhere = {
    companyId,
    status: { in: GROUP_LESSON_ACTIVE_STATUSES },
    startsAt: { lt: endsAt },
    endsAt: { gt: startsAt },
    // Exclude this lesson's own seats. NB: `groupLessonId: { not: id }` alone
    // would ALSO drop rows with groupLessonId NULL (SQL `<>` is null-unsafe in
    // Prisma) — i.e. every NORMAL appointment — which made the instructor
    // conflict check blind on EDIT (bug fixed 2026-07-06). The explicit OR
    // keeps null rows in; the AND wrapper avoids clashing with callers' ORs.
    ...(excludeGroupLessonId
      ? {
          AND: [
            {
              OR: [
                { groupLessonId: null },
                { groupLessonId: { not: excludeGroupLessonId } },
              ],
            },
          ],
        }
      : {}),
  };
  // Overlapping group-lesson CONTAINERS (scheduled), excluding this one.
  const containerWhere = {
    companyId,
    status: "scheduled",
    startsAt: { lt: endsAt },
    endsAt: { gt: startsAt },
    ...(excludeGroupLessonId ? { id: { not: excludeGroupLessonId } } : {}),
  };
  const reserved = Array.from(new Set(vehicleIds.filter(Boolean)));

  // REG-585: ogni istruttore coinvolto dev'essere libero, principale o no.
  // Il nome nel messaggio evita il "quale dei tre?" quando sono in più.
  const involvedInstructorIds = Array.from(
    new Set([instructorId, ...coInstructorIds].filter(Boolean) as string[]),
  );
  for (const involvedId of involvedInstructorIds) {
    const [instrConflict, blockConflict, instrContainer] = await Promise.all([
      db.autoscuolaAppointment.findFirst({
        where: {
          ...baseWhere,
          OR: [{ instructorId: involvedId }, { coInstructors: { some: { instructorId: involvedId } } }],
        },
        select: { id: true },
      }),
      db.autoscuolaInstructorBlock.findFirst({
        where: { companyId, instructorId: involvedId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
        select: { id: true },
      }),
      db.autoscuolaGroupLesson.findFirst({
        where: {
          ...containerWhere,
          OR: [{ instructorId: involvedId }, { coInstructors: { some: { instructorId: involvedId } } }],
        },
        select: { id: true },
      }),
    ]);
    if (instrConflict || instrContainer || blockConflict) {
      const who =
        involvedInstructorIds.length > 1
          ? (
              await db.autoscuolaInstructor.findFirst({
                where: { id: involvedId, companyId },
                select: { name: true },
              })
            )?.name ?? "Un istruttore"
          : "L'istruttore";
      return blockConflict
        ? `${who} ha uno slot bloccato in quell'orario.`
        : `${who} ha già un impegno in quell'orario.`;
    }
  }
  if (reserved.length) {
    const vehicleConflict = await db.autoscuolaAppointment.findFirst({
      where: {
        ...baseWhere,
        OR: [
          { vehicleId: { in: reserved } },
          { appointmentVehicles: { some: { vehicleId: { in: reserved } } } },
        ],
      },
      select: { id: true },
    });
    if (vehicleConflict) return "Un veicolo è già impegnato in quell'orario.";
    const containerConflict = await db.autoscuolaGroupLesson.findFirst({
      where: {
        ...containerWhere,
        OR: [
          { vehicleId: { in: reserved } },
          { followVehicleId: { in: reserved } },
          { fleetVehicles: { some: { vehicleId: { in: reserved } } } },
        ],
      },
      select: { id: true },
    });
    if (containerConflict) return "Un veicolo è già impegnato in quell'orario.";
  }
  if (studentIds.length) {
    const studentConflicts = await db.autoscuolaAppointment.findMany({
      where: { ...baseWhere, studentId: { in: studentIds } },
      select: { studentId: true },
    });
    if (studentConflicts.length) {
      const count = new Set(studentConflicts.map((a) => a.studentId)).size;
      return `${count} ${count === 1 ? "allievo ha" : "allievi hanno"} già un impegno in quell'orario.`;
    }
  }
  return null;
}

// Creation is check-then-insert: two submits in flight together (double click
// racing across two requests, two tabs) can BOTH pass the pre-check and insert
// twin lessons — happened in prod (Robatto, 2026-06-18, twin 15-17 lessons 18s
// apart). Inside the create transaction we serialize per company with an
// advisory lock and re-run the overlap check: the second transaction waits for
// the first to commit, then its re-check sees the freshly created lesson.
async function lockAndRecheckGroupLessonOverlap(
  tx: Prisma.TransactionClient,
  args: {
    companyId: string;
    startsAt: Date;
    endsAt: Date;
    instructorId: string | null;
    vehicleIds: string[];
    studentIds: string[];
  },
): Promise<void> {
  // ::text — the lock function returns void, which Prisma can't deserialize.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('group-lesson-create'), hashtext(${args.companyId}))::text`;
  const raceErr = await findGroupLessonOverlap({ ...args, db: tx });
  if (raceErr) throw new Error(raceErr);
}

/** A fleet/follow vehicle as loaded for moto-group setup (FleetVehicle + name). */
type LoadedVehicle = FleetVehicle & { name: string };

// Loads and validates the moto fleet + shared follow car for a kind="moto" group
// lesson from the provided vehicle ids. Returns the validated context (vehicles
// with names, for display) or a human error message.
async function loadMotoGroupSetup({
  companyId,
  instructorId,
  vehicleIds,
  followVehicleId,
  followCarRules,
  capacity,
}: {
  companyId: string;
  /** When set, the fleet + follow car must all be accessible to this instructor. */
  instructorId: string | null;
  vehicleIds: string[];
  followVehicleId: string | null;
  followCarRules: FollowCarRules;
  capacity: number;
}): Promise<
  | { ok: true; fleet: LoadedVehicle[]; followVehicle: LoadedVehicle | null }
  | { ok: false; message: string }
> {
  const fleetIds = Array.from(new Set(vehicleIds));
  if (!fleetIds.length) {
    return { ok: false, message: MOTO_GROUP_SETUP_MESSAGES.empty_fleet };
  }
  const vehicleSelect = {
    id: true,
    name: true,
    licenseCategory: true,
    transmission: true,
    assignedInstructorId: true,
    poolMembers: { select: { instructorId: true } },
  } as const;
  const toAccess = (v: { assignedInstructorId: string | null; poolMembers: { instructorId: string }[] }) => ({
    assignedInstructorId: v.assignedInstructorId,
    poolInstructorIds: v.poolMembers.map((p) => p.instructorId),
  });

  const vehicles = await prisma.autoscuolaVehicle.findMany({
    where: { id: { in: fleetIds }, companyId, status: "active" },
    select: vehicleSelect,
  });
  if (vehicles.length !== fleetIds.length) {
    return { ok: false, message: "Una o più moto della flotta non sono valide o non disponibili." };
  }
  // An instructor may only build a fleet from vehicles they can use (exclusive
  // to them, or open / in a pool they belong to).
  if (instructorId) {
    const inaccessible = vehicles.some((v) => !instructorCanUseVehicle(toAccess(v), instructorId));
    if (inaccessible) {
      return { ok: false, message: "Una moto della flotta non è disponibile per questo istruttore." };
    }
  }

  let followVehicle: LoadedVehicle | null = null;
  if (followVehicleId) {
    const fc = await prisma.autoscuolaVehicle.findFirst({
      where: { id: followVehicleId, companyId, status: "active" },
      select: vehicleSelect,
    });
    if (!fc) return { ok: false, message: "Auto al seguito non trovata o non disponibile." };
    if (instructorId && !instructorCanUseVehicle(toAccess(fc), instructorId)) {
      return { ok: false, message: "L'auto al seguito non è disponibile per questo istruttore." };
    }
    followVehicle = { id: fc.id, name: fc.name, licenseCategory: fc.licenseCategory, transmission: fc.transmission };
  }

  const fleet: LoadedVehicle[] = vehicles.map((v) => ({
    id: v.id, name: v.name, licenseCategory: v.licenseCategory, transmission: v.transmission,
  }));
  const err = validateMotoGroupSetup({ fleet, followVehicle, followCarRules, capacity });
  if (err) return { ok: false, message: MOTO_GROUP_SETUP_MESSAGES[err] };
  return { ok: true, fleet, followVehicle };
}

// Motos already assigned to active participants of a moto group (so a newly
// added participant gets a still-free moto). Reads the primary join rows.
async function motosTakenByParticipants(
  tx: Prisma.TransactionClient,
  groupLessonId: string,
): Promise<Set<string>> {
  const rows = await tx.autoscuolaAppointment.findMany({
    where: { groupLessonId, status: { in: GROUP_LESSON_ACTIVE_STATUSES } },
    select: { vehicleId: true },
  });
  return new Set(rows.map((r) => r.vehicleId).filter((v): v is string => Boolean(v)));
}

/**
 * REG-585 — normalizza e valida gli istruttori AGGIUNTIVI di una guida di
 * gruppo o di un esame: via i duplicati, via il principale (sta già nella sua
 * colonna), e tutti devono esistere e non essere disattivati.
 */
async function resolveCoInstructorIds({
  companyId,
  instructorId,
  requested,
}: {
  companyId: string;
  instructorId: string | null;
  requested: string[] | undefined;
}): Promise<{ ok: true; ids: string[] } | { ok: false; message: string }> {
  const ids = Array.from(new Set((requested ?? []).filter((id) => id && id !== instructorId)));
  if (!ids.length) return { ok: true, ids: [] };
  if (!instructorId) {
    return { ok: false, message: "Scegli prima l'istruttore principale." };
  }
  const found = await prisma.autoscuolaInstructor.findMany({
    where: { id: { in: ids }, companyId, status: { not: "inactive" } },
    select: { id: true },
  });
  if (found.length !== ids.length) {
    return { ok: false, message: "Istruttore aggiuntivo non trovato." };
  }
  return { ok: true, ids };
}

/**
 * REG-585 — riallinea gli istruttori aggiuntivi dei POSTI di una guida di
 * gruppo a quelli del contenitore.
 *
 * Serve perché, appena c'è un iscritto, agenda e ore leggono le righe-posto e
 * non più il contenitore: senza questo il collega sparirebbe dalla sua colonna
 * e le ore tornerebbero a contare solo per il principale.
 */
async function syncGroupSeatCoInstructors(
  tx: Prisma.TransactionClient,
  groupLessonId: string,
  coInstructorIds: string[],
) {
  const seats = await tx.autoscuolaAppointment.findMany({
    where: { groupLessonId },
    select: { id: true },
  });
  if (!seats.length) return;
  const seatIds = seats.map((s) => s.id);
  await tx.autoscuolaAppointmentInstructor.deleteMany({
    where: { appointmentId: { in: seatIds } },
  });
  if (!coInstructorIds.length) return;
  await tx.autoscuolaAppointmentInstructor.createMany({
    data: seatIds.flatMap((appointmentId) =>
      coInstructorIds.map((instructorId) => ({ appointmentId, instructorId })),
    ),
    skipDuplicates: true,
  });
}

const createGroupLessonSchema = z.object({
  startsAt: z.string(),
  endsAt: z.string(),
  /** "standard" (one shared vehicle) | "moto" (a moto fleet + shared follow car). */
  kind: z.enum(["standard", "moto"]).optional(),
  vehicleId: z.string().uuid().optional().nullable(),
  /** Moto fleet (kind="moto"): the motos reserved for the lesson. */
  vehicleIds: z.array(z.string().uuid()).optional(),
  /** Shared follow car (kind="moto"), category B. */
  followVehicleId: z.string().uuid().optional().nullable(),
  /** Moto lesson type (kind="moto" only): "birilli" | "strada" | null. */
  motoLessonType: z.enum(MOTO_LESSON_TYPES).nullable().optional(),
  instructorId: z.string().uuid().optional().nullable(),
  /** REG-585: istruttori aggiuntivi sul container. Nessun tetto al numero. */
  coInstructorIds: z.array(z.string().uuid()).optional(),
  /**
   * Luogo di ritrovo (REG-409). Omesso → lo risolve il backend con la stessa
   * precedenza del campo "Luogo" della guida singola, così anche un client che
   * non lo manda (mobile) non finisce automaticamente in sede.
   */
  locationId: z.string().uuid().optional().nullable(),
  // Free choice by owner/instructor (12 = sanity ceiling). For moto groups the
  // participants may outnumber the fleet (they ride in turns).
  capacity: z.number().int().min(1).max(12).optional(),
  studentIds: z.array(z.string().uuid()).optional(),
  notes: z.string().optional(),
});

export async function createGroupLesson(
  input: z.infer<typeof createGroupLessonSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = createGroupLessonSchema.parse(input);
    const companyId = membership.companyId;

    const limits = await getCachedCompanyServiceLimits(companyId);
    if ((limits as Record<string, unknown>).groupLessonsEnabled !== true) {
      return { success: false as const, message: "Il modulo Guide di gruppo non è attivo." };
    }
    const vehiclesEnabled = (limits as Record<string, unknown>).vehiclesEnabled !== false;

    const startsAt = new Date(payload.startsAt);
    const endsAt = new Date(payload.endsAt);
    // REG-758: gli allievi messi nel gruppo dallo staff ricevono «guida fissata».
    const creationNotice = await creationNoticeFor({ companyId, type: "group_lesson", startsAt });
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      return { success: false as const, message: "Data non valida." };
    }
    if (endsAt <= startsAt) {
      return { success: false as const, message: "Orario non valido." };
    }

    const kind = payload.kind === "moto" ? "moto" : "standard";
    const followCarRules = parseFollowCarRulesFromLimits(limits as Record<string, unknown>);
    const studentIds = Array.from(new Set(payload.studentIds ?? []));

    // Resolve instructor (auto-assign self for instructors who didn't pick one).
    let instructorId: string | null = payload.instructorId ?? null;
    if (!instructorId && isInstructor(membership.autoscuolaRole)) {
      const self = await getOwnInstructorProfile(companyId, membership.userId);
      instructorId = self?.id ?? null;
    } else if (instructorId) {
      const instr = await prisma.autoscuolaInstructor.findFirst({
        where: { id: instructorId, companyId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!instr) return { success: false as const, message: "Istruttore non trovato." };
    }
    // A group lesson without an instructor must not exist: nobody would run it,
    // no conflict/overlap check would protect the slot.
    if (!instructorId) {
      return { success: false as const, message: "Seleziona l'istruttore della guida di gruppo." };
    }
    const coResolved = await resolveCoInstructorIds({
      companyId,
      instructorId,
      requested: payload.coInstructorIds,
    });
    if (!coResolved.ok) return { success: false as const, message: coResolved.message };
    const coInstructorIds = coResolved.ids;

    // Luogo di ritrovo (REG-409): quello scelto a mano se valido, altrimenti
    // risolto da patente e cambio della guida (REG-725) e dai default degli
    // allievi. Le categorie arrivano dal ramo (veicolo condiviso o flotta moto): l'auto al
    // seguito non entra mai nel calcolo, manderebbe ogni gruppo moto al luogo
    // della B.
    const resolveLessonLocation = async (
      licenseCategories: Array<
        { licenseCategory?: string | null; transmission?: string | null } | null | undefined
      >,
    ): Promise<{ ok: true; locationId: string | null } | { ok: false; message: string }> => {
      if (payload.locationId) {
        const loc = await prisma.autoscuolaLocation.findFirst({
          where: { id: payload.locationId, companyId, archivedAt: null },
          select: { id: true },
        });
        if (!loc) {
          return { ok: false, message: "Luogo non valido per questa autoscuola." };
        }
        return { ok: true, locationId: loc.id };
      }
      const resolved = await resolveGroupLessonLocation(prisma, {
        companyId,
        studentIds,
        licenseCategories,
      });
      // REG-725: scelta ambigua → il luogo lo deve scegliere lo staff.
      if (resolved.ambiguous) return { ok: false, message: LOCATION_REQUIRED_MESSAGE };
      return { ok: true, locationId: resolved.locationId };
    };

    const price = await getGroupLessonPrice({ companyId });
    const priceDecimal = new Prisma.Decimal(price.toFixed(2));
    const { penaltyCutoffAt, penaltyAmount } = await getGroupLessonPenaltySnapshot({
      companyId,
      startsAt,
      price,
    });

    // ---- MOTO group: a fleet of motos + one shared follow car, one moto auto-
    // assigned per participant (mixed categories allowed). -------------------
    if (kind === "moto") {
      if (!vehiclesEnabled) {
        return { success: false as const, message: "Le guide di gruppo moto richiedono il modulo Veicoli." };
      }
      const fleetIds = Array.from(new Set(payload.vehicleIds ?? []));
      const capacity = payload.capacity ?? fleetIds.length;
      const setup = await loadMotoGroupSetup({
        companyId,
        instructorId,
        vehicleIds: fleetIds,
        followVehicleId: payload.followVehicleId ?? null,
        followCarRules,
        capacity,
      });
      if (!setup.ok) return { success: false as const, message: setup.message };
      if (studentIds.length > capacity) {
        return { success: false as const, message: "Troppi allievi per la capienza scelta." };
      }

      const optInErr = await validateGroupLessonStudents({
        companyId,
        studentIds,
        vehicle: null,
        vehiclesEnabled,
        skipVehicleLicense: true,
      });
      if (optInErr) return { success: false as const, message: optInErr };

      // Auto-assign a distinct fleet moto to each pre-added student by license
      // (best-effort: with more students than motos the extras ride in turns).
      let assignments: Array<{ studentId: string; vehicleId: string | null }> = [];
      if (studentIds.length) {
        const members = await prisma.companyMember.findMany({
          where: { companyId, userId: { in: studentIds }, autoscuolaRole: "STUDENT" },
          select: { userId: true, licenseCategory: true, transmission: true },
        });
        const byId = new Map(members.map((m) => [m.userId, m]));
        const res = assignMotosToStudents({
          fleet: setup.fleet,
          students: studentIds.map((id) => ({
            studentId: id,
            license: {
              licenseCategory: byId.get(id)?.licenseCategory ?? null,
              transmission: byId.get(id)?.transmission ?? null,
            },
          })),
        });
        if (!res.ok) {
          return {
            success: false as const,
            message: "Un allievo non ha nessuna moto compatibile col suo percorso nella flotta.",
          };
        }
        assignments = res.assignments;
      }

      // Follow car: OPTIONAL at creation. When the rules require one and
      // students are pre-added (the lesson has riders from the start), assign
      // a free car now; otherwise it gets auto-assigned at the first enrolment.
      let motoFollowVehicleId = setup.followVehicle?.id ?? null;
      if (
        !motoFollowVehicleId &&
        studentIds.length > 0 &&
        groupMotoFollowCarRequired(followCarRules, setup.fleet.map((m) => m.licenseCategory))
      ) {
        const car = await findFreeGroupFollowCar({ companyId, instructorId, startsAt, endsAt });
        if (!car) return { success: false as const, message: NO_FREE_FOLLOW_CAR_MESSAGE };
        motoFollowVehicleId = car;
      }

      const reserved = [...setup.fleet.map((v) => v.id), motoFollowVehicleId].filter(
        (v): v is string => Boolean(v),
      );
      const overlapErr = await findGroupLessonOverlap({
        companyId,
        startsAt,
        endsAt,
        instructorId,
        coInstructorIds,
        vehicleIds: reserved,
        studentIds,
      });
      if (overlapErr) return { success: false as const, message: overlapErr };

      // La patente della guida viene dalla FLOTTA, non dall'auto al seguito.
      const motoLocation = await resolveLessonLocation(setup.fleet);
      if (!motoLocation.ok) return { success: false as const, message: motoLocation.message };
      const locationId = motoLocation.locationId;

      const groupLesson = await prisma.$transaction(async (tx) => {
        await lockAndRecheckGroupLessonOverlap(tx, {
          companyId,
          startsAt,
          endsAt,
          instructorId,
          vehicleIds: reserved,
          studentIds,
        });
        const gl = await tx.autoscuolaGroupLesson.create({
          data: {
            companyId,
            kind: "moto",
            instructorId,
            vehicleId: null,
            followVehicleId: motoFollowVehicleId,
            locationId,
            motoLessonType: payload.motoLessonType ?? null,
            startsAt,
            endsAt,
            capacity,
            status: "scheduled",
            priceAmount: priceDecimal,
            notes: payload.notes ?? null,
            createdByUserId: membership.userId,
            // REG-585: istruttori aggiuntivi del gruppo.
            ...(coInstructorIds.length
              ? { coInstructors: { create: coInstructorIds.map((instructorId) => ({ instructorId })) } }
              : {}),
            fleetVehicles: { create: setup.fleet.map((v) => ({ vehicleId: v.id })) },
          },
        });
        for (const a of assignments) {
          await tx.autoscuolaAppointment.create({
            data: {
              companyId,
              studentId: a.studentId,
              bookingSource: BOOKING_SOURCE.groupLesson,
              creationNotice,
              type: "group_lesson",
              startsAt,
              endsAt,
              status: "scheduled",
              instructorId,
              vehicleId: a.vehicleId,
              // Il luogo del container si copia su ogni posto: è da lì che
              // l'allievo lo vede (app e dettaglio guida leggono
              // AutoscuolaAppointment.location).
              locationId,
              notes: null,
              groupLessonId: gl.id,
              paymentRequired: true,
              paymentStatus: "pending",
              manualPaymentStatus: "unpaid",
              priceAmount: priceDecimal,
              penaltyAmount,
              penaltyCutoffAt,
              creditApplied: false,
              // The assigned moto is the participant's primary vehicle (none =
              // rides in turns). The shared follow car lives on the container.
              ...(a.vehicleId
                ? { appointmentVehicles: { create: [{ vehicleId: a.vehicleId, role: "primary" }] } }
                : {}),
              // REG-585: il posto porta gli stessi istruttori del container.
              // Senza questo la guida sparirebbe dalle colonne dei colleghi non
              // appena il primo allievo si iscrive (l'agenda, da li' in poi,
              // legge le righe-posto e non piu' il contenitore vuoto).
              ...(coInstructorIds.length
                ? { coInstructors: { create: coInstructorIds.map((id) => ({ instructorId: id })) } }
                : {}),
            },
          });
        }
        return gl;
      });

      await invalidateAgendaAndPaymentsCache(companyId);
      return {
        success: true as const,
        data: { groupLessonId: groupLesson.id, participants: assignments.length, capacity },
      };
    }

    // ---- STANDARD group: one shared vehicle for all participants. -----------
    const capacity = payload.capacity ?? 3;
    if (studentIds.length > capacity) {
      return { success: false as const, message: "Troppi allievi per la capienza scelta." };
    }

    // Resolve vehicle.
    let vehicle: GroupLessonVehicleInfo = null;
    if (payload.vehicleId) {
      const v = await prisma.autoscuolaVehicle.findFirst({
        where: { id: payload.vehicleId, companyId, status: "active" },
        select: { id: true, licenseCategory: true, transmission: true },
      });
      if (!v) return { success: false as const, message: "Veicolo non trovato." };
      // A standard group shares one CAR — motos belong to the kind="moto" flow.
      if (isMotoLicenseCategory(v.licenseCategory)) {
        return { success: false as const, message: "Per una guida di gruppo in moto usa la modalità Moto." };
      }
      vehicle = v;
    }
    const vehicleId = vehicle?.id ?? null;

    const studentErr = await validateGroupLessonStudents({
      companyId,
      studentIds,
      vehicle,
      vehiclesEnabled,
    });
    if (studentErr) return { success: false as const, message: studentErr };

    const overlapErr = await findGroupLessonOverlap({
      companyId,
      startsAt,
      endsAt,
      instructorId,
      coInstructorIds,
      vehicleIds: vehicleId ? [vehicleId] : [],
      studentIds,
    });
    if (overlapErr) return { success: false as const, message: overlapErr };

    const standardLocation = await resolveLessonLocation([vehicle]);
    if (!standardLocation.ok) {
      return { success: false as const, message: standardLocation.message };
    }
    const locationId = standardLocation.locationId;

    const groupLesson = await prisma.$transaction(async (tx) => {
      await lockAndRecheckGroupLessonOverlap(tx, {
        companyId,
        startsAt,
        endsAt,
        instructorId,
        vehicleIds: vehicleId ? [vehicleId] : [],
        studentIds,
      });
      const gl = await tx.autoscuolaGroupLesson.create({
        data: {
          companyId,
          instructorId,
          vehicleId,
          locationId,
          startsAt,
          endsAt,
          capacity,
          status: "scheduled",
          priceAmount: priceDecimal,
          notes: payload.notes ?? null,
          createdByUserId: membership.userId,
          // REG-585: istruttori aggiuntivi del gruppo.
          ...(coInstructorIds.length
            ? { coInstructors: { create: coInstructorIds.map((instructorId) => ({ instructorId })) } }
            : {}),
        },
      });
      if (studentIds.length) {
        await tx.autoscuolaAppointment.createMany({
          data: studentIds.map((studentId) => ({
            companyId,
            studentId,
            bookingSource: BOOKING_SOURCE.groupLesson,
            creationNotice,
            type: "group_lesson",
            startsAt,
            endsAt,
            status: "scheduled",
            instructorId,
            vehicleId,
            // Il luogo del container si copia su ogni posto: è da lì che
            // l'allievo lo vede (app e dettaglio guida leggono
            // AutoscuolaAppointment.location).
            locationId,
            // Per-student note: starts empty. The instructor writes an
            // individual note per participant (typically after the lesson) via
            // updateAutoscuolaAppointmentDetails — NOT copied from the container.
            notes: null,
            groupLessonId: gl.id,
            paymentRequired: true,
            paymentStatus: "pending",
            manualPaymentStatus: "unpaid",
            priceAmount: priceDecimal,
            penaltyAmount,
            penaltyCutoffAt,
            creditApplied: false,
          })),
        });
        // REG-585: i posti ereditano i co-istruttori del container. `createMany`
        // non restituisce gli id e non accetta nested create, quindi li
        // rileggiamo e scriviamo il collegamento in un colpo solo.
        if (coInstructorIds.length) {
          const seats = await tx.autoscuolaAppointment.findMany({
            where: { groupLessonId: gl.id },
            select: { id: true },
          });
          await tx.autoscuolaAppointmentInstructor.createMany({
            data: seats.flatMap((seat) =>
              coInstructorIds.map((id) => ({ appointmentId: seat.id, instructorId: id })),
            ),
            skipDuplicates: true,
          });
        }
      }
      return gl;
    });

    await invalidateAgendaAndPaymentsCache(companyId);
    return {
      success: true as const,
      data: { groupLessonId: groupLesson.id, participants: studentIds.length, capacity },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const addGroupLessonParticipantSchema = z.object({
  groupLessonId: z.string().uuid(),
  studentId: z.string().uuid(),
});

export async function addGroupLessonParticipant(
  input: z.infer<typeof addGroupLessonParticipantSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = addGroupLessonParticipantSchema.parse(input);
    const companyId = membership.companyId;

    const limits = await getCachedCompanyServiceLimits(companyId);
    const vehiclesEnabled = (limits as Record<string, unknown>).vehiclesEnabled !== false;

    const gl = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: payload.groupLessonId, companyId, status: "scheduled" },
      select: {
        id: true, startsAt: true, endsAt: true, capacity: true, instructorId: true,
        kind: true, priceAmount: true, notes: true, followVehicleId: true,
        locationId: true,
        // REG-585: servono per dare al nuovo posto gli stessi istruttori.
        coInstructors: { select: { instructorId: true } },
        vehicle: { select: { id: true, licenseCategory: true, transmission: true } },
        fleetVehicles: {
          select: { vehicle: { select: { id: true, licenseCategory: true, transmission: true } } },
        },
        _count: { select: { appointments: { where: { status: { in: GROUP_LESSON_ACTIVE_STATUSES } } } } },
      },
    });
    if (!gl) return { success: false as const, message: "Guida di gruppo non trovata." };
    if (!gl.endsAt) return { success: false as const, message: "Guida di gruppo senza orario." };
    if (gl._count.appointments >= gl.capacity) {
      return { success: false as const, message: "Posti esauriti." };
    }
    const isMoto = gl.kind === "moto";
    // REG-758: aggiunto dallo staff → «guida fissata» (chi entra da un invito no).
    const creationNotice = await creationNoticeFor({
      companyId,
      type: "group_lesson",
      startsAt: gl.startsAt,
    });

    const studentErr = await validateGroupLessonStudents({
      companyId,
      studentIds: [payload.studentId],
      vehicle: gl.vehicle ?? null,
      vehiclesEnabled,
      skipVehicleLicense: isMoto,
    });
    if (studentErr) return { success: false as const, message: studentErr };

    const overlapErr = await findGroupLessonOverlap({
      companyId,
      startsAt: gl.startsAt,
      endsAt: gl.endsAt,
      instructorId: null,
      vehicleIds: [],
      studentIds: [payload.studentId],
    });
    if (overlapErr) return { success: false as const, message: overlapErr };

    // Guard against a duplicate participant.
    const existing = await prisma.autoscuolaAppointment.findFirst({
      where: {
        groupLessonId: gl.id,
        studentId: payload.studentId,
        status: { in: GROUP_LESSON_ACTIVE_STATUSES },
      },
      select: { id: true },
    });
    if (existing) return { success: false as const, message: "Allievo già iscritto." };

    const { penaltyCutoffAt, penaltyAmount } = await getGroupLessonPenaltySnapshot({
      companyId,
      startsAt: gl.startsAt,
      price: Number(gl.priceAmount),
    });

    // For a moto group, the participant's license determines which fleet moto
    // they get; resolve and store it (a free, compatible moto must remain).
    const fleet: FleetVehicle[] = gl.fleetVehicles.map((f) => f.vehicle);
    let motoLicense = { licenseCategory: null as string | null, transmission: null as string | null };
    if (isMoto) {
      const member = await prisma.companyMember.findFirst({
        where: { companyId, userId: payload.studentId, autoscuolaRole: "STUDENT" },
        select: { licenseCategory: true, transmission: true },
      });
      motoLicense = {
        licenseCategory: member?.licenseCategory ?? null,
        transmission: member?.transmission ?? null,
      };

      // Lazy follow car: only for the FIRST rider of a car-less lesson. Once
      // the lesson has riders, a missing car means the staff explicitly
      // removed it ("Nessuna") — their choice wins, never re-assign.
      if (
        !gl.followVehicleId &&
        gl._count.appointments === 0 &&
        groupMotoFollowCarRequired(
          parseFollowCarRulesFromLimits(limits as Record<string, unknown>),
          fleet.map((m) => m.licenseCategory),
        )
      ) {
        const car = await findFreeGroupFollowCar({
          companyId,
          instructorId: gl.instructorId,
          startsAt: gl.startsAt,
          endsAt: gl.endsAt,
          excludeGroupLessonId: gl.id,
        });
        if (!car) return { success: false as const, message: NO_FREE_FOLLOW_CAR_MESSAGE };
        await prisma.autoscuolaGroupLesson.updateMany({
          where: { id: gl.id, followVehicleId: null },
          data: { followVehicleId: car },
        });
      }
    }

    try {
      await prisma.$transaction(async (tx) => {
        let assignedVehicleId: string | null = gl.vehicle?.id ?? null;
        if (isMoto) {
          // Serialize concurrent enrolments so the moto assignment is exact.
          await tx.$queryRaw`SELECT id FROM "AutoscuolaGroupLesson" WHERE id = ${gl.id}::uuid FOR UPDATE`;
          const filled = await tx.autoscuolaAppointment.count({
            where: { groupLessonId: gl.id, status: { in: GROUP_LESSON_ACTIVE_STATUSES } },
          });
          if (filled >= gl.capacity) throw new Error("Posti esauriti.");
          if (!eligibleForMotoGroup({ fleet, student: motoLicense })) {
            throw new Error("La patente dell'allievo non è compatibile con le moto della flotta.");
          }
          // Best-effort moto assignment: none free = the student rides in turns.
          const taken = await motosTakenByParticipants(tx, gl.id);
          assignedVehicleId = assignMotoForStudent({ fleet, takenVehicleIds: taken, student: motoLicense });
        }
        await tx.autoscuolaAppointment.create({
          data: {
            companyId,
            studentId: payload.studentId,
            bookingSource: BOOKING_SOURCE.groupLesson,
            creationNotice,
            type: "group_lesson",
            startsAt: gl.startsAt,
            endsAt: gl.endsAt,
            status: "scheduled",
            instructorId: gl.instructorId,
            vehicleId: assignedVehicleId,
            // Il posto eredita il luogo del container: chi si aggiunge dopo va
            // nello stesso posto degli altri (REG-409).
            locationId: gl.locationId,
            // Per-student note starts empty (see createGroupLesson) — the instructor
            // adds an individual note per participant, not the container note.
            notes: null,
            groupLessonId: gl.id,
            paymentRequired: true,
            paymentStatus: "pending",
            manualPaymentStatus: "unpaid",
            priceAmount: gl.priceAmount,
            penaltyAmount,
            penaltyCutoffAt,
            creditApplied: false,
            ...(isMoto && assignedVehicleId
              ? { appointmentVehicles: { create: [{ vehicleId: assignedVehicleId, role: "primary" }] } }
              : {}),
            // REG-585: stessi istruttori del container (vedi createGroupLesson).
            ...(gl.coInstructors.length
              ? {
                  coInstructors: {
                    create: gl.coInstructors.map((c) => ({ instructorId: c.instructorId })),
                  },
                }
              : {}),
          },
        });
      });
    } catch (txErr) {
      return { success: false as const, message: formatError(txErr) };
    }

    await invalidateAgendaAndPaymentsCache(companyId);
    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function removeGroupLessonParticipant(input: {
  groupLessonId: string;
  studentId: string;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }

    // Cerchiamo tra TUTTI gli stati "iscritto" (incl. finalizzati: assente /
    // completato / pending_review), non solo gli attivi: altrimenti rimuovere un
    // allievo già segnato "Assente" (no_show) dava "Partecipante non trovato".
    const appt = await prisma.autoscuolaAppointment.findFirst({
      where: {
        companyId: membership.companyId,
        groupLessonId: input.groupLessonId,
        studentId: input.studentId,
        type: "group_lesson",
        status: { in: GROUP_LESSON_ENROLLED_STATUSES },
      },
      select: { id: true, status: true },
    });
    if (!appt) return { success: false as const, message: "Partecipante non trovato." };

    // Partecipante ancora attivo (guida non conclusa) → cancellazione "ricca":
    // early = libera il posto & niente addebito, late/after-the-fact = resta "da
    // pagare" ed entra nell'inbox dei ritardi; libera il posto e ri-diffonde
    // l'invito se la guida è ancora futura.
    if (GROUP_LESSON_ACTIVE_STATUSES.includes(appt.status)) {
      return await cancelGroupLessonParticipantAppointment({
        companyId: membership.companyId,
        appointmentId: appt.id,
        actorUserId: membership.userId,
      });
    }

    // Partecipante già finalizzato (assente / completato / da confermare):
    // rimuoverlo = toglierlo dal roster della guida ormai passata. Nessun posto da
    // liberare né invito da ri-diffondere; azzeriamo l'eventuale addebito residuo
    // (es. la tariffa da no_show), perché la rimozione equivale a un "annulla".
    await prisma.autoscuolaAppointment.update({
      where: { id: appt.id },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelledByUserId: membership.userId,
        cancellationKind: "manual_cancel",
        paymentRequired: false,
        paymentStatus: "not_required",
        manualPaymentStatus: null,
      },
    });
    syncLateAfterChange(membership.companyId);
    return { success: true as const, message: "Allievo rimosso." };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function cancelGroupLesson(groupLessonId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }

    const gl = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: groupLessonId, companyId: membership.companyId },
      select: { id: true },
    });
    if (!gl) return { success: false as const, message: "Guida di gruppo non trovata." };

    await prisma.$transaction([
      prisma.autoscuolaAppointment.updateMany({
        // Annullare la guida = cancellare OGNI posto, inclusi i finalizzati
        // (completed / no_show), non solo gli attivi/pending_review. Se lasciassimo
        // i completed/no_show, l'agenda continuerebbe a derivare la card da quegli
        // appuntamenti e la guida "rimarrebbe lì" (bug sulle guide passate). Un
        // annullamento rende la guida nulla per tutti (billing azzerato sotto).
        where: {
          groupLessonId: gl.id,
          status: { not: "cancelled" },
        },
        data: {
          status: "cancelled",
          cancelledAt: new Date(),
          cancelledByUserId: membership.userId,
          paymentRequired: false,
          paymentStatus: "not_required",
          manualPaymentStatus: null,
        },
      }),
      prisma.autoscuolaGroupLessonInvite.updateMany({
        where: { groupLessonId: gl.id, status: "broadcasted" },
        data: { status: "cancelled" },
      }),
      prisma.autoscuolaGroupLesson.update({
        where: { id: gl.id },
        data: { status: "cancelled" },
      }),
    ]);

    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function getGroupLessonsForAgenda(input?: {
  from?: string | null;
  to?: string | null;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const from = input?.from ? new Date(input.from) : null;
    const to = input?.to ? new Date(input.to) : null;

    const lessons = await prisma.autoscuolaGroupLesson.findMany({
      where: {
        companyId,
        status: { not: "cancelled" },
        ...(from || to
          ? { startsAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
          : {}),
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        capacity: true,
        status: true,
        kind: true,
        motoLessonType: true,
        priceAmount: true,
        notes: true,
        instructorId: true,
        instructor: { select: { id: true, name: true } },
        vehicle: { select: { id: true, name: true, licenseCategory: true, transmission: true } },
        followVehicle: { select: { id: true, name: true } },
        fleetVehicles: {
          select: { vehicle: { select: { id: true, name: true, licenseCategory: true, transmission: true } } },
        },
        appointments: {
          where: { status: { in: GROUP_LESSON_ENROLLED_STATUSES } },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            studentId: true,
            student: { select: { name: true } },
            vehicle: { select: { id: true, name: true, licenseCategory: true } },
          },
        },
      },
      orderBy: { startsAt: "asc" },
      take: 500,
    });

    return {
      success: true as const,
      data: lessons.map((l) => ({
        id: l.id,
        startsAt: l.startsAt.toISOString(),
        endsAt: l.endsAt ? l.endsAt.toISOString() : null,
        capacity: l.capacity,
        status: l.status,
        kind: l.kind,
        motoLessonType: l.motoLessonType,
        priceAmount: Number(l.priceAmount),
        notes: l.notes,
        instructorId: l.instructorId,
        instructorName: l.instructor?.name ?? null,
        vehicleId: l.vehicle?.id ?? null,
        vehicleName: l.vehicle?.name ?? null,
        licenseCategory: l.vehicle?.licenseCategory ?? null,
        transmission: l.vehicle?.transmission ?? null,
        followVehicleId: l.followVehicle?.id ?? null,
        followVehicleName: l.followVehicle?.name ?? null,
        fleet: l.fleetVehicles.map((f) => ({
          id: f.vehicle.id,
          name: f.vehicle.name,
          licenseCategory: f.vehicle.licenseCategory,
          transmission: f.vehicle.transmission,
        })),
        filledSeats: l.appointments.length,
        openSeats: Math.max(0, l.capacity - l.appointments.length),
        participants: l.appointments.map((a) => ({
          appointmentId: a.id,
          // Non-null: group-lesson seats always have a student.
          studentId: a.studentId!,
          studentName: a.student?.name ?? null,
          vehicleId: a.vehicle?.id ?? null,
          vehicleName: a.vehicle?.name ?? null,
          licenseCategory: a.vehicle?.licenseCategory ?? null,
        })),
      })),
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// Single group lesson (for the web management dialog).
export async function getGroupLesson(groupLessonId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const l = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: groupLessonId, companyId: membership.companyId },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        capacity: true,
        status: true,
        kind: true,
        motoLessonType: true,
        priceAmount: true,
        notes: true,
        instructorId: true,
        instructor: { select: { id: true, name: true } },
        // REG-585: i colleghi che la portano insieme al principale.
        coInstructors: { select: { instructor: { select: { id: true, name: true } } } },
        vehicle: { select: { id: true, name: true, licenseCategory: true, transmission: true } },
        followVehicle: { select: { id: true, name: true } },
        fleetVehicles: {
          select: { vehicle: { select: { id: true, name: true, licenseCategory: true, transmission: true } } },
        },
        appointments: {
          where: { status: { in: GROUP_LESSON_ENROLLED_STATUSES } },
          // Stable enrolment order so the roster never reshuffles when a seat's
          // presence changes (Postgres has no implicit order without this).
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            studentId: true,
            status: true,
            notes: true,
            outcomeByUserId: true,
            outcomeAt: true,
            student: { select: { name: true } },
            vehicle: { select: { id: true, name: true, licenseCategory: true } },
          },
        },
      },
    });
    if (!l) return { success: false as const, message: "Guida di gruppo non trovata." };

    // Students may only read a lesson they are enrolled in, and never see the
    // other participants' identities — they get anonymous seats (count only).
    const isStaff =
      membership.role === "admin" ||
      isOwner(membership.autoscuolaRole) ||
      isInstructor(membership.autoscuolaRole);
    if (!isStaff) {
      const enrolled = l.appointments.some((a) => a.studentId === membership.userId);
      if (!enrolled) {
        return { success: false as const, message: "Guida di gruppo non trovata." };
      }
    }

    // REG-636 — the license each participant pursues, so the staff's moto
    // picker offers only compatible fleet motos. Staff-only (moto groups).
    const studentLicenses = new Map<string, { licenseCategory: string | null; transmission: string | null }>();
    if (isStaff && l.kind === "moto" && l.appointments.length) {
      const members = await prisma.companyMember.findMany({
        where: {
          companyId: membership.companyId,
          autoscuolaRole: "STUDENT",
          userId: { in: l.appointments.map((a) => a.studentId).filter((id): id is string => Boolean(id)) },
        },
        select: { userId: true, licenseCategory: true, transmission: true },
      });
      for (const m of members) {
        studentLicenses.set(m.userId, { licenseCategory: m.licenseCategory, transmission: m.transmission });
      }
    }

    // REG-833 — chi può segnare le presenze, con la stessa regola di
    // `setGroupLessonSeatOutcome`: titolare/admin sempre, l'istruttore solo sulle
    // guide sue o di cui è collega. Così l'interfaccia non propone ciò che il
    // server rifiuterebbe.
    let canEditAttendance = isStaff;
    if (isStaff && isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
      const ownInstructorId = await resolveOwnInstructorId(membership.companyId, membership.userId);
      canEditAttendance =
        !!ownInstructorId &&
        (l.instructorId === ownInstructorId ||
          l.coInstructors.some((row) => row.instructor.id === ownInstructorId));
    }

    // Pagellino e «chi ha segnato la presenza» di ogni posto, solo allo staff
    // come nella lista guide (REG-830): una query sulle valutazioni di tutti i
    // posti, raggruppata in memoria, e una risoluzione dei nomi per tutti.
    const seatIds = l.appointments.map((a) => a.id);
    const [seatEvaluations, outcomeNames] =
      isStaff && seatIds.length
        ? await Promise.all([
            prisma.autoscuolaAppointmentEvaluation
              .findMany({
                where: { appointmentId: { in: seatIds } },
                select: {
                  appointmentId: true,
                  score: true,
                  notApplicable: true,
                  item: { select: { scaleMax: true } },
                },
              })
              .then(groupSeatEvaluations),
            staffDisplayNames(membership.companyId, l.appointments.map((a) => a.outcomeByUserId)),
          ])
        : [new Map<string, SeatEvaluation>(), new Map<string, string>()];

    return {
      success: true as const,
      data: {
        id: l.id,
        canEditAttendance,
        startsAt: l.startsAt.toISOString(),
        endsAt: l.endsAt ? l.endsAt.toISOString() : null,
        capacity: l.capacity,
        status: l.status,
        priceAmount: Number(l.priceAmount),
        notes: l.notes,
        instructorId: l.instructorId,
        instructorName: l.instructor?.name ?? null,
        coInstructors: l.coInstructors.map((row) => row.instructor),
        kind: l.kind,
        motoLessonType: l.motoLessonType,
        vehicleId: l.vehicle?.id ?? null,
        vehicleName: l.vehicle?.name ?? null,
        licenseCategory: l.vehicle?.licenseCategory ?? null,
        transmission: l.vehicle?.transmission ?? null,
        followVehicleId: l.followVehicle?.id ?? null,
        followVehicleName: l.followVehicle?.name ?? null,
        fleet: l.fleetVehicles.map((f) => ({
          id: f.vehicle.id,
          name: f.vehicle.name,
          licenseCategory: f.vehicle.licenseCategory,
          transmission: f.vehicle.transmission,
        })),
        filledSeats: l.appointments.length,
        openSeats: Math.max(0, l.capacity - l.appointments.length),
        participants: l.appointments.map((a) => {
          const isSelf = a.studentId === membership.userId;
          if (!isStaff && !isSelf) {
            // Anonymous seat: keep the slot for the count, hide the identity.
            return {
              appointmentId: "",
              studentId: "",
              studentName: null,
              attendance: "pending" as GroupLessonAttendance,
              notes: null,
              vehicleId: null,
              vehicleName: null,
              licenseCategory: null,
              studentLicenseCategory: null,
              studentTransmission: null,
              evaluation: null,
              outcomeBy: null,
              outcomeAt: null,
            };
          }
          return {
            appointmentId: a.id,
            // Non-null: group-lesson seats always have a student (studentless
            // placeholders exist only for exams).
            studentId: a.studentId!,
            studentName: isStaff ? a.student?.name ?? null : null,
            // Present/absent outcome of this seat, so the staff roster can show
            // and correct it. "pending" = past-but-unreviewed (pending_review) or
            // still upcoming.
            attendance: groupLessonAttendance(a.status),
            // Per-student note lives on the seat appointment (edited via
            // updateAutoscuolaAppointmentDetails). Surfaced to staff and to the
            // student's own seat for the instructor roster UI.
            notes: a.notes ?? null,
            // Assigned moto (kind="moto"); the shared follow car is on the group.
            vehicleId: a.vehicle?.id ?? null,
            vehicleName: a.vehicle?.name ?? null,
            licenseCategory: a.vehicle?.licenseCategory ?? null,
            // REG-636 — the student's own license (staff, moto groups only).
            studentLicenseCategory: studentLicenses.get(a.studentId!)?.licenseCategory ?? null,
            studentTransmission: studentLicenses.get(a.studentId!)?.transmission ?? null,
            // Riepilogo del pagellino del posto (null se non compilato) e chi
            // ha segnato la presenza: solo allo staff.
            evaluation: seatEvaluations.get(a.id) ?? null,
            ...(isStaff
              ? seatOutcomeFields(a, outcomeNames)
              : { outcomeBy: null, outcomeAt: null }),
          };
        }),
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// REG-636 — change the moto of ONE participant of a moto group lesson.
//
// The staff picks any fleet moto serving the student's license, or rotation
// (`vehicleId: null`). A moto already held by a sibling is a SWAP: the sibling
// takes the mover's moto if their license allows it, otherwise goes to
// rotation. The client previews the swap with the same pure `planMotoChange`
// and must echo `swapWithAppointmentId`; the server recomputes the plan under
// the group row lock and refuses if it no longer matches (someone else changed
// the roster in between). No notification: the student just sees the new moto.
// ---------------------------------------------------------------------------

const setGroupLessonParticipantMotoSchema = z.object({
  groupLessonId: z.string().uuid(),
  appointmentId: z.string().uuid(),
  vehicleId: z.string().uuid().nullable(),
  swapWithAppointmentId: z.string().uuid().nullable().optional(),
});

/** Rewrite a seat's moto: `vehicleId` + its single role="primary" join row. */
async function setSeatMoto(
  tx: Prisma.TransactionClient,
  appointmentId: string,
  vehicleId: string | null,
) {
  await tx.autoscuolaAppointment.update({ where: { id: appointmentId }, data: { vehicleId } });
  await tx.autoscuolaAppointmentVehicle.deleteMany({ where: { appointmentId, role: "primary" } });
  if (vehicleId) {
    await tx.autoscuolaAppointmentVehicle.create({ data: { appointmentId, vehicleId, role: "primary" } });
  }
}

export async function setGroupLessonParticipantMoto(
  input: z.infer<typeof setGroupLessonParticipantMotoSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = setGroupLessonParticipantMotoSchema.parse(input);
    const companyId = membership.companyId;

    const isStaff =
      membership.role === "admin" ||
      isOwner(membership.autoscuolaRole) ||
      isInstructor(membership.autoscuolaRole);
    if (!isStaff) return { success: false as const, message: "Operazione non consentita." };

    const gl = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: payload.groupLessonId, companyId },
      select: {
        id: true, kind: true, status: true, instructorId: true,
        coInstructors: { select: { instructorId: true } },
        fleetVehicles: {
          select: { vehicle: { select: { id: true, licenseCategory: true, transmission: true } } },
        },
      },
    });
    if (!gl) return { success: false as const, message: "Guida di gruppo non trovata." };
    if (gl.kind !== "moto") {
      return { success: false as const, message: "La moto si sceglie solo nelle guide di gruppo moto." };
    }
    if (gl.status !== "scheduled") {
      return { success: false as const, message: "La guida di gruppo è stata annullata." };
    }

    // An instructor (non-admin) may only touch their own (or co-led) lessons.
    if (isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
      const ownInstructorId = await resolveOwnInstructorId(companyId, membership.userId);
      const involved =
        !!ownInstructorId &&
        (gl.instructorId === ownInstructorId ||
          gl.coInstructors.some((c) => c.instructorId === ownInstructorId));
      if (!involved) {
        return { success: false as const, message: "Puoi modificare solo le tue guide." };
      }
    }

    const fleet: FleetVehicle[] = gl.fleetVehicles.map((f) => f.vehicle);

    try {
      await prisma.$transaction(async (tx) => {
        // Same lock as enrolment: the roster's moto map can't move under us.
        await tx.$queryRaw`SELECT id FROM "AutoscuolaGroupLesson" WHERE id = ${gl.id}::uuid FOR UPDATE`;
        const seatRows = await tx.autoscuolaAppointment.findMany({
          where: { groupLessonId: gl.id, status: { in: GROUP_LESSON_ENROLLED_STATUSES } },
          select: { id: true, studentId: true, vehicleId: true },
        });
        const members = await tx.companyMember.findMany({
          where: {
            companyId,
            autoscuolaRole: "STUDENT",
            userId: { in: seatRows.map((s) => s.studentId).filter((id): id is string => Boolean(id)) },
          },
          select: { userId: true, licenseCategory: true, transmission: true },
        });
        const licenseByStudent = new Map(members.map((m) => [m.userId, m]));
        const seats: MotoSeat[] = seatRows.map((s) => {
          const m = s.studentId ? licenseByStudent.get(s.studentId) : undefined;
          return {
            appointmentId: s.id,
            vehicleId: s.vehicleId,
            license: { licenseCategory: m?.licenseCategory ?? null, transmission: m?.transmission ?? null },
          };
        });

        const plan = planMotoChange({
          fleet,
          seats,
          appointmentId: payload.appointmentId,
          vehicleId: payload.vehicleId,
        });
        if (!plan.ok) throw new Error(MOTO_CHANGE_MESSAGES[plan.reason]);
        if (plan.kind === "noop") return;
        if (plan.kind === "swap") {
          if (!payload.swapWithAppointmentId) {
            throw new Error("La moto è già assegnata a un altro allievo: conferma lo scambio.");
          }
          if (payload.swapWithAppointmentId !== plan.otherAppointmentId) {
            throw new Error("Nel frattempo le moto sono cambiate: ricarica e riprova.");
          }
          await setSeatMoto(tx, plan.otherAppointmentId, plan.otherNextVehicleId);
        }
        // A moto the client saw as taken but that is free by now is simply
        // assigned: nobody else is affected.
        await setSeatMoto(tx, payload.appointmentId, payload.vehicleId);
      });
    } catch (txErr) {
      return { success: false as const, message: formatError(txErr) };
    }

    await invalidateAgendaAndPaymentsCache(companyId);
    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Group-lesson attendance (present / absent) — per seat + bulk "tutti presenti".
//
// A group-lesson seat is a plain AutoscuolaAppointment. We deliberately do NOT
// route this through updateAutoscuolaAppointmentStatus: that path demands a
// valid lesson TYPE, applies lesson credits and runs settlement — all wrong for
// a group seat (flat "da pagare", creditApplied=false). Presence here is a pure
// record-keeping toggle: it does NOT change billing (the seat stays "da pagare"
// regardless), it only moves the seat out of "Da confermare".
// ---------------------------------------------------------------------------

// Present = checked_in while the lesson is still running, auto-completed once it
// has ended (mirrors updateAutoscuolaAppointmentStatus). Group reviews happen
// after the fact, so in practice this is always "completed".
function groupLessonPresentStatus(startsAt: Date, endsAt: Date | null): string {
  const endTime = endsAt ?? new Date(startsAt.getTime() + 60 * 60 * 1000);
  return new Date() >= endTime ? "completed" : "checked_in";
}

async function resolveOwnInstructorId(companyId: string, userId: string) {
  const own = await prisma.autoscuolaInstructor.findFirst({
    where: { companyId, userId, status: { not: "inactive" } },
    select: { id: true },
  });
  return own?.id ?? null;
}

const groupLessonSeatOutcomeSchema = z.object({
  appointmentId: z.string().uuid(),
  outcome: z.enum(["present", "absent"]),
});

/** Mark a single group-lesson participant present or absent. */
export async function setGroupLessonSeatOutcome(
  input: z.infer<typeof groupLessonSeatOutcomeSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const { appointmentId, outcome } = groupLessonSeatOutcomeSchema.parse(input);

    const isStaff =
      membership.role === "admin" ||
      isOwner(membership.autoscuolaRole) ||
      isInstructor(membership.autoscuolaRole);
    if (!isStaff) return { success: false as const, message: "Non autorizzato." };

    const appt = await prisma.autoscuolaAppointment.findFirst({
      where: {
        id: appointmentId,
        companyId: membership.companyId,
        type: "group_lesson",
        groupLessonId: { not: null },
      },
      select: {
        id: true, status: true, startsAt: true, endsAt: true, instructorId: true,
        // REG-585: anche i colleghi possono segnare le presenze.
        coInstructors: { select: { instructorId: true } },
      },
    });
    if (!appt) return { success: false as const, message: "Partecipante non trovato." };
    if (normalizeStatus(appt.status) === "cancelled") {
      return { success: false as const, message: "Il posto è stato annullato." };
    }

    // An instructor (non-admin) may only review their own lessons.
    if (isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
      const ownInstructorId = await resolveOwnInstructorId(membership.companyId, membership.userId);
      const involved =
        !!ownInstructorId &&
        (appt.instructorId === ownInstructorId ||
          appt.coInstructors.some((c) => c.instructorId === ownInstructorId));
      if (!involved) {
        return { success: false as const, message: "Puoi aggiornare solo le tue guide." };
      }
    }

    const nextStatus =
      outcome === "absent" ? "no_show" : groupLessonPresentStatus(appt.startsAt, appt.endsAt);

    await prisma.autoscuolaAppointment.update({
      where: { id: appt.id, companyId: membership.companyId },
      data: { status: nextStatus },
    });
    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/**
 * Mark present, in one go, every group-lesson seat that has NO outcome yet
 * (REG-980): a seat already «Assente» (or «Presente») is left untouched, and the
 * action is refused before the lesson has started.
 */
export async function markGroupLessonAllPresent(input: { groupLessonId: string }) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const groupLessonId = z.string().uuid().parse(input.groupLessonId);

    const isStaff =
      membership.role === "admin" ||
      isOwner(membership.autoscuolaRole) ||
      isInstructor(membership.autoscuolaRole);
    if (!isStaff) return { success: false as const, message: "Non autorizzato." };

    const gl = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: groupLessonId, companyId: membership.companyId },
      select: {
        id: true, startsAt: true, endsAt: true, instructorId: true,
        // REG-585: anche i colleghi possono segnare le presenze.
        coInstructors: { select: { instructorId: true } },
      },
    });
    if (!gl) return { success: false as const, message: "Guida di gruppo non trovata." };

    if (isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
      const ownInstructorId = await resolveOwnInstructorId(membership.companyId, membership.userId);
      const involved =
        !!ownInstructorId &&
        (gl.instructorId === ownInstructorId ||
          gl.coInstructors.some((c) => c.instructorId === ownInstructorId));
      if (!involved) {
        return { success: false as const, message: "Puoi aggiornare solo le tue guide." };
      }
    }

    // REG-980: le presenze si segnano solo a guida iniziata o finita.
    if (new Date() < gl.startsAt) {
      return {
        success: false as const,
        message: "La guida non è ancora iniziata: potrai segnare le presenze da quando comincia.",
      };
    }

    const presentStatus = groupLessonPresentStatus(gl.startsAt, gl.endsAt);
    // Solo i posti ancora senza esito (attendance «pending»): mai sovrascrivere
    // chi è già Assente (no_show) o Presente (checked_in/completed).
    const { count } = await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId: membership.companyId,
        groupLessonId: gl.id,
        type: "group_lesson",
        status: { in: GROUP_LESSON_NO_OUTCOME_STATUSES },
      },
      data: { status: presentStatus },
    });
    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return { success: true as const, updated: count };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const updateGroupLessonSchema = z.object({
  groupLessonId: z.string().uuid(),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  instructorId: z.string().uuid().nullable().optional(),
  /** REG-585: istruttori aggiuntivi. Assente = non toccarli; [] = toglili tutti. */
  coInstructorIds: z.array(z.string().uuid()).optional(),
  vehicleId: z.string().uuid().nullable().optional(),
  /** Moto group: replace the moto fleet (must still cover assigned participants). */
  vehicleIds: z.array(z.string().uuid()).optional(),
  /** Moto group: change the shared follow car (null clears, if not required). */
  followVehicleId: z.string().uuid().nullable().optional(),
  /** Moto group: change the lesson type ("birilli" | "strada" | null). */
  motoLessonType: z.enum(MOTO_LESSON_TYPES).nullable().optional(),
  /** Max participants (free, ≤12) — cannot drop below the current enrolled count. */
  capacity: z.number().int().min(1).max(12).optional(),
  /** Instructor operational notes on the group lesson container (null clears). */
  notes: z.string().max(2000).nullable().optional(),
});

// Edit a group lesson and CASCADE the change to every participant appointment
// (move the whole group, or change instructor/vehicle for all). License + overlap
// validated against the new values (excluding this lesson's own rows).
export async function updateGroupLesson(
  input: z.infer<typeof updateGroupLessonSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = updateGroupLessonSchema.parse(input);
    const companyId = membership.companyId;

    const gl = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: payload.groupLessonId, companyId, status: "scheduled" },
      select: {
        id: true, startsAt: true, endsAt: true, capacity: true,
        kind: true, instructorId: true, vehicleId: true, followVehicleId: true,
        // REG-585: servono per ricontrollarli contro il nuovo orario quando il
        // chiamante non li tocca.
        coInstructors: { select: { instructorId: true } },
        fleetVehicles: { select: { vehicleId: true } },
        appointments: {
          where: { status: { in: GROUP_LESSON_ACTIVE_STATUSES } },
          select: { studentId: true, vehicleId: true },
        },
      },
    });
    if (!gl) return { success: false as const, message: "Guida di gruppo non trovata." };

    const startsAt = payload.startsAt ? new Date(payload.startsAt) : gl.startsAt;
    const endsAt = payload.endsAt ? new Date(payload.endsAt) : gl.endsAt;
    if (Number.isNaN(startsAt.getTime()) || !endsAt || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
      return { success: false as const, message: "Orario non valido." };
    }
    const instructorId = payload.instructorId !== undefined ? payload.instructorId : gl.instructorId;
    // A group lesson must always have an instructor (same rule as creation).
    if (!instructorId) {
      return { success: false as const, message: "Seleziona l'istruttore della guida di gruppo." };
    }
    {
      const instr = await prisma.autoscuolaInstructor.findFirst({
        where: { id: instructorId, companyId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!instr) return { success: false as const, message: "Istruttore non trovato." };
    }
    // REG-585: `undefined` = il chiamante non li sta toccando → si tengono
    // quelli già sul container, che vanno comunque ricontrollati contro il
    // nuovo orario.
    const coResolved = await resolveCoInstructorIds({
      companyId,
      instructorId,
      requested:
        payload.coInstructorIds ?? gl.coInstructors.map((row) => row.instructorId),
    });
    if (!coResolved.ok) return { success: false as const, message: coResolved.message };
    const coInstructorIds = coResolved.ids;
    // Il join va riscritto anche quando il chiamante NON passa
    // `coInstructorIds`: se il nuovo principale era uno dei colleghi,
    // `resolveCoInstructorIds` lo toglie dalla lista, ma senza questo controllo
    // resterebbe nel join e comparirebbe due volte ("Luca + Luca"). Capita dal
    // mobile, che cambia l'istruttore mandando il solo `instructorId`.
    const currentCoIds = gl.coInstructors.map((row) => row.instructorId);
    const coInstructorsChanged =
      payload.coInstructorIds !== undefined ||
      currentCoIds.length !== coInstructorIds.length ||
      currentCoIds.some((id) => !coInstructorIds.includes(id));

    // Group-lesson seats always carry a student (only exam placeholders are
    // studentless); filter narrows the type without changing runtime behavior.
    const studentIds = gl.appointments.map((a) => a.studentId).filter((id): id is string => id != null);

    // Capacity change: never below the current enrolled count.
    if (payload.capacity !== undefined && payload.capacity < studentIds.length) {
      return {
        success: false as const,
        message: `La capienza non può essere inferiore agli iscritti attuali (${studentIds.length}).`,
      };
    }

    const limits = await getCachedCompanyServiceLimits(companyId);
    const vehiclesEnabled = (limits as Record<string, unknown>).vehiclesEnabled !== false;
    const followCarRules = parseFollowCarRulesFromLimits(limits as Record<string, unknown>);
    // Notes live on the container only (participant appointments keep their own
    // per-student notes); empty string clears them.
    const notes =
      payload.notes !== undefined ? payload.notes?.trim() || null : undefined;

    // ---- MOTO group: edit fleet / follow car / capacity; the fleet must still
    // cover every assigned moto, and participants keep their own moto (no
    // vehicle cascade). -------------------------------------------------------
    if (gl.kind === "moto") {
      const currentFleetIds = gl.fleetVehicles.map((f) => f.vehicleId);
      const newFleetIds =
        payload.vehicleIds !== undefined ? Array.from(new Set(payload.vehicleIds)) : currentFleetIds;
      const newFleetSet = new Set(newFleetIds);
      const followVehicleId =
        payload.followVehicleId !== undefined ? payload.followVehicleId : gl.followVehicleId;
      const capacity = payload.capacity !== undefined ? payload.capacity : gl.capacity;

      // A moto in use by a participant cannot be dropped from the fleet.
      const assignedMotos = gl.appointments
        .map((a) => a.vehicleId)
        .filter((v): v is string => Boolean(v));
      for (const m of assignedMotos) {
        if (!newFleetSet.has(m)) {
          return {
            success: false as const,
            message: "Una moto assegnata a un partecipante non può essere rimossa dalla flotta.",
          };
        }
      }

      const setup = await loadMotoGroupSetup({
        companyId,
        instructorId,
        vehicleIds: newFleetIds,
        followVehicleId,
        followCarRules,
        capacity,
      });
      if (!setup.ok) return { success: false as const, message: setup.message };

      // Follow car: the staff's explicit choice ALWAYS wins here — clearing it
      // ("Nessuna") persists and is never re-assigned (2026-07-06). The lazy
      // auto-assignment only happens at the FIRST enrolment of a car-less
      // lesson (see addGroupLessonParticipant / respondGroupLessonInvite).

      const reserved = [...newFleetIds, followVehicleId].filter((v): v is string => Boolean(v));
      const overlapErr = await findGroupLessonOverlap({
        companyId, startsAt, endsAt, instructorId, coInstructorIds, vehicleIds: reserved, studentIds,
        excludeGroupLessonId: gl.id,
      });
      if (overlapErr) return { success: false as const, message: overlapErr };

      await prisma.$transaction(async (tx) => {
        await tx.autoscuolaGroupLesson.update({
          where: { id: gl.id },
          data: {
            startsAt, endsAt, instructorId, vehicleId: null, followVehicleId,
            ...(payload.capacity !== undefined ? { capacity } : {}),
            ...(notes !== undefined ? { notes } : {}),
            ...(payload.motoLessonType !== undefined ? { motoLessonType: payload.motoLessonType } : {}),
            // REG-585: riscrivi il join se il chiamante li tocca, o se il nuovo
            // principale era uno di loro (vedi coInstructorsChanged).
            ...(coInstructorsChanged
              ? {
                  coInstructors: {
                    deleteMany: {},
                    ...(coInstructorIds.length
                      ? { create: coInstructorIds.map((instructorId) => ({ instructorId })) }
                      : {}),
                  },
                }
              : {}),
          },
        });
        if (coInstructorsChanged) {
          await syncGroupSeatCoInstructors(tx, gl.id, coInstructorIds);
        }
        if (payload.vehicleIds !== undefined) {
          const toRemove = currentFleetIds.filter((id) => !newFleetSet.has(id));
          const toAdd = newFleetIds.filter((id) => !currentFleetIds.includes(id));
          if (toRemove.length) {
            await tx.autoscuolaGroupLessonVehicle.deleteMany({
              where: { groupLessonId: gl.id, vehicleId: { in: toRemove } },
            });
          }
          if (toAdd.length) {
            await tx.autoscuolaGroupLessonVehicle.createMany({
              data: toAdd.map((vehicleId) => ({ groupLessonId: gl.id, vehicleId })),
            });
          }
        }
        // Cascade time/instructor only — each participant keeps its own moto.
        // ENROLLED (non solo ACTIVE): così anche i posti finalizzati di una guida
        // passata (pending_review/completed/no_show) si spostano con la guida,
        // altrimenti in agenda l'orario "non cambia".
        await tx.autoscuolaAppointment.updateMany({
          where: { groupLessonId: gl.id, status: { in: GROUP_LESSON_ENROLLED_STATUSES } },
          data: { startsAt, endsAt, instructorId },
        });
      });

      await invalidateAgendaAndPaymentsCache(companyId);
      return { success: true as const };
    }

    // ---- STANDARD group: single shared vehicle, cascaded to all participants.
    const vehicleId = payload.vehicleId !== undefined ? payload.vehicleId : gl.vehicleId;
    let vehicle: GroupLessonVehicleInfo = null;
    if (vehicleId) {
      const v = await prisma.autoscuolaVehicle.findFirst({
        where: { id: vehicleId, companyId, status: "active" },
        select: { id: true, licenseCategory: true, transmission: true },
      });
      if (!v) return { success: false as const, message: "Veicolo non trovato." };
      // Same rule as creation: a standard group's shared vehicle is a CAR.
      if (payload.vehicleId !== undefined && isMotoLicenseCategory(v.licenseCategory)) {
        return { success: false as const, message: "Per una guida di gruppo in moto usa la modalità Moto." };
      }
      vehicle = v;
    }
    if (vehiclesEnabled && vehicle && studentIds.length) {
      const licenseErr = await validateGroupLessonStudents({ companyId, studentIds, vehicle, vehiclesEnabled });
      if (licenseErr) return { success: false as const, message: licenseErr };
    }

    const overlapErr = await findGroupLessonOverlap({
      companyId, startsAt, endsAt, instructorId, coInstructorIds,
      vehicleIds: vehicleId ? [vehicleId] : [], studentIds,
      excludeGroupLessonId: gl.id,
    });
    if (overlapErr) return { success: false as const, message: overlapErr };

    // Transazione interattiva (non piu' la forma ad array): il riallineamento
    // dei co-istruttori sui posti ha bisogno di leggerne gli id a meta' strada.
    await prisma.$transaction(async (tx) => {
      await tx.autoscuolaGroupLesson.update({
        where: { id: gl.id },
        data: {
          startsAt, endsAt, instructorId, vehicleId,
          ...(payload.capacity !== undefined ? { capacity: payload.capacity } : {}),
          ...(notes !== undefined ? { notes } : {}),
          // REG-585: riscrivi il join se il chiamante li tocca, o se il nuovo
          // principale era uno di loro (vedi coInstructorsChanged).
          ...(coInstructorsChanged
            ? {
                coInstructors: {
                  deleteMany: {},
                  ...(coInstructorIds.length
                    ? { create: coInstructorIds.map((instructorId) => ({ instructorId })) }
                    : {}),
                },
              }
            : {}),
        },
      });
      // ENROLLED (non solo ACTIVE): sposta anche i posti finalizzati di una guida
      // passata, altrimenti in agenda l'orario "non cambia".
      await tx.autoscuolaAppointment.updateMany({
        where: { groupLessonId: gl.id, status: { in: GROUP_LESSON_ENROLLED_STATUSES } },
        data: { startsAt, endsAt, instructorId, vehicleId },
      });
      if (coInstructorsChanged) {
        await syncGroupSeatCoInstructors(tx, gl.id, coInstructorIds);
      }
    });

    await invalidateAgendaAndPaymentsCache(companyId);
    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// Students who CAN be invited to / added to a given group lesson: opted-in,
// not already enrolled, and (when vehicles module on) license-compatible.
export async function listEligibleGroupLessonInvitees(groupLessonId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    const gl = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: groupLessonId, companyId },
      select: {
        id: true, startsAt: true, endsAt: true, kind: true,
        vehicle: { select: { id: true, licenseCategory: true, transmission: true } },
        fleetVehicles: {
          select: { vehicle: { select: { id: true, licenseCategory: true, transmission: true } } },
        },
        appointments: {
          where: { status: { in: GROUP_LESSON_ENROLLED_STATUSES } },
          select: { studentId: true, vehicleId: true },
        },
      },
    });
    if (!gl) return { success: false as const, message: "Guida di gruppo non trovata." };

    const limits = await getCachedCompanyServiceLimits(companyId);
    const vehiclesEnabled = (limits as Record<string, unknown>).vehiclesEnabled !== false;
    const vehicle = gl.vehicle ?? null;
    const enrolled = new Set(gl.appointments.map((a) => a.studentId));
    const isMoto = gl.kind === "moto";
    const fleet: FleetVehicle[] = gl.fleetVehicles.map((f) => f.vehicle);

    const members = await prisma.companyMember.findMany({
      where: { companyId, autoscuolaRole: "STUDENT", groupLessonsOptIn: true },
      select: {
        userId: true,
        licenseCategory: true,
        transmission: true,
        user: { select: { name: true } },
      },
      take: 1000,
    });

    const eligible = members
      .filter((m) => !enrolled.has(m.userId))
      .filter((m) => {
        if (isMoto) {
          // A moto group: eligible iff any fleet moto serves the license
          // (hierarchy-only — participants may share motos in turns).
          return eligibleForMotoGroup({ fleet, student: m });
        }
        return !(vehiclesEnabled && vehicle) || vehicleServesLicense(vehicle!, m);
      })
      .map((m) => ({ id: m.userId, name: m.user?.name ?? null }));

    return { success: true as const, data: eligible };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// Lists opted-in STUDENT members of the company eligible to be PRE-ADDED to a
// brand-new group lesson (used by the web create dialog, where no lesson row
// exists yet). Returns license info so the dialog can re-filter client-side as
// the vehicle changes (mirrors the mobile create flow).
export async function listOptedInGroupLessonStudents() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const companyId = membership.companyId;

    const members = await prisma.companyMember.findMany({
      where: { companyId, autoscuolaRole: "STUDENT", groupLessonsOptIn: true },
      select: {
        userId: true,
        licenseCategory: true,
        transmission: true,
        // Serve al dialog per precompilare il Luogo (REG-392 + REG-409).
        defaultLocationId: true,
        user: { select: { name: true } },
      },
      take: 1000,
    });

    const data = members.map((m) => ({
      id: m.userId,
      name: m.user?.name ?? null,
      licenseCategory: m.licenseCategory ?? null,
      transmission: m.transmission ?? null,
      defaultLocationId: m.defaultLocationId ?? null,
    }));

    return { success: true as const, data };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Weekly booking limit exemption
// ---------------------------------------------------------------------------

const toggleWeeklyBookingLimitExemptSchema = z.object({
  studentId: z.string().uuid(),
  exempt: z.boolean(),
});

export async function toggleWeeklyBookingLimitExempt(
  input: z.infer<typeof toggleWeeklyBookingLimitExemptSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && membership.autoscuolaRole !== "OWNER") {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = toggleWeeklyBookingLimitExemptSchema.parse(input);

    await prisma.companyMember.updateMany({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      data: { weeklyBookingLimitExempt: payload.exempt },
    });

    return {
      success: true,
      data: { weeklyBookingLimitExempt: payload.exempt },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Esenzione dal blocco automatico per pagamenti (Robatto, 31/12/2026)
// ---------------------------------------------------------------------------

const toggleUnpaidAutoBlockExemptSchema = z.object({
  studentId: z.string().uuid(),
  exempt: z.boolean(),
});

/**
 * Il titolare esenta un singolo allievo (amici, familiari) dal blocco automatico
 * per guide da pagare. Accesa: un blocco per debito già in corso si scioglie
 * subito; spenta: l'allievo torna sotto la regola dell'autoscuola (se è sopra
 * soglia si riblocca adesso). Il blocco manuale non cambia in nessun caso.
 * Restituisce lo stato del blocco dopo il riallineamento.
 */
export async function toggleUnpaidAutoBlockExempt(
  input: z.infer<typeof toggleUnpaidAutoBlockExemptSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && membership.autoscuolaRole !== "OWNER") {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = toggleUnpaidAutoBlockExemptSchema.parse(input);
    const companyId = membership.companyId;

    const updated = await prisma.companyMember.updateMany({
      where: { companyId, userId: payload.studentId, autoscuolaRole: "STUDENT" },
      data: { unpaidAutoBlockExempt: payload.exempt },
    });
    if (!updated.count) {
      return { success: false as const, message: "Allievo non trovato." };
    }

    // Stessa riconciliazione della prenotazione e della home allievo.
    const pause = await resolveStudentBookingPause({ companyId, studentId: payload.studentId });
    await invalidateAgendaAndPaymentsCache(companyId);

    return {
      success: true as const,
      data: {
        unpaidAutoBlockExempt: payload.exempt,
        bookingBlocked: pause.paused,
        bookingBlockReason: pause.reason,
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Exam priority override
// ---------------------------------------------------------------------------

const setExamPriorityOverrideSchema = z.object({
  studentId: z.string().uuid(),
  override: z.boolean().nullable(),
});

export async function setExamPriorityOverride(
  input: z.infer<typeof setExamPriorityOverrideSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && membership.autoscuolaRole !== "OWNER") {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = setExamPriorityOverrideSchema.parse(input);

    await prisma.companyMember.updateMany({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      data: { examPriorityOverride: payload.override },
    });

    return {
      success: true,
      data: { examPriorityOverride: payload.override },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Exam-ready flag ("Pronto per l'esame")
//
// Segnale INTERNO impostato da titolare (web) o istruttore (mobile) sugli allievi
// in fase PRATICA. NON vincolante: non blocca la prenotazione dell'esame né delle
// guide; serve solo a differenziare pronti/non-pronti nei picker di creazione
// esame. Permessi allineati alla POST esame (istruttore + titolare + admin), non
// solo OWNER come i toggle vicini, perché anche l'istruttore da mobile deve poterlo
// impostare. Salviamo anche chi/quando (examReadyBy/At) per le chicche in UI.
// ---------------------------------------------------------------------------

const setStudentExamReadySchema = z.object({
  studentId: z.string().uuid(),
  ready: z.boolean(),
});

export async function setStudentExamReady(
  input: z.infer<typeof setStudentExamReadySchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      !isInstructor(membership.autoscuolaRole) &&
      !isOwner(membership.autoscuolaRole) &&
      membership.role !== "admin"
    ) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = setStudentExamReadySchema.parse(input);

    const examReadyAt = payload.ready ? new Date() : null;
    const examReadyBy = payload.ready ? membership.userId : null;

    await prisma.companyMember.updateMany({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      data: {
        examReady: payload.ready,
        examReadyAt,
        examReadyBy,
      },
    });

    return {
      success: true,
      data: {
        examReady: payload.ready,
        examReadyAt: examReadyAt ? examReadyAt.toISOString() : null,
        // REG-882 piano 023: «Segnato pronto · Dal …, da …»
        examReadyByName: payload.ready
          ? (await prisma.user.findUnique({ where: { id: membership.userId }, select: { name: true } }))?.name ?? null
          : null,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Luogo di default per allievo (REG-392)
// Impostabile da istruttore + titolare (web + mobile), come i toggle vicini.
// Precompila il campo "luogo" nel form di prenotazione quando si sceglie
// l'allievo. null = nessun default (il form riparte dalla sede).
// ---------------------------------------------------------------------------

const setStudentDefaultLocationSchema = z.object({
  studentId: z.string().uuid(),
  locationId: z.string().uuid().nullable(),
});

export async function setStudentDefaultLocation(
  input: z.infer<typeof setStudentDefaultLocationSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      !isInstructor(membership.autoscuolaRole) &&
      !isOwner(membership.autoscuolaRole) &&
      membership.role !== "admin"
    ) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = setStudentDefaultLocationSchema.parse(input);

    // Se non è null, il luogo deve appartenere all'autoscuola e non essere archiviato.
    let location: { id: string; name: string } | null = null;
    if (payload.locationId) {
      location = await prisma.autoscuolaLocation.findFirst({
        where: {
          id: payload.locationId,
          companyId: membership.companyId,
          archivedAt: null,
        },
        select: { id: true, name: true },
      });
      if (!location) {
        return { success: false, message: "Luogo non trovato." };
      }
    }

    // REG-705: il principale resta tra i luoghi dell'allievo (se ne ha).
    const next = await setStudentDefaultLocationKeepingInvariant({
      companyId: membership.companyId,
      userId: payload.studentId,
      locationId: payload.locationId,
    });
    if (next.defaultLocationId !== payload.locationId) {
      location = next.defaultLocationId
        ? await prisma.autoscuolaLocation.findFirst({
            where: { id: next.defaultLocationId, companyId: membership.companyId },
            select: { id: true, name: true },
          })
        : null;
    }

    return {
      success: true,
      data: {
        defaultLocation: location,
        locationIds: next.locationIds,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Manual payment tracking
// ---------------------------------------------------------------------------

const setManualPaymentStatusSchema = z.object({
  appointmentId: z.string().uuid(),
  status: z.enum(["unpaid", "paid"]).nullable(),
});

export async function setManualPaymentStatus(
  input: z.infer<typeof setManualPaymentStatusSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    // REG-450: permesso scoped — anche gli istruttori segnano pagata, su
    // QUALSIASI guida dell'allievo (l'incasso è un fatto amministrativo, non
    // didattico). I crediti restano owner/admin (`canManageStudentCredits`).
    if (!canManageLessonPayments(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = setManualPaymentStatusSchema.parse(input);

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: payload.appointmentId, companyId: membership.companyId },
      select: {
        id: true,
        paymentRequired: true,
        manualPaymentStatus: true,
      },
    });
    if (!appointment) {
      return { success: false, message: "Appuntamento non trovato." };
    }

    // Block manual marking ONLY for true automatic (Stripe) payments — those have
    // paymentRequired=true AND no manual status, and are settled in the Pagamenti
    // section. Group lessons are "da pagare" manually (paymentRequired=true but
    // manualPaymentStatus set), so they must be markable here.
    if (appointment.paymentRequired && appointment.manualPaymentStatus == null) {
      return {
        success: false,
        message:
          "Questo appuntamento usa pagamenti automatici. Usa la sezione Pagamenti.",
      };
    }

    // REG-637: ogni gesto lascia una riga di storico (chi e quando), nella
    // stessa transazione della scrittura. Un tocco che non cambia nulla (doppio
    // clic, due dispositivi) non sporca lo storico.
    const changed = appointment.manualPaymentStatus !== payload.status;
    const paymentEvent = await prisma.$transaction(async (tx) => {
      await tx.autoscuolaAppointment.update({
        where: { id: payload.appointmentId },
        data: { manualPaymentStatus: payload.status },
      });
      if (!changed) return null;
      return tx.autoscuolaAppointmentPaymentEvent.create({
        data: {
          companyId: membership.companyId,
          appointmentId: payload.appointmentId,
          fromStatus: appointment.manualPaymentStatus,
          toStatus: payload.status,
          actorUserId: membership.userId,
        },
        select: {
          id: true,
          toStatus: true,
          createdAt: true,
          actor: { select: { name: true } },
        },
      });
    });

    return {
      success: true,
      data: {
        manualPaymentStatus: payload.status,
        paymentEvent: paymentEvent ? toPaymentHistoryEvent(paymentEvent) : null,
      },
      message:
        payload.status === "paid"
          ? "Guida segnata come pagata."
          : payload.status === "unpaid"
            ? "Guida segnata come da pagare."
            : "Stato pagamento rimosso.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * "Copri con credito" dal dettaglio allievo: applica un credito guida a una guida
 * NON ancora coperta (tipicamente una guida di gruppo, che nasce `paymentRequired`
 * e non consuma credito alla prenotazione). Consuma 1 credito e marca la guida come
 * coperta (`creditApplied=true`, azzera lo stato pagamento manuale). Atomico.
 * L'alternativa resta "Segna pagata".
 */
export async function coverAppointmentWithLessonCredit(input: { appointmentId: string }) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageStudentCredits(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }
    const { appointmentId } = z
      .object({ appointmentId: z.string().uuid() })
      .parse(input);

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: appointmentId, companyId: membership.companyId },
      select: {
        id: true,
        studentId: true,
        creditApplied: true,
        manualPaymentStatus: true,
        type: true,
        startsAt: true,
        endsAt: true,
      },
    });
    if (!appointment) {
      return { success: false, message: "Guida non trovata." };
    }
    if (isAnyExam(appointment.type)) {
      return { success: false, message: "Gli esami non usano i crediti guida." };
    }
    if (appointment.creditApplied) {
      return { success: false, message: "Questa guida è già coperta da un credito." };
    }
    if (appointment.manualPaymentStatus === "paid") {
      return { success: false, message: "Questa guida è già segnata come pagata." };
    }
    if (!appointment.studentId) {
      return { success: false, message: "Guida senza allievo." };
    }

    const config = await getAutoscuolaPaymentConfig({ companyId: membership.companyId });
    if (!config.lessonCreditFlowEnabled) {
      return {
        success: false,
        message: "I crediti guida non sono attivi per questa autoscuola.",
      };
    }

    // REG-783: a tempo scala la durata della guida (anche di gruppo), e solo
    // se il saldo basta tutto.
    const studentId = appointment.studentId;
    const unit = config.lessonCreditUnit;
    const cost = creditCost(unit, appointment.startsAt, appointment.endsAt);
    const applied = await prisma.$transaction(async (tx) => {
      const consumed = await consumeLessonCreditIfAvailable({
        prisma: tx as never,
        companyId: membership.companyId,
        studentId,
        cost,
        unit,
        actorUserId: membership.userId,
        appointmentId: appointment.id,
      });
      if (!consumed.consumed) return false;
      await tx.autoscuolaAppointment.update({
        where: { id: appointment.id },
        data: { creditApplied: true, creditAmount: cost, creditUnit: unit, manualPaymentStatus: null },
      });
      return true;
    });

    if (!applied) {
      return {
        success: false,
        message:
          unit === "minutes"
            ? `L'allievo non ha abbastanza crediti: servono ${formatCredits(unit, cost)}.`
            : "L'allievo non ha crediti disponibili.",
      };
    }

    await invalidateAgendaAndPaymentsCache(membership.companyId);
    return {
      success: true,
      message: unit === "minutes" ? `Guida coperta con ${formatCredits(unit, cost)} di credito.` : "Guida coperta da un credito.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Payment mode helper
// ---------------------------------------------------------------------------

export async function getPaymentMode() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const config = await getAutoscuolaPaymentConfig({
      companyId: membership.companyId,
    });
    return {
      success: true,
      data: {
        autoPaymentsEnabled: config.enabled,
        lessonCreditFlowEnabled: config.lessonCreditFlowEnabled,
        lessonCreditsRequired: config.lessonCreditsRequired,
        // REG-840: «Le guide si contano» (anche il debito: «3 h da pagare»).
        lessonCreditUnit: config.lessonCreditUnit,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Late cancellations
// ---------------------------------------------------------------------------

export async function getLateCancellations() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    const cancellations = await prisma.$queryRaw<
      Array<{
        id: string;
        status: string;
        startsAt: Date;
        cancelledAt: Date | null;
        createdAt: Date;
        penaltyCutoffAt: Date | null;
        studentId: string;
        studentName: string | null;
        instructorName: string | null;
        type: string;
        endsAt: Date | null;
        creditApplied: boolean;
        paymentRequired: boolean;
        manualPaymentStatus: string | null;
        cardTaken: boolean;
      }>
    >`
      SELECT
        a.id,
        a.status,
        a."startsAt",
        a."cancelledAt",
        a."createdAt",
        a."penaltyCutoffAt",
        a."studentId",
        u.name AS "studentName",
        i.name AS "instructorName",
        a.type,
        a."endsAt",
        a."creditApplied",
        a."paymentRequired",
        a."manualPaymentStatus",
        (a."paidAmount" > 0 OR EXISTS (
          SELECT 1 FROM "AutoscuolaAppointmentPayment" p
          WHERE p."appointmentId" = a.id AND p.status IN ('processing', 'succeeded')
        )) AS "cardTaken"
      FROM "AutoscuolaAppointment" a
      JOIN "User" u ON u.id = a."studentId"
      LEFT JOIN "AutoscuolaInstructor" i ON i.id = a."instructorId"
      WHERE a."companyId" = ${companyId}::uuid
        AND a."lateCancellationAction" IS NULL
        AND (
          -- Late cancellations
          (a.status = 'cancelled'
           AND a."cancelledAt" IS NOT NULL
           AND a."penaltyCutoffAt" IS NOT NULL
           AND a."cancelledAt" > a."penaltyCutoffAt"
           AND a."cancellationKind" = 'manual_cancel')
          OR
          -- No-shows
          (a.status = 'no_show')
        )
      ORDER BY COALESCE(a."cancelledAt", a."startsAt") DESC
      LIMIT 200
    `;

    // Compute per-student late cancellation count (last 4 weeks)
    const fourWeeksAgo = new Date();
    fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28);

    const studentIds = [...new Set(cancellations.map((c) => c.studentId))];
    const lateCounts = new Map<string, number>();
    if (studentIds.length) {
      const counts = await prisma.$queryRaw<
        Array<{ studentId: string; cnt: bigint }>
      >`
        SELECT a."studentId", COUNT(*)::bigint AS cnt
        FROM "AutoscuolaAppointment" a
        WHERE a."companyId" = ${companyId}::uuid
          AND a."studentId" = ANY(${studentIds}::uuid[])
          AND (
            (a.status = 'cancelled'
             AND a."cancelledAt" IS NOT NULL
             AND a."penaltyCutoffAt" IS NOT NULL
             AND a."cancelledAt" > a."penaltyCutoffAt"
             AND a."cancellationKind" = 'manual_cancel'
             AND a."cancelledAt" >= ${fourWeeksAgo})
            OR
            (a.status = 'no_show'
             AND a."startsAt" >= ${fourWeeksAgo})
          )
        GROUP BY a."studentId"
      `;
      for (const row of counts) {
        lateCounts.set(row.studentId, Number(row.cnt));
      }
    }

    const config = await getAutoscuolaPaymentConfig({ companyId });

    const data = cancellations.map((c) => {
      const isNoShow = c.status === "no_show";
      const startsAt = new Date(c.startsAt);
      const cancelledAt = c.cancelledAt ? new Date(c.cancelledAt) : null;
      const endsAt = c.endsAt ? new Date(c.endsAt) : new Date(startsAt.getTime() + 30 * 60 * 1000);
      const durationMinutes = Math.max(
        30,
        Math.round((endsAt.getTime() - startsAt.getTime()) / 60000),
      );
      const timeDeltaMinutes = cancelledAt
        ? Math.round((startsAt.getTime() - cancelledAt.getTime()) / 60000)
        : null;
      return {
        id: c.id,
        kind: isNoShow ? ("no_show" as const) : ("late_cancellation" as const),
        startsAt: c.startsAt,
        cancelledAt: c.cancelledAt,
        createdAt: c.createdAt,
        timeDeltaMinutes,
        penaltyCutoffHours: config.penaltyCutoffHours,
        studentName: c.studentName,
        studentId: c.studentId,
        instructorName: c.instructorName,
        lessonType: c.type,
        durationMinutes,
        studentLateCancellationsCount: lateCounts.get(c.studentId) ?? 0,
        creditApplied: c.creditApplied,
        payment: latePaymentOf(c),
      };
    });

    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * Allievi v2 (piano plans/ui/003-allievi-v2.md): le cancellazioni tardive e le
 * assenze GIÀ decise, ultime 60 giorni, in sola lettura (la lista «Decise»
 * accanto a «Da decidere»). Stessi criteri di `getLateCancellations`, con
 * l'esito al posto del null.
 */
export async function getDecidedLateCancellations() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const since = new Date();
    since.setDate(since.getDate() - 60);
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        status: string;
        startsAt: Date;
        studentId: string;
        studentName: string | null;
        action: string;
        creditApplied: boolean;
        creditRefundedAt: Date | null;
      }>
    >`
      SELECT
        a.id,
        a.status,
        a."startsAt",
        a."studentId",
        u.name AS "studentName",
        a."lateCancellationAction" AS action,
        a."creditApplied",
        a."creditRefundedAt"
      FROM "AutoscuolaAppointment" a
      JOIN "User" u ON u.id = a."studentId"
      WHERE a."companyId" = ${companyId}::uuid
        AND a."lateCancellationAction" IS NOT NULL
        AND a."startsAt" >= ${since}
        AND (
          (a.status = 'cancelled'
           AND a."cancelledAt" IS NOT NULL
           AND a."penaltyCutoffAt" IS NOT NULL
           AND a."cancelledAt" > a."penaltyCutoffAt"
           AND a."cancellationKind" = 'manual_cancel')
          OR
          (a.status = 'no_show')
        )
      ORDER BY a."startsAt" DESC
      LIMIT 50
    `;
    return {
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        kind: r.status === "no_show" ? ("no_show" as const) : ("late_cancellation" as const),
        startsAt: r.startsAt,
        studentId: r.studentId,
        studentName: r.studentName,
        action: r.action === "charged" ? ("charged" as const) : ("dismissed" as const),
        creditRefunded: r.creditApplied && r.creditRefundedAt !== null,
      })),
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Resolve late cancellation
// ---------------------------------------------------------------------------

const resolveLateCancellationSchema = z.object({
  appointmentId: z.string().uuid(),
  action: z.enum(["charge", "dismiss"]),
});

export async function resolveLateCancellation(
  input: z.infer<typeof resolveLateCancellationSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageStudentCredits(membership)) {
      return { success: false, message: "Operazione non consentita." };
    }
    const payload = resolveLateCancellationSchema.parse(input);

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: {
        id: payload.appointmentId,
        companyId: membership.companyId,
        status: { in: ["cancelled", "no_show"] },
        lateCancellationAction: null,
      },
      select: {
        id: true,
        studentId: true,
        creditApplied: true,
        creditRefundedAt: true,
        creditAmount: true,
        creditUnit: true,
        startsAt: true,
        endsAt: true,
        paymentRequired: true,
        manualPaymentStatus: true,
        paidAmount: true,
        payments: { where: { status: { in: ["processing", "succeeded"] } }, select: { id: true }, take: 1 },
      },
    });
    if (!appointment) {
      return { success: false, message: "Cancellazione non trovata o già gestita." };
    }
    const payment = latePaymentOf({
      ...appointment,
      cardTaken: Number(appointment.paidAmount) > 0 || appointment.payments.length > 0,
    });

    if (payload.action === "dismiss") {
      if (payment === "card_paid") {
        return { success: false, message: "La penale è già stata prelevata dalla carta. Per ridarla serve un rimborso." };
      }
      if (payment === "card") {
        // Senza questo il job preleverebbe la penale lo stesso.
        await prisma.$transaction([
          prisma.autoscuolaAppointment.update({
            where: { id: appointment.id },
            data: { lateCancellationAction: "dismissed", paymentStatus: "waived", invoiceStatus: "not_required" },
          }),
          prisma.autoscuolaAppointmentPayment.updateMany({
            where: { appointmentId: appointment.id, status: { in: ["pending", "failed"] } },
            data: { status: "abandoned", nextAttemptAt: null },
          }),
        ]);
        await invalidateAgendaAndPaymentsCache(membership.companyId);
        return { success: true, data: { action: "dismissed" }, message: "Fatto: non la paga." };
      }
      // Se la guida era coperta da un credito (scalato alla prenotazione) e il
      // credito NON è ancora stato reso, "Non addebitare / Restituisci il credito"
      // deve RIDARLO davvero all'allievo (+1). Prima veniva solo archiviata e il
      // credito restava perso → i due CTA erano di fatto identici.
      const refundCredit =
        !!appointment.studentId &&
        appointment.creditApplied &&
        appointment.creditRefundedAt === null;
      if (refundCredit) {
        // REG-783: un condono vale come un annullamento in tempo (caso 2).
        await refundAppointmentCredit({
          companyId: membership.companyId,
          studentId: appointment.studentId!,
          appointment,
          actorUserId: membership.userId,
        });
        await prisma.autoscuolaAppointment.update({
          where: { id: appointment.id },
          data: { lateCancellationAction: "dismissed", creditRefundedAt: new Date() },
        });
      } else {
        await prisma.autoscuolaAppointment.update({
          where: { id: appointment.id },
          data: { lateCancellationAction: "dismissed" },
        });
      }
      await invalidateAgendaAndPaymentsCache(membership.companyId);
      return {
        success: true,
        data: { action: "dismissed" },
        message: refundCredit
          ? "Credito restituito all'allievo."
          : "Fatto: non la paga.",
      };
    }

    // action === "charge"
    const config = await getAutoscuolaPaymentConfig({
      companyId: membership.companyId,
    });

    let creditTaken = appointment.creditApplied;
    if (payment === "card" || payment === "card_paid") {
      // La penale la preleva il job dei pagamenti: qui si registra solo la decisione.
      await prisma.autoscuolaAppointment.update({
        where: { id: appointment.id },
        data: { lateCancellationAction: "charged" },
      });
    } else if (config.lessonCreditFlowEnabled || (config.enabled && appointment.creditApplied)) {
      // Credit flow: re-deduct the refunded credit. REG-783 (caso 4): esattamente
      // quanto era stato reso, se l'unità non è cambiata nel frattempo.
      if (
        appointment.studentId &&
        appointment.creditApplied &&
        appointment.creditRefundedAt !== null
      ) {
        const lastRefund = await prisma.autoscuolaStudentLessonCreditLedger.findFirst({
          where: { appointmentId: appointment.id, reason: "cancel_refund", delta: { gt: 0 } },
          orderBy: { createdAt: "desc" },
          select: { delta: true, unit: true },
        });
        const rededuct =
          lastRefund && parseLessonCreditUnit(lastRefund.unit) === config.lessonCreditUnit
            ? lastRefund.delta
            : refundAmount({ currentUnit: config.lessonCreditUnit, appointment });
        await adjustStudentLessonCredits({
          companyId: membership.companyId,
          studentId: appointment.studentId,
          delta: -rededuct,
          reason: "manual_revoke",
          actorUserId: membership.userId,
          appointmentId: appointment.id,
        });
        await prisma.autoscuolaAppointment.update({
          where: { id: appointment.id },
          data: { lateCancellationAction: "charged" },
        });
      } else if (!appointment.creditApplied) {
        // Optional credits flow: try to consume a credit for this late cancellation
        const applied = await applyLessonCreditToExistingAppointment({
          appointmentId: appointment.id,
          actorUserId: membership.userId,
        });
        creditTaken = applied.applied;
        await prisma.autoscuolaAppointment.update({
          where: { id: appointment.id },
          data: {
            lateCancellationAction: "charged",
            ...(applied.applied ? {} : { manualPaymentStatus: "unpaid" }),
          },
        });
      } else {
        await prisma.autoscuolaAppointment.update({
          where: { id: appointment.id },
          data: { lateCancellationAction: "charged" },
        });
      }
    } else {
      // Manual mode: mark as unpaid for the student
      await prisma.autoscuolaAppointment.update({
        where: { id: appointment.id },
        data: {
          lateCancellationAction: "charged",
          manualPaymentStatus: "unpaid",
        },
      });
    }

    await invalidateAgendaAndPaymentsCache(membership.companyId);

    return {
      success: true,
      data: { action: "charged" },
      message: creditTaken
        ? "Credito trattenuto."
        : payment === "card" || payment === "card_paid"
          ? "Fatto: la penale si paga con la carta."
          : "Segnata da pagare.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * Avanzamento dell'obbligo guide di ogni allievo dell'autoscuola (REG-838), per
 * l'app istruttore: lista allievi e scheda allievo. Stessa regola della scheda
 * web (`studentDrivingProgress`: guide completate del percorso in corso, a
 * mezz'ore), così web e app danno lo stesso numero. Contiene anche i campi
 * storici a conteggio (`completedLessons` / `requiredLessons`). Con
 * `studentId` legge solo quell'allievo (scheda allievo dell'app).
 */
export async function getStudentsDrivingProgress(studentId?: string | null) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    const [lessons, paths] = await Promise.all([
      // Solo ciò che può contare: guide completate con una fine registrata.
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId: studentId ? studentId : { not: null },
          status: "completed",
          endsAt: { not: null },
          type: { notIn: [...ANY_EXAM_TYPES] },
        },
        select: { studentId: true, startsAt: true, endsAt: true },
      }),
      prisma.autoscuolaLicensePath.findMany({
        where: { companyId, ...(studentId ? { studentId } : {}) },
        select: { id: true, studentId: true, status: true, startedAt: true },
      }),
    ]);

    const lessonsByStudent = new Map<string, Array<{ startsAt: Date; endsAt: Date | null }>>();
    for (const lesson of lessons) {
      if (!lesson.studentId) continue;
      const list = lessonsByStudent.get(lesson.studentId) ?? [];
      list.push(lesson);
      lessonsByStudent.set(lesson.studentId, list);
    }
    const pathsByStudent = new Map<string, typeof paths>();
    for (const path of paths) {
      const list = pathsByStudent.get(path.studentId) ?? [];
      list.push(path);
      pathsByStudent.set(path.studentId, list);
    }

    // Solo gli allievi con almeno una guida: chi manca è a 0 (l'app lo sa).
    const data: Record<string, StudentDrivingProgress> = {};
    for (const [studentId, list] of lessonsByStudent) {
      data[studentId] = studentDrivingProgress(list, pathsByStudent.get(studentId) ?? []);
    }
    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * Minuti grezzi al volante per allievo (tutta la storia, guide in corso
 * comprese). NON è l'obbligo: lo leggono il foglio Road «Con chi guidi?» (ore
 * al volante) e, solo nelle app installate prima del REG-838, la scritta
 * «Obbligatoria». L'obbligo è `getStudentsDrivingProgress` + flag
 * `mandatoryLesson`. Non toccare la forma della risposta.
 */
export async function getStudentsCompletedDrivingMinutes() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    // Get all completed (non-cancelled) appointments for this company
    const appointments = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        status: { in: ["completed", "checked_in"] },
        type: { notIn: [...ANY_EXAM_TYPES] },
      },
      select: {
        studentId: true,
        startsAt: true,
        endsAt: true,
      },
    });

    // Aggregate minutes per student
    const minutesByStudent: Record<string, number> = {};
    for (const appt of appointments) {
      if (!appt.studentId) continue; // skip studentless exam placeholders
      const start = appt.startsAt.getTime();
      const end = appt.endsAt
        ? appt.endsAt.getTime()
        : start + 60 * 60 * 1000;
      const minutes = Math.round((end - start) / 60000);
      minutesByStudent[appt.studentId] =
        (minutesByStudent[appt.studentId] ?? 0) + minutes;
    }

    return { success: true, data: minutesByStudent };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── Instructor driving hours ──────────────────────────────────────────────────

type InstructorHoursDayBreakdown = {
  date: string;
  dayLabel: string;
  totalMinutes: number;
  outsideWorkingHoursMinutes: number;
  appointmentCount: number;
  // Ore di lezione teorica (block `theory_lesson`) — categoria SEPARATA, NON
  // conteggiata in totalMinutes (che resta solo guide).
  theoryMinutes: number;
};

export type InstructorHoursEntry = {
  instructorId: string;
  instructorName: string;
  workingHoursStart: string | null;
  workingHoursEnd: string | null;
  weekly: {
    totalMinutes: number;
    outsideWorkingHoursMinutes: number;
    lateCancellationMinutes: number;
    theoryMinutes: number;
    byDay: InstructorHoursDayBreakdown[];
  };
  monthly: {
    monthLabel: string;
    totalMinutes: number;
    outsideWorkingHoursMinutes: number;
    lateCancellationMinutes: number;
    theoryMinutes: number;
  };
};

// Range-based reporting (mobile period selector). Buckets are days (span ≤ 14)
// or Mon–Sun weeks (longer spans).
export type InstructorHoursBucket = {
  key: string;
  label: string;
  startDate: string; // ISO YYYY-MM-DD (day, or week Monday)
  totalMinutes: number;
  outsideWorkingHoursMinutes: number;
  appointmentCount: number;
  theoryMinutes: number; // ore di lezione teorica, categoria separata
};

export type InstructorHoursRange = {
  instructorId: string;
  instructorName: string;
  workingHoursStart: string | null;
  workingHoursEnd: string | null;
  rangeStart: string; // ISO YYYY-MM-DD (inclusive)
  rangeEnd: string; // ISO YYYY-MM-DD (inclusive)
  granularity: "day" | "week";
  total: {
    totalMinutes: number;
    outsideWorkingHoursMinutes: number;
    appointmentCount: number;
    theoryMinutes: number;
    /**
     * Guide del periodo annullate oltre il preavviso (REG-444). NON si taglia al
     * presente come l'occupazione: è un evento già avvenuto (l'allievo ha
     * annullato), non capacità trascorsa — una guida di domani annullata ieri
     * conta nel periodo che la contiene.
     */
    lateCancellationMinutes: number;
  };
  /**
   * Ore dichiarate in agenda vs ore occupate nel periodo (REG-444).
   * ATTENZIONE: `busyMinutes` NON è `total.totalMinutes`. Le ore del report sono
   * le guide SVOLTE (completed/checked_in/no_show, esami esclusi); l'occupazione
   * misura quanto dell'agenda è preso, quindi conta tutto ciò che non è
   * annullato — guide ancora da svolgere comprese, esami e gruppi compresi.
   * Misurata solo sulla parte di periodo già trascorsa.
   */
  occupancy: AgendaOccupancy;
  buckets: InstructorHoursBucket[];
};

const ITALY_DAY_LABELS = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const ITALY_MONTH_LABELS = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
  "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre",
];

function toItalyDate(date: Date): { year: number; month: number; day: number; dayOfWeek: number; minuteOfDay: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Rome",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
    weekday: "short",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: parseInt(get("year")),
    month: parseInt(get("month")),
    day: parseInt(get("day")),
    dayOfWeek: dayMap[get("weekday")] ?? 0,
    minuteOfDay: parseInt(get("hour")) * 60 + parseInt(get("minute")),
  };
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function computeOutsideMinutes(
  startDate: Date,
  endDate: Date,
  whStart: string | undefined,
  whEnd: string | undefined,
): number {
  if (!whStart || !whEnd) return 0;
  const whStartMin = hhmmToMinutes(whStart);
  const whEndMin = hhmmToMinutes(whEnd);
  if (whStartMin >= whEndMin) return 0;

  const s = toItalyDate(startDate);
  const e = toItalyDate(endDate);
  const apptStartMin = s.minuteOfDay;
  const apptEndMin = e.minuteOfDay;

  // Clamp the working-hours window against the appointment
  const overlapStart = Math.max(apptStartMin, whStartMin);
  const overlapEnd = Math.min(apptEndMin, whEndMin);
  const insideMinutes = Math.max(0, overlapEnd - overlapStart);
  const totalMinutes = Math.max(0, apptEndMin - apptStartMin);
  return Math.max(0, totalMinutes - insideMinutes);
}

export async function getInstructorDrivingHours(input: {
  instructorId?: string;
  weekStart: string;
  monthStart?: string;
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    const role = membership.autoscuolaRole;
    const isOwnerOrAdmin = membership.role === "admin" || isOwner(role);
    const isSelfInstructor = isInstructor(role);

    // Resolve target instructors
    let targetInstructors: { id: string; name: string; settings: unknown }[];
    if (input.instructorId) {
      // Specific instructor requested
      if (!isOwnerOrAdmin) {
        // Instructor can only see own hours
        const own = await prisma.autoscuolaInstructor.findFirst({
          where: { companyId, userId: membership.userId, status: "active" },
          select: { id: true, name: true, settings: true },
        });
        if (!own || own.id !== input.instructorId) {
          return { success: false, message: "Non autorizzato." };
        }
        targetInstructors = [own];
      } else {
        const instr = await prisma.autoscuolaInstructor.findFirst({
          where: { companyId, id: input.instructorId },
          select: { id: true, name: true, settings: true },
        });
        if (!instr) return { success: false, message: "Istruttore non trovato." };
        targetInstructors = [instr];
      }
    } else if (isOwnerOrAdmin) {
      // REG-1012: anche chi è stato eliminato o disattivato, se ha ore nel periodo.
      const weekFrom = new Date(input.weekStart + "T00:00:00Z");
      const monthFrom = new Date((input.monthStart ?? input.weekStart.slice(0, 7) + "-01") + "T00:00:00Z");
      const monthTo = new Date(monthFrom);
      monthTo.setUTCMonth(monthTo.getUTCMonth() + 1);
      targetInstructors = await prisma.autoscuolaInstructor.findMany({
        where: ownerHoursInstructorsWhere({
          companyId,
          start: new Date(Math.min(weekFrom.getTime(), monthFrom.getTime())),
          end: new Date(Math.max(weekFrom.getTime() + 7 * DAY_MS, monthTo.getTime())),
        }),
        select: { id: true, name: true, settings: true },
        orderBy: { name: "asc" },
      });
    } else if (isSelfInstructor) {
      const own = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId, userId: membership.userId, status: "active" },
        select: { id: true, name: true, settings: true },
      });
      if (!own) return { success: false, message: "Istruttore non trovato." };
      targetInstructors = [own];
    } else {
      return { success: false, message: "Non autorizzato." };
    }

    if (!targetInstructors.length) {
      return { success: true, data: [] as InstructorHoursEntry[] };
    }

    // Parse date ranges
    const weekStartDate = new Date(input.weekStart + "T00:00:00Z");
    const weekEndDate = new Date(weekStartDate.getTime() + 7 * 24 * 60 * 60 * 1000);

    const monthStartStr = input.monthStart ?? input.weekStart.slice(0, 7) + "-01";
    const monthStartDate = new Date(monthStartStr + "T00:00:00Z");
    const monthEndDate = new Date(monthStartDate);
    monthEndDate.setUTCMonth(monthEndDate.getUTCMonth() + 1);

    // Combined range (min/max of week and month)
    const rangeStart = new Date(Math.min(weekStartDate.getTime(), monthStartDate.getTime()));
    const rangeEnd = new Date(Math.max(weekEndDate.getTime(), monthEndDate.getTime()));

    const instructorIds = targetInstructors.map((i) => i.id);

    // REG-585: una guida di gruppo condivisa conta le ore a TUTTI gli istruttori
    // coinvolti (scelta esplicita di Tiziano: i totali stipendi cambiano).
    // La riga viene espansa in una voce per istruttore, così tutto il calcolo a
    // valle resta identico e continua a ragionare su `{instructorId, …}`.
    const appointmentRows = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        OR: [
          { instructorId: { in: instructorIds } },
          { coInstructors: { some: { instructorId: { in: instructorIds } } } },
        ],
        status: { in: ["completed", "checked_in", "no_show"] },
        type: { notIn: [...ANY_EXAM_TYPES] },
        startsAt: { gte: rangeStart, lt: rangeEnd },
      },
      select: {
        instructorId: true,
        startsAt: true,
        endsAt: true,
        coInstructors: { select: { instructorId: true } },
      },
    });
    const targetSet = new Set(instructorIds);
    const appointments = appointmentRows.flatMap((row) => {
      const involved = Array.from(
        new Set(
          [row.instructorId, ...row.coInstructors.map((c) => c.instructorId)].filter(
            (id): id is string => !!id && targetSet.has(id),
          ),
        ),
      );
      return involved.map((instructorId) => ({
        instructorId,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
      }));
    });

    // Lezioni teoriche (block `theory_lesson`) nello stesso range — categoria
    // separata, NON sommata alle ore di guida.
    const theoryBlocks = await prisma.autoscuolaInstructorBlock.findMany({
      where: {
        companyId,
        instructorId: { in: instructorIds },
        reason: "theory_lesson",
        startsAt: { gte: rangeStart, lt: rangeEnd },
      },
      select: { instructorId: true, startsAt: true, endsAt: true },
    });

    // Late cancellations: status = 'cancelled' AND cancelledAt > penaltyCutoffAt
    // AND cancellationKind = 'manual_cancel'. We fetch all candidates and then
    // filter in JS because Prisma's `where` cannot compare two fields directly.
    const lateCancelledCandidates = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        instructorId: { in: instructorIds },
        status: "cancelled",
        type: { notIn: [...ANY_EXAM_TYPES] },
        startsAt: { gte: rangeStart, lt: rangeEnd },
        cancelledAt: { not: null },
        penaltyCutoffAt: { not: null },
        cancellationKind: "manual_cancel",
      },
      select: {
        instructorId: true,
        startsAt: true,
        endsAt: true,
        cancelledAt: true,
        penaltyCutoffAt: true,
      },
    });
    const lateCancelledAppointments = lateCancelledCandidates.filter(
      (a) =>
        a.cancelledAt != null &&
        a.penaltyCutoffAt != null &&
        a.cancelledAt.getTime() > a.penaltyCutoffAt.getTime(),
    );

    // Build settings map
    const settingsMap = new Map<string, ReturnType<typeof parseInstructorSettings>>();
    for (const instr of targetInstructors) {
      settingsMap.set(instr.id, parseInstructorSettings(instr.settings));
    }

    // Build result per instructor
    const results: InstructorHoursEntry[] = targetInstructors.map((instr) => {
      const settings = settingsMap.get(instr.id)!;
      const instrAppts = appointments.filter((a) => a.instructorId === instr.id);
      const instrLateAppts = lateCancelledAppointments.filter(
        (a) => a.instructorId === instr.id,
      );
      const instrTheory = theoryBlocks.filter((b) => b.instructorId === instr.id);
      const blockMinutes = (b: { startsAt: Date; endsAt: Date }) =>
        Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60000);

      // Late cancellation totals (weekly + monthly)
      let weeklyLateCancellationMin = 0;
      let monthlyLateCancellationMin = 0;
      for (const appt of instrLateAppts) {
        const start = appt.startsAt.getTime();
        const end = appt.endsAt ? appt.endsAt.getTime() : start + 60 * 60 * 1000;
        const mins = Math.round((end - start) / 60000);
        if (appt.startsAt >= weekStartDate && appt.startsAt < weekEndDate) {
          weeklyLateCancellationMin += mins;
        }
        if (appt.startsAt >= monthStartDate && appt.startsAt < monthEndDate) {
          monthlyLateCancellationMin += mins;
        }
      }

      // Weekly breakdown by day
      const weekDays: InstructorHoursDayBreakdown[] = [];
      for (let d = 0; d < 7; d++) {
        const dayDate = new Date(weekStartDate.getTime() + d * 24 * 60 * 60 * 1000);
        const dateStr = dayDate.toISOString().slice(0, 10);
        const nextDay = new Date(dayDate.getTime() + 24 * 60 * 60 * 1000);
        const dayAppts = instrAppts.filter((a) => a.startsAt >= dayDate && a.startsAt < nextDay);
        let dayTotalMin = 0;
        let dayOutsideMin = 0;
        for (const appt of dayAppts) {
          const start = appt.startsAt.getTime();
          const end = appt.endsAt ? appt.endsAt.getTime() : start + 60 * 60 * 1000;
          const mins = Math.round((end - start) / 60000);
          dayTotalMin += mins;
          dayOutsideMin += computeOutsideMinutes(
            appt.startsAt,
            appt.endsAt ?? new Date(start + 60 * 60 * 1000),
            settings.workingHoursStart,
            settings.workingHoursEnd,
          );
        }
        const dayTheoryMin = instrTheory
          .filter((b) => b.startsAt >= dayDate && b.startsAt < nextDay)
          .reduce((s, b) => s + blockMinutes(b), 0);
        const dow = (dayDate.getUTCDay());
        weekDays.push({
          date: dateStr,
          dayLabel: ITALY_DAY_LABELS[dow],
          totalMinutes: dayTotalMin,
          outsideWorkingHoursMinutes: Math.round(dayOutsideMin),
          appointmentCount: dayAppts.length,
          theoryMinutes: dayTheoryMin,
        });
      }

      const weeklyTotal = weekDays.reduce((s, d) => s + d.totalMinutes, 0);
      const weeklyOutside = weekDays.reduce((s, d) => s + d.outsideWorkingHoursMinutes, 0);
      const weeklyTheory = weekDays.reduce((s, d) => s + d.theoryMinutes, 0);

      // Monthly totals
      const monthAppts = instrAppts.filter((a) => a.startsAt >= monthStartDate && a.startsAt < monthEndDate);
      let monthTotal = 0;
      let monthOutside = 0;
      for (const appt of monthAppts) {
        const start = appt.startsAt.getTime();
        const end = appt.endsAt ? appt.endsAt.getTime() : start + 60 * 60 * 1000;
        monthTotal += Math.round((end - start) / 60000);
        monthOutside += computeOutsideMinutes(
          appt.startsAt,
          appt.endsAt ?? new Date(start + 60 * 60 * 1000),
          settings.workingHoursStart,
          settings.workingHoursEnd,
        );
      }
      const monthTheory = instrTheory
        .filter((b) => b.startsAt >= monthStartDate && b.startsAt < monthEndDate)
        .reduce((s, b) => s + blockMinutes(b), 0);

      const monthLabel = `${ITALY_MONTH_LABELS[monthStartDate.getUTCMonth()]} ${monthStartDate.getUTCFullYear()}`;

      return {
        instructorId: instr.id,
        instructorName: instr.name,
        workingHoursStart: settings.workingHoursStart ?? null,
        workingHoursEnd: settings.workingHoursEnd ?? null,
        weekly: {
          totalMinutes: weeklyTotal,
          outsideWorkingHoursMinutes: weeklyOutside,
          lateCancellationMinutes: weeklyLateCancellationMin,
          theoryMinutes: weeklyTheory,
          byDay: weekDays,
        },
        monthly: {
          monthLabel,
          totalMinutes: monthTotal,
          outsideWorkingHoursMinutes: Math.round(monthOutside),
          lateCancellationMinutes: monthlyLateCancellationMin,
          theoryMinutes: monthTheory,
        },
      };
    });

    return { success: true, data: results };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Ore dichiarate in agenda vs ore occupate, per gli istruttori di un'autoscuola
 * in un periodo (REG-444). Unico posto che legge i dati: la aritmetica sta in
 * `lib/autoscuole/agenda-occupancy.ts`, qui ci sono solo le query.
 *
 * **Il futuro non si misura.** Il periodo viene ritagliato a `[inizio, adesso)`
 * e il taglio vale per TUTTO — fasce, blocchi e occupato — non solo per le ore
 * disponibili: altrimenti una guida di stasera, che sta dentro le fasce
 * dichiarate, verrebbe raccontata come lavoro svolto FUORI fascia.
 */
async function loadAgendaOccupancy(input: {
  companyId: string;
  instructorIds: string[];
  /** Periodo scelto: inizio incluso, fine ESCLUSA. */
  periodStart: Date;
  periodEndExclusive: Date;
}): Promise<{
  byInstructor: Map<string, AgendaOccupancy>;
  /** Fino a quando si è misurato davvero (ISO). Null = periodo non ancora iniziato. */
  measuredUntil: string | null;
  /** true quando il periodo scelto si estende oltre la misura. */
  partial: boolean;
}> {
  const { companyId, instructorIds, periodStart, periodEndExclusive } = input;
  const period: Interval = {
    start: periodStart.getTime(),
    end: periodEndExclusive.getTime(),
  };
  const window = measurementWindow(period, Date.now());
  const partial = period.end > (window?.end ?? period.start);

  if (!window || !instructorIds.length) {
    return {
      byInstructor: new Map(instructorIds.map((id) => [id, EMPTY_OCCUPANCY])),
      measuredUntil: window ? new Date(window.end).toISOString() : null,
      partial,
    };
  }

  const windowStart = new Date(window.start);
  const windowEnd = new Date(window.end);

  // Occupato = tutto ciò che tiene impegnato l'istruttore e non è annullato:
  // guide ancora da svolgere comprese (lo slot è venduto), esami compresi
  // (occupano l'agenda anche se non contano come ore di guida) e contenitori di
  // guide di gruppo — anche vuoti, perché l'istruttore è comunque lì.
  //
  // I blocchi si leggono per SOVRAPPOSIZIONE, non per `startsAt` dentro la
  // finestra: un periodo di ferie iniziato la settimana prima copre comunque
  // questa.
  const [busyAppointments, groupLessonRows, holidays, blocks, resolver] = await Promise.all([
    prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        // REG-591: anche le guide che l'istruttore ACCOMPAGNA lo tengono
        // occupato — Tiziano l'ha deciso con REG-585 ("le ore contano per
        // tutti"), ma qui si filtrava ancora sul solo principale.
        OR: [
          { instructorId: { in: instructorIds } },
          { coInstructors: { some: { instructorId: { in: instructorIds } } } },
        ],
        status: { not: "cancelled" },
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
      },
      select: {
        instructorId: true,
        startsAt: true,
        endsAt: true,
        coInstructors: { select: { instructorId: true } },
      },
    }),
    fetchGroupLessonBusyRows(companyId, windowStart, windowEnd),
    prisma.autoscuolaHoliday.findMany({
      where: { companyId, date: { gte: windowStart, lte: windowEnd } },
      select: { date: true },
    }),
    prisma.autoscuolaInstructorBlock.findMany({
      where: {
        companyId,
        instructorId: { in: instructorIds },
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
      },
      select: { instructorId: true, startsAt: true, endsAt: true, reason: true },
    }),
    buildAvailabilityResolver(companyId, "instructor", instructorIds, windowStart, windowEnd),
  ]);

  const busyByInstructor = new Map<string, Interval[]>();
  const pushBusy = (instructorId: string | null, startsAt: Date, endsAt: Date | null) => {
    if (!instructorId) return;
    const start = startsAt.getTime();
    // Righe vecchie senza `endsAt`: un'ora, come nel resto del report.
    const end = endsAt && endsAt.getTime() > start ? endsAt.getTime() : start + 60 * 60 * 1000;
    const list = busyByInstructor.get(instructorId) ?? [];
    list.push({ start, end });
    busyByInstructor.set(instructorId, list);
  };
  for (const appt of busyAppointments) {
    for (const id of appointmentBusyInstructorIds(appt)) pushBusy(id, appt.startsAt, appt.endsAt);
  }
  for (const gl of groupLessonRows) {
    pushBusy(gl.instructorId, gl.startsAt, gl.endsAt);
    for (const id of gl.coInstructorIds) pushBusy(id, gl.startsAt, gl.endsAt);
  }

  // Le pause fra una guida e l'altra sono blocchi, ma contano come ore
  // OCCUPATE, non come indisponibilità: vedi `splitBlocksByNature`.
  const { unavailability, busy: bufferBlocks } = splitBlocksByNature(blocks);
  for (const block of bufferBlocks) pushBusy(block.instructorId, block.startsAt, block.endsAt);

  const blocksByInstructor = new Map<string, Interval[]>();
  for (const block of unavailability) {
    if (!block.instructorId) continue;
    const list = blocksByInstructor.get(block.instructorId) ?? [];
    list.push({ start: block.startsAt.getTime(), end: block.endsAt.getTime() });
    blocksByInstructor.set(block.instructorId, list);
  }

  // `date` è una colonna DATE: si legge in UTC o slitta di un giorno.
  const closedDays = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
  const days = romeNoonDays(windowStart, windowEnd);

  const byInstructor = new Map<string, AgendaOccupancy>();
  for (const instructorId of instructorIds) {
    const declared = buildDeclaredIntervals({ instructorId, days, resolver, closedDays });
    byInstructor.set(
      instructorId,
      computeAgendaOccupancy({
        declared: clampIntervals(declared, window),
        blocks: clampIntervals(blocksByInstructor.get(instructorId) ?? [], window),
        busy: clampIntervals(busyByInstructor.get(instructorId) ?? [], window),
      }),
    );
  }

  return { byInstructor, measuredUntil: windowEnd.toISOString(), partial };
}


export async function getInstructorDrivingHoursRange(input: {
  instructorId?: string;
  from: string; // YYYY-MM-DD inclusive
  to: string; // YYYY-MM-DD inclusive
}) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    const role = membership.autoscuolaRole;
    const isOwnerOrAdmin = membership.role === "admin" || isOwner(role);
    const isSelfInstructor = isInstructor(role);

    // Resolve target instructors (mirrors getInstructorDrivingHours).
    let targetInstructors: { id: string; name: string; settings: unknown }[];
    if (input.instructorId) {
      if (!isOwnerOrAdmin) {
        const own = await prisma.autoscuolaInstructor.findFirst({
          where: { companyId, userId: membership.userId, status: "active" },
          select: { id: true, name: true, settings: true },
        });
        if (!own || own.id !== input.instructorId) {
          return { success: false, message: "Non autorizzato." };
        }
        targetInstructors = [own];
      } else {
        const instr = await prisma.autoscuolaInstructor.findFirst({
          where: { companyId, id: input.instructorId },
          select: { id: true, name: true, settings: true },
        });
        if (!instr) return { success: false, message: "Istruttore non trovato." };
        targetInstructors = [instr];
      }
    } else if (isOwnerOrAdmin) {
      // REG-1012: anche chi è stato eliminato o disattivato, se ha ore nel periodo.
      targetInstructors = await prisma.autoscuolaInstructor.findMany({
        where: ownerHoursInstructorsWhere({
          companyId,
          start: new Date(input.from + "T00:00:00Z"),
          end: new Date(new Date(input.to + "T00:00:00Z").getTime() + DAY_MS),
        }),
        select: { id: true, name: true, settings: true },
        orderBy: { name: "asc" },
      });
    } else if (isSelfInstructor) {
      const own = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId, userId: membership.userId, status: "active" },
        select: { id: true, name: true, settings: true },
      });
      if (!own) return { success: false, message: "Istruttore non trovato." };
      targetInstructors = [own];
    } else {
      return { success: false, message: "Non autorizzato." };
    }

    if (!targetInstructors.length) {
      return { success: true, data: [] as InstructorHoursRange[] };
    }

    // Range [from 00:00, to+1 00:00) in UTC; granularity by span.
    const rangeStartDate = new Date(input.from + "T00:00:00Z");
    const rangeEndExclusive = new Date(new Date(input.to + "T00:00:00Z").getTime() + DAY_MS);
    const spanDays = Math.round((rangeEndExclusive.getTime() - rangeStartDate.getTime()) / DAY_MS);
    const granularity: "day" | "week" = spanDays <= 14 ? "day" : "week";

    const instructorIds = targetInstructors.map((i) => i.id);
    // REG-585: come nella variante legacy, una guida condivisa conta le ore a
    // ogni istruttore coinvolto — la riga viene espansa una volta per ciascuno.
    const appointmentRows = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        OR: [
          { instructorId: { in: instructorIds } },
          { coInstructors: { some: { instructorId: { in: instructorIds } } } },
        ],
        status: { in: ["completed", "checked_in", "no_show"] },
        type: { notIn: [...ANY_EXAM_TYPES] },
        startsAt: { gte: rangeStartDate, lt: rangeEndExclusive },
      },
      select: {
        instructorId: true,
        startsAt: true,
        endsAt: true,
        coInstructors: { select: { instructorId: true } },
      },
    });
    const targetSet = new Set(instructorIds);
    const appointments = appointmentRows.flatMap((row) => {
      const involved = Array.from(
        new Set(
          [row.instructorId, ...row.coInstructors.map((c) => c.instructorId)].filter(
            (id): id is string => !!id && targetSet.has(id),
          ),
        ),
      );
      return involved.map((instructorId) => ({
        instructorId,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
      }));
    });

    // Lezioni teoriche nello stesso range — categoria separata.
    const theoryBlocks = await prisma.autoscuolaInstructorBlock.findMany({
      where: {
        companyId,
        instructorId: { in: instructorIds },
        reason: "theory_lesson",
        startsAt: { gte: rangeStartDate, lt: rangeEndExclusive },
      },
      select: { instructorId: true, startsAt: true, endsAt: true },
    });

    // Cancellazioni tardive del periodo: `cancelledAt > penaltyCutoffAt`. Il
    // confronto fra due colonne Prisma non lo sa fare, quindi si filtra in JS.
    const lateCandidates = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        instructorId: { in: instructorIds },
        status: "cancelled",
        type: { notIn: [...ANY_EXAM_TYPES] },
        startsAt: { gte: rangeStartDate, lt: rangeEndExclusive },
        cancelledAt: { not: null },
        penaltyCutoffAt: { not: null },
        cancellationKind: "manual_cancel",
      },
      select: {
        instructorId: true,
        startsAt: true,
        endsAt: true,
        cancelledAt: true,
        penaltyCutoffAt: true,
      },
    });
    const lateCancelled = lateCandidates.filter(
      (a) =>
        a.cancelledAt != null &&
        a.penaltyCutoffAt != null &&
        a.cancelledAt.getTime() > a.penaltyCutoffAt.getTime(),
    );

    const occupancy = await loadAgendaOccupancy({
      companyId,
      instructorIds,
      periodStart: rangeStartDate,
      periodEndExclusive: rangeEndExclusive,
    });

    const settingsMap = new Map<string, ReturnType<typeof parseInstructorSettings>>();
    for (const instr of targetInstructors) {
      settingsMap.set(instr.id, parseInstructorSettings(instr.settings));
    }

    const sumTheory = (blocks: { startsAt: Date; endsAt: Date }[]) =>
      blocks.reduce((s, b) => s + Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60000), 0);

    const sumAppts = (
      appts: { startsAt: Date; endsAt: Date | null }[],
      settings: ReturnType<typeof parseInstructorSettings>,
    ) => {
      let total = 0;
      let outside = 0;
      for (const appt of appts) {
        const start = appt.startsAt.getTime();
        const end = appt.endsAt ? appt.endsAt.getTime() : start + 60 * 60 * 1000;
        total += Math.round((end - start) / 60000);
        outside += computeOutsideMinutes(
          appt.startsAt,
          appt.endsAt ?? new Date(start + 60 * 60 * 1000),
          settings.workingHoursStart,
          settings.workingHoursEnd,
        );
      }
      return { total, outside: Math.round(outside) };
    };

    const results: InstructorHoursRange[] = targetInstructors.map((instr) => {
      const settings = settingsMap.get(instr.id)!;
      const instrAppts = appointments.filter((a) => a.instructorId === instr.id);
      const instrTheory = theoryBlocks.filter((b) => b.instructorId === instr.id);
      const buckets: InstructorHoursBucket[] = [];

      if (granularity === "day") {
        for (let t = rangeStartDate.getTime(); t < rangeEndExclusive.getTime(); t += DAY_MS) {
          const dayDate = new Date(t);
          const nextDay = new Date(t + DAY_MS);
          const dayAppts = instrAppts.filter((a) => a.startsAt >= dayDate && a.startsAt < nextDay);
          const { total, outside } = sumAppts(dayAppts, settings);
          const dateStr = dayDate.toISOString().slice(0, 10);
          buckets.push({
            key: dateStr,
            label: ITALY_DAY_LABELS[dayDate.getUTCDay()],
            startDate: dateStr,
            totalMinutes: total,
            outsideWorkingHoursMinutes: outside,
            appointmentCount: dayAppts.length,
            theoryMinutes: sumTheory(instrTheory.filter((b) => b.startsAt >= dayDate && b.startsAt < nextDay)),
          });
        }
      } else {
        // Mon–Sun weeks covering the range.
        const firstMonday = new Date(rangeStartDate);
        const dow = firstMonday.getUTCDay();
        firstMonday.setUTCDate(firstMonday.getUTCDate() - (dow === 0 ? 6 : dow - 1));
        for (let ws = firstMonday.getTime(); ws < rangeEndExclusive.getTime(); ws += 7 * DAY_MS) {
          const weekStartD = new Date(ws);
          const weekEndD = new Date(ws + 7 * DAY_MS);
          const wAppts = instrAppts.filter((a) => a.startsAt >= weekStartD && a.startsAt < weekEndD);
          const { total, outside } = sumAppts(wAppts, settings);
          const startStr = weekStartD.toISOString().slice(0, 10);
          buckets.push({
            key: startStr,
            label: `${weekStartD.getUTCDate()} ${ITALY_MONTH_LABELS[weekStartD.getUTCMonth()].slice(0, 3).toLowerCase()}`,
            startDate: startStr,
            totalMinutes: total,
            outsideWorkingHoursMinutes: outside,
            appointmentCount: wAppts.length,
            theoryMinutes: sumTheory(instrTheory.filter((b) => b.startsAt >= weekStartD && b.startsAt < weekEndD)),
          });
        }
      }

      const lateMinutes = lateCancelled
        .filter((a) => a.instructorId === instr.id)
        .reduce((sum, a) => {
          const start = a.startsAt.getTime();
          const end = a.endsAt ? a.endsAt.getTime() : start + 60 * 60 * 1000;
          return sum + Math.round((end - start) / 60000);
        }, 0);

      return {
        instructorId: instr.id,
        instructorName: instr.name,
        workingHoursStart: settings.workingHoursStart ?? null,
        workingHoursEnd: settings.workingHoursEnd ?? null,
        rangeStart: input.from,
        rangeEnd: input.to,
        granularity,
        total: {
          totalMinutes: buckets.reduce((s, b) => s + b.totalMinutes, 0),
          outsideWorkingHoursMinutes: buckets.reduce((s, b) => s + b.outsideWorkingHoursMinutes, 0),
          appointmentCount: buckets.reduce((s, b) => s + b.appointmentCount, 0),
          theoryMinutes: buckets.reduce((s, b) => s + b.theoryMinutes, 0),
          lateCancellationMinutes: lateMinutes,
        },
        occupancy: occupancy.byInstructor.get(instr.id) ?? EMPTY_OCCUPANCY,
        buckets,
      };
    });

    return {
      success: true,
      data: results,
      // Il futuro non si misura: la pagina lo dice a parole invece di far
      // credere che un periodo non ancora iniziato sia un'agenda vuota.
      measuredUntil: occupancy.measuredUntil,
      partial: occupancy.partial,
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}
