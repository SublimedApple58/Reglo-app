import { NextResponse } from "next/server";

import { loadFascicoloTodo } from "@/lib/autoscuole/fascicolo/load-staff-fascicolo";
import { syncTodoAfterRead } from "@/lib/autoscuole/fascicolo/todo-notifications";
import { isOwner } from "@/lib/autoscuole/roles";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";

/**
 * REG-868 — «Da fare oggi» della segreteria: fascicoli completi che aspettano
 * il via, voci da confermare, scadenze vicine e voci rimandate agli allievi.
 * Solo a modulo Gestionale acceso; solo titolare e admin.
 *
 * GET e non azione del server: così il numero accanto alla scheda arriva
 * insieme al resto della pagina, non in coda dopo.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const { membership } = context;
  if (!(membership.role === "admin" || isOwner(membership.autoscuolaRole))) {
    return NextResponse.json({ error: "Solo per la segreteria" }, { status: 403 });
  }
  const todo = await loadFascicoloTodo(context.company);
  // la campanella segue gli stessi dati, senza rileggerli
  syncTodoAfterRead(context.company, todo);
  return NextResponse.json({ todo }, { headers: { "Cache-Control": "private, no-store" } });
}
