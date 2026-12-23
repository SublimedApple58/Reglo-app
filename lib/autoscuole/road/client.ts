/**
 * REG-638 Reglo Road — client tipizzato delle API web (`/api/autoscuole/road/**`).
 * Gira nel browser col cookie di sessione. I tipi ricalcano il contratto in
 * `docs/features/reglo-road.md` (sezione API).
 */

import type { CarColorKey } from "@/lib/autoscuole/road/car-colors";
import type { PlanReached, StoredPlan } from "@/lib/autoscuole/road/lesson-plan";

export type RoadLesson = {
  appointmentId: string;
  startsAt: string;
  endsAt: string;
  status: string;
  student: { id: string; name: string | null } | null;
  instructor: { id: string; name: string; color: string | null; phone?: string | null } | null;
  /** `licenseCategory` dal REG-753: AM/A1/A2/A = guida in moto. */
  vehicle: { id: string; name: string; plate: string | null; licenseCategory?: string } | null;
  /** REG-753: l'auto al seguito di una guida moto (null se non prenotata o in auto). */
  followVehicle?: { id: string; name: string; plate: string | null } | null;
  /** REG-753: tipo guida moto («birilli» → all'avvio l'app propone, senza obbligo, di passare a «strada»). */
  motoLessonType?: string | null;
  /** Chiave variante colore dell'auto 3D (vedi car-colors.ts). */
  carColor: CarColorKey;
  /** R4 Road Exam: l'esame intero (in esame `student` è null). */
  exam?: { studentCount?: number | null } | null;
  /** REG-801: l'uscita di gruppo (in gruppo `student` è null). */
  group?: RoadGroupInfo | null;
};

/** REG-801: guida di gruppo in Road. `surface: "yard"` = piazzale (moto in Birilli), senza mappa. */
export type RoadGroupInfo = {
  groupLessonId: string;
  kind: "standard" | "moto";
  motoLessonType: string | null;
  surface: "road" | "yard";
  capacity: number;
  participantCount: number;
  /** Gli allievi dell'uscita (in «Oggi», prima di partire: gli iscritti). */
  names?: string[];
  /** Chi guida adesso (gruppi auto, a guida in corso). */
  driver?: { studentId: string; name: string } | null;
};

export type RoadGroupAttendance = "present" | "absent" | "left";

export type RoadParticipant = {
  appointmentId: string;
  studentId: string;
  name: string;
  attendance: RoadGroupAttendance;
  joinedAt: string | null;
  leftAt: string | null;
  vehicle: { id: string; name: string; plate: string | null; licenseCategory?: string; color?: string | null } | null;
  evaluation?: RoadEvaluation | null;
};

export type RoadTurn = { id: string; studentId: string; startedAt: string; endedAt: string | null };

export type RoadSessionStatus = "active" | "completed" | "abandoned";

export type RoadSession = {
  id: string;
  appointmentId: string;
  status: RoadSessionStatus;
  startedAt: string;
  endedAt: string | null;
  distanceMeters: number;
  durationSec: number;
  lastSeq: number;
  last: {
    lat: number;
    lng: number;
    speed: number | null;
    heading: number | null;
    street: string | null;
    at: string | null;
  } | null;
  /** REG-648: il giro scelto alla partenza (null = senza giro) e, a fine guida, le tappe raggiunte. */
  plan?: StoredPlan | null;
  planReached?: PlanReached | null;
  /** REG-699: rientro stimato dal telefono (solo con il giro, solo a guida in corso). */
  etaAt?: string | null;
  /** "group" = guida di gruppo (REG-801). */
  mode?: "lesson" | "exam" | "group";
  surface?: "road" | "yard";
  groupLessonId?: string | null;
};

export type RoadMarker = {
  id: string;
  clientId: string;
  kind: string;
  label: string;
  note: string | null;
  lat: number;
  lng: number;
  street: string | null;
  /** «fatto bene» / «da migliorare»; null = neutra (segnalazioni prima del segno). */
  sentiment: "good" | "bad" | null;
  /** Road novembre R7: zona = tratto della strada percorsa di 50 | 100 | 200 m (null/assente = punto). */
  extentM?: number | null;
  /** R7: il tratto [lat, lng][] (null = non calcolato o lontano dalla traccia: si mostra il punto). */
  extent?: Array<[number, number]> | null;
  /** REG-801: nei gruppi, l'allievo della segnalazione. */
  studentId?: string | null;
  recordedAt: string;
  /** REG-832: firma «Modificata da / Aggiunta da Nome · data» (null = com'è nata in guida). */
  edited?: { by: string | null; at: string; added: boolean } | null;
};

/** Punto del percorso: [lat, lng, tMs]. */
export type RoadTrackPoint = [number, number, number];

export type RoadMarkerSummary = { markerCount: number; markerKinds: string[]; markerGood: number; markerBad: number };

export type RoadLiveSession = RoadSession &
  RoadMarkerSummary & { lesson: RoadLesson; recentMarkers: RoadMarker[] };

export type RoadHeadquartersStatus = { roadEnabled: boolean; missing: boolean; canEdit: boolean; sedeName?: string | null };

export type RoadLive = {
  now: string;
  /** La sede vera (`isDefault`), o null se non ha le coordinate. */
  base: { name: string; lat: number; lng: number } | null;
  /** REG-655: gli altri luoghi con le coordinate (segnaposto diverso dalla sede). */
  places?: Array<{ id: string; name: string; lat: number; lng: number }>;
  sessions: RoadLiveSession[];
  atBase: Array<{ id: string; name: string; plate: string | null; carColor: CarColorKey; freeUntil: string | null }>;
};

/** Percorso Road di una guida nel dettaglio allievo (`GET /road/students/[id]`). */
export type RoadStudentItem = RoadSession &
  RoadMarkerSummary & {
    thumb: Array<[number, number]>;
    /** REG-801: uscita di gruppo, la parte di questo allievo (il dettaglio si apre su di lui). */
    who?: string;
    /** REG-801: i suoi tratti, staccati (fra un turno e l'altro non si disegna niente). */
    thumbParts?: Array<Array<[number, number]>>;
  };

/** Punto dove l'allievo sbaglia più volte (REG-660, `loadStudentHotspots`). */
export type RoadStudentHotspot = {
  key: string;
  kind: string;
  label: string;
  lat: number;
  lng: number;
  street: string | null;
  errors: number;
  sessions: number;
  lastAt: string;
  note: string | null;
  checks: { better: number; worse: number };
  status: string;
  /** Zona: lunghezza e tratto (null = punto). */
  extentM?: number | null;
  extent?: Array<[number, number]> | null;
};

export type RoadStudentRoad = { items: RoadStudentItem[]; hotspots?: RoadStudentHotspot[] };

export type RoadTodayItem = RoadLesson & { road: (RoadSession & RoadMarkerSummary & { thumb?: Array<[number, number]> }) | null };

export type RoadHistoryItem = RoadSession & RoadMarkerSummary & { lesson: RoadLesson; thumb?: Array<[number, number]> };

export type RoadEvaluation = {
  items: Array<{ label: string; scaleMax: number; score: number | null; notApplicable: boolean }>;
  updatedAt: string;
};

/** REG-677: ripasso «Meglio / No» su un punto critico dell'allievo. */
export type RoadHotspotCheck = {
  id: string;
  clientId: string;
  hotspotKey: string;
  kind: string;
  label: string;
  lat: number;
  lng: number;
  outcome: "better" | "worse";
  recordedAt: string;
};

export type RoadDetail = RoadSession & {
  lesson: RoadLesson;
  markers: RoadMarker[];
  /** REG-677: i ripassi sui punti critici dell'allievo in questa guida (assente sul backend vecchio). */
  hotspotChecks?: RoadHotspotCheck[];
  track: RoadTrackPoint[];
  /** REG-665: soste di almeno 5 minuti (sempre presenti dal backend nuovo). */
  stops?: RoadStop[];
  evaluation?: RoadEvaluation | null;
  /** REG-801: gruppo, una riga per allievo (presenze, pagellino). */
  participants?: RoadParticipant[];
  /** REG-801: gruppo auto, i turni alla guida. */
  turns?: RoadTurn[];
  /**
   * REG-834: `allowed` = si possono aggiungere segnalazioni (guida singola
   * finita, non Road Exam); `otherInstructor` = la guida è di un collega,
   * prima di toccare le segnalazioni serve l'avviso.
   */
  edit?: { allowed: boolean; otherInstructor: boolean };
};

export type RoadStop = { lat: number; lng: number; startMs: number; endMs: number; minutes: number };

/** Punto critico (REG-643): dove gli allievi sbagliano più spesso. */
export type RoadHotspot = {
  key: string;
  kind: string;
  label: string;
  lat: number;
  lng: number;
  street: string | null;
  errors: number;
  students: number;
  sessions: number;
  lastAt: string;
  examRoutes: Array<{ id: string; name: string }>;
};

export type RoadHotspots = {
  from: string;
  to: string;
  hotspots: RoadHotspot[];
  totalErrors: number;
  examRoutes: number;
};

export type RoadHotspotDetail = {
  hotspot: RoadHotspot;
  sessions: Array<{
    id: string;
    startedAt: string;
    student: { id: string; name: string | null } | null;
    instructor: { id: string; name: string } | null;
    errors: number;
    lastAt: string;
  }>;
  students: Array<{ id: string; name: string | null; errors: number }>;
  hiddenSessions: number;
  /** Road novembre R7: i tratti [lat, lng][] delle segnalazioni «zona» (server vecchi: assente). */
  extents?: Array<{ sessionId: string; line: Array<[number, number]> }>;
};

export type RoadHotspotFilters = {
  from?: string | null;
  instructorId?: string | null;
  license?: string | null;
  kind?: string | null;
};

/** Percorso d'esame (REG-641), coordinate [lat, lng]. */
export type RoadExamRoute = {
  id: string;
  name: string;
  examSite: string | null;
  licenseCategories: string[];
  waypoints: Array<[number, number]>;
  path: Array<[number, number]>;
  lengthMeters: number;
  sourceSessionId: string | null;
  archivedAt: string | null;
  /** R4: esaminatori (vuoto = «Senza esaminatore»); assenti con server vecchi. */
  examiners?: string[];
  /** R4: "exam" = registrato con Road Exam, "drawn" = disegnato. */
  origin?: "drawn" | "exam";
  examAt?: string | null;
  createdAt?: string;
};

export type RoadExamRouteInput = {
  name: string;
  examSite: string | null;
  licenseCategories: string[];
  waypoints: Array<[number, number]>;
  path: Array<[number, number]>;
  sourceSessionId?: string | null;
  /** R4: il titolare assegna gli esaminatori. */
  examiners?: string[];
};

/** Bozza ricavata da una guida Road (scorciatoia «Usa come percorso d'esame»). */
export type RoadExamRouteDraft = {
  sourceSessionId: string;
  waypoints: Array<[number, number]>;
  path: Array<[number, number]>;
  lengthMeters: number;
};

export class RoadApiError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

type Envelope<T> = { success: true; data: T } | { success: false; message: string; code?: string };

async function call<T>(
  path: string,
  signal?: AbortSignal,
  init?: { method: "POST" | "PATCH" | "DELETE"; body?: unknown },
): Promise<T> {
  const res = await fetch(`/api/autoscuole/road${path}`, {
    cache: "no-store",
    credentials: "same-origin",
    signal,
    ...(init
      ? {
          method: init.method,
          headers: init.body !== undefined ? { "content-type": "application/json" } : undefined,
          body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        }
      : {}),
  });
  let body: Envelope<T>;
  try {
    body = (await res.json()) as Envelope<T>;
  } catch {
    throw new RoadApiError("Risposta non valida dal server.");
  }
  if (!body.success) throw new RoadApiError(body.message, body.code);
  return body.data;
}

function query(params: Record<string, string | number | null | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== "") q.set(k, String(v));
  }
  return q.toString();
}

export const roadApi = {
  live: (signal?: AbortSignal) => call<RoadLive>("/live", signal),
  headquarters: (signal?: AbortSignal) => call<RoadHeadquartersStatus>("/headquarters", signal),
  today: (signal?: AbortSignal) => call<RoadTodayItem[]>("/today", signal),
  history: (
    params: {
      from?: string | null;
      to?: string | null;
      instructorId?: string | null;
      studentId?: string | null;
      cursor?: string | null;
      limit?: number;
    },
    signal?: AbortSignal,
  ) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v != null && v !== "") q.set(k, String(v));
    }
    return call<{ items: RoadHistoryItem[]; nextCursor: string | null }>(`/history?${q}`, signal);
  },
  hotspots: (params: RoadHotspotFilters, signal?: AbortSignal) =>
    call<RoadHotspots>(`/hotspots?${query(params)}`, signal),
  hotspot: (key: string, params: RoadHotspotFilters, signal?: AbortSignal) =>
    call<RoadHotspotDetail>(`/hotspots/${encodeURIComponent(key)}?${query(params)}`, signal),
  examRoutes: (signal?: AbortSignal, opts?: { archived?: boolean }) =>
    call<RoadExamRoute[]>(opts?.archived ? "/exam-routes?archived=1" : "/exam-routes", signal),
  createExamRoute: (body: RoadExamRouteInput) =>
    call<RoadExamRoute>("/exam-routes", undefined, { method: "POST", body }),
  updateExamRoute: (id: string, body: Partial<RoadExamRouteInput> & { restore?: boolean }) =>
    call<RoadExamRoute>(`/exam-routes/${encodeURIComponent(id)}`, undefined, { method: "PATCH", body }),
  archiveExamRoute: (id: string) =>
    call<{ archived: true }>(`/exam-routes/${encodeURIComponent(id)}`, undefined, { method: "DELETE" }),
  /** Aggancio alle strade (REG-642): solo al rilascio di un punto o al salvataggio. */
  snapExamRoute: (waypoints: Array<[number, number]>, signal?: AbortSignal) =>
    call<{ segments: Array<Array<[number, number]>>; path: Array<[number, number]>; lengthMeters: number }>(
      "/exam-routes/snap",
      signal,
      { method: "POST", body: { waypoints } },
    ),
  examRouteFromSession: (body: { sessionId: string; fromMs?: number | null; toMs?: number | null }, signal?: AbortSignal) =>
    call<RoadExamRouteDraft>("/exam-routes/from-session", signal, { method: "POST", body }),
  student: (studentId: string, signal?: AbortSignal) =>
    call<RoadStudentRoad>(`/students/${encodeURIComponent(studentId)}`, signal),
  session: (id: string, signal?: AbortSignal) =>
    call<RoadDetail>(`/sessions/${encodeURIComponent(id)}`, signal),
  /** REG-834: la via sotto il mirino di «Aggiungi segnalazione». */
  streetAt: (lat: number, lng: number, signal?: AbortSignal) =>
    call<{ street: string | null }>(`/street?${query({ lat, lng })}`, signal),
  /**
   * REG-834: segnalazione aggiunta a guida finita (`manual`): il punto è quello
   * del mirino, l'ora la dà il server dal passaggio più vicino sul percorso.
   */
  addMarker: (
    sessionId: string,
    body: {
      clientId: string;
      kind: string;
      label: string;
      lat: number;
      lng: number;
      street?: string | null;
      sentiment: "good" | "bad";
      manual: true;
      confirmOtherInstructor?: boolean;
    },
  ) => call<RoadMarker>(`/sessions/${encodeURIComponent(sessionId)}/markers`, undefined, { method: "POST", body }),
  /** Road novembre R3: modifica di una segnalazione (titolare e istruttore della guida, sempre). */
  updateMarker: (
    sessionId: string,
    markerId: string,
    body: {
      kind?: string;
      sentiment?: "good" | "bad" | null;
      note?: string | null;
      lat?: number;
      lng?: number;
      extentM?: number | null;
      /** REG-832: conferma dell'avviso «Guida di <nome>» (guida di un collega). */
      confirmOtherInstructor?: boolean;
    },
  ) =>
    call<RoadMarker>(`/sessions/${encodeURIComponent(sessionId)}/markers/${encodeURIComponent(markerId)}`, undefined, {
      method: "PATCH",
      body,
    }),
  removeMarker: (sessionId: string, markerId: string, confirmOtherInstructor = false) =>
    call<unknown>(
      `/sessions/${encodeURIComponent(sessionId)}/markers/${encodeURIComponent(markerId)}${confirmOtherInstructor ? "?confirmOtherInstructor=1" : ""}`,
      undefined,
      { method: "DELETE" },
    ),
  track: (id: string, afterSeq: number, signal?: AbortSignal) =>
    call<{ lastSeq: number; points: RoadTrackPoint[] }>(
      `/sessions/${encodeURIComponent(id)}/track?afterSeq=${afterSeq}`,
      signal,
    ),
};
