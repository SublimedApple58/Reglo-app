import { NextResponse } from "next/server";
import { getTheoryOverview } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/** REG-978: argomenti con i temi di teoria visibili all'autoscuola. */
export async function GET() {
  const res = await getTheoryOverview();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
