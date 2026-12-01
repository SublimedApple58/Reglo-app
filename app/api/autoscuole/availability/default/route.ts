import { NextResponse } from "next/server";
import { getDefaultAvailability } from "@/lib/actions/autoscuole-availability.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const res = await getDefaultAvailability({
    ownerType: searchParams.get("ownerType") as
      | "student"
      | "instructor"
      | "vehicle",
    ownerId: searchParams.get("ownerId") ?? "",
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
