import { prisma } from "@/db/prisma";
import { reconcileTodo, todoDue, todoLater } from "@/lib/autoscuole/todo-reconcile";
import { isGestionaleEnabled, normalizeCompanyServices } from "@/lib/services";

import type { FascicoloCompany } from "./staff-rows";
import type { FascicoloTodo } from "./todo";
import { planTodoNotifications, TODO_NOTIFICATION_KIND, todoNotices, todoPush, type TodoNoticeMeta } from "./todo-notices";

/**
 * «Da fare» del fascicolo → campanella e push (Tiziano, 24/12/2026). Come si
 * creano, si risolvono e quando parte la push: `todo-reconcile.ts`.
 */
export async function syncTodoNotifications(company: FascicoloCompany, current?: FascicoloTodo): Promise<void> {
  if (!isGestionaleEnabled(normalizeCompanyServices(company.services))) return;
  // import qui: chi scrive il fascicolo non si porta dietro tutta la vista della segreteria
  const todo = current ?? (await (await import("./load-staff-fascicolo")).loadFascicoloTodo(company));
  await reconcileTodo({
    companyId: company.id,
    kind: TODO_NOTIFICATION_KIND,
    startKey: "start",
    plan: (open) => planTodoNotifications(open, todoNotices(todo)),
    push: (created) => todoPush(created.map((row) => ({ studentName: row.studentName ?? "", meta: row.meta as TodoNoticeMeta }))),
  });
}

/** Dopo la risposta, coi dati di «Da fare» appena letti. */
export function syncTodoAfterRead(company: FascicoloCompany, todo: FascicoloTodo) {
  todoLater(() => syncTodoNotifications(company, todo));
}

/**
 * Da chiamare in ogni scrittura che può cambiare «Da fare» (fascicolo, via,
 * fase, pratica): il controllo parte dopo la risposta e legge i dati già
 * salvati. A modulo spento costa una lettura sola.
 */
export function syncTodoAfterChange(companyId: string | null | undefined) {
  if (!companyId) return;
  todoLater(async () => {
    const services = await prisma.companyService.findMany({ where: { companyId } });
    await syncTodoNotifications({ id: companyId, services });
  });
}

/**
 * Le scadenze entrano in «Da fare» col passare dei giorni, senza che nessuno
 * scriva niente: si ricontrolla quando il titolare ha la web app o l'app aperta.
 */
export function syncTodoWhenDue(company: FascicoloCompany) {
  if (!isGestionaleEnabled(normalizeCompanyServices(company.services))) return;
  todoLater(async () => {
    if (await todoDue(`gestionale:todo-sync:${company.id}`)) await syncTodoNotifications(company);
  });
}
