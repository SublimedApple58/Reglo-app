/**
 * REG-882 — interruttore generale della coda (piano 018, fase 4). Esecutore + registro in memoria, tempo
 * finto, nessun Portale: `esegui` risponde per autoscuola da una lista di esiti.
 */
import { createEsecutore, type EsitoTentativo } from "@/lib/portale/coda/esecutore";
import { durataPausa, memoryInterruttore, pausaAMano, riapriAMano, valutaFinestra } from "@/lib/portale/coda/interruttore";
import { memoryCodaRepo, type Operazione } from "@/lib/portale/coda/repo";

const MIN = 60_000;
const INIZIO = new Date("2026-12-29T10:00:00+01:00");
const ko = (codice: string): EsitoTentativo => ({ ok: false, codice, errore: codice } as EsitoTentativo);

function banco(o: { ritmoMs?: number } = {}) {
  const repo = memoryCodaRepo();
  const sw = memoryInterruttore();
  let t = INIZIO.getTime();
  const esiti = new Map<string, EsitoTentativo[]>();
  const chiamate: Operazione[] = [];
  const e = createEsecutore({
    repo,
    interruttore: sw,
    esegui: async (op) => {
      chiamate.push(op);
      return esiti.get(op.companyId)?.shift() ?? { ok: true, valore: null };
    },
    scrittore: {
      hashAttuale: async () => "h1",
      invia: async (op) => (chiamate.push(op), { esito: "inviata", valore: null }),
      verifica: async () => ({ esito: "non-fatta" }),
    },
    credenzialiAggiornateAt: async () => null,
    ritmoMs: o.ritmoMs ?? 0,
    now: () => new Date(t),
    rnd: () => 0.5,
  });
  const da = (c: string, ...x: EsitoTentativo[]) => void esiti.set(c, [...(esiti.get(c) ?? []), ...x]);
  return {
    e,
    repo,
    sw,
    da,
    chiamate,
    avanti: (ms: number) => void (t += ms),
    ora: () => new Date(t),
    accoda: (c: string, tipo = "sedute", urgente = false) => e.accoda({ companyId: c, natura: "lettura", tipo, parametri: { tipoEsame: "GUIDA" }, urgente }),
  };
}

describe("finestra di 15 minuti", () => {
  const at = (m: number) => new Date(INIZIO.getTime() + m * MIN);
  it("scatta solo se TUTTE le attive (≥ 2) hanno l'ultimo tentativo in A/B", () => {
    expect(valutaFinestra([{ companyId: "c1", at: at(0), famiglia: "A" }], at(1)).scatta).toBe(false); // una sola
    expect(valutaFinestra([{ companyId: "c1", at: at(0), famiglia: "A" }, { companyId: "c2", at: at(1), famiglia: "B" }], at(2)).scatta).toBe(true);
    expect(valutaFinestra([{ companyId: "c1", at: at(0), famiglia: "A" }, { companyId: "c2", at: at(1), famiglia: null }], at(2)).scatta).toBe(false);
    expect(valutaFinestra([{ companyId: "c1", at: at(0), famiglia: "A" }, { companyId: "c2", at: at(1), famiglia: "C" }], at(2)).scatta).toBe(false); // C = account
    // Conta l'ultimo tentativo: c2 si è ripresa.
    expect(valutaFinestra([{ companyId: "c1", at: at(0), famiglia: "A" }, { companyId: "c2", at: at(1), famiglia: "A" }, { companyId: "c2", at: at(2), famiglia: null }], at(3)).scatta).toBe(false);
    // Fuori finestra non conta.
    expect(valutaFinestra([{ companyId: "c1", at: at(0), famiglia: "A" }, { companyId: "c2", at: at(20), famiglia: "A" }], at(21)).scatta).toBe(false);
  });
  it("pausa 15 min che raddoppia, fino a 60", () => {
    expect([1, 2, 3, 4, 5].map((n) => durataPausa(n) / MIN)).toEqual([15, 30, 60, 60, 60]);
  });
});

describe("interruttore nell'esecutore", () => {
  it("una sola autoscuola in errore → si ferma solo lei, niente pausa", async () => {
    const b = banco();
    await b.accoda("c1");
    await b.accoda("c2");
    b.da("c1", ko("sistema"));
    await b.e.giro();
    expect(b.sw.stato().stato).toBe("chiuso");
  });

  it("tutte (2) in errore del Portale → pausa per tutti 15 min: nessun tentativo, scritture comprese; il «riproviamo alle» va a fine pausa", async () => {
    const b = banco();
    const { op: o1 } = await b.accoda("c1");
    const { op: o2 } = await b.accoda("c2");
    b.da("c1", ko("portale-non-disponibile"));
    b.da("c2", ko("blocco"));
    await b.e.giro();
    const s = b.sw.stato();
    expect([s.stato, s.manuale, s.colpite.sort()]).toEqual(["pausa", false, ["c1", "c2"]]);
    expect(s.finoA).toEqual(new Date(INIZIO.getTime() + 15 * MIN));
    for (const id of [o1.id, o2.id]) expect((await b.repo.trova(id))!.prossimoTentativo!.getTime()).toBeGreaterThanOrEqual(s.finoA!.getTime());

    await b.e.accoda({ companyId: "c3", natura: "scrittura", tipo: "exam_request", studentId: "s1", dataHash: "h1" });
    const prima = b.chiamate.length;
    b.avanti(10 * MIN);
    const r = await b.e.giro();
    expect(r.interruttore).toBe("pausa");
    expect(b.chiamate.length).toBe(prima); // niente per nessuno, nemmeno l'invio di c3
  });

  it("fine pausa: UNA prova leggera su una sola autoscuola; riuscita → riapertura graduale (una ogni 2 min, urgenti prima), poi chiuso", async () => {
    const b = banco();
    await b.accoda("c1");
    await b.accoda("c2");
    b.da("c1", ko("sistema"));
    b.da("c2", ko("sistema"));
    await b.e.giro();
    await b.accoda("c3", "servizi", true); // urgente, non colpita
    b.avanti(15 * MIN);
    const prima = b.chiamate.length;
    await b.e.giro();
    const prove = b.chiamate.slice(prima).filter((c) => c.id.startsWith("prova-"));
    expect(prove.map((p) => p.tipo)).toEqual(["servizi"]);
    const s = b.sw.stato();
    expect(s.stato).toBe("riapertura");
    expect(s.riaperte).toEqual([prove[0].companyId]);
    // Nel giro della prova lavora solo l'autoscuola provata (ritmo 0 nel banco).
    expect(new Set(b.chiamate.slice(prima).map((c) => c.companyId))).toEqual(new Set([prove[0].companyId]));

    b.avanti(2 * MIN);
    await b.e.giro();
    expect(b.sw.stato().riaperte).toContain("c3"); // l'urgente prima dell'altra colpita
    b.avanti(2 * MIN);
    await b.e.giro();
    b.avanti(2 * MIN);
    await b.e.giro();
    expect(b.sw.stato().stato).toBe("chiuso");
  });

  it("la prova rispetta i 5 min dell'autoscuola, anche per l'operazione dopo", async () => {
    const b = banco({ ritmoMs: 5 * MIN });
    await b.accoda("c1");
    await b.accoda("c2");
    b.da("c1", ko("sistema"));
    b.da("c2", ko("sistema"));
    await b.e.giro();
    b.avanti(15 * MIN);
    const prima = b.chiamate.length;
    await b.e.giro();
    expect(b.chiamate.length - prima).toBe(1); // solo la prova: l'operazione di quell'autoscuola aspetta 5 min
  });

  it("prova non riuscita (A/B) → pausa doppia, a turno l'altra autoscuola; problema del solo account (C) → nessuna pausa in più, si prova l'altra", async () => {
    const b = banco();
    await b.accoda("c1");
    await b.accoda("c2");
    b.da("c1", ko("sistema"), ko("sistema"), ko("credenziali"));
    b.da("c2", ko("sistema"), ko("sistema"));
    await b.e.giro();
    const colpite = b.sw.stato().colpite;
    b.avanti(15 * MIN);
    await b.e.giro(); // prova su colpite[0]: sistema
    expect(b.sw.stato().stato).toBe("pausa");
    expect(b.sw.stato().finoA).toEqual(new Date(b.ora().getTime() + 30 * MIN));
    b.avanti(30 * MIN);
    await b.e.giro(); // prova su colpite[1]: sistema → 60 min
    expect(b.sw.stato().finoA).toEqual(new Date(b.ora().getTime() + 60 * MIN));
    let provate = b.chiamate.filter((c) => c.id.startsWith("prova-")).map((c) => c.companyId);
    expect(provate).toEqual([colpite[0], colpite[1]]);
    // Terza prova su c1: credenziali (C) → resta in pausa, stessa fine… e al giro dopo si prova c2.
    b.avanti(60 * MIN);
    const fino = b.sw.stato().pauseDiFila;
    await b.e.giro();
    expect([b.sw.stato().stato, b.sw.stato().pauseDiFila]).toEqual(["pausa", fino]);
    await b.e.giro(); // c2 risponde bene → riapertura
    provate = b.chiamate.filter((c) => c.id.startsWith("prova-")).map((c) => c.companyId);
    expect(provate.slice(2)).toEqual([colpite[0], colpite[1]]);
    expect(b.sw.stato().stato).toBe("riapertura");
  });

  it("ricaduta entro un'ora dalla riapertura → pausa doppia", async () => {
    const b = banco();
    await b.accoda("c1");
    await b.accoda("c2");
    b.da("c1", ko("sistema"));
    b.da("c2", ko("sistema"));
    await b.e.giro();
    b.avanti(15 * MIN);
    await b.e.giro(); // prova ok, riapertura
    for (let i = 0; i < 3; i++) {
      b.avanti(2 * MIN);
      await b.e.giro();
    }
    expect(b.sw.stato().stato).toBe("chiuso");
    await b.accoda("c1", "servizi");
    await b.accoda("c2", "servizi");
    b.da("c1", ko("sistema"));
    b.da("c2", ko("sistema"));
    b.avanti(MIN);
    await b.e.giro();
    expect(b.sw.stato().stato).toBe("pausa");
    expect(b.sw.stato().pauseDiFila).toBe(2);
    expect(b.sw.stato().finoA).toEqual(new Date(b.ora().getTime() + 30 * MIN));
  });

  it("a mano: la pausa non finisce da sola; «riapri» porta alla riapertura graduale senza prova", async () => {
    const b = banco();
    await b.accoda("c1");
    expect(await pausaAMano(b.sw, { motivo: "manutenzione", chi: "u1", now: b.ora() })).toBe(true);
    b.avanti(3 * 60 * MIN);
    await b.e.giro();
    expect(b.chiamate.length).toBe(0);
    expect([b.sw.stato().stato, b.sw.stato().manuale, b.sw.stato().aggiornatoDa]).toEqual(["pausa", true, "u1"]);
    expect(await riapriAMano(b.sw, { chi: "u1", now: b.ora() })).toBe(true);
    expect(b.sw.stato().stato).toBe("chiuso"); // nessuna autoscuola colpita: si torna subito a lavorare
    await b.e.giro();
    expect(b.chiamate.length).toBe(1);
  });

  it("una pausa a mano messa mentre la coda scrive non si perde (scrittura sulla versione letta)", async () => {
    const b = banco();
    const letto = await b.sw.leggi();
    await pausaAMano(b.sw, { motivo: "", chi: null, now: b.ora() });
    expect(await b.sw.scrivi({ ...letto, stato: "chiuso" })).toBe(false);
    expect(b.sw.stato().stato).toBe("pausa");
  });
});
