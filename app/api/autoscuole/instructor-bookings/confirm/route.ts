import { NextResponse } from "next/server";
import { createAutoscuolaAppointment } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createAutoscuolaAppointment({
    studentId: payload.studentId,
    startsAt: payload.startsAt,
    endsAt: payload.endsAt,
    instructorId: payload.instructorId,
    vehicleId: payload.vehicleId,
    followVehicleId: payload.followVehicleId ?? null,
    extraMotoVehicleIds: payload.extraMotoVehicleIds ?? undefined,
    motoLessonType: payload.motoLessonType ?? null,
    locationId: payload.locationId,
    type: payload.lessonType,
    types: payload.types,
    skipWeeklyLimitCheck: payload.skipWeeklyLimitCheck === true,
    allowPast: payload.allowPast === true,
    // REG-484: l'istruttore ha confermato di rinunciare alla pausa.
    confirmNoBuffer: payload.confirmNoBuffer === true,
    // REG-784: ha confermato di prenotare per un allievo senza crediti.
    confirmLessonCredits: payload.confirmLessonCredits === true,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
