import { NextResponse } from "next/server";
import { getTheoryLessonAttendance, saveTheoryLessonAttendance } from "@/lib/actions/theory-attendance.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * REG-1004 — presenti di una lezione teorica (staff: web agenda v3 e app).
 * GET: lezione + righe (`present` | `proposed` dal QR dell'Aula).
 * PUT `{ studentIds }`: sostituzione completa, i proposti elencati si confermano.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  const res = await getTheoryLessonAttendance(blockId);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function PUT(request: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  const body = (await request.json().catch(() => ({}))) as { studentIds?: unknown };
  const res = await saveTheoryLessonAttendance({ blockId, studentIds: body.studentIds as string[] });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
