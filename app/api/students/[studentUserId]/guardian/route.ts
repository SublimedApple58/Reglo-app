import { NextResponse } from "next/server";

import { guardianInputSchema, guardianView, splitFullName } from "@/lib/autoscuole/enrollment/guardian";
import {
  GuardianLinkSecretMissing,
  loadGuardianContext,
  shareGuardianLink,
} from "@/lib/autoscuole/enrollment/guardian-service";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

/**
 * REG-860 — genitore dei minorenni (decisione 7.6: link senza account). Il
 * link lo manda l'allievo dall'app con la condivisione del telefono (9/12):
 * il server lo prepara, niente SMS. Solo a modulo Gestionale acceso, solo se
 * l'allievo è minorenne oggi.
 *
 *   GET → { required, guardian: { name, status, linkExpiresAt, completedAt } | null }
 *   PUT { name } → salva il genitore e restituisce { guardian, share: { url, text } }.
 *
 * Il link è stabile: «Condividi di nuovo» (`POST …/guardian/link`) dà lo stesso.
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
  syncTodoAfterChange(context.membership.companyId);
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

  try {
    const { guardian, share } = await shareGuardianLink({
      companyId,
      studentId: access.studentId,
      name,
      schoolName: ctx.schoolName,
    });
    return NextResponse.json({ guardian: guardianView(guardian), share }, { headers: noStore });
  } catch (error) {
    if (error instanceof GuardianLinkSecretMissing) {
      console.error("[guardian] manca GUARDIAN_LINK_SECRET / NEXTAUTH_SECRET");
      return NextResponse.json({ error: "Non riusciamo a preparare il link. Riprova più tardi." }, { status: 503 });
    }
    throw error;
  }
}
