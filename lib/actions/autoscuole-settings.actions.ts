"use server";

import {
  AUTO_BOOKING_BLOCK_MINUTES_MAX,
  AUTO_BOOKING_BLOCK_MINUTES_MIN,
  parseBlockThresholdMinutes,
} from "@/lib/autoscuole/unpaid-block-threshold";
import {
  DEFAULT_WEEKLY_LIMIT_MINUTES,
  WEEKLY_LIMIT_MINUTES_MAX,
  WEEKLY_LIMIT_MINUTES_MIN,
  parseWeeklyLimitMinutes,
  weeklyLimitCountsGroupLessons,
  type WeeklyLimitUnit,
} from "@/lib/autoscuole/weekly-lessons";
import {
  LAST_MINUTE_HOURS_MAX,
  LAST_MINUTE_HOURS_MIN,
  LEGACY_INSTRUCTORS_EXCEPTIONS,
  parseStudentBookingExceptions,
  parseStudentBookingExceptionsByPath,
  type StudentBookingExceptions,
  type StudentBookingExceptionsByPath,
} from "@/lib/autoscuole/student-booking-policy";
import {
  LOCATION_CHANGE_BUFFER_MAX_MINUTES,
  LOCATION_CHANGE_BUFFER_MIN_MINUTES,
  normalizeLocationChangeBufferMinutes,
  readLocationAvailabilitySettings,
} from "@/lib/autoscuole/location-availability";
import {
  ROAD_CUSTOM_MARKERS_MAX,
  ROAD_CUSTOM_MARKER_LABEL_MAX,
  parseRoadCustomMarkers,
  type RoadCustomMarker,
} from "@/lib/autoscuole/road/catalog";
import { z } from "zod";
import { parseLessonCreditUnit, readCountUnit, type LessonCreditUnit } from "@/lib/autoscuole/lesson-credit-unit";
import { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { notifyStudentPhaseChange } from "@/lib/autoscuole/student-phase-notifications";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import {
  SIGNUP_START_PHASES,
  autoAssignFor,
  resolveSignupStartPhase,
  type SignupStartPhase,
} from "@/lib/autoscuole/signup-start-phase";
import { formatError } from "@/lib/utils";
import { getChannelReach } from "@/lib/autoscuole/channel-reach";
import { requireServiceAccess } from "@/lib/service-access";
import { isAutoscuolaStripeConnectReady } from "@/lib/autoscuole/stripe-connect";
import { isInstructor, isOwner } from "@/lib/autoscuole/roles";
import { LICENSE_CATEGORIES, TRANSMISSIONS } from "@/lib/autoscuole/license";
import {
  WELCOME_TEMPLATE_MAX_LENGTH,
  resolveWelcomeTemplate,
  staffFirstName,
} from "@/lib/autoscuole/whatsapp-welcome";
import {
  MESSAGE_CHANNEL_KEYS,
  messageChannelsForSettings,
  normalizeChannelList,
  whatsappReadyByMessage,
  type MessageChannelKey,
} from "@/lib/autoscuole/message-channels";
import {
  NATIONAL_HOLIDAY_IDS,
  parseNationalHolidaySettings,
} from "@/lib/autoscuole/national-holidays";
import { syncCompanyNationalHolidays } from "@/lib/autoscuole/national-holidays-sync";
import {
  parseFollowCarRulesFromLimits,
  readFollowCarMotoEnabled,
  followCarRulesForEnabled,
  type FollowCarRules,
} from "@/lib/autoscuole/follow-car";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  invalidateAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import {
  AGENDA_COLOR_CRITERIA,
  asAgendaColorCriterion,
  asAgendaColorExceptions,
  asAgendaColorOverrides,
  type AgendaColorCriterion,
  resolveAutomaticLessonMarker,
  type AgendaColorExceptions,
  type AgendaColorOverrides,
} from "@/lib/autoscuole/agenda-color-criterion";
import { asAgendaInstructorOrder } from "@/lib/autoscuole/agenda-instructor-order";
import {
  asStudentNameOrder,
  STUDENT_NAME_ORDERS,
  type StudentNameOrder,
} from "@/lib/autoscuole/student-name-order";
import {
  DEFAULT_LESSON_BUFFER_ENABLED,
  DEFAULT_LESSON_BUFFER_MINUTES,
  LESSON_BUFFER_MAX_MINUTES,
  LESSON_BUFFER_MIN_MINUTES,
  isLessonBufferEnabled,
  normalizeLessonBufferMinutes,
} from "@/lib/autoscuole/lesson-buffer";
import {
  BOOKING_SLOT_DURATION_OPTIONS,
  LESSON_POLICY_TYPES,
  LessonPolicyType,
  normalizeBookingSlotDurations,
  parseLessonPolicyFromLimits,
} from "@/lib/autoscuole/lesson-policy";
import {
  APP_BOOKING_ACTOR_OPTIONS,
  AppBookingActors,
  AppBookingActorsByPath,
  DEFAULT_APP_BOOKING_ACTORS,
  DEFAULT_INSTRUCTOR_BOOKING_MODE,
  INSTRUCTOR_BOOKING_MODE_OPTIONS,
  InstructorBookingMode,
  parseBookingGovernanceFromLimits,
  parseAppBookingActorsByPath,
} from "@/lib/autoscuole/booking-governance";
import { ROLE_FORBIDDEN_MESSAGE, isStaffMember } from "@/lib/autoscuole/access";

const DEFAULT_AVAILABILITY_WEEKS = 4;
const REMINDER_MINUTES = [120, 60, 30, 20, 15] as const;
const DEFAULT_STUDENT_REMINDER_MINUTES = 60;
const DEFAULT_INSTRUCTOR_REMINDER_MINUTES = 60;
const CHANNELS = ["push", "whatsapp", "email"] as const;
const DEFAULT_SLOT_FILL_CHANNELS = ["push", "whatsapp", "email"] as const;
const DEFAULT_STUDENT_REMINDER_CHANNELS = ["push", "whatsapp", "email"] as const;
const DEFAULT_INSTRUCTOR_REMINDER_CHANNELS = ["push", "whatsapp", "email"] as const;
// Deve restare uguale a AUTOSCUOLA_PAYMENT_CUTOFF_PRESETS (lib/autoscuole/payments.ts).
const PAYMENT_CUTOFF_PRESETS = [1, 2, 4, 6, 12, 24, 48, 50, 72] as const;
const PAYMENT_PENALTY_PRESETS = [25, 50, 75, 100] as const;
const PAYMENT_NOTIFICATION_CHANNELS = ["push", "email"] as const;
const DEFAULT_AUTO_PAYMENTS_ENABLED = false;
const DEFAULT_LESSON_CREDIT_FLOW_ENABLED = false;
const DEFAULT_LESSON_PRICE_30 = 25;
const DEFAULT_LESSON_PRICE_60 = 50;
const DEFAULT_PENALTY_CUTOFF_HOURS = 24;
const DEFAULT_PENALTY_PERCENT = 50;
const DEFAULT_PAYMENT_NOTIFICATION_CHANNELS = ["push", "email"] as const;
const STRIPE_CONNECTED_ACCOUNT_ID_REGEX = /^acct_[A-Za-z0-9]+$/;
const DEFAULT_SWAP_ENABLED = false;
const DEFAULT_SWAP_NOTIFY_MODE = "available_only" as const;
const SWAP_NOTIFY_MODES = ["all", "available_only"] as const;
const DEFAULT_BOOKING_CUTOFF_ENABLED = false;
const DEFAULT_BOOKING_CUTOFF_TIME = "18:00" as const;
const BOOKING_CUTOFF_TIMES = [
  "12:00", "12:30", "13:00", "13:30",
  "14:00", "14:30", "15:00", "15:30",
  "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00", "19:30",
  "20:00", "20:30", "21:00", "21:30",
  "22:00",
] as const;
const DEFAULT_EMPTY_SLOT_NOTIFICATION_ENABLED = false;
const DEFAULT_EMPTY_SLOT_NOTIFICATION_TARGET = "availability_matching" as const;
const EMPTY_SLOT_NOTIFICATION_TARGETS = [
  "all",
  "availability_matching",
] as const;
const DEFAULT_EMPTY_SLOT_NOTIFICATION_TIMES = ["18:00"] as const;
const EMPTY_SLOT_NOTIFICATION_TIME_OPTIONS = [
  "08:00", "08:30", "09:00", "09:30",
  "10:00", "10:30", "11:00", "11:30",
  "12:00", "12:30", "13:00", "13:30",
  "14:00", "14:30", "15:00", "15:30",
  "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00", "19:30",
  "20:00", "20:30", "21:00", "21:30",
  "22:00",
] as const;
const DEFAULT_WEEKLY_BOOKING_LIMIT_ENABLED = false;
const DEFAULT_WEEKLY_BOOKING_LIMIT = 3;
const DEFAULT_AUTO_BOOKING_BLOCK_ENABLED = false;
const DEFAULT_AUTO_BOOKING_BLOCK_THRESHOLD = 3;
const DEFAULT_EXAM_PRIORITY_ENABLED = false;
const DEFAULT_INSTRUCTOR_PREFERENCE_ENABLED = false;
const DEFAULT_STUDENT_NOTES_ENABLED = false;
const DEFAULT_QUIZ_ENABLED = false;
const DEFAULT_BOOKING_SLOT_DURATIONS = [30, 60] as const;
const VOICE_PROVISIONING_STATUSES = [
  "not_started",
  "provisioning",
  "pending_approval",
  "ready",
  "error",
] as const;
const DEFAULT_VOICE_FEATURE_ENABLED = false;
const DEFAULT_VOICE_PROVISIONING_STATUS =
  "not_started" as (typeof VOICE_PROVISIONING_STATUSES)[number];
const DEFAULT_VOICE_ASSISTANT_ENABLED = false;
const DEFAULT_VOICE_BOOKING_ENABLED = false;
const DEFAULT_VOICE_LANGUAGE = "it-IT" as const;
const DEFAULT_VOICE_LEGAL_GREETING_ENABLED = true;
const DEFAULT_VOICE_FALLBACK_MODE = "transfer_or_callback" as const;
const DEFAULT_VOICE_RECORDING_ENABLED = true;
const DEFAULT_VOICE_TRANSCRIPTION_ENABLED = true;
const DEFAULT_VOICE_RETENTION_DAYS = 90 as const;
const VOICE_ALLOWED_ACTIONS = ["faq", "lesson_info", "booking"] as const;
const DEFAULT_VOICE_ALLOWED_ACTIONS = ["faq", "lesson_info"] as const;
const DEFAULT_VOICE_OFFICE_HOURS = {
  daysOfWeek: [1, 2, 3, 4, 5],
  startMinutes: 9 * 60,
  endMinutes: 19 * 60,
};

const LESSON_POLICY_TYPE_SET = new Set<string>(LESSON_POLICY_TYPES);

const reminderMinutesSchema = z
  .number()
  .int()
  .refine((value) => REMINDER_MINUTES.includes(value as (typeof REMINDER_MINUTES)[number]), {
    message: "Preavviso non valido.",
  });

const channelSchema = z.enum(CHANNELS);
const channelListSchema = z
  .array(channelSchema)
  .min(1, "Seleziona almeno un canale.")
  .max(CHANNELS.length)
  .transform((channels) => Array.from(new Set(channels)));
const paymentChannelSchema = z.enum(PAYMENT_NOTIFICATION_CHANNELS);
const paymentChannelListSchema = z
  .array(paymentChannelSchema)
  .min(1, "Seleziona almeno un canale.")
  .max(PAYMENT_NOTIFICATION_CHANNELS.length)
  .transform((channels) => Array.from(new Set(channels)));
const optionalNullableIdSchema = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
    return value;
  },
  z.string().trim().min(1).optional().nullable(),
);

const lessonTypeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine((value) => LESSON_POLICY_TYPE_SET.has(value), {
    message: "Tipo guida non valido.",
  })
  .transform((value) => value as LessonPolicyType);

const lessonTypeConstraintSchema = z
  .object({
    daysOfWeek: z
      .array(z.number().int().min(0).max(6))
      .min(1, "Seleziona almeno un giorno.")
      .max(7)
      .transform((days) => Array.from(new Set(days)).sort((a, b) => a - b)),
    startMinutes: z
      .number()
      .int()
      .min(0)
      .max(1410)
      .refine((value) => value % 30 === 0, {
        message: "Orario di inizio non valido.",
      }),
    endMinutes: z
      .number()
      .int()
      .min(30)
      .max(1440)
      .refine((value) => value % 30 === 0, {
        message: "Orario di fine non valido.",
      }),
  })
  .refine((value) => value.endMinutes > value.startMinutes, {
    message: "Intervallo orario non valido.",
    path: ["endMinutes"],
  });

const lessonTypeConstraintsSchema = z
  .record(z.string(), lessonTypeConstraintSchema.nullable())
  .superRefine((value, ctx) => {
    for (const key of Object.keys(value)) {
      if (!LESSON_POLICY_TYPE_SET.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: "Tipo guida non valido.",
        });
      }
    }
  })
  .transform((value) => {
    const mapped: Partial<Record<LessonPolicyType, z.infer<typeof lessonTypeConstraintSchema> | null>> =
      {};
    for (const type of LESSON_POLICY_TYPES) {
      mapped[type] = value[type] ?? null;
    }
    return mapped;
  });

const bookingSlotDurationsSchema = z
  .array(z.number().int())
  .min(1, "Seleziona almeno una durata prenotabile.")
  .max(BOOKING_SLOT_DURATION_OPTIONS.length)
  .superRefine((value, ctx) => {
    for (const duration of value) {
      if (!BOOKING_SLOT_DURATION_OPTIONS.includes(duration as (typeof BOOKING_SLOT_DURATION_OPTIONS)[number])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Durata prenotabile non valida.",
        });
      }
    }
  })
  .transform((durations) => Array.from(new Set(durations)).sort((a, b) => a - b));

const appBookingActorsSchema = z.enum(APP_BOOKING_ACTOR_OPTIONS);
// REG-426: per-license-path override map for "chi prenota". Each bucket optional
// (unset = inherit the default). Empty object = "no per-path overrides".
const appBookingActorsByPathSchema = z.object({
  moto: appBookingActorsSchema.optional(),
  auto: appBookingActorsSchema.optional(),
  pro: appBookingActorsSchema.optional(),
});
// Prenotazione allievi «solo eccezioni» (vedi lib/autoscuole/student-booking-policy.ts).
const studentBookingExceptionsSchema = z.object({
  enabled: z.boolean(),
  slotFill: z.boolean(),
  groupSeats: z.boolean(),
  lastMinute: z.boolean(),
  lastMinuteHours: z.number().int().min(LAST_MINUTE_HOURS_MIN).max(LAST_MINUTE_HOURS_MAX),
});
const studentBookingExceptionsByPathSchema = z.object({
  moto: studentBookingExceptionsSchema.optional(),
  auto: studentBookingExceptionsSchema.optional(),
  pro: studentBookingExceptionsSchema.optional(),
});
const instructorBookingModeSchema = z.enum(INSTRUCTOR_BOOKING_MODE_OPTIONS);
const voiceAllowedActionSchema = z.enum(VOICE_ALLOWED_ACTIONS);
const voiceOfficeHoursSchema = z
  .object({
    daysOfWeek: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .transform((days) => Array.from(new Set(days)).sort((a, b) => a - b)),
    startMinutes: z.number().int().min(0).max(1410),
    endMinutes: z.number().int().min(30).max(1440),
  })
  .refine((value) => value.endMinutes > value.startMinutes, {
    message: "Fascia oraria voce non valida.",
    path: ["endMinutes"],
  });

const autoscuolaSettingsPatchSchema = z
  .object({
    availabilityWeeks: z.number().int().min(1).max(12).optional(),
    bookingMinStartDate: z.string().nullable().optional(),
    studentReminderMinutes: reminderMinutesSchema.optional(),
    studentReminderMorningEnabled: z.boolean().optional(),
    studentReminderMorningTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    studentReminderDayBeforeEnabled: z.boolean().optional(),
    studentReminderDayBeforeTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    /** REG-1003: promemoria due giorni prima. Spento di default. */
    studentReminderTwoDaysBeforeEnabled: z.boolean().optional(),
    studentReminderTwoDaysBeforeTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    /** REG-758: avviso «guida fissata» all'allievo. Spento di default. */
    studentCreationNoticeEnabled: z.boolean().optional(),
    /** REG-742: avviso all'istruttore quando un allievo prenota. Spento di default. */
    instructorBookingNoticeEnabled: z.boolean().optional(),
    /** REG-767: testo di presa in carico per WhatsApp. Null o vuoto = default. */
    studentWelcomeWhatsappTemplate: z
      .string()
      .max(WELCOME_TEMPLATE_MAX_LENGTH, "Il messaggio è troppo lungo.")
      .nullable()
      .optional(),
    /**
     * REG-767: canali per singola comunicazione. Si salvano solo le righe
     * passate; lista vuota = comunicazione spenta.
     */
    channelsByMessage: z
      .record(z.enum(MESSAGE_CHANNEL_KEYS), z.array(z.enum(["push", "whatsapp", "email"])))
      .optional(),
    instructorReminderMinutes: reminderMinutesSchema.optional(),
    instructorReminderEnabled: z.boolean().optional(),
    slotFillChannels: channelListSchema.optional(),
    studentReminderChannels: channelListSchema.optional(),
    instructorReminderChannels: channelListSchema.optional(),
    autoPaymentsEnabled: z.boolean().optional(),
    lessonCreditFlowEnabled: z.boolean().optional(),
    lessonCreditsRequired: z.boolean().optional(),
    lessonPrice30: z.number().positive().max(999).optional(),
    lessonPrice60: z.number().positive().max(999).optional(),
    penaltyCutoffHoursPreset: z
      .number()
      .int()
      .refine(
        (value) =>
          PAYMENT_CUTOFF_PRESETS.includes(
            value as (typeof PAYMENT_CUTOFF_PRESETS)[number],
          ),
        {
          message: "Preset cutoff non valido.",
        },
      )
      .optional(),
    penaltyPercentPreset: z
      .number()
      .int()
      .refine(
        (value) =>
          PAYMENT_PENALTY_PRESETS.includes(
            value as (typeof PAYMENT_PENALTY_PRESETS)[number],
          ),
        {
          message: "Preset penale non valido.",
        },
      )
      .optional(),
    paymentNotificationChannels: paymentChannelListSchema.optional(),
    ficVatTypeId: optionalNullableIdSchema,
    ficPaymentMethodId: optionalNullableIdSchema,
    stripeConnectedAccountId: z.string().trim().min(1).optional().nullable(),
    lessonPolicyEnabled: z.boolean().optional(),
    lessonRequiredTypesEnabled: z.boolean().optional(),
    lessonRequiredTypes: z
      .array(lessonTypeSchema)
      .max(LESSON_POLICY_TYPES.length)
      .transform((types) => Array.from(new Set(types)))
      .optional(),
    lessonTypeConstraints: lessonTypeConstraintsSchema.optional(),
    bookingSlotDurations: bookingSlotDurationsSchema.optional(),
    roundedHoursOnly: z.boolean().optional(),
    swapEnabled: z.boolean().optional(),
    swapNotifyMode: z.enum(["all", "available_only"]).optional(),
    bookingCutoffEnabled: z.boolean().optional(),
    bookingCutoffTime: z.enum(BOOKING_CUTOFF_TIMES).optional(),
    lessonBufferEnabled: z.boolean().optional(),
    lessonBufferMinutes: z
      .number()
      .int()
      .min(LESSON_BUFFER_MIN_MINUTES)
      .max(LESSON_BUFFER_MAX_MINUTES)
      .optional(),
    emptySlotNotificationEnabled: z.boolean().optional(),
    emptySlotNotificationTarget: z
      .enum(["all", "availability_matching"])
      .optional(),
    emptySlotNotificationTimes: z
      .array(z.enum(EMPTY_SLOT_NOTIFICATION_TIME_OPTIONS))
      .min(1, "Seleziona almeno un orario.")
      .transform((times) => Array.from(new Set(times)).sort())
      .optional(),
    weeklyBookingLimitEnabled: z.boolean().optional(),
    weeklyBookingLimit: z.number().int().min(1).max(50).optional(),
    // REG-782: limite a guide o a ore; in ore il valore è in minuti. REG-840:
    // l'unità è quella dell'autoscuola («Le guide si contano»): si accetta
    // (client vecchi) ma non si salva.
    weeklyBookingLimitUnit: z.enum(["lessons", "minutes"]).optional(),
    weeklyBookingLimitMinutes: z
      .number()
      .int()
      .min(WEEKLY_LIMIT_MINUTES_MIN)
      .max(WEEKLY_LIMIT_MINUTES_MAX)
      .optional(),
    // REG-781: i posti nelle guide di gruppo contano nel limite settimanale (default sì).
    weeklyLimitCountsGroupLessons: z.boolean().optional(),
    autoBookingBlockEnabled: z.boolean().optional(),
    autoBookingBlockThreshold: z.number().int().min(1).max(50).optional(),
    // REG-840: la stessa soglia a tempo, in minuti.
    autoBookingBlockThresholdMinutes: z
      .number()
      .int()
      .min(AUTO_BOOKING_BLOCK_MINUTES_MIN)
      .max(AUTO_BOOKING_BLOCK_MINUTES_MAX)
      .optional(),
    examPriorityEnabled: z.boolean().optional(),
    examPriorityDaysBeforeExam: z.number().int().min(1).max(60).optional(),
    examPriorityBlockNonExam: z.boolean().optional(),
    examPriorityPausedUntil: z.string().nullable().optional(),
    restrictedTimeRangeEnabled: z.boolean().optional(),
    restrictedTimeRangeStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    restrictedTimeRangeEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    instructorPreferenceEnabled: z.boolean().optional(),
    appBookingActors: appBookingActorsSchema.optional(),
    appBookingActorsByPath: appBookingActorsByPathSchema.optional(),
    studentBookingExceptions: studentBookingExceptionsSchema.optional(),
    studentBookingExceptionsByPath: studentBookingExceptionsByPathSchema.optional(),
    instructorBookingMode: instructorBookingModeSchema.optional(),
    voiceAssistantEnabled: z.boolean().optional(),
    voiceBookingEnabled: z.boolean().optional(),
    voiceLanguage: z.literal("it-IT").optional(),
    voiceLegalGreetingEnabled: z.boolean().optional(),
    voiceOfficeHours: voiceOfficeHoursSchema.nullable().optional(),
    voiceHandoffPhone: optionalNullableIdSchema,
    voiceHandoffDuringCallEnabled: z.boolean().optional(),
    voiceHandoffDuringCallInstructions: z.string().max(1000).optional(),
    voiceFallbackMode: z.literal("transfer_or_callback").optional(),
    voiceRecordingEnabled: z.boolean().optional(),
    voiceTranscriptionEnabled: z.boolean().optional(),
    voiceRetentionDays: z.literal(90).optional(),
    voiceInstructions: z.string().max(6000).optional(),
    voiceAllowedActions: z
      .array(voiceAllowedActionSchema)
      .min(1)
      .transform((items) => Array.from(new Set(items)))
      .optional(),
    voiceAssistantVoice: z.string().min(1).max(50).optional(),
    voiceCustomGreeting: z.string().max(500).nullable().optional(),
    studentNotesEnabled: z.boolean().optional(),
    autoCheckinEnabled: z.boolean().optional(),
    vehiclesEnabled: z.boolean().optional(),
    nationalHolidaysEnabled: z.boolean().optional(),
    nationalHolidaysDisabled: z
      .array(z.string().refine((id) => NATIONAL_HOLIDAY_IDS.includes(id), { message: "Festività sconosciuta." }))
      .optional(),
    // Default license path assigned to a student at registration. Lets moto-only
    // schools onboard new students already on the right category.
    defaultLicenseCategory: z.enum(LICENSE_CATEGORIES).optional(),
    defaultTransmission: z.enum(TRANSMISSIONS).optional(),
    // REG-424 — how a self-registered student gets their license path.
    // "student_choice" (default, REG-410): they pick it at first access (mobile
    // gate). "fixed_default": they're seeded with defaultLicenseCategory/
    // defaultTransmission at registration (no gate) and the owner changes it by
    // hand if needed.
    licensePathMode: z.enum(["fixed_default", "student_choice"]).optional(),
    // Luoghi diversi per tipo di patente (ottobre 2026). Spento = ogni luogo
    // fa tutte le patenti; le categorie assegnate restano in database e
    // tornano appena si riaccende.
    locationsByLicense: z.boolean().optional(),
    // Disponibilità per luogo (REG-705): fasce istruttore e allievi per luogo,
    // con pausa minima opzionale tra guide in luoghi diversi.
    availabilityByLocation: z.boolean().optional(),
    locationChangeBufferEnabled: z.boolean().optional(),
    locationChangeBufferMinutes: z
      .number()
      .int()
      .min(LOCATION_CHANGE_BUFFER_MIN_MINUTES)
      .max(LOCATION_CHANGE_BUFFER_MAX_MINUTES)
      .optional(),
    // "Auto al seguito": single global toggle for ALL moto categories. When on,
    // every moto guida additionally reserves a follow car.
    followCarMotoEnabled: z.boolean().optional(),
    // Legacy per-category map, still accepted for back-compat with old clients.
    // The global flag above is the source of truth going forward.
    followCarRules: z
      .record(z.string(), z.object({ enabled: z.boolean() }))
      .optional(),
    // Group lessons (Guide di gruppo): optional module. When on, students with
    // groupLessonsOptIn can be enrolled into / invited to group driving lessons.
    // Priced like a standard 60' lesson (no dedicated price setting).
    groupLessonsEnabled: z.boolean().optional(),
    // Discovery/auto-iscrizione: se OFF gli allievi NON vedono i gruppi con
    // posti liberi nella lista "Guide di gruppo" (e niente inviti broadcast) —
    // vedono solo i gruppi in cui lo staff li ha inseriti. Default ON.
    groupLessonsDiscoveryEnabled: z.boolean().optional(),
    // REG-419: se ON, un allievo può auto-iscriversi a una guida di gruppo MOTO
    // solo se il sistema può assegnargli una moto della categoria ESATTA (non
    // inferiore). Vincola SOLO il self-booking (istruttore/titolare invariati).
    // Default OFF.
    motoGroupExactCategoryOnly: z.boolean().optional(),
    quizEnabled: z.boolean().optional(),
    studentCancellationEnabled: z.boolean().optional(),
    agendaColorCriterion: z.enum(AGENDA_COLOR_CRITERIA).optional(),
    // Colori personalizzati per voce (pannello Aspetto): il client manda
    // l'oggetto completo; chiavi/hex vengono rivalidati da asAgendaColorOverrides.
    agendaColorOverrides: z
      .object({
        durata: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)).optional(),
        patente: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)).optional(),
        eccezioni: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)).optional(),
      })
      .optional(),
    // Eccezioni colore pre-costruite (chiave → attiva); chiavi rivalidate da
    // asAgendaColorExceptions (default dal registry per quelle mancanti).
    agendaColorExceptions: z.record(z.string(), z.boolean()).optional(),
    // Contrassegno guide automatiche (REG-622): bordo on/off + colore
    // (null = nero standard).
    automaticLessonMarker: z.boolean().optional(),
    automaticLessonMarkerColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
    // Blocchi delle guide annullate non ancora sostituite (REG-623).
    cancelledLessonBlocks: z.boolean().optional(),
    // Nome del veicolo nei blocchi guida dell'agenda (REG-633).
    agendaShowVehicle: z.boolean().optional(),
    // Patente («B», «A2») nei blocchi guida dell'agenda web.
    agendaShowLicense: z.boolean().optional(),
    // REG-638 Reglo Road: segnalazioni personalizzate (oltre alla lista base).
    roadCustomMarkers: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(40),
          label: z.string().trim().min(1).max(ROAD_CUSTOM_MARKER_LABEL_MAX),
        }),
      )
      .max(ROAD_CUSTOM_MARKERS_MAX)
      .optional(),
    // REG-648 Road: giro della prossima guida e avvisi delle tappe (accesi di default).
    roadPlanEnabled: z.boolean().optional(),
    roadPlanAlertsEnabled: z.boolean().optional(),
    // Ricca 07/11: guide avviate in anticipo, «Mantieni la durata prenotata» (spenta = orari reali).
    roadEarlyKeepDuration: z.boolean().optional(),
    // Ordine custom delle colonne istruttore in agenda (REG-449): elenco di id,
    // anche parziale. Array vuoto = si torna all'ordine alfabetico.
    agendaInstructorOrder: z.array(z.string()).optional(),
    studentNameOrder: z.enum(STUDENT_NAME_ORDERS).optional(),
  })
  .refine(
    // Almeno un campo presente: check generico su tutte le chiavi dello schema
    // (la vecchia lista esplicita si era gia' dimenticata bookingMinStartDate,
    // roundedHoursOnly e voiceAssistantVoice -> "Nessuna impostazione da
    // aggiornare" su auto-save di quei singoli campi).
    (value) => Object.values(value).some((v) => v !== undefined),
    { message: "Nessuna impostazione da aggiornare." },
  )
  .superRefine((value, ctx) => {
    const stripeConnectedAccountId = (value.stripeConnectedAccountId ?? "").trim();
    if (stripeConnectedAccountId && !STRIPE_CONNECTED_ACCOUNT_ID_REGEX.test(stripeConnectedAccountId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["stripeConnectedAccountId"],
        message: "Stripe Connected Account non valido (atteso formato acct_xxx).",
      });
    }

    const requiredEnabled = value.lessonRequiredTypesEnabled === true;
    if (
      requiredEnabled &&
      value.lessonRequiredTypes !== undefined &&
      value.lessonRequiredTypes.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lessonRequiredTypes"],
        message: "Seleziona almeno un tipo guida obbligatorio.",
      });
    }

    const appBookingActors = value.appBookingActors;
    const instructorBookingMode = value.instructorBookingMode;
    if (
      appBookingActors &&
      (appBookingActors === "instructors" || appBookingActors === "both") &&
      instructorBookingMode === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["instructorBookingMode"],
        message: "Seleziona la modalità prenotazione istruttore.",
      });
    }

    if (
      value.voiceBookingEnabled === true &&
      value.voiceAllowedActions !== undefined &&
      !value.voiceAllowedActions.includes("booking")
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["voiceAllowedActions"],
        message: "Per abilitare booking voce devi includere l'azione booking.",
      });
    }
  });

const canManageSettings = (role: string, autoscuolaRole: string | null) =>
  role === "admin" || isOwner(autoscuolaRole);

const asChannelList = (
  value: unknown,
  fallback: readonly (typeof CHANNELS)[number][],
) => {
  if (!Array.isArray(value)) return [...fallback];
  const normalized = value.filter((item): item is (typeof CHANNELS)[number] =>
    typeof item === "string" && (CHANNELS as readonly string[]).includes(item),
  );
  const unique = Array.from(new Set(normalized));
  return unique.length ? unique : [...fallback];
};

const asPaymentChannelList = (
  value: unknown,
  fallback: readonly (typeof PAYMENT_NOTIFICATION_CHANNELS)[number][],
) => {
  if (!Array.isArray(value)) return [...fallback];
  const normalized = value.filter(
    (item): item is (typeof PAYMENT_NOTIFICATION_CHANNELS)[number] =>
      typeof item === "string" &&
      (PAYMENT_NOTIFICATION_CHANNELS as readonly string[]).includes(item),
  );
  const unique = Array.from(new Set(normalized));
  return unique.length ? unique : [...fallback];
};

const asPreset = <T extends readonly number[]>(
  value: unknown,
  allowed: T,
  fallback: T[number],
) => {
  if (typeof value !== "number") return fallback;
  const normalized = Math.trunc(value);
  return allowed.includes(normalized as T[number])
    ? (normalized as T[number])
    : fallback;
};

export type AutoscuolaSettingsData = {
  availabilityWeeks: number;
  bookingMinStartDate: string | null;
  studentReminderMinutes: number;
  studentReminderMorningEnabled: boolean;
  studentReminderMorningTime: string;
  studentReminderDayBeforeEnabled: boolean;
  studentReminderDayBeforeTime: string;
  studentReminderTwoDaysBeforeEnabled: boolean;
  studentReminderTwoDaysBeforeTime: string;
  studentCreationNoticeEnabled: boolean;
  /** REG-767: già risolto (il default quando l'azienda non l'ha cambiato). */
  studentWelcomeWhatsappTemplate: string;
  /** REG-767: i canali accesi di ogni comunicazione (vuoto = spenta). */
  messageChannels: Record<MessageChannelKey, string[]>;
  /** REG-767: dove WhatsApp ha un modello Meta utility approvato. */
  whatsappReadyByMessage: Record<MessageChannelKey, boolean>;
  instructorReminderMinutes: number;
  instructorReminderEnabled: boolean;
  slotFillChannels: string[];
  studentReminderChannels: string[];
  instructorReminderChannels: string[];
  autoPaymentsEnabled: boolean;
  lessonCreditFlowEnabled: boolean;
  lessonCreditsRequired: boolean;
  /**
   * REG-840: «Le guide si contano», l'unità unica dell'autoscuola (crediti,
   * limite settimanale, blocco per debiti). Si cambia solo con
   * `switchLessonCreditUnit`, mai da qui.
   */
  lessonCreditUnit: LessonCreditUnit;
  lessonPrice30: number;
  lessonPrice60: number;
  penaltyCutoffHoursPreset: (typeof PAYMENT_CUTOFF_PRESETS)[number];
  penaltyPercentPreset: (typeof PAYMENT_PENALTY_PRESETS)[number];
  paymentNotificationChannels: ("push" | "email")[];
  ficVatTypeId: string | null;
  ficPaymentMethodId: string | null;
  stripeConnectedAccountId: string | null;
  lessonPolicyEnabled: boolean;
  lessonRequiredTypesEnabled: boolean;
  lessonRequiredTypes: LessonPolicyType[];
  lessonTypeConstraints: Partial<
    Record<
      LessonPolicyType,
      {
        daysOfWeek: number[];
        startMinutes: number;
        endMinutes: number;
      } | null
    >
  >;
  bookingSlotDurations: number[];
  roundedHoursOnly: boolean;
  appBookingActors: AppBookingActors;
  appBookingActorsByPath: AppBookingActorsByPath;
  /** Eccezioni efficaci a livello autoscuola (mai salvate = valore storico). */
  studentBookingExceptions: StudentBookingExceptions;
  studentBookingExceptionsByPath: StudentBookingExceptionsByPath;
  instructorBookingMode: InstructorBookingMode;
  swapEnabled: boolean;
  swapNotifyMode: (typeof SWAP_NOTIFY_MODES)[number];
  bookingCutoffEnabled: boolean;
  bookingCutoffTime: (typeof BOOKING_CUTOFF_TIMES)[number];
  /** Pausa creata sull'istruttore dopo ogni guida prenotata (REG-484). */
  lessonBufferEnabled: boolean;
  lessonBufferMinutes: number;
  emptySlotNotificationEnabled: boolean;
  emptySlotNotificationTarget: (typeof EMPTY_SLOT_NOTIFICATION_TARGETS)[number];
  emptySlotNotificationTimes: string[];
  weeklyBookingLimitEnabled: boolean;
  weeklyBookingLimit: number;
  /** REG-840: sempre uguale a `lessonCreditUnit` (campo tenuto per i client). */
  weeklyBookingLimitUnit: WeeklyLimitUnit;
  weeklyBookingLimitMinutes: number;
  weeklyLimitCountsGroupLessons: boolean;
  autoBookingBlockEnabled: boolean;
  autoBookingBlockThreshold: number;
  /** REG-840: soglia del blocco a tempo, in minuti (default soglia in guide × 60). */
  autoBookingBlockThresholdMinutes: number;
  examPriorityEnabled: boolean;
  examPriorityDaysBeforeExam: number;
  examPriorityBlockNonExam: boolean;
  examPriorityPausedUntil: string | null;
  restrictedTimeRangeEnabled: boolean;
  restrictedTimeRangeStart: string;
  restrictedTimeRangeEnd: string;
  instructorPreferenceEnabled: boolean;
  voiceFeatureEnabled: boolean;
  voiceProvisioningStatus: (typeof VOICE_PROVISIONING_STATUSES)[number];
  voiceLineRef: string | null;
  voiceDisplayNumber: string | null;
  voiceAssistantEnabled: boolean;
  voiceBookingEnabled: boolean;
  voiceLanguage: "it-IT";
  voiceLegalGreetingEnabled: boolean;
  voiceOfficeHours: {
    daysOfWeek: number[];
    startMinutes: number;
    endMinutes: number;
  } | null;
  voiceHandoffPhone: string | null;
  voiceHandoffDuringCallEnabled: boolean;
  voiceHandoffDuringCallInstructions: string;
  voiceFallbackMode: "transfer_or_callback";
  voiceRecordingEnabled: boolean;
  voiceTranscriptionEnabled: boolean;
  voiceRetentionDays: 90;
  voiceInstructions: string;
  voiceAllowedActions: Array<(typeof VOICE_ALLOWED_ACTIONS)[number]>;
  voiceAssistantVoice: string;
  voiceCustomGreeting: string | null;
  studentNotesEnabled: boolean;
  autoCheckinEnabled: boolean;
  vehiclesEnabled: boolean;
  nationalHolidaysEnabled: boolean;
  nationalHolidaysDisabled: string[];
  defaultLicenseCategory: string;
  defaultTransmission: string;
  licensePathMode: "fixed_default" | "student_choice";
  /** `null` = nessuno ha mai toccato l'interruttore: lo stato si deduce dai
   *  luoghi con `locationsByLicenseEnabled`. */
  locationsByLicense: boolean | null;
  /** Valore salvato (REG-705); acceso davvero solo con almeno 2 luoghi
   *  attivi (`availabilityByLocationEnabled`). */
  availabilityByLocation: boolean;
  locationChangeBufferEnabled: boolean;
  locationChangeBufferMinutes: number;
  followCarMotoEnabled: boolean;
  followCarRules: FollowCarRules;
  groupLessonsEnabled: boolean;
  groupLessonsDiscoveryEnabled: boolean;
  motoGroupExactCategoryOnly: boolean;
  quizEnabled: boolean;
  studentCancellationEnabled: boolean;
  agendaColorCriterion: AgendaColorCriterion;
  agendaColorOverrides: AgendaColorOverrides;
  agendaColorExceptions: AgendaColorExceptions;
  automaticLessonMarker: boolean;
  automaticLessonMarkerColor: string | null;
  cancelledLessonBlocks: boolean;
  agendaShowVehicle: boolean;
  /** Patente nei blocchi guida dell'agenda web (Aspetto). Accesa finché non la si spegne. */
  agendaShowLicense: boolean;
  /** Default dell'autoscuola per veicolo, allievi e note dentro i blocchi dell'agenda (la scelta in «Vista» del singolo utente vince). Si accende solo da DB/backoffice. */
  agendaBlockDetails: boolean;
  /** REG-638 Reglo Road: sola lettura, si accende dal backoffice. */
  roadEnabled: boolean;
  /** REG-638: segnalazioni personalizzate dell'autoscuola. */
  roadCustomMarkers: RoadCustomMarker[];
  /** REG-648: «Proponi il giro della prossima guida», acceso se assente. */
  roadPlanEnabled: boolean;
  /** REG-648: «Avvisi delle tappe durante la guida», acceso se assente. */
  roadPlanAlertsEnabled: boolean;
  /** Ricca 07/11: guide avviate in anticipo — true = «Mantieni la durata prenotata», false (default) = «Orari reali». */
  roadEarlyKeepDuration: boolean;
  agendaInstructorOrder: string[];
  studentNameOrder: StudentNameOrder;
};

// Contrassegno guide automatiche (REG-622): si scrive SEMPRE esplicito insieme
// ai colori, perché la normalizzazione di eccezioni/overrides butta le chiavi
// vecchie da cui chi non l'ha mai salvato eredita valore e colore.
const automaticMarkerLimits = (
  payload: { automaticLessonMarker?: boolean; automaticLessonMarkerColor?: string | null },
  limits: Record<string, unknown>,
) => {
  const current = resolveAutomaticLessonMarker(limits);
  return {
    automaticLessonMarker: payload.automaticLessonMarker ?? current.enabled,
    automaticLessonMarkerColor:
      payload.automaticLessonMarkerColor === undefined
        ? current.color
        : payload.automaticLessonMarkerColor?.toUpperCase() ?? null,
  };
};

const resolveAutoscuolaSettingsData = async (
  limits: Record<string, unknown>,
): Promise<AutoscuolaSettingsData> => {
  const availabilityWeeks =
    typeof limits.availabilityWeeks === "number"
      ? limits.availabilityWeeks
      : DEFAULT_AVAILABILITY_WEEKS;
  const bookingMinStartDate =
    typeof limits.bookingMinStartDate === "string" && limits.bookingMinStartDate.trim().length
      ? limits.bookingMinStartDate.trim()
      : null;
  const studentReminderMinutes =
    typeof limits.studentReminderMinutes === "number"
      ? limits.studentReminderMinutes
      : DEFAULT_STUDENT_REMINDER_MINUTES;
  const studentReminderMorningEnabled =
    typeof limits.studentReminderMorningEnabled === "boolean"
      ? limits.studentReminderMorningEnabled
      : false;
  const studentReminderMorningTime =
    typeof limits.studentReminderMorningTime === "string" && /^\d{2}:\d{2}$/.test(limits.studentReminderMorningTime)
      ? limits.studentReminderMorningTime
      : "08:00";
  const studentReminderDayBeforeEnabled =
    typeof limits.studentReminderDayBeforeEnabled === "boolean"
      ? limits.studentReminderDayBeforeEnabled
      : false;
  const studentReminderDayBeforeTime =
    typeof limits.studentReminderDayBeforeTime === "string" && /^\d{2}:\d{2}$/.test(limits.studentReminderDayBeforeTime)
      ? limits.studentReminderDayBeforeTime
      : "19:00";
  const studentReminderTwoDaysBeforeEnabled = limits.studentReminderTwoDaysBeforeEnabled === true;
  const studentReminderTwoDaysBeforeTime =
    typeof limits.studentReminderTwoDaysBeforeTime === "string" && /^\d{2}:\d{2}$/.test(limits.studentReminderTwoDaysBeforeTime)
      ? limits.studentReminderTwoDaysBeforeTime
      : "19:00";
  const studentCreationNoticeEnabled = limits.studentCreationNoticeEnabled === true;
  const studentWelcomeWhatsappTemplate = resolveWelcomeTemplate(
    limits.studentWelcomeWhatsappTemplate,
  );
  const instructorReminderMinutes =
    typeof limits.instructorReminderMinutes === "number"
      ? limits.instructorReminderMinutes
      : DEFAULT_INSTRUCTOR_REMINDER_MINUTES;
  // Default true: il promemoria istruttore resta attivo finché non viene
  // esplicitamente disattivato ("Non inviare" nella pane Promemoria).
  const instructorReminderEnabled = limits.instructorReminderEnabled !== false;
  const slotFillChannels = asChannelList(
    limits.slotFillChannels,
    DEFAULT_SLOT_FILL_CHANNELS,
  );
  const studentReminderChannels = asChannelList(
    limits.studentReminderChannels,
    DEFAULT_STUDENT_REMINDER_CHANNELS,
  );
  const instructorReminderChannels = asChannelList(
    limits.instructorReminderChannels,
    DEFAULT_INSTRUCTOR_REMINDER_CHANNELS,
  );
  const autoPaymentsEnabled =
    typeof limits.autoPaymentsEnabled === "boolean"
      ? limits.autoPaymentsEnabled
      : DEFAULT_AUTO_PAYMENTS_ENABLED;
  const lessonCreditFlowEnabled =
    typeof limits.lessonCreditFlowEnabled === "boolean"
      ? limits.lessonCreditFlowEnabled
      : DEFAULT_LESSON_CREDIT_FLOW_ENABLED;
  const lessonCreditsRequired = limits.lessonCreditsRequired !== false;
  const lessonPrice30 =
    typeof limits.lessonPrice30 === "number"
      ? limits.lessonPrice30
      : DEFAULT_LESSON_PRICE_30;
  const lessonPrice60 =
    typeof limits.lessonPrice60 === "number"
      ? limits.lessonPrice60
      : DEFAULT_LESSON_PRICE_60;
  const penaltyCutoffHoursPreset = asPreset(
    limits.penaltyCutoffHoursPreset,
    PAYMENT_CUTOFF_PRESETS,
    DEFAULT_PENALTY_CUTOFF_HOURS,
  );
  const penaltyPercentPreset = asPreset(
    limits.penaltyPercentPreset,
    PAYMENT_PENALTY_PRESETS,
    DEFAULT_PENALTY_PERCENT,
  );
  const paymentNotificationChannels = asPaymentChannelList(
    limits.paymentNotificationChannels,
    DEFAULT_PAYMENT_NOTIFICATION_CHANNELS,
  );
  const ficVatTypeId =
    typeof limits.ficVatTypeId === "string" && limits.ficVatTypeId.trim().length
      ? limits.ficVatTypeId.trim()
      : null;
  const ficPaymentMethodId =
    typeof limits.ficPaymentMethodId === "string" &&
    limits.ficPaymentMethodId.trim().length
      ? limits.ficPaymentMethodId.trim()
      : null;
  const stripeConnectedAccountId =
    typeof limits.stripeConnectedAccountId === "string" &&
    limits.stripeConnectedAccountId.trim().length
      ? limits.stripeConnectedAccountId.trim()
      : null;
  const lessonPolicy = parseLessonPolicyFromLimits(limits);
  const bookingSlotDurations = normalizeBookingSlotDurations(
    limits.bookingSlotDurations,
    DEFAULT_BOOKING_SLOT_DURATIONS,
  );
  const bookingGovernance = parseBookingGovernanceFromLimits(limits);
  const swapEnabled =
    typeof limits.swapEnabled === "boolean"
      ? limits.swapEnabled
      : DEFAULT_SWAP_ENABLED;
  const swapNotifyMode = (SWAP_NOTIFY_MODES as readonly string[]).includes(
    limits.swapNotifyMode as string,
  )
    ? (limits.swapNotifyMode as (typeof SWAP_NOTIFY_MODES)[number])
    : DEFAULT_SWAP_NOTIFY_MODE;
  const bookingCutoffEnabled =
    typeof limits.bookingCutoffEnabled === "boolean"
      ? limits.bookingCutoffEnabled
      : DEFAULT_BOOKING_CUTOFF_ENABLED;
  const bookingCutoffTime = (BOOKING_CUTOFF_TIMES as readonly string[]).includes(
    limits.bookingCutoffTime as string,
  )
    ? (limits.bookingCutoffTime as (typeof BOOKING_CUTOFF_TIMES)[number])
    : DEFAULT_BOOKING_CUTOFF_TIME;
  const lessonBufferEnabled = isLessonBufferEnabled(limits);
  const lessonBufferMinutes = normalizeLessonBufferMinutes(limits.lessonBufferMinutes);
  const emptySlotNotificationEnabled =
    typeof limits.emptySlotNotificationEnabled === "boolean"
      ? limits.emptySlotNotificationEnabled
      : DEFAULT_EMPTY_SLOT_NOTIFICATION_ENABLED;
  const emptySlotNotificationTarget = (
    EMPTY_SLOT_NOTIFICATION_TARGETS as readonly string[]
  ).includes(limits.emptySlotNotificationTarget as string)
    ? (limits.emptySlotNotificationTarget as (typeof EMPTY_SLOT_NOTIFICATION_TARGETS)[number])
    : DEFAULT_EMPTY_SLOT_NOTIFICATION_TARGET;
  const emptySlotNotificationTimes = Array.isArray(limits.emptySlotNotificationTimes)
    ? Array.from(
        new Set(
          limits.emptySlotNotificationTimes.filter(
            (item): item is string =>
              typeof item === "string" &&
              (EMPTY_SLOT_NOTIFICATION_TIME_OPTIONS as readonly string[]).includes(item),
          ),
        ),
      ).sort()
    : [...DEFAULT_EMPTY_SLOT_NOTIFICATION_TIMES];
  const weeklyBookingLimitEnabled =
    typeof limits.weeklyBookingLimitEnabled === "boolean"
      ? limits.weeklyBookingLimitEnabled
      : DEFAULT_WEEKLY_BOOKING_LIMIT_ENABLED;
  const weeklyBookingLimit =
    typeof limits.weeklyBookingLimit === "number" && limits.weeklyBookingLimit >= 1
      ? limits.weeklyBookingLimit
      : DEFAULT_WEEKLY_BOOKING_LIMIT;
  const autoBookingBlockEnabled =
    typeof limits.autoBookingBlockEnabled === "boolean"
      ? limits.autoBookingBlockEnabled
      : DEFAULT_AUTO_BOOKING_BLOCK_ENABLED;
  const autoBookingBlockThreshold =
    typeof limits.autoBookingBlockThreshold === "number" && limits.autoBookingBlockThreshold >= 1
      ? limits.autoBookingBlockThreshold
      : DEFAULT_AUTO_BOOKING_BLOCK_THRESHOLD;
  const examPriorityEnabled =
    typeof limits.examPriorityEnabled === "boolean"
      ? limits.examPriorityEnabled
      : DEFAULT_EXAM_PRIORITY_ENABLED;
  const examPriorityDaysBeforeExam =
    typeof limits.examPriorityDaysBeforeExam === "number" && limits.examPriorityDaysBeforeExam >= 1
      ? limits.examPriorityDaysBeforeExam
      : 14;
  const examPriorityBlockNonExam =
    typeof limits.examPriorityBlockNonExam === "boolean"
      ? limits.examPriorityBlockNonExam
      : false;
  const examPriorityPausedUntil =
    typeof limits.examPriorityPausedUntil === "string"
      ? limits.examPriorityPausedUntil
      : null;
  const instructorPreferenceEnabled =
    typeof limits.instructorPreferenceEnabled === "boolean"
      ? limits.instructorPreferenceEnabled
      : DEFAULT_INSTRUCTOR_PREFERENCE_ENABLED;
  const studentNotesEnabled =
    typeof limits.studentNotesEnabled === "boolean"
      ? limits.studentNotesEnabled
      : DEFAULT_STUDENT_NOTES_ENABLED;
  const autoCheckinEnabled =
    typeof limits.autoCheckinEnabled === "boolean"
      ? limits.autoCheckinEnabled
      : false;
  const voiceFeatureEnabled =
    typeof limits.voiceFeatureEnabled === "boolean"
      ? limits.voiceFeatureEnabled
      : DEFAULT_VOICE_FEATURE_ENABLED;
  const voiceProvisioningStatus = VOICE_PROVISIONING_STATUSES.includes(
    limits.voiceProvisioningStatus as (typeof VOICE_PROVISIONING_STATUSES)[number],
  )
    ? (limits.voiceProvisioningStatus as (typeof VOICE_PROVISIONING_STATUSES)[number])
    : DEFAULT_VOICE_PROVISIONING_STATUS;
  const voiceLineRef =
    typeof limits.voiceLineRef === "string" && limits.voiceLineRef.trim().length
      ? limits.voiceLineRef.trim()
      : null;
  let voiceDisplayNumber =
    typeof limits.voiceDisplayNumber === "string" && limits.voiceDisplayNumber.trim().length
      ? limits.voiceDisplayNumber.trim()
      : null;
  if (!voiceDisplayNumber && voiceLineRef) {
    const voiceLine = await prisma.autoscuolaVoiceLine.findUnique({
      where: { id: voiceLineRef },
      select: { displayNumber: true },
    });
    voiceDisplayNumber = voiceLine?.displayNumber ?? null;
  }
  const voiceAssistantEnabled =
    typeof limits.voiceAssistantEnabled === "boolean"
      ? limits.voiceAssistantEnabled
      : DEFAULT_VOICE_ASSISTANT_ENABLED;
  const voiceBookingEnabled =
    typeof limits.voiceBookingEnabled === "boolean"
      ? limits.voiceBookingEnabled
      : DEFAULT_VOICE_BOOKING_ENABLED;
  const voiceLanguage = DEFAULT_VOICE_LANGUAGE;
  const voiceLegalGreetingEnabled =
    typeof limits.voiceLegalGreetingEnabled === "boolean"
      ? limits.voiceLegalGreetingEnabled
      : DEFAULT_VOICE_LEGAL_GREETING_ENABLED;
  const parsedOfficeHours = voiceOfficeHoursSchema.safeParse(
    (limits.voiceOfficeHours as Record<string, unknown> | null | undefined) ??
      DEFAULT_VOICE_OFFICE_HOURS,
  );
  const voiceOfficeHours = parsedOfficeHours.success
    ? parsedOfficeHours.data
    : DEFAULT_VOICE_OFFICE_HOURS;
  const voiceHandoffPhone =
    typeof limits.voiceHandoffPhone === "string" && limits.voiceHandoffPhone.trim().length
      ? limits.voiceHandoffPhone.trim()
      : null;
  const voiceHandoffDuringCallEnabled = limits.voiceHandoffDuringCallEnabled === true;
  const voiceHandoffDuringCallInstructions =
    typeof limits.voiceHandoffDuringCallInstructions === "string"
      ? limits.voiceHandoffDuringCallInstructions.trim()
      : "";
  const voiceFallbackMode = DEFAULT_VOICE_FALLBACK_MODE;
  const voiceRecordingEnabled =
    typeof limits.voiceRecordingEnabled === "boolean"
      ? limits.voiceRecordingEnabled
      : DEFAULT_VOICE_RECORDING_ENABLED;
  const voiceTranscriptionEnabled =
    typeof limits.voiceTranscriptionEnabled === "boolean"
      ? limits.voiceTranscriptionEnabled
      : DEFAULT_VOICE_TRANSCRIPTION_ENABLED;
  const voiceRetentionDays = DEFAULT_VOICE_RETENTION_DAYS;
  const voiceInstructions =
    typeof limits.voiceInstructions === "string" ? limits.voiceInstructions : "";
  const voiceAllowedActions = Array.isArray(limits.voiceAllowedActions)
    ? Array.from(
        new Set(
          limits.voiceAllowedActions.filter((item): item is (typeof VOICE_ALLOWED_ACTIONS)[number] =>
            typeof item === "string" &&
            (VOICE_ALLOWED_ACTIONS as readonly string[]).includes(item),
          ),
        ),
      )
    : [...DEFAULT_VOICE_ALLOWED_ACTIONS];
  const voiceAssistantVoice =
    typeof limits.voiceAssistantVoice === "string" && limits.voiceAssistantVoice.trim().length
      ? limits.voiceAssistantVoice.trim()
      : "coral";
  const voiceCustomGreeting =
    typeof limits.voiceCustomGreeting === "string" && limits.voiceCustomGreeting.trim().length
      ? limits.voiceCustomGreeting.trim()
      : null;

  return {
    availabilityWeeks,
    bookingMinStartDate,
    studentReminderMinutes,
    studentReminderMorningEnabled,
    studentReminderMorningTime,
    studentReminderDayBeforeEnabled,
    studentReminderDayBeforeTime,
    studentReminderTwoDaysBeforeEnabled,
    studentReminderTwoDaysBeforeTime,
    studentCreationNoticeEnabled,
    studentWelcomeWhatsappTemplate,
    messageChannels: messageChannelsForSettings(limits as Record<string, unknown>),
    whatsappReadyByMessage: whatsappReadyByMessage(),
    instructorReminderMinutes,
    instructorReminderEnabled,
    slotFillChannels,
    studentReminderChannels,
    instructorReminderChannels,
    autoPaymentsEnabled,
    lessonCreditFlowEnabled,
    lessonCreditsRequired,
    lessonCreditUnit: parseLessonCreditUnit(limits.lessonCreditUnit),
    lessonPrice30,
    lessonPrice60,
    penaltyCutoffHoursPreset,
    penaltyPercentPreset,
    paymentNotificationChannels,
    ficVatTypeId,
    ficPaymentMethodId,
    stripeConnectedAccountId,
    lessonPolicyEnabled: lessonPolicy.lessonPolicyEnabled,
    lessonRequiredTypesEnabled: lessonPolicy.lessonRequiredTypesEnabled,
    lessonRequiredTypes: lessonPolicy.lessonRequiredTypes,
    lessonTypeConstraints: lessonPolicy.lessonTypeConstraints,
    bookingSlotDurations,
    roundedHoursOnly:
      typeof limits.roundedHoursOnly === "boolean"
        ? limits.roundedHoursOnly
        : false,
    appBookingActors: bookingGovernance.appBookingActors,
    appBookingActorsByPath: parseAppBookingActorsByPath(limits.appBookingActorsByPath),
    studentBookingExceptions:
      parseStudentBookingExceptions(limits.studentBookingExceptions) ??
      LEGACY_INSTRUCTORS_EXCEPTIONS,
    studentBookingExceptionsByPath: parseStudentBookingExceptionsByPath(
      limits.studentBookingExceptionsByPath,
    ),
    instructorBookingMode: bookingGovernance.instructorBookingMode,
    swapEnabled,
    swapNotifyMode,
    bookingCutoffEnabled,
    bookingCutoffTime,
    lessonBufferEnabled,
    lessonBufferMinutes,
    emptySlotNotificationEnabled,
    emptySlotNotificationTarget,
    emptySlotNotificationTimes,
    weeklyBookingLimitEnabled,
    weeklyBookingLimit,
    weeklyBookingLimitUnit: readCountUnit(limits),
    weeklyBookingLimitMinutes:
      parseWeeklyLimitMinutes(limits.weeklyBookingLimitMinutes) ?? DEFAULT_WEEKLY_LIMIT_MINUTES,
    weeklyLimitCountsGroupLessons: weeklyLimitCountsGroupLessons(limits),
    autoBookingBlockEnabled,
    autoBookingBlockThreshold,
    autoBookingBlockThresholdMinutes:
      parseBlockThresholdMinutes(limits.autoBookingBlockThresholdMinutes) ?? autoBookingBlockThreshold * 60,
    examPriorityEnabled,
    examPriorityDaysBeforeExam,
    examPriorityBlockNonExam,
    examPriorityPausedUntil,
    restrictedTimeRangeEnabled: limits.restrictedTimeRangeEnabled === true,
    restrictedTimeRangeStart: typeof limits.restrictedTimeRangeStart === "string" && /^\d{2}:\d{2}$/.test(limits.restrictedTimeRangeStart) ? limits.restrictedTimeRangeStart : "08:00",
    restrictedTimeRangeEnd: typeof limits.restrictedTimeRangeEnd === "string" && /^\d{2}:\d{2}$/.test(limits.restrictedTimeRangeEnd) ? limits.restrictedTimeRangeEnd : "13:00",
    instructorPreferenceEnabled,
    voiceFeatureEnabled,
    voiceProvisioningStatus,
    voiceLineRef,
    voiceDisplayNumber,
    voiceAssistantEnabled,
    voiceBookingEnabled,
    voiceLanguage,
    voiceLegalGreetingEnabled,
    voiceOfficeHours,
    voiceHandoffPhone,
    voiceHandoffDuringCallEnabled,
    voiceHandoffDuringCallInstructions,
    voiceFallbackMode,
    voiceRecordingEnabled,
    voiceTranscriptionEnabled,
    voiceRetentionDays,
    voiceInstructions,
    voiceAllowedActions,
    voiceAssistantVoice,
    voiceCustomGreeting,
    studentNotesEnabled,
    autoCheckinEnabled,
    vehiclesEnabled: limits.vehiclesEnabled !== false,
    nationalHolidaysEnabled: limits.nationalHolidaysEnabled === true,
    nationalHolidaysDisabled: parseNationalHolidaySettings(limits).disabled,
    defaultLicenseCategory:
      typeof limits.defaultLicenseCategory === "string"
        ? limits.defaultLicenseCategory
        : "B",
    defaultTransmission:
      typeof limits.defaultTransmission === "string"
        ? limits.defaultTransmission
        : "manual",
    licensePathMode:
      limits.licensePathMode === "fixed_default" ? "fixed_default" : "student_choice",
    // Si passa il valore GREZZO (null se mai impostato) e non lo stato
    // effettivo: dedurlo richiederebbe una query sui luoghi, e questa funzione
    // sta nel percorso caldo di quasi ogni schermata. Lo stato effettivo lo
    // calcola chi ha già i luoghi in mano, con la stessa funzione pura del
    // server (`locationsByLicenseEnabled`).
    locationsByLicense:
      typeof limits.locationsByLicense === "boolean" ? limits.locationsByLicense : null,
    ...readLocationAvailabilitySettings(limits),
    followCarMotoEnabled: readFollowCarMotoEnabled(limits),
    followCarRules: parseFollowCarRulesFromLimits(limits),
    groupLessonsEnabled: limits.groupLessonsEnabled === true,
    groupLessonsDiscoveryEnabled: limits.groupLessonsDiscoveryEnabled !== false,
    motoGroupExactCategoryOnly: limits.motoGroupExactCategoryOnly === true,
    quizEnabled:
      typeof limits.quizEnabled === "boolean"
        ? limits.quizEnabled
        : DEFAULT_QUIZ_ENABLED,
    studentCancellationEnabled: limits.studentCancellationEnabled !== false,
    agendaColorCriterion: asAgendaColorCriterion(limits.agendaColorCriterion),
    agendaColorOverrides: asAgendaColorOverrides(limits.agendaColorOverrides),
    agendaColorExceptions: asAgendaColorExceptions(limits.agendaColorExceptions),
    automaticLessonMarker: resolveAutomaticLessonMarker(limits).enabled,
    automaticLessonMarkerColor: resolveAutomaticLessonMarker(limits).color,
    // REG-623: nasce SPENTO, lo accende chi lo vuole.
    cancelledLessonBlocks: limits.cancelledLessonBlocks === true,
    // REG-633: nasce SPENTO.
    agendaShowVehicle: limits.agendaShowVehicle === true,
    // Nasce ACCESA (com'è sempre stata).
    agendaShowLicense: limits.agendaShowLicense !== false,
    // Contenuto dei blocchi agenda: nasce SPENTO (acceso per Macchiavello, 21/12).
    agendaBlockDetails: limits.agendaBlockDetails === true,
    // REG-638: modulo Road, nasce SPENTO e si accende solo dal backoffice.
    roadEnabled: limits.roadEnabled === true,
    roadCustomMarkers: parseRoadCustomMarkers(limits.roadCustomMarkers),
    // REG-648: nascono ACCESI (decisione di Tiziano, 29/10).
    roadPlanEnabled: limits.roadPlanEnabled !== false,
    roadPlanAlertsEnabled: limits.roadPlanAlertsEnabled !== false,
    // Ricca 07/11: nasce SPENTA (orari reali, come REG-728).
    roadEarlyKeepDuration: limits.roadEarlyKeepDuration === true,
    agendaInstructorOrder: asAgendaInstructorOrder(limits.agendaInstructorOrder),
    studentNameOrder: asStudentNameOrder(limits.studentNameOrder),
  };
};

export async function getAutoscuolaSettingsForCompany(
  companyId: string,
): Promise<AutoscuolaSettingsData> {
  // Read limits through the Redis-backed cache (5min TTL, invalidated by
  // updateAutoscuolaSettings via the SETTINGS segment). Called on nearly
  // every screen, so this removes a DB round-trip from the hot path.
  const limits = await getCachedCompanyServiceLimits(companyId);
  return await resolveAutoscuolaSettingsData(limits);
}

export async function getAutoscuolaSettings() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const data = await getAutoscuolaSettingsForCompany(membership.companyId);

    // REG-822: l'app allievo legge le impostazioni per sapere cosa mostrare
    // (scambi, durate, penali). I dati interni dell'autoscuola non le servono.
    if (!isStaffMember(membership)) {
      return {
        success: true,
        data: {
          ...data,
          stripeConnectedAccountId: null,
          ficVatTypeId: null,
          ficPaymentMethodId: null,
          studentWelcomeWhatsappTemplate: null,
        },
      };
    }

    return {
      success: true,
      data,
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * REG-767: cosa serve al tasto «Messaggio di benvenuto» (scheda allievo e conferma di creazione) — il
 * testo dell'azienda, il nome di chi scrive e quello dell'azienda. Solo titolare
 * e segreteria (gli stessi che cambiano le impostazioni): per gli altri
 * `allowed: false` e il tasto non c'è.
 */
export async function getWhatsAppWelcomeContext() {
  try {
    const { membership, company } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageSettings(membership.role, membership.autoscuolaRole)) {
      return { success: true as const, data: { allowed: false as const } };
    }
    const [limits, user] = await Promise.all([
      getCachedCompanyServiceLimits(membership.companyId),
      prisma.user.findUnique({
        where: { id: membership.userId },
        select: { name: true },
      }),
    ]);
    return {
      success: true as const,
      data: {
        allowed: true as const,
        template: resolveWelcomeTemplate(limits.studentWelcomeWhatsappTemplate),
        staffName: staffFirstName(user?.name),
        companyName: company.name,
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/**
 * Raggiungibilità per canale + se WhatsApp è collegato davvero (REG-500).
 *
 * Azione **separata** da `getAutoscuolaSettings` di proposito: quella gira su
 * quasi ogni schermata ed è in cache Redis, questa scorre gli allievi della
 * company. Ficcarla lì dentro avrebbe messo una scansione sul percorso caldo
 * per un dato che serve a una riga di un pannello. Si chiama solo quando il
 * pannello dei promemoria è aperto.
 */
export async function getChannelReachAction() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const [reach, { isWhatsAppEnabledForCompany }] = await Promise.all([
      getChannelReach(membership.companyId),
      import("@/lib/autoscuole/whatsapp-sender"),
    ]);
    // Col pilota acceso, le autoscuole fuori dal pilota vedono WhatsApp come
    // «Non disponibile»: per loro infatti non parte niente.
    const whatsappAvailable = isWhatsAppEnabledForCompany(membership.companyId);
    return {
      success: true as const,
      data: {
        reach,
        whatsappAvailable,
        // Il numero da cui partono i WhatsApp, mostrato sotto la riga: è
        // quello che l'allievo vede nel telefono.
        whatsappSender: whatsappAvailable
          ? formatItalianNumber(process.env.TELNYX_WHATSAPP_FROM ?? "")
          : null,
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** `+390280781316` → `+39 02 8078 1316`. Altri formati restano come sono. */
function formatItalianNumber(e164: string): string | null {
  if (!e164) return null;
  const match = /^\+39(\d{2})(\d{4})(\d{2,4})$/.exec(e164);
  return match ? `+39 ${match[1]} ${match[2]} ${match[3]}` : e164;
}

/**
 * «Ultimi invii» (REG-500): i messaggi degli ultimi giorni, già raggruppati
 * per tentativi della cascata. Solo promemoria e messaggi-evento — le offerte
 * sono push e hanno volumi che coprirebbero tutto il resto.
 */
export async function getRecentDeliveriesAction(limit = 20) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageSettings(membership.role, membership.autoscuolaRole)) {
      throw new Error("Operazione non consentita.");
    }
    const { groupDeliveries, deliveryKindLabel } = await import(
      "@/lib/autoscuole/recent-deliveries"
    );
    const kinds = [
      "appointment_reminder_student",
      "morning_reminder_student",
      "day_before_reminder_student",
      "two_days_before_reminder_student",
      "appointment_reminder_instructor",
      "appointment_cancelled",
      "appointment_rescheduled",
      "appointment_location_changed",
      "exam_scheduled",
      "appointment_created",
      "case_deadline",
    ].filter((kind) => deliveryKindLabel(kind) !== "Avviso");
    const rows = await prisma.autoscuolaMessageLog.findMany({
      where: { companyId: membership.companyId, kind: { in: kinds } },
      orderBy: { sentAt: "desc" },
      take: Math.min(limit, 50) * 4,
      select: {
        kind: true,
        channel: true,
        status: true,
        error: true,
        appointmentId: true,
        studentId: true,
        recipient: true,
        sentAt: true,
      },
    });
    const logRows = rows.map(({ sentAt, kind, ...row }) => ({
      ...row,
      kind: kind ?? "",
      createdAt: sentAt,
    }));
    const studentIds = Array.from(
      new Set(rows.map((row) => row.studentId).filter((id): id is string => Boolean(id))),
    );
    const users = studentIds.length
      ? await prisma.user.findMany({
          where: { id: { in: studentIds } },
          select: { id: true, name: true },
        })
      : [];
    const names = new Map(users.map((user) => [user.id, user.name ?? ""]));
    return {
      success: true as const,
      data: groupDeliveries(logRows, names, Math.min(limit, 50)),
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function updateAutoscuolaSettings(
  input: z.infer<typeof autoscuolaSettingsPatchSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageSettings(membership.role, membership.autoscuolaRole)) {
      throw new Error("Operazione non consentita.");
    }

    const payload = autoscuolaSettingsPatchSchema.parse(input);

    const service = await prisma.companyService.findFirst({
      where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
    });

    const limits = (service?.limits ?? {}) as Record<string, unknown>;
    const previousAvailabilityWeeks =
      typeof limits.availabilityWeeks === "number"
        ? limits.availabilityWeeks
        : DEFAULT_AVAILABILITY_WEEKS;
    const previousStudentReminderMinutes =
      typeof limits.studentReminderMinutes === "number"
        ? limits.studentReminderMinutes
        : DEFAULT_STUDENT_REMINDER_MINUTES;
    const previousInstructorReminderMinutes =
      typeof limits.instructorReminderMinutes === "number"
        ? limits.instructorReminderMinutes
        : DEFAULT_INSTRUCTOR_REMINDER_MINUTES;
    const previousSlotFillChannels = asChannelList(
      limits.slotFillChannels,
      DEFAULT_SLOT_FILL_CHANNELS,
    );
    const previousStudentReminderChannels = asChannelList(
      limits.studentReminderChannels,
      DEFAULT_STUDENT_REMINDER_CHANNELS,
    );
    const previousInstructorReminderChannels = asChannelList(
      limits.instructorReminderChannels,
      DEFAULT_INSTRUCTOR_REMINDER_CHANNELS,
    );
    const previousAutoPaymentsEnabled =
      typeof limits.autoPaymentsEnabled === "boolean"
        ? limits.autoPaymentsEnabled
        : DEFAULT_AUTO_PAYMENTS_ENABLED;
    const previousLessonPrice30 =
      typeof limits.lessonPrice30 === "number"
        ? limits.lessonPrice30
        : DEFAULT_LESSON_PRICE_30;
    const previousLessonPrice60 =
      typeof limits.lessonPrice60 === "number"
        ? limits.lessonPrice60
        : DEFAULT_LESSON_PRICE_60;
    const previousPenaltyCutoffHoursPreset = asPreset(
      limits.penaltyCutoffHoursPreset,
      PAYMENT_CUTOFF_PRESETS,
      DEFAULT_PENALTY_CUTOFF_HOURS,
    );
    const previousPenaltyPercentPreset = asPreset(
      limits.penaltyPercentPreset,
      PAYMENT_PENALTY_PRESETS,
      DEFAULT_PENALTY_PERCENT,
    );
    const previousPaymentNotificationChannels = asPaymentChannelList(
      limits.paymentNotificationChannels,
      DEFAULT_PAYMENT_NOTIFICATION_CHANNELS,
    );
    const previousFicVatTypeId =
      typeof limits.ficVatTypeId === "string" && limits.ficVatTypeId.trim().length
        ? limits.ficVatTypeId.trim()
        : null;
    const previousFicPaymentMethodId =
      typeof limits.ficPaymentMethodId === "string" &&
      limits.ficPaymentMethodId.trim().length
        ? limits.ficPaymentMethodId.trim()
        : null;
    const previousLessonPolicy = parseLessonPolicyFromLimits(limits);
    const previousBookingSlotDurations = normalizeBookingSlotDurations(
      limits.bookingSlotDurations,
      DEFAULT_BOOKING_SLOT_DURATIONS,
    );
    const previousBookingGovernance = parseBookingGovernanceFromLimits(limits);
    const previousSwapEnabled =
      typeof limits.swapEnabled === "boolean"
        ? limits.swapEnabled
        : DEFAULT_SWAP_ENABLED;
    const previousSwapNotifyMode = (SWAP_NOTIFY_MODES as readonly string[]).includes(
      limits.swapNotifyMode as string,
    )
      ? (limits.swapNotifyMode as (typeof SWAP_NOTIFY_MODES)[number])
      : DEFAULT_SWAP_NOTIFY_MODE;
    const previousBookingCutoffEnabled =
      typeof limits.bookingCutoffEnabled === "boolean"
        ? limits.bookingCutoffEnabled
        : DEFAULT_BOOKING_CUTOFF_ENABLED;
    const previousBookingCutoffTime = (BOOKING_CUTOFF_TIMES as readonly string[]).includes(
      limits.bookingCutoffTime as string,
    )
      ? (limits.bookingCutoffTime as (typeof BOOKING_CUTOFF_TIMES)[number])
      : DEFAULT_BOOKING_CUTOFF_TIME;
    const previousLessonBufferEnabled =
      typeof limits.lessonBufferEnabled === "boolean"
        ? limits.lessonBufferEnabled
        : DEFAULT_LESSON_BUFFER_ENABLED;
    const previousLessonBufferMinutes =
      typeof limits.lessonBufferMinutes === "number"
        ? normalizeLessonBufferMinutes(limits.lessonBufferMinutes)
        : DEFAULT_LESSON_BUFFER_MINUTES;
    const previousEmptySlotNotificationEnabled =
      typeof limits.emptySlotNotificationEnabled === "boolean"
        ? limits.emptySlotNotificationEnabled
        : DEFAULT_EMPTY_SLOT_NOTIFICATION_ENABLED;
    const previousEmptySlotNotificationTarget = (
      EMPTY_SLOT_NOTIFICATION_TARGETS as readonly string[]
    ).includes(limits.emptySlotNotificationTarget as string)
      ? (limits.emptySlotNotificationTarget as (typeof EMPTY_SLOT_NOTIFICATION_TARGETS)[number])
      : DEFAULT_EMPTY_SLOT_NOTIFICATION_TARGET;
    const previousEmptySlotNotificationTimes = Array.isArray(limits.emptySlotNotificationTimes)
      ? Array.from(
          new Set(
            limits.emptySlotNotificationTimes.filter(
              (item): item is string =>
                typeof item === "string" &&
                (EMPTY_SLOT_NOTIFICATION_TIME_OPTIONS as readonly string[]).includes(item),
            ),
          ),
        ).sort()
      : [...DEFAULT_EMPTY_SLOT_NOTIFICATION_TIMES];
    const previousWeeklyBookingLimitEnabled =
      typeof limits.weeklyBookingLimitEnabled === "boolean"
        ? limits.weeklyBookingLimitEnabled
        : DEFAULT_WEEKLY_BOOKING_LIMIT_ENABLED;
    const previousWeeklyBookingLimit =
      typeof limits.weeklyBookingLimit === "number" && limits.weeklyBookingLimit >= 1
        ? limits.weeklyBookingLimit
        : DEFAULT_WEEKLY_BOOKING_LIMIT;
    const previousAutoBookingBlockEnabled =
      typeof limits.autoBookingBlockEnabled === "boolean"
        ? limits.autoBookingBlockEnabled
        : DEFAULT_AUTO_BOOKING_BLOCK_ENABLED;
    const previousAutoBookingBlockThreshold =
      typeof limits.autoBookingBlockThreshold === "number" && limits.autoBookingBlockThreshold >= 1
        ? limits.autoBookingBlockThreshold
        : DEFAULT_AUTO_BOOKING_BLOCK_THRESHOLD;
    const previousExamPriorityEnabled =
      typeof limits.examPriorityEnabled === "boolean"
        ? limits.examPriorityEnabled
        : DEFAULT_EXAM_PRIORITY_ENABLED;
    const previousInstructorPreferenceEnabled =
      typeof limits.instructorPreferenceEnabled === "boolean"
        ? limits.instructorPreferenceEnabled
        : DEFAULT_INSTRUCTOR_PREFERENCE_ENABLED;
    const previousStudentNotesEnabled =
      typeof limits.studentNotesEnabled === "boolean"
        ? limits.studentNotesEnabled
        : DEFAULT_STUDENT_NOTES_ENABLED;
    const previousAutoCheckinEnabled =
      typeof limits.autoCheckinEnabled === "boolean"
        ? limits.autoCheckinEnabled
        : false;
    const previousVehiclesEnabled = limits.vehiclesEnabled !== false;
    const previousQuizEnabled =
      typeof limits.quizEnabled === "boolean"
        ? limits.quizEnabled
        : DEFAULT_QUIZ_ENABLED;
    const previousStudentCancellationEnabled = limits.studentCancellationEnabled !== false;
    const previousVoiceFeatureEnabled =
      typeof limits.voiceFeatureEnabled === "boolean"
        ? limits.voiceFeatureEnabled
        : DEFAULT_VOICE_FEATURE_ENABLED;
    const previousVoiceProvisioningStatus = VOICE_PROVISIONING_STATUSES.includes(
      limits.voiceProvisioningStatus as (typeof VOICE_PROVISIONING_STATUSES)[number],
    )
      ? (limits.voiceProvisioningStatus as (typeof VOICE_PROVISIONING_STATUSES)[number])
      : DEFAULT_VOICE_PROVISIONING_STATUS;
    const previousVoiceLineRef =
      typeof limits.voiceLineRef === "string" && limits.voiceLineRef.trim().length
        ? limits.voiceLineRef.trim()
        : null;
    const previousVoiceDisplayNumber =
      typeof limits.voiceDisplayNumber === "string" && limits.voiceDisplayNumber.trim().length
        ? limits.voiceDisplayNumber.trim()
        : null;
    const previousVoiceAssistantEnabled =
      typeof limits.voiceAssistantEnabled === "boolean"
        ? limits.voiceAssistantEnabled
        : DEFAULT_VOICE_ASSISTANT_ENABLED;
    const previousVoiceBookingEnabled =
      typeof limits.voiceBookingEnabled === "boolean"
        ? limits.voiceBookingEnabled
        : DEFAULT_VOICE_BOOKING_ENABLED;
    const previousVoiceLegalGreetingEnabled =
      typeof limits.voiceLegalGreetingEnabled === "boolean"
        ? limits.voiceLegalGreetingEnabled
        : DEFAULT_VOICE_LEGAL_GREETING_ENABLED;
    const previousVoiceOfficeHours = voiceOfficeHoursSchema.safeParse(
      (limits.voiceOfficeHours as Record<string, unknown> | null | undefined) ??
        DEFAULT_VOICE_OFFICE_HOURS,
    );
    const previousVoiceHandoffPhone =
      typeof limits.voiceHandoffPhone === "string" && limits.voiceHandoffPhone.trim().length
        ? limits.voiceHandoffPhone.trim()
        : null;
    const previousVoiceHandoffDuringCallEnabled = limits.voiceHandoffDuringCallEnabled === true;
    const previousVoiceHandoffDuringCallInstructions =
      typeof limits.voiceHandoffDuringCallInstructions === "string"
        ? limits.voiceHandoffDuringCallInstructions.trim()
        : "";
    const previousVoiceRecordingEnabled =
      typeof limits.voiceRecordingEnabled === "boolean"
        ? limits.voiceRecordingEnabled
        : DEFAULT_VOICE_RECORDING_ENABLED;
    const previousVoiceTranscriptionEnabled =
      typeof limits.voiceTranscriptionEnabled === "boolean"
        ? limits.voiceTranscriptionEnabled
        : DEFAULT_VOICE_TRANSCRIPTION_ENABLED;
    const previousVoiceInstructions =
      typeof limits.voiceInstructions === "string" ? limits.voiceInstructions : "";
    const previousVoiceAllowedActions = Array.isArray(limits.voiceAllowedActions)
      ? Array.from(
          new Set(
            limits.voiceAllowedActions.filter((item): item is (typeof VOICE_ALLOWED_ACTIONS)[number] =>
              typeof item === "string" &&
              (VOICE_ALLOWED_ACTIONS as readonly string[]).includes(item),
            ),
          ),
        )
      : [...DEFAULT_VOICE_ALLOWED_ACTIONS];
    const previousVoiceAssistantVoice =
      typeof limits.voiceAssistantVoice === "string" && limits.voiceAssistantVoice.trim().length
        ? limits.voiceAssistantVoice.trim()
        : "coral";
    const previousVoiceCustomGreeting =
      typeof limits.voiceCustomGreeting === "string" && limits.voiceCustomGreeting.trim().length
        ? limits.voiceCustomGreeting.trim()
        : null;

    const nextAutoPaymentsEnabled =
      payload.autoPaymentsEnabled ?? previousAutoPaymentsEnabled;
    const previousLessonCreditFlowEnabled =
      typeof limits.lessonCreditFlowEnabled === "boolean"
        ? limits.lessonCreditFlowEnabled
        : DEFAULT_LESSON_CREDIT_FLOW_ENABLED;
    const nextLessonCreditFlowEnabled =
      payload.lessonCreditFlowEnabled ?? previousLessonCreditFlowEnabled;
    const previousLessonCreditsRequired = limits.lessonCreditsRequired !== false;
    const nextLessonCreditsRequired =
      payload.lessonCreditsRequired ?? previousLessonCreditsRequired;
    const nextLessonPrice30 = payload.lessonPrice30 ?? previousLessonPrice30;
    const nextLessonPrice60 = payload.lessonPrice60 ?? previousLessonPrice60;
    const nextPenaltyCutoffHoursPreset =
      payload.penaltyCutoffHoursPreset ?? previousPenaltyCutoffHoursPreset;
    const nextPenaltyPercentPreset =
      payload.penaltyPercentPreset ?? previousPenaltyPercentPreset;
    const nextPaymentNotificationChannels =
      payload.paymentNotificationChannels ?? previousPaymentNotificationChannels;
    const nextFicVatTypeId =
      payload.ficVatTypeId !== undefined
        ? payload.ficVatTypeId
        : previousFicVatTypeId;
    const nextFicPaymentMethodId =
      payload.ficPaymentMethodId !== undefined
        ? payload.ficPaymentMethodId
        : previousFicPaymentMethodId;
    const nextLessonPolicyEnabled =
      payload.lessonPolicyEnabled ?? previousLessonPolicy.lessonPolicyEnabled;
    const nextLessonRequiredTypesEnabled =
      payload.lessonRequiredTypesEnabled ??
      previousLessonPolicy.lessonRequiredTypesEnabled;
    const nextLessonRequiredTypes =
      payload.lessonRequiredTypes ?? previousLessonPolicy.lessonRequiredTypes;
    const nextLessonTypeConstraints =
      payload.lessonTypeConstraints ?? previousLessonPolicy.lessonTypeConstraints;
    const nextBookingSlotDurations =
      payload.bookingSlotDurations ?? previousBookingSlotDurations;
    const nextAppBookingActors =
      payload.appBookingActors ?? previousBookingGovernance.appBookingActors;
    // REG-426: per-path override map. A provided payload replaces the whole map
    // (the UI always sends the full {moto,auto,pro}); otherwise keep the stored one.
    const nextAppBookingActorsByPath =
      payload.appBookingActorsByPath ??
      parseAppBookingActorsByPath((limits as Record<string, unknown>).appBookingActorsByPath);
    // Eccezioni: salvate solo quando il titolare le manda (finché non lo fa
    // resta il valore storico, vedi LEGACY_INSTRUCTORS_EXCEPTIONS). La mappa
    // per percorso, se mandata, sostituisce tutta la mappa (come REG-426).
    const storedStudentBookingExceptions = parseStudentBookingExceptions(
      (limits as Record<string, unknown>).studentBookingExceptions,
    );
    const nextStudentBookingExceptions =
      payload.studentBookingExceptions ?? storedStudentBookingExceptions;
    const nextStudentBookingExceptionsByPath =
      payload.studentBookingExceptionsByPath ??
      parseStudentBookingExceptionsByPath(
        (limits as Record<string, unknown>).studentBookingExceptionsByPath,
      );
    const nextInstructorBookingMode =
      payload.instructorBookingMode ??
      (nextAppBookingActors === "instructors" || nextAppBookingActors === "both"
        ? previousBookingGovernance.instructorBookingMode
        : DEFAULT_INSTRUCTOR_BOOKING_MODE);
    const nextSwapEnabled = payload.swapEnabled ?? previousSwapEnabled;
    const nextSwapNotifyMode = payload.swapNotifyMode ?? previousSwapNotifyMode;
    const nextBookingCutoffEnabled = payload.bookingCutoffEnabled ?? previousBookingCutoffEnabled;
    const nextBookingCutoffTime = payload.bookingCutoffTime ?? previousBookingCutoffTime;
    const nextLessonBufferEnabled = payload.lessonBufferEnabled ?? previousLessonBufferEnabled;
    const nextLessonBufferMinutes =
      payload.lessonBufferMinutes !== undefined
        ? normalizeLessonBufferMinutes(payload.lessonBufferMinutes)
        : previousLessonBufferMinutes;
    const nextEmptySlotNotificationEnabled =
      payload.emptySlotNotificationEnabled ?? previousEmptySlotNotificationEnabled;
    const nextEmptySlotNotificationTarget =
      payload.emptySlotNotificationTarget ?? previousEmptySlotNotificationTarget;
    const nextEmptySlotNotificationTimes =
      payload.emptySlotNotificationTimes ?? previousEmptySlotNotificationTimes;
    const nextWeeklyBookingLimitEnabled =
      payload.weeklyBookingLimitEnabled ?? previousWeeklyBookingLimitEnabled;
    const nextWeeklyBookingLimit =
      payload.weeklyBookingLimit ?? previousWeeklyBookingLimit;
    const nextAutoBookingBlockEnabled =
      payload.autoBookingBlockEnabled ?? previousAutoBookingBlockEnabled;
    const nextAutoBookingBlockThreshold =
      payload.autoBookingBlockThreshold ?? previousAutoBookingBlockThreshold;
    const nextExamPriorityEnabled =
      payload.examPriorityEnabled ?? previousExamPriorityEnabled;
    const nextInstructorPreferenceEnabled =
      payload.instructorPreferenceEnabled ?? previousInstructorPreferenceEnabled;
    const nextStudentNotesEnabled =
      payload.studentNotesEnabled ?? previousStudentNotesEnabled;
    const nextAutoCheckinEnabled = payload.autoCheckinEnabled ?? previousAutoCheckinEnabled;
    const nextVehiclesEnabled = payload.vehiclesEnabled ?? previousVehiclesEnabled;
    const nextDefaultLicenseCategory =
      payload.defaultLicenseCategory ??
      (typeof limits.defaultLicenseCategory === "string" ? limits.defaultLicenseCategory : "B");
    const nextDefaultTransmission =
      payload.defaultTransmission ??
      (typeof limits.defaultTransmission === "string" ? limits.defaultTransmission : "manual");
    // REG-424 — license-path mode + detection of the student_choice → fixed_default
    // switch (used to backfill existing gate-pending students after persisting).
    const previousLicensePathMode =
      limits.licensePathMode === "fixed_default" ? "fixed_default" : "student_choice";
    const nextLicensePathMode = payload.licensePathMode ?? previousLicensePathMode;
    // Interruttore «Luoghi diversi per tipo di patente». Finché nessuno lo
    // tocca la chiave non esiste e lo stato si deduce dai luoghi (vedi
    // `isLocationsByLicenseEnabled`): qui si scrive solo quando arriva una
    // scelta esplicita, così non si fissa un default alle spalle di nessuno.
    const nextLocationsByLicense =
      payload.locationsByLicense ??
      (typeof limits.locationsByLicense === "boolean" ? limits.locationsByLicense : undefined);
    // REG-705: si scrive solo quello che arriva, il resto resta com'è.
    const nextLocationAvailability = {
      ...(payload.availabilityByLocation !== undefined
        ? { availabilityByLocation: payload.availabilityByLocation }
        : {}),
      ...(payload.locationChangeBufferEnabled !== undefined
        ? { locationChangeBufferEnabled: payload.locationChangeBufferEnabled }
        : {}),
      ...(payload.locationChangeBufferMinutes !== undefined
        ? {
            locationChangeBufferMinutes: normalizeLocationChangeBufferMinutes(
              payload.locationChangeBufferMinutes,
            ),
          }
        : {}),
    };
    const switchedToFixedDefault =
      previousLicensePathMode !== "fixed_default" && nextLicensePathMode === "fixed_default";
    // Single global follow-car flag. Prefer the new flag; else derive from the
    // legacy per-category payload (any moto on → global on); else keep current.
    const nextFollowCarMotoEnabled =
      payload.followCarMotoEnabled ??
      (payload.followCarRules !== undefined
        ? readFollowCarMotoEnabled({ followCarRules: payload.followCarRules })
        : readFollowCarMotoEnabled(limits));
    // Keep the legacy map in sync (all-moto-on / off) for any raw reader.
    const nextFollowCarRules = followCarRulesForEnabled(nextFollowCarMotoEnabled);
    const nextGroupLessonsEnabled =
      payload.groupLessonsEnabled ?? limits.groupLessonsEnabled === true;
    const nextGroupLessonsDiscoveryEnabled =
      payload.groupLessonsDiscoveryEnabled ?? limits.groupLessonsDiscoveryEnabled !== false;
    const nextMotoGroupExactCategoryOnly =
      payload.motoGroupExactCategoryOnly ?? limits.motoGroupExactCategoryOnly === true;
    const nextQuizEnabled = payload.quizEnabled ?? previousQuizEnabled;
    const nextStudentCancellationEnabled = payload.studentCancellationEnabled ?? previousStudentCancellationEnabled;
    const nextVoiceFeatureEnabled = previousVoiceFeatureEnabled;
    const nextVoiceProvisioningStatus = previousVoiceProvisioningStatus;
    const nextVoiceLineRef = previousVoiceLineRef;
    const nextVoiceDisplayNumber = previousVoiceDisplayNumber;
    const nextVoiceAssistantEnabled = nextVoiceFeatureEnabled
      ? payload.voiceAssistantEnabled ?? previousVoiceAssistantEnabled
      : false;
    const nextVoiceBookingEnabled = nextVoiceFeatureEnabled
      ? payload.voiceBookingEnabled ?? previousVoiceBookingEnabled
      : false;
    const nextVoiceLegalGreetingEnabled = nextVoiceFeatureEnabled
      ? (payload.voiceLegalGreetingEnabled ?? previousVoiceLegalGreetingEnabled)
      : DEFAULT_VOICE_LEGAL_GREETING_ENABLED;
    const nextVoiceOfficeHours = nextVoiceFeatureEnabled
      ? payload.voiceOfficeHours ??
        (previousVoiceOfficeHours.success
          ? previousVoiceOfficeHours.data
          : DEFAULT_VOICE_OFFICE_HOURS)
      : null;
    const nextVoiceHandoffPhone = nextVoiceFeatureEnabled
      ? payload.voiceHandoffPhone !== undefined
        ? payload.voiceHandoffPhone
        : previousVoiceHandoffPhone
      : null;
    const nextVoiceHandoffDuringCallEnabled = nextVoiceFeatureEnabled
      ? payload.voiceHandoffDuringCallEnabled ?? previousVoiceHandoffDuringCallEnabled
      : false;
    const nextVoiceHandoffDuringCallInstructions = nextVoiceFeatureEnabled
      ? payload.voiceHandoffDuringCallInstructions ?? previousVoiceHandoffDuringCallInstructions
      : "";
    const nextVoiceRecordingEnabled = nextVoiceFeatureEnabled
      ? payload.voiceRecordingEnabled ?? previousVoiceRecordingEnabled
      : DEFAULT_VOICE_RECORDING_ENABLED;
    const nextVoiceTranscriptionEnabled = nextVoiceFeatureEnabled
      ? payload.voiceTranscriptionEnabled ?? previousVoiceTranscriptionEnabled
      : DEFAULT_VOICE_TRANSCRIPTION_ENABLED;
    const nextVoiceInstructions = nextVoiceFeatureEnabled
      ? payload.voiceInstructions ?? previousVoiceInstructions
      : "";
    const nextVoiceAllowedActions = nextVoiceFeatureEnabled
      ? payload.voiceAllowedActions ?? previousVoiceAllowedActions
      : [...DEFAULT_VOICE_ALLOWED_ACTIONS];
    const nextVoiceAssistantVoice = nextVoiceFeatureEnabled
      ? payload.voiceAssistantVoice ?? previousVoiceAssistantVoice
      : "coral";
    const nextVoiceCustomGreeting = nextVoiceFeatureEnabled
      ? (payload.voiceCustomGreeting !== undefined ? payload.voiceCustomGreeting : previousVoiceCustomGreeting)
      : null;

    if (nextAutoPaymentsEnabled) {
      const stripe = await isAutoscuolaStripeConnectReady({
        companyId: membership.companyId,
      });
      if (!stripe.ready) {
        throw new Error(
          "Completa onboarding Stripe (termini, IBAN, P.IVA e documenti) prima di attivare i pagamenti automatici.",
        );
      }
    }

    if (nextLessonRequiredTypesEnabled && !nextLessonRequiredTypes.length) {
      throw new Error("Seleziona almeno un tipo guida obbligatorio.");
    }
    if (
      (nextAppBookingActors === "instructors" || nextAppBookingActors === "both") &&
      !nextInstructorBookingMode
    ) {
      throw new Error("Seleziona la modalità prenotazione istruttore.");
    }

    if (payload.voiceAssistantEnabled !== undefined && !nextVoiceFeatureEnabled) {
      throw new Error("Feature segretaria AI non abilitata dal backoffice.");
    }
    // Validate voice settings only when explicitly changing voice-related fields,
    // so that saving booking/reminder settings doesn't fail due to voice state.
    const isChangingVoiceSettings =
      payload.voiceAssistantEnabled !== undefined ||
      payload.voiceBookingEnabled !== undefined ||
      payload.voiceOfficeHours !== undefined ||
      payload.voiceHandoffPhone !== undefined ||
      payload.voiceAllowedActions !== undefined ||
      payload.voiceAssistantVoice !== undefined ||
      payload.voiceInstructions !== undefined ||
      payload.voiceLegalGreetingEnabled !== undefined ||
      payload.voiceRecordingEnabled !== undefined ||
      payload.voiceTranscriptionEnabled !== undefined ||
      payload.voiceCustomGreeting !== undefined;
    if (isChangingVoiceSettings && nextVoiceFeatureEnabled && nextVoiceAssistantEnabled) {
      if (!nextVoiceLineRef || nextVoiceProvisioningStatus !== "ready") {
        throw new Error(
          "Linea voce non pronta. Contatta Reglo backoffice per completare provisioning.",
        );
      }
      if (!nextVoiceHandoffPhone) {
        throw new Error("Inserisci il numero handoff segreteria.");
      }
      if (!nextVoiceOfficeHours) {
        throw new Error("Configura gli orari segreteria voce.");
      }
      if (!nextVoiceAllowedActions.length) {
        throw new Error("Seleziona almeno un'azione consentita per la voce.");
      }
      if (nextVoiceBookingEnabled && !nextVoiceAllowedActions.includes("booking")) {
        throw new Error("Per abilitare booking voce devi includere l'azione booking.");
      }
    }

    const nextLimits = {
      ...limits,
      availabilityWeeks: payload.availabilityWeeks ?? previousAvailabilityWeeks,
      bookingMinStartDate: payload.bookingMinStartDate !== undefined
        ? payload.bookingMinStartDate
        : (typeof limits.bookingMinStartDate === "string" ? limits.bookingMinStartDate : null),
      studentReminderMinutes:
        payload.studentReminderMinutes ?? previousStudentReminderMinutes,
      studentReminderMorningEnabled:
        payload.studentReminderMorningEnabled ?? (limits.studentReminderMorningEnabled === true),
      studentReminderMorningTime:
        payload.studentReminderMorningTime ?? (typeof limits.studentReminderMorningTime === "string" ? limits.studentReminderMorningTime : "08:00"),
      studentReminderDayBeforeEnabled:
        payload.studentReminderDayBeforeEnabled ?? (limits.studentReminderDayBeforeEnabled === true),
      studentReminderDayBeforeTime:
        payload.studentReminderDayBeforeTime ?? (typeof limits.studentReminderDayBeforeTime === "string" ? limits.studentReminderDayBeforeTime : "19:00"),
      studentReminderTwoDaysBeforeEnabled:
        payload.studentReminderTwoDaysBeforeEnabled ?? (limits.studentReminderTwoDaysBeforeEnabled === true),
      studentReminderTwoDaysBeforeTime:
        payload.studentReminderTwoDaysBeforeTime ?? (typeof limits.studentReminderTwoDaysBeforeTime === "string" ? limits.studentReminderTwoDaysBeforeTime : "19:00"),
      studentCreationNoticeEnabled:
        payload.studentCreationNoticeEnabled ?? (limits.studentCreationNoticeEnabled === true),
      instructorBookingNoticeEnabled:
        payload.instructorBookingNoticeEnabled ?? (limits.instructorBookingNoticeEnabled === true),
      // REG-767: le righe passate sovrascrivono, le altre restano (o ereditano).
      channelsByMessage: payload.channelsByMessage
        ? {
            ...((limits.channelsByMessage && typeof limits.channelsByMessage === "object"
              ? limits.channelsByMessage
              : {}) as Record<string, string[]>),
            ...Object.fromEntries(
              Object.entries(payload.channelsByMessage).map(([key, list]) => [
                key,
                normalizeChannelList(list ?? []),
              ]),
            ),
          }
        : (limits.channelsByMessage as Record<string, string[]> | undefined),
      // Vuoto = torna al default: si salva null invece di una stringa vuota.
      studentWelcomeWhatsappTemplate:
        payload.studentWelcomeWhatsappTemplate !== undefined
          ? payload.studentWelcomeWhatsappTemplate?.trim() || null
          : typeof limits.studentWelcomeWhatsappTemplate === "string"
            ? limits.studentWelcomeWhatsappTemplate
            : null,
      instructorReminderMinutes:
        payload.instructorReminderMinutes ?? previousInstructorReminderMinutes,
      instructorReminderEnabled:
        payload.instructorReminderEnabled ?? (limits.instructorReminderEnabled !== false),
      slotFillChannels: payload.slotFillChannels ?? previousSlotFillChannels,
      studentReminderChannels:
        payload.studentReminderChannels ?? previousStudentReminderChannels,
      instructorReminderChannels:
        payload.instructorReminderChannels ?? previousInstructorReminderChannels,
      autoPaymentsEnabled: nextAutoPaymentsEnabled,
      lessonCreditFlowEnabled: nextLessonCreditFlowEnabled,
      lessonCreditsRequired: nextLessonCreditsRequired,
      lessonPrice30: nextLessonPrice30,
      lessonPrice60: nextLessonPrice60,
      penaltyCutoffHoursPreset: nextPenaltyCutoffHoursPreset,
      penaltyPercentPreset: nextPenaltyPercentPreset,
      paymentNotificationChannels: nextPaymentNotificationChannels,
      ficVatTypeId: nextFicVatTypeId,
      ficPaymentMethodId: nextFicPaymentMethodId,
      lessonPolicyEnabled: nextLessonPolicyEnabled,
      lessonRequiredTypesEnabled: nextLessonRequiredTypesEnabled,
      lessonRequiredTypes: nextLessonRequiredTypes,
      lessonTypeConstraints: nextLessonTypeConstraints,
      bookingSlotDurations: nextBookingSlotDurations,
      roundedHoursOnly: payload.roundedHoursOnly ?? (limits.roundedHoursOnly === true),
      appBookingActors: nextAppBookingActors,
      appBookingActorsByPath: nextAppBookingActorsByPath,
      ...(nextStudentBookingExceptions
        ? { studentBookingExceptions: nextStudentBookingExceptions }
        : {}),
      studentBookingExceptionsByPath: nextStudentBookingExceptionsByPath,
      instructorBookingMode: nextInstructorBookingMode,
      swapEnabled: nextSwapEnabled,
      swapNotifyMode: nextSwapNotifyMode,
      bookingCutoffEnabled: nextBookingCutoffEnabled,
      bookingCutoffTime: nextBookingCutoffTime,
      lessonBufferEnabled: nextLessonBufferEnabled,
      lessonBufferMinutes: nextLessonBufferMinutes,
      emptySlotNotificationEnabled: nextEmptySlotNotificationEnabled,
      emptySlotNotificationTarget: nextEmptySlotNotificationTarget,
      emptySlotNotificationTimes: nextEmptySlotNotificationTimes,
      weeklyBookingLimitEnabled: nextWeeklyBookingLimitEnabled,
      weeklyBookingLimit: nextWeeklyBookingLimit,
      weeklyBookingLimitMinutes:
        payload.weeklyBookingLimitMinutes ??
        parseWeeklyLimitMinutes(limits.weeklyBookingLimitMinutes) ??
        DEFAULT_WEEKLY_LIMIT_MINUTES,
      weeklyLimitCountsGroupLessons:
        payload.weeklyLimitCountsGroupLessons ?? weeklyLimitCountsGroupLessons(limits),
      autoBookingBlockEnabled: nextAutoBookingBlockEnabled,
      autoBookingBlockThreshold: nextAutoBookingBlockThreshold,
      autoBookingBlockThresholdMinutes:
        payload.autoBookingBlockThresholdMinutes ??
        parseBlockThresholdMinutes(limits.autoBookingBlockThresholdMinutes) ??
        nextAutoBookingBlockThreshold * 60,
      examPriorityEnabled: nextExamPriorityEnabled,
      examPriorityDaysBeforeExam:
        payload.examPriorityDaysBeforeExam ?? (typeof limits.examPriorityDaysBeforeExam === "number" ? limits.examPriorityDaysBeforeExam : 14),
      examPriorityBlockNonExam:
        payload.examPriorityBlockNonExam ?? (limits.examPriorityBlockNonExam === true),
      examPriorityPausedUntil:
        payload.examPriorityPausedUntil !== undefined
          ? payload.examPriorityPausedUntil
          : typeof limits.examPriorityPausedUntil === "string"
            ? limits.examPriorityPausedUntil
            : null,
      restrictedTimeRangeEnabled:
        payload.restrictedTimeRangeEnabled ?? (limits.restrictedTimeRangeEnabled === true),
      restrictedTimeRangeStart:
        payload.restrictedTimeRangeStart ?? (typeof limits.restrictedTimeRangeStart === "string" ? limits.restrictedTimeRangeStart : "08:00"),
      restrictedTimeRangeEnd:
        payload.restrictedTimeRangeEnd ?? (typeof limits.restrictedTimeRangeEnd === "string" ? limits.restrictedTimeRangeEnd : "13:00"),
      instructorPreferenceEnabled: nextInstructorPreferenceEnabled,
      voiceFeatureEnabled: nextVoiceFeatureEnabled,
      voiceProvisioningStatus: nextVoiceProvisioningStatus,
      voiceLineRef: nextVoiceLineRef,
      voiceDisplayNumber: nextVoiceDisplayNumber,
      voiceAssistantEnabled: nextVoiceAssistantEnabled,
      voiceBookingEnabled: nextVoiceBookingEnabled,
      voiceLanguage: DEFAULT_VOICE_LANGUAGE,
      voiceLegalGreetingEnabled: nextVoiceLegalGreetingEnabled,
      voiceOfficeHours: nextVoiceOfficeHours,
      voiceHandoffPhone: nextVoiceHandoffPhone,
      voiceHandoffDuringCallEnabled: nextVoiceHandoffDuringCallEnabled,
      voiceHandoffDuringCallInstructions: nextVoiceHandoffDuringCallInstructions,
      voiceFallbackMode: DEFAULT_VOICE_FALLBACK_MODE,
      voiceRecordingEnabled: nextVoiceRecordingEnabled,
      voiceTranscriptionEnabled: nextVoiceTranscriptionEnabled,
      voiceRetentionDays: DEFAULT_VOICE_RETENTION_DAYS,
      voiceInstructions: nextVoiceInstructions,
      voiceAllowedActions: nextVoiceAllowedActions,
      voiceAssistantVoice: nextVoiceAssistantVoice,
      voiceCustomGreeting: nextVoiceCustomGreeting,
      studentNotesEnabled: nextStudentNotesEnabled,
      autoCheckinEnabled: nextAutoCheckinEnabled,
      vehiclesEnabled: nextVehiclesEnabled,
      nationalHolidaysEnabled:
        payload.nationalHolidaysEnabled ?? (limits.nationalHolidaysEnabled === true),
      nationalHolidaysDisabled:
        payload.nationalHolidaysDisabled ?? parseNationalHolidaySettings(limits).disabled,
      defaultLicenseCategory: nextDefaultLicenseCategory,
      defaultTransmission: nextDefaultTransmission,
      licensePathMode: nextLicensePathMode,
      ...(nextLocationsByLicense !== undefined
        ? { locationsByLicense: nextLocationsByLicense }
        : {}),
      ...nextLocationAvailability,
      followCarMotoEnabled: nextFollowCarMotoEnabled,
      followCarRules: nextFollowCarRules,
      groupLessonsEnabled: nextGroupLessonsEnabled,
      groupLessonsDiscoveryEnabled: nextGroupLessonsDiscoveryEnabled,
      motoGroupExactCategoryOnly: nextMotoGroupExactCategoryOnly,
      quizEnabled: nextQuizEnabled,
      studentCancellationEnabled: nextStudentCancellationEnabled,
      agendaColorCriterion:
        payload.agendaColorCriterion ?? asAgendaColorCriterion(limits.agendaColorCriterion),
      agendaColorOverrides: asAgendaColorOverrides(
        payload.agendaColorOverrides ?? limits.agendaColorOverrides,
      ),
      agendaColorExceptions: asAgendaColorExceptions(
        payload.agendaColorExceptions ?? limits.agendaColorExceptions,
      ),
      ...automaticMarkerLimits(payload, limits),
      cancelledLessonBlocks:
        payload.cancelledLessonBlocks ?? limits.cancelledLessonBlocks === true,
      agendaShowVehicle: payload.agendaShowVehicle ?? limits.agendaShowVehicle === true,
      agendaShowLicense: payload.agendaShowLicense ?? limits.agendaShowLicense !== false,
      roadCustomMarkers: payload.roadCustomMarkers ?? parseRoadCustomMarkers(limits.roadCustomMarkers),
      roadPlanEnabled: payload.roadPlanEnabled ?? limits.roadPlanEnabled !== false,
      roadPlanAlertsEnabled: payload.roadPlanAlertsEnabled ?? limits.roadPlanAlertsEnabled !== false,
      roadEarlyKeepDuration: payload.roadEarlyKeepDuration ?? limits.roadEarlyKeepDuration === true,
      studentNameOrder: asStudentNameOrder(
        payload.studentNameOrder ?? limits.studentNameOrder,
      ),
      agendaInstructorOrder: asAgendaInstructorOrder(
        payload.agendaInstructorOrder ?? limits.agendaInstructorOrder,
      ),
    };

    if (service) {
      await prisma.companyService.update({
        where: { id: service.id },
        data: { limits: nextLimits },
      });
    } else {
      await prisma.companyService.create({
        data: {
          companyId: membership.companyId,
          serviceKey: "AUTOSCUOLE",
          status: "ACTIVE",
          limits: nextLimits,
        },
      });
    }

    // REG-424 — switching student_choice → fixed_default: seed the school default
    // onto the self-registered students still waiting to pick (licenseCategory
    // null), so no stale mobile gate lingers and they can book right away. New
    // self-registrations get the default seeded at signup (student-register).
    if (switchedToFixedDefault) {
      // REG-458 — e' l'unica scrittura MASSIVA del percorso patente, quindi non
      // passa da `updateOpenPath` (che lavora su un allievo per volta): scrive
      // allievi e percorsi aperti con gli stessi valori, nella stessa
      // transazione. Chi non ha ancora una riga di percorso (allievo nato dopo
      // la migrazione) se la vedra' creare da `ensureActivePath` alla prima
      // operazione che ne ha bisogno, gia' con questi valori addosso.
      const targets = await prisma.companyMember.findMany({
        where: {
          companyId: membership.companyId,
          autoscuolaRole: "STUDENT",
          selfRegistered: true,
          licenseCategory: null,
        },
        select: { userId: true },
      });
      if (targets.length) {
        const studentIds = targets.map((t) => t.userId);
        await prisma.$transaction(async (tx) => {
          await tx.companyMember.updateMany({
            where: {
              companyId: membership.companyId,
              userId: { in: studentIds },
              autoscuolaRole: "STUDENT",
            },
            data: {
              licenseCategory: nextDefaultLicenseCategory,
              transmission: nextDefaultTransmission,
            },
          });
          await tx.autoscuolaLicensePath.updateMany({
            where: {
              companyId: membership.companyId,
              studentId: { in: studentIds },
              status: "active",
            },
            data: {
              licenseCategory: nextDefaultLicenseCategory,
              transmission: nextDefaultTransmission,
            },
          });
        });
      }
    }

    // Festività nazionali: materializza/riallinea le righe AutoscuolaHoliday
    // del preset quando il payload tocca quei campi.
    if (
      payload.nationalHolidaysEnabled !== undefined ||
      payload.nationalHolidaysDisabled !== undefined
    ) {
      await syncCompanyNationalHolidays({
        prisma,
        companyId: membership.companyId,
        limits: nextLimits as Record<string, unknown>,
      });
    }

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [
        AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
        AUTOSCUOLE_CACHE_SEGMENTS.PAYMENTS,
        AUTOSCUOLE_CACHE_SEGMENTS.SETTINGS,
      ],
    });

    return {
      success: true,
      data: {
        availabilityWeeks: nextLimits.availabilityWeeks,
        bookingMinStartDate: nextLimits.bookingMinStartDate ?? null,
        studentReminderMinutes: nextLimits.studentReminderMinutes,
        studentReminderMorningEnabled: nextLimits.studentReminderMorningEnabled,
        studentReminderMorningTime: nextLimits.studentReminderMorningTime,
        studentReminderDayBeforeEnabled: nextLimits.studentReminderDayBeforeEnabled,
        studentReminderDayBeforeTime: nextLimits.studentReminderDayBeforeTime,
        studentReminderTwoDaysBeforeEnabled: nextLimits.studentReminderTwoDaysBeforeEnabled,
        studentReminderTwoDaysBeforeTime: nextLimits.studentReminderTwoDaysBeforeTime,
        studentCreationNoticeEnabled: nextLimits.studentCreationNoticeEnabled,
        studentWelcomeWhatsappTemplate: resolveWelcomeTemplate(
          nextLimits.studentWelcomeWhatsappTemplate,
        ),
        messageChannels: messageChannelsForSettings(nextLimits as Record<string, unknown>),
        instructorReminderMinutes: nextLimits.instructorReminderMinutes,
        instructorReminderEnabled: nextLimits.instructorReminderEnabled,
        slotFillChannels: nextLimits.slotFillChannels,
        studentReminderChannels: nextLimits.studentReminderChannels,
        instructorReminderChannels: nextLimits.instructorReminderChannels,
        autoPaymentsEnabled: nextLimits.autoPaymentsEnabled,
        lessonCreditFlowEnabled: nextLimits.lessonCreditFlowEnabled,
        lessonPrice30: nextLimits.lessonPrice30,
        lessonPrice60: nextLimits.lessonPrice60,
        penaltyCutoffHoursPreset: nextLimits.penaltyCutoffHoursPreset,
        penaltyPercentPreset: nextLimits.penaltyPercentPreset,
        paymentNotificationChannels: nextLimits.paymentNotificationChannels,
        ficVatTypeId: nextLimits.ficVatTypeId,
        ficPaymentMethodId: nextLimits.ficPaymentMethodId,
        lessonPolicyEnabled: nextLimits.lessonPolicyEnabled,
        lessonRequiredTypesEnabled: nextLimits.lessonRequiredTypesEnabled,
        lessonRequiredTypes: nextLimits.lessonRequiredTypes,
        lessonTypeConstraints: nextLimits.lessonTypeConstraints,
        bookingSlotDurations: nextLimits.bookingSlotDurations,
        roundedHoursOnly: nextLimits.roundedHoursOnly,
        appBookingActors: nextLimits.appBookingActors,
        appBookingActorsByPath: nextLimits.appBookingActorsByPath,
        studentBookingExceptions:
          nextStudentBookingExceptions ?? LEGACY_INSTRUCTORS_EXCEPTIONS,
        studentBookingExceptionsByPath: nextStudentBookingExceptionsByPath,
        instructorBookingMode: nextLimits.instructorBookingMode,
        swapEnabled: nextLimits.swapEnabled,
        swapNotifyMode: nextLimits.swapNotifyMode,
        bookingCutoffEnabled: nextLimits.bookingCutoffEnabled,
        bookingCutoffTime: nextLimits.bookingCutoffTime,
        lessonBufferEnabled: nextLimits.lessonBufferEnabled,
        lessonBufferMinutes: nextLimits.lessonBufferMinutes,
        ...readLocationAvailabilitySettings(nextLimits),
        emptySlotNotificationEnabled: nextLimits.emptySlotNotificationEnabled,
        emptySlotNotificationTarget: nextLimits.emptySlotNotificationTarget,
        emptySlotNotificationTimes: nextLimits.emptySlotNotificationTimes,
        weeklyBookingLimitEnabled: nextLimits.weeklyBookingLimitEnabled,
        weeklyBookingLimit: nextLimits.weeklyBookingLimit,
        weeklyBookingLimitUnit: readCountUnit(nextLimits),
        weeklyBookingLimitMinutes: nextLimits.weeklyBookingLimitMinutes,
        weeklyLimitCountsGroupLessons: nextLimits.weeklyLimitCountsGroupLessons,
        autoBookingBlockEnabled: nextLimits.autoBookingBlockEnabled,
        autoBookingBlockThreshold: nextLimits.autoBookingBlockThreshold,
        autoBookingBlockThresholdMinutes: nextLimits.autoBookingBlockThresholdMinutes,
        examPriorityEnabled: nextLimits.examPriorityEnabled,
        examPriorityDaysBeforeExam: nextLimits.examPriorityDaysBeforeExam,
        examPriorityBlockNonExam: nextLimits.examPriorityBlockNonExam,
        examPriorityPausedUntil: nextLimits.examPriorityPausedUntil,
        restrictedTimeRangeEnabled: nextLimits.restrictedTimeRangeEnabled,
        restrictedTimeRangeStart: nextLimits.restrictedTimeRangeStart,
        restrictedTimeRangeEnd: nextLimits.restrictedTimeRangeEnd,
        instructorPreferenceEnabled: nextLimits.instructorPreferenceEnabled,
        studentNotesEnabled: nextLimits.studentNotesEnabled,
        autoCheckinEnabled: nextLimits.autoCheckinEnabled,
        voiceFeatureEnabled: nextLimits.voiceFeatureEnabled,
        voiceProvisioningStatus: nextLimits.voiceProvisioningStatus,
        voiceLineRef: nextLimits.voiceLineRef,
        voiceDisplayNumber: nextLimits.voiceDisplayNumber,
        voiceAssistantEnabled: nextLimits.voiceAssistantEnabled,
        voiceBookingEnabled: nextLimits.voiceBookingEnabled,
        voiceLanguage: nextLimits.voiceLanguage,
        voiceLegalGreetingEnabled: nextLimits.voiceLegalGreetingEnabled,
        voiceOfficeHours: nextLimits.voiceOfficeHours,
        voiceHandoffPhone: nextLimits.voiceHandoffPhone,
        voiceHandoffDuringCallEnabled: nextLimits.voiceHandoffDuringCallEnabled,
        voiceHandoffDuringCallInstructions: nextLimits.voiceHandoffDuringCallInstructions,
        voiceFallbackMode: nextLimits.voiceFallbackMode,
        voiceRecordingEnabled: nextLimits.voiceRecordingEnabled,
        voiceTranscriptionEnabled: nextLimits.voiceTranscriptionEnabled,
        voiceRetentionDays: nextLimits.voiceRetentionDays,
        voiceInstructions: nextLimits.voiceInstructions,
        voiceAllowedActions: nextLimits.voiceAllowedActions,
        voiceAssistantVoice: nextLimits.voiceAssistantVoice,
        voiceCustomGreeting: nextLimits.voiceCustomGreeting,
        vehiclesEnabled: nextVehiclesEnabled,
        nationalHolidaysEnabled: nextLimits.nationalHolidaysEnabled,
        nationalHolidaysDisabled: nextLimits.nationalHolidaysDisabled,
        groupLessonsEnabled: nextGroupLessonsEnabled,
        groupLessonsDiscoveryEnabled: nextGroupLessonsDiscoveryEnabled,
      motoGroupExactCategoryOnly: nextMotoGroupExactCategoryOnly,
        quizEnabled: nextQuizEnabled,
        studentCancellationEnabled: nextStudentCancellationEnabled,
        agendaColorCriterion: nextLimits.agendaColorCriterion,
        agendaColorOverrides: nextLimits.agendaColorOverrides,
        agendaColorExceptions: nextLimits.agendaColorExceptions,
        automaticLessonMarker: nextLimits.automaticLessonMarker,
        automaticLessonMarkerColor: nextLimits.automaticLessonMarkerColor,
        cancelledLessonBlocks: nextLimits.cancelledLessonBlocks,
        agendaShowVehicle: nextLimits.agendaShowVehicle,
        agendaShowLicense: nextLimits.agendaShowLicense,
        agendaInstructorOrder: nextLimits.agendaInstructorOrder,
        studentNameOrder: nextLimits.studentNameOrder,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Colori agenda (pannello "Aspetto") — action SCOPED e gestibile anche dagli
// ISTRUTTORI (non solo titolari). Scrive ESCLUSIVAMENTE i setting di resa
// dell'agenda (campi agendaColor*, contrassegno automatiche, guide annullate,
// veicolo nei blocchi) nel JSON limits: nessun setting sensibile (pagamenti/voce/booking) è
// raggiungibile da qui, così allargare il permesso resta sicuro.
// ---------------------------------------------------------------------------
const AGENDA_COLOR_HEX = /^#[0-9a-fA-F]{6}$/;

const agendaColorPatchSchema = z
  .object({
    agendaColorCriterion: z.enum(AGENDA_COLOR_CRITERIA).optional(),
    agendaColorOverrides: z
      .object({
        durata: z.record(z.string(), z.string().regex(AGENDA_COLOR_HEX)).optional(),
        patente: z.record(z.string(), z.string().regex(AGENDA_COLOR_HEX)).optional(),
        eccezioni: z.record(z.string(), z.string().regex(AGENDA_COLOR_HEX)).optional(),
      })
      .optional(),
    agendaColorExceptions: z.record(z.string(), z.boolean()).optional(),
    automaticLessonMarker: z.boolean().optional(),
    automaticLessonMarkerColor: z.string().regex(AGENDA_COLOR_HEX).nullable().optional(),
    cancelledLessonBlocks: z.boolean().optional(),
    agendaShowVehicle: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "Nessun campo da aggiornare.",
  });

// Staff dell'autoscuola (titolare O istruttore), non gli allievi.
const canManageAgendaColors = (role: string, autoscuolaRole: string | null) =>
  role === "admin" || isOwner(autoscuolaRole) || isInstructor(autoscuolaRole);

export async function updateAgendaColorSettings(
  input: z.infer<typeof agendaColorPatchSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageAgendaColors(membership.role, membership.autoscuolaRole)) {
      throw new Error("Operazione non consentita.");
    }

    const payload = agendaColorPatchSchema.parse(input);

    const service = await prisma.companyService.findFirst({
      where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
    });
    const limits = (service?.limits ?? {}) as Record<string, unknown>;

    const nextLimits = {
      ...limits,
      agendaColorCriterion: asAgendaColorCriterion(
        payload.agendaColorCriterion ?? limits.agendaColorCriterion,
      ),
      agendaColorOverrides: asAgendaColorOverrides(
        payload.agendaColorOverrides ?? limits.agendaColorOverrides,
      ),
      agendaColorExceptions: asAgendaColorExceptions(
        payload.agendaColorExceptions ?? limits.agendaColorExceptions,
      ),
      ...automaticMarkerLimits(payload, limits),
      cancelledLessonBlocks:
        payload.cancelledLessonBlocks ?? limits.cancelledLessonBlocks === true,
      agendaShowVehicle: payload.agendaShowVehicle ?? limits.agendaShowVehicle === true,
    };

    if (service) {
      await prisma.companyService.update({
        where: { id: service.id },
        data: { limits: nextLimits },
      });
    } else {
      await prisma.companyService.create({
        data: {
          companyId: membership.companyId,
          serviceKey: "AUTOSCUOLE",
          status: "ACTIVE",
          limits: nextLimits,
        },
      });
    }

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA, AUTOSCUOLE_CACHE_SEGMENTS.SETTINGS],
    });

    return { success: true, data: await resolveAutoscuolaSettingsData(nextLimits) };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function triggerEmptySlotNotification() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageSettings(membership.role, membership.autoscuolaRole)) {
      throw new Error("Operazione non consentita.");
    }

    const { processEmptySlotNotifications } = await import(
      "@/lib/autoscuole/communications"
    );
    const result = await processEmptySlotNotifications({
      prisma,
      companyId: membership.companyId,
    });

    return { success: true, data: { notified: result.notified } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Student-phase + quiz-seats runtime actions (Phase 3)
// ---------------------------------------------------------------------------

type QuizSeatsContext = {
  companyId: string;
  phasesEnabled: ("TEORIA" | "PRATICA")[];
  quizSeats: number;
  autoAssignQuizOnSignup: boolean;
  /** REG-815: fase di partenza di chi si registra dall'app. */
  signupStartPhase: SignupStartPhase;
  used: number;
  available: number;
};

async function loadQuizSeatsContext(companyId: string): Promise<QuizSeatsContext> {
  const service = await prisma.companyService.findFirst({
    where: { companyId, serviceKey: "AUTOSCUOLE" },
    select: { limits: true },
  });
  const limits = (service?.limits ?? {}) as Record<string, unknown>;

  const phasesEnabledRaw = Array.isArray(limits.phasesEnabled)
    ? limits.phasesEnabled
    : ["PRATICA"];
  const phasesEnabled = phasesEnabledRaw.filter(
    (p): p is "TEORIA" | "PRATICA" => p === "TEORIA" || p === "PRATICA",
  );

  const quizSeats =
    typeof limits.quizSeats === "number" && Number.isFinite(limits.quizSeats)
      ? Math.max(0, Math.floor(limits.quizSeats as number))
      : 0;

  // REG-815: il vecchio interruttore è derivato dalla fase di partenza.
  const signupStartPhase = resolveSignupStartPhase(limits);
  const autoAssignQuizOnSignup = autoAssignFor(signupStartPhase);

  const used = await prisma.companyMember.count({
    where: {
      companyId,
      role: "member",
      quizSeatGrantedAt: { not: null },
    },
  });

  return {
    companyId,
    phasesEnabled,
    quizSeats,
    autoAssignQuizOnSignup,
    signupStartPhase,
    used,
    available: Math.max(0, quizSeats - used),
  };
}

/**
 * Returns the live quiz-seats usage for the owner's web dashboard.
 *   { quizSeats, used, available, phasesEnabled, autoAssignQuizOnSignup }
 */
export async function getQuizSeatsContext() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageSettings(membership.role, membership.autoscuolaRole)) {
      throw new Error("Operazione non consentita.");
    }
    const ctx = await loadQuizSeatsContext(membership.companyId);
    return {
      success: true as const,
      data: {
        quizSeats: ctx.quizSeats,
        used: ctx.used,
        available: ctx.available,
        phasesEnabled: ctx.phasesEnabled,
        autoAssignQuizOnSignup: ctx.autoAssignQuizOnSignup,
        signupStartPhase: ctx.signupStartPhase,
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const grantQuizSeatSchema = z.object({
  studentId: z.string().uuid(),
});

/**
 * Owner-only. Grants a quiz seat to a student in AWAITING and promotes them
 * to TEORIA. The seat is "burnt for life" once granted: it cannot be revoked
 * by this action.
 *
 * Guards (in order):
 *  - TEORIA must be one of the autoscuola's enabled phases
 *  - The student must currently be in AWAITING (PRATICA students cannot be
 *    granted a seat — that path is intentionally blocked)
 *  - The student must not already have a seat
 *  - Live seat counter must be strictly less than quizSeats
 */
export async function grantQuizSeat(input: z.infer<typeof grantQuizSeatSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageSettings(membership.role, membership.autoscuolaRole)) {
      throw new Error("Operazione non consentita.");
    }
    const payload = grantQuizSeatSchema.parse(input);

    const ctx = await loadQuizSeatsContext(membership.companyId);
    if (!ctx.phasesEnabled.includes("TEORIA")) {
      return {
        success: false as const,
        message: "La fase Teoria non è attiva per questa autoscuola.",
      };
    }
    if (ctx.available <= 0) {
      return {
        success: false as const,
        message: "Posti quiz esauriti. Contatta Reglo per acquistarne altri.",
      };
    }

    const student = await prisma.companyMember.findFirst({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      select: { studentPhase: true, quizSeatGrantedAt: true },
    });
    if (!student) {
      return { success: false as const, message: "Allievo non trovato." };
    }
    if (student.quizSeatGrantedAt) {
      return {
        success: false as const,
        message: "Questo allievo ha già una licenza quiz assegnata.",
      };
    }
    if (student.studentPhase !== "AWAITING") {
      return {
        success: false as const,
        message:
          "Puoi assegnare una licenza solo agli allievi in stato 'In attesa'.",
      };
    }

    const now = new Date();
    await prisma.companyMember.updateMany({
      where: {
        companyId: membership.companyId,
        userId: payload.studentId,
        autoscuolaRole: "STUDENT",
      },
      data: {
        quizSeatGrantedAt: now,
        studentPhase: "TEORIA",
        phaseClassifiedAt: now,
      },
    });

    // Celebratory push to the student — fire-and-forget (helper swallows errors).
    void notifyStudentPhaseChange({
      companyId: membership.companyId,
      studentUserId: payload.studentId,
      fromPhase: "AWAITING",
      toPhase: "TEORIA",
    });

    return {
      success: true as const,
      data: { studentPhase: "TEORIA" as const },
      message: "Licenza assegnata, allievo passato in TEORIA.",
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const setSignupStartPhaseSchema = z.object({
  phase: z.enum(SIGNUP_START_PHASES),
});

/**
 * REG-815 — fase di partenza di chi si registra dall'app (In attesa / Teoria /
 * Foglio rosa), in `CompanyService.limits.signupStartPhase`. Tiene allineato il
 * vecchio `autoAssignQuizOnSignup` (vero solo con Teoria).
 *
 * Passando a Teoria da un altro valore, come faceva l'interruttore: gli allievi
 * In attesa vengono promossi subito, dal più vecchio, finché ci sono posti quiz.
 * Passare a In attesa o a Foglio rosa non sposta nessuno.
 *
 * Serve la fase Teoria attiva: senza, chi si registra parte già in Foglio rosa.
 */
export async function setSignupStartPhase(
  input: z.infer<typeof setSignupStartPhaseSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!canManageSettings(membership.role, membership.autoscuolaRole)) {
      throw new Error("Operazione non consentita.");
    }
    const payload = setSignupStartPhaseSchema.parse(input);

    const ctx = await loadQuizSeatsContext(membership.companyId);
    if (!ctx.phasesEnabled.includes("TEORIA")) {
      return {
        success: false as const,
        message: "La fase Teoria non è attiva per questa autoscuola.",
      };
    }

    const service = await prisma.companyService.findFirst({
      where: {
        companyId: membership.companyId,
        serviceKey: "AUTOSCUOLE",
      },
      select: { id: true, limits: true },
    });
    if (!service) {
      return {
        success: false as const,
        message: "Servizio AUTOSCUOLE non configurato per questa autoscuola.",
      };
    }
    const previous = resolveSignupStartPhase(service.limits as Record<string, unknown> | null);
    const toTheory = payload.phase === "TEORIA" && previous !== "TEORIA";

    let promoted = 0;
    let promotedUserIds: string[] = [];

    await prisma.$transaction(async (tx) => {
      const currentLimits = (service.limits ?? {}) as Record<string, unknown>;
      await tx.companyService.update({
        where: { id: service.id },
        data: {
          limits: {
            ...currentLimits,
            signupStartPhase: payload.phase,
            autoAssignQuizOnSignup: autoAssignFor(payload.phase),
          } as Prisma.InputJsonValue,
        },
      });

      if (toTheory && ctx.available > 0) {
        // FIFO promotion: read the oldest AWAITING members, up to the
        // number of free seats, and grant them a seat + move to TEORIA.
        const candidates = await tx.companyMember.findMany({
          where: {
            companyId: membership.companyId,
            role: "member",
            autoscuolaRole: "STUDENT",
            studentPhase: "AWAITING",
          },
          orderBy: { createdAt: "asc" },
          take: ctx.available,
          select: { userId: true },
        });
        if (candidates.length > 0) {
          const now = new Date();
          await tx.companyMember.updateMany({
            where: {
              companyId: membership.companyId,
              userId: { in: candidates.map((c) => c.userId) },
            },
            data: {
              quizSeatGrantedAt: now,
              studentPhase: "TEORIA",
              phaseClassifiedAt: now,
            },
          });
          promoted = candidates.length;
          promotedUserIds = candidates.map((c) => c.userId);
        }
      }
    });

    // I limiti sono in cache (5 min): l'app deve leggere subito il valore nuovo.
    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.SETTINGS],
    });

    // Celebratory push for each promoted student — fire-and-forget.
    for (const promotedUserId of promotedUserIds) {
      void notifyStudentPhaseChange({
        companyId: membership.companyId,
        studentUserId: promotedUserId,
        fromPhase: "AWAITING",
        toPhase: "TEORIA",
      });
    }

    return {
      success: true as const,
      data: { phase: payload.phase, promoted },
      message:
        promoted > 0
          ? promoted === 1
            ? "Salvato. Un allievo in attesa è passato in Teoria."
            : `Salvato. ${promoted} allievi in attesa sono passati in Teoria.`
          : "Salvato.",
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}
