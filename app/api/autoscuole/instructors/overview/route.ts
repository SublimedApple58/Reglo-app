import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";
import { ROLE_FORBIDDEN_MESSAGE, isStaffMember } from "@/lib/autoscuole/access";

/**
 * Impostazioni › Istruttori v2 (piano plans/ui/004-impostazioni-v2.md, fase 6):
 * in una sola lettura l'email di ogni istruttore e le sue malattie e ferie
 * (dalle ultime due settimane in avanti, come `listInstructorSickLeaves`).
 * Solo staff: l'allievo non vede né email né motivi delle assenze (REG-822).
 */
export async function GET() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return NextResponse.json({ success: false, message: ROLE_FORBIDDEN_MESSAGE }, { status: 403 });
    }
    const companyId = membership.companyId;
    const since = new Date();
    since.setDate(since.getDate() - 14);

    const [instructors, blocks] = await Promise.all([
      prisma.autoscuolaInstructor.findMany({
        where: { companyId, userId: { not: null } },
        select: { id: true, user: { select: { email: true } } },
      }),
      prisma.autoscuolaInstructorBlock.findMany({
        where: { companyId, reason: { in: ["sick_leave", "ferie"] }, endsAt: { gte: since } },
        select: { id: true, instructorId: true, startsAt: true, endsAt: true, reason: true },
        orderBy: { startsAt: "asc" },
      }),
    ]);

    const emails: Record<string, string | null> = {};
    for (const i of instructors) emails[i.id] = i.user?.email ?? null;

    return NextResponse.json({ success: true, data: { emails, blocks } });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}
