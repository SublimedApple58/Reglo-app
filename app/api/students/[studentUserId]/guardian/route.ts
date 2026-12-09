import { NextResponse } from "next/server";

import {
  GUARDIAN_PHONE_ERRORS,
  checkGuardianPhone,
  guardianInputSchema,
  guardianView,
  splitFullName,
} from "@/lib/autoscuole/enrollment/guardian";
import { inviteGuardian, loadGuardianContext, smsOutcome } from "@/lib/autoscuole/enrollment/guardian-service";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";

/**
 * REG-860 — genitore dei minorenni (decisione 7.6: link senza account).
 * Solo a modulo Gestionale acceso, solo se l'allievo è minorenne.
 *
 *   GET → { required, guardian: { name, phone, status, invitedAt, linkExpiresAt, resendAvailableAt } | null }
 *   PUT { name, phone } → salva, crea un link nuovo (14 giorni) e lo manda per SMS.
 *
 * L'SMS va con il nome mittente di `lib/sms/telnyx-sms.ts`: se il mittente non
 * è configurato risponde 503 e niente dice «mandato». Su staging l'invio è
 * saltato (`delivery: "skipped"`). Rimandare il link: `POST …/guardian/link`.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ studentUserId: string }> };
const noStore = { "Cache-Control": "no-store" };

export async function GET(_request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;

  const ctx = await loadGuardianContext(context.membership.companyId, access.studentId);
  return NextResponse.json(
    { required: ctx.minor, guardian: ctx.guardian ? guardianView(ctx.guardian) : null },
    { headers: noStore },
  );
}

export async function PUT(request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite) return NextResponse.json({ error: "Solo lettura" }, { status: 403 });

  const parsed = guardianInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });

  const { companyId } = context.membership;
  const ctx = await loadGuardianContext(companyId, access.studentId);
  if (!ctx.minor) {
    return NextResponse.json({ error: "Il genitore serve solo ai minorenni.", code: "not_minor" }, { status: 409 });
  }
  if (ctx.guardian?.status === "completed") {
    return NextResponse.json({ error: "Il genitore ha già firmato.", code: "completed" }, { status: 409 });
  }

  const name = splitFullName(parsed.data.name);
  if (!name) {
    return NextResponse.json({ error: "Scrivi nome e cognome.", field: "name", code: "name" }, { status: 422 });
  }
  const phone = checkGuardianPhone(parsed.data.phone, [ctx.student?.phone, ctx.student?.loginPhone]);
  if (!phone.ok) {
    return NextResponse.json(
      { error: GUARDIAN_PHONE_ERRORS[phone.error], field: "phone", code: phone.error },
      { status: 422 },
    );
  }

  const { guardian, sms } = await inviteGuardian({
    companyId,
    studentId: access.studentId,
    ...name,
    phone: phone.e164,
    studentFirstName: ctx.studentFirstName,
    schoolName: ctx.schoolName,
  });
  const outcome = smsOutcome(sms);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error, code: "sms" }, { status: outcome.status });
  return NextResponse.json({ guardian: guardianView(guardian), delivery: outcome.delivery }, { headers: noStore });
}
