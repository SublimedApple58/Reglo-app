/**
 * Documenti del fascicolo (REG-846, gestionale T-1.4, 002 §8.1 e F1.7–F1.8).
 * File puro.
 *
 * - `documentSettings`: impostazioni dell'autoscuola (`limits.gestionaleDocuments`),
 *   con i valori di base se mancano o sono scritte male.
 * - `documentRequirements`: i documenti che servono a quell'allievo: identità e
 *   tessera sempre; permesso di soggiorno se extra-UE; ricevuta del certificato
 *   medico (rimandabile se l'autoscuola lo chiede «più avanti»); documento del
 *   genitore se minorenne; i documenti aggiuntivi dell'autoscuola per la patente.
 * - `documentStatus`: `missing` / `review` / `ok` / `expired`.
 * - `toDossierDocument`: il documento nella forma della libreria dei controlli (REG-852).
 */
import { z } from "zod";

import { isMinorOn, needsResidencePermit, type DossierDocument } from "@/lib/autoscuole/student-checks";

export const DOCUMENT_KINDS = [
  "identity",
  "health_card",
  "residence_permit",
  "medical_receipt",
  "other",
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const IDENTITY_DOCUMENT_TYPES = ["identity_card", "paper_identity_card", "passport", "driving_license"] as const;
export type IdentityDocumentType = (typeof IDENTITY_DOCUMENT_TYPES)[number];

export type DocumentHolder = "student" | "guardian";
export type DocumentStatus = "missing" | "review" | "ok" | "expired";

export const DOCUMENT_LABELS: Record<Exclude<DocumentKind, "other">, string> = {
  identity: "Documento d'identità",
  health_card: "Tessera sanitaria",
  residence_permit: "Permesso di soggiorno",
  medical_receipt: "Certificato medico",
};

const extraSchema = z.object({
  /** Chiave stabile (es. `patente_b_posseduta`). */
  key: z.string().trim().regex(/^[a-z0-9_]{2,40}$/),
  label: z.string().trim().min(2).max(60),
  /** Categorie di patente per cui serve; vuoto = tutte. */
  categories: z.array(z.string().trim().min(1).max(10)).max(30).default([]),
  /** Si può caricare più avanti (non ferma il fascicolo). */
  deferrable: z.boolean().default(false),
});

export const documentSettingsSchema = z.object({
  /** Quando chiedere il certificato medico: all'iscrizione o più avanti. */
  medicalCertificateAt: z.enum(["enrollment", "later"]).default("later"),
  extra: z.array(extraSchema).max(20).default([]),
});
export type DocumentSettings = z.infer<typeof documentSettingsSchema>;

export const DEFAULT_DOCUMENT_SETTINGS: DocumentSettings = { medicalCertificateAt: "later", extra: [] };

/** Le impostazioni dai `limits`; scritte male = quelle di base. */
export function documentSettings(raw: unknown): DocumentSettings {
  const parsed = documentSettingsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : DEFAULT_DOCUMENT_SETTINGS;
}

export type DocumentRequirement = {
  /** Chiave unica nell'elenco: `identity`, `guardian:identity`, `other:<key>`… */
  key: string;
  kind: DocumentKind;
  holder: DocumentHolder;
  label: string;
  /** false = si può rimandare: non ferma il fascicolo finché non serve. */
  required: boolean;
  /** Fronte e retro (identità, tessera, permesso). */
  twoSided: boolean;
  requirementKey?: string;
};

export function documentRequirements(input: {
  settings: DocumentSettings;
  licenseCategory?: string | null;
  citizenship?: string | null;
  /** `YYYY-MM-DD` */
  birthDate?: string | null;
  /** `YYYY-MM-DD` */
  today: string;
}): DocumentRequirement[] {
  const out: DocumentRequirement[] = [
    { key: "identity", kind: "identity", holder: "student", label: DOCUMENT_LABELS.identity, required: true, twoSided: true },
    { key: "health_card", kind: "health_card", holder: "student", label: DOCUMENT_LABELS.health_card, required: true, twoSided: true },
  ];
  if (needsResidencePermit(input.citizenship)) {
    out.push({
      key: "residence_permit",
      kind: "residence_permit",
      holder: "student",
      label: DOCUMENT_LABELS.residence_permit,
      required: true,
      twoSided: true,
    });
  }
  out.push({
    key: "medical_receipt",
    kind: "medical_receipt",
    holder: "student",
    label: DOCUMENT_LABELS.medical_receipt,
    required: input.settings.medicalCertificateAt === "enrollment",
    twoSided: false,
  });
  if (input.birthDate && isMinorOn(input.birthDate, input.today)) {
    out.push({
      key: "guardian:identity",
      kind: "identity",
      holder: "guardian",
      label: "Documento d'identità del genitore",
      required: true,
      twoSided: true,
    });
  }
  const category = input.licenseCategory?.trim().toUpperCase() ?? null;
  for (const extra of input.settings.extra) {
    const forCategory =
      extra.categories.length === 0 || (category !== null && extra.categories.some((c) => c.toUpperCase() === category));
    if (!forCategory) continue;
    out.push({
      key: `other:${extra.key}`,
      kind: "other",
      holder: "student",
      label: extra.label,
      required: !extra.deferrable,
      twoSided: false,
      requirementKey: extra.key,
    });
  }
  return out;
}

/** Il minimo di un documento per calcolarne lo stato. */
export type DocumentRecord = {
  kind: string;
  holder: string;
  requirementKey: string | null;
  frontKey: string | null;
  number: string | null;
  expiresAt: Date | null;
  confirmedAt: Date | null;
};

const isoDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * - `missing`: non c'è, o non ha né immagine né numero;
 * - `expired`: scadenza passata;
 * - `ok`: confermato (dall'allievo dopo la lettura, o dalla segreteria);
 * - `review`: caricato ma non ancora confermato.
 */
export function documentStatus(doc: DocumentRecord | null | undefined, today: string): DocumentStatus {
  if (!doc || (!doc.frontKey && !doc.number)) return "missing";
  const expiresAt = isoDay(doc.expiresAt);
  if (expiresAt && expiresAt < today) return "expired";
  return doc.confirmedAt ? "ok" : "review";
}

/** Il documento che risponde a una voce (il più recente se ce n'è più d'uno). */
export function documentFor<T extends DocumentRecord & { updatedAt: Date }>(
  requirement: DocumentRequirement,
  docs: readonly T[],
): T | null {
  return (
    docs
      .filter(
        (d) =>
          d.kind === requirement.kind &&
          d.holder === requirement.holder &&
          (requirement.kind !== "other" || d.requirementKey === requirement.requirementKey),
      )
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0] ?? null
  );
}

/** Per `evaluateDossier` (REG-852). */
export const toDossierDocument = (doc: DocumentRecord | null | undefined): DossierDocument | null =>
  doc ? { number: doc.number, expiresAt: isoDay(doc.expiresAt) } : null;
