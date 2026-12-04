import { NextResponse } from "next/server";
import { getRoadStreetAt } from "@/lib/autoscuole/road/service";

/** REG-834: la via sotto il mirino di «Aggiungi segnalazione» (web). */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const res = await getRoadStreetAt(q.get("lat"), q.get("lng"));
  return NextResponse.json(res, { status: res.success ? 200 : 400 });
}
