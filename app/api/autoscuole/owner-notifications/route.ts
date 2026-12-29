import { NextResponse } from "next/server";
import { requireAutoscuoleOrAffiliate } from "@/lib/service-access";
import { isOwner } from "@/lib/autoscuole/roles";
import { syncLateWhenDue } from "@/lib/autoscuole/late-notifications";
import { syncTodoWhenDue } from "@/lib/autoscuole/fascicolo/todo-notifications";
import { isGestionaleEnabled, normalizeCompanyServices } from "@/lib/services";
import { formatError } from "@/lib/utils";
import {
  listAutoscuolaNotifications,
  markAutoscuolaNotificationsRead,
  deleteAutoscuolaNotifications,
} from "@/lib/autoscuole/notifications";

/**
 * Owner web bell/inbox — backed by the `AutoscuolaNotification` table (v1:
 * student lesson cancellations). Distinct from `/api/autoscuole/notifications`,
 * which is the mobile recovery feed derived from other tables.
 */

// Recent notifications + unread count (polled by the bell every ~25s).
export async function GET() {
  try {
    const { membership, company } = await requireAutoscuoleOrAffiliate();
    if (membership.role !== "admin" && !isOwner(membership.autoscuolaRole)) {
      return NextResponse.json(
        { success: false, message: "Operazione non consentita." },
        { status: 403 },
      );
    }
    // «Da fare» solo a titolare e istruttore-titolare, a modulo Gestionale acceso
    const withTodo = isOwner(membership.autoscuolaRole) && isGestionaleEnabled(normalizeCompanyServices(company.services));
    if (withTodo) syncTodoWhenDue(company);
    syncLateWhenDue(membership.companyId);
    const data = await listAutoscuolaNotifications(membership.companyId, { withTodo });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}

// Mark all unread as read ("Segna tutte lette").
export async function POST() {
  try {
    const { membership } = await requireAutoscuoleOrAffiliate();
    if (membership.role !== "admin" && !isOwner(membership.autoscuolaRole)) {
      return NextResponse.json(
        { success: false, message: "Operazione non consentita." },
        { status: 403 },
      );
    }
    await markAutoscuolaNotificationsRead(membership.companyId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}

// Delete all notifications ("cestino").
export async function DELETE() {
  try {
    const { membership } = await requireAutoscuoleOrAffiliate();
    if (membership.role !== "admin" && !isOwner(membership.autoscuolaRole)) {
      return NextResponse.json(
        { success: false, message: "Operazione non consentita." },
        { status: 403 },
      );
    }
    await deleteAutoscuolaNotifications(membership.companyId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}
