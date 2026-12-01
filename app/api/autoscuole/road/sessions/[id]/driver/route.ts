import { NextResponse } from "next/server";
import { setRoadGroupDriver } from "@/lib/autoscuole/road/group-service";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * REG-801 Road di gruppo in auto: «chi guida adesso».
 * Body `{ studentId, at? }`; `studentId: null` = nessuno alla guida.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const res = await setRoadGroupDriver(id, { studentId: body?.studentId ?? null, at: body?.at });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
