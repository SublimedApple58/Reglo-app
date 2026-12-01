import { NextResponse } from "next/server";
import { getRoadToday } from "@/lib/autoscuole/road/service";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getRoadToday();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
