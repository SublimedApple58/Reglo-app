import { NextResponse } from "next/server";
import { instructorSwapAppointments } from "@/lib/actions/autoscuole-swap.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await instructorSwapAppointments({
    appointmentIdA: payload.appointmentIdA,
    appointmentIdB: payload.appointmentIdB,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
