import { NextResponse } from "next/server";
import { updateAutoscuolaAppointmentStatus } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const payload = await request.json();
  const res = await updateAutoscuolaAppointmentStatus({
    appointmentId: id,
    status: payload.status,
    lessonType: payload.lessonType,
    lessonTypes: payload.lessonTypes,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
