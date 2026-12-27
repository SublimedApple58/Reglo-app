import { NextResponse } from "next/server";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";
import { ROLE_FORBIDDEN_MESSAGE, isStaffMember } from "@/lib/autoscuole/access";
import { listTheoryLessonTopics } from "@/lib/autoscuole/theory-lesson-topics-list";

/** REG-1006: argomenti sceglibili per una lezione teorica (web + app). Solo staff. */
export async function GET() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return NextResponse.json({ success: false, message: ROLE_FORBIDDEN_MESSAGE }, { status: 403 });
    }
    const data = await listTheoryLessonTopics(membership.companyId);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}
