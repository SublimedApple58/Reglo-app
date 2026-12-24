import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import {
  PERSONAL_DATA_ERROR_MESSAGES,
  personalDataPatchSchema,
  personalDataSelect,
  personalDataView,
  resolvePersonalDataPatch,
} from "@/lib/autoscuole/personal-data";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { syncDerivedUserName } from "@/lib/user-name";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

/**
 * REG-845 — anagrafica del fascicolo (002 §8.1). Solo a modulo Gestionale
 * acceso (REG-961), altrimenti 403: per le altre autoscuole non cambia niente.
 *
 *   GET   /api/students/me/personal-data        → l'allievo
 *   GET   /api/students/<id>/personal-data      → segreteria e istruttori
 *   PATCH /api/students/{me|<id>}/personal-data → l'allievo o la segreteria
 *
 * La risposta è la vista con i controlli di REG-852 (voci anagrafiche).
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ studentUserId: string }> };

async function load(studentId: string) {
  const row = await prisma.user.findUnique({ where: { id: studentId }, select: personalDataSelect });
  return row ? personalDataView(row, romeToday()) : null;
}

export async function GET(_request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;

  const view = await load(access.studentId);
  if (!view) return NextResponse.json({ error: "Allievo non trovato" }, { status: 404 });
  return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  syncTodoAfterChange(context.membership.companyId);
  if (!access.canWrite) return NextResponse.json({ error: "Solo lettura" }, { status: 403 });

  const parsed = personalDataPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dati non validi", fields: parsed.error.issues.map((i) => i.path.join(".")) },
      { status: 400 },
    );
  }

  const current = await prisma.user.findUnique({
    where: { id: access.studentId },
    select: { birthDate: true, personalDataConfirmedById: true },
  });
  if (!current) return NextResponse.json({ error: "Allievo non trovato" }, { status: 404 });

  const resolved = resolvePersonalDataPatch(parsed.data, {
    actorUserId: context.membership.userId,
    now: new Date(),
    currentBirthDate: current.birthDate ? current.birthDate.toISOString().slice(0, 10) : null,
  });
  if (!resolved.ok) {
    return NextResponse.json(
      { error: PERSONAL_DATA_ERROR_MESSAGES[resolved.error], code: resolved.error },
      { status: 422 },
    );
  }
  if (Object.keys(resolved.update).length) {
    // REG-865: l'allievo cambia dati che la segreteria aveva confermato (i 🟡
    // guardati con la tessera accanto) → quella conferma non vale più, vanno
    // riguardati. Chi modifica dati confermati da sé resta com'era.
    const confirmedBySomeoneElse =
      current.personalDataConfirmedById !== null && current.personalDataConfirmedById !== context.membership.userId;
    const unconfirm =
      parsed.data.confirm !== true && access.isSelf && confirmedBySomeoneElse
        ? { personalDataConfirmedAt: null, personalDataConfirmedById: null }
        : {};
    await prisma.user.update({ where: { id: access.studentId }, data: { ...resolved.update, ...unconfirm } });
    // REG-966: nome e cognome sono la fonte, `name` si ricava da qui.
    if ("firstName" in resolved.update || "lastName" in resolved.update) await syncDerivedUserName(access.studentId);
  }
  return NextResponse.json(await load(access.studentId), { headers: { "Cache-Control": "no-store" } });
}
