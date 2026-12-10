"use server";

import { z } from "zod";

import { prisma } from "@/db/prisma";
import { updateStudentPhase } from "@/lib/actions/autoscuole.actions";
import { isOwner } from "@/lib/autoscuole/roles";
import { GESTIONALE_NOT_ACTIVE, requireGestionaleAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";

/**
 * REG-865 / REG-866 — le scritture della segreteria sul fascicolo che non
 * avevano una porta: foto profilo verificata, firma del genitore guardata, via
 * in blocco. Tutto dietro il modulo «Gestionale» (REG-961) e solo per titolare
 * e admin. Le letture sono GET (`/api/students/[id]/fascicolo`,
 * `/api/autoscuole/fascicolo-todo`); le conferme di documenti, anagrafica e
 * certificato passano dalle route già esistenti (`/api/students/[id]/…`).
 */

const studentIdSchema = z.string().uuid();

/** Modulo acceso e ruolo di segreteria (titolare o admin). */
async function schoolContext() {
  const context = await requireGestionaleAccess();
  const { membership } = context;
  if (!(membership.role === "admin" || isOwner(membership.autoscuolaRole))) {
    throw new Error("Operazione non consentita.");
  }
  return context;
}

async function staffContext(studentId: string) {
  const context = await schoolContext();
  const { membership } = context;
  const id = studentIdSchema.parse(studentId);
  const member = await prisma.companyMember.findFirst({
    where: { companyId: membership.companyId, userId: id, autoscuolaRole: "STUDENT" },
    select: { userId: true },
  });
  if (!member) throw new Error("Allievo non trovato.");
  return { context, studentId: id };
}

const failure = (error: unknown) => ({
  success: false as const,
  message:
    error instanceof Error && error.message === GESTIONALE_NOT_ACTIVE
      ? "Modulo Gestionale non attivo."
      : formatError(error),
});

/**
 * La segreteria ha guardato la foto profilo (da lì si ritaglia la
 * fototessera). Vale per QUELLA foto: se l'allievo ne carica un'altra torna da
 * guardare da sola, perché si confronta la chiave del file.
 */
export async function verifyStudentPhoto(studentId: string) {
  try {
    const { context, studentId: id } = await staffContext(studentId);
    const user = await prisma.user.findUnique({ where: { id }, select: { image: true } });
    if (!user?.image) return { success: false as const, message: "L'allievo non ha ancora caricato la foto." };
    await prisma.user.update({
      where: { id },
      data: {
        photoVerifiedKey: user.image,
        photoVerifiedAt: new Date(),
        photoVerifiedById: context.membership.userId,
      },
    });
    return { success: true as const };
  } catch (error) {
    return failure(error);
  }
}

/**
 * La segreteria ha confrontato il documento del genitore con i suoi dati
 * (REG-861): le firme del genitore non sono più «da guardare».
 */
export async function reviewGuardianSignature(studentId: string) {
  try {
    const { context, studentId: id } = await staffContext(studentId);
    const updated = await prisma.autoscuolaSignature.updateMany({
      where: { companyId: context.membership.companyId, studentId: id, signerType: "guardian", reviewedAt: null },
      data: { reviewedAt: new Date(), reviewedById: context.membership.userId },
    });
    if (updated.count === 0) {
      const any = await prisma.autoscuolaSignature.count({
        where: { companyId: context.membership.companyId, studentId: id, signerType: "guardian" },
      });
      if (!any) return { success: false as const, message: "Il genitore non ha ancora firmato." };
    }
    return { success: true as const };
  } catch (error) {
    return failure(error);
  }
}

const giveGoSchema = z.object({
  studentIds: z.array(z.string().uuid()).min(1).max(200),
  phase: z.enum(["TEORIA", "PRATICA"]),
});

/**
 * REG-866 — «Dai il via» a più allievi insieme. È il cambio fase di sempre
 * (`updateStudentPhase`: stessi controlli, stessa notifica all'allievo, stessa
 * data di iscrizione sulla pratica), un allievo alla volta. In Teoria usa una
 * licenza quiz a testa: chi resta senza licenza non passa e torna nell'elenco
 * di chi non è partito, con il motivo.
 */
export async function giveStudentsGo(input: z.infer<typeof giveGoSchema>) {
  try {
    const context = await schoolContext();
    const payload = giveGoSchema.parse(input);
    const awaiting = await prisma.companyMember.findMany({
      where: {
        companyId: context.membership.companyId,
        userId: { in: payload.studentIds },
        autoscuolaRole: "STUDENT",
        studentPhase: "AWAITING",
      },
      select: { userId: true },
    });
    const done: string[] = [];
    const failed: Array<{ studentId: string; message: string }> = [];
    for (const { userId } of awaiting) {
      const result = await updateStudentPhase({
        studentId: userId,
        phase: payload.phase,
        ...(payload.phase === "TEORIA" ? { grantSeat: true } : {}),
      });
      if (result.success) done.push(userId);
      else failed.push({ studentId: userId, message: result.message ?? "Non siamo riusciti a dare il via." });
    }
    return { success: true as const, data: { done, failed } };
  } catch (error) {
    return failure(error);
  }
}
