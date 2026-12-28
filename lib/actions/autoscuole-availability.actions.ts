"use server";

import { syncLateAfterChange } from "@/lib/autoscuole/late-notifications";
import { isBookableLessonDuration } from "@/lib/autoscuole/lesson-duration";

import { APP_BLOCKED_CODE, APP_BLOCKED_MESSAGE, isStudentAppBlocked } from "@/lib/autoscuole/fascicolo/app-block";
import {
  countStudentWeeklyLessons,
  exceedsWeeklyLimit,
  formatWeeklyLimit,
  lessonMinutes,
  studentWeeklyUsageByWeek,
  weeklyLimitFrom,
  weekKeyRome,
  weeklyLimitWeeks,
} from "@/lib/autoscuole/weekly-lessons";
import { buildStudentTakeBlockChecker, resolveStudentWeeklyLimit } from "@/lib/autoscuole/student-weekly-limit";
import { romeClock } from "@/lib/autoscuole/rome-day";
import type { DateAvailabilityDayReason } from "@/lib/autoscuole/booking-reject-codes";
import {
  examPriorityBlockedDays,
  isSlotInExamPriorityBlock,
  resolveExamPriorityGate,
  type ExamPriorityDayBlock,
} from "@/lib/autoscuole/exam-priority";
import {
  applyRangeLocations,
  loadValidRangeLocationIds,
  locatedRangeSchema,
  sanitizeRangeLocations,
  sanitizeScheduleByDayLocations,
} from "@/lib/autoscuole/range-locations";
import {
  assertCanWriteAvailability,
  canApproveAvailabilityOverride,
  canReadAvailability,
  AVAILABILITY_READ_FORBIDDEN,
  AVAILABILITY_WRITE_FORBIDDEN,
} from "@/lib/autoscuole/availability-access";
import { OFFER_CHANNELS } from "@/lib/autoscuole/channel-cascade";
import { randomUUID } from "crypto";
import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/db/prisma";
import { Prisma } from "@prisma/client";
import { sendDynamicEmail } from "@/email";
import { formatError } from "@/lib/utils";
import { requireServiceAccess } from "@/lib/service-access";
import { deliverWhatsApp } from "@/lib/autoscuole/whatsapp-delivery";
// REG-604: punto di invio unico. Le offerte conservano `slotFillChannels`.
import {
  EVENT_CHANNELS,
  notifyAutoscuolaUser,
  notifyAutoscuolaUsers,
  PUSH_ONLY,
} from "@/lib/autoscuole/notify";
import { BOOKING_SOURCE } from "@/lib/autoscuole/booking-source";
import { scheduleStudentBookingNotice } from "@/lib/autoscuole/student-booking-notice";
import { sendAutoscuolaPushToUsers } from "@/lib/autoscuole/push";
import {
  prepareAppointmentPaymentSnapshot,
  getGroupLessonPenaltySnapshot,
  checkLessonCredits,
  getAutoscuolaPaymentConfig,
  lessonCreditsTitle,
} from "@/lib/autoscuole/payments";
import { creditCost } from "@/lib/autoscuole/lesson-credit-unit";
import {
  getBookingGovernanceForInstructor,
  isStudentAppBookingEnabled,
  parseBookingGovernanceFromLimits,
} from "@/lib/autoscuole/booking-governance";
import { isInstructor, isOwner, isStudent } from "@/lib/autoscuole/roles";
import { findBestAutoscuolaSlot } from "@/lib/autoscuole/slot-matcher";
import {
  buildVehicleResolutionMaps,
  pickBestInstructorVehicleSet,
  resolveVehiclesForInstructor,
} from "@/lib/autoscuole/vehicle-resolution";
import { vehicleServesLicense } from "@/lib/autoscuole/license";
import { resolveStudentBookingLocationId } from "@/lib/autoscuole/locations";
import {
  loadInstructorLocatedBusy,
  loadStudentLocationContext,
  locationOfCoveringRange,
  passesLocationChangeBuffer,
  scopeResolver,
  withLocationName,
} from "@/lib/autoscuole/location-booking";
import { isWithinRestrictedWindow, pickRestrictedWindowSlots } from "@/lib/autoscuole/restricted-window";
import {
  defaultToAvailabilityRecord,
  narrowToDay,
  overlapsWindowOnDay,
  parseRanges,
  rangesForDay,
  type AvailabilityRecord,
  type TimeRange,
} from "@/lib/autoscuole/availability-record";
import { assignMotoForStudent, eligibleForMotoGroup, hasFreeExactMoto, studentCanSelfJoinMotoGroup, groupMotoFollowCarRequired, type FleetVehicle } from "@/lib/autoscuole/group-moto";
import { findFreeGroupFollowCar } from "@/lib/autoscuole/group-follow-assign";
import {
  FOLLOW_CAR_CATEGORY,
  isFollowCarVehicle,
  parseFollowCarRulesFromLimits,
  requiresFollowCar,
} from "@/lib/autoscuole/follow-car";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  buildAutoscuoleCacheKey,
  hashCacheInput,
  invalidateAutoscuoleCache,
  readAutoscuoleCache,
  writeAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import {
  getCachedCompanyServiceLimits,
  getCachedHolidays,
} from "@/lib/autoscuole/cached-service";
import {
  readAutoBlockSettings,
  reconcileUnpaidAutoBlock,
  getStudentUnpaidTotals,
} from "@/lib/autoscuole/unpaid-auto-block";
import {
  isBookingBlockActive,
  isBookingBlockExpired,
} from "@/lib/autoscuole/booking-block";
import { releaseExpiredManualBlocks } from "@/lib/autoscuole/booking-block-expiry";
import {
  buildStudentBookingPolicy,
  canStudentUseBookingChannel,
  resolveStudentBookingHold,
  studentFreeBookingDeniedMessage,
  studentFreeBookingUntil,
  studentLastMinuteOutOfWindowMessage,
  type StudentBookingChannel,
} from "@/lib/autoscuole/student-booking-policy";
import {
  filterStudentsByBookingChannel,
  loadStudentBookingPolicies,
} from "@/lib/autoscuole/student-booking-policy-loader";
import {
  resolveEffectiveBookingSettings,
  buildCompanyBookingDefaults,
} from "@/lib/autoscuole/instructor-clusters";
import {
  LESSON_POLICY_TYPES,
  isLessonPolicyType,
  getCompatibleLessonTypesForInterval,
  getLessonPolicyTypeLabel,
  getStudentLessonPolicyCoverage,
  normalizeBookingSlotDurations,
  normalizeLessonType,
  parseLessonPolicyFromLimits,
} from "@/lib/autoscuole/lesson-policy";
import {
  computeAnchorAwareEntryPoints,
  computeFreeIntervalsInRange,
} from "@/lib/autoscuole/slot-packing";
import {
  APPOINTMENT_BUSY_SELECT,
  appointmentBusyOwnerIds,
  type BusyAppointment,
} from "@/lib/autoscuole/appointment-busy";
import {
  addGroupLessonBusyIntervals,
  fetchGroupLessonBusyRows,
} from "@/lib/autoscuole/group-lesson-busy";
import {
  createLessonBufferBlock,
  resolveLessonBufferMinutes,
} from "@/lib/autoscuole/lesson-buffer";
import {
  buildSlotAssignmentContext,
  resolveSlotAssignmentForStudent,
} from "@/lib/autoscuole/slot-assignment";
import { ROLE_FORBIDDEN_MESSAGE, isStaffMember } from "@/lib/autoscuole/access";
import { ANY_EXAM_TYPES } from "@/lib/autoscuole/exam-kind";

const slotSchema = z.object({
  ownerType: z.enum(["student", "instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  startsAt: z.string(),
  endsAt: z.string(),
  startsAt2: z.string().optional(),
  endsAt2: z.string().optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
  weeks: z.number().int().min(1).max(12).optional(),
  // REG-705c: ogni fascia può avere un luogo (sanificato in scrittura).
  ranges: z.array(locatedRangeSchema).optional(),
  // Per-weekday schedule: { "1": [{startMinutes,endMinutes}], ... }. When present
  // it is authoritative; the flat daysOfWeek/ranges/startsAt fields are derived
  // from a representative day for legacy/back-compat consumers.
  scheduleByDay: z.record(
    z.string().regex(/^[0-6]$/),
    z.array(locatedRangeSchema),
  ).optional(),
});

const deleteSlotsSchema = z.object({
  ownerType: z.enum(["student", "instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  startsAt: z.string(),
  endsAt: z.string(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
  weeks: z.number().int().min(1).max(12).optional(),
});

const getSlotsSchema = z.object({
  ownerType: z.enum(["student", "instructor", "vehicle"]).optional(),
  ownerId: z.string().uuid().optional(),
  date: z.string().optional(),
  // Optional inclusive date range. When both are provided, slots for every
  // day in [from, to] are returned in a single response (mobile uses this to
  // fetch a whole week in one call instead of one request per day).
  from: z.string().optional(),
  to: z.string().optional(),
});

const bookingRequestSchema = z.object({
  studentId: z.string().uuid(),
  preferredDate: z.string(),
  durationMinutes: z.number().int().min(30).max(120),
  preferredStartTime: z.string().optional(),
  preferredEndTime: z.string().optional(),
  lessonType: z.string().optional(),
  maxDays: z.number().int().min(0).max(7).optional(),
  selectedStartsAt: z.string().optional(),
  // REG-705d: luogo dello slot scelto (dalla lista slot). Assente = nessun
  // vincolo (app vecchie); null = solo fasce senza luogo; uuid = solo quel luogo.
  locationId: z.string().uuid().nullable().optional(),
  excludeStartsAt: z.string().optional(),
  requestId: z.string().uuid().optional(),
  instructorId: z.string().uuid().optional(),
});

const bookingOptionsSchema = z.object({
  studentId: z.string().uuid(),
});

const instructorBookingSuggestSchema = z.object({
  studentId: z.string().uuid(),
  preferredDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const respondOfferSchema = z.object({
  offerId: z.string().uuid(),
  studentId: z.string().uuid(),
  response: z.enum(["accept", "decline"]),
});

const getWaitlistOffersSchema = z.object({
  studentId: z.string().uuid(),
  limit: z.number().int().min(1).max(20).optional(),
});

const SLOT_MINUTES = 30;
const DEFAULT_MAX_DAYS = 4;
const DURATION_PRIORITY = [60, 50, 45, 30, 90, 120] as const;
const AUTOSCUOLA_TIMEZONE = "Europe/Rome";
const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const invalidateAgendaAndPaymentsCache = async (companyId: string) => {
  syncLateAfterChange(companyId);
  await invalidateAutoscuoleCache({
    companyId,
    segments: [
      AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
      AUTOSCUOLE_CACHE_SEGMENTS.PAYMENTS,
    ],
  });
};

type CalendarDateParts = {
  year: number;
  month: number;
  day: number;
};

const zonedFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: AUTOSCUOLA_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const getZonedParts = (date: Date) => {
  const parts = zonedFormatter.formatToParts(date);
  const readPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    year: Number(readPart("year")),
    month: Number(readPart("month")),
    day: Number(readPart("day")),
    weekday: readPart("weekday"),
    hour: Number(readPart("hour")),
    minute: Number(readPart("minute")),
    second: Number(readPart("second")),
  };
};

const getTimeZoneOffsetMinutes = (date: Date) => {
  const parts = getZonedParts(date);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return (asUtc - date.getTime()) / 60000;
};

const toTimeZoneDate = (
  parts: CalendarDateParts,
  hours: number,
  minutes: number,
) => {
  const baseUtc = Date.UTC(parts.year, parts.month - 1, parts.day, hours, minutes, 0, 0);
  const firstPass = new Date(baseUtc);
  const firstOffset = getTimeZoneOffsetMinutes(firstPass);
  let timestamp = baseUtc - firstOffset * 60000;
  const secondPass = new Date(timestamp);
  const secondOffset = getTimeZoneOffsetMinutes(secondPass);
  if (secondOffset !== firstOffset) {
    timestamp = baseUtc - secondOffset * 60000;
  }
  return new Date(timestamp);
};


const pickSuggestedDuration = (durations: number[]) => {
  for (const preferred of DURATION_PRIORITY) {
    if (durations.includes(preferred)) return preferred;
  }
  return durations[0] ?? 60;
};

const minutesFromDate = (date: Date) => {
  const parts = getZonedParts(date);
  return parts.hour * 60 + parts.minute;
};

const dayOfWeekFromDate = (date: Date) => {
  const weekday = getZonedParts(date).weekday;
  return WEEKDAY_TO_INDEX[weekday] ?? date.getUTCDay();
};

const normalizeDays = (days: number[] | undefined) =>
  Array.from(new Set((days ?? []).filter((day) => day >= 0 && day <= 6))).sort();

const parseTime = (value?: string) => {
  if (!value) return null;
  const [rawHours, rawMinutes] = value.split(":");
  const hours = Number(rawHours);
  const minutes = Number(rawMinutes);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return { hours, minutes };
};

const parseDateOnly = (value: string) => {
  const parts = value.split("-");
  if (parts.length === 3) {
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    if (!Number.isNaN(year) && !Number.isNaN(month) && !Number.isNaN(day)) {
      return {
        year,
        month,
        day,
      };
    }
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  const zoned = getZonedParts(parsed);
  return {
    year: zoned.year,
    month: zoned.month,
    day: zoned.day,
  };
};

const addDaysToDateParts = (parts: CalendarDateParts, days: number) => {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  date.setUTCDate(date.getUTCDate() + days);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
};

/** Le date «YYYY-MM-DD» da `from` a `to` compresi. */
const listDateKeys = (from: CalendarDateParts, to: CalendarDateParts): string[] => {
  const keys: string[] = [];
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  for (let cur = { ...from }; Date.UTC(cur.year, cur.month - 1, cur.day) <= toMs; cur = addDaysToDateParts(cur, 1)) {
    keys.push(`${cur.year}-${String(cur.month).padStart(2, "0")}-${String(cur.day).padStart(2, "0")}`);
  }
  return keys;
};

const getDayOfWeekFromDateParts = (parts: CalendarDateParts) =>
  new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();

const getDayBoundsForDate = (date: Date) => {
  const zoned = getZonedParts(date);
  const start = toTimeZoneDate(
    { year: zoned.year, month: zoned.month, day: zoned.day },
    0,
    0,
  );
  const nextDay = addDaysToDateParts(
    { year: zoned.year, month: zoned.month, day: zoned.day },
    1,
  );
  const end = toTimeZoneDate(nextDay, 0, 0);
  return { start, end };
};


const getSlotEnd = (start: Date, durationMinutes: number) => {
  const end = new Date(start);
  end.setMinutes(end.getMinutes() + durationMinutes);
  return end;
};

// ── Override resolution helpers ─────────────────────────

// REG-802: gli helper puri della disponibilità risolta (parse, `rangesForDay`,
// `narrowToDay`, `defaultToAvailabilityRecord`) stanno in
// `lib/autoscuole/availability-record.ts`, condivisi con slot-matcher e scambi.

/**
 * Returns the Monday (ISO week start) for a given date in Europe/Rome timezone.
 */
const getWeekStart = (date: Date): Date => {
  const parts = getZonedParts(date);
  const weekday = WEEKDAY_TO_INDEX[parts.weekday] ?? 0; // 0=Sun..6=Sat
  const daysBack = weekday === 0 ? 6 : weekday - 1;
  const monday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - daysBack));
  return monday;
};

/**
 * Resolves effective availability for a single owner on a given date.
 * If a daily override exists for that date, uses it. Otherwise falls back to the default.
 */
export const resolveEffectiveAvailability = async (
  companyId: string,
  ownerType: string,
  ownerId: string,
  date: Date,
): Promise<AvailabilityRecord | null> => {
  const zoned = getZonedParts(date);
  const dayOfWeek = WEEKDAY_TO_INDEX[zoned.weekday] ?? 0;
  const dateISO = `${zoned.year}-${String(zoned.month).padStart(2, "0")}-${String(zoned.day).padStart(2, "0")}`;

  const override = await prisma.autoscuolaDailyAvailabilityOverride.findUnique({
    where: {
      companyId_ownerType_ownerId_date: {
        companyId,
        ownerType,
        ownerId,
        date: new Date(dateISO + "T00:00:00Z"),
      },
    },
  });
  if (override) {
    return { daysOfWeek: [dayOfWeek], ranges: parseRanges(override.ranges) };
  }

  const base = await prisma.autoscuolaWeeklyAvailability.findFirst({
    where: { companyId, ownerType, ownerId },
  });
  if (!base) return null;
  return narrowToDay(defaultToAvailabilityRecord(base), dayOfWeek);
};

type OverrideRaw = { ownerId: string; date: Date | string; ranges: unknown };

/**
 * Batch-fetches daily overrides for multiple owners across a date range.
 * Returns a function (ownerId, date) => AvailabilityRecord | null.
 *
 * For overrides, uses the ranges JSON from the daily override.
 * For defaults, converts the base record using defaultToAvailabilityRecord.
 */
export const buildAvailabilityResolver = async (
  companyId: string,
  ownerType: string,
  ownerIds: string[],
  rangeStart: Date,
  rangeEnd: Date,
) => {
  const [overrides, defaults] = await Promise.all([
    ownerIds.length
      ? prisma.autoscuolaDailyAvailabilityOverride.findMany({
          where: {
            companyId,
            ownerType,
            ownerId: { in: ownerIds },
            date: { gte: rangeStart, lte: rangeEnd },
          },
        })
      : Promise.resolve([] as OverrideRaw[]),
    ownerIds.length
      ? prisma.autoscuolaWeeklyAvailability.findMany({
          where: { companyId, ownerType, ownerId: { in: ownerIds } },
        })
      : Promise.resolve([]),
  ]);

  // Build override map: key = `${ownerId}:${YYYY-MM-DD}`
  const overrideMap = new Map<string, TimeRange[]>();
  for (const o of overrides) {
    const d = new Date(o.date);
    const dateISO = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    const key = `${o.ownerId}:${dateISO}`;
    overrideMap.set(key, parseRanges(o.ranges));
  }
  const defaultMap = new Map<string, AvailabilityRecord>();
  for (const d of defaults) {
    defaultMap.set(d.ownerId, defaultToAvailabilityRecord(d));
  }

  return {
    /**
     * Resolves availability for an owner on a specific date.
     * If a daily override exists, uses its ranges.
     * Otherwise falls back to the default.
     */
    resolve(ownerId: string, date: Date): AvailabilityRecord | null {
      const zoned = getZonedParts(date);
      const dayOfWeek = WEEKDAY_TO_INDEX[zoned.weekday] ?? 0;
      const dateISO = `${zoned.year}-${String(zoned.month).padStart(2, "0")}-${String(zoned.day).padStart(2, "0")}`;
      const key = `${ownerId}:${dateISO}`;
      const ranges = overrideMap.get(key);
      if (ranges !== undefined) {
        return { daysOfWeek: [dayOfWeek], ranges };
      }
      const base = defaultMap.get(ownerId);
      return base ? narrowToDay(base, dayOfWeek) : null;
    },
    /** Check if an override exists for a given owner + date */
    hasOverride(ownerId: string, date: Date): boolean {
      const zoned = getZonedParts(date);
      const dateISO = `${zoned.year}-${String(zoned.month).padStart(2, "0")}-${String(zoned.day).padStart(2, "0")}`;
      const key = `${ownerId}:${dateISO}`;
      return overrideMap.has(key);
    },
    defaultMap,
  };
};

const isAvailabilityCovering = (
  availability: AvailabilityRecord | null | undefined,
  startsAt: Date,
  endsAt: Date,
) => {
  if (!availability) return false;
  const dayOfWeek = dayOfWeekFromDate(startsAt);
  const dayRanges = rangesForDay(availability, dayOfWeek);
  if (!dayRanges.length) return false;
  const startMin = minutesFromDate(startsAt);
  const endMin = minutesFromDate(endsAt);
  return dayRanges.some(
    (r) => r.endMinutes > r.startMinutes && startMin >= r.startMinutes && endMin <= r.endMinutes,
  );
};

const hasAppointmentConflict = (
  appointments: Array<{ startsAt: Date; endsAt: Date | null }>,
  startsAt: Date,
  endsAt: Date,
) =>
  appointments.some((appointment) => {
    const appointmentEnd =
      appointment.endsAt ?? getSlotEnd(appointment.startsAt, SLOT_MINUTES);
    return appointment.startsAt < endsAt && appointmentEnd > startsAt;
  });

const ensureStudentMembership = async (companyId: string, studentId: string) =>
  prisma.companyMember.findFirst({
    where: {
      companyId,
      autoscuolaRole: "STUDENT",
      userId: studentId,
    },
    select: { userId: true, licenseCategory: true, transmission: true },
  });

/** The student's pursued license (category + transmission), used to filter vehicles. */
const getStudentLicense = async (companyId: string, studentId: string) =>
  prisma.companyMember.findUnique({
    where: { companyId_userId: { companyId, userId: studentId } },
    select: { licenseCategory: true, transmission: true },
  });

/**
 * Build the `matchesLicenseCategory(vehicleId)` predicate for the slot matcher:
 * a vehicle is eligible only if its category+transmission serve the student's
 * pursued license. Null on either side is permissive (see vehicleServesLicense).
 */
const buildMatchesLicenseCategory = (
  activeVehicles: Array<{
    id: string;
    licenseCategory?: string | null;
    transmission?: string | null;
  }>,
  student: { licenseCategory?: string | null; transmission?: string | null } | null,
) => {
  const byId = new Map(activeVehicles.map((v) => [v.id, v]));
  return (vehicleId: string) => {
    const vehicle = byId.get(vehicleId);
    if (!vehicle) return false;
    return vehicleServesLicense(vehicle, student ?? {});
  };
};

const buildMatchesFollowCar = (
  activeVehicles: Array<{ id: string; licenseCategory?: string | null }>,
) => {
  const byId = new Map(activeVehicles.map((v) => [v.id, v]));
  return (vehicleId: string) => {
    const vehicle = byId.get(vehicleId);
    if (!vehicle) return false;
    return isFollowCarVehicle(vehicle);
  };
};

const ensureStudentCanBookFromApp = async ({
  companyId,
  membership,
  studentId,
  channel = "free",
}: {
  companyId: string;
  membership: { role: string; autoscuolaRole: string | null; userId: string };
  studentId: string;
  /**
   * Canale con cui l'allievo prende la guida (prenotazione «solo eccezioni»):
   * `free` = prenotazione libera (con l'eccezione «ultimo minuto» limitata a
   * `bookableUntil`), `slot_fill` = offerta slot liberato.
   */
  channel?: Extract<StudentBookingChannel, "free" | "slot_fill">;
}) => {
  if (membership.role === "admin" || isOwner(membership.autoscuolaRole)) {
    return { allowed: true as const, settings: null, limits: null, bookableUntil: null };
  }
  if (membership.autoscuolaRole !== "STUDENT") {
    return {
      allowed: false as const,
      message: "Prenotazione da app non consentita per questo ruolo.",
    };
  }
  if (membership.userId !== studentId) {
    return {
      allowed: false as const,
      message: "Puoi prenotare solo per il tuo profilo allievo.",
    };
  }

  // Read the membership row (block + phase gate) and the service limits in
  // parallel — they are independent.
  //   AWAITING → l'autoscuola non ha ancora attivato il percorso
  //   TEORIA   → ha il modulo quiz ma non ha ancora il foglio rosa
  // PRATICA e PATENTATO sono entrambi ammessi per coerenza.
  const [studentMembership, limits] = await Promise.all([
    prisma.companyMember.findFirst({
      where: {
        companyId,
        userId: studentId,
        autoscuolaRole: "STUDENT",
      },
      select: {
        bookingBlocked: true,
        bookingBlockReason: true,
        bookingBlockUntil: true,
        unpaidBlockClearedAtCount: true,
        unpaidBlockClearedAtMinutes: true,
        studentPhase: true,
        selfRegistered: true,
        licenseCategory: true,
      },
    }),
    getCachedCompanyServiceLimits(companyId),
  ]);

  // Blocco automatico per debito: se attivo, riconcilia lo stato dell'allievo con
  // il suo debito corrente PRIMA di controllare il blocco, così l'enforcement
  // scatta esattamente al momento della prenotazione (non solo quando il titolare
  // apre la lista allievi). Query extra solo quando la feature è accesa.
  // Blocco manuale a tempo (REG-442): se la scadenza è passata il blocco non
  // vale più — rilascialo qui, così l'automatismo per debito (sotto) torna
  // padrone della riga invece di vedere un blocco "manual" intoccabile.
  const blockExpired = studentMembership
    ? isBookingBlockExpired(studentMembership)
    : false;
  if (blockExpired) {
    await releaseExpiredManualBlocks({ companyId, userId: studentId });
  }
  let bookingBlocked = studentMembership
    ? isBookingBlockActive(studentMembership)
    : false;
  let blockReason: string | null = bookingBlocked ? studentMembership?.bookingBlockReason ?? null : null;
  if (studentMembership) {
    const autoBlockSettings = readAutoBlockSettings(limits);
    if (autoBlockSettings.enabled) {
      const unpaid = await getStudentUnpaidTotals(companyId, studentId);
      const reconciled = await reconcileUnpaidAutoBlock({
        companyId,
        userId: studentId,
        state: {
          bookingBlocked: blockExpired ? false : studentMembership.bookingBlocked,
          bookingBlockReason: blockExpired
            ? null
            : (studentMembership.bookingBlockReason as
                | "manual"
                | "unpaid_threshold"
                | null) ?? null,
          unpaidBlockClearedAtCount: studentMembership.unpaidBlockClearedAtCount ?? null,
          unpaidBlockClearedAtMinutes: studentMembership.unpaidBlockClearedAtMinutes ?? null,
        },
        unpaid,
        settings: autoBlockSettings,
      });
      bookingBlocked = reconciled.bookingBlocked;
      blockReason = reconciled.bookingBlocked ? reconciled.bookingBlockReason ?? null : null;
    }
  }
  if (bookingBlocked) {
    return {
      allowed: false as const,
      code: blockReason === "unpaid_threshold" ? ("UNPAID_THRESHOLD" as const) : ("BOOKING_SUSPENDED" as const),
      message:
        "Le tue prenotazioni sono temporaneamente sospese. Contatta la segreteria.",
    };
  }
  // REG-981: app bloccata dalla segreteria («Blocca app»). Le guide già
  // prenotate restano; le nuove no.
  if (studentMembership && (await isStudentAppBlocked(companyId, studentId))) {
    return { allowed: false as const, code: APP_BLOCKED_CODE, message: APP_BLOCKED_MESSAGE };
  }
  if (studentMembership?.studentPhase === "AWAITING") {
    return {
      allowed: false as const,
      code: "PHASE_AWAITING" as const,
      message:
        "Il tuo percorso non è ancora stato attivato dall'autoscuola.",
    };
  }
  if (studentMembership?.studentPhase === "TEORIA") {
    return {
      allowed: false as const,
      code: "PHASE_THEORY" as const,
      message:
        "Le lezioni di guida saranno disponibili dopo l'esame di teoria.",
    };
  }
  // REG-410 — server-side backstop for the license-path gate: a student who
  // signed up in autonomy MUST have picked their percorso patente before they
  // can book. This is un-bypassable — it holds in EVERY bookable phase, so an
  // owner advancing the phase from the web (e.g. AWAITING → PRATICA) never
  // unlocks booking for a self-registered student with no license. The mobile
  // gate normally makes them pick first; this guards older app builds / any
  // client that skips the gate, and closes the null-license data hole.
  if (studentMembership?.selfRegistered && !studentMembership.licenseCategory) {
    return {
      allowed: false as const,
      code: "LICENSE_MISSING" as const,
      message:
        "Seleziona il tuo percorso patente nell'app prima di prenotare le guide.",
    };
  }

  // Resolve cluster-aware governance (instructor cluster override → company default).
  const effective = await resolveEffectiveBookingSettings(companyId, studentId, buildCompanyBookingDefaults(limits));
  // Prenotazione «solo eccezioni»: blocco e fase sono già stati controllati
  // sopra, qui conta solo modalità + canale.
  const policy = buildStudentBookingPolicy({
    appBookingActors: effective.appBookingActors,
    exceptions: effective.studentBookingExceptions,
  });
  if (!canStudentUseBookingChannel(policy, channel)) {
    return {
      allowed: false as const,
      message:
        channel === "slot_fill"
          ? "Questo posto non si può prenotare dall'app: le guide le fissa la tua autoscuola."
          : studentFreeBookingDeniedMessage(policy),
    };
  }
  // Return the resolved cluster settings AND limits so the caller can reuse
  // them instead of fetching/resolving a second time. `bookableUntil` ≠ null =
  // eccezione «ultimo minuto»: solo slot che iniziano prima di quell'istante.
  const bookableUntil = channel === "free" ? studentFreeBookingUntil(policy) : null;
  return { allowed: true as const, settings: effective, limits, policy, bookableUntil };
};

/**
 * REG-784 — con «Servono crediti per prenotare» l'allievo che prenota da solo
 * deve avere il costo pieno della guida. Restituisce l'errore da mandare
 * all'app (codice `LESSON_CREDITS_REQUIRED`, titolo corto e una riga), oppure
 * null se può prenotare. Lo staff non passa di qui: viene avvisato e conferma.
 */
async function studentLessonCreditsBlock(companyId: string, studentId: string, startsAt: Date, endsAt: Date | null) {
  const config = await getAutoscuolaPaymentConfig({ companyId });
  const check = await checkLessonCredits({
    companyId,
    studentId,
    cost: creditCost(config.lessonCreditUnit, startsAt, endsAt),
  });
  if (check.enough) return null;
  return {
    success: false as const,
    code: "LESSON_CREDITS_REQUIRED" as const,
    message: `${lessonCreditsTitle(check)}. Ricarica in segreteria e prenoti.`,
    lessonCreditsData: { ...check, title: lessonCreditsTitle(check) },
  };
}

export async function createAvailabilitySlots(input: z.infer<typeof slotSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = slotSchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, payload.ownerType, payload.ownerId);
    if (denied) return { success: false, message: denied };
    const start = new Date(payload.startsAt);
    const end = new Date(payload.endsAt);
    const daysOfWeek = normalizeDays(payload.daysOfWeek);

    if (!daysOfWeek.length && !payload.scheduleByDay) {
      return { success: false, message: "Seleziona almeno un giorno." };
    }

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return { success: false, message: "Intervallo non valido." };
    }

    const startMinutes = minutesFromDate(start);
    const endMinutes = minutesFromDate(end);
    if (endMinutes <= startMinutes) {
      return { success: false, message: "Intervallo non valido." };
    }

    let startMinutes2: number | null = null;
    let endMinutes2: number | null = null;
    if (payload.startsAt2 && payload.endsAt2) {
      const start2 = new Date(payload.startsAt2);
      const end2 = new Date(payload.endsAt2);
      if (!Number.isNaN(start2.getTime()) && !Number.isNaN(end2.getTime())) {
        startMinutes2 = minutesFromDate(start2);
        endMinutes2 = minutesFromDate(end2);
        if (endMinutes2 <= startMinutes2) {
          startMinutes2 = null;
          endMinutes2 = null;
        }
      }
    }

    // Build ranges: if explicit ranges provided, use them; otherwise build from flat fields
    const ranges: TimeRange[] = payload.ranges?.length
      ? (payload.ranges as TimeRange[])
      : (() => {
          const r: TimeRange[] = [{ startMinutes, endMinutes }];
          if (startMinutes2 != null && endMinutes2 != null && endMinutes2 > startMinutes2) {
            r.push({ startMinutes: startMinutes2, endMinutes: endMinutes2 });
          }
          return r;
        })();

    // ── Per-weekday schedule (authoritative when provided) ──
    // When `scheduleByDay` is present it is persisted to `rangesByDay` and the
    // flat fields below are derived from the first active day so legacy readers
    // still get a sensible representative. When absent, `rangesByDay` is cleared
    // (a shared-hours save reverts the record to the legacy model).
    let rangesByDayJson: Record<string, TimeRange[]> | null = null;
    let finalDaysOfWeek = daysOfWeek;
    let finalRanges = ranges;
    let finalStartMinutes = startMinutes;
    let finalEndMinutes = endMinutes;
    let finalStartMinutes2 = startMinutes2;
    let finalEndMinutes2 = endMinutes2;

    if (payload.scheduleByDay) {
      const map: Record<string, TimeRange[]> = {};
      const activeDays: number[] = [];
      for (const [k, v] of Object.entries(payload.scheduleByDay)) {
        const dayRanges = (v as TimeRange[]).filter((r) => r.endMinutes > r.startMinutes);
        if (dayRanges.length) {
          map[k] = dayRanges;
          activeDays.push(Number(k));
        }
      }
      if (!activeDays.length) {
        return { success: false, message: "Seleziona almeno un giorno." };
      }
      activeDays.sort((a, b) => a - b);
      const rep = map[String(activeDays[0])];
      rangesByDayJson = map;
      finalDaysOfWeek = activeDays;
      finalRanges = rep;
      finalStartMinutes = rep[0].startMinutes;
      finalEndMinutes = rep[0].endMinutes;
      finalStartMinutes2 = rep[1]?.startMinutes ?? null;
      finalEndMinutes2 = rep[1]?.endMinutes ?? null;
    }

    // REG-705c: tiene il luogo delle fasce solo se valido (e mai sui veicoli).
    {
      const clean = await sanitizeScheduleByDayLocations(
        membership.companyId,
        payload.ownerType,
        rangesByDayJson ?? {},
        finalRanges,
      );
      if (rangesByDayJson) rangesByDayJson = clean.scheduleByDay;
      finalRanges = clean.extra;
    }

    const availability = await prisma.autoscuolaWeeklyAvailability.upsert({
      where: {
        companyId_ownerType_ownerId: {
          companyId: membership.companyId,
          ownerType: payload.ownerType,
          ownerId: payload.ownerId,
        },
      },
      update: {
        daysOfWeek: finalDaysOfWeek,
        startMinutes: finalStartMinutes,
        endMinutes: finalEndMinutes,
        startMinutes2: finalStartMinutes2,
        endMinutes2: finalEndMinutes2,
        ranges: finalRanges,
        rangesByDay: rangesByDayJson ?? Prisma.DbNull,
      },
      create: {
        companyId: membership.companyId,
        ownerType: payload.ownerType,
        ownerId: payload.ownerId,
        daysOfWeek: finalDaysOfWeek,
        startMinutes: finalStartMinutes,
        endMinutes: finalEndMinutes,
        startMinutes2: finalStartMinutes2,
        endMinutes2: finalEndMinutes2,
        ranges: finalRanges,
        rangesByDay: rangesByDayJson ?? Prisma.DbNull,
      },
    });

    if (payload.ownerType === "instructor" || payload.ownerType === "vehicle") {
      const ownerField =
        payload.ownerType === "instructor"
          ? { instructorId: payload.ownerId }
          : { vehicleId: payload.ownerId };

      // Reset the override-approved flag so these appointments are re-checked
      await prisma.autoscuolaAppointment.updateMany({
        where: {
          companyId: membership.companyId,
          ...ownerField,
          startsAt: { gt: new Date() },
          status: { in: ["scheduled", "confirmed", "checked_in"] },
          availabilityOverrideApproved: true,
        },
        data: { availabilityOverrideApproved: false },
      });
    }

    // REG-794: come il salvataggio web della settimana tipo
    // (`setAutoscuolaInstructorWeeklyAvailability`), così l'agenda web vede
    // subito le fasce salvate dall'app.
    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    return { success: true, data: { count: availability ? 1 : 0 } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function deleteAvailabilitySlots(input: z.infer<typeof deleteSlotsSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = deleteSlotsSchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, payload.ownerType, payload.ownerId);
    if (denied) return { success: false, message: denied };
    const deleted = await prisma.autoscuolaWeeklyAvailability.deleteMany({
      where: {
        companyId: membership.companyId,
        ownerType: payload.ownerType,
        ownerId: payload.ownerId,
      },
    });

    // NOTE: We intentionally do NOT cancel future appointments here.
    // This function is called as a "reset" step before createAvailabilitySlots,
    // which will then check future appointments against the NEW availability
    // and only cancel those that no longer fit. Cancelling here would
    // destroy all appointments even when the user is just re-saving
    // the same or similar availability.

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    return { success: true, data: { count: deleted.count } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getAvailabilitySlots(input: z.infer<typeof getSlotsSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getSlotsSchema.parse(input);
    // REG-802: l'allievo legge solo le sue fasce (vedi availability-access).
    if (!canReadAvailability(membership, payload.ownerType, payload.ownerId)) {
      return { success: false, message: AVAILABILITY_READ_FORBIDDEN };
    }

    const isoFor = (p: CalendarDateParts) =>
      `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;

    // Resolve the list of days to compute: either a single `date` (legacy) or
    // an inclusive `from`..`to` range (capped at 31 days).
    let dayPartsList: CalendarDateParts[] = [];
    if (payload.from && payload.to) {
      const fromParts = parseDateOnly(payload.from);
      const toParts = parseDateOnly(payload.to);
      if (!fromParts || !toParts) {
        return { success: false, message: "Intervallo date non valido." };
      }
      const cursor = new Date(Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day));
      const end = new Date(Date.UTC(toParts.year, toParts.month - 1, toParts.day));
      let guard = 0;
      while (cursor.getTime() <= end.getTime() && guard < 31) {
        dayPartsList.push({
          year: cursor.getUTCFullYear(),
          month: cursor.getUTCMonth() + 1,
          day: cursor.getUTCDate(),
        });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
        guard += 1;
      }
    } else if (payload.date) {
      const dayParts = parseDateOnly(payload.date);
      if (!dayParts) {
        return { success: false, message: "Data non valida." };
      }
      dayPartsList = [dayParts];
    }

    if (dayPartsList.length === 0) {
      return { success: true, data: [] };
    }

    const availabilityWhere: Record<string, unknown> = {
      companyId: membership.companyId,
    };
    if (payload.ownerType) availabilityWhere.ownerType = payload.ownerType;
    if (payload.ownerId) availabilityWhere.ownerId = payload.ownerId;

    // Fetch base availabilities once for the whole range.
    const baseAvailabilities = await prisma.autoscuolaWeeklyAvailability.findMany({
      where: availabilityWhere,
    });

    // Fetch every daily override spanning the range in a single query.
    const firstISO = isoFor(dayPartsList[0]);
    const lastISO = isoFor(dayPartsList[dayPartsList.length - 1]);
    const overrideWhere: Record<string, unknown> = {
      companyId: membership.companyId,
      date:
        dayPartsList.length === 1
          ? new Date(firstISO + "T00:00:00Z")
          : {
              gte: new Date(firstISO + "T00:00:00Z"),
              lte: new Date(lastISO + "T00:00:00Z"),
            },
    };
    if (payload.ownerType) overrideWhere.ownerType = payload.ownerType;
    if (payload.ownerId) overrideWhere.ownerId = payload.ownerId;

    const overrides = await prisma.autoscuolaDailyAvailabilityOverride.findMany({
      where: overrideWhere,
    });

    // Index overrides by their date (YYYY-MM-DD) for per-day lookups.
    type OverrideRow = (typeof overrides)[number];
    const overridesByDate = new Map<string, OverrideRow[]>();
    for (const o of overrides) {
      const dateKey = o.date.toISOString().slice(0, 10);
      const arr = overridesByDate.get(dateKey);
      if (arr) arr.push(o);
      else overridesByDate.set(dateKey, [o]);
    }

    type SlotAvailability = AvailabilityRecord & { ownerType: string; ownerId: string };
    const slots: Array<{
      id: string;
      companyId: string;
      ownerType: string;
      ownerId: string;
      startsAt: Date;
      endsAt: Date;
      status: string;
      createdAt: Date;
      updatedAt: Date;
    }> = [];

    for (const dayParts of dayPartsList) {
      const dayOfWeek = getDayOfWeekFromDateParts(dayParts);
      const dayOverrides = overridesByDate.get(isoFor(dayParts)) ?? [];

      // Build a map: ownerKey → AvailabilityRecord resolved for this day.
      const overrideByOwner = new Map<string, AvailabilityRecord>();
      for (const o of dayOverrides) {
        const key = `${o.ownerType}:${o.ownerId}`;
        overrideByOwner.set(key, { daysOfWeek: [dayOfWeek], ranges: parseRanges(o.ranges) });
      }

      // Merge: override wins over base; base converted otherwise.
      const availabilities: SlotAvailability[] = [];
      const seenOwners = new Set<string>();
      for (const base of baseAvailabilities) {
        const key = `${base.ownerType}:${base.ownerId}`;
        seenOwners.add(key);
        const overrideEntry = overrideByOwner.get(key);
        if (overrideEntry) {
          availabilities.push({ ...overrideEntry, ownerType: base.ownerType, ownerId: base.ownerId });
        } else {
          availabilities.push({ ...defaultToAvailabilityRecord(base), ownerType: base.ownerType, ownerId: base.ownerId });
        }
      }
      // Override-only owners (no base record).
      for (const o of dayOverrides) {
        const key = `${o.ownerType}:${o.ownerId}`;
        if (!seenOwners.has(key)) {
          const entry = overrideByOwner.get(key);
          if (entry) {
            availabilities.push({ ...entry, ownerType: o.ownerType, ownerId: o.ownerId });
          }
        }
      }

      for (const availability of availabilities) {
        const dayRanges = rangesForDay(availability, dayOfWeek);
        if (!dayRanges.length) continue;
        for (const range of dayRanges) {
          if (range.endMinutes <= range.startMinutes) continue;
          const startMinutes = Math.ceil(range.startMinutes / SLOT_MINUTES) * SLOT_MINUTES;
          const lastStart = range.endMinutes - SLOT_MINUTES;
          for (let minutes = startMinutes; minutes <= lastStart; minutes += SLOT_MINUTES) {
            const startsAt = toTimeZoneDate(dayParts, Math.floor(minutes / 60), minutes % 60);
            const endsAt = new Date(startsAt.getTime() + SLOT_MINUTES * 60 * 1000);
            slots.push({
              id: randomUUID(),
              companyId: membership.companyId,
              ownerType: availability.ownerType,
              ownerId: availability.ownerId,
              startsAt,
              endsAt,
              status: "open",
              createdAt: startsAt,
              updatedAt: startsAt,
            });
          }
        }
      }
    }

    slots.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

    return { success: true, data: slots };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

const getDefaultAvailabilitySchema = z.object({
  ownerType: z.enum(["student", "instructor", "vehicle"]),
  ownerId: z.string().uuid(),
});

export async function getDefaultAvailability(input: z.infer<typeof getDefaultAvailabilitySchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getDefaultAvailabilitySchema.parse(input);
    // REG-802: l'allievo legge solo le sue preferenze (vedi availability-access).
    if (!canReadAvailability(membership, payload.ownerType, payload.ownerId)) {
      return { success: false, message: AVAILABILITY_READ_FORBIDDEN };
    }

    const record = await prisma.autoscuolaWeeklyAvailability.findFirst({
      where: {
        companyId: membership.companyId,
        ownerType: payload.ownerType,
        ownerId: payload.ownerId,
      },
    });

    if (!record) {
      return { success: true, data: null };
    }

    const resolved = defaultToAvailabilityRecord(record);
    // Always expose a per-day map so the mobile editor can paint per-weekday
    // rows. Legacy records (no rangesByDay) are projected by applying the shared
    // ranges to each active day.
    const scheduleByDay: Record<number, TimeRange[]> =
      resolved.rangesByDay ??
      Object.fromEntries(resolved.daysOfWeek.map((d) => [d, resolved.ranges]));

    return {
      success: true,
      data: { daysOfWeek: resolved.daysOfWeek, ranges: resolved.ranges, scheduleByDay },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── Weekly availability override CRUD ─────────────────────

const dayScheduleEntrySchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startMinutes: z.number().int().min(0).max(1410),
  endMinutes: z.number().int().min(0).max(1440),
  startMinutes2: z.number().int().min(0).max(1410).optional().nullable(),
  endMinutes2: z.number().int().min(0).max(1440).optional().nullable(),
  ranges: z.array(locatedRangeSchema).optional(),
});

const setOverrideSchema = z.object({
  ownerType: z.enum(["instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  weekStart: z.string(), // ISO date string for the Monday (YYYY-MM-DD)
  schedule: z.array(dayScheduleEntrySchema).min(1, "Almeno un giorno richiesto."),
});

export async function setWeeklyAvailabilityOverride(
  input: z.infer<typeof setOverrideSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = setOverrideSchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, payload.ownerType, payload.ownerId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    // Validate each entry
    for (const entry of payload.schedule) {
      const isDayOff = entry.startMinutes === 0 && entry.endMinutes === 0;
      if (!isDayOff && entry.endMinutes <= entry.startMinutes) {
        return { success: false as const, message: `Intervallo non valido per giorno ${entry.dayOfWeek}.` };
      }
      if (entry.startMinutes2 != null && entry.endMinutes2 != null && entry.endMinutes2 <= entry.startMinutes2) {
        return { success: false as const, message: `Secondo intervallo non valido per giorno ${entry.dayOfWeek}.` };
      }
    }

    // Deduplicate by dayOfWeek (last wins)
    const byDay = new Map<number, (typeof payload.schedule)[number]>();
    for (const e of payload.schedule) byDay.set(e.dayOfWeek, e);
    const schedule = Array.from(byDay.values());

    const weekStart = new Date(payload.weekStart + "T00:00:00Z");
    if (Number.isNaN(weekStart.getTime())) {
      return { success: false as const, message: "Data settimana non valida." };
    }

    const maxWeekStart = new Date();
    maxWeekStart.setDate(maxWeekStart.getDate() + 12 * 7);
    if (weekStart.getTime() > maxWeekStart.getTime()) {
      return { success: false as const, message: "Override massimo 12 settimane in avanti." };
    }

    // REG-705c: luoghi validi per le fasce di questo proprietario (una query).
    const validRangeLocations = await loadValidRangeLocationIds(
      companyId,
      payload.ownerType,
      schedule.some((e) => e.ranges?.some((r) => !!r.locationId)),
    );

    // Upsert daily overrides for each day entry in the schedule
    const upsertedOverrides = await Promise.all(
      schedule.map((entry) => {
        // Compute the actual date for this dayOfWeek relative to weekStart (Monday=1)
        const dayOffset = entry.dayOfWeek === 0 ? 6 : entry.dayOfWeek - 1;
        const entryDate = new Date(weekStart.getTime() + dayOffset * 24 * 60 * 60 * 1000);
        const ranges: TimeRange[] = entry.ranges?.length
          ? applyRangeLocations(entry.ranges, validRangeLocations)
          : (() => {
              const r: TimeRange[] = [{ startMinutes: entry.startMinutes, endMinutes: entry.endMinutes }];
              if (entry.startMinutes2 != null && entry.endMinutes2 != null && entry.endMinutes2 > entry.startMinutes2) {
                r.push({ startMinutes: entry.startMinutes2, endMinutes: entry.endMinutes2 });
              }
              return r;
            })();
        return prisma.autoscuolaDailyAvailabilityOverride.upsert({
          where: {
            companyId_ownerType_ownerId_date: {
              companyId,
              ownerType: payload.ownerType,
              ownerId: payload.ownerId,
              date: entryDate,
            },
          },
          update: { ranges },
          create: {
            companyId,
            ownerType: payload.ownerType,
            ownerId: payload.ownerId,
            date: entryDate,
            ranges,
          },
        });
      }),
    );

    // Reset override-approved flag for appointments in this week
    const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const ownerField =
      payload.ownerType === "instructor"
        ? { instructorId: payload.ownerId }
        : { vehicleId: payload.ownerId };

    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        ...ownerField,
        startsAt: { gte: weekStart, lt: weekEnd },
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        availabilityOverrideApproved: true,
      },
      data: { availabilityOverrideApproved: false },
    });

    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

    return { success: true as const, data: upsertedOverrides };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const deleteOverrideSchema = z.object({
  ownerType: z.enum(["instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  weekStart: z.string(),
});

export async function deleteWeeklyAvailabilityOverride(
  input: z.infer<typeof deleteOverrideSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = deleteOverrideSchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, payload.ownerType, payload.ownerId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    const weekStart = new Date(payload.weekStart + "T00:00:00Z");
    if (Number.isNaN(weekStart.getTime())) {
      return { success: false as const, message: "Data settimana non valida." };
    }

    const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);

    await prisma.autoscuolaDailyAvailabilityOverride.deleteMany({
      where: {
        companyId,
        ownerType: payload.ownerType,
        ownerId: payload.ownerId,
        date: { gte: weekStart, lt: weekEnd },
      },
    });

    // Reset override-approved flag for appointments in this week
    const ownerField =
      payload.ownerType === "instructor"
        ? { instructorId: payload.ownerId }
        : { vehicleId: payload.ownerId };

    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        ...ownerField,
        startsAt: { gte: weekStart, lt: weekEnd },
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

const recurringOverrideSchema = z.object({
  ownerType: z.enum(["instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  dayOfWeek: z.number().int().min(0).max(6),
  ranges: z.array(locatedRangeSchema), // empty = absent for the day
  weeksAhead: z.number().int().min(1).max(52).optional(),
  // Anchor date ("YYYY-MM-DD"): first occurrence is the target dayOfWeek ON or
  // AFTER this date. The web dialog passes the calendar day the user selected,
  // so "ricorrente" starts from THAT day — not from the nearest occurrence to
  // today (selecting Sat 20 must not also write Sat 13). Optional: mobile
  // callers pick only a weekday, so they keep anchoring from today.
  fromDate: z.string().optional(),
});

export async function setRecurringAvailabilityOverride(
  input: z.infer<typeof recurringOverrideSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = recurringOverrideSchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, payload.ownerType, payload.ownerId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    for (const r of payload.ranges) {
      if (r.endMinutes <= r.startMinutes) {
        return { success: false as const, message: "Intervallo non valido." };
      }
    }

    // The UI presents this as "applica a tutti i [giorno] futuri", so cover a
    // full year by default. The old default (company `availabilityWeeks`,
    // typically 4) created a ROLLING GAP: the booking horizon advances every
    // day, while the override coverage stayed frozen at save-time + 4 weeks —
    // dates beyond it silently fell back to the (often stale) weekly base, and
    // the school read it as "gli orari non si salvano" / "prenotazioni in
    // orari non disponibili" (Robatto, 2026-06-12).
    const weeks = payload.weeksAhead ?? 52;
    // REG-705c: luogo della fascia solo se valido.
    const { ranges: recurringRanges } = await sanitizeRangeLocations(companyId, payload.ownerType, {
      ranges: payload.ranges,
    });

    // Generate dates for the target dayOfWeek for the next N weeks.
    // Anchor = the selected calendar day when provided (clamped to today so a
    // past selection can never write past dates), otherwise today.
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    let anchor = today;
    if (payload.fromDate) {
      const fd = new Date(`${payload.fromDate.slice(0, 10)}T00:00:00.000Z`);
      if (!Number.isNaN(fd.getTime()) && fd.getTime() > today.getTime()) anchor = fd;
    }
    const currentDay = anchor.getUTCDay();
    let daysUntilTarget = payload.dayOfWeek - currentDay;
    if (daysUntilTarget < 0) daysUntilTarget += 7;
    const firstDate = new Date(anchor.getTime() + daysUntilTarget * 24 * 60 * 60 * 1000);

    const dates: Date[] = [];
    for (let w = 0; w < weeks; w++) {
      dates.push(new Date(firstDate.getTime() + w * 7 * 24 * 60 * 60 * 1000));
    }

    // Upsert override for each date (batched in one transaction — with 52
    // weeks this is too many round-trips for a Promise.all of upserts).
    await prisma.$transaction(
      dates.map((date) =>
        prisma.autoscuolaDailyAvailabilityOverride.upsert({
          where: {
            companyId_ownerType_ownerId_date: {
              companyId,
              ownerType: payload.ownerType,
              ownerId: payload.ownerId,
              date,
            },
          },
          update: { ranges: recurringRanges },
          create: {
            companyId,
            ownerType: payload.ownerType,
            ownerId: payload.ownerId,
            date,
            ranges: recurringRanges,
          },
        }),
      ),
    );

    // Reset override-approved flag for appointments on affected dates
    const ownerField =
      payload.ownerType === "instructor"
        ? { instructorId: payload.ownerId }
        : { vehicleId: payload.ownerId };

    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        ...ownerField,
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        availabilityOverrideApproved: true,
        OR: dates.map((date) => ({
          startsAt: {
            gte: date,
            lt: new Date(date.getTime() + 24 * 60 * 60 * 1000),
          },
        })),
      },
      data: { availabilityOverrideApproved: false },
    });

    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

    return { success: true as const, data: { count: dates.length } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const getOverridesSchema = z.object({
  ownerType: z.enum(["instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export async function getWeeklyAvailabilityOverrides(
  input: z.infer<typeof getOverridesSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getOverridesSchema.parse(input);
    // REG-822: eccezioni di istruttori e veicoli, le legge solo lo staff.
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    const where: Record<string, unknown> = {
      companyId,
      ownerType: payload.ownerType,
      ownerId: payload.ownerId,
    };

    const twoWeeksAgo = new Date();
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
    const fromDate = payload.from ? new Date(payload.from + "T00:00:00Z") : twoWeeksAgo;
    const dateFilter: Record<string, Date> = { gte: fromDate };
    if (payload.to) {
      dateFilter.lte = new Date(payload.to + "T00:00:00Z");
    }
    where.date = dateFilter;

    const overrides = await prisma.autoscuolaDailyAvailabilityOverride.findMany({
      where,
      orderBy: { date: "asc" },
    });

    return { success: true as const, data: overrides };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ── Per-day availability override CRUD (new API) ─────────────────────

// REG-705c: con il luogo opzionale della fascia.
const timeRangeSchema = locatedRangeSchema;

const setDailyOverrideSchema = z.object({
  ownerType: z.enum(["instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // YYYY-MM-DD
  ranges: z.array(timeRangeSchema), // empty = absent for the day
});

export async function setDailyAvailabilityOverride(
  input: z.infer<typeof setDailyOverrideSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = setDailyOverrideSchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, payload.ownerType, payload.ownerId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    // Validate ranges
    for (const r of payload.ranges) {
      if (r.endMinutes <= r.startMinutes) {
        return { success: false as const, message: "Intervallo orario non valido." };
      }
    }

    const date = new Date(payload.date + "T00:00:00Z");
    if (Number.isNaN(date.getTime())) {
      return { success: false as const, message: "Data non valida." };
    }

    // Max 52 weeks in the future
    const maxDate = new Date();
    maxDate.setDate(maxDate.getDate() + 52 * 7);
    if (date.getTime() > maxDate.getTime()) {
      return { success: false as const, message: "Override massimo 52 settimane in avanti." };
    }

    // REG-705c: luogo della fascia solo se valido.
    const { ranges: dailyRanges } = await sanitizeRangeLocations(companyId, payload.ownerType, {
      ranges: payload.ranges,
    });
    const override = await prisma.autoscuolaDailyAvailabilityOverride.upsert({
      where: {
        companyId_ownerType_ownerId_date: {
          companyId,
          ownerType: payload.ownerType,
          ownerId: payload.ownerId,
          date,
        },
      },
      update: { ranges: dailyRanges },
      create: {
        companyId,
        ownerType: payload.ownerType,
        ownerId: payload.ownerId,
        date,
        ranges: dailyRanges,
      },
    });

    // Reset override-approved flag for appointments on this date
    const nextDay = new Date(date.getTime() + 24 * 60 * 60 * 1000);
    const ownerField =
      payload.ownerType === "instructor"
        ? { instructorId: payload.ownerId }
        : { vehicleId: payload.ownerId };

    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        ...ownerField,
        startsAt: { gte: date, lt: nextDay },
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        availabilityOverrideApproved: true,
      },
      data: { availabilityOverrideApproved: false },
    });

    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

    return { success: true as const, data: override };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const deleteDailyOverrideSchema = z.object({
  ownerType: z.enum(["instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function deleteDailyAvailabilityOverride(
  input: z.infer<typeof deleteDailyOverrideSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = deleteDailyOverrideSchema.parse(input);
    // REG-717: oltre al servizio, il ruolo (vedi availability-access).
    const denied = await assertCanWriteAvailability(membership, payload.ownerType, payload.ownerId);
    if (denied) return { success: false as const, message: denied };
    const companyId = membership.companyId;

    const date = new Date(payload.date + "T00:00:00Z");
    if (Number.isNaN(date.getTime())) {
      return { success: false as const, message: "Data non valida." };
    }

    await prisma.autoscuolaDailyAvailabilityOverride.deleteMany({
      where: {
        companyId,
        ownerType: payload.ownerType,
        ownerId: payload.ownerId,
        date,
      },
    });

    // Reset override-approved flag for appointments on this date
    const nextDay = new Date(date.getTime() + 24 * 60 * 60 * 1000);
    const ownerField =
      payload.ownerType === "instructor"
        ? { instructorId: payload.ownerId }
        : { vehicleId: payload.ownerId };

    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        ...ownerField,
        startsAt: { gte: date, lt: nextDay },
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

const getDailyOverridesSchema = z.object({
  ownerType: z.enum(["instructor", "vehicle"]),
  ownerId: z.string().uuid(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export async function getDailyAvailabilityOverrides(
  input: z.infer<typeof getDailyOverridesSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getDailyOverridesSchema.parse(input);
    // REG-822: eccezioni di istruttori e veicoli, le legge solo lo staff.
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;

    const where: Record<string, unknown> = {
      companyId,
      ownerType: payload.ownerType,
      ownerId: payload.ownerId,
    };

    const twoWeeksAgo = new Date();
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
    const fromDate = payload.from ? new Date(payload.from + "T00:00:00Z") : twoWeeksAgo;
    const dateFilter: Record<string, Date> = { gte: fromDate };
    if (payload.to) {
      dateFilter.lte = new Date(payload.to + "T00:00:00Z");
    }
    where.date = dateFilter;

    const overrides = await prisma.autoscuolaDailyAvailabilityOverride.findMany({
      where,
      orderBy: { date: "asc" },
    });

    return { success: true as const, data: overrides };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function createBookingRequest(input: z.infer<typeof bookingRequestSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = bookingRequestSchema.parse(input);
    const bookingAccess = await ensureStudentCanBookFromApp({
      companyId: membership.companyId,
      membership,
      studentId: payload.studentId,
    });
    if (!bookingAccess.allowed) {
      return { success: false, message: bookingAccess.message, ...("code" in bookingAccess ? { code: bookingAccess.code } : {}) };
    }
    // Eccezione «ultimo minuto» (prenotazione «solo eccezioni»).
    const lastMinuteUntil = bookingAccess.bookableUntil;
    const now = new Date();
    if (!isBookableLessonDuration(payload.durationMinutes)) {
      return { success: false, message: "Durata non valida." };
    }
    const requestedLessonType = normalizeLessonType(payload.lessonType);
    if (requestedLessonType && !isLessonPolicyType(requestedLessonType)) {
      return { success: false, message: "Tipo guida non valido." };
    }
    const requestedPolicyType = isLessonPolicyType(requestedLessonType)
      ? requestedLessonType
      : null;

    const preferredDateParts = parseDateOnly(payload.preferredDate);
    if (!preferredDateParts) {
      return { success: false, message: "Data preferita non valida." };
    }
    const preferredDate = toTimeZoneDate(preferredDateParts, 0, 0);
    const nowParts = getZonedParts(now);
    const todayStart = toTimeZoneDate(
      {
        year: nowParts.year,
        month: nowParts.month,
        day: nowParts.day,
      },
      0,
      0,
    );
    if (preferredDate < todayStart) {
      return { success: false, message: "Non puoi prenotare una guida nel passato." };
    }

    // Check booking min start date
    const serviceForMinDate = await prisma.companyService.findFirst({
      where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const serviceLimits = (serviceForMinDate?.limits ?? {}) as Record<string, unknown>;
    const bookingMinStartDate = typeof serviceLimits.bookingMinStartDate === "string"
      ? serviceLimits.bookingMinStartDate.trim()
      : null;
    const roundedHoursOnly = serviceLimits.roundedHoursOnly === true;
    if (bookingMinStartDate) {
      const minDate = new Date(bookingMinStartDate);
      minDate.setHours(0, 0, 0, 0);
      if (preferredDate < minDate) {
        const formatted = minDate.toLocaleDateString("it-IT", {
          day: "2-digit",
          month: "long",
          year: "numeric",
          timeZone: "Europe/Rome",
        });
        return {
          success: false,
          message: `Le prenotazioni sono aperte a partire dal ${formatted}.`,
          code: "BEFORE_OPEN_DATE" as const,
        };
      }
    }

    const maxDays = payload.maxDays ?? DEFAULT_MAX_DAYS;
    // Resolve cluster settings FIRST so we can force instructor filter when student is locked to a cluster
    const autoscuolaServicePre = await prisma.companyService.findFirst({
      where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const preServiceLimits = (autoscuolaServicePre?.limits ?? {}) as Record<string, unknown>;
    const { resolveEffectiveBookingSettings, buildCompanyBookingDefaults } = await import("@/lib/autoscuole/instructor-clusters");
    const clusterBookingSettings = await resolveEffectiveBookingSettings(
      membership.companyId,
      payload.studentId,
      buildCompanyBookingDefaults(preServiceLimits),
    );

    // Booking cutoff: block if past the deadline (day before at cutoff time).
    // Uses cluster-resolved settings (cluster overrides company).
    // L'eccezione «ultimo minuto» esiste proprio per riempire i posti a breve:
    // la chiusura del giorno prima non vale per lei.
    if (clusterBookingSettings.bookingCutoffEnabled && !lastMinuteUntil) {
      const cutoffTime = clusterBookingSettings.bookingCutoffTime;
      const [cutoffH, cutoffM] = cutoffTime.split(":").map(Number);
      const prevDate = new Date(Date.UTC(preferredDateParts.year, preferredDateParts.month - 1, preferredDateParts.day - 1));
      const prevParts = { year: prevDate.getUTCFullYear(), month: prevDate.getUTCMonth() + 1, day: prevDate.getUTCDate() };
      const cutoffDeadline = toTimeZoneDate(prevParts, cutoffH, cutoffM);
      if (now >= cutoffDeadline) {
        return {
          success: false,
          message: "Le prenotazioni per questa data sono chiuse dalle " + cutoffTime + " del giorno prima.",
          code: "BOOKING_CUTOFF" as const,
        };
      }
    }

    // If student is locked to a cluster instructor, ALWAYS use that instructor
    const effectiveInstructorId = clusterBookingSettings.isLockedToInstructor && clusterBookingSettings.assignedInstructorId
      ? clusterBookingSettings.assignedInstructorId
      : payload.instructorId;
    const [
      activeInstructors,
      activeVehicles,
      vehiclePoolMembers,
      instructorPreferredVehicles,
      studentAvailabilityRaw,
      studentLicense,
    ] = await Promise.all([
      prisma.autoscuolaInstructor.findMany({
        where: {
          companyId: membership.companyId,
          status: { not: "inactive" },
          ...(effectiveInstructorId ? { id: effectiveInstructorId } : {}),
        },
        select: { id: true },
      }),
      prisma.autoscuolaVehicle.findMany({
        where: { companyId: membership.companyId, status: "active" },
        select: {
          id: true,
          assignedInstructorId: true,
          followsInstructorAvailability: true,
          licenseCategory: true,
          transmission: true,
        },
      }),
      prisma.autoscuolaVehiclePoolMember.findMany({
        where: { vehicle: { companyId: membership.companyId } },
        select: { vehicleId: true, instructorId: true },
      }),
      prisma.autoscuolaInstructorPreferredVehicle.findMany({
        where: { instructor: { companyId: membership.companyId } },
        select: { instructorId: true, licenseCategory: true, vehicleId: true },
      }),
      prisma.autoscuolaWeeklyAvailability.findFirst({
        where: {
          companyId: membership.companyId,
          ownerType: "student",
          ownerId: payload.studentId,
        },
      }),
      getStudentLicense(membership.companyId, payload.studentId),
    ]);
    const autoscuolaService = autoscuolaServicePre;
    const studentAvailability = studentAvailabilityRaw ? defaultToAvailabilityRecord(studentAvailabilityRaw) : null;
    const lessonPolicy = parseLessonPolicyFromLimits(
      (autoscuolaService?.limits ?? {}) as Record<string, unknown>,
    );
    const allowedDurations = clusterBookingSettings.bookingSlotDurations;
    if (!allowedDurations.some((duration) => duration === payload.durationMinutes)) {
      return {
        success: false,
        message: "Durata non disponibile per questa autoscuola.",
      };
    }

    // Exam priority per-day block is checked AFTER candidate resolution,
    // using the candidate's actual day (see checkExamPriorityDayBlock below).
    const enforceRequiredTypes =
      lessonPolicy.lessonPolicyEnabled &&
      lessonPolicy.lessonRequiredTypesEnabled &&
      lessonPolicy.lessonRequiredTypes.length > 0;
    const enforceLessonTypeTimeConstraints = lessonPolicy.lessonPolicyEnabled;
    const studentCoverage: {
      activeCaseId: string | null;
      completedTypes: Set<string>;
      missingRequiredTypes: string[];
    } = enforceRequiredTypes
      ? await getStudentLessonPolicyCoverage({
          companyId: membership.companyId,
          studentId: payload.studentId,
          policy: lessonPolicy,
        })
      : {
          activeCaseId: null,
          completedTypes: new Set(),
          missingRequiredTypes: [],
        };
    const missingRequiredTypes = studentCoverage.missingRequiredTypes;
    if (
      enforceRequiredTypes &&
      missingRequiredTypes.length &&
      requestedPolicyType &&
      !missingRequiredTypes.includes(requestedPolicyType)
    ) {
      return {
        success: false,
        message: `Per ora puoi prenotare solo i tipi mancanti (${missingRequiredTypes
          .map((type) => getLessonPolicyTypeLabel(type))
          .join(", ")}).`,
      };
    }
    const vehiclesEnabled = preServiceLimits.vehiclesEnabled !== false;
    const activeInstructorIds = activeInstructors.map((item) => item.id);
    const activeVehicleIds = vehiclesEnabled ? activeVehicles.map((item) => item.id) : [];
    const vehicleResolutionMaps = buildVehicleResolutionMaps({
      vehicles: activeVehicles,
      poolMembers: vehiclePoolMembers,
      preferred: instructorPreferredVehicles,
    });
    const matchesLicenseCategory = buildMatchesLicenseCategory(activeVehicles, studentLicense);
    const followCarRules = parseFollowCarRulesFromLimits(preServiceLimits);
    const requireFollowCar =
      vehiclesEnabled && requiresFollowCar(followCarRules, studentLicense?.licenseCategory ?? null);
    const matchesFollowCar = buildMatchesFollowCar(activeVehicles);

    const resolverRangeStart = preferredDate;
    const resolverRangeEnd = toTimeZoneDate(
      addDaysToDateParts(preferredDateParts, (payload.maxDays ?? DEFAULT_MAX_DAYS) + 1),
      0,
      0,
    );

    // Publication mode gating
    const pubFilter = await getPublicationModeFilter(
      membership.companyId,
      activeInstructorIds,
      resolverRangeStart,
      resolverRangeEnd,
    );
    const [baseInstructorAvailabilityResolver, vehicleAvailabilityResolver, bookingLocationCtx] = await Promise.all([
      activeInstructorIds.length
        ? buildAvailabilityResolver(
            membership.companyId,
            "instructor",
            activeInstructorIds,
            resolverRangeStart,
            resolverRangeEnd,
          )
        : { resolve: () => null, defaultMap: new Map<string, AvailabilityRecord>() },
      activeVehicleIds.length
        ? buildAvailabilityResolver(
            membership.companyId,
            "vehicle",
            activeVehicleIds,
            resolverRangeStart,
            resolverRangeEnd,
          )
        : { resolve: () => null, defaultMap: new Map<string, AvailabilityRecord>() },
      loadStudentLocationContext(membership.companyId, payload.studentId),
    ]);
    // REG-705d: l'allievo vede solo le fasce dei suoi luoghi (o senza luogo);
    // con la pausa tra luoghi servono anche le guide degli istruttori col luogo.
    const instructorAvailabilityResolver = scopeResolver(
      baseInstructorAvailabilityResolver,
      bookingLocationCtx.scope,
    );
    const bookingLocatedBusy = await loadInstructorLocatedBusy({
      companyId: membership.companyId,
      instructorIds: activeInstructorIds,
      rangeStart: resolverRangeStart,
      rangeEnd: resolverRangeEnd,
      bufferMinutes: bookingLocationCtx.bufferMinutes,
    });

    const buildAppointmentMaps = (
      appointments: Array<
        BusyAppointment & {
          startsAt: Date;
          endsAt: Date | null;
        }
      >,
    ) => {
      const starts = new Map<string, Set<number>>();
      const ends = new Map<string, Set<number>>();
      const intervals = new Map<string, Array<{ start: number; end: number }>>();

      const add = (ownerId: string, start: number, end: number) => {
        const startSet = starts.get(ownerId) ?? new Set<number>();
        const endSet = ends.get(ownerId) ?? new Set<number>();
        const list = intervals.get(ownerId) ?? [];
        startSet.add(start);
        endSet.add(end);
        list.push({ start, end });
        starts.set(ownerId, startSet);
        ends.set(ownerId, endSet);
        intervals.set(ownerId, list);
      };

      for (const appointment of appointments) {
        const start = appointment.startsAt.getTime();
        const end =
          appointment.endsAt?.getTime() ?? start + SLOT_MINUTES * 60 * 1000;
        // Allievo, istruttore, CO-ISTRUTTORI e veicoli (REG-591).
        for (const ownerId of appointmentBusyOwnerIds(appointment)) add(ownerId, start, end);
      }

      return { starts, ends, intervals };
    };

    const overlaps = (
      intervals: Array<{ start: number; end: number }> | undefined,
      start: number,
      end: number,
    ) => {
      if (!intervals?.length) return false;
      return intervals.some((interval) => start < interval.end && end > interval.start);
    };

    // Build excluded set: accumulate all previously rejected slots
    const excludedStartsSet = new Set<number>();
    let existingRequest: { id: string; rejectedSlots: unknown } | null = null;
    if (payload.requestId) {
      existingRequest = await prisma.autoscuolaBookingRequest.findFirst({
        where: {
          id: payload.requestId,
          companyId: membership.companyId,
          studentId: payload.studentId,
        },
        select: { id: true, rejectedSlots: true },
      });
      if (existingRequest && Array.isArray(existingRequest.rejectedSlots)) {
        for (const ms of existingRequest.rejectedSlots) {
          if (typeof ms === "number") excludedStartsSet.add(ms);
        }
      }
    }
    if (payload.excludeStartsAt) {
      const ms = new Date(payload.excludeStartsAt).getTime();
      if (!Number.isNaN(ms)) excludedStartsSet.add(ms);
    }

    const upsertBookingRequest = async (status: "pending" | "matched", suggestedStartMs?: number) => {
      // When matched or no more slots, clear rejected list
      const nextRejected = status === "matched" ? [] : Array.from(excludedStartsSet);
      if (suggestedStartMs) nextRejected.push(suggestedStartMs);

      if (existingRequest) {
          return prisma.autoscuolaBookingRequest.update({
            where: { id: existingRequest.id },
            data: { status, desiredDate: preferredDate, rejectedSlots: nextRejected },
          });
      }

      return prisma.autoscuolaBookingRequest.create({
        data: {
          companyId: membership.companyId,
          studentId: payload.studentId,
          desiredDate: preferredDate,
          status,
          rejectedSlots: status === "matched" ? [] : Array.from(excludedStartsSet),
        },
      });
    };

    const isOwnerAvailable = (
      availability: AvailabilityRecord | null | undefined,
      dayOfWeek: number,
      startMinutes: number,
      endMinutes: number,
    ) => {
      if (!availability) return false;
      if (!availability.daysOfWeek.includes(dayOfWeek)) return false;
      return availability.ranges.some(
        (r) => r.endMinutes > r.startMinutes && startMinutes >= r.startMinutes && endMinutes <= r.endMinutes,
      );
    };

    const buildCandidateStarts = (
      dayParts: CalendarDateParts,
      window: { startMinutes: number; endMinutes: number },
    ) => {
      const lastStart = window.endMinutes - payload.durationMinutes;
      if (lastStart < window.startMinutes) return [];
      const minutesSet = new Set<number>();
      // Legacy :00/:30 grid (kept for continuity).
      const firstGrid = Math.ceil(window.startMinutes / SLOT_MINUTES) * SLOT_MINUTES;
      for (let m = firstGrid; m <= lastStart; m += SLOT_MINUTES) minutesSet.add(m);
      // Window-anchored cascade + flush-to-end anchor (same packing-friendly
      // candidates as the slot matcher; 15-minute granularity like the
      // booking confirm guard).
      for (let m = window.startMinutes; m <= lastStart; m += payload.durationMinutes) {
        if (m % 15 === 0) minutesSet.add(m);
      }
      if (lastStart % 15 === 0) minutesSet.add(lastStart);
      return [...minutesSet]
        .sort((a, b) => a - b)
        .map((m) => toTimeZoneDate(dayParts, Math.floor(m / 60), m % 60));
    };

    const findCandidateForDay = async (
      dayParts: CalendarDateParts,
      preferredWindow?: { startMinutes: number; endMinutes: number },
      forcedStart?: Date,
    ) => {
      if (!studentAvailability && !forcedStart) return null;
      if (!activeInstructorIds.length) return null;
      if (vehiclesEnabled && !activeVehicleIds.length) return null;

      const dayOfWeek = getDayOfWeekFromDateParts(dayParts);

      // When roundedHoursOnly, collect allowed starts by cascading from each
      // instructor range start in 60-min steps. Ranges starting at :30 only
      // produce :30 slots; ranges starting at :00 only produce :00 slots.
      let allowedRoundedStarts: Set<number> | null = null;
      if (roundedHoursOnly) {
        allowedRoundedStarts = new Set<number>();
        const probe = toTimeZoneDate(dayParts, 0, 0);
        for (const instrId of activeInstructorIds) {
          const avail = instructorAvailabilityResolver.resolve(instrId, probe);
          if (!avail || !avail.daysOfWeek.includes(dayOfWeek)) continue;
          for (const r of avail.ranges) {
            for (let s = r.startMinutes; s + payload.durationMinutes <= r.endMinutes; s += 60) {
              allowedRoundedStarts.add(s);
            }
          }
        }
      }

      // Build candidate starts from all student availability ranges
      let candidateStarts: Date[] = [];
      if (forcedStart) {
        // When a specific start is forced (free_choice or accepted suggestion),
        // skip student availability checks — the slot was already validated.
        //
        // Granularity guard: with anchor-aware slot packing, proposed entry
        // points can land on non-:00/:30 times (e.g. 08:45, when packed flush
        // against a previous lesson ending at 08:45). The legacy "must be a
        // multiple of SLOT_MINUTES (30)" gate rejected exactly those anchors
        // and made them un-bookable — the proposal succeeded, the confirm
        // failed. We keep a sanity check on a 15-minute granularity (the same
        // granularity already enforced on `durationMinutes` above), which
        // still blocks arbitrary client-supplied times while admitting the
        // anchors the engine itself produces. All real constraints
        // (availability, overlap, lesson policy, exam priority, ...) are
        // still validated below.
        const forcedMinutes = minutesFromDate(forcedStart);
        if (forcedMinutes % 15 !== 0) return null;
        candidateStarts = [forcedStart];
      } else {
        // REG-802: le fasce del giorno, sia per le righe condivise sia per
        // quelle per giorno (`rangesByDay`, dove `ranges` è vuoto apposta).
        const studentDayRanges = studentAvailability ? rangesForDay(studentAvailability, dayOfWeek) : [];
        if (!studentDayRanges.length) {
          return null;
        }
        for (const range of studentDayRanges) {
          let start = range.startMinutes;
          let end = range.endMinutes;
          if (preferredWindow) {
            start = Math.max(start, preferredWindow.startMinutes);
            end = Math.min(end, preferredWindow.endMinutes);
          }
          if (end - start >= payload.durationMinutes) {
            candidateStarts.push(...buildCandidateStarts(dayParts, { startMinutes: start, endMinutes: end }));
          }
        }
      }
      if (!candidateStarts.length) return null;

      const rangeStart = toTimeZoneDate(dayParts, 0, 0);
      const rangeEnd = toTimeZoneDate(addDaysToDateParts(dayParts, 1), 0, 0);
      const appointmentScanStart = new Date(rangeStart.getTime() - 60 * 60 * 1000);
      const [appointments, bookingInstructorBlocks, bookingGroupLessonBusy] = await Promise.all([
        prisma.autoscuolaAppointment.findMany({
          where: {
            companyId: membership.companyId,
            status: { notIn: ["cancelled"] },
            startsAt: { gte: appointmentScanStart, lt: rangeEnd },
          },
          select: APPOINTMENT_BUSY_SELECT,
        }),
        prisma.autoscuolaInstructorBlock.findMany({
          where: {
            companyId: membership.companyId,
            instructorId: { in: activeInstructorIds },
            endsAt: { gt: rangeStart },
            startsAt: { lt: rangeEnd },
          },
          select: { instructorId: true, startsAt: true, endsAt: true },
        }),
        fetchGroupLessonBusyRows(membership.companyId, rangeStart, rangeEnd),
      ]);

      const appointmentMaps = buildAppointmentMaps(appointments);
      // Instructor blocks ("blocca slot") were missing from this booking-time
      // check — the slot LIST excluded them, but the final placement here did
      // not, so the engine could assign an instructor inside their own block
      // (Robatto, 2026-06-12).
      for (const block of bookingInstructorBlocks) {
        const list = appointmentMaps.intervals.get(block.instructorId) ?? [];
        list.push({ start: block.startsAt.getTime(), end: block.endsAt.getTime() });
        appointmentMaps.intervals.set(block.instructorId, list);
      }
      // Empty group lessons have no appointment rows — block instructor/vehicle
      // via the containers so a single guide can never land on top of one.
      addGroupLessonBusyIntervals(appointmentMaps.intervals, bookingGroupLessonBusy);
      const studentIntervals = appointmentMaps.intervals.get(payload.studentId);

      let best: {
        start: Date;
        end: Date;
        instructorId: string;
        vehicleId: string | null;
        followVehicleId: string | null;
        score: number;
        compatibleRequiredTypes: string[];
        resolvedLessonType: string;
        /** REG-705d: luogo della fascia che contiene la guida (null = senza luogo). */
        locationId: string | null;
      } | null = null;

      for (const startDate of candidateStarts) {
        const endDate = getSlotEnd(startDate, payload.durationMinutes);
        const startMs = startDate.getTime();
        if (startMs < now.getTime()) continue;
        // Eccezione «ultimo minuto»: solo guide che iniziano entro la finestra.
        if (lastMinuteUntil && startMs >= lastMinuteUntil.getTime()) continue;
        if (excludedStartsSet.size && excludedStartsSet.has(startMs)) continue;
        if (startDate < rangeStart || endDate > rangeEnd) continue;
        if (overlaps(studentIntervals, startMs, endDate.getTime())) continue;

        // When roundedHoursOnly, only allow starts that align with instructor range cascades
        if (roundedHoursOnly) {
          const candidateMin = minutesFromDate(startDate);
          if (!allowedRoundedStarts!.has(candidateMin)) continue;
        }

        if (
          enforceLessonTypeTimeConstraints &&
          requestedPolicyType &&
          !getCompatibleLessonTypesForInterval({
            policy: lessonPolicy,
            startsAt: startDate,
            endsAt: endDate,
            candidateTypes: [requestedPolicyType],
          }).length
        ) {
          continue;
        }

        const compatibleRequiredTypes =
          enforceRequiredTypes && missingRequiredTypes.length
            ? getCompatibleLessonTypesForInterval({
                policy: lessonPolicy,
                startsAt: startDate,
                endsAt: endDate,
                candidateTypes: missingRequiredTypes,
              })
            : [];
        if (enforceRequiredTypes && missingRequiredTypes.length && !compatibleRequiredTypes.length) {
          continue;
        }
        if (
          enforceRequiredTypes &&
          missingRequiredTypes.length &&
          requestedPolicyType &&
          !compatibleRequiredTypes.includes(requestedPolicyType)
        ) {
          continue;
        }

        const candidateStartMinutes = minutesFromDate(startDate);
        const candidateEndMinutes = candidateStartMinutes + payload.durationMinutes;

        const availableInstructors: Array<{
          id: string;
          score: number;
        }> = [];
        const rangeLocationByInstructor = new Map<string, string | null>();
        for (const ownerId of activeInstructorIds) {
          // Publication mode: skip instructors without published week
          if (!pubFilter(ownerId, startDate)) continue;
          const availability = instructorAvailabilityResolver.resolve(ownerId, startDate);
          if (!isOwnerAvailable(availability, dayOfWeek, candidateStartMinutes, candidateEndMinutes)) {
            continue;
          }
          const intervals = appointmentMaps.intervals.get(ownerId);
          if (overlaps(intervals, startMs, endDate.getTime())) continue;
          // REG-705d: luogo della fascia + pausa tra luoghi diversi.
          const rangeLocationId = locationOfCoveringRange(
            availability?.ranges,
            candidateStartMinutes,
            candidateEndMinutes,
          );
          if (
            !passesLocationChangeBuffer(
              bookingLocationCtx,
              bookingLocatedBusy,
              ownerId,
              startDate,
              endDate,
              rangeLocationId,
            )
          ) {
            continue;
          }
          if (payload.locationId !== undefined && rangeLocationId !== payload.locationId) continue;
          rangeLocationByInstructor.set(ownerId, rangeLocationId);
          const score =
            (appointmentMaps.ends.get(ownerId)?.has(startMs) ? 1 : 0) +
            (appointmentMaps.starts.get(ownerId)?.has(endDate.getTime()) ? 1 : 0);
          availableInstructors.push({
            id: ownerId,
            score,
          });
        }

        if (!availableInstructors.length) {
          continue;
        }

        // Couple instructor↔vehicle: exclusive vehicles are bound to their
        // instructor and hidden from others' pool; a moto may also need a follow car.
        const endTime = endDate.getTime();
        const pair = pickBestInstructorVehicleSet({
          availableInstructors,
          vehiclesEnabled,
          resolveVehicles: (instructorId) =>
            resolveVehiclesForInstructor({
              instructorId,
              studentCategory: studentLicense?.licenseCategory ?? null,
              activeVehicleIds,
              maps: vehicleResolutionMaps,
              isVehicleAvailable: (vehicleId) =>
                isOwnerAvailable(
                  vehicleAvailabilityResolver.resolve(vehicleId, startDate),
                  dayOfWeek,
                  candidateStartMinutes,
                  candidateEndMinutes,
                ),
              hasOverlap: (vehicleId) =>
                overlaps(appointmentMaps.intervals.get(vehicleId), startMs, endTime),
              scoreVehicle: (vehicleId) =>
                (appointmentMaps.ends.get(vehicleId)?.has(startMs) ? 1 : 0) +
                (appointmentMaps.starts.get(vehicleId)?.has(endTime) ? 1 : 0),
              matchesLicenseCategory,
              requireFollowCar,
              matchesFollowCar,
              followCarCategory: FOLLOW_CAR_CATEGORY,
            }),
        });
        if (!pair) {
          continue;
        }

        const score = pair.score;

        if (
          !best ||
          score > best.score ||
          (score === best.score && startMs < best.start.getTime())
        ) {
          best = {
            start: startDate,
            end: endDate,
            instructorId: pair.instructorId,
            vehicleId: pair.vehicleId,
            followVehicleId: pair.followVehicleId,
            score,
            compatibleRequiredTypes,
            resolvedLessonType:
              (enforceLessonTypeTimeConstraints && requestedPolicyType) ||
              (enforceRequiredTypes && compatibleRequiredTypes.length === 1
                ? compatibleRequiredTypes[0]
                : "guida"),
            locationId: rangeLocationByInstructor.get(pair.instructorId) ?? null,
          };
        }
      }

      return best;
    };

    // Exam priority day-block checker (reusable in both selectedStartsAt and engine paths)
    // REG-1007: stesso calcolo della mappa dei giorni e degli orari
    // (`examPriorityBlockedDays`), giornata di Roma.
    const checkExamPriorityDayBlock = async (slotStartsAt: Date): Promise<string | null> => {
      const { resolveExamPriorityGate, examPriorityBlockedDays, isSlotInExamPriorityBlock, examPriorityDayMessage } =
        await import("@/lib/autoscuole/exam-priority");
      const gate = await resolveExamPriorityGate({
        companyId: membership.companyId,
        studentId: payload.studentId,
        limits: (autoscuolaService?.limits ?? {}) as Record<string, unknown>,
        isLockedToInstructor: clusterBookingSettings.isLockedToInstructor,
        now,
      });
      if (!gate) return null;
      const day = romeClock(slotStartsAt).date;
      const blocks = await examPriorityBlockedDays({
        companyId: membership.companyId,
        studentInstructorId: gate.scopeInstructorId,
        days: [day],
        daysBeforeExam: gate.daysBeforeExam,
      });
      if (!isSlotInExamPriorityBlock(blocks.get(day), slotStartsAt)) return null;
      return examPriorityDayMessage(Boolean(gate.scopeInstructorId));
    };

    if (payload.selectedStartsAt) {
      const selectedStart = new Date(payload.selectedStartsAt);
      if (Number.isNaN(selectedStart.getTime())) {
        return { success: false, message: "Slot selezionato non valido." };
      }
      if (selectedStart.getTime() < now.getTime()) {
        return { success: false, message: "Non puoi prenotare una guida nel passato." };
      }
      if (lastMinuteUntil && bookingAccess.policy && selectedStart.getTime() >= lastMinuteUntil.getTime()) {
        return {
          success: false,
          message: studentLastMinuteOutOfWindowMessage(bookingAccess.policy),
          code: "OUTSIDE_LAST_MINUTE" as const,
        };
      }
      const selectedStartParts = getZonedParts(selectedStart);
      const candidate = await findCandidateForDay(
        {
          year: selectedStartParts.year,
          month: selectedStartParts.month,
          day: selectedStartParts.day,
        },
        undefined,
        selectedStart,
      );
      if (!candidate) {
        if (requestedPolicyType && enforceLessonTypeTimeConstraints) {
          return {
            success: false,
            message: `Nessuno slot disponibile per il tipo guida ${getLessonPolicyTypeLabel(
              requestedPolicyType,
            )} nel giorno selezionato.`,
            code: "SLOT_UNAVAILABLE" as const,
          };
        }
        if (enforceRequiredTypes && missingRequiredTypes.length) {
          const label = missingRequiredTypes.map((type) => getLessonPolicyTypeLabel(type)).join(", ");
          return {
            success: false,
            message: `Slot non disponibile per i tipi guida obbligatori mancanti (${label}).`,
            code: "SLOT_UNAVAILABLE" as const,
          };
        }
        return { success: false, message: "Slot non disponibile.", code: "SLOT_UNAVAILABLE" as const };
      }

      // Exam priority per-day block check (selectedStartsAt path)
      const blockMsg = await checkExamPriorityDayBlock(candidate.start);
      if (blockMsg) {
        return { success: false, message: blockMsg, code: "EXAM_PRIORITY_DAY" as const };
      }

      // Weekly booking limit enforcement — student self-serve path. Stessa
      // regola della mappa dei giorni (REG-1007, `resolveStudentWeeklyLimit`):
      // limite effettivo (cluster → autoscuola), esenzione e priorità esame.
      const studentWeekly = await resolveStudentWeeklyLimit({
        companyId: membership.companyId,
        studentId: payload.studentId,
        limits: preServiceLimits,
        settings: clusterBookingSettings,
      });
      if (studentWeekly) {
        const usage = await countStudentWeeklyLessons({
          companyId: membership.companyId,
          studentId: payload.studentId,
          at: new Date(candidate.start),
          includeGroupLessons: studentWeekly.includeGroupLessons,
        });
        const adding = {
          lessons: 1,
          minutes: lessonMinutes(new Date(candidate.start), new Date(candidate.end)),
        };
        if (exceedsWeeklyLimit(studentWeekly.limit, usage, adding)) {
          return {
            success: false,
            message: `Hai raggiunto il limite di ${formatWeeklyLimit(studentWeekly.limit)} a settimana. Non puoi prenotare altre guide per questa settimana.`,
            code: "WEEKLY_LIMIT_REACHED" as const,
          };
        }
      }

      // REG-784: l'allievo senza crediti sufficienti non prenota da solo.
      if (isStudent(membership.autoscuolaRole)) {
        const creditsBlock = await studentLessonCreditsBlock(
          membership.companyId,
          payload.studentId,
          new Date(candidate.start),
          new Date(candidate.end),
        );
        if (creditsBlock) return creditsBlock;
      }

      const appointmentId = randomUUID();
      const appointment = await prisma.$transaction(async (tx) => {
        const paymentSnapshot = await prepareAppointmentPaymentSnapshot({
          prisma: tx as never,
          companyId: membership.companyId,
          studentId: payload.studentId,
          startsAt: candidate.start,
          endsAt: candidate.end,
          appointmentId,
          actorUserId: membership.userId,
        });

        const studentSlot = await tx.autoscuolaAvailabilitySlot.upsert({
          where: {
            companyId_ownerType_ownerId_startsAt: {
              companyId: membership.companyId,
              ownerType: "student",
              ownerId: payload.studentId,
              startsAt: candidate.start,
            },
          },
          update: {
            endsAt: candidate.end,
            status: "booked",
          },
          create: {
            companyId: membership.companyId,
            ownerType: "student",
            ownerId: payload.studentId,
            startsAt: candidate.start,
            endsAt: candidate.end,
            status: "booked",
          },
        });

        await tx.autoscuolaAvailabilitySlot.upsert({
          where: {
            companyId_ownerType_ownerId_startsAt: {
              companyId: membership.companyId,
              ownerType: "instructor",
              ownerId: candidate.instructorId,
              startsAt: candidate.start,
            },
          },
          update: {
            endsAt: candidate.end,
            status: "booked",
          },
          create: {
            companyId: membership.companyId,
            ownerType: "instructor",
            ownerId: candidate.instructorId,
            startsAt: candidate.start,
            endsAt: candidate.end,
            status: "booked",
          },
        });

        if (candidate.vehicleId) {
          await tx.autoscuolaAvailabilitySlot.upsert({
            where: {
              companyId_ownerType_ownerId_startsAt: {
                companyId: membership.companyId,
                ownerType: "vehicle",
                ownerId: candidate.vehicleId,
                startsAt: candidate.start,
              },
            },
            update: {
              endsAt: candidate.end,
              status: "booked",
            },
            create: {
              companyId: membership.companyId,
              ownerType: "vehicle",
              ownerId: candidate.vehicleId,
              startsAt: candidate.start,
              endsAt: candidate.end,
              status: "booked",
            },
          });
        }

        // Follow car (auto al seguito): reserve its slot too.
        if (candidate.followVehicleId) {
          await tx.autoscuolaAvailabilitySlot.upsert({
            where: {
              companyId_ownerType_ownerId_startsAt: {
                companyId: membership.companyId,
                ownerType: "vehicle",
                ownerId: candidate.followVehicleId,
                startsAt: candidate.start,
              },
            },
            update: { endsAt: candidate.end, status: "booked" },
            create: {
              companyId: membership.companyId,
              ownerType: "vehicle",
              ownerId: candidate.followVehicleId,
              startsAt: candidate.start,
              endsAt: candidate.end,
              status: "booked",
            },
          });
        }

        const existingOnSlot = await tx.autoscuolaAppointment.findFirst({
          where: {
            companyId: membership.companyId,
            slotId: studentSlot.id,
            status: { notIn: ["cancelled"] },
          },
          select: { id: true },
        });
        if (existingOnSlot) {
          throw new Error("Slot non disponibile.");
        }

        // Luogo (REG-409 follow-up): stessa precedenza del campo "Luogo" in
        // creazione guida dal web — default dell'allievo → luogo della patente
        // della guida → sede. Prima finiva SEMPRE in sede.
        const studentBookingLocationId = await resolveStudentBookingLocationId(tx, {
          companyId: membership.companyId,
          studentId: payload.studentId,
          vehicleLicenseCategory: candidate.vehicleId
            ? (activeVehicles.find((v) => v.id === candidate.vehicleId)?.licenseCategory ?? null)
            : null,
          vehicleTransmission: candidate.vehicleId
            ? (activeVehicles.find((v) => v.id === candidate.vehicleId)?.transmission ?? null)
            : null,
        });
        return tx.autoscuolaAppointment.create({
          data: {
            id: appointmentId,
            companyId: membership.companyId,
            studentId: payload.studentId,
            bookingSource: BOOKING_SOURCE.studentSelf,
            type: candidate.resolvedLessonType,
            startsAt: candidate.start,
            endsAt: candidate.end,
            status: "scheduled",
            instructorId: candidate.instructorId,
            vehicleId: candidate.vehicleId,
            // REG-705d: il luogo della fascia vince; senza, la precedenza di sempre.
            locationId: candidate.locationId ?? studentBookingLocationId,
            slotId: studentSlot.id,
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
            // Reserve every vehicle this lesson uses (primary + follow car).
            ...(candidate.vehicleId
              ? {
                  appointmentVehicles: {
                    create: [
                      { vehicleId: candidate.vehicleId, role: "primary" },
                      ...(candidate.followVehicleId
                        ? [{ vehicleId: candidate.followVehicleId, role: "follow" }]
                        : []),
                    ],
                  },
                }
              : {}),
          },
        });
      });

      // Pausa fra le guide (REG-484): blocco sull'istruttore subito dopo.
      await createLessonBufferBlock({
        companyId: membership.companyId,
        instructorId: candidate.instructorId,
        endsAt: candidate.end,
        bufferMinutes: resolveLessonBufferMinutes(serviceLimits),
      });

      const request = await upsertBookingRequest("matched");
      await invalidateAgendaAndPaymentsCache(membership.companyId);
      // REG-742: avviso all'istruttore (riga «Nuova prenotazione», spenta di default).
      scheduleStudentBookingNotice(appointment.id);

      return { success: true, data: { matched: true, appointment, request } };
    }

    let candidate = null as Awaited<ReturnType<typeof findCandidateForDay>> | null;
    if (payload.preferredStartTime && payload.preferredEndTime) {
      const parsedStart = parseTime(payload.preferredStartTime);
      const parsedEnd = parseTime(payload.preferredEndTime);
      if (parsedStart && parsedEnd) {
        candidate = await findCandidateForDay(preferredDateParts, {
          startMinutes: parsedStart.hours * 60 + parsedStart.minutes,
          endMinutes: parsedEnd.hours * 60 + parsedEnd.minutes,
        });
      }
    }

    if (!candidate) {
      candidate = await findCandidateForDay(preferredDateParts);
    }

    if (candidate) {
      const request = await upsertBookingRequest("pending", candidate.start.getTime());

      return {
        success: true,
        data: {
          matched: false,
          request,
          suggestion: { startsAt: candidate.start, endsAt: candidate.end },
        },
      };
    }

    let suggestion: { startsAt: Date; endsAt: Date } | null = null;
    for (let offset = 1; offset <= maxDays; offset += 1) {
      const altDateParts = addDaysToDateParts(preferredDateParts, offset);
      const altCandidate = await findCandidateForDay(altDateParts);
      if (altCandidate) {
        suggestion = { startsAt: altCandidate.start, endsAt: altCandidate.end };
        break;
      }
    }

    const request = await upsertBookingRequest("pending", suggestion?.startsAt.getTime());

    return {
      success: true,
      data: {
        matched: false,
        request,
        suggestion,
      },
    };
  } catch (error) {
    const message = formatError(error);
    // Il posto preso da un altro mentre si confermava (dentro la transazione).
    return message === "Slot non disponibile."
      ? { success: false, message, code: "SLOT_UNAVAILABLE" as const }
      : { success: false, message };
  }
}

export async function getBookingOptions(input: z.infer<typeof bookingOptionsSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = bookingOptionsSchema.parse(input);
    // Auth guard only — do NOT gate on booking-allowed.
    // getBookingOptions must always return cluster info (instructor, weekly absence, etc.)
    // even when the student cannot book, so the UI can render the right state.
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole) &&
      (membership.autoscuolaRole !== "STUDENT" || membership.userId !== payload.studentId)
    ) {
      return { success: false, message: "Accesso non consentito." };
    }

    const [student, limits, blockState] = await Promise.all([
      ensureStudentMembership(membership.companyId, payload.studentId),
      getCachedCompanyServiceLimits(membership.companyId),
      prisma.companyMember.findFirst({
        where: {
          companyId: membership.companyId,
          userId: payload.studentId,
          autoscuolaRole: "STUDENT",
        },
        select: {
          bookingBlocked: true,
          bookingBlockReason: true,
          bookingBlockUntil: true,
          unpaidBlockClearedAtCount: true,
          unpaidBlockClearedAtMinutes: true,
          studentPhase: true,
          selfRegistered: true,
        },
      }),
    ]);

    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }

    // Blocco prenotazioni (manuale o automatico per debito): riconciliato qui
    // con la stessa macchina a stati usata al momento della ricerca, così la
    // home mobile conosce subito lo stato reale (e uno sblocco per debito
    // rientrato si riflette senza dover tentare una ricerca destinata al 400).
    // Blocco manuale a tempo scaduto (REG-442) → rilascialo e trattalo come non
    // bloccato, esattamente come fa il guard della prenotazione.
    const blockExpired = blockState ? isBookingBlockExpired(blockState) : false;
    if (blockExpired) {
      await releaseExpiredManualBlocks({
        companyId: membership.companyId,
        userId: payload.studentId,
      });
    }
    let bookingBlocked = blockState ? isBookingBlockActive(blockState) : false;
    // Per la home allievo: perché è bloccato e, se per debito, quante guide.
    let bookingBlockReason: "manual" | "unpaid_threshold" | null = bookingBlocked
      ? ((blockState?.bookingBlockReason as "manual" | "unpaid_threshold" | null) ?? "manual")
      : null;
    let unpaidLessonCount: number | null = null;
    // REG-840: il debito anche in minuti e l'unità con cui l'app lo scrive.
    let unpaidMinutes: number | null = null;
    let unpaidUnit: "lessons" | "minutes" | null = null;
    // REG-1007 punto 7: a quante guide (o minuti, come `unpaidUnit`) da pagare
    // scatta la pausa automatica; null = pausa per debito spenta.
    let unpaidThreshold: number | null = null;
    if (blockState) {
      const autoBlockSettings = readAutoBlockSettings(limits);
      if (autoBlockSettings.enabled) {
        const unpaid = await getStudentUnpaidTotals(
          membership.companyId,
          payload.studentId,
        );
        const reconciled = await reconcileUnpaidAutoBlock({
          companyId: membership.companyId,
          userId: payload.studentId,
          state: {
            bookingBlocked: blockExpired ? false : blockState.bookingBlocked,
            bookingBlockReason: blockExpired
              ? null
              : (blockState.bookingBlockReason as
                  | "manual"
                  | "unpaid_threshold"
                  | null) ?? null,
            unpaidBlockClearedAtCount:
              blockState.unpaidBlockClearedAtCount ?? null,
            unpaidBlockClearedAtMinutes:
              blockState.unpaidBlockClearedAtMinutes ?? null,
          },
          unpaid,
          settings: autoBlockSettings,
        });
        bookingBlocked = reconciled.bookingBlocked;
        bookingBlockReason = reconciled.bookingBlocked
          ? (reconciled.bookingBlockReason as "manual" | "unpaid_threshold" | null) ?? "manual"
          : null;
        unpaidLessonCount = unpaid.count;
        unpaidMinutes = unpaid.minutes;
        unpaidUnit = autoBlockSettings.unit ?? "lessons";
        unpaidThreshold =
          unpaidUnit === "minutes"
            ? autoBlockSettings.thresholdMinutes ?? autoBlockSettings.threshold * 60
            : autoBlockSettings.threshold;
      }
    }
    const policy = parseLessonPolicyFromLimits(limits);
    const companyBookingSlotDurations = normalizeBookingSlotDurations(
      limits.bookingSlotDurations,
    );
    const companyRoundedHoursOnly = limits.roundedHoursOnly === true;
    // Use limits already fetched — no need to re-query companyService
    const governance = parseBookingGovernanceFromLimits(limits);

    // Resolve cluster-aware settings (pass full company defaults so appBookingActors
    // and all other governance fields are correctly inherited when no cluster override exists)
    const { resolveEffectiveBookingSettings, buildCompanyBookingDefaults } = await import("@/lib/autoscuole/instructor-clusters");
    const companyDefaults = buildCompanyBookingDefaults(limits);

    // Resolve cluster settings and lesson coverage in parallel (independent queries)
    const needsCoverage =
      policy.lessonPolicyEnabled &&
      policy.lessonRequiredTypesEnabled &&
      policy.lessonRequiredTypes.length > 0;

    const [clusterSettings, coverageResult] = await Promise.all([
      resolveEffectiveBookingSettings(
        membership.companyId,
        payload.studentId,
        companyDefaults,
      ),
      needsCoverage
        ? getStudentLessonPolicyCoverage({
            companyId: membership.companyId,
            studentId: payload.studentId,
            policy,
          })
        : null,
    ]);

    const lessonTypeSelectionEnabled = policy.lessonPolicyEnabled;
    let availableLessonTypes: string[] = lessonTypeSelectionEnabled
      ? [...LESSON_POLICY_TYPES]
      : [];

    if (coverageResult && coverageResult.missingRequiredTypes.length) {
      availableLessonTypes = coverageResult.missingRequiredTypes;
    }

    const instructorPreferenceEnabled =
      typeof limits.instructorPreferenceEnabled === "boolean"
        ? limits.instructorPreferenceEnabled
        : false;

    // Weekly booking limit info — cluster overrides company (clusterSettings is
    // already resolved with the full company defaults above).
    const weeklyBookingLimitEnabled = clusterSettings.weeklyBookingLimitEnabled;
    const weeklyBookingLimit = typeof clusterSettings.weeklyBookingLimit === "number" && clusterSettings.weeklyBookingLimit >= 1
      ? clusterSettings.weeklyBookingLimit
      : 3;
    // Exam priority settings (new model — gated by examPriorityEnabled master toggle)
    const examPriorityEnabled = limits.examPriorityEnabled === true;
    const examPriorityDaysBeforeExam =
      typeof limits.examPriorityDaysBeforeExam === "number" && limits.examPriorityDaysBeforeExam >= 1
        ? limits.examPriorityDaysBeforeExam
        : 14;
    const examPriorityBlockNonExam = limits.examPriorityBlockNonExam === true;
    const pausedUntilStr =
      typeof limits.examPriorityPausedUntil === "string" ? limits.examPriorityPausedUntil : null;
    const examPriorityPaused = Boolean(pausedUntilStr && new Date(pausedUntilStr) > new Date());

    // Compute exam priority info (drives banner + weekly limit bypass + blocking)
    let examPriorityInfo: { active: boolean; examDate: string | null } = { active: false, examDate: null };
    let blockedByExamPriority = false;
    let studentHasExamPriority = false;

    if (examPriorityEnabled) {
      const { getExamPriorityInfo, getExamStudentsInScope } = await import("@/lib/autoscuole/exam-priority");
      const studentExamInfo = await getExamPriorityInfo(
        membership.companyId,
        payload.studentId,
        examPriorityDaysBeforeExam,
      );
      examPriorityInfo = { active: studentExamInfo.active, examDate: studentExamInfo.examDate };
      studentHasExamPriority = studentExamInfo.active;

      if (examPriorityBlockNonExam && !studentExamInfo.active && !examPriorityPaused) {
        const studentMember = await prisma.companyMember.findFirst({
          where: { companyId: membership.companyId, userId: payload.studentId, autoscuolaRole: "STUDENT" },
          select: { assignedInstructorId: true },
        });
        const scope = clusterSettings.isLockedToInstructor
          ? studentMember?.assignedInstructorId ?? null
          : null;
        const examStudentsInScope = await getExamStudentsInScope({
          companyId: membership.companyId,
          studentInstructorId: scope,
          daysBeforeExam: examPriorityDaysBeforeExam,
        });
        if (examStudentsInScope.length > 0) {
          blockedByExamPriority = true;
        }
      }
    }

    let weeklyLimitReached = false;
    let weeklyBookingCount = 0;
    let weeklyBookingMinutes = 0;
    const effectiveLimit = weeklyBookingLimit;
    // REG-782: limite a guide o a ore (minuti), secondo l'autoscuola o il cluster.
    const weeklyLimit = weeklyLimitFrom({ ...clusterSettings, weeklyBookingLimit: effectiveLimit });

    // Stessa regola della conferma (REG-1007, `resolveStudentWeeklyLimit`):
    // esenti e allievi con priorità esami non hanno limite.
    const studentWeekly = await resolveStudentWeeklyLimit({
      companyId: membership.companyId,
      studentId: payload.studentId,
      limits,
      settings: clusterSettings,
      studentHasExamPriority,
    });
    if (studentWeekly) {
      // Guide di guida della settimana corrente (lun–dom, ora italiana), REG-781.
      const usage = await countStudentWeeklyLessons({
        companyId: membership.companyId,
        studentId: payload.studentId,
        at: new Date(),
        includeGroupLessons: studentWeekly.includeGroupLessons,
      });
      weeklyBookingCount = usage.lessons;
      weeklyBookingMinutes = usage.minutes;
      // A ore: raggiunto se non ci sta più nemmeno la guida più corta.
      const durations = clusterSettings.bookingSlotDurations;
      const shortest = durations.length ? Math.min(...durations) : 60;
      weeklyLimitReached = exceedsWeeklyLimit(studentWeekly.limit, usage, { lessons: 1, minutes: shortest });
    }

    // REG-784: crediti per prenotare. `insufficient` = non ci sta nemmeno la
    // guida più corta; l'app mostra la card «Crediti finiti / Mancano 30 minuti».
    const creditsConfig = await getAutoscuolaPaymentConfig({ companyId: membership.companyId });
    const shortestDuration = clusterSettings.bookingSlotDurations.length
      ? Math.min(...clusterSettings.bookingSlotDurations)
      : 60;
    const creditsCheck = await checkLessonCredits({
      companyId: membership.companyId,
      studentId: payload.studentId,
      cost: creditsConfig.lessonCreditUnit === "minutes" ? shortestDuration : 1,
    });
    const lessonCredits = {
      required: creditsCheck.required,
      unit: creditsCheck.unit,
      available: creditsCheck.available,
      availableLabel: creditsCheck.availableLabel,
      insufficient: !creditsCheck.enough,
      missingLabel: creditsCheck.missingLabel,
      title: creditsCheck.enough ? null : lessonCreditsTitle(creditsCheck),
    };

    return {
      success: true,
      data: {
        bookingSlotDurations: clusterSettings.bookingSlotDurations,
        lessonTypeSelectionEnabled,
        availableLessonTypes,
        instructorPreferenceEnabled,
        lessonCredits,
        weeklyBookingLimit: weeklyBookingLimitEnabled ? {
          enabled: true,
          // REG-782: `limit`/`current` restano in guide (app già pubblicate);
          // con `unit: "minutes"` contano `limitMinutes`/`currentMinutes`.
          unit: weeklyLimit.unit,
          limit: effectiveLimit,
          current: weeklyBookingCount,
          limitMinutes: weeklyLimit.minutes,
          currentMinutes: weeklyBookingMinutes,
          reached: weeklyLimitReached,
          examPriority: examPriorityInfo,
        } : { enabled: false },
        assignedInstructorId: clusterSettings.assignedInstructorId,
        assignedInstructorName: clusterSettings.assignedInstructorName,
        assignedInstructorPhone: clusterSettings.assignedInstructorPhone,
        isLockedToInstructor: clusterSettings.isLockedToInstructor,
        weeklyAbsenceEnabled: clusterSettings.weeklyAbsenceEnabled,
        appBookingActors: clusterSettings.appBookingActors,
        swapEnabled: clusterSettings.swapEnabled,
        studentCancellationEnabled: clusterSettings.studentCancellationEnabled,
        examPriority: examPriorityInfo,
        blockedByExamPriority,
        bookingBlocked,
        bookingBlockReason,
        // Solo con il blocco automatico per debito acceso (altrimenti null).
        // `unpaidLessonCount` conta sempre le guide (app installate prima di
        // REG-840); `unpaidMinutes` + `unpaidUnit` dicono come scriverlo.
        unpaidLessonCount,
        unpaidMinutes,
        unpaidUnit,
        unpaidThreshold,
        // Prenotazione «solo eccezioni»: l'app NON decide da sola, mostra
        // questo. `mode` open/exceptions/closed; `hold` = motivo per cui ora non
        // può prenotare niente; `lastMinuteUntil` = fine della finestra «ultimo
        // minuto» (solo mode exceptions con l'eccezione accesa).
        bookingPolicy: (() => {
          const policy = buildStudentBookingPolicy({
            appBookingActors: clusterSettings.appBookingActors,
            exceptions: clusterSettings.studentBookingExceptions,
            hold: resolveStudentBookingHold({
              blocked: bookingBlocked,
              studentPhase: blockState?.studentPhase ?? null,
              selfRegistered: blockState?.selfRegistered ?? null,
              licenseCategory: student.licenseCategory ?? null,
            }),
          });
          const lastMinuteUntil =
            policy.mode === "exceptions" && policy.exceptions.lastMinute
              ? studentFreeBookingUntil(policy)
              : null;
          return {
            mode: policy.mode,
            hold: policy.hold,
            exceptions: {
              slotFill: policy.exceptions.slotFill,
              groupSeats: policy.exceptions.groupSeats,
              lastMinute: policy.exceptions.lastMinute,
              lastMinuteHours: policy.exceptions.lastMinuteHours,
            },
            lastMinuteUntil: lastMinuteUntil?.toISOString() ?? null,
          };
        })(),
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

const availableSlotsSchema = z.object({
  studentId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  durationMinutes: z.number().int().min(30).max(120),
  instructorId: z.string().uuid().optional(),
  lessonType: z.string().optional(),
});

export async function getAllAvailableSlots(input: z.infer<typeof availableSlotsSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = availableSlotsSchema.parse(input);
    const bookingAccess = await ensureStudentCanBookFromApp({
      companyId: membership.companyId,
      membership,
      studentId: payload.studentId,
    });
    if (!bookingAccess.allowed) {
      return { success: false, message: bookingAccess.message, ...("code" in bookingAccess ? { code: bookingAccess.code } : {}) };
    }
    // Eccezione «ultimo minuto»: si vedono solo gli slot entro la finestra.
    const lastMinuteUntil = bookingAccess.bookableUntil;
    const withinLastMinute = <T extends { startsAt: string }>(slots: T[]) =>
      lastMinuteUntil
        ? slots.filter((slot) => new Date(slot.startsAt).getTime() < lastMinuteUntil.getTime())
        : slots;

    // Redis cache check — after auth, before heavy computation
    const slotsCacheKey = await buildAutoscuoleCacheKey({
      companyId: membership.companyId,
      segment: AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
      scope: hashCacheInput({
        action: "available-slots",
        studentId: payload.studentId,
        date: payload.date,
        durationMinutes: payload.durationMinutes,
        instructorId: payload.instructorId,
        lessonType: payload.lessonType,
      }),
    });
    const cachedSlots = await readAutoscuoleCache<unknown>(slotsCacheKey);
    if (cachedSlots) {
      return {
        success: true,
        data: Array.isArray(cachedSlots)
          ? withinLastMinute(cachedSlots as Array<{ startsAt: string }>)
          : cachedSlots,
      };
    }

    const now = new Date();
    if (!isBookableLessonDuration(payload.durationMinutes)) {
      return { success: false, message: "Durata non valida." };
    }

    const requestedLessonType = normalizeLessonType(payload.lessonType);
    const requestedPolicyType = isLessonPolicyType(requestedLessonType)
      ? requestedLessonType
      : null;

    const dateParts = parseDateOnly(payload.date);
    if (!dateParts) {
      return { success: false, message: "Data non valida." };
    }
    const dateStart = toTimeZoneDate(dateParts, 0, 0);
    const nowParts = getZonedParts(now);
    const todayStart = toTimeZoneDate(
      { year: nowParts.year, month: nowParts.month, day: nowParts.day },
      0,
      0,
    );
    if (dateStart < todayStart) {
      return { success: false, message: "Non puoi prenotare una guida nel passato." };
    }

    // Check if date is a holiday — use UTC midnight because the column is
    // Postgres DATE and holidays are stored at 00:00 UTC.  Using the
    // timezone-adjusted dateStart (e.g. April 6 22:00 UTC for April 7 CEST)
    // would incorrectly match the previous day's holiday.
    const holidayDate = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day));
    // Holiday check + service limits. Limits were already fetched during the
    // booking-access check for students — reuse them; only admin/owner refetch.
    const [isHoliday, serviceLimits] = await Promise.all([
      prisma.autoscuolaHoliday.findFirst({
        where: {
          companyId: membership.companyId,
          date: holidayDate,
        },
      }),
      bookingAccess.limits ?? getCachedCompanyServiceLimits(membership.companyId),
    ]);
    if (isHoliday) {
      return { success: true, data: [] };
    }

    // Reuse the cluster settings already resolved during the booking-access
    // check (students); only recompute for admin/owner, who skip that path.
    const clusterSettings = bookingAccess.settings ?? await resolveEffectiveBookingSettings(
      membership.companyId,
      payload.studentId,
      buildCompanyBookingDefaults(serviceLimits),
    );
    const roundedHoursOnly = clusterSettings.roundedHoursOnly;

    // If student is locked to an instructor, force the instructorId filter
    const effectiveInstructorId = clusterSettings.isLockedToInstructor && clusterSettings.assignedInstructorId
      ? clusterSettings.assignedInstructorId
      : payload.instructorId;

    const bookingMinStartDate =
      typeof serviceLimits.bookingMinStartDate === "string"
        ? serviceLimits.bookingMinStartDate.trim()
        : null;
    if (bookingMinStartDate) {
      const minDate = new Date(bookingMinStartDate);
      minDate.setHours(0, 0, 0, 0);
      if (dateStart < minDate) {
        return { success: false, message: "Data non disponibile per prenotazioni.", code: "BEFORE_OPEN_DATE" as const };
      }
    }

    // Booking cutoff: block if past the deadline (day before at cutoff time).
    // Uses cluster-resolved settings (cluster overrides company).
    if (clusterSettings.bookingCutoffEnabled && !lastMinuteUntil) {
      const cutoffTime = clusterSettings.bookingCutoffTime;
      const [cutoffH, cutoffM] = cutoffTime.split(":").map(Number);
      const prevDate = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day - 1));
      const prevParts = { year: prevDate.getUTCFullYear(), month: prevDate.getUTCMonth() + 1, day: prevDate.getUTCDate() };
      const cutoffDeadline = toTimeZoneDate(prevParts, cutoffH, cutoffM);
      if (now >= cutoffDeadline) {
        return {
          success: false,
          message: "Le prenotazioni per questa data sono chiuse dalle " + cutoffTime + " del giorno prima.",
          code: "BOOKING_CUTOFF" as const,
        };
      }
    }

    const allowedDurations = clusterSettings.bookingSlotDurations;
    if (!allowedDurations.some((d) => d === payload.durationMinutes)) {
      return { success: false, message: "Durata non disponibile per questa autoscuola." };
    }

    const lessonPolicy = parseLessonPolicyFromLimits(serviceLimits);
    const enforceLessonTypeTimeConstraints = lessonPolicy.lessonPolicyEnabled;
    const enforceRequiredTypes =
      lessonPolicy.lessonPolicyEnabled &&
      lessonPolicy.lessonRequiredTypesEnabled &&
      lessonPolicy.lessonRequiredTypes.length > 0;

    // Need student availability when restricted time range is active (to check overlap)
    const needStudentAvailability = clusterSettings.restrictedTimeRangeEnabled;

    const [
      activeInstructors,
      activeVehicles,
      vehiclePoolMembers,
      instructorPreferredVehicles,
      student,
      studentAvailabilityRaw,
    ] = await Promise.all([
      prisma.autoscuolaInstructor.findMany({
        where: {
          companyId: membership.companyId,
          status: { not: "inactive" },
          ...(effectiveInstructorId ? { id: effectiveInstructorId } : {}),
        },
        select: { id: true },
      }),
      prisma.autoscuolaVehicle.findMany({
        where: { companyId: membership.companyId, status: "active" },
        select: {
          id: true,
          assignedInstructorId: true,
          followsInstructorAvailability: true,
          licenseCategory: true,
          transmission: true,
        },
      }),
      prisma.autoscuolaVehiclePoolMember.findMany({
        where: { vehicle: { companyId: membership.companyId } },
        select: { vehicleId: true, instructorId: true },
      }),
      prisma.autoscuolaInstructorPreferredVehicle.findMany({
        where: { instructor: { companyId: membership.companyId } },
        select: { instructorId: true, licenseCategory: true, vehicleId: true },
      }),
      ensureStudentMembership(membership.companyId, payload.studentId),
      needStudentAvailability
        ? prisma.autoscuolaWeeklyAvailability.findFirst({
            where: { companyId: membership.companyId, ownerType: "student", ownerId: payload.studentId },
          })
        : Promise.resolve(null),
    ]);

    const studentAvailability = studentAvailabilityRaw
      ? defaultToAvailabilityRecord(studentAvailabilityRaw)
      : null;

    // Restricted time range: check if student has availability overlapping with the restricted range
    // REG-802: guarda le fasce dell'allievo nel giorno richiesto (con le fasce
    // per giorno `ranges` è vuoto); senza fasce quel giorno vale la settimana.
    let restrictToTimeRange = false;
    let restrictedStartMin = 0;
    let restrictedEndMin = 0;
    if (clusterSettings.restrictedTimeRangeEnabled && studentAvailability) {
      const [rsH, rsM] = clusterSettings.restrictedTimeRangeStart.split(":").map(Number);
      const [reH, reM] = clusterSettings.restrictedTimeRangeEnd.split(":").map(Number);
      restrictedStartMin = rsH * 60 + rsM;
      restrictedEndMin = reH * 60 + reM;
      restrictToTimeRange = overlapsWindowOnDay(
        studentAvailability,
        getDayOfWeekFromDateParts(dateParts),
        restrictedStartMin,
        restrictedEndMin,
      );
    }

    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }

    const vehiclesEnabledForSlots = serviceLimits.vehiclesEnabled !== false;
    const allInstructorIds = activeInstructors.map((i) => i.id);

    // Publication mode gating: filter out instructors with unpublished weeks
    const pubFilter = await getPublicationModeFilter(
      membership.companyId,
      allInstructorIds,
      dateStart,
      toTimeZoneDate(addDaysToDateParts(dateParts, 1), 0, 0),
    );
    const activeInstructorIds = allInstructorIds.filter((id) => pubFilter(id, dateStart));

    const activeVehicleIds = vehiclesEnabledForSlots ? activeVehicles.map((v) => v.id) : [];
    const vehicleResolutionMaps = buildVehicleResolutionMaps({
      vehicles: activeVehicles,
      poolMembers: vehiclePoolMembers,
      preferred: instructorPreferredVehicles,
    });
    const matchesLicenseCategory = buildMatchesLicenseCategory(activeVehicles, student);
    const followCarRules = parseFollowCarRulesFromLimits(serviceLimits);
    const requireFollowCar =
      vehiclesEnabledForSlots && requiresFollowCar(followCarRules, student?.licenseCategory ?? null);
    const matchesFollowCar = buildMatchesFollowCar(activeVehicles);
    if (!activeInstructorIds.length) {
      return { success: true, data: [] };
    }
    if (vehiclesEnabledForSlots && !activeVehicleIds.length) {
      return { success: true, data: [] };
    }

    const dayOfWeek = getDayOfWeekFromDateParts(dateParts);

    const rangeStart = dateStart;
    const rangeEnd = toTimeZoneDate(addDaysToDateParts(dateParts, 1), 0, 0);
    const appointmentScanStart = new Date(rangeStart.getTime() - 60 * 60 * 1000);

    // Everything still needed is independent — fetch it in a single parallel
    // wave instead of four sequential round-trips (policy coverage, the two
    // availability resolvers, appointments, and instructor blocks).
    const [
      lessonCoverage,
      baseInstructorResolver,
      vehicleResolver,
      appointments,
      instructorBlocks,
      groupLessonBusy,
    ] = await Promise.all([
      enforceRequiredTypes
        ? getStudentLessonPolicyCoverage({
            companyId: membership.companyId,
            studentId: payload.studentId,
            policy: lessonPolicy,
          })
        : Promise.resolve(null),
      buildAvailabilityResolver(
        membership.companyId,
        "instructor",
        activeInstructorIds,
        rangeStart,
        rangeEnd,
      ),
      buildAvailabilityResolver(
        membership.companyId,
        "vehicle",
        activeVehicleIds,
        rangeStart,
        rangeEnd,
      ),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: membership.companyId,
          status: { notIn: ["cancelled"] },
          startsAt: { gte: appointmentScanStart, lt: rangeEnd },
        },
        select: APPOINTMENT_BUSY_SELECT,
      }),
      prisma.autoscuolaInstructorBlock.findMany({
        where: {
          companyId: membership.companyId,
          instructorId: { in: activeInstructorIds },
          endsAt: { gt: rangeStart },
          startsAt: { lt: rangeEnd },
        },
      }),
      fetchGroupLessonBusyRows(membership.companyId, rangeStart, rangeEnd),
    ]);

    // REG-705d: fasce dei soli luoghi dell'allievo, pausa tra luoghi diversi e
    // luogo dello slot (uno slot per luogo quando alla stessa ora gli
    // istruttori liberi stanno in luoghi diversi).
    const slotLocationCtx = await loadStudentLocationContext(membership.companyId, payload.studentId);
    const instructorResolver = scopeResolver(baseInstructorResolver, slotLocationCtx.scope);
    const slotLocatedBusy = await loadInstructorLocatedBusy({
      companyId: membership.companyId,
      instructorIds: activeInstructorIds,
      rangeStart,
      rangeEnd,
      bufferMinutes: slotLocationCtx.bufferMinutes,
    });
    const slotLocationNames = slotLocationCtx.enabled
      ? new Map(
          (
            await prisma.autoscuolaLocation.findMany({
              where: { companyId: membership.companyId, archivedAt: null },
              select: { id: true, name: true },
            })
          ).map((l) => [l.id, l.name]),
        )
      : null;
    const missingRequiredTypes = lessonCoverage?.missingRequiredTypes ?? [];

    const starts = new Map<string, Set<number>>();
    const intervals = new Map<string, Array<{ start: number; end: number }>>();
    for (const appt of appointments) {
      const start = appt.startsAt.getTime();
      const end = appt.endsAt?.getTime() ?? start + SLOT_MINUTES * 60 * 1000;
      const addInterval = (ownerId: string) => {
        const list = intervals.get(ownerId) ?? [];
        list.push({ start, end });
        intervals.set(ownerId, list);
        const set = starts.get(ownerId) ?? new Set<number>();
        set.add(start);
        starts.set(ownerId, set);
      };
      // Allievo, istruttore, CO-ISTRUTTORI e veicoli (REG-591).
      for (const ownerId of appointmentBusyOwnerIds(appt)) addInterval(ownerId);
    }

    // Instructor blocks (sick leave, etc.) were fetched in the parallel wave
    // above — add them to the busy intervals.
    for (const block of instructorBlocks) {
      const list = intervals.get(block.instructorId) ?? [];
      list.push({ start: block.startsAt.getTime(), end: block.endsAt.getTime() });
      intervals.set(block.instructorId, list);
    }

    // Group-lesson containers (even with 0 participants) block their
    // instructor and vehicle — empty lessons have no appointment rows and
    // would otherwise be invisible here.
    addGroupLessonBusyIntervals(intervals, groupLessonBusy);

    const overlaps = (
      ownerIntervals: Array<{ start: number; end: number }> | undefined,
      start: number,
      end: number,
    ) => {
      if (!ownerIntervals?.length) return false;
      return ownerIntervals.some((i) => start < i.end && end > i.start);
    };

    const isOwnerAvailable = (
      availability: AvailabilityRecord | null | undefined,
      dow: number,
      startMin: number,
      endMin: number,
    ) => {
      if (!availability) return false;
      if (!availability.daysOfWeek.includes(dow)) return false;
      return availability.ranges.some(
        (r) => r.endMinutes > r.startMinutes && startMin >= r.startMinutes && endMin <= r.endMinutes,
      );
    };

    // Anchor-aware packing: compute the union of admissible entry-point
    // minutes-from-midnight across all active instructors, taking into
    // account both their availability windows and their already-booked
    // intervals. For each instructor:
    //   - subtract busy intervals from each availability range,
    //   - feed the resulting free intervals into computeAnchorAwareEntryPoints,
    //   - which yields entry points anchored to busy edges + a filtered grid
    //     that never leaves gaps smaller than the minimum bookable duration.
    //
    // This replaces the legacy "iterate the static :00/:30 grid" approach,
    // which was the root cause of orphaned gaps when durations were not
    // aligned to the grid (e.g. 45-min lessons leaving 15-min orphans).
    const dayStartMs = dateStart.getTime();
    const minCompanyDurationMinutes = Math.min(
      ...(allowedDurations.length ? allowedDurations : [SLOT_MINUTES]),
    );
    const slotGridMinutes = roundedHoursOnly ? 60 : SLOT_MINUTES;

    const allowedEntryMinutes = new Set<number>();
    for (const instrId of activeInstructorIds) {
      const avail = instructorResolver.resolve(instrId, dateStart);
      if (!avail || !avail.daysOfWeek.includes(dayOfWeek)) continue;

      // Convert this instructor's busy intervals (appointments + blocks) into
      // minutes from local midnight, clipped to today.
      const ownerBusyMs = intervals.get(instrId) ?? [];
      const ownerBusyMinutes = ownerBusyMs.map((b) => ({
        startMinutes: Math.round((b.start - dayStartMs) / 60_000),
        endMinutes: Math.round((b.end - dayStartMs) / 60_000),
      }));

      for (const range of avail.ranges) {
        if (range.endMinutes <= range.startMinutes) continue;
        const free = computeFreeIntervalsInRange(
          range.startMinutes,
          range.endMinutes,
          ownerBusyMinutes,
        );
        // gridPhase preserves the cascade-from-range-start semantics used by
        // the legacy roundedHoursOnly path (a range starting at 09:30 yields
        // 09:30, 10:30, ... rather than 10:00, 11:00, ...).
        const gridPhaseMinutes = roundedHoursOnly ? range.startMinutes % 60 : 0;
        for (const interval of free) {
          const points = computeAnchorAwareEntryPoints(
            interval,
            payload.durationMinutes,
            minCompanyDurationMinutes,
            // Packing-complete: only starts whose residues are exactly
            // fillable with the cluster's allowed durations (no stranded
            // minutes — e.g. 14:15–18:15 with 60' lessons → 14:15, 15:15, …).
            { slotGridMinutes, gridPhaseMinutes, allowedDurations },
          );
          for (const p of points) allowedEntryMinutes.add(p);
        }
      }
    }

    const sortedEntryMinutes = [...allowedEntryMinutes].sort((a, b) => a - b);

    // Marchiamo ogni slot come dentro/fuori la fascia oraria prioritaria: dopo il
    // ciclo teniamo solo quelli dentro fascia, e ripieghiamo su TUTTI se dentro non
    // ce n'è nessuno (fascia prioritaria "morbida", non un muro).
    const result: Array<{
      startsAt: string;
      endsAt: string;
      inRestrictedWindow: boolean;
      locationId?: string | null;
    }> = [];
    const studentIntervals = intervals.get(payload.studentId);

    {
      for (const minutes of sortedEntryMinutes) {
        const startDate = toTimeZoneDate(dateParts, Math.floor(minutes / 60), minutes % 60);
        const endDate = getSlotEnd(startDate, payload.durationMinutes);
        const startMs = startDate.getTime();
        if (startMs < now.getTime()) continue;
        if (startDate < rangeStart || endDate > rangeEnd) continue;
        if (overlaps(studentIntervals, startMs, endDate.getTime())) continue;

        // Fascia oraria prioritaria: NON scartiamo più lo slot se è fuori fascia,
        // lo marchiamo soltanto (il fallback avviene dopo il ciclo).
        const inRestrictedWindow =
          !restrictToTimeRange ||
          isWithinRestrictedWindow(minutes, payload.durationMinutes, restrictedStartMin, restrictedEndMin);

        if (
          enforceLessonTypeTimeConstraints &&
          requestedPolicyType &&
          !getCompatibleLessonTypesForInterval({
            policy: lessonPolicy,
            startsAt: startDate,
            endsAt: endDate,
            candidateTypes: [requestedPolicyType],
          }).length
        ) {
          continue;
        }

        if (enforceRequiredTypes && missingRequiredTypes.length) {
          const compatibleTypes = getCompatibleLessonTypesForInterval({
            policy: lessonPolicy,
            startsAt: startDate,
            endsAt: endDate,
            candidateTypes: missingRequiredTypes,
          });
          if (!compatibleTypes.length) continue;
          if (requestedPolicyType && !compatibleTypes.includes(requestedPolicyType)) continue;
        }

        const candidateStartMinutes = minutes;
        const candidateEndMinutes = minutes + payload.durationMinutes;

        // Istruttori liberi raggruppati per luogo della fascia (REG-705d): a
        // funzione spenta c'è un gruppo solo e il comportamento è quello di prima.
        const instructorsByLocation = new Map<string | null, Array<{ id: string; score: number }>>();
        for (const ownerId of activeInstructorIds) {
          const availability = instructorResolver.resolve(ownerId, startDate);
          if (!isOwnerAvailable(availability, dayOfWeek, candidateStartMinutes, candidateEndMinutes)) continue;
          if (overlaps(intervals.get(ownerId), startMs, endDate.getTime())) continue;
          const rangeLocationId = slotLocationCtx.enabled
            ? locationOfCoveringRange(availability?.ranges, candidateStartMinutes, candidateEndMinutes)
            : null;
          if (
            !passesLocationChangeBuffer(
              slotLocationCtx,
              slotLocatedBusy,
              ownerId,
              startDate,
              endDate,
              rangeLocationId,
            )
          ) {
            continue;
          }
          const group = instructorsByLocation.get(rangeLocationId);
          if (group) group.push({ id: ownerId, score: 0 });
          else instructorsByLocation.set(rangeLocationId, [{ id: ownerId, score: 0 }]);
        }
        if (!instructorsByLocation.size) continue;

        for (const [slotLocationId, availableInstructors] of instructorsByLocation) {
          // A slot exists only if some instructor can be paired with a vehicle
          // (an exclusive one, or a pool/open vehicle) — plus a follow car when
          // the school requires one for the student's category.
          const endTime = endDate.getTime();
          const pair = pickBestInstructorVehicleSet({
            availableInstructors,
            vehiclesEnabled: vehiclesEnabledForSlots,
            resolveVehicles: (instructorId) =>
              resolveVehiclesForInstructor({
                instructorId,
                studentCategory: student?.licenseCategory ?? null,
                activeVehicleIds,
                maps: vehicleResolutionMaps,
                isVehicleAvailable: (vehicleId) =>
                  isOwnerAvailable(
                    vehicleResolver.resolve(vehicleId, startDate),
                    dayOfWeek,
                    candidateStartMinutes,
                    candidateEndMinutes,
                  ),
                hasOverlap: (vehicleId) =>
                  overlaps(intervals.get(vehicleId), startMs, endTime),
                scoreVehicle: () => 0,
                matchesLicenseCategory,
                requireFollowCar,
                matchesFollowCar,
                followCarCategory: FOLLOW_CAR_CATEGORY,
              }),
          });
          if (!pair) continue;

          result.push({
            startsAt: startDate.toISOString(),
            endsAt: endDate.toISOString(),
            inRestrictedWindow,
            ...(slotLocationCtx.enabled ? { locationId: slotLocationId } : {}),
          });
        }
      }
    }

    // Fascia prioritaria "morbida": se il giorno ha slot DENTRO la fascia mostra
    // solo quelli; altrimenti (nessuno dentro) ripiega su tutti (dentro + fuori).
    // REG-705d: con la disponibilità per luogo lo slot porta il suo luogo
    // (`locationId` null = fascia senza luogo, si prenota come sempre) e il nome
    // da mostrare; spenta, la forma della risposta è identica a prima.
    const slotData = pickRestrictedWindowSlots(result).map(({ startsAt, endsAt, locationId }) =>
      slotLocationNames
        ? {
            startsAt,
            endsAt,
            locationId: locationId ?? null,
            locationName: locationId ? slotLocationNames.get(locationId) ?? null : null,
          }
        : { startsAt, endsAt },
    );

    // REG-1007 punto 1: niente orari nella parte del giorno riservata agli
    // allievi prossimi all'esame (la conferma li rifiuterebbe).
    const examGate = await resolveExamPriorityGate({
      companyId: membership.companyId,
      studentId: payload.studentId,
      limits: serviceLimits,
      isLockedToInstructor: clusterSettings.isLockedToInstructor,
      now,
    });
    const examBlock = examGate
      ? (
          await examPriorityBlockedDays({
            companyId: membership.companyId,
            studentInstructorId: examGate.scopeInstructorId,
            days: [payload.date],
            daysBeforeExam: examGate.daysBeforeExam,
          })
        ).get(payload.date)
      : undefined;
    const data = examBlock
      ? slotData.filter((slot) => !isSlotInExamPriorityBlock(examBlock, new Date(slot.startsAt)))
      : slotData;

    await writeAutoscuoleCache(slotsCacheKey, data, 30); // 30s TTL
    return { success: true, data: withinLastMinute(data) };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

const dateAvailabilityMapSchema = z.object({
  studentId: z.string().uuid(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function getDateAvailabilityMap(
  input: z.infer<typeof dateAvailabilityMapSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = dateAvailabilityMapSchema.parse(input);
    const bookingAccess = await ensureStudentCanBookFromApp({
      companyId: membership.companyId,
      membership,
      studentId: payload.studentId,
    });
    if (!bookingAccess.allowed) {
      return { success: false, message: bookingAccess.message, ...("code" in bookingAccess ? { code: bookingAccess.code } : {}) };
    }
    // Eccezione «ultimo minuto»: giorni oltre la finestra non prenotabili.
    const lastMinuteUntil = bookingAccess.bookableUntil;

    // Redis cache check — after auth, before heavy computation
    const dateMapCacheKey = await buildAutoscuoleCacheKey({
      companyId: membership.companyId,
      segment: AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
      scope: hashCacheInput({
        action: "date-availability-map",
        studentId: payload.studentId,
        from: payload.from,
        to: payload.to,
      }),
    });
    const cachedDateMap = await readAutoscuoleCache<unknown>(dateMapCacheKey);
    if (cachedDateMap) {
      return { success: true, data: cachedDateMap };
    }

    const now = new Date();

    const fromParts = parseDateOnly(payload.from);
    const toParts = parseDateOnly(payload.to);
    if (!fromParts || !toParts) {
      return { success: false, message: "Date non valide." };
    }

    // Service limits (cached)
    const serviceLimits = await getCachedCompanyServiceLimits(membership.companyId);
    const bookingMinStartDate =
      typeof serviceLimits.bookingMinStartDate === "string"
        ? serviceLimits.bookingMinStartDate.trim()
        : null;
    const defaultDuration = normalizeBookingSlotDurations(
      serviceLimits.bookingSlotDurations,
    )[0];

    // Resolve cluster-aware settings for restricted time range
    const { resolveEffectiveBookingSettings, buildCompanyBookingDefaults } = await import("@/lib/autoscuole/instructor-clusters");
    const clusterSettings = await resolveEffectiveBookingSettings(
      membership.companyId,
      payload.studentId,
      buildCompanyBookingDefaults(serviceLimits),
    );

    // Booking cutoff (cluster overrides company).
    const cutoffEnabled = clusterSettings.bookingCutoffEnabled && !lastMinuteUntil;
    const cutoffTime = clusterSettings.bookingCutoffTime;
    const [cutoffH, cutoffM] = cutoffTime.split(":").map(Number);

    // Need student availability when restricted time range is active
    const needStudentAvailability = clusterSettings.restrictedTimeRangeEnabled;

    // If student is locked to an instructor (cluster), only consider that instructor
    const effectiveInstructorId = clusterSettings.isLockedToInstructor && clusterSettings.assignedInstructorId
      ? clusterSettings.assignedInstructorId
      : null;

    // Fetch resources in parallel
    const [
      activeInstructors,
      activeVehicles,
      vehiclePoolMembers,
      instructorPreferredVehicles,
      student,
      studentAvailabilityRaw,
    ] = await Promise.all([
        prisma.autoscuolaInstructor.findMany({
          where: {
            companyId: membership.companyId,
            status: { not: "inactive" },
            ...(effectiveInstructorId ? { id: effectiveInstructorId } : {}),
          },
          select: { id: true },
        }),
        prisma.autoscuolaVehicle.findMany({
          where: {
            companyId: membership.companyId,
            status: "active",
          },
          select: {
            id: true,
            assignedInstructorId: true,
            followsInstructorAvailability: true,
            licenseCategory: true,
            transmission: true,
          },
        }),
        prisma.autoscuolaVehiclePoolMember.findMany({
          where: { vehicle: { companyId: membership.companyId } },
          select: { vehicleId: true, instructorId: true },
        }),
        prisma.autoscuolaInstructorPreferredVehicle.findMany({
          where: { instructor: { companyId: membership.companyId } },
          select: { instructorId: true, licenseCategory: true, vehicleId: true },
        }),
        ensureStudentMembership(membership.companyId, payload.studentId),
        needStudentAvailability
          ? prisma.autoscuolaWeeklyAvailability.findFirst({
              where: {
                companyId: membership.companyId,
                ownerType: "student",
                ownerId: payload.studentId,
              },
            })
          : Promise.resolve(null),
      ]);

    const studentAvailability = studentAvailabilityRaw
      ? defaultToAvailabilityRecord(studentAvailabilityRaw)
      : null;

    // Restricted time range: check if student has availability overlapping with the restricted range
    // REG-802: la decisione è per giorno (vedi `restrictOnDay` nel ciclo).
    let restrictedStartMin = 0;
    let restrictedEndMin = 0;
    const restrictedWindowActive = Boolean(clusterSettings.restrictedTimeRangeEnabled && studentAvailability);
    if (restrictedWindowActive) {
      const [rsH, rsM] = clusterSettings.restrictedTimeRangeStart.split(":").map(Number);
      const [reH, reM] = clusterSettings.restrictedTimeRangeEnd.split(":").map(Number);
      restrictedStartMin = rsH * 60 + rsM;
      restrictedEndMin = reH * 60 + reM;
    }
    const restrictOnDay = (dayOfWeek: number) =>
      restrictedWindowActive &&
      overlapsWindowOnDay(studentAvailability, dayOfWeek, restrictedStartMin, restrictedEndMin);

    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }

    const vehiclesEnabled = serviceLimits.vehiclesEnabled !== false;
    const activeInstructorIds = activeInstructors.map((i) => i.id);
    const activeVehicleIds = vehiclesEnabled ? activeVehicles.map((v) => v.id) : [];
    const vehicleResolutionMaps = buildVehicleResolutionMaps({
      vehicles: activeVehicles,
      poolMembers: vehiclePoolMembers,
      preferred: instructorPreferredVehicles,
    });
    const matchesLicenseCategory = buildMatchesLicenseCategory(activeVehicles, student);
    const followCarRules = parseFollowCarRulesFromLimits(serviceLimits);
    const requireFollowCar =
      vehiclesEnabled && requiresFollowCar(followCarRules, student?.licenseCategory ?? null);
    const matchesFollowCar = buildMatchesFollowCar(activeVehicles);

    const result: Record<string, boolean> = {};
    const instructorsByDate: Record<string, string[]> = {};
    // REG-1007 punto 2: perché un giorno è spento (solo per `dates[d] === false`,
    // giorni passati esclusi).
    const dayReasons: Record<string, DateAvailabilityDayReason> = {};

    // No resources → all dates unavailable
    if (!activeInstructorIds.length || (vehiclesEnabled && !activeVehicleIds.length)) {
      let cur = { ...fromParts };
      const toMs = Date.UTC(toParts.year, toParts.month - 1, toParts.day);
      for (;;) {
        const key = `${cur.year}-${String(cur.month).padStart(2, "0")}-${String(cur.day).padStart(2, "0")}`;
        result[key] = false;
        dayReasons[key] = "no_slots";
        if (Date.UTC(cur.year, cur.month - 1, cur.day) >= toMs) break;
        cur = addDaysToDateParts(cur, 1);
      }
      return { success: true, data: { dates: result, instructorsByDate, dayReasons } };
    }

    // Range for resolvers and appointments
    const rangeStart = toTimeZoneDate(fromParts, 0, 0);
    const rangeEnd = toTimeZoneDate(addDaysToDateParts(toParts, 1), 0, 0);

    // Fetch holidays for the range — use UTC midnight bounds because the
    // column is Postgres DATE and holidays are stored at 00:00 UTC.
    const holidayFrom = new Date(Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day));
    const holidayTo = new Date(Date.UTC(toParts.year, toParts.month - 1, toParts.day));
    const holidays = await prisma.autoscuolaHoliday.findMany({
      where: {
        companyId: membership.companyId,
        date: { gte: holidayFrom, lte: holidayTo },
      },
      select: { date: true },
    });
    const holidaySet = new Set<string>(
      holidays.map((h) => {
        const d = new Date(h.date);
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      }),
    );

    // Build resolvers for the entire range (4 queries total) + publication mode filter
    const [baseInstructorResolver, vehicleResolver, pubFilter, mapLocationCtx] = await Promise.all([
      buildAvailabilityResolver(
        membership.companyId,
        "instructor",
        activeInstructorIds,
        rangeStart,
        rangeEnd,
      ),
      buildAvailabilityResolver(
        membership.companyId,
        "vehicle",
        activeVehicleIds,
        rangeStart,
        rangeEnd,
      ),
      getPublicationModeFilter(
        membership.companyId,
        activeInstructorIds,
        rangeStart,
        rangeEnd,
      ),
      loadStudentLocationContext(membership.companyId, payload.studentId),
    ]);
    // REG-705d: stessi filtri della lista slot (luoghi dell'allievo + pausa),
    // così la mappa non segna giorni i cui slot la lista non mostra.
    const instructorResolver = scopeResolver(baseInstructorResolver, mapLocationCtx.scope);
    const mapLocatedBusy = await loadInstructorLocatedBusy({
      companyId: membership.companyId,
      instructorIds: activeInstructorIds,
      rangeStart,
      rangeEnd,
      bufferMinutes: mapLocationCtx.bufferMinutes,
    });

    // Fetch appointments + instructor blocks in parallel (independent queries)
    const appointmentScanStart = new Date(
      rangeStart.getTime() - 60 * 60 * 1000,
    );
    const [appointments, dateMapInstructorBlocks, dateMapGroupLessonBusy] = await Promise.all([
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: membership.companyId,
          status: { notIn: ["cancelled"] },
          startsAt: { gte: appointmentScanStart, lt: rangeEnd },
        },
        select: APPOINTMENT_BUSY_SELECT,
      }),
      prisma.autoscuolaInstructorBlock.findMany({
        where: {
          companyId: membership.companyId,
          instructorId: { in: activeInstructorIds },
          endsAt: { gt: rangeStart },
          startsAt: { lt: rangeEnd },
        },
      }),
      fetchGroupLessonBusyRows(membership.companyId, rangeStart, rangeEnd),
    ]);

    // Build intervals map
    const intervals = new Map<string, Array<{ start: number; end: number }>>();
    for (const appt of appointments) {
      const start = appt.startsAt.getTime();
      const end =
        appt.endsAt?.getTime() ?? start + SLOT_MINUTES * 60 * 1000;
      const addInterval = (ownerId: string) => {
        const list = intervals.get(ownerId) ?? [];
        list.push({ start, end });
        intervals.set(ownerId, list);
      };
      // Allievo, istruttore, CO-ISTRUTTORI e veicoli (REG-591).
      for (const ownerId of appointmentBusyOwnerIds(appt)) addInterval(ownerId);
    }
    for (const block of dateMapInstructorBlocks) {
      const list = intervals.get(block.instructorId) ?? [];
      list.push({ start: block.startsAt.getTime(), end: block.endsAt.getTime() });
      intervals.set(block.instructorId, list);
    }
    // Empty group lessons have no appointment rows — block instructor/vehicle
    // via the containers.
    addGroupLessonBusyIntervals(intervals, dateMapGroupLessonBusy);

    const overlaps = (
      ownerIntervals: Array<{ start: number; end: number }> | undefined,
      candidateStart: number,
      candidateEnd: number,
    ) => {
      if (!ownerIntervals?.length) return false;
      return ownerIntervals.some(
        (i) => candidateStart < i.end && candidateEnd > i.start,
      );
    };

    const isOwnerAvail = (
      availability: AvailabilityRecord | null | undefined,
      dow: number,
      startMin: number,
      endMin: number,
    ) => {
      if (!availability) return false;
      if (!availability.daysOfWeek.includes(dow)) return false;
      return availability.ranges.some(
        (r) =>
          r.endMinutes > r.startMinutes &&
          startMin >= r.startMinutes &&
          endMin <= r.endMinutes,
      );
    };

    const nowParts = getZonedParts(now);
    const todayStart = toTimeZoneDate(
      { year: nowParts.year, month: nowParts.month, day: nowParts.day },
      0,
      0,
    );
    const minDate = bookingMinStartDate
      ? new Date(bookingMinStartDate)
      : null;
    if (minDate) minDate.setHours(0, 0, 0, 0);

    const studentIntervals = intervals.get(payload.studentId);
    const toMs = Date.UTC(toParts.year, toParts.month - 1, toParts.day);

    // Anchor-aware packing inputs (mirror of getAllAvailableSlots).
    const roundedHoursOnly = clusterSettings.roundedHoursOnly;
    const slotGridMinutes = roundedHoursOnly ? 60 : SLOT_MINUTES;
    const clusterDurations = clusterSettings.bookingSlotDurations;
    const minCompanyDurationMinutes = Math.min(
      ...(clusterDurations.length ? clusterDurations : [defaultDuration]),
    );

    // REG-1007 punto 1: giorni riservati agli allievi prossimi all'esame. Prima
    // il blocco scattava solo alla conferma; ora la mappa li spegne (e la
    // conferma usa lo stesso calcolo).
    const examGate = await resolveExamPriorityGate({
      companyId: membership.companyId,
      studentId: payload.studentId,
      limits: serviceLimits,
      isLockedToInstructor: clusterSettings.isLockedToInstructor,
      now,
    });
    const examBlocks = examGate
      ? await examPriorityBlockedDays({
          companyId: membership.companyId,
          studentInstructorId: examGate.scopeInstructorId,
          days: listDateKeys(fromParts, toParts),
          daysBeforeExam: examGate.daysBeforeExam,
        })
      : new Map<string, ExamPriorityDayBlock>();

    // ── Per-day scan (in-memory) ──
    let dateParts = { ...fromParts };
    for (;;) {
      const key = `${dateParts.year}-${String(dateParts.month).padStart(2, "0")}-${String(dateParts.day).padStart(2, "0")}`;
      const dateStart = toTimeZoneDate(dateParts, 0, 0);
      const dateEnd = toTimeZoneDate(addDaysToDateParts(dateParts, 1), 0, 0);
      const dayOfWeek = getDayOfWeekFromDateParts(dateParts);
      const restrictToTimeRange = restrictOnDay(dayOfWeek);

      // Holiday → mark unavailable, skip scan
      if (holidaySet.has(key)) {
        result[key] = false;
        dayReasons[key] = "holiday";
        if (Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day) >= toMs)
          break;
        dateParts = addDaysToDateParts(dateParts, 1);
        continue;
      }

      let available = false;
      const dayInstructors = new Set<string>();
      // Fascia oraria prioritaria "morbida": teniamo a parte la disponibilità
      // FUORI fascia, da usare come fallback solo se dentro la fascia non c'è nulla.
      let availableOutOfWindow = false;
      const dayInstructorsOutOfWindow = new Set<string>();

      const isPast = dateStart < todayStart;
      const isBeforeMin = minDate !== null && dateStart < minDate;
      const isBeyondLastMinute = lastMinuteUntil !== null && dateStart >= lastMinuteUntil;
      let isPastCutoff = false;
      if (cutoffEnabled && !isPast) {
        const prevDate = new Date(
          Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day - 1),
        );
        const prevParts = {
          year: prevDate.getUTCFullYear(),
          month: prevDate.getUTCMonth() + 1,
          day: prevDate.getUTCDate(),
        };
        const cutoffDeadline = toTimeZoneDate(prevParts, cutoffH, cutoffM);
        isPastCutoff = now >= cutoffDeadline;
      }

      const examBlock = examBlocks.get(key);
      let examSkipped = false;
      if (examBlock && !examBlock.freeFrom) examSkipped = true;
      else if (!isPast && !isBeforeMin && !isPastCutoff && !isBeyondLastMinute) {
        // Build the union of admissible entry-point minutes across all active
        // instructors using anchor-aware packing on each instructor's free
        // intervals for the day. This ensures the date-availability map stays
        // in sync with getAllAvailableSlots: a date is marked available only
        // if at least one anchor-aware slot exists for at least one instructor.
        const dayStartMs = dateStart.getTime();
        const entryPointsByInstructor = new Map<string, Set<number>>();
        const allowedEntryMinutes = new Set<number>();
        for (const ownerId of activeInstructorIds) {
          if (!pubFilter(ownerId, dateStart)) continue;
          const avail = instructorResolver.resolve(ownerId, dateStart);
          if (!avail || !avail.daysOfWeek.includes(dayOfWeek)) continue;

          const ownerBusyMs = intervals.get(ownerId) ?? [];
          const ownerBusyMinutes = ownerBusyMs.map((b) => ({
            startMinutes: Math.round((b.start - dayStartMs) / 60_000),
            endMinutes: Math.round((b.end - dayStartMs) / 60_000),
          }));

          const instructorPoints = new Set<number>();
          for (const range of avail.ranges) {
            if (range.endMinutes <= range.startMinutes) continue;
            const freeIntervals = computeFreeIntervalsInRange(
              range.startMinutes,
              range.endMinutes,
              ownerBusyMinutes,
            );
            const gridPhaseMinutes = roundedHoursOnly ? range.startMinutes % 60 : 0;
            for (const interval of freeIntervals) {
              const points = computeAnchorAwareEntryPoints(
                interval,
                defaultDuration,
                minCompanyDurationMinutes,
                // Same packing-complete rule as getAllAvailableSlots, so the
                // date map never marks a day whose slots the list won't show.
                { slotGridMinutes, gridPhaseMinutes, allowedDurations: clusterDurations },
              );
              for (const p of points) {
                instructorPoints.add(p);
                allowedEntryMinutes.add(p);
              }
            }
          }
          if (instructorPoints.size) {
            entryPointsByInstructor.set(ownerId, instructorPoints);
          }
        }

        for (const minutes of [...allowedEntryMinutes].sort((a, b) => a - b)) {
          const startDate = toTimeZoneDate(
            dateParts,
            Math.floor(minutes / 60),
            minutes % 60,
          );
          const endDate = getSlotEnd(startDate, defaultDuration);
          const startMs = startDate.getTime();

          if (startMs < now.getTime()) continue;
          if (startDate < dateStart || endDate > dateEnd) continue;
          if (overlaps(studentIntervals, startMs, endDate.getTime())) continue;
          if (isSlotInExamPriorityBlock(examBlock, startDate)) {
            examSkipped = true;
            continue;
          }

          // Fascia oraria prioritaria: non scartiamo lo slot fuori fascia, lo
          // marchiamo — così se dentro la fascia non c'è nulla facciamo fallback.
          const inRestrictedWindow =
            !restrictToTimeRange ||
            isWithinRestrictedWindow(minutes, defaultDuration, restrictedStartMin, restrictedEndMin);

          const candidateEnd = minutes + defaultDuration;

          // Pick the instructors whose anchor-aware packing emitted this tick
          // (these are the ones whose availability covers it AND who are free
          // for the duration); the explicit overlap re-check is a defensive
          // safety net in case of stale intervals.
          const slotInstructors: string[] = [];
          for (const ownerId of activeInstructorIds) {
            const instructorPoints = entryPointsByInstructor.get(ownerId);
            if (!instructorPoints || !instructorPoints.has(minutes)) continue;
            const avail = instructorResolver.resolve(ownerId, startDate);
            if (!isOwnerAvail(avail, dayOfWeek, minutes, candidateEnd))
              continue;
            if (overlaps(intervals.get(ownerId), startMs, endDate.getTime()))
              continue;
            if (
              !passesLocationChangeBuffer(
                mapLocationCtx,
                mapLocatedBusy,
                ownerId,
                startDate,
                endDate,
                locationOfCoveringRange(avail?.ranges, minutes, candidateEnd),
              )
            ) {
              continue;
            }
            slotInstructors.push(ownerId);
          }
          if (!slotInstructors.length) continue;

          // Each instructor counts only if it can also be paired with a vehicle
          // (an exclusive one, or a pool/open vehicle) — plus a follow car when
          // the school requires one for the student's category.
          const endTime = endDate.getTime();
          const pairableInstructors = vehiclesEnabled
            ? slotInstructors.filter(
                (instructorId) =>
                  resolveVehiclesForInstructor({
                    instructorId,
                    studentCategory: student?.licenseCategory ?? null,
                    activeVehicleIds,
                    maps: vehicleResolutionMaps,
                    isVehicleAvailable: (vehicleId) =>
                      isOwnerAvail(
                        vehicleResolver.resolve(vehicleId, startDate),
                        dayOfWeek,
                        minutes,
                        candidateEnd,
                      ),
                    hasOverlap: (vehicleId) =>
                      overlaps(intervals.get(vehicleId), startMs, endTime),
                    scoreVehicle: () => 0,
                    matchesLicenseCategory,
                    requireFollowCar,
                    matchesFollowCar,
                    followCarCategory: FOLLOW_CAR_CATEGORY,
                  }) !== null,
              )
            : slotInstructors;
          if (!pairableInstructors.length) continue;

          // Valid slot — lo registriamo dentro o fuori fascia
          if (inRestrictedWindow) {
            available = true;
            for (const id of pairableInstructors) dayInstructors.add(id);
          } else {
            availableOutOfWindow = true;
            for (const id of pairableInstructors) dayInstructorsOutOfWindow.add(id);
          }

          // Short-circuit quando la fascia prioritaria copre già tutti gli istruttori
          if (dayInstructors.size >= activeInstructorIds.length) break;
        }
      }

      // Fallback fascia prioritaria: se dentro la fascia non c'è nulla ma fuori sì,
      // rendiamo comunque il giorno selezionabile (con gli istruttori fuori fascia).
      if (!available && availableOutOfWindow) {
        available = true;
        for (const id of dayInstructorsOutOfWindow) dayInstructors.add(id);
      }

      result[key] = available;
      if (!available && !isPast) {
        dayReasons[key] = isBeforeMin
          ? "before_open"
          : isPastCutoff
            ? "cutoff"
            : examSkipped
              ? "exam_priority"
              : "no_slots";
      }
      if (dayInstructors.size > 0) {
        instructorsByDate[key] = Array.from(dayInstructors);
      }

      if (Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day) >= toMs)
        break;
      dateParts = addDaysToDateParts(dateParts, 1);
    }

    // Limite settimanale: quanto ha già prenotato l'allievo in ogni settimana
    // dell'intervallo, così l'app spegne i giorni delle settimane piene invece
    // di far arrivare l'allievo al rifiuto della conferma. Stesse esenzioni
    // della prenotazione (allievo esente, priorità esame).
    let weeklyLimit: ReturnType<typeof weeklyLimitWeeks> | undefined;
    const studentWeekly = await resolveStudentWeeklyLimit({
      companyId: membership.companyId,
      studentId: payload.studentId,
      limits: serviceLimits,
      settings: clusterSettings,
    });
    if (studentWeekly) {
      const usageByWeek = await studentWeeklyUsageByWeek({
        companyId: membership.companyId,
        studentId: payload.studentId,
        from: rangeStart,
        to: new Date(Date.UTC(toParts.year, toParts.month - 1, toParts.day, 12)),
        includeGroupLessons: studentWeekly.includeGroupLessons,
      });
      const durations = clusterSettings.bookingSlotDurations;
      weeklyLimit = weeklyLimitWeeks(studentWeekly.limit, usageByWeek, {
        lessons: 1,
        minutes: durations.length ? Math.min(...durations) : 60,
      });
    }

    // Settimane piene: i loro giorni si spengono anche in `dates` (la
    // conferma li rifiuterebbe con WEEKLY_LIMIT_REACHED).
    if (weeklyLimit) {
      for (const key of Object.keys(result)) {
        const [y, m, d] = key.split("-").map(Number);
        if (!weeklyLimit.weeks[weekKeyRome(new Date(Date.UTC(y, m - 1, d, 12)))]?.full) continue;
        result[key] = false;
        delete instructorsByDate[key];
        const reason = dayReasons[key];
        if (!reason || reason === "no_slots") dayReasons[key] = "week_full";
      }
    }

    const dateMapResult = {
      dates: result,
      instructorsByDate,
      holidays: Array.from(holidaySet),
      dayReasons,
      ...(weeklyLimit ? { weeklyLimit } : {}),
    };
    await writeAutoscuoleCache(dateMapCacheKey, dateMapResult, 60); // 60s TTL
    return {
      success: true,
      data: dateMapResult,
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function suggestInstructorBooking(
  input: z.infer<typeof instructorBookingSuggestSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = instructorBookingSuggestSchema.parse(input);

    if (membership.role !== "admin" && !isInstructor(membership.autoscuolaRole)) {
      return { success: false, message: "Operazione consentita solo agli istruttori." };
    }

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

    // Governance resolved with cascade cluster → company for this instructor.
    const governance = await getBookingGovernanceForInstructor(membership.companyId, ownInstructor.id);
    if (
      governance.appBookingActors !== "instructors" &&
      governance.appBookingActors !== "both"
    ) {
      return {
        success: false,
        message: "La prenotazione da app è abilitata solo per allievi.",
      };
    }

    const [student, limits] = await Promise.all([
      ensureStudentMembership(membership.companyId, payload.studentId),
      getCachedCompanyServiceLimits(membership.companyId),
    ]);
    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }

    const bookingSlotDurations = normalizeBookingSlotDurations(
      limits.bookingSlotDurations,
    );
    const durationMinutes = pickSuggestedDuration(bookingSlotDurations);
    const now = new Date();
    const preferredDate = payload.preferredDate ?? now.toISOString().slice(0, 10);
    const match = await findBestAutoscuolaSlot({
      companyId: membership.companyId,
      studentId: payload.studentId,
      preferredDate,
      durationMinutes,
      maxDays: 7,
      requiredInstructorId: ownInstructor.id,
      now,
    });

    if (!match) {
      return {
        success: false,
        message: "Nessuno slot disponibile al momento per questo allievo.",
      };
    }

    return {
      success: true,
      data: {
        startsAt: match.start,
        endsAt: match.end,
        instructorId: match.instructorId,
        vehicleId: match.vehicleId,
        suggestedLessonType: match.resolvedLessonType,
        durationMinutes,
        // REG-705d: luogo della fascia suggerita (null = come sempre).
        locationId: match.locationId,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function respondWaitlistOffer(input: z.infer<typeof respondOfferSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = respondOfferSchema.parse(input);

    const offer = await prisma.autoscuolaWaitlistOffer.findFirst({
      where: { id: payload.offerId, companyId: membership.companyId },
      include: { slot: true },
    });

    if (!offer) {
      return { success: false, message: "Offerta non trovata." };
    }

    const now = new Date();
    if (offer.status !== "broadcasted" || offer.expiresAt < now) {
      return { success: false, message: "Offerta non più valida.", code: "SLOT_UNAVAILABLE" as const };
    }

    // Solo l'allievo stesso risponde all'offerta (prima chiunque nell'autoscuola
    // poteva accettare a nome di un altro) e, per accettare, deve poter usare il
    // canale «slot liberato»: blocco, fase e prenotazione «solo eccezioni».
    if (membership.userId !== payload.studentId && !isOwner(membership.autoscuolaRole) && membership.role !== "admin") {
      return { success: false, message: "Puoi rispondere solo alle offerte per il tuo profilo." };
    }
    let acceptSettings: Awaited<ReturnType<typeof resolveEffectiveBookingSettings>> | null = null;
    if (payload.response === "accept") {
      const bookingAccess = await ensureStudentCanBookFromApp({
        companyId: membership.companyId,
        membership,
        studentId: payload.studentId,
        channel: "slot_fill",
      });
      if (!bookingAccess.allowed) {
        return { success: false, message: bookingAccess.message, ...("code" in bookingAccess ? { code: bookingAccess.code } : {}) };
      }
      acceptSettings = bookingAccess.settings;
    }

    // REG-837: lo slot liberato è di tutti gli allievi idonei, senza guardare
    // le disponibilità che hanno indicato.
    const [student, existingResponse, autoscuolaService] = await Promise.all([
      ensureStudentMembership(membership.companyId, payload.studentId),
      prisma.autoscuolaWaitlistResponse.findFirst({
        where: {
          offerId: offer.id,
          studentId: payload.studentId,
        },
      }),
      prisma.companyService.findFirst({
        where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
        select: { limits: true },
      }),
    ]);
    const lessonPolicy = parseLessonPolicyFromLimits(
      (autoscuolaService?.limits ?? {}) as Record<string, unknown>,
    );
    const enforceRequiredTypes =
      lessonPolicy.lessonPolicyEnabled &&
      lessonPolicy.lessonRequiredTypesEnabled &&
      lessonPolicy.lessonRequiredTypes.length > 0;
    const studentCoverage: {
      activeCaseId: string | null;
      completedTypes: Set<string>;
      missingRequiredTypes: string[];
    } = enforceRequiredTypes
      ? await getStudentLessonPolicyCoverage({
          companyId: membership.companyId,
          studentId: payload.studentId,
          policy: lessonPolicy,
        })
      : {
          activeCaseId: null,
          completedTypes: new Set(),
          missingRequiredTypes: [],
        };
    const missingRequiredTypes = studentCoverage.missingRequiredTypes;

    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }

    if (existingResponse) {
      return { success: false, message: "Hai già risposto a questa offerta." };
    }

    const dayBounds = getDayBoundsForDate(offer.slot.startsAt);
    const studentAppointments = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId: membership.companyId,
        studentId: payload.studentId,
        status: { not: "cancelled" },
        startsAt: { gte: dayBounds.start, lt: dayBounds.end },
      },
      select: { startsAt: true, endsAt: true },
    });

    if (payload.response === "decline") {
      const response = await prisma.autoscuolaWaitlistResponse.create({
        data: {
          offerId: offer.id,
          studentId: payload.studentId,
          status: "declined",
          respondedAt: now,
        },
      });
      return { success: true, data: { accepted: false, response } };
    }

    if (offer.slot.status !== "open") {
      return { success: false, message: "Slot non disponibile.", code: "SLOT_UNAVAILABLE" as const };
    }

    if (
      hasAppointmentConflict(
        studentAppointments,
        offer.slot.startsAt,
        offer.slot.endsAt,
      )
    ) {
      return { success: false, message: "Hai già una guida in questa fascia oraria.", code: "SLOT_UNAVAILABLE" as const };
    }
    const compatibleRequiredTypes =
      enforceRequiredTypes && missingRequiredTypes.length
        ? getCompatibleLessonTypesForInterval({
            policy: lessonPolicy,
            startsAt: offer.slot.startsAt,
            endsAt: offer.slot.endsAt,
            candidateTypes: missingRequiredTypes,
          })
        : [];
    if (enforceRequiredTypes && missingRequiredTypes.length && !compatibleRequiredTypes.length) {
      return {
        success: false,
        message: "Questo slot non è compatibile con i tipi guida obbligatori mancanti.",
      };
    }

    // Resolve instructor + vehicle set through the SAME engine as the booking
    // flow (license+transmission, exclusive/pool/open, follow car, real busy
    // intervals incl. the appointmentVehicles join and group-lesson containers,
    // publication mode, maintenance excluded). This replaced the legacy
    // "findFirst open availability-slot row" mechanism, which bypassed all of
    // those rules and trusted stale slot rows.
    const assignmentCtx = await buildSlotAssignmentContext({
      companyId: membership.companyId,
      rangeStart: dayBounds.start,
      rangeEnd: dayBounds.end,
      studentIds: [payload.studentId],
    });
    const assignment = resolveSlotAssignmentForStudent(assignmentCtx, {
      licenseCategory: student.licenseCategory ?? null,
      transmission: student.transmission ?? null,
      startsAt: offer.slot.startsAt,
      endsAt: offer.slot.endsAt,
      studentId: payload.studentId,
    });
    if (!assignment) {
      return { success: false, message: "Slot non disponibile.", code: "SLOT_UNAVAILABLE" as const };
    }
    const assignedVehicleIds = [assignment.vehicleId, assignment.followVehicleId].filter(
      (id): id is string => !!id,
    );

    // REG-1007: il posto liberato rispetta il limite settimanale come ogni
    // prenotazione dell'allievo (prima no). La lista delle offerte non le
    // propone già più; questa è la rete di sicurezza.
    if (isStudent(membership.autoscuolaRole) && acceptSettings) {
      const studentWeekly = await resolveStudentWeeklyLimit({
        companyId: membership.companyId,
        studentId: payload.studentId,
        limits: (autoscuolaService?.limits ?? {}) as Record<string, unknown>,
        settings: acceptSettings,
      });
      if (studentWeekly) {
        const usage = await countStudentWeeklyLessons({
          companyId: membership.companyId,
          studentId: payload.studentId,
          at: offer.slot.startsAt,
          includeGroupLessons: studentWeekly.includeGroupLessons,
        });
        const adding = { lessons: 1, minutes: lessonMinutes(offer.slot.startsAt, offer.slot.endsAt) };
        if (exceedsWeeklyLimit(studentWeekly.limit, usage, adding)) {
          return {
            success: false,
            message: `Hai raggiunto il limite di ${formatWeeklyLimit(studentWeekly.limit)} a settimana. Non puoi prenotare altre guide per questa settimana.`,
            code: "WEEKLY_LIMIT_REACHED" as const,
          };
        }
      }
    }

    // REG-784: anche il posto liberato si paga coi crediti.
    if (isStudent(membership.autoscuolaRole)) {
      const creditsBlock = await studentLessonCreditsBlock(
        membership.companyId,
        payload.studentId,
        offer.slot.startsAt,
        offer.slot.endsAt,
      );
      if (creditsBlock) return creditsBlock;
    }

    const appointmentId = randomUUID();
    const appointment = await prisma.$transaction(async (tx) => {
      const response = await tx.autoscuolaWaitlistResponse.create({
        data: {
          offerId: offer.id,
          studentId: payload.studentId,
          status: "accepted",
          respondedAt: now,
        },
      });

      const bookedSlots = await tx.autoscuolaAvailabilitySlot.updateMany({
        where: { id: offer.slotId, status: "open" },
        data: { status: "booked" },
      });
      if (bookedSlots.count < 1) {
        throw new Error("Slot non disponibile.");
      }

      const updatedOffer = await tx.autoscuolaWaitlistOffer.updateMany({
        where: { id: offer.id, status: "broadcasted" },
        data: { status: "accepted" },
      });
      if (!updatedOffer.count) {
        throw new Error("Offerta non più valida.");
      }

      const existingOnSlot = await tx.autoscuolaAppointment.findFirst({
        where: {
          companyId: membership.companyId,
          slotId: offer.slotId,
          status: { notIn: ["cancelled"] },
        },
        select: { id: true },
      });
      if (existingOnSlot) {
        throw new Error("Slot non disponibile.");
      }

      // Race guard: the assignment was resolved against a snapshot — re-check
      // the chosen instructor/vehicles against REAL appointments inside the tx
      // (the legacy count-3-slot-rows guard trusted stale slot rows instead).
      const conflicting = await tx.autoscuolaAppointment.findFirst({
        where: {
          companyId: membership.companyId,
          status: { notIn: ["cancelled"] },
          startsAt: { lt: offer.slot.endsAt },
          endsAt: { gt: offer.slot.startsAt },
          OR: [
            { instructorId: assignment.instructorId },
            ...(assignedVehicleIds.length
              ? [
                  { vehicleId: { in: assignedVehicleIds } },
                  { appointmentVehicles: { some: { vehicleId: { in: assignedVehicleIds } } } },
                ]
              : []),
          ],
        },
        select: { id: true },
      });
      if (conflicting) {
        throw new Error("Slot non disponibile.");
      }

      // Keep the legacy slot rows coherent: mark the assigned instructor and
      // vehicle(s) as booked at this time (rows may not exist yet — upsert).
      const slotOwners: Array<{ ownerType: string; ownerId: string }> = [
        { ownerType: "instructor", ownerId: assignment.instructorId },
        ...assignedVehicleIds.map((id) => ({ ownerType: "vehicle", ownerId: id })),
      ];
      for (const owner of slotOwners) {
        await tx.autoscuolaAvailabilitySlot.upsert({
          where: {
            companyId_ownerType_ownerId_startsAt: {
              companyId: membership.companyId,
              ownerType: owner.ownerType,
              ownerId: owner.ownerId,
              startsAt: offer.slot.startsAt,
            },
          },
          update: { endsAt: offer.slot.endsAt, status: "booked" },
          create: {
            companyId: membership.companyId,
            ownerType: owner.ownerType,
            ownerId: owner.ownerId,
            startsAt: offer.slot.startsAt,
            endsAt: offer.slot.endsAt,
            status: "booked",
          },
        });
      }

      // Luogo (REG-409 follow-up): stessa precedenza della prenotazione
      // normale — default dell'allievo → luogo della patente → sede.
      const waitlistVehicle = assignment.vehicleId
        ? await tx.autoscuolaVehicle.findFirst({
            where: { id: assignment.vehicleId, companyId: membership.companyId },
            select: { licenseCategory: true, transmission: true },
          })
        : null;
      const waitlistLocationId = await resolveStudentBookingLocationId(tx, {
        companyId: membership.companyId,
        studentId: payload.studentId,
        vehicleLicenseCategory: waitlistVehicle?.licenseCategory ?? null,
        vehicleTransmission: waitlistVehicle?.transmission ?? null,
      });
      const appointment = await tx.autoscuolaAppointment.create({
        data: {
          id: appointmentId,
          companyId: membership.companyId,
          studentId: payload.studentId,
          bookingSource: BOOKING_SOURCE.slotFill,
          type:
            enforceRequiredTypes && compatibleRequiredTypes.length === 1
              ? compatibleRequiredTypes[0]
              : "guida",
          startsAt: offer.slot.startsAt,
          endsAt: offer.slot.endsAt,
          status: "scheduled",
          instructorId: assignment.instructorId,
          vehicleId: assignment.vehicleId,
          // REG-705d: il luogo della fascia vince; senza, la precedenza di sempre.
          locationId: assignment.locationId ?? waitlistLocationId,
          slotId: offer.slotId,
          // Reserve every vehicle this lesson uses (primary + follow car), like
          // the main booking flow — busy-builders read this join.
          ...(assignment.vehicleId
            ? {
                appointmentVehicles: {
                  create: [
                    { vehicleId: assignment.vehicleId, role: "primary" },
                    ...(assignment.followVehicleId
                      ? [{ vehicleId: assignment.followVehicleId, role: "follow" }]
                      : []),
                  ],
                },
              }
            : {}),
          ...(await prepareAppointmentPaymentSnapshot({
            prisma: tx as never,
            companyId: membership.companyId,
            studentId: payload.studentId,
            startsAt: offer.slot.startsAt,
            endsAt: offer.slot.endsAt,
            appointmentId,
            actorUserId: membership.userId,
          })),
        },
      });

      return { appointment, response };
    });

    // Pausa fra le guide (REG-484): anche lo slot liberato è una guida
    // prenotata, quindi lascia la sua pausa sull'istruttore.
    await createLessonBufferBlock({
      companyId: membership.companyId,
      instructorId: assignment.instructorId,
      endsAt: offer.slot.endsAt,
      bufferMinutes: resolveLessonBufferMinutes(
        await getCachedCompanyServiceLimits(membership.companyId),
      ),
    });

    await invalidateAgendaAndPaymentsCache(membership.companyId);
    // REG-742: il posto liberato preso dall'allievo è una guida nuova per l'istruttore.
    scheduleStudentBookingNotice(appointment.appointment.id);

    return {
      success: true,
      data: {
        accepted: true,
        appointment: appointment.appointment,
        response: appointment.response,
      },
    };
  } catch (error) {
    const message = formatError(error);
    // Il posto preso da un altro mentre si confermava (dentro la transazione).
    return message === "Slot non disponibile."
      ? { success: false, message, code: "SLOT_UNAVAILABLE" as const }
      : { success: false, message };
  }
}

export async function getWaitlistOffers(input: z.infer<typeof getWaitlistOffersSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getWaitlistOffersSchema.parse(input);
    const now = new Date();
    const limit = payload.limit ?? 5;

    const student = await ensureStudentMembership(
      membership.companyId,
      payload.studentId,
    );
    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }
    if (membership.userId !== payload.studentId && !isOwner(membership.autoscuolaRole) && membership.role !== "admin") {
      return { success: false, message: "Puoi vedere solo le offerte per il tuo profilo." };
    }
    // Prenotazione «solo eccezioni»: chi non può usare il canale non vede offerte.
    const offerPolicies = await loadStudentBookingPolicies(membership.companyId, [payload.studentId]);
    const offerPolicy = offerPolicies.get(payload.studentId);
    if (!offerPolicy || !canStudentUseBookingChannel(offerPolicy, "slot_fill")) {
      return { success: true, data: [] };
    }

    // REG-837: le offerte si vedono senza guardare le disponibilità indicate.
    const [offers, appointments, autoscuolaService] = await Promise.all([
      prisma.autoscuolaWaitlistOffer.findMany({
        where: {
          companyId: membership.companyId,
          status: "broadcasted",
          expiresAt: { gt: now },
          slot: {
            startsAt: { gt: now },
            status: "open",
          },
        },
        include: {
          slot: true,
          responses: {
            where: { studentId: payload.studentId },
            select: { id: true },
          },
        },
        orderBy: { sentAt: "desc" },
        take: limit * 3,
      }),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: membership.companyId,
          studentId: payload.studentId,
          status: { not: "cancelled" },
          startsAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
        },
        select: { startsAt: true, endsAt: true },
      }),
      prisma.companyService.findFirst({
        where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
        select: { limits: true },
      }),
    ]);
    const lessonPolicy = parseLessonPolicyFromLimits(
      (autoscuolaService?.limits ?? {}) as Record<string, unknown>,
    );
    const enforceRequiredTypes =
      lessonPolicy.lessonPolicyEnabled &&
      lessonPolicy.lessonRequiredTypesEnabled &&
      lessonPolicy.lessonRequiredTypes.length > 0;
    const studentCoverage: {
      activeCaseId: string | null;
      completedTypes: Set<string>;
      missingRequiredTypes: string[];
    } = enforceRequiredTypes
      ? await getStudentLessonPolicyCoverage({
          companyId: membership.companyId,
          studentId: payload.studentId,
          policy: lessonPolicy,
        })
      : {
          activeCaseId: null,
          completedTypes: new Set(),
          missingRequiredTypes: [],
        };
    const missingRequiredTypes = studentCoverage.missingRequiredTypes;

    // Assignment gate: hide offers the engine couldn't actually pair for THIS
    // student (license+transmission, pool/exclusive, follow car, real busy
    // intervals) — mirrors the accept path so a visible offer is bookable.
    const assignableByOfferId = new Map<string, boolean>();
    // REG-705e: luogo dell'offerta = luogo della fascia (come sugli slot).
    const offerLocationById = new Map<string, string | null>();
    let offerLocationsEnabled = false;
    if (offers.length) {
      const offerStartMs = offers.map((o) => o.slot.startsAt.getTime());
      const offerEndMs = offers.map((o) => o.slot.endsAt.getTime());
      const assignmentCtx = await buildSlotAssignmentContext({
        companyId: membership.companyId,
        rangeStart: new Date(Math.min(...offerStartMs)),
        rangeEnd: new Date(Math.max(...offerEndMs)),
        studentIds: [payload.studentId],
      });
      offerLocationsEnabled = assignmentCtx.location?.enabled === true;
      for (const offer of offers) {
        const assignment = resolveSlotAssignmentForStudent(assignmentCtx, {
          licenseCategory: student.licenseCategory ?? null,
          transmission: student.transmission ?? null,
          startsAt: offer.slot.startsAt,
          endsAt: offer.slot.endsAt,
          studentId: payload.studentId,
        });
        assignableByOfferId.set(offer.id, assignment !== null);
        offerLocationById.set(offer.id, assignment?.locationId ?? null);
      }
    }

    // REG-1007 punto 6: niente offerte che la conferma rifiuterebbe (settimana
    // piena, crediti che non coprono la durata). Solo per l'allievo stesso,
    // come i controlli di `respondWaitlistOffer`.
    let takeBlock: ((startsAt: Date, endsAt: Date | null) => string | null) | null = null;
    if (offers.length && isStudent(membership.autoscuolaRole) && membership.userId === payload.studentId) {
      const offerLimits = (autoscuolaService?.limits ?? {}) as Record<string, unknown>;
      const offerSettings = await resolveEffectiveBookingSettings(
        membership.companyId,
        payload.studentId,
        buildCompanyBookingDefaults(offerLimits),
      );
      takeBlock = await buildStudentTakeBlockChecker({
        companyId: membership.companyId,
        studentId: payload.studentId,
        limits: offerLimits,
        settings: offerSettings,
        from: new Date(Math.min(...offers.map((o) => o.slot.startsAt.getTime()))),
        to: new Date(Math.max(...offers.map((o) => o.slot.startsAt.getTime()))),
      });
    }

    const visible = offers
      .filter((offer) => !offer.responses.length)
      .filter((offer) => !takeBlock || takeBlock(offer.slot.startsAt, offer.slot.endsAt) === null)
      .filter(
        (offer) =>
          !hasAppointmentConflict(
            appointments,
            offer.slot.startsAt,
            offer.slot.endsAt,
          ),
      )
      .filter((offer) => assignableByOfferId.get(offer.id) === true)
      .filter((offer) => {
        if (!enforceRequiredTypes || !missingRequiredTypes.length) return true;
        const compatible = getCompatibleLessonTypesForInterval({
          policy: lessonPolicy,
          startsAt: offer.slot.startsAt,
          endsAt: offer.slot.endsAt,
          candidateTypes: missingRequiredTypes,
        });
        return compatible.length > 0;
      })
      .slice(0, limit)
      .map(({ responses: _responses, ...offer }) => offer);

    // REG-705e: con «Disponibilità per luogo» accesa l'offerta porta il luogo
    // della fascia (null = fascia senza luogo); spenta, risposta identica a prima.
    if (!offerLocationsEnabled) return { success: true, data: visible };
    const offerLocationIds = Array.from(
      new Set(visible.map((o) => offerLocationById.get(o.id)).filter((id): id is string => !!id)),
    );
    const offerLocationNames = new Map(
      offerLocationIds.length
        ? (
            await prisma.autoscuolaLocation.findMany({
              where: { companyId: membership.companyId, id: { in: offerLocationIds } },
              select: { id: true, name: true },
            })
          ).map((l) => [l.id, l.name])
        : [],
    );
    return {
      success: true,
      data: visible.map((offer) =>
        withLocationName(offer, offerLocationById.get(offer.id), offerLocationNames),
      ),
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function broadcastWaitlistOffer({
  companyId,
  slotId,
  startsAt,
  expiresAt,
  excludeStudentIds = [],
}: {
  companyId: string;
  slotId: string;
  startsAt: Date;
  expiresAt: Date;
  excludeStudentIds?: string[];
}) {
  const offer = await prisma.autoscuolaWaitlistOffer.create({
    data: {
      companyId,
      slotId,
      status: "broadcasted",
      sentAt: new Date(),
      expiresAt,
    },
  });

  const excludedStudentIds = Array.from(new Set(excludeStudentIds));
  if (excludedStudentIds.length) {
    await prisma.autoscuolaWaitlistResponse.createMany({
      data: excludedStudentIds.map((studentId) => ({
        offerId: offer.id,
        studentId,
        status: "declined",
        respondedAt: new Date(),
      })),
    });
  }

  const slot = await prisma.autoscuolaAvailabilitySlot.findFirst({
    where: {
      id: slotId,
      companyId,
    },
  });
  if (!slot) return offer;

  const dayBounds = getDayBoundsForDate(slot.startsAt);

  const students = await prisma.companyMember.findMany({
    where: {
      companyId,
      autoscuolaRole: "STUDENT",
      ...(excludedStudentIds.length ? { userId: { notIn: excludedStudentIds } } : {}),
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          phone: true,
        },
      },
    },
  });
  if (!students.length) return offer;

  const studentIds = students.map((student) => student.user.id);
  // REG-837: l'offerta va a TUTTI gli allievi idonei, senza filtrare per le
  // disponibilità che hanno indicato.
  const [appointments, service] = await Promise.all([
    prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        studentId: { in: studentIds },
        status: { not: "cancelled" },
        startsAt: { gte: dayBounds.start, lt: dayBounds.end },
      },
      select: {
        studentId: true,
        startsAt: true,
        endsAt: true,
      },
    }),
    prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    }),
  ]);

  const appointmentsByStudent = new Map<
    string,
    Array<{ startsAt: Date; endsAt: Date | null }>
  >();
  for (const appointment of appointments) {
    if (!appointment.studentId) continue; // studentless exam placeholder
    const list = appointmentsByStudent.get(appointment.studentId) ?? [];
    list.push({ startsAt: appointment.startsAt, endsAt: appointment.endsAt });
    appointmentsByStudent.set(appointment.studentId, list);
  }

  // Assignment gate: only notify students the engine could ACTUALLY pair with
  // an instructor + vehicle set at this time (license+transmission, pool/
  // exclusive, follow car, real busy intervals) — same rules as the accept
  // path, so an offer never reaches someone who couldn't take it.
  const assignmentCtx = await buildSlotAssignmentContext({
    companyId,
    rangeStart: dayBounds.start,
    rangeEnd: dayBounds.end,
    // REG-705d: l'offerta va solo a chi ha il luogo della fascia liberata.
    studentIds: students.map((s) => s.user.id),
  });

  // Prenotazione «solo eccezioni»: l'offerta va solo a chi può prenderla
  // (modalità aperta o eccezione «slot liberato» accesa per il suo percorso;
  // mai ad allievi bloccati o non ancora in pratica).
  const slotFillAllowed = await filterStudentsByBookingChannel(companyId, studentIds, "slot_fill");

  const availableStudents = students.filter((student) => {
    if (!slotFillAllowed.has(student.user.id)) return false;
    const booked = appointmentsByStudent.get(student.user.id) ?? [];
    if (hasAppointmentConflict(booked, slot.startsAt, slot.endsAt)) return false;
    return (
      resolveSlotAssignmentForStudent(assignmentCtx, {
        licenseCategory: student.licenseCategory ?? null,
        transmission: student.transmission ?? null,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        studentId: student.user.id,
      }) !== null
    );
  });
  if (!availableStudents.length) return offer;

  // REG-500: le offerte escono solo come push, a prescindere da
  // `slotFillChannels` (vedi `OFFER_CHANNELS`).
  const channels = OFFER_CHANNELS;

  const formattedDate = slot.startsAt.toLocaleDateString("it-IT", {
    timeZone: AUTOSCUOLA_TIMEZONE,
  });
  const formattedTime = slot.startsAt.toLocaleTimeString("it-IT", {
    timeZone: AUTOSCUOLA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  });
  const message = `Si è liberato un posto per una guida il ${formattedDate} alle ${formattedTime}. Apri Reglo per accettare o lasciarlo a un altro allievo.`;
  const title = "⏰ Slot guida disponibile";

  // REG-604: i canali qui restano quelli di `slotFillChannels`, impostazione
  // propria delle offerte — passiamo dalla struttura comune solo per avere un
  // percorso d'invio e un registro, non per cambiare canale.
  await notifyAutoscuolaUsers(
    availableStudents.map((student) => ({
      userId: student.user.id,
      email: student.user.email,
      phone: student.user.phone,
    })),
    {
      companyId,
      kind: "slot_fill_offer",
      audience: "student",
      channels,
      supports: OFFER_CHANNELS,
      title,
      body: message,
      data: {
        offerId: offer.id,
        slotId: slot.id,
        startsAt: slot.startsAt.toISOString(),
        // Il foglio «Si è liberato un posto» mostra fine e conto alla rovescia
        // anche quando l'offerta è già sparita dall'elenco.
        endsAt: slot.endsAt.toISOString(),
        expiresAt: offer.expiresAt.toISOString(),
      },
    },
  );

  return offer;
}

// ── Group lesson invites (Guide di gruppo) ────────────────────────────
// Invite eligible students to self-enrol into a group lesson. Mirrors the
// waitlist offer pattern, but seats live on the AutoscuolaGroupLesson container
// (capacity), so accept fills a seat via an optimistic-locked transaction
// (SELECT ... FOR UPDATE on the lesson row) instead of booking availability slots.

const GROUP_LESSON_ACTIVE_STATUSES = ["scheduled", "confirmed", "proposal", "checked_in"];

const respondGroupLessonInviteSchema = z.object({
  inviteId: z.string().uuid(),
  studentId: z.string().uuid(),
  response: z.enum(["accept", "decline"]),
});

const getGroupLessonInvitesSchema = z.object({
  studentId: z.string().uuid(),
  // Raised from 20 (2026-07-06, Robatto): the joinable-lessons list is the
  // student's ONLY window on group lessons — with 3-4 lessons/day a cap of 20
  // hid everything beyond ~2 weeks ("vedo le guide di gruppo solo fino al 23").
  limit: z.number().int().min(1).max(100).optional(),
  /** Count/badge mode: skips the ensure-invite writes (no inviteId needed). */
  countOnly: z.boolean().optional(),
});

const inviteToGroupLessonSchema = z.object({
  groupLessonId: z.string().uuid(),
  expiresInHours: z.number().int().min(1).max(168).optional(),
});

type GroupLessonVehicleLicense = {
  licenseCategory: string | null;
  transmission: string | null;
} | null;

/**
 * Create an invite for a group lesson and notify all eligible students
 * (opted-in, license-compatible with the lesson vehicle when the vehicles
 * module is on, available, no time conflict, not already enrolled). Returns the
 * created invite (or null if the lesson is full / has no open seats).
 */
/**
 * Lavoro che non deve far aspettare chi ha premuto il bottone (REG-617).
 *
 * `after()` lo esegue dopo che la risposta e' partita. Fuori da una richiesta
 * — un task Trigger.dev, uno script — `after()` non ha un ambito a cui
 * attaccarsi e lancia: in quel caso si aspetta, come prima. Mai silenzioso su
 * un errore del lavoro stesso: quello resta nel registro consegne.
 */
async function deferOrAwait(work: () => Promise<void>): Promise<void> {
  try {
    after(work);
  } catch {
    await work();
  }
}

/**
 * Invito broadcast a una guida di gruppo.
 *
 * Torna l'invito creato **e a quante persone e' andato**: il chiamante lo dice
 * all'utente ("Invito inviato a N allievi") invece di un generico "fatto".
 * `null` significa "non c'era niente da invitare" (discovery spenta, guida
 * inesistente, posti esauriti).
 *
 * Gli invii NON sono nel percorso della risposta (REG-617): su un'autoscuola
 * con centinaia di allievi idonei la cascata in serie — una push e un'email a
 * testa, con la loro riga di registro — arrivava a decine di secondi, oltre il
 * timeout del client, e l'app mostrava "Aborted" su un invito **riuscito**.
 */
export async function broadcastGroupLessonInvite({
  companyId,
  groupLessonId,
  expiresAt,
}: {
  companyId: string;
  groupLessonId: string;
  expiresAt: Date;
}): Promise<{ invite: { id: string }; recipients: number; closedChannelCount: number } | null> {
  // Discovery spenta → niente inviti broadcast: gli allievi non potrebbero
  // comunque vedere/iscriversi ai gruppi dalla lista. Coerente con il gate in
  // getGroupLessonInvites (setting groupLessonsDiscoveryEnabled, default ON).
  const discoveryLimits = await getCachedCompanyServiceLimits(companyId);
  if (discoveryLimits.groupLessonsDiscoveryEnabled === false) return null;

  const gl = await prisma.autoscuolaGroupLesson.findFirst({
    where: { id: groupLessonId, companyId, status: "scheduled" },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      capacity: true,
      kind: true,
      vehicle: { select: { licenseCategory: true, transmission: true } },
      fleetVehicles: {
        select: { vehicle: { select: { id: true, licenseCategory: true, transmission: true } } },
      },
      appointments: {
        where: { status: { in: GROUP_LESSON_ACTIVE_STATUSES } },
        select: { studentId: true, vehicleId: true },
      },
    },
  });
  if (!gl || !gl.endsAt) return null;
  const openSeats = gl.capacity - gl.appointments.length;
  if (openSeats <= 0) return null;

  // Keep at most ONE active invite per group lesson: supersede any previous
  // broadcasted invites for this lesson before creating the new one. Avoids the
  // student seeing N notifications for the same lesson after re-inviting.
  await prisma.autoscuolaGroupLessonInvite.updateMany({
    where: { groupLessonId: gl.id, status: "broadcasted" },
    data: { status: "superseded" },
  });

  const invite = await prisma.autoscuolaGroupLessonInvite.create({
    data: {
      companyId,
      groupLessonId: gl.id,
      status: "broadcasted",
      sentAt: new Date(),
      expiresAt,
    },
  });

  const enrolled = new Set(gl.appointments.map((a) => a.studentId));
  const service = await prisma.companyService.findFirst({
    where: { companyId, serviceKey: "AUTOSCUOLE" },
    select: { limits: true },
  });
  const vehiclesEnabled =
    (service?.limits as Record<string, unknown> | null)?.vehiclesEnabled !== false;
  // REG-419 — don't nudge students who couldn't self-join a moto group because
  // no moto of their exact category is free (keeps the push consistent with the
  // in-app discovery list + the accept gate).
  const motoGroupExactCategoryOnly =
    (service?.limits as Record<string, unknown> | null)?.motoGroupExactCategoryOnly === true;
  const takenMotoIds = gl.appointments
    .map((a) => a.vehicleId)
    .filter((v): v is string => Boolean(v));
  const vehicle: GroupLessonVehicleLicense = gl.vehicle ?? null;

  const students = await prisma.companyMember.findMany({
    where: { companyId, autoscuolaRole: "STUDENT", groupLessonsOptIn: true },
    include: { user: { select: { id: true, email: true, phone: true } } },
  });
  const candidateIds = students
    .map((s) => s.user.id)
    .filter((id) => !enrolled.has(id));
  if (!candidateIds.length) return { invite, recipients: 0, closedChannelCount: 0 };

  // A group lesson is a fixed-time event the school offers, NOT a student-driven
  // booking — so we do NOT require the student to have declared a weekly
  // availability covering the slot (that gate excluded students with no
  // availability set). Eligibility = opted-in + license-compatible + not already
  // busy at that exact time.
  const dayBounds = getDayBoundsForDate(gl.startsAt);
  const appointments = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId,
      studentId: { in: candidateIds },
      status: { not: "cancelled" },
      startsAt: { gte: dayBounds.start, lt: dayBounds.end },
    },
    select: { studentId: true, startsAt: true, endsAt: true },
  });
  const appointmentsByStudent = new Map<string, Array<{ startsAt: Date; endsAt: Date | null }>>();
  for (const appointment of appointments) {
    if (!appointment.studentId) continue; // studentless exam placeholder
    const list = appointmentsByStudent.get(appointment.studentId) ?? [];
    list.push({ startsAt: appointment.startsAt, endsAt: appointment.endsAt });
    appointmentsByStudent.set(appointment.studentId, list);
  }

  // Prenotazione «solo eccezioni»: invito solo a chi può prendere il posto
  // (modalità aperta o eccezione «posti nelle guide di gruppo» accesa).
  const seatPolicies = await loadStudentBookingPolicies(companyId, candidateIds);

  const broadcastFleet: FleetVehicle[] = gl.fleetVehicles.map((f) => f.vehicle);
  // Idonei per tutto TRANNE il canale: servono a dire all'ufficio perché
  // nessuno è stato avvisato quando il percorso ha le prenotazioni chiuse.
  const fitStudents = students.filter((student) => {
    const id = student.user.id;
    if (enrolled.has(id)) return false;
    // REG-420 — never nudge a student whose bookings are blocked (they can't
    // self-enrol anyway; the accept path and the in-app list both reject them).
    if (isBookingBlockActive(student)) return false;
    if (gl.kind === "moto") {
      // Moto group: any fleet moto must serve the license (hierarchy-only).
      // Before 2026-07-06 moto groups had NO license filter here (container
      // vehicle is null) — every opted-in student got the push.
      // REG-419 exact-category self-booking: also skip students with no free
      // moto of their own category (they couldn't accept the invite anyway).
      if (
        vehiclesEnabled &&
        !studentCanSelfJoinMotoGroup({
          fleet: broadcastFleet,
          takenVehicleIds: takenMotoIds,
          student,
          exactCategoryOnly: motoGroupExactCategoryOnly,
        })
      ) {
        return false;
      }
    } else if (vehiclesEnabled && vehicle && !vehicleServesLicense(vehicle, student)) {
      return false;
    }
    const booked = appointmentsByStudent.get(id) ?? [];
    if (hasAppointmentConflict(booked, gl.startsAt, gl.endsAt!)) return false;
    return true;
  });
  const eligible: typeof fitStudents = [];
  let closedChannelCount = 0;
  for (const student of fitStudents) {
    const policy = seatPolicies.get(student.user.id);
    if (policy && canStudentUseBookingChannel(policy, "group_seat")) eligible.push(student);
    // Fermato solo dalla modalità (non da blocco o fase della pratica).
    else if (policy && !policy.hold) closedChannelCount += 1;
  }
  if (!eligible.length) return { invite, recipients: 0, closedChannelCount };

  // REG-500: le offerte escono solo come push, a prescindere da
  // `slotFillChannels` (vedi `OFFER_CHANNELS`).
  const channels = OFFER_CHANNELS;
  const formattedDate = gl.startsAt.toLocaleDateString("it-IT", { timeZone: AUTOSCUOLA_TIMEZONE });
  const formattedTime = gl.startsAt.toLocaleTimeString("it-IT", {
    timeZone: AUTOSCUOLA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  });
  const title = "👥 Guida di gruppo disponibile";
  const message = `C'è posto in una guida di gruppo il ${formattedDate} alle ${formattedTime}. Apri Reglo per iscriverti.`;

  const recipients = eligible.map((student) => ({
    userId: student.user.id,
    email: student.user.email,
    phone: student.user.phone,
  }));

  // REG-604: canali di `slotFillChannels`, invariati. `group_lesson_invite` è
  // anche in `PUSH_ONLY_KINDS`, quindi WhatsApp lo esclude la struttura.
  // REG-617: la cascata resta **in serie** (N invii paralleli aprirebbero 2N
  // scritture di registro insieme), ma dopo la risposta: l'invito è già a DB,
  // quindi quello che conta per l'utente è concluso quando l'app torna.
  await deferOrAwait(() =>
    notifyAutoscuolaUsers(recipients, {
      companyId,
      kind: "group_lesson_invite",
      audience: "student",
      channels,
      supports: OFFER_CHANNELS,
      title,
      body: message,
      data: {
        inviteId: invite.id,
        groupLessonId: gl.id,
        startsAt: gl.startsAt.toISOString(),
      },
    }),
  );

  return { invite, recipients: recipients.length, closedChannelCount };
}

/** Owner/instructor-triggered broadcast of a group-lesson invite. */
export async function inviteToGroupLesson(input: z.infer<typeof inviteToGroupLessonSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      membership.role !== "admin" &&
      !isOwner(membership.autoscuolaRole) &&
      !isInstructor(membership.autoscuolaRole)
    ) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = inviteToGroupLessonSchema.parse(input);

    const gl = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: payload.groupLessonId, companyId: membership.companyId, status: "scheduled" },
      select: { id: true, startsAt: true },
    });
    if (!gl) return { success: false as const, message: "Guida di gruppo non trovata." };

    // Expire at the lesson start or in `expiresInHours` (default 24h), whichever is sooner.
    const hours = payload.expiresInHours ?? 24;
    const byHours = new Date(Date.now() + hours * 60 * 60 * 1000);
    const expiresAt = gl.startsAt < byHours ? gl.startsAt : byHours;
    if (expiresAt <= new Date()) {
      return { success: false as const, message: "La guida è già iniziata." };
    }

    // Messaggio chiaro se la visibilità agli allievi è spenta (il broadcast
    // sarebbe comunque un no-op): meglio dirlo che "nessun posto disponibile".
    const inviteLimits = await getCachedCompanyServiceLimits(membership.companyId);
    if (inviteLimits.groupLessonsDiscoveryEnabled === false) {
      return {
        success: false as const,
        message:
          "La visibilità dei gruppi agli allievi è disattivata nelle impostazioni (Prenotazioni e allievi → Guide).",
      };
    }

    const broadcast = await broadcastGroupLessonInvite({
      companyId: membership.companyId,
      groupLessonId: gl.id,
      expiresAt,
    });
    if (!broadcast) {
      return { success: false as const, message: "Nessun posto disponibile da invitare." };
    }
    // `invitedCount` serve all'interfaccia: dire "a quanti" è l'unico modo di
    // far capire che l'invito è partito davvero (REG-617).
    return {
      success: true as const,
      data: {
        inviteId: broadcast.invite.id,
        invitedCount: broadcast.recipients,
        // Allievi che sarebbero idonei ma non possono iscriversi da soli
        // (percorso su «Solo istruttori» senza i posti di gruppo): la UI web
        // lo spiega invece di dire «nessun allievo idoneo».
        closedChannelCount: broadcast.closedChannelCount,
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function respondGroupLessonInvite(
  input: z.infer<typeof respondGroupLessonInviteSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = respondGroupLessonInviteSchema.parse(input);
    const companyId = membership.companyId;
    const now = new Date();

    const invite = await prisma.autoscuolaGroupLessonInvite.findFirst({
      where: { id: payload.inviteId, companyId },
      include: {
        groupLesson: {
          select: {
            id: true,
            startsAt: true,
            endsAt: true,
            capacity: true,
            status: true,
            kind: true,
            instructorId: true,
            followVehicleId: true,
            locationId: true,
            priceAmount: true,
            notes: true,
            // REG-585: il posto di chi accetta l'invito porta gli stessi
            // istruttori del contenitore, come il luogo (REG-409).
            coInstructors: { select: { instructorId: true } },
            vehicle: { select: { id: true, licenseCategory: true, transmission: true } },
            fleetVehicles: {
              select: { vehicle: { select: { id: true, licenseCategory: true, transmission: true } } },
            },
          },
        },
      },
    });
    if (!invite) return { success: false as const, message: "Invito non trovato." };
    if (invite.status !== "broadcasted" || invite.expiresAt < now) {
      return { success: false as const, message: "Invito non più valido." };
    }
    if (membership.userId !== payload.studentId && !isOwner(membership.autoscuolaRole) && membership.role !== "admin") {
      return { success: false as const, message: "Puoi rispondere solo agli inviti per il tuo profilo." };
    }
    const gl = invite.groupLesson;
    if (!gl || gl.status !== "scheduled" || !gl.endsAt) {
      return { success: false as const, message: "Guida di gruppo non più disponibile." };
    }

    const member = await prisma.companyMember.findFirst({
      where: { companyId, autoscuolaRole: "STUDENT", userId: payload.studentId },
      select: {
        userId: true,
        groupLessonsOptIn: true,
        licenseCategory: true,
        transmission: true,
        bookingBlocked: true,
        bookingBlockUntil: true,
      },
    });
    if (!member) return { success: false as const, message: "Allievo non valido." };

    const existingResponse = await prisma.autoscuolaGroupLessonInviteResponse.findFirst({
      where: { inviteId: invite.id, studentId: payload.studentId },
      select: { id: true },
    });
    if (existingResponse) {
      return { success: false as const, message: "Hai già risposto a questo invito." };
    }

    if (payload.response === "decline") {
      await prisma.autoscuolaGroupLessonInviteResponse.create({
        data: {
          inviteId: invite.id,
          studentId: payload.studentId,
          status: "declined",
          respondedAt: now,
        },
      });
      return { success: true as const, data: { accepted: false } };
    }

    // Accept path — validate eligibility before competing for a seat.
    if (!member.groupLessonsOptIn) {
      return { success: false as const, message: "Non sei abilitato alle guide di gruppo." };
    }
    // REG-420 — the owner's manual "blocca prenotazioni" must also stop group
    // self-enrolment (this path bypassed it, unlike single lessons). Staff add
    // students via createGroupLesson/addGroupLessonParticipant, which are
    // unaffected — this only guards the student's own accept.
    if (isBookingBlockActive(member)) {
      return {
        success: false as const,
        message: "Le tue prenotazioni sono temporaneamente sospese. Contatta la segreteria.",
      };
    }
    // REG-981: app bloccata dalla segreteria.
    if (membership.autoscuolaRole === "STUDENT" && (await isStudentAppBlocked(companyId, payload.studentId))) {
      return { success: false as const, code: APP_BLOCKED_CODE, message: APP_BLOCKED_MESSAGE };
    }
    // Prenotazione «solo eccezioni» (e fase): serve il canale «posti nelle guide di gruppo».
    const seatPolicy = (await loadStudentBookingPolicies(companyId, [payload.studentId])).get(payload.studentId);
    if (!seatPolicy || !canStudentUseBookingChannel(seatPolicy, "group_seat")) {
      return {
        success: false as const,
        message: "Questo posto non si può prenotare dall'app: le guide le fissa la tua autoscuola.",
      };
    }
    const service = await prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const vehiclesEnabled =
      (service?.limits as Record<string, unknown> | null)?.vehiclesEnabled !== false;
    // REG-419 — when ON, self-enrolment into a moto group requires a FREE moto
    // of the student's EXACT category (checked under the FOR UPDATE tx below).
    const motoGroupExactCategoryOnly =
      (service?.limits as Record<string, unknown> | null)?.motoGroupExactCategoryOnly === true;
    const isMoto = gl.kind === "moto";
    const motoFleet: FleetVehicle[] = gl.fleetVehicles.map((f) => f.vehicle);
    if (isMoto) {
      // Eligible iff any fleet moto serves the license (hierarchy-only;
      // participants may outnumber the motos and ride in turns).
      if (!eligibleForMotoGroup({ fleet: motoFleet, student: member })) {
        return { success: false as const, message: "La tua patente non è compatibile con questa guida." };
      }
      // Lazy follow car: only for the FIRST rider of a car-less lesson (when
      // the rules demand it). With riders already in, a missing car means the
      // staff explicitly removed it — their choice wins, never re-assign.
      if (
        !gl.followVehicleId &&
        vehiclesEnabled &&
        groupMotoFollowCarRequired(
          parseFollowCarRulesFromLimits((service?.limits ?? {}) as Record<string, unknown>),
          motoFleet.map((m) => m.licenseCategory),
        )
      ) {
        const riders = await prisma.autoscuolaAppointment.count({
          where: { groupLessonId: gl.id, status: { in: GROUP_LESSON_ACTIVE_STATUSES } },
        });
        if (riders === 0) {
          const car = await findFreeGroupFollowCar({
            companyId,
            instructorId: gl.instructorId,
            startsAt: gl.startsAt,
            endsAt: gl.endsAt,
            excludeGroupLessonId: gl.id,
          });
          if (!car) {
            return {
              success: false as const,
              message: "Nessuna auto al seguito disponibile per questa guida: contatta l'autoscuola.",
            };
          }
          await prisma.autoscuolaGroupLesson.updateMany({
            where: { id: gl.id, followVehicleId: null },
            data: { followVehicleId: car },
          });
        }
      }
    } else if (vehiclesEnabled && gl.vehicle && !vehicleServesLicense(gl.vehicle, member)) {
      return { success: false as const, message: "La tua patente non è compatibile con questa guida." };
    }

    const dayBounds = getDayBoundsForDate(gl.startsAt);
    const studentAppointments = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        studentId: payload.studentId,
        status: { not: "cancelled" },
        startsAt: { gte: dayBounds.start, lt: dayBounds.end },
      },
      select: { startsAt: true, endsAt: true },
    });
    if (hasAppointmentConflict(studentAppointments, gl.startsAt, gl.endsAt)) {
      return { success: false as const, message: "Hai già un impegno in questa fascia oraria." };
    }

    const { penaltyCutoffAt, penaltyAmount } = await getGroupLessonPenaltySnapshot({
      companyId,
      startsAt: gl.startsAt,
      price: Number(gl.priceAmount),
    });

    const result = await prisma.$transaction(async (tx) => {
      // Serialize concurrent accepts on this lesson so the seat count is exact.
      await tx.$queryRaw`SELECT id FROM "AutoscuolaGroupLesson" WHERE id = ${gl.id}::uuid FOR UPDATE`;

      const activeSeats = await tx.autoscuolaAppointment.findMany({
        where: { groupLessonId: gl.id, status: { in: GROUP_LESSON_ACTIVE_STATUSES } },
        select: { vehicleId: true },
      });
      if (activeSeats.length >= gl.capacity) {
        throw new Error("Posti esauriti.");
      }

      // Moto group: auto-assign a still-free fleet moto matching the student
      // (best-effort — none free = the student rides in turns).
      let assignedVehicleId: string | null = gl.vehicle?.id ?? null;
      if (isMoto) {
        const taken = activeSeats
          .map((s) => s.vehicleId)
          .filter((v): v is string => Boolean(v));
        // REG-419 (self-booking only): with the setting on, refuse the seat
        // unless a moto of the student's EXACT category is still free — no
        // lower-category fallback / rotation. Checked here, inside FOR UPDATE,
        // so concurrent accepts can't both claim the last exact moto.
        if (
          motoGroupExactCategoryOnly &&
          !hasFreeExactMoto({ fleet: motoFleet, takenVehicleIds: taken, student: member })
        ) {
          throw new Error(
            "Non ci sono più moto della tua categoria disponibili per questa guida.",
          );
        }
        assignedVehicleId = assignMotoForStudent({
          fleet: motoFleet,
          takenVehicleIds: taken,
          student: member,
        });
      }

      await tx.autoscuolaGroupLessonInviteResponse.create({
        data: {
          inviteId: invite.id,
          studentId: payload.studentId,
          status: "accepted",
          respondedAt: now,
        },
      });

      const appointment = await tx.autoscuolaAppointment.create({
        data: {
          companyId,
          studentId: payload.studentId,
          bookingSource: BOOKING_SOURCE.groupLesson,
          type: "group_lesson",
          startsAt: gl.startsAt,
          endsAt: gl.endsAt,
          status: "scheduled",
          instructorId: gl.instructorId,
          vehicleId: assignedVehicleId,
          // Chi accetta l'invito va dove va il gruppo: il posto eredita il
          // luogo del container (REG-409).
          locationId: gl.locationId,
          // Moto group participants carry their assigned moto as primary; the
          // shared follow car is reserved on the group container only.
          notes: gl.notes,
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
          // REG-585: stessi istruttori del contenitore.
          ...(gl.coInstructors.length
            ? {
                coInstructors: {
                  create: gl.coInstructors.map((c) => ({ instructorId: c.instructorId })),
                },
              }
            : {}),
        },
      });

      // Close the invite once the last seat is taken.
      if (activeSeats.length + 1 >= gl.capacity) {
        await tx.autoscuolaGroupLessonInvite.updateMany({
          where: { id: invite.id, status: "broadcasted" },
          data: { status: "filled" },
        });
      }

      return appointment;
    });

    await invalidateAgendaAndPaymentsCache(companyId);
    // REG-742: iscrizione alla guida di gruppo, avviso all'istruttore del gruppo.
    scheduleStudentBookingNotice(result.id);
    return { success: true as const, data: { accepted: true, appointmentId: result.id } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/**
 * Cancel a single group-lesson seat (student withdrawal or instructor removal).
 * Shared source of truth for the payment treatment + seat re-broadcast.
 * Authorization is the caller's responsibility — it must pass an
 * already-resolved appointment that belongs to `companyId`.
 *
 * Payment behaviour mirrors a normal lesson (option A): an early cancellation
 * (before `penaltyCutoffAt`) frees the seat with no charge; a late one — or a
 * removal after the lesson has happened — stays "da pagare" and surfaces in the
 * late-cancellations inbox via `cancellationKind` + `penaltyCutoffAt`.
 */
export async function cancelGroupLessonParticipantAppointment({
  companyId,
  appointmentId,
  actorUserId,
}: {
  companyId: string;
  appointmentId: string;
  actorUserId: string;
}): Promise<{ success: boolean; message?: string }> {
  const now = new Date();

  const appt = await prisma.autoscuolaAppointment.findFirst({
    where: {
      id: appointmentId,
      companyId,
      type: "group_lesson",
      status: { in: GROUP_LESSON_ACTIVE_STATUSES },
    },
    select: {
      id: true,
      studentId: true,
      groupLessonId: true,
      penaltyCutoffAt: true,
    },
  });
  if (!appt || !appt.groupLessonId) {
    return { success: false, message: "Partecipante non trovato." };
  }

  const cancelledBeforeCutoff =
    appt.penaltyCutoffAt != null && now < appt.penaltyCutoffAt;

  await prisma.autoscuolaAppointment.update({
    where: { id: appt.id },
    data: {
      status: "cancelled",
      cancelledAt: now,
      cancelledByUserId: actorUserId,
      cancellationKind: "manual_cancel",
      ...(cancelledBeforeCutoff
        ? {
            paymentRequired: false,
            paymentStatus: "not_required",
            manualPaymentStatus: null,
          }
        : {}),
    },
  });

  const gl = await prisma.autoscuolaGroupLesson.findFirst({
    where: { id: appt.groupLessonId, companyId },
    select: {
      id: true,
      startsAt: true,
      status: true,
      capacity: true,
      instructor: { select: { userId: true } },
      _count: {
        select: {
          appointments: { where: { status: { in: GROUP_LESSON_ACTIVE_STATUSES } } },
        },
      },
    },
  });

  if (gl) {
    const openSeats = gl.capacity - gl._count.appointments;
    const isUpcoming = gl.status === "scheduled" && gl.startsAt > now;

    // Free seat → re-broadcast an invite to the eligible students.
    if (isUpcoming && openSeats > 0) {
      const byHours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const expiresAt = gl.startsAt < byHours ? gl.startsAt : byHours;
      if (expiresAt > now) {
        try {
          await broadcastGroupLessonInvite({
            companyId,
            groupLessonId: gl.id,
            expiresAt,
          });
        } catch (error) {
          console.error("Group lesson re-broadcast error", error);
        }
      }
    }

    // A student withdrawing themselves notifies their instructor.
    const studentWithdrew = actorUserId === appt.studentId;
    if (studentWithdrew && gl.instructor?.userId) {
      const dateLabel = gl.startsAt.toLocaleDateString("it-IT", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: AUTOSCUOLA_TIMEZONE,
      });
      const timeLabel = gl.startsAt.toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: AUTOSCUOLA_TIMEZONE,
      });
      const student = await prisma.user.findUnique({
        // Non-null: this is a group-lesson seat, which always has a student.
        where: { id: appt.studentId! },
        select: { name: true },
      });
      const instructorUser = await prisma.user.findUnique({
        where: { id: gl.instructor.userId },
        select: { email: true },
      });
      // REG-771: la riga «Guida annullata» degli Istruttori, non quella degli
      // allievi. `kind` resta `appointment_cancelled` per il mobile.
      await notifyAutoscuolaUser({
        companyId,
        kind: "appointment_cancelled",
        channelKey: "appointment_cancelled_instructor",
        audience: "instructor",
        recipient: { userId: gl.instructor.userId, email: instructorUser?.email },
        supports: EVENT_CHANNELS,
        title: "Ritiro guida di gruppo",
        body: `${student?.name ?? "Un allievo"} si è ritirato dalla guida di gruppo di ${dateLabel} alle ${timeLabel}.`,
        appointmentId: appt.id,
        data: { appointmentId: appt.id, startsAt: gl.startsAt.toISOString() },
      });
    }
  }

  await invalidateAgendaAndPaymentsCache(companyId);
  return { success: true };
}

const withdrawFromGroupLessonSchema = z.object({
  groupLessonId: z.string().uuid(),
});

/** Student withdraws themselves from a group lesson they are enrolled in. */
export async function withdrawFromGroupLesson(
  input: z.infer<typeof withdrawFromGroupLessonSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = withdrawFromGroupLessonSchema.parse(input);
    const companyId = membership.companyId;

    const appt = await prisma.autoscuolaAppointment.findFirst({
      where: {
        companyId,
        groupLessonId: payload.groupLessonId,
        studentId: membership.userId,
        type: "group_lesson",
        status: { in: GROUP_LESSON_ACTIVE_STATUSES },
      },
      select: { id: true, startsAt: true },
    });
    if (!appt) return { success: false as const, message: "Iscrizione non trovata." };
    if (appt.startsAt <= new Date()) {
      return { success: false as const, message: "La guida è già iniziata." };
    }

    return await cancelGroupLessonParticipantAppointment({
      companyId,
      appointmentId: appt.id,
      actorUserId: membership.userId,
    });
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Group-lesson invites visible to a student (for the inbox + offline recovery). */
/**
 * Ensure a discovery-ready invite handle exists for a group lesson, WITHOUT
 * sending any notification (unlike `broadcastGroupLessonInvite`). Used by the
 * in-app student discovery list so the existing accept flow
 * (`respondGroupLessonInvite`, keyed by inviteId) keeps working for every
 * lesson surfaced — including partially-filled ones whose push-time invite has
 * expired, been superseded, or never existed.
 *
 * Returns an inviteId that is `broadcasted`, not expired (valid until lesson
 * start), and carries NO prior response from this student (so "Iscrivimi" never
 * hits the "Hai già risposto" guard). If the latest live invite was already
 * declined/answered by this student, it is superseded and a fresh handle issued.
 */
async function ensureDiscoverableGroupLessonInvite(
  companyId: string,
  groupLessonId: string,
  studentId: string,
  startsAt: Date,
): Promise<string> {
  const now = new Date();
  const live = await prisma.autoscuolaGroupLessonInvite.findFirst({
    where: { companyId, groupLessonId, status: "broadcasted" },
    orderBy: { sentAt: "desc" },
    select: { id: true, expiresAt: true },
  });
  if (live) {
    const responded = await prisma.autoscuolaGroupLessonInviteResponse.findFirst({
      where: { inviteId: live.id, studentId },
      select: { id: true },
    });
    if (!responded) {
      if (live.expiresAt <= now) {
        await prisma.autoscuolaGroupLessonInvite.update({
          where: { id: live.id },
          data: { expiresAt: startsAt },
        });
      }
      return live.id;
    }
    // This student already answered the live invite — supersede it so we can
    // hand back a clean handle (other students simply re-fetch the new one).
    await prisma.autoscuolaGroupLessonInvite.updateMany({
      where: { groupLessonId, status: "broadcasted" },
      data: { status: "superseded" },
    });
  }
  const created = await prisma.autoscuolaGroupLessonInvite.create({
    data: { companyId, groupLessonId, status: "broadcasted", sentAt: now, expiresAt: startsAt },
    select: { id: true },
  });
  return created.id;
}

export async function getGroupLessonInvites(
  input: z.infer<typeof getGroupLessonInvitesSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getGroupLessonInvitesSchema.parse(input);
    // REG-822: un allievo vede solo i propri inviti.
    if (membership.userId !== payload.studentId && !isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const companyId = membership.companyId;
    const now = new Date();
    const limit = payload.limit ?? 5;

    const member = await prisma.companyMember.findFirst({
      where: { companyId, autoscuolaRole: "STUDENT", userId: payload.studentId },
      select: {
        userId: true,
        groupLessonsOptIn: true,
        licenseCategory: true,
        transmission: true,
        bookingBlocked: true,
        bookingBlockUntil: true,
      },
    });
    if (!member || !member.groupLessonsOptIn) return { success: true as const, data: [] };
    // REG-421 — a blocked student STILL sees the joinable groups, but each item
    // comes back with `bookable: false` so the app shows it disabled (not hidden,
    // not a generic tap error). We just don't NUDGE them: the home badge
    // (countOnly) stays empty. The accept path (respondGroupLessonInvite) and the
    // push broadcast still reject/skip a blocked student — REG-420 unchanged.
    const bookingBlocked = isBookingBlockActive(member);
    if (bookingBlocked && payload.countOnly) return { success: true as const, data: [] };
    // Prenotazione «solo eccezioni»: se il canale è chiuso per motivi diversi
    // dal blocco (modalità o fase), i posti non si mostrano proprio.
    if (!bookingBlocked) {
      const seatPolicy = (await loadStudentBookingPolicies(companyId, [payload.studentId])).get(payload.studentId);
      if (!seatPolicy || !canStudentUseBookingChannel(seatPolicy, "group_seat")) {
        return { success: true as const, data: [] };
      }
    }

    // Lesson-first discovery: surface EVERY scheduled, future, non-full group
    // lesson the opted-in student can still join — not just lessons that happen
    // to carry a live invite row. An invite is just the push-notification nudge;
    // open seats stay joinable in-app until the lesson starts.
    const [lessons, appointments, service, declinedResponses] = await Promise.all([
      prisma.autoscuolaGroupLesson.findMany({
        where: { companyId, status: "scheduled", startsAt: { gt: now } },
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          capacity: true,
          kind: true,
          // Tipo guida moto (birilli/strada) condiviso dal container: l'allievo
          // deve vederlo mentre sceglie a quale guida di gruppo moto iscriversi.
          motoLessonType: true,
          notes: true,
          instructor: { select: { id: true, name: true } },
          vehicle: { select: { name: true, licenseCategory: true, transmission: true } },
          fleetVehicles: {
            select: { vehicle: { select: { id: true, licenseCategory: true, transmission: true } } },
          },
          appointments: {
            where: { status: { in: GROUP_LESSON_ACTIVE_STATUSES } },
            select: { studentId: true, vehicleId: true },
          },
        },
        orderBy: { startsAt: "asc" },
        take: 200,
      }),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId: payload.studentId,
          status: { not: "cancelled" },
          startsAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
        },
        select: { startsAt: true, endsAt: true },
      }),
      prisma.companyService.findFirst({
        where: { companyId, serviceKey: "AUTOSCUOLE" },
        select: { limits: true },
      }),
      // Lessons this student has explicitly declined ("Non mi interessa") — kept
      // hidden so the decline sticks and the home count drops. Checked across ALL
      // of the lesson's invites (invite rows churn as seats fill / re-broadcast).
      prisma.autoscuolaGroupLessonInviteResponse.findMany({
        where: { studentId: payload.studentId, status: "declined", invite: { companyId } },
        select: { invite: { select: { groupLessonId: true } } },
      }),
    ]);

    // Discovery spenta per questa autoscuola (es. Macchiavello, che compone i
    // gruppi a mano): gli allievi NON vedono i gruppi altrui con posti liberi —
    // solo le proprie iscrizioni (che vivono nelle guide normali, non qui).
    if (
      (service?.limits as Record<string, unknown> | null)?.groupLessonsDiscoveryEnabled === false
    ) {
      return { success: true as const, data: [] };
    }

    const vehiclesEnabled =
      (service?.limits as Record<string, unknown> | null)?.vehiclesEnabled !== false;
    // REG-419 — when ON, only surface a moto group the student could actually
    // self-join, i.e. one with a still-free moto of their EXACT category.
    const motoGroupExactCategoryOnly =
      (service?.limits as Record<string, unknown> | null)?.motoGroupExactCategoryOnly === true;
    const declinedLessonIds = new Set(declinedResponses.map((r) => r.invite.groupLessonId));

    const eligible = lessons
      .filter((gl) => {
        if (!gl.endsAt) return false;
        if (declinedLessonIds.has(gl.id)) return false;
        if (gl.appointments.some((a) => a.studentId === payload.studentId)) return false;
        if (gl.appointments.length >= gl.capacity) return false;
        if (gl.kind === "moto") {
          const fleet = gl.fleetVehicles.map((f) => f.vehicle);
          // Moto group: any fleet moto must serve the license (hierarchy-only).
          // Before 2026-07-06 moto groups were listed to EVERY opted-in student
          // (container vehicle is null → the standard check passed everyone).
          // Exact-category-only self-booking (REG-419): also require a FREE moto
          // of the student's own category (taking current riders into account).
          if (
            vehiclesEnabled &&
            !studentCanSelfJoinMotoGroup({
              fleet,
              takenVehicleIds: gl.appointments
                .map((a) => a.vehicleId)
                .filter((v): v is string => Boolean(v)),
              student: member,
              exactCategoryOnly: motoGroupExactCategoryOnly,
            })
          ) {
            return false;
          }
        } else if (vehiclesEnabled && gl.vehicle && !vehicleServesLicense(gl.vehicle, member)) {
          return false;
        }
        if (hasAppointmentConflict(appointments, gl.startsAt, gl.endsAt)) return false;
        return true;
      })
      .slice(0, limit);

    const visible = await Promise.all(
      eligible.map(async (gl) => {
        // countOnly (home badge) only needs the eligible list length — skip
        // the per-lesson ensure-invite writes, the caller never opens them.
        const inviteId = payload.countOnly
          ? null
          : await ensureDiscoverableGroupLessonInvite(
              companyId,
              gl.id,
              payload.studentId,
              gl.startsAt,
            );
        return {
          inviteId,
          groupLessonId: gl.id,
          startsAt: gl.startsAt.toISOString(),
          endsAt: gl.endsAt!.toISOString(),
          capacity: gl.capacity,
          kind: gl.kind,
          // Tipo guida moto (birilli/strada) del container — l'allievo lo vede
          // sulla card invito per scegliere a quale iscriversi (null se non moto
          // o non impostato).
          motoLessonType: gl.motoLessonType ?? null,
          filledSeats: gl.appointments.length,
          openSeats: Math.max(0, gl.capacity - gl.appointments.length),
          // REG-421 — false only for a blocked student: the card is shown but
          // disabled. Moto-exact-ineligible groups are filtered out above, so a
          // returned item is always otherwise joinable.
          bookable: !bookingBlocked,
          instructorName: gl.instructor?.name ?? null,
          // REG-980 — additivo: l'app può aprire il profilo/filtrare per istruttore.
          instructorId: gl.instructor?.id ?? null,
          // For a moto group the moto is assigned only at acceptance, so the
          // discovery list has no specific vehicle to show — surface `kind` so
          // the mobile invite card can say "ti verrà assegnata una moto".
          vehicleName: gl.vehicle?.name ?? null,
          notes: gl.notes,
          expiresAt: gl.startsAt.toISOString(),
        };
      }),
    );

    return { success: true as const, data: visible };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ── Out-of-availability detection & override approval ─────────────────

const getOutOfAvailabilitySchema = z.object({
  instructorId: z.string().uuid().optional(),
});

export async function getOutOfAvailabilityAppointments(
  input?: z.infer<typeof getOutOfAvailabilitySchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    // REG-821: mai a un allievo (dati di tutta la scuola).
    if (isStudent(membership.autoscuolaRole)) {
      return { success: false as const, message: "Operazione non consentita." };
    }
    const payload = getOutOfAvailabilitySchema.parse(input ?? {});
    const companyId = membership.companyId;

    const appointments = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        type: { notIn: [...ANY_EXAM_TYPES] },
        startsAt: { gt: new Date() },
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        availabilityOverrideApproved: false,
        ...(payload.instructorId ? { instructorId: payload.instructorId } : {}),
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        type: true,
        status: true,
        instructorId: true,
        vehicleId: true,
        groupLessonId: true,
        student: { select: { id: true, name: true } },
        instructor: { select: { id: true, name: true } },
        vehicle: { select: { id: true, name: true, plate: true } },
      },
      orderBy: { startsAt: "asc" },
      take: 200,
    });

    if (!appointments.length) {
      return { success: true as const, data: [] };
    }

    // Check if vehicles module is enabled
    const oobService = await prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const oobVehiclesEnabled = ((oobService?.limits ?? {}) as Record<string, unknown>).vehiclesEnabled !== false;

    // Collect unique instructor/vehicle IDs
    const instructorIds = [...new Set(appointments.map((a) => a.instructorId).filter(Boolean))] as string[];
    const vehicleIds = oobVehiclesEnabled
      ? [...new Set(appointments.map((a) => a.vehicleId).filter(Boolean))] as string[]
      : [];
    const earliest = appointments[0].startsAt;
    const latest = appointments[appointments.length - 1].startsAt;

    // Build resolvers for instructors and vehicles
    const [instructorResolver, vehicleResolver] = await Promise.all([
      instructorIds.length
        ? buildAvailabilityResolver(companyId, "instructor", instructorIds, earliest, latest)
        : null,
      vehicleIds.length
        ? buildAvailabilityResolver(companyId, "vehicle", vehicleIds, earliest, latest)
        : null,
    ]);

    const results: Array<{
      id: string;
      startsAt: Date;
      endsAt: Date;
      type: string;
      status: string;
      groupLessonId: string | null;
      studentName: string;
      instructorName: string | null;
      vehicleName: string | null;
      outOfAvailabilityFor: ("instructor" | "vehicle")[];
    }> = [];

    for (const apt of appointments) {
      const end = apt.endsAt ?? getSlotEnd(apt.startsAt, SLOT_MINUTES);
      const outOf: ("instructor" | "vehicle")[] = [];

      if (apt.instructorId && instructorResolver) {
        const avail = instructorResolver.resolve(apt.instructorId, apt.startsAt);
        if (!isAvailabilityCovering(avail, apt.startsAt, end)) {
          outOf.push("instructor");
        }
      }

      if (apt.vehicleId && vehicleResolver) {
        const avail = vehicleResolver.resolve(apt.vehicleId, apt.startsAt);
        if (!isAvailabilityCovering(avail, apt.startsAt, end)) {
          outOf.push("vehicle");
        }
      }

      if (outOf.length > 0) {
        results.push({
          id: apt.id,
          startsAt: apt.startsAt,
          endsAt: end,
          type: apt.type,
          status: apt.status,
          groupLessonId: apt.groupLessonId ?? null,
          studentName: apt.student?.name ?? "Senza nome",
          instructorName: apt.instructor?.name ?? null,
          vehicleName: apt.vehicle
            ? `${apt.vehicle.name}${apt.vehicle.plate ? ` (${apt.vehicle.plate})` : ""}`
            : null,
          outOfAvailabilityFor: outOf,
        });
      }
    }

    return { success: true as const, data: results };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const approveOverrideSchema = z.object({
  appointmentId: z.string().uuid(),
});

export async function approveAvailabilityOverride(
  input: z.infer<typeof approveOverrideSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const { appointmentId } = approveOverrideSchema.parse(input);
    // REG-717: solo lo staff approva le guide fuori disponibilità.
    if (!canApproveAvailabilityOverride(membership)) {
      return { success: false as const, message: AVAILABILITY_WRITE_FORBIDDEN };
    }

    await prisma.autoscuolaAppointment.update({
      where: { id: appointmentId, companyId: membership.companyId },
      data: { availabilityOverrideApproved: true },
    });

    return { success: true as const };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function getStudentBookingBlockStatus(
  companyId: string,
  studentId: string,
): Promise<boolean> {
  const member = await prisma.companyMember.findFirst({
    where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
    select: { bookingBlocked: true, bookingBlockUntil: true },
  });
  return member ? isBookingBlockActive(member) : false;
}

// ── Publication Mode ──────────────────────────────────────────────────────────

const publishWeekSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  instructorId: z.string().uuid().optional(),
});

export async function publishInstructorWeek(input: z.infer<typeof publishWeekSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = publishWeekSchema.parse(input);
    const companyId = membership.companyId;

    // Resolve instructor: owner can pass instructorId, instructor publishes own
    let instructorId: string;
    if (payload.instructorId && (isOwner(membership.autoscuolaRole) || membership.role === "admin")) {
      instructorId = payload.instructorId;
    } else {
      const instr = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId, userId: membership.userId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!instr) return { success: false as const, message: "Profilo istruttore non trovato." };
      instructorId = instr.id;
    }

    // Validate weekStart is a Monday
    const weekStart = new Date(payload.weekStart + "T00:00:00Z");
    if (Number.isNaN(weekStart.getTime()) || weekStart.getUTCDay() !== 1) {
      return { success: false as const, message: "La data deve essere un lunedì." };
    }

    // REG-799 (Tiziano, 26/11): ogni settimana a sé. Si pubblicano SOLO i giorni
    // salvati in questa settimana; gli altri escono a riposo. Niente eredità
    // dall'ultima settimana pubblicata né dalla settimana tipo. Il riposo va
    // scritto come override vuoto: senza override il resolver ripiegherebbe
    // sulla disponibilità predefinita e il giorno tornerebbe prenotabile.
    const existingOverrides = await prisma.autoscuolaDailyAvailabilityOverride.findMany({
      where: {
        companyId,
        ownerType: "instructor",
        ownerId: instructorId,
        date: { gte: weekStart, lt: new Date(weekStart.getTime() + 7 * 86400000) },
      },
    });
    const existingDates = new Set(
      existingOverrides.map((o) => {
        const d = new Date(o.date);
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      }),
    );

    // Missing days → day off
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const entryDate = new Date(weekStart.getTime() + dayOffset * 86400000);
      const dateStr = `${entryDate.getUTCFullYear()}-${String(entryDate.getUTCMonth() + 1).padStart(2, "0")}-${String(entryDate.getUTCDate()).padStart(2, "0")}`;
      if (existingDates.has(dateStr)) continue;
      const ranges: TimeRange[] = [];

      await prisma.autoscuolaDailyAvailabilityOverride.upsert({
        where: {
          companyId_ownerType_ownerId_date: {
            companyId,
            ownerType: "instructor",
            ownerId: instructorId,
            date: entryDate,
          },
        },
        update: { ranges },
        create: {
          companyId,
          ownerType: "instructor",
          ownerId: instructorId,
          date: entryDate,
          ranges,
        },
      });
    }

    // Upsert published week
    const published = await prisma.autoscuolaInstructorPublishedWeek.upsert({
      where: {
        companyId_instructorId_weekStart: { companyId, instructorId, weekStart },
      },
      update: { publishedAt: new Date() },
      create: { companyId, instructorId, weekStart },
    });

    // Notify assigned students if instructor has autonomousMode
    const instructor = await prisma.autoscuolaInstructor.findUnique({
      where: { id: instructorId },
      select: { autonomousMode: true, name: true, assignedStudents: { select: { userId: true } } },
    });
    if (instructor?.autonomousMode && instructor.assignedStudents.length > 0) {
      // «Nuove disponibilità» invita a prenotare liberamente: solo agli allievi
      // in modalità aperta (non «solo eccezioni»/«disattiva», non bloccati).
      const openPolicies = await loadStudentBookingPolicies(
        companyId,
        instructor.assignedStudents.map((s) => s.userId),
      );
      const studentUserIds = instructor.assignedStudents
        .map((s) => s.userId)
        .filter((id) => {
          const policy = openPolicies.get(id);
          return policy?.mode === "open" && !policy.hold;
        });
      const weekLabel = weekStart.toLocaleDateString("it-IT", {
        day: "numeric",
        month: "long",
        timeZone: "Europe/Rome",
      });
      await notifyAutoscuolaUsers(
        studentUserIds.map((userId) => ({ userId })),
        {
          companyId,
          kind: "availability_published",
          audience: "student",
          supports: PUSH_ONLY,
          title: "📅 Nuove disponibilità",
          body: `Il tuo istruttore ha pubblicato la disponibilità per la settimana del ${weekLabel}. Prenota la tua guida!`,
          data: {
            instructorId,
            instructorName: instructor.name,
            weekStart: payload.weekStart,
          },
        },
      );
    }

    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

    return { success: true as const, data: published };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const unpublishWeekSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  instructorId: z.string().uuid().optional(),
});

export async function unpublishInstructorWeek(input: z.infer<typeof unpublishWeekSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = unpublishWeekSchema.parse(input);
    const companyId = membership.companyId;

    let instructorId: string;
    if (payload.instructorId && (isOwner(membership.autoscuolaRole) || membership.role === "admin")) {
      instructorId = payload.instructorId;
    } else {
      const instr = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId, userId: membership.userId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!instr) return { success: false as const, message: "Profilo istruttore non trovato." };
      instructorId = instr.id;
    }

    const weekStart = new Date(payload.weekStart + "T00:00:00Z");
    if (Number.isNaN(weekStart.getTime()) || weekStart.getUTCDay() !== 1) {
      return { success: false as const, message: "La data deve essere un lunedì." };
    }

    // Delete published week record (NOT the overrides)
    await prisma.autoscuolaInstructorPublishedWeek.deleteMany({
      where: { companyId, instructorId, weekStart },
    });

    // Reset availabilityOverrideApproved for appointments in this week
    const weekEnd = new Date(weekStart.getTime() + 7 * 86400000);
    await prisma.autoscuolaAppointment.updateMany({
      where: {
        companyId,
        instructorId,
        startsAt: { gte: weekStart, lt: weekEnd },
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

const getPublishedWeeksSchema = z.object({
  instructorId: z.string().uuid().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function getInstructorPublishedWeeks(input: z.infer<typeof getPublishedWeeksSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const payload = getPublishedWeeksSchema.parse(input);
    const companyId = membership.companyId;

    let instructorId = payload.instructorId;
    if (!instructorId) {
      const instr = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId, userId: membership.userId, status: { not: "inactive" } },
        select: { id: true },
      });
      if (!instr) return { success: false as const, message: "Profilo istruttore non trovato." };
      instructorId = instr.id;
    }

    const weekStartFilter: { gte?: Date; lte?: Date } = {};
    if (payload.from) weekStartFilter.gte = new Date(payload.from + "T00:00:00Z");
    if (payload.to) weekStartFilter.lte = new Date(payload.to + "T00:00:00Z");

    const weeks = await prisma.autoscuolaInstructorPublishedWeek.findMany({
      where: {
        companyId,
        instructorId,
        ...(Object.keys(weekStartFilter).length ? { weekStart: weekStartFilter } : {}),
      },
      orderBy: { weekStart: "asc" },
    });

    return {
      success: true as const,
      data: weeks.map((w) => ({
        id: w.id,
        weekStart: w.weekStart instanceof Date
          ? `${w.weekStart.getUTCFullYear()}-${String(w.weekStart.getUTCMonth() + 1).padStart(2, "0")}-${String(w.weekStart.getUTCDate()).padStart(2, "0")}`
          : String(w.weekStart),
        publishedAt: w.publishedAt.toISOString(),
      })),
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ── Publication Mode Gating ───────────────────────────────────────────────────

export async function getPublicationModeFilter(
  companyId: string,
  instructorIds: string[],
  rangeStart: Date,
  rangeEnd: Date,
): Promise<(instructorId: string, date: Date) => boolean> {
  if (!instructorIds.length) return () => true;

  // Load all instructors with their settings
  const instructors = await prisma.autoscuolaInstructor.findMany({
    where: { companyId, id: { in: instructorIds }, status: { not: "inactive" } },
    select: { id: true, settings: true },
  });

  const { parseInstructorSettings } = await import("@/lib/autoscuole/instructor-clusters");
  const publicationModeIds = new Set<string>();
  for (const instr of instructors) {
    const settings = parseInstructorSettings(instr.settings);
    if (settings.availabilityMode === "publication") {
      publicationModeIds.add(instr.id);
    }
  }

  if (!publicationModeIds.size) return () => true;

  // Expand rangeStart backwards to the Monday of its week (in Europe/Rome) so
  // we catch published weeks whose weekStart ≤ rangeStart but still cover it.
  // IMPORTANT: must use the Italian-zoned week start, not UTC. The caller
  // typically passes midnight Europe/Rome which is 22:00 UTC of the previous
  // day — naive UTC arithmetic would shift the week by 1 day on every Monday.
  const adjustedStart = getWeekStart(rangeStart);

  // Load published weeks for publication-mode instructors in range
  const publishedWeeks = await prisma.autoscuolaInstructorPublishedWeek.findMany({
    where: {
      companyId,
      instructorId: { in: Array.from(publicationModeIds) },
      weekStart: { gte: adjustedStart, lte: rangeEnd },
    },
  });

  // Build a set of `instructorId:weekStart` for quick lookup. `weekStart` is a
  // `@db.Date` column so Prisma returns it as a Date at UTC midnight, which is
  // exactly the format produced by getWeekStart() — safe to compare via UTC parts.
  const formatWeekKey = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  const publishedSet = new Set<string>();
  for (const pw of publishedWeeks) {
    publishedSet.add(`${pw.instructorId}:${formatWeekKey(pw.weekStart)}`);
  }

  return (instructorId: string, date: Date) => {
    if (!publicationModeIds.has(instructorId)) return true;
    // Compute week start (Monday) in Europe/Rome — naive UTC arithmetic would
    // be off by 1 day for any date whose CEST midnight falls on the previous
    // UTC day (i.e. every Monday in CEST, and a few hours of every other day).
    const ws = formatWeekKey(getWeekStart(date));
    return publishedSet.has(`${instructorId}:${ws}`);
  };
}
