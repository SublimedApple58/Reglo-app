import { NextResponse } from "next/server";

import { guardianView } from "@/lib/autoscuole/enrollment/guardian";
import {
  GuardianLinkSecretMissing,
  loadGuardianContext,
  shareGuardianLink,
} from "@/lib/autoscuole/enrollment/guardian-service";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";

/**
 * REG-860 — «Condividi di nuovo»: lo stesso link (quello già mandato continua a
 * valere), con la scadenza spostata a 30 giorni da oggi. Sempre disponibile.
 *
 *   POST → { guardian, share: { url, text } }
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
  if (!ctx.minor || !current?.firstName || !current.lastName) {
    return NextResponse.json({ error: "Prima indica il genitore.", code: "no_guardian" }, { status: 404 });
  }
  if (current.status === "completed") {
    return NextResponse.json({ error: "Il genitore ha già firmato.", code: "completed" }, { status: 409 });
  }
  try {
    const { guardian, share } = await shareGuardianLink({
      companyId,
      studentId: access.studentId,
      schoolName: ctx.schoolName,
    });
    return NextResponse.json({ guardian: guardianView(guardian), share }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof GuardianLinkSecretMissing) {
      return NextResponse.json({ error: "Non riusciamo a preparare il link. Riprova più tardi." }, { status: 503 });
    }
    throw error;
  }
}
