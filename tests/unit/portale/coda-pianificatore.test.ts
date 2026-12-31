/** REG-882 piano 020 fase 3 — giro programmato delle letture (`lib/portale/coda/pianificatore.ts`). */
import { chiaveOperazione } from "@/lib/portale/coda/chiave";
import { LETTURE } from "@/lib/portale/coda/letture";
import { createPianificatore, fasciaCorrente, finestraPratiche, lettureDellaFascia, piuGiorni, romaOra, scegliPratiche, type VocePiano } from "@/lib/portale/coda/pianificatore";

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
    expect(lettureDellaFascia("mattino", "2026-12-31")).toHaveLength(10);
    expect(lettureDellaFascia("pomeriggio", "2026-12-31").map((v) => v.tipo)).toEqual(["sedute", "sedute", "situazione-candidati"]);
  });

  it("una volta per fascia e per autoscuola; il pomeriggio rifà solo sedute e DA PRENOTARE; fuori orario niente", async () => {
    const b = banco("2026-12-31T08:05:00Z");
    expect(await b.p.passa()).toEqual({ fascia: "mattino", accodate: 20, gia: 0, pratiche: 0 });
    b.vai("2026-12-31T09:00:00Z");
    expect(await b.p.passa()).toEqual({ fascia: "mattino", accodate: 0, gia: 20, pratiche: 0 });
    b.vai("2026-12-31T13:10:00Z");
    expect(await b.p.passa()).toEqual({ fascia: "pomeriggio", accodate: 6, gia: 0, pratiche: 0 });
    b.vai("2026-12-31T18:45:00Z");
    expect(await b.p.passa()).toEqual({ fascia: null, accodate: 0, gia: 0, pratiche: 0 });
    // Giorno dopo: date nuove = chiavi nuove.
    b.vai("2027-01-01T08:01:00Z");
    expect((await b.p.passa()).accodate).toBe(20);
    expect(b.accodate.filter(([c]) => c === "c1aaaaaa-0000").length).toBe(10 + 3 + 10);
  });
});

/** Piano 022 fase 2 — pratiche con esame o scadenza del foglio rosa entro 14 giorni, max 10 al giorno. */
describe("giro delle pratiche vicine", () => {
  const giorno = "2027-01-04";
  const g = (d: string) => new Date(`${d}T00:00:00Z`);
  const riga = (id: string, o: Partial<{ teoria: string; guida: string; rosa: string; marca: string | null }>) => ({
    id,
    marcaOperativa: o.marca === undefined ? "MO1" : o.marca,
    theoryExamAt: o.teoria ? g(o.teoria) : null,
    drivingExamAt: o.guida ? g(o.guida) : null,
    pinkSheetExpiresAt: o.rosa ? g(o.rosa) : null,
  });

  it("finestra: da oggi a 14 giorni compresi; senza Marca o fuori finestra resta fuori; la più vicina prima", () => {
    const f = finestraPratiche(giorno);
    expect(f.da.toISOString()).toBe("2027-01-04T00:00:00.000Z");
    expect(f.a.toISOString()).toBe("2027-01-19T00:00:00.000Z");
    const ids = scegliPratiche(
      [
        riga("a", { guida: "2027-01-18" }),
        riga("b", { rosa: "2027-01-05", teoria: "2027-03-01" }),
        riga("c", { teoria: "2027-01-03" }),
        riga("d", { guida: "2027-01-19" }),
        riga("e", { teoria: "2027-01-06", marca: null }),
        riga("f", { teoria: "2027-01-06", marca: "  " }),
        riga("g", { teoria: "2027-01-10" }),
      ],
      f,
    );
    expect(ids).toEqual(["b", "g", "a"]);
  });

  function bancoPratiche(o: { vicine: string[]; giaOggi?: number; ora?: string }) {
    let t = new Date(o.ora ?? "2027-01-04T08:10:00Z");
    const accodate: VocePiano[] = [];
    const chieste = new Map<string, Date>();
    let automatiche = o.giaOggi ?? 0;
    const p = createPianificatore({
      autoscuole: async () => ["c1aaaaaa-0000"],
      accoda: async (_c, v) => {
        const k = chiaveOperazione({ natura: "lettura", tipo: v.tipo, parametri: v.parametri });
        chieste.set(k, t);
        accodate.push(v);
        if (v.tipo === "pratica") automatiche++;
        return { fusa: false };
      },
      giaChiesta: async (_c, k, dopo) => {
        const q = chieste.get(k);
        return Boolean(q && q >= dopo);
      },
      praticheVicine: async () => o.vicine,
      praticheAutomatiche: async () => automatiche,
      ora: () => t,
    });
    const pratiche = () => accodate.filter((v) => v.tipo === "pratica").map((v) => v.parametri.caseId);
    return { p, pratiche, chieste, vai: (iso: string) => void (t = new Date(iso)) };
  }

  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${String(i).padStart(2, "0")}`);

  it("al massimo 10 al giorno, solo l'id della pratica nei parametri, e nel pomeriggio non si rilegge", async () => {
    const b = bancoPratiche({ vicine: ids(14) });
    const r = await b.p.passa();
    expect(r.pratiche).toBe(10);
    expect(b.pratiche()).toEqual(ids(10));
    await b.p.passa();
    b.vai("2027-01-04T14:00:00Z");
    expect((await b.p.passa()).pratiche).toBe(0);
    expect(b.pratiche()).toHaveLength(10);
  });

  it("le automatiche già accodate oggi contano; quelle lette oggi a richiesta si saltano senza consumare il tetto", async () => {
    const b = bancoPratiche({ vicine: ids(14), giaOggi: 7 });
    b.chieste.set(chiaveOperazione({ natura: "lettura", tipo: "pratica", parametri: { caseId: "p00" } }), new Date("2027-01-04T08:05:00Z"));
    await b.p.passa();
    expect(b.pratiche()).toEqual(["p01", "p02", "p03"]);
  });

  it("il giorno dopo si ricomincia; prima delle 09:00 e dopo le 19:30 niente", async () => {
    const b = bancoPratiche({ vicine: ids(3), ora: "2027-01-04T07:30:00Z" });
    expect((await b.p.passa()).pratiche).toBe(0);
    b.vai("2027-01-04T18:45:00Z");
    expect((await b.p.passa()).pratiche).toBe(0);
    b.vai("2027-01-05T08:01:00Z");
    expect((await b.p.passa()).pratiche).toBe(3);
  });
});
