import { NextResponse } from "next/server";
import { getOutOfAvailabilityAppointments } from "@/lib/actions/autoscuole-availability.actions";
import { isStudent } from "@/lib/autoscuole/roles";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  try {
    // REG-821: le guide fuori disponibilità di tutta la scuola sono dello staff.
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (isStudent(membership.autoscuolaRole)) {
      return NextResponse.json(
        { success: false, message: "Operazione non consentita." },
        { status: 403 },
      );
    }
    const { searchParams } = new URL(request.url);
    const instructorId = searchParams.get("instructorId") ?? undefined;
    const res = await getOutOfAvailabilityAppointments({ instructorId });
    return NextResponse.json(res, { status: actionHttpStatus(res) });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}
