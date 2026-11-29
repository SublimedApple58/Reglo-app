import { resolveCarColor } from "@/lib/autoscuole/road/car-colors";
import type { Prisma, PrismaClient } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { alignLessonEndToRoad } from "@/lib/autoscuole/road/lesson-end";
import {
  groupKind,
  planGroupAttendance,
  resolveGroupSurface,
  roadSurface,
  seatAttendance,
  type GroupAttendance,
  type RoadTurn,
} from "@/lib/autoscuole/road/road-group";

/**
 * REG-801 Road di gruppo — letture e scritture sul DB condivise fra
 * `service.ts` (dettaglio, fine guida, liste) e `group-service.ts` (avvio,
 * presenze, turni). Niente autenticazione qui: la fa chi chiama.
 */

/** Posti che contano nel roster di un'uscita (gli annullati no). */
export const GROUP_ROAD_SEAT_STATUSES = ["scheduled", "confirmed", "checked_in", "pending_review", "completed", "no_show"];

export const groupSeatSelect = {
  id: true,
  status: true,
  studentId: true,
  student: { select: { id: true, name: true } },
  vehicle: { select: { id: true, name: true, plate: true, licenseCategory: true, color: true } },
} satisfies Prisma.AutoscuolaAppointmentSelect;
type SeatRow = Prisma.AutoscuolaAppointmentGetPayload<{ select: typeof groupSeatSelect }>;

export const groupLessonSelect = {
  id: true,
  companyId: true,
  kind: true,
  status: true,
  motoLessonType: true,
  capacity: true,
  startsAt: true,
  endsAt: true,
  instructorId: true,
  vehicleId: true,
  followVehicleId: true,
  instructor: { select: { id: true, name: true, color: true, phone: true } },
  vehicle: { select: { id: true, name: true, plate: true, licenseCategory: true, color: true } },
  followVehicle: { select: { id: true, name: true, plate: true } },
  coInstructors: { select: { instructorId: true } },
  appointments: {
    where: { status: { in: GROUP_ROAD_SEAT_STATUSES } },
    orderBy: { createdAt: "asc" },
    select: groupSeatSelect,
  },
} satisfies Prisma.AutoscuolaGroupLessonSelect;
export type GroupLessonRow = Prisma.AutoscuolaGroupLessonGetPayload<{ select: typeof groupLessonSelect }>;

export const groupLessonEnd = (g: { startsAt: Date; endsAt: Date | null }) =>
  g.endsAt ?? new Date(g.startsAt.getTime() + 60 * 60 * 1000);

const seatDTO = (s: SeatRow) => ({
  appointmentId: s.id,
  studentId: s.studentId as string,
  name: s.student?.name ?? "Allievo",
  status: s.status,
  // Gruppi moto: la moto dell'allievo (null = a rotazione). Gruppi auto: l'auto di tutti.
  vehicle: s.vehicle
    ? {
        id: s.vehicle.id,
        name: s.vehicle.name,
        plate: s.vehicle.plate,
        licenseCategory: s.vehicle.licenseCategory,
        // Variante colore già risolta (es. «rosso»): la moto 3D dell'allievo in piazzale.
        // Null senza colore sul veicolo: allora l'app ne dà una a ogni allievo, sempre la stessa.
        color: s.vehicle.color ? resolveCarColor(s.vehicle.color) : null,
      }
    : null,
});
export type GroupSeatDTO = ReturnType<typeof seatDTO>;

export const groupSeats = (g: GroupLessonRow) => g.appointments.filter((s) => s.studentId).map(seatDTO);

/** Il gruppo dentro `lesson.group`: cosa serve a testata, liste e scelta dell'interfaccia. */
export function groupInfoDTO(g: Pick<GroupLessonRow, "id" | "kind" | "motoLessonType" | "capacity">, surface: unknown, count: number) {
  return {
    groupLessonId: g.id,
    kind: groupKind(g.kind),
    motoLessonType: g.motoLessonType,
    // "road" = mappa e GPS; "yard" = piazzale (moto in Birilli), senza mappa.
    surface: roadSurface(surface),
    capacity: g.capacity,
    participantCount: count,
  };
}
export type GroupInfoDTO = ReturnType<typeof groupInfoDTO>;

/**
 * `lesson.group` di una sessione di gruppo (liste, stato, dettaglio), più
 * l'auto al seguito del contenitore: i posti non la portano (è prenotata solo
 * sul gruppo).
 */
export async function loadGroupInfo(sessionId: string, groupLessonId: string | null, surface: unknown) {
  if (!groupLessonId) return null;
  const [g, parts, openTurn] = await Promise.all([
    prisma.autoscuolaGroupLesson.findUnique({
      where: { id: groupLessonId },
      select: {
        id: true,
        kind: true,
        motoLessonType: true,
        capacity: true,
        followVehicle: { select: { id: true, name: true, plate: true } },
      },
    }),
    prisma.roadSessionParticipant.findMany({
      where: { sessionId },
      orderBy: { joinedAt: "asc" },
      select: { studentId: true, appointment: { select: { student: { select: { name: true } } } } },
    }),
    prisma.roadSessionTurn.findFirst({
      where: { sessionId, endedAt: null },
      orderBy: { startedAt: "desc" },
      select: { studentId: true },
    }),
  ]);
  if (!g) return null;
  const nameOf = (studentId: string) =>
    parts.find((p) => p.studentId === studentId)?.appointment.student?.name ?? "Allievo";
  return {
    info: {
      ...groupInfoDTO(g, surface, parts.length),
      // Per le liste del titolare (Dal vivo, Oggi, Storico): chi c'è e chi guida adesso.
      // Mai all'allievo: `studentDetail` li toglie.
      names: parts.map((p) => nameOf(p.studentId)),
      driver: openTurn ? { studentId: openTurn.studentId, name: nameOf(openTurn.studentId) } : null,
    },
    followVehicle: g.followVehicle,
  };
}

export type GroupParticipantDTO = {
  appointmentId: string;
  studentId: string;
  name: string;
  attendance: GroupAttendance;
  joinedAt: string | null;
  leftAt: string | null;
  vehicle: GroupSeatDTO["vehicle"];
};

const turnDTO = (t: RoadTurn) => ({
  id: t.id,
  studentId: t.studentId,
  startedAt: t.startedAt.toISOString(),
  endedAt: t.endedAt?.toISOString() ?? null,
});
export type GroupTurnDTO = ReturnType<typeof turnDTO>;

/**
 * Roster e turni di un'uscita: tutti i posti non annullati del gruppo (anche
 * gli assenti, che non hanno la riga partecipante) e i turni in ordine di tempo.
 */
export async function loadGroupRoster(sessionId: string, groupLessonId: string) {
  const [session, seats, participants, turns] = await Promise.all([
    prisma.roadSession.findUnique({ where: { id: sessionId }, select: { endedAt: true } }),
    prisma.autoscuolaAppointment.findMany({
      where: { groupLessonId, status: { in: GROUP_ROAD_SEAT_STATUSES }, studentId: { not: null } },
      orderBy: { createdAt: "asc" },
      select: groupSeatSelect,
    }),
    prisma.roadSessionParticipant.findMany({
      where: { sessionId },
      select: { appointmentId: true, studentId: true, joinedAt: true, leftAt: true },
    }),
    prisma.roadSessionTurn.findMany({
      where: { sessionId },
      orderBy: { startedAt: "asc" },
      select: { id: true, studentId: true, startedAt: true, endedAt: true },
    }),
  ]);
  const bySeat = new Map(participants.map((p) => [p.appointmentId, p]));
  const roster: GroupParticipantDTO[] = seats.map((s) => {
    const p = bySeat.get(s.id) ?? null;
    const dto = seatDTO(s);
    return {
      appointmentId: dto.appointmentId,
      studentId: dto.studentId,
      name: dto.name,
      attendance: seatAttendance(s, p, session?.endedAt ?? null),
      joinedAt: p?.joinedAt.toISOString() ?? null,
      leftAt: p?.leftAt?.toISOString() ?? null,
      vehicle: dto.vehicle,
    };
  });
  return { participants: roster, turns: turns.map(turnDTO), rawParticipants: participants, rawTurns: turns };
}

type Db = Pick<
  PrismaClient,
  "autoscuolaAppointment" | "autoscuolaInstructorBlock" | "autoscuolaGroupLesson" | "roadSessionParticipant" | "roadSessionTurn"
>;

/**
 * «Termina guida» di un'uscita di gruppo: chi è ancora dentro esce adesso, il
 * turno aperto si chiude, i posti presenti diventano `completed` (come le guide
 * singole: «Termina» = guida completata subito; gli assenti restano `no_show`).
 */
export async function finishGroupSession(db: Db, sessionId: string, endedAt: Date, eligibleStatuses: readonly string[]) {
  const participants = await db.roadSessionParticipant.findMany({ where: { sessionId }, select: { appointmentId: true } });
  await db.roadSessionParticipant.updateMany({ where: { sessionId, leftAt: null }, data: { leftAt: endedAt } });
  await db.roadSessionTurn.updateMany({ where: { sessionId, endedAt: null }, data: { endedAt } });
  if (participants.length) {
    await db.autoscuolaAppointment.updateMany({
      where: { id: { in: participants.map((p) => p.appointmentId) }, status: { in: [...eligibleStatuses] } },
      data: { status: "completed" },
    });
  }
}

/**
 * REG-723 per i gruppi: l'agenda segue l'orario reale. Si allinea il
 * posto-àncora con le regole di sempre (fine reale ai 5', prossimo impegno,
 * pausa che slitta, avvio in anticipo), poi contenitore e altri posti prendono
 * gli stessi orari: un gruppo è un evento solo. Torna `true` se l'agenda cambia.
 */
export async function alignGroupLessonToRoad(
  db: Db,
  input: { groupLessonId: string; anchorAppointmentId: string; endedAt: Date; startedAt: Date | null; keepDuration: boolean },
): Promise<boolean> {
  const changed = await alignLessonEndToRoad(db, input.anchorAppointmentId, input.endedAt, input.startedAt, input.keepDuration);
  if (!changed) return false;
  const anchor = await db.autoscuolaAppointment.findUnique({
    where: { id: input.anchorAppointmentId },
    select: { startsAt: true, endsAt: true },
  });
  if (!anchor) return true;
  const times = { startsAt: anchor.startsAt, endsAt: anchor.endsAt };
  await db.autoscuolaAppointment.updateMany({
    where: { groupLessonId: input.groupLessonId, id: { not: input.anchorAppointmentId }, status: { not: "cancelled" } },
    data: times,
  });
  await db.autoscuolaGroupLesson.update({ where: { id: input.groupLessonId }, data: times });
  return true;
}

// ─── guida di gruppo idonea (invito «Entri in modalità Road?») ───────────────

/** La guida di gruppo come la vede l'app prima di partire: testata, roster per «Chi c'è?». */
export function groupLessonDTO(g: GroupLessonRow, carColor: string) {
  return {
    ...groupInfoDTO(g, resolveGroupSurface(g)?.surface ?? "road", groupSeats(g).length),
    startsAt: g.startsAt.toISOString(),
    endsAt: groupLessonEnd(g).toISOString(),
    instructor: g.instructor
      ? { id: g.instructor.id, name: g.instructor.name, color: g.instructor.color, phone: g.instructor.phone }
      : null,
    // Gruppo auto: l'auto di tutti. Gruppo moto: null (ogni allievo ha la sua moto nel roster).
    vehicle: g.vehicle
      ? { id: g.vehicle.id, name: g.vehicle.name, plate: g.vehicle.plate, licenseCategory: g.vehicle.licenseCategory }
      : null,
    // Gruppo moto: l'auto al seguito dove sta l'istruttore (se prenotata).
    followVehicle: g.followVehicle ? { id: g.followVehicle.id, name: g.followVehicle.name, plate: g.followVehicle.plate } : null,
    carColor,
    seats: groupSeats(g),
    // Gruppo moto senza tipo: l'app chiede «Strada» o «Piazzale» prima di partire.
    needsSurface: resolveGroupSurface(g) == null,
  };
}

/**
 * La guida di gruppo di adesso per questo istruttore (sua o da collega), con
 * almeno un posto da cui partire. Se l'ha già avviata un collega torna con
 * `session.startedBy`: l'app dice «Road avviata da Marco» e non ne apre un'altra.
 * La propria sessione attiva non passa di qui (è `activeSession`).
 */
export async function findEligibleGroupLesson(input: {
  companyId: string;
  instructorId: string;
  userId: string;
  now: Date;
  opensMin: number;
}) {
  const { companyId, instructorId, now } = input;
  const rows = await prisma.autoscuolaGroupLesson.findMany({
    where: {
      companyId,
      status: "scheduled",
      OR: [{ instructorId }, { coInstructors: { some: { instructorId } } }],
      startsAt: {
        lte: new Date(now.getTime() + input.opensMin * 60 * 1000),
        gte: new Date(now.getTime() - 12 * 60 * 60 * 1000),
      },
    },
    orderBy: { startsAt: "asc" },
    select: {
      ...groupLessonSelect,
      roadSession: { select: { id: true, status: true, instructorId: true, startedById: true } },
    },
  });
  for (const g of rows) {
    if (groupLessonEnd(g) <= now) continue;
    const s = g.roadSession;
    if (s) {
      const mine = s.instructorId === instructorId || s.startedById === input.userId;
      if (mine || s.status !== "active") continue;
      const by = s.instructorId
        ? await prisma.autoscuolaInstructor.findUnique({ where: { id: s.instructorId }, select: { name: true } })
        : null;
      return { row: g, session: { id: s.id, startedBy: by?.name ?? null } };
    }
    if (!planGroupAttendance(g.appointments).present.length) continue;
    return { row: g, session: null };
  }
  return null;
}
