/**
 * REG-882 O3 — dalle tabelle estratte nelle pagine del Portale a una lettura
 * (`PortaleReading`) e a un riepilogo di soli numeri. File puro.
 *
 * Ogni tabella si prova con tutti i parser: vale il primo che riconosce righe.
 * Le tabelle non riconosciute restano «sconosciute» (solo intestazioni e numero
 * di righe, per tarare). Il riepilogo è ciò che si può mostrare o loggare: mai
 * nomi, codici fiscali, marche o date.
 */
import type { PortaleReading } from "./map";
import { parseCandidateSituation, parseDrivingLessons, parseExamBookings, parseExamRequests, parseExamSessions, parsePinkSheets, type PortaleTable } from "./parse";

export type CollectedReading = PortaleReading & {
  drivingLessons: ReturnType<typeof parseDrivingLessons>;
  examSessions: ReturnType<typeof parseExamSessions>;
  candidates: ReturnType<typeof parseCandidateSituation>;
  unknownTables: { headers: string[]; rowCount: number }[];
};

export function emptyReading(readAt: string): CollectedReading {
  return { requests: [], pinkSheets: [], bookings: [], drivingLessons: [], examSessions: [], candidates: [], unknownTables: [], readAt };
}

/** Aggiunge alla lettura le tabelle di una pagina. */
export function addTables(reading: CollectedReading, tables: PortaleTable[]): CollectedReading {
  for (const t of tables) {
    if (!t.headers.length || !t.rows.length) continue;
    const requests = parseExamRequests(t);
    if (requests.length) {
      reading.requests.push(...requests);
      continue;
    }
    const pink = parsePinkSheets(t);
    if (pink.length) {
      reading.pinkSheets.push(...pink);
      continue;
    }
    const lessons = parseDrivingLessons(t);
    if (lessons.length) {
      reading.drivingLessons.push(...lessons);
      continue;
    }
    const sessions = parseExamSessions(t);
    if (sessions.length) {
      reading.examSessions.push(...sessions);
      continue;
    }
    // Prima delle prenotazioni: la Situazione candidati ha anche persone e date, ma in più lo stato.
    const candidates = parseCandidateSituation(t);
    if (candidates.length) {
      reading.candidates.push(...candidates);
      continue;
    }
    const bookings = parseExamBookings(t);
    if (bookings.length) {
      reading.bookings.push(...bookings);
      continue;
    }
    reading.unknownTables.push({ headers: t.headers, rowCount: t.rows.length });
  }
  return reading;
}

export type ReadingSummary = {
  requests: number;
  requestsByStatus: Record<string, number>;
  requestsWithoutStatus: number;
  pinkSheets: number;
  pinkSheetsExpiringIn60Days: number;
  drivingLessons: number;
  drivingLessonsByModule: Record<string, number>;
  bookings: number;
  bookingsByKind: Record<string, number>;
  examSessions: number;
  examSessionsByKind: Record<string, number>;
  examSessionsWithSchoolSeats: number;
  /** Valori di «Stato» e «F.O» (elenchi del Portale, non dati di persone) per tarare il significato. */
  examSessionStatuses: Record<string, number>;
  examSessionFo: Record<string, number>;
  /** Prima e ultima data delle sedute lette (per capire se 200 è un limite di pagina). */
  examSessionsRange: [string, string] | null;
  candidates: number;
  candidatesByKind: Record<string, number>;
  candidatesByStatus: Record<string, number>;
  /** Valori grezzi di «Stato» (elenco del Portale) per tarare `candidateStatus`. */
  candidateStatusesRaw: Record<string, number>;
  candidatesRange: [string, string] | null;
  unknownTables: { headers: string[]; rowCount: number }[];
};

const bump = (m: Record<string, number>, k: string) => {
  m[k] = (m[k] ?? 0) + 1;
};

/** Conta valori da elenco: passano in chiaro solo parole maiuscole corte, il resto mascherato. */
function countEnum(values: (string | null)[], mask: (v: string) => string) {
  const out: Record<string, number> = {};
  for (const v of values) bump(out, v === null ? "∅" : /^[A-Z][A-Z .]{0,19}$/.test(v) ? v : mask(v));
  return out;
}

function count(keys: string[]) {
  const out: Record<string, number> = {};
  for (const k of keys) bump(out, k);
  return out;
}

function sessionRange(dates: (string | null)[]): [string, string] | null {
  const d = dates.filter((x): x is string => Boolean(x)).sort();
  return d.length ? [d[0], d[d.length - 1]] : null;
}

/**
 * Solo numeri. Le intestazioni delle tabelle sconosciute passano dal
 * filtro di `maskHeader` (chi chiama passa quello di `lib/portale/structure`).
 */
export function summarizeReading(r: CollectedReading, maskHeader: (h: string) => string, today = new Date()): ReadingSummary {
  const byStatus: Record<string, number> = {};
  let noStatus = 0;
  for (const q of r.requests) {
    if (q.status) bump(byStatus, q.status);
    else noStatus++;
  }
  const limit = new Date(today.getTime() + 60 * 86_400_000).toISOString().slice(0, 10);
  const now = today.toISOString().slice(0, 10);
  const byModule: Record<string, number> = {};
  for (const l of r.drivingLessons) bump(byModule, l.module ?? "?");
  const byKind: Record<string, number> = {};
  for (const b of r.bookings) bump(byKind, b.kind ?? "?");
  const sessionsByKind: Record<string, number> = {};
  for (const x of r.examSessions) bump(sessionsByKind, x.kind ?? "?");
  return {
    requests: r.requests.length,
    requestsByStatus: byStatus,
    requestsWithoutStatus: noStatus,
    pinkSheets: r.pinkSheets.length,
    pinkSheetsExpiringIn60Days: r.pinkSheets.filter((p) => p.expiresAt && p.expiresAt >= now && p.expiresAt <= limit).length,
    drivingLessons: r.drivingLessons.length,
    drivingLessonsByModule: byModule,
    bookings: r.bookings.length,
    bookingsByKind: byKind,
    examSessions: r.examSessions.length,
    examSessionsByKind: sessionsByKind,
    examSessionsWithSchoolSeats: r.examSessions.filter((x) => (x.schoolFree ?? 0) > 0).length,
    examSessionStatuses: countEnum(r.examSessions.map((x) => x.statusRaw), maskHeader),
    examSessionFo: countEnum(r.examSessions.map((x) => x.foRaw), maskHeader),
    examSessionsRange: sessionRange(r.examSessions.map((x) => x.date)),
    candidates: r.candidates.length,
    candidatesByKind: count(r.candidates.map((x) => x.kind ?? "?")),
    candidatesByStatus: count(r.candidates.map((x) => x.status ?? "?")),
    candidateStatusesRaw: countEnum(r.candidates.map((x) => x.statusRaw), maskHeader),
    candidatesRange: sessionRange(r.candidates.map((x) => x.date)),
    unknownTables: r.unknownTables.map((t) => ({ headers: t.headers.map(maskHeader), rowCount: t.rowCount })),
  };
}
