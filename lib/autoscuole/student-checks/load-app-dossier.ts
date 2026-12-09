/**
 * Il fascicolo dell'allievo per l'app, letto dal DB (REG-862): TUTTE le voci
 * che hanno già i dati sul server, così i passi dell'app (REG-853…860) non
 * chiedono un ritocco ogni volta.
 *
 * - anagrafica e residenza: `User` (REG-845);
 * - documento d'identità e permesso di soggiorno: `AutoscuolaDocument` dell'allievo
 *   (REG-846/849); non confermato = «in verifica»;
 * - foto e firma: `User.image` / `User.signatureKey` (presenza; le misure del
 *   Portale arrivano con T-1.14);
 * - certificato medico: la pratica (REG-851); anamnestico non ancora verificato
 *   dalla segreteria (REG-962) = «in verifica»;
 * - genitore: `AutoscuolaStudentGuardian` (REG-848);
 * - contratto e consensi: versioni in vigore di contratto e informativa,
 *   firme dell'allievo o del genitore, consensi obbligatori (REG-848). Senza un
 *   contratto pubblicato dall'autoscuola resta da firmare.
 *
 * Solo lettura.
 */
import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { findCurrentCase } from "@/lib/autoscuole/cases";
import { withBaseFallback } from "@/lib/autoscuole/enrollment/base-contract";
import { currentConsents, currentTemplate, missingRequiredConsents, needsSignature } from "@/lib/autoscuole/enrollment";
import { getComune } from "@/lib/geo/italian-places";

import { buildAppDossier, romeDay, type AppDossier } from "./app-dossier";
import type { DossierDocument } from "./types";

type Db = Prisma.TransactionClient | typeof prisma;

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  identity_card: "Carta d'identità",
  paper_identity_card: "Carta d'identità",
  passport: "Passaporto",
  driving_license: "Patente",
};

const isoDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export async function loadAppDossier(
  params: { companyId: string; studentId: string; licenseCategory: string | null },
  db: Db = prisma,
  now: Date = new Date(),
): Promise<AppDossier> {
  const { companyId, studentId } = params;
  const [user, currentCase, documents, guardian, templates, signatures, consents, member] = await Promise.all([
    db.user.findUnique({
      where: { id: studentId },
      select: {
        name: true,
        birthDate: true,
        image: true,
        signatureKey: true,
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
      },
    }),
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
      where: { companyId, studentId, holder: "student", kind: { in: ["identity", "residence_permit"] } },
      select: { kind: true, documentType: true, number: true, expiresAt: true, confirmedAt: true, updatedAt: true },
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
    // Foto guardata dalla segreteria (flusso unico, 10/12): vale per l'immagine verificata.
    db.companyMember.findUnique({
      where: { companyId_userId: { companyId, userId: studentId } },
      select: { photoVerifiedKey: true, photoRedoKey: true },
    }),
  ]);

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
  const contractSigned =
    contract !== null &&
    !needsSignature(ownSignatures, "contract", contract) &&
    !needsSignature(ownSignatures, "privacy", privacy) &&
    missingRequiredConsents(currentConsents(consents), privacy?.version ?? null).length === 0;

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
      guardian:
        guardian && (guardian.status === "invited" || guardian.status === "completed")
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
    photoRedoRequested: Boolean(user?.image && member?.photoRedoKey === user.image),
    pendingReview: {
      // Foto e firma: «In verifica» finché la segreteria non guarda la foto (10/12).
      photo_signature: Boolean(user?.image && member?.photoVerifiedKey !== user.image),
      identity_document: Boolean(
        (identity && !identity.confirmedAt) || (permit && !permit.confirmedAt),
      ),
      medical_certificate: medicalDone && !currentCase?.medicalHistoryVerifiedAt,
      // Firma del genitore dal link: «In verifica» finché la segreteria non la guarda (REG-861).
      guardian: guardian?.status === "completed" && !guardianReviewed,
    },
    today: romeDay(now),
  });
}
