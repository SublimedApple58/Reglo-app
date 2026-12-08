import { NextResponse } from "next/server";
import { z } from "zod";

import { getStatoEstero, searchStatiEsteri } from "@/lib/geo/italian-places";
import { requireServiceAccess } from "@/lib/service-access";

/**
 * REG-879 — ricerca negli stati esteri (codice Z dell'Agenzia delle Entrate).
 *
 *   GET ?q=albania&uso=nascita   → { stati }
 *   GET ?codice=Z100             → { stato }  (null se non esiste)
 */
export const dynamic = "force-dynamic";

const querySchema = z.union([
  z.object({ codice: z.string().trim().regex(/^[Zz]\d{3}$/) }),
  z.object({
    q: z.string().trim().min(2).max(80),
    uso: z.enum(["nascita", "residenza"]),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  }),
]);

export async function GET(request: Request) {
  try {
    await requireServiceAccess("AUTOSCUOLE");
  } catch {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  }

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = querySchema.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: "Parametri non validi" }, { status: 400 });
  }

  const headers = { "Cache-Control": "private, max-age=3600" };
  if ("codice" in parsed.data) {
    return NextResponse.json({ stato: getStatoEstero(parsed.data.codice) }, { headers });
  }
  const { q, uso, data, limit } = parsed.data;
  return NextResponse.json({ stati: searchStatiEsteri(q, { uso, data, limit }) }, { headers });
}
