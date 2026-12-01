import { NextResponse } from "next/server";
import { getAutoscuolaDeadlines } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getAutoscuolaDeadlines();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
