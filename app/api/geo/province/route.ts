import { NextResponse } from "next/server";

import { listProvince } from "@/lib/geo/italian-places";
import { guardGeoRoute } from "@/lib/geo/route-guard";

/** REG-879 — le province di oggi: GET → { province: [{ sigla, nome, regione }] }. */
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await guardGeoRoute();
  if (denied) return denied;
  return NextResponse.json({ province: listProvince() }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
