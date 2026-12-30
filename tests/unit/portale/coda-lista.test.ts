/** REG-882 piano 018 (Hiro 30/12): cosa fa la lista dopo ogni lettura. */
import { decisioneDopo, eseguiLista } from "@/lib/portale/coda/lista";

const op = (stato: string, ultimoEsito: string | null = null, ultimaFamiglia: string | null = null, tentativi = 1) => ({ stato, ultimoEsito, ultimaFamiglia, tentativi }) as never;

describe("decisioneDopo", () => {
  it.each([
    [op("in-coda", null, null, 0), "attendi"],
    [op("in-corso"), "attendi"],
    [op("fatta", "ok", "E"), "avanti"],
    [op("ferma", "escalation", "D"), "avanti"],
    [op("ferma", "finestra-troppo-lunga", "D"), "avanti"],
    [op("ferma", "vietato", "D"), "avanti"],
    // Errori di accesso: tutto fermo.
    [op("ferma", "login", "D"), "ferma-tutto"],
    [op("ferma", "captcha", "D"), "ferma-tutto"],
    [op("da-sistemare", "credenziali", "C"), "ferma-tutto"],
    [op("da-sistemare", "pin-errato", "C"), "ferma-tutto"],
    // 403, sessione persa, Portale giù: riprogrammate dalla coda, ma la lista non riprova.
    [op("in-coda", "blocco", "B"), "ferma-tutto"],
    [op("in-coda", "sessione", "A"), "ferma-tutto"],
    [op("in-coda", "portale-non-disponibile", "A"), "ferma-tutto"],
    [op("ferma", "sistema", "A"), "ferma-tutto"],
    [op("scaduta"), "ferma-tutto"],
    [op("annullata"), "ferma-tutto"],
  ])("%o → %s", (o, cosa) => expect(decisioneDopo(o).cosa).toBe(cosa));
});

describe("eseguiLista", () => {
  it("salta l'escalation, si ferma al 403, le voci dopo non partono; senza esito nel tempo massimo si ferma", async () => {
    const stati: Record<string, ReturnType<typeof op>> = { a: op("ferma", "escalation", "D"), b: op("fatta", "ok", "E"), c: op("in-coda", "blocco", "B") };
    const accodate: string[] = [];
    const r = await eseguiLista(
      ["a", "b", "c", "d"].map((tipo) => ({ tipo, parametri: {} })),
      { accoda: async (v) => (accodate.push(v.tipo), { id: `id-${v.tipo}` }), leggi: async (id) => stati[id.slice(3)], attendi: async () => undefined, maxAttese: 3 },
    );
    expect(accodate).toEqual(["a", "b", "c"]);
    expect(r.risultati.map((x) => x.esito)).toEqual(["saltata", "fatta", "ferma-tutto", "non-partita"]);
    const t = await eseguiLista([{ tipo: "x", parametri: {} }], { accoda: async () => ({ id: "id-x" }), leggi: async () => op("in-corso"), attendi: async () => undefined, maxAttese: 3 });
    expect(t.fermata).toBe("x: nessun esito nel tempo massimo");
    const c = await eseguiLista([{ tipo: "x", parametri: {} }], { accoda: async () => ({ id: "id-x" }), leggi: async () => op("in-corso"), attendi: async () => undefined, controlli: async () => "batteria 12%", maxAttese: 3 });
    expect(c.fermata).toBe("x: batteria 12%");
  });

  it("«saltaSeNelLog»: la voce non parte se la riga è già nel log", async () => {
    const accodate: string[] = [];
    const r = await eseguiLista(
      [
        { tipo: "a", parametri: {} },
        { tipo: "b", parametri: {}, saltaSeNelLog: "nostro candidato trovato" },
      ],
      {
        accoda: async (v) => (accodate.push(v.tipo), { id: `id-${v.tipo}` }),
        leggi: async () => op("fatta", "ok", "E"),
        attendi: async () => undefined,
        righeDelLog: async () => ["… 2: nostro candidato trovato nella seduta 3 (1 nostri)"],
        maxAttese: 2,
      },
    );
    expect(accodate).toEqual(["a"]);
    expect(r.risultati.map((x) => x.esito)).toEqual(["fatta", "non-serve"]);
    expect(r.fermata).toBeNull();
  });
});
