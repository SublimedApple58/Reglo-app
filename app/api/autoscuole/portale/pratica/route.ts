import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { isOwner } from "@/lib/autoscuole/roles";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { hasActivePortaleConsent } from "@/lib/portale/consent";
import { accodaLetturaWeb } from "@/lib/portale/coda/letture-web";
import { UUID } from "@/lib/portale/coda/pratica";
import { prismaCodaRepo } from "@/lib/portale/coda/repo";
import { portaleWorkerClientFromEnv } from "@/lib/portale/worker/client";

/**
 * POST «Aggiorna dal Portale» di UNA pratica (REG-882 piano 022 fase 2). Modulo Gestionale acceso; solo
 * titolare o admin (chi può scrivere sulla pratica). Mette in coda la lettura `pratica` URGENTE, fuori dal
 * tetto delle 10 automatiche al giorno; nei parametri solo l'id della pratica (Marca Operativa e cognome il
 * worker li prende dal DB). Pratica di un'altra autoscuola o inesistente = 404; senza Marca Operativa = 422.
 * Lo stato si guarda con GET `/api/autoscuole/portale/aggiorna/[id]`, come le altre letture.
 */
const Corpo = z.object({ caseId: z.string().regex(UUID) });

export async function POST(req: Request) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  if (context.membership.role !== "admin" && !isOwner(context.membership.autoscuolaRole)) {
    return NextResponse.json({ error: "Solo il titolare può aggiornare la pratica dal Portale." }, { status: 403 });
  }
  const corpo = Corpo.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ error: "Pratica non valida" }, { status: 400 });
  const companyId = context.company.id;
  const { caseId } = corpo.data;

  const pratica = await prisma.autoscuolaCase.findFirst({ where: { id: caseId, companyId }, select: { marcaOperativa: true } });
  if (!pratica) return NextResponse.json({ error: "Pratica non trovata" }, { status: 404 });
  if (!pratica.marcaOperativa?.trim()) return NextResponse.json({ error: "La pratica non ha ancora la Marca Operativa." }, { status: 422 });

  if (!portaleWorkerClientFromEnv()) return NextResponse.json({ data: { coda: false } });
  const [credential, consent] = await Promise.all([
    prisma.portaleCredential.findUnique({ where: { companyId }, select: { companyId: true } }),
    hasActivePortaleConsent(companyId),
  ]);
  if (!credential || !consent) return NextResponse.json({ data: { coda: false } });

  try {
    const op = await accodaLetturaWeb(prismaCodaRepo(prisma as never), {
      companyId,
      tipo: "pratica",
      parametri: { caseId },
      requestedById: context.membership.userId,
      urgente: true,
    });
    return NextResponse.json({ data: { coda: true, id: op.id } });
  } catch (e) {
    console.warn(`[portale-coda] lettura della pratica non messa in coda: ${e instanceof Error ? e.message : String(e)}`);
    return NextResponse.json({ error: "Il Portale non è raggiungibile ora." }, { status: 502 });
  }
}
