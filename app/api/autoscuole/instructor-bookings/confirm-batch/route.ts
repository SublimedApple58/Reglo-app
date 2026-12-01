import { NextResponse } from "next/server";
import { createAutoscuolaAppointmentBatch } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createAutoscuolaAppointmentBatch({
    studentId: payload.studentId,
    instructorId: payload.instructorId,
    vehicleId: payload.vehicleId,
    followVehicleId: payload.followVehicleId ?? null,
    extraMotoVehicleIds: payload.extraMotoVehicleIds ?? undefined,
    motoLessonType: payload.motoLessonType ?? null,
    locationId: payload.locationId,
    entries: payload.entries,
    notes: payload.notes,
    type: payload.lessonType,
    types: payload.types,
    skipWeeklyLimitCheck: payload.skipWeeklyLimitCheck === true,
    allowPast: payload.allowPast === true,
    // REG-784: ha confermato di prenotare per un allievo senza crediti.
    confirmLessonCredits: payload.confirmLessonCredits === true,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
