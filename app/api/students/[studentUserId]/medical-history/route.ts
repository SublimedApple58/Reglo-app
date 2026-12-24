import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

/**
 * REG-962 — certificato anamnestico del medico curante: la segreteria lo
 * guarda (di persona o sulla carta) e mette la spunta. **Il contenuto non si
 * salva mai**: sulla pratica restano solo quando e chi l'ha verificato.
 * Solo a modulo Gestionale acceso.
 *
 *   GET → { cases: [{ caseId, licenseCategory, verifiedAt, verifiedBy }] }  (allievo, segreteria, istruttori)
 *   PUT { caseId?, verified } → spunta o la toglie (solo segreteria)
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ studentUserId: string }> };

const bodySchema = z.object({ caseId: z.string().uuid().optional(), verified: z.boolean() }).strict();

const openCases = (companyId: string, studentId: string) =>
  prisma.autoscuolaCase.findMany({
    where: { companyId, studentId, licensePath: { closedAt: null } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      medicalHistoryVerifiedAt: true,
      medicalHistoryVerifiedById: true,
      licensePath: { select: { licenseCategory: true } },
    },
  });

async function view(rows: Awaited<ReturnType<typeof openCases>>) {
  const ids = [...new Set(rows.map((r) => r.medicalHistoryVerifiedById).filter((v): v is string => !!v))];
  const users = ids.length
    ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const names = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({
    caseId: r.id,
    licenseCategory: r.licensePath?.licenseCategory ?? null,
    verifiedAt: r.medicalHistoryVerifiedAt?.toISOString() ?? null,
    verifiedBy: r.medicalHistoryVerifiedById ? (names.get(r.medicalHistoryVerifiedById) ?? null) : null,
  }));
}

export async function GET(_request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  const rows = await openCases(context.membership.companyId, access.studentId);
  return NextResponse.json({ cases: await view(rows) }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  syncTodoAfterChange(context.membership.companyId);
  // La spunta è della segreteria: mai dell'allievo su sé stesso, mai dell'istruttore.
  if (!access.canWrite || access.isSelf) {
    return NextResponse.json({ error: "Lo verifica la segreteria" }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });

  const rows = await openCases(context.membership.companyId, access.studentId);
  const target = parsed.data.caseId
    ? rows.find((r) => r.id === parsed.data.caseId)
    : rows.length === 1
      ? rows[0]
      : null;
  if (!target) {
    return NextResponse.json(
      { error: rows.length ? "Scegli la pratica" : "Nessuna pratica aperta" },
      { status: rows.length ? 409 : 404 },
    );
  }

  await prisma.autoscuolaCase.update({
    where: { id: target.id },
    data: parsed.data.verified
      ? { medicalHistoryVerifiedAt: new Date(), medicalHistoryVerifiedById: context.membership.userId }
      : { medicalHistoryVerifiedAt: null, medicalHistoryVerifiedById: null },
  });
  const updated = await openCases(context.membership.companyId, access.studentId);
  return NextResponse.json({ cases: await view(updated) }, { headers: { "Cache-Control": "no-store" } });
}
