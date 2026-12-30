import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { deleteUser, updateUser } from "@/lib/actions/user.actions";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwnerMember } from "@/lib/autoscuole/access";
import { formatError } from "@/lib/utils";
import {
  instructorRemovalAppointmentsWhere,
  splitRemovalImpact,
} from "@/lib/autoscuole/instructor-removal-impact";

const ROLES = ["OWNER", "INSTRUCTOR_OWNER", "INSTRUCTOR"] as const;
type StaffRole = (typeof ROLES)[number];

/**
 * App del titolare (piano mobile titolare/001 fase 7, «Utenti»): cambio di ruolo e rimozione di un collaboratore, con
 * le STESSE server action della pagina Utenti del web (`updateUser`, `deleteUser`: controlli, istruttore attivato o
 * disattivato, guide future annullate, account liberato restano lì). Mai su sé stessi: il titolare non si toglie
 * l'accesso dal telefono. Solo ruoli dello staff (gli allievi si gestiscono dalla loro tab).
 */
async function guard(userId: string) {
  const { membership } = await requireServiceAccess("AUTOSCUOLE");
  if (!isOwnerMember(membership)) return { error: "Operazione non consentita.", status: 403 } as const;
  if (userId === membership.userId) return { error: "Non puoi cambiare il tuo account da qui.", status: 400 } as const;
  const target = await prisma.companyMember.findFirst({
    where: { companyId: membership.companyId, userId },
    select: { autoscuolaRole: true },
  });
  if (!target) return { error: "Utente non trovato.", status: 404 } as const;
  if (!ROLES.includes(target.autoscuolaRole as StaffRole)) {
    return { error: "Gli allievi si gestiscono dalla loro scheda.", status: 400 } as const;
  }
  return { membership } as const;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const { userId } = await params;
    const g = await guard(userId);
    if ("error" in g) return NextResponse.json({ success: false, message: g.error }, { status: g.status });
    const body = (await request.json().catch(() => ({}))) as { autoscuolaRole?: unknown };
    const role = ROLES.includes(body.autoscuolaRole as StaffRole) ? (body.autoscuolaRole as StaffRole) : null;
    if (!role) return NextResponse.json({ success: false, message: "Ruolo non valido." }, { status: 400 });
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
    if (!user) return NextResponse.json({ success: false, message: "Utente non trovato." }, { status: 404 });
    const res = await updateUser({ id: userId, name: user.name, email: user.email, autoscuolaRole: role });
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}

/**
 * REG-1012: cosa annulla l'eliminazione di un istruttore (guide ed esami futuri),
 * per dirlo nel dialogo «Eliminare …?» prima di confermare.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const { userId } = await params;
    const g = await guard(userId);
    if ("error" in g) return NextResponse.json({ success: false, message: g.error }, { status: g.status });
    const companyId = g.membership.companyId;
    const instructor = await prisma.autoscuolaInstructor.findFirst({
      where: { companyId, userId },
      select: { id: true },
    });
    const rows = instructor
      ? await prisma.autoscuolaAppointment.findMany({
          where: instructorRemovalAppointmentsWhere(companyId, instructor.id),
          select: { type: true },
        })
      : [];
    return NextResponse.json({ success: true, data: splitRemovalImpact(rows.map((r) => r.type)) });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const { userId } = await params;
    const g = await guard(userId);
    if ("error" in g) return NextResponse.json({ success: false, message: g.error }, { status: g.status });
    const res = await deleteUser(userId);
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}
