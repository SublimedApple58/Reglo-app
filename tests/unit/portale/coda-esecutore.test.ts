/**
 * REG-882 — esecutore della coda delle operazioni (piano 018, fase 2): regole del giro con il registro
 * in memoria e tentativi simulati. Niente DB, niente browser, niente Portale.
 */
import { createEsecutore, type EsitoTentativo, type MotivoAvviso } from "@/lib/portale/coda/esecutore";
import { TETTO_TENTATIVI } from "@/lib/portale/coda/famiglie";
import { memoryCodaRepo, type Operazione } from "@/lib/portale/coda/repo";

const MIN = 60_000;
// 29/12/2026 10:00 a Roma (CET).
const INIZIO = new Date("2026-12-29T10:00:00+01:00");

function banco(o: { ritmoMs?: number } = {}) {
  const repo = memoryCodaRepo();
  let t = INIZIO.getTime();
  const esiti: EsitoTentativo[] = [];
  const chiamate: { op: Operazione; riprendi: boolean }[] = [];
  const avvisi: [string, MotivoAvviso][] = [];
  const fatte: string[] = [];
  let credenziali: Date | null = null;
  const e = createEsecutore({
    repo,
    esegui: async (op, x) => {
      chiamate.push({ op, riprendi: x.riprendi });
      return esiti.shift() ?? { ok: true, valore: "letto" };
    },
    credenzialiAggiornateAt: async () => credenziali,
    avvisa: (op, m) => void avvisi.push([op.id, m]),
    onFatta: (op) => void fatte.push(op.id),
    ritmoMs: o.ritmoMs ?? 0,
    now: () => new Date(t),
    rnd: () => 0.5, // nessun margine: attese esatte
  });
  return {
    e,
    repo,
    esiti,
    chiamate,
    avvisi,
    fatte,
    avanti: (ms: number) => void (t += ms),
    vai: (d: Date) => void (t = d.getTime()),
    credenzialiSalvate: () => void (credenziali = new Date(t)),
    stato: async (id: string) => (await repo.trova(id))!,
  };
}

const lettura = (companyId = "c1", tipo = "sedute", parametri: Record<string, unknown> = { tipoEsame: "GUIDA" }) => ({ companyId, natura: "lettura" as const, tipo, parametri });
const ko = (codice: string): EsitoTentativo => ({ ok: false, codice, errore: codice });

describe("accoda", () => {
  it("due letture uguali si fondono (anche con i parametri in altro ordine); una urgente rende urgente quella in coda", async () => {
    const b = banco();
    const a = await b.e.accoda(lettura("c1", "sedute", { tipoEsame: "GUIDA", da: "2027-01-01" }));
    const c = await b.e.accoda({ ...lettura("c1", "sedute", { da: "2027-01-01", tipoEsame: "GUIDA" }), urgente: true });
    expect(c.fusa).toBe(true);
    expect(c.op.id).toBe(a.op.id);
    expect(c.op.urgente).toBe(true);
    expect(b.repo.righe.size).toBe(1);
    // Altra autoscuola o altri parametri: operazioni diverse.
    expect((await b.e.accoda(lettura("c2", "sedute", { tipoEsame: "GUIDA", da: "2027-01-01" }))).fusa).toBe(false);
    expect((await b.e.accoda(lettura("c1", "sedute", { tipoEsame: "QUIZ" }))).fusa).toBe(false);
  });

  it("finita una lettura, la stessa si può rimettere in coda (la chiave è libera)", async () => {
    const b = banco();
    const a = await b.e.accoda(lettura());
    await b.e.giro();
    expect((await b.stato(a.op.id)).stato).toBe("fatta");
    expect((await b.e.accoda(lettura())).fusa).toBe(false);
  });

  it("senza scrittore collegato le scritture non entrano in coda (dettagli in coda-scritture.test.ts)", async () => {
    const b = banco();
    await expect(b.e.accoda({ companyId: "c1", natura: "scrittura", tipo: "exam_request", studentId: "s1", dataHash: "h" })).rejects.toThrow(/nessuno scrittore/);
  });
});

describe("famiglia A: Portale giù → riprogrammata con le attese a scalare", () => {
  it("guasto → riprogrammata a +5 min; prima dell'ora non si riprova; all'ora si riprova riprendendo la sessione e riesce", async () => {
    const b = banco();
    const { op } = await b.e.accoda(lettura());
    b.esiti.push(ko("portale-non-disponibile"));
    await b.e.giro();
    let s = await b.stato(op.id);
    expect([s.stato, s.tentativi, s.ultimoEsito, s.ultimaFamiglia]).toEqual(["in-coda", 1, "portale-non-disponibile", "A"]);
    expect(s.prossimoTentativo).toEqual(new Date(INIZIO.getTime() + 5 * MIN));
    expect(b.chiamate[0].riprendi).toBe(false); // il primo tentativo non tocca il «fermo» della sessione

    b.avanti(4 * MIN);
    expect((await b.e.giro()).provate).toEqual([]);
    b.avanti(1 * MIN);
    await b.e.giro();
    s = await b.stato(op.id);
    expect([s.stato, s.tentativi]).toEqual(["fatta", 2]);
    expect(b.chiamate).toHaveLength(2);
    expect(b.chiamate[1].riprendi).toBe(true);
    expect(b.fatte).toEqual([op.id]);
  });

  it("scala completa 5→5→10→15→30→60, poi ferma e un avviso al titolare (una volta)", async () => {
    const b = banco();
    const { op } = await b.e.accoda(lettura());
    const attese: number[] = [];
    for (let i = 0; i < TETTO_TENTATIVI; i++) {
      b.esiti.push(ko("sistema"));
      await b.e.giro();
      const s = await b.stato(op.id);
      if (s.stato === "in-coda") {
        const att = (s.prossimoTentativo!.getTime() - s.ultimoTentativoAt!.getTime()) / MIN;
        attese.push(att);
        b.vai(s.prossimoTentativo!);
      }
    }
    expect(attese).toEqual([5, 5, 10, 15, 30, 60]);
    const s = await b.stato(op.id);
    expect([s.stato, s.tentativi]).toEqual(["ferma", TETTO_TENTATIVI]);
    expect(b.avvisi).toEqual([[op.id, "tetto"]]);
    b.avanti(120 * MIN);
    await b.e.giro();
    expect(b.chiamate).toHaveLength(TETTO_TENTATIVI); // ferma = niente altri tentativi
  });

  it("riprogrammata oltre la chiusura (19:30): si riprova all'apertura del giorno dopo", async () => {
    const b = banco();
    b.vai(new Date("2026-12-29T19:28:00+01:00"));
    const { op } = await b.e.accoda(lettura());
    b.esiti.push(ko("app-non-disponibili"));
    await b.e.giro();
    expect((await b.stato(op.id)).prossimoTentativo).toEqual(new Date("2026-12-30T09:00:00+01:00"));
  });
});

describe("famiglia B: 403 su un account", () => {
  it("ferma la coda di QUELL'account fino allo stesso istante; l'altra autoscuola va avanti", async () => {
    const b = banco();
    const a1 = (await b.e.accoda(lettura("c1", "sedute"))).op;
    const a2 = (await b.e.accoda(lettura("c1", "verbali"))).op;
    const altra = (await b.e.accoda(lettura("c2", "sedute"))).op;
    b.esiti.push(ko("blocco"), { ok: true, valore: 1 });
    const g = await b.e.giro();
    expect(g.provate.map((p) => p.companyId).sort()).toEqual(["c1", "c2"]);
    const s1 = await b.stato(a1.id);
    expect([s1.stato, s1.ultimaFamiglia]).toEqual(["in-coda", "B"]);
    expect((await b.stato(a2.id)).prossimoTentativo).toEqual(s1.prossimoTentativo);
    expect((await b.stato(altra.id)).stato).toBe("fatta");
  });
});

describe("famiglia C: credenziali da sistemare", () => {
  it("stop senza nuovi tentativi, avviso subito; l'account resta fermo finché il titolare non risalva, poi riparte da solo", async () => {
    const b = banco();
    const a = (await b.e.accoda(lettura("c1", "sedute"))).op;
    const altra = (await b.e.accoda(lettura("c1", "verbali"))).op;
    b.esiti.push(ko("password-scaduta"));
    await b.e.giro();
    expect((await b.stato(a.id)).stato).toBe("da-sistemare");
    expect(b.avvisi).toEqual([[a.id, "da-sistemare"]]);

    b.avanti(90 * MIN);
    expect((await b.e.giro()).provate).toEqual([]); // account fermo: neanche l'altra lettura parte
    expect(b.chiamate).toHaveLength(1);

    b.avanti(MIN);
    b.credenzialiSalvate();
    b.avanti(MIN);
    await b.e.giro();
    await b.e.giro();
    expect((await b.stato(a.id)).stato).toBe("fatta");
    expect((await b.stato(altra.id)).stato).toBe("fatta");
    // La ripresa riapre la sessione ferma (il login fallito l'aveva fermata).
    expect(b.chiamate.find((c) => c.op.id === a.id && c.op.tentativi === 1 && c.riprendi)).toBeTruthy();
  });
});

describe("famiglia D ed E: non si riprova", () => {
  it.each(["escalation", "vietato", "captcha", "login", "un-codice-mai-visto"])("%s → ferma, nessun nuovo tentativo, nessun avviso al titolare", async (codice) => {
    const b = banco();
    const { op } = await b.e.accoda(lettura());
    b.esiti.push(ko(codice));
    await b.e.giro();
    expect([(await b.stato(op.id)).stato, (await b.stato(op.id)).ultimaFamiglia]).toEqual(["ferma", "D"]);
    b.avanti(120 * MIN);
    await b.e.giro();
    expect(b.chiamate).toHaveLength(1);
    expect(b.avvisi).toEqual([]);
  });

  it("un'eccezione del tentativo è un'escalation (D), mai un nuovo tentativo", async () => {
    const repo = memoryCodaRepo();
    const e = createEsecutore({ repo, esegui: async () => Promise.reject(new Error("boom")), credenzialiAggiornateAt: async () => null, now: () => INIZIO, ritmoMs: 0 });
    const { op } = await e.accoda(lettura());
    await e.giro();
    expect((await repo.trova(op.id))!.ultimoEsito).toBe("escalation");
    expect((await repo.trova(op.id))!.stato).toBe("ferma");
  });

  it("«non-prenotabile» (E) è un esito previsto: fatta", async () => {
    const b = banco();
    const { op } = await b.e.accoda(lettura());
    b.esiti.push(ko("non-prenotabile"));
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("fatta");
  });
});

describe("il giro", () => {
  it("fuori orario non prova niente (letture di sfondo comprese)", async () => {
    const b = banco();
    b.vai(new Date("2026-12-29T21:00:00+01:00"));
    await b.e.accoda(lettura());
    expect((await b.e.giro()).fuoriOrario).toBe(true);
    b.vai(new Date("2026-12-30T08:59:00+01:00"));
    await b.e.giro();
    expect(b.chiamate).toEqual([]);
    b.vai(new Date("2026-12-30T09:00:00+01:00"));
    await b.e.giro();
    expect(b.chiamate).toHaveLength(1);
  });

  it("una sola operazione per autoscuola per giro, e il ritmo di 5 minuti fra due tentativi", async () => {
    const b = banco({ ritmoMs: 5 * MIN });
    await b.e.accoda(lettura("c1", "sedute"));
    await b.e.accoda(lettura("c1", "verbali"));
    await b.e.giro();
    expect(b.chiamate).toHaveLength(1);
    b.avanti(4 * MIN);
    await b.e.giro();
    expect(b.chiamate).toHaveLength(1);
    b.avanti(MIN);
    await b.e.giro();
    expect(b.chiamate).toHaveLength(2);
  });

  it("le urgenti passano prima (segnate dal titolare o con scadenza entro 48 h)", async () => {
    const b = banco();
    await b.e.accoda(lettura("c1", "sedute"));
    const v = (await b.e.accoda(lettura("c1", "verbali"))).op;
    await b.e.segnaUrgente(v.id);
    await b.e.giro();
    expect(b.chiamate[0].op.id).toBe(v.id);

    const b2 = banco();
    await b2.e.accoda(lettura("c1", "sedute"));
    const s = (await b2.e.accoda({ ...lettura("c1", "pagamenti"), scadenza: new Date(INIZIO.getTime() + 24 * 60 * MIN) })).op;
    await b2.e.giro();
    expect(b2.chiamate[0].op.id).toBe(s.id);
  });

  it("scadenza passata: si chiude «scaduta» senza provarla e si avvisa il titolare", async () => {
    const b = banco();
    const { op } = await b.e.accoda({ ...lettura(), scadenza: new Date(INIZIO.getTime() + 2 * MIN) });
    b.avanti(3 * MIN);
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("scaduta");
    expect(b.chiamate).toEqual([]);
    expect(b.avvisi).toEqual([[op.id, "scaduta"]]);
  });

  it("un'autoscuola con un'operazione già in corso non ne prende un'altra; due giri insieme non si sovrappongono", async () => {
    const repo = memoryCodaRepo();
    let libera: () => void = () => undefined;
    let n = 0;
    const e = createEsecutore({
      repo,
      esegui: () => {
        n++;
        return new Promise((r) => (libera = () => r({ ok: true, valore: null })));
      },
      credenzialiAggiornateAt: async () => null,
      now: () => INIZIO,
      ritmoMs: 0,
    });
    await e.accoda(lettura("c1", "sedute"));
    await e.accoda(lettura("c1", "verbali"));
    const g1 = e.giro();
    const g2 = e.giro();
    await new Promise((r) => setTimeout(r, 10));
    libera();
    expect(await g1).toBe(await g2);
    expect(n).toBe(1);
  });

  it("annulla: solo prima che parta", async () => {
    const b = banco();
    const { op } = await b.e.accoda(lettura());
    expect(await b.e.annulla(op.id)).toBe(true);
    expect((await b.stato(op.id)).stato).toBe("annullata");
    await b.e.giro();
    expect(b.chiamate).toEqual([]);
    expect(await b.e.annulla(op.id)).toBe(false);
  });

  it("all'avvio le letture rimaste «in corso» tornano in coda senza contare il tentativo", async () => {
    const b = banco();
    const { op } = await b.e.accoda(lettura());
    await b.repo.prendi(op.id, INIZIO); // processo interrotto a metà tentativo
    expect(await b.e.recuperaInterrotte()).toBe(1);
    const s = await b.stato(op.id);
    expect([s.stato, s.tentativi]).toEqual(["in-coda", 0]);
  });
});

describe("avviso «bloccata troppo a lungo» (solo Gestionale)", () => {
  it("urgente dopo 2 h, normale dopo 24 h, una volta sola", async () => {
    const b = banco();
    const norm = (await b.e.accoda(lettura("c1", "sedute"))).op;
    const urg = (await b.e.accoda({ ...lettura("c2", "sedute"), urgente: true })).op;
    b.esiti.push(ko("sistema"), ko("sistema"));
    await b.e.giro();
    b.vai(new Date(INIZIO.getTime() + 2 * 60 * MIN));
    b.esiti.push(ko("sistema"), ko("sistema"));
    await b.e.giro();
    expect(b.avvisi).toEqual([[urg.id, "troppo-a-lungo"]]);
    b.vai(new Date(INIZIO.getTime() + 24 * 60 * MIN));
    await b.e.giro();
    await b.e.giro();
    expect(b.avvisi.filter(([id]) => id === norm.id)).toEqual([[norm.id, "troppo-a-lungo"]]);
    expect(b.avvisi.filter(([id]) => id === urg.id)).toHaveLength(1);
  });
});
