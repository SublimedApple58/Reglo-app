import { NextResponse } from "next/server";
import { setRoadGroupParticipant } from "@/lib/autoscuole/road/group-service";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * REG-801 Road di gruppo: presenze a guida in corso, un allievo alla volta.
 * Body `{ appointmentId, state: "present" | "absent" | "left", at? }`
 * («left» = «Ha finito» prima degli altri; `at` = l'ora del tocco).
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const res = await setRoadGroupParticipant(id, { appointmentId: body?.appointmentId, state: body?.state, at: body?.at });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
