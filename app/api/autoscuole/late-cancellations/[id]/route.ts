import { NextResponse } from "next/server";
import { resolveLateCancellation } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * App mobile del TITOLARE (piano mobile titolare/001 fase 3): decide una cancellazione tardiva o un'assenza,
 * come «Addebita» / «Non addebitare» degli Allievi del web. L'elenco arriva da `GET /students/bootstrap` (`late`).
 * Corpo: { action: "charge" | "dismiss" }. Permessi e rimborso del credito dentro l'action.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: unknown };
  const action = body.action === "charge" || body.action === "dismiss" ? body.action : null;
  if (!action) {
    return NextResponse.json({ success: false, message: "Azione non valida." }, { status: 400 });
  }
  const res = await resolveLateCancellation({ appointmentId: id, action });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
