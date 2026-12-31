import { applicaPratica, dataPortale, prismaDatiPratica, type ValorePratica } from "@/lib/portale/coda/pratica";

const ID = "11111111-2222-4333-8444-555555555555";
const VAL: ValorePratica = {
  trovata: true,
  statoRichiesta: "ATTIVO",
  foglioRosa: { codice: "FR1", emissione: "10/11/2026", scadenza: "10/11/2027" },
  prenotazione: { stato: "APPROVATA", prenotabile: false },
  esercitazioni: 0,
};
const finto = (row: unknown = null, count = 1) => {
  const chiamate: unknown[] = [];
  return {
    chiamate,
    autoscuolaCase: {
      findFirst: async (a: unknown) => (chiamate.push(["find", a]), row as never),
      updateMany: async (a: unknown) => (chiamate.push(["update", a]), { count }),
    },
  };
};

describe("lettura per pratica (piano 022)", () => {
  it("date del Portale gg/mm/aaaa", () => {
    expect(dataPortale("10/11/2026")?.toISOString()).toBe("2026-11-10T00:00:00.000Z");
    expect(dataPortale("2026-11-10")).toBeNull();
    expect(dataPortale(null)).toBeNull();
  });

  it("applica stato, foglio rosa e lastSyncedAt, solo nell'autoscuola, mai le date d'esame", async () => {
    const p = finto();
    const lettoAt = new Date("2026-12-31T10:00:00Z");
    expect(await applicaPratica(p as never, { companyId: "c1", caseId: ID, valore: VAL, lettoAt, attivo: true })).toBe("applicata");
    expect(p.chiamate).toEqual([
      [
        "update",
        {
          where: { id: ID, companyId: "c1" },
          data: {
            lastSyncedAt: lettoAt,
            ministryStatus: "ATTIVO",
            pinkSheetStatino: "FR1",
            pinkSheetIssuedAt: new Date("2026-11-10T00:00:00Z"),
            pinkSheetExpiresAt: new Date("2027-11-10T00:00:00Z"),
          },
        },
      ],
    ]);
  });

  it("spento senza PORTALE_APPLY_READING, saltata se non trovata o di un'altra autoscuola", async () => {
    const p = finto();
    const o = { companyId: "c1", caseId: ID, valore: VAL, lettoAt: new Date(), attivo: false };
    expect(await applicaPratica(p as never, o)).toBe("spento");
    expect(await applicaPratica(p as never, { ...o, attivo: true, valore: { ...VAL, trovata: false } })).toBe("saltata");
    expect(p.chiamate).toEqual([]);
    expect(await applicaPratica(finto(null, 0) as never, { ...o, attivo: true })).toBe("saltata");
  });

  it("dati dal DB solo dentro l'autoscuola; id non valido = nessuna query", async () => {
    const p = finto({ marcaOperativa: " 99XX1 ", student: { lastName: "Rossi" } });
    expect(await prismaDatiPratica(p as never)("c1", ID)).toEqual({ marcaOperativa: "99XX1", cognome: "Rossi" });
    expect(p.chiamate[0]).toEqual(["find", expect.objectContaining({ where: { id: ID, companyId: "c1" } })]);
    expect(await prismaDatiPratica(p as never)("c1", "x")).toBeNull();
    expect(p.chiamate).toHaveLength(1);
    expect(await prismaDatiPratica(finto({ marcaOperativa: "", student: null }) as never)("c1", ID)).toEqual({ marcaOperativa: null, cognome: "" });
  });
});

import { attesaRicerca } from "@/lib/portale/reader";

describe("pausa fra due ricerche sul vero (Tiziano, 31/12)", () => {
  it("almeno 60 s dall'ultima ricerca più un margine fino a 15 s; la prima non aspetta", () => {
    expect(attesaRicerca(null, 1_000)).toBe(0);
    expect(attesaRicerca(0, 25_000, 0)).toBe(35_000);
    expect(attesaRicerca(0, 25_000, 0.999)).toBe(49_985);
    expect(attesaRicerca(0, 90_000, 0.5)).toBe(0);
  });
});
