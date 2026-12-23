import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { seduteFinte } from "@/lib/portale/reading/sedute-finte";
import { sedutePerVista, type SeduteData } from "@/lib/portale/reading/sedute-view";
import { parsePortaleSnapshot } from "@/lib/portale/snapshot";

/**
 * GET sezione «Sedute d'esame» (REG-882, tavola B): le sedute dell'ultima
 * lettura del Portale (`PortaleCredential.snapshot.examSessions`). Niente
 * persone, solo sedute e posti. Modulo Gestionale acceso.
 * In sviluppo, con `PORTALE_SEDUTE_FINTE=1` e senza una lettura salvata,
 * risponde con sedute finte (mai su Vercel).
 */
export async function GET() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const row = await prisma.portaleCredential.findUnique({ where: { companyId: context.company.id }, select: { snapshot: true } });
  const read = parsePortaleSnapshot(row?.snapshot)?.examSessions ?? null;
  let data: SeduteData = { readAt: read?.readAt ?? null, sedute: read ? sedutePerVista(read.rows) : [] };
  if (!read && process.env.PORTALE_SEDUTE_FINTE === "1" && !process.env.VERCEL) {
    data = { readAt: new Date().toISOString(), sedute: sedutePerVista(seduteFinte(new Date())) };
  }
  return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
}
