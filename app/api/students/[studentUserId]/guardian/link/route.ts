import { NextResponse } from "next/server";

import { guardianView } from "@/lib/autoscuole/enrollment/guardian";
import { inviteGuardian, loadGuardianContext, smsOutcome } from "@/lib/autoscuole/enrollment/guardian-service";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";

/**
 * REG-860 — «Rimanda il link»: link nuovo (quello vecchio smette di valere) e
 * SMS allo stesso numero. Al massimo uno al minuto (`resendAvailableAt`).
 *
 *   POST → { guardian, delivery }
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ studentUserId: string }> };

export async function POST(_request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite) return NextResponse.json({ error: "Solo lettura" }, { status: 403 });

  const { companyId } = context.membership;
  const ctx = await loadGuardianContext(companyId, access.studentId);
  const current = ctx.guardian;
  if (!ctx.minor || !current?.phone || !current.firstName || !current.lastName) {
    return NextResponse.json({ error: "Prima indica il genitore.", code: "no_guardian" }, { status: 404 });
  }
  if (current.status === "completed") {
    return NextResponse.json({ error: "Il genitore ha già firmato.", code: "completed" }, { status: 409 });
  }
  const view = guardianView(current);
  if (view.resendAvailableAt) {
    return NextResponse.json(
      { error: "Il link è appena partito. Riprova tra un minuto.", code: "cooldown", resendAvailableAt: view.resendAvailableAt },
      { status: 429 },
    );
  }

  const { guardian, sms } = await inviteGuardian({
    companyId,
    studentId: access.studentId,
    firstName: current.firstName,
    lastName: current.lastName,
    phone: current.phone,
    studentFirstName: ctx.studentFirstName,
    schoolName: ctx.schoolName,
  });
  const outcome = smsOutcome(sms);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error, code: "sms" }, { status: outcome.status });
  return NextResponse.json({ guardian: guardianView(guardian), delivery: outcome.delivery }, { headers: { "Cache-Control": "no-store" } });
}
