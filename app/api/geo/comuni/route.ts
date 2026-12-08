import { NextResponse } from "next/server";
import { z } from "zod";

import { getComune, searchComuni } from "@/lib/geo/italian-places";
import { requireServiceAccess } from "@/lib/service-access";

/**
 * REG-879 — ricerca nell'elenco ufficiale dei comuni (web e app, ogni membro
 * dell'autoscuola, allievi compresi: serve al fascicolo).
 *
 *   GET ?q=san donato mi&uso=residenza            → { comuni }  (solo comuni di oggi)
 *   GET ?q=rossano&uso=nascita&data=1995-04-12    → { comuni }  (anche soppressi, validi quel giorno, con «oggi»)
 *   GET ?catastale=H579&data=1995-04-12           → { comune }  (null se non esiste)
 */
export const dynamic = "force-dynamic";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const querySchema = z.union([
  z.object({
    catastale: z.string().trim().regex(/^[A-Za-z]\d{3}$/),
    data: isoDate.optional(),
  }),
  z.object({
    q: z.string().trim().min(2).max(80),
    uso: z.enum(["nascita", "residenza"]),
    data: isoDate.optional(),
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
  if ("catastale" in parsed.data) {
    return NextResponse.json({ comune: getComune(parsed.data.catastale, { data: parsed.data.data }) }, { headers });
  }
  const { q, uso, data, limit } = parsed.data;
  return NextResponse.json({ comuni: searchComuni(q, { uso, data, limit }) }, { headers });
}
