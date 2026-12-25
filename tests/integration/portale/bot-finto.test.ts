/**
 * REG-882 — BOT del Portale (piano 015, fase 1) contro il Portale FINTO con le pagine della
 * ricognizione (`portale-finto-bot.ts`). Niente DB, niente Internet, niente Portale vero.
 *
 * Va lanciato con una HOME temporanea (il blocco `~/.reglo-portale/niente-login` vero non si tocca).
 */
import fs from "fs";
import os from "os";
import path from "path";

import { eseguiFlussoBot } from "@/lib/portale/bot/esegui";
import { leggiServizi } from "@/lib/portale/bot/flussi/servizi";
import { riscontroBot } from "@/lib/portale/bot/messaggi";
import { mieiPagamenti, verificaPagamenti } from "@/lib/portale/bot/flussi/pagamenti";
import { cercaPratica, cercaPrenotazioniPatente } from "@/lib/portale/bot/flussi/pratica";
import { anteprimaPrenotazione, candidatiDelGruppo, candidatoPrenotazione, dettaglioSeduta, sessioniApprovate, situazioneCandidati, verbaliCandidato } from "@/lib/portale/bot/flussi/supe";
import { verbaliSvolti } from "@/lib/portale/bot/flussi/verbali";
import { entraInApp } from "@/lib/portale/bot/ingresso";
import { clicVoce } from "@/lib/portale/bot/pagina";
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { closeAllPortaleSessions, memoryStore, PortaleSession } from "@/lib/portale/session";

import { FINTO_PIN, startPortaleFinto, type FintoScenario, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(180_000);

const controlli: [string, boolean, string | null][] = [];
const deps = {
  getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: null }),
  loadSecret: async () => ({ username: "UTENTE", password: "segreta" }),
  recordCheck: async (c: string, ok: boolean, m: string | null) => void controlli.push([c, ok, m]),
} as unknown as PortaleReaderDeps;
beforeEach(() => void controlli.splice(0));

let finto: PortaleFinto | null = null;
let session: PortaleSession | null = null;
afterEach(async () => {
  await session?.close();
  session = null;
  await closeAllPortaleSessions();
  await finto?.close();
  finto = null;
});

beforeAll(() => {
  // Mai sulla HOME vera: il file del blocco al login lì c'è e deve restare.
  if (fs.existsSync(path.join(os.homedir(), ".reglo-portale", "niente-login"))) throw new Error("Lanciare con HOME temporanea (HOME=$(mktemp -d))");
});

const LOGIN = "POST /SSO/SSOLogin/Login_initAction.action";
const SEMPRE_AMMESSI = [LOGIN, "POST /SSO/SSOLogin/DispatcherEntry_executeDispatch.action", "POST /SSO/SSOLogin/Pin_executePinValidation.action"];

async function setup(extra: Partial<FintoScenario> = {}, sessione: { portaleGiuRiprovaMs?: number } = {}) {
  finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu", bot: true, ...extra });
  session = new PortaleSession({
    ...sessione,
    companyId: "c1",
    origin: finto.origin,
    deps,
    store: memoryStore(),
    authWaitMs: 3_000,
    screenshots: false,
    pinProvider: () => FINTO_PIN,
    maxPinSubmits: 2,
  });
  return { f: finto, s: session };
}

/** POST arrivati al finto oltre a login, passaggio SSO e PIN. */
const altriPost = (f: PortaleFinto) => f.hits.filter((h) => h.startsWith("POST ") && !SEMPRE_AMMESSI.includes(h));

describe("bot, base e processo 0 (mappa dei servizi)", () => {
  it("un login, area riservata → «Accesso ai servizi»: elenco delle app, nessuna mancante, nessun POST", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.login).toBe("fatto");
    expect(r.valore.mancanti).toEqual([]);
    expect(r.valore.app).toEqual(expect.arrayContaining(["Sistema Unico Prenotazione Esame", "Richiesta patenti", "Pagamento pratiche online PagoPA"]));
    expect(f.logins()).toBe(1);
    expect(altriPost(f)).toEqual([]);
    expect(f.scritture).toEqual([]);
  });

  it("blocco al login automatico (niente-login): nessun login, esito «login»", async () => {
    const { f, s } = await setup();
    const dir = path.join(os.homedir(), ".reglo-portale");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "niente-login"), "");
    try {
      const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.tipo).toBe("login");
      expect(f.logins()).toBe(0);
    } finally {
      fs.rmSync(path.join(dir, "niente-login"));
    }
  });

  it("SUPE chiusa (la pagina vera del 25/12 su `/prenotazione`): «portale-non-disponibile», non un login fallito", async () => {
    const { f, s } = await setup({ bot: { supeChiusa: true } });
    const r = await eseguiFlussoBot(s, "supe", (ctx) => entraInApp(ctx, "supe", "2"));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.tipo).toBe("portale-non-disponibile");
      expect(r.login).toBe("fatto");
      expect(riscontroBot(r.tipo)).toMatchObject({ riprovaDaSolo: true, daGuardare: false });
    }
    expect(f.hits).toContain("GET /prenotazione");
    expect(f.logins()).toBe(1);
    // Credenziali intatte: nessun «ultimo accesso fallito», sessione viva.
    expect(controlli.filter((c) => !c[1])).toEqual([]);
    expect(s.stopped).toBeNull();
    // Il Portale riapre: stessa sessione, nessun login nuovo.
    await fetch(`${f.origin}/__scenario`, { method: "POST", body: JSON.stringify({ bot: true }) });
    const r2 = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r2.ok && r2.login).toBe("riusata");
    expect(f.logins()).toBe(1);
  });

  it("Portale giù già al posto della home (prima del login): «portale-non-disponibile», credenziali intatte, si riprova più tardi", async () => {
    const { f, s } = await setup({ portaleGiu: true }, { portaleGiuRiprovaMs: 60 * 60_000 });
    const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.tipo).toBe("portale-non-disponibile");
    expect(f.logins()).toBe(0);
    expect(controlli.filter((c) => !c[1])).toEqual([]);
    expect(s.stopped).toBeNull();
    // Subito dopo: niente nuovo tentativo di login (si aspetta), stesso esito.
    const r2 = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(!r2.ok && r2.tipo).toBe("portale-non-disponibile");
    expect(f.hits.filter((h) => h === "GET /web/portale-automobilista/home")).toHaveLength(1);
  });

  it("Portale giù e poi di nuovo su: passata l'attesa, UN login e si legge", async () => {
    const { f, s } = await setup({ portaleGiu: true }, { portaleGiuRiprovaMs: 0 });
    const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(!r.ok && r.tipo).toBe("portale-non-disponibile");
    await fetch(`${f.origin}/__scenario`, { method: "POST", body: JSON.stringify({ portaleGiu: false }) });
    const r2 = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r2.ok && r2.login).toBe("fatto");
    expect(f.logins()).toBe(1);
  });

  it("un tasto vietato non si preme: «Stampa» del Foglio Rosa", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "stampa", async (ctx) => {
      await entraInApp(ctx, "patenti", "6");
      await clicVoce(ctx, "Stampa", "6 stampa");
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.tipo).toBe("vietato");
    expect(f.scritture).toEqual([]);
  });
});

describe("bot, processo 6 (pratica e prenotazioni)", () => {
  it("pratica per Marca Operativa: dettaglio con stato e foglio rosa; poi uscita dal logo e servizi, sulla stessa sessione", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "pratica", (ctx) => cercaPratica(ctx, { marcaOperativa: "99XX000001" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valore).toEqual({
      esito: "dettaglio",
      pratica: {
        marcaOperativa: "99XX000001",
        statoRichiesta: "ATTIVO",
        tipologiaPagamento: "PAGOPA",
        estremoPagamento: "EP0000000001",
        foglioRosa: { codice: "FR0000001", emissione: "10/11/2026", scadenza: "10/11/2027" },
        durataEsercitazioni: "120",
      },
    });
    // Nessun valore letto nei passi (solo percorsi e numeri).
    expect(JSON.stringify(r.passi)).not.toMatch(/FR0000001|99XX000001|ESEMPIO/);
    // Seconda operazione: dal dettaglio della pratica alla mappa dei servizi, senza login nuovo.
    const r2 = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.login).toBe("riusata");
    expect(f.logins()).toBe(1);
    expect(altriPost(f)).toEqual(["POST /RichiestaPatenti/richiestaEsame/Read_paging.action"]);
    expect(f.scritture).toEqual([]);
  });

  it("pratica che non c'è: «nessuna», senza errore", async () => {
    const { s } = await setup();
    const r = await eseguiFlussoBot(s, "pratica", (ctx) => cercaPratica(ctx, { marcaOperativa: "99XX999999" }));
    expect(r.ok && r.valore).toEqual({ esito: "nessuna" });
  });

  it("Prenotazione → Gestione per stato e date: RILASCIATA con righe, APPROVATA vuota; mai Visualizza", async () => {
    const { f, s } = await setup();
    const a = new Date("2026-12-24T10:00:00Z");
    const da = new Date("2026-11-24T10:00:00Z");
    const r = await eseguiFlussoBot(s, "prenotazioni", (ctx) => cercaPrenotazioniPatente(ctx, { stato: "RILASCIATA", da, a }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valore).toHaveLength(2);
    expect(r.valore[0]).toMatchObject({ marcaOperativa: "99XX000011", stato: "RILASCIATA", dataVariazioneStato: "10/12/2026", presenzaFirma: "S" });
    const r2 = await eseguiFlussoBot(s, "prenotazioni", (ctx) => cercaPrenotazioniPatente(ctx, { stato: "APPROVATA", da, a }));
    expect(r2.ok && r2.valore).toEqual([]);
    expect(altriPost(f)).toEqual(["POST /RichiestaPatenti/prenotazionePatente/Read_paging.action", "POST /RichiestaPatenti/prenotazionePatente/Read_paging.action"]);
    expect(f.scritture).toEqual([]);
  });
});

describe("bot, processo 2 (SUPE)", () => {
  it("Situazione Candidati: gruppi per abilitazione, poi il Dettaglio di un gruppo (TEORIA) e la ricerca GUIDA", async () => {
    const { f, s } = await setup();
    const g = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "DA PRENOTARE", tipoEsame: "TEORIA" }));
    expect(g.ok && g.valore.map((x) => [x.abilitazione, x.candidati])).toEqual([["B", 2], ["AM", 1]]);
    const c = await eseguiFlussoBot(s, "candidati", (ctx) => candidatiDelGruppo(ctx, { statoCandidati: "DA PRENOTARE", tipoEsame: "TEORIA" }, 0));
    expect(c.ok).toBe(true);
    if (c.ok) {
      expect(c.valore).toHaveLength(2);
      expect(c.valore[0]).toMatchObject({ marcaOperativa: "99XX000002", codiceFiscale: "XMPBTE90A01L219X", scadenza: "01/06/2027", tipoEsame: "TEORIA" });
      expect(JSON.stringify(c.passi)).not.toMatch(/99XX|XMPBTE|ESEMPIO/);
    }
    const guida = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "DA PRENOTARE", tipoEsame: "GUIDA" }));
    expect(guida.ok && guida.valore).toHaveLength(1);
    expect(f.logins()).toBe(1);
    expect(f.scritture).toEqual([]);
  });

  it("Dettaglio di Situazione Candidati in errore (come sul vero il 24/12 20:43): stop «portale», nessun nuovo tentativo", async () => {
    const { f, s } = await setup({ bot: { dettaglioSituazioneKo: true } });
    const c = await eseguiFlussoBot(s, "candidati", (ctx) => candidatiDelGruppo(ctx, { statoCandidati: "DA PRENOTARE", tipoEsame: "GUIDA" }, 0));
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.tipo).toBe("portale");
    expect(f.hits.filter((h) => h.includes("ReadSituazioneCandidati_pagingSituazioneCandidati"))).toHaveLength(1);
  });

  it("Sessioni Approvate: ricerca QUIZ e Dettaglio (solo i nostri candidati); GUIDA vuota", async () => {
    const { f, s } = await setup();
    const da = new Date("2027-01-10T10:00:00Z");
    const a = new Date("2027-01-17T10:00:00Z");
    const r = await eseguiFlussoBot(s, "sedute", (ctx) => sessioniApprovate(ctx, { tipoEsame: "QUIZ", da, a }));
    expect(r.ok && r.valore.map((x) => [x.data, x.esame, x.candidatiPrenotati, x.stato])).toEqual([["15/01/2027", "QUIZ", "148", "APPROVATA"]]);
    const d = await eseguiFlussoBot(s, "seduta", (ctx) => dettaglioSeduta(ctx, { tipoEsame: "QUIZ", da, a }, 0));
    expect(d.ok).toBe(true);
    if (d.ok) {
      expect(d.valore.turni).toHaveLength(2);
      expect(d.valore.candidati).toEqual([expect.objectContaining({ marcaOperativa: "99XX000001", turno: "1", lingua: "ITALIANO" })]);
      expect(d.valore.altriCandidati).toBe(1);
      expect(d.valore.testata["Data Sess."]).toBe("15/01/2027");
    }
    const g = await eseguiFlussoBot(s, "sedute", (ctx) => sessioniApprovate(ctx, { tipoEsame: "GUIDA", da, a }));
    expect(g.ok && g.valore).toEqual([]);
    expect(f.scritture).toEqual([]);
  });

  it("Pren. Esame da Candidato: A con prenotazione APPROVATA e un verbale, B prenotabile senza verbali, sconosciuto = null", async () => {
    const { s } = await setup();
    const a = await eseguiFlussoBot(s, "cand", (ctx) => candidatoPrenotazione(ctx, { marcaOperativa: "99XX000001" }));
    expect(a.ok && a.valore).toMatchObject({ stato: "APPROVATA", nuovaPrenotazione: false, dettaglioPrenotazione: true });
    const va = await eseguiFlussoBot(s, "verbali", (ctx) => verbaliCandidato(ctx, { marcaOperativa: "99XX000001" }));
    expect(va.ok && va.valore).toEqual([expect.objectContaining({ tipoEsame: "QUIZ", numeroVerbale: "77", statoVerbale: "APERTO" })]);
    const b = await eseguiFlussoBot(s, "cand", (ctx) => candidatoPrenotazione(ctx, { marcaOperativa: "99XX000002" }));
    expect(b.ok && b.valore).toMatchObject({ stato: null, nuovaPrenotazione: true });
    const vb = await eseguiFlussoBot(s, "verbali", (ctx) => verbaliCandidato(ctx, { marcaOperativa: "99XX000002" }));
    expect(vb.ok && vb.valore).toEqual([]);
    const x = await eseguiFlussoBot(s, "cand", (ctx) => candidatoPrenotazione(ctx, { marcaOperativa: "99XX999999" }));
    expect(x.ok && x.valore).toBeNull();
  });

  it("Nuova Prenotazione → «Avanti» → riepilogo: si legge e ci si ferma, «Conferma» mai premuto", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "anteprima", (ctx) => anteprimaPrenotazione(ctx, { marcaOperativa: "99XX000002", sessione: (ss) => ss.findIndex((x) => Number(x.candidatiPrenotati) < Number(x.candidatiPossibili)) }));
    expect(r.ok).toBe(true);
    if (!r.ok || !r.valore) return;
    expect(r.valore.sessioni).toHaveLength(2);
    expect(r.valore.riepilogo).toMatchObject({
      campi: expect.objectContaining({ "Data Sess.": "20/01/2027", "Tipo Esame": "QUIZ", "Cand. Prenotati": "120" }),
      lingue: ["FRANCESE", "ITALIANO", "TEDESCO"],
      supportiAudio: ["NO", "ITALIANO", "IN LINGUA"],
      turni: ["1 - B", "2 - B", "3 - B"],
      confermaPresente: true,
    });
    expect(f.hits.filter((h) => h.startsWith("POST /prenotazione/prenotazioneCandidatoEP/Select_viewNuovaPrenotazione"))).toHaveLength(1);
    expect(f.scritture).toEqual([]);
    // Il candidato A ha già una prenotazione: niente «Nuova Prenotazione», stop senza clic.
    const a = await eseguiFlussoBot(s, "anteprima", (ctx) => anteprimaPrenotazione(ctx, { marcaOperativa: "99XX000001", sessione: () => 0 }));
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.tipo).toBe("portale");
    expect(f.scritture).toEqual([]);
  });
});

describe("bot, processo 7 (verbali svolti, solo ricerca)", () => {
  it("QUIZ negli ultimi 7 giorni: due verbali; GUIDA: nessuno; mai il Dettaglio del verbale", async () => {
    const { f, s } = await setup();
    const a = new Date("2026-12-24T10:00:00Z");
    const da = new Date("2026-12-17T10:00:00Z");
    const q = await eseguiFlussoBot(s, "verbali", (ctx) => verbaliSvolti(ctx, { tipoEsame: "QUIZ", da, a }));
    expect(q.ok && q.valore.map((v) => [v.data, v.numero, v.stato])).toEqual([["20/12/2026", "101", "CHIUSO"], ["22/12/2026", "102", "CHIUSO"]]);
    const g = await eseguiFlussoBot(s, "verbali", (ctx) => verbaliSvolti(ctx, { tipoEsame: "GUIDA", da, a }));
    expect(g.ok && g.valore).toEqual([]);
    expect(f.scritture).toEqual([]);
  });
});

describe("bot, processo 1 (Portale dei pagamenti, sola lettura)", () => {
  it("Verifica Pagamenti con gli estremi dietro ai numeri; nessun POST e nessun PIN", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "verifica", (ctx) => verificaPagamenti(ctx, { estremi: true }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valore.altrePagine).toBe(false);
    expect(r.valore.tariffe).toEqual([
      expect.objectContaining({ tariffa: "N001 - Conseguimento patente", automatico: 2, manuale: 0, estremiAutomatico: ["EPA000000001", "EPA000000002"] }),
      expect.objectContaining({ tariffa: "N002 - Duplicato", automatico: 0, manuale: 1, estremiManuale: ["EPM100000001"] }),
    ]);
    expect(altriPost(f)).toEqual([]);
    expect(f.hits.filter((h) => h.includes("Pin_execute"))).toHaveLength(0);
    expect(f.scritture).toEqual([]);
  });

  it("I Miei Pagamenti a finestre di 7 giorni; un intervallo troppo lungo non parte", async () => {
    const { f, s } = await setup();
    const a = new Date("2026-12-24T10:00:00Z");
    const r = await eseguiFlussoBot(s, "miei", (ctx) => mieiPagamenti(ctx, { da: new Date("2026-12-04T10:00:00Z"), a }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valore.finestre).toBe(3);
    expect(r.valore.richieste).toHaveLength(21);
    expect(new Set(r.valore.richieste.map((x) => x.stato))).toEqual(new Set(["PAGATA", "BRUCIATA"]));
    const lungo = await eseguiFlussoBot(s, "miei", (ctx) => mieiPagamenti(ctx, { da: new Date("2026-10-01T10:00:00Z"), a }));
    expect(lungo.ok).toBe(false);
    if (!lungo.ok) expect(lungo.tipo).toBe("vietato");
    expect(altriPost(f)).toEqual([]);
    expect(f.scritture).toEqual([]);
  });
});
