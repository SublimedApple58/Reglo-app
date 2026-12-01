import { NextResponse } from "next/server";
import { updateAgendaColorSettings } from "@/lib/actions/autoscuole-settings.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

// Colori agenda (pannello "Aspetto"): gestibile da titolari E istruttori
// (scoped ai soli campi agendaColor*, vedi updateAgendaColorSettings).
export async function PATCH(request: Request) {
  const payload = await request.json();
  const res = await updateAgendaColorSettings(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
