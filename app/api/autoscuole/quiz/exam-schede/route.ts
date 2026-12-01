import { NextResponse } from "next/server";
import { getExamSchedeProgress } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getExamSchedeProgress();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
