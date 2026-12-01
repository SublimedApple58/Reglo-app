import { NextResponse } from "next/server";
import { getStudentsCompletedDrivingMinutes } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getStudentsCompletedDrivingMinutes();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
