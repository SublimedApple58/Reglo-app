import "server-only";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import { createGuardianLink } from "@/lib/autoscuole/enrollment";
import { guardianLinkUrl, guardianSmsText } from "@/lib/autoscuole/enrollment/guardian";
import { isMinorOn } from "@/lib/autoscuole/student-checks/age";
import { SERVER_URL } from "@/lib/constants";
import { sendSms, type SmsResult } from "@/lib/sms/telnyx-sms";

export { smsOutcome } from "@/lib/autoscuole/enrollment/guardian";

/**
 * Pezzi con il database delle route del genitore (REG-860): chi è l'allievo,
 * se è minorenne, e il giro «nuovo link → salva l'impronta → SMS».
 */

export const guardianSelect = {
  id: true,
  firstName: true,
  lastName: true,
  phone: true,
  status: true,
  invitedAt: true,
  linkExpiresAt: true,
  completedAt: true,
} as const;

export async function loadGuardianContext(companyId: string, studentId: string) {
  const [student, company, guardian] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: { firstName: true, name: true, birthDate: true, phone: true, loginPhone: true },
    }),
    prisma.company.findUnique({ where: { id: companyId }, select: { name: true } }),
    prisma.autoscuolaStudentGuardian.findUnique({
      where: { companyId_studentId: { companyId, studentId } },
      select: guardianSelect,
    }),
  ]);
  const birthDay = student?.birthDate ? student.birthDate.toISOString().slice(0, 10) : null;
  const minor = birthDay ? isMinorOn(birthDay, romeToday()) : false;
  const firstName =
    student?.firstName?.trim() || (student?.name && student.name !== "NO_NAME" ? student.name.split(" ")[0] : "") || "un allievo";
  return { student, company, guardian, minor, studentFirstName: firstName, schoolName: company?.name ?? "l'autoscuola" };
}

/**
 * Nuovo link (14 giorni) salvato come impronta, poi l'SMS. Il link vecchio
 * smette di valere appena si salva il nuovo.
 */
export async function inviteGuardian(input: {
  companyId: string;
  studentId: string;
  firstName: string;
  lastName: string;
  phone: string;
  studentFirstName: string;
  schoolName: string;
  now?: Date;
}): Promise<{ guardian: Awaited<ReturnType<typeof saveInvite>>; sms: SmsResult }> {
  const link = createGuardianLink(input.now);
  const saved = await saveInvite(input, link);
  const url = guardianLinkUrl(SERVER_URL, link.token);
  const sms = await sendSms({
    to: input.phone,
    text: guardianSmsText({ studentFirstName: input.studentFirstName, schoolName: input.schoolName, url }),
  });
  if (sms.status === "sent" || sms.status === "skipped") return { guardian: saved, sms };
  // SMS non partito: i dati restano, ma niente «In attesa» nel fascicolo e
  // niente attesa di un minuto per riprovare. Il link non vale.
  const guardian = await prisma.autoscuolaStudentGuardian.update({
    where: { id: saved.id },
    data: { status: "pending", invitedAt: null, linkTokenHash: null, linkExpiresAt: null },
    select: guardianSelect,
  });
  return { guardian, sms };
}

function saveInvite(
  input: { companyId: string; studentId: string; firstName: string; lastName: string; phone: string; now?: Date },
  link: { hash: string; expiresAt: Date },
) {
  const data = {
    firstName: input.firstName,
    lastName: input.lastName,
    phone: input.phone,
    status: "invited",
    linkTokenHash: link.hash,
    linkExpiresAt: link.expiresAt,
    invitedAt: input.now ?? new Date(),
  };
  return prisma.autoscuolaStudentGuardian.upsert({
    where: { companyId_studentId: { companyId: input.companyId, studentId: input.studentId } },
    create: { companyId: input.companyId, studentId: input.studentId, ...data },
    update: data,
    select: guardianSelect,
  });
}
