import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { isInstructor, isOwner, isStudent } from "@/lib/autoscuole/roles";

/**
 * Chi può leggere e scrivere i dati del fascicolo di un allievo (REG-845 e
 * seguenti). `studentUserId = "me"` = l'utente stesso.
 *
 * - l'allievo: i suoi dati, lettura e scrittura;
 * - titolare / admin (la segreteria): ogni allievo della sua autoscuola,
 *   lettura e scrittura;
 * - istruttore: solo lettura;
 * - nessun altro.
 * L'allievo deve essere membro dell'autoscuola attiva.
 */
export async function resolveStudentAccess(
  membership: { userId: string; companyId: string; role: string; autoscuolaRole: string | null },
  studentUserId: string,
): Promise<
  | { ok: true; studentId: string; canWrite: boolean; isSelf: boolean }
  | { ok: false; response: NextResponse }
> {
  const isSelf = studentUserId === "me" || studentUserId === membership.userId;
  const studentId = isSelf ? membership.userId : studentUserId;
  const staffWrite = membership.role === "admin" || isOwner(membership.autoscuolaRole);
  const staffRead = staffWrite || isInstructor(membership.autoscuolaRole);

  if (isSelf) {
    if (!isStudent(membership.autoscuolaRole) && !staffWrite) {
      return { ok: false, response: NextResponse.json({ error: "Solo per gli allievi" }, { status: 403 }) };
    }
    return { ok: true, studentId, canWrite: true, isSelf: true };
  }
  if (!staffRead) {
    return { ok: false, response: NextResponse.json({ error: "Non autorizzato" }, { status: 403 }) };
  }
  if (!/^[0-9a-f-]{36}$/i.test(studentId)) {
    return { ok: false, response: NextResponse.json({ error: "Allievo non trovato" }, { status: 404 }) };
  }
  const member = await prisma.companyMember.findFirst({
    where: { userId: studentId, companyId: membership.companyId },
    select: { autoscuolaRole: true },
  });
  if (!member || !isStudent(member.autoscuolaRole)) {
    return { ok: false, response: NextResponse.json({ error: "Allievo non trovato" }, { status: 404 }) };
  }
  return { ok: true, studentId, canWrite: staffWrite, isSelf: false };
}
