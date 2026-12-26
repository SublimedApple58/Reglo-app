import { NextResponse } from "next/server";
import {
  getAutoscuolaSettings,
  updateAutoscuolaSettings,
} from "@/lib/actions/autoscuole-settings.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { EXAM_KINDS } from "@/lib/autoscuole/exam-kind";

export async function GET() {
  const res = await getAutoscuolaSettings();
  // REG-1005: segnale per l'app. Se `data.examKinds` c'è, il backend conosce
  // l'esame di teoria (`esame_teoria`) e l'esito «assente»; se manca, l'app non li offre.
  const body = res.success && res.data ? { ...res, data: { ...res.data, examKinds: [...EXAM_KINDS] } } : res;
  return NextResponse.json(body, { status: actionHttpStatus(res) });
}

export async function PATCH(request: Request) {
  const payload = await request.json();
  const res = await updateAutoscuolaSettings(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
