"use server";

import { z } from "zod";

import { prisma } from "@/db/prisma";
import { updateStudentPhase } from "@/lib/actions/autoscuole.actions";
import { REVOKE_NOTE_MAX } from "@/lib/autoscuole/fascicolo/access";
import {
  approvalPhaseFromSettings,
  approveDossier,
  awaitsApproval,
  keepsPhaseOnApproval,
  revokeDossier,
} from "@/lib/autoscuole/fascicolo/gate";
import { AUTOSCUOLE_CACHE_SEGMENTS, invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";
import {
  dossierActiveFor,
  existingStudentsChoice,
  existingStudentsPolicy,
  withEffectiveGate,
} from "@/lib/autoscuole/fascicolo/existing-students";
import { hasSomethingOutstanding, loadGoReadiness } from "@/lib/autoscuole/fascicolo/load-staff-fascicolo";
import { PUSH_ONLY, notifyAutoscuolaUser } from "@/lib/autoscuole/notify";
import { isOwner } from "@/lib/autoscuole/roles";
import { GESTIONALE_NOT_ACTIVE, requireGestionaleAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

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
  // ogni azione di questo file scrive il fascicolo: la campanella si riallinea dopo la risposta
  syncTodoAfterChange(membership.companyId);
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
 *
 * REG-981: il via si dà anche a fascicolo incompleto (prima, REG-965, solo a
 * fascicolo completo), anche dopo una revoca. Cambia solo il testo della
 * push: l'allievo entra e trova in home cosa gli manca.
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

    const members = (
      await prisma.companyMember.findMany({
        where: { companyId, userId: { in: payload.studentIds }, autoscuolaRole: "STUDENT" },
        select: { userId: true, studentPhase: true, dossierGate: true, dossierRevokedAt: true, dossierActivatedAt: true, createdAt: true },
      })
    )
      // REG-872: per i già iscritti il cancello lo decide la scelta dell'autoscuola.
      .map((member) => withEffectiveGate(member, existingStudentsPolicy(service?.limits as Record<string, unknown> | null)))
      .filter(awaitsApproval);
    // REG-965: chi ha già una fase (creato dalla segreteria, in attesa dopo il
    // «Primo accesso») la tiene: si approva e basta. La fase si sceglie solo
    // per chi è ancora «In attesa».
    const needsPhase = members.some((member) => !keepsPhaseOnApproval(member));
    if (needsPhase && !target) return { success: false as const, message: "Scegli da dove partono." };

    const done: string[] = [];
    const failed: Array<{ studentId: string; message: string }> = [];
    // REG-981: completo o no, il via passa. Serve solo a scegliere la push.
    const readiness = await loadGoReadiness(context.company, members.map((member) => member.userId));
    for (const member of members) {
      if (keepsPhaseOnApproval(member) || target === "AWAITING" || member.studentPhase === target) {
        // Approvato senza cambiare fase: entra nell'app, la fase si sceglie dopo.
        await approveDossier(prisma, { companyId, studentId: member.userId, actorUserId: context.membership.userId });
        const incomplete = !readiness.get(member.userId);
        await notifyAutoscuolaUser({
          companyId,
          kind: "fascicolo_approved",
          audience: "student",
          recipient: { userId: member.userId },
          supports: PUSH_ONLY,
          channels: PUSH_ONLY,
          title: "Fascicolo approvato",
          body: incomplete
            ? FASCICOLO_APPROVED_INCOMPLETE_BODY
            : "L'autoscuola ha approvato il tuo fascicolo: puoi entrare nell'app.",
          // Per l'elenco notifiche dell'app (REG-965): id `fascicolo_approved_<companyId>`.
          data: { companyId, approvedAt: new Date().toISOString(), incomplete },
        });
        done.push(member.userId);
        continue;
      }
      if (!target) continue;
      const result = await updateStudentPhase({
        studentId: member.userId,
        phase: target,
        ...(target === "TEORIA" ? { grantSeat: true } : {}),
      });
      if (result.success) done.push(member.userId);
      else failed.push({ studentId: member.userId, message: result.message ?? "Non siamo riusciti a dare il via." });
    }
    return { success: true as const, data: { done, failed, phase: target ?? null } };
  } catch (error) {
    return failure(error);
  }
}

/** Le push del via a fascicolo incompleto e della revoca (testi approvati da Tiziano, 17/12/2026). */
const FASCICOLO_APPROVED_INCOMPLETE_BODY =
  "Puoi entrare nell'app. Nel fascicolo manca ancora qualcosa: lo trovi in home.";
const FASCICOLO_REVOKED_TITLE = "Accesso sospeso";
const FASCICOLO_REVOKED_BODY = "L'autoscuola ha sospeso il tuo accesso: completa il fascicolo per rientrare.";

const revokeSchema = z.object({
  studentId: z.string().uuid(),
  /** Facoltativa: la vede l'allievo nella schermata di blocco. */
  note: z.string().trim().max(REVOKE_NOTE_MAX).optional().nullable(),
});

/**
 * REG-981 — «Blocca app» (decisioni di Tiziano, 17/12/2026): per esempio
 * l'allievo non rimanda un documento rimbalzato. Il cancello torna chiuso e
 * l'app lo blocca sul fascicolo finché la segreteria non ridà il via (anche a
 * fascicolo incompleto).
 *
 * Si toglie solo a chi ce l'ha e ha il fascicolo attivo: non a un già iscritto
 * con la scelta «Lasciali come sono» (REG-872), per cui il fascicolo non c'è.
 * Restano la fase, la data di iscrizione al registro e le guide prenotate.
 * Push `fascicolo_revoked` all'allievo, con la nota.
 */
export async function revokeStudentDossierGo(input: z.infer<typeof revokeSchema>) {
  try {
    const context = await schoolContext();
    const { studentId, note } = revokeSchema.parse(input);
    const companyId = context.membership.companyId;
    const [member, service] = await Promise.all([
      prisma.companyMember.findFirst({
        where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
        select: { userId: true, studentPhase: true, dossierGate: true, dossierRevokedAt: true, dossierActivatedAt: true, createdAt: true },
      }),
      prisma.companyService.findFirst({ where: { companyId, serviceKey: "AUTOSCUOLE" }, select: { limits: true } }),
    ]);
    if (!member) return { success: false as const, message: "Allievo non trovato." };
    const policy = existingStudentsPolicy(service?.limits as Record<string, unknown> | null);
    if (!dossierActiveFor(member, policy)) {
      return { success: false as const, message: "Per questo allievo il fascicolo non è attivo." };
    }
    if (awaitsApproval(withEffectiveGate(member, policy))) {
      return { success: false as const, message: "Non ha ancora il via." };
    }
    if (!(await hasSomethingOutstanding(context.company, studentId))) {
      return { success: false as const, message: "Il fascicolo è completo: l'app non si blocca." };
    }

    const now = new Date();
    const text = note?.trim() ? note.trim() : null;
    await revokeDossier(prisma, { companyId, studentId, actorUserId: context.membership.userId, note: text, now });
    await notifyAutoscuolaUser({
      companyId,
      kind: "fascicolo_revoked",
      audience: "student",
      recipient: { userId: studentId },
      supports: PUSH_ONLY,
      channels: PUSH_ONLY,
      title: FASCICOLO_REVOKED_TITLE,
      body: FASCICOLO_REVOKED_BODY,
      // Per l'elenco notifiche dell'app: id `fascicolo_revoked_<companyId>`.
      data: { companyId, revokedAt: now.toISOString(), note: text },
    });
    return { success: true as const, data: { revokedAt: now.toISOString() } };
  } catch (error) {
    return failure(error);
  }
}

const existingStudentsSchema = z.object({ mode: z.enum(["skip", "dossier"]) });

/**
 * REG-872 — la scelta del titolare sugli allievi già iscritti all'accensione
 * del modulo (dialog «Come vuoi gestire gli allievi già iscritti?»). Si fa una
 * volta: se c'è già (scelta qui o dal backoffice) non si sovrascrive e torna
 * quella salvata. Dopo si cambia solo dal backoffice.
 */
export async function chooseExistingStudentsMode(input: z.infer<typeof existingStudentsSchema>) {
  try {
    const context = await schoolContext();
    const { mode } = existingStudentsSchema.parse(input);
    const companyId = context.membership.companyId;
    const saved = await prisma.$transaction(async (tx) => {
      const service = await tx.companyService.findFirst({
        where: { companyId, serviceKey: "AUTOSCUOLE" },
        select: { id: true, limits: true },
      });
      if (!service) throw new Error("Servizio non trovato.");
      const limits = (service.limits ?? {}) as Record<string, unknown>;
      const already = existingStudentsChoice(limits);
      if (already) return already;
      await tx.companyService.update({
        where: { id: service.id },
        data: { limits: { ...limits, gestionaleExistingStudents: mode } },
      });
      return mode;
    });
    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.SETTINGS] });
    return { success: true as const, data: { mode: saved } };
  } catch (error) {
    return failure(error);
  }
}
