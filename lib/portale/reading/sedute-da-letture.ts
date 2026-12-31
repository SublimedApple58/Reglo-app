/**
 * REG-882 piano 020 fase 2 — dalle LETTURE salvate della coda (`PortaleLettura`, tipo `sedute`) alle righe
 * della pagina «Sedute d'esame» (`ExamSessionRow`, le stesse del vecchio lettore). File puro, niente DB.
 *
 * SUPE › Sessioni Approvate [VERO 28–30/12] ha «Cand. Poss.» e «Cand. Pren.» della seduta, non i posti
 * riservati all'autoscuola («Cand. Poss. Aut.» della vecchia tabella). Interpretazione NOSTRA, da confermare
 * con Tiziano (piano 020, domande aperte): posti = possibili, liberi = possibili − prenotati.
 */
import type { SedutaApprovata } from "@/lib/portale/bot/flussi/supe";

import type { ExamSessionRow } from "./parse";

/** «gg/mm/aaaa» → «aaaa-mm-gg»; altro = null. */
export function dataIso(s: string | undefined | null): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((s ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

const numero = (s: string | undefined | null) => {
  const t = (s ?? "").trim();
  return /^\d+$/.test(t) ? Number(t) : null;
};
const testo = (s: string | undefined | null) => {
  const t = (s ?? "").trim();
  return t ? t : null;
};

/** Una seduta approvata letta dal bot → riga della pagina. */
export function rigaDaSedutaApprovata(s: SedutaApprovata): ExamSessionRow {
  const e = (s.esame ?? "").toLowerCase();
  const poss = numero(s.candidatiPossibili);
  const pren = numero(s.candidatiPrenotati);
  return {
    date: dataIso(s.data),
    bookingDeadline: dataIso(s.limitePrenotazione),
    examRaw: testo(s.esame),
    kind: /guid|pratic/.test(e) ? "driving" : /quiz|teori|scritt|oral/.test(e) ? "theory" : null,
    foRaw: testo(s.fascia),
    office: testo(s.ufficio),
    locationCode: testo(s.localita),
    room: testo(s.aula),
    shifts: numero(s.turni),
    examiners: numero(s.esaminatori),
    seats: poss,
    booked: pren,
    schoolSeats: poss,
    schoolBooked: pren,
    schoolFree: poss !== null && pren !== null ? Math.max(0, poss - pren) : null,
    place: testo(s.descrizioneLocalita),
    statusRaw: testo(s.stato),
  };
}

type LetturaSedute = { valore: unknown; lettoAt: Date | string };

/**
 * Tutte le letture `sedute` salvate (una per tipo d'esame e finestra) → righe uniche. Una seduta uscita in
 * più letture tiene la riga della lettura più recente. `readAt` = la lettura più recente; null se nessuna
 * lettura ha righe valide (la pagina allora usa la lettura vecchia, se c'è).
 */
export function seduteDaLetture(letture: LetturaSedute[]): { readAt: string; rows: ExamSessionRow[] } | null {
  const ordinate = [...letture].sort((a, b) => new Date(b.lettoAt).getTime() - new Date(a.lettoAt).getTime());
  const viste = new Map<string, ExamSessionRow>();
  for (const l of ordinate) {
    if (!Array.isArray(l.valore)) continue;
    for (const s of l.valore as SedutaApprovata[]) {
      if (!s || typeof s !== "object") continue;
      const r = rigaDaSedutaApprovata(s);
      if (!r.date) continue;
      const k = [r.date, r.examRaw, r.foRaw, r.office, r.locationCode, r.room].join("|");
      if (!viste.has(k)) viste.set(k, r);
    }
  }
  if (!viste.size) return null;
  return { readAt: new Date(ordinate[0].lettoAt).toISOString(), rows: [...viste.values()].slice(0, 500) };
}
