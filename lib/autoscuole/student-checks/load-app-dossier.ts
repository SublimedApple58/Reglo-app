/**
 * Il fascicolo dell'allievo per l'app, letto dal DB (REG-862): TUTTE le voci
 * che hanno già i dati sul server, così i passi dell'app (REG-853…860) non
 * chiedono un ritocco ogni volta.
 *
 * - anagrafica e residenza: `User` (REG-845);
 * - documento d'identità e permesso di soggiorno: `AutoscuolaDocument` dell'allievo
 *   (REG-846/849); non confermato = «in verifica»;
 * - foto e firma: `User.image` / `User.signatureKey` (presenza; le misure del
 *   Portale arrivano con T-1.14); foto non ancora guardata dalla segreteria
 *   (`photoVerifiedKey` diverso da `image`, REG-865) = «in verifica»;
 * - certificato medico: la pratica (REG-851); anamnestico non ancora verificato
 *   dalla segreteria (REG-962) = «in verifica»;
 * - genitore: `AutoscuolaStudentGuardian` (REG-848);
 * - contratto e consensi: versioni in vigore di contratto e informativa,
 *   firme dell'allievo o del genitore, consensi obbligatori (REG-848). Senza un
 *   contratto pubblicato dall'autoscuola resta da firmare. Gli allievi già
 *   iscritti all'accensione del modulo l'hanno firmato su carta: vale come
 *   firmato, e per i minorenni anche la firma del genitore (REG-872,
 *   `signedOnPaper`).
 *
 * Solo lettura.
 */
import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { findCurrentCase } from "@/lib/autoscuole/cases";
import { withBaseFallback } from "@/lib/autoscuole/enrollment/base-contract";
import { currentConsents, currentTemplate, missingRequiredConsents, needsSignature } from "@/lib/autoscuole/enrollment";
import { loadSignedOnPaper } from "@/lib/autoscuole/fascicolo/existing-students-server";
import { activeRedos, type RedoRow } from "@/lib/autoscuole/fascicolo/redo";
import { redoContentOf } from "@/lib/autoscuole/fascicolo/redo-content";
import { getComune } from "@/lib/geo/italian-places";

import { buildAppDossier, romeDay, type AppDossier } from "./app-dossier";
import { DATA_REVIEW_CODES } from "./dossier";
import type { DossierDocument } from "./types";

type Db = Prisma.TransactionClient | typeof prisma;

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  identity_card: "Carta d'identità",
  paper_identity_card: "Carta d'identità",
  passport: "Passaporto",
  driving_license: "Patente",
};

const isoDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export const appDossierDocumentSelect = {
  kind: true,
  holder: true,
  requirementKey: true,
  documentType: true,
  number: true,
  expiresAt: true,
  frontKey: true,
  backKey: true,
  confirmedAt: true,
  confirmedById: true,
  updatedAt: true,
} as const;

export const redoRowSelect = {
  target: true,
  reasons: true,
  note: true,
  snapshot: true,
  requestedAt: true,
  requestedById: true,
  closedAt: true,
} as const;

/** «Anna Esposito» → «Anna». */
export const firstNameOf = (name: string | null | undefined) =>
  name && name !== "NO_NAME" ? name.trim().split(/\s+/)[0] : "";

/** Le righe del DB da cui nasce il fascicolo di un allievo. */
export const appDossierUserSelect = {
  name: true,
  birthDate: true,
  image: true,
  signatureKey: true,
  photoVerifiedKey: true,
  photoVerifiedAt: true,
  personalDataConfirmedAt: true,
  personalDataConfirmedById: true,
  firstName: true,
  lastName: true,
  taxCode: true,
  sex: true,
  birthMunicipalityCode: true,
  birthCountry: true,
  citizenship: true,
  residenceProvince: true,
  residenceMunicipalityCode: true,
  residenceStreetType: true,
  residenceStreet: true,
  residenceNumber: true,
  residencePostalCode: true,
} as const;

export type AppDossierRows = {
  user: Prisma.UserGetPayload<{ select: typeof appDossierUserSelect }> | null;
  currentCase: {
    medicalProtocol: string | null;
    medicalVisitAt: Date | null;
    medicalDoctorType: string | null;
    medicalExpiresAt: Date | null;
    medicalHistoryVerifiedAt: Date | null;
  } | null;
  /** I documenti DELL'ALLIEVO (non del genitore), dal più recente. */
  documents: Array<{
    kind: string;
    holder: string;
    requirementKey: string | null;
    documentType: string | null;
    number: string | null;
    expiresAt: Date | null;
    frontKey: string | null;
    backKey: string | null;
    confirmedAt: Date | null;
    confirmedById: string | null;
    updatedAt: Date;
  }>;
  guardian: { status: string; firstName: string | null } | null;
  /** Contratto e informativa pubblicati dall'autoscuola. */
  templates: Array<{ id: string; kind: string; version: number; publishedAt: Date | null }>;
  signatures: Array<{
    subject: string;
    templateId: string | null;
    templateVersion: number | null;
    signerType: string;
    reviewedAt: Date | null;
  }>;
  consents: Array<{ kind: string; granted: boolean; policyVersion: number | null; createdAt: Date }>;
  /** Richieste «da rifare» non chiuse a mano (REG-865). */
  redos?: RedoRow[];
  /** Nome di battesimo di chi le ha chieste, per id. */
  redoRequesters?: Record<string, string>;
};

export async function loadAppDossier(
  params: {
    companyId: string;
    studentId: string;
    licenseCategory: string | null;
    /** Nomi dei documenti in più (`other:<chiave>` → nome), per le voci rimandate. */
    extraLabels?: Record<string, string>;
    /** REG-872: contratto firmato su carta (già iscritto). Se manca si ricava. */
    signedOnPaper?: boolean;
  },
  db: Db = prisma,
  now: Date = new Date(),
): Promise<AppDossier> {
  const { companyId, studentId } = params;
  const [user, currentCase, documents, guardian, templates, signatures, consents, redos, signedOnPaper] = await Promise.all([
    db.user.findUnique({ where: { id: studentId }, select: appDossierUserSelect }),
    findCurrentCase(
      db,
      { companyId, studentId },
      {
        medicalProtocol: true,
        medicalVisitAt: true,
        medicalDoctorType: true,
        medicalExpiresAt: true,
        medicalHistoryVerifiedAt: true,
      },
    ),
    db.autoscuolaDocument.findMany({
      where: { companyId, studentId, holder: "student" },
      select: appDossierDocumentSelect,
      orderBy: { updatedAt: "desc" },
    }),
    db.autoscuolaStudentGuardian.findUnique({
      where: { companyId_studentId: { companyId, studentId } },
      select: { status: true, firstName: true },
    }),
    db.autoscuolaContractTemplate.findMany({
      where: { companyId, kind: { in: ["contract", "privacy"] }, publishedAt: { not: null } },
      select: { id: true, kind: true, version: true, publishedAt: true },
    }),
    db.autoscuolaSignature.findMany({
      where: { companyId, studentId, subject: { in: ["contract", "privacy"] } },
      select: { subject: true, templateId: true, templateVersion: true, signerType: true, reviewedAt: true },
    }),
    db.autoscuolaStudentConsent.findMany({
      where: { companyId, studentId },
      select: { kind: true, granted: true, policyVersion: true, createdAt: true },
    }),
    db.autoscuolaDossierRedo.findMany({
      where: { companyId, studentId, closedAt: null },
      select: redoRowSelect,
    }),
    params.signedOnPaper ?? loadSignedOnPaper(db, companyId, studentId),
  ]);
  const requesterIds = [...new Set(redos.map((r) => r.requestedById).filter((id): id is string => Boolean(id)))];
  const requesters = requesterIds.length
    ? await db.user.findMany({ where: { id: { in: requesterIds } }, select: { id: true, name: true } })
    : [];
  return appDossierFromRows(
    {
      user,
      currentCase,
      documents,
      guardian,
      templates,
      signatures,
      consents,
      redos,
      redoRequesters: Object.fromEntries(requesters.map((r) => [r.id, firstNameOf(r.name)])),
    },
    { studentId, licenseCategory: params.licenseCategory, extraLabels: params.extraLabels, signedOnPaper },
    now,
  );
}

/**
 * Il fascicolo dalle righe già lette: una sola regola per l'app (un allievo
 * alla volta) e per la segreteria, che in «Da fare oggi» legge tutti gli
 * allievi con poche query (REG-868).
 */
export function appDossierFromRows(
  rows: AppDossierRows,
  params: {
    studentId: string;
    licenseCategory: string | null;
    extraLabels?: Record<string, string>;
    /** REG-872: già iscritto all'accensione, contratto (e genitore) firmati su carta. */
    signedOnPaper?: boolean;
  },
  now: Date = new Date(),
): AppDossier {
  const { user, currentCase, documents, guardian, templates, signatures, consents } = rows;
  const { studentId } = params;

  // Documenti: il più recente per tipo.
  const identity = documents.find((d) => d.kind === "identity") ?? null;
  const permit = documents.find((d) => d.kind === "residence_permit") ?? null;
  const asDossierDocument = (d: typeof identity): DossierDocument | null =>
    d ? { number: d.number, expiresAt: isoDay(d.expiresAt) } : null;

  // Contratto e consensi.
  // Senza testi dell'autoscuola valgono quelli base di Reglo (10/12).
  const contract = withBaseFallback("contract", currentTemplate(templates, "contract"));
  const privacy = withBaseFallback("privacy", currentTemplate(templates, "privacy"));
  // Firma del genitore dal link: la segreteria la guarda una volta (documento accanto ai dati).
  const guardianReviewed = !signatures.some((s) => s.signerType === "guardian" && !s.reviewedAt);
  // REG-858: «Contratto e privacy» è la firma dell'allievo (anche minorenne:
  // firma la sua parte). Quella del genitore è la voce «Firma del genitore».
  const ownSignatures = signatures.filter((s) => s.signerType === "student");
  // REG-872: già iscritto, il genitore ha firmato su carta. Se ha già firmato
  // anche dal link vale quella (con la sua verifica). Solo in memoria: nel
  // registro delle firme non si scrive niente.
  const guardianOnPaper = params.signedOnPaper === true && guardian?.status !== "completed";
  const contractSigned =
    params.signedOnPaper === true ||
    (contract !== null &&
    !needsSignature(ownSignatures, "contract", contract) &&
    !needsSignature(ownSignatures, "privacy", privacy) &&
    missingRequiredConsents(currentConsents(consents), privacy?.version ?? null).length === 0);

  // Righe di dettaglio.
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const residenceComune = user?.residenceMunicipalityCode ? getComune(user.residenceMunicipalityCode) : null;
  const street = [user?.residenceStreetType, user?.residenceStreet, user?.residenceNumber].filter(Boolean).join(" ");
  const residenceLabel =
    [
      street,
      residenceComune
        ? `${residenceComune.nome}${residenceComune.provincia.sigla ? ` (${residenceComune.provincia.sigla})` : ""}`
        : null,
    ]
      .filter(Boolean)
      .join(", ") || null;

  const doctorType = currentCase?.medicalDoctorType;
  const medicalDone = Boolean(currentCase?.medicalProtocol);
  return buildAppDossier({
    dossier: {
      firstName: user?.firstName ?? null,
      lastName: user?.lastName ?? null,
      taxCode: user?.taxCode ?? null,
      sex: user?.sex === "M" || user?.sex === "F" ? user.sex : null,
      birthDate: isoDay(user?.birthDate),
      birthMunicipalityCode: user?.birthMunicipalityCode ?? null,
      birthCountry: user?.birthCountry ?? null,
      citizenship: user?.citizenship ?? null,
      residenceProvince: user?.residenceProvince ?? null,
      residenceMunicipalityCode: user?.residenceMunicipalityCode ?? null,
      residenceStreetType: user?.residenceStreetType ?? null,
      residenceStreet: user?.residenceStreet ?? null,
      residenceNumber: user?.residenceNumber ?? null,
      residencePostalCode: user?.residencePostalCode ?? null,
      identityDocument: asDossierDocument(identity),
      residencePermit: asDossierDocument(permit),
      licenseCategory: params.licenseCategory,
      medical: currentCase
        ? {
            protocol: currentCase.medicalProtocol,
            visitAt: currentCase.medicalVisitAt ? romeDay(currentCase.medicalVisitAt) : null,
            doctorType: doctorType === "monocratic" || doctorType === "commission" ? doctorType : null,
            expiresAt: currentCase.medicalExpiresAt ? romeDay(currentCase.medicalExpiresAt) : null,
          }
        : null,
      guardian: guardianOnPaper
        ? { status: "completed", signatureReviewed: true }
        : guardian && (guardian.status === "invited" || guardian.status === "completed")
          ? { status: guardian.status, signatureReviewed: guardianReviewed }
          : null,
    },
    hasPhoto: Boolean(user?.image),
    hasSignature: Boolean(user?.signatureKey),
    displayName: fullName || (user?.name && user.name !== "NO_NAME" ? user.name : null),
    identityDocumentLabel: identity?.documentType ? (DOCUMENT_TYPE_LABELS[identity.documentType] ?? null) : null,
    residenceLabel,
    contractSigned,
    contractPublished: contract !== null,
    guardianName: guardian?.firstName ?? null,
    pendingReview: {
      identity_document: Boolean(
        (identity && !identity.confirmedAt) || (permit && !permit.confirmedAt),
      ),
      medical_certificate: medicalDone && !currentCase?.medicalHistoryVerifiedAt,
      // Firma del genitore dal link: «In verifica» finché la segreteria non la guarda (REG-861).
      guardian: guardian?.status === "completed" && !guardianReviewed,
      // Foto profilo: «In verifica» finché la segreteria non guarda QUELLA foto (REG-865).
      photo_signature: Boolean(user?.image) && user?.photoVerifiedKey !== user?.image,
    },
    // I 🟡 sull'anagrafica confermati dalla segreteria con la tessera accanto (REG-865).
    confirmedCodes:
      user?.personalDataConfirmedAt &&
      user.personalDataConfirmedById &&
      user.personalDataConfirmedById !== studentId
        ? DATA_REVIEW_CODES
        : [],
    today: romeDay(now),
    extraLabels: params.extraLabels,
    redos: activeRedos(
      rows.redos ?? [],
      redoContentOf({ studentId, user, documents, currentCase }),
      (target) => params.extraLabels?.[target] ?? null,
    ).map((redo) => ({
      ...redo,
      requestedBy: (redo.requestedById && rows.redoRequesters?.[redo.requestedById]) || null,
    })),
  });
}
