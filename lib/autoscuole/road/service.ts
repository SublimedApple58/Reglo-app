import { Prisma } from "@prisma/client";

import { resolveCarColor } from "@/lib/autoscuole/road/car-colors";
import { isYardKind, normalizeSentiment, ROAD_YARD_MARKERS } from "@/lib/autoscuole/road/catalog";
import { HISTORY_SESSIONS, historyLine } from "@/lib/autoscuole/road/history-line";
import { prisma } from "@/db/prisma";
import { requireServiceAccess } from "@/lib/service-access";
import { roadHeadquarters } from "@/lib/autoscuole/road/headquarters";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { isInstructor, isOwner, isStudent } from "@/lib/autoscuole/roles";
import { formatError } from "@/lib/utils";
import {
  ROAD_BASE_MARKERS,
  parseRoadCustomMarkers,
  resolveMarkerLabel,
  type RoadCustomMarker,
} from "@/lib/autoscuole/road/catalog";
import { alignLessonEndToRoad, roadDriveEnd, roadEarlyKeepsDuration } from "@/lib/autoscuole/road/lesson-end";
import {
  extendRoadAutoEnd,
  ROAD_OPEN_LESSON_STATUSES,
  roadAutoEndAt,
  roadAutoEnds,
  splitPointsAt,
} from "@/lib/autoscuole/road/auto-end";
import { drivingSeconds, resolveEndedAt, sanitizePoints, trackDistanceMeters, type RoadPoint } from "@/lib/autoscuole/road/geo";
import {
  buildCleanTrack,
  CLEAN_TRACK_VERSION,
  cleanTrackPoints,
  storedCleanTrack,
  thumbHasTrack,
  thumbPath,
  type CleanTrack,
} from "@/lib/autoscuole/road/clean-track";
import {
  autoCloseRoadSession,
  finalizeRoadSession,
  loadRoadTrack,
  ROAD_ORPHAN_AFTER_MIN,
  saveRoadCleanTrack,
} from "@/lib/autoscuole/road/maintenance";
import { BOOKING_SOURCE } from "@/lib/autoscuole/booking-source";
import { isBookingBlockActive } from "@/lib/autoscuole/booking-block";
import { AUTOSCUOLE_CACHE_SEGMENTS, invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";
import { streetAt } from "@/lib/autoscuole/road/street-at";
import { buildBriefing, rankSuggestions, type Briefing, type SuggestionCandidate } from "@/lib/autoscuole/road/suggestions";
import {
  computePlanReached,
  parseStoredPlan,
  planSettings,
  type PlanReached,
  type StoredPlan,
} from "@/lib/autoscuole/road/lesson-plan";
import { EXAM_ROUTE_MAX_WAYPOINTS, pathLengthMeters, simplifyPath, type LatLng } from "@/lib/autoscuole/road/exam-routes";
import { waypointsFromTrack } from "@/lib/autoscuole/road/snap";
import { markerExtent, normalizeExtentM, passageTimeMs, storedExtent } from "@/lib/autoscuole/road/marker-extent";
import { NEAR_M, streetFromMarkers } from "@/lib/autoscuole/road/marker-street";
import { staffDisplayNames } from "@/lib/autoscuole/staff-display-name";
import { OTHER_INSTRUCTOR_CONFIRM_CODE } from "@/lib/autoscuole/lesson-sheet-text";
import {
  alignGroupLessonToRoad,
  findEligibleGroupLesson,
  finishGroupSession,
  groupLessonDTO,
  groupLessonSelect,
  groupSeats,
  loadGroupInfo,
  loadGroupRoster,
} from "@/lib/autoscuole/road/group-data";
import { outingShare, roadSurface, studentShare, type TrackPoint } from "@/lib/autoscuole/road/road-group";
import {
  canStartRoadExam,
  examAnchorRow,
  examRouteName,
  examRowsExaminers,
  examStopFromRoute,
  planWithExamStop,
  roadSessionMode,
} from "@/lib/autoscuole/road/road-exam";
import { ANY_EXAM_TYPES, isAnyExam, isTheoryExam } from "@/lib/autoscuole/exam-kind";

/**
 * REG-638 Reglo Road — logica server. Le route in `app/api/autoscuole/road/**`
 * sono sottili e chiamano queste funzioni; funzionano sia col cookie web sia
 * col Bearer della mobile (`requireServiceAccess`).
 *
 * Regole:
 * - tutto spento se `limits.roadEnabled !== true` (si accende dal backoffice);
 * - guide singole: niente esami. Le moto singole (REG-753) sì, con l'istruttore
 *   nell'auto al seguito; una moto «birilli» resta idonea: all'avvio l'app
 *   propone di passarla a «strada» (PATCH della guida), facoltativo;
 * - guide di gruppo (REG-801): una sessione per uscita (`mode = "group"`), si
 *   avvia da `group-service.ts`; qui passano punti, segnalazioni per allievo,
 *   fine guida e letture;
 * - «Termina guida» chiude la sessione e segna SUBITO la guida `completed`;
 * - l'allievo vede percorso e segnalazioni solo con `studentNotesEnabled`.
 */

type Result<T> = { success: true; data: T } | { success: false; message: string; code?: string };
const ok = <T>(data: T): Result<T> => ({ success: true, data });
const fail = (message: string, code?: string): Result<never> => ({ success: false, message, code });

const MOTO_CATEGORIES = new Set(["AM", "A1", "A2", "A"]);
/** L'invito a entrare in Road si apre 15 minuti prima dell'inizio. */
export const ROAD_ENTRY_OPENS_MIN = 15;
export const ROAD_ELIGIBLE_STATUSES = ROAD_OPEN_LESSON_STATUSES;
const MAX_POINTS_PER_BATCH = 600;

// ─── contesto ────────────────────────────────────────────────────────────────

export async function roadContext() {
  const ctx = await requireServiceAccess("AUTOSCUOLE");
  const limits = await getCachedCompanyServiceLimits(ctx.membership.companyId);
  return {
    ...ctx,
    companyId: ctx.membership.companyId,
    limits,
    roadEnabled: limits.roadEnabled === true,
    // Stesso default di «Mostra note e percorsi nell'app allievi» (spento).
    studentRoadVisible: limits.studentNotesEnabled === true,
    customMarkers: parseRoadCustomMarkers(limits.roadCustomMarkers),
  };
}
export type RoadCtx = Awaited<ReturnType<typeof roadContext>>;

export const canSeeAll = (ctx: RoadCtx) => ctx.membership.role === "admin" || isOwner(ctx.membership.autoscuolaRole);

export async function ownInstructorId(ctx: RoadCtx) {
  if (!isInstructor(ctx.membership.autoscuolaRole)) return null;
  const row = await prisma.autoscuolaInstructor.findFirst({
    where: { companyId: ctx.companyId, userId: ctx.membership.userId, status: { not: "inactive" } },
    select: { id: true },
  });
  return row?.id ?? null;
}

type EligibilityInput = {
  type: string;
  groupLessonId: string | null;
  motoLessonType: string | null;
  vehicle: { licenseCategory: string } | null;
  studentId: string | null;
};
/**
 * Guide singole in auto e, da REG-753, in moto (l'istruttore segue nell'auto al
 * seguito col telefono). Fuori gruppi ed esami. Le moto «birilli» restano
 * idonee: all'avvio l'app propone (non impone) di passarle a «strada».
 */
export function isRoadEligibleLesson(a: EligibilityInput) {
  if (!a.studentId) return false;
  if (a.groupLessonId) return false;
  if (isAnyExam(a.type) || a.type === "group_lesson") return false;
  return true;
}

/**
 * Perché una guida non entra in Road, detto all'istruttore (auto e moto sono
 * ammesse dal REG-753: il vecchio «solo in auto» confondeva, segnalazione
 * Ricca 11/12/2026).
 */
export function roadNotEligibleMessage(a: Pick<EligibilityInput, "type" | "groupLessonId">) {
  if (isTheoryExam(a.type)) return "Road non si usa sull'esame di teoria.";
  if (a.type === "esame") return "Per gli esami usa «Avvia Road Exam» dalla scheda dell'esame.";
  if (a.groupLessonId || a.type === "group_lesson") return "Le guide di gruppo si avviano in Road dalla loro scheda.";
  return "Road si avvia dalle guide singole con un allievo, in auto o in moto.";
}

const appointmentSelect = {
  id: true,
  companyId: true,
  type: true,
  status: true,
  startsAt: true,
  endsAt: true,
  studentId: true,
  instructorId: true,
  vehicleId: true,
  groupLessonId: true,
  motoLessonType: true,
  student: { select: { id: true, name: true } },
  instructor: { select: { id: true, name: true, color: true, phone: true, userId: true } },
  vehicle: { select: { id: true, name: true, plate: true, licenseCategory: true, color: true } },
  // REG-753: l'auto al seguito delle guide moto.
  appointmentVehicles: {
    where: { role: "follow" },
    select: { vehicle: { select: { id: true, name: true, plate: true } } },
  },
} satisfies Prisma.AutoscuolaAppointmentSelect;
type AppointmentRow = Prisma.AutoscuolaAppointmentGetPayload<{ select: typeof appointmentSelect }>;

const lessonEnd = (a: { startsAt: Date; endsAt: Date | null }) =>
  a.endsAt ?? new Date(a.startsAt.getTime() + 60 * 60 * 1000);

function followVehicleOf(a: AppointmentRow) {
  const v = a.appointmentVehicles?.[0]?.vehicle;
  return v ? { id: v.id, name: v.name, plate: v.plate } : null;
}

function lessonDTO(a: AppointmentRow) {
  return {
    appointmentId: a.id,
    startsAt: a.startsAt.toISOString(),
    endsAt: lessonEnd(a).toISOString(),
    status: a.status,
    student: a.student ? { id: a.student.id, name: a.student.name } : null,
    instructor: a.instructor
      ? { id: a.instructor.id, name: a.instructor.name, color: a.instructor.color, phone: a.instructor.phone }
      : null,
    vehicle: a.vehicle
      ? { id: a.vehicle.id, name: a.vehicle.name, plate: a.vehicle.plate, licenseCategory: a.vehicle.licenseCategory }
      : null,
    // REG-753: guida in moto, l'istruttore la segue in quest'auto (se prenotata).
    followVehicle: followVehicleOf(a),
    // REG-753: «birilli» | «strada» | null; con «birilli» l'app propone di passare a strada.
    motoLessonType: a.motoLessonType,
    // Chiave della variante colore dell'auto 3D (veicolo → tinta istruttore → bianco).
    carColor: resolveCarColor(a.vehicle?.color, a.instructor?.color),
  };
}

/**
 * La guida di una sessione IN CORSO: in più `roadEndsAt`, la fine che l'app usa
 * mentre si guida (residuo, «Fine 9:45», avvisi). Con «Mantieni la durata
 * prenotata» e avvio in anticipo è inizio anticipato + durata; altrimenti è
 * `endsAt`. Le app che non lo leggono restano sulla fine prenotata.
 */
function liveLessonDTO(
  a: AppointmentRow,
  startedAt: Date | null,
  keepDuration: boolean,
  /** REG-836: la sessione, per l'ora in cui si chiude da sola (`roadAutoEndAt`; assente negli esami). */
  session?: { mode: string; autoEndAt: Date | null },
) {
  const dto = lessonDTO(a);
  const roadEndsAt = roadDriveEnd(a.startsAt, lessonEnd(a), startedAt, keepDuration).toISOString();
  if (!session || !startedAt || !roadAutoEnds(session.mode)) return { ...dto, roadEndsAt };
  return { ...dto, roadEndsAt, roadAutoEndAt: roadAutoEndAt({ startedAt, autoEndAt: session.autoEndAt }, a).toISOString() };
}

const sessionSelect = {
  id: true,
  appointmentId: true,
  status: true,
  startedAt: true,
  endedAt: true,
  distanceMeters: true,
  durationSec: true,
  pointCount: true,
  lastSeq: true,
  lastLat: true,
  lastLng: true,
  lastSpeed: true,
  lastHeading: true,
  lastStreet: true,
  lastPointAt: true,
  lastEtaAt: true,
  plan: true,
  planReached: true,
  mode: true,
  examiners: true,
  groupLessonId: true,
  surface: true,
  autoEndAt: true,
  autoClosed: true,
} satisfies Prisma.RoadSessionSelect;
type SessionRow = Prisma.RoadSessionGetPayload<{ select: typeof sessionSelect }>;

/** `lessonStartsAt`: i minuti di guida contano dall'inizio della guida (vedi `drivingSeconds`). */
function sessionDTO(s: SessionRow, lessonStartsAt: Date) {
  return {
    id: s.id,
    appointmentId: s.appointmentId,
    status: s.status as "active" | "completed" | "abandoned",
    startedAt: s.startedAt.toISOString(),
    endedAt: s.endedAt?.toISOString() ?? null,
    distanceMeters: s.distanceMeters,
    durationSec: drivingSeconds(s.startedAt, s.endedAt ?? new Date(), lessonStartsAt),
    lastSeq: s.lastSeq,
    last:
      s.lastLat != null && s.lastLng != null
        ? {
            lat: s.lastLat,
            lng: s.lastLng,
            speed: s.lastSpeed,
            heading: s.lastHeading,
            street: s.lastStreet,
            at: s.lastPointAt?.toISOString() ?? null,
          }
        : null,
    // REG-648: il giro scelto alla partenza (null = senza giro) e, a fine guida, le tappe raggiunte.
    plan: (s.plan as StoredPlan | null) ?? null,
    planReached: (s.planReached as PlanReached | null) ?? null,
    // REG-699: rientro stimato dal telefono (solo con il giro, solo a guida in corso).
    etaAt: s.status === "active" ? (s.lastEtaAt?.toISOString() ?? null) : null,
    // R4: "exam" = Road Exam (solo tracciato, senza allievo).
    // REG-801: "group" = Road di gruppo (una sessione per uscita, vedi `lesson.group`).
    mode: roadSessionMode(s.mode),
    examiners: s.examiners,
    groupLessonId: s.groupLessonId,
    // REG-801: "yard" = piazzale (moto in Birilli): niente mappa né GPS.
    surface: roadSurface(s.surface),
    // REG-836: chiusa da sola alla scadenza («Chiusa da sola alle …» nel riepilogo).
    autoClosed: s.autoClosed,
  };
}

/**
 * R4: in Road Exam la «guida» è l'esame intero, non la riga a cui è ancorata la
 * sessione: niente allievo singolo, ma quanti allievi, dove ed esaminatori.
 */
async function examLessonInfo(anchor: { id: string; companyId: string; startsAt: Date; instructorId: string | null }) {
  const rows = await prisma.autoscuolaAppointment.findMany({
    where: { companyId: anchor.companyId, type: "esame", startsAt: anchor.startsAt, status: { not: "cancelled" } },
    select: { id: true, studentId: true, examiners: true, location: { select: { name: true } }, instructorId: true },
  });
  const same = rows.filter((r) => r.instructorId === anchor.instructorId);
  const group = same.length ? same : rows;
  return {
    appointmentIds: group.map((r) => r.id),
    studentCount: group.filter((r) => r.studentId).length,
    place: group.find((r) => r.location?.name)?.location?.name ?? null,
    examiners: examRowsExaminers(group),
  };
}

async function sessionLessonDTO(
  s: Pick<SessionRow, "id" | "mode" | "groupLessonId" | "surface" | "autoEndAt">,
  a: AppointmentRow,
  startedAt: Date | null,
  limits: Record<string, unknown>,
  live: boolean,
) {
  const base = live ? liveLessonDTO(a, startedAt, roadEarlyKeepsDuration(limits), s) : lessonDTO(a);
  const mode = roadSessionMode(s.mode);
  if (mode === "exam") return { ...base, student: null, exam: await examLessonInfo(a) };
  // REG-801: in un'uscita di gruppo la «guida» è il gruppo, non il posto-àncora:
  // niente allievo singolo; tipo moto e auto al seguito sono del contenitore.
  if (mode === "group") {
    const group = await loadGroupInfo(s.id, s.groupLessonId, s.surface);
    return {
      ...base,
      student: null,
      motoLessonType: group?.info.motoLessonType ?? base.motoLessonType,
      followVehicle: group?.followVehicle ?? base.followVehicle,
      group: group?.info ?? null,
    };
  }
  return base;
}

function markerDTO(m: {
  id: string;
  clientId: string;
  kind: string;
  label: string;
  note: string | null;
  lat: number;
  lng: number;
  street: string | null;
  sentiment: string | null;
  extentM: number | null;
  extent: unknown;
  studentId: string | null;
  recordedAt: Date;
  createdAt: Date;
  editedByUserId: string | null;
  editedAt: Date | null;
}, names?: Map<string, string>) {
  const extentM = normalizeExtentM(m.extentM);
  return {
    id: m.id,
    clientId: m.clientId,
    kind: m.kind,
    label: m.label,
    note: m.note,
    lat: m.lat,
    lng: m.lng,
    street: m.street,
    sentiment: normalizeSentiment(m.sentiment),
    // R7: punto (extentM null) o zona = tratto della strada percorsa di `extentM`
    // metri; `extent` è il tratto calcolato a guida finita (null finché non c'è).
    extentM,
    extent: extentM ? storedExtent(m.extent) : null,
    // REG-801: l'allievo della segnalazione (guide di gruppo: uno dei partecipanti).
    studentId: m.studentId,
    recordedAt: m.recordedAt.toISOString(),
    // REG-832: «Modificata da Nome · data» (o «Aggiunta da …» se è nata a guida
    // finita). Null = com'è nata in guida. All'allievo non arriva mai.
    edited: m.editedAt
      ? {
          by: (m.editedByUserId && names?.get(m.editedByUserId)) || null,
          at: m.editedAt.toISOString(),
          added: Math.abs(m.editedAt.getTime() - m.createdAt.getTime()) < 1000,
        }
      : null,
  };
}
/** REG-832: i nomi di chi ha modificato queste segnalazioni (profilo istruttore, poi account). */
const markerEditNames = (companyId: string, markers: Array<{ editedByUserId: string | null }>) =>
  staffDisplayNames(companyId, markers.map((m) => m.editedByUserId));

const markerSelect = {
  id: true,
  clientId: true,
  kind: true,
  label: true,
  note: true,
  lat: true,
  lng: true,
  street: true,
  sentiment: true,
  extentM: true,
  extent: true,
  studentId: true,
  recordedAt: true,
  createdAt: true,
  editedByUserId: true,
  editedAt: true,
} as const;

/**
 * REG-801: a chi va una segnalazione e con quali voci.
 * - guida singola: l'allievo della sessione; le voci del piazzale non valgono;
 * - guida di gruppo: `studentId` è obbligatorio e dev'essere un partecipante;
 * - piazzale: valgono gli esercizi (`yard:*`) e le voci dell'autoscuola, non quelle
 *   stradali; la posizione è quella del piazzale (luogo della guida o sede), 0/0
 *   se non c'è: non serve a niente, le segnalazioni del piazzale non vanno sulla mappa.
 */
async function markerTarget(
  session: { id: string; mode: string; surface: string; studentId: string | null; groupLessonId: string | null; companyId: string },
  input: { studentId?: unknown; kind: string },
): Promise<{ studentId: string | null; yard: boolean } | { error: Result<never> }> {
  const yard = roadSurface(session.surface) === "yard";
  if (yard ? !isYardKind(input.kind) && !input.kind.startsWith("custom:") : isYardKind(input.kind)) {
    return { error: fail("Tipo di segnalazione sconosciuto.") };
  }
  if (roadSessionMode(session.mode) !== "group") return { studentId: session.studentId, yard };
  if (typeof input.studentId !== "string" || !input.studentId) {
    return { error: fail("Scegli l'allievo della segnalazione.", "STUDENT_REQUIRED") };
  }
  const part = await prisma.roadSessionParticipant.findFirst({
    where: { sessionId: session.id, studentId: input.studentId },
    select: { id: true },
  });
  if (!part) return { error: fail("Questo allievo non è presente in questa guida.", "NOT_PRESENT") };
  return { studentId: input.studentId, yard };
}

async function yardPosition(companyId: string, groupLessonId: string | null) {
  const num = (v: unknown) => (v == null ? null : Number(v));
  const g = groupLessonId
    ? await prisma.autoscuolaGroupLesson.findUnique({
        where: { id: groupLessonId },
        select: { location: { select: { latitude: true, longitude: true } } },
      })
    : null;
  const here = { lat: num(g?.location?.latitude), lng: num(g?.location?.longitude) };
  if (here.lat != null && here.lng != null && Number.isFinite(here.lat) && Number.isFinite(here.lng)) return here as { lat: number; lng: number };
  const hq = await roadHeadquarters(companyId).catch(() => null);
  return hq ? { lat: hq.lat, lng: hq.lng } : { lat: 0, lng: 0 };
}

/**
 * R7: ricalcola (e salva) i tratti delle segnalazioni «zona» di una guida finita
 * sulla sua traccia pulita. A «Termina guida», dopo una modifica di lunghezza o
 * posizione a guida finita. In guida il tratto lo disegna il telefono.
 */
async function saveMarkerExtents(sessionId: string, only?: string) {
  const s = await prisma.roadSession.findUnique({ where: { id: sessionId }, select: { status: true, cleanTrack: true } });
  if (!s || s.status === "active") return;
  const path = storedCleanTrack(s.cleanTrack)?.path ?? (await loadTrack(sessionId)).map((p) => [p[1], p[2], p[0]] as [number, number, number]);
  const markers = await prisma.roadMarker.findMany({
    where: { sessionId, extentM: { not: null }, ...(only ? { id: only } : {}) },
    select: { id: true, lat: true, lng: true, recordedAt: true, extentM: true },
  });
  for (const m of markers) {
    const line = markerExtent(path, { lat: m.lat, lng: m.lng, recordedAtMs: m.recordedAt.getTime(), extentM: m.extentM });
    await prisma.roadMarker.update({
      where: { id: m.id },
      data: { extent: line ? (line as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
    });
  }
}

/**
 * I punti critici sono in cache 10 minuti (REG-643): una segnalazione nuova,
 * spostata, cambiata o tolta deve vedersi subito. Fuoco e dimentica.
 */
function invalidateRoadHotspots(companyId: string) {
  invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.ROAD] }).catch(() => undefined);
}

/** REG-677: ripasso «Meglio / No» su un punto critico dell'allievo. */
function hotspotCheckDTO(c: {
  id: string;
  clientId: string;
  hotspotKey: string;
  kind: string;
  label: string;
  lat: number;
  lng: number;
  outcome: string;
  recordedAt: Date;
}) {
  return {
    id: c.id,
    clientId: c.clientId,
    hotspotKey: c.hotspotKey,
    kind: c.kind,
    label: c.label,
    lat: c.lat,
    lng: c.lng,
    outcome: (c.outcome === "better" ? "better" : "worse") as "better" | "worse",
    recordedAt: c.recordedAt.toISOString(),
  };
}
const hotspotCheckSelect = {
  id: true,
  clientId: true,
  hotspotKey: true,
  kind: true,
  label: true,
  lat: true,
  lng: true,
  outcome: true,
  recordedAt: true,
} as const;

/**
 * Sessione dell'istruttore: deve essere sua (istruttore della guida) e attiva
 * per le scritture. Gli admin passano sempre (debug/assistenza).
 */
async function loadOwnSession(
  ctx: RoadCtx,
  sessionId: string,
  /**
   * REG-832: a guida finita un istruttore può leggere (`read`) e, con la
   * conferma esplicita dell'app (`confirm`), modificare le segnalazioni della
   * guida di un collega. Senza conferma la risposta porta
   * `OTHER_INSTRUCTOR_CONFIRM` e il nome dell'istruttore, come nel foglio guida
   * (REG-830). Senza `colleague` resta il rifiuto di sempre.
   */
  colleague?: { read?: boolean; confirm?: boolean },
) {
  const session = await prisma.roadSession.findFirst({
    where: { id: sessionId, companyId: ctx.companyId },
    select: { ...sessionSelect, instructorId: true, studentId: true, companyId: true, startedById: true },
  });
  if (!session) return { error: fail("Sessione Road non trovata.", "NOT_FOUND") };
  // R4: chi ha avviato Road Exam (anche un titolare senza scheda istruttore).
  const startedByMe = session.startedById != null && session.startedById === ctx.membership.userId;
  const mine = await ownInstructorId(ctx);
  /** La guida non è di chi scrive (titolare compreso): serve per «Modificata da». */
  const foreign = !startedByMe && (!mine || mine !== session.instructorId);
  if (!canSeeAll(ctx) && foreign) {
    if (!mine || !colleague || session.status === "active") return { error: fail("Questa guida non è tua.", "FORBIDDEN") };
    if (!colleague.read && !colleague.confirm) {
      const row = session.instructorId
        ? await prisma.autoscuolaInstructor.findUnique({ where: { id: session.instructorId }, select: { name: true } })
        : null;
      return {
        error: {
          success: false as const,
          message: "Questa guida non l'hai fatta tu. Vuoi modificarla lo stesso?",
          code: OTHER_INSTRUCTOR_CONFIRM_CODE,
          instructorName: row?.name ?? null,
        } as Result<never> & { instructorName: string | null },
      };
    }
    return { session, other: true, foreign };
  }
  return { session, other: false, foreign };
}

/** REG-832: una modifica «a posteriori» lascia la firma: guida non mia, o chiusa da più di 2 ore. */
const LATE_EDIT_MS = 2 * 60 * 60 * 1000;
function editStamp(ctx: RoadCtx, session: { status: string; endedAt: Date | null }, foreign: boolean, now = new Date()) {
  if (session.status === "active") return null;
  const late = now.getTime() - (session.endedAt?.getTime() ?? 0) > LATE_EDIT_MS;
  return foreign || late ? { editedByUserId: ctx.membership.userId, editedAt: now } : null;
}

/**
 * REG-832: un collega ha toccato le segnalazioni di una guida non sua. Le
 * modifiche si salvano una alla volta: l'avviso è uno solo per mezz'ora (stessa
 * guida, stesso collega). Le uscite di gruppo restano senza avviso.
 */
const ROAD_EDIT_NOTICE_GAP_MS = 30 * 60 * 1000;
async function noteColleagueRoadEdit(
  ctx: RoadCtx,
  session: { appointmentId: string; instructorId: string | null; groupLessonId: string | null },
) {
  try {
    if (!session.instructorId || session.groupLessonId) return;
    const recent = await prisma.autoscuolaAppointmentColleagueEdit.findFirst({
      where: {
        appointmentId: session.appointmentId,
        actorUserId: ctx.membership.userId,
        fields: { has: "road" },
        createdAt: { gte: new Date(Date.now() - ROAD_EDIT_NOTICE_GAP_MS) },
      },
      select: { id: true },
    });
    if (recent) return;
    const edit = await prisma.autoscuolaAppointmentColleagueEdit.create({
      data: {
        companyId: ctx.companyId,
        appointmentId: session.appointmentId,
        instructorId: session.instructorId,
        actorUserId: ctx.membership.userId,
        fields: ["road"],
      },
      select: { id: true },
    });
    // Import dinamico: `lesson-sheet-save` si porta dietro le azioni dell'agenda.
    const { scheduleColleagueEditNotice } = await import("@/lib/autoscuole/lesson-sheet-save");
    scheduleColleagueEditNotice(edit.id);
  } catch (error) {
    console.warn("[REG-832] avviso al collega non registrato", error);
  }
}

// ─── catalogo + stato per la mobile ─────────────────────────────────────────

export async function getRoadState() {
  try {
    const ctx = await roadContext();
    const base = {
      roadEnabled: ctx.roadEnabled,
      // Road libero: c'è sempre quando Road è acceso (niente impostazione a parte).
      // Il campo resta per le app 2.4.0 che lo leggono ancora.
      freeStartEnabled: ctx.roadEnabled,
      // `yard`: gli esercizi del piazzale (REG-801, gruppi moto in Birilli; `kind = "yard:<key>"`).
      catalog: { base: ROAD_BASE_MARKERS, custom: ctx.customMarkers, yard: ROAD_YARD_MARKERS },
      // REG-648: «Proponi il giro» e «Avvisi delle tappe», accesi di default.
      ...planSettings(ctx.limits),
    };
    if (!ctx.roadEnabled) return ok({ ...base, activeSession: null, eligibleLesson: null, eligibleGroupLesson: null });

    const instructorId = await ownInstructorId(ctx);
    // R4: un Road Exam avviato da me (anche da titolare senza scheda istruttore).
    let active = await prisma.roadSession.findFirst({
      where: {
        companyId: ctx.companyId,
        status: "active",
        OR: [...(instructorId ? [{ instructorId }] : []), { startedById: ctx.membership.userId }],
      },
      orderBy: { startedAt: "desc" },
      select: { ...sessionSelect, appointment: { select: appointmentSelect } },
    });
    // REG-836: scadenza passata (telefono rimasto senza rete, app riaperta dopo):
    // la guida si chiude qui, senza aspettare il job.
    if (active && (await autoEndIfDue(active, active.appointment, ctx.companyId))) active = null;
    const activeSession = active
      ? {
          ...sessionDTO(active, active.appointment.startsAt),
          lesson: await sessionLessonDTO(active, active.appointment, active.startedAt, ctx.limits, true),
        }
      : null;
    if (!instructorId) return ok({ ...base, activeSession, eligibleLesson: null, eligibleGroupLesson: null });

    const now = new Date();
    const opensFrom = new Date(now.getTime() + ROAD_ENTRY_OPENS_MIN * 60 * 1000);
    const candidates = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId: ctx.companyId,
        instructorId,
        status: { in: ROAD_ELIGIBLE_STATUSES },
        startsAt: { lte: opensFrom, gte: new Date(now.getTime() - 4 * 60 * 60 * 1000) },
        roadSession: null,
      },
      orderBy: { startsAt: "asc" },
      select: appointmentSelect,
    });
    const eligible = candidates.find((a) => isRoadEligibleLesson(a) && lessonEnd(a) > now) ?? null;

    // REG-801: la guida di gruppo di adesso (sua o da collega). Campo a parte:
    // le app che non la conoscono continuano a vedere solo le guide singole.
    const group = await findEligibleGroupLesson({
      companyId: ctx.companyId,
      instructorId,
      userId: ctx.membership.userId,
      now,
      opensMin: ROAD_ENTRY_OPENS_MIN,
    });

    return ok({
      ...base,
      activeSession,
      eligibleLesson: eligible ? lessonDTO(eligible) : null,
      eligibleGroupLesson: group
        ? {
            ...groupLessonDTO(group.row, resolveCarColor(group.row.vehicle?.color, group.row.instructor?.color)),
            // Già avviata da un collega: «Road avviata da Marco», niente seconda sessione.
            session: group.session,
          }
        : null,
    });
  } catch (error) {
    return fail(formatError(error));
  }
}

// ─── sessione: avvio / ripresa ──────────────────────────────────────────────

export async function startRoadSession(input: { appointmentId: string; plan?: unknown }) {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return fail("Reglo Road non è attivo per questa autoscuola.", "ROAD_DISABLED");
    if (typeof input?.appointmentId !== "string") return fail("Guida mancante.");

    const appointment = await prisma.autoscuolaAppointment.findFirst({
      where: { id: input.appointmentId, companyId: ctx.companyId },
      select: {
        ...appointmentSelect,
        roadSession: { select: { ...sessionSelect, instructorId: true } },
        roadLessonPlan: { select: { stops: true, minutes: true } },
      },
    });
    if (!appointment) return fail("Guida non trovata.", "NOT_FOUND");

    const instructorId = await ownInstructorId(ctx);
    if (!instructorId || appointment.instructorId !== instructorId) {
      return fail("Puoi usare Road solo sulle tue guide.", "FORBIDDEN");
    }
    if (!isRoadEligibleLesson(appointment)) {
      return fail(roadNotEligibleMessage(appointment), "NOT_ELIGIBLE");
    }

    // Ripresa (app chiusa e riaperta): stessa sessione, anche se già chiusa
    // la restituiamo così la mobile mostra il riepilogo invece di un errore.
    if (appointment.roadSession) {
      return ok({
        ...sessionDTO(appointment.roadSession, appointment.startsAt),
        lesson: liveLessonDTO(
          appointment,
          appointment.roadSession.startedAt,
          roadEarlyKeepsDuration(ctx.limits),
          appointment.roadSession,
        ),
        resumed: true,
      });
    }

    if (!ROAD_ELIGIBLE_STATUSES.includes(appointment.status)) {
      return fail("Questa guida non è più in programma.", "NOT_ELIGIBLE");
    }
    const now = new Date();
    if (now.getTime() < appointment.startsAt.getTime() - ROAD_ENTRY_OPENS_MIN * 60 * 1000) {
      return fail(`Road si apre ${ROAD_ENTRY_OPENS_MIN} minuti prima della guida.`, "TOO_EARLY");
    }

    const parsedPlan = planSettings(ctx.limits).planEnabled ? parseStoredPlan(input.plan, now) : null;
    // REG-668: con il giro acceso vince quello salvato per questa guida (anche
    // se il telefono non l'ha ancora caricato), nell'ordine dell'istruttore.
    const saved =
      parsedPlan && appointment.roadLessonPlan
        ? parseStoredPlan({ stops: appointment.roadLessonPlan.stops, minutes: appointment.roadLessonPlan.minutes }, now)
        : null;
    const plan: StoredPlan | null = saved ? { ...saved, custom: true } : (parsedPlan ?? null);

    // Un istruttore ha una sola sessione attiva: quella vecchia (guida
    // precedente dimenticata aperta) si chiude come abbandonata.
    await prisma.roadSession.updateMany({
      where: { companyId: ctx.companyId, status: "active", OR: [{ instructorId }, { startedById: ctx.membership.userId }] },
      data: { status: "abandoned", endedAt: now },
    });

    const created = await prisma.$transaction(async (tx) => {
      const s = await tx.roadSession.create({
        data: {
          companyId: ctx.companyId,
          appointmentId: appointment.id,
          instructorId,
          startedById: ctx.membership.userId,
          studentId: appointment.studentId,
          vehicleId: appointment.vehicleId,
          startedAt: now,
          // Giro scelto nel foglio di partenza; malformato o interruttore spento = senza giro.
          ...(plan ? { plan: plan as unknown as Prisma.InputJsonValue } : {}),
        },
        select: sessionSelect,
      });
      if (appointment.status === "scheduled" || appointment.status === "confirmed") {
        await tx.autoscuolaAppointment.update({ where: { id: appointment.id }, data: { status: "checked_in" } });
      }
      return s;
    });
    return ok({
      ...sessionDTO(created, appointment.startsAt),
      lesson: liveLessonDTO(appointment, created.startedAt, roadEarlyKeepsDuration(ctx.limits), created),
      resumed: false,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return startRoadSession(input); // doppio tap: la seconda chiamata riprende
    }
    return fail(formatError(error));
  }
}

// ─── punti GPS a lotti ──────────────────────────────────────────────────────

export async function appendRoadPoints(
  sessionId: string,
  input: { seq: number; points: unknown; street?: string | null; eta?: unknown },
) {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnSession(ctx, sessionId);
    if ("error" in loaded) return loaded.error!;
    const { session } = loaded;
    if (session.status !== "active") {
      // REG-691: gli ultimi punti partiti dopo «Termina» (rete ballerina) o
      // dopo un nuovo login valgono ancora per 2 h: km e giro si ricalcolano.
      const closedAt = session.endedAt?.getTime() ?? 0;
      if (!closedAt || Date.now() - closedAt > LATE_POINTS_MS) {
        return ok({ accepted: false, reason: "SESSION_CLOSED" as const });
      }
      return appendLatePoints(session, ctx.companyId, input);
    }

    const seq = Number(input?.seq);
    if (!Number.isInteger(seq) || seq < 0) return fail("Lotto non valido.");
    const sent = sanitizePoints(input?.points).slice(0, MAX_POINTS_PER_BATCH);

    // REG-836: oltre la scadenza la guida si chiude da sola. I punti fino alla
    // scadenza si salvano; se ce n'erano anche dopo la risposta è
    // `accepted: false` e il telefono spegne il GPS (lo fanno anche le app
    // vecchie). Conta l'orologio del server: un telefono con l'ora avanti non
    // chiude la guida prima.
    const deadline = await sessionAutoEnd(session);
    const due = deadline != null && Date.now() >= deadline.getTime();
    const cut = due ? splitPointsAt(sent, deadline) : { keep: sent, over: false };
    const points = cut.keep;
    const closeIfDue = async () => {
      if (!due) return;
      if (await autoCloseRoadSession(prisma, session, deadline)) await afterAutoClose(session, ctx.companyId);
    };
    const answer = (duplicate: boolean) =>
      cut.over ? ok({ accepted: false, reason: "AUTO_ENDED" as const }) : ok({ accepted: true, duplicate });
    if (!points.length) {
      await closeIfDue();
      return answer(false);
    }

    try {
      await prisma.roadPointBatch.create({
        data: { sessionId, seq, points: points as unknown as Prisma.InputJsonValue },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        await closeIfDue();
        return answer(true); // rimandato dopo un timeout
      }
      throw error;
    }

    const last = points[points.length - 1];
    const prev: RoadPoint | null =
      session.lastLat != null && session.lastLng != null && session.lastPointAt
        ? [session.lastPointAt.getTime(), session.lastLat, session.lastLng, null, null, null]
        : null;
    // Lotti arrivati in ritardo (seq vecchio): contano nei km ma non spostano
    // l'auto all'indietro. A fine guida i km si ricalcolano da zero in ordine.
    const inOrder = seq > session.lastSeq;
    const added = Math.round(trackDistanceMeters(points, inOrder ? prev : null));
    const street = typeof input?.street === "string" ? input.street.trim().slice(0, 120) : null;
    // REG-699: rientro stimato dal telefono; numeri fuori da [adesso − 5 min, adesso + 6 h] non valgono.
    const etaMs = typeof input?.eta === "number" ? input.eta : null;
    const etaOk = etaMs != null && etaMs > Date.now() - 5 * 60_000 && etaMs < Date.now() + 6 * 60 * 60_000;
    const etaPatch = input && "eta" in input ? { lastEtaAt: etaOk ? new Date(etaMs!) : null } : {};

    await prisma.roadSession.update({
      where: { id: sessionId },
      data: {
        distanceMeters: { increment: added },
        pointCount: { increment: points.length },
        ...(inOrder
          ? {
              lastSeq: seq,
              lastLat: last[1],
              lastLng: last[2],
              lastSpeed: last[3],
              lastHeading: last[4],
              lastPointAt: new Date(last[0]),
              ...(street ? { lastStreet: street } : {}),
              ...etaPatch,
            }
          : {}),
      },
    });
    await closeIfDue();
    return answer(false);
  } catch (error) {
    return fail(formatError(error));
  }
}

/** REG-836: quando la sessione attiva si chiude da sola; null = mai (esami). */
async function sessionAutoEnd(session: { appointmentId: string; mode: string; startedAt: Date; autoEndAt: Date | null }) {
  if (!roadAutoEnds(session.mode)) return null;
  const a = await prisma.autoscuolaAppointment.findUnique({
    where: { id: session.appointmentId },
    select: { startsAt: true, endsAt: true },
  });
  return a ? roadAutoEndAt(session, a) : null;
}

/**
 * REG-836: dopo una chiusura automatica fatta qui (non dal job). L'agenda NON
 * cambia orario (resta la fine prenotata) ma la guida è diventata completata:
 * va rinfrescata. Traccia pulita subito senza aggancio (lo fa il job), tappe
 * del giro e tratti delle segnalazioni come a «Termina».
 */
async function afterAutoClose(session: { id: string; mode: string; surface: string }, companyId: string) {
  await invalidateLessonAgenda(companyId).catch((e) => console.warn("[road] agenda", e));
  if (roadSurface(session.surface) === "yard") return;
  if (roadSessionMode(session.mode) === "lesson") {
    await savePlanReached(session.id, companyId).catch((e) => console.warn("[road] planReached", e));
  }
  await saveRoadCleanTrack(prisma, session.id, { snap: false }).catch((e) => console.warn("[road] cleanTrack", e));
  await saveMarkerExtents(session.id).catch((e) => console.warn("[road] markerExtents", e));
}

/** REG-836: la sessione attiva oltre la scadenza si chiude adesso. Torna `true` se non è più attiva. */
async function autoEndIfDue(
  session: { id: string; appointmentId: string; mode: string; surface: string; startedAt: Date; autoEndAt: Date | null },
  appointment: { startsAt: Date; endsAt: Date | null },
  companyId: string,
) {
  if (!roadAutoEnds(session.mode)) return false;
  const deadline = roadAutoEndAt(session, appointment);
  if (Date.now() < deadline.getTime()) return false;
  if (await autoCloseRoadSession(prisma, session, deadline)) await afterAutoClose(session, companyId);
  return true;
}

/**
 * REG-836 «Continua 15 min»: sposta di 15 minuti l'ora in cui la guida si
 * chiude da sola. L'app manda `from`, la scadenza che mostrava: se è già
 * cambiata non si sposta due volte (senza `from`: solo negli ultimi 20 minuti).
 * A scadenza passata la guida è chiusa.
 */
export async function extendRoadSession(sessionId: string, input: { from?: unknown } = {}) {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnSession(ctx, sessionId);
    if ("error" in loaded) return loaded.error!;
    const { session } = loaded;
    if (session.status !== "active") return fail("La guida è chiusa.", "SESSION_CLOSED");
    const current = await sessionAutoEnd(session);
    if (!current) return fail("Road Exam non si chiude da solo.", "EXAM_MODE");
    // `from` = la scadenza che l'app mostrava al tocco: una richiesta ripetuta non la sposta due volte.
    const fromMs = typeof input?.from === "string" ? Date.parse(input.from) : NaN;
    const next = extendRoadAutoEnd(current, new Date(), Number.isFinite(fromMs) ? new Date(fromMs) : null);
    if (next.outcome === "closed") {
      if (await autoCloseRoadSession(prisma, session, current)) await afterAutoClose(session, ctx.companyId);
      return fail("La guida è chiusa.", "SESSION_CLOSED");
    }
    if (next.outcome === "extended") {
      // Solo se è ancora attiva: una chiusura arrivata nel frattempo vince.
      const won = await prisma.roadSession.updateMany({
        where: { id: sessionId, status: "active" },
        data: { autoEndAt: next.autoEndAt },
      });
      if (!won.count) return fail("La guida è chiusa.", "SESSION_CLOSED");
    }
    return ok({ roadAutoEndAt: next.autoEndAt.toISOString(), extended: next.outcome === "extended" });
  } catch (error) {
    return fail(formatError(error));
  }
}

/** REG-691: per quanto tempo dopo la chiusura si accettano ancora punti (stesso limite delle segnalazioni). */
const LATE_POINTS_MS = 2 * 60 * 60 * 1000;

/**
 * Lotto arrivato dopo la chiusura: si salva (idempotente su `seq`) e si
 * ricalcolano km, punti e tappe raggiunte su tutto il percorso. La traccia
 * pulita si rifà subito senza Google (REG-713: i km restano quelli puliti) e il
 * job la aggancia al giro dopo. Per una guida abbandonata la fine segue
 * l'ultimo punto arrivato.
 */
async function appendLatePoints(
  session: {
    id: string;
    appointmentId: string;
    mode: string;
    status: string;
    startedAt: Date;
    endedAt: Date | null;
    lastPointAt: Date | null;
    autoEndAt: Date | null;
    autoClosed: boolean;
  },
  companyId: string,
  input: { seq: number; points: unknown },
) {
  const seq = Number(input?.seq);
  if (!Number.isInteger(seq) || seq < 0) return fail("Lotto non valido.");
  const sent = sanitizePoints(input?.points).slice(0, MAX_POINTS_PER_BATCH);
  // REG-836: una guida chiusa da sola o abbandonata non si allunga più coi punti
  // del rientro (prima la fine seguiva l'ultimo punto e la finestra delle 2 ore
  // scorreva in avanti: il GPS non si spegneva mai). I punti oltre il limite
  // si scartano e la risposta `accepted: false` spegne il GPS del telefono.
  const cutoff = await latePointsCutoff(session);
  const cut = cutoff ? splitPointsAt(sent, cutoff) : { keep: sent, over: false };
  const points = cut.keep;
  const closed = () => ok({ accepted: false, reason: "SESSION_CLOSED" as const });
  if (!points.length) return cut.over ? closed() : ok({ accepted: true, duplicate: false });
  try {
    await prisma.roadPointBatch.create({
      data: { sessionId: session.id, seq, points: points as unknown as Prisma.InputJsonValue },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return cut.over ? closed() : ok({ accepted: true, duplicate: true });
    }
    throw error;
  }
  const track = await loadTrack(session.id);
  const last = track[track.length - 1];
  const lastAt = last ? new Date(last[0]) : null;
  const extend = session.status === "abandoned" && lastAt && session.endedAt && lastAt > session.endedAt;
  const lessonStartsAt = extend
    ? (await prisma.roadSession.findUnique({ where: { id: session.id }, select: { appointment: { select: { startsAt: true } } } }))
        ?.appointment?.startsAt
    : null;
  await prisma.roadSession.update({
    where: { id: session.id },
    data: {
      pointCount: track.length,
      ...(last && lastAt && (!session.lastPointAt || lastAt > session.lastPointAt)
        ? { lastLat: last[1], lastLng: last[2], lastPointAt: lastAt }
        : {}),
      ...(extend ? { endedAt: lastAt, durationSec: drivingSeconds(session.startedAt, lastAt, lessonStartsAt) } : {}),
    },
  });
  await saveRoadCleanTrack(prisma, session.id, { snap: false });
  if (session.status === "completed") {
    await savePlanReached(session.id, companyId).catch((e) => console.warn("[road] planReached (late)", e));
  }
  return cut.over ? closed() : ok({ accepted: true, duplicate: false, late: true });
}

/** Chiusura a fine + 30 min degli esami (`ROAD_ORPHAN_AFTER_MIN` del job). */
const ORPHAN_AFTER_MS = ROAD_ORPHAN_AFTER_MIN * 60 * 1000;

/**
 * REG-836: fino a che ora valgono i punti arrivati dopo la chiusura.
 * - chiusa da sola: fino alla sua fine (la scadenza);
 * - abbandonata: fino a quando si sarebbe chiusa da sola (o, per gli esami, a
 *   fine + 30 min), mai prima della fine già registrata;
 * - chiusa con «Termina»: nessun limite (il GPS è già spento, REG-691).
 */
async function latePointsCutoff(session: {
  appointmentId: string;
  mode: string;
  status: string;
  startedAt: Date;
  endedAt: Date | null;
  autoEndAt: Date | null;
  autoClosed: boolean;
}): Promise<Date | null> {
  if (session.autoClosed) return session.endedAt;
  if (session.status !== "abandoned") return null;
  const a = await prisma.autoscuolaAppointment.findUnique({
    where: { id: session.appointmentId },
    select: { startsAt: true, endsAt: true },
  });
  if (!a) return session.endedAt;
  const horizon = roadAutoEnds(session.mode)
    ? roadAutoEndAt(session, a).getTime()
    : lessonEnd(a).getTime() + ORPHAN_AFTER_MS;
  return new Date(Math.max(horizon, session.endedAt?.getTime() ?? 0));
}

// ─── segnalazioni ───────────────────────────────────────────────────────────

/**
 * REG-834: la via di un punto dalle segnalazioni dell'autoscuola lì attorno
 * (entro `NEAR_M`), cioè quella che il telefono aveva preso sul posto. Niente
 * chiamate esterne: una query sul DB.
 */
async function markerStreetAround(companyId: string, lat: number, lng: number) {
  const dLat = (NEAR_M * 1.5) / 111_320;
  const dLng = dLat / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const rows = await prisma.roadMarker.findMany({
    where: {
      companyId,
      street: { not: null },
      lat: { gte: lat - dLat, lte: lat + dLat },
      lng: { gte: lng - dLng, lte: lng + dLng },
    },
    select: { lat: true, lng: true, street: true },
    take: 50,
  });
  return streetFromMarkers(rows, { lat, lng });
}

/**
 * REG-834: la via sotto il mirino di «Aggiungi segnalazione» (web), quando
 * le segnalazioni della guida non la danno già (lo guarda il browser): prima
 * le segnalazioni dell'autoscuola lì attorno, poi Places (`streetAt`, stessa
 * cache del salvataggio).
 */
export async function getRoadStreetAt(lat: unknown, lng: unknown) {
  try {
    const ctx = await roadContext();
    if (isStudent(ctx.membership.autoscuolaRole) && ctx.membership.role !== "admin") {
      return fail("Non autorizzato.", "FORBIDDEN");
    }
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180) {
      return fail("Posizione non valida.");
    }
    return ok({ street: (await markerStreetAround(ctx.companyId, la, ln)) ?? (await streetAt(la, ln)) });
  } catch (error) {
    return fail(formatError(error));
  }
}

export async function addRoadMarker(
  sessionId: string,
  input: {
    clientId: string;
    kind: string;
    label?: string | null;
    note?: string | null;
    lat: number;
    lng: number;
    street?: string | null;
    /** "good" | "bad"; assente = neutra (client vecchi). */
    sentiment?: string | null;
    /** R7: lunghezza del tratto (50 | 100 | 200); assente/null = punto. */
    extentM?: number | null;
    /** REG-801: l'allievo della segnalazione; obbligatorio nelle guide di gruppo. */
    studentId?: string | null;
    recordedAt?: string;
    /** REG-832: aggiunta a mano a guida finita (mirino sulla mappa), senza limite di tempo. */
    manual?: boolean;
    /** REG-832: conferma dell'avviso «Guida di <nome>» (guida di un collega). */
    confirmOtherInstructor?: boolean;
  },
) {
  try {
    const ctx = await roadContext();
    const manual = input?.manual === true;
    const loaded = await loadOwnSession(ctx, sessionId, manual ? { confirm: input?.confirmOtherInstructor === true } : undefined);
    if ("error" in loaded) return loaded.error!;
    const { session } = loaded;
    // R4: Road Exam registra solo il tracciato.
    if (roadSessionMode(session.mode) === "exam") return fail("In Road Exam non si fanno segnalazioni.", "EXAM_MODE");
    // Una segnalazione in coda offline può arrivare dopo «Termina guida»:
    // la accettiamo fino a 2 ore dopo la chiusura. Quella aggiunta a mano
    // (REG-832) vale sempre, ma solo a guida finita.
    const closed = session.status !== "active";
    if (closed && !manual) {
      const closedAt = session.endedAt?.getTime() ?? 0;
      if (Date.now() - closedAt > 2 * 60 * 60 * 1000) return fail("La guida è chiusa.", "SESSION_CLOSED");
    }
    const clientId = typeof input?.clientId === "string" ? input.clientId.trim().slice(0, 64) : "";
    if (!clientId) return fail("Segnalazione non valida.");
    const kind = typeof input?.kind === "string" ? input.kind.trim() : "";
    const label = resolveMarkerLabel(kind, ctx.customMarkers, input?.label);
    if (!label) return fail("Tipo di segnalazione sconosciuto.");
    let recordedAt = input?.recordedAt ? new Date(input.recordedAt) : new Date();

    const existing = await prisma.roadMarker.findUnique({ where: { clientId }, select: markerSelect });
    if (existing) return ok(markerDTO(existing, await markerEditNames(ctx.companyId, [existing])));

    const target = await markerTarget(session, { studentId: input?.studentId, kind });
    if ("error" in target) return target.error;
    let lat = Number(input?.lat);
    let lng = Number(input?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      if (!target.yard) return fail("Posizione non valida.");
      ({ lat, lng } = await yardPosition(ctx.companyId, session.groupLessonId));
    }
    // REG-832: aggiunta a guida finita. L'ora è quella del passaggio più vicino
    // sul percorso (ripasso e tratti si ordinano per ora); senza percorso con
    // le ore vale la fine della guida.
    const now = new Date();
    if (manual && closed) {
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail("Posizione non valida.");
      const path = target.yard ? [] : (await readCleanTrack(sessionId, session.status)).path;
      const at = passageTimeMs(path, lat, lng);
      recordedAt = at != null ? new Date(at) : session.endedAt ?? now;
    }
    // Aggiunta a mano senza via (web): la cerca il server, come per «Sposta».
    let street = typeof input?.street === "string" ? input.street.trim().slice(0, 120) || null : null;
    if (manual && closed && !street && !target.yard) {
      street = (await markerStreetAround(ctx.companyId, lat, lng)) ?? (await streetAt(lat, lng));
    }
    const stamp = manual && closed ? editStamp(ctx, session, loaded.foreign, now) : null;

    const marker = await prisma.roadMarker.create({
      data: {
        sessionId,
        companyId: ctx.companyId,
        clientId,
        kind,
        label,
        note: typeof input?.note === "string" && input.note.trim() ? input.note.trim().slice(0, 500) : null,
        lat,
        lng,
        street,
        sentiment: normalizeSentiment(input?.sentiment),
        // In piazzale non c'è una strada percorsa: niente «zona».
        extentM: target.yard ? null : normalizeExtentM(input?.extentM),
        studentId: target.studentId,
        recordedAt: Number.isNaN(recordedAt.getTime()) ? new Date() : recordedAt,
        // `createdAt` = `editedAt`: è così che si riconosce «Aggiunta da …».
        ...(stamp ? { ...stamp, createdAt: now } : {}),
      },
      select: markerSelect,
    });
    invalidateRoadHotspots(ctx.companyId);
    if (loaded.other) await noteColleagueRoadEdit(ctx, session);
    const names = await markerEditNames(ctx.companyId, [marker]);
    // R7: zona arrivata dalla coda offline a guida già finita: il tratto subito.
    if (marker.extentM != null && session.status !== "active") {
      await saveMarkerExtents(sessionId, marker.id).catch((e) => console.warn("[road] markerExtents", e));
      const fresh = await prisma.roadMarker.findUnique({ where: { id: marker.id }, select: markerSelect });
      if (fresh) return ok(markerDTO(fresh, names));
    }
    return ok(markerDTO(marker, names));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const again = await prisma.roadMarker.findUnique({ where: { clientId: input.clientId }, select: markerSelect });
      if (again) return ok(markerDTO(again));
    }
    return fail(formatError(error));
  }
}

/** «Annulla» dopo una segnalazione: si cancella per id o per clientId. */
export async function removeRoadMarker(
  sessionId: string,
  markerIdOrClientId: string,
  opts?: { confirmOtherInstructor?: boolean },
) {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnSession(ctx, sessionId, { confirm: opts?.confirmOtherInstructor === true });
    if ("error" in loaded) return loaded.error!;
    const isUuid = /^[0-9a-f-]{36}$/i.test(markerIdOrClientId);
    const { count } = await prisma.roadMarker.deleteMany({
      where: {
        sessionId,
        OR: [{ clientId: markerIdOrClientId }, ...(isUuid ? [{ id: markerIdOrClientId }] : [])],
      },
    });
    if (count) invalidateRoadHotspots(ctx.companyId);
    if (count && loaded.other) await noteColleagueRoadEdit(ctx, loaded.session);
    return ok({ removed: true });
  } catch (error) {
    return fail(formatError(error));
  }
}

/**
 * REG-696: correggere una segnalazione (anche dopo i 5 s dell'«Annulla»):
 * giudizio («fatto bene» / «da migliorare») e posizione (il «qui / 10 s fa»
 * del toast). Per id o clientId.
 *
 * Road novembre R3/R7 (Tiziano 10/11/2026): istruttore della guida e titolare
 * la modificano **sempre**, senza limite di tempo (prima: 2 h dopo la
 * chiusura), anche dal web. Si cambiano anche tipo (`kind`, l'etichetta si
 * ricalcola), punto/zona (`extentM`, R7) e, se la posizione cambia, la
 * via: quella mandata dall'app o, dal web, quella trovata con Places.
 */
export async function updateRoadMarker(
  sessionId: string,
  markerIdOrClientId: string,
  input: {
    sentiment?: string | null;
    lat?: number;
    lng?: number;
    street?: string | null;
    recordedAt?: string;
    note?: string | null;
    kind?: string;
    /** R7: 50 | 100 | 200, null = torna punto. */
    extentM?: number | null;
    /** REG-801: guide di gruppo, la segnalazione passa a un altro partecipante. */
    studentId?: string;
    /** REG-832: conferma dell'avviso «Guida di <nome>» (guida di un collega). */
    confirmOtherInstructor?: boolean;
  },
) {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnSession(ctx, sessionId, { confirm: input?.confirmOtherInstructor === true });
    if ("error" in loaded) return loaded.error!;
    const data: Prisma.RoadMarkerUpdateInput = {};
    if (input?.studentId != null && roadSessionMode(loaded.session.mode) === "group") {
      const part = await prisma.roadSessionParticipant.findFirst({
        where: { sessionId, studentId: String(input.studentId) },
        select: { studentId: true },
      });
      if (!part) return fail("Questo allievo non è presente in questa guida.", "NOT_PRESENT");
      data.studentId = part.studentId;
    }
    if (input && "sentiment" in input) data.sentiment = normalizeSentiment(input.sentiment);
    if (input && "note" in input) {
      data.note = typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, 500) : null;
    }
    if (input?.kind != null) {
      const kind = typeof input.kind === "string" ? input.kind.trim() : "";
      const label = resolveMarkerLabel(kind, ctx.customMarkers, null);
      const yard = roadSurface(loaded.session.surface) === "yard";
      if (!label || (yard ? !isYardKind(kind) && !kind.startsWith("custom:") : isYardKind(kind))) {
        return fail("Tipo di segnalazione sconosciuto.");
      }
      data.kind = kind;
      data.label = label;
    }
    if (input && "extentM" in input) {
      data.extentM = normalizeExtentM(input.extentM);
      data.extent = Prisma.DbNull;
    }
    let moved: { lat: number; lng: number } | null = null;
    if (input?.lat != null || input?.lng != null) {
      const lat = Number(input.lat);
      const lng = Number(input.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return fail("Posizione non valida.");
      }
      data.lat = lat;
      data.lng = lng;
      moved = { lat, lng };
    }
    if (input?.recordedAt) {
      const at = new Date(input.recordedAt);
      if (!Number.isNaN(at.getTime())) data.recordedAt = at;
    }
    const isUuid = /^[0-9a-f-]{36}$/i.test(markerIdOrClientId);
    const marker = await prisma.roadMarker.findFirst({
      where: { sessionId, OR: [{ clientId: markerIdOrClientId }, ...(isUuid ? [{ id: markerIdOrClientId }] : [])] },
      select: { id: true, lat: true, lng: true },
    });
    if (!marker) return fail("Segnalazione non trovata.", "NOT_FOUND");
    if (moved && (moved.lat !== marker.lat || moved.lng !== marker.lng)) {
      if (typeof input?.street === "string") {
        data.street = input.street.trim().slice(0, 120) || null;
      } else if (input?.recordedAt == null) {
        // Spostata a mano (mirino o web), non il «qui / 10 s fa» del toast.
        data.street = await streetAt(moved.lat, moved.lng);
      }
    }
    // Posizione cambiata: il tratto va ricalcolato (a guida finita, qui sotto).
    if (data.lat != null) data.extent = Prisma.DbNull;
    // REG-832: la firma di chi modifica a guida finita (solo se cambia qualcosa).
    const stamp = Object.keys(data).length ? editStamp(ctx, loaded.session, loaded.foreign) : null;
    if (stamp) Object.assign(data, stamp);
    let updated = await prisma.roadMarker.update({ where: { id: marker.id }, data, select: markerSelect });
    if (updated.extentM != null && updated.extent == null && loaded.session.status !== "active") {
      await saveMarkerExtents(sessionId, marker.id);
      updated = (await prisma.roadMarker.findUnique({ where: { id: marker.id }, select: markerSelect })) ?? updated;
    }
    if (data.lat != null || data.kind != null || data.sentiment !== undefined || "extentM" in data || data.studentId != null) {
      invalidateRoadHotspots(ctx.companyId);
    }
    if (loaded.other && Object.keys(data).length) await noteColleagueRoadEdit(ctx, loaded.session);
    return ok(markerDTO(updated, await markerEditNames(ctx.companyId, [updated])));
  } catch (error) {
    return fail(formatError(error));
  }
}

// ─── ripasso sui punti critici (REG-677) ────────────────────────────────────

/**
 * Passando su un punto critico dell'allievo l'istruttore tocca «Meglio» o «No».
 * Come le segnalazioni: idempotente su clientId (coda offline), accettato fino
 * a 2 ore dopo la chiusura; l'allievo è quello della sessione. Il punto si
 * copia (chiave, tipo, nome, centro): il ripasso si riaggancia al punto per
 * tipo e distanza in `buildStudentHotspots`.
 */
export async function addRoadHotspotCheck(
  sessionId: string,
  input: {
    clientId: string;
    hotspotKey: string;
    kind: string;
    label?: string | null;
    lat: number;
    lng: number;
    outcome: string;
    recordedAt?: string;
  },
) {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnSession(ctx, sessionId);
    if ("error" in loaded) return loaded.error!;
    const { session } = loaded;
    if (roadSessionMode(session.mode) === "exam") return fail("In Road Exam non si fanno ripassi.", "EXAM_MODE");
    // REG-801: nei gruppi niente giro né avvisi dei punti critici (prima versione), quindi niente ripassi.
    if (roadSessionMode(session.mode) === "group") return fail("Nelle guide di gruppo non si fanno ripassi.", "GROUP_MODE");
    if (session.status !== "active") {
      const closedAt = session.endedAt?.getTime() ?? 0;
      if (Date.now() - closedAt > 2 * 60 * 60 * 1000) return fail("La guida è chiusa.", "SESSION_CLOSED");
    }
    const clientId = typeof input?.clientId === "string" ? input.clientId.trim().slice(0, 64) : "";
    if (!clientId) return fail("Ripasso non valido.", "INVALID");
    const hotspotKey = typeof input?.hotspotKey === "string" ? input.hotspotKey.trim().slice(0, 160) : "";
    if (!hotspotKey) return fail("Punto critico mancante.", "INVALID");
    const outcome = input?.outcome;
    if (outcome !== "better" && outcome !== "worse") return fail("Esito non valido.", "INVALID");
    const lat = Number(input?.lat);
    const lng = Number(input?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return fail("Posizione non valida.", "INVALID");
    }
    const kind = typeof input?.kind === "string" ? input.kind.trim() : "";
    const label = resolveMarkerLabel(kind, ctx.customMarkers, input?.label);
    if (!label) return fail("Tipo di segnalazione sconosciuto.", "INVALID");
    const recordedAt = input?.recordedAt ? new Date(input.recordedAt) : new Date();

    const existing = await prisma.roadHotspotCheck.findUnique({ where: { clientId }, select: hotspotCheckSelect });
    if (existing) return ok({ id: existing.id, clientId: existing.clientId });

    const check = await prisma.roadHotspotCheck.create({
      data: {
        companyId: ctx.companyId,
        sessionId,
        studentId: session.studentId,
        clientId,
        hotspotKey,
        kind,
        label,
        lat,
        lng,
        outcome,
        recordedAt: Number.isNaN(recordedAt.getTime()) ? new Date() : recordedAt,
      },
      select: { id: true, clientId: true },
    });
    return ok(check);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const again = await prisma.roadHotspotCheck.findUnique({
        where: { clientId: String(input.clientId).trim().slice(0, 64) },
        select: { id: true, clientId: true },
      });
      if (again) return ok(again);
    }
    return fail(formatError(error));
  }
}

/** «Annulla» dopo un ripasso: si cancella per id o per clientId. */
export async function removeRoadHotspotCheck(sessionId: string, checkIdOrClientId: string) {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnSession(ctx, sessionId);
    if ("error" in loaded) return loaded.error!;
    const isUuid = /^[0-9a-f-]{36}$/i.test(checkIdOrClientId);
    await prisma.roadHotspotCheck.deleteMany({
      where: {
        sessionId,
        OR: [{ clientId: checkIdOrClientId }, ...(isUuid ? [{ id: checkIdOrClientId }] : [])],
      },
    });
    return ok({ removed: true });
  } catch (error) {
    return fail(formatError(error));
  }
}

// ─── fine guida ─────────────────────────────────────────────────────────────

const loadTrack = (sessionId: string) => loadRoadTrack(prisma, sessionId);

/**
 * «Termina guida». REG-714: `endedAt` = l'ora del tocco sul telefono, anche
 * quando la chiusura arriva dopo dalla coda offline (la guida intanto può
 * essere stata chiusa come abbandonata dal job: torna completata con l'ora del
 * telefono). Già completata = si restituisce il dettaglio (idempotente).
 */
export async function endRoadSession(sessionId: string, input: { endedAt?: unknown; auto?: unknown } = {}) {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnSession(ctx, sessionId);
    if ("error" in loaded) return loaded.error!;
    const { session } = loaded;

    // REG-836: il telefono ha chiuso da solo alla scadenza (`auto`). Vale come la
    // chiusura automatica del server: completata, agenda sulla fine prenotata.
    // Già chiusa (dal lotto di punti, dal job) = si restituisce il dettaglio.
    if (input.auto === true && roadAutoEnds(session.mode)) {
      if (session.status === "active") {
        const deadline = (await sessionAutoEnd(session)) ?? new Date();
        const told = resolveEndedAt(input.endedAt, session.startedAt);
        const endedAt = told < deadline ? told : deadline;
        if (await autoCloseRoadSession(prisma, session, endedAt)) await afterAutoClose(session, ctx.companyId);
      }
      return getRoadSessionDetail(sessionId);
    }

    // «Termina» toccato davvero (anche arrivato dopo dalla coda offline) vince
    // su una chiusura automatica o da abbandonata: la guida torna chiusa a mano,
    // con l'ora del telefono, mai oltre la fine già registrata dalla scadenza.
    const reclose = session.autoClosed && session.status === "completed" && input.endedAt != null;
    const queuedClose = (session.status === "abandoned" || reclose) && input.endedAt != null;
    const manualEnd = () => {
      const told = resolveEndedAt(input.endedAt, session.startedAt);
      return reclose && session.endedAt && told > session.endedAt ? session.endedAt : told;
    };
    if (reclose) await prisma.roadSession.update({ where: { id: sessionId }, data: { autoClosed: false } });
    // R4: Road Exam non tocca l'agenda (niente «completata», niente orari): chiude,
    // pulisce la traccia e la salva come percorso d'esame dei suoi esaminatori.
    if (roadSessionMode(session.mode) === "exam" && (session.status === "active" || queuedClose)) {
      const endedAt = manualEnd();
      await finalizeRoadSession(prisma, sessionId, "completed", endedAt);
      await saveRoadCleanTrack(prisma, sessionId).catch((e) => console.warn("[road] cleanTrack", e));
      await saveExamRouteFromSession(sessionId, ctx.companyId, ctx.membership.userId).catch((e) =>
        console.warn("[road] examRoute", e),
      );
      return getRoadSessionDetail(sessionId);
    }
    // REG-801: uscita di gruppo. Tutti i presenti completati, turni chiusi,
    // contenitore e posti sull'orario reale. In piazzale niente traccia.
    if (roadSessionMode(session.mode) === "group" && (session.status === "active" || queuedClose)) {
      const endedAt = manualEnd();
      await finalizeRoadSession(prisma, sessionId, "completed", endedAt);
      await finishGroupSession(prisma, sessionId, endedAt, ROAD_ELIGIBLE_STATUSES);
      if (session.groupLessonId) {
        await alignGroupLessonToRoad(prisma, {
          groupLessonId: session.groupLessonId,
          anchorAppointmentId: session.appointmentId,
          endedAt,
          startedAt: session.startedAt,
          keepDuration: roadEarlyKeepsDuration(ctx.limits),
        });
      }
      // I posti cambiano stato comunque: l'agenda va sempre rinfrescata.
      await invalidateLessonAgenda(ctx.companyId);
      if (roadSurface(session.surface) !== "yard") {
        await saveRoadCleanTrack(prisma, sessionId).catch((e) => console.warn("[road] cleanTrack", e));
        await saveMarkerExtents(sessionId).catch((e) => console.warn("[road] markerExtents", e));
      }
      return getRoadSessionDetail(sessionId);
    }
    if (session.status === "active" || queuedClose) {
      const endedAt = manualEnd();
      await finalizeRoadSession(prisma, sessionId, "completed", endedAt);
      // Decisione di prodotto: «Termina guida» = guida completata subito.
      await prisma.autoscuolaAppointment.updateMany({
        where: { id: session.appointmentId, status: { in: ROAD_ELIGIBLE_STATUSES } },
        data: { status: "completed" },
      });
      // REG-723: l'agenda segue l'orario reale (libere e prenotate), pausa compresa.
      // Segnalazione Ricca: partita in anticipo = anche l'inizio si sposta.
      // Ricca 07/11: con «Mantieni la durata prenotata» l'anticipo non accorcia la guida.
      if (await alignLessonEndToRoad(prisma, session.appointmentId, endedAt, session.startedAt, roadEarlyKeepsDuration(ctx.limits))) {
        await invalidateLessonAgenda(ctx.companyId);
      }
      await savePlanReached(sessionId, ctx.companyId).catch((e) => console.warn("[road] planReached", e));
      // REG-665 / REG-713: traccia pulita e sulle strade, una volta sola, con i
      // suoi km (li legge il riepilogo qui sotto). Google giù = la riprova il job.
      await saveRoadCleanTrack(prisma, sessionId).catch((e) => console.warn("[road] cleanTrack", e));
      // R7: i tratti delle segnalazioni «zona» sulla traccia pulita.
      await saveMarkerExtents(sessionId).catch((e) => console.warn("[road] markerExtents", e));
    }
    return getRoadSessionDetail(sessionId);
  } catch (error) {
    return fail(formatError(error));
  }
}

/** REG-648: a fine guida, quali tappe del giro il tracciato ha toccato. */
async function savePlanReached(sessionId: string, companyId: string) {
  const s = await prisma.roadSession.findUnique({ where: { id: sessionId }, select: { plan: true } });
  const plan = parseStoredPlan(s?.plan);
  if (!plan) return;
  const examIds = plan.stops.map((x) => x.examRouteId).filter((x): x is string => !!x);
  const [track, routes] = await Promise.all([
    loadTrack(sessionId),
    examIds.length
      ? prisma.roadExamRoute.findMany({ where: { companyId, id: { in: examIds } }, select: { id: true, path: true } })
      : Promise.resolve([]),
  ]);
  const examPaths = new Map(routes.map((r) => [r.id, (Array.isArray(r.path) ? r.path : []) as LatLng[]]));
  const reached = computePlanReached(plan.stops, track.map((p) => [p[1], p[2]] as LatLng), examPaths);
  await prisma.roadSession.update({
    where: { id: sessionId },
    data: { planReached: reached as unknown as Prisma.InputJsonValue },
  });
}

const invalidateLessonAgenda = (companyId: string) =>
  invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] });

// ─── lettura: dettaglio, traccia, allievo ───────────────────────────────────

/** Pagellino della guida (sola lettura, per riepilogo e dettaglio web). */
async function evaluationSummary(appointmentId: string) {
  const rows = await prisma.autoscuolaAppointmentEvaluation.findMany({
    where: { appointmentId },
    orderBy: { item: { position: "asc" } },
    select: { score: true, notApplicable: true, updatedAt: true, item: { select: { label: true, scaleMax: true } } },
  });
  if (!rows.length) return null;
  return {
    items: rows.map((r) => ({ label: r.item.label, scaleMax: r.item.scaleMax, score: r.score, notApplicable: r.notApplicable })),
    updatedAt: rows.reduce((m, r) => (r.updatedAt > m ? r.updatedAt : m), rows[0].updatedAt).toISOString(),
  };
}

async function buildDetail(sessionId: string, companyId: string) {
  const s = await prisma.roadSession.findFirst({
    where: { id: sessionId, companyId },
    select: {
      ...sessionSelect,
      appointment: { select: appointmentSelect },
      markers: { orderBy: { recordedAt: "asc" }, select: markerSelect },
      hotspotChecks: { orderBy: { recordedAt: "asc" }, select: hotspotCheckSelect },
    },
  });
  if (!s) return null;
  const clean = await readCleanTrack(sessionId, s.status);
  const editNames = await markerEditNames(companyId, s.markers);
  // REG-801: in un'uscita di gruppo, chi c'era (e chi no) e i turni al volante.
  const roster =
    roadSessionMode(s.mode) === "group" && s.groupLessonId ? await loadGroupRoster(sessionId, s.groupLessonId) : null;
  return {
    // REG-713: i km sono quelli salvati sulla sessione (gli stessi di storico e liste).
    ...sessionDTO(s, s.appointment.startsAt),
    lesson: {
      ...(await sessionLessonDTO(s, s.appointment, s.startedAt, {}, false)),
      // REG-836: le uscite di gruppo partono con questo dettaglio: a guida in
      // corso porta l'ora in cui si chiude da sola.
      ...(s.status === "active" && roadAutoEnds(s.mode)
        ? { roadAutoEndAt: roadAutoEndAt(s, s.appointment).toISOString() }
        : {}),
    },
    ...(roster ? { participants: roster.participants, turns: roster.turns } : {}),
    // R7: guida finita senza tratto salvato (chiusa dal job, segnalazione in coda
    // arrivata dopo): il tratto si ricava al volo dalla traccia, senza scrivere.
    markers: s.markers.map((m) => {
      const dto = markerDTO(m, editNames);
      if (dto.extentM && !dto.extent && s.status !== "active") {
        return { ...dto, extent: markerExtent(clean.path, { lat: m.lat, lng: m.lng, recordedAtMs: m.recordedAt.getTime(), extentM: dto.extentM }) };
      }
      return dto;
    }),
    // REG-677: i ripassi «Meglio / No» sui punti critici dell'allievo in questa guida.
    hotspotChecks: s.hotspotChecks.map(hotspotCheckDTO),
    // Per la mappa bastano [lat, lng]; il tempo serve a disegnare il "fatto fin qui".
    // REG-665: traccia pulita (e sulle strade a guida finita) + soste ≥ 5 min.
    track: clean.path,
    stops: clean.stops,
  };
}

/**
 * REG-665 / REG-713: la traccia pulita da mostrare. Solo lettura: niente
 * scritture né Google. Guida finita = quella salvata (a «Termina guida» o dal
 * job); se non c'è ancora, o la guida è in corso, pulita al volo e basta.
 */
async function readCleanTrack(sessionId: string, status: string): Promise<CleanTrack> {
  if (status !== "active") {
    const row = await prisma.roadSession.findUnique({ where: { id: sessionId }, select: { cleanTrack: true } });
    const stored = storedCleanTrack(row?.cleanTrack);
    if (stored) return stored;
  }
  return buildCleanTrack(await loadTrack(sessionId), { snap: false });
}

/**
 * Miniature per le liste: dalla traccia salvata (solo il campo `thumb`, senza
 * leggere tutto il percorso); per le sessioni senza, pulita al volo e senza
 * Google (la versione agganciata arriva alla prima apertura del dettaglio).
 */
async function sessionThumbs(ids: string[]): Promise<Map<string, Array<[number, number]>>> {
  const out = new Map<string, Array<[number, number]>>();
  if (!ids.length) return out;
  const rows = await prisma.$queryRaw<Array<{ id: string; thumb: Array<[number, number]> | null }>>`
    SELECT id::text AS id, "cleanTrack"->'thumb' AS thumb FROM "RoadSession"
    WHERE id = ANY(${ids}::uuid[]) AND ("cleanTrack"->>'v')::int = ${CLEAN_TRACK_VERSION}`;
  for (const r of rows) if (Array.isArray(r.thumb)) out.set(r.id, r.thumb);
  await Promise.all(
    ids
      .filter((id) => !out.has(id))
      .map(async (id) => out.set(id, thumbPath(cleanTrackPoints(await loadTrack(id)).path))),
  );
  return out;
}

export async function getRoadSessionDetail(sessionId: string) {
  try {
    const ctx = await roadContext();
    let otherInstructor = false;
    if (!canSeeAll(ctx)) {
      // REG-832: a guida finita anche quella di un collega (in sola lettura qui).
      const loaded = await loadOwnSession(ctx, sessionId, { read: true });
      if ("error" in loaded) return loaded.error!;
      otherInstructor = loaded.other;
    }
    const detail = await buildDetail(sessionId, ctx.companyId);
    if (!detail) return fail("Sessione Road non trovata.", "NOT_FOUND");
    // REG-834: come per l'app (`getRoadForAppointment`). `allowed` = si possono
    // aggiungere segnalazioni (guida singola finita, non Road Exam);
    // `otherInstructor` = prima di toccarle serve l'avviso «Guida di <nome>».
    const edit = { allowed: detail.status !== "active" && detail.mode === "lesson", otherInstructor };
    // REG-801: nei gruppi il pagellino è per allievo (sul suo posto), non della sessione.
    if (detail.mode === "group") return ok({ ...(await withParticipantEvaluations(detail)), evaluation: null, edit });
    return ok({ ...detail, evaluation: await evaluationSummary(detail.appointmentId), edit });
  } catch (error) {
    return fail(formatError(error));
  }
}

type Detail = NonNullable<Awaited<ReturnType<typeof buildDetail>>>;

/** REG-801: il pagellino di ogni partecipante, letto dal suo posto. */
async function withParticipantEvaluations<T extends Detail>(detail: T) {
  if (!detail.participants) return detail;
  const participants = await Promise.all(
    detail.participants.map(async (p) => ({ ...p, evaluation: await evaluationSummary(p.appointmentId) })),
  );
  return { ...detail, participants };
}

/**
 * REG-801: il resoconto di UN allievo dentro un'uscita di gruppo (decisione 2 di
 * Tiziano): le sue segnalazioni e, in auto, solo i tratti in cui guidava lui; in
 * moto su strada la traccia dell'uscita finché c'era; in piazzale niente traccia.
 * Degli altri non resta niente: né nomi, né segnalazioni, né turni.
 * `track` = i suoi tratti uno dopo l'altro; `segments` = gli stessi, separati
 * (da disegnare staccati).
 */
function studentDetail(detail: Detail, studentId: string) {
  const me = detail.participants?.find((p) => p.studentId === studentId);
  if (!me || !me.joinedAt) return null;
  const sessionEnd = detail.endedAt ? new Date(detail.endedAt) : new Date();
  const turnsOf = (detail.turns ?? []).map((t) => ({
    studentId: t.studentId,
    startedAt: new Date(t.startedAt),
    endedAt: t.endedAt ? new Date(t.endedAt) : null,
  }));
  const share = studentShare({
    surface: detail.surface,
    track: detail.track as TrackPoint[],
    turns: turnsOf,
    studentId,
    joinedAt: new Date(me.joinedAt),
    leftAt: me.leftAt ? new Date(me.leftAt) : null,
    sessionEnd,
  });
  const from = share.segments[0]?.[0]?.[2] ?? null;
  const to = share.segments.at(-1)?.at(-1)?.[2] ?? null;
  return {
    ...detail,
    // I numeri sono i suoi: km e minuti dei suoi tratti (in piazzale solo i minuti).
    distanceMeters: share.distanceMeters,
    durationSec: share.durationSec,
    lesson: {
      ...detail.lesson,
      student: { id: me.studentId, name: me.name },
      vehicle: me.vehicle ?? detail.lesson.vehicle,
      // Degli altri niente: né i nomi né chi guida adesso.
      ...("group" in detail.lesson && detail.lesson.group
        ? { group: { ...detail.lesson.group, names: [me.name], driver: null } }
        : {}),
    },
    markers: detail.markers.filter((m) => m.studentId === studentId),
    hotspotChecks: [],
    track: share.segments.flat(),
    segments: share.segments,
    // Le soste contano solo se cadono in un suo tratto.
    stops: from != null && to != null ? detail.stops.filter((x) => x.endMs >= from && x.startMs <= to) : [],
    participants: [me],
    turns: (detail.turns ?? []).filter((t) => t.studentId === studentId),
    // Tiziano 29/11: che era una guida di gruppo si deve vedere. Dell'uscita
    // intera restano solo cose senza nome: il giro (in grigio sotto i suoi
    // tratti), quanto è durata, in quanti erano e dove cadono i suoi turni.
    outing: {
      track: detail.surface === "yard" ? [] : detail.track.map((p) => [p[0], p[1]] as [number, number]),
      present: (detail.participants ?? []).filter((p) => p.joinedAt).length,
      ...outingShare({
        turns: turnsOf,
        studentId,
        startedAt: new Date(detail.startedAt),
        sessionEnd,
        leftAt: me.leftAt ? new Date(me.leftAt) : null,
      }),
    },
    plan: null,
    planReached: null,
  };
}

/** Solo i lotti nuovi dopo `afterSeq` (la mappa web li aggiunge al percorso). */
export async function getRoadTrackDelta(sessionId: string, afterSeq: number) {
  try {
    const ctx = await roadContext();
    if (!canSeeAll(ctx)) return fail("Non autorizzato.", "FORBIDDEN");
    const s = await prisma.roadSession.findFirst({ where: { id: sessionId, companyId: ctx.companyId }, select: { id: true } });
    if (!s) return fail("Sessione Road non trovata.", "NOT_FOUND");
    const batches = await prisma.roadPointBatch.findMany({
      where: { sessionId, seq: { gt: Number.isFinite(afterSeq) ? afterSeq : -1 } },
      orderBy: { seq: "asc" },
      select: { seq: true, points: true },
    });
    const points = batches
      .flatMap((b) => (b.points as unknown as RoadPoint[]))
      .sort((a, b) => a[0] - b[0])
      .map((p) => [p[1], p[2], p[0]] as [number, number, number]);
    return ok({ lastSeq: batches.at(-1)?.seq ?? afterSeq, points });
  } catch (error) {
    return fail(formatError(error));
  }
}

/**
 * Sessione Road di una guida. Allievo: solo la sua guida, e solo se
 * l'autoscuola ha attivo «Mostra note e percorsi nell'app allievi».
 */
export async function getRoadForAppointment(appointmentId: string) {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return ok(null);
    // REG-801: il posto di una guida di gruppo. La sessione è dell'uscita intera:
    // da qui si legge solo la parte di quell'allievo (vale anche per il posto-àncora).
    const seat = await prisma.roadSessionParticipant.findFirst({
      where: { appointmentId, companyId: ctx.companyId },
      select: { studentId: true, session: { select: { id: true, instructorId: true, status: true } } },
    });
    if (seat) {
      const student = isStudent(ctx.membership.autoscuolaRole) && ctx.membership.role !== "admin";
      if (student) {
        if (seat.studentId !== ctx.membership.userId) return fail("Non autorizzato.", "FORBIDDEN");
        if (!ctx.studentRoadVisible) return ok(null);
        if (seat.session.status === "active") return ok(null); // l'allievo la vede a guida finita
      } else if (!canSeeAll(ctx)) {
        // REG-832: a guida finita un istruttore vede anche quella di un collega.
        const mine = await ownInstructorId(ctx);
        if (!mine || (mine !== seat.session.instructorId && seat.session.status === "active")) {
          return fail("Non autorizzato.", "FORBIDDEN");
        }
      }
      const full = await buildDetail(seat.session.id, ctx.companyId);
      const own = full ? studentDetail(full, seat.studentId) : null;
      if (!own) return ok(null);
      if (student) {
        if (own.lesson.instructor) own.lesson.instructor.phone = null;
        return ok(withoutMarkerEdits(own));
      }
      return ok({ ...own, evaluation: await evaluationSummary(appointmentId) });
    }
    const session = await prisma.roadSession.findFirst({
      where: { appointmentId, companyId: ctx.companyId },
      select: { id: true, studentId: true, instructorId: true, status: true },
    });
    if (!session) return ok(null);
    let otherInstructor = false;

    if (isStudent(ctx.membership.autoscuolaRole) && ctx.membership.role !== "admin") {
      if (session.studentId !== ctx.membership.userId) return fail("Non autorizzato.", "FORBIDDEN");
      if (!ctx.studentRoadVisible) return ok(null);
      if (session.status === "active") return ok(null); // l'allievo la vede a guida finita
      const detail = await buildDetail(session.id, ctx.companyId);
      // Il telefono dell'istruttore serve solo al «Chiama» del titolare in web.
      if (detail?.lesson.instructor) detail.lesson.instructor.phone = null;
      // Il giro non lo vede l'allievo (piano 003): i motivi parlano dei suoi errori e di quelli degli altri.
      return ok(detail ? { ...withoutMarkerEdits(detail), plan: null, planReached: null } : null);
    }
    if (!canSeeAll(ctx)) {
      // REG-832: a guida finita un istruttore vede anche quella di un collega
      // (e la può correggere, con l'avviso: vedi `loadOwnSession`).
      const mine = await ownInstructorId(ctx);
      if (!mine || (mine !== session.instructorId && session.status === "active")) {
        return fail("Non autorizzato.", "FORBIDDEN");
      }
      otherInstructor = mine !== session.instructorId;
    }
    const detail = await buildDetail(session.id, ctx.companyId);
    if (!detail) return ok(null);
    return ok({
      ...detail,
      evaluation: await evaluationSummary(appointmentId),
      // REG-832: a guida finita le segnalazioni si correggono (non in Road Exam).
      // `otherInstructor` = serve l'avviso «Guida di <nome>» prima di toccarle.
      edit: { allowed: detail.status !== "active" && detail.mode === "lesson", otherInstructor },
    });
  } catch (error) {
    return fail(formatError(error));
  }
}


/** REG-832: chi ha modificato una segnalazione non riguarda l'allievo. */
function withoutMarkerEdits<T extends { markers: Array<{ edited: unknown }> }>(detail: T): T {
  return { ...detail, markers: detail.markers.map((m) => ({ ...m, edited: null })) };
}

/**
 * Pagellino per guida: voci valutate (o «non applicabile») su voci attive.
 * `null` se l'autoscuola ha il pagellino spento o senza voci.
 */
async function evaluationProgress(ctx: RoadCtx, appointmentIds: string[]) {
  if (ctx.limits.evaluationSheetEnabled !== true) return null;
  const total = await prisma.autoscuolaEvaluationItem.count({ where: { companyId: ctx.companyId, archivedAt: null } });
  if (!total) return null;
  const done = new Map<string, number>();
  if (appointmentIds.length) {
    const rows = await prisma.autoscuolaAppointmentEvaluation.groupBy({
      by: ["appointmentId"],
      where: { appointmentId: { in: appointmentIds }, OR: [{ score: { not: null } }, { notApplicable: true }] },
      _count: { _all: true },
    });
    for (const r of rows) done.set(r.appointmentId, Math.min(r._count._all, total));
  }
  return { total, done };
}

/**
 * Percorsi Road delle guide di un allievo (dettaglio allievo web, storico guide
 * nell'app istruttore): per guida km, minuti, segnalazioni e una miniatura.
 * Titolare e istruttori: tutte le guide finite dell'allievo, anche dei colleghi
 * (REG-832: come briefing, punti critici e storico in guida).
 */
export async function getRoadForStudent(studentId: string) {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return ok({ items: [] });
    if (isStudent(ctx.membership.autoscuolaRole) && ctx.membership.role !== "admin") {
      return fail("Non autorizzato.", "FORBIDDEN");
    }
    if (!canSeeAll(ctx) && !(await ownInstructorId(ctx))) return fail("Non autorizzato.", "FORBIDDEN");
    const instructorId: string | undefined = undefined;
    const sessions = await prisma.roadSession.findMany({
      where: { companyId: ctx.companyId, studentId, status: { not: "active" } },
      orderBy: { startedAt: "desc" },
      take: 100,
      select: { ...sessionSelect, appointment: { select: { startsAt: true } } },
    });
    const counts = await markerCounts(sessions.map((x) => x.id));
    // REG-801: le uscite di gruppo a cui ha partecipato, con i SUOI numeri.
    const shares = await groupSharesForStudent(ctx.companyId, studentId, instructorId);
    const evaluations = await evaluationProgress(ctx, [...sessions.map((x) => x.appointmentId), ...shares.map((x) => x.appointmentId)]);
    const thumbs = await sessionThumbs(sessions.map((x) => x.id));
    const single = await Promise.all(
      sessions.map(async (x) => ({
        ...sessionDTO(x, x.appointment.startsAt),
        ...markerSummary(counts, x.id),
        thumb: thumbs.get(x.id) ?? [],
        // REG-660: pagellino della guida (null se il pagellino è spento).
        evaluation: evaluations ? { done: evaluations.done.get(x.appointmentId) ?? 0, total: evaluations.total } : null,
      })),
    );
    const items = [
      ...single,
      ...shares.map((x) => ({
        ...x,
        evaluation: evaluations ? { done: evaluations.done.get(x.appointmentId) ?? 0, total: evaluations.total } : null,
      })),
    ].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    // Briefing per voce (tab Road «Parti con»): sulle guide di tutta
    // l'autoscuola, perché serve anche a chi porta l'allievo la prima volta.
    const briefing = (await loadBriefings(ctx.companyId, [studentId])).get(studentId) ?? null;
    // REG-660: i suoi errori ripetuti (foglio «Road di <allievo>» nell'app).
    // Import dinamico: lesson-plan-service importa già questo modulo.
    const { loadStudentHotspots } = await import("@/lib/autoscuole/road/lesson-plan-service");
    const hotspots = await loadStudentHotspots(ctx.companyId, studentId);
    return ok({ items, briefing, hotspots });
  } catch (error) {
    return fail(formatError(error));
  }
}

const GROUP_SHARES_MAX = 40;

/**
 * REG-801: le uscite di gruppo chiuse di un allievo, nella forma delle guide
 * singole ma con la SUA parte: `appointmentId` = il suo posto (chi apre il
 * dettaglio da lì legge solo lui), km e minuti dei suoi tratti, le sue
 * segnalazioni, la miniatura dei suoi tratti.
 */
async function groupSharesForStudent(companyId: string, studentId: string, instructorId?: string) {
  const rows = await prisma.roadSessionParticipant.findMany({
    where: {
      companyId,
      studentId,
      session: { status: { not: "active" }, mode: "group", ...(instructorId ? { instructorId } : {}) },
    },
    orderBy: { joinedAt: "desc" },
    take: GROUP_SHARES_MAX,
    select: {
      appointmentId: true,
      joinedAt: true,
      leftAt: true,
      session: {
        select: {
          ...sessionSelect,
          appointment: { select: { startsAt: true } },
          turns: { select: { studentId: true, startedAt: true, endedAt: true } },
          markers: { where: { studentId }, orderBy: { recordedAt: "asc" }, select: { kind: true, sentiment: true } },
        },
      },
    },
  });
  return Promise.all(
    rows.map(async (r) => {
      const s = r.session;
      const surface = roadSurface(s.surface);
      const track = surface === "yard" ? [] : (await readCleanTrack(s.id, s.status)).path;
      const share = studentShare({
        surface,
        track,
        turns: s.turns,
        studentId,
        joinedAt: r.joinedAt,
        leftAt: r.leftAt,
        sessionEnd: s.endedAt ?? new Date(),
      });
      const good = s.markers.filter((m) => normalizeSentiment(m.sentiment) === "good").length;
      const bad = s.markers.filter((m) => normalizeSentiment(m.sentiment) === "bad").length;
      return {
        ...sessionDTO(s, s.appointment.startsAt),
        appointmentId: r.appointmentId,
        // Il dettaglio della guida di gruppo si apre già su di lui.
        who: studentId,
        distanceMeters: share.distanceMeters,
        durationSec: share.durationSec,
        markerCount: s.markers.length,
        markerKinds: s.markers.map((m) => m.kind),
        markerGood: good,
        markerBad: bad,
        thumb: thumbPath(share.segments.flat()),
        // I suoi tratti separati: fra un turno e l'altro non si disegna niente.
        thumbParts: share.segments.map((g) => thumbPath(g)),
      };
    }),
  );
}

/**
 * Tasto «Storico» della guida dal vivo (Ricca, punti 8+9): le ultime
 * `HISTORY_SESSIONS` tracce dell'allievo, ANCHE quelle fatte con altri
 * istruttori (come briefing e punti critici: servono a chi lo porta oggi).
 * Solo la forma, sfoltita: niente segnalazioni, km o pagellino.
 */
export async function getRoadStudentHistory(studentId: string) {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return ok({ items: [] });
    if (!canSeeAll(ctx) && !(await ownInstructorId(ctx))) return fail("Non autorizzato.", "FORBIDDEN");
    const sessions = await prisma.roadSession.findMany({
      where: { companyId: ctx.companyId, studentId, status: { not: "active" } },
      orderBy: { startedAt: "desc" },
      take: HISTORY_SESSIONS,
      select: { id: true, status: true, startedAt: true },
    });
    const items = await Promise.all(
      sessions.map(async (x) => ({
        id: x.id,
        startedAt: x.startedAt.toISOString(),
        track: historyLine((await readCleanTrack(x.id, x.status)).path),
      })),
    );
    return ok({ items: items.filter((x) => x.track.length >= 2) });
  } catch (error) {
    return fail(formatError(error));
  }
}

// ─── web: dal vivo, oggi, storico ───────────────────────────────────────────

/** Inizio/fine del giorno italiano che contiene `date`, in UTC. */
export function romeDayBounds(date = new Date()) {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  const offsetFor = (d: Date) => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Rome", timeZoneName: "shortOffset" })
      .formatToParts(d)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT+1";
    const m = parts.match(/GMT([+-]\d+)(?::(\d+))?/);
    const h = m ? Number(m[1]) : 1;
    return `${h >= 0 ? "+" : "-"}${String(Math.abs(h)).padStart(2, "0")}:${m?.[2] ?? "00"}`;
  };
  const start = new Date(`${ymd}T00:00:00${offsetFor(date)}`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

async function requireWebRoad() {
  const ctx = await roadContext();
  if (!ctx.roadEnabled) return { error: fail("Reglo Road non è attivo.", "ROAD_DISABLED") };
  if (!canSeeAll(ctx)) return { error: fail("Non autorizzato.", "FORBIDDEN") };
  return { ctx };
}

type MarkerCount = { count: number; kinds: string[]; good: number; bad: number };

async function markerCounts(sessionIds: string[]) {
  if (!sessionIds.length) return new Map<string, MarkerCount>();
  const rows = await prisma.roadMarker.findMany({
    where: { sessionId: { in: sessionIds } },
    orderBy: { recordedAt: "asc" },
    select: { sessionId: true, kind: true, sentiment: true },
  });
  const map = new Map<string, MarkerCount>();
  for (const r of rows) {
    const cur = map.get(r.sessionId) ?? { count: 0, kinds: [], good: 0, bad: 0 };
    cur.count += 1;
    cur.kinds.push(r.kind);
    const sg = normalizeSentiment(r.sentiment);
    if (sg === "good") cur.good += 1;
    else if (sg === "bad") cur.bad += 1;
    map.set(r.sessionId, cur);
  }
  return map;
}

/** Riassunto segnalazioni di una sessione per le liste (dal vivo, oggi, storico). */
function markerSummary(counts: Map<string, MarkerCount>, sessionId: string) {
  const c = counts.get(sessionId);
  return { markerCount: c?.count ?? 0, markerKinds: c?.kinds ?? [], markerGood: c?.good ?? 0, markerBad: c?.bad ?? 0 };
}

/**
 * REG-655: la sede manca? Con Road acceso e la sede senza coordinate (né un
 * indirizzo che si riesca a geocodificare) il giro non sa dove chiudersi: la web
 * ferma il titolare finché non la inserisce (REG-656), gli altri vedono un avviso.
 * `canEdit` = titolare (REG-656: prima anche gli admin, che però non possono salvarla).
 */
export async function getRoadHeadquartersStatus() {
  try {
    const ctx = await roadContext();
    const missing = ctx.roadEnabled ? (await roadHeadquarters(ctx.companyId)) == null : false;
    // Il nome resta quello della sede che c'è già (nasce «Sede {autoscuola}»).
    const sede = missing
      ? await prisma.autoscuolaLocation.findFirst({
          where: { companyId: ctx.companyId, isDefault: true, archivedAt: null },
          select: { name: true },
        })
      : null;
    return ok({
      roadEnabled: ctx.roadEnabled,
      missing,
      // Solo il titolare salva la sede (`updateDefaultAutoscuolaLocation`): gli altri vedono l'avviso.
      canEdit: isOwner(ctx.membership.autoscuolaRole),
      sedeName: sede?.name ?? null,
    });
  } catch (error) {
    return fail(formatError(error));
  }
}

export async function getRoadLive() {
  try {
    const loaded = await requireWebRoad();
    if ("error" in loaded) return loaded.error!;
    const { ctx } = loaded;
    const now = new Date();

    const active = await prisma.roadSession.findMany({
      where: { companyId: ctx.companyId, status: "active" },
      orderBy: { startedAt: "asc" },
      select: { ...sessionSelect, appointment: { select: appointmentSelect } },
    });
    const counts = await markerCounts(active.map((s) => s.id));
    const recent = active.length
      ? await prisma.roadMarker.findMany({
          where: { sessionId: { in: active.map((s) => s.id) } },
          orderBy: { recordedAt: "desc" },
          select: { ...markerSelect, sessionId: true },
        })
      : [];

    // Auto in sede: veicoli attivi non impegnati adesso, con la prossima guida.
    // REG-753: con una moto in Road anche l'auto al seguito è in strada.
    const busyVehicleIds = new Set(
      active.flatMap((s) => [s.appointment.vehicleId, followVehicleOf(s.appointment)?.id]).filter(Boolean) as string[],
    );
    const vehicles = await prisma.autoscuolaVehicle
      .findMany({
        // v1 solo auto: le moto non compaiono tra le «auto in sede».
        where: { companyId: ctx.companyId, status: { not: "inactive" }, licenseCategory: { notIn: [...MOTO_CATEGORIES] } },
        select: { id: true, name: true, plate: true, color: true },
      })
      .catch(() => [] as { id: string; name: string; plate: string | null; color: string | null }[]);
    const { end: dayEnd } = romeDayBounds(now);
    const upcoming = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId: ctx.companyId,
        vehicleId: { in: vehicles.map((v) => v.id) },
        status: { in: ["scheduled", "confirmed", "checked_in"] },
        endsAt: { gt: now },
        startsAt: { lt: dayEnd },
      },
      orderBy: { startsAt: "asc" },
      select: { vehicleId: true, startsAt: true, endsAt: true },
    });
    const inUseNow = new Set(
      upcoming.filter((a) => a.startsAt <= now && (a.endsAt ?? a.startsAt) > now).map((a) => a.vehicleId!),
    );
    const atBase = vehicles
      .filter((v) => !busyVehicleIds.has(v.id) && !inUseNow.has(v.id))
      .map((v) => ({
        id: v.id,
        name: v.name,
        plate: v.plate,
        carColor: resolveCarColor(v.color),
        freeUntil: upcoming.find((a) => a.vehicleId === v.id && a.startsAt > now)?.startsAt.toISOString() ?? null,
      }));

    // REG-655: la sede è solo quella vera (`isDefault`); gli altri luoghi vanno
    // a parte, con il loro segnaposto (REG-657). Prima la «sede» era il primo
    // luogo con le coordinate, anche archiviato.
    const locations = await prisma.autoscuolaLocation
      .findMany({
        where: { companyId: ctx.companyId, archivedAt: null, latitude: { not: null }, longitude: { not: null } },
        orderBy: [{ isDefault: "desc" }, { name: "asc" }],
        select: { id: true, name: true, isDefault: true, latitude: true, longitude: true },
      })
      .catch(() => []);
    const pin = (l: (typeof locations)[number]) => ({ name: l.name, lat: Number(l.latitude), lng: Number(l.longitude) });
    const base = locations.find((l) => l.isDefault);

    return ok({
      now: now.toISOString(),
      base: base ? pin(base) : null,
      places: locations.filter((l) => !l.isDefault).map((l) => ({ id: l.id, ...pin(l) })),
      sessions: await Promise.all(active.map(async (s) => ({
        ...sessionDTO(s, s.appointment.startsAt),
        lesson: await sessionLessonDTO(s, s.appointment, s.startedAt, {}, false),
        ...markerSummary(counts, s.id),
        recentMarkers: recent.filter((m) => m.sessionId === s.id).slice(0, 3).map((m) => markerDTO(m)),
      }))),
      atBase,
    });
  } catch (error) {
    return fail(formatError(error));
  }
}

/** Guide di oggi (singole in auto) con lo stato Road di ciascuna. */
export async function getRoadToday() {
  try {
    const loaded = await requireWebRoad();
    if ("error" in loaded) return loaded.error!;
    const { ctx } = loaded;
    const { start, end } = romeDayBounds();
    const rows = await prisma.autoscuolaAppointment.findMany({
      where: {
        companyId: ctx.companyId,
        startsAt: { gte: start, lt: end },
        status: { notIn: ["cancelled", "proposal"] },
      },
      orderBy: { startsAt: "asc" },
      select: { ...appointmentSelect, roadSession: { select: sessionSelect } },
    });
    const lessons = rows.filter(isRoadEligibleLesson);
    // REG-801: le guide di gruppo di oggi, una riga per uscita.
    const groups = await prisma.autoscuolaGroupLesson.findMany({
      where: { companyId: ctx.companyId, startsAt: { gte: start, lt: end }, status: { not: "cancelled" } },
      orderBy: { startsAt: "asc" },
      select: { ...groupLessonSelect, roadSession: { select: sessionSelect } },
    });
    const sessions = [...lessons, ...groups].flatMap((r) => (r.roadSession ? [r.roadSession] : []));
    const [counts, thumbs] = await Promise.all([
      markerCounts(sessions.map((x) => x.id)),
      // la guida in corso non ha ancora una traccia da disegnare
      sessionThumbs(sessions.filter((x) => x.status !== "active").map((x) => x.id)),
    ]);
    const single = lessons.map((r) => ({
      ...lessonDTO(r),
      road: r.roadSession
        ? { ...sessionDTO(r.roadSession, r.startsAt), ...markerSummary(counts, r.roadSession.id), thumb: thumbs.get(r.roadSession.id) ?? [] }
        : null,
    }));
    const grouped = groups
      .filter((g) => groupSeats(g).length > 0)
      .map((g) => {
        const dto = groupLessonDTO(g, resolveCarColor(g.vehicle?.color, g.instructor?.color));
        return {
          appointmentId: dto.seats[0].appointmentId,
          startsAt: dto.startsAt,
          endsAt: dto.endsAt,
          status: g.status,
          student: null,
          instructor: dto.instructor,
          vehicle: dto.vehicle,
          followVehicle: dto.followVehicle,
          motoLessonType: g.motoLessonType,
          carColor: dto.carColor,
          group: {
            groupLessonId: dto.groupLessonId,
            kind: dto.kind,
            motoLessonType: dto.motoLessonType,
            surface: g.roadSession ? roadSurface(g.roadSession.surface) : dto.surface,
            capacity: dto.capacity,
            participantCount: dto.participantCount,
            names: dto.seats.map((x) => x.name),
            driver: null,
          },
          road: g.roadSession
            ? { ...sessionDTO(g.roadSession, g.startsAt), ...markerSummary(counts, g.roadSession.id), thumb: thumbs.get(g.roadSession.id) ?? [] }
            : null,
        };
      });
    return ok([...single, ...grouped].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
  } catch (error) {
    return fail(formatError(error));
  }
}

export async function getRoadHistory(input: {
  from?: string | null;
  to?: string | null;
  instructorId?: string | null;
  studentId?: string | null;
  cursor?: string | null;
  limit?: number;
}) {
  try {
    const loaded = await requireWebRoad();
    if ("error" in loaded) return loaded.error!;
    const { ctx } = loaded;
    const take = Math.min(Math.max(Number(input.limit) || 30, 1), 100);
    const where: Prisma.RoadSessionWhereInput = {
      companyId: ctx.companyId,
      status: { not: "active" },
      ...(input.instructorId ? { instructorId: input.instructorId } : {}),
      // REG-801: l'allievo c'è anche nelle uscite di gruppo a cui ha partecipato.
      ...(input.studentId
        ? { OR: [{ studentId: input.studentId }, { participants: { some: { studentId: input.studentId } } }] }
        : {}),
      startedAt: {
        ...(input.from ? { gte: new Date(input.from) } : {}),
        ...(input.to ? { lt: new Date(input.to) } : {}),
      },
    };
    const rows = await prisma.roadSession.findMany({
      where,
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: { ...sessionSelect, appointment: { select: appointmentSelect } },
    });
    const page = rows.slice(0, take);
    const pageIds = page.map((r) => r.id);
    const [counts, thumbs] = await Promise.all([markerCounts(pageIds), sessionThumbs(pageIds)]);
    return ok({
      items: await Promise.all(page.map(async (s) => ({
        ...sessionDTO(s, s.appointment.startsAt),
        lesson: await sessionLessonDTO(s, s.appointment, s.startedAt, {}, false),
        ...markerSummary(counts, s.id),
        thumb: thumbs.get(s.id) ?? [],
      }))),
      nextCursor: rows.length > take ? page[page.length - 1].id : null,
    });
  } catch (error) {
    return fail(formatError(error));
  }
}

export type { RoadCustomMarker };

// ─── Road libero: avviare una guida che non è in agenda (piano A) ───────────

const FREE_BUSY_STATUSES_EXCLUDED = ["cancelled", "no_show"];
const FREE_DEFAULT_DURATION = 60;

/** Inizio di una guida libera: adesso, al minuto. */
const freeStartNow = () => {
  const d = new Date();
  d.setSeconds(0, 0);
  return d;
};

async function freeStartDurations(companyId: string, instructorId: string, limits: Record<string, unknown>) {
  const { resolveEffectiveSettingsForInstructor, buildCompanyBookingDefaults } = await import(
    "@/lib/autoscuole/instructor-clusters"
  );
  const eff = await resolveEffectiveSettingsForInstructor(companyId, instructorId, buildCompanyBookingDefaults(limits));
  const durations = [...new Set(eff.bookingSlotDurations.filter((d) => d > 0))].sort((a, b) => a - b);
  const list = durations.length ? durations : [30, 60, 90];
  return { durations: list, defaultDuration: list.includes(FREE_DEFAULT_DURATION) ? FREE_DEFAULT_DURATION : list[0] };
}

/** La guida dell'istruttore di adesso (o che parte entro l'apertura di Road), se c'è. */
async function currentOwnLesson(ctx: RoadCtx, instructorId: string, until: Date) {
  const now = new Date();
  const rows = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId: ctx.companyId,
      instructorId,
      status: { in: ROAD_ELIGIBLE_STATUSES },
      startsAt: { lt: until, gte: new Date(now.getTime() - 4 * 60 * 60 * 1000) },
      roadSession: null,
    },
    orderBy: { startsAt: "asc" },
    select: appointmentSelect,
  });
  const opensFrom = now.getTime() + ROAD_ENTRY_OPENS_MIN * 60 * 1000;
  return rows.find((a) => isRoadEligibleLesson(a) && lessonEnd(a) > now && a.startsAt.getTime() <= opensFrom) ?? null;
}

/**
 * Cosa serve al foglio «Avvia guida»: durate dell'istruttore, veicoli (con
 * quelli occupati adesso segnati), allievi recenti e l'eventuale guida di
 * adesso (allora la mobile propone di entrare in Road su quella).
 */
export async function getRoadFreeStartOptions() {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return fail("Reglo Road non è attivo per questa autoscuola.", "ROAD_DISABLED");
    const instructorId = await ownInstructorId(ctx);
    if (!instructorId) return fail("Solo gli istruttori possono avviare una guida da Road.", "FORBIDDEN");

    const now = new Date();
    const { durations, defaultDuration } = await freeStartDurations(ctx.companyId, instructorId, ctx.limits);
    const windowEnd = new Date(now.getTime() + defaultDuration * 60 * 1000);

    const day = romeDayBounds();
    const [vehicles, busyRows, preferred, recent, current, todayRows] = await Promise.all([
      prisma.autoscuolaVehicle.findMany({
        where: {
          companyId: ctx.companyId,
          status: "active",
          OR: [{ assignedInstructorId: null }, { assignedInstructorId: instructorId }],
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true, plate: true, licenseCategory: true, transmission: true, color: true, assignedInstructorId: true },
      }),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: ctx.companyId,
          status: { notIn: FREE_BUSY_STATUSES_EXCLUDED },
          startsAt: { lt: windowEnd },
          endsAt: { gt: now },
          OR: [{ vehicleId: { not: null } }, { appointmentVehicles: { some: {} } }],
        },
        select: {
          vehicleId: true,
          appointmentVehicles: { select: { vehicleId: true } },
          instructor: { select: { name: true } },
        },
      }),
      prisma.autoscuolaInstructorPreferredVehicle.findMany({ where: { instructorId }, select: { vehicleId: true } }),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: ctx.companyId,
          instructorId,
          type: { notIn: [...ANY_EXAM_TYPES, "group_lesson"] },
          groupLessonId: null,
          status: { notIn: ["cancelled"] },
          startsAt: { lt: new Date(now.getTime() + 24 * 60 * 60 * 1000) },
          studentId: { not: null },
        },
        orderBy: { startsAt: "desc" },
        take: 40,
        select: { vehicleId: true, student: { select: { id: true, name: true } } },
      }),
      currentOwnLesson(ctx, instructorId, windowEnd),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: ctx.companyId,
          instructorId,
          // Le guide di oggi: l'esame non è una guida (una riga per allievo).
          type: { notIn: [...ANY_EXAM_TYPES] },
          startsAt: { gte: day.start, lt: day.end },
          status: { notIn: ["cancelled", "proposal"] },
        },
        orderBy: { startsAt: "asc" },
        select: { startsAt: true, groupLessonId: true, student: { select: { name: true } } },
      }),
    ]).then(([v, b, p, r, c, rows]) => {
      // Una guida di gruppo ha una riga per allievo: conta una volta.
      const seenGroups = new Set<string>();
      const today = rows.filter((x) => !x.groupLessonId || (!seenGroups.has(x.groupLessonId) && !!seenGroups.add(x.groupLessonId)));
      return [v, b, p, r, c, today] as const;
    });

    // Auto impegnate adesso → con chi (per «in guida con …»).
    const busy = new Map<string, string | null>();
    for (const r of busyRows) {
      const who = r.instructor?.name ?? null;
      if (r.vehicleId) busy.set(r.vehicleId, who);
      r.appointmentVehicles.forEach((v) => busy.set(v.vehicleId, who));
    }
    const cars = vehicles.filter((v) => !MOTO_CATEGORIES.has(v.licenseCategory));
    const lastUsed = recent.find((r) => r.vehicleId && cars.some((v) => v.id === r.vehicleId))?.vehicleId ?? null;
    const preferredIds = new Set(preferred.map((p) => p.vehicleId));
    const pick =
      cars.find((v) => v.assignedInstructorId === instructorId && !busy.has(v.id)) ??
      cars.find((v) => preferredIds.has(v.id) && !busy.has(v.id)) ??
      cars.find((v) => v.id === lastUsed && !busy.has(v.id)) ??
      cars.find((v) => !busy.has(v.id)) ??
      null;

    const seen = new Set<string>();
    const recentStudents: Array<{ id: string; name: string }> = [];
    for (const r of recent) {
      if (!r.student || seen.has(r.student.id)) continue;
      seen.add(r.student.id);
      recentStudents.push({ id: r.student.id, name: r.student.name });
      if (recentStudents.length >= 8) break;
    }

    const instructor = await prisma.autoscuolaInstructor.findUnique({ where: { id: instructorId }, select: { color: true } });
    // Allievi con le prenotazioni bloccate: la mobile lo scrive già nella lista.
    const blockedRows = await prisma.companyMember.findMany({
      where: { companyId: ctx.companyId, autoscuolaRole: "STUDENT", bookingBlocked: true },
      select: { userId: true, bookingBlocked: true, bookingBlockUntil: true },
    });
    const blockedStudentIds = blockedRows.filter((m) => isBookingBlockActive(m)).map((m) => m.userId);

    const tab = await roadTabExtras(ctx, instructorId, now, current, cars.map((v) => v.id), day.end);
    const nextRow = todayRows.find((r) => r.startsAt > now) ?? null;
    return ok({
      durations,
      defaultDuration,
      vehicles: cars.map((v) => ({
        id: v.id,
        name: v.name,
        plate: v.plate,
        licenseCategory: v.licenseCategory,
        transmission: v.transmission,
        carColor: resolveCarColor(v.color, instructor?.color ?? null),
        busy: busy.has(v.id),
        busyWith: busy.get(v.id) ?? null,
        // «la tua»: auto esclusiva dell'istruttore (o la sua preferita).
        mine: v.assignedInstructorId === instructorId || preferredIds.has(v.id),
        // «libera fino alle 16:00»: la prossima guida di oggi con quest'auto.
        freeUntil: tab.vehicleNextUse.get(v.id) ?? null,
      })),
      defaultVehicleId: pick?.id ?? null,
      recentStudents,
      currentLesson: current ? lessonDTO(current) : null,
      // Per il pannello «Pronto a partire?» della tab Road.
      blockedStudentIds,
      todayCount: todayRows.length,
      nextLessonAt: nextRow?.startsAt.toISOString() ?? null,
      // Tab Road «mappa corta» (27/10): «alle 15:30 hai Giulia Bassi».
      nextLesson: nextRow ? { startsAt: nextRow.startsAt.toISOString(), studentName: nextRow.student?.name ?? null } : null,
      suggestions: tab.suggestions,
      briefings: tab.briefings,
      toClose: tab.toClose,
      recentSessions: tab.recentSessions,
      headquarters: tab.headquarters,
    });
  } catch (error) {
    return fail(formatError(error));
  }
}

/**
 * «Avvia guida» da Road: crea una guida VERA in agenda (stessi controlli,
 * crediti e pagamento delle guide create dall'istruttore: passa da
 * `createAutoscuolaAppointment`), già «presente», `bookingSource: "road"`,
 * da adesso per la durata scelta; poi apre la sessione Road su quella.
 *
 * Conferme (come nell'agenda): limite settimanale e pausa tra le guide tornano
 * un codice; la mobile richiede con `confirmWeeklyLimit` / `confirmNoBuffer`.
 */
export async function startFreeRoadSession(input: {
  studentId: string;
  vehicleId: string;
  durationMin: number;
  confirmWeeklyLimit?: boolean;
  confirmNoBuffer?: boolean;
  confirmStudentBlocked?: boolean;
  plan?: unknown;
}) {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return fail("Reglo Road non è attivo per questa autoscuola.", "ROAD_DISABLED");
    if (typeof input?.studentId !== "string" || typeof input?.vehicleId !== "string") {
      return fail("Scegli allievo e veicolo.");
    }
    const durationMin = Math.round(Number(input.durationMin));
    if (!Number.isFinite(durationMin) || durationMin < 15 || durationMin > 240) return fail("Durata non valida.");

    const instructorId = await ownInstructorId(ctx);
    if (!instructorId) return fail("Solo gli istruttori possono avviare una guida da Road.", "FORBIDDEN");

    const active = await prisma.roadSession.findFirst({
      where: { companyId: ctx.companyId, instructorId, status: "active" },
      select: { id: true },
    });
    if (active) return fail("Hai già una guida in corso in Road.", "ACTIVE_SESSION");

    const startsAt = freeStartNow();
    const endsAt = new Date(startsAt.getTime() + durationMin * 60 * 1000);

    // La sua guida di adesso: niente doppione, si entra in Road su quella.
    const current = await currentOwnLesson(ctx, instructorId, endsAt);
    if (current) {
      return { ...fail("Hai già una guida adesso: entra in Road su quella.", "CURRENT_LESSON"), lesson: lessonDTO(current) };
    }

    const [student, vehicle] = await Promise.all([
      prisma.companyMember.findFirst({
        where: { companyId: ctx.companyId, userId: input.studentId, autoscuolaRole: "STUDENT" },
        select: { userId: true },
      }),
      prisma.autoscuolaVehicle.findFirst({
        where: { id: input.vehicleId, companyId: ctx.companyId, status: "active" },
        select: { id: true, licenseCategory: true, assignedInstructorId: true },
      }),
    ]);
    if (!student) return fail("Allievo non trovato.", "NOT_FOUND");
    if (!vehicle) return fail("Veicolo non disponibile.", "NOT_FOUND");
    if (MOTO_CATEGORIES.has(vehicle.licenseCategory)) {
      return fail("La guida libera in Road per ora si fa solo in auto: per la moto prenota la guida in agenda e avvia Road da lì.", "NOT_ELIGIBLE");
    }
    if (vehicle.assignedInstructorId && vehicle.assignedInstructorId !== instructorId) {
      return fail("Questo veicolo è riservato a un altro istruttore.", "VEHICLE_RESERVED");
    }

    // Come in agenda (REG-499): l'allievo bloccato non ferma l'istruttore, che
    // viene avvisato e può procedere comunque.
    const { getStudentBookingBlockStatus } = await import("@/lib/actions/autoscuole-availability.actions");
    if (input.confirmStudentBlocked !== true && (await getStudentBookingBlockStatus(ctx.companyId, input.studentId))) {
      return fail(
        "Questo allievo ha le prenotazioni bloccate. Vuoi avviare la guida comunque?",
        "STUDENT_BLOCKED_CONFIRM",
      );
    }

    const { createAutoscuolaAppointment } = await import("@/lib/actions/autoscuole.actions");
    const created = await createAutoscuolaAppointment({
      studentId: input.studentId,
      instructorId,
      vehicleId: vehicle.id,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      status: "checked_in",
      // L'inizio è «adesso» al minuto: qualche secondo nel passato è voluto.
      allowPast: true,
      skipWeeklyLimitCheck: input.confirmWeeklyLimit === true,
      confirmNoBuffer: input.confirmNoBuffer === true,
      // REG-784: la guida parte adesso, niente domanda sui crediti: senza credito nasce «da pagare».
      confirmLessonCredits: true,
      // REG-725: Road non ha il campo Luogo — resta la sede di sempre.
      locationOptional: true,
    });
    if (!created.success || !("data" in created) || !created.data) {
      const res = created as { message?: string; code?: string; weeklyLimitData?: unknown };
      const code = res.weeklyLimitData ? "WEEKLY_LIMIT_CONFIRM" : res.code ?? "CREATE_FAILED";
      return fail(res.message ?? "Impossibile creare la guida.", code);
    }
    const appointmentId = (created.data as { id: string }).id;
    await prisma.autoscuolaAppointment.update({
      where: { id: appointmentId },
      data: { bookingSource: BOOKING_SOURCE.road },
    });
    await invalidateLessonAgenda(ctx.companyId);

    const session = await startRoadSession({ appointmentId, plan: input.plan });
    if (!session.success) return session;
    return ok({ ...session.data, appointmentId });
  } catch (error) {
    return fail(formatError(error));
  }
}

// ─── tab Road «mappa corta» ─────────────────────────────────────────────────

const SUGGEST_LOOKBACK_DAYS = 60;
const TO_CLOSE_HOURS = 12;
const RECENT_SESSIONS = 5;

/** Briefing per voce delle ultime guide Road di ogni allievo. */
async function loadBriefings(companyId: string, studentIds: string[]) {
  const out = new Map<string, Briefing>();
  if (!studentIds.length) return out;
  const sessions = await prisma.roadSession.findMany({
    where: { companyId, studentId: { in: studentIds }, status: { not: "active" } },
    orderBy: { startedAt: "desc" },
    take: 400,
    select: { id: true, studentId: true, startedAt: true },
  });
  const perStudent = new Map<string, Array<{ id: string; startedAt: Date }>>();
  for (const s of sessions) {
    if (!s.studentId) continue;
    const list = perStudent.get(s.studentId) ?? [];
    if (list.length < 5) list.push({ id: s.id, startedAt: s.startedAt });
    perStudent.set(s.studentId, list);
  }
  const ids = [...perStudent.values()].flat().map((s) => s.id);
  if (!ids.length) return out;
  const markers = await prisma.roadMarker.findMany({
    where: { sessionId: { in: ids } },
    select: { sessionId: true, kind: true, label: true, street: true, note: true, sentiment: true, recordedAt: true },
  });
  for (const [studentId, list] of perStudent) {
    const b = buildBriefing(list, markers);
    if (b) out.set(studentId, b);
  }
  return out;
}

/**
 * «Le tue ultime guide» (REG-829): solo guide con un percorso Road registrato.
 * Una sessione avviata e chiusa senza tracciato (telefono fermo, GPS spento,
 * piazzale) non è una guida Road da rivedere. Si filtra QUI e non nella app,
 * così le righe restano `RECENT_SESSIONS` e vale anche per le app già
 * installate. La query scarta le sessioni senza punti; la regola vera è
 * `thumbHasTrack` sulla miniatura (la stessa della app), quindi si legge a
 * blocchi finché le righe bastano.
 */
async function recentSessionsWithTrack(companyId: string, instructorId: string) {
  const BATCH = RECENT_SESSIONS * 3;
  const MAX_ROUNDS = 4;
  const out = [];
  for (let round = 0; round < MAX_ROUNDS && out.length < RECENT_SESSIONS; round++) {
    const rows = await prisma.roadSession.findMany({
      where: {
        companyId,
        instructorId,
        status: { not: "active" },
        surface: "road",
        pointCount: { gte: 2 },
      },
      // La riga mostra l'orario della guida in agenda: si ordina su quello
      // (un esame registrato prima del suo orario finiva sotto guide più
      // vecchie); a parità, l'avvio di Road.
      orderBy: [{ appointment: { startsAt: "desc" } }, { startedAt: "desc" }],
      skip: round * BATCH,
      take: BATCH,
      select: { ...sessionSelect, appointment: { select: appointmentSelect } },
    });
    const thumbs = await sessionThumbs(rows.map((r) => r.id));
    for (const r of rows) {
      const thumb = thumbs.get(r.id) ?? [];
      if (thumbHasTrack(thumb)) out.push({ ...r, thumb });
    }
    if (rows.length < BATCH) break;
  }
  return out.slice(0, RECENT_SESSIONS);
}

/**
 * Il resto della tab Road: allievi suggeriti col motivo (ordine deciso da
 * Tiziano: guida in agenda, esame vicino, fermo da più tempo, chi guidi più
 * spesso), briefing, ultima guida da chiudere col pagellino, ultime guide,
 * sede per il pin, prossimo uso di ogni auto oggi.
 */
async function roadTabExtras(
  ctx: RoadCtx,
  instructorId: string,
  now: Date,
  current: AppointmentRow | null,
  vehicleIds: string[],
  dayEnd: Date,
) {
  const since = new Date(now.getTime() - SUGGEST_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const [withMe, mySessions, hq, nextUses] = await Promise.all([
    prisma.autoscuolaAppointment.groupBy({
      by: ["studentId"],
      where: {
        companyId: ctx.companyId,
        instructorId,
        studentId: { not: null },
        groupLessonId: null,
        type: { notIn: [...ANY_EXAM_TYPES, "group_lesson"] },
        status: { notIn: ["cancelled", "proposal"] },
        startsAt: { gte: since, lt: now },
      },
      _count: { _all: true },
    }),
    recentSessionsWithTrack(ctx.companyId, instructorId),
    prisma.autoscuolaLocation.findFirst({
      where: { companyId: ctx.companyId, isDefault: true, archivedAt: null, latitude: { not: null }, longitude: { not: null } },
      select: { name: true, latitude: true, longitude: true },
    }),
    vehicleIds.length
      ? prisma.autoscuolaAppointment.findMany({
          where: {
            companyId: ctx.companyId,
            vehicleId: { in: vehicleIds },
            status: { notIn: FREE_BUSY_STATUSES_EXCLUDED },
            startsAt: { gt: now, lt: dayEnd },
          },
          orderBy: { startsAt: "asc" },
          select: { vehicleId: true, startsAt: true },
        })
      : Promise.resolve([] as Array<{ vehicleId: string | null; startsAt: Date }>),
  ]);

  const vehicleNextUse = new Map<string, string>();
  for (const r of nextUses) {
    if (r.vehicleId && !vehicleNextUse.has(r.vehicleId)) vehicleNextUse.set(r.vehicleId, r.startsAt.toISOString());
  }

  // Candidati: chi ho guidato negli ultimi 60 giorni + l'allievo della guida in agenda.
  const counts = new Map<string, number>();
  for (const r of withMe) if (r.studentId) counts.set(r.studentId, r._count._all);
  const agendaStudentId = current?.studentId ?? null;
  const ids = [...new Set([...(agendaStudentId ? [agendaStudentId] : []), ...counts.keys()])].slice(0, 60);

  let suggestions: ReturnType<typeof rankSuggestions> = [];
  if (ids.length) {
    const [members, users, done, exams] = await Promise.all([
      prisma.companyMember.findMany({
        where: { companyId: ctx.companyId, userId: { in: ids }, autoscuolaRole: "STUDENT" },
        select: { userId: true, licenseCategory: true, studentPhase: true },
      }),
      prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: ctx.companyId,
          studentId: { in: ids },
          type: { notIn: [...ANY_EXAM_TYPES] },
          status: { in: ["completed", "checked_in"] },
          startsAt: { lt: now },
        },
        select: { studentId: true, startsAt: true, endsAt: true },
      }),
      prisma.autoscuolaAppointment.findMany({
        where: {
          companyId: ctx.companyId,
          studentId: { in: ids },
          type: "esame",
          status: { notIn: ["cancelled", "proposal"] },
          startsAt: { gte: now },
        },
        orderBy: { startsAt: "asc" },
        select: { studentId: true, startsAt: true },
      }),
    ]);
    const nameOf = new Map(users.map((u) => [u.id, u.name]));
    const candidates: SuggestionCandidate[] = [];
    for (const m of members) {
      // Solo chi è in pratica (non teoria, non già patentato).
      if (m.studentPhase !== "PRATICA") continue;
      const mine = done.filter((d) => d.studentId === m.userId);
      candidates.push({
        id: m.userId,
        name: nameOf.get(m.userId) ?? "Allievo",
        licenseCategory: m.licenseCategory,
        withMe: counts.get(m.userId) ?? 0,
        doneCount: mine.length,
        doneMinutes: mine.reduce((sum, d) => sum + (lessonEnd(d).getTime() - d.startsAt.getTime()) / 60000, 0),
        lastDoneAt: mine.reduce<Date | null>((max, d) => (!max || d.startsAt > max ? d.startsAt : max), null),
        nextExamAt: exams.find((e) => e.studentId === m.userId)?.startsAt ?? null,
        agendaAt: m.userId === agendaStudentId && current ? current.startsAt : null,
      });
    }
    // Uno in più: se il primo è quello della guida in agenda, la tab lo mostra
    // in cima e propone gli altri come «Parti con un altro allievo».
    suggestions = rankSuggestions(candidates, now, 4);
  }

  const briefings = Object.fromEntries(await loadBriefings(ctx.companyId, suggestions.map((s) => s.id)));

  // Ultima guida da chiudere: mia, finita da poco, pagellino acceso e ancora
  // vuoto. Road novembre (R1): basta UNA voce votata per considerarlo chiuso —
  // le voci non toccate restano «non valutate» di proposito (REG-727), quindi
  // «tutte le voci» lo faceva richiedere di nuovo alla guida dopo.
  let toClose = null;
  // REG-829: il promemoria vale anche per una guida chiusa SENZA percorso
  // (Tiziano 3/12): si guarda l'ultima sessione in assoluto, non la lista
  // filtrata, e si manda la sessione dentro `toClose` (la app non la trova
  // più fra le ultime guide).
  const last = await prisma.roadSession.findFirst({
    where: { companyId: ctx.companyId, instructorId, status: { not: "active" } },
    orderBy: { startedAt: "desc" },
    select: { ...sessionSelect, appointment: { select: appointmentSelect } },
  });
  if (
    last?.endedAt &&
    // R4: Road Exam non ha pagellino. REG-801: nei gruppi il pagellino è per
    // allievo e si chiude dal riepilogo, non da questo promemoria.
    roadSessionMode(last.mode) === "lesson" &&
    ctx.limits.evaluationSheetEnabled === true &&
    now.getTime() - last.endedAt.getTime() <= TO_CLOSE_HOURS * 60 * 60 * 1000 &&
    last.appointment.status !== "cancelled"
  ) {
    const [total, scored] = await Promise.all([
      prisma.autoscuolaEvaluationItem.count({ where: { companyId: ctx.companyId, archivedAt: null } }),
      prisma.autoscuolaAppointmentEvaluation.count({
        where: { appointmentId: last.appointmentId, OR: [{ score: { not: null } }, { notApplicable: true }] },
      }),
    ]);
    if (total > 0 && scored === 0) {
      const [counts, thumbs] = await Promise.all([markerCounts([last.id]), sessionThumbs([last.id])]);
      toClose = {
        sessionId: last.id,
        appointmentId: last.appointmentId,
        evalTotal: total,
        evalDone: scored,
        session: {
          ...sessionDTO(last, last.appointment.startsAt),
          ...markerSummary(counts, last.id),
          lesson: await sessionLessonDTO(last, last.appointment, last.startedAt, {}, false),
          thumb: thumbs.get(last.id) ?? [],
        },
      };
    }
  }

  const sessionCounts = await markerCounts(mySessions.map((s) => s.id));
  const recentSessions = await Promise.all(
    mySessions.map(async (s) => ({
      ...sessionDTO(s, s.appointment.startsAt),
      ...markerSummary(sessionCounts, s.id),
      lesson: await sessionLessonDTO(s, s.appointment, s.startedAt, {}, false),
      thumb: s.thumb,
    })),
  );

  return {
    suggestions,
    briefings,
    toClose,
    recentSessions,
    headquarters: hq
      ? { name: hq.name, lat: Number(hq.latitude), lng: Number(hq.longitude) }
      : null,
    vehicleNextUse,
  };
}

/** Finestra del server per «Annulla» (la mobile la mostra per 10 secondi). */
export const ROAD_UNDO_WINDOW_SEC = 15;

/**
 * «Annulla» nei primi secondi di una guida avviata da Road (avvio sbagliato):
 * la sessione sparisce e la guida esce da agenda e storico come «Rimuovi dallo
 * storico» (credito reso; la pausa dopo la guida la libera il trigger del DB).
 * Solo la propria guida nata da Road, solo entro la finestra.
 */
export async function undoFreeRoadSession(input: { sessionId?: unknown }) {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return fail("Reglo Road non è attivo per questa autoscuola.", "ROAD_DISABLED");
    if (typeof input?.sessionId !== "string") return fail("Sessione mancante.");
    const instructorId = await ownInstructorId(ctx);
    if (!instructorId) return fail("Non autorizzato.", "FORBIDDEN");
    const session = await prisma.roadSession.findFirst({
      where: { id: input.sessionId, companyId: ctx.companyId },
      select: { id: true, instructorId: true, startedAt: true, appointmentId: true, appointment: { select: { bookingSource: true } } },
    });
    if (!session) return fail("Sessione Road non trovata.", "NOT_FOUND");
    if (session.instructorId !== instructorId) return fail("Questa guida non è tua.", "FORBIDDEN");
    if (session.appointment.bookingSource !== BOOKING_SOURCE.road) {
      return fail("Si annulla così solo una guida avviata da Road.", "NOT_FREE");
    }
    if (Date.now() - session.startedAt.getTime() > ROAD_UNDO_WINDOW_SEC * 1000) {
      return fail("Ormai la guida è partita: chiudila con «Termina».", "UNDO_EXPIRED");
    }
    await prisma.roadSession.delete({ where: { id: session.id } });
    const { removeAppointmentFromRecord } = await import("@/lib/autoscuole/operational-cancellation");
    const removed = await removeAppointmentFromRecord({
      companyId: ctx.companyId,
      appointmentId: session.appointmentId,
      actorUserId: ctx.membership.userId,
      refundCredit: true,
    });
    if (!removed.success) return fail(removed.message ?? "Impossibile annullare la guida.");
    return ok({ appointmentId: session.appointmentId });
  } catch (error) {
    return fail(formatError(error));
  }
}

// ─── R4 Road Exam ────────────────────────────────────────────────────────────

const examRowSelect = {
  id: true,
  companyId: true,
  type: true,
  status: true,
  startsAt: true,
  instructorId: true,
  examiners: true,
  coInstructors: { select: { instructorId: true } },
  roadSession: { select: { id: true } },
} satisfies Prisma.AutoscuolaAppointmentSelect;

/**
 * Avvia (o riprende) Road Exam su un esame: `appointmentIds` = le sue righe (una
 * per allievo, come le manda la scheda esame). La sessione si àncora alla riga
 * con l'id più piccolo; `studentId` null. Possono avviarla l'istruttore
 * dell'esame, i co-istruttori e il titolare; esame senza istruttore =
 * qualunque istruttore. Niente controllo d'orario: l'esame si registra quando
 * c'è (anche in anticipo o in ritardo), ma solo il giorno dell'esame.
 */
export async function startRoadExamSession(input: { appointmentIds?: unknown }) {
  try {
    const ctx = await roadContext();
    if (!ctx.roadEnabled) return fail("Reglo Road non è attivo per questa autoscuola.", "ROAD_DISABLED");
    const ids = Array.isArray(input?.appointmentIds)
      ? [...new Set(input.appointmentIds.filter((x): x is string => typeof x === "string"))].slice(0, 50)
      : [];
    if (!ids.length) return fail("Esame mancante.");
    const rows = await prisma.autoscuolaAppointment.findMany({
      where: { id: { in: ids }, companyId: ctx.companyId },
      select: examRowSelect,
    });
    if (!rows.length || rows.length !== ids.length) return fail("Esame non trovato.", "NOT_FOUND");
    if (rows.some((r) => r.type !== "esame")) return fail("Road Exam funziona solo sugli esami.", "NOT_ELIGIBLE");
    const startsAt = rows[0].startsAt.getTime();
    if (rows.some((r) => r.startsAt.getTime() !== startsAt)) return fail("Le righe non sono dello stesso esame.", "INVALID");

    const instructorId = await ownInstructorId(ctx);
    const allowed = canStartRoadExam(
      rows.map((r) => ({ instructorId: r.instructorId, coInstructorIds: r.coInstructors.map((c) => c.instructorId) })),
      { isOwner: canSeeAll(ctx), instructorId },
    );
    if (!allowed) return fail("Puoi registrare solo gli esami che accompagni.", "FORBIDDEN");

    // Ripresa: una riga dell'esame ha già la sua sessione.
    const existing = rows.find((r) => r.roadSession)?.roadSession?.id;
    if (existing) {
      const detail = await prisma.roadSession.findUnique({
        where: { id: existing },
        select: { ...sessionSelect, appointment: { select: appointmentSelect } },
      });
      if (detail) {
        return ok({
          ...sessionDTO(detail, detail.appointment.startsAt),
          lesson: await sessionLessonDTO(detail, detail.appointment, detail.startedAt, ctx.limits, true),
          resumed: true,
        });
      }
    }

    const anchor = examAnchorRow(rows);
    if (!anchor) return fail("L'esame è stato annullato.", "NOT_ELIGIBLE");
    const now = new Date();
    if (romeDayBounds(now).start.getTime() > startsAt || romeDayBounds(now).end.getTime() <= startsAt) {
      return fail("Road Exam si usa il giorno dell'esame.", "NOT_TODAY");
    }

    await prisma.roadSession.updateMany({
      where: {
        companyId: ctx.companyId,
        status: "active",
        OR: [...(instructorId ? [{ instructorId }] : []), { startedById: ctx.membership.userId }],
      },
      data: { status: "abandoned", endedAt: now },
    });
    const created = await prisma.roadSession.create({
      data: {
        companyId: ctx.companyId,
        appointmentId: anchor.id,
        instructorId,
        studentId: null,
        vehicleId: null,
        startedAt: now,
        mode: "exam",
        examiners: examRowsExaminers(rows),
        startedById: ctx.membership.userId,
      },
      select: { ...sessionSelect, appointment: { select: appointmentSelect } },
    });
    return ok({
      ...sessionDTO(created, created.appointment.startsAt),
      lesson: await sessionLessonDTO(created, created.appointment, created.startedAt, ctx.limits, true),
      resumed: false,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return startRoadExamSession(input); // doppio tap: la seconda chiamata riprende
    }
    return fail(formatError(error));
  }
}

/**
 * Fine Road Exam: la traccia pulita diventa un percorso d'esame (origin "exam")
 * sotto gli esaminatori scritti sull'esame in quel momento. Una volta sola per
 * sessione; meno di 2 punti = niente percorso.
 */
export async function saveExamRouteFromSession(sessionId: string, companyId: string, userId: string | null) {
  const s = await prisma.roadSession.findFirst({
    where: { id: sessionId, companyId, mode: "exam" },
    select: { id: true, cleanTrack: true, appointment: { select: { id: true, startsAt: true, instructorId: true, companyId: true } } },
  });
  if (!s) return null;
  const already = await prisma.roadExamRoute.findFirst({ where: { companyId, sourceSessionId: sessionId }, select: { id: true } });
  if (already) return already.id;
  const clean = storedCleanTrack(s.cleanTrack);
  const raw = clean?.path?.length ? clean.path : (await loadTrack(sessionId)).map((p) => [p[1], p[2]] as LatLng);
  if (raw.length < 2) return null;
  const path = simplifyPath(raw as LatLng[]);
  const info = await examLessonInfo(s.appointment);
  const site = info.place;
  const row = await prisma.roadExamRoute.create({
    data: {
      companyId,
      name: examRouteName(s.appointment.startsAt, info.examiners),
      examSite: site,
      licenseCategories: [],
      waypoints: waypointsFromTrack(raw as LatLng[], EXAM_ROUTE_MAX_WAYPOINTS) as unknown as Prisma.InputJsonValue,
      path: path as unknown as Prisma.InputJsonValue,
      lengthMeters: pathLengthMeters(path),
      sourceSessionId: sessionId,
      createdById: userId,
      examiners: info.examiners,
      origin: "exam",
      examAt: s.appointment.startsAt,
      startStreet: await streetAt(path[0][0], path[0][1]),
    },
    select: { id: true },
  });
  await prisma.roadSession.update({ where: { id: sessionId }, data: { examiners: info.examiners } });
  invalidateRoadHotspots(companyId);
  return row.id;
}

/**
 * R4c «Prova il percorso»: a guida in corso l'istruttore mette nel giro un
 * percorso d'esame (di un esaminatore); `examRouteId` null lo toglie. La tappa
 * la costruisce il server dal percorso salvato; la copertura a fine guida passa
 * da `planReached` come per il giro scelto alla partenza.
 */
export async function setRoadSessionExamRoute(sessionId: string, input: { examRouteId?: unknown }) {
  try {
    const ctx = await roadContext();
    const loaded = await loadOwnSession(ctx, sessionId);
    if ("error" in loaded) return loaded.error!;
    const { session } = loaded;
    if (session.status !== "active") return fail("La guida è chiusa.", "SESSION_CLOSED");
    if (roadSessionMode(session.mode) === "exam") return fail("Durante Road Exam non si prova un percorso.", "EXAM_MODE");
    const routeId = input?.examRouteId;
    let stop = null;
    if (routeId != null) {
      if (typeof routeId !== "string") return fail("Percorso non valido.", "INVALID");
      const route = await prisma.roadExamRoute.findFirst({
        where: { id: routeId, companyId: ctx.companyId, archivedAt: null },
        select: { id: true, name: true, path: true },
      });
      if (!route) return fail("Percorso non trovato.", "NOT_FOUND");
      stop = examStopFromRoute({ id: route.id, name: route.name, path: (Array.isArray(route.path) ? route.path : []) as LatLng[] });
      if (!stop) return fail("Il percorso non ha una linea.", "INVALID");
    }
    const plan = planWithExamStop(parseStoredPlan(session.plan) ?? null, stop);
    await prisma.roadSession.update({
      where: { id: sessionId },
      data: { plan: plan ? (plan as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
    });
    return ok({ plan });
  } catch (error) {
    return fail(formatError(error));
  }
}
