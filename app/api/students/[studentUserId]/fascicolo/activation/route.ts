import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { canToggleDossier, existingStudentsPolicy } from "@/lib/autoscuole/fascicolo/existing-students";
import { FASCICOLO_ACTIVATED_KIND } from "@/lib/autoscuole/fascicolo/notifications";
import { MISSING_SNAPSHOT, REDO_NOTE_MAX, isRedoTarget, redoTargetName, type RedoTarget } from "@/lib/autoscuole/fascicolo/redo";
import { redoContentOf } from "@/lib/autoscuole/fascicolo/redo-content";
import { withdrawLiveRedos } from "@/lib/autoscuole/fascicolo/redo-withdraw";
import { fetchFascicoloRows } from "@/lib/autoscuole/fascicolo/staff-rows";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";
import { PUSH_ONLY, notifyAutoscuolaUser } from "@/lib/autoscuole/notify";
import { getServiceLimits, normalizeCompanyServices } from "@/lib/services";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";

/**
 * Piano gestionale/012 — «Attiva il fascicolo» per un allievo già iscritto
 * quando l'autoscuola ha scelto «non disturbarli» (decisioni di Tiziano,
 * 26/12/2026). Solo a modulo Gestionale acceso; solo titolare e admin.
 *
 *   POST { mode: "full" }                                  → il fascicolo vale tutto, come per gli altri
 *   POST { mode: "partial", targets: RedoTarget[], note? } → una richiesta per voce, mandate insieme
 *   DELETE                                                 → «Disattiva il fascicolo»: sempre; ritira
 *                                                            le richieste vive (le confermate restano)
 *
 * Totale o parziale, all'allievo parte una sola push `fascicolo_activated`
 * («Completa il tuo fascicolo»). Il cancello resta aperto: non lo blocca.
 * Nella parziale le voci già caricate diventano «da rifare» senza motivo,
 * quelle vuote «da caricare» (impronta vuota, `redo.ts`).
 */
export const dynamic = "force-dynamic";

const bodySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("full") }).strict(),
  z
    .object({
      mode: z.literal("partial"),
      targets: z.array(z.string().min(1).max(60)).min(1).max(12),
      note: z.string().trim().max(REDO_NOTE_MAX).nullable().optional(),
    })
    .strict(),
]);

type Params = { params: Promise<{ studentUserId: string }> };

async function schoolAccess({ params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return { response: denied };
  const { studentUserId } = await params;
  const access = await resolveStudentAccess(context.membership, studentUserId);
  if (!access.ok) return { response: access.response };
  if (!access.canWrite || access.isSelf) {
    return { response: NextResponse.json({ error: "Lo decide la segreteria" }, { status: 403 }) };
  }
  const companyId = context.membership.companyId;
  const member = await prisma.companyMember.findFirst({
    where: { companyId, userId: access.studentId, autoscuolaRole: "STUDENT" },
    select: { createdAt: true, dossierActivatedAt: true },
  });
  if (!member) return { response: NextResponse.json({ error: "Allievo non trovato" }, { status: 404 }) };
  const limits = getServiceLimits(normalizeCompanyServices(context.company.services), "AUTOSCUOLE");
  if (!canToggleDossier(member, existingStudentsPolicy(limits as Record<string, unknown>))) {
    return {
      response: NextResponse.json(
        { error: "Per questo allievo il fascicolo vale già tutto", code: "not_existing_student" },
        { status: 409 },
      ),
    };
  }
  syncTodoAfterChange(companyId);
  return { context, companyId, studentId: access.studentId, member };
}

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function POST(request: Request, params: Params) {
  const access = await schoolAccess(params);
  if ("response" in access) return access.response;
  const { context, companyId, studentId, member } = access;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
  const body = parsed.data;
  const now = new Date();

  if (body.mode === "full") {
    if (member.dossierActivatedAt) return NextResponse.json({ ok: true, mode: "full" }, noStore);
    await prisma.companyMember.updateMany({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
      data: { dossierActivatedAt: now, dossierActivatedById: context.membership.userId },
    });
    await notifyActivated({ companyId, studentId, mode: "full", targets: [], body: "L'autoscuola ti chiede di completare il fascicolo nell'app.", now });
    return NextResponse.json({ ok: true, mode: "full" }, noStore);
  }

  if (member.dossierActivatedAt) {
    return NextResponse.json({ error: "Il fascicolo è già attivo tutto", code: "already_full" }, { status: 409 });
  }
  const targets = [...new Set(body.targets)];
  if (!targets.every(isRedoTarget)) return NextResponse.json({ error: "Voce sconosciuta" }, { status: 400 });
  const bundle = await fetchFascicoloRows(context.company, [studentId]);
  const rows = bundle.students.get(studentId);
  if (!rows) return NextResponse.json({ error: "Allievo non trovato" }, { status: 404 });
  const extraLabel = (target: string) => bundle.settings.extra.find((extra) => `other:${extra.key}` === target)?.label ?? null;
  if (targets.some((target) => target.startsWith("other:") && !extraLabel(target))) {
    return NextResponse.json({ error: "Voce sconosciuta" }, { status: 400 });
  }
  const contentOf = redoContentOf({
    studentId,
    user: rows.user,
    documents: rows.documents.filter((d) => d.holder === "student"),
    currentCase: rows.currentCase,
  });
  const note = body.note?.trim() || null;
  await prisma.$transaction([
    prisma.autoscuolaDossierRedo.updateMany({
      where: { companyId, studentId, target: { in: targets }, closedAt: null },
      data: { closedAt: now },
    }),
    prisma.autoscuolaDossierRedo.createMany({
      data: targets.map((target) => ({
        companyId,
        studentId,
        target,
        reasons: [],
        note,
        snapshot: contentOf(target as RedoTarget)?.snapshot ?? MISSING_SNAPSHOT,
        requestedById: context.membership.userId,
        requestedAt: now,
      })),
    }),
  ]);
  const names = targets.map((target) => redoTargetName(target as RedoTarget, extraLabel(target)).toLowerCase());
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0];
  await notifyActivated({
    companyId,
    studentId,
    mode: "partial",
    targets,
    body: `L'autoscuola ti chiede ${list}.${note ? ` ${/[.!?]$/.test(note) ? note : `${note}.`}` : ""}`,
    now,
  });
  return NextResponse.json({ ok: true, mode: "partial", targets }, noStore);
}

export async function DELETE(_request: Request, params: Params) {
  const access = await schoolAccess(params);
  if ("response" in access) return access.response;
  const { context, companyId, studentId } = access;
  const now = new Date();
  await prisma.companyMember.updateMany({
    where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
    data: { dossierActivatedAt: null, dossierActivatedById: null },
  });
  // Solo le richieste vive: le voci già confermate restano nel fascicolo.
  await withdrawLiveRedos({ company: context.company, studentId, now });
  return NextResponse.json({ ok: true }, noStore);
}

/** Una push sola, totale o parziale. Non lancia mai e rispetta manutenzione e invii spenti (staging). */
async function notifyActivated(input: { companyId: string; studentId: string; mode: "full" | "partial"; targets: string[]; body: string; now: Date }) {
  await notifyAutoscuolaUser({
    companyId: input.companyId,
    kind: FASCICOLO_ACTIVATED_KIND,
    audience: "student",
    recipient: { userId: input.studentId },
    supports: PUSH_ONLY,
    channels: PUSH_ONLY,
    title: "Completa il tuo fascicolo",
    body: input.body,
    data: { mode: input.mode, targets: input.targets, activatedAt: input.now.toISOString() },
  });
}
