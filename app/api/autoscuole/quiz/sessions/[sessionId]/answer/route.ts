import { NextResponse } from "next/server";
import { submitQuizAnswer } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const body = await request.json();
  const res = await submitQuizAnswer({ sessionId, ...body });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
