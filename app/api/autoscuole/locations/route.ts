import { NextResponse } from "next/server";
import {
  getAutoscuolaLocations,
  createAutoscuolaLocation,
} from "@/lib/actions/autoscuola-locations.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  const res = await getAutoscuolaLocations();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createAutoscuolaLocation(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
