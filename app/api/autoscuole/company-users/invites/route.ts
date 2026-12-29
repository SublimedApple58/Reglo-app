import { NextResponse } from "next/server";
import { createCompanyInvite } from "@/lib/actions/invite.actions";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwnerMember } from "@/lib/autoscuole/access";
import { formatError } from "@/lib/utils";

const ROLES = ["OWNER", "INSTRUCTOR_OWNER", "INSTRUCTOR"] as const;

/**
 * App del titolare (piano mobile titolare/001 fase 7): invita un collaboratore per email, con la STESSA server action
 * della pagina Utenti del web (`createCompanyInvite`, che manda l'email d'invito: su staging gli invii sono no-op).
 * La company è quella attiva della sessione, mai presa dal corpo. Corpo: { email, autoscuolaRole }.
 */
export async function POST(request: Request) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return NextResponse.json({ success: false, message: "Operazione non consentita." }, { status: 403 });
    }
    const body = (await request.json().catch(() => ({}))) as { email?: unknown; autoscuolaRole?: unknown };
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const role = ROLES.find((r) => r === body.autoscuolaRole);
    if (!email || !role) {
      return NextResponse.json({ success: false, message: "Email e ruolo sono obbligatori." }, { status: 400 });
    }
    const res = await createCompanyInvite({ companyId: membership.companyId, email, autoscuolaRole: role });
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}
