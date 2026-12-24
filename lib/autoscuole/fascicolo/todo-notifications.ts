import { after } from "next/server";

import { prisma } from "@/db/prisma";
import { notifyAutoscuolaUsers, PUSH_ONLY } from "@/lib/autoscuole/notify";
import { getRedis } from "@/lib/cache/redis";
import { isGestionaleEnabled, normalizeCompanyServices } from "@/lib/services";

import type { FascicoloCompany } from "./staff-rows";
import type { FascicoloTodo } from "./todo";
import { planTodoNotifications, TODO_NOTIFICATION_KIND, todoNotices, todoPush, type TodoNoticeMeta } from "./todo-notices";

const START_KEY = "start";

/**
 * «Da fare» → campanella e push (Tiziano, 24/12/2026).
 *
 * Non si tiene un registro di eventi: si confronta «Da fare» com'è adesso con
 * le notifiche ancora aperte. Le cose nuove diventano notifiche (e una push),
 * quelle uscite dall'elenco diventano «Risolta». La chiave unica per
 * autoscuola fa sì che due controlli insieme non creino doppioni: la push
 * parte solo per le righe davvero create.
 *
 * Le push partono solo per le cose nate dopo il primo allineamento
 * dell'autoscuola: gli arretrati entrano nella campanella in silenzio (Tiziano,
 * 24/12/2026). Il primo allineamento lascia una riga di segno, nascosta.
 *
 * Destinatari: titolare e istruttore-titolare, mai l'istruttore semplice.
 */
export async function syncTodoNotifications(company: FascicoloCompany, current?: FascicoloTodo): Promise<void> {
  if (!isGestionaleEnabled(normalizeCompanyServices(company.services))) return;
  const companyId = company.id;
  // import qui: chi scrive il fascicolo non si porta dietro tutta la vista della segreteria
  const todo = current ?? (await (await import("./load-staff-fascicolo")).loadFascicoloTodo(company));
  const rows = await prisma.autoscuolaNotification.findMany({
    where: { companyId, kind: TODO_NOTIFICATION_KIND, dedupeKey: { not: null } },
    select: { id: true, dedupeKey: true, meta: true, hiddenAt: true },
  });
  const started = rows.some((row) => row.dedupeKey === START_KEY);
  const open = rows.filter((row) => row.dedupeKey !== START_KEY);
  const plan = planTodoNotifications(open, todoNotices(todo));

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
  if (started && !plan.create.length) return;

  const create = {
    data: plan.create.map((n) => ({
      companyId,
      kind: TODO_NOTIFICATION_KIND,
      studentId: n.studentId,
      studentName: n.studentName,
      meta: n.meta,
      dedupeKey: n.key,
    })),
    skipDuplicates: true,
    select: { studentName: true, meta: true },
  };
  if (!started) {
    // segno e arretrati insieme: un controllo contemporaneo aspetta il segno (chiave
    // unica) e poi trova gli arretrati già scritti, quindi non parte nessuna push
    const now = new Date();
    const first = await prisma.$transaction(async (tx) => {
      const { count } = await tx.autoscuolaNotification.createMany({
        data: [{ companyId, kind: TODO_NOTIFICATION_KIND, dedupeKey: START_KEY, readAt: now, hiddenAt: now }],
        skipDuplicates: true,
      });
      if (count && plan.create.length) await tx.autoscuolaNotification.createManyAndReturn(create);
      return count > 0;
    });
    if (first || !plan.create.length) return;
  }
  const created = await prisma.autoscuolaNotification.createManyAndReturn(create);
  const push = todoPush(created.map((row) => ({ studentName: row.studentName ?? "", meta: row.meta as TodoNoticeMeta })));
  if (!push) return;
  const owners = await prisma.companyMember.findMany({
    where: { companyId, autoscuolaRole: { in: ["OWNER", "INSTRUCTOR_OWNER"] } },
    select: { userId: true },
  });
  await notifyAutoscuolaUsers(owners, {
    companyId,
    kind: TODO_NOTIFICATION_KIND,
    audience: "owner",
    supports: PUSH_ONLY,
    title: push.title,
    body: push.body,
    data: { companyId, count: created.length },
  });
}

/** `after` vive solo dentro una richiesta: fuori (script, test) non c'è niente da allineare. */
const later = (job: () => Promise<void>) => {
  try {
    after(job);
  } catch {
    /* fuori da una richiesta */
  }
};

const swallow = (error: unknown) => console.error("[da-fare] notifiche", error);

/** Dopo la risposta, coi dati di «Da fare» appena letti. */
export function syncTodoAfterRead(company: FascicoloCompany, todo: FascicoloTodo) {
  later(() => syncTodoNotifications(company, todo).catch(swallow));
}

/**
 * Da chiamare in ogni scrittura che può cambiare «Da fare» (fascicolo, via,
 * fase, pratica): il controllo parte dopo la risposta e legge i dati già
 * salvati. A modulo spento costa una lettura sola.
 */
export function syncTodoAfterChange(companyId: string | null | undefined) {
  if (!companyId) return;
  later(async () => {
    try {
      const services = await prisma.companyService.findMany({ where: { companyId } });
      await syncTodoNotifications({ id: companyId, services });
    } catch (error) {
      swallow(error);
    }
  });
}

const PERIODIC_SECONDS = 10 * 60;
const lastRun = new Map<string, number>();

/** Vero al massimo una volta ogni dieci minuti per autoscuola. */
async function due(companyId: string): Promise<boolean> {
  const now = Date.now();
  if (now - (lastRun.get(companyId) ?? 0) < PERIODIC_SECONDS * 1000) return false;
  lastRun.set(companyId, now);
  try {
    const redis = getRedis();
    if (!redis) return true;
    return (await redis.set(`gestionale:todo-sync:${companyId}`, 1, { nx: true, ex: PERIODIC_SECONDS })) === "OK";
  } catch {
    return true;
  }
}

/**
 * Le scadenze entrano in «Da fare» col passare dei giorni, senza che nessuno
 * scriva niente: si ricontrolla quando il titolare ha la web app o l'app aperta.
 */
export function syncTodoWhenDue(company: FascicoloCompany) {
  if (!isGestionaleEnabled(normalizeCompanyServices(company.services))) return;
  later(async () => {
    try {
      if (await due(company.id)) await syncTodoNotifications(company);
    } catch (error) {
      swallow(error);
    }
  });
}
