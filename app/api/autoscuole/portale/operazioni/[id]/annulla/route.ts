import { NextResponse } from "next/server";

import { isOwner } from "@/lib/autoscuole/roles";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { annullaOperazione } from "@/lib/portale/coda/web";

const ID = /^[0-9a-f-]{36}$/;

/**
 * POST «Annulla» un'operazione sul Portale ancora in coda (REG-882, piano 018 fase 5). Il titolare
 * qualunque operazione dell'autoscuola, gli altri solo le proprie. Partita o già finita → 409.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const { id } = await params;
  if (!ID.test(id)) return NextResponse.json({ error: "Operazione non trovata." }, { status: 404 });
  const ok = await annullaOperazione(context.company.id, id, { userId: context.membership.userId, titolare: isOwner(context.membership.autoscuolaRole) });
  if (!ok) return NextResponse.json({ error: "È già partita: non si può più annullare." }, { status: 409 });
  return NextResponse.json({ data: { annullata: true } });
}
