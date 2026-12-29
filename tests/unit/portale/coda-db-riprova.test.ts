/**
 * REG-882 piano 018 — [VERO 29/12 13:13] lettura riuscita sul Portale, ma la scrittura dell'esito sul DB è fallita
 * (connessione WebSocket chiusa dopo minuti di inattività, errore che NON è un `Error`): operazione rimasta
 * «in corso», risultato perso, log «errore». Qui il caso con un registro che, dopo una pausa lunga, ha la
 * connessione chiusa e fallisce la prima query (come Neon via WebSocket).
 */
import { avviaGiri, createEsecutore } from "@/lib/portale/coda/esecutore";
import { conRiprovaDb, connessioneCaduta, descriviErrore } from "@/lib/portale/coda/db-riprova";
import { memoryCodaRepo, type CodaRepo } from "@/lib/portale/coda/repo";

/** Come l'`ErrorEvent` del WebSocket: un oggetto, non un `Error`. */
class ErrorEventFinto {
  type = "error";
  message = "WebSocket was closed before the connection was established";
}

const INIZIO = new Date("2026-12-29T13:00:00+01:00");

/** Registro in memoria la cui connessione «si chiude» dopo `inattivoMs` senza query: la prima query dopo fallisce. */
function registroCheSiAddormenta(repo: CodaRepo, now: () => number, inattivoMs: number) {
  let ultima = now();
  let cadute = 0;
  const r = new Proxy(repo, {
    get(t, p, recv) {
      const v = Reflect.get(t, p, recv);
      if (typeof v !== "function") return v;
      return async (...a: unknown[]) => {
        const adesso = now();
        if (adesso - ultima > inattivoMs) {
          ultima = adesso;
          cadute++;
          throw new ErrorEventFinto();
        }
        ultima = adesso;
        return v.apply(t, a);
      };
    },
  });
  return { r, cadute: () => cadute };
}

function banco(conRiprova: boolean) {
  const memoria = memoryCodaRepo();
  let t = INIZIO.getTime();
  const log: string[] = [];
  const db = registroCheSiAddormenta(memoria, () => t, 5 * 60_000);
  const repo = conRiprova ? conRiprovaDb(db.r, (l) => log.push(l), 0) : db.r;
  let letture = 0;
  const e = createEsecutore({
    repo,
    // La lettura sul Portale dura 7 minuti: alla fine la connessione al DB è chiusa.
    esegui: async () => {
      letture++;
      t += 7 * 60_000;
      return { ok: true, valore: [1, 2, 3] };
    },
    credenzialiAggiornateAt: async () => null,
    ritmoMs: 0,
    now: () => new Date(t),
    rnd: () => 0.5,
    log: (l) => log.push(l),
  });
  return { e, memoria, log, letture: () => letture, cadute: db.cadute };
}

describe("connessione al DB caduta dopo minuti di inattività", () => {
  it("con la riprova: l'esito della lettura si scrive al secondo tentativo SUL DB, la lettura sul Portale resta UNA", async () => {
    const b = banco(true);
    const { op } = await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "verbali", parametri: { tipoEsame: "QUIZ" } });
    await b.e.giro();
    expect(b.letture()).toBe(1);
    expect(b.cadute()).toBe(1);
    expect(b.memoria.righe.get(op.id)!.stato).toBe("fatta");
    expect(b.log).toContain("DB: aggiorna non riuscita (ErrorEventFinto: WebSocket was closed before the connection was established), un nuovo tentativo sul DB");
  });

  it("senza la riprova (com'era il 29/12): il giro fallisce, l'operazione resta «in corso» e il log dice cosa è successo", async () => {
    const b = banco(false);
    const { op } = await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "verbali", parametri: { tipoEsame: "QUIZ" } });
    const log: string[] = [];
    const g = avviaGiri(b.e, 60_000, (l) => log.push(l));
    await g.ferma();
    expect(b.memoria.righe.get(op.id)!.stato).toBe("in-corso");
    expect(log).toEqual(["giro della coda non riuscito: ErrorEventFinto: WebSocket was closed before the connection was established"]);
  });

  it("un errore vero della query (non di connessione) NON si riprova", async () => {
    let chiamate = 0;
    const r = conRiprovaDb({ q: async () => { chiamate++; throw new Error("Unique constraint failed"); } }, () => undefined, 0);
    await expect(r.q()).rejects.toThrow("Unique constraint");
    expect(chiamate).toBe(1);
  });

  it("si riprova UNA volta sola: se cade ancora, l'errore passa", async () => {
    let chiamate = 0;
    const r = conRiprovaDb({ q: async () => { chiamate++; throw new ErrorEventFinto(); } }, () => undefined, 0);
    await expect(r.q()).rejects.toBeInstanceOf(ErrorEventFinto);
    expect(chiamate).toBe(2);
  });
});

describe("descriviErrore", () => {
  it("tipo e messaggio di qualsiasi cosa lanciata", () => {
    expect(descriviErrore(new TypeError("x non è una funzione"))).toBe("TypeError: x non è una funzione");
    expect(descriviErrore(new ErrorEventFinto())).toBe("ErrorEventFinto: WebSocket was closed before the connection was established");
    expect(descriviErrore("boh")).toBe("string: boh");
    expect(descriviErrore(undefined)).toBe("undefined");
    expect(connessioneCaduta(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(connessioneCaduta(new Error("Unique constraint failed"))).toBe(false);
  });
});
