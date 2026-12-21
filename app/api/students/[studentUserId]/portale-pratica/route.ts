import { NextResponse } from "next/server";

import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { loadExamRequest } from "@/lib/portale/exam-request/load";

/**
 * REG-882 (piano 014) — la richiesta d'esame dell'allievo come andrà sul
 * Portale, campo per campo, con ciò che manca. Sola lettura, niente invii.
 * Modulo Gestionale acceso, solo segreteria. `{ pratica: null }` = nessuna
 * pratica aperta.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite || access.isSelf) {
    return NextResponse.json({ error: "Solo per la segreteria" }, { status: 403 });
  }
  const pratica = await loadExamRequest(context.company.id, access.studentId);
  return NextResponse.json({ pratica }, { headers: { "Cache-Control": "private, no-store" } });
}
