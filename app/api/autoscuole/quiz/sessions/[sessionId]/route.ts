import { NextResponse } from "next/server";
import { getQuizSessionResult } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const res = await getQuizSessionResult(sessionId);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
