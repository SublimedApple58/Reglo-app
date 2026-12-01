import { NextResponse } from "next/server";
import { getRoadState } from "@/lib/autoscuole/road/service";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/** REG-638: stato Road per la mobile (modulo attivo, catalogo, sessione attiva, guida in orario). */
export async function GET() {
  const res = await getRoadState();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
