import { NextResponse } from "next/server";
import { aulaAppErrorResponse, appJoinLive } from "@/lib/aula/live-app";

// Piano 010 — l'allievo entra nel quiz in aula dall'app, con il suo account.
// Nessun corpo: il nome lo dà il server. Rientrare è idempotente.
export async function POST(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    return NextResponse.json({ success: true, data: await appJoinLive(code) });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}
