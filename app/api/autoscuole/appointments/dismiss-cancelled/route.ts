import { NextResponse } from "next/server";
import { dismissCancelledAppointmentsFromAgenda } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * Piano mobile titolare/001 fase 7: «Togli dall'agenda» del blocco di una guida annullata (REG-623) dall'app.
 * Solo visivo (segna `agendaDismissedAt`), stessi controlli della server action usata dall'agenda web.
 */
export async function POST(request: Request) {
  const payload = (await request.json().catch(() => ({}))) as { appointmentIds?: unknown };
  const ids = Array.isArray(payload.appointmentIds)
    ? payload.appointmentIds.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 20)
    : [];
  if (!ids.length) {
    return NextResponse.json({ success: false, message: "Nessuna guida indicata." }, { status: 400 });
  }
  const res = await dismissCancelledAppointmentsFromAgenda({ appointmentIds: ids });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
