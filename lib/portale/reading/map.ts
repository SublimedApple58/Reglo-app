/**
 * Dalla lettura del Portale alle pratiche di Reglo (REG-882, piano 014). File
 * puro: decide cosa cambiare su `AutoscuolaCase` e cosa mostrare nella vista
 * del Portale (`snapshot.sections`), senza scrivere niente.
 *
 * Abbinamento, dal più sicuro: marca operativa già salvata sulla pratica →
 * codice fiscale → cognome e nome (solo se uno e un solo allievo coincide).
 * Una riga che non si abbina non tocca niente: finisce nella vista e basta.
 */
import type { PortaleSection } from "@/lib/portale/snapshot";

import type { CandidateSituationRow, ExamBookingRow, ExamRequestRow, ExamSessionRow, MinistryStatus, PinkSheetRow } from "./parse";

export type CaseForMatch = {
  id: string;
  marcaOperativa: string | null;
  status: string;
  student: { taxCode: string | null; firstName: string | null; lastName: string | null };
};

export type PortaleReading = {
  requests: ExamRequestRow[];
  pinkSheets: PinkSheetRow[];
  bookings: ExamBookingRow[];
  /** «Situazione candidati» (SUPE): candidati dell'autoscuola sulle sedute. */
  candidates?: CandidateSituationRow[];
  /** Sedute d'esame dell'ufficio (SUPE): non toccano le pratiche, vanno solo nella vista. */
  examSessions?: ExamSessionRow[];
  readAt: string; // ISO
};

/** Cosa scrivere su una pratica. Solo i campi che la lettura conosce davvero. */
export type CasePatch = {
  caseId: string;
  marcaOperativa?: string;
  ministryProtocol?: string;
  ministryStatus?: string;
  paymentCode?: string;
  pinkSheetStatino?: string;
  pinkSheetIssuedAt?: string;
  pinkSheetExpiresAt?: string;
  theoryExamAt?: string;
  drivingExamAt?: string;
  /** Nuovo stato Reglo, se la lettura lo fa avanzare. */
  status?: string;
};

/** Stato Reglo dallo stato del Ministero (003 §2.3, §5.5). */
export function regloStatusFor(s: MinistryStatus | null): string | null {
  if (!s) return null;
  if (s === "ATTIVO" || s === "PAGATA_NON_PRENOTABILE") return "sent";
  if (s === "DA_PAGARE" || s === "PAGAMENTO_DA_RIPETERE") return "payment_retry";
  if (s.startsWith("BLOCCATO")) return "blocked";
  return "to_fix"; // annullata: da rifare, il credito si recupera
}

export const MINISTRY_STATUS_LABEL: Record<MinistryStatus, string> = {
  ATTIVO: "Attiva",
  BLOCCATO_REVERSIBILE: "Bloccata dall'ufficio",
  BLOCCATO_NON_REVERSIBILE: "Bloccata dall'ufficio",
  BLOCCATO_PRESENZA_OSTATIVO: "Bloccata: provvedimento ostativo",
  BLOCCATO_ASSENZA_MINORAZIONI: "Bloccata dall'ufficio",
  PAGATA_NON_PRENOTABILE: "Pagata, non ancora prenotabile",
  DA_PAGARE: "Da pagare",
  "ANNULLATO_UP_CON_CREDITO": "Annullata dall'ufficio, credito da recuperare",
  "ANNULLATO_AG-AU_CON_CREDITO": "Annullata, credito da recuperare",
  PAGAMENTO_DA_RIPETERE: "Pagamento da ripetere",
};

/** Stati Reglo che la lettura non deve far tornare indietro. */
const LATER = ["pink_sheet", "closed"];

const key = (a: string | null, b: string | null) => `${(a ?? "").trim().toUpperCase()}|${(b ?? "").trim().toUpperCase()}`;
const italian = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

function matcher(cases: CaseForMatch[]) {
  const byMarca = new Map(cases.filter((c) => c.marcaOperativa).map((c) => [c.marcaOperativa!.toUpperCase(), c]));
  const byCf = new Map(cases.filter((c) => c.student.taxCode).map((c) => [c.student.taxCode!.toUpperCase(), c]));
  const byName = new Map<string, CaseForMatch[]>();
  for (const c of cases) {
    const k = key(c.student.lastName, c.student.firstName);
    byName.set(k, [...(byName.get(k) ?? []), c]);
  }
  return (row: { marcaOperativa?: string | null; taxCode?: string | null; lastName: string | null; firstName: string | null }) => {
    if (row.marcaOperativa && byMarca.has(row.marcaOperativa)) return byMarca.get(row.marcaOperativa)!;
    if (row.taxCode && byCf.has(row.taxCode)) return byCf.get(row.taxCode)!;
    if (row.lastName && row.firstName) {
      const same = byName.get(key(row.lastName, row.firstName)) ?? [];
      if (same.length === 1) return same[0];
    }
    return null;
  };
}

export function mapPortaleReading(reading: PortaleReading, cases: CaseForMatch[]) {
  const match = matcher(cases);
  const patches = new Map<string, CasePatch>();
  const patch = (c: CaseForMatch) => {
    const p = patches.get(c.id) ?? { caseId: c.id };
    patches.set(c.id, p);
    return p;
  };
  const unmatched = { requests: 0, pinkSheets: 0, bookings: 0, candidates: 0 };

  for (const r of reading.requests) {
    const c = match(r);
    if (!c) {
      unmatched.requests++;
      continue;
    }
    const p = patch(c);
    if (r.marcaOperativa) p.marcaOperativa = r.marcaOperativa;
    if (r.protocollo) p.ministryProtocol = r.protocollo;
    if (r.status) p.ministryStatus = r.status;
    if (r.paymentCode) p.paymentCode = r.paymentCode;
    const next = regloStatusFor(r.status);
    if (next && !LATER.includes(c.status)) p.status = next;
  }

  for (const f of reading.pinkSheets) {
    const c = match(f);
    if (!c) {
      unmatched.pinkSheets++;
      continue;
    }
    const p = patch(c);
    if (f.statino) p.pinkSheetStatino = f.statino;
    if (f.issuedAt) p.pinkSheetIssuedAt = f.issuedAt;
    if (f.expiresAt) p.pinkSheetExpiresAt = f.expiresAt;
    if (c.status !== "closed") p.status = "pink_sheet";
  }

  for (const b of reading.bookings) {
    const c = match(b);
    if (!c || !b.date) {
      unmatched.bookings++;
      continue;
    }
    const p = patch(c);
    const at = `${b.date}T${b.time ?? "00:00"}:00`;
    if (b.kind === "theory") p.theoryExamAt = at;
    if (b.kind === "driving") p.drivingExamAt = at;
  }

  // Situazione candidati: una seduta annullata non diventa la data d'esame della pratica.
  for (const k of reading.candidates ?? []) {
    const c = match(k);
    if (!c || !k.date) {
      unmatched.candidates++;
      continue;
    }
    if (k.status === "cancelled") continue;
    const p = patch(c);
    const at = `${k.date}T${k.time ?? "00:00"}:00`;
    if (k.kind === "theory") p.theoryExamAt = at;
    if (k.kind === "driving") p.drivingExamAt = at;
  }

  return { patches: [...patches.values()], unmatched };
}

/** Le sezioni della vista del Portale (righe già leggibili, niente dati sanitari). */
export function sectionsFromReading(reading: PortaleReading): PortaleSection[] {
  const name = (r: { lastName: string | null; firstName: string | null }) =>
    [r.lastName, r.firstName].filter(Boolean).join(" ") || "Senza nome";
  return [
    {
      key: "pratiche",
      title: "Pratiche",
      readAt: reading.readAt,
      rows: reading.requests.map((r, i) => ({
        id: r.marcaOperativa ?? r.protocollo ?? `r${i}`,
        title: name(r),
        sub: [r.status ? MINISTRY_STATUS_LABEL[r.status] : r.statusRaw, r.marcaOperativa ? `marca ${r.marcaOperativa}` : null, r.insertedAt ? `inserita il ${italian(r.insertedAt)}` : null]
          .filter(Boolean)
          .join(" · "),
      })),
    },
    {
      key: "foglio-rosa",
      title: "Fogli rosa",
      readAt: reading.readAt,
      rows: reading.pinkSheets.map((f, i) => ({
        id: f.statino ?? `f${i}`,
        title: name(f),
        sub: [f.statino ? `statino ${f.statino}` : null, f.issuedAt ? `emesso il ${italian(f.issuedAt)}` : null, f.expiresAt ? `scade il ${italian(f.expiresAt)}` : null]
          .filter(Boolean)
          .join(" · "),
      })),
    },
    {
      key: "esami",
      title: "Esami",
      readAt: reading.readAt,
      rows: reading.bookings.map((b, i) => ({
        id: `${b.taxCode ?? name(b)}-${b.date}-${i}`,
        title: name(b),
        sub: [b.kind === "theory" ? "Teoria" : b.kind === "driving" ? "Guida" : null, b.date ? `${italian(b.date)}${b.time ? ` alle ${b.time}` : ""}` : null, b.place]
          .filter(Boolean)
          .join(" · "),
      })),
    },
    {
      key: "candidati",
      title: "Situazione candidati",
      readAt: reading.readAt,
      rows: (reading.candidates ?? []).map((k, i) => ({
        id: `${k.taxCode ?? name(k)}-${k.date}-${i}`,
        title: name(k),
        sub: [
          k.kind === "theory" ? "Teoria" : k.kind === "driving" ? "Guida" : k.examRaw,
          k.date ? `${italian(k.date)}${k.time ? ` alle ${k.time}` : ""}` : null,
          k.status ? CANDIDATE_STATUS_LABEL[k.status] : k.statusRaw,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    },
  ];
}

const CANDIDATE_STATUS_LABEL: Record<NonNullable<CandidateSituationRow["status"]>, string> = {
  booked: "Prenotato",
  cancelled: "Annullato",
  passed: "Idoneo",
  failed: "Non idoneo",
  absent: "Assente",
};

const short = (iso: string | null) => (iso ? italian(iso).slice(0, 5) : null);

/**
 * W1 sedute (23/12, intestazioni vere del W0): una riga per seduta, in ordine
 * di data. «Cand. Poss. Aut.» = posti che l'autoscuola può usare, «Cand. Pren.
 * Aut.» = quelli già presi da lei (🟡 da confermare nel giro di conferma).
 * «F.O», «Turno per assenti» e la colonna a due lettere senza nome non si
 * mostrano. NON è ancora in `sectionsFromReading`: 200 righe in fila nella
 * vista non vanno bene, come mostrarle (filtri, solo posti liberi…) lo decide
 * la tavola di design.
 */
export function sessionsSection(rows: ExamSessionRow[], readAt: string): PortaleSection {
  const kind = (k: ExamSessionRow["kind"], raw: string | null) => (k === "driving" ? "Guida" : k === "theory" ? "Teoria" : (raw ?? "Esame"));
  const sorted = [...rows].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  return {
    key: "sedute",
    title: "Sedute d'esame",
    readAt,
    rows: sorted.map((s, i) => ({
      id: `${s.date}-${s.office ?? ""}-${s.locationCode ?? ""}-${s.room ?? ""}-${i}`,
      title: [kind(s.kind, s.examRaw), italian(s.date)].filter(Boolean).join(" · "),
      sub: [
        s.schoolFree !== null && s.schoolSeats !== null
          ? s.schoolFree > 0
            ? `${s.schoolFree} ${s.schoolFree === 1 ? "posto libero" : "posti liberi"} per l'autoscuola su ${s.schoolSeats}`
            : "nessun posto libero per l'autoscuola"
          : null,
        s.bookingDeadline ? `prenotabile fino al ${short(s.bookingDeadline)}` : null,
        s.place,
      ]
        .filter(Boolean)
        .join(" · "),
    })),
  };
}
