import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { lettureDelTipo } from "@/lib/portale/coda/risultati";
import { statoLetturaDb } from "@/lib/portale/coda/stato-lettura-db";
import { candidatiDaLetture } from "@/lib/portale/reading/candidati-da-letture";

/**
 * GET pagina «Candidati» (REG-882, piano 021): gruppi DA PRENOTARE e PRENOTATI dalle letture
 * `situazione-candidati` della coda, solo numeri (niente persone), e lo stato dell'ultima lettura.
 * Modulo Gestionale acceso.
 */
export async function GET() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const companyId = context.company.id;
  const data = candidatiDaLetture(await lettureDelTipo(prisma as never, companyId, "situazione-candidati"));
  const stato = await statoLetturaDb(prisma as never, { companyId, tipi: ["situazione-candidati"], lettoAt: data.readAt, participio: "Letti" });
  return NextResponse.json({ data: { ...data, stato } }, { headers: { "Cache-Control": "no-store" } });
}
