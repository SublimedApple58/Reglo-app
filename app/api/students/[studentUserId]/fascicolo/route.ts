import { NextResponse } from "next/server";

import { loadStaffFascicolo } from "@/lib/autoscuole/fascicolo/load-staff-fascicolo";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";

/**
 * REG-865 — il fascicolo di un allievo per la segreteria, in una lettura sola
 * (scheda «Fascicolo» del dettaglio allievo): card in alto, righe, e le voci
 * che si aprono con le immagini (URL firmati di 5 minuti). Solo a modulo
 * Gestionale acceso; solo titolare e admin.
 *
 * È una GET e non un'azione del server apposta: le azioni vanno in fila una
 * dopo l'altra dietro a quelle della pagina, una GET parte subito.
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
  const fascicolo = await loadStaffFascicolo(context.company, access.studentId);
  if (!fascicolo) return NextResponse.json({ error: "Allievo non trovato" }, { status: 404 });
  return NextResponse.json({ fascicolo }, { headers: { "Cache-Control": "private, no-store" } });
}
