import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { syncLateWhenDue } from "@/lib/autoscuole/late-notifications";
import { syncTodoWhenDue } from "@/lib/autoscuole/fascicolo/todo-notifications";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";
import { isInstructor, isOwner } from "@/lib/autoscuole/roles";
import { vehicleServesLicense } from "@/lib/autoscuole/license";
import { studentCanSelfJoinMotoGroup } from "@/lib/autoscuole/group-moto";
import { getExamReadyNudgeForCompany, EXAM_READY_NUDGE_KIND } from "@/lib/autoscuole/exam-ready-nudge";
import { getWaitlistOffers } from "@/lib/actions/autoscuole-availability.actions";
import { listSwapOffersVisibleTo } from "@/lib/autoscuole/swap-visibility";
import { canStudentUseBookingChannel } from "@/lib/autoscuole/student-booking-policy";
import { loadStudentBookingPolicies } from "@/lib/autoscuole/student-booking-policy-loader";
import { groupCreationNoticeBatches } from "@/lib/autoscuole/creation-notice";
import {
  STUDENT_BOOKED_KIND,
  STUDENT_BOOKED_SOURCES,
  studentBookedNoticeOn,
} from "@/lib/autoscuole/student-booking-notice";
import { LESSON_EDITED_KIND } from "@/lib/autoscuole/lesson-sheet-text";
import { staffDisplayNames } from "@/lib/autoscuole/staff-display-name";
import {
  FASCICOLO_APPROVED_KIND,
  FASCICOLO_REVOKED_KIND,
  FASCICOLO_ACTIVATED_KIND,
  FASCICOLO_REDO_KIND,
  loadFascicoloNotifications,
} from "@/lib/autoscuole/fascicolo/notifications";
import { isGestionaleEnabled } from "@/lib/autoscuole/gestionale";
import { ANY_EXAM_TYPES, examKindOf, isAnyExam } from "@/lib/autoscuole/exam-kind";
import { EXAM_FAILED_KIND } from "@/lib/autoscuole/exam-result-notifications";

/**
 * Server-side notification aggregator.
 * Returns recent notification-worthy events from the database so the mobile app
 * can recover notifications missed when offline / no push token.
 *
 * Role-based:
 * - STUDENT: swap offers, proposals, sick leave cancellations, appointment
 *   cancellations, holiday declarations, waitlist offers, rescheduled appointments
 * - INSTRUCTOR: weekly absences, sick leave cancellations, rescheduled appointments
 * - OWNER: same as instructor
 */
export async function GET(request: Request) {
  try {
    const { membership, company } = await requireServiceAccess("AUTOSCUOLE");
    const { searchParams } = new URL(request.url);
    const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit")) || 20));
    // I kind che questa build sa mostrare: `?supports=a&supports=b` oppure,
    // dal mobile (REG-742, i suoi params non ripetono la chiave), `?supports=a,b`.
    const supportedKinds = new Set(
      searchParams.getAll("supports").flatMap((value) => value.split(",").map((kind) => kind.trim())),
    );

    const companyId = membership.companyId;
    const userId = membership.userId;
    const role = membership.autoscuolaRole;

    // Notifications from the last 14 days
    const since = new Date();
    since.setDate(since.getDate() - 14);

    type NotificationPayload = {
      id: string;
      kind: string;
      data: Record<string, unknown>;
      createdAt: string;
    };

    const notifications: NotificationPayload[] = [];

    /**
     * REG-758: solo le guide che l'allievo conosce. Una guida fissata dallo
     * staff e annullata o spostata prima che partisse l'avviso «guida fissata»
     * (`creationNotice` pending/skipped) non è mai stata annunciata: la push
     * dell'annullamento è già muta (`notify.ts`), qui non deve ricomparire.
     * `null` = guida senza avviso previsto (prenotata dall'allievo, o di prima).
     */
    const announcedToStudent = {
      OR: [{ creationNotice: null }, { creationNotice: "sent" }],
    };

    if (role === "STUDENT") {
      // Prenotazione «solo eccezioni»: le offerte da prendere (scambi, slot
      // liberati, posti nelle guide di gruppo, nuove disponibilità) si
      // recuperano solo se l'allievo può davvero usarne il canale.
      const bookingPolicy = (await loadStudentBookingPolicies(companyId, [userId])).get(userId);
      const canUse = (channel: "free" | "slot_fill" | "group_seat" | "swap") =>
        bookingPolicy ? canStudentUseBookingChannel(bookingPolicy, channel) : false;

      // 1. Active swap offers (broadcasted, not expired, not from this student)
      // Solo le guide che l'allievo vede in «Prendi» e può davvero prendere
      // (patente e veicolo, luogo, gruppo, nessuna sovrapposizione, non già
      // rifiutate): stessa regola della lista, `listSwapOffersVisibleTo`.
      // Prima qui arrivavano tutte le offerte aperte dell'autoscuola.
      const swapOffers = !canUse("swap")
        ? []
        : (
            await listSwapOffersVisibleTo({ companyId, studentId: userId, limit })
          ).filter((offer) => new Date(offer.sentAt) >= since);
      for (const offer of swapOffers) {
        notifications.push({
          id: `swap_${offer.id}`,
          kind: "swap",
          data: {
            id: offer.id,
            requestingStudentName: offer.requestingStudentName ?? "Un allievo",
            appointment: {
              startsAt: offer.appointment.startsAt,
              endsAt: offer.appointment.endsAt,
            },
            expiresAt: offer.expiresAt,
          },
          createdAt: offer.sentAt,
        });
      }

      // Proposte ritirate: l'endpoint non restituisce più notifiche "proposal".

      // 3. Sick leave cancellations (appointments cancelled due to instructor sick)
      const sickCancellations = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId: userId,
          status: "cancelled",
          cancellationReason: "instructor_sick",
          cancelledAt: { gte: since },
          AND: [announcedToStudent],
        },
        include: {
          instructor: { select: { name: true } },
        },
        orderBy: { cancelledAt: "desc" },
        take: limit,
      });
      for (const appt of sickCancellations) {
        notifications.push({
          id: `sick_leave_${appt.id}`,
          kind: "sick_leave_cancelled",
          data: {
            appointmentId: appt.id,
            instructorName: appt.instructor?.name ?? "",
            startsAt: appt.startsAt.toISOString(),
          },
          createdAt: (appt.cancelledAt ?? appt.updatedAt).toISOString(),
        });
      }

      // 4. Cancelled appointments (non-sick — sick_leave_cancelled handled above)
      const cancelledAppointments = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId: userId,
          status: "cancelled",
          cancelledAt: { gte: since },
          cancellationReason: { not: "instructor_sick" },
          cancelledByUserId: { not: userId },
          AND: [announcedToStudent],
        },
        include: {
          instructor: { select: { name: true } },
        },
        orderBy: { cancelledAt: "desc" },
        take: limit,
      });
      for (const appt of cancelledAppointments) {
        notifications.push({
          id: `cancelled_${appt.id}`,
          kind: "appointment_cancelled",
          data: {
            appointmentId: appt.id,
            startsAt: appt.startsAt.toISOString(),
            instructorName: appt.instructor?.name ?? "",
            cancellationKind: appt.cancellationKind ?? "manual_cancel",
            // REG-604: l'inbox rende l'orario solo se c'è.
            isExam: isAnyExam(appt.type),
            examKind: examKindOf(appt.type),
            timeSet: appt.endsAt !== null,
          },
          createdAt: (appt.cancelledAt ?? appt.updatedAt).toISOString(),
        });
      }

      // 5. Holiday declarations
      const holidays = await prisma.autoscuolaHoliday.findMany({
        where: {
          companyId,
          createdAt: { gte: since },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      for (const h of holidays) {
        const dateStr = h.date instanceof Date
          ? h.date.toISOString().slice(0, 10)
          : String(h.date);
        notifications.push({
          id: `holiday_${h.id}`,
          kind: "holiday_declared",
          data: {
            date: dateStr,
            label: h.label ?? undefined,
            appointmentsCancelled: true,
          },
          createdAt: h.createdAt.toISOString(),
        });
      }

      // 6. Active waitlist offers (slot became available). Solo le offerte che
      // QUESTO allievo può prendere: stesso filtro dell'elenco offerte
      // (disponibilità, sovrapposizioni, assegnabilità, eccezione «slot
      // liberato»). Prima tornavano tutte le offerte attive dell'autoscuola.
      const waitlistRes = canUse("slot_fill")
        ? await getWaitlistOffers({ studentId: userId, limit: Math.min(20, limit) })
        : null;
      const waitlistOffers = waitlistRes?.success && Array.isArray(waitlistRes.data)
        ? waitlistRes.data.filter((offer) => offer.createdAt >= since)
        : [];
      for (const offer of waitlistOffers) {
        notifications.push({
          id: `waitlist_${offer.id}`,
          kind: "waitlist",
          data: {
            id: offer.id,
            slot: {
              startsAt: offer.slot.startsAt.toISOString(),
              endsAt: offer.slot.endsAt.toISOString(),
            },
            expiresAt: offer.expiresAt.toISOString(),
          },
          createdAt: offer.createdAt.toISOString(),
        });
      }

      // 6b. Active group-lesson invites (eligibility-filtered, inline like the
      // other recovery blocks). A group lesson is a fixed-time offer → no weekly
      // availability gate; eligible = opted-in + license-compatible + not
      // enrolled/responded + seats open + no time conflict.
      const glMember = await prisma.companyMember.findFirst({
        where: { companyId, autoscuolaRole: "STUDENT", userId },
        select: { groupLessonsOptIn: true, licenseCategory: true, transmission: true },
      });
      if (glMember?.groupLessonsOptIn && canUse("group_seat")) {
        const nowDate = new Date();
        const glService = await prisma.companyService.findFirst({
          where: { companyId, serviceKey: "AUTOSCUOLE" },
          select: { limits: true },
        });
        const glLimits = glService?.limits as Record<string, unknown> | null;
        // Discovery spenta → niente inviti gruppo nell'inbox (le righe invito
        // lazy pre-esistenti non devono riaffiorare). Stesso gate di
        // getGroupLessonInvites (groupLessonsDiscoveryEnabled, default ON).
        const glDiscoveryEnabled = glLimits?.groupLessonsDiscoveryEnabled !== false;
        const glVehiclesEnabled = glLimits?.vehiclesEnabled !== false;
        const glMotoExactCategoryOnly = glLimits?.motoGroupExactCategoryOnly === true;
        const [glInvites, glStudentAppts] = !glDiscoveryEnabled ? [[], []] : await Promise.all([
          prisma.autoscuolaGroupLessonInvite.findMany({
            where: {
              companyId,
              status: "broadcasted",
              expiresAt: { gt: nowDate },
              groupLesson: { status: "scheduled", startsAt: { gt: nowDate } },
            },
            include: {
              groupLesson: {
                select: {
                  id: true, startsAt: true, endsAt: true, capacity: true, notes: true, kind: true,
                  instructor: { select: { name: true } },
                  vehicle: { select: { name: true, licenseCategory: true, transmission: true } },
                  fleetVehicles: {
                    select: { vehicle: { select: { id: true, licenseCategory: true, transmission: true } } },
                  },
                  appointments: {
                    where: { status: { in: ["scheduled", "confirmed", "proposal", "checked_in"] } },
                    select: { studentId: true, vehicleId: true },
                  },
                },
              },
              responses: { where: { studentId: userId }, select: { id: true } },
            },
            orderBy: { sentAt: "desc" },
            take: limit,
          }),
          prisma.autoscuolaAppointment.findMany({
            where: {
              companyId,
              studentId: userId,
              status: { not: "cancelled" },
              startsAt: { gte: new Date(nowDate.getTime() - 24 * 60 * 60 * 1000) },
            },
            select: { startsAt: true, endsAt: true },
          }),
        ]);
        const overlaps = (gs: Date, ge: Date) =>
          glStudentAppts.some((a) => {
            const as = a.startsAt.getTime();
            const ae = (a.endsAt ?? new Date(a.startsAt.getTime() + 30 * 60000)).getTime();
            return as < ge.getTime() && ae > gs.getTime();
          });
        const seenGroupLessons = new Set<string>();
        for (const inv of glInvites) {
          const gl = inv.groupLesson;
          if (!gl || !gl.endsAt) continue;
          if (inv.responses.length) continue;
          if (gl.appointments.some((a) => a.studentId === userId)) continue;
          if (gl.appointments.length >= gl.capacity) continue;
          // REG-980: guida di gruppo MOTO = flotta, non un veicolo singolo →
          // stesso controllo dell'invio push (gerarchia + categoria esatta REG-419).
          if (gl.kind === "moto") {
            if (
              glVehiclesEnabled &&
              !studentCanSelfJoinMotoGroup({
                fleet: gl.fleetVehicles.map((f) => f.vehicle),
                takenVehicleIds: gl.appointments
                  .map((a) => a.vehicleId)
                  .filter((v): v is string => Boolean(v)),
                student: glMember,
                exactCategoryOnly: glMotoExactCategoryOnly,
              })
            ) {
              continue;
            }
          } else if (glVehiclesEnabled && gl.vehicle && !vehicleServesLicense(gl.vehicle, glMember)) continue;
          if (overlaps(gl.startsAt, gl.endsAt)) continue;
          if (seenGroupLessons.has(gl.id)) continue;
          seenGroupLessons.add(gl.id);
          notifications.push({
            id: `group_lesson_invite_${inv.id}`,
            kind: "group_lesson_invite",
            data: {
              inviteId: inv.id,
              groupLessonId: gl.id,
              startsAt: gl.startsAt.toISOString(),
              endsAt: gl.endsAt.toISOString(),
              capacity: gl.capacity,
              filledSeats: gl.appointments.length,
              openSeats: Math.max(0, gl.capacity - gl.appointments.length),
              instructorName: gl.instructor?.name ?? null,
              vehicleName: gl.vehicle?.name ?? null,
              notes: gl.notes,
              expiresAt: inv.expiresAt.toISOString(),
            },
            createdAt: inv.sentAt.toISOString(),
          });
        }
      }

      // 7. Rescheduled appointments (student's lessons that were moved)
      const rescheduledStudent = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId: userId,
          rescheduledAt: { gte: since },
          AND: [announcedToStudent],
        },
        orderBy: { rescheduledAt: "desc" },
        take: limit,
      });
      for (const appt of rescheduledStudent) {
        notifications.push({
          id: `reschedule_${appt.id}`,
          kind: "appointment_rescheduled",
          data: {
            appointmentId: appt.id,
            startsAt: appt.startsAt.toISOString(),
            oldStartsAt: appt.rescheduledFromStartsAt?.toISOString() ?? "",
            // REG-604: senza questi due l'inbox scrive "00:00" su un esame
            // senza orario. Li manda anche la push, questa è la via di recupero.
            isExam: isAnyExam(appt.type),
            examKind: examKindOf(appt.type),
            timeSet: appt.endsAt !== null,
          },
          createdAt: appt.rescheduledAt!.toISOString(),
        });
      }

      // 7-bis. REG-604: esami fissati o con l'orario appena definito.
      // Prima non esisteva: un esame prenotato non lasciava traccia in posta.
      const scheduledExams = await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId: userId,
          type: { in: [...ANY_EXAM_TYPES] },
          status: { notIn: ["cancelled"] },
          startsAt: { gte: new Date() },
          createdAt: { gte: since },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      for (const exam of scheduledExams) {
        notifications.push({
          id: `exam_scheduled_${exam.id}`,
          kind: "exam_scheduled",
          data: {
            appointmentId: exam.id,
            startsAt: exam.startsAt.toISOString(),
            isExam: true,
            examKind: examKindOf(exam.type),
            timeSet: exam.endsAt !== null,
            reason: "created",
          },
          createdAt: exam.createdAt.toISOString(),
        });
      }

      // 7-ter. REG-1005 (D5): esame respinto, solo per le build che lo
      // dichiarano (`?supports=exam_failed`). Le altre vedono la push del
      // sistema ma non saprebbero disegnare la riga.
      if (supportedKinds.has(EXAM_FAILED_KIND)) {
        const failedExams = await prisma.autoscuolaAppointment.findMany({
          where: {
            companyId,
            studentId: userId,
            type: { in: [...ANY_EXAM_TYPES] },
            examOutcome: "respinto",
            examOutcomeAt: { gte: since },
          },
          orderBy: { examOutcomeAt: "desc" },
          take: limit,
          select: { id: true, type: true, startsAt: true, examOutcomeAt: true },
        });
        for (const exam of failedExams) {
          notifications.push({
            id: `exam_failed_${exam.id}`,
            kind: EXAM_FAILED_KIND,
            data: {
              appointmentId: exam.id,
              examKind: examKindOf(exam.type),
              startsAt: exam.startsAt.toISOString(),
            },
            createdAt: (exam.examOutcomeAt ?? exam.startsAt).toISOString(),
          });
        }
      }

      // 7-bis. REG-965: le notifiche del fascicolo, solo per le app che le
      // dichiarano (`?supports=fascicolo_redo,fascicolo_approved`, REG-981
      // anche `fascicolo_revoked`) e solo a modulo Gestionale acceso. Gli id
      // sono quelli delle push.
      if (
        (supportedKinds.has(FASCICOLO_REDO_KIND) ||
          supportedKinds.has(FASCICOLO_APPROVED_KIND) ||
          supportedKinds.has(FASCICOLO_REVOKED_KIND) ||
          supportedKinds.has(FASCICOLO_ACTIVATED_KIND)) &&
        (await isGestionaleEnabled(companyId))
      ) {
        notifications.push(
          ...(await loadFascicoloNotifications({
            companyId,
            studentId: userId,
            since,
            limit,
            kinds: supportedKinds,
          })),
        );
      }

      // 7-ter. REG-758: guide fissate dallo staff. Solo per le app che lo
      // dichiarano (`?supports=appointment_created`): una build vecchia non
      // conosce il kind e lo mostrerebbe come una riga vuota, non letta.
      // Il raggruppamento ricalca la coda: guide dello stesso allievo create a
      // non più di 3 minuti l'una dall'altra, al massimo 15 dalla prima. L'id è
      // quello della push (`created_<prima guida per orario>`), così la stessa
      // notizia non compare due volte.
      if (supportedKinds.has("appointment_created")) {
        const announced = await prisma.autoscuolaAppointment.findMany({
          where: {
            companyId,
            studentId: userId,
            creationNotice: "sent",
            createdAt: { gte: since },
          },
          orderBy: { createdAt: "asc" },
          select: { id: true, type: true, startsAt: true, createdAt: true },
        });
        for (const batch of groupCreationNoticeBatches(announced)) {
          const first = [...batch].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
          const newest = batch[batch.length - 1];
          notifications.push({
            id: `created_${first.id}`,
            kind: "appointment_created",
            data: {
              appointmentId: first.id,
              appointmentIds: batch.map((appt) => appt.id),
              startsAt: first.startsAt.toISOString(),
              count: batch.length,
              isGroupLesson: first.type === "group_lesson",
            },
            createdAt: newest.createdAt.toISOString(),
          });
        }
      }

      // 8. Published availability weeks from assigned instructor
      const studentMember = await prisma.companyMember.findFirst({
        where: { companyId, userId, autoscuolaRole: "STUDENT" },
        select: { assignedInstructorId: true },
      });
      // «Nuove disponibilità» invita a prenotare liberamente: solo in modalità aperta.
      if (studentMember?.assignedInstructorId && bookingPolicy?.mode === "open" && !bookingPolicy.hold) {
        const publishedWeeks = await prisma.autoscuolaInstructorPublishedWeek.findMany({
          where: {
            companyId,
            instructorId: studentMember.assignedInstructorId,
            publishedAt: { gte: since },
          },
          include: {
            instructor: { select: { name: true } },
          },
          orderBy: { publishedAt: "desc" },
          take: limit,
        });
        for (const pw of publishedWeeks) {
          const weekStartStr = pw.weekStart instanceof Date
            ? `${pw.weekStart.getUTCFullYear()}-${String(pw.weekStart.getUTCMonth() + 1).padStart(2, "0")}-${String(pw.weekStart.getUTCDate()).padStart(2, "0")}`
            : String(pw.weekStart);
          notifications.push({
            id: `availability_published_${pw.id}`,
            kind: "availability_published",
            data: {
              instructorId: studentMember.assignedInstructorId,
              instructorName: pw.instructor?.name ?? "Istruttore",
              weekStart: weekStartStr,
            },
            createdAt: pw.publishedAt.toISOString(),
          });
        }
      }
    }

    if (isInstructor(role) || isOwner(role)) {
      // Find instructor profile
      const instructor = await prisma.autoscuolaInstructor.findFirst({
        where: { companyId, userId, status: { not: "inactive" } },
        select: { id: true },
      });

      if (instructor) {
        // Rescheduled appointments (instructor's lessons moved by the owner)
        const rescheduledInstr = await prisma.autoscuolaAppointment.findMany({
          where: {
            companyId,
            instructorId: instructor.id,
            rescheduledAt: { gte: since },
          },
          orderBy: { rescheduledAt: "desc" },
          take: limit,
        });
        for (const appt of rescheduledInstr) {
          notifications.push({
            id: `reschedule_${appt.id}`,
            kind: "appointment_rescheduled",
            data: {
              appointmentId: appt.id,
              startsAt: appt.startsAt.toISOString(),
              oldStartsAt: appt.rescheduledFromStartsAt?.toISOString() ?? "",
            },
            createdAt: appt.rescheduledAt!.toISOString(),
          });
        }

        // Weekly absences from assigned students
        const absences = await prisma.autoscuolaStudentWeeklyAbsence.findMany({
          where: {
            companyId,
            instructorId: instructor.id,
            createdAt: { gte: since },
          },
          include: {
            student: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: limit,
        });
        for (const absence of absences) {
          const weekStartStr = absence.weekStart instanceof Date
            ? `${absence.weekStart.getFullYear()}-${String(absence.weekStart.getMonth() + 1).padStart(2, "0")}-${String(absence.weekStart.getDate()).padStart(2, "0")}`
            : String(absence.weekStart);
          notifications.push({
            id: `weekly_absence_${absence.id}`,
            kind: "weekly_absence",
            data: {
              studentId: absence.studentId,
              studentName: absence.student?.name ?? "Un allievo",
              weekStart: weekStartStr,
            },
            createdAt: absence.createdAt.toISOString(),
          });
        }

        // REG-742: guide prenotate dai suoi allievi (app, posto liberato,
        // iscrizione a un gruppo). Solo dove la riga è accesa, e solo per le
        // app che conoscono il kind (`?supports=student_booked`). L'id è lo
        // stesso della push, così la notizia non compare due volte.
        if (
          supportedKinds.has(STUDENT_BOOKED_KIND) &&
          (await studentBookedNoticeOn(companyId))
        ) {
          const booked = await prisma.autoscuolaAppointment.findMany({
            where: {
              companyId,
              instructorId: instructor.id,
              bookingSource: { in: [...STUDENT_BOOKED_SOURCES] },
              status: { notIn: ["cancelled", "proposal"] },
              createdAt: { gte: since },
            },
            select: {
              id: true,
              startsAt: true,
              createdAt: true,
              groupLessonId: true,
              student: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: "desc" },
            take: limit,
          });
          for (const appt of booked) {
            notifications.push({
              id: `${STUDENT_BOOKED_KIND}_${appt.id}`,
              kind: STUDENT_BOOKED_KIND,
              data: {
                appointmentId: appt.id,
                startsAt: appt.startsAt.toISOString(),
                studentId: appt.student?.id ?? null,
                studentName: appt.student?.name?.trim() || "Un allievo",
                isGroupLesson: Boolean(appt.groupLessonId),
              },
              createdAt: appt.createdAt.toISOString(),
            });
          }
        }

        // REG-830: un collega ha salvato una mia guida. Una riga per
        // salvataggio; l'id è lo stesso della push (`editId`).
        if (supportedKinds.has(LESSON_EDITED_KIND)) {
          const edits = await prisma.autoscuolaAppointmentColleagueEdit.findMany({
            where: { companyId, instructorId: instructor.id, createdAt: { gte: since } },
            select: {
              id: true,
              fields: true,
              presence: true,
              actorUserId: true,
              createdAt: true,
              appointment: {
                select: { id: true, startsAt: true, student: { select: { id: true, name: true } } },
              },
            },
            orderBy: { createdAt: "desc" },
            take: limit,
          });
          const actorNames = await staffDisplayNames(companyId, edits.map((e) => e.actorUserId));
          for (const edit of edits) {
            if (edit.actorUserId === userId) continue;
            notifications.push({
              id: `${LESSON_EDITED_KIND}_${edit.id}`,
              kind: LESSON_EDITED_KIND,
              data: {
                editId: edit.id,
                appointmentId: edit.appointment.id,
                startsAt: edit.appointment.startsAt.toISOString(),
                studentId: edit.appointment.student?.id ?? null,
                studentName: edit.appointment.student?.name?.trim() || "un allievo",
                actorName: (edit.actorUserId && actorNames.get(edit.actorUserId)) || "Un collega",
                fields: edit.fields,
                presence: edit.presence,
              },
              createdAt: edit.createdAt.toISOString(),
            });
          }
        }
      }

      // Nudge titolare: allievi pronti da >2 settimane senza esame in agenda.
      // Ricostruito on-demand (nessuna tabella Notification): stesso conteggio
      // del cron. Solo per i ruoli owner (OWNER / INSTRUCTOR_OWNER).
      if (isOwner(role)) {
        // «Da fare»: chi usa solo l'app riceve comunque la push delle scadenze (qui non si aggiungono righe)
        syncTodoWhenDue(company);
        syncLateWhenDue(companyId);
        const nudge = await getExamReadyNudgeForCompany({ prisma, companyId, now: new Date() });
        if (nudge.count > 0) {
          notifications.push({
            id: `exam_ready_nudge_${companyId}`,
            kind: EXAM_READY_NUDGE_KIND,
            data: { count: nudge.count },
            createdAt: (nudge.earliestReadyAt ?? new Date()).toISOString(),
          });
        }

        // App del titolare (piano mobile titolare/001 fase 4): gli annullamenti fatti dagli allievi, le stesse
        // righe della campanella del web (`AutoscuolaNotification`, kind `student_cancellation`). Solo per le app
        // che conoscono il kind (`?supports=student_cancellation`). Letto/non letto resta del telefono.
        if (supportedKinds.has("student_cancellation")) {
          const cancellations = await prisma.autoscuolaNotification.findMany({
            where: { companyId, kind: "student_cancellation", createdAt: { gte: since } },
            select: {
              id: true,
              appointmentId: true,
              studentId: true,
              studentName: true,
              startsAt: true,
              instructorName: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
            take: limit,
          });
          for (const row of cancellations) {
            if (!row.startsAt) continue;
            notifications.push({
              id: `student_cancellation_${row.id}`,
              kind: "student_cancellation",
              data: {
                appointmentId: row.appointmentId,
                startsAt: row.startsAt.toISOString(),
                studentId: row.studentId,
                studentName: row.studentName?.trim() || "Un allievo",
                instructorName: row.instructorName ?? null,
              },
              createdAt: row.createdAt.toISOString(),
            });
          }
        }
      }
    }

    // Sort by createdAt desc and apply limit
    notifications.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const trimmed = notifications.slice(0, limit);

    return NextResponse.json({ success: true, data: trimmed });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}
