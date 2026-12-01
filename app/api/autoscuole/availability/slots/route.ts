import { NextResponse } from "next/server";
import {
  createAvailabilitySlots,
  getAvailabilitySlots,
  deleteAvailabilitySlots,
} from "@/lib/actions/autoscuole-availability.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const res = await getAvailabilitySlots({
    ownerType: (searchParams.get("ownerType") as
      | "student"
      | "instructor"
      | "vehicle"
      | null) ?? undefined,
    ownerId: searchParams.get("ownerId") ?? undefined,
    date: searchParams.get("date") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createAvailabilitySlots(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function DELETE(request: Request) {
  const payload = await request.json();
  const res = await deleteAvailabilitySlots(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
