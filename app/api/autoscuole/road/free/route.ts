import { NextResponse } from "next/server";
import { getRoadFreeStartOptions, startFreeRoadSession } from "@/lib/autoscuole/road/service";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/** REG-638 Road libero: cosa serve al foglio «Avvia guida» (durate, veicoli, allievi recenti). */
export async function GET() {
  const res = await getRoadFreeStartOptions();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

/** REG-638 Road libero: crea la guida in agenda (adesso, già presente) e apre la sessione Road. */
export async function POST(request: Request) {
  const payload = await request.json().catch(() => ({}));
  const res = await startFreeRoadSession(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
