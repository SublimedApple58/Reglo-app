import { NextResponse } from "next/server";
import { z } from "zod";
import { isStaffMember, ROLE_FORBIDDEN_MESSAGE } from "@/lib/autoscuole/access";
import { buildStudentTimeline } from "@/lib/autoscuole/timeline";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";

/**
 * REG-1005 — la timeline di un allievo per lo staff (istruttore, titolare della
 * stessa autoscuola): come `me/timeline` più «Pronto per l'esame di guida» con
 * chi l'ha segnato. 404 se l'allievo non è dell'autoscuola.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return NextResponse.json({ success: false, message: ROLE_FORBIDDEN_MESSAGE }, { status: 403 });
    }
    const parsed = z.string().uuid().safeParse((await params).id);
    if (!parsed.success) return NextResponse.json({ success: false, message: "Allievo non trovato." }, { status: 404 });
    const data = await buildStudentTimeline(membership.companyId, parsed.data, { viewer: "staff" });
    if (!data) return NextResponse.json({ success: false, message: "Allievo non trovato." }, { status: 404 });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    const message = formatError(error);
    const status = error instanceof Error && error.message === "USER_NOT_AUTHENTICATED" ? 401 : 500;
    return NextResponse.json({ success: false, message }, { status });
  }
}
