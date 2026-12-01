import { NextResponse } from "next/server";
import { getChapterSchede } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  const res = await getChapterSchede(chapterId);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
