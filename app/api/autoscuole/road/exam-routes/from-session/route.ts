import { NextResponse } from "next/server";
import { examRouteFromSession } from "@/lib/autoscuole/road/exam-routes-service";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const res = await examRouteFromSession(body);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
