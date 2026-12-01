import { NextResponse } from "next/server";
import { getBookingOptions } from "@/lib/actions/autoscuole-availability.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get("studentId");
  const res = await getBookingOptions({
    studentId: studentId ?? "",
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
