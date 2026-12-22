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
import { parseDrivingLessons, parseExamBookings, parseExamRequests, parsePinkSheets, type PortaleTable } from "./parse";

export type CollectedReading = PortaleReading & {
  drivingLessons: ReturnType<typeof parseDrivingLessons>;
  unknownTables: { headers: string[]; rowCount: number }[];
};

export function emptyReading(readAt: string): CollectedReading {
  return { requests: [], pinkSheets: [], bookings: [], drivingLessons: [], unknownTables: [], readAt };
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
  unknownTables: { headers: string[]; rowCount: number }[];
};

const bump = (m: Record<string, number>, k: string) => {
  m[k] = (m[k] ?? 0) + 1;
};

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
    unknownTables: r.unknownTables.map((t) => ({ headers: t.headers.map(maskHeader), rowCount: t.rowCount })),
  };
}
