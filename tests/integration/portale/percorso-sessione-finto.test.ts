/**
 * REG-882 — il percorso fisso sulla SESSIONE PERSISTENTE (giro del mattino
 * «sulla stessa sessione», Hiro 23/12) contro il Portale FINTO. Niente DB,
 * niente Internet.
 */
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { runPercorsoSuSessione } from "@/lib/portale/reading/percorso";
import { closeAllPortaleSessions, memoryStore, PortaleSession } from "@/lib/portale/session";

import { FINTO_PIN, SUPE, startPortaleFinto, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(120_000);

const deps = {
  getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: null }),
  loadSecret: async () => ({ username: "UTENTE", password: "segreta" }),
  recordCheck: async () => undefined,
} as unknown as PortaleReaderDeps;

let finto: PortaleFinto | null = null;
let session: PortaleSession | null = null;
afterEach(async () => {
  await session?.close();
  session = null;
  await closeAllPortaleSessions();
  await finto?.close();
  finto = null;
});

const LOGIN = "POST /SSO/SSOLogin/Login_initAction.action";
const PIN = "POST /SSO/SSOLogin/Pin_executePinValidation.action";
const ALLOWED = [LOGIN, "POST /SSO/SSOLogin/DispatcherEntry_executeDispatch.action", PIN, `POST ${SUPE.situazione}`, `POST ${SUPE.prenCandidato}`];
const opts = { pause: async () => undefined, today: new Date("2027-01-02T10:00:00Z") };

type Extra = { pinHome?: boolean; supeDaPatenti?: "scheda" | "home"; loginPubblica?: boolean };
async function setup(supe: "ok" | "patenti-menu" = "ok", situazione?: "readonly", extra: Extra = {}) {
  // Portale vero 24/12: SUPE si apre dal menu di Richiesta patenti (scenario di default dei giri vecchi).
  finto = await startPortaleFinto({ login: "ok", pin: "ok", supe, situazione, supeDaPatenti: "scheda", ...extra });
  let clock = 0;
  session = new PortaleSession({
    companyId: "c1",
    origin: finto.origin,
    deps,
    store: memoryStore(),
    authWaitMs: 3_000,
    screenshots: false,
    pinProvider: () => FINTO_PIN,
    maxPinSubmits: 2,
    now: () => clock,
  });
  return { f: finto, s: session, tick: (ms: number) => (clock += ms) };
}

describe("percorso sulla sessione persistente", () => {
  it("sessione già aperta: nessun login nuovo, percorso completo, solo i POST approvati", async () => {
    const { f, s } = await setup();
    await s.run("accesso", async (page) => page.title());
    const r = await runPercorsoSuSessione(s, opts);
    expect(r.login).toBe("riusata");
    expect(r.outcome).toBe("completo");
    expect(f.logins()).toBe(1);
    const posts = f.hits.filter((h) => h.startsWith("POST "));
    for (const p of posts) expect(ALLOWED).toContain(p);
    expect(posts.filter((p) => p === LOGIN)).toHaveLength(1);
    expect(posts.filter((p) => p === `POST ${SUPE.situazione}`)).toHaveLength(1);
    expect(r.summary).toMatchObject({ examSessions: 2, candidates: 4 });
    // Le intestazioni della Situazione candidati sono nella struttura mascherata, i valori no.
    const out = JSON.stringify({ steps: r.steps, summary: r.summary, structure: r.structure });
    expect(out).toContain("Stato Candidato");
    for (const v of ["ESEMPIO", "XMPNUO80A01L219X"]) expect(out).not.toContain(v);
  });

  it("due giri sulla stessa sessione: il PIN non si rimanda e nessun login in più", async () => {
    const { f, s } = await setup();
    const a = await runPercorsoSuSessione(s, opts);
    const b = await runPercorsoSuSessione(s, opts);
    expect([a.login, b.login]).toEqual(["fatto", "riusata"]);
    expect([a.stop, b.stop]).toEqual([null, null]);
    expect([a.outcome, b.outcome]).toEqual(["completo", "completo"]);
    expect(f.logins()).toBe(1);
    expect(f.hits.filter((h) => h === PIN)).toHaveLength(1);
  });

  it("sessione scaduta nella notte: UN login e il percorso prosegue", async () => {
    const { f, s, tick } = await setup();
    await s.run("accesso", async (page) => page.title());
    tick(12 * 60 * 60_000);
    f.expireSessions();
    const r = await runPercorsoSuSessione(s, opts);
    expect(r.login).toBe("fatto");
    expect(r.outcome).toBe("completo");
    expect(f.logins()).toBe(2);
  });

  it("sessione ferma: il percorso non parte e non fa richieste", async () => {
    const { f, s } = await setup();
    s.stopped = "fermata a mano";
    const before = f.hits.length;
    const r = await runPercorsoSuSessione(s, opts);
    expect(r).toMatchObject({ login: "nessuno", outcome: "fermo", stop: "fermata a mano" });
    expect(f.hits.length).toBe(before);
  });

  it("solo Situazione candidati, solo sessione aperta: UNA ricerca, intestazioni e righe, niente altre pagine", async () => {
    const { f, s } = await setup();
    await s.run("accesso", async (page) => page.title());
    const r = await runPercorsoSuSessione(s, { ...opts, only: "situazione", noLogin: true });
    expect(r).toMatchObject({ login: "riusata", outcome: "completo" });
    expect(r.steps.map((x) => x.step)).toEqual(["2 Richiesta patenti", "3 SUPE menu", "5 situazione candidati", "5 ricerca situazione", "5 esito"]);
    const posts = f.hits.filter((h) => h.startsWith("POST "));
    expect(posts.filter((p) => p === `POST ${SUPE.situazione}`)).toHaveLength(1);
    expect(posts.some((p) => p === `POST ${SUPE.prenCandidato}`)).toBe(false);
    expect(f.hits).not.toContain(`GET ${SUPE.sedute}`);
    expect(f.logins()).toBe(1);
    const esito = JSON.parse(r.steps.find((x) => x.step === "5 esito")!.note!);
    expect(esito.tables).toEqual([expect.objectContaining({ rows: 4, candidati: 4, headers: expect.arrayContaining(["Cognome", "Stato Candidato", "Data Sess."]) })]);
    expect(esito.pager).toMatchObject({ rows: 4, hiddenRows: 0 });
    expect(JSON.stringify(r.steps)).not.toContain("ESEMPIO");
  });

  it("solo sessione aperta ma scaduta: si ferma, nessun login, nessuna pagina", async () => {
    const { f, s } = await setup();
    await s.run("accesso", async (page) => page.title());
    f.expireSessions();
    const r = await runPercorsoSuSessione(s, { ...opts, only: "situazione", noLogin: true });
    expect(r).toMatchObject({ login: "nessuno", outcome: "fermo" });
    expect(r.stop).toMatch(/scaduta/);
    expect(f.logins()).toBe(1);
    expect(f.hits.some((h) => h.includes("/prenotazione/"))).toBe(false);
  });

  it("Richiesta patenti disponibile: dopo il PIN si arriva al suo menu e si prosegue (Portale vero, 23/12 sera)", async () => {
    const { f, s } = await setup("patenti-menu");
    await s.run("accesso", async (page) => page.title());
    const r = await runPercorsoSuSessione(s, { ...opts, only: "situazione", noLogin: true });
    expect(r).toMatchObject({ login: "riusata", outcome: "completo" });
    expect(r.steps[0]).toMatchObject({ step: "2 Richiesta patenti", path: "/RichiestaPatenti/menu/LoadMenu_execute.action" });
    expect(f.hits.filter((h) => h === `POST ${SUPE.situazione}`)).toHaveLength(1);
  });

  it("browser nuovo su sessione recente (processo ripartito): nessun controllo, home → HOME → servizi → SUPE → Situazione Candidati, nessun login", async () => {
    finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu", loginPubblica: true });
    const store = memoryStore();
    const mk = () => new PortaleSession({ companyId: "c1", origin: finto!.origin, deps, store, authWaitMs: 3_000, screenshots: false, pinProvider: () => FINTO_PIN, maxPinSubmits: 2, now: () => 0 });
    const s1 = mk();
    await s1.run("accesso", async (page) => page.title());
    await s1.close();
    session = mk();
    const lines: string[] = [];
    const r = await runPercorsoSuSessione(session, { ...opts, only: "arrivo-situazione", log: (l: string) => lines.push(l) });
    expect(r).toMatchObject({ login: "riusata", outcome: "completo", stop: null });
    expect(r.steps.map((x) => x.step)).toEqual(["3 SUPE menu", "5 situazione candidati", "5 intestazioni"]);
    expect(lines.join("\n")).toMatch(/PASSO 1: home del Portale \(inizio\)/);
    expect(finto.logins()).toBe(1);
    expect(finto.hits).not.toContain(`POST ${SUPE.situazione}`);
  });

  it("ricerca coi filtri di default: arrivo a clic, UN POST di ricerca senza toccare i campi, intestazioni e righe senza valori", async () => {
    finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu", loginPubblica: true });
    session = new PortaleSession({ companyId: "c1", origin: finto.origin, deps, store: memoryStore(), authWaitMs: 3_000, screenshots: false, pinProvider: () => FINTO_PIN, maxPinSubmits: 2, now: () => 0 });
    const r = await runPercorsoSuSessione(session, {
      ...opts,
      only: "ricerca-situazione",
      filtriSituazione: { "Tipo Sessione": "CONSEGUIMENTO", "Conseguimento Esame": "PATENTE", "Stato Candidati": "PRENOTATI" },
      tipiEsame: ["QUIZ", "GUIDA"],
    });
    expect(r).toMatchObject({ outcome: "completo", stop: null });
    expect(r.steps.map((x) => x.step)).toEqual(["3 SUPE menu", "5 situazione candidati", "5 intestazioni", "5 ricerca QUIZ", "5 ricerca QUIZ tabella", "5 ricerca GUIDA", "5 ricerca GUIDA tabella"]);
    expect(finto.hits.filter((h) => h === `POST ${SUPE.situazione}`)).toHaveLength(2);
    const note = JSON.parse(r.steps[4].note!);
    expect(note.tabelle[0].rows).toBeGreaterThan(0);
    expect(JSON.stringify(r.steps)).not.toMatch(/XMPNUO|ESEMPIO|AUTOSCUOLA FINTA/);
  });

  it("ricognizione: voci cliccate per etichetta, una cattura e una struttura per schermata, nessun POST di scrittura; bottoni di scrittura rifiutati", async () => {
    const os = await import("os");
    const fs = await import("fs");
    const path = await import("path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ric-"));
    finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu" });
    session = new PortaleSession({ companyId: "c1", origin: finto.origin, deps, store: memoryStore(), authWaitMs: 3_000, screenshots: false, pinProvider: () => FINTO_PIN, maxPinSubmits: 2, now: () => 0 });
    const r = await runPercorsoSuSessione(session, { ...opts, only: "ricognizione", ricognizioneDir: dir, clic: ["Accesso ai servizi", "Sistema Unico Prenotazione Esame", "Situazione Candidati", "Ricerca"] });
    expect(r.outcome).toBe("fermo");
    expect(r.stop).toMatch(/Ricerca.*non si clicca/);
    const files = fs.readdirSync(dir).sort();
    expect(files.filter((f) => f.endsWith(".json"))).toHaveLength(4);
    const st = JSON.parse(fs.readFileSync(path.join(dir, files.find((f) => f.startsWith("03-") && f.endsWith(".json"))!), "utf8"));
    expect(st.campi.some((c: { tipo: string }) => c.tipo === "tendina")).toBe(true);
    expect(finto.hits.filter((h) => h.startsWith("POST /prenotazione/"))).toEqual([]);
    expect(fs.readFileSync(path.join(dir, files.find((f) => f.startsWith("03-") && f.endsWith(".txt"))!), "utf8")).not.toMatch(/XMPNUO|AUTOSCUOLA FINTA/);
  });

  it("ricognizione, browser unico: riga scelta a caso e «Dettaglio» in due giri, il Portale riceve la riga (24/12 sera)", async () => {
    const os = await import("os");
    const fs = await import("fs");
    const path = await import("path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ric-"));
    finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu", situazione: "dettaglio" });
    session = new PortaleSession({ companyId: "c1", origin: finto.origin, deps, store: memoryStore(), authWaitMs: 3_000, screenshots: false, pinProvider: () => FINTO_PIN, maxPinSubmits: 2, now: () => 0 });
    const memo = new Map<string, string>();
    const base = { ...opts, only: "ricognizione" as const, ricognizioneDir: dir, memo, nomiDaMascherare: ["AUTOSCUOLA FINTA"] };
    const r1 = await runPercorsoSuSessione(session, { ...base, clic: ["Accesso ai servizi", "Sistema Unico Prenotazione Esame", "Situazione Candidati", "ricerca:Ricerca"] });
    expect(r1).toMatchObject({ outcome: "completo", stop: null });
    const r2 = await runPercorsoSuSessione(session, { ...base, noLogin: true, clic: ["seleziona-riga", "ricerca:Dettaglio"] });
    expect(r2).toMatchObject({ outcome: "completo", stop: null });
    const txt = fs.readdirSync(dir).filter((f) => f.endsWith(".txt")).sort().map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
    expect(txt).not.toMatch(/ERRORE-SELEZIONE/);
    expect(txt).toMatch(/DETTAGLIO-RIGA-\d/);
  });

  it("sessione salvata ferma da oltre 30 minuti: nessun controllo con i suoi cookie, si va dritti al login", async () => {
    const { f, s, tick } = await setup("patenti-menu");
    await s.run("accesso", async (page) => page.title());
    const before = f.hits.length;
    tick(31 * 60_000);
    const r = await runPercorsoSuSessione(s, { ...opts, only: "arrivo-situazione" });
    expect(r.login).toBe("fatto");
    // Dopo la pausa, la prima richiesta è la home (verso il login), non un controllo delle app.
    expect(f.hits[before]).toBe("GET /web/portale-automobilista/home");
  });

  it("campi data in sola lettura: stop subito col motivo, nessuna ricerca", async () => {
    const { f, s } = await setup("patenti-menu", "readonly", { supeDaPatenti: "scheda" });
    await s.run("accesso", async (page) => page.title());
    const t0 = Date.now();
    const r = await runPercorsoSuSessione(s, { ...opts, only: "situazione", noLogin: true });
    // Niente attesa di 45 s sul calendario (23/12); il giro a clic dura di più del vecchio a indirizzi.
    expect(Date.now() - t0).toBeLessThan(35_000);
    expect(r.outcome).toBe("fermo");
    expect(r.stop).toMatch(/sola lettura/);
    expect(r.stop).toMatch(/"datepicker":true/);
    expect(f.hits).not.toContain(`POST ${SUPE.situazione}`);
  });

  it("campi data in sola lettura con readonlyDates «dom»: data scritta nel campo, UNA ricerca, esito letto", async () => {
    const { f, s } = await setup("patenti-menu", "readonly", { supeDaPatenti: "scheda" });
    await s.run("accesso", async (page) => page.title());
    const r = await runPercorsoSuSessione(s, { ...opts, only: "situazione", noLogin: true, readonlyDates: "dom" });
    expect(r.outcome).toBe("completo");
    expect(f.hits.filter((h) => h === `POST ${SUPE.situazione}`)).toHaveLength(1);
    expect(r.summary).toMatchObject({ candidates: 4 });
  });

  it("giro delle 9:30: sedute + situazione nello stesso browser, UNA ricerca, niente pren. candidato né verbali", async () => {
    const { f, s } = await setup("patenti-menu", "readonly");
    await s.run("accesso", async (page) => page.title());
    const r = await runPercorsoSuSessione(s, { ...opts, only: "sedute-situazione", readonlyDates: "dom" });
    expect(r.outcome).toBe("completo");
    expect(r.steps.map((x) => x.step)).toEqual(["2 Richiesta patenti", "3 SUPE menu", "4 sedute", "4 paginazione", "5 situazione candidati", "5 ricerca situazione", "5 esito"]);
    expect(f.hits.filter((h) => h.startsWith("POST /prenotazione/"))).toEqual([`POST ${SUPE.situazione}`]);
    expect(f.hits).not.toContain(`GET ${SUPE.verbaliAperti}`);
    expect(r.summary).toMatchObject({ examSessions: 2, candidates: 4 });
  });
});
