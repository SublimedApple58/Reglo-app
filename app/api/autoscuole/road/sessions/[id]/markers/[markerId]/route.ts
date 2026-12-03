import { NextResponse } from "next/server";
import { removeRoadMarker, updateRoadMarker } from "@/lib/autoscuole/road/service";

/** REG-638: «Annulla» una segnalazione (per id o clientId). */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; markerId: string }> },
) {
  const { id, markerId } = await params;
  // REG-832: conferma dell'avviso «Guida di <nome>» (guida di un collega).
  const confirm = new URL(request.url).searchParams.get("confirmOtherInstructor") === "1";
  const res = await removeRoadMarker(id, markerId, { confirmOtherInstructor: confirm });
  return NextResponse.json(res, { status: res.success ? 200 : 400 });
}

/** REG-696 + Road novembre R3/R7: modificare una segnalazione (giudizio, tipo, nota, posizione, punto/zona), sempre. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; markerId: string }> },
) {
  const { id, markerId } = await params;
  const body = await request.json().catch(() => null);
  const res = await updateRoadMarker(id, markerId, body ?? {});
  return NextResponse.json(res, { status: res.success ? 200 : 400 });
}
