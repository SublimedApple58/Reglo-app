import { pendingOf } from "@/components/students-v2/model";
import type { FascicoloTodo } from "@/lib/autoscuole/fascicolo/todo";

const person = (studentId: string) => ({ studentId, name: studentId, firstName: studentId, lastName: "" });
const redo = (id: string, what: string, since: string) => ({ ...person(id), what, since, canRevoke: false });
const todo = (over: Partial<FascicoloTodo>): FascicoloTodo => ({ count: 0, ready: [], notReady: [], toReview: [], expiring: [], sentBack: [], ...over });

describe("«In sospeso» in «Da fare»", () => {
  it("una riga per allievo: la voce da rifare vince su ciò che manca", () => {
    const rows = pendingOf(
      todo({
        sentBack: [redo("a", "Foto da rifare: il viso non si vede bene. Grazie.", "Da 3 giorni")],
        notReady: [
          { ...person("a"), what: "Manca: contratto e privacy" },
          { ...person("b"), what: "Manca: certificato medico" },
        ],
      }),
    );
    expect(rows.map((r) => [r.studentId, r.why])).toEqual([
      ["a", "Foto da rifare · da 3 giorni"],
      ["b", "Manca: certificato medico"],
    ]);
  });

  it("più voci da rifare: una riga sola, dalla richiesta più vecchia", () => {
    const rows = pendingOf(todo({ sentBack: [redo("a", "Foto da rifare.", "Da 5 giorni"), redo("a", "Contratto da rifare.", "Oggi")] }));
    expect(rows.map((r) => r.why)).toEqual(["2 voci da rifare · da 5 giorni"]);
  });

  it("chi ha qualcosa da confermare resta fra i fascicoli da approvare", () => {
    expect(pendingOf(todo({ sentBack: [redo("a", "Foto da rifare.", "Ieri")], toReview: [{ ...person("a"), reason: "Certificato medico da confermare" }] }))).toEqual([]);
  });
});
