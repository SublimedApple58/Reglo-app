import { NextResponse } from "next/server";
import { createCompanyUser } from "@/lib/actions/user.actions";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwnerMember } from "@/lib/autoscuole/access";
import { formatError } from "@/lib/utils";

/**
 * App mobile del TITOLARE (piano mobile titolare/001 fase 3): «Aggiungi istruttore» e «Nuovo allievo», con la
 * STESSA server action del web (`createCompanyUser`: regole, permessi e controlli restano lì). La company è quella
 * attiva della sessione, mai presa dal corpo della richiesta.
 *
 * Corpo:
 * - istruttore: { role: "INSTRUCTOR", name, email, password }
 * - allievo: { role: "STUDENT", name, licenseCategory?, transmission?, studentPhase?, assignedInstructorId?,
 *   phone + loginWithPhone: true (+ whatsappConsent) OPPURE email + password }
 */
export async function POST(request: Request) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return NextResponse.json({ success: false, message: "Operazione non consentita." }, { status: 403 });
    }
    const b = (await request.json()) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const role = b.role === "INSTRUCTOR" ? "INSTRUCTOR" : b.role === "STUDENT" ? "STUDENT" : null;
    if (!role) {
      return NextResponse.json({ success: false, message: "Ruolo non valido." }, { status: 400 });
    }
    const name = str(b.name);
    if (!name) return NextResponse.json({ success: false, message: "Il nome è obbligatorio." }, { status: 400 });

    const phase = b.studentPhase;
    const res = await createCompanyUser({
      companyId: membership.companyId,
      name,
      email: str(b.email),
      password: typeof b.password === "string" && b.password ? b.password : undefined,
      autoscuolaRole: role,
      ...(role === "STUDENT"
        ? {
            phone: str(b.phone),
            loginWithPhone: b.loginWithPhone === true,
            ...(typeof b.whatsappConsent === "boolean" ? { whatsappConsent: b.whatsappConsent } : {}),
            licenseCategory: str(b.licenseCategory),
            transmission: str(b.transmission),
            assignedInstructorId: str(b.assignedInstructorId) ?? null,
            ...(phase === "AWAITING" || phase === "TEORIA" || phase === "PRATICA" ? { studentPhase: phase } : {}),
          }
        : {}),
    });
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}
