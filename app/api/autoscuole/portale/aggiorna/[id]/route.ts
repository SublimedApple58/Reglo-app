import { NextResponse } from "next/server";

import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { portaleWorkerClientFromEnv } from "@/lib/portale/worker/client";

const ID = /^[0-9a-f-]{36}$/;

/**
 * GET stato di una lettura in coda (REG-882). Solo l'autoscuola che l'ha
 * chiesta; al browser arrivano solo lo stato e se è finita, mai l'esito.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const { id } = await params;
  if (!ID.test(id)) return NextResponse.json({ error: "Lavoro non trovato." }, { status: 404 });

  const client = portaleWorkerClientFromEnv();
  if (!client) return NextResponse.json({ error: "Lavoro non trovato." }, { status: 404 });
  try {
    const job = await client.job(id);
    if (!job || job.companyId !== context.company.id) return NextResponse.json({ error: "Lavoro non trovato." }, { status: 404 });
    return NextResponse.json({ data: { stato: job.stato, finito: Boolean(job.finito) } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Il Portale non è raggiungibile ora." }, { status: 502 });
  }
}
