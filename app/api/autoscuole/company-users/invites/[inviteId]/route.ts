import { NextResponse } from "next/server";
import { cancelCompanyInvite } from "@/lib/actions/invite.actions";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwnerMember } from "@/lib/autoscuole/access";
import { formatError } from "@/lib/utils";

/** Fase 7: ritira un invito in attesa (`cancelCompanyInvite`, che controlla che l'invito sia della company del titolare). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ inviteId: string }> }) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return NextResponse.json({ success: false, message: "Operazione non consentita." }, { status: 403 });
    }
    const { inviteId } = await params;
    const res = await cancelCompanyInvite({ inviteId });
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}
