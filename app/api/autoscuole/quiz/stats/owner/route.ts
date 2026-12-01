import { NextResponse } from "next/server";
import { getQuizStudentsOverview } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getQuizStudentsOverview();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
