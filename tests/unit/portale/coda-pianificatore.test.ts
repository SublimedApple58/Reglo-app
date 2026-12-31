/** REG-882 piano 020 fase 3 — giro programmato delle letture (`lib/portale/coda/pianificatore.ts`). */
import { chiaveOperazione } from "@/lib/portale/coda/chiave";
import { LETTURE } from "@/lib/portale/coda/letture";
import { createPianificatore, fasciaCorrente, lettureDellaFascia, piuGiorni, romaOra, type VocePiano } from "@/lib/portale/coda/pianificatore";

function banco(ora: string, autoscuole = ["c1aaaaaa-0000", "c2bbbbbb-0000"]) {
  let t = new Date(ora);
  const accodate: [string, VocePiano][] = [];
  const chieste = new Map<string, Date>();
  const p = createPianificatore({
    autoscuole: async () => autoscuole,
    accoda: async (c, v) => {
      accodate.push([c, v]);
      chieste.set(`${c}|${chiaveOperazione({ natura: "lettura", tipo: v.tipo, parametri: v.parametri })}`, t);
      return { fusa: false };
    },
    giaChiesta: async (c, k, dopo) => {
      const q = chieste.get(`${c}|${k}`);
      return Boolean(q && q >= dopo);
    },
    ora: () => t,
  });
  return { p, accodate, vai: (iso: string) => void (t = new Date(iso)) };
}

describe("pianificatore delle letture", () => {
  it("ora di Roma, giorni e fasce (09:00 mattino, 14:00 pomeriggio, fuori orario dalle 19:30)", () => {
    expect(romaOra(new Date("2026-12-31T08:30:00Z"))).toEqual({ giorno: "2026-12-31", minuto: 9 * 60 + 30 });
    expect(piuGiorni("2026-12-28", 7)).toBe("2027-01-04");
    expect(piuGiorni("2027-01-03", -7)).toBe("2026-12-27");
    expect(fasciaCorrente(new Date("2026-12-31T07:59:00Z"))).toBeNull(); // 08:59 a Roma
    expect(fasciaCorrente(new Date("2026-12-31T08:00:00Z"))?.fascia.nome).toBe("mattino");
    expect(fasciaCorrente(new Date("2026-12-31T13:00:00Z"))?.fascia.nome).toBe("pomeriggio");
    expect(fasciaCorrente(new Date("2026-12-31T18:30:00Z"))).toBeNull(); // 19:30
    // Ora legale: 09:00 a Roma = 07:00 UTC.
    expect(fasciaCorrente(new Date("2027-07-01T07:00:00Z"))?.fascia.nome).toBe("mattino");
  });

  it("le voci sono letture vere con parametri validi e senza dati di persone", () => {
    for (const f of ["mattino", "pomeriggio"] as const) {
      for (const v of lettureDellaFascia(f, "2026-12-31")) {
        expect(Object.keys(LETTURE)).toContain(v.tipo);
        expect(() => LETTURE[v.tipo].prepara(v.parametri)).not.toThrow();
        expect(Object.keys(v.parametri).every((k) => ["tipoEsame", "da", "a", "statoCandidati"].includes(k))).toBe(true);
      }
    }
    expect(lettureDellaFascia("mattino", "2026-12-31")).toHaveLength(8);
    expect(lettureDellaFascia("pomeriggio", "2026-12-31").map((v) => v.tipo)).toEqual(["sedute", "sedute", "situazione-candidati"]);
  });

  it("una volta per fascia e per autoscuola; il pomeriggio rifà solo sedute e DA PRENOTARE; fuori orario niente", async () => {
    const b = banco("2026-12-31T08:05:00Z");
    expect(await b.p.passa()).toEqual({ fascia: "mattino", accodate: 16, gia: 0 });
    b.vai("2026-12-31T09:00:00Z");
    expect(await b.p.passa()).toEqual({ fascia: "mattino", accodate: 0, gia: 16 });
    b.vai("2026-12-31T13:10:00Z");
    expect(await b.p.passa()).toEqual({ fascia: "pomeriggio", accodate: 6, gia: 0 });
    b.vai("2026-12-31T18:45:00Z");
    expect(await b.p.passa()).toEqual({ fascia: null, accodate: 0, gia: 0 });
    // Giorno dopo: date nuove = chiavi nuove.
    b.vai("2027-01-01T08:01:00Z");
    expect((await b.p.passa()).accodate).toBe(16);
    expect(b.accodate.filter(([c]) => c === "c1aaaaaa-0000").length).toBe(8 + 3 + 8);
  });
});
