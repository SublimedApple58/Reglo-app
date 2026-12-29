import type { ExamSessionRow } from "@/lib/portale/reading/parse";

/**
 * Ultima lettura dal Portale dell'Automobilista (REG-882), salvata su
 * `PortaleCredential.snapshot`. Solo dati letti davvero: un ufficio i cui avvisi
 * non sono stati aperti ha `notices: null`, mai un numero inventato.
 */
export type PortaleOffice = {
  /** Id dell'ufficio sul Portale (es. "109"). */
  portaleId: string;
  /** Nome leggibile (es. «Motorizzazione Civile di Torino»). */
  name: string;
  /** Avvisi per le autoscuole: null = non ancora letti. */
  notices: { count: number; titles: string[]; readAt: string } | null;
};

/**
 * Sezione letta dietro il PIN (pratiche, foglio rosa, prove d'esame): il
 * lettore la riempie con righe già leggibili, la vista le mostra così come sono.
 * Assente = non letta, mai una sezione vuota inventata.
 */
export type PortaleSection = {
  key: "pratiche" | "foglio-rosa" | "esami" | (string & {});
  title: string;
  rows: { id: string; title: string; sub: string | null }[];
  readAt: string;
};

export type PortaleSnapshot = {
  version: 1;
  province: string | null;
  offices: PortaleOffice[];
  sections: PortaleSection[];
  /** Sezioni che il Portale apre solo col PIN dell'utenza (pratiche, prenotazione esami). */
  pinRequired: boolean;
  /** Sedute d'esame lette da SUPE (righe già interpretate, niente persone). Assente = non lette. */
  examSessions?: { readAt: string; rows: ExamSessionRow[] } | null;
};

/** «UFF. MOT. CIV. DI TORINO» → «Motorizzazione Civile di Torino». */
export function officeDisplayName(raw: string) {
  const t = raw.replace(/\s+/g, " ").trim();
  const city = (t.match(/\bDI\s+(.+)$/i)?.[1] ?? "").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  if (/^UFF\.?\s*MOT/i.test(t)) return city ? `Motorizzazione Civile di ${city}` : "Motorizzazione Civile";
  if (/^C\.?P\.?A\.?/i.test(t)) return city ? `C.P.A. di ${city}` : "C.P.A.";
  if (/^U\.?S\.?T\.?I\.?F\.?/i.test(t)) return city ? `U.S.T.I.F. di ${city}` : "U.S.T.I.F.";
  return t;
}

export function parsePortaleSnapshot(raw: unknown): PortaleSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<PortaleSnapshot>;
  if (s.version !== 1 || !Array.isArray(s.offices)) return null;
  return {
    version: 1,
    province: typeof s.province === "string" ? s.province : null,
    pinRequired: Boolean(s.pinRequired),
    examSessions:
      s.examSessions && Array.isArray(s.examSessions.rows)
        ? { readAt: String(s.examSessions.readAt), rows: s.examSessions.rows.filter((r) => r && typeof r === "object").slice(0, 500) }
        : null,
    sections: (Array.isArray(s.sections) ? s.sections : [])
      .filter((x): x is PortaleSection => Boolean(x && typeof x.key === "string" && typeof x.title === "string" && Array.isArray(x.rows)))
      .map((x) => ({
        key: x.key,
        title: x.title,
        readAt: String(x.readAt),
        rows: x.rows
          .filter((r) => r && typeof r.id === "string" && typeof r.title === "string")
          .slice(0, 200)
          .map((r) => ({ id: r.id, title: r.title, sub: typeof r.sub === "string" ? r.sub : null })),
      })),
    offices: s.offices
      .filter((o): o is PortaleOffice => Boolean(o && typeof o.portaleId === "string" && typeof o.name === "string"))
      .map((o) => ({
        portaleId: o.portaleId,
        name: o.name,
        notices:
          o.notices && typeof o.notices.count === "number"
            ? { count: o.notices.count, titles: Array.isArray(o.notices.titles) ? o.notices.titles.slice(0, 20) : [], readAt: String(o.notices.readAt) }
            : null,
      })),
  };
}
