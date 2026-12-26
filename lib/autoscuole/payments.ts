import { Prisma } from "@prisma/client";
import Stripe from "stripe";

import { prisma as defaultPrisma } from "@/db/prisma";
import { sendDynamicEmail } from "@/email";
import { isUndeliverableEmail } from "@/lib/users/placeholder-email";
import { getFicConnection } from "@/lib/integrations/fatture-in-cloud";
import { sendAutoscuolaPushToUsers } from "@/lib/autoscuole/push";
// REG-604: punto di invio unico (i canali restano paymentNotificationChannels).
import { notifyAutoscuolaUser } from "@/lib/autoscuole/notify";
import { getAutoscuolaStripeDestinationAccountId } from "@/lib/autoscuole/stripe-connect";
import {
  creditCost,
  formatCredits,
  parseLessonCreditUnit,
  refundAmount,
  type LessonCreditUnit,
} from "@/lib/autoscuole/lesson-credit-unit";
import { generateAndUploadReceipt } from "@/lib/autoscuole/receipt";
import { isAnyExam } from "@/lib/autoscuole/exam-kind";

type PrismaClientLike = typeof defaultPrisma | Prisma.TransactionClient;

// REG-780: aggiunti 50 e 72 ore.
export const AUTOSCUOLA_PAYMENT_CUTOFF_PRESETS = [1, 2, 4, 6, 12, 24, 48, 50, 72] as const;
export const AUTOSCUOLA_PAYMENT_PENALTY_PRESETS = [25, 50, 75, 100] as const;
const DEFAULT_PAYMENT_CHANNELS = ["push", "email"] as const;

const MAX_PAYMENT_ATTEMPTS = 3;
const PAYMENT_RETRY_DELAYS_MINUTES = [4 * 60, 8 * 60];

const AUTOSCUOLA_TIMEZONE = "Europe/Rome";
const STRIPE_EPHEMERAL_API_VERSION = "2024-06-20";

type PaymentChannel = "push" | "email";

type AutoscuolaPaymentConfig = {
  enabled: boolean;
  lessonCreditFlowEnabled: boolean;
  lessonCreditsRequired: boolean;
  /** REG-783: crediti a guide o a minuti. */
  lessonCreditUnit: LessonCreditUnit;
  lessonPrice30: number;
  lessonPrice60: number;
  penaltyCutoffHours: (typeof AUTOSCUOLA_PAYMENT_CUTOFF_PRESETS)[number];
  penaltyPercent: (typeof AUTOSCUOLA_PAYMENT_PENALTY_PRESETS)[number];
  channels: PaymentChannel[];
  ficVatTypeId: string | null;
  ficPaymentMethodId: string | null;
};

type AppointmentPricingSnapshot = {
  paymentRequired: boolean;
  paymentStatus: string;
  priceAmount: Prisma.Decimal;
  penaltyAmount: Prisma.Decimal;
  penaltyCutoffAt: Date | null;
  paidAmount: Prisma.Decimal;
  invoiceStatus: string | null;
  creditApplied: boolean;
  /** REG-783: quanto ha consumato la guida e in che unità (null se non a credito). */
  creditAmount: number | null;
  creditUnit: LessonCreditUnit | null;
  manualPaymentStatus: "unpaid" | null;
};

export type LessonCreditLedgerReason =
  | "manual_grant"
  | "manual_revoke"
  | "booking_consume"
  | "cancel_refund"
  | "swap_refund"
  | "swap_consume"
  // REG-783: passaggio di unità (guide ↔ minuti) e ricalcolo al cambio di durata.
  | "unit_conversion"
  | "duration_change";

let stripeSingleton: Stripe | null = null;

const getStripe = () => {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY mancante.");
  }
  if (!stripeSingleton) {
    stripeSingleton = new Stripe(key);
  }
  return stripeSingleton;
};

/**
 * Email e nome del customer Stripe di un allievo. Gli allievi senza email vera
 * (segnaposto `@no-app.reglo.local` — consorzio o accesso col telefono) non
 * passano l'indirizzo finto a Stripe, che altrimenti lo userebbe per ricevute
 * e comunicazioni: il customer nasce senza email.
 */
const stripeCustomerIdentity = (user: { email: string; name: string | null }) => {
  const email = isUndeliverableEmail(user.email) ? undefined : user.email;
  const name = user.name && user.name !== "NO_NAME" ? user.name : email;
  return { ...(email ? { email } : {}), ...(name ? { name } : {}) };
};

const isStripeMissingCustomerError = (error: unknown) => {
  if (!(error instanceof Stripe.errors.StripeError)) return false;
  const err = error as Stripe.errors.StripeError & {
    raw?: { code?: string; param?: string };
    param?: string;
    code?: string;
  };
  const code = err.code ?? err.raw?.code;
  const param = err.param ?? err.raw?.param;
  if (code !== "resource_missing") return false;
  if (param === "customer") return true;
  return /No such customer/i.test(err.message ?? "");
};

const isStripeMissingSetupIntentError = (error: unknown) => {
  if (!(error instanceof Stripe.errors.StripeError)) return false;
  const err = error as Stripe.errors.StripeError & {
    raw?: { code?: string; param?: string };
    param?: string;
    code?: string;
  };
  const code = err.code ?? err.raw?.code;
  const param = err.param ?? err.raw?.param;
  if (code !== "resource_missing") return false;
  if (param === "setupintent") return true;
  return /No such setupintent/i.test(err.message ?? "");
};

const toNumber = (value: Prisma.Decimal | number | string | null | undefined) => {
  if (value == null) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number(value.toString());
  return Number.isFinite(parsed) ? parsed : 0;
};

const parseLooseAmount = (value: unknown): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value == null) return null;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;

    let cleaned = trimmed.replace(/\s+/g, "").replace(/[€$£]/g, "");
    cleaned = cleaned.replace(/[^0-9.,-]/g, "");
    if (!cleaned) return null;

    if (cleaned.includes(",") && cleaned.includes(".")) {
      const lastComma = cleaned.lastIndexOf(",");
      const lastDot = cleaned.lastIndexOf(".");
      if (lastComma > lastDot) {
        cleaned = cleaned.replace(/\./g, "").replace(",", ".");
      } else {
        cleaned = cleaned.replace(/,/g, "");
      }
    } else if (cleaned.includes(",")) {
      cleaned = cleaned.replace(",", ".");
    }

    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const parsed = Number(String(value));
  return Number.isFinite(parsed) ? parsed : null;
};

const extractFicAmountDue = (payload: unknown) => {
  const json = payload as
    | {
        extra?: { totals?: { amount_due?: unknown } };
        error?: {
          extra?: { totals?: { amount_due?: unknown } };
          validation_result?: {
            extra?: { totals?: { amount_due?: unknown } };
          };
        };
      }
    | null;

  const candidates = [
    json?.extra?.totals?.amount_due,
    json?.error?.extra?.totals?.amount_due,
    json?.error?.validation_result?.extra?.totals?.amount_due,
  ];

  for (const candidate of candidates) {
    const parsed = parseLooseAmount(candidate);
    if (parsed != null && Number.isFinite(parsed) && parsed > 0) {
      return roundAmount(parsed);
    }
  }

  return null;
};

const roundAmount = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const toCents = (value: Prisma.Decimal | number | string | null | undefined) =>
  Math.max(0, Math.round(toNumber(value) * 100));

const toDecimal = (value: number) => new Prisma.Decimal(roundAmount(value).toFixed(2));

const normalizeStatus = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();

const normalizeChannels = (value: unknown): PaymentChannel[] => {
  if (!Array.isArray(value)) return [...DEFAULT_PAYMENT_CHANNELS];
  const channels = value.filter(
    (item): item is PaymentChannel => item === "push" || item === "email",
  );
  const unique = Array.from(new Set(channels));
  return unique.length ? unique : [...DEFAULT_PAYMENT_CHANNELS];
};

const normalizeCutoffPreset = (value: unknown) => {
  if (typeof value !== "number") return 24;
  const intValue = Math.trunc(value);
  return AUTOSCUOLA_PAYMENT_CUTOFF_PRESETS.includes(
    intValue as (typeof AUTOSCUOLA_PAYMENT_CUTOFF_PRESETS)[number],
  )
    ? (intValue as (typeof AUTOSCUOLA_PAYMENT_CUTOFF_PRESETS)[number])
    : 24;
};

const normalizePenaltyPreset = (value: unknown) => {
  if (typeof value !== "number") return 50;
  const intValue = Math.trunc(value);
  return AUTOSCUOLA_PAYMENT_PENALTY_PRESETS.includes(
    intValue as (typeof AUTOSCUOLA_PAYMENT_PENALTY_PRESETS)[number],
  )
    ? (intValue as (typeof AUTOSCUOLA_PAYMENT_PENALTY_PRESETS)[number])
    : 50;
};

const normalizePrice = (value: unknown, fallback: number) => {
  if (typeof value !== "number") return fallback;
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return roundAmount(value);
};

const asStringOrNull = (value: unknown) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

const getAppointmentEnd = (appointment: {
  startsAt: Date;
  endsAt: Date | null;
}) => appointment.endsAt ?? new Date(appointment.startsAt.getTime() + 30 * 60 * 1000);

const computeDurationMinutes = (startsAt: Date, endsAt: Date | null) => {
  const end = endsAt ?? new Date(startsAt.getTime() + 30 * 60 * 1000);
  const minutes = Math.max(30, Math.round((end.getTime() - startsAt.getTime()) / 60000));
  return minutes >= 45 ? 60 : 30;
};

const getTodayIsoDate = () => {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: AUTOSCUOLA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
};

type CalendarDateParts = {
  year: number;
  month: number;
  day: number;
};

const zonedDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: AUTOSCUOLA_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const getZonedDateParts = (date: Date) => {
  const parts = zonedDateTimeFormatter.formatToParts(date);
  const readPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: Number(readPart("year")),
    month: Number(readPart("month")),
    day: Number(readPart("day")),
    hour: Number(readPart("hour")),
    minute: Number(readPart("minute")),
    second: Number(readPart("second")),
  };
};

const getTimeZoneOffsetMinutes = (date: Date) => {
  const parts = getZonedDateParts(date);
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

const getEndOfZonedDay = (date: Date) => {
  const zoned = getZonedDateParts(date);
  const nextDayUtc = new Date(Date.UTC(zoned.year, zoned.month - 1, zoned.day + 1));
  const nextDayParts: CalendarDateParts = {
    year: nextDayUtc.getUTCFullYear(),
    month: nextDayUtc.getUTCMonth() + 1,
    day: nextDayUtc.getUTCDate(),
  };
  const nextDayStart = toTimeZoneDate(nextDayParts, 0, 0);
  return new Date(nextDayStart.getTime() - 1);
};

const getAttemptBackoffDate = (attemptCount: number, from = new Date()) => {
  if (attemptCount >= MAX_PAYMENT_ATTEMPTS) return null;
  const delayMinutes = PAYMENT_RETRY_DELAYS_MINUTES[Math.max(0, attemptCount - 1)] ?? 8 * 60;
  return new Date(from.getTime() + delayMinutes * 60 * 1000);
};

const isCancelledBeforeCutoff = (appointment: {
  status: string;
  penaltyCutoffAt: Date | null;
  cancelledAt: Date | null;
}) => {
  if (normalizeStatus(appointment.status) !== "cancelled") return false;
  if (!appointment.penaltyCutoffAt || !appointment.cancelledAt) return false;
  return appointment.cancelledAt.getTime() < appointment.penaltyCutoffAt.getTime();
};

const computeFinalAmountCents = (appointment: {
  status: string;
  priceAmount: Prisma.Decimal | number | string;
  penaltyAmount: Prisma.Decimal | number | string;
  penaltyCutoffAt: Date | null;
  cancelledAt: Date | null;
}) => {
  const status = normalizeStatus(appointment.status);
  if (status === "cancelled") {
    if (isCancelledBeforeCutoff(appointment)) {
      return 0;
    }
    return toCents(appointment.penaltyAmount);
  }
  if (status === "no_show") {
    return toCents(appointment.penaltyAmount);
  }
  return toCents(appointment.priceAmount);
};

const resolveAppointmentPaymentStatus = (
  appointment: {
    paymentRequired: boolean;
    status: string;
    priceAmount: Prisma.Decimal | number | string;
    penaltyAmount: Prisma.Decimal | number | string;
    paidAmount: Prisma.Decimal | number | string;
    penaltyCutoffAt: Date | null;
    cancelledAt: Date | null;
  },
  explicitFinalAmountCents?: number,
) => {
  if (!appointment.paymentRequired) return "not_required";

  const paid = toCents(appointment.paidAmount);
  const finalAmount =
    explicitFinalAmountCents ??
    computeFinalAmountCents({
      status: appointment.status,
      priceAmount: appointment.priceAmount,
      penaltyAmount: appointment.penaltyAmount,
      penaltyCutoffAt: appointment.penaltyCutoffAt,
      cancelledAt: appointment.cancelledAt,
    });

  if (finalAmount === 0) return "waived";
  if (paid >= finalAmount) return "paid";
  if (paid > 0) return "partial_paid";
  return "pending_penalty";
};

/**
 * Come si chiama una fase di pagamento **per l'allievo**. I valori interni
 * (`penalty`, `settlement`, `invoice`, `manual_recovery`) non devono comparire
 * in nessun messaggio.
 */
const describePaymentPhase = (phase: string) => {
  switch (phase) {
    case "penalty":
      return "Abbiamo registrato il pagamento della penale.";
    case "settlement":
      return "Abbiamo registrato il pagamento della guida.";
    default:
      return "Abbiamo registrato il tuo pagamento.";
  }
};

const sendPaymentNotification = async ({
  prisma,
  companyId,
  studentId,
  channels,
  title,
  body,
  kind,
  appointmentId,
}: {
  prisma: PrismaClientLike;
  companyId: string;
  studentId: string;
  channels: PaymentChannel[];
  title: string;
  body: string;
  kind: string;
  appointmentId?: string;
}) => {
  const member = await prisma.companyMember.findFirst({
    where: {
      companyId,
      userId: studentId,
      autoscuolaRole: "STUDENT",
    },
    include: {
      user: {
        select: {
          email: true,
        },
      },
    },
  });

  if (!member) return;

  // REG-604: i canali qui restano quelli di `paymentNotificationChannels`,
  // impostazione propria dei pagamenti e già rispettata da prima. Passiamo
  // dalla struttura comune per avere un solo percorso d'invio e il registro.
  await notifyAutoscuolaUser({
    companyId,
    kind,
    audience: "student",
    recipient: { userId: studentId, email: member.user.email },
    channels,
    title,
    body,
    appointmentId: appointmentId ?? null,
    data: appointmentId ? { appointmentId } : undefined,
  });
};

const ficFetch = async (
  path: string,
  token: string,
  init?: RequestInit,
) => {
  const response = await fetch(`https://api-v2.fattureincloud.it${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const rawText = await response.text();
  let json: unknown = null;
  try {
    json = rawText ? JSON.parse(rawText) : null;
  } catch {
    json = null;
  }

  if (!response.ok) {
    const message =
      (json as { error?: { message?: string } } | null)?.error?.message ||
      rawText ||
      "Errore Fatture in Cloud";
    throw new Error(message);
  }

  return json;
};

const resolveFicClientId = async ({
  prisma,
  companyId,
  studentId,
  studentName,
  studentEmail,
  token,
  entityId,
}: {
  prisma: PrismaClientLike;
  companyId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  token: string;
  entityId: string;
}) => {
  const profile = await prisma.autoscuolaStudentPaymentProfile.findUnique({
    where: {
      companyId_studentId: {
        companyId,
        studentId,
      },
    },
  });

  if (profile?.ficClientId) {
    try {
      await ficFetch(`/c/${entityId}/entities/clients/${profile.ficClientId}`, token, {
        method: "GET",
      });
      return profile.ficClientId;
    } catch {
      // Continue with lookup/create.
    }
  }

  const clientsPayload = await ficFetch(`/c/${entityId}/entities/clients`, token, {
    method: "GET",
  });
  const clients = Array.isArray(clientsPayload)
    ? clientsPayload
    : ((clientsPayload as { data?: Array<Record<string, unknown>> } | null)?.data ?? []);

  const emailLower = studentEmail.trim().toLowerCase();
  const byEmail = clients.find((client) => {
    const value =
      typeof client.email === "string"
        ? client.email
        : typeof client.mail === "string"
          ? client.mail
          : "";
    return value.trim().toLowerCase() === emailLower;
  });

  let clientId = byEmail?.id != null ? String(byEmail.id) : null;

  if (!clientId) {
    const created = await ficFetch(`/c/${entityId}/entities/clients`, token, {
      method: "POST",
      body: JSON.stringify({
        data: {
          name: studentName,
          email: studentEmail,
        },
      }),
    });

    const candidate =
      (created as { data?: { id?: string | number }; id?: string | number } | null)?.data?.id ??
      (created as { id?: string | number } | null)?.id;

    if (candidate == null) {
      throw new Error("Impossibile creare cliente FIC.");
    }
    clientId = String(candidate);
  }

  if (profile) {
    await prisma.autoscuolaStudentPaymentProfile.update({
      where: { id: profile.id },
      data: { ficClientId: clientId },
    });
  }

  return clientId;
};

export async function getAutoscuolaPaymentConfig({
  prisma = defaultPrisma,
  companyId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
}): Promise<AutoscuolaPaymentConfig> {
  const service = await prisma.companyService.findFirst({
    where: {
      companyId,
      serviceKey: "AUTOSCUOLE",
    },
    select: { limits: true },
  });

  const limits = (service?.limits ?? {}) as Record<string, unknown>;
  return {
    enabled: Boolean(limits.autoPaymentsEnabled),
    lessonCreditFlowEnabled: Boolean(limits.lessonCreditFlowEnabled),
    lessonCreditsRequired: limits.lessonCreditsRequired !== false,
    lessonCreditUnit: parseLessonCreditUnit(limits.lessonCreditUnit),
    lessonPrice30: normalizePrice(limits.lessonPrice30, 25),
    lessonPrice60: normalizePrice(limits.lessonPrice60, 50),
    penaltyCutoffHours: normalizeCutoffPreset(limits.penaltyCutoffHoursPreset),
    penaltyPercent: normalizePenaltyPreset(limits.penaltyPercentPreset),
    channels: normalizeChannels(limits.paymentNotificationChannels),
    ficVatTypeId: asStringOrNull(limits.ficVatTypeId),
    ficPaymentMethodId: asStringOrNull(limits.ficPaymentMethodId),
  };
}

/**
 * Price of a single group-lesson (Guide di gruppo) participant seat.
 * A group lesson is priced like a standard 60' lesson but does NOT consume a
 * lesson credit — each participant seat is billed as a standalone "da pagare"
 * charge. No dedicated setting: it always inherits `lessonPrice60`.
 */
export async function getGroupLessonPrice({
  prisma = defaultPrisma,
  companyId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
}): Promise<number> {
  const service = await prisma.companyService.findFirst({
    where: { companyId, serviceKey: "AUTOSCUOLE" },
    select: { limits: true },
  });
  const limits = (service?.limits ?? {}) as Record<string, unknown>;
  return normalizePrice(limits.lessonPrice60, 50);
}

/**
 * Penalty snapshot for a group-lesson seat. Group lessons are a flat manual
 * "da pagare" (no Stripe auto-charge, no credits), but they still need
 * `penaltyCutoffAt` + `penaltyAmount` so a withdrawal/removal can tell an
 * early cancellation (free the seat) from a late one (stays "da pagare" and
 * surfaces in the late-cancellations inbox, exactly like a normal lesson).
 */
export async function getGroupLessonPenaltySnapshot({
  prisma = defaultPrisma,
  companyId,
  startsAt,
  price,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  startsAt: Date;
  price: number;
}): Promise<{ penaltyCutoffAt: Date; penaltyAmount: Prisma.Decimal }> {
  const config = await getAutoscuolaPaymentConfig({ prisma, companyId });
  const penaltyAmount = toDecimal((price * config.penaltyPercent) / 100);
  const penaltyCutoffAt = new Date(
    startsAt.getTime() - config.penaltyCutoffHours * 60 * 60 * 1000,
  );
  return { penaltyCutoffAt, penaltyAmount };
}

export async function getOrCreateStudentPaymentProfile({
  prisma = defaultPrisma,
  companyId,
  studentId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
}) {
  const createStripeCustomerForStudent = async () => {
    const member = await prisma.companyMember.findFirst({
      where: {
        companyId,
        userId: studentId,
        autoscuolaRole: "STUDENT",
      },
      include: {
        user: {
          select: {
            email: true,
            name: true,
          },
        },
      },
    });

    if (!member) {
      throw new Error("Allievo non valido per questa autoscuola.");
    }

    const stripe = getStripe();
    const customer = await stripe.customers.create({
      ...stripeCustomerIdentity(member.user),
      metadata: {
        companyId,
        studentId,
      },
    });

    return customer.id;
  };

  const existing = await prisma.autoscuolaStudentPaymentProfile.findUnique({
    where: {
      companyId_studentId: {
        companyId,
        studentId,
      },
    },
  });
  if (existing) return existing;
  const stripeCustomerId = await createStripeCustomerForStudent();

  return prisma.autoscuolaStudentPaymentProfile.create({
    data: {
      companyId,
      studentId,
      stripeCustomerId,
      status: "requires_update",
    },
  });
}

const recreateStripeCustomerForProfile = async ({
  prisma,
  profileId,
  companyId,
  studentId,
}: {
  prisma: PrismaClientLike;
  profileId: string;
  companyId: string;
  studentId: string;
}) => {
  const member = await prisma.companyMember.findFirst({
    where: {
      companyId,
      userId: studentId,
      autoscuolaRole: "STUDENT",
    },
    include: {
      user: {
        select: {
          email: true,
          name: true,
        },
      },
    },
  });

  if (!member) {
    throw new Error("Allievo non valido per questa autoscuola.");
  }

  const stripe = getStripe();
  const customer = await stripe.customers.create({
    ...stripeCustomerIdentity(member.user),
    metadata: {
      companyId,
      studentId,
    },
  });

  return prisma.autoscuolaStudentPaymentProfile.update({
    where: { id: profileId },
    data: {
      stripeCustomerId: customer.id,
      stripeDefaultPaymentMethodId: null,
      status: "requires_update",
    },
  });
};

const ensureStripeCustomerForProfile = async ({
  prisma,
  profile,
}: {
  prisma: PrismaClientLike;
  profile: {
    id: string;
    companyId: string;
    studentId: string;
    stripeCustomerId: string;
    stripeDefaultPaymentMethodId: string | null;
    status: string;
  };
}) => {
  const stripe = getStripe();
  try {
    const customer = await stripe.customers.retrieve(profile.stripeCustomerId);
    if (customer && !customer.deleted) {
      return profile;
    }
  } catch (error) {
    if (!isStripeMissingCustomerError(error)) {
      throw error;
    }
  }

  const recreated = await recreateStripeCustomerForProfile({
    prisma,
    profileId: profile.id,
    companyId: profile.companyId,
    studentId: profile.studentId,
  });

  return {
    id: recreated.id,
    companyId: recreated.companyId,
    studentId: recreated.studentId,
    stripeCustomerId: recreated.stripeCustomerId,
    stripeDefaultPaymentMethodId: recreated.stripeDefaultPaymentMethodId,
    status: recreated.status,
  };
};

const resolveStudentPaymentMethod = async ({
  prisma,
  profile,
}: {
  prisma: PrismaClientLike;
  profile: {
    id: string;
    companyId?: string;
    studentId?: string;
    stripeCustomerId: string;
    stripeDefaultPaymentMethodId: string | null;
    status: string;
  };
}) => {
  const stripe = getStripe();

  let paymentMethodId = profile.stripeDefaultPaymentMethodId;
  if (!paymentMethodId) {
    let customer: Stripe.Response<Stripe.Customer | Stripe.DeletedCustomer>;
    try {
      customer = await stripe.customers.retrieve(profile.stripeCustomerId);
    } catch (error) {
      if (
        isStripeMissingCustomerError(error) &&
        profile.companyId &&
        profile.studentId
      ) {
        const recreated = await recreateStripeCustomerForProfile({
          prisma,
          profileId: profile.id,
          companyId: profile.companyId,
          studentId: profile.studentId,
        });
        profile.stripeCustomerId = recreated.stripeCustomerId;
        profile.stripeDefaultPaymentMethodId = recreated.stripeDefaultPaymentMethodId;
        profile.status = recreated.status;
        customer = await stripe.customers.retrieve(profile.stripeCustomerId);
      } else {
        throw error;
      }
    }
    if (!customer || customer.deleted) {
      throw new Error("Customer Stripe non disponibile.");
    }

    const defaultMethod =
      typeof customer.invoice_settings.default_payment_method === "string"
        ? customer.invoice_settings.default_payment_method
        : customer.invoice_settings.default_payment_method?.id;

    if (defaultMethod) {
      paymentMethodId = defaultMethod;
    } else {
      let methods: Stripe.ApiList<Stripe.PaymentMethod>;
      try {
        methods = await stripe.paymentMethods.list({
          customer: profile.stripeCustomerId,
          type: "card",
          limit: 1,
        });
      } catch (error) {
        if (
          isStripeMissingCustomerError(error) &&
          profile.companyId &&
          profile.studentId
        ) {
          const recreated = await recreateStripeCustomerForProfile({
            prisma,
            profileId: profile.id,
            companyId: profile.companyId,
            studentId: profile.studentId,
          });
          profile.stripeCustomerId = recreated.stripeCustomerId;
          profile.stripeDefaultPaymentMethodId = recreated.stripeDefaultPaymentMethodId;
          profile.status = recreated.status;
          methods = await stripe.paymentMethods.list({
            customer: profile.stripeCustomerId,
            type: "card",
            limit: 1,
          });
        } else {
          throw error;
        }
      }
      paymentMethodId = methods.data[0]?.id ?? null;
    }

    if (paymentMethodId) {
      await prisma.autoscuolaStudentPaymentProfile.update({
        where: { id: profile.id },
        data: {
          stripeDefaultPaymentMethodId: paymentMethodId,
          status: "active",
        },
      });
    }
  }

  return paymentMethodId;
};

const getOrCreateStudentLessonCreditBalance = async ({
  prisma,
  companyId,
  studentId,
  unit,
}: {
  prisma: PrismaClientLike;
  companyId: string;
  studentId: string;
  /** Unità dell'autoscuola: serve solo se il saldo non esiste ancora. */
  unit: LessonCreditUnit;
}) => {
  const existing = await prisma.autoscuolaStudentLessonCreditBalance.findUnique({
    where: {
      companyId_studentId: {
        companyId,
        studentId,
      },
    },
  });
  if (existing) return existing;
  return prisma.autoscuolaStudentLessonCreditBalance.create({
    data: {
      companyId,
      studentId,
      availableCredits: 0,
      unit,
    },
  });
};

/**
 * Scala il costo di una guida (1 guida, o la sua durata in minuti) se il saldo
 * basta tutto: niente pagamenti parziali (REG-783). Il saldo deve essere
 * nell'unità attesa: se l'autoscuola ha appena cambiato unità non scala niente.
 */
export const consumeLessonCreditIfAvailable = async ({
  prisma,
  companyId,
  studentId,
  cost,
  unit,
  actorUserId,
  reason = "booking_consume",
  appointmentId = null,
}: {
  prisma: PrismaClientLike;
  companyId: string;
  studentId: string;
  cost: number;
  unit: LessonCreditUnit;
  actorUserId?: string | null;
  reason?: LessonCreditLedgerReason;
  /** Solo se la guida esiste già (scambio, cambio di durata). */
  appointmentId?: string | null;
}) => {
  const balance = await getOrCreateStudentLessonCreditBalance({
    prisma,
    companyId,
    studentId,
    unit,
  });
  if (cost <= 0 || balance.unit !== unit || balance.availableCredits < cost) {
    return {
      consumed: false,
      availableCredits: Math.max(0, balance.availableCredits),
    };
  }

  const decremented = await prisma.autoscuolaStudentLessonCreditBalance.updateMany({
    where: {
      id: balance.id,
      unit,
      availableCredits: { gte: cost },
    },
    data: {
      availableCredits: { decrement: cost },
    },
  });

  if (!decremented.count) {
    const latest = await prisma.autoscuolaStudentLessonCreditBalance.findUnique({
      where: { id: balance.id },
      select: { availableCredits: true },
    });
    return {
      consumed: false,
      availableCredits: Math.max(0, latest?.availableCredits ?? 0),
    };
  }

  const updatedBalance = await prisma.autoscuolaStudentLessonCreditBalance.findUnique({
    where: { id: balance.id },
    select: { availableCredits: true },
  });

  await prisma.autoscuolaStudentLessonCreditLedger.create({
    data: {
      companyId,
      studentId,
      balanceId: balance.id,
      // Booking flow computes the snapshot before the appointment row exists:
      // there appointmentId stays null to avoid FK violations.
      appointmentId,
      delta: -cost,
      unit,
      reason,
      actorUserId: actorUserId ?? null,
    },
  });

  return {
    consumed: true,
    availableCredits: Math.max(0, updatedBalance?.availableCredits ?? 0),
  };
};

/**
 * Try to apply a lesson credit to an existing appointment that was created
 * without credits (lessonCreditsRequired=false flow).
 * Used at check-in and late cancellation charge.
 */
export async function applyLessonCreditToExistingAppointment({
  prisma = defaultPrisma,
  appointmentId,
  actorUserId,
}: {
  prisma?: PrismaClientLike;
  appointmentId: string;
  actorUserId?: string | null;
}): Promise<{ applied: boolean }> {
  const appointment = await prisma.autoscuolaAppointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      companyId: true,
      studentId: true,
      creditApplied: true,
      manualPaymentStatus: true,
      type: true,
      startsAt: true,
      endsAt: true,
    },
  });

  // Esami e posti di gruppo non consumano mai un credito: il posto di gruppo è
  // un «da pagare» a sé (vedi `getGroupLessonPrice`), anche quando il titolare
  // addebita una cancellazione tardiva.
  if (
    !appointment ||
    appointment.creditApplied ||
    isAnyExam(appointment.type) ||
    appointment.type === "group_lesson"
  ) {
    return { applied: false };
  }

  // Only apply to appointments not already marked as paid
  if (appointment.manualPaymentStatus === "paid") {
    return { applied: false };
  }

  const config = await getAutoscuolaPaymentConfig({ prisma, companyId: appointment.companyId });
  // Only for credit flow with credits NOT required (optional credits)
  if (!config.lessonCreditFlowEnabled || config.lessonCreditsRequired) {
    return { applied: false };
  }

  const cost = creditCost(config.lessonCreditUnit, appointment.startsAt, appointment.endsAt);
  const credit = await consumeLessonCreditIfAvailable({
    prisma,
    companyId: appointment.companyId,
    // Non-null: the exam guard above already excluded studentless
    // exam placeholders.
    studentId: appointment.studentId!,
    cost,
    unit: config.lessonCreditUnit,
    actorUserId,
  });

  if (!credit.consumed) {
    return { applied: false };
  }

  await prisma.autoscuolaAppointment.update({
    where: { id: appointmentId },
    data: {
      creditApplied: true,
      creditAmount: cost,
      creditUnit: config.lessonCreditUnit,
      manualPaymentStatus: null,
    },
  });

  return { applied: true };
}

export async function getStudentLessonCredits({
  prisma = defaultPrisma,
  companyId,
  studentId,
  limit = 20,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  limit?: number;
}) {
  const normalizedLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const [balance, ledger] = await Promise.all([
    prisma.autoscuolaStudentLessonCreditBalance.findUnique({
      where: {
        companyId_studentId: {
          companyId,
          studentId,
        },
      },
      select: {
        availableCredits: true,
        unit: true,
      },
    }),
    prisma.autoscuolaStudentLessonCreditLedger.findMany({
      where: {
        companyId,
        studentId,
      },
      select: {
        id: true,
        appointmentId: true,
        delta: true,
        unit: true,
        reason: true,
        actorUserId: true,
        appointment: { select: { startsAt: true, endsAt: true } },
        actor: {
          select: {
            id: true,
            name: true,
          },
        },
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: normalizedLimit,
    }),
  ]);

  // Senza saldo l'allievo è nell'unità dell'autoscuola.
  const unit = balance
    ? parseLessonCreditUnit(balance.unit)
    : (await getAutoscuolaPaymentConfig({ prisma, companyId })).lessonCreditUnit;
  const availableCredits = Math.max(0, balance?.availableCredits ?? 0);
  return {
    availableCredits,
    unit,
    /** REG-783: il saldo a parole («5 ore e 30», «3 guide»). */
    availableCreditsLabel: formatCredits(unit, availableCredits),
    ledger: ledger.map((entry) => ({ ...entry, unit: parseLessonCreditUnit(entry.unit) })),
  };
}

export async function adjustStudentLessonCredits({
  prisma = defaultPrisma,
  companyId,
  studentId,
  delta,
  reason,
  actorUserId,
  appointmentId,
  unit,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  delta: number;
  reason: LessonCreditLedgerReason;
  actorUserId?: string | null;
  appointmentId?: string | null;
  /**
   * REG-783: unità in cui è espresso `delta`. Se il saldo è in un'altra unità
   * (l'autoscuola ha appena cambiato) il movimento viene rifiutato. Senza,
   * vale l'unità del saldo.
   */
  unit?: LessonCreditUnit;
}) {
  if (!Number.isInteger(delta) || delta === 0) {
    throw new Error("Delta crediti non valido.");
  }

  const balance = await getOrCreateStudentLessonCreditBalance({
    prisma,
    companyId,
    studentId,
    unit: unit ?? (await getAutoscuolaPaymentConfig({ prisma, companyId })).lessonCreditUnit,
  });
  const balanceUnit = parseLessonCreditUnit(balance.unit);
  if (unit && unit !== balanceUnit) {
    throw new Error(
      balanceUnit === "minutes"
        ? "L'autoscuola è passata ai crediti a tempo: riprova in ore e minuti."
        : "L'autoscuola è passata ai crediti a guide: riprova in guide.",
    );
  }

  const appliedDelta =
    delta > 0
      ? delta
      : -Math.min(Math.max(0, balance.availableCredits), Math.abs(delta));

  if (appliedDelta === 0) {
    return {
      appliedDelta: 0,
      unit: balanceUnit,
      availableCredits: Math.max(0, balance.availableCredits),
    };
  }

  const updated = await prisma.autoscuolaStudentLessonCreditBalance.update({
    where: { id: balance.id },
    data: {
      availableCredits: { increment: appliedDelta },
    },
    select: {
      availableCredits: true,
    },
  });

  await prisma.autoscuolaStudentLessonCreditLedger.create({
    data: {
      companyId,
      studentId,
      balanceId: balance.id,
      appointmentId: appointmentId ?? null,
      delta: appliedDelta,
      unit: balanceUnit,
      reason,
      actorUserId: actorUserId ?? null,
    },
  });

  return {
    appliedDelta,
    unit: balanceUnit,
    availableCredits: Math.max(0, updated.availableCredits),
  };
}

/**
 * REG-784 — con «Servono crediti per prenotare» acceso, l'allievo deve avere
 * il costo pieno della guida (1 guida, o la sua durata a minuti). Usato per
 * bloccare l'allievo e per avvisare lo staff (che può prenotare lo stesso:
 * la guida nasce «da pagare»). `extraCost` somma più guide (prenotazione
 * multipla). Gli esami non usano crediti: chi chiama li esclude.
 */
export async function checkLessonCredits({
  prisma = defaultPrisma,
  companyId,
  studentId,
  cost,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  /** Costo nell'unità corrente (`creditCost`, sommato se più guide). */
  cost: number;
}): Promise<LessonCreditsCheck> {
  const config = await getAutoscuolaPaymentConfig({ prisma, companyId });
  const unit = config.lessonCreditUnit;
  const required = config.lessonCreditFlowEnabled && config.lessonCreditsRequired;
  const balance = await prisma.autoscuolaStudentLessonCreditBalance.findUnique({
    where: { companyId_studentId: { companyId, studentId } },
    select: { availableCredits: true, unit: true },
  });
  const available =
    balance && parseLessonCreditUnit(balance.unit) === unit ? Math.max(0, balance.availableCredits) : 0;
  const need = Math.max(0, cost);
  const missing = Math.max(0, need - available);
  return {
    required,
    enough: !required || missing === 0,
    unit,
    available,
    availableLabel: formatCredits(unit, available),
    cost: need,
    costLabel: formatCredits(unit, need),
    missing,
    missingLabel: formatCredits(unit, missing),
  };
}

export type LessonCreditsCheck = {
  required: boolean;
  enough: boolean;
  unit: LessonCreditUnit;
  available: number;
  availableLabel: string;
  cost: number;
  costLabel: string;
  missing: number;
  missingLabel: string;
};

/** Titolo corto per l'allievo bloccato: «Crediti finiti» o «Mancano 30 minuti». */
export function lessonCreditsTitle(check: LessonCreditsCheck): string {
  if (check.available === 0) return "Crediti finiti";
  return check.unit === "minutes" ? `Mancano ${check.missingLabel}` : "Crediti finiti";
}

/** Titolo per lo staff: «Vittoria non ha crediti» o «A Vittoria mancano 30 minuti». */
export function lessonCreditsStaffTitle(check: LessonCreditsCheck, firstName: string | null | undefined): string {
  const who = firstName?.trim() || "L'allievo";
  if (check.available === 0) return `${who} non ha crediti`;
  return check.unit === "minutes" ? `A ${who} mancano ${check.missingLabel}` : `${who} non ha crediti`;
}

/**
 * REG-783 — rende il credito di una guida nell'unità di adesso: quanto aveva
 * consumato se l'unità è la stessa, altrimenti la durata attuale (a minuti) o
 * 1 guida (a guide). Non segna `creditRefundedAt`: lo fa chi chiama.
 */
export async function refundAppointmentCredit({
  prisma = defaultPrisma,
  companyId,
  studentId,
  appointment,
  reason = "cancel_refund",
  actorUserId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  appointment: {
    id: string;
    startsAt: Date;
    endsAt: Date | null;
    creditAmount?: number | null;
    creditUnit?: string | null;
  };
  reason?: LessonCreditLedgerReason;
  actorUserId?: string | null;
}) {
  const { lessonCreditUnit } = await getAutoscuolaPaymentConfig({ prisma, companyId });
  return adjustStudentLessonCredits({
    prisma,
    companyId,
    studentId,
    delta: refundAmount({ currentUnit: lessonCreditUnit, appointment }),
    unit: lessonCreditUnit,
    reason,
    actorUserId: actorUserId ?? null,
    appointmentId: appointment.id,
  });
}

/**
 * REG-783 (caso 11) — una guida pagata a minuti che cambia durata: si scalano
 * i minuti in più o si rendono quelli di meno. Se il saldo non basta per i
 * minuti in più non si scala niente (mai saldo negativo): la guida resta
 * pagata per quanto aveva consumato. Una guida pagata a guide, o in un'unità
 * che non è più quella dell'autoscuola, non si ricalcola (caso 12).
 */
export async function syncAppointmentCreditToDuration({
  prisma = defaultPrisma,
  appointmentId,
  actorUserId,
}: {
  prisma?: PrismaClientLike;
  appointmentId: string;
  actorUserId?: string | null;
}): Promise<{ delta: number }> {
  const appointment = await prisma.autoscuolaAppointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      companyId: true,
      studentId: true,
      startsAt: true,
      endsAt: true,
      creditApplied: true,
      creditRefundedAt: true,
      creditAmount: true,
      creditUnit: true,
    },
  });
  if (
    !appointment?.studentId ||
    !appointment.creditApplied ||
    appointment.creditRefundedAt ||
    appointment.creditUnit !== "minutes" ||
    appointment.creditAmount == null
  ) {
    return { delta: 0 };
  }
  const { lessonCreditUnit } = await getAutoscuolaPaymentConfig({ prisma, companyId: appointment.companyId });
  if (lessonCreditUnit !== "minutes") return { delta: 0 };

  const cost = creditCost("minutes", appointment.startsAt, appointment.endsAt);
  const diff = cost - appointment.creditAmount;
  if (diff === 0) return { delta: 0 };

  if (diff < 0) {
    await adjustStudentLessonCredits({
      prisma,
      companyId: appointment.companyId,
      studentId: appointment.studentId,
      delta: -diff,
      unit: "minutes",
      reason: "duration_change",
      actorUserId: actorUserId ?? null,
      appointmentId: appointment.id,
    });
  } else {
    const consumed = await consumeLessonCreditIfAvailable({
      prisma,
      companyId: appointment.companyId,
      studentId: appointment.studentId,
      cost: diff,
      unit: "minutes",
      reason: "duration_change",
      actorUserId: actorUserId ?? null,
      appointmentId: appointment.id,
    });
    if (!consumed.consumed) return { delta: 0 };
  }
  await prisma.autoscuolaAppointment.update({
    where: { id: appointment.id },
    data: { creditAmount: cost },
  });
  return { delta: -diff };
}

export async function refundLessonCreditIfEligible({
  prisma = defaultPrisma,
  appointmentId,
  cancelledByAutoscuola,
  actorUserId,
  now = new Date(),
}: {
  prisma?: PrismaClientLike;
  appointmentId: string;
  cancelledByAutoscuola: boolean;
  actorUserId?: string | null;
  now?: Date;
}) {
  const appointment = await prisma.autoscuolaAppointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      companyId: true,
      studentId: true,
      status: true,
      creditApplied: true,
      creditRefundedAt: true,
      creditAmount: true,
      creditUnit: true,
      startsAt: true,
      endsAt: true,
      penaltyCutoffAt: true,
      cancelledAt: true,
    },
  });

  if (!appointment || !appointment.creditApplied || appointment.creditRefundedAt) {
    return { refunded: false, reason: "not_eligible" as const };
  }

  const status = normalizeStatus(appointment.status);
  if (status === "no_show") {
    return { refunded: false, reason: "no_show" as const };
  }

  const cancelledAt = appointment.cancelledAt ?? now;
  const cancelledBeforeCutoff =
    appointment.penaltyCutoffAt != null &&
    cancelledAt.getTime() < appointment.penaltyCutoffAt.getTime();
  const shouldRefund = cancelledByAutoscuola || cancelledBeforeCutoff;
  if (!shouldRefund) {
    return { refunded: false, reason: "late_cancel" as const };
  }

  const executeRefund = async (tx: PrismaClientLike) => {
    const markRefunded = await tx.autoscuolaAppointment.updateMany({
      where: {
        id: appointment.id,
        creditApplied: true,
        creditRefundedAt: null,
      },
      data: {
        creditRefundedAt: now,
      },
    });

    if (!markRefunded.count) {
      return { refunded: false, reason: "already_refunded" as const };
    }

    const adjustment = await refundAppointmentCredit({
      prisma: tx as never,
      companyId: appointment.companyId,
      // Non-null: refunds only run on credit-applied lessons; studentless exam
      // placeholders never consume a credit.
      studentId: appointment.studentId!,
      appointment,
      actorUserId: actorUserId ?? null,
    });

    return {
      refunded: true,
      reason: "refunded" as const,
      availableCredits: adjustment.availableCredits,
    };
  };

  if (
    "$transaction" in prisma &&
    typeof prisma.$transaction === "function"
  ) {
    return prisma.$transaction(async (tx) => executeRefund(tx as never));
  }

  return executeRefund(prisma);
}

export async function prepareAppointmentPaymentSnapshot({
  prisma = defaultPrisma,
  companyId,
  studentId,
  startsAt,
  endsAt,
  appointmentId,
  actorUserId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  startsAt: Date;
  endsAt: Date | null;
  appointmentId?: string | null;
  actorUserId?: string | null;
}): Promise<AppointmentPricingSnapshot> {
  const config = await getAutoscuolaPaymentConfig({ prisma, companyId });
  const duration = computeDurationMinutes(startsAt, endsAt);
  const lessonPrice = duration >= 60 ? config.lessonPrice60 : config.lessonPrice30;
  const penaltyAmount = roundAmount((lessonPrice * config.penaltyPercent) / 100);
  const penaltyCutoffAt = new Date(startsAt.getTime() - config.penaltyCutoffHours * 60 * 60 * 1000);
  if (!config.enabled && !config.lessonCreditFlowEnabled) {
    return {
      paymentRequired: false,
      paymentStatus: "not_required",
      priceAmount: toDecimal(0),
      penaltyAmount: toDecimal(0),
      penaltyCutoffAt: null,
      paidAmount: toDecimal(0),
      invoiceStatus: null,
      creditApplied: false,
      creditAmount: null,
      creditUnit: null,
      manualPaymentStatus: null,
    };
  }

  const insoluti = await prisma.autoscuolaAppointment.count({
    where: {
      companyId,
      studentId,
      paymentRequired: true,
      paymentStatus: "insoluto",
    },
  });

  if (insoluti > 0) {
    throw new Error("Hai pagamenti insoluti. Salda prima di prenotare una nuova guida.");
  }

  const creditAmount = creditCost(config.lessonCreditUnit, startsAt, endsAt);
  const creditConsumption = await consumeLessonCreditIfAvailable({
    prisma,
    companyId,
    studentId,
    cost: creditAmount,
    unit: config.lessonCreditUnit,
    actorUserId,
  });
  if (creditConsumption.consumed) {
    return {
      paymentRequired: false,
      paymentStatus: "not_required",
      priceAmount: toDecimal(lessonPrice),
      penaltyAmount: toDecimal(penaltyAmount),
      penaltyCutoffAt,
      paidAmount: toDecimal(0),
      invoiceStatus: "not_required",
      creditApplied: true,
      creditAmount,
      creditUnit: config.lessonCreditUnit,
      manualPaymentStatus: null,
    };
  }

  // Credit flow only (no Stripe): no credit available
  if (!config.enabled && config.lessonCreditFlowEnabled) {
    return {
      paymentRequired: false,
      paymentStatus: "not_required",
      priceAmount: toDecimal(lessonPrice),
      penaltyAmount: toDecimal(penaltyAmount),
      penaltyCutoffAt,
      paidAmount: toDecimal(0),
      invoiceStatus: null,
      creditApplied: false,
      creditAmount: null,
      creditUnit: null,
      // REG-784: senza credito la guida è sempre «da pagare», anche con i
      // crediti obbligatori (lo staff ha confermato di prenotare lo stesso).
      manualPaymentStatus: "unpaid" as const,
    };
  }

  await getAutoscuolaStripeDestinationAccountId({ prisma, companyId });

  const profile = await getOrCreateStudentPaymentProfile({ prisma, companyId, studentId });
  const paymentMethodId = await resolveStudentPaymentMethod({
    prisma,
    profile: {
      id: profile.id,
      companyId,
      studentId,
      stripeCustomerId: profile.stripeCustomerId,
      stripeDefaultPaymentMethodId: profile.stripeDefaultPaymentMethodId,
      status: profile.status,
    },
  });

  if (!paymentMethodId) {
    await sendPaymentNotification({
      prisma,
      companyId,
      studentId,
      channels: config.channels,
      title: "Aggiungi un metodo di pagamento",
      body: "Per prenotare le guide serve un metodo di pagamento. Lo aggiungi dalle impostazioni dell'app, in un minuto.",
      kind: "payment_method_required",
    });
    throw new Error(
      "Metodo di pagamento mancante. Aggiungi un metodo in Impostazioni per prenotare.",
    );
  }

  return {
    paymentRequired: true,
    paymentStatus: "pending_penalty",
    priceAmount: toDecimal(lessonPrice),
    penaltyAmount: toDecimal(penaltyAmount),
    penaltyCutoffAt,
    paidAmount: toDecimal(0),
    invoiceStatus: "pending",
    creditApplied: false,
    creditAmount: null,
    creditUnit: null,
    manualPaymentStatus: null,
  };
}

const settleAppointmentPaymentStatus = async ({
  prisma,
  appointmentId,
  explicitFinalAmountCents,
}: {
  prisma: PrismaClientLike;
  appointmentId: string;
  explicitFinalAmountCents?: number;
}) => {
  const appointment = await prisma.autoscuolaAppointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      paymentRequired: true,
      status: true,
      priceAmount: true,
      penaltyAmount: true,
      penaltyCutoffAt: true,
      cancelledAt: true,
      paidAmount: true,
      paymentStatus: true,
    },
  });

  if (!appointment) return;

  const nextStatus = resolveAppointmentPaymentStatus(
    appointment,
    explicitFinalAmountCents,
  );

  if (nextStatus !== appointment.paymentStatus) {
    await prisma.autoscuolaAppointment.update({
      where: { id: appointment.id },
      data: { paymentStatus: nextStatus },
    });
  }
};

const markAppointmentInsoluto = async ({
  prisma,
  appointmentId,
}: {
  prisma: PrismaClientLike;
  appointmentId: string;
}) => {
  await prisma.autoscuolaAppointment.update({
    where: { id: appointmentId },
    data: { paymentStatus: "insoluto" },
  });
};

const attemptAutomaticPaymentRecord = async ({
  prisma,
  paymentId,
}: {
  prisma: PrismaClientLike;
  paymentId: string;
}) => {
  const payment = await prisma.autoscuolaAppointmentPayment.findUnique({
    where: { id: paymentId },
    include: {
      appointment: {
        select: {
          id: true,
          companyId: true,
          studentId: true,
          status: true,
          priceAmount: true,
          penaltyAmount: true,
          paidAmount: true,
          paymentRequired: true,
          penaltyCutoffAt: true,
          cancelledAt: true,
        },
      },
      profile: {
        select: {
          id: true,
          stripeCustomerId: true,
          stripeDefaultPaymentMethodId: true,
          status: true,
        },
      },
    },
  });

  if (!payment || !payment.appointment) return { success: false, message: "Pagamento non trovato." };
  if (payment.status === "succeeded") return { success: true, message: "Gia pagato." };
  if (payment.status === "abandoned") return { success: false, message: "Pagamento abbandonato." };

  const profile =
    payment.profile ??
    (await getOrCreateStudentPaymentProfile({
      prisma,
      companyId: payment.companyId,
      studentId: payment.studentId,
    }));
  const config = await getAutoscuolaPaymentConfig({
    prisma,
    companyId: payment.companyId,
  });
  const destinationAccountId = await getAutoscuolaStripeDestinationAccountId({
    prisma,
    companyId: payment.companyId,
  });

  const paymentMethodId = await resolveStudentPaymentMethod({
    prisma,
    profile: {
      id: profile.id,
      companyId: payment.companyId,
      studentId: payment.studentId,
      stripeCustomerId: profile.stripeCustomerId,
      stripeDefaultPaymentMethodId: profile.stripeDefaultPaymentMethodId,
      status: profile.status,
    },
  });

  if (!paymentMethodId) {
    await prisma.autoscuolaAppointmentPayment.update({
      where: { id: payment.id },
      data: {
        status: "abandoned",
        attemptCount: MAX_PAYMENT_ATTEMPTS,
        nextAttemptAt: null,
        failureCode: "payment_method_missing",
        failureMessage: "Metodo di pagamento non disponibile.",
      },
    });
    await markAppointmentInsoluto({ prisma, appointmentId: payment.appointment.id });
    return { success: false, message: "Metodo di pagamento mancante." };
  }

  const stripe = getStripe();
  const attemptNumber = payment.attemptCount + 1;

  await prisma.autoscuolaAppointmentPayment.update({
    where: { id: payment.id },
    data: {
      status: "processing",
      profileId: profile.id,
    },
  });

  try {
    const amountCents = toCents(payment.amount);
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount: amountCents,
        currency: payment.currency.toLowerCase(),
        customer: profile.stripeCustomerId,
        payment_method: paymentMethodId,
        confirm: true,
        off_session: true,
        on_behalf_of: destinationAccountId,
        transfer_data: {
          destination: destinationAccountId,
        },
        metadata: {
          kind: "autoscuola_appointment_payment",
          appointmentId: payment.appointment.id,
          appointmentPaymentId: payment.id,
          companyId: payment.companyId,
          studentId: payment.studentId,
          phase: payment.phase,
        },
      },
      {
        idempotencyKey: `autoscuola:${payment.appointment.id}:${payment.phase}:${attemptNumber}`,
      },
    );

    const chargeId =
      typeof paymentIntent.latest_charge === "string"
        ? paymentIntent.latest_charge
        : paymentIntent.latest_charge?.id ?? null;

    await prisma.autoscuolaAppointmentPayment.update({
      where: { id: payment.id },
      data: {
        status: "succeeded",
        attemptCount: attemptNumber,
        paidAt: new Date(),
        nextAttemptAt: null,
        stripePaymentIntentId: paymentIntent.id,
        stripeChargeId: chargeId,
        failureCode: null,
        failureMessage: null,
      },
    });

    await prisma.autoscuolaAppointment.update({
      where: { id: payment.appointment.id },
      data: {
        paidAmount: {
          increment: payment.amount,
        },
      },
    });

    await settleAppointmentPaymentStatus({
      prisma,
      appointmentId: payment.appointment.id,
    });

    await sendPaymentNotification({
      prisma,
      companyId: payment.companyId,
      studentId: payment.studentId,
      channels: config.channels,
      title: "Pagamento registrato",
      // Prima diceva `Pagamento ${payment.phase} registrato`, cioè "Pagamento
      // manual_recovery registrato": il nome interno della fase finiva
      // nell'email dell'allievo.
      body: `${describePaymentPhase(payment.phase)} Trovi il dettaglio nell'app.`,
      kind: "appointment_payment_succeeded",
      appointmentId: payment.appointment.id,
    });

    return { success: true, paymentIntentId: paymentIntent.id };
  } catch (error) {
    const stripeError = error as Stripe.errors.StripeError;
    const code =
      stripeError.code ??
      (error instanceof Error ? "autoscuola_connect_not_configured" : "payment_failed");
    const message =
      stripeError.message ??
      (error instanceof Error ? error.message : "Addebito non riuscito.");
    const nextAttemptAt = getAttemptBackoffDate(attemptNumber);
    const exhausted = attemptNumber >= MAX_PAYMENT_ATTEMPTS;

    await prisma.autoscuolaAppointmentPayment.update({
      where: { id: payment.id },
      data: {
        status: exhausted ? "abandoned" : "failed",
        attemptCount: attemptNumber,
        nextAttemptAt,
        failureCode: code,
        failureMessage: message,
      },
    });

    if (exhausted) {
      await markAppointmentInsoluto({
        prisma,
        appointmentId: payment.appointment.id,
      });
    }

    await sendPaymentNotification({
      prisma,
      companyId: payment.companyId,
      studentId: payment.studentId,
      channels: config.channels,
      title: exhausted ? "Pagamento non riuscito" : "Riproviamo il pagamento",
      body: exhausted
        ? "Non siamo riusciti a completare l'addebito automatico. Salda dall'app per tornare a prenotare le guide."
        : "L'addebito automatico non è andato a buon fine. Ci riproviamo noi tra poco: non devi fare nulla.",
      kind: exhausted ? "appointment_payment_failed_blocking" : "appointment_payment_retry",
      appointmentId: payment.appointment.id,
    });

    return { success: false, message };
  }
};

const queueAndAttemptPhasePayment = async ({
  prisma,
  appointment,
  phase,
  amountCents,
}: {
  prisma: PrismaClientLike;
  appointment: {
    id: string;
    companyId: string;
    // Null only for studentless exam placeholders, which always have
    // paymentRequired = false and bail at the guard below before studentId is used.
    studentId: string | null;
    paymentRequired: boolean;
  };
  phase: "penalty" | "settlement";
  amountCents: number;
}) => {
  if (amountCents <= 0 || !appointment.paymentRequired) {
    return { success: true, skipped: true };
  }

  const amount = toDecimal(amountCents / 100);

  const existing = await prisma.autoscuolaAppointmentPayment.findFirst({
    where: {
      appointmentId: appointment.id,
      phase,
      status: {
        in: ["pending", "processing", "failed", "succeeded"],
      },
      amount,
    },
    orderBy: { createdAt: "desc" },
  });

  if (existing?.status === "succeeded") {
    return { success: true, skipped: true };
  }

  const payment =
    existing ??
    (await prisma.autoscuolaAppointmentPayment.create({
      data: {
        appointmentId: appointment.id,
        companyId: appointment.companyId,
        // Non-null: only reached when paymentRequired is true, which excludes
        // studentless exam placeholders.
        studentId: appointment.studentId!,
        phase,
        amount,
        currency: "EUR",
        status: "pending",
      },
    }));

  return attemptAutomaticPaymentRecord({ prisma, paymentId: payment.id });
};

const isFinalizable = (
  appointment: {
    status: string;
    startsAt: Date;
    endsAt: Date | null;
  },
  now: Date,
) => {
  const status = normalizeStatus(appointment.status);
  if (status === "no_show" || status === "cancelled") return true;
  if (status === "checked_in" || status === "completed") return true;
  const dayEnd = getEndOfZonedDay(appointment.startsAt);
  return dayEnd.getTime() <= now.getTime();
};

export async function processAutoscuolaPenaltyCharges({
  prisma = defaultPrisma,
  now = new Date(),
}: {
  prisma?: PrismaClientLike;
  now?: Date;
}) {
  const appointments = await prisma.autoscuolaAppointment.findMany({
    where: {
      paymentRequired: true,
      penaltyCutoffAt: { lte: now },
      paymentStatus: { in: ["pending_penalty", "partial_paid"] },
      status: {
        in: ["scheduled", "confirmed", "checked_in", "no_show", "cancelled"],
      },
    },
    select: {
      id: true,
      companyId: true,
      studentId: true,
      paymentRequired: true,
      status: true,
      penaltyAmount: true,
      paidAmount: true,
      penaltyCutoffAt: true,
      cancelledAt: true,
    },
  });

  let attempted = 0;
  for (const appointment of appointments) {
    if (isCancelledBeforeCutoff(appointment)) {
      await prisma.autoscuolaAppointment.update({
        where: { id: appointment.id },
        data: {
          paymentStatus: "waived",
          invoiceStatus: "not_required",
        },
      });
      continue;
    }

    const penaltyDue = Math.max(0, toCents(appointment.penaltyAmount) - toCents(appointment.paidAmount));
    if (!penaltyDue) {
      continue;
    }

    await queueAndAttemptPhasePayment({
      prisma,
      appointment,
      phase: "penalty",
      amountCents: penaltyDue,
    });
    attempted += 1;
  }

  return { attempted };
}

export async function processAutoscuolaLessonSettlement({
  prisma = defaultPrisma,
  now = new Date(),
}: {
  prisma?: PrismaClientLike;
  now?: Date;
}) {
  const appointments = await prisma.autoscuolaAppointment.findMany({
    where: {
      paymentRequired: true,
      paymentStatus: {
        in: ["pending_penalty", "partial_paid", "insoluto"],
      },
      status: {
        in: ["scheduled", "confirmed", "checked_in", "completed", "no_show", "cancelled"],
      },
    },
    select: {
      id: true,
      companyId: true,
      studentId: true,
      paymentRequired: true,
      status: true,
      startsAt: true,
      endsAt: true,
      priceAmount: true,
      penaltyAmount: true,
      paidAmount: true,
      penaltyCutoffAt: true,
      cancelledAt: true,
    },
  });

  let attempted = 0;
  for (const appointment of appointments) {
    if (!isFinalizable(appointment, now)) {
      continue;
    }

    const finalAmountCents = computeFinalAmountCents(appointment);

    if (!finalAmountCents) {
      await prisma.autoscuolaAppointment.update({
        where: { id: appointment.id },
        data: {
          paymentStatus: "waived",
          invoiceStatus: "not_required",
        },
      });
      continue;
    }

    const paidCents = toCents(appointment.paidAmount);
    const dueCents = Math.max(0, finalAmountCents - paidCents);

    if (!dueCents) {
      await settleAppointmentPaymentStatus({
        prisma,
        appointmentId: appointment.id,
        explicitFinalAmountCents: finalAmountCents,
      });
      continue;
    }

    await queueAndAttemptPhasePayment({
      prisma,
      appointment,
      phase: "settlement",
      amountCents: dueCents,
    });
    attempted += 1;
  }

  return { attempted };
}

export async function processAutoscuolaAppointmentSettlementNow({
  prisma = defaultPrisma,
  appointmentId,
  now = new Date(),
}: {
  prisma?: PrismaClientLike;
  appointmentId: string;
  now?: Date;
}) {
  const appointment = await prisma.autoscuolaAppointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      companyId: true,
      studentId: true,
      paymentRequired: true,
      paymentStatus: true,
      status: true,
      startsAt: true,
      endsAt: true,
      priceAmount: true,
      penaltyAmount: true,
      paidAmount: true,
      penaltyCutoffAt: true,
      cancelledAt: true,
    },
  });

  if (!appointment || !appointment.paymentRequired) {
    return { attempted: false, skipped: true };
  }

  if (!isFinalizable(appointment, now)) {
    return { attempted: false, skipped: true };
  }

  const finalAmountCents = computeFinalAmountCents(appointment);

  if (!finalAmountCents) {
    await prisma.autoscuolaAppointment.update({
      where: { id: appointment.id },
      data: {
        paymentStatus: "waived",
        invoiceStatus: "not_required",
      },
    });
    return { attempted: false, skipped: true };
  }

  const paidCents = toCents(appointment.paidAmount);
  const dueCents = Math.max(0, finalAmountCents - paidCents);

  if (!dueCents) {
    await settleAppointmentPaymentStatus({
      prisma,
      appointmentId: appointment.id,
      explicitFinalAmountCents: finalAmountCents,
    });
    return { attempted: false, skipped: true };
  }

  await queueAndAttemptPhasePayment({
    prisma,
    appointment,
    phase: "settlement",
    amountCents: dueCents,
  });

  return { attempted: true, skipped: false };
}

export async function processAutoscuolaPaymentRetries({
  prisma = defaultPrisma,
  now = new Date(),
}: {
  prisma?: PrismaClientLike;
  now?: Date;
}) {
  const retryable = await prisma.autoscuolaAppointmentPayment.findMany({
    where: {
      status: "failed",
      nextAttemptAt: { lte: now },
      attemptCount: { lt: MAX_PAYMENT_ATTEMPTS },
    },
    select: { id: true },
    orderBy: { nextAttemptAt: "asc" },
    take: 200,
  });

  for (const payment of retryable) {
    await attemptAutomaticPaymentRecord({
      prisma,
      paymentId: payment.id,
    });
  }

  return { retried: retryable.length };
}

const isFicNotReadyError = (error: unknown) => {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes("fatture in cloud non connesso") ||
    message.includes("seleziona l'azienda fic") ||
    message.includes("configura iva e metodo pagamento fic")
  );
};

const createFicInvoiceForAppointment = async ({
  prisma,
  appointment,
  finalAmountCents,
  config,
}: {
  prisma: PrismaClientLike;
  appointment: {
    id: string;
    companyId: string;
    studentId: string;
    startsAt: Date;
    status: string;
    type: string;
    student: {
      id: string;
      name: string;
      email: string;
    };
  };
  finalAmountCents: number;
  config: AutoscuolaPaymentConfig;
}) => {
  if (!config.ficVatTypeId || !config.ficPaymentMethodId) {
    throw new Error("Configura IVA e metodo pagamento FIC nelle impostazioni pagamenti.");
  }

  const { token, entityId } = await getFicConnection({
    prisma,
    companyId: appointment.companyId,
  });

  const studentName = appointment.student.name || appointment.student.email;
  const clientId = await resolveFicClientId({
    prisma,
    companyId: appointment.companyId,
    studentId: appointment.studentId,
    studentName,
    studentEmail: appointment.student.email,
    token,
    entityId,
  });

  const vatTypesPayload = await ficFetch(`/c/${entityId}/info/vat_types`, token, {
    method: "GET",
  });
  const vatTypes = Array.isArray(vatTypesPayload)
    ? vatTypesPayload
    : ((vatTypesPayload as { data?: Array<Record<string, unknown>> } | null)?.data ?? []);

  const vat = vatTypes.find((item) => String(item.id) === config.ficVatTypeId);
  const vatRate = toNumber(vat?.value as number | string | null | undefined);

  const grossAmount = roundAmount(finalAmountCents / 100);
  const netPrice = vatRate > 0 ? roundAmount(grossAmount / (1 + vatRate / 100)) : grossAmount;

  const startsLabel = appointment.startsAt.toLocaleString("it-IT", {
    timeZone: AUTOSCUOLA_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  const buildInvoicePayload = (paymentAmount: number) => ({
    data: {
      type: "invoice",
      entity: {
        id: clientId,
        name: studentName,
      },
      currency: { code: "EUR" },
      language: { code: "it", name: "Italiano" },
      items_list: [
        {
          name: `Guida ${appointment.type} del ${startsLabel}`,
          qty: 1,
          net_price: netPrice,
          vat: { id: config.ficVatTypeId },
        },
      ],
      payment_method: {
        id: Number(config.ficPaymentMethodId),
      },
      payments_list: [
        {
          amount: paymentAmount,
          due_date: getTodayIsoDate(),
        },
      ],
    },
  });

  const createInvoice = async (paymentAmount: number) => {
    const response = await fetch(`https://api-v2.fattureincloud.it/c/${entityId}/issued_documents`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(buildInvoicePayload(paymentAmount)),
    });

    const rawText = await response.text();
    let json: unknown = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      json = null;
    }

    if (!response.ok) {
      const message =
        (json as { error?: { message?: string } } | null)?.error?.message ||
        rawText ||
        "Errore Fatture in Cloud";
      const amountDue = extractFicAmountDue(json);
      return { ok: false as const, message, amountDue };
    }

    return { ok: true as const, data: json };
  };

  let createResult = await createInvoice(grossAmount);
  if (!createResult.ok) {
    const retryAmountDue = createResult.amountDue;
    const shouldRetryWithAmountDue =
      retryAmountDue != null &&
      Number.isFinite(retryAmountDue) &&
      retryAmountDue > 0 &&
      /pagament/i.test(createResult.message);

    if (shouldRetryWithAmountDue) {
      createResult = await createInvoice(roundAmount(retryAmountDue));
    }
  }

  if (!createResult.ok) {
    throw new Error(createResult.message);
  }

  const created = createResult.data;

  const invoiceId =
    (created as { data?: { id?: string | number }; id?: string | number } | null)?.data?.id ??
    (created as { id?: string | number } | null)?.id;

  if (invoiceId == null) {
    throw new Error("Impossibile recuperare ID fattura FIC.");
  }

  return String(invoiceId);
};

export async function processAutoscuolaInvoiceFinalization({
  prisma = defaultPrisma,
  now = new Date(),
}: {
  prisma?: PrismaClientLike;
  now?: Date;
}) {
  const appointments = await prisma.autoscuolaAppointment.findMany({
    where: {
      paymentRequired: true,
      OR: [
        // invoiceId null ma non già completato senza FIC
        { invoiceId: null, invoiceStatus: { not: "issued_stripe" } },
        { invoiceStatus: { in: ["pending", "failed", "pending_fic"] } },
      ],
      status: {
        in: ["scheduled", "confirmed", "checked_in", "completed", "no_show", "cancelled"],
      },
    },
    include: {
      student: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });

  let issued = 0;
  for (const appointment of appointments) {
    // Studentless exam placeholders never require payment/invoicing.
    if (!appointment.studentId || !appointment.student) {
      continue;
    }
    if (!isFinalizable(appointment, now)) {
      continue;
    }

    const finalAmountCents = computeFinalAmountCents(appointment);

    if (finalAmountCents === 0) {
      await prisma.autoscuolaAppointment.update({
        where: { id: appointment.id },
        data: {
          invoiceStatus: "not_required",
          paymentStatus: "waived",
        },
      });
      continue;
    }

    if (toCents(appointment.paidAmount) < finalAmountCents) {
      continue;
    }

    if (appointment.invoiceId) {
      if (appointment.invoiceStatus !== "issued") {
        await prisma.autoscuolaAppointment.update({
          where: { id: appointment.id },
          data: { invoiceStatus: "issued" },
        });
      }
      continue;
    }

    try {
      const config = await getAutoscuolaPaymentConfig({
        prisma,
        companyId: appointment.companyId,
      });
      const invoiceId = await createFicInvoiceForAppointment({
        prisma,
        // studentId/student are non-null past the placeholder guard above; restate
        // them so the narrowed (non-null) types flow through the spread.
        appointment: { ...appointment, studentId: appointment.studentId, student: appointment.student },
        finalAmountCents,
        config,
      });

      await prisma.autoscuolaAppointment.update({
        where: { id: appointment.id },
        data: {
          invoiceId,
          invoiceStatus: "issued",
          paymentStatus: "paid",
        },
      });
      issued += 1;
    } catch (error) {
      const ficNotConfigured = isFicNotReadyError(error);
      const failureMessage =
        error instanceof Error ? error.message : "Errore sconosciuto durante emissione fattura.";

      if (ficNotConfigured) {
        // FIC non connesso o non configurato, ma il pagamento Stripe è già incassato.
        // Completiamo il flusso senza documento FIC: la ricevuta Stripe è disponibile
        // tramite getMobileAppointmentPaymentDocument() come fallback.
        await prisma.autoscuolaAppointment.update({
          where: { id: appointment.id },
          data: {
            invoiceStatus: "issued_stripe",
            paymentStatus: "paid",
          },
        });
        issued += 1;
      } else {
        // Errore FIC reale (API error, token scaduto non recuperabile, ecc.) → failed
        await prisma.autoscuolaAppointment.update({
          where: { id: appointment.id },
          data: { invoiceStatus: "failed" },
        });

        const recentLog = await prisma.autoscuolaAppointmentPayment.findFirst({
          where: {
            appointmentId: appointment.id,
            phase: "invoice",
            status: "failed",
          },
          orderBy: { createdAt: "desc" },
          select: {
            createdAt: true,
            failureMessage: true,
          },
        });

        const isDuplicateRecentLog =
          Boolean(recentLog) &&
          recentLog?.failureMessage === failureMessage &&
          Date.now() - recentLog.createdAt.getTime() < 30 * 60 * 1000;

        if (!isDuplicateRecentLog) {
          await prisma.autoscuolaAppointmentPayment.create({
            data: {
              appointmentId: appointment.id,
              companyId: appointment.companyId,
              studentId: appointment.studentId,
              phase: "invoice",
              amount: toDecimal(0),
              currency: "EUR",
              status: "failed",
              attemptCount: 1,
              nextAttemptAt: null,
              failureCode: "fic_invoice_error",
              failureMessage,
            },
          });
        }
        console.error("Autoscuola FIC invoice error", error);
      }
    }
  }

  return { issued };
}

export async function getMobileStudentPaymentProfile({
  prisma = defaultPrisma,
  companyId,
  studentId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
}) {
  const [config, profile, insoluti, creditsBalance] = await Promise.all([
    getAutoscuolaPaymentConfig({ prisma, companyId }),
    prisma.autoscuolaStudentPaymentProfile.findUnique({
      where: {
        companyId_studentId: {
          companyId,
          studentId,
        },
      },
    }),
    prisma.autoscuolaAppointment.findMany({
      where: {
        companyId,
        studentId,
        paymentRequired: true,
        paymentStatus: "insoluto",
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        status: true,
        priceAmount: true,
        penaltyAmount: true,
        penaltyCutoffAt: true,
        paidAmount: true,
        cancelledAt: true,
      },
      orderBy: { startsAt: "asc" },
      take: 10,
    }),
    prisma.autoscuolaStudentLessonCreditBalance.findUnique({
      where: {
        companyId_studentId: {
          companyId,
          studentId,
        },
      },
      select: {
        availableCredits: true,
      },
    }),
  ]);

  let paymentMethodSummary: {
    id: string;
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
  } | null = null;

  if (profile?.stripeDefaultPaymentMethodId) {
    try {
      const stripe = getStripe();
      const paymentMethod = await stripe.paymentMethods.retrieve(
        profile.stripeDefaultPaymentMethodId,
      );
      if (paymentMethod.type === "card" && paymentMethod.card) {
        paymentMethodSummary = {
          id: paymentMethod.id,
          brand: paymentMethod.card.brand,
          last4: paymentMethod.card.last4,
          expMonth: paymentMethod.card.exp_month,
          expYear: paymentMethod.card.exp_year,
        };
      }
    } catch {
      paymentMethodSummary = null;
    }
  }

  const outstanding = insoluti.map((appointment) => {
    const finalAmountCents = computeFinalAmountCents(appointment);
    const dueCents = Math.max(0, finalAmountCents - toCents(appointment.paidAmount));
    return {
      appointmentId: appointment.id,
      startsAt: appointment.startsAt,
      amountDue: roundAmount(dueCents / 100),
      status: appointment.status,
    };
  });

  return {
    autoPaymentsEnabled: config.enabled,
    lessonCreditFlowEnabled: config.lessonCreditFlowEnabled,
    lessonCreditsRequired: config.lessonCreditsRequired,
    hasPaymentMethod: Boolean(paymentMethodSummary),
    paymentMethod: paymentMethodSummary,
    blockedByInsoluti: outstanding.length > 0,
    outstanding,
    lessonCreditsAvailable: Math.max(0, creditsBalance?.availableCredits ?? 0),
    // REG-783: unità del saldo e saldo già scritto («5 ore e 30», «3 guide»),
    // così un'app che non conosce i minuti non mostra «330 crediti».
    lessonCreditsUnit: config.lessonCreditUnit,
    lessonCreditsLabel: formatCredits(config.lessonCreditUnit, Math.max(0, creditsBalance?.availableCredits ?? 0)),
  };
}

export async function getMobileStudentPaymentHistory({
  prisma = defaultPrisma,
  companyId,
  studentId,
  limit = 30,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  limit?: number;
}) {
  const rows = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId,
      studentId,
      paymentRequired: true,
    },
    include: {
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
        },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
    orderBy: { startsAt: "desc" },
    take: Math.max(1, Math.min(100, Math.trunc(limit))),
  });

  return rows.map((appointment) => {
    const finalAmountCents = computeFinalAmountCents(appointment);
    const paidCents = toCents(appointment.paidAmount);
    const latestSucceeded = appointment.payments.find(
      (payment) => normalizeStatus(payment.status) === "succeeded",
    );

    return {
      appointmentId: appointment.id,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      lessonStatus: appointment.status,
      paymentStatus: appointment.paymentStatus,
      priceAmount: toNumber(appointment.priceAmount),
      penaltyAmount: toNumber(appointment.penaltyAmount),
      finalAmount: roundAmount(finalAmountCents / 100),
      paidAmount: toNumber(appointment.paidAmount),
      dueAmount: roundAmount(Math.max(0, finalAmountCents - paidCents) / 100),
      invoiceStatus: appointment.invoiceStatus,
      instructorName: appointment.instructor?.name ?? null,
      vehicleName: appointment.vehicle?.name ?? null,
      latestPaidAt: latestSucceeded?.paidAt ?? latestSucceeded?.createdAt ?? null,
      payments: appointment.payments.map((payment) => ({
        id: payment.id,
        phase: payment.phase,
        status: payment.status,
        amount: toNumber(payment.amount),
        attemptCount: payment.attemptCount,
        nextAttemptAt: payment.nextAttemptAt,
        failureCode: payment.failureCode,
        failureMessage: payment.failureMessage,
        createdAt: payment.createdAt,
        paidAt: payment.paidAt,
      })),
    };
  });
}

const normalizePublicDocumentUrl = (value: unknown) => {
  const url = asStringOrNull(value);
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (/^\/\//.test(url)) return `https:${url}`;
  return null;
};

export async function getMobileAppointmentPaymentDocument({
  prisma = defaultPrisma,
  companyId,
  studentId,
  appointmentId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  appointmentId: string;
}) {
  const appointment = await prisma.autoscuolaAppointment.findFirst({
    where: {
      id: appointmentId,
      companyId,
      studentId,
      paymentRequired: true,
    },
    select: {
      id: true,
      invoiceId: true,
      invoiceStatus: true,
      type: true,
      startsAt: true,
      paidAmount: true,
      company: { select: { name: true } },
      student: { select: { name: true, email: true } },
      payments: {
        where: { status: "succeeded" },
        select: {
          id: true,
          stripeChargeId: true,
          paidAt: true,
          createdAt: true,
        },
        orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
        take: 10,
      },
    },
  });

  if (!appointment) {
    throw new Error("Pagamento non trovato.");
  }
  // Studentless exam placeholders never carry payments/receipts.
  if (!appointment.student) {
    return null;
  }

  const resolveStripeReceipt = async () => {
    const stripe = getStripe();
    for (const payment of appointment.payments) {
      if (!payment.stripeChargeId) continue;
      try {
        const charge = await stripe.charges.retrieve(payment.stripeChargeId);
        const receiptUrl = normalizePublicDocumentUrl(charge.receipt_url);
        if (!receiptUrl) continue;

        return {
          documentType: "receipt" as const,
          label: "Ricevuta pagamento",
          viewUrl: receiptUrl,
          shareMode: "link" as const,
          shareUrl: receiptUrl,
          invoiceId: appointment.invoiceId,
          invoiceStatus: appointment.invoiceStatus,
          source: "stripe" as const,
        };
      } catch {
        // keep trying older successful charges
      }
    }

    return null;
  };

  // For all completed payments (with or without FIC) we generate a branded
  // Reglo receipt PDF — the student always receives a receipt, never the
  // FIC accounting invoice (which is for the driving school's bookkeeping).
  const completedStatus = normalizeStatus(appointment.invoiceStatus);
  if (completedStatus === "issued" || completedStatus === "issued_stripe") {
    try {
      const latestPayment = appointment.payments[0] ?? null;
      const paidAt = latestPayment?.paidAt ?? latestPayment?.createdAt ?? null;

      const receiptUrl = await generateAndUploadReceipt({
        appointmentId: appointment.id,
        companyName: appointment.company.name,
        studentName: appointment.student.name ?? appointment.student.email,
        studentEmail: appointment.student.email,
        lessonType: appointment.type,
        startsAt: appointment.startsAt,
        paidAmount: Number(appointment.paidAmount),
        paidAt,
      });

      return {
        documentType: "receipt" as const,
        label: "Ricevuta pagamento",
        viewUrl: receiptUrl,
        shareMode: "file" as const,
        shareUrl: receiptUrl,
        invoiceId: appointment.invoiceId,
        invoiceStatus: appointment.invoiceStatus,
        source: "reglo" as const,
      };
    } catch {
      // Receipt generation failed — fall through to legacy fallbacks below
    }
  }

  // Legacy fallback 1: FIC invoice URL (only reached if Reglo receipt generation failed)
  if (appointment.invoiceId && normalizeStatus(appointment.invoiceStatus) === "issued") {
    try {
      const { token, entityId } = await getFicConnection({
        prisma,
        companyId,
      });
      const payload = await ficFetch(
        `/c/${entityId}/issued_documents/${appointment.invoiceId}`,
        token,
        { method: "GET" },
      );

      const documentPayload = (payload as { data?: Record<string, unknown> } | null)?.data ?? {};
      const invoiceUrl =
        normalizePublicDocumentUrl(documentPayload.url) ??
        normalizePublicDocumentUrl(documentPayload.attachment_url);

      if (invoiceUrl) {
        return {
          documentType: "invoice" as const,
          label: "Fattura",
          viewUrl: invoiceUrl,
          shareMode: "file" as const,
          shareUrl: invoiceUrl,
          invoiceId: appointment.invoiceId,
          invoiceStatus: appointment.invoiceStatus,
          source: "fic" as const,
        };
      }
    } catch {
      // fallback to stripe receipt if available
    }
  }

  const stripeReceipt = await resolveStripeReceipt();
  if (stripeReceipt) {
    return stripeReceipt;
  }

  return {
    documentType: "none" as const,
    label: "Documento non disponibile",
    viewUrl: null,
    shareMode: "none" as const,
    shareUrl: null,
    invoiceId: appointment.invoiceId,
    invoiceStatus: appointment.invoiceStatus,
    source: "none" as const,
  };
}

export async function createStudentSetupIntent({
  prisma = defaultPrisma,
  companyId,
  studentId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
}) {
  const rawProfile = await getOrCreateStudentPaymentProfile({
    prisma,
    companyId,
    studentId,
  });
  const profile = await ensureStripeCustomerForProfile({
    prisma,
    profile: {
      id: rawProfile.id,
      companyId,
      studentId,
      stripeCustomerId: rawProfile.stripeCustomerId,
      stripeDefaultPaymentMethodId: rawProfile.stripeDefaultPaymentMethodId,
      status: rawProfile.status,
    },
  });

  const stripe = getStripe();

  const [setupIntent, ephemeralKey] = await Promise.all([
    stripe.setupIntents.create({
      customer: profile.stripeCustomerId,
      usage: "off_session",
      payment_method_types: ["card"],
      metadata: {
        kind: "autoscuola_payment_method_setup",
        companyId,
        studentId,
      },
    }),
    stripe.ephemeralKeys.create(
      { customer: profile.stripeCustomerId },
      { apiVersion: STRIPE_EPHEMERAL_API_VERSION as never },
    ),
  ]);

  return {
    customerId: profile.stripeCustomerId,
    ephemeralKey: ephemeralKey.secret,
    setupIntentClientSecret: setupIntent.client_secret,
    setupIntentId: setupIntent.id,
  };
}

export async function confirmStudentPaymentMethod({
  prisma = defaultPrisma,
  companyId,
  studentId,
  setupIntentId,
  paymentMethodId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  setupIntentId?: string | null;
  paymentMethodId?: string | null;
}) {
  const rawProfile = await getOrCreateStudentPaymentProfile({
    prisma,
    companyId,
    studentId,
  });
  const profile = await ensureStripeCustomerForProfile({
    prisma,
    profile: {
      id: rawProfile.id,
      companyId,
      studentId,
      stripeCustomerId: rawProfile.stripeCustomerId,
      stripeDefaultPaymentMethodId: rawProfile.stripeDefaultPaymentMethodId,
      status: rawProfile.status,
    },
  });
  const stripe = getStripe();

  let resolvedPaymentMethodId = paymentMethodId?.trim() || null;

  if (!resolvedPaymentMethodId && setupIntentId) {
    try {
      const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);
      const paymentMethod =
        typeof setupIntent.payment_method === "string"
          ? setupIntent.payment_method
          : setupIntent.payment_method?.id;
      resolvedPaymentMethodId = paymentMethod ?? null;
    } catch (error) {
      if (!isStripeMissingSetupIntentError(error)) {
        throw error;
      }
      // Fallback: setup intent not found (often test/live key mismatch or stale setup intent).
      // Try resolving an already attached card before failing hard.
      const methods = await stripe.paymentMethods.list({
        customer: profile.stripeCustomerId,
        type: "card",
        limit: 1,
      });
      resolvedPaymentMethodId = methods.data[0]?.id ?? null;
      if (!resolvedPaymentMethodId) {
        throw new Error(
          "Setup pagamento non valido. Verifica che app e backend usino chiavi Stripe dello stesso ambiente (test o live).",
        );
      }
    }
  }

  if (!resolvedPaymentMethodId) {
    const methods = await stripe.paymentMethods.list({
      customer: profile.stripeCustomerId,
      type: "card",
      limit: 1,
    });
    resolvedPaymentMethodId = methods.data[0]?.id ?? null;
  }

  if (!resolvedPaymentMethodId) {
    throw new Error("Nessun metodo di pagamento trovato.");
  }

  await stripe.customers.update(profile.stripeCustomerId, {
    invoice_settings: {
      default_payment_method: resolvedPaymentMethodId,
    },
  });

  const paymentMethod = await stripe.paymentMethods.retrieve(resolvedPaymentMethodId);

  const updated = await prisma.autoscuolaStudentPaymentProfile.update({
    where: {
      companyId_studentId: {
        companyId,
        studentId,
      },
    },
    data: {
      stripeDefaultPaymentMethodId: resolvedPaymentMethodId,
      status: "active",
    },
  });

  return {
    id: updated.id,
    paymentMethod:
      paymentMethod.type === "card" && paymentMethod.card
        ? {
            id: paymentMethod.id,
            brand: paymentMethod.card.brand,
            last4: paymentMethod.card.last4,
            expMonth: paymentMethod.card.exp_month,
            expYear: paymentMethod.card.exp_year,
          }
        : null,
  };
}

export async function removeStudentPaymentMethod({
  prisma = defaultPrisma,
  companyId,
  studentId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
}) {
  const profile = await prisma.autoscuolaStudentPaymentProfile.findUnique({
    where: {
      companyId_studentId: {
        companyId,
        studentId,
      },
    },
  });

  if (!profile) {
    return { removed: false };
  }

  const stripe = getStripe();
  const knownDefaultMethodId = profile.stripeDefaultPaymentMethodId;

  try {
    const customer = await stripe.customers.retrieve(profile.stripeCustomerId);
    if (customer && !customer.deleted) {
      const customerDefaultMethodId =
        typeof customer.invoice_settings.default_payment_method === "string"
          ? customer.invoice_settings.default_payment_method
          : customer.invoice_settings.default_payment_method?.id ?? null;
      const methodToDetach = knownDefaultMethodId ?? customerDefaultMethodId;

      await stripe.customers.update(profile.stripeCustomerId, {
        invoice_settings: {
          default_payment_method: "",
        },
      });

      if (methodToDetach) {
        try {
          await stripe.paymentMethods.detach(methodToDetach);
        } catch (error) {
          if (
            !(error instanceof Stripe.errors.StripeError) ||
            (error.code !== "resource_missing" && error.code !== "payment_method_unexpected_state")
          ) {
            throw error;
          }
        }
      }
    }
  } catch (error) {
    if (!isStripeMissingCustomerError(error)) {
      throw error;
    }
  }

  await prisma.autoscuolaStudentPaymentProfile.update({
    where: { id: profile.id },
    data: {
      stripeDefaultPaymentMethodId: null,
      status: "requires_update",
    },
  });

  return { removed: true };
}

export async function createManualRecoveryIntent({
  prisma = defaultPrisma,
  companyId,
  studentId,
  appointmentId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  appointmentId: string;
}) {
  const appointment = await prisma.autoscuolaAppointment.findFirst({
    where: {
      id: appointmentId,
      companyId,
      studentId,
      paymentRequired: true,
      paymentStatus: "insoluto",
    },
    select: {
      id: true,
      companyId: true,
      studentId: true,
      status: true,
      startsAt: true,
      endsAt: true,
      priceAmount: true,
      penaltyAmount: true,
      paidAmount: true,
      paymentRequired: true,
      penaltyCutoffAt: true,
      cancelledAt: true,
    },
  });

  if (!appointment) {
    throw new Error("Guida non trovata o non pagabile.");
  }

  const finalAmountCents = computeFinalAmountCents(appointment);
  const dueCents = Math.max(0, finalAmountCents - toCents(appointment.paidAmount));

  if (!dueCents) {
    await settleAppointmentPaymentStatus({
      prisma,
      appointmentId,
      explicitFinalAmountCents: finalAmountCents,
    });
    throw new Error("Nessun importo da saldare.");
  }

  const rawProfile = await getOrCreateStudentPaymentProfile({
    prisma,
    companyId,
    studentId,
  });
  const profile = await ensureStripeCustomerForProfile({
    prisma,
    profile: {
      id: rawProfile.id,
      companyId,
      studentId,
      stripeCustomerId: rawProfile.stripeCustomerId,
      stripeDefaultPaymentMethodId: rawProfile.stripeDefaultPaymentMethodId,
      status: rawProfile.status,
    },
  });
  const destinationAccountId = await getAutoscuolaStripeDestinationAccountId({
    prisma,
    companyId,
  });

  const payment = await prisma.autoscuolaAppointmentPayment.create({
    data: {
      appointmentId,
      companyId,
      studentId,
      profileId: profile.id,
      phase: "manual_recovery",
      amount: toDecimal(dueCents / 100),
      currency: "EUR",
      status: "pending",
      attemptCount: 0,
    },
  });

  const stripe = getStripe();
  const [paymentIntent, ephemeralKey] = await Promise.all([
    stripe.paymentIntents.create({
      amount: dueCents,
      currency: "eur",
      customer: profile.stripeCustomerId,
      automatic_payment_methods: {
        enabled: true,
      },
      setup_future_usage: "off_session",
      on_behalf_of: destinationAccountId,
      transfer_data: {
        destination: destinationAccountId,
      },
      metadata: {
        kind: "autoscuola_appointment_payment",
        appointmentId,
        appointmentPaymentId: payment.id,
        companyId,
        studentId,
        phase: "manual_recovery",
      },
    }),
    stripe.ephemeralKeys.create(
      { customer: profile.stripeCustomerId },
      { apiVersion: STRIPE_EPHEMERAL_API_VERSION as never },
    ),
  ]);

  await prisma.autoscuolaAppointmentPayment.update({
    where: { id: payment.id },
    data: {
      stripePaymentIntentId: paymentIntent.id,
      status: "processing",
    },
  });

  return {
    customerId: profile.stripeCustomerId,
    ephemeralKey: ephemeralKey.secret,
    paymentIntentClientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amountDue: roundAmount(dueCents / 100),
  };
}

export async function finalizeManualRecoveryIntent({
  prisma = defaultPrisma,
  companyId,
  studentId,
  appointmentId,
  paymentIntentId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  studentId: string;
  appointmentId: string;
  paymentIntentId: string;
}) {
  const payment = await prisma.autoscuolaAppointmentPayment.findFirst({
    where: {
      appointmentId,
      companyId,
      studentId,
      stripePaymentIntentId: paymentIntentId,
      phase: "manual_recovery",
    },
    include: {
      appointment: {
        select: {
          id: true,
          status: true,
          paymentRequired: true,
          priceAmount: true,
          penaltyAmount: true,
          paidAmount: true,
          penaltyCutoffAt: true,
          cancelledAt: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!payment || !payment.appointment) {
    throw new Error("Pagamento non trovato.");
  }

  const stripe = getStripe();
  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

  if (paymentIntent.status === "succeeded") {
    const chargeId =
      typeof paymentIntent.latest_charge === "string"
        ? paymentIntent.latest_charge
        : paymentIntent.latest_charge?.id ?? null;

    if (payment.status !== "succeeded") {
      await prisma.autoscuolaAppointmentPayment.update({
        where: { id: payment.id },
        data: {
          status: "succeeded",
          paidAt: new Date(),
          attemptCount: Math.max(payment.attemptCount, 1),
          stripeChargeId: chargeId,
          failureCode: null,
          failureMessage: null,
          nextAttemptAt: null,
        },
      });

      await prisma.autoscuolaAppointment.update({
        where: { id: appointmentId },
        data: {
          paidAmount: {
            increment: payment.amount,
          },
        },
      });
    }

    const finalAmountCents = computeFinalAmountCents(payment.appointment);
    await settleAppointmentPaymentStatus({
      prisma,
      appointmentId,
      explicitFinalAmountCents: finalAmountCents,
    });

    return { success: true, status: "succeeded" as const };
  }

  if (paymentIntent.status === "processing") {
    return { success: false, status: "processing" as const };
  }

  await prisma.autoscuolaAppointmentPayment.update({
    where: { id: payment.id },
    data: {
      status: "failed",
      failureCode: paymentIntent.last_payment_error?.code ?? "manual_payment_failed",
      failureMessage: paymentIntent.last_payment_error?.message ?? "Pagamento non riuscito.",
      nextAttemptAt: null,
    },
  });

  return {
    success: false,
    status: "failed" as const,
    message: paymentIntent.last_payment_error?.message ?? "Pagamento non riuscito.",
  };
}

export async function getAutoscuolaPaymentsOverview({
  prisma = defaultPrisma,
  companyId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
}) {
  const now = new Date();
  const [totalRequired, paidCount, insolutiCount, pendingPenaltyCount, partialCount] = await Promise.all([
    prisma.autoscuolaAppointment.count({
      where: {
        companyId,
        paymentRequired: true,
        startsAt: { gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) },
      },
    }),
    prisma.autoscuolaAppointment.count({
      where: {
        companyId,
        paymentRequired: true,
        paymentStatus: "paid",
      },
    }),
    prisma.autoscuolaAppointment.count({
      where: {
        companyId,
        paymentRequired: true,
        paymentStatus: "insoluto",
      },
    }),
    prisma.autoscuolaAppointment.count({
      where: {
        companyId,
        paymentRequired: true,
        paymentStatus: "pending_penalty",
      },
    }),
    prisma.autoscuolaAppointment.count({
      where: {
        companyId,
        paymentRequired: true,
        paymentStatus: "partial_paid",
      },
    }),
  ]);

  return {
    totalRequired,
    paidCount,
    insolutiCount,
    pendingPenaltyCount,
    partialCount,
  };
}

export async function getAutoscuolaPaymentsAppointments({
  prisma = defaultPrisma,
  companyId,
  limit = 100,
  cursor,
  paymentAttemptsLimit = 5,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  limit?: number;
  cursor?: string | null;
  paymentAttemptsLimit?: number;
}) {
  const normalizedLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
  const normalizedAttemptsLimit = Math.max(
    1,
    Math.min(20, Math.trunc(paymentAttemptsLimit)),
  );

  const appointments = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId,
      paymentRequired: true,
    },
    include: {
      student: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        take: normalizedAttemptsLimit,
      },
    },
    orderBy: { startsAt: "desc" },
    ...(cursor
      ? {
          cursor: { id: cursor },
          skip: 1,
        }
      : {}),
    take: normalizedLimit,
  });

  return appointments.map((appointment) => {
    const finalAmountCents = computeFinalAmountCents(appointment);
    const paidCents = toCents(appointment.paidAmount);
    return {
      id: appointment.id,
      startsAt: appointment.startsAt,
      status: appointment.status,
      paymentStatus: appointment.paymentStatus,
      priceAmount: toNumber(appointment.priceAmount),
      penaltyAmount: toNumber(appointment.penaltyAmount),
      paidAmount: toNumber(appointment.paidAmount),
      finalAmount: roundAmount(finalAmountCents / 100),
      dueAmount: roundAmount(Math.max(0, finalAmountCents - paidCents) / 100),
      invoiceId: appointment.invoiceId,
      invoiceStatus: appointment.invoiceStatus,
      student: appointment.student,
      payments: appointment.payments.map((payment) => ({
        id: payment.id,
        phase: payment.phase,
        status: payment.status,
        amount: toNumber(payment.amount),
        attemptCount: payment.attemptCount,
        nextAttemptAt: payment.nextAttemptAt,
        failureCode: payment.failureCode,
        failureMessage: payment.failureMessage,
        createdAt: payment.createdAt,
        paidAt: payment.paidAt,
      })),
    };
  });
}

export async function getAutoscuolaPaymentAppointmentLogs({
  prisma = defaultPrisma,
  companyId,
  appointmentId,
}: {
  prisma?: PrismaClientLike;
  companyId: string;
  appointmentId: string;
}) {
  const appointment = await prisma.autoscuolaAppointment.findFirst({
    where: {
      id: appointmentId,
      companyId,
      paymentRequired: true,
    },
    include: {
      student: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      payments: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!appointment) {
    return null;
  }

  const finalAmountCents = computeFinalAmountCents(appointment);
  const paidCents = toCents(appointment.paidAmount);
  return {
    id: appointment.id,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    status: appointment.status,
    paymentStatus: appointment.paymentStatus,
    priceAmount: toNumber(appointment.priceAmount),
    penaltyAmount: toNumber(appointment.penaltyAmount),
    paidAmount: toNumber(appointment.paidAmount),
    finalAmount: roundAmount(finalAmountCents / 100),
    dueAmount: roundAmount(Math.max(0, finalAmountCents - paidCents) / 100),
    invoiceId: appointment.invoiceId,
    invoiceStatus: appointment.invoiceStatus,
    student: appointment.student,
    payments: appointment.payments.map((payment) => ({
      id: payment.id,
      phase: payment.phase,
      status: payment.status,
      amount: toNumber(payment.amount),
      attemptCount: payment.attemptCount,
      nextAttemptAt: payment.nextAttemptAt,
      failureCode: payment.failureCode,
      failureMessage: payment.failureMessage,
      createdAt: payment.createdAt,
      paidAt: payment.paidAt,
      stripePaymentIntentId: payment.stripePaymentIntentId,
      stripeChargeId: payment.stripeChargeId,
    })),
  };
}

export async function markAppointmentCancelledAt({
  prisma = defaultPrisma,
  appointmentId,
  cancelledAt = new Date(),
}: {
  prisma?: PrismaClientLike;
  appointmentId: string;
  cancelledAt?: Date;
}) {
  await prisma.autoscuolaAppointment.update({
    where: { id: appointmentId },
    data: {
      cancelledAt,
    },
  });
}
