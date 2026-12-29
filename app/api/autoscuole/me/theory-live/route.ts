import { NextResponse } from "next/server";
import { aulaAppErrorResponse } from "@/lib/aula/live-app";
import { myTheoryLive } from "@/lib/aula/lesson-student";

const noStore = { "Cache-Control": "no-store" };

// Lezioni v2: la lezione a cui l'allievo è collegato (`data: null` se nessuna). Polling a 5 s solo ad app attiva
// e da collegati; `?rev=` = l'ultimo ricevuto: se non è cambiato niente risponde 204 senza corpo.
export async function GET(request: Request) {
  try {
    const rev = new URL(request.url).searchParams.get("rev");
    const res = await myTheoryLive(rev);
    if (res.kind === "unchanged") return new NextResponse(null, { status: 204, headers: noStore });
    return NextResponse.json({ success: true, data: res.kind === "live" ? res.live : null }, { headers: noStore });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}
