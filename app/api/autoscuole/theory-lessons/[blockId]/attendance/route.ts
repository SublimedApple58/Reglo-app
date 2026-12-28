import { NextResponse } from "next/server";
import { getTheoryLessonAttendance, saveTheoryLessonAttendance } from "@/lib/actions/theory-attendance.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * REG-1004 — presenti di una lezione teorica (staff: web agenda v3 e app).
 * GET: lezione + righe (`present` | `proposed` dal QR dell'Aula).
 * PUT `{ studentIds }`: sostituzione completa, i proposti elencati si confermano (app di oggi).
 * PUT `{ add, remove }`: differenza (lezioni v2): gli altri, check-in compresi, restano com'erano.
 * Prima di 30' dall'inizio: 400 `TOO_EARLY` (D3).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  const res = await getTheoryLessonAttendance(blockId);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function PUT(request: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  const body = (await request.json().catch(() => ({}))) as { studentIds?: unknown; add?: unknown; remove?: unknown };
  const res = await saveTheoryLessonAttendance({
    blockId,
    studentIds: body.studentIds as string[] | undefined,
    add: body.add as string[] | undefined,
    remove: body.remove as string[] | undefined,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
