import "server-only";

import { createHash, randomUUID } from "crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import { documentStatus } from "@/lib/autoscuole/documents";
import { currentTemplate, hashGuardianToken, isGuardianLinkValid } from "@/lib/autoscuole/enrollment";
import {
  contractPagesLabel,
  familyDossierComplete,
  GUARDIAN_DOCUMENT_TYPES,
  resumeStep,
  signedTextCanonical,
  type GuardianDocumentInput,
  type GuardianDocumentType,
  type GuardianPageStep,
} from "@/lib/autoscuole/enrollment/guardian-page";
import { isGestionaleEnabled } from "@/lib/autoscuole/gestionale";
import { isMinorOn } from "@/lib/autoscuole/student-checks/age";
import { loadAppDossier } from "@/lib/autoscuole/student-checks/load-app-dossier";
import {
  documentFileExists,
  documentKeyPrefix,
  documentsBucket,
  isDocumentKeyOf,
  presignDocumentView,
} from "@/lib/storage/document-files";
import { getR2Client } from "@/lib/storage/r2";

/**
 * REG-861 — pezzi con il database della pagina del genitore. Tutto parte dal
 * token del link (se ne salva solo l'impronta): link valido, modulo Gestionale
 * acceso, allievo ancora minorenne. Ogni route lo ricontrolla a ogni chiamata.
 */

const guardianPageSelect = {
  id: true,
  companyId: true,
  studentId: true,
  firstName: true,
  lastName: true,
  taxCode: true,
  phone: true,
  status: true,
  linkTokenHash: true,
  linkExpiresAt: true,
  completedAt: true,
  company: { select: { name: true } },
  student: { select: { firstName: true, name: true, birthDate: true } },
} as const;

type GuardianRecord = Prisma.AutoscuolaStudentGuardianGetPayload<{ select: typeof guardianPageSelect }>;

export type GuardianLink =
  | { status: "invalid" }
  | { status: "completed"; school: string; parent: string | null; student: string; complete: boolean }
  | { status: "adult"; school: string; parent: string | null; student: string }
  | {
      status: "open";
      school: string;
      parent: string | null;
      student: string;
      guardian: GuardianRecord;
      licenseCategory: string | null;
      today: string;
    };

const studentFirstName = (s: { firstName: string | null; name: string | null }) =>
  s.firstName?.trim() || (s.name && s.name !== "NO_NAME" ? s.name.split(" ")[0] : "") || "tuo figlio";

/** Il link e cosa può fare il genitore oggi. */
export async function resolveGuardianLink(token: string, now: Date = new Date()): Promise<GuardianLink> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { status: "invalid" };
  const guardian = await prisma.autoscuolaStudentGuardian.findUnique({
    where: { linkTokenHash: hashGuardianToken(token) },
    select: guardianPageSelect,
  });
  if (!guardian || !isGuardianLinkValid(token, guardian, now)) return { status: "invalid" };
  if (!(await isGestionaleEnabled(guardian.companyId))) return { status: "invalid" };

  const base = {
    school: guardian.company.name,
    parent: guardian.firstName?.trim() || null,
    student: studentFirstName(guardian.student),
  };
  const member = await prisma.companyMember.findFirst({
    where: { companyId: guardian.companyId, userId: guardian.studentId },
    select: { licenseCategory: true },
  });
  const licenseCategory = member?.licenseCategory ?? null;
  if (guardian.status === "completed") {
    return { status: "completed", ...base, complete: await studentDossierComplete(guardian, licenseCategory) };
  }

  const today = romeToday(now);
  const birthDay = guardian.student.birthDate?.toISOString().slice(0, 10) ?? null;
  // Compiuti i 18 anni la firma del genitore non serve più: firma l'allievo (REG-858).
  if (!birthDay || !isMinorOn(birthDay, today)) return { status: "adult", ...base };

  return { status: "open", ...base, guardian, licenseCategory, today };
}

/** Il fascicolo dell'allievo è completo (o solo in verifica)? Decide il testo di g04. */
async function studentDossierComplete(
  g: { companyId: string; studentId: string },
  licenseCategory: string | null,
): Promise<boolean> {
  const dossier = await loadAppDossier({ companyId: g.companyId, studentId: g.studentId, licenseCategory });
  return familyDossierComplete(dossier.items);
}

// ── Stato per la pagina ─────────────────────────────────────────────────────

export type GuardianDocumentView = {
  documentType: GuardianDocumentType;
  number: string | null;
  expiresAt: string | null;
  frontKey: string | null;
  backKey: string | null;
  /** URL firmati brevi (5 minuti) per rivedere le foto. */
  frontUrl: string | null;
  backUrl: string | null;
  confirmed: boolean;
};

export type GuardianPageState = {
  school: string;
  student: string;
  licenseCategory: string | null;
  step: GuardianPageStep;
  data: { firstName: string; lastName: string; taxCode: string };
  document: GuardianDocumentView | null;
  /** Contratto e informativa in vigore; null finché l'autoscuola non pubblica il contratto. */
  contract: GuardianContractView | null;
};

export type GuardianContractView = {
  pages: string;
  docs: { kind: "contract" | "privacy"; title: string; body: string }[];
};

async function loadTemplates(companyId: string) {
  const templates = await prisma.autoscuolaContractTemplate.findMany({
    where: { companyId, kind: { in: ["contract", "privacy"] }, publishedAt: { not: null } },
    select: { id: true, kind: true, version: true, title: true, body: true, publishedAt: true },
  });
  const contract = currentTemplate(templates, "contract");
  const privacy = currentTemplate(templates, "privacy");
  return { contract, privacy };
}

const GUARDIAN_DOC_KIND = { kind: "identity", holder: "guardian", requirementKey: null } as const;

const guardianDocumentWhere = (g: { companyId: string; studentId: string }) => ({
  companyId: g.companyId,
  studentId: g.studentId,
  kind: GUARDIAN_DOC_KIND.kind,
  holder: GUARDIAN_DOC_KIND.holder,
});

async function loadGuardianDocument(g: GuardianRecord) {
  return prisma.autoscuolaDocument.findFirst({
    where: guardianDocumentWhere(g),
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      documentType: true,
      number: true,
      expiresAt: true,
      frontKey: true,
      backKey: true,
      confirmedAt: true,
    },
  });
}

const asGuardianType = (t: string | null): GuardianDocumentType =>
  (GUARDIAN_DOCUMENT_TYPES as readonly string[]).includes(t ?? "") ? (t as GuardianDocumentType) : "identity_card";

export async function guardianPageState(link: Extract<GuardianLink, { status: "open" }>): Promise<GuardianPageState> {
  const g = link.guardian;
  const doc = await loadGuardianDocument(g);
  const dataDone = Boolean(g.firstName?.trim() && g.lastName?.trim() && g.taxCode?.trim());
  const documentDone = Boolean(doc?.frontKey && doc?.number);
  const { contract, privacy } = await loadTemplates(g.companyId);
  const docs = [contract, privacy]
    .filter((t): t is NonNullable<typeof t> => t !== null)
    .map((t) => ({ kind: t.kind as "contract" | "privacy", title: t.title, body: t.body }));
  const [frontUrl, backUrl] = await Promise.all([
    doc?.frontKey ? presignDocumentView(doc.frontKey) : null,
    doc?.backKey ? presignDocumentView(doc.backKey) : null,
  ]);
  return {
    school: link.school,
    student: link.student,
    licenseCategory: link.licenseCategory,
    step: resumeStep({ dataDone, documentDone, documentConfirmed: Boolean(doc?.confirmedAt) }),
    data: { firstName: g.firstName ?? "", lastName: g.lastName ?? "", taxCode: g.taxCode ?? "" },
    document: doc
      ? {
          documentType: asGuardianType(doc.documentType),
          number: doc.number,
          expiresAt: doc.expiresAt?.toISOString().slice(0, 10) ?? null,
          frontKey: doc.frontKey,
          backKey: doc.backKey,
          frontUrl,
          backUrl,
          confirmed: Boolean(doc.confirmedAt),
        }
      : null,
    contract: contract ? { pages: contractPagesLabel(docs.map((d) => d.body)), docs } : null,
  };
}

// ── Scritture ───────────────────────────────────────────────────────────────

export async function saveGuardianData(
  g: GuardianRecord,
  value: { firstName: string; lastName: string; taxCode: string; birthDate: string; sex: "M" | "F" },
) {
  await prisma.autoscuolaStudentGuardian.update({
    where: { id: g.id },
    data: {
      firstName: value.firstName,
      lastName: value.lastName,
      taxCode: value.taxCode,
      sex: value.sex,
      birthDate: new Date(`${value.birthDate}T00:00:00.000Z`),
    },
  });
}

/** Foto del documento: il browser la riduce, il server la scrive su R2 (niente CORS sul bucket). */
export async function uploadGuardianPhoto(g: GuardianRecord, body: Uint8Array, contentType: "image/jpeg" | "image/png") {
  const ext = contentType === "image/png" ? "png" : "jpg";
  const key = `${documentKeyPrefix(g.companyId, g.studentId)}${randomUUID()}.${ext}`;
  await getR2Client().send(
    new PutObjectCommand({ Bucket: documentsBucket(), Key: key, Body: body, ContentType: contentType }),
  );
  return { key, url: await presignDocumentView(key) };
}

export type SaveDocumentResult = { ok: true } | { ok: false; status: number; error: string };

/**
 * Documento scritto a mano dal genitore. Cambiarlo toglie la conferma;
 * `confirm` («Sono giusti») la mette, senza toccare i dati.
 */
export async function saveGuardianDocument(
  g: GuardianRecord,
  input: GuardianDocumentInput | null,
  confirm: boolean,
  today: string,
): Promise<SaveDocumentResult> {
  const existing = await loadGuardianDocument(g);

  if (!input) {
    if (!confirm || !existing?.frontKey || !existing.number) {
      return { ok: false, status: 409, error: "Prima scrivi i dati del documento." };
    }
    const confirmedAt = new Date();
    await prisma.autoscuolaDocument.update({
      where: { id: existing.id },
      data: {
        confirmedAt,
        confirmedById: null,
        guardianId: g.id,
        status: documentStatus({ ...existing, ...GUARDIAN_DOC_KIND, confirmedAt }, today),
      },
    });
    return { ok: true };
  }

  for (const key of [input.frontKey, input.backKey]) {
    if (!key) continue;
    if (!isDocumentKeyOf(key, g.companyId, g.studentId)) return { ok: false, status: 400, error: "Foto non valida." };
    if (!(await documentFileExists(key))) return { ok: false, status: 409, error: "Foto non ancora caricata." };
  }
  const data = {
    documentType: input.documentType,
    number: input.number,
    expiresAt: new Date(`${input.expiresAt}T00:00:00.000Z`),
    frontKey: input.frontKey,
    backKey: input.backKey,
    readData: { source: "manual", by: "guardian" } as Prisma.InputJsonValue,
    readAt: new Date(),
    confirmedAt: null,
    confirmedById: null,
    guardianId: g.id,
  };
  const status = documentStatus({ ...data, ...GUARDIAN_DOC_KIND }, today);
  if (existing) {
    await prisma.autoscuolaDocument.update({ where: { id: existing.id }, data: { ...data, status } });
  } else {
    await prisma.autoscuolaDocument.create({
      data: {
        companyId: g.companyId,
        studentId: g.studentId,
        name: "Documento d'identità del genitore",
        kind: "identity",
        holder: "guardian",
        ...data,
        status,
      },
    });
  }
  return { ok: true };
}

// ── Firma ───────────────────────────────────────────────────────────────────

export type SignResult = { ok: true; complete: boolean } | { ok: false; status: number; error: string };

/**
 * Firma del genitore dal suo link (decisione del 9/12): niente codice, la
 * casella di conferma. Nel registro: versioni firmate, impronta del testo, IP,
 * browser e ora; consenso privacy; genitore `completed`. La segreteria la
 * vede «da guardare» (`reviewedAt` null) finché non confronta documento e dati.
 */
export async function signAsGuardian(
  link: Extract<GuardianLink, { status: "open" }>,
  meta: { ip: string | null; userAgent: string | null; now?: Date },
): Promise<SignResult> {
  const g = link.guardian;
  const doc = await loadGuardianDocument(g);
  if (!(g.firstName && g.lastName && g.taxCode) || !doc?.confirmedAt) {
    return { ok: false, status: 409, error: "Prima conferma i tuoi dati e il documento." };
  }
  const { contract, privacy } = await loadTemplates(g.companyId);
  if (!contract) {
    return { ok: false, status: 409, error: "L'autoscuola sta ancora preparando il contratto." };
  }
  const signed = [contract, privacy].filter((t): t is NonNullable<typeof t> => t !== null);
  const textSha256 = createHash("sha256").update(signedTextCanonical(signed), "utf8").digest("hex");
  const now = meta.now ?? new Date();

  const done = await prisma.$transaction(async (tx) => {
    // Una firma sola anche con due tocchi: passa solo chi trova il genitore non ancora firmato.
    const claimed = await tx.autoscuolaStudentGuardian.updateMany({
      where: { id: g.id, status: { not: "completed" } },
      data: { status: "completed", completedAt: now },
    });
    if (claimed.count === 0) return false;
    await tx.autoscuolaSignature.createMany({
      data: signed.map((t) => ({
        companyId: g.companyId,
        studentId: g.studentId,
        signerType: "guardian",
        guardianId: g.id,
        subject: t.kind,
        templateId: t.id,
        templateVersion: t.version,
        phone: null,
        method: "link_confirm",
        textSha256,
        signedAt: now,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
      })),
    });
    await tx.autoscuolaStudentConsent.create({
      data: {
        companyId: g.companyId,
        studentId: g.studentId,
        guardianId: g.id,
        kind: "privacy",
        granted: true,
        policyVersion: privacy?.version ?? null,
        source: "guardian_page",
      },
    });
    return true;
  });
  if (!done) return { ok: false, status: 409, error: "Hai già firmato." };
  return { ok: true, complete: await studentDossierComplete(g, link.licenseCategory) };
}
