import { NextResponse } from "next/server";

import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { getPortaleConfig } from "@/lib/portale/config";
import { loadPortalePreviews } from "@/lib/portale/exam-request/load";
import { withSubmissions } from "@/lib/portale/submit/state";

/**
 * REG-882 (piano 014) — le pratiche dell'allievo come andranno sul Portale
 * (richiesta d'esame, esercitazioni di guida, prenotazione dell'esame), campo
 * per campo, con ciò che manca. Sola lettura, niente invii. Modulo Gestionale
 * acceso, solo segreteria. `{ previews: null }` = nessuna pratica aperta.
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
  const [loaded, config] = await Promise.all([loadPortalePreviews(context.company.id, access.studentId), getPortaleConfig(context.company.id)]);
  const previews = loaded ? await withSubmissions(context.company.id, access.studentId, loaded.previews, config.paymentMode) : null;
  return NextResponse.json({ previews }, { headers: { "Cache-Control": "private, no-store" } });
}
