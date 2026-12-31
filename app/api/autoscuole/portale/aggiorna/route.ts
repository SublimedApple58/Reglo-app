import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { hasActivePortaleConsent } from "@/lib/portale/consent";
import { accodaLetturaWeb, lettureAggiornaSedute } from "@/lib/portale/coda/letture-web";
import { prismaCodaRepo } from "@/lib/portale/coda/repo";
import { portaleWorkerClientFromEnv } from "@/lib/portale/worker/client";

/**
 * POST «Aggiorna dal Portale» (REG-882; dal piano 020 fase 3 passa dalla CODA). Modulo Gestionale acceso.
 * Con il worker configurato, credenziali e consenso mette in coda le letture delle sedute (GUIDA e QUIZ,
 * prossimi 7 giorni, urgenti) e restituisce l'id dell'ultima, che la pagina guarda; senza risponde
 * `coda: false` e la pagina rilegge l'ultima lettura salvata. Letture uguali già in coda si fondono:
 * mai doppioni, il ritmo lo tiene la coda.
 */
export async function POST() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const companyId = context.company.id;

  if (!portaleWorkerClientFromEnv()) return NextResponse.json({ data: { coda: false } });

  const [credential, consent] = await Promise.all([
    prisma.portaleCredential.findUnique({ where: { companyId }, select: { companyId: true } }),
    hasActivePortaleConsent(companyId),
  ]);
  if (!credential || !consent) return NextResponse.json({ data: { coda: false } });

  try {
    const repo = prismaCodaRepo(prisma as never);
    const ops = [];
    for (const v of lettureAggiornaSedute(new Date())) {
      ops.push(await accodaLetturaWeb(repo, { companyId, tipo: v.tipo, parametri: v.parametri, requestedById: context.membership.userId, urgente: true }));
    }
    return NextResponse.json({ data: { coda: true, id: ops[ops.length - 1].id } });
  } catch (e) {
    console.warn(`[portale-coda] letture non messe in coda: ${e instanceof Error ? e.message : String(e)}`);
    return NextResponse.json({ error: "Il Portale non è raggiungibile ora." }, { status: 502 });
  }
}
