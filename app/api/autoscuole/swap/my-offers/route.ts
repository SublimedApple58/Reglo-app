import { NextResponse } from "next/server";
import { getMySwapOffers } from "@/lib/actions/autoscuole-swap.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get("studentId");

  const res = await getMySwapOffers({
    studentId: studentId ?? "",
  });

  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
