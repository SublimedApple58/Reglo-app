import { NextResponse } from "next/server";
import { updateDefaultAutoscuolaLocation } from "@/lib/actions/autoscuola-locations.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function PUT(request: Request) {
  const payload = await request.json();
  const res = await updateDefaultAutoscuolaLocation(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
