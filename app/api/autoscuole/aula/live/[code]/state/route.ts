import { NextResponse } from "next/server";
import { aulaAppErrorResponse, appLiveState } from "@/lib/aula/live-app";

// Piano 010 — stato del quiz in aula per l'allievo dell'app (poll ~1,5 s).
// `?rev=` = l'ultimo ricevuto: se non è cambiato niente risponde 204 senza corpo.
// Ogni chiamata vale anche come battito di presenza.
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const rev = new URL(request.url).searchParams.get("rev");
    const snapshot = await appLiveState(code, rev);
    if (!snapshot) return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ success: true, data: snapshot }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}
