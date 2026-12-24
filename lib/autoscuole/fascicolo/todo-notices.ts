/**
 * «Da fare» nella campanella (Tiziano, 24/12/2026): ogni cosa contata in «Da
 * fare» è una notifica, senza doppioni, che si chiude quando la cosa è fatta.
 * File puro: dice quali notifiche servono e cosa cambia rispetto a quelle
 * aperte. Le scrive `todo-notifications.ts`.
 */
import { romeDay } from "@/lib/autoscuole/student-checks/app-dossier";

import { expiryLabel, type FascicoloTodo } from "./todo";

/** Lo stesso nome viaggia nella push: l'app di oggi non lo conosce e si apre e basta. */
export const TODO_NOTIFICATION_KIND = "gestionale_todo";

export type TodoNoticeMeta =
  | { type: "go" }
  | { type: "review"; reason: string }
  | { type: "expiry"; what: string; date: string };

export type TodoNotice = {
  /** Una cosa da fare = una chiave: tipo, allievo e, per le scadenze, documento e data. */
  key: string;
  studentId: string;
  studentName: string;
  meta: TodoNoticeMeta;
};

/** Le notifiche che devono essere aperte adesso: le stesse voci del numero di «Da fare». */
export function todoNotices(todo: FascicoloTodo): TodoNotice[] {
  const out = new Map<string, TodoNotice>();
  const add = (key: string, person: { studentId: string; name: string }, meta: TodoNoticeMeta) =>
    out.set(key, { key, studentId: person.studentId, studentName: person.name, meta });
  for (const p of todo.ready) add(`go:${p.studentId}`, p, { type: "go" });
  // il motivo cambia mentre l'allievo carica: la riga si aggiorna, non se ne apre un'altra
  for (const p of todo.toReview) add(`review:${p.studentId}`, p, { type: "review", reason: p.reason });
  for (const p of todo.expiring) add(`expiry:${p.studentId}:${p.what}:${p.date}`, p, { type: "expiry", what: p.what, date: p.date });
  return [...out.values()];
}

export type OpenTodoNotification = { id: string; dedupeKey: string | null; meta: unknown; hiddenAt: Date | null };

export function planTodoNotifications(open: OpenTodoNotification[], wanted: TodoNotice[]) {
  const byKey = new Map(wanted.map((n) => [n.key, n]));
  const known = new Set(open.map((row) => row.dedupeKey));
  const gone = open.filter((row) => !row.dedupeKey || !byKey.has(row.dedupeKey));
  return {
    create: wanted.filter((n) => !known.has(n.key)),
    resolve: gone.filter((row) => !row.hiddenAt).map((row) => row.id),
    /** Nascosta con «Cancella tutte» e ora risolta: non serve più tenerla. */
    remove: gone.filter((row) => row.hiddenAt).map((row) => row.id),
    update: open.flatMap((row) => {
      const next = row.dedupeKey ? byKey.get(row.dedupeKey) : undefined;
      if (!next || next.meta.type !== "review") return [];
      return (row.meta as { reason?: unknown } | null)?.reason === next.meta.reason ? [] : [{ id: row.id, meta: next.meta }];
    }),
  };
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const FEMININE = new Set(["Carta d'identità", "Patente"]);

/** Le parole della notifica, uguali in campanella e nella push. */
export function todoNoticeText(studentName: string | null, meta: TodoNoticeMeta, now: Date = new Date()): { title: string; sub: string } {
  const name = studentName || "Un allievo";
  if (meta.type === "go") return { title: `${name} aspetta il via`, sub: "Il fascicolo è completo" };
  if (meta.type === "review") return { title: `${name}: fascicolo da controllare`, sub: meta.reason };
  const { when } = expiryLabel(meta.date, romeDay(now), FEMININE.has(meta.what));
  const expired = when.startsWith("Scadut");
  // «Scade oggi», «Scade tra 9 giorni», «Scade il 20 gennaio»
  const sub = expired ? "Da rinnovare" : `Scade ${/^\d/.test(when) ? `il ${when}` : lower(when)}`;
  return { title: `${name}: ${lower(meta.what)} ${expired ? lower(when) : "in scadenza"}`, sub };
}

/** Una push per volta: con più cose nuove insieme se ne manda una sola col numero. */
export function todoPush(created: Array<Pick<TodoNotice, "studentName" | "meta">>, now: Date = new Date()): { title: string; body: string } | null {
  if (!created.length) return null;
  if (created.length > 1) return { title: "Da fare", body: `${created.length} cose nuove da fare in Allievi.` };
  const { title, sub } = todoNoticeText(created[0].studentName, created[0].meta, now);
  return { title, body: `${sub}.` };
}
