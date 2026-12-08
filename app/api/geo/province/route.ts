import { NextResponse } from "next/server";

import { listProvince } from "@/lib/geo/italian-places";
import { requireServiceAccess } from "@/lib/service-access";

/** REG-879 — le province di oggi: GET → { province: [{ sigla, nome, regione }] }. */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireServiceAccess("AUTOSCUOLE");
  } catch {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  }
  return NextResponse.json({ province: listProvince() }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
