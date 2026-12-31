import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { lettureDelTipo } from "@/lib/portale/coda/risultati";
import { statoLetturaDb } from "@/lib/portale/coda/stato-lettura-db";
import { pagamentiDaLetture } from "@/lib/portale/reading/pagamenti-da-letture";

/**
 * GET sezione «Pagamenti» (REG-882, piani 021 e 024): le richieste di PagoPA › I miei pagamenti dalle letture
 * `pagamenti` della coda (da usare = PAGATA, già usati = BRUCIATA) e lo stato dell'ultima lettura.
 * Modulo Gestionale acceso.
 */
export async function GET() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const companyId = context.company.id;
  const data = pagamentiDaLetture(await lettureDelTipo(prisma as never, companyId, "pagamenti"));
  const stato = await statoLetturaDb(prisma as never, { companyId, tipi: ["pagamenti"], lettoAt: data.readAt, participio: "Letti", mai: "Non ancora letti dal Portale" });
  return NextResponse.json({ data: { ...data, stato } }, { headers: { "Cache-Control": "no-store" } });
}
