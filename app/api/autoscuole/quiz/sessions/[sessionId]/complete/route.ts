import { NextResponse } from "next/server";
import { completeQuizSession } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const res = await completeQuizSession({ sessionId });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
