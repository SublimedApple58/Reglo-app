import { NextResponse } from "next/server";

import { isOwner } from "@/lib/autoscuole/roles";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { operazioniInVista } from "@/lib/portale/coda/web";

/**
 * GET «Operazioni in attesa» sul Portale (REG-882, piano 018 fase 5). Modulo Gestionale acceso. Il titolare
 * vede quelle di tutta l'autoscuola, gli altri solo le proprie. Solo testo della riga, mai esiti tecnici.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const { interruttore, operazioni } = await operazioniInVista(context.company.id, {
    userId: context.membership.userId,
    titolare: isOwner(context.membership.autoscuolaRole),
  });
  return NextResponse.json({ data: { pausa: interruttore.stato !== "chiuso", operazioni } }, { headers: { "Cache-Control": "private, no-store" } });
}
