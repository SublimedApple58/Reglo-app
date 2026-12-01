import { NextResponse } from "next/server";
import { setRecurringAvailabilityOverride } from "@/lib/actions/autoscuole-availability.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await setRecurringAvailabilityOverride(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
