import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { lettureDelTipo } from "@/lib/portale/coda/risultati";

/**
 * GET `/api/autoscuole/portale/letture?tipo=…` (REG-882, piano 020 fase 2): i risultati salvati delle letture
 * della coda per l'autoscuola, dal più recente. Modulo Gestionale acceso.
 *
 * Solo i tipi senza dati di persone (gruppi, sedute, verbali, pagamenti). `dettaglio-seduta` e
 * `candidato-seduta` hanno nomi e Marca Operativa dei candidati: restano fuori.
 */
const TIPI_ESPOSTI = ["sedute", "situazione-candidati", "verbali", "pagamenti"] as const;

export async function GET(req: Request) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const tipo = new URL(req.url).searchParams.get("tipo") ?? "";
  if (!(TIPI_ESPOSTI as readonly string[]).includes(tipo)) return NextResponse.json({ error: "Tipo di lettura non valido" }, { status: 400 });
  const righe = await lettureDelTipo(prisma as never, context.company.id, tipo);
  const letture = righe.map((r) => ({ parametri: r.parametri, lettoAt: new Date(r.lettoAt).toISOString(), valore: r.valore }));
  return NextResponse.json({ data: { tipo, letture } }, { headers: { "Cache-Control": "no-store" } });
}
