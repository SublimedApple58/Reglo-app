"use server";

import { z } from "zod";

import { prisma } from "@/db/prisma";
import { updateStudentPhase } from "@/lib/actions/autoscuole.actions";
import { approvalPhaseFromSettings, approveDossier, awaitsApproval } from "@/lib/autoscuole/fascicolo/gate";
import { PUSH_ONLY, notifyAutoscuolaUser } from "@/lib/autoscuole/notify";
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

const approveSchema = z.object({
  studentIds: z.array(z.string().uuid()).min(1).max(200),
  /** Serve solo se l'impostazione dell'autoscuola è «In attesa»: lì sceglie la segreteria. */
  phase: z.enum(["TEORIA", "PRATICA", "AWAITING"]).optional(),
});

/**
 * REG-866 — «Dai il via»: approva il fascicolo e mette l'allievo nella sua
 * fase, in un gesto, anche per più allievi insieme.
 *
 * La fase la decide l'impostazione «Chi si registra dall'app parte da»: Teoria
 * o Foglio rosa → ci passano da soli; «In attesa» → vale quella scelta qui
 * (`phase`), compreso lasciarli In attesa: approvati entrano comunque nell'app.
 * Il passaggio di fase è quello di sempre (`updateStudentPhase`: stessi
 * controlli, stessa notifica, una licenza quiz a testa per la Teoria). Chi non
 * passa (es. licenze finite) resta com'era e torna nell'elenco con il motivo.
 */
export async function approveStudentsDossier(input: z.infer<typeof approveSchema>) {
  try {
    const context = await schoolContext();
    const payload = approveSchema.parse(input);
    const companyId = context.membership.companyId;
    const service = await prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const target = approvalPhaseFromSettings(service?.limits as Record<string, unknown> | null) ?? payload.phase;
    if (!target) return { success: false as const, message: "Scegli da dove partono." };

    const members = await prisma.companyMember.findMany({
      where: { companyId, userId: { in: payload.studentIds }, autoscuolaRole: "STUDENT" },
      select: { userId: true, studentPhase: true, dossierGate: true },
    });
    const done: string[] = [];
    const failed: Array<{ studentId: string; message: string }> = [];
    for (const member of members.filter(awaitsApproval)) {
      if (target === "AWAITING" || member.studentPhase === target) {
        // Approvato senza cambiare fase: entra nell'app, la fase si sceglie dopo.
        await approveDossier(prisma, { companyId, studentId: member.userId, actorUserId: context.membership.userId });
        await notifyAutoscuolaUser({
          companyId,
          kind: "fascicolo_approved",
          audience: "student",
          recipient: { userId: member.userId },
          supports: PUSH_ONLY,
          channels: PUSH_ONLY,
          title: "Fascicolo approvato",
          body: "L'autoscuola ha approvato il tuo fascicolo: puoi entrare nell'app.",
        });
        done.push(member.userId);
        continue;
      }
      const result = await updateStudentPhase({
        studentId: member.userId,
        phase: target,
        ...(target === "TEORIA" ? { grantSeat: true } : {}),
      });
      if (result.success) done.push(member.userId);
      else failed.push({ studentId: member.userId, message: result.message ?? "Non siamo riusciti a dare il via." });
    }
    return { success: true as const, data: { done, failed, phase: target } };
  } catch (error) {
    return failure(error);
  }
}
