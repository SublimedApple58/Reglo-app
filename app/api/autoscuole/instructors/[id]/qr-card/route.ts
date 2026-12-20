import { NextResponse } from "next/server";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { getInstructorQrCard } from "@/lib/actions/instructor-qr.actions";

/**
 * Chiave e dati della card QR dell'istruttore (scheda «Codice»). GET perché il
 * client la chiede appena si apre la scheda: una server action finirebbe in
 * coda dietro le altre (UI v2, «dati da GET in parallelo»).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await getInstructorQrCard({ instructorId: id });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
