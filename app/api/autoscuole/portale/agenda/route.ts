import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { caricaPortaleAgenda } from "@/lib/portale/agenda-db";

/**
 * GET (REG-882 piano 023, fase 3): ciò che l'agenda sa dal Portale, in una risposta sola, prefetch all'apertura
 * dell'agenda: «Sedute del Portale» per «Nuovo esame» e «Esame del Portale non in agenda» per il foglio
 * «N in sospeso». Modulo Gestionale acceso; spento = 403 e l'agenda resta com'è.
 */
export async function GET() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const data = await caricaPortaleAgenda(prisma, { companyId: context.company.id });
  return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
}
