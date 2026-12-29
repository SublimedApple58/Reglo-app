/**
 * REG-882 — scritture sicure dalla coda (piano 018, fase 3) contro il Portale FINTO: esecutore +
 * runtime del worker + sessione vera col browser. Si conta ogni «Conferma» arrivata al finto: una
 * scrittura non deve MAI arrivarci due volte. Registro in memoria; niente DB, niente Portale vero.
 *
 * Va lanciato con una HOME temporanea (il blocco `~/.reglo-portale/niente-login` vero non si tocca).
 */
import fs from "fs";
import os from "os";
import path from "path";

import { createEsecutore, type MotivoAvviso } from "@/lib/portale/coda/esecutore";
import { memoryCodaRepo } from "@/lib/portale/coda/repo";
import type { DatiScrittura } from "@/lib/portale/coda/scritture-finto";
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { memoryStore } from "@/lib/portale/session";
import { createPortaleRuntime } from "@/lib/portale/worker/runtime";

import { FINTO_PIN, startPortaleFinto, type FintoScenario, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(180_000);

const MIN = 60_000;
const INIZIO = new Date("2026-12-29T10:00:00+01:00");
const CONFERMA = "POST /RichiestaPatenti/conferma.action";
// Dati inventati.
const CF = "RSSMRA80A01H501U";
/** `CODA_LOG=1`: passi della coda e della sessione su stderr, subito (per capire dove si ferma una prova). */
const traccia = process.env.CODA_LOG ? (l: string) => void process.stderr.write(`${l}\n`) : undefined;

const deps = {
  getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: null, updatedAt: null }),
  loadSecret: async () => ({ username: "UTENTE", password: "segreta", pin: FINTO_PIN }),
  recordCheck: async () => undefined,
} as unknown as PortaleReaderDeps;

let finto: PortaleFinto | null = null;
let runtime: ReturnType<typeof createPortaleRuntime> | null = null;

beforeAll(() => {
  if (fs.existsSync(path.join(os.homedir(), ".reglo-portale", "niente-login"))) throw new Error("Lanciare con HOME temporanea (HOME=$(mktemp -d))");
});

afterEach(async () => {
  await runtime?.closeAll();
  runtime = null;
  await finto?.close();
  finto = null;
});

async function setup(extra: Partial<FintoScenario> = {}) {
  finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu", bot: true, ...extra });
  const dati: { v: DatiScrittura | null } = {
    v: {
      tipoPratica: "exam_request",
      campi: [
        { name: "taxCode", label: "Codice fiscale", value: CF },
        { name: "lastName", label: "Cognome", value: "ROSSI" },
      ],
      codiceFiscale: CF,
      dataHash: "h1",
    },
  };
  runtime = createPortaleRuntime({
    store: memoryStore(),
    origin: finto.origin,
    deps,
    authWaitMs: 3_000,
    pause: async () => undefined,
    sessione: { portaleGiuRiprovaMs: 0, minLoginGapMs: 0 },
    datiScrittura: async () => dati.v,
    attesaConfermaMs: 2_000,
    log: traccia,
  });
  expect(runtime.scrittore).toBeDefined();
  const repo = memoryCodaRepo();
  let t = INIZIO.getTime();
  const avvisi: MotivoAvviso[] = [];
  const e = createEsecutore({
    repo,
    esegui: runtime.eseguiOperazione,
    scrittore: runtime.scrittore,
    credenzialiAggiornateAt: async () => null,
    avvisa: (_op, m) => void avvisi.push(m),
    ritmoMs: 5 * MIN,
    now: () => new Date(t),
    rnd: () => 0.5,
    log: traccia,
  });
  const f = finto;
  const { op } = await e.accoda({ companyId: "c1", natura: "scrittura", tipo: "exam_request", studentId: "s1", dataHash: "h1", submissionId: "sub-1" });
  return {
    f,
    e,
    op,
    dati,
    avvisi,
    stato: async () => (await repo.trova(op.id))!,
    scenario: (s: Record<string, unknown>) => fetch(`${f.origin}/__scenario`, { method: "POST", body: JSON.stringify(s) }),
    /** Salta all'ora del prossimo tentativo e fa un giro. */
    prossimo: async () => {
      const p = (await repo.trova(op.id))!.prossimoTentativo;
      if (p) t = Math.max(t, p.getTime());
      return e.giro();
    },
    conferme: () => f.hits.filter((h) => h === CONFERMA).length,
    ricerche: () => f.hits.filter((h) => h.startsWith("GET /RichiestaPatenti/ricerca-cf.jsp")).length,
  };
}

describe("scritture dalla coda sul Portale finto", () => {
  it("riuscita al primo colpo: UNA «Conferma», nessuna verifica, fatta con la ricevuta", async () => {
    const b = await setup();
    await b.e.giro();
    const s = await b.stato();
    expect([s.stato, s.ultimoEsito]).toEqual(["fatta", "inviata"]);
    expect(b.conferme()).toBe(1);
    expect(b.ricerche()).toBe(0);
    expect(b.f.logins()).toBe(1);
    expect(b.f.scritture).toEqual([]);
  });

  it("«Conferma» senza risposta → da verificare; il tentativo dopo cerca sul Portale, la trova, e NON reinvia", async () => {
    const b = await setup({ submit: "hang" });
    await b.e.giro();
    expect([(await b.stato()).stato, (await b.stato()).ultimoEsito]).toEqual(["da-verificare", "incerta"]);
    expect(b.conferme()).toBe(1);

    await b.scenario({ submit: "ok" });
    await b.prossimo();
    const s = await b.stato();
    expect([s.stato, s.ultimoEsito]).toEqual(["fatta", "verificata"]);
    expect(b.conferme()).toBe(1); // mai due volte
    expect(b.ricerche()).toBe(1);
    expect(b.f.logins()).toBe(1); // stessa sessione
  });

  it("verifica che non riesce (sessione scaduta e Portale in errore al login) → si riprova la verifica, mai l'invio", async () => {
    const b = await setup({ submit: "hang" });
    await b.e.giro();
    await b.scenario({ expire: true, login: "system-error", submit: "ok" });
    await b.prossimo(); // la sessione si scopre scaduta: «sessione», si riprova la verifica
    await b.prossimo(); // login con errore del Portale: «sistema», si riprova la verifica
    expect((await b.stato()).stato).toBe("da-verificare");
    expect(b.conferme()).toBe(1);

    await b.scenario({ login: "ok" });
    await b.prossimo();
    expect((await b.stato()).stato).toBe("fatta");
    expect(b.conferme()).toBe(1);
  });

  it("Portale giù prima dell'invio → riprogrammata; al tentativo dopo PRIMA la verifica (non arrivata), poi UN invio", async () => {
    const b = await setup({ portaleGiu: true });
    await b.e.giro();
    expect([(await b.stato()).stato, (await b.stato()).ultimoEsito]).toEqual(["in-coda", "portale-non-disponibile"]);
    expect(b.conferme()).toBe(0);

    await b.scenario({ portaleGiu: false });
    await b.prossimo();
    expect((await b.stato()).stato).toBe("fatta");
    expect(b.ricerche()).toBe(1);
    expect(b.conferme()).toBe(1);
  });

  it("dati cambiati in Reglo prima del nuovo tentativo → ferma, avviso, nessuna «Conferma»", async () => {
    const b = await setup({ portaleGiu: true });
    await b.e.giro();
    await b.scenario({ portaleGiu: false });
    b.dati.v = { ...b.dati.v!, dataHash: "h2" };
    await b.prossimo();
    const s = await b.stato();
    expect([s.stato, s.ultimoEsito]).toEqual(["ferma", "dati-cambiati"]);
    expect(b.avvisi).toEqual(["dati-cambiati"]);
    expect(b.conferme()).toBe(0);
  });

  it("rifiutata dal Portale (EP…) → da correggere, avviso, nessun nuovo invio", async () => {
    const b = await setup({ submit: "reject" });
    await b.e.giro();
    expect((await b.stato()).stato).toBe("da-correggere");
    expect(b.avvisi).toEqual(["da-correggere"]);
    await b.scenario({ submit: "ok" });
    await b.prossimo();
    expect(b.conferme()).toBe(1);
  });
});
