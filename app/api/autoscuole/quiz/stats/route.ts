import { NextResponse } from "next/server";
import { getQuizStudentStats } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get("studentId") ?? undefined;
  const res = await getQuizStudentStats(studentId);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
