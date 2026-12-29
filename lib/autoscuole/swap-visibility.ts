import { prisma } from "@/db/prisma";
import { getAutoscuolaSettingsForCompany } from "@/lib/actions/autoscuole-settings.actions";
import { resolveStudentBookingPause, STUDENT_BOOKING_PAUSE_SELECT } from "@/lib/autoscuole/student-booking-pause";
import { vehicleServesLicense } from "@/lib/autoscuole/license";
import {
  loadLocationAssignmentContext,
  studentCanTakeLocation,
} from "@/lib/autoscuole/location-booking";
import { ANY_EXAM_TYPES } from "@/lib/autoscuole/exam-kind";
import { buildCompanyBookingDefaults, resolveEffectiveBookingSettings } from "@/lib/autoscuole/instructor-clusters";
import { buildStudentTakeBlockChecker } from "@/lib/autoscuole/student-weekly-limit";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";

/**
 * Le guide di Passaguida che un allievo vede in «Prendi»: UNA sola regola per
 * la lista (`getSwapOffers`) e per il recupero della casella
 * (`/api/autoscuole/notifications`). Prima il recupero mandava a ogni allievo
 * tutte le offerte aperte, anche quelle che non poteva prendere (patente o
 * veicolo diversi, altro luogo, altro gruppo, già occupato): fase 6 del piano
 * 008 mobile, 15/12/2026.
 *
 * NON è una server action (niente "use server"): prende lo `studentId` da chi
 * la chiama, che deve averlo letto dalla sessione.
 */

const SLOT_MINUTES = 30;

const overlaps = (
  appointments: Array<{ startsAt: Date; endsAt: Date | null }>,
  startsAt: Date,
  endsAt: Date | null,
) => {
  const slotEnd = endsAt ?? new Date(startsAt.getTime() + SLOT_MINUTES * 60 * 1000);
  return appointments.some((appointment) => {
    const appointmentEnd =
      appointment.endsAt ?? new Date(appointment.startsAt.getTime() + SLOT_MINUTES * 60 * 1000);
    return appointment.startsAt < slotEnd && appointmentEnd > startsAt;
  });
};

export type VisibleSwapOffer = {
  id: string;
  companyId: string;
  appointmentId: string;
  requestingStudentId: string;
  requestingStudentName: string;
  status: string;
  sentAt: string;
  expiresAt: string;
  appointment: {
    startsAt: string;
    endsAt: string | null;
    type: string;
    instructorName: string | null;
    vehicleName: string | null;
    locationId: string | null;
    locationName: string | null;
  };
};

export async function listSwapOffersVisibleTo(params: {
  companyId: string;
  studentId: string;
  limit: number;
  now?: Date;
}): Promise<VisibleSwapOffer[]> {
  const { companyId, studentId, limit } = params;
  const now = params.now ?? new Date();

  const viewerMember = await prisma.companyMember.findFirst({
    where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
    select: {
      assignedInstructorId: true,
      assignedInstructor: { select: { autonomousMode: true } },
      licenseCategory: true,
      transmission: true,
      ...STUDENT_BOOKING_PAUSE_SELECT,
      weeklyBookingLimitExempt: true,
    },
  });
  if (!viewerMember) return [];

  // Allievo in pausa (segreteria o debito): non può prendere guide (vedi
  // respondSwapOffer). Stessa regola della conferma (REG-1007,
  // `resolveStudentBookingPause`): pausa a tempo scaduta rilasciata, pausa per
  // debito riallineata al debito di adesso.
  if ((await resolveStudentBookingPause({ companyId, studentId, member: viewerMember })).paused) return [];

  // Allievo in un gruppo autonomo: solo le guide cedute dai compagni del gruppo.
  const viewerClusterInstructorId =
    viewerMember.assignedInstructorId && viewerMember.assignedInstructor?.autonomousMode
      ? viewerMember.assignedInstructorId
      : null;
  let clusterStudentIds: string[] | null = null;
  if (viewerClusterInstructorId) {
    const clusterMembers = await prisma.companyMember.findMany({
      where: { companyId, autoscuolaRole: "STUDENT", assignedInstructorId: viewerClusterInstructorId },
      select: { userId: true },
    });
    clusterStudentIds = clusterMembers.map((m) => m.userId);
  }

  const offers = await prisma.autoscuolaSwapOffer.findMany({
    where: {
      companyId,
      status: "broadcasted",
      expiresAt: { gt: now },
      requestingStudentId: clusterStudentIds
        ? { not: studentId, in: clusterStudentIds }
        : { not: studentId },
      appointment: {
        startsAt: { gt: now },
        status: { in: ["scheduled", "confirmed"] },
        // Posti delle guide di gruppo ed esami non si cedono: nascondi anche le
        // offerte vecchie nate prima del controllo in createSwapOffer.
        groupLessonId: null,
        type: { notIn: ["group_lesson", ...ANY_EXAM_TYPES] },
      },
    },
    include: {
      appointment: {
        include: {
          instructor: { select: { name: true } },
          vehicle: { select: { name: true, licenseCategory: true, transmission: true } },
          location: { select: { name: true } },
        },
      },
      requestingStudent: { select: { name: true } },
      responses: { where: { studentId }, select: { id: true } },
    },
    orderBy: { sentAt: "desc" },
    take: limit * 3,
  });
  if (!offers.length) return [];

  // Patente (modulo Veicoli): solo i veicoli adatti alla patente dell'allievo.
  const settings = await getAutoscuolaSettingsForCompany(companyId);
  const viewerLicense = {
    licenseCategory: viewerMember.licenseCategory,
    transmission: viewerMember.transmission,
  };

  // Niente guide che si sovrappongono alle sue.
  const studentAppointments = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId,
      studentId,
      status: { not: "cancelled" },
      startsAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
    },
    select: { startsAt: true, endsAt: true },
  });

  // REG-705d: solo le guide nei luoghi dell'allievo.
  const locationCtx = await loadLocationAssignmentContext({
    companyId,
    studentIds: [studentId],
    instructorIds: [],
    rangeStart: now,
    rangeEnd: now,
  });
  const viewerScope = locationCtx.students.get(studentId)?.scope ?? null;

  // REG-1007 punto 6: niente guide che `respondSwapOffer` rifiuterebbe
  // (settimana piena, crediti che non coprono la durata).
  const limits = await getCachedCompanyServiceLimits(companyId);
  const takeBlock = await buildStudentTakeBlockChecker({
    companyId,
    studentId,
    limits,
    settings: await resolveEffectiveBookingSettings(companyId, studentId, buildCompanyBookingDefaults(limits)),
    from: new Date(Math.min(...offers.map((o) => o.appointment.startsAt.getTime()))),
    to: new Date(Math.max(...offers.map((o) => o.appointment.startsAt.getTime()))),
    weeklyBookingLimitExempt: viewerMember.weeklyBookingLimitExempt === true,
  });

  return offers
    .filter((offer) => !offer.responses.length)
    .filter(
      (offer) =>
        !locationCtx.enabled ||
        studentCanTakeLocation(viewerScope, offer.appointment.locationId, locationCtx.defaultLocationId),
    )
    .filter((offer) => !overlaps(studentAppointments, offer.appointment.startsAt, offer.appointment.endsAt))
    .filter((offer) => takeBlock(offer.appointment.startsAt, offer.appointment.endsAt) === null)
    .filter(
      (offer) =>
        !settings.vehiclesEnabled ||
        !offer.appointment.vehicle ||
        vehicleServesLicense(offer.appointment.vehicle, viewerLicense),
    )
    .slice(0, limit)
    .map((offer) => ({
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
        // REG-705e: luogo della guida ceduta (l'app lo mostra con la
        // disponibilità per luogo accesa).
        locationId: offer.appointment.locationId ?? null,
        locationName: offer.appointment.location?.name ?? null,
      },
    }));
}
