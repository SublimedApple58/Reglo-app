import { NextResponse } from "next/server";
import { getMyTheoryAttendance } from "@/lib/actions/theory-attendance.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/** REG-1004 — l'allievo: le sue presenze confermate alle lezioni teoriche, dalla più recente. */
export async function GET() {
  const res = await getMyTheoryAttendance();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
