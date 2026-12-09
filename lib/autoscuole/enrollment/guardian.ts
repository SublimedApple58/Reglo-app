/**
 * Genitore dei minorenni dal lato dell'allievo (REG-860, gestionale T-1.18,
 * decisione 7.6): l'allievo scrive nome e cellulare, il genitore riceve un SMS
 * con un link senza account. La pagina del link è REG-861; finché non c'è, il
 * link apre «Pagina in arrivo». Logica pura: la usano le route
 * `/api/students/[id]/guardian` e i test.
 */
import { z } from "zod";

import { normalizeToE164 } from "@/lib/phone-e164";
import type { SmsResult } from "@/lib/sms/telnyx-sms";

/** Dopo un invio, «Rimanda il link» si riaccende dopo un minuto. */
export const GUARDIAN_RESEND_COOLDOWN_MS = 60 * 1000;

export const guardianInputSchema = z.object({
  name: z.string().max(120),
  phone: z.string().max(40),
});

/** «Marco Bianchi» → nome «Marco», cognome «Bianchi». Il genitore li corregge dalla sua pagina. */
export function splitFullName(raw: string): { firstName: string; lastName: string } | null {
  const parts = raw.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (parts.length < 2) return null;
  if (parts.some((p) => !/[A-Za-zÀ-ÿ]/.test(p)) || parts.join("").replace(/[^A-Za-zÀ-ÿ]/g, "").length < 4) return null;
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export type GuardianPhoneCheck =
  | { ok: true; e164: string }
  | { ok: false; error: "invalid" | "landline" | "same_as_student" };

/**
 * Cellulare del genitore in E.164. Senza prefisso vale +39. Un fisso italiano
 * non riceve SMS; il numero dell'allievo non è quello del genitore.
 */
export function checkGuardianPhone(raw: string, studentPhones: (string | null | undefined)[] = []): GuardianPhoneCheck {
  const n = normalizeToE164(raw);
  if (!n.ok || !/^\+\d{8,15}$/.test(n.e164)) return { ok: false, error: "invalid" };
  if (n.e164.startsWith("+39") && !n.e164.startsWith("+393")) return { ok: false, error: "landline" };
  const own = studentPhones
    .map((p) => (p ? normalizeToE164(p) : null))
    .filter((p): p is { ok: true; e164: string; changed: boolean } => Boolean(p?.ok));
  if (own.some((p) => p.e164 === n.e164)) return { ok: false, error: "same_as_student" };
  return { ok: true, e164: n.e164 };
}

export const GUARDIAN_PHONE_ERRORS: Record<Exclude<GuardianPhoneCheck, { ok: true }>["error"], string> = {
  invalid: "Controlla il numero di cellulare.",
  landline: "Serve un cellulare: il link arriva per SMS.",
  same_as_student: "Questo è il tuo numero: serve quello del genitore.",
};

/** Link della pagina del genitore. */
export const guardianLinkUrl = (baseUrl: string, token: string) => `${baseUrl.replace(/\/$/, "")}/genitore/${token}`;

/**
 * Testo dell'SMS, solo caratteri GSM-7 (niente apostrofi curvi né emoji) per
 * restare in uno o due segmenti.
 */
export function guardianSmsText(input: { studentFirstName: string; schoolName: string; url: string }): string {
  const clean = (s: string) =>
    s
      .replace(/[’‘`]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/\s+/g, " ")
      .trim();
  return `Per l'iscrizione di ${clean(input.studentFirstName)} a ${clean(input.schoolName)} serve la firma di un genitore. Apri il link: ${input.url}`;
}

export type GuardianRow = {
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  status: string;
  invitedAt: Date | null;
  linkExpiresAt: Date | null;
  completedAt: Date | null;
};

export type GuardianView = {
  name: string;
  phone: string | null;
  /** `pending` = dati salvati ma SMS non partito: si rimanda con PUT. */
  status: "pending" | "invited" | "completed";
  invitedAt: string | null;
  linkExpiresAt: string | null;
  /** Da quando si può rimandare il link (ISO); null se si può subito. */
  resendAvailableAt: string | null;
};

export function guardianView(row: GuardianRow, now: Date = new Date()): GuardianView {
  const resendAt = row.invitedAt ? new Date(row.invitedAt.getTime() + GUARDIAN_RESEND_COOLDOWN_MS) : null;
  return {
    name: [row.firstName, row.lastName].filter(Boolean).join(" "),
    phone: row.phone,
    status: row.status === "completed" ? "completed" : row.status === "invited" ? "invited" : "pending",
    invitedAt: row.invitedAt?.toISOString() ?? null,
    linkExpiresAt: row.linkExpiresAt?.toISOString() ?? null,
    resendAvailableAt: resendAt && resendAt > now ? resendAt.toISOString() : null,
  };
}

/** Esito dell'SMS → risposta: «mandato» solo se è partito (o se siamo su staging). */
export function smsOutcome(sms: SmsResult): { ok: true; delivery: "sent" | "skipped" } | { ok: false; status: number; error: string } {
  if (sms.status === "sent") return { ok: true, delivery: "sent" };
  if (sms.status === "skipped") return { ok: true, delivery: "skipped" };
  if (sms.status === "unavailable") {
    return { ok: false, status: 503, error: "Per ora non riusciamo a mandare SMS. Riprova più tardi." };
  }
  return { ok: false, status: 502, error: "Non siamo riusciti a mandare l'SMS. Riprova." };
}
