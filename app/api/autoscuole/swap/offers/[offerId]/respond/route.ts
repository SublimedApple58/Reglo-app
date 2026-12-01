import { NextResponse } from "next/server";
import { respondSwapOffer } from "@/lib/actions/autoscuole-swap.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ offerId: string }> },
) {
  const { offerId } = await params;
  const payload = await request.json();
  const res = await respondSwapOffer({
    offerId,
    studentId: payload.studentId,
    response: payload.response,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
