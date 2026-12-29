import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { hasActivePortaleConsent } from "@/lib/portale/consent";
import { portaleWorkerClientFromEnv } from "@/lib/portale/worker/client";

/**
 * POST «Aggiorna dal Portale» (REG-882, piano 013 worker fase 4). Modulo
 * Gestionale acceso. Con il worker configurato mette in coda UNA lettura
 * dell'autoscuola e restituisce l'id del lavoro; senza worker risponde
 * `coda: false` e la pagina rilegge l'ultima lettura salvata (come prima).
 * Mai un secondo tentativo: il ritmo delle letture lo decide il worker.
 */
export async function POST() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const companyId = context.company.id;

  const client = portaleWorkerClientFromEnv();
  if (!client) return NextResponse.json({ data: { coda: false } });

  const [credential, consent] = await Promise.all([
    prisma.portaleCredential.findUnique({ where: { companyId }, select: { companyId: true } }),
    hasActivePortaleConsent(companyId),
  ]);
  if (!credential || !consent) return NextResponse.json({ data: { coda: false } });

  const r = await client.enqueue(companyId, "lettura");
  if (r.ok) return NextResponse.json({ data: { coda: true, id: r.id } });
  if (r.reason === "troppo-presto") return NextResponse.json({ data: { coda: false, riprovaTraSec: r.retryAfterSec } });
  console.warn(`[portale-worker] lettura non messa in coda: ${r.message}`);
  return NextResponse.json({ error: "Il Portale non è raggiungibile ora." }, { status: 502 });
}
