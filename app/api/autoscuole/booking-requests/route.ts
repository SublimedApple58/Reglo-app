import { NextResponse } from "next/server";
import { createBookingRequest } from "@/lib/actions/autoscuole-availability.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createBookingRequest(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
