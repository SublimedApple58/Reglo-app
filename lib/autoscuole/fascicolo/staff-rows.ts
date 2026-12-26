import "server-only";

import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import { citizenshipName } from "@/lib/geo/italian-places";
import {
  documentFor,
  documentRequirements,
  documentSettings,
  documentStatus,
  type DocumentSettings,
} from "@/lib/autoscuole/documents";
import { documentSelect, type StudentDocumentItem } from "@/lib/autoscuole/documents/service";
import { restrictionCodesOf } from "@/lib/autoscuole/medical-certificate";
import { isConfirmedBySchool, personalDataSelect, personalDataView } from "@/lib/autoscuole/personal-data";
import {
  appDossierFromRows,
  appDossierUserSelect,
  firstNameOf,
  redoRowSelect,
  type AppDossierRows,
} from "@/lib/autoscuole/student-checks/load-app-dossier";
import { getServiceLimits, normalizeCompanyServices } from "@/lib/services";

import { canToggleDossier, dossierActiveFor, signedOnPaperFor, existingStudentsPolicy, withEffectiveGate } from "./existing-students";
import { awaitsApproval } from "./gate";
import { activeRedos, answeredRedos, type RedoRow } from "./redo";
import { redoContentOf } from "./redo-content";
import { buildStaffFascicolo, type StaffFascicolo } from "./staff-view";

/**
 * REG-865 / REG-868 — le righe del fascicolo lette per uno o per TUTTI gli
 * allievi con le stesse poche query (mai una query per allievo), e la vista
 * della segreteria costruita da quelle righe. La scheda «Fascicolo» e la lista
 * «Da fare oggi» passano da qui: una regola sola.
 */

export type FascicoloCompany = { id: string; services: Parameters<typeof normalizeCompanyServices>[0] };

const staffUserSelect = {
  ...personalDataSelect,
  ...appDossierUserSelect,
  // REG-965: chi ha caricato foto e firma.
  photoUploadedKey: true,
  photoUploadedById: true,
  signatureUploadedKey: true,
  signatureUploadedById: true,
  photoVerifiedAt: true,
  photoVerifiedById: true,
} as const;

const caseSelect = {
  id: true,
  studentId: true,
  createdAt: true,
  pinkSheetExpiresAt: true,
  medicalProtocol: true,
  medicalVisitAt: true,
  medicalDoctorType: true,
  medicalExpiresAt: true,
  medicalRestrictions: true,
  medicalHistoryVerifiedAt: true,
  medicalHistoryVerifiedById: true,
  licensePath: { select: { status: true } },
} as const;

type DocumentRow = Prisma.AutoscuolaDocumentGetPayload<{ select: typeof documentSelect }> & { studentId: string };

export type FascicoloStudentRows = {
  user: Prisma.UserGetPayload<{ select: typeof staffUserSelect }>;
  /** `dossierGate` è già quello da leggere (REG-872: scelta sui già iscritti). */
  member: {
    studentPhase: string;
    licenseCategory: string | null;
    dossierGate: string | null;
    /** REG-981: il via tolto (quando, chi, nota). Si svuota al via successivo. */
    dossierRevokedAt?: Date | null;
    dossierRevokedById?: string | null;
    dossierRevokeNote?: string | null;
    /** REG-872: false = già iscritto con «Lasciali come sono», il fascicolo non vale (piano 012: salvo attivazione). */
    dossierActive?: boolean;
    /** Piano 012: già iscritto «non disturbarli», il fascicolo si attiva e disattiva a mano. */
    dossierToggle?: boolean;
    dossierActivatedAt?: Date | null;
    dossierActivatedById?: string | null;
  };
  /** REG-872: già iscritto all'accensione, contratto (e genitore) firmati su carta. */
  signedOnPaper?: boolean;
  /** Categoria del percorso aperto: decide i documenti richiesti. */
  pathCategory: string | null;
  currentCase: Prisma.AutoscuolaCaseGetPayload<{ select: typeof caseSelect }> | null;
  documents: DocumentRow[];
  guardian: {
    firstName: string | null;
    lastName: string | null;
    taxCode: string | null;
    status: string;
    completedAt: Date | null;
  } | null;
  signatures: Array<{
    signerType: string;
    subject: string;
    templateId: string | null;
    templateVersion: number | null;
    signedAt: Date;
    reviewedAt: Date | null;
    reviewedById: string | null;
  }>;
  consents: AppDossierRows["consents"];
  /** Richieste «da rifare» non chiuse a mano. */
  redos: RedoRow[];
};

export type FascicoloRowsBundle = {
  students: Map<string, FascicoloStudentRows>;
  templates: AppDossierRows["templates"];
  settings: DocumentSettings;
};

/** Fasi in cui il fascicolo conta: chi ha già la patente non è più da seguire. */
const OPEN_PHASES = ["AWAITING", "TEORIA", "PRATICA"] as const;

/**
 * @param studentIds un allievo (scheda) oppure niente = tutti quelli in corso («Da fare oggi»).
 */
export async function fetchFascicoloRows(company: FascicoloCompany, studentIds?: string[]): Promise<FascicoloRowsBundle> {
  const companyId = company.id;
  const members = await prisma.companyMember.findMany({
    where: {
      companyId,
      autoscuolaRole: "STUDENT",
      ...(studentIds ? { userId: { in: studentIds } } : { studentPhase: { in: [...OPEN_PHASES] } }),
    },
    select: {
      userId: true,
      studentPhase: true,
      licenseCategory: true,
      dossierGate: true,
      dossierRevokedAt: true,
      dossierRevokedById: true,
      dossierRevokeNote: true,
      dossierActivatedAt: true,
      dossierActivatedById: true,
      createdAt: true,
    },
  });
  const ids = members.map((m) => m.userId);
  const limits = getServiceLimits(normalizeCompanyServices(company.services), "AUTOSCUOLE");
  const settings = documentSettings(limits.gestionaleDocuments);
  // REG-872: la scelta dell'autoscuola sugli allievi già iscritti all'accensione.
  const policy = existingStudentsPolicy(limits as Record<string, unknown>);
  if (!ids.length) return { students: new Map(), templates: [], settings };

  const scope = { companyId, studentId: { in: ids } };
  const [users, cases, paths, documents, guardians, signatures, consents, templates, redos] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: staffUserSelect }),
    prisma.autoscuolaCase.findMany({ where: scope, select: caseSelect, orderBy: { createdAt: "desc" } }),
    prisma.autoscuolaLicensePath.findMany({
      where: { ...scope, closedAt: null },
      select: { studentId: true, licenseCategory: true },
      orderBy: { startedAt: "desc" },
    }),
    prisma.autoscuolaDocument.findMany({
      where: scope,
      select: { ...documentSelect, studentId: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.autoscuolaStudentGuardian.findMany({
      where: scope,
      select: { studentId: true, firstName: true, lastName: true, taxCode: true, status: true, completedAt: true },
    }),
    prisma.autoscuolaSignature.findMany({
      where: { ...scope, subject: { in: ["contract", "privacy"] } },
      select: {
        studentId: true,
        signerType: true,
        subject: true,
        templateId: true,
        templateVersion: true,
        signedAt: true,
        reviewedAt: true,
        reviewedById: true,
      },
      orderBy: { signedAt: "desc" },
    }),
    prisma.autoscuolaStudentConsent.findMany({
      where: scope,
      select: { studentId: true, kind: true, granted: true, policyVersion: true, createdAt: true },
    }),
    prisma.autoscuolaContractTemplate.findMany({
      where: { companyId, kind: { in: ["contract", "privacy"] }, publishedAt: { not: null } },
      select: { id: true, kind: true, version: true, publishedAt: true },
    }),
    prisma.autoscuolaDossierRedo.findMany({
      where: { ...scope, closedAt: null },
      select: { ...redoRowSelect, studentId: true },
    }),
  ]);

  const group = <T extends { studentId: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      const list = map.get(row.studentId);
      if (list) list.push(row);
      else map.set(row.studentId, [row]);
    }
    return map;
  };
  const casesOf = group(cases);
  const pathsOf = group(paths);
  const documentsOf = group(documents);
  const signaturesOf = group(signatures);
  const consentsOf = group(consents);
  const redosOf = group(redos);
  const guardianOf = new Map(guardians.map((g) => [g.studentId, g]));
  const userOf = new Map(users.map((u) => [u.id, u]));

  const students = new Map<string, FascicoloStudentRows>();
  for (const member of members) {
    const user = userOf.get(member.userId);
    if (!user) continue;
    // La pratica corrente: quella del percorso aperto, altrimenti la creata per
    // ultima (stessa regola di `findCurrentCase`).
    const own = casesOf.get(member.userId) ?? [];
    students.set(member.userId, {
      user,
      member: {
        studentPhase: member.studentPhase,
        licenseCategory: member.licenseCategory,
        dossierGate: withEffectiveGate(member, policy).dossierGate,
        dossierRevokedAt: member.dossierRevokedAt,
        dossierRevokedById: member.dossierRevokedById,
        dossierRevokeNote: member.dossierRevokeNote,
        dossierActive: dossierActiveFor(member, policy),
        dossierToggle: canToggleDossier(member, policy),
        dossierActivatedAt: member.dossierActivatedAt,
        dossierActivatedById: member.dossierActivatedById,
      },
      signedOnPaper: signedOnPaperFor(member, policy),
      pathCategory: pathsOf.get(member.userId)?.[0]?.licenseCategory ?? null,
      currentCase: own.find((c) => c.licensePath?.status === "active") ?? own[0] ?? null,
      documents: documentsOf.get(member.userId) ?? [],
      guardian: guardianOf.get(member.userId) ?? null,
      signatures: signaturesOf.get(member.userId) ?? [],
      consents: consentsOf.get(member.userId) ?? [],
      redos: redosOf.get(member.userId) ?? [],
    });
  }
  return { students, templates, settings };
}

const isoDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const romeDay = (d: Date | null | undefined) => (d ? romeToday(d) : null);

export type FascicoloAssembleOptions = {
  now?: Date;
  /** URL firmato di un'immagine: solo nella scheda, mai nella lista. */
  imageUrl?: (key: string) => string | null;
  /** Nome di chi ha confermato. */
  reviewerName?: (userId: string | null | undefined) => string | null;
  /** Il testo firmato di contratto e informativa. */
  contractDocs?: Array<{ title: string; body: string }>;
};

/** La vista della segreteria per un allievo, dalle righe già lette. */
export function assembleStaffFascicolo(
  studentId: string,
  rows: FascicoloStudentRows,
  bundle: Pick<FascicoloRowsBundle, "templates" | "settings">,
  options: FascicoloAssembleOptions = {},
): StaffFascicolo {
  const now = options.now ?? new Date();
  const today = romeToday(now);
  const { user, member, currentCase, guardian } = rows;
  const url = options.imageUrl ?? (() => null);
  const nameOf = options.reviewerName ?? (() => null);

  const studentDocuments = rows.documents.filter((d) => d.holder === "student");
  const redoRequesters = Object.fromEntries(
    rows.redos
      .map((r) => r.requestedById)
      .filter((id): id is string => Boolean(id))
      .map((id) => [id, firstNameOf(nameOf(id))]),
  );
  const redoContent = redoContentOf({ studentId, user, documents: studentDocuments, currentCase });
  const answered = answeredRedos(rows.redos, redoContent);
  const redos = activeRedos(
    rows.redos,
    redoContent,
    (target) => bundle.settings.extra.find((extra) => `other:${extra.key}` === target)?.label ?? null,
  ).map((redo) => ({ ...redo, requestedBy: (redo.requestedById && redoRequesters[redo.requestedById]) || null }));

  const dossier = appDossierFromRows(
    {
      user,
      currentCase,
      documents: studentDocuments,
      guardian: guardian ? { status: guardian.status, firstName: guardian.firstName } : null,
      templates: bundle.templates,
      signatures: rows.signatures,
      consents: rows.consents,
      redos: rows.redos,
      redoRequesters,
    },
    { studentId, licenseCategory: member.licenseCategory, signedOnPaper: rows.signedOnPaper === true },
    now,
  );

  const requirements = documentRequirements({
    settings: bundle.settings,
    citizenship: user.citizenship,
    birthDate: isoDay(user.birthDate),
    licenseCategory: rows.pathCategory,
    today,
  });
  const documents: StudentDocumentItem[] = requirements.map((requirement) => {
    const doc = documentFor(requirement, rows.documents);
    return {
      requirement,
      status: documentStatus(doc, today),
      document: doc
        ? {
            id: doc.id,
            documentType: doc.documentType,
            number: doc.number,
            issuer: doc.issuer,
            issuedAt: isoDay(doc.issuedAt),
            expiresAt: isoDay(doc.expiresAt),
            confirmedAt: doc.confirmedAt?.toISOString() ?? null,
            readAt: doc.readAt?.toISOString() ?? null,
            readData: doc.readData,
            front: doc.frontKey ? url(doc.frontKey) : null,
            back: doc.backKey ? url(doc.backKey) : null,
            hasFront: Boolean(doc.frontKey),
            hasBack: Boolean(doc.backKey),
          }
        : null,
    };
  });

  const guardianSignatures = rows.signatures.filter((s) => s.signerType === "guardian");
  const guardianReview = guardianSignatures.length && guardianSignatures.every((s) => s.reviewedAt) ? guardianSignatures[0] : null;
  const photoVerified = Boolean(user.image) && user.photoVerifiedKey === user.image;
  // L'autore vale solo per la chiave di adesso, e «della segreteria» = non dell'allievo.
  const bySchool = (key: string | null, uploadedKey: string | null, uploadedById: string | null) =>
    Boolean(key) && uploadedKey === key && Boolean(uploadedById) && uploadedById !== studentId;
  const doctorType = currentCase?.medicalDoctorType;
  const studentSigned = rows.signatures.find((s) => s.signerType === "student" && s.subject === "contract");
  const contractDone = dossier.items.find((i) => i.key === "contract")?.state === "done";
  const displayName =
    [user.firstName, user.lastName].filter(Boolean).join(" ") || (user.name !== "NO_NAME" ? user.name : "Allievo");

  return buildStaffFascicolo({
    student: {
      id: studentId,
      name: displayName,
      firstName: user.firstName,
      phase: member.studentPhase,
      awaitingGo: awaitsApproval(member),
      // REG-981: si toglie solo a chi ha il via e il fascicolo attivo.
      canRevoke: !awaitsApproval(member) && member.dossierActive !== false,
      dossier: {
        active: member.dossierActive !== false,
        toggle: member.dossierToggle === true,
        activatedOn: romeDay(member.dossierActivatedAt ?? null),
        activatedBy: nameOf(member.dossierActivatedById),
      },
      revoked:
        awaitsApproval(member) && member.dossierRevokedAt
          ? {
              on: romeDay(member.dossierRevokedAt),
              by: nameOf(member.dossierRevokedById),
              note: member.dossierRevokeNote ?? null,
            }
          : null,
    },
    personal: personalDataView(user, today),
    citizenshipName: citizenshipName(user.citizenship),
    personalConfirmedBySchool: isConfirmedBySchool(user),
    documents,
    medical: currentCase
      ? {
          caseId: currentCase.id,
          protocol: currentCase.medicalProtocol,
          visitAt: isoDay(currentCase.medicalVisitAt),
          doctorType: doctorType === "monocratic" || doctorType === "commission" ? doctorType : null,
          expiresAt: isoDay(currentCase.medicalExpiresAt),
          restrictionCodes: restrictionCodesOf(currentCase.medicalRestrictions),
          historyVerifiedAt: romeDay(currentCase.medicalHistoryVerifiedAt),
          historyVerifiedBy: nameOf(currentCase.medicalHistoryVerifiedById),
        }
      : null,
    photo: {
      url: user.image ? url(user.image) : null,
      present: Boolean(user.image),
      verifiedAt: photoVerified ? romeDay(user.photoVerifiedAt) : null,
      verifiedBy: photoVerified ? nameOf(user.photoVerifiedById) : null,
      bySchool: bySchool(user.image, user.photoUploadedKey, user.photoUploadedById),
    },
    signature: {
      url: user.signatureKey ? url(user.signatureKey) : null,
      present: Boolean(user.signatureKey),
      bySchool: bySchool(user.signatureKey, user.signatureUploadedKey, user.signatureUploadedById),
    },
    contract: {
      // Fatta solo con contratto e informativa in vigore firmati dall'allievo (REG-858).
      signedAt: contractDone && studentSigned ? romeDay(studentSigned.signedAt) : null,
      // REG-872: già iscritto, firmato su carta prima del modulo.
      onPaper: contractDone && !studentSigned && rows.signedOnPaper === true,
      docs: options.contractDocs ?? [],
    },
    guardian: guardian
      ? {
          firstName: guardian.firstName,
          lastName: guardian.lastName,
          taxCode: guardian.taxCode,
          status: guardian.status === "completed" ? "completed" : "invited",
          signedAt: romeDay(guardian.completedAt),
          reviewedAt: guardianReview ? romeDay(guardianReview.reviewedAt) : null,
          reviewedBy: guardianReview ? nameOf(guardianReview.reviewedById) : null,
        }
      : null,
    // REG-872: già iscritto, firma del genitore su carta (se non ha firmato dal link).
    guardianOnPaper: rows.signedOnPaper === true && guardian?.status !== "completed",
    dossier,
    redos,
    answeredRedos: answered,
    today,
  });
}

/** Gli id di chi ha confermato qualcosa, per leggerne i nomi. */
export function reviewerIdsOf(rows: FascicoloStudentRows): string[] {
  return [
    rows.currentCase?.medicalHistoryVerifiedById,
    rows.user.photoVerifiedById,
    ...rows.signatures.map((s) => s.reviewedById),
    ...rows.redos.map((r) => r.requestedById),
    rows.member.dossierRevokedById,
    rows.member.dossierActivatedById,
  ].filter((id): id is string => Boolean(id));
}
