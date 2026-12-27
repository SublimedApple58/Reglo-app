import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { requireServiceAccess } from "@/lib/service-access";
import { createInstructorBlock } from "@/lib/actions/autoscuole.actions";
import { formatError } from "@/lib/utils";
import { ROLE_FORBIDDEN_MESSAGE, actionHttpStatus, isStaffMember } from "@/lib/autoscuole/access";

export async function GET(request: Request) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    // REG-822: malattie e ferie degli istruttori, col motivo: solo staff.
    if (!isStaffMember(membership)) {
      return NextResponse.json(
        { success: false, message: ROLE_FORBIDDEN_MESSAGE },
        { status: 403 },
      );
    }
    const { searchParams } = new URL(request.url);
    const instructorId = searchParams.get("instructorId");
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const reason = searchParams.get("reason");

    const blocks = await prisma.autoscuolaInstructorBlock.findMany({
      where: {
        companyId: membership.companyId,
        ...(instructorId ? { instructorId } : {}),
        ...(reason ? { reason } : {}),
        ...(from || to
          ? {
              startsAt: {
                ...(from ? { gte: new Date(from) } : {}),
                ...(to ? { lte: new Date(to) } : {}),
              },
            }
          : {}),
      },
      orderBy: { startsAt: "asc" },
      // REG-1006: argomento della lezione teorica (titolo + capitolo per l'icona).
      include: { topic: { select: { id: true, title: true, chapter: { select: { chapterNumber: true, description: true } } } } },
    });

    return NextResponse.json({ success: true, data: blocks });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  const payload = await request.json();
  const res = await createInstructorBlock(payload);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
