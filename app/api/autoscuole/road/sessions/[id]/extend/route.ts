import { NextResponse } from "next/server";
import { extendRoadSession } from "@/lib/autoscuole/road/service";

/**
 * REG-836 «Continua 15 min»: sposta di 15 minuti l'ora in cui la guida si
 * chiude da sola. Risponde `{ roadAutoEndAt, extended }`; a scadenza passata
 * `SESSION_CLOSED`.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await extendRoadSession(id);
  return NextResponse.json(res, { status: res.success ? 200 : 400 });
}
