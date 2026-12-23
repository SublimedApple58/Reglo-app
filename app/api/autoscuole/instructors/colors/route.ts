import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";

/**
 * I colori degli istruttori scelti in Impostazioni → Aspetto, per i volti della
 * web app (`NameAvatar`). Solo gli istruttori con un colore impostato: per gli
 * altri il volto usa la tinta dal nome.
 */
export async function GET() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const rows = await prisma.autoscuolaInstructor.findMany({
      where: { companyId: membership.companyId, color: { not: null } },
      select: { id: true, userId: true, color: true },
    });
    return NextResponse.json({ success: true, data: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 403 });
  }
}
