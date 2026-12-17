/**
 * REG-978 piano 006, fase 3 — la modifica delle lezioni di Reglo da Aula.
 * Solo il titolare (anche titolare-istruttore) con Aula accesa; il modulo
 * Teoria non serve. L'istruttore entra in Aula ma non scrive: la pagina non
 * gli mostra «Modifica», e se chiama l'azione a mano il server rifiuta.
 */

const membership = { companyId: "c1", userId: "u1", autoscuolaRole: "OWNER" as string };
let limits: Record<string, unknown> | null = { aulaEnabled: true };

jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => (e instanceof Error ? e.message : String(e)) }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({
    membership,
    company: {
      name: "Autoscuola",
      services: [{ serviceKey: "AUTOSCUOLE", status: "ACTIVE", limits }],
    },
  })),
}));

const saveTheoryLesson = jest.fn(async () => ({ id: "copy1" }));
const restoreTheoryLesson = jest.fn(async () => ({ restored: true }));
const keepTheoryLesson = jest.fn(async () => ({ kept: true }));
jest.mock("@/lib/autoscuole/quiz-theory-company", () => ({
  saveTheoryLesson: (...a: unknown[]) => saveTheoryLesson(...(a as [])),
  restoreTheoryLesson: (...a: unknown[]) => restoreTheoryLesson(...(a as [])),
  keepTheoryLesson: (...a: unknown[]) => keepTheoryLesson(...(a as [])),
}));

import {
  keepAulaTheoryLesson,
  restoreAulaTheoryLesson,
  saveAulaTheoryLesson,
} from "@/lib/actions/aula-theory.actions";

const blocks = [{ type: "text", text: "Ciao" }];

beforeEach(() => {
  membership.autoscuolaRole = "OWNER";
  limits = { aulaEnabled: true };
});

describe("modifica delle lezioni da Aula", () => {
  it("il titolare salva la sua versione: copia sulla sua autoscuola, a suo nome", async () => {
    const res = await saveAulaTheoryLesson({ topicId: "t1", blocks });
    expect(res).toEqual({ success: true, data: { id: "copy1" } });
    expect(saveTheoryLesson).toHaveBeenCalledWith("c1", "u1", { topicId: "t1", blocks });
  });

  it("il titolare-istruttore può modificare", async () => {
    membership.autoscuolaRole = "INSTRUCTOR_OWNER";
    expect((await saveAulaTheoryLesson({ topicId: "t1", blocks })).success).toBe(true);
  });

  it("ripristina l'originale e «tieni la mia» passano dalla sua autoscuola", async () => {
    expect((await restoreAulaTheoryLesson({ topicId: "t1" })).success).toBe(true);
    expect(restoreTheoryLesson).toHaveBeenCalledWith("c1", { topicId: "t1" });
    expect((await keepAulaTheoryLesson({ topicId: "t1" })).success).toBe(true);
    expect(keepTheoryLesson).toHaveBeenCalledWith("c1", { topicId: "t1" });
  });

  it("l'istruttore non scrive niente", async () => {
    membership.autoscuolaRole = "INSTRUCTOR";
    for (const res of [
      await saveAulaTheoryLesson({ topicId: "t1", blocks }),
      await restoreAulaTheoryLesson({ topicId: "t1" }),
      await keepAulaTheoryLesson({ topicId: "t1" }),
    ]) {
      expect(res).toEqual({ success: false, message: "FORBIDDEN" });
    }
    expect(saveTheoryLesson).not.toHaveBeenCalled();
    expect(restoreTheoryLesson).not.toHaveBeenCalled();
    expect(keepTheoryLesson).not.toHaveBeenCalled();
  });

  it("l'allievo non scrive niente", async () => {
    membership.autoscuolaRole = "STUDENT";
    expect(await saveAulaTheoryLesson({ topicId: "t1", blocks })).toEqual({ success: false, message: "FORBIDDEN" });
    expect(saveTheoryLesson).not.toHaveBeenCalled();
  });

  it("con Aula spenta non si scrive, anche da titolare", async () => {
    limits = { aulaEnabled: false };
    expect(await saveAulaTheoryLesson({ topicId: "t1", blocks })).toEqual({
      success: false,
      message: "AULA_NOT_ENABLED",
    });
    expect(saveTheoryLesson).not.toHaveBeenCalled();
  });

  it("il modulo Teoria non serve: basta Aula", async () => {
    limits = { aulaEnabled: true, theoryEnabled: false };
    expect((await saveAulaTheoryLesson({ topicId: "t1", blocks })).success).toBe(true);
  });

  it("gli errori della copia arrivano come messaggio, non come eccezione", async () => {
    saveTheoryLesson.mockRejectedValueOnce(new Error("Immagine non valida."));
    expect(await saveAulaTheoryLesson({ topicId: "t1", blocks })).toEqual({
      success: false,
      message: "Immagine non valida.",
    });
  });
});
