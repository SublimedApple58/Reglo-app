import { NextResponse } from "next/server";

import { resolveGuardianLink, type GuardianLink } from "@/lib/autoscuole/enrollment/guardian-page-service";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

/**
 * REG-861 — guardia comune delle route della pagina del genitore: link valido,
 * modulo Gestionale acceso, allievo ancora minorenne, firma non ancora fatta.
 * Altrimenti la risposta d'errore con lo stato, che la pagina mostra.
 */
export async function openGuardianLink(
  token: string,
): Promise<{ link: Extract<GuardianLink, { status: "open" }>; denied?: undefined } | { denied: NextResponse }> {
  const link = await resolveGuardianLink(token);
  const headers = { "Cache-Control": "no-store" };
  if (link.status === "invalid") {
    return { denied: NextResponse.json({ error: "Link non valido", state: "invalid" }, { status: 404, headers }) };
  }
  if (link.status === "adult") {
    return { denied: NextResponse.json({ error: "La tua firma non serve più", state: "adult" }, { status: 409, headers }) };
  }
  if (link.status === "completed") {
    return { denied: NextResponse.json({ error: "Hai già firmato", state: "completed" }, { status: 409, headers }) };
  }
  // le route della pagina del genitore scrivono: firma e documento finiscono in «Da fare»
  syncTodoAfterChange(link.guardian.companyId);
  return { link };
}
