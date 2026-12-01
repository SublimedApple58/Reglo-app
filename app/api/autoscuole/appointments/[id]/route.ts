import { NextResponse } from "next/server";
import { updateAutoscuolaAppointmentDetails } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const payload = await request.json();
  const res = await updateAutoscuolaAppointmentDetails({
    appointmentId: id,
    lessonType: payload.lessonType,
    lessonTypes: payload.lessonTypes,
    rating: payload.rating,
    evaluations: payload.evaluations,
    notes: payload.notes,
    locationId: payload.locationId,
    vehicleId: payload.vehicleId,
    extraMotoVehicleIds: payload.extraMotoVehicleIds,
    followVehicleId: payload.followVehicleId,
    instructorId: payload.instructorId,
    durationMin: payload.durationMin,
    // REG-753: Road passa una guida moto «birilli» a «strada» prima di partire.
    motoLessonType: payload.motoLessonType,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
