import { NextResponse } from "next/server";

import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { prisma } from "@/db/prisma";
import { caricaVistaPortaleAllievo } from "@/lib/portale/vista-allievo-db";

/**
 * REG-882 piano 023 — ciò che il Portale dice dell'allievo, per la scheda (protagonista, Prossimi passi,
 * testata di «Pratica sul Portale»). Modulo Gestionale acceso, solo segreteria. `{ vista: null }` =
 * niente pratica o niente da dire: la scheda resta com'è.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite || access.isSelf) return NextResponse.json({ error: "Solo per la segreteria" }, { status: 403 });
  const vista = await caricaVistaPortaleAllievo(prisma, { companyId: context.company.id, studentId: access.studentId, gestionale: true });
  return NextResponse.json({ vista }, { headers: { "Cache-Control": "private, no-store" } });
}
