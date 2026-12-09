/**
 * Genitore dei minorenni dal lato dell'allievo (REG-860, gestionale T-1.18,
 * decisione 7.6). L'allievo scrive nome e cognome del genitore e gli manda il
 * link **lui**, dall'app, con la condivisione del telefono (decisione di
 * Tiziano del 9/12: niente SMS nostri). Il link è stabile: ricondividerlo non
 * lo cambia. La pagina del link è REG-861. Logica pura: la usano le route
 * `/api/students/[id]/guardian` e i test.
 */
import { z } from "zod";

export const guardianInputSchema = z.object({ name: z.string().max(120) });

/** «Marco Bianchi» → nome «Marco», cognome «Bianchi». Il genitore li corregge dalla sua pagina. */
export function splitFullName(raw: string): { firstName: string; lastName: string } | null {
  const parts = raw.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (parts.length < 2) return null;
  if (parts.some((p) => !/[A-Za-zÀ-ÿ]/.test(p)) || parts.join("").replace(/[^A-Za-zÀ-ÿ]/g, "").length < 4) return null;
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

/** Link della pagina del genitore. */
export const guardianLinkUrl = (baseUrl: string, token: string) => `${baseUrl.replace(/\/$/, "")}/genitore/${token}`;

/** Testo pronto per la condivisione: lo manda l'allievo, quindi parla lui. */
export function guardianShareText(input: { schoolName: string; url: string }): string {
  const school = input.schoolName.replace(/\s+/g, " ").trim();
  return `Per la mia iscrizione a ${school} serve la tua firma: ${input.url}`;
}

export type GuardianRow = {
  firstName: string | null;
  lastName: string | null;
  status: string;
  linkExpiresAt: Date | null;
  completedAt: Date | null;
};

export type GuardianView = {
  name: string;
  /** `invited` = link pronto, in attesa della firma; `completed` = ha firmato. */
  status: "invited" | "completed";
  linkExpiresAt: string | null;
  completedAt: string | null;
};

export function guardianView(row: GuardianRow): GuardianView {
  return {
    name: [row.firstName, row.lastName].filter(Boolean).join(" "),
    status: row.status === "completed" ? "completed" : "invited",
    linkExpiresAt: row.linkExpiresAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}
