import { NextResponse } from "next/server";
import { updateAutoscuolaAppointmentDetails } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { formatError } from "@/lib/utils";
import { saveLessonSheet } from "@/lib/autoscuole/lesson-sheet-save";
import { OTHER_INSTRUCTOR_CONFIRM_CODE } from "@/lib/autoscuole/lesson-sheet-text";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const payload = await request.json();
  // REG-830: il «Salva» unico del foglio guida dell'app (`sheet: true`):
  // presenza, nota, tipo, pagellino e pagamento in una richiesta. Senza il
  // campo resta il comportamento di sempre (web, Road, app non aggiornate).
  if (payload?.sheet === true) {
    try {
      const res = await saveLessonSheet({
        appointmentId: id,
        status: payload.status,
        lessonTypes: payload.lessonTypes,
        notes: payload.notes,
        evaluations: payload.evaluations,
        manualPaymentStatus: payload.manualPaymentStatus,
        confirmOtherInstructor: payload.confirmOtherInstructor === true,
      });
      const status = res.success
        ? 200
        : "code" in res && res.code === OTHER_INSTRUCTOR_CONFIRM_CODE
          ? 409
          : actionHttpStatus(res);
      return NextResponse.json(res, { status });
    } catch (error) {
      return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
    }
  }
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
