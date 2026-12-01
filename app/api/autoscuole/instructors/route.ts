import { NextResponse } from "next/server";
import {
  getAutoscuolaInstructors,
  createAutoscuolaInstructor,
} from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getAutoscuolaInstructors();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createAutoscuolaInstructor(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
