import { syncLateAfterChange } from "@/lib/autoscuole/late-notifications";
import { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { AUTOSCUOLE_CACHE_SEGMENTS, invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";
import { resolveEndedAt } from "@/lib/autoscuole/road/geo";
import { groupLessonEnd, groupLessonSelect, GROUP_ROAD_SEAT_STATUSES } from "@/lib/autoscuole/road/group-data";
import {
  canRunRoadGroup,
  GROUP_SEAT_STARTABLE,
  planDriverSwitch,
  planGroupAttendance,
  resolveGroupSurface,
} from "@/lib/autoscuole/road/road-group";
import { roadSessionMode } from "@/lib/autoscuole/road/road-exam";
import {
  getRoadSessionDetail,
  ownInstructorId,
  ROAD_ELIGIBLE_STATUSES,
  ROAD_ENTRY_OPENS_MIN,
  roadContext,
  type RoadCtx,
} from "@/lib/autoscuole/road/service";
import { formatError } from "@/lib/utils";

/**
 * REG-801 Road per le guide di gruppo — avvio, presenze e turni.
 * Piano e decisioni: `plans/road/011-road-gruppo.md`. Una sola sessione per
 * uscita (`RoadSession.mode = "group"`, `groupLessonId` unico); la avvia
 * l'istruttore della guida o un collega, il primo che parte. Punti GPS,
 * segnalazioni e «Termina guida» passano dalle route di sempre
 * (`service.ts`), che riconoscono la sessione di gruppo.
 */

type Result<T> = { success: true; data: T } | { success: false; message: string; code?: string };
const ok = <T>(data: T): Result<T> => ({ success: true, data });
const fail = (message: string, code?: string): Result<never> => ({ success: false, message, code });

const invalidateAgenda = (companyId: string) => {
  syncLateAfterChange(companyId); // un assente segnato da Road è una decisione da prendere
  return invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] }).catch(() => undefined);
};

/** Dettaglio con roster e turni: la risposta di tutte le azioni di gruppo. */
async function groupDetail(sessionId: string, resumed?: boolean) {
  const detail = await getRoadSessionDetail(sessionId);
  if (!detail.success) return detail;
  return ok(resumed == null ? detail.data : { ...detail.data, resumed });
}

/**
 * Avvia (o riprende) Road su una guida di gruppo.
 * - `absentAppointmentIds`: i posti assenti del foglio «Chi c'è?» (tutti gli
 *   altri presenti → `checked_in`; gli assenti → `no_show`, senza toccare i
 *   pagamenti, come le presenze dei gruppi);
 * - `surface`: solo per i gruppi moto senza tipo («road» = Strada, «yard» =
 *   Piazzale): la scelta si salva sulla guida come tipo moto.
 */
export async function startRoadGroupSession(input: {
  groupLessonId?: unknown;
  absentAppointmentIds?: unknown;
  surface?: unknown;
}): Promise<Result<unknown>> {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return fail("Reglo Road non è attivo per questa autoscuola.", "ROAD_DISABLED");
    if (typeof input?.groupLessonId !== "string") return fail("Guida di gruppo mancante.");
    const instructorId = await ownInstructorId(ctx);
    if (!instructorId) return fail("Solo gli istruttori possono avviare Road.", "FORBIDDEN");

    const group = await prisma.autoscuolaGroupLesson.findFirst({
      where: { id: input.groupLessonId, companyId: ctx.companyId },
      select: {
        ...groupLessonSelect,
        roadSession: {
          select: { id: true, status: true, instructorId: true, startedById: true },
        },
      },
    });
    if (!group) return fail("Guida di gruppo non trovata.", "NOT_FOUND");
    if (!canRunRoadGroup({ instructorId: group.instructorId, coInstructorIds: group.coInstructors.map((c) => c.instructorId) }, instructorId)) {
      return fail("Puoi usare Road solo sulle tue guide.", "FORBIDDEN");
    }

    // Ripresa (app chiusa e riaperta) o guida già avviata da un collega.
    if (group.roadSession) {
      const s = group.roadSession;
      const mine = s.instructorId === instructorId || s.startedById === ctx.membership.userId;
      if (!mine) {
        const by = s.instructorId
          ? await prisma.autoscuolaInstructor.findUnique({ where: { id: s.instructorId }, select: { name: true } })
          : null;
        return fail(`Road è già stata avviata da ${by?.name ?? "un collega"}.`, "GROUP_STARTED");
      }
      return groupDetail(s.id, true);
    }

    if (group.status !== "scheduled") return fail("Questa guida non è più in programma.", "NOT_ELIGIBLE");
    const now = new Date();
    if (now.getTime() < group.startsAt.getTime() - ROAD_ENTRY_OPENS_MIN * 60 * 1000) {
      return fail(`Road si apre ${ROAD_ENTRY_OPENS_MIN} minuti prima della guida.`, "TOO_EARLY");
    }
    if (groupLessonEnd(group) <= now) return fail("Questa guida è già finita.", "NOT_ELIGIBLE");

    const absentIds = Array.isArray(input.absentAppointmentIds)
      ? input.absentAppointmentIds.filter((x): x is string => typeof x === "string")
      : [];
    const plan = planGroupAttendance(group.appointments, absentIds);
    if (plan.unknown.length) return fail("Un allievo non è più in questa guida. Riapri «Chi c'è?».", "INVALID");
    if (!plan.anchor) {
      return fail(
        group.appointments.length ? "Segna almeno un allievo presente." : "Nessun allievo iscritto a questa guida.",
        "NOT_ELIGIBLE",
      );
    }
    const where = resolveGroupSurface(group, input.surface);
    if (!where) return fail("Scegli se la guida è su strada o in piazzale.", "SURFACE_REQUIRED");

    // Un istruttore ha una sola sessione attiva: quella vecchia si chiude come abbandonata.
    await prisma.roadSession.updateMany({
      where: { companyId: ctx.companyId, status: "active", OR: [{ instructorId }, { startedById: ctx.membership.userId }] },
      data: { status: "abandoned", endedAt: now },
    });

    const anchor = plan.anchor;
    const created = await prisma.$transaction(async (tx) => {
      const s = await tx.roadSession.create({
        data: {
          companyId: ctx.companyId,
          appointmentId: anchor.id,
          groupLessonId: group.id,
          mode: "group",
          surface: where.surface,
          instructorId,
          startedById: ctx.membership.userId,
          studentId: null,
          // Il mezzo dove sta il telefono: l'auto del gruppo o l'auto al seguito.
          vehicleId: group.vehicleId ?? group.followVehicleId,
          startedAt: now,
        },
        select: { id: true },
      });
      await tx.roadSessionParticipant.createMany({
        data: plan.present.map((seat) => ({
          sessionId: s.id,
          companyId: ctx.companyId,
          appointmentId: seat.id,
          studentId: seat.studentId as string,
          joinedAt: now,
        })),
      });
      await tx.autoscuolaAppointment.updateMany({
        where: { id: { in: plan.present.map((x) => x.id) }, status: { in: ["scheduled", "confirmed"] } },
        data: { status: "checked_in" },
      });
      const absent = plan.absent.filter((x) => x.status !== "no_show").map((x) => x.id);
      if (absent.length) {
        await tx.autoscuolaAppointment.updateMany({ where: { id: { in: absent } }, data: { status: "no_show" } });
      }
      if (where.saveMotoLessonType) {
        await tx.autoscuolaGroupLesson.update({ where: { id: group.id }, data: { motoLessonType: where.saveMotoLessonType } });
      }
      return s;
    });
    await invalidateAgenda(ctx.companyId);
    return groupDetail(created.id, false);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return startRoadGroupSession(input); // doppio tap o collega nello stesso istante: riprende o dice chi l'ha avviata
    }
    return fail(formatError(error));
  }
}

/** La sessione di gruppo attiva di chi chiama (chi l'ha avviata, o il titolare). */
async function loadOwnGroupSession(ctx: RoadCtx, sessionId: string) {
  const session = await prisma.roadSession.findFirst({
    where: { id: sessionId, companyId: ctx.companyId },
    select: { id: true, mode: true, status: true, startedAt: true, groupLessonId: true, instructorId: true, startedById: true },
  });
  if (!session) return { error: fail("Sessione Road non trovata.", "NOT_FOUND") };
  if (roadSessionMode(session.mode) !== "group" || !session.groupLessonId) {
    return { error: fail("Questa non è una guida di gruppo.", "NOT_GROUP") };
  }
  const admin = ctx.membership.role === "admin";
  if (!admin && session.startedById !== ctx.membership.userId) {
    const mine = await ownInstructorId(ctx);
    if (!mine || mine !== session.instructorId) return { error: fail("Questa guida non è tua.", "FORBIDDEN") };
  }
  if (session.status !== "active") return { error: fail("La guida è chiusa.", "SESSION_CLOSED") };
  return { session: { ...session, groupLessonId: session.groupLessonId } };
}

/**
 * Presenze a guida in corso, un allievo alla volta:
 * - `present`: è arrivato (in ritardo, aggiunto dal roster, o segnato assente
 *   per sbaglio): entra nell'uscita da `at`;
 * - `absent`: non c'è. Solo se non ha ancora segnalazioni (altrimenti «Ha finito»);
 * - `left`: «Ha finito» prima degli altri: il suo resoconto si chiude a `at`,
 *   il posto è completato, il suo turno al volante si chiude.
 */
export async function setRoadGroupParticipant(
  sessionId: string,
  input: { appointmentId?: unknown; state?: unknown; at?: unknown },
): Promise<Result<unknown>> {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnGroupSession(ctx, sessionId);
    if ("error" in loaded) return loaded.error!;
    const { session } = loaded;
    const state = input?.state;
    if (state !== "present" && state !== "absent" && state !== "left") return fail("Stato non valido.", "INVALID");
    if (typeof input?.appointmentId !== "string") return fail("Allievo mancante.", "INVALID");

    const seat = await prisma.autoscuolaAppointment.findFirst({
      where: {
        id: input.appointmentId,
        companyId: ctx.companyId,
        groupLessonId: session.groupLessonId,
        status: { in: GROUP_ROAD_SEAT_STATUSES },
        studentId: { not: null },
      },
      select: { id: true, studentId: true, status: true, roadParticipation: { select: { id: true, sessionId: true } } },
    });
    if (!seat || !seat.studentId) return fail("Questo allievo non è nella guida.", "NOT_FOUND");
    const at = resolveEndedAt(input.at, session.startedAt);
    const part = seat.roadParticipation?.sessionId === sessionId ? seat.roadParticipation : null;

    if (state === "present") {
      await prisma.$transaction(async (tx) => {
        if (part) {
          await tx.roadSessionParticipant.update({ where: { id: part.id }, data: { leftAt: null } });
        } else {
          await tx.roadSessionParticipant.create({
            data: { sessionId, companyId: ctx.companyId, appointmentId: seat.id, studentId: seat.studentId as string, joinedAt: at },
          });
        }
        await tx.autoscuolaAppointment.update({ where: { id: seat.id }, data: { status: "checked_in" } });
      });
    } else if (state === "absent") {
      const markers = await prisma.roadMarker.count({ where: { sessionId, studentId: seat.studentId } });
      if (markers) {
        return fail("Ha già delle segnalazioni in questa guida: usa «Ha finito».", "HAS_MARKERS");
      }
      const others = await prisma.roadSessionParticipant.count({ where: { sessionId, appointmentId: { not: seat.id } } });
      if (part && !others) return fail("Resta almeno un allievo presente.", "LAST_PARTICIPANT");
      await prisma.$transaction(async (tx) => {
        if (part) await tx.roadSessionParticipant.delete({ where: { id: part.id } });
        await tx.roadSessionTurn.deleteMany({ where: { sessionId, studentId: seat.studentId as string } });
        await tx.autoscuolaAppointment.update({ where: { id: seat.id }, data: { status: "no_show" } });
      });
    } else {
      if (!part) return fail("Questo allievo non è presente.", "NOT_PRESENT");
      await prisma.$transaction(async (tx) => {
        await tx.roadSessionParticipant.update({ where: { id: part.id }, data: { leftAt: at } });
        await tx.roadSessionTurn.updateMany({
          where: { sessionId, studentId: seat.studentId as string, endedAt: null },
          data: { endedAt: at },
        });
        if ((ROAD_ELIGIBLE_STATUSES as readonly string[]).includes(seat.status) || (GROUP_SEAT_STARTABLE as readonly string[]).includes(seat.status)) {
          await tx.autoscuolaAppointment.update({ where: { id: seat.id }, data: { status: "completed" } });
        }
      });
    }
    await invalidateAgenda(ctx.companyId);
    return groupDetail(sessionId);
  } catch (error) {
    return fail(formatError(error));
  }
}

/**
 * «Chi guida adesso» (gruppi auto): chiude il turno aperto e ne apre uno per
 * `studentId` da `at` (l'ora del tocco sul telefono, anche arrivata dopo).
 * `studentId` null = nessuno alla guida (cambio in corso, sosta).
 */
export async function setRoadGroupDriver(
  sessionId: string,
  input: { studentId?: unknown; at?: unknown },
): Promise<Result<unknown>> {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnGroupSession(ctx, sessionId);
    if ("error" in loaded) return loaded.error!;
    const { session } = loaded;
    const studentId = input?.studentId ?? null;
    if (studentId !== null && typeof studentId !== "string") return fail("Allievo non valido.", "INVALID");
    if (studentId) {
      const part = await prisma.roadSessionParticipant.findFirst({
        where: { sessionId, studentId },
        select: { leftAt: true },
      });
      if (!part) return fail("Questo allievo non è presente.", "NOT_PRESENT");
      if (part.leftAt) return fail("Questo allievo ha già finito.", "NOT_PRESENT");
    }
    const turns = await prisma.roadSessionTurn.findMany({
      where: { sessionId },
      select: { id: true, studentId: true, startedAt: true, endedAt: true },
    });
    const plan = planDriverSwitch(turns, studentId, resolveEndedAt(input?.at, session.startedAt));
    if (plan.close.length || plan.open) {
      await prisma.$transaction(async (tx) => {
        if (plan.close.length) {
          await tx.roadSessionTurn.updateMany({ where: { id: { in: plan.close } }, data: { endedAt: plan.at } });
        }
        if (plan.open) {
          await tx.roadSessionTurn.create({ data: { sessionId, studentId: plan.open, startedAt: plan.at } });
        }
      });
    }
    return groupDetail(sessionId);
  } catch (error) {
    return fail(formatError(error));
  }
}
