import { NextResponse } from "next/server";
import { getMyUpcomingTheoryLessons } from "@/lib/actions/theory-attendance.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/** REG-1009 — l'allievo: le prossime lezioni teoriche della sua autoscuola (in corso o entro 30 giorni, max 20). */
export async function GET() {
  const res = await getMyUpcomingTheoryLessons();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
