import { NextResponse } from "next/server";

import { getDecidedLateCancellations, getLateCancellations } from "@/lib/actions/autoscuole.actions";
import { isOwner } from "@/lib/autoscuole/roles";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";

/**
 * «Cancellazioni tardive» dell'Agenda: da decidere e decise (ultimi 60 giorni)
 * in una lettura sola. Solo a chi può decidere (titolare e admin): per gli
 * altri 403, e in Agenda l'entrata non compare.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.role !== "admin" && !isOwner(membership.autoscuolaRole)) {
      return NextResponse.json({ success: false, message: "Operazione non consentita." }, { status: 403 });
    }
    const [pending, decided] = await Promise.all([getLateCancellations(), getDecidedLateCancellations()]);
    if (!pending.success || !decided.success) {
      return NextResponse.json({ success: false, message: "Non è andata. Riprova." }, { status: 400 });
    }
    return NextResponse.json(
      { success: true, data: { pending: pending.data ?? [], decided: decided.data ?? [] } },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}
