import "server-only";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import { restrictionCodesOf } from "@/lib/autoscuole/medical-certificate";
import { getComune, getStatoEstero } from "@/lib/geo/italian-places";
import { getPortaleConfig } from "@/lib/portale/config";
import { hasActivePortaleConsent } from "@/lib/portale/consent";

import { buildExamRequest, type ExamRequestPreview } from "./build";

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

const IDENTITY_LABELS: Record<string, string> = {
  identity_card: "Carta d'identità",
  paper_identity_card: "Carta d'identità",
  passport: "Passaporto",
  driving_license: "Patente",
};

/**
 * La richiesta d'esame dell'allievo come andrà sul Portale (REG-882, piano 014).
 * Sola lettura: legge fascicolo, pratica del percorso attivo, codici
 * dell'autoscuola e stato del collegamento. Null = nessuna pratica aperta.
 */
export async function loadExamRequest(companyId: string, studentId: string): Promise<ExamRequestPreview | null> {
  const [member, user, config, consent, credential, identity, obtained] = await Promise.all([
    prisma.companyMember.findFirst({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
      select: { activeLicensePathId: true },
    }),
    prisma.user.findUnique({
      where: { id: studentId },
      select: {
        firstName: true,
        lastName: true,
        taxCode: true,
        sex: true,
        birthDate: true,
        birthMunicipalityCode: true,
        birthProvince: true,
        birthCountry: true,
        birthForeignPlace: true,
        residenceProvince: true,
        residenceMunicipalityCode: true,
        residenceStreetType: true,
        residenceStreet: true,
        residenceNumber: true,
        residencePostalCode: true,
        image: true,
        signatureKey: true,
      },
    }),
    getPortaleConfig(companyId),
    hasActivePortaleConsent(companyId),
    prisma.portaleCredential.findUnique({ where: { companyId }, select: { hasPin: true } }),
    prisma.autoscuolaDocument.findFirst({
      where: { companyId, studentId, kind: "identity", holder: "student" },
      select: { documentType: true, number: true, expiresAt: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.autoscuolaLicensePath.findMany({
      where: { companyId, studentId, status: "obtained" },
      select: { licenseCategory: true, licenseNumber: true },
      orderBy: { obtainedAt: "asc" },
    }),
  ]);
  if (!member || !user) return null;

  // La pratica del percorso attivo; senza percorso attivo, l'ultima aperta.
  const kase = await prisma.autoscuolaCase.findFirst({
    where: member.activeLicensePathId
      ? { companyId, licensePathId: member.activeLicensePathId }
      : { companyId, studentId, status: { not: "closed" } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      category: true,
      enrolledAt: true,
      medicalProtocol: true,
      medicalVisitAt: true,
      medicalExpiresAt: true,
      medicalRestrictions: true,
      marcaOperativa: true,
      ministryStatus: true,
      licensePath: { select: { licenseCategory: true, transmission: true } },
    },
  });
  if (!kase) return null;

  const birthDate = day(user.birthDate);
  const comuneNascita = user.birthMunicipalityCode ? getComune(user.birthMunicipalityCode, { data: birthDate }) ?? getComune(user.birthMunicipalityCode) : null;
  const comuneResidenza = user.residenceMunicipalityCode ? getComune(user.residenceMunicipalityCode) : null;

  return buildExamRequest({
    today: romeToday(),
    student: {
      firstName: user.firstName,
      lastName: user.lastName,
      taxCode: user.taxCode,
      sex: user.sex,
      birthDate,
      birthPlace: user.birthCountry
        ? { kind: "abroad", country: getStatoEstero(user.birthCountry)?.nome ?? user.birthCountry, locality: user.birthForeignPlace }
        : user.birthMunicipalityCode
          ? {
              kind: "italy",
              municipality: comuneNascita?.nome ?? null,
              province: user.birthProvince ?? comuneNascita?.provincia.sigla ?? null,
            }
          : null,
      residence: {
        province: user.residenceProvince ?? comuneResidenza?.provincia.sigla ?? null,
        municipality: comuneResidenza?.nome ?? null,
        streetType: user.residenceStreetType,
        street: user.residenceStreet,
        number: user.residenceNumber,
        postalCode: user.residencePostalCode,
      },
      hasPhoto: Boolean(user.image),
      hasSignature: Boolean(user.signatureKey),
    },
    practice: {
      caseId: kase.id,
      category: kase.licensePath?.licenseCategory ?? kase.category,
      transmission: kase.licensePath?.transmission ?? null,
      enrolledAt: day(kase.enrolledAt),
      medicalProtocol: kase.medicalProtocol,
      medicalVisitAt: day(kase.medicalVisitAt),
      medicalExpiresAt: day(kase.medicalExpiresAt),
      medicalRestrictionCodes: restrictionCodesOf(kase.medicalRestrictions),
      marcaOperativa: kase.marcaOperativa,
      ministryStatus: kase.ministryStatus,
    },
    previousLicenses: obtained
      .filter((l) => l.licenseCategory)
      .map((l) => ({ category: l.licenseCategory as string, number: l.licenseNumber })),
    identity: identity
      ? {
          label: IDENTITY_LABELS[identity.documentType ?? ""] ?? "Documento d'identità",
          number: identity.number,
          expiresAt: day(identity.expiresAt),
        }
      : null,
    codes: config,
    portale: { consent, configured: Boolean(credential), hasPin: credential?.hasPin ?? false },
  });
}
