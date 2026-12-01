import { NextResponse } from "next/server";
import {
  createGroupLesson,
  getGroupLessonsForAgenda,
} from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const res = await getGroupLessonsForAgenda({
    from: searchParams.get("from"),
    to: searchParams.get("to"),
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createGroupLesson(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
