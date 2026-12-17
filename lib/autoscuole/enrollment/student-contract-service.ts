import "server-only";

import { createHash } from "crypto";

import { prisma } from "@/db/prisma";
import { needsSignature } from "@/lib/autoscuole/enrollment";
import { loadContractOnPaper } from "@/lib/autoscuole/fascicolo/existing-students-server";
import {
  contractView,
  loadPublishedContract,
  type ContractView,
} from "@/lib/autoscuole/enrollment/contract-templates";
import { signedTextCanonical } from "@/lib/autoscuole/enrollment/guardian-page";
import { loadGuardianContext } from "@/lib/autoscuole/enrollment/guardian-service";

/**
 * REG-858 — «Contratto e privacy» dell'allievo nell'app (T-1.16). Decisione
 * del 9/12, come per il genitore: niente codice SMS. L'allievo legge contratto
 * e informativa e firma con la casella di conferma; la firma va nel registro
 * di REG-861 (`AutoscuolaSignature`: chi, quando, versioni, impronta del
 * testo, IP e dispositivo) con il consenso privacy.
 *
 * Minorenne: firma la sua parte. Vale anche la firma del genitore dalla sua
 * pagina, che resta una voce a sé del fascicolo («Firma del genitore»): se
 * manca, il ragazzo non resta bloccato.
 */

export const STUDENT_SIGN_METHOD = "app_confirm";

export type StudentContractState = {
  /** null finché l'autoscuola non pubblica il contratto (la firma aspetta). */
  contract: ContractView | null;
  /** Ha già firmato le versioni in vigore (o su carta, vedi `onPaper`). */
  signed: boolean;
  signedAt: string | null;
  /** REG-872: già iscritto all'accensione del modulo, firmato su carta. */
  onPaper: boolean;
  minor: boolean;
  /** Il genitore (minorenni): nome e se ha già firmato. */
  guardian: { name: string | null; signed: boolean } | null;
};

async function loadStudentSignatures(companyId: string, studentId: string) {
  return prisma.autoscuolaSignature.findMany({
    where: { companyId, studentId, signerType: "student", subject: { in: ["contract", "privacy"] } },
    select: { subject: true, templateId: true, templateVersion: true, signedAt: true },
    orderBy: { signedAt: "desc" },
  });
}

export async function studentContractState(companyId: string, studentId: string): Promise<StudentContractState> {
  const [templates, signatures, ctx, onPaper] = await Promise.all([
    loadPublishedContract(companyId),
    loadStudentSignatures(companyId, studentId),
    loadGuardianContext(companyId, studentId),
    loadContractOnPaper(prisma, companyId, studentId),
  ]);
  const signedInApp =
    templates.contract !== null &&
    !needsSignature(signatures, "contract", templates.contract) &&
    !needsSignature(signatures, "privacy", templates.privacy);
  const signed = signedInApp || onPaper;
  const g = ctx.guardian;
  return {
    contract: contractView(templates),
    signed,
    signedAt: signedInApp ? (signatures[0]?.signedAt.toISOString() ?? null) : null,
    onPaper: onPaper && !signedInApp,
    minor: ctx.minor,
    guardian: g
      ? {
          name: [g.firstName, g.lastName].filter(Boolean).join(" ").trim() || null,
          signed: g.status === "completed",
        }
      : null,
  };
}

export type StudentSignResult =
  | { ok: true; signedAt: string }
  | { ok: false; status: number; code: "not_published" | "signed"; error: string };

/**
 * Firma dell'allievo: contratto e informativa in vigore, impronta del testo,
 * IP, dispositivo e ora; consenso privacy (`source: app`). Una firma sola anche
 * con due tocchi (lucchetto della transazione sull'allievo).
 */
export async function signAsStudent(input: {
  companyId: string;
  studentId: string;
  ip: string | null;
  userAgent: string | null;
  now?: Date;
}): Promise<StudentSignResult> {
  const { companyId, studentId } = input;
  const templates = await loadPublishedContract(companyId);
  if (!templates.contract) {
    return {
      ok: false,
      status: 409,
      code: "not_published",
      error: "L'autoscuola sta preparando il contratto: lo firmi appena è pronto.",
    };
  }
  const signed = [templates.contract, templates.privacy].filter((t): t is NonNullable<typeof t> => t !== null);
  const textSha256 = createHash("sha256").update(signedTextCanonical(signed), "utf8").digest("hex");
  const now = input.now ?? new Date();

  const done = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reg858-sign:${studentId}`}))`;
    const existing = await tx.autoscuolaSignature.findMany({
      where: { companyId, studentId, signerType: "student", subject: { in: ["contract", "privacy"] } },
      select: { subject: true, templateId: true, templateVersion: true },
    });
    if (!needsSignature(existing, "contract", templates.contract) && !needsSignature(existing, "privacy", templates.privacy)) {
      return false;
    }
    await tx.autoscuolaSignature.createMany({
      data: signed.map((t) => ({
        companyId,
        studentId,
        signerType: "student",
        guardianId: null,
        subject: t.kind,
        templateId: t.id,
        templateVersion: t.version,
        phone: null,
        method: STUDENT_SIGN_METHOD,
        textSha256,
        signedAt: now,
        ip: input.ip,
        userAgent: input.userAgent?.slice(0, 500) ?? null,
      })),
    });
    await tx.autoscuolaStudentConsent.create({
      data: {
        companyId,
        studentId,
        kind: "privacy",
        granted: true,
        policyVersion: templates.privacy?.version ?? null,
        source: "app",
        actorUserId: studentId,
      },
    });
    return true;
  });
  if (!done) return { ok: false, status: 409, code: "signed", error: "Hai già firmato." };
  return { ok: true, signedAt: now.toISOString() };
}
