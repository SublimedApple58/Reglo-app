import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { letturaFinita } from "@/lib/portale/coda/letture-web";
import { prismaCodaRepo } from "@/lib/portale/coda/repo";

const ID = /^[0-9a-f-]{36}$/;

/**
 * GET stato di una lettura in coda (REG-882; dal piano 020 fase 3 dal registro della coda). Solo
 * l'autoscuola che l'ha chiesta; al browser arrivano solo lo stato e se è finita, mai l'esito.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const { id } = await params;
  if (!ID.test(id)) return NextResponse.json({ error: "Lavoro non trovato." }, { status: 404 });
  try {
    const op = await prismaCodaRepo(prisma as never).trova(id);
    if (!op || op.companyId !== context.company.id || op.natura !== "lettura") return NextResponse.json({ error: "Lavoro non trovato." }, { status: 404 });
    return NextResponse.json({ data: { stato: op.stato, finito: letturaFinita(op.stato) } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Il Portale non è raggiungibile ora." }, { status: 502 });
  }
}
