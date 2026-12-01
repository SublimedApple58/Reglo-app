import { NextResponse } from "next/server";
import {
  getAutoscuolaCases,
  createAutoscuolaCase,
} from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getAutoscuolaCases();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createAutoscuolaCase(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
