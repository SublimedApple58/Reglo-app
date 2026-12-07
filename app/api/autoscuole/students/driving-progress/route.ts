import { NextResponse } from "next/server";
import { getStudentsDrivingProgress } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * REG-838 — avanzamento dell'obbligo guide (minuti, percorso in corso) per
 * l'app istruttore. `?studentId=` per un solo allievo.
 */
export async function GET(request: Request) {
  const studentId = new URL(request.url).searchParams.get("studentId");
  const res = await getStudentsDrivingProgress(studentId);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
