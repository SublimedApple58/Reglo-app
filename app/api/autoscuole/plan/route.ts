import { NextResponse } from "next/server";
import { getCompanyPlan } from "@/lib/actions/company-plan.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * App del titolare (piano mobile titolare/001 fase 7): l'abbonamento in SOLA LETTURA, la stessa lettura di Area
 * personale → Abbonamento del web (`getCompanyPlan`, riservata a titolare e titolare-istruttore). Niente pagamenti
 * dall'app: si fanno sul web.
 */
export async function GET() {
  const res = await getCompanyPlan();
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
