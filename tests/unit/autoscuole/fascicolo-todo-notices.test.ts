/** @jest-environment node */
import type { FascicoloTodo } from "@/lib/autoscuole/fascicolo/todo";
import { planTodoNotifications, todoNotices, todoNoticeText, todoPush } from "@/lib/autoscuole/fascicolo/todo-notices";

const now = new Date("2026-12-10T09:00:00Z");
const who = (id: string, name: string) => ({ studentId: id, name, firstName: name, lastName: "" });
const todo = (over: Partial<FascicoloTodo> = {}): FascicoloTodo => ({ count: 0, ready: [], notReady: [], toReview: [], expiring: [], sentBack: [], ...over });
const review = (reason: string) => todo({ toReview: [{ ...who("a", "Anna"), reason }] });
const row = (id: string, dedupeKey: string, meta: unknown = {}, hiddenAt: Date | null = null) => ({ id, dedupeKey, meta, hiddenAt });

describe("«Da fare» nella campanella", () => {
  it("una notifica per ogni cosa contata, niente per chi non fa numero", () => {
    const notices = todoNotices(
      todo({
        ready: [who("a", "Anna")],
        toReview: [{ ...who("b", "Bruno"), reason: "Foto da confermare" }],
        expiring: [{ ...who("c", "Carla"), what: "Foglio rosa", when: "20 gennaio", strong: false, date: "2027-01-20" }],
        notReady: [{ ...who("d", "Dario"), what: "Manca: foto e firma" }],
        sentBack: [{ ...who("e", "Elsa"), what: "Foto da rifare", since: "Ieri", canRevoke: false }],
      }),
    );
    expect(notices.map((n) => n.key)).toEqual(["go:a", "review:b", "expiry:c:Foglio rosa:2027-01-20"]);
  });

  it("la cosa già notificata non si ripete; se cambia solo il motivo si aggiorna la riga", () => {
    const open = [row("1", "review:a", { type: "review", reason: "Foto da confermare" })];
    expect(planTodoNotifications(open, todoNotices(review("Foto da confermare")))).toEqual({ create: [], resolve: [], remove: [], update: [] });
    const changed = planTodoNotifications(open, todoNotices(review("2 cose da confermare")));
    expect(changed.create).toEqual([]);
    expect(changed.update).toEqual([{ id: "1", meta: { type: "review", reason: "2 cose da confermare" } }]);
  });

  it("uscita da «Da fare» si risolve; nascosta con «Cancella tutte» non rinasce e poi sparisce", () => {
    const open = [row("1", "go:a"), row("2", "review:a", { type: "review", reason: "Foto da confermare" }, now)];
    const still = planTodoNotifications(open, todoNotices(review("Foto da confermare")));
    expect([still.create, still.resolve, still.remove]).toEqual([[], ["1"], []]);
    const done = planTodoNotifications(open, []);
    expect([done.resolve, done.remove]).toEqual([["1"], ["2"]]);
  });

  it("un documento rinnovato chiude la vecchia scadenza", () => {
    const next = todo({ expiring: [{ ...who("c", "Carla"), what: "Foglio rosa", when: "20 gennaio", strong: false, date: "2027-01-20" }] });
    const plan = planTodoNotifications([row("1", "expiry:c:Foglio rosa:2026-12-20")], todoNotices(next));
    expect(plan.resolve).toEqual(["1"]);
    expect(plan.create).toHaveLength(1);
  });

  it("parole: il via, da controllare, scadenze col giorno giusto", () => {
    expect(todoNoticeText("Anna", { type: "go" }, now)).toEqual({ title: "Anna aspetta il via", sub: "Il fascicolo è completo" });
    const expiry = (what: string, date: string) => todoNoticeText("Anna", { type: "expiry", what, date }, now);
    expect(expiry("Foglio rosa", "2027-01-20")).toEqual({ title: "Anna: foglio rosa in scadenza", sub: "Scade il 20 gennaio" });
    expect(expiry("Certificato medico", "2026-12-19").sub).toBe("Scade tra 9 giorni");
    expect(expiry("Carta d'identità", "2026-12-04")).toEqual({ title: "Anna: carta d'identità scaduta", sub: "Da rinnovare" });
  });

  it("più cose nuove insieme = una push sola; nessuna = nessuna push", () => {
    expect(todoPush([], now)).toBeNull();
    expect(todoPush([{ studentName: "Anna", meta: { type: "go" } }], now)).toEqual({ title: "Anna aspetta il via", body: "Il fascicolo è completo." });
    expect(todoPush([{ studentName: "Anna", meta: { type: "go" } }, { studentName: "Bruno", meta: { type: "go" } }], now)?.body).toBe("2 cose nuove da fare in Allievi.");
  });
});
