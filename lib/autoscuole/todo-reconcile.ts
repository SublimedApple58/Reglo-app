import { after } from "next/server";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { notifyAutoscuolaUsers, PUSH_ONLY } from "@/lib/autoscuole/notify";
import { getRedis } from "@/lib/cache/redis";

/**
 * «Da fare» → campanella e push: il motore comune a fascicolo
 * (`fascicolo/todo-notifications.ts`) e cancellazioni tardive
 * (`late-notifications.ts`).
 *
 * Non si tiene un registro di eventi: si confronta l'elenco com'è adesso con
 * le notifiche ancora aperte. Le cose nuove diventano notifiche (e una push),
 * quelle uscite dall'elenco diventano «Risolta». La chiave unica per
 * autoscuola fa sì che due controlli insieme non creino doppioni: la push
 * parte solo per le righe davvero create.
 *
 * Il primo allineamento di un'autoscuola scrive gli arretrati in silenzio e
 * lascia una riga di segno, nascosta (`startKey`, da non cancellare).
 *
 * Destinatari: titolare e istruttore-titolare, mai l'istruttore semplice.
 */
export type TodoRow = Omit<Prisma.AutoscuolaNotificationCreateManyInput, "companyId" | "kind" | "dedupeKey"> & {
  key: string;
  /** Nel primo allineamento: è appena successa, quindi non è un arretrato. */
  fresh?: boolean;
  /** Campi in più se entra come arretrato. */
  backlog?: Pick<Prisma.AutoscuolaNotificationCreateManyInput, "createdAt" | "readAt">;
};
export type OpenRow = { id: string; dedupeKey: string | null; meta: unknown; hiddenAt: Date | null };
export type TodoPlan<T extends TodoRow> = { create: T[]; resolve: string[]; remove: string[]; update: Array<{ id: string; meta: Prisma.InputJsonValue }> };
type Created = { studentName: string | null; startsAt: Date | null; meta: unknown };

export async function reconcileTodo<T extends TodoRow>({
  companyId,
  kind,
  startKey,
  plan: makePlan,
  push: makePush,
}: {
  companyId: string;
  kind: string;
  startKey: string;
  plan: (open: OpenRow[]) => TodoPlan<T>;
  push: (created: Created[]) => { title: string; body: string } | null;
}): Promise<void> {
  const rows = await prisma.autoscuolaNotification.findMany({
    where: { companyId, kind, dedupeKey: { not: null } },
    select: { id: true, dedupeKey: true, meta: true, hiddenAt: true },
  });
  const started = rows.some((row) => row.dedupeKey === startKey);
  const plan = makePlan(rows.filter((row) => row.dedupeKey !== startKey));

  if (plan.resolve.length) {
    const now = new Date();
    await prisma.$transaction([
      // risolta = non è più da leggere; chi l'aveva già letta tiene la sua ora
      prisma.autoscuolaNotification.updateMany({ where: { id: { in: plan.resolve }, readAt: null }, data: { readAt: now } }),
      prisma.autoscuolaNotification.updateMany({ where: { id: { in: plan.resolve } }, data: { resolvedAt: now, dedupeKey: null } }),
    ]);
  }
  if (plan.remove.length) await prisma.autoscuolaNotification.deleteMany({ where: { id: { in: plan.remove } } });
  for (const { id, meta } of plan.update) {
    await prisma.autoscuolaNotification.updateMany({ where: { id }, data: { meta } });
  }

  const insert = (list: T[], old: boolean) => ({
    data: list.map(({ key, fresh: _fresh, backlog, ...row }) => ({ ...row, ...(old ? backlog : null), companyId, kind, dedupeKey: key })),
    skipDuplicates: true,
    select: { studentName: true, startsAt: true, meta: true },
  });
  let fresh = plan.create;
  if (!started) {
    // segno e arretrati insieme: un controllo contemporaneo aspetta il segno (chiave
    // unica) e poi trova gli arretrati già scritti, quindi non parte nessuna push
    const now = new Date();
    const old = plan.create.filter((n) => !n.fresh);
    const first = await prisma.$transaction(async (tx) => {
      const { count } = await tx.autoscuolaNotification.createMany({
        data: [{ companyId, kind, dedupeKey: startKey, readAt: now, hiddenAt: now }],
        skipDuplicates: true,
      });
      if (count && old.length) await tx.autoscuolaNotification.createManyAndReturn(insert(old, true));
      return count > 0;
    });
    if (first) fresh = plan.create.filter((n) => n.fresh);
  }
  if (!fresh.length) return;
  const created = await prisma.autoscuolaNotification.createManyAndReturn(insert(fresh, false));
  const push = makePush(created);
  if (!push) return;
  const owners = await prisma.companyMember.findMany({
    where: { companyId, autoscuolaRole: { in: ["OWNER", "INSTRUCTOR_OWNER"] } },
    select: { userId: true },
  });
  await notifyAutoscuolaUsers(owners, {
    companyId,
    kind,
    audience: "owner",
    supports: PUSH_ONLY,
    title: push.title,
    body: push.body,
    data: { companyId, count: created.length },
  });
}

/** Dopo la risposta; `after` vive solo dentro una richiesta: fuori (script, test) non c'è niente da allineare. */
export function todoLater(job: () => Promise<void>) {
  try {
    after(() => job().catch((error) => console.error("[da-fare] notifiche", error)));
  } catch {
    /* fuori da una richiesta */
  }
}

const PERIODIC_SECONDS = 10 * 60;
const lastRun = new Map<string, number>();

/** Vero al massimo una volta ogni dieci minuti per chiave (`<nome>:<autoscuola>`). */
export async function todoDue(key: string): Promise<boolean> {
  const now = Date.now();
  if (now - (lastRun.get(key) ?? 0) < PERIODIC_SECONDS * 1000) return false;
  lastRun.set(key, now);
  try {
    const redis = getRedis();
    if (!redis) return true;
    return (await redis.set(key, 1, { nx: true, ex: PERIODIC_SECONDS })) === "OK";
  } catch {
    return true;
  }
}
