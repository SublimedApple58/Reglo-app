import { NextResponse } from "next/server";
import { getStudentTheoryLessons } from "@/lib/actions/theory-attendance.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/** REG-1004 — lezioni di teoria seguite da un allievo (staff, app). Sul web arrivano con la GET del tab «Quiz». */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await getStudentTheoryLessons(id);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
