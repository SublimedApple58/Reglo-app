import { NextResponse } from "next/server";
import { createSalaQuizPairingCode } from "@/lib/actions/sala-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * App del titolare: «Collega una postazione» della Sala quiz. Crea il codice a 6 cifre (15 minuti, una volta sola)
 * come il pannello del web; il PC della sala lo inserisce su /sala-quiz e la postazione compare nella lista.
 */
export async function POST() {
  const res = await createSalaQuizPairingCode();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
