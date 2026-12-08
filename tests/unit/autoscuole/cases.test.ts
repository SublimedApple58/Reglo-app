/**
 * REG-847 — la pratica (`AutoscuolaCase`) riattivata: una per percorso patente.
 */
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({})),
}));

import {
  CASE_STATUSES,
  closeCaseForPath,
  ensureCaseForPath,
  isCaseStatus,
  isOpenCaseStatus,
  pickActiveCase,
  pickCurrentCase,
  syncCaseWithPath,
} from "@/lib/autoscuole/cases";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";

const d = (iso: string) => new Date(iso);

describe("stati della pratica", () => {
  it("ha gli stati del 002 §8.2 nell'ordine del flusso", () => {
    expect(CASE_STATUSES).toEqual([
      "incomplete",
      "ready",
      "sending",
      "sent",
      "to_fix",
      "payment_retry",
      "blocked",
      "pink_sheet",
      "closed",
    ]);
    expect(isCaseStatus("iscritto")).toBe(false);
    expect(isCaseStatus("to_fix")).toBe(true);
  });

  it("solo closed (e le parole storiche di chiusura) chiudono la pratica", () => {
    for (const s of CASE_STATUSES) expect(isOpenCaseStatus(s)).toBe(s !== "closed");
    expect(isOpenCaseStatus("Annullata")).toBe(false);
    expect(isOpenCaseStatus(null)).toBe(true);
  });
});

describe("scelta della pratica", () => {
  const old = { id: "old", status: "closed", licensePathId: "p1", createdAt: d("2026-01-01"), updatedAt: d("2026-02-01") };
  const cur = { id: "cur", status: "incomplete", licensePathId: "p2", createdAt: d("2026-03-01"), updatedAt: d("2026-03-01") };

  it("con il modulo acceso preferisce la pratica del percorso aperto", () => {
    const orphan = { id: "orf", status: "iscritto", licensePathId: null, createdAt: d("2026-05-01"), updatedAt: d("2026-06-01") };
    expect(pickCurrentCase([old, cur, orphan], "p2")?.id).toBe("cur");
    expect(pickActiveCase([old, cur, orphan], "p2")?.id).toBe("cur");
    // pratica del percorso chiusa = nessuna pratica attiva
    expect(pickActiveCase([{ ...cur, status: "closed" }, orphan], "p2")).toBeNull();
  });

  it("senza pratiche collegate (modulo spento) da' la stessa riga di prima di REG-847", () => {
    // Le regole storiche: date = creata per ultima; attiva = aperta aggiornata per ultima.
    const a = { id: "a", status: "iscritto", licensePathId: null, createdAt: d("2025-01-01"), updatedAt: d("2026-06-01") };
    const b = { id: "b", status: "iscritto", licensePathId: null, createdAt: d("2025-05-01"), updatedAt: d("2025-05-01") };
    const c = { id: "c", status: "annullata", licensePathId: null, createdAt: d("2025-09-01"), updatedAt: d("2026-09-01") };
    expect(pickCurrentCase([a, b, c], "p-qualsiasi")?.id).toBe("c");
    expect(pickActiveCase([a, b, c], "p-qualsiasi")?.id).toBe("a");
    expect(pickCurrentCase([], null)).toBeNull();
    expect(pickActiveCase([c], null)).toBeNull();
  });
});

describe("modulo «Gestionale»", () => {
  it("acceso solo con limits.gestionaleEnabled === true", () => {
    expect(isGestionaleEnabledInLimits({ gestionaleEnabled: true })).toBe(true);
    expect(isGestionaleEnabledInLimits({ gestionaleEnabled: "true" })).toBe(false);
    expect(isGestionaleEnabledInLimits({})).toBe(false);
    expect(isGestionaleEnabledInLimits(null)).toBe(false);
  });

  it("spento: syncCaseWithPath non tocca le pratiche", async () => {
    const autoscuolaCase = { findUnique: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn() };
    const path = { id: "p1", companyId: "c1", studentId: "s1", licenseCategory: "B", status: "active" };
    await syncCaseWithPath({ autoscuolaCase } as never, path);
    await syncCaseWithPath({ autoscuolaCase } as never, path, { isGestionaleEnabled: async () => false });
    for (const fn of Object.values(autoscuolaCase)) expect(fn).not.toHaveBeenCalled();
  });

  it("acceso: percorso aperto → pratica; percorso chiuso → pratica chiusa", async () => {
    const autoscuolaCase = {
      findUnique: jest.fn(async () => ({ id: "x", status: "incomplete" })),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(async () => ({ count: 1 })),
    };
    const on = { isGestionaleEnabled: async () => true };
    const path = { id: "p1", companyId: "c1", studentId: "s1", licenseCategory: "A2", status: "active" };
    await syncCaseWithPath({ autoscuolaCase } as never, path, on);
    expect(autoscuolaCase.updateMany).toHaveBeenLastCalledWith({ where: { licensePathId: "p1" }, data: { category: "A2" } });
    await syncCaseWithPath({ autoscuolaCase } as never, { ...path, status: "obtained" }, on);
    expect(autoscuolaCase.updateMany).toHaveBeenLastCalledWith({
      where: { licensePathId: "p1", status: { not: "closed" } },
      data: { status: "closed" },
    });
  });
});

describe("ensureCaseForPath", () => {
  const path = { id: "p1", companyId: "c1", studentId: "s1", licenseCategory: "B", status: "active" };

  const makeTx = (over: Partial<Record<string, jest.Mock>> = {}) => {
    const autoscuolaCase = {
      findUnique: jest.fn(async () => null),
      findFirst: jest.fn(async () => null),
      update: jest.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, status: "incomplete" })),
      create: jest.fn(async ({ data }: { data: { status: string } }) => ({ id: "new", status: data.status })),
      updateMany: jest.fn(async () => ({ count: 1 })),
      ...over,
    };
    return { tx: { autoscuolaCase } as never, autoscuolaCase };
  };

  it("se il percorso ha gia' la pratica non crea niente", async () => {
    const { tx, autoscuolaCase } = makeTx({ findUnique: jest.fn(async () => ({ id: "x", status: "ready" })) });
    await expect(ensureCaseForPath(tx, path)).resolves.toEqual({ id: "x", status: "ready" });
    expect(autoscuolaCase.create).not.toHaveBeenCalled();
    expect(autoscuolaCase.update).not.toHaveBeenCalled();
  });

  it("un percorso aperto si prende la pratica scollegata dell'allievo", async () => {
    const { tx, autoscuolaCase } = makeTx({ findFirst: jest.fn(async () => ({ id: "orf" })) });
    await ensureCaseForPath(tx, path);
    expect(autoscuolaCase.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "orf" },
        data: { licensePathId: "p1", category: "B", status: "incomplete" },
      }),
    );
    expect(autoscuolaCase.create).not.toHaveBeenCalled();
  });

  it("altrimenti la crea: incomplete se il percorso e' aperto, closed se no", async () => {
    const open = makeTx();
    await expect(ensureCaseForPath(open.tx, path)).resolves.toEqual({ id: "new", status: "incomplete" });
    expect(open.autoscuolaCase.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { companyId: "c1", studentId: "s1", licensePathId: "p1", category: "B", status: "incomplete" },
      }),
    );

    const closed = makeTx();
    await ensureCaseForPath(closed.tx, { ...path, status: "obtained" });
    // un percorso chiuso non "ruba" pratiche scollegate
    expect(closed.autoscuolaCase.findFirst).not.toHaveBeenCalled();
    expect(closed.autoscuolaCase.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "closed" }) }),
    );
  });

  it("closeCaseForPath chiude solo la pratica di quel percorso", async () => {
    const { tx, autoscuolaCase } = makeTx();
    await closeCaseForPath(tx, "p1");
    expect(autoscuolaCase.updateMany).toHaveBeenCalledWith({
      where: { licensePathId: "p1", status: { not: "closed" } },
      data: { status: "closed" },
    });
  });
});
