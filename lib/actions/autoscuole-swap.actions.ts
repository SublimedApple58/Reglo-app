"use server";

import { APP_BLOCKED_CODE, APP_BLOCKED_MESSAGE, isStudentAppBlocked } from "@/lib/autoscuole/fascicolo/app-block";
import {
  loadLocationAssignmentContext,
  studentCanTakeLocation,
} from "@/lib/autoscuole/location-booking";
import { OFFER_CHANNELS } from "@/lib/autoscuole/channel-cascade";
import { z } from "zod";
import { prisma } from "@/db/prisma";
import {
  countStudentWeeklyLessons,
  exceedsWeeklyLimit,
  formatWeeklyLimit,
  formatWeeklyUsage,
  lessonMinutes,
} from "@/lib/autoscuole/weekly-lessons";
import { formatError } from "@/lib/utils";
import { requireServiceAccess } from "@/lib/service-access";
import { sendDynamicEmail } from "@/email";
import { deliverWhatsApp, firstNameFor } from "@/lib/autoscuole/whatsapp-delivery";
import { describeWhen } from "@/lib/autoscuole/exam-notifications";
// REG-604: punto di invio unico. Le offerte conservano `slotFillChannels`.
import {
  EVENT_CHANNELS_WITH_WHATSAPP,
  notifyAutoscuolaUser,
  notifyAutoscuolaUsers,
  PUSH_ONLY,
} from "@/lib/autoscuole/notify";
import { sendAutoscuolaPushToUsers } from "@/lib/autoscuole/push";
import {
  checkLessonCredits,
  consumeLessonCreditIfAvailable,
  getAutoscuolaPaymentConfig,
  lessonCreditsTitle,
  refundAppointmentCredit,
} from "@/lib/autoscuole/payments";
import { creditCost } from "@/lib/autoscuole/lesson-credit-unit";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  invalidateAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import { getAutoscuolaSettingsForCompany } from "@/lib/actions/autoscuole-settings.actions";
import { vehicleServesLicense } from "@/lib/autoscuole/license";
import {
  appointmentSwapBlockReason,
  INSTRUCTOR_SWAP_BLOCK_MESSAGES,
  SWAP_BLOCK_MESSAGES,
} from "@/lib/autoscuole/swap-rules";
import { filterStudentsByBookingChannel } from "@/lib/autoscuole/student-booking-policy-loader";
import {
  isStudentInManualFullCluster,
  resolveEffectiveBookingSettings,
  buildCompanyBookingDefaults,
} from "@/lib/autoscuole/instructor-clusters";
import { resolveStudentWeeklyLimit } from "@/lib/autoscuole/student-weekly-limit";
import {
  resolveStudentBookingPause,
  STUDENT_BOOKING_PAUSE_SELECT,
  studentBookingPauseCode,
} from "@/lib/autoscuole/student-booking-pause";
import { BOOKING_SOURCE } from "@/lib/autoscuole/booking-source";
import { isInstructor, isOwner } from "@/lib/autoscuole/roles";
import { ROLE_FORBIDDEN_MESSAGE, isStudentMember } from "@/lib/autoscuole/access";
import { listSwapOffersVisibleTo } from "@/lib/autoscuole/swap-visibility";
import {
  formatSwapDay,
  formatSwapTime,
  SWAP_ERRORS,
  swapAcceptedPushText,
  swapInstructorPushText,
  swapOfferPushText,
  swapWeeklyLimitText,
} from "@/lib/autoscuole/swap-texts";
import { isAnyExam } from "@/lib/autoscuole/exam-kind";

const AUTOSCUOLA_TIMEZONE = "Europe/Rome";



// ── Helpers ──────────────────────────────────────────────────────────────


const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

const getZonedParts = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: AUTOSCUOLA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map((p) => [p.type, p.value])) as Record<string, string>;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour === "24" ? 0 : p.hour),
    minute: Number(p.minute),
    weekday: p.weekday,
  };
};

const SLOT_MINUTES = 30;

const hasAppointmentConflict = (
  appointments: Array<{ startsAt: Date; endsAt: Date | null }>,
  startsAt: Date,
  endsAt: Date | null,
) => {
  const slotEnd = endsAt ?? new Date(startsAt.getTime() + SLOT_MINUTES * 60 * 1000);
  return appointments.some((appointment) => {
    const appointmentEnd =
      appointment.endsAt ??
      new Date(appointment.startsAt.getTime() + SLOT_MINUTES * 60 * 1000);
    return appointment.startsAt < slotEnd && appointmentEnd > startsAt;
  });
};

const getDayBoundsForDate = (date: Date) => {
  const zoned = getZonedParts(date);
  const dayStart = new Date(
    date.getTime() -
      (zoned.hour * 60 + zoned.minute) * 60 * 1000,
  );
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  return { start: dayStart, end: dayEnd };
};

// ── Schemas ──────────────────────────────────────────────────────────────

const createSwapOfferSchema = z.object({
  appointmentId: z.string().uuid(),
});

const getSwapOffersSchema = z.object({
  studentId: z.string().nullish(),
  limit: z.number().int().min(1).max(20).optional(),
});

const respondSwapOfferSchema = z.object({
  offerId: z.string().uuid(),
  studentId: z.string().nullish(),
  response: z.enum(["accept", "decline"]),
});

const getMySwapOffersSchema = z.object({
  studentId: z.string().nullish(),
});

const cancelSwapOfferSchema = z.object({
  offerId: z.string().uuid(),
  studentId: z.string().nullish(),
});

// ── createSwapOffer ─────────────────────────────────────────────────────

export async function createSwapOffer(
  input: z.infer<typeof createSwapOfferSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = createSwapOfferSchema.parse(input);

    const settings = await getAutoscuolaSettingsForCompany(membership.companyId);

    // Check cluster-level swap override for the requesting student
    const { resolveEffectiveBookingSettings, buildCompanyBookingDefaults } = await import("@/lib/autoscuole/instructor-clusters");
    const companyLimits = await (async () => {
      const svc = await prisma.companyService.findFirst({
        where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
        select: { limits: true },
      });
      return (svc?.limits ?? {}) as Record<string, unknown>;
    })();
    const companyDefaults = buildCompanyBookingDefaults(companyLimits);
    const effectiveSettings = await resolveEffectiveBookingSettings(membership.companyId, membership.userId, companyDefaults);

    if (!effectiveSettings.swapEnabled) {
      return { success: false, message: SWAP_ERRORS.disabled };
    }

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: {
        id: payload.appointmentId,
        companyId: membership.companyId,
      },
      include: {
        instructor: { select: { id: true, name: true, userId: true } },
        vehicle: { select: { id: true, name: true, licenseCategory: true, transmission: true } },
        student: { select: { id: true, name: true } },
        appointmentVehicles: { where: { role: "follow" }, select: { vehicleId: true } },
      },
    });

    if (!appointment) {
      return { success: false, message: "Guida non trovata." };
    }
    // Non-swappable kinds (shared rule, see swap-rules.ts):
    // - group-lesson seats bypass the group flow's opt-in/license/seat rules
    //   (real incident: a non-opted-in student entered a group lesson via swap);
    //   freeing a seat goes through "Ritira iscrizione" instead.
    // - exams are personal.
    // - auto al seguito reserves two vehicles (phase-1 decision #5).
    const blockReason = appointmentSwapBlockReason({
      type: appointment.type,
      groupLessonId: appointment.groupLessonId,
      hasFollowCar: appointment.appointmentVehicles.length > 0,
    });
    if (blockReason) {
      return { success: false, message: SWAP_BLOCK_MESSAGES[blockReason] };
    }
    if (appointment.studentId !== membership.userId) {
      return { success: false, message: SWAP_ERRORS.notOwner };
    }
    if (!["scheduled", "confirmed"].includes(appointment.status)) {
      return { success: false, message: SWAP_ERRORS.invalidStatus };
    }
    if (appointment.startsAt.getTime() <= Date.now()) {
      return { success: false, message: "La guida è già passata o in corso." };
    }

    // Check no active swap offer for this appointment
    const existingOffer = await prisma.autoscuolaSwapOffer.findFirst({
      where: {
        appointmentId: appointment.id,
        status: "broadcasted",
        expiresAt: { gt: new Date() },
      },
    });
    if (existingOffer) {
      return { success: false, message: SWAP_ERRORS.alreadyOffered };
    }

    const expiresAt = new Date(appointment.startsAt.getTime() - 60 * 60 * 1000);
    if (expiresAt.getTime() <= Date.now()) {
      return { success: false, message: SWAP_ERRORS.tooLate };
    }

    const offer = await prisma.autoscuolaSwapOffer.create({
      data: {
        companyId: membership.companyId,
        appointmentId: appointment.id,
        requestingStudentId: membership.userId,
        status: "broadcasted",
        sentAt: new Date(),
        expiresAt,
      },
    });

    // Determine recipients
    const dayBounds = getDayBoundsForDate(appointment.startsAt);

    // If requesting student is assigned to an autonomous instructor,
    // only notify students in the same cluster.
    const requestingMember = await prisma.companyMember.findFirst({
      where: { companyId: membership.companyId, userId: membership.userId, autoscuolaRole: "STUDENT" },
      select: { assignedInstructorId: true, assignedInstructor: { select: { autonomousMode: true } } },
    });
    const requesterInstructorId = requestingMember?.assignedInstructorId ?? null;
    const clusterInstructorId =
      requestingMember?.assignedInstructorId && requestingMember.assignedInstructor?.autonomousMode
        ? requestingMember.assignedInstructorId
        : null;

    const students = await prisma.companyMember.findMany({
      where: {
        companyId: membership.companyId,
        autoscuolaRole: "STUDENT",
        userId: { not: membership.userId },
        ...(clusterInstructorId ? { assignedInstructorId: clusterInstructorId } : {}),
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, phone: true },
        },
        assignedInstructor: { select: { autonomousMode: true } },
      },
    });

    if (!students.length) {
      return { success: true, data: offer };
    }

    // Allievo in un gruppo autonomo: vede (e può prendere) solo le guide dei
    // compagni del suo gruppo (`listSwapOffersVisibleTo`, respondSwapOffer).
    // Prima la push gli arrivava lo stesso.
    const reachable = students.filter(
      (student) =>
        !(student.assignedInstructorId && student.assignedInstructor?.autonomousMode) ||
        student.assignedInstructorId === requesterInstructorId,
    );

    // License gate (Vehicles module): only notify students whose pursued license
    // matches the offered slot's vehicle — others could never take it.
    const swapVehicle = appointment.vehicle;
    let eligibleStudents =
      settings.vehiclesEnabled && swapVehicle
        ? reachable.filter((student) =>
            vehicleServesLicense(swapVehicle, {
              licenseCategory: student.licenseCategory,
              transmission: student.transmission,
            }),
          )
        : reachable;

    // REG-705d: con la disponibilità per luogo, lo scambio va solo a chi ha il
    // luogo della guida (allievi senza luoghi: tutti).
    if (eligibleStudents.length) {
      const swapLocationCtx = await loadLocationAssignmentContext({
        companyId: membership.companyId,
        studentIds: eligibleStudents.map((s) => s.user.id),
        instructorIds: [],
        rangeStart: appointment.startsAt,
        rangeEnd: appointment.startsAt,
      });
      if (swapLocationCtx.enabled) {
        eligibleStudents = eligibleStudents.filter((student) =>
          studentCanTakeLocation(
            swapLocationCtx.students.get(student.user.id)?.scope,
            appointment.locationId,
            swapLocationCtx.defaultLocationId,
          ),
        );
      }
    }

    if (!eligibleStudents.length) {
      return { success: true, data: offer };
    }

    // REG-837: lo scambio va a tutti gli allievi idonei, senza filtrare per le
    // disponibilità che hanno indicato e senza opzione («Modalità notifica» è
    // stata tolta; `swapNotifyMode` resta nei dati ma non si legge più). Si
    // toglie solo chi ha già una guida in quell'orario: non potrebbe accettare.
    {
      const studentIds = eligibleStudents.map((s) => s.user.id);
      const appointments_ = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: membership.companyId,
          studentId: { in: studentIds },
          status: { not: "cancelled" },
          startsAt: { gte: dayBounds.start, lt: dayBounds.end },
        },
        select: { studentId: true, startsAt: true, endsAt: true },
      });
      const appointmentsByStudent = new Map<string, Array<{ startsAt: Date; endsAt: Date | null }>>();
      for (const apt of appointments_) {
        if (!apt.studentId) continue; // studentless exam placeholder — not a swap candidate
        const list = appointmentsByStudent.get(apt.studentId) ?? [];
        list.push({ startsAt: apt.startsAt, endsAt: apt.endsAt });
        appointmentsByStudent.set(apt.studentId, list);
      }

      eligibleStudents = eligibleStudents.filter((student) => {
        const booked = appointmentsByStudent.get(student.user.id) ?? [];
        return !hasAppointmentConflict(booked, appointment.startsAt, appointment.endsAt);
      });
    }

    if (!eligibleStudents.length) {
      return { success: true, data: offer };
    }

    // Exclude students whose assigned instructor cluster is in manual_full mode
    const manualFullFlags = await Promise.all(
      eligibleStudents.map((s) => isStudentInManualFullCluster(membership.companyId, s.user.id)),
    );
    eligibleStudents = eligibleStudents.filter((_, i) => !manualFullFlags[i]);

    // Niente richiesta a chi non potrebbe accettarla: allievi bloccati o non
    // ancora in pratica. Gli scambi NON dipendono dalla prenotazione «solo
    // eccezioni» (li governa solo swapEnabled).
    const swapAllowed = await filterStudentsByBookingChannel(
      membership.companyId,
      eligibleStudents.map((s) => s.user.id),
      "swap",
    );
    eligibleStudents = eligibleStudents.filter((s) => swapAllowed.has(s.user.id));

    if (!eligibleStudents.length) {
      return { success: true, data: offer };
    }

    // Send notifications
    const service = await prisma.companyService.findFirst({
      where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    // REG-500: le offerte escono solo come push, a prescindere da
  // `slotFillChannels` (vedi `OFFER_CHANNELS`).
  const channels = OFFER_CHANNELS;

    const requesterName = appointment.student?.name ?? "Un allievo";
    const { title, body: message } = swapOfferPushText(requesterName, appointment.startsAt);

    // REG-604: canali di `slotFillChannels`, invariati — `swap_offer` è
    // un'offerta, non un impegno preso, e ha la sua economia di canale.
    await notifyAutoscuolaUsers(
      eligibleStudents.map((student) => ({
        userId: student.user.id,
        email: student.user.email,
        phone: student.user.phone,
      })),
      {
        companyId: membership.companyId,
        kind: "swap_offer",
        audience: "student",
        channels,
        supports: OFFER_CHANNELS,
        title,
        body: message,
        appointmentId: appointment.id,
        data: {
          offerId: offer.id,
          appointmentId: appointment.id,
          startsAt: appointment.startsAt.toISOString(),
        },
      },
    );
    return { success: true, data: offer };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── getSwapOffers ───────────────────────────────────────────────────────

export async function getSwapOffers(
  input: z.infer<typeof getSwapOffersSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getSwapOffersSchema.parse(input);
    // REG-822: lo scambio è dell'allievo che chiama. L'id arriva dalla
    // sessione; quello mandato dal client (`payload`) non viene letto.
    if (!isStudentMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const studentId = membership.userId;
    const now = new Date();
    const limit = payload.limit ?? 5;

    const student = await prisma.companyMember.findFirst({
      where: {
        companyId: membership.companyId,
        autoscuolaRole: "STUDENT",
        userId: studentId,
      },
      select: { userId: true },
    });
    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }

    const visible = await listSwapOffersVisibleTo({
      companyId: membership.companyId,
      studentId,
      limit,
      now,
    });

    return { success: true, data: visible };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── respondSwapOffer ────────────────────────────────────────────────────

export async function respondSwapOffer(
  input: z.infer<typeof respondSwapOfferSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = respondSwapOfferSchema.parse(input);
    // REG-822: lo scambio è dell'allievo che chiama. L'id arriva dalla
    // sessione; quello mandato dal client (`payload`) non viene letto.
    if (!isStudentMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const studentId = membership.userId;

    const student = await prisma.companyMember.findFirst({
      where: {
        companyId: membership.companyId,
        autoscuolaRole: "STUDENT",
        userId: studentId,
      },
      select: { userId: true },
    });
    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }

    const offer = await prisma.autoscuolaSwapOffer.findFirst({
      where: {
        id: payload.offerId,
        companyId: membership.companyId,
        status: "broadcasted",
        expiresAt: { gt: new Date() },
      },
      include: {
        appointment: {
          include: {
            instructor: { select: { name: true, userId: true } },
            student: { select: { id: true, name: true } },
            vehicle: { select: { licenseCategory: true, transmission: true } },
          },
        },
      },
    });

    if (!offer) {
      return { success: false, code: "SLOT_UNAVAILABLE" as const, message: SWAP_ERRORS.notFound };
    }

    // Defense in depth: never let a swap move a group-lesson seat or an exam,
    // even for offers created before this guard existed (see createSwapOffer).
    if (
      offer.appointment.groupLessonId ||
      (offer.appointment.type === "group_lesson" || isAnyExam(offer.appointment.type))
    ) {
      return { success: false, code: "SLOT_UNAVAILABLE" as const, message: SWAP_ERRORS.notTakeable };
    }

    // REG-705d: chi accetta deve avere il luogo della guida.
    if (payload.response === "accept") {
      const acceptLocationCtx = await loadLocationAssignmentContext({
        companyId: membership.companyId,
        studentIds: [studentId],
        instructorIds: [],
        rangeStart: offer.appointment.startsAt,
        rangeEnd: offer.appointment.startsAt,
      });
      if (
        acceptLocationCtx.enabled &&
        !studentCanTakeLocation(
          acceptLocationCtx.students.get(studentId)?.scope,
          offer.appointment.locationId,
          acceptLocationCtx.defaultLocationId,
        )
      ) {
        return { success: false, code: "SLOT_UNAVAILABLE" as const, message: SWAP_ERRORS.wrongLocation };
      }
    }

    // Cluster validation: if accepting student is in a cluster, the offer must be from the same cluster
    if (payload.response === "accept") {
      const acceptingMember = await prisma.companyMember.findFirst({
        where: { companyId: membership.companyId, userId: studentId, autoscuolaRole: "STUDENT" },
        select: {
          assignedInstructorId: true,
          assignedInstructor: { select: { autonomousMode: true } },
          licenseCategory: true,
          transmission: true,
          weeklyBookingLimitExempt: true,
          ...STUDENT_BOOKING_PAUSE_SELECT,
        },
      });

      // Blocco prenotazioni (toggle titolare dal dettaglio allievo): accettare uno
      // scambio riassegna la guida a questo allievo — è a tutti gli effetti una
      // prenotazione, quindi va rifiutata come nel flusso di booking normale.
      // Stessa regola della lista e della prenotazione (REG-1007,
      // `resolveStudentBookingPause`): anche la pausa per debito.
      const acceptPause = acceptingMember
        ? await resolveStudentBookingPause({ companyId: membership.companyId, studentId, member: acceptingMember })
        : null;
      if (acceptPause?.paused) {
        return {
          success: false,
          code: studentBookingPauseCode(acceptPause),
          message: SWAP_ERRORS.blocked,
        };
      }
      // REG-981: app bloccata dalla segreteria («Blocca app»).
      if (acceptingMember && (await isStudentAppBlocked(membership.companyId, studentId))) {
        return { success: false, code: APP_BLOCKED_CODE, message: APP_BLOCKED_MESSAGE };
      }

      if (acceptingMember?.assignedInstructorId && acceptingMember.assignedInstructor?.autonomousMode) {
        const offerCreatorMember = await prisma.companyMember.findFirst({
          where: { companyId: membership.companyId, userId: offer.requestingStudentId, autoscuolaRole: "STUDENT" },
          select: { assignedInstructorId: true },
        });
        if (offerCreatorMember?.assignedInstructorId !== acceptingMember.assignedInstructorId) {
          return { success: false, code: "SLOT_UNAVAILABLE" as const, message: SWAP_ERRORS.otherGroup };
        }
      }

      // License validation (Vehicles module): the taker can only inherit a slot
      // whose vehicle serves their pursued license (a moto student can't take a
      // car slot and vice versa). The swap keeps the original instructor+vehicle.
      const swapSettings = await getAutoscuolaSettingsForCompany(membership.companyId);
      if (
        swapSettings.vehiclesEnabled &&
        offer.appointment.vehicle &&
        !vehicleServesLicense(offer.appointment.vehicle, {
          licenseCategory: acceptingMember?.licenseCategory,
          transmission: acceptingMember?.transmission,
        })
      ) {
        return {
          success: false,
          code: "SLOT_UNAVAILABLE" as const,
          message: SWAP_ERRORS.wrongVehicle,
        };
      }

      // Weekly booking limit: accepting a swap reassigns the slot to this student,
      // i.e. +1 lesson in the slot's ISO week. Like any booking it must respect
      // the student's weekly cap — a hard block (students have no "proceed anyway").
      // Exemptions match the booking flow: per-member exempt + exam priority. The
      // swapped appointment is always a normal guida (group/exam are non-swappable),
      // so no type carve-out is needed. slot_fill etc. don't go through swaps.
      {
        const svc = await prisma.companyService.findFirst({
          where: { companyId: membership.companyId, serviceKey: "AUTOSCUOLE" },
          select: { limits: true },
        });
        const limits = (svc?.limits ?? {}) as Record<string, unknown>;
        const effective = await resolveEffectiveBookingSettings(
          membership.companyId,
          studentId,
          buildCompanyBookingDefaults(limits),
        );
        // Stessa regola della prenotazione (REG-1007, `resolveStudentWeeklyLimit`).
        const studentWeekly = await resolveStudentWeeklyLimit({
          companyId: membership.companyId,
          studentId,
          limits,
          settings: effective,
          weeklyBookingLimitExempt: acceptingMember?.weeklyBookingLimitExempt === true,
        });
        if (studentWeekly) {
          // Guide di guida della settimana della guida scambiata, REG-781.
          const usage = await countStudentWeeklyLessons({
            companyId: membership.companyId,
            studentId,
            at: offer.appointment.startsAt,
            excludeAppointmentId: offer.appointmentId,
            includeGroupLessons: studentWeekly.includeGroupLessons,
          });
          // REG-782: guide o ore (minuti), secondo l'autoscuola o il cluster.
          const limit = studentWeekly.limit;
          const adding = {
            lessons: 1,
            minutes: lessonMinutes(offer.appointment.startsAt, offer.appointment.endsAt),
          };
          if (exceedsWeeklyLimit(limit, usage, adding)) {
            return {
              success: false,
              code: "WEEKLY_LIMIT_REACHED" as const,
              message: swapWeeklyLimitText(formatWeeklyUsage(limit, usage), formatWeeklyLimit(limit)),
            };
          }
        }
      }
    }

    // Crediti obbligatori (REG-783 caso 10, REG-784): chi accetta deve poter
    // pagare la guida per intero, nell'unità di adesso, anche se chi la cede
    // non l'aveva pagata a credito.
    if (payload.response === "accept") {
      const payConfig = await getAutoscuolaPaymentConfig({ companyId: membership.companyId });
      const check = await checkLessonCredits({
        companyId: membership.companyId,
        studentId,
        cost: creditCost(payConfig.lessonCreditUnit, offer.appointment.startsAt, offer.appointment.endsAt),
      });
      if (!check.enough) {
        return {
          success: false,
          code: "LESSON_CREDITS_REQUIRED" as const,
          message: `${lessonCreditsTitle(check)}. Ricarica in segreteria e prendi la guida.`,
          lessonCreditsData: { ...check, title: lessonCreditsTitle(check) },
        };
      }
    }

    if (payload.response === "decline") {
      await prisma.autoscuolaSwapResponse.create({
        data: {
          offerId: offer.id,
          studentId,
          status: "declined",
          respondedAt: new Date(),
        },
      });
      return { success: true, data: { accepted: false } };
    }

    // Accept flow — transactional
    const result = await prisma.$transaction(async (tx) => {
      // Optimistic lock
      const updated = await tx.autoscuolaSwapOffer.updateMany({
        where: { id: offer.id, status: "broadcasted" },
        data: { status: "accepted" },
      });
      if (updated.count === 0) {
        throw new Error(SWAP_ERRORS.alreadyTaken);
      }

      // Create response
      await tx.autoscuolaSwapResponse.create({
        data: {
          offerId: offer.id,
          studentId,
          status: "accepted",
          respondedAt: new Date(),
        },
      });

      // Reassign appointment
      const updatedAppointment = await tx.autoscuolaAppointment.update({
        where: { id: offer.appointmentId },
        data: {
          studentId,
          // REG-847: le guide non sono legate alla pratica (nessuna lo e' mai
          // stata); quella del vecchio allievo non deve passare al nuovo.
          caseId: null,
          bookingSource: BOOKING_SOURCE.swap,
        },
      });

      // Credit transfer (REG-783): chi cede riceve la guida come in un
      // annullamento in tempo (nell'unità di adesso), chi prende paga il costo
      // pieno nell'unità di adesso. Se non gli basta, la guida resta da pagare
      // (con i crediti obbligatori lo scambio è già stato rifiutato sopra).
      const settings = await getAutoscuolaSettingsForCompany(membership.companyId);
      if (settings.lessonCreditFlowEnabled) {
        // Chi cede si riprende il credito solo se l'aveva pagata a credito.
        if (offer.appointment.creditApplied) {
          await refundAppointmentCredit({
            prisma: tx as never,
            companyId: membership.companyId,
            studentId: offer.requestingStudentId,
            appointment: offer.appointment,
            reason: "swap_refund",
          });
        }
        const { lessonCreditUnit } = await getAutoscuolaPaymentConfig({
          prisma: tx as never,
          companyId: membership.companyId,
        });
        const cost = creditCost(lessonCreditUnit, offer.appointment.startsAt, offer.appointment.endsAt);
        const consumed = await consumeLessonCreditIfAvailable({
          prisma: tx as never,
          companyId: membership.companyId,
          studentId,
          cost,
          unit: lessonCreditUnit,
          reason: "swap_consume",
          appointmentId: offer.appointmentId,
        });
        await tx.autoscuolaAppointment.update({
          where: { id: offer.appointmentId },
          data: consumed.consumed
            ? { creditApplied: true, creditAmount: cost, creditUnit: lessonCreditUnit, manualPaymentStatus: null }
            : { creditApplied: false, creditAmount: null, creditUnit: null, manualPaymentStatus: "unpaid" },
        });
      }

      // TODO: gestire trasferimento pagamento Stripe automatico

      return updatedAppointment;
    });

    // Post-transaction notifications (fire & forget)
    const oldStudentName = offer.appointment.student?.name ?? "Allievo";
    const newStudentName = (
      await prisma.user.findFirst({
        where: { id: studentId },
        select: { name: true },
      })
    )?.name ?? "Allievo";
    const acceptedText = swapAcceptedPushText(newStudentName, offer.appointment.startsAt);
    const instructorText = swapInstructorPushText(newStudentName, oldStudentName, offer.appointment.startsAt);

    // Notify original student
    await notifyAutoscuolaUser({
      companyId: membership.companyId,
      kind: "swap_accepted",
      audience: "student",
      recipient: { userId: offer.requestingStudentId },
      supports: PUSH_ONLY,
      title: acceptedText.title,
      body: acceptedText.body,
      appointmentId: offer.appointmentId,
      data: {
          acceptedByName: newStudentName,
          // «mer 16 dic» + «16:00»; `startsAt` per le app che lo sanno leggere.
          appointmentDate: formatSwapDay(offer.appointment.startsAt),
          appointmentTime: formatSwapTime(offer.appointment.startsAt),
          startsAt: offer.appointment.startsAt.toISOString(),
          instructorName: offer.appointment.instructor?.name ?? "",
          vehicleName: (await prisma.autoscuolaAppointment.findFirst({
            where: { id: offer.appointmentId },
            include: { vehicle: { select: { name: true } } },
          }))?.vehicle?.name ?? "",
        appointmentType: offer.appointment.type,
      },
    });

    // Notify instructor
    if (offer.appointment.instructor?.userId) {
      await notifyAutoscuolaUser({
        companyId: membership.companyId,
        kind: "swap_instructor_notify",
        audience: "instructor",
        recipient: { userId: offer.appointment.instructor.userId },
        supports: PUSH_ONLY,
        title: instructorText.title,
        body: instructorText.body,
        appointmentId: offer.appointmentId,
      });
    }

    // Invalidate caches
    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [
        AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
        AUTOSCUOLE_CACHE_SEGMENTS.PAYMENTS,
      ],
    });

    return { success: true, data: { accepted: true, appointment: result } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── getMyAcceptedSwaps ──────────────────────────────────────────────────

const getMyAcceptedSwapsSchema = z.object({
  studentId: z.string().nullish(),
});

export async function getMyAcceptedSwaps(
  input: z.infer<typeof getMyAcceptedSwapsSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getMyAcceptedSwapsSchema.parse(input);
    // REG-822: lo scambio è dell'allievo che chiama. L'id arriva dalla
    // sessione; quello mandato dal client (`payload`) non viene letto.
    if (!isStudentMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const studentId = membership.userId;

    const offers = await prisma.autoscuolaSwapOffer.findMany({
      where: {
        companyId: membership.companyId,
        requestingStudentId: studentId,
        status: "accepted",
      },
      include: {
        appointment: {
          include: {
            instructor: { select: { name: true } },
            vehicle: { select: { name: true } },
          },
        },
        responses: {
          where: { status: "accepted" },
          include: { student: { select: { name: true } } },
          take: 1,
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 5,
    });

    const data = offers.map((offer) => ({
      id: offer.id,
      acceptedByName: offer.responses[0]?.student.name ?? "Un allievo",
      // «mer 16 dic» + «16:00» (prima «16/12/2026»); `startsAt` in ISO perché
      // l'app scriva la riga come le altre («mer 16 dic · 16:00»).
      appointmentDate: formatSwapDay(offer.appointment.startsAt),
      appointmentTime: formatSwapTime(offer.appointment.startsAt),
      startsAt: offer.appointment.startsAt.toISOString(),
      instructorName: offer.appointment.instructor?.name ?? "",
      vehicleName: offer.appointment.vehicle?.name ?? "",
      appointmentType: offer.appointment.type,
      acceptedAt: offer.updatedAt.toISOString(),
    }));

    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── getMySwapOffers ─────────────────────────────────────────────────────
// The active swap offers *created by* the viewing student (still broadcasted,
// not expired, appointment still upcoming). Mirrors the shape of getSwapOffers
// so the mobile client can reuse the same type.

export async function getMySwapOffers(
  input: z.infer<typeof getMySwapOffersSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = getMySwapOffersSchema.parse(input);
    // REG-822: lo scambio è dell'allievo che chiama. L'id arriva dalla
    // sessione; quello mandato dal client (`payload`) non viene letto.
    if (!isStudentMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const studentId = membership.userId;
    const now = new Date();

    const student = await prisma.companyMember.findFirst({
      where: {
        companyId: membership.companyId,
        autoscuolaRole: "STUDENT",
        userId: studentId,
      },
      select: { userId: true },
    });
    if (!student) {
      return { success: false, message: "Allievo non valido." };
    }

    const offers = await prisma.autoscuolaSwapOffer.findMany({
      where: {
        companyId: membership.companyId,
        requestingStudentId: studentId,
        status: "broadcasted",
        expiresAt: { gt: now },
        appointment: {
          startsAt: { gt: now },
          status: { in: ["scheduled", "confirmed"] },
        },
      },
      include: {
        appointment: {
          include: {
            instructor: { select: { name: true } },
            vehicle: { select: { name: true } },
          },
        },
        requestingStudent: { select: { name: true } },
      },
      orderBy: { sentAt: "desc" },
    });

    const data = offers.map((offer) => ({
      id: offer.id,
      companyId: offer.companyId,
      appointmentId: offer.appointmentId,
      requestingStudentId: offer.requestingStudentId,
      requestingStudentName: offer.requestingStudent.name,
      status: offer.status,
      sentAt: offer.sentAt.toISOString(),
      expiresAt: offer.expiresAt.toISOString(),
      appointment: {
        startsAt: offer.appointment.startsAt.toISOString(),
        endsAt: offer.appointment.endsAt?.toISOString() ?? null,
        type: offer.appointment.type,
        instructorName: offer.appointment.instructor?.name ?? null,
        vehicleName: offer.appointment.vehicle?.name ?? null,
      },
    }));

    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── cancelSwapOffer ─────────────────────────────────────────────────────
// The requesting student withdraws their own broadcasted swap offer. No credit
// movement happens (no swap occurred). Idempotent-friendly: a non-broadcasted
// offer is reported as already closed.

export async function cancelSwapOffer(
  input: z.infer<typeof cancelSwapOfferSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const payload = cancelSwapOfferSchema.parse(input);
    // REG-822: lo scambio è dell'allievo che chiama. L'id arriva dalla
    // sessione; quello mandato dal client (`payload`) non viene letto.
    if (!isStudentMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const studentId = membership.userId;

    const offer = await prisma.autoscuolaSwapOffer.findFirst({
      where: { id: payload.offerId, companyId: membership.companyId },
      select: { id: true, requestingStudentId: true, status: true },
    });

    if (!offer) {
      return { success: false, message: "Richiesta non trovata." };
    }
    if (offer.requestingStudentId !== studentId) {
      return { success: false, message: "Non sei il titolare di questa richiesta." };
    }
    if (offer.status !== "broadcasted") {
      return { success: false, message: "La richiesta non è più attiva." };
    }

    await prisma.autoscuolaSwapOffer.update({
      where: { id: offer.id },
      data: { status: "cancelled" },
    });

    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA],
    });

    return { success: true, data: { cancelled: true } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── instructorSwapAppointments ───────────────────────────────────────────

const instructorSwapSchema = z.object({
  appointmentIdA: z.string().uuid(),
  appointmentIdB: z.string().uuid(),
});

export async function instructorSwapAppointments(
  input: z.infer<typeof instructorSwapSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const companyId = membership.companyId;
    const payload = instructorSwapSchema.parse(input);

    const isInstructorActor =
      isInstructor(membership.autoscuolaRole) && membership.role !== "admin";
    const isOwnerOrAdmin =
      membership.role === "admin" || isOwner(membership.autoscuolaRole);

    if (!isInstructorActor && !isOwnerOrAdmin) {
      return { success: false, message: "Operazione non consentita." };
    }

    if (payload.appointmentIdA === payload.appointmentIdB) {
      return { success: false, message: "Seleziona due guide diverse." };
    }

    const [apptA, apptB] = await Promise.all([
      prisma.autoscuolaAppointment.findFirst({
        where: { id: payload.appointmentIdA, companyId },
        include: {
          student: { select: { id: true, name: true, email: true, phone: true } },
          vehicle: { select: { licenseCategory: true, transmission: true } },
          appointmentVehicles: { where: { role: "follow" }, select: { vehicleId: true } },
        },
      }),
      prisma.autoscuolaAppointment.findFirst({
        where: { id: payload.appointmentIdB, companyId },
        include: {
          student: { select: { id: true, name: true, email: true, phone: true } },
          vehicle: { select: { licenseCategory: true, transmission: true } },
          appointmentVehicles: { where: { role: "follow" }, select: { vehicleId: true } },
        },
      }),
    ]);

    if (!apptA || !apptB) {
      return { success: false, message: "Una o entrambe le guide non trovate." };
    }

    // Non-swappable kinds (shared rule, see swap-rules.ts): group-lesson seats,
    // exams, and lessons with an auto al seguito. Same guard as createSwapOffer.
    const blockReason =
      appointmentSwapBlockReason({
        type: apptA.type,
        groupLessonId: apptA.groupLessonId,
        hasFollowCar: apptA.appointmentVehicles.length > 0,
      }) ??
      appointmentSwapBlockReason({
        type: apptB.type,
        groupLessonId: apptB.groupLessonId,
        hasFollowCar: apptB.appointmentVehicles.length > 0,
      });
    if (blockReason) {
      return { success: false, message: INSTRUCTOR_SWAP_BLOCK_MESSAGES[blockReason] };
    }

    // Exams are blocked above, so both appointments carry a real student.
    // (Narrows studentId to non-null for the rest of the swap logic.)
    if (!apptA.studentId || !apptB.studentId) {
      return { success: false, message: "Una o entrambe le guide non hanno un allievo." };
    }

    // Both must be scheduled or confirmed
    const validStatuses = new Set(["scheduled", "confirmed"]);
    if (!validStatuses.has(apptA.status) || !validStatuses.has(apptB.status)) {
      return { success: false, message: "Entrambe le guide devono essere in stato prenotato o confermato." };
    }

    // Both must be in the future
    const now = new Date();
    if (apptA.startsAt <= now || apptB.startsAt <= now) {
      return { success: false, message: "Entrambe le guide devono essere nel futuro." };
    }

    // Instructor must own both appointments
    if (isInstructorActor) {
      const ownInstructor = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId, userId: membership.userId, status: { not: "inactive" } },
        select: { id: true, autonomousMode: true },
      });
      if (!ownInstructor) {
        return { success: false, message: "Profilo istruttore non trovato." };
      }
      if (apptA.instructorId !== ownInstructor.id || apptB.instructorId !== ownInstructor.id) {
        return { success: false, message: "Puoi scambiare solo le tue guide." };
      }

      // Autonomous mode: both students must be assigned to this instructor
      if (ownInstructor.autonomousMode) {
        const members = await prisma.companyMember.findMany({
          where: {
            companyId,
            userId: { in: [apptA.studentId, apptB.studentId] },
            assignedInstructorId: ownInstructor.id,
          },
          select: { userId: true },
        });
        const assignedSet = new Set(members.map((m) => m.userId));
        if (!assignedSet.has(apptA.studentId) || !assignedSet.has(apptB.studentId)) {
          return { success: false, message: "Puoi scambiare solo guide di allievi assegnati a te." };
        }
      }
    }

    // Students must be different
    if (apptA.studentId === apptB.studentId) {
      return { success: false, message: "Le due guide devono appartenere ad allievi diversi." };
    }

    // License validation (Vehicles module): after the swap each student inherits
    // the OTHER appointment's vehicle, so both must be compatible with the
    // vehicle they end up on (no moto↔auto cross-assignment).
    const instrSwapSettings = await getAutoscuolaSettingsForCompany(companyId);
    if (instrSwapSettings.vehiclesEnabled && (apptA.vehicle || apptB.vehicle)) {
      const licenseMembers = await prisma.companyMember.findMany({
        where: {
          companyId,
          userId: { in: [apptA.studentId, apptB.studentId] },
          autoscuolaRole: "STUDENT",
        },
        select: { userId: true, licenseCategory: true, transmission: true },
      });
      const licenseByUser = new Map(licenseMembers.map((m) => [m.userId, m]));
      const studentALicense = licenseByUser.get(apptA.studentId);
      const studentBLicense = licenseByUser.get(apptB.studentId);
      // Student A moves onto appointment B's vehicle; student B onto A's vehicle.
      const aOk = !apptB.vehicle || vehicleServesLicense(apptB.vehicle, {
        licenseCategory: studentALicense?.licenseCategory,
        transmission: studentALicense?.transmission,
      });
      const bOk = !apptA.vehicle || vehicleServesLicense(apptA.vehicle, {
        licenseCategory: studentBLicense?.licenseCategory,
        transmission: studentBLicense?.transmission,
      });
      if (!aOk || !bOk) {
        return {
          success: false,
          message: "Scambio non possibile: il veicolo di una guida non è compatibile con la patente dell'altro allievo.",
        };
      }
    }

    // Swap studentId and caseId
    await prisma.$transaction([
      prisma.autoscuolaAppointment.update({
        where: { id: apptA.id },
        data: { studentId: apptB.studentId, caseId: apptB.caseId },
      }),
      prisma.autoscuolaAppointment.update({
        where: { id: apptB.id },
        data: { studentId: apptA.studentId, caseId: apptA.caseId },
      }),
    ]);

    await invalidateAutoscuoleCache({
      companyId,
      segments: [
        AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
        AUTOSCUOLE_CACHE_SEGMENTS.PAYMENTS,
      ],
    });

    // REG-771: per ciascun allievo la sua guida si è spostata, quindi segue la
    // riga «Guida spostata» degli allievi in Promemoria e notifiche (canali e
    // WhatsApp compresi). Prima usciva solo come push, a prescindere dalla riga.
    const formatDate = (d: Date) =>
      d.toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });

    const notifySwapped = async (
      student: { id: string; name: string | null; email: string | null; phone: string | null },
      from: typeof apptA,
      to: typeof apptA,
    ) => {
      const fromWhen = describeWhen(from);
      const toWhen = describeWhen(to);
      await notifyAutoscuolaUser({
        companyId,
        kind: "appointment_rescheduled",
        audience: "student",
        recipient: { userId: student.id, email: student.email, phone: student.phone },
        supports: EVENT_CHANNELS_WITH_WHATSAPP,
        whatsapp: {
          values: {
            nome: firstNameFor(student),
            appuntamento: toWhen.subject,
            prima: fromWhen.when,
            adesso: toWhen.when,
          },
        },
        title: "🔄 Scambio guida",
        body: `La tua guida del ${formatDate(from.startsAt)} è stata spostata al ${formatDate(to.startsAt)}.`,
        appointmentId: to.id,
        data: { appointmentId: to.id, startsAt: to.startsAt.toISOString() },
      });
    };

    if (apptA.student) await notifySwapped(apptA.student, apptA, apptB);
    if (apptB.student) await notifySwapped(apptB.student, apptB, apptA);

    return {
      success: true,
      message: "Guide scambiate.",
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}
