import { NextResponse } from "next/server";
import { saveAutoscuolaDayNote } from "@/lib/actions/autoscuole-day-notes.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/** REG-632: salva (o, con testo vuoto, toglie) la nota del giorno. */
export async function PUT(request: Request) {
  const payload = await request.json().catch(() => ({}));
  const res = await saveAutoscuolaDayNote(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
