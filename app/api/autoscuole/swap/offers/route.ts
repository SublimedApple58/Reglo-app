import { NextResponse } from "next/server";
import { getSwapOffers } from "@/lib/actions/autoscuole-swap.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get("studentId");
  const limitRaw = searchParams.get("limit");
  const limit = limitRaw ? Number(limitRaw) : undefined;

  const res = await getSwapOffers({
    studentId: studentId ?? "",
    limit,
  });

  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
