import "server-only";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import { guardianLinkSecret, stableGuardianLink } from "@/lib/autoscuole/enrollment";
import { guardianLinkUrl, guardianShareText } from "@/lib/autoscuole/enrollment/guardian";
import { isMinorOn } from "@/lib/autoscuole/student-checks/age";
import { SERVER_URL } from "@/lib/constants";

/**
 * Pezzi con il database delle route del genitore (REG-860): chi è l'allievo,
 * se è minorenne, e il link stabile che l'allievo condivide dall'app.
 */

export const guardianSelect = {
  id: true,
  firstName: true,
  lastName: true,
  status: true,
  invitedAt: true,
  linkExpiresAt: true,
  completedAt: true,
} as const;

export async function loadGuardianContext(companyId: string, studentId: string) {
  const [student, company, guardian] = await Promise.all([
    prisma.user.findUnique({ where: { id: studentId }, select: { birthDate: true } }),
    prisma.company.findUnique({ where: { id: companyId }, select: { name: true } }),
    prisma.autoscuolaStudentGuardian.findUnique({
      where: { companyId_studentId: { companyId, studentId } },
      select: guardianSelect,
    }),
  ]);
  const birthDay = student?.birthDate ? student.birthDate.toISOString().slice(0, 10) : null;
  const minor = birthDay ? isMinorOn(birthDay, romeToday()) : false;
  return { guardian, minor, schoolName: company?.name ?? "l'autoscuola" };
}

export class GuardianLinkSecretMissing extends Error {}

/**
 * Salva il genitore (se arrivano nome e cognome) e prepara il link da
 * condividere: lo stesso di prima se c'era già, con la scadenza spostata a
 * 30 giorni da oggi. Restituisce la riga e cosa condividere.
 */
export async function shareGuardianLink(input: {
  companyId: string;
  studentId: string;
  name?: { firstName: string; lastName: string };
  schoolName: string;
  now?: Date;
}) {
  const secret = guardianLinkSecret();
  if (!secret) throw new GuardianLinkSecretMissing();
  const now = input.now ?? new Date();
  const where = { companyId_studentId: { companyId: input.companyId, studentId: input.studentId } };

  const row = await prisma.autoscuolaStudentGuardian.upsert({
    where,
    create: {
      companyId: input.companyId,
      studentId: input.studentId,
      firstName: input.name?.firstName,
      lastName: input.name?.lastName,
      status: "invited",
      invitedAt: now,
    },
    update: { ...(input.name ?? {}), status: "invited" },
    select: { id: true, invitedAt: true },
  });
  const issuedAt = row.invitedAt ?? now;
  const link = stableGuardianLink({ guardianId: row.id, issuedAt, secret }, now);
  const guardian = await prisma.autoscuolaStudentGuardian.update({
    where: { id: row.id },
    data: { invitedAt: issuedAt, linkTokenHash: link.hash, linkExpiresAt: link.expiresAt },
    select: guardianSelect,
  });
  const url = guardianLinkUrl(SERVER_URL, link.token);
  return { guardian, share: { url, text: guardianShareText({ schoolName: input.schoolName, url }) } };
}
