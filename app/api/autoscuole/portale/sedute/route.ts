import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { lettureDelTipo } from "@/lib/portale/coda/risultati";
import { statoLetturaDb } from "@/lib/portale/coda/stato-lettura-db";
import { seduteDaLetture } from "@/lib/portale/reading/sedute-da-letture";
import { seduteFinte } from "@/lib/portale/reading/sedute-finte";
import { sedutePerVista, type SeduteData } from "@/lib/portale/reading/sedute-view";
import { parsePortaleSnapshot } from "@/lib/portale/snapshot";

/**
 * GET sezione «Sedute d'esame» (REG-882, tavola B): le sedute lette dalla coda
 * (`PortaleLettura` tipo `sedute`, piano 020) e, se non ce ne sono, quelle
 * dell'ultima lettura del vecchio lettore (`PortaleCredential.snapshot.examSessions`). Niente
 * persone, solo sedute e posti. Modulo Gestionale acceso.
 * In sviluppo, con `PORTALE_SEDUTE_FINTE=1` e senza una lettura salvata,
 * risponde con sedute finte (mai su Vercel).
 */
export async function GET() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const row = await prisma.portaleCredential.findUnique({ where: { companyId: context.company.id }, select: { snapshot: true } });
  const dallaCoda = seduteDaLetture(await lettureDelTipo(prisma as never, context.company.id, "sedute"));
  const read = dallaCoda ?? parsePortaleSnapshot(row?.snapshot)?.examSessions ?? null;
  let data: SeduteData = { readAt: read?.readAt ?? null, sedute: read ? sedutePerVista(read.rows) : [] };
  if (!read && process.env.PORTALE_SEDUTE_FINTE === "1" && !process.env.VERCEL) {
    data = { readAt: new Date().toISOString(), sedute: sedutePerVista(seduteFinte(new Date())) };
  }
  // Piano 021: lo stato dell'ultima lettura (riga calma sotto il titolo).
  const stato = await statoLetturaDb(prisma as never, { companyId: context.company.id, tipi: ["sedute"], lettoAt: data.readAt, participio: "Lette" });
  return NextResponse.json({ data: { ...data, stato } }, { headers: { "Cache-Control": "no-store" } });
}
