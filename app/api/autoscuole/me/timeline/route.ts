import { NextResponse } from "next/server";
import { isStudentMember, ROLE_FORBIDDEN_MESSAGE } from "@/lib/autoscuole/access";
import { buildStudentTimeline } from "@/lib/autoscuole/timeline";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";

/**
 * REG-1005 — «Il tuo percorso» per l'allievo: tutte le tappe della pratica,
 * già ordinate, in una chiamata (spec mobile plans/allievi/005). Solo lettura.
 */
export async function GET() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStudentMember(membership)) {
      return NextResponse.json({ success: false, message: "Endpoint disponibile solo per gli allievi." }, { status: 403 });
    }
    const data = await buildStudentTimeline(membership.companyId, membership.userId, { viewer: "student" });
    if (!data) return NextResponse.json({ success: false, message: ROLE_FORBIDDEN_MESSAGE }, { status: 403 });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    const message = formatError(error);
    const status = error instanceof Error && error.message === "USER_NOT_AUTHENTICATED" ? 401 : 500;
    return NextResponse.json({ success: false, message }, { status });
  }
}
