/** REG-882 piano 020 fase 1 — salvataggio dell'ultimo risultato delle letture (`lib/portale/coda/risultati.ts`). */
import { contaRighe, createRisultatiLetture, MAX_BYTE_RISULTATO, valoreSalvabile } from "@/lib/portale/coda/risultati";

const op = { id: "00000000-0000-0000-0000-0000abcd1234", companyId: "c1", natura: "lettura" as const, tipo: "pagamenti", chiave: "lettura|pagamenti|{}", parametri: { da: "2026-12-24", a: "2026-12-31" } };

function banco(attivo = true) {
  const chiamate: unknown[] = [];
  const log: string[] = [];
  const prisma = { portaleLettura: { upsert: async (a: unknown) => void chiamate.push(a), findFirst: async () => null, findMany: async () => [] } };
  const r = createRisultatiLetture(prisma, { attivo, log: (l) => void log.push(l), ora: () => new Date("2026-12-31T09:00:00Z") });
  return { r, chiamate, log };
}

describe("risultati delle letture", () => {
  it("salva con upsert per (companyId, chiave), le date come stringhe ISO; nel log solo tipo e numeri", async () => {
    const b = banco();
    expect(await b.r.salva(op, { richieste: [{ stato: "PAGATA", quando: new Date("2026-12-30T10:00:00Z") }], finestre: 1, pagineNonLette: 0 })).toBe("salvata");
    expect(b.chiamate).toEqual([
      {
        where: { companyId_chiave: { companyId: "c1", chiave: op.chiave } },
        create: expect.objectContaining({ companyId: "c1", chiave: op.chiave, tipo: "pagamenti", operazioneId: op.id }),
        update: expect.objectContaining({ tipo: "pagamenti", valore: { richieste: [{ stato: "PAGATA", quando: "2026-12-30T10:00:00.000Z" }], finestre: 1, pagineNonLette: 0 } }),
      },
    ]);
    expect(b.log).toEqual(["risultato di pagamenti abcd1234 salvato (1 righe)"]);
  });

  it("spento (PORTALE_APPLY_READING) = niente DB, una riga nel log", async () => {
    const b = banco(false);
    expect(await b.r.salva(op, [1, 2])).toBe("spento");
    expect(b.chiamate).toEqual([]);
    expect(b.log[0]).toMatch(/NON salvato \(PORTALE_APPLY_READING spento\)/);
  });

  it("scritture, valori vuoti o troppo grandi non si salvano", async () => {
    const b = banco();
    expect(await b.r.salva({ ...op, natura: "scrittura" }, [1])).toBe("saltata");
    expect(await b.r.salva(op, undefined)).toBe("saltata");
    expect(await b.r.salva(op, ["x".repeat(MAX_BYTE_RISULTATO)])).toBe("saltata");
    expect(b.chiamate).toEqual([]);
    expect(b.log.some((l) => /oltre il tetto/.test(l))).toBe(true);
  });

  it("contaRighe e valoreSalvabile", () => {
    expect(contaRighe([1, 2, 3])).toBe(3);
    expect(contaRighe({ richieste: [1] })).toBe(1);
    expect(contaRighe({ x: 1 })).toBeNull();
    const ciclo: Record<string, unknown> = {};
    ciclo.me = ciclo;
    expect(valoreSalvabile(ciclo)).toBeNull();
    expect(valoreSalvabile(null)).toEqual({ json: null, byte: 4 });
  });
});
