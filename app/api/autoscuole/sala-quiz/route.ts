import { NextResponse } from "next/server";
import { getSalaQuizSettings } from "@/lib/actions/sala-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * App del titolare (piano mobile titolare/001, 23/12/2026): Sala quiz nelle Impostazioni dell'account, SOLO
 * postazioni collegate e collegamento di una nuova (Tiziano). Stessa lettura di Impostazioni › Sala quiz del web:
 * `available` (modulo Teoria), postazioni attive con l'ultimo accesso e i quiz degli ultimi 7 giorni.
 */
export async function GET() {
  const res = await getSalaQuizSettings();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
