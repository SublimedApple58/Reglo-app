import { NextResponse } from "next/server";

import { guardianPageState } from "@/lib/autoscuole/enrollment/guardian-page-service";

import { openGuardianLink } from "./guard";

/**
 * REG-861 — stato della pagina del genitore (senza login: lo protegge il token
 * del link). Scuola, allievo, a che passo è, dati e documento già scritti.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ token: string }> };

export async function GET(_request: Request, { params }: Params) {
  const open = await openGuardianLink((await params).token);
  if (open.denied) return open.denied;
  return NextResponse.json(await guardianPageState(open.link), { headers: { "Cache-Control": "no-store" } });
}
