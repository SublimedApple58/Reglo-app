import { NextResponse } from "next/server";

import { SETTINGS_READS, type SettingsRead } from "@/lib/autoscuole/settings-reads.server";

/**
 * Le letture delle Impostazioni come GET. Next mette in fila le server action
 * del client: ogni riquadro aspettava tutti gli altri. Qui partono insieme.
 * Permessi e dati sono quelli delle letture esistenti, senza parametri.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ what: string }> }) {
  const { what } = await params;
  if (!Object.hasOwn(SETTINGS_READS, what)) {
    return NextResponse.json({ success: false, message: "Lettura non prevista." }, { status: 404 });
  }
  const res = await SETTINGS_READS[what as SettingsRead]();
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}
