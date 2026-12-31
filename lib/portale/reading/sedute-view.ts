/**
 * REG-882 — sezione «Sedute d'esame» (tavola B approvata da Tiziano il 23/12):
 * dalle righe lette su SUPE ai dati della vista. File puro, niente DB.
 */
import type { ExamSessionRow } from "./parse";

export type SedutaView = {
  id: string;
  /** Giorno della seduta, ISO `aaaa-mm-gg`. */
  date: string;
  /** Ultimo giorno per prenotare, ISO, se il Portale lo dice. */
  deadline: string | null;
  kind: "driving" | "theory" | null;
  exam: string;
  where: string;
  /** Solo la località («Torino Nord»), per «Nuovo esame». */
  place: string | null;
  /** Posti liberi per l'autoscuola (posti suoi meno quelli già presi da lei). */
  free: number;
  /** Posti riservati all'autoscuola. */
  schoolSeats: number;
};

export type SeduteData = { readAt: string | null; sedute: SedutaView[]; stato?: import("@/lib/portale/coda/stato-lettura").StatoLettura };

/** «MOTORIZZAZIONE DI TORINO» → «Motorizzazione di Torino» (articoli e preposizioni minuscoli, tranne in testa). */
const title = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s'-])\S/g, (c) => c.toUpperCase())
    .replace(/(?!^)\b(Di|Del|Della|Dei|Da|E|In|Al|Alla|Sul|Sulla)\b/g, (w) => w.toLowerCase());

export function sedutePerVista(rows: ExamSessionRow[]): SedutaView[] {
  return rows
    .filter((r) => r.date && r.schoolSeats !== null && r.schoolFree !== null)
    .map((r, i) => ({
      id: `${r.date}-${r.office ?? ""}-${r.locationCode ?? ""}-${r.room ?? ""}-${i}`,
      date: r.date!,
      deadline: r.bookingDeadline,
      kind: r.kind,
      exam: r.kind === "driving" ? "Esame di guida" : r.kind === "theory" ? "Esame di teoria" : title(r.examRaw ?? "Esame"),
      where: [r.place ? title(r.place) : null, r.room ? `aula ${r.room}` : null, r.shifts ? (r.shifts === 1 ? "1 turno" : `${r.shifts} turni`) : null]
        .filter(Boolean)
        .join(" · "),
      place: r.place ? title(r.place) : null,
      free: r.schoolFree!,
      schoolSeats: r.schoolSeats!,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || b.free - a.free);
}

export type SeduteFiltro = { soloLiberi: boolean; tipo: "tutti" | "driving" | "theory" };

export function filtraSedute(list: SedutaView[], f: SeduteFiltro) {
  return list.filter((s) => (!f.soloLiberi || s.free > 0) && (f.tipo === "tutti" || s.kind === f.tipo));
}

/** Giorno → sedute (già filtrate per tipo, NON per posti: i giorni pieni si vedono barrati). */
export function perGiorno(list: SedutaView[]) {
  const m = new Map<string, SedutaView[]>();
  for (const s of list) m.set(s.date, [...(m.get(s.date) ?? []), s]);
  return m;
}

/** Primo giorno con posti liberi (da oggi in poi), o il primo giorno con sedute. */
export function giornoIniziale(list: SedutaView[], today: string) {
  const futuri = list.filter((s) => s.date >= today);
  return (futuri.find((s) => s.free > 0) ?? futuri[0] ?? list.find((s) => s.free > 0) ?? list[0])?.date ?? null;
}

export const posti = (n: number) => (n === 1 ? "1 posto libero" : `${n} posti liberi`);
