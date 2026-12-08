/**
 * REG-847 — la pratica (`AutoscuolaCase`) riattivata: una per percorso patente.
 */
jest.mock("@/db/prisma", () => ({ prisma: {} }));

import {
  CASE_STATUSES,
  closeCaseForPath,
  ensureCaseForPath,
  isCaseStatus,
  isOpenCaseStatus,
  pickCurrentCase,
} from "@/lib/autoscuole/cases";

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

describe("pickCurrentCase", () => {
  const old = { id: "old", status: "closed", licensePathId: "p1", createdAt: d("2026-01-01"), updatedAt: d("2026-02-01") };
  const cur = { id: "cur", status: "incomplete", licensePathId: "p2", createdAt: d("2026-03-01"), updatedAt: d("2026-03-01") };
  const orphan = { id: "orf", status: "incomplete", licensePathId: null, createdAt: d("2025-01-01"), updatedAt: d("2026-06-01") };

  it("preferisce la pratica del percorso aperto", () => {
    expect(pickCurrentCase([old, cur, orphan], "p2")?.id).toBe("cur");
  });

  it("senza percorso aperto: la pratica aperta aggiornata per ultima", () => {
    expect(pickCurrentCase([old, cur, orphan], null)?.id).toBe("orf");
  });

  it("tutte chiuse: la piu' recente; nessuna: null", () => {
    expect(pickCurrentCase([old], null)?.id).toBe("old");
    expect(pickCurrentCase([], "p1")).toBeNull();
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
      expect.objectContaining({ where: { id: "orf" }, data: { licensePathId: "p1", category: "B" } }),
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
