/**
 * Certificato medico senza AI (REG-851, gestionale T-1.9, decisioni di Tiziano
 * dell'8/12/2026). File puro.
 *
 * - Il **protocollo** della ricevuta lo scrive l'allievo (o la segreteria) con
 *   la foto della ricevuta accanto (documento `medical_receipt`, REG-849).
 *   Quando F3 sarà collegata, Reglo potrà anche cercarlo alla Motorizzazione
 *   (`ricercaCertificatoMedicoAgenzia`): oggi `lookupAvailable` è false.
 * - **Scadenza**: data della visita + 3 mesi (medico monocratico) o 6 mesi
 *   (commissione medica locale), per presentare la domanda.
 * - **Lenti e prescrizioni** solo come codici armonizzati UE della patente
 *   (es. `01.01` lenti, `78` cambio automatico): **mai la diagnosi**, niente
 *   testo libero.
 */
import { z } from "zod";

import {
  addMonths,
  checkMessage,
  evaluateDossier,
  MEDICAL_VISIT_VALIDITY_MONTHS,
} from "@/lib/autoscuole/student-checks";

export type DoctorType = keyof typeof MEDICAL_VISIT_VALIDITY_MONTHS;

/** Codice armonizzato UE: `01`, `01.01`, `78`… */
const RESTRICTION_CODE = /^\d{2}(\.\d{2})?$/;

export const medicalCertificatePatchSchema = z
  .object({
    /** La pratica, se l'allievo ne ha più d'una aperta. */
    caseId: z.string().uuid(),
    protocol: z
      .string()
      .transform((v) => v.replace(/\s+/g, "").toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9/.-]{4,40}$/))
      .nullable(),
    visitAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    doctorType: z.enum(["monocratic", "commission"]).nullable(),
    restrictionCodes: z.array(z.string().trim().regex(RESTRICTION_CODE)).max(10),
  })
  .partial()
  .strict();

export type MedicalCertificatePatch = z.infer<typeof medicalCertificatePatchSchema>;

/** Scadenza per presentare la domanda. */
export const medicalExpiry = (visitAt: string, doctorType: DoctorType) =>
  addMonths(visitAt, MEDICAL_VISIT_VALIDITY_MONTHS[doctorType]);

export type MedicalFields = {
  medicalProtocol: string | null;
  medicalVisitAt: Date | null;
  medicalDoctorType: string | null;
  medicalExpiresAt: Date | null;
  medicalRestrictions: unknown;
};

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const asDate = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00.000Z`) : null);
const asDoctor = (v: string | null): DoctorType | null => (v === "monocratic" || v === "commission" ? v : null);

export function restrictionCodesOf(raw: unknown): string[] {
  const codes = (raw as { codes?: unknown } | null)?.codes;
  return Array.isArray(codes) ? codes.filter((c): c is string => typeof c === "string" && RESTRICTION_CODE.test(c)) : [];
}

export type MedicalUpdateError = "visit_in_future";

/**
 * Dal patch ai campi della pratica. La scadenza si ricalcola sempre da data e
 * tipo di medico (mai scritta a mano); senza uno dei due resta vuota.
 */
export function resolveMedicalPatch(
  patch: MedicalCertificatePatch,
  current: MedicalFields,
  today: string,
): { ok: true; update: Partial<MedicalFields> } | { ok: false; error: MedicalUpdateError } {
  const update: Partial<MedicalFields> = {};
  if (patch.protocol !== undefined) update.medicalProtocol = patch.protocol || null;
  if (patch.visitAt !== undefined) {
    if (patch.visitAt && patch.visitAt > today) return { ok: false, error: "visit_in_future" };
    update.medicalVisitAt = asDate(patch.visitAt);
  }
  if (patch.doctorType !== undefined) update.medicalDoctorType = patch.doctorType;
  if (patch.restrictionCodes !== undefined) {
    update.medicalRestrictions = { codes: [...new Set(patch.restrictionCodes)].sort() };
  }

  const visitAt = patch.visitAt !== undefined ? patch.visitAt : day(current.medicalVisitAt);
  const doctorType = patch.doctorType !== undefined ? patch.doctorType : asDoctor(current.medicalDoctorType);
  if (patch.visitAt !== undefined || patch.doctorType !== undefined) {
    update.medicalExpiresAt = visitAt && doctorType ? asDate(medicalExpiry(visitAt, doctorType)) : null;
  }
  return { ok: true, update };
}

export type MedicalCertificateView = {
  caseId: string;
  licenseCategory: string | null;
  protocol: string | null;
  visitAt: string | null;
  doctorType: DoctorType | null;
  expiresAt: string | null;
  restrictionCodes: string[];
  /** Ricerca del protocollo alla Motorizzazione: arriva con F3. */
  lookupAvailable: boolean;
  /** Voce `medical_certificate` del semaforo (REG-852). */
  state: "ok" | "review" | "missing";
  issues: Array<{ code: string; severity: string; message: string }>;
};

export function medicalCertificateView(
  row: MedicalFields & { id: string; licenseCategory: string | null },
  today: string,
): MedicalCertificateView {
  const visitAt = day(row.medicalVisitAt);
  const doctorType = asDoctor(row.medicalDoctorType);
  const expiresAt = day(row.medicalExpiresAt);
  const item = evaluateDossier(
    { medical: { protocol: row.medicalProtocol, visitAt, doctorType, expiresAt } },
    { today },
  ).items.find((i) => i.key === "medical_certificate");
  return {
    caseId: row.id,
    licenseCategory: row.licenseCategory,
    protocol: row.medicalProtocol,
    visitAt,
    doctorType,
    expiresAt,
    restrictionCodes: restrictionCodesOf(row.medicalRestrictions),
    lookupAvailable: false,
    state: item?.state ?? "missing",
    issues: (item?.findings ?? []).map((f) => ({ code: f.code, severity: f.severity, message: checkMessage(f) })),
  };
}
