import 'server-only';

import { prisma } from '@/db/prisma';
import { getServiceLimits, normalizeCompanyServices } from '@/lib/services';
import { documentFileExists, presignDocumentView } from '@/lib/storage/document-files';

import {
  documentFor,
  documentRequirements,
  documentSettings,
  documentStatus,
  type DocumentRequirement,
  type DocumentStatus,
} from './index';

/**
 * REG-849 — i documenti di un allievo, voce per voce, con lo stato e gli URL
 * firmati per vedere le immagini. Usato da GET e PUT delle route.
 */

export const documentSelect = {
  id: true,
  kind: true,
  holder: true,
  requirementKey: true,
  documentType: true,
  number: true,
  issuer: true,
  issuedAt: true,
  expiresAt: true,
  frontKey: true,
  backKey: true,
  readData: true,
  readAt: true,
  confirmedAt: true,
  confirmedById: true,
  updatedAt: true,
} as const;

export type StudentDocumentItem = {
  requirement: DocumentRequirement;
  status: DocumentStatus;
  document: {
    id: string;
    documentType: string | null;
    number: string | null;
    issuer: string | null;
    issuedAt: string | null;
    expiresAt: string | null;
    confirmedAt: string | null;
    readAt: string | null;
    readData: unknown;
    front: string | null;
    back: string | null;
    /** Le immagini ci sono (gli URL possono mancare dove non si firmano, es. «Da fare oggi»). */
    hasFront?: boolean;
    hasBack?: boolean;
  } | null;
};

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function requirementsFor(
  company: { id: string; services: Parameters<typeof normalizeCompanyServices>[0] },
  studentId: string,
  today: string,
): Promise<DocumentRequirement[]> {
  const limits = getServiceLimits(normalizeCompanyServices(company.services), 'AUTOSCUOLE');
  const [user, path] = await Promise.all([
    prisma.user.findUnique({ where: { id: studentId }, select: { citizenship: true, birthDate: true } }),
    prisma.autoscuolaLicensePath.findFirst({
      where: { companyId: company.id, studentId, closedAt: null },
      orderBy: { startedAt: 'desc' },
      select: { licenseCategory: true },
    }),
  ]);
  return documentRequirements({
    settings: documentSettings(limits.gestionaleDocuments),
    citizenship: user?.citizenship ?? null,
    birthDate: day(user?.birthDate ?? null),
    licenseCategory: path?.licenseCategory ?? null,
    today,
  });
}

export async function loadStudentDocuments(
  company: { id: string; services: Parameters<typeof normalizeCompanyServices>[0] },
  studentId: string,
  today: string,
): Promise<StudentDocumentItem[]> {
  const [requirements, docs] = await Promise.all([
    requirementsFor(company, studentId, today),
    prisma.autoscuolaDocument.findMany({
      where: { companyId: company.id, studentId },
      select: documentSelect,
    }),
  ]);
  return Promise.all(
    requirements.map(async (requirement) => {
      const doc = documentFor(requirement, docs);
      return {
        requirement,
        status: documentStatus(doc, today),
        document: doc
          ? {
              id: doc.id,
              documentType: doc.documentType,
              number: doc.number,
              issuer: doc.issuer,
              issuedAt: day(doc.issuedAt),
              expiresAt: day(doc.expiresAt),
              confirmedAt: doc.confirmedAt?.toISOString() ?? null,
              readAt: doc.readAt?.toISOString() ?? null,
              readData: doc.readData,
              front: doc.frontKey ? await presignDocumentView(doc.frontKey) : null,
              back: doc.backKey ? await presignDocumentView(doc.backKey) : null,
            }
          : null,
      };
    }),
  );
}

export { documentFileExists };
