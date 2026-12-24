import { prisma } from "@/db/prisma";
import { LATE_NOTIFICATION_KIND, latePush, type LateNoticeMeta } from "@/lib/autoscuole/late-notices";
import { reconcileTodo, todoDue, todoLater, type OpenRow, type TodoRow } from "@/lib/autoscuole/todo-reconcile";

/** Al primo allineamento, una tardiva di pochi minuti fa è l'evento che lo ha fatto partire: vale come nuova. */
const FRESH_MS = 15 * 60_000;

type LateAppointment = {
  id: string;
  status: string;
  studentId: string | null;
  startsAt: Date;
  endsAt: Date | null;
  cancelledAt: Date | null;
  outcomeAt: Date | null;
  type: string;
  creditApplied: boolean;
  student: { name: string | null } | null;
  instructor: { name: string | null } | null;
};

export function lateRow(a: LateAppointment, now: Date): TodoRow {
  const absent = a.status === "no_show";
  const over = a.endsAt ?? a.startsAt;
  const event = absent ? a.outcomeAt : a.cancelledAt;
  const meta: LateNoticeMeta = {
    absent,
    notice: absent || !a.cancelledAt ? null : Math.round((a.startsAt.getTime() - a.cancelledAt.getTime()) / 60_000),
    credit: a.creditApplied,
  };
  return {
    key: `late:${a.id}`,
    appointmentId: a.id,
    studentId: a.studentId,
    studentName: a.student?.name ?? null,
    startsAt: a.startsAt,
    instructorName: a.instructor?.name ?? null,
    lessonType: a.type,
    meta,
    fresh: event !== null && now.getTime() - event.getTime() < FRESH_MS,
    // arretrato: già letto e al suo giorno, non in cima alla campanella
    backlog: { createdAt: (absent ? over : a.cancelledAt) ?? over, readAt: now },
  };
}

export function planLate(open: OpenRow[], wanted: TodoRow[]) {
  const keys = new Set(wanted.map((n) => n.key));
  const known = new Set(open.map((row) => row.dedupeKey));
  const gone = open.filter((row) => !row.dedupeKey || !keys.has(row.dedupeKey));
  return {
    create: wanted.filter((n) => !known.has(n.key)),
    resolve: gone.filter((row) => !row.hiddenAt).map((row) => row.id),
    remove: gone.filter((row) => row.hiddenAt).map((row) => row.id),
    update: [],
  };
}

/**
 * La coda «da decidere» (stessi criteri di `getLateCancellations`, senza
 * limite: una riga tagliata fuori sembrerebbe risolta) → campanella e push.
 */
export async function syncLateNotifications(companyId: string): Promise<void> {
  const rows = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId,
      studentId: { not: null },
      lateCancellationAction: null,
      OR: [
        { status: "no_show" },
        { status: "cancelled", cancellationKind: "manual_cancel", cancelledAt: { gt: prisma.autoscuolaAppointment.fields.penaltyCutoffAt } },
      ],
    },
    select: {
      id: true,
      status: true,
      studentId: true,
      startsAt: true,
      endsAt: true,
      cancelledAt: true,
      outcomeAt: true,
      type: true,
      creditApplied: true,
      student: { select: { name: true } },
      instructor: { select: { name: true } },
    },
  });
  const now = new Date();
  await reconcileTodo({
    companyId,
    kind: LATE_NOTIFICATION_KIND,
    startKey: "late:start",
    plan: (open) => planLate(open, rows.map((a) => lateRow(a, now))),
    push: latePush,
  });
}

/** Dopo ogni scrittura che può creare o chiudere una tardiva (annullo, presenza, decisione). */
export function syncLateAfterChange(companyId: string | null | undefined) {
  if (companyId) todoLater(() => syncLateNotifications(companyId));
}

/** Rete di sicurezza quando si legge la campanella o l'elenco dell'app: al massimo ogni dieci minuti. */
export function syncLateWhenDue(companyId: string) {
  todoLater(async () => {
    if (await todoDue(`autoscuole:late-sync:${companyId}`)) await syncLateNotifications(companyId);
  });
}
