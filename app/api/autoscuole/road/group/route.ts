import { NextResponse } from "next/server";
import { startRoadGroupSession } from "@/lib/autoscuole/road/group-service";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * REG-801 Road di gruppo: avvia (o riprende) Road su una guida di gruppo.
 * Body `{ groupLessonId, absentAppointmentIds?, surface? }`: gli assenti del
 * foglio «Chi c'è?»; `surface` ("road" | "yard") solo per i gruppi moto senza tipo.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const res = await startRoadGroupSession({
    groupLessonId: body?.groupLessonId,
    absentAppointmentIds: body?.absentAppointmentIds,
    surface: body?.surface,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
