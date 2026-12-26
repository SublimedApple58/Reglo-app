import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";

import {
  signedOnPaperFor,
  effectiveDossierGate,
  existingStudentsPolicy,
  type ExistingStudentsPolicy,
} from "./existing-students";

/**
 * REG-872 — le regole dei già iscritti (`existing-students.ts`) lette dal
 * server, dalla cache delle impostazioni (5 min, invalidata dal backoffice).
 */
type Db = Prisma.TransactionClient | typeof prisma;

/** La scelta dell'autoscuola, oppure null a modulo spento. */
export async function loadExistingStudentsPolicy(companyId: string): Promise<ExistingStudentsPolicy | null> {
  const limits = await getCachedCompanyServiceLimits(companyId);
  return isGestionaleEnabledInLimits(limits) ? existingStudentsPolicy(limits) : null;
}

/**
 * Il cancello come va letto. A modulo spento è quello scritto: lì niente
 * cambia rispetto a prima.
 */
export async function loadEffectiveDossierGate(
  companyId: string,
  member: { dossierGate: string | null; createdAt: Date; dossierActivatedAt?: Date | null; dossierRevokedAt?: Date | null },
): Promise<string | null> {
  const policy = await loadExistingStudentsPolicy(companyId);
  return policy ? effectiveDossierGate(member, policy) : member.dossierGate;
}

/** Le firme su carta (contratto e, per i minorenni, genitore) valgono per questo allievo? */
export async function loadSignedOnPaper(db: Db, companyId: string, studentId: string): Promise<boolean> {
  const policy = await loadExistingStudentsPolicy(companyId);
  if (!policy) return false;
  const member = await db.companyMember.findFirst({
    where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
    select: { createdAt: true },
  });
  return member ? signedOnPaperFor(member, policy) : false;
}
