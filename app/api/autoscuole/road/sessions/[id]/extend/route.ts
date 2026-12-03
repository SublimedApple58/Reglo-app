import { NextResponse } from "next/server";
import { extendRoadSession } from "@/lib/autoscuole/road/service";

/**
 * REG-836 «Continua 15 min»: sposta di 15 minuti l'ora in cui la guida si
 * chiude da sola. Body `{ from }` = la scadenza che l'app mostrava (una
 * richiesta ripetuta non la sposta due volte). Risponde
 * `{ roadAutoEndAt, extended }`; a scadenza passata `SESSION_CLOSED`.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { from?: unknown } | null;
  const res = await extendRoadSession(id, { from: body?.from });
  return NextResponse.json(res, { status: res.success ? 200 : 400 });
}
