/**
 * Anteprime delle pratiche sul Portale (REG-882, piano 014): richiesta d'esame,
 * esercitazioni di guida, prenotazione dell'esame. Stessa forma per tutte, così
 * la vista nel fascicolo (card, righe di ciò che manca, foglio campo per campo)
 * è una sola. File puro.
 */

export type FieldOwner = "student" | "office" | "owner";
export type PreviewFieldState = "ok" | "missing" | "invalid" | "warning";

export type PreviewField = {
  key: string;
  label: string;
  /** Come andrà scritto sul Portale; null = vuoto. */
  value: string | null;
  state: PreviewFieldState;
  /** Una riga corta sotto il valore, solo se serve. */
  note?: string;
  /** Voce del fascicolo da aprire o pane delle Impostazioni (`settings`, `instructors`, `vehicles`). */
  fix?: string;
  owner?: FieldOwner;
};

export type PreviewGroup = { key: string; title: string; note?: string; fields: PreviewField[] };

export type PreviewIssue = { key: string; text: string; owner: FieldOwner; fix?: string; blocking: boolean };

export type PortalePreviewKind = "exam_request" | "driving_lessons" | "exam_booking";

export type PortalePreview = {
  kind: PortalePreviewKind;
  caseId: string;
  category: string;
  /** Titolo della card: «Richiesta d'esame · Patente B». */
  cardTitle: string;
  /** Titolo del foglio e riga sotto (senza il conteggio dei campi). */
  title: string;
  subtitle: string;
  icon: string;
  /** Servizio del Ministero che corrisponde (per il registro degli invii). */
  service: string;
  groups: PreviewGroup[];
  issues: PreviewIssue[];
  filled: number;
  total: number;
  ready: boolean;
  /** Già sul Portale: cosa dirne nella card («Inviata · marca operativa …»). */
  sent: { label: string } | null;
  /** Al posto dello stato calcolato, quando la pratica non è ancora a questo passo. */
  waiting?: string;
  send: { enabled: boolean; reason: string };
};

import { MINISTRY_STATUS_LABEL } from "@/lib/portale/reading/map";
import { ministryStatus } from "@/lib/portale/reading/parse";

/** «ATTIVO» → «Attiva»; null se non è uno stato noto. */
export const ministryStatusLabel = (raw: string | null | undefined) => {
  const s = ministryStatus(raw ?? null);
  return s ? MINISTRY_STATUS_LABEL[s] : null;
};

export const italianDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : null);
export const up = (v: string | null | undefined) => (v ? v.trim().toUpperCase() : null);

export function field(
  key: string,
  label: string,
  value: string | null,
  opts: { required?: boolean; max?: number; pattern?: RegExp; patternNote?: string; fix?: string; owner?: FieldOwner } = {},
): PreviewField {
  const base = { key, label, value, fix: opts.fix, owner: opts.owner };
  if (!value) return { ...base, state: opts.required === false ? "ok" : "missing" };
  if (opts.max && value.length > opts.max) {
    return { ...base, state: "invalid", note: `Il Portale accetta al massimo ${opts.max} caratteri: qui sono ${value.length}.` };
  }
  if (opts.pattern && !opts.pattern.test(value)) return { ...base, state: "invalid", note: opts.patternNote };
  return { ...base, state: "ok" };
}

/** Codici dell'autoscuola: stessi controlli in ogni pratica. */
export type PreviewCodes = {
  officeCode: string | null;
  operatorCode: string | null;
  ciaProvince: string | null;
  ciaCode: string | null;
  paymentMode: "decurtazione" | "pagopa";
};
export type PreviewPortale = { consent: boolean; configured: boolean; hasPin: boolean };

export const officeField = (c: PreviewCodes, label = "Ufficio operativo") =>
  field("officeCode", label, c.officeCode, { pattern: /^[A-Z0-9]{2}$/, fix: "settings", owner: "owner" });
export const operatorField = (c: PreviewCodes, label = "Codice operatore") =>
  field("operatorCode", label, c.operatorCode, { pattern: /^[A-Z0-9]{4}$/, fix: "settings", owner: "owner" });

/**
 * Righe del controllo: una per campo che non va (residenza e luogo di nascita
 * contano una volta sola), prima ciò che blocca.
 */
export function issuesOf(groups: PreviewGroup[], blocking: (f: PreviewField) => boolean, missingText: Record<string, string>) {
  const issues: PreviewIssue[] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    for (const f of g.fields) {
      if (f.state === "ok") continue;
      const groupKey = f.key.startsWith("residence") ? "residence" : f.key.startsWith("birth") ? "birthPlace" : f.key;
      if (seen.has(groupKey)) continue;
      seen.add(groupKey);
      const text =
        f.state === "missing"
          ? (missingText[groupKey] ?? `Manca: ${f.label.toLowerCase()}`)
          : `${f.label}: ${f.note ?? "da controllare"}`;
      issues.push({ key: f.key, text, owner: f.owner ?? "office", fix: f.fix, blocking: f.state !== "warning" && blocking(f) });
    }
  }
  return issues.sort((a, b) => Number(b.blocking) - Number(a.blocking));
}

/** Perché «Invia al Portale» è spento (in questo lotto lo è sempre). */
export function sendReason(o: { sent: boolean; portale: PreviewPortale; ready: boolean; sentText?: string; incompleteText?: string }) {
  if (o.sent) return o.sentText ?? "Già inviata al Portale.";
  if (!o.portale.consent || !o.portale.configured) return "Si attiva quando colleghi il Portale.";
  if (!o.portale.hasPin) return "Si attiva con il PIN del Portale.";
  if (!o.ready) return o.incompleteText ?? "Si attiva quando la pratica è completa.";
  return "L'invio dal robot arriva dopo la prova sul Portale.";
}
