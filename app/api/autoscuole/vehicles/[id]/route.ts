import { NextResponse } from "next/server";
import {
  updateAutoscuolaVehicle,
  deactivateAutoscuolaVehicle,
} from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const payload = await request.json();
  const res = await updateAutoscuolaVehicle({ vehicleId: id, ...payload });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const res = await deactivateAutoscuolaVehicle(id);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
