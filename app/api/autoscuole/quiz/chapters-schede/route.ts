import { NextResponse } from "next/server";
import { getChaptersWithSchedeProgress } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getChaptersWithSchedeProgress();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
