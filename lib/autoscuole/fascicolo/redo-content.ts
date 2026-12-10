/**
 * REG-865 — il contenuto di ogni voce del fascicolo com'è adesso, per decidere
 * lo stato delle richieste «da rifare» (`redo.ts`). File puro: le righe le
 * leggono l'app (un allievo) e la segreteria (uno o tutti).
 */
import { redoSnapshot, type RedoContent, type RedoTarget } from "./redo";

export type RedoDocumentRow = {
  kind: string;
  holder: string;
  requirementKey: string | null;
  frontKey: string | null;
  backKey: string | null;
  number: string | null;
  expiresAt: Date | null;
  confirmedAt: Date | null;
  confirmedById: string | null;
};

export type RedoSourceRows = {
  studentId: string;
  user: {
    image: string | null;
    signatureKey: string | null;
    photoVerifiedKey: string | null;
    photoVerifiedAt: Date | null;
  } | null;
  /** Documenti dell'allievo, dal più recente. */
  documents: readonly RedoDocumentRow[];
  currentCase: {
    medicalProtocol: string | null;
    medicalVisitAt: Date | null;
    medicalDoctorType: string | null;
    medicalHistoryVerifiedAt: Date | null;
  } | null;
};

const isoDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

const DOCUMENT_KIND: Partial<Record<string, string>> = {
  identity: "identity",
  residence_permit: "residence_permit",
  health_card: "health_card",
};

/** `null` = la voce non esiste per questo allievo; `snapshot: null` = non c'è ancora niente da rifare. */
export function redoContentOf(rows: RedoSourceRows): (target: RedoTarget) => RedoContent | null {
  const { user, documents, currentCase, studentId } = rows;
  const ofStudent = documents.filter((d) => d.holder === "student");

  return (target) => {
    if (target === "photo") {
      const verified = Boolean(user?.image) && user?.photoVerifiedKey === user?.image;
      return {
        snapshot: user?.image ?? null,
        confirmedBySchoolAt: verified ? (user?.photoVerifiedAt ?? null) : null,
        verifiable: true,
      };
    }
    if (target === "signature") {
      return { snapshot: user?.signatureKey ?? null, confirmedBySchoolAt: null, verifiable: false };
    }
    if (target === "medical_certificate") {
      const receipt = ofStudent.find((d) => d.kind === "medical_receipt") ?? null;
      const has = Boolean(currentCase?.medicalProtocol) || Boolean(receipt?.frontKey);
      return {
        snapshot: has
          ? redoSnapshot([
              currentCase?.medicalProtocol,
              isoDay(currentCase?.medicalVisitAt),
              currentCase?.medicalDoctorType,
              receipt?.frontKey,
            ])
          : null,
        confirmedBySchoolAt: currentCase?.medicalHistoryVerifiedAt ?? null,
        verifiable: true,
      };
    }
    const doc = target.startsWith("other:")
      ? ofStudent.find((d) => d.kind === "other" && d.requirementKey === target.slice("other:".length))
      : ofStudent.find((d) => d.kind === DOCUMENT_KIND[target]);
    const present = Boolean(doc && (doc.frontKey || doc.number));
    return {
      snapshot: doc && present ? redoSnapshot([doc.frontKey, doc.backKey, doc.number, isoDay(doc.expiresAt)]) : null,
      // La conferma dell'allievo su di sé non conta: dopo un «da rifare» guarda la segreteria.
      confirmedBySchoolAt:
        doc?.confirmedAt && doc.confirmedById && doc.confirmedById !== studentId ? doc.confirmedAt : null,
      verifiable: true,
    };
  };
}
