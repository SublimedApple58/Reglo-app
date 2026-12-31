/**
 * REG-882 — coda delle operazioni (piano 018, fase 2) contro il Portale FINTO: esecutore + runtime del
 * worker + sessione vera col browser. Registro in memoria, niente DB, niente Internet, niente Portale vero.
 *
 * Va lanciato con una HOME temporanea (il blocco `~/.reglo-portale/niente-login` vero non si tocca).
 */
import fs from "fs";
import os from "os";
import path from "path";

import { createEsecutore, type MotivoAvviso } from "@/lib/portale/coda/esecutore";
import { memoryInterruttore } from "@/lib/portale/coda/interruttore";
import { eseguiLista, type VoceLista } from "@/lib/portale/coda/lista";
import { memoryCodaRepo } from "@/lib/portale/coda/repo";
import { createEscalationBackoffice } from "@/lib/portale/coda/escalation-backoffice";
import { createPianificatore } from "@/lib/portale/coda/pianificatore";
import { createRisultatiLetture } from "@/lib/portale/coda/risultati";
import { seduteDaLetture } from "@/lib/portale/reading/sedute-da-letture";
import { sedutePerVista } from "@/lib/portale/reading/sedute-view";
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { memoryStore } from "@/lib/portale/session";
import { createPortaleRuntime } from "@/lib/portale/worker/runtime";

import { FINTO_PIN, startPortaleFinto, type FintoScenario, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(180_000);

const MIN = 60_000;
const INIZIO = new Date("2026-12-29T10:00:00+01:00");

let credenzialiAt: string | null = null;
const deps = {
  getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: null, updatedAt: credenzialiAt }),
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
  credenzialiAt = null;
});

const LOGIN = "POST /SSO/SSOLogin/Login_initAction.action";
// `/__scenario` è il comando del test al finto, non una richiesta del bot.
const SEMPRE_AMMESSI = ["POST /__scenario", LOGIN, "POST /SSO/SSOLogin/DispatcherEntry_executeDispatch.action", "POST /SSO/SSOLogin/Pin_executePinValidation.action"];

/** `PortaleLettura` in memoria (piano 020 fase 1): stesso upsert per (companyId, chiave) del DB. */
function lettureInMemoria() {
  const righe = new Map<string, Record<string, unknown>>();
  const prisma = {
    portaleLettura: {
      upsert: async (a: { where: { companyId_chiave: { companyId: string; chiave: string } }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
        const k = `${a.where.companyId_chiave.companyId}|${a.where.companyId_chiave.chiave}`;
        righe.set(k, { ...(righe.get(k) ?? a.create), ...a.update });
        return righe.get(k);
      },
      findFirst: async () => null,
      findMany: async () => [],
    },
  };
  return { prisma, righe };
}

async function setup(extra: Partial<FintoScenario> = {}, salvaRisultati?: ReturnType<typeof createRisultatiLetture>, onEscalation?: ReturnType<typeof createEscalationBackoffice>) {
  finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu", bot: true, ...extra });
  // Guardie della sessione sul tempo vero spente: qui il tempo lo decide l'orologio finto della coda.
  runtime = createPortaleRuntime({ store: memoryStore(), origin: finto.origin, deps, authWaitMs: 3_000, pause: async () => undefined, sessione: { portaleGiuRiprovaMs: 0, minLoginGapMs: 0 }, onEscalation, log: process.env.CODA_LOG ? (l) => void process.stderr.write(`${l}\n`) : undefined });
  const repo = memoryCodaRepo();
  const sw = memoryInterruttore();
  let t = INIZIO.getTime();
  const avvisi: MotivoAvviso[] = [];
  const e = createEsecutore({
    repo,
    esegui: runtime.eseguiOperazione,
    interruttore: sw,
    credenzialiAggiornateAt: async () => (credenzialiAt ? new Date(credenzialiAt) : null),
    avvisa: (_op, m) => void avvisi.push(m),
    onFatta: salvaRisultati ? async (op, v) => void (await salvaRisultati.salva(op, v)) : undefined,
    ritmoMs: 5 * MIN,
    now: () => new Date(t),
    rnd: () => 0.5,
    log: process.env.CODA_LOG ? (l) => void process.stderr.write(`${l}\n`) : undefined,
  });
  const f = finto;
  return {
    f,
    e,
    repo,
    sw,
    avvisi,
    avanti: (ms: number) => void (t += ms),
    ora: () => new Date(t),
    scenario: (s: Record<string, unknown>) => fetch(`${f.origin}/__scenario`, { method: "POST", body: JSON.stringify(s) }),
    stato: async (id: string) => (await repo.trova(id))!,
  };
}

const altriPost = (f: PortaleFinto) => f.hits.filter((h) => h.startsWith("POST ") && !SEMPRE_AMMESSI.includes(h));
const servizi = { companyId: "c1", natura: "lettura" as const, tipo: "servizi" };

describe("coda sul Portale finto", () => {
  it("guasto del Portale → riprogrammata; prima dell'ora nessun accesso; all'ora UN login e la lettura riesce", async () => {
    const b = await setup({ portaleGiu: true });
    const { op } = await b.e.accoda(servizi);
    await b.e.giro();
    let s = await b.stato(op.id);
    expect([s.stato, s.ultimoEsito, s.ultimaFamiglia]).toEqual(["in-coda", "portale-non-disponibile", "A"]);
    expect(s.prossimoTentativo).toEqual(new Date(INIZIO.getTime() + 5 * MIN));
    expect(b.f.logins()).toBe(0);

    await b.scenario({ portaleGiu: false });
    const accessi = b.f.hits.length;
    b.avanti(3 * MIN);
    await b.e.giro();
    expect(b.f.hits.length).toBe(accessi); // in attesa: zero richieste al Portale

    b.avanti(2 * MIN);
    await b.e.giro();
    s = await b.stato(op.id);
    expect([s.stato, s.tentativi]).toEqual(["fatta", 2]);
    expect(b.f.logins()).toBe(1);
    expect(altriPost(b.f)).toEqual([]);
    expect(b.f.scritture).toEqual([]);
  });

  it("credenziali rifiutate → «da sistemare», un solo login e poi niente; risalvate dal titolare, riparte da sola", async () => {
    const b = await setup({ login: "wrong" });
    const { op } = await b.e.accoda(servizi);
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("da-sistemare");
    expect(b.avvisi).toEqual(["da-sistemare"]);
    expect(b.f.logins()).toBe(1);

    b.avanti(60 * MIN);
    await b.e.giro();
    expect(b.f.logins()).toBe(1); // account fermo: nessun nuovo login

    await b.scenario({ login: "ok" });
    credenzialiAt = b.ora().toISOString();
    b.avanti(MIN);
    await b.e.giro();
    const s = await b.stato(op.id);
    expect(s.stato).toBe("fatta");
    expect(b.f.logins()).toBe(2);
    expect(b.f.scritture).toEqual([]);
  });

  it("messaggio del Portale mai visto → escalation (famiglia D): ferma, mai un nuovo tentativo", async () => {
    const b = await setup({ bot: { messaggioIgnoto: true } });
    const { op } = await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "situazione-candidati", parametri: { statoCandidati: "DA PRENOTARE", tipoEsame: "TEORIA" } });
    await b.e.giro();
    const s = await b.stato(op.id);
    expect([s.stato, s.ultimoEsito, s.ultimaFamiglia]).toEqual(["ferma", "escalation", "D"]);
    const accessi = b.f.hits.length;
    b.avanti(120 * MIN);
    await b.e.giro();
    expect(b.f.hits.length).toBe(accessi);
    expect(b.avvisi).toEqual([]); // errore nostro o sconosciuto: va a noi, non al titolare
    expect(b.f.scritture).toEqual([]);
  });

  it("piano 020 fase 5: l'escalation arriva nel backoffice (una riga, mascherata, con il testo della pagina); il titolare niente", async () => {
    const righe: Record<string, unknown>[] = [];
    const b = await setup({ bot: { messaggioIgnoto: true } }, undefined, createEscalationBackoffice({ portaleEscalation: { create: async (a: unknown) => void righe.push((a as { data: Record<string, unknown> }).data) } }));
    const { op } = await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "situazione-candidati", parametri: { statoCandidati: "DA PRENOTARE", tipoEsame: "TEORIA" } });
    await b.e.giro();
    expect((await b.stato(op.id)).ultimoEsito).toBe("escalation");
    expect(righe).toHaveLength(1);
    const r = righe[0];
    expect([r.companyId, r.operazioneId, r.tipo, r.esito, r.flusso]).toEqual(["c1", op.id, "situazione-candidati", "escalation", "situazione"]);
    expect(String(r.motivo)).toMatch(/messaggio/i);
    expect(typeof r.testo === "string" && (r.testo as string).length > 0).toBe(true);
    expect(Array.isArray(r.passi) && (r.passi as unknown[]).length > 0).toBe(true);
    expect(String(r.percorso ?? "")).not.toMatch(/\?/); // mai la query
    expect(b.avvisi).toEqual([]);
  });

  it("piano 020: lettura «fatta» → risultato salvato per autoscuola e chiave; la stessa lettura lo riscrive (una riga)", async () => {
    const mem = lettureInMemoria();
    const log: string[] = [];
    const b = await setup({}, createRisultatiLetture(mem.prisma as never, { attivo: true, log: (l) => void log.push(l), ora: () => new Date("2026-12-31T09:00:00Z") }));
    const parametri = { tipoEsame: "QUIZ", da: "2026-12-24", a: "2026-12-31" };
    const { op } = await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "sedute", parametri });
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(mem.righe.size).toBe(1);
    const r = [...mem.righe.values()][0];
    expect([r.companyId, r.tipo, r.chiave, r.operazioneId]).toEqual(["c1", "sedute", op.chiave, op.id]);
    expect(r.parametri).toEqual(parametri);
    expect(Array.isArray(r.valore) && (r.valore as unknown[]).length).toBeGreaterThan(0);
    expect(log.some((l) => /^risultato di sedute .{8} salvato \(\d+ righe\)$/.test(l))).toBe(true);
    // Fase 2: dalla lettura salvata alle righe di «Sedute d'esame».
    const vista = sedutePerVista(seduteDaLetture([{ valore: r.valore, lettoAt: r.lettoAt as Date }])!.rows);
    expect(vista.length).toBeGreaterThan(0);
    expect(vista.every((v) => /^\d{4}-\d{2}-\d{2}$/.test(v.date) && v.free >= 0)).toBe(true);
    // Stessa lettura più tardi: stessa chiave, la riga si riscrive.
    b.avanti(5 * MIN);
    const due = (await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "sedute", parametri })).op;
    await b.e.giro();
    expect((await b.stato(due.id)).stato).toBe("fatta");
    expect(mem.righe.size).toBe(1);
    expect([...mem.righe.values()][0].operazioneId).toBe(due.id);
    expect(b.f.scritture).toEqual([]);
  });

  it("piano 020 fase 3: il giro del mattino mette in coda 8 letture e sul finto riescono tutte, UN login, nessuna scrittura", async () => {
    const mem = lettureInMemoria();
    const b = await setup({}, createRisultatiLetture(mem.prisma as never, { attivo: true }));
    const chieste = new Set<string>();
    const p = createPianificatore({
      autoscuole: async () => ["c1"],
      accoda: async (c, v) => {
        const r = await b.e.accoda({ companyId: c, natura: "lettura", tipo: v.tipo, parametri: v.parametri });
        chieste.add(r.op.id);
        return { fusa: r.fusa };
      },
      giaChiesta: async () => false,
      ora: b.ora,
    });
    expect(await p.passa()).toEqual({ fascia: "mattino", accodate: 8, gia: 0 });
    expect(await p.passa()).toEqual({ fascia: "mattino", accodate: 0, gia: 8 }); // ancora in coda: si fondono
    for (let i = 0; i < 10; i++) {
      await b.e.giro();
      b.avanti(5 * MIN);
    }
    const stati = await Promise.all([...chieste].map(async (id) => { const o = await b.stato(id); return `${o.tipo}:${o.stato}:${o.ultimoEsito ?? "-"}`; }));
    expect(stati.filter((x) => !/:fatta:/.test(x))).toEqual([]);
    expect(mem.righe.size).toBe(8);
    expect(b.f.logins()).toBe(1);
    expect(b.f.scritture).toEqual([]);
  });

  it("piano 020: senza PORTALE_APPLY_READING il risultato NON si salva (regola del 22/12), la lettura resta «fatta»", async () => {
    const mem = lettureInMemoria();
    const log: string[] = [];
    const b = await setup({}, createRisultatiLetture(mem.prisma as never, { attivo: false, log: (l) => void log.push(l) }));
    const { op } = await b.e.accoda(servizi);
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(mem.righe.size).toBe(0);
    expect(log).toEqual([`risultato di servizi ${op.id.slice(-8)} NON salvato (PORTALE_APPLY_READING spento)`]);
  });

  it("parametri sbagliati → «vietato» senza aprire la sessione (zero accessi al Portale)", async () => {
    const b = await setup();
    const { op } = await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "sedute", parametri: { tipoEsame: "NUOTO" } });
    await b.e.giro();
    expect([(await b.stato(op.id)).stato, (await b.stato(op.id)).ultimoEsito]).toEqual(["ferma", "vietato"]);
    expect(b.f.hits).toEqual([]);
  });

  it("403 al login → famiglia B: ferma la coda dell'account; dopo l'attesa la sessione si riprende (stesso browser) e la lettura riesce", async () => {
    const b = await setup({ login: "firewall" });
    const { op } = await b.e.accoda(servizi);
    const altra = (await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "sedute", parametri: { tipoEsame: "GUIDA", da: "2027-01-04", a: "2027-01-08" } })).op;
    await b.e.giro();
    let s = await b.stato(op.id);
    expect([s.stato, s.ultimoEsito, s.ultimaFamiglia]).toEqual(["in-coda", "blocco", "B"]);
    expect((await b.stato(altra.id)).prossimoTentativo).toEqual(s.prossimoTentativo);
    expect(runtime!.sessionFor("c1").stopped).toBeTruthy();
    expect(b.f.logins()).toBe(1);

    await b.scenario({ login: "ok" });
    b.avanti(5 * MIN);
    await b.e.giro();
    s = await b.stato(op.id);
    expect(s.stato).toBe("fatta");
    expect(runtime!.sessionFor("c1").stopped).toBeNull();
    expect(b.f.logins()).toBe(2);
    expect(b.f.scritture).toEqual([]);
  });

  it("interruttore: Portale giù per due autoscuole → pausa per tutti; a fine pausa UNA prova leggera su una sola, poi riapertura graduale", async () => {
    const b = await setup({ portaleGiu: true });
    const { op: o1 } = await b.e.accoda(servizi);
    const { op: o2 } = await b.e.accoda({ ...servizi, companyId: "c2" });
    await b.e.giro();
    expect(b.sw.stato().stato).toBe("pausa");
    const accessi = b.f.hits.length;
    b.avanti(10 * MIN);
    await b.e.giro();
    expect(b.f.hits.length).toBe(accessi); // in pausa: nessun accesso al Portale

    await b.scenario({ portaleGiu: false });
    b.avanti(5 * MIN);
    await b.e.giro();
    const s = b.sw.stato();
    expect(s.stato).toBe("riapertura");
    expect(s.riaperte).toHaveLength(1);
    // Il giro della prova: le operazioni aspettano i 5 min dell'autoscuola provata, l'altra non è ancora riaperta.
    expect([(await b.stato(o1.id)).stato, (await b.stato(o2.id)).stato]).toEqual(["in-coda", "in-coda"]);
    for (let i = 0; i < 4; i++) {
      b.avanti(5 * MIN);
      await b.e.giro();
    }
    expect([(await b.stato(o1.id)).stato, (await b.stato(o2.id)).stato]).toEqual(["fatta", "fatta"]);
    expect(b.sw.stato().stato).toBe("chiuso");
    expect(altriPost(b.f)).toEqual([]);
  });

  describe("lista di letture (Hiro 30/12): un'escalation salta la lettura, un 403 ferma tutto", () => {
    const giorno = (n: number) => new Date(INIZIO.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const lista = (b: Awaited<ReturnType<typeof setup>>, voci: VoceLista[]) =>
      eseguiLista(voci, {
        accoda: async (v) => (await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: v.tipo, parametri: v.parametri })).op,
        leggi: (id) => b.repo.trova(id),
        // Un giro della coda ogni 6 minuti, come il worker sul vero.
        attendi: async () => {
          b.avanti(6 * MIN);
          await b.e.giro();
        },
        maxAttese: 5,
      });
    const logins = (f: PortaleFinto) => f.hits.filter((h) => h === LOGIN).length;

    it("escalation sulla prima lettura → SALTATA; la dopo parte nella stessa sessione (UN login) e riesce", async () => {
      const b = await setup({ bot: { situazionePrenotatiIgnota: true } });
      const r = await lista(b, [
        { tipo: "situazione-candidati", parametri: { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA", da: giorno(-3), a: giorno(3) } },
        { tipo: "verbali", parametri: { tipoEsame: "GUIDA", da: giorno(-7), a: giorno(0) } },
      ]);
      expect(r.fermata).toBeNull();
      expect(r.risultati.map((x) => x.esito)).toEqual(["saltata", "fatta"]);
      expect(r.risultati[0].perche).toMatch(/«escalation» \(famiglia D\)/);
      expect(logins(b.f)).toBe(1);
      expect(b.f.scritture).toEqual([]);
    });

    it("«finestra-troppo-lunga» (famiglia D) → saltata anche lei, la lista va avanti", async () => {
      const b = await setup({ bot: { situazioneRangeSempre: true } });
      const r = await lista(b, [
        { tipo: "situazione-candidati", parametri: { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA", da: giorno(-3), a: giorno(3) } },
        { tipo: "verbali", parametri: { tipoEsame: "GUIDA", da: giorno(-7), a: giorno(0) } },
      ]);
      expect(r.risultati.map((x) => [x.esito, x.perche.includes("finestra-troppo-lunga")])).toEqual([["saltata", true], ["fatta", false]]);
      expect(logins(b.f)).toBe(1);
    });

    it("403 a metà lista → STOP di tutto alla prima: nessun secondo tentativo, le letture dopo non partono", async () => {
      const b = await setup();
      const base = lista;
      let n = 0;
      // Il firewall si accende quando parte la seconda lettura (la sessione è già aperta: niente login lì).
      const conBlocco = (voci: VoceLista[]) =>
        base({ ...b, e: { ...b.e, accoda: async (r: Parameters<typeof b.e.accoda>[0]) => (++n === 2 && (await b.scenario({ firewallOra: true })), b.e.accoda(r)) } } as never, voci);
      const r = await conBlocco([
        { tipo: "pagamenti", parametri: { da: giorno(-3), a: giorno(0) } },
        { tipo: "verbali", parametri: { tipoEsame: "GUIDA", da: giorno(-7), a: giorno(0) } },
        { tipo: "situazione-candidati", parametri: { statoCandidati: "DA PRENOTARE", tipoEsame: "GUIDA" } },
      ]);
      expect(r.risultati.map((x) => x.esito)).toEqual(["fatta", "ferma-tutto", "non-partita"]);
      expect(r.fermata).toMatch(/^verbali: riprogrammata dopo «blocco» \(famiglia B\)/);
      const s2 = await b.repo.trova(r.risultati[1].opId!);
      expect([s2!.tentativi, s2!.ultimaFamiglia]).toEqual([1, "B"]);
      expect(logins(b.f)).toBe(1);
      expect(b.f.scritture).toEqual([]);
    });
  });
});
