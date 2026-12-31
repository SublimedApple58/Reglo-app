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
import { iuvDisaggregati, mieiPagamenti, verificaPagamenti } from "@/lib/portale/bot/flussi/pagamenti";
import { eseguiLettura } from "@/lib/portale/coda/letture";
import { cercaPratica, cercaPrenotazioniPatente, esercitazioniGuida } from "@/lib/portale/bot/flussi/pratica";
import { anteprimaPrenotazione, candidatiDelGruppo, candidatoPrenotazione, dettaglioSeduta, sessioniApprovate, sessioniGuideOraliScritti, sessioniQuizInterne, situazioneCandidati, verbaliCandidato } from "@/lib/portale/bot/flussi/supe";
import { verbaliDettaglio, verbaliSvolti } from "@/lib/portale/bot/flussi/verbali";
import { entraInApp } from "@/lib/portale/bot/ingresso";
import { clicVoce, esitoRicerca, invia, scriviData } from "@/lib/portale/bot/pagina";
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

async function setup(extra: Partial<FintoScenario> = {}, sessione: { portaleGiuRiprovaMs?: number; minLoginGapMs?: number; now?: () => number } = {}) {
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

  it("[VERO 29/12 11:49] dopo la mappa dei servizi l'elenco resta aperto: il giro dopo NON lo richiude ed entra in SUPE", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r.ok).toBe(true);
    const r2 = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r2.ok).toBe(true);
    const da = new Date("2027-01-10T10:00:00Z");
    const a = new Date("2027-01-17T10:00:00Z");
    const g = await eseguiFlussoBot(s, "sedute", (ctx) => sessioniApprovate(ctx, { tipoEsame: "GUIDA", da, a }));
    expect(g.ok && g.valore).toEqual([]);
    expect(f.logins()).toBe(1);
    expect(f.scritture).toEqual([]);
  });

  it("[VERO 29/12 12:13] sessione scaduta dal Portale: l'app porta alla home pubblica da non collegati → «sessione», nessun rientro; il giro dopo fa UN login", async () => {
    const { f, s } = await setup({}, { minLoginGapMs: 0 });
    expect((await eseguiFlussoBot(s, "servizi", leggiServizi)).ok).toBe(true);
    f.expireSessions();
    const r = await eseguiFlussoBot(s, "supe", (ctx) => entraInApp(ctx, "supe", "2"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.tipo).toBe("sessione");
    const r2 = await eseguiFlussoBot(s, "supe", (ctx) => entraInApp(ctx, "supe", "2"));
    expect(r2.ok).toBe(true);
    expect(f.logins()).toBe(2);
    expect(f.scritture).toEqual([]);
  });

  it("[VERO 29/12] sessione ferma da più di 15 min: al giro dopo niente clic per scoprirlo, login diretto", async () => {
    let t = Date.now();
    const { f, s } = await setup({}, { minLoginGapMs: 0, now: () => t });
    expect((await eseguiFlussoBot(s, "servizi", leggiServizi)).ok).toBe(true);
    t += 16 * 60_000;
    f.expireSessions();
    const prima = f.hits.length;
    const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.login).toBe("fatto");
    expect(f.logins()).toBe(2);
    // Il primo indirizzo dopo la pausa è la home (per il login), non una pagina dell'area riservata.
    expect(f.hits.slice(prima).find((h) => h.startsWith("GET "))).not.toMatch(/homepage-professionista|servizi/);
  });

  it("blocco al login automatico (niente-login): nessun login, esito «login»", async () => {
    const { f, s } = await setup();
    const dir = path.join(os.homedir(), ".reglo-portale");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "niente-login"), "");
    try {
      const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.tipo).toBe("sessione");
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

  it("PIN accettato e poi ogni app rimanda alla home [VERO 28/12 12:40]: «app-non-disponibili», escalation, un solo rientro", async () => {
    const { f, s } = await setup({ appNonDisponibili: true });
    const r = await eseguiFlussoBot(s, "supe", (ctx) => entraInApp(ctx, "supe", "2"));
    expect(!r.ok && [r.tipo, r.azione]).toEqual(["app-non-disponibili", "agente"]);
    if (!r.ok) {
      expect(r.escalation).not.toBeNull();
      expect(riscontroBot(r.tipo)).toMatchObject({ riprovaDaSolo: false, daGuardare: true });
    }
    // Ingresso + PIN + UN rientro: nessun altro tentativo, un login, un PIN.
    expect(f.hits.filter((h) => h === "POST /SSO/SSOLogin/DispatcherEntry_executeDispatch.action")).toHaveLength(2);
    expect(f.hits.filter((h) => h === "POST /SSO/SSOLogin/Pin_executePinValidation.action")).toHaveLength(1);
    expect(f.logins()).toBe(1);
  });

  it("[VERO 31/12 09:03] voce SUPE assente dopo «Accesso ai servizi»: «servizio-assente» all'agente col testo dell'avviso, nessun PIN né nuovo tentativo", async () => {
    const { f, s } = await setup({ bot: { supeAssente: true } });
    const r = await eseguiFlussoBot(s, "supe", (ctx) => entraInApp(ctx, "supe", "2"));
    expect(!r.ok && [r.tipo, r.azione]).toEqual(["servizio-assente", "agente"]);
    if (!r.ok) {
      expect(r.escalation).not.toBeNull();
      expect(r.errore).toContain("manutenzione straordinaria fino al 2 gennaio");
      expect(riscontroBot(r.tipo)).toMatchObject({ riprovaDaSolo: false, daGuardare: true });
    }
    expect(f.hits).toContain("GET /web/portale-automobilista/comunicazione-di-servizio");
    expect(f.hits.filter((h) => h === "POST /SSO/SSOLogin/Pin_executePinValidation.action")).toHaveLength(0);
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
        datiRichiesta: { ufficioOperativo: "TO", codiceOperatore: "TO0000", codiceCia: "TO 000", dataIscrizione: "05/11/2026", marcaOperativaPrecedente: null },
        abilitazioni: [{ Abilitazione: "B", "Possedute/Richieste": "RICHIESTA", "Da eliminare": "NO", "Indicatore Esame Teoria": "S", Annotazioni: "", "Data abilitazione": "" }],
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

  it("marca di un'unità contabile non 98: una seconda ricerca con «Estensione Ricerca Unita' Contabile Non 98», poi il dettaglio", async () => {
    const { f, s } = await setup({ bot: { unitaNon98: true } });
    const r = await eseguiFlussoBot(s, "pratica", (ctx) => cercaPratica(ctx, { marcaOperativa: "99XX000001" }));
    expect(r.ok).toBe(true);
    if (r.ok && r.valore.esito === "dettaglio") expect(r.valore.pratica.foglioRosa.codice).toBe("FR0000001");
    else throw new Error("atteso il dettaglio");
    expect(r.passi.some((p) => /unità contabile.*spuntata/.test(p))).toBe(true);
    expect(altriPost(f)).toEqual(["POST /RichiestaPatenti/richiestaEsame/Read_paging.action", "POST /RichiestaPatenti/richiestaEsame/Read_paging.action"]);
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
    if (!c.ok) {
      expect(c.tipo).toBe("dettaglio-non-aperto");
      expect(c.azione).toBe("riprova-dopo");
      expect(c.escalation).toBeNull();
    }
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

  it("[31/12] coda: «pagamento-dettaglio» apre il «+» della prima riga e tiene solo gli importi, mai la causale", async () => {
    const { f, s } = await setup();
    const r = await eseguiLettura(s, "pagamento-dettaglio", { da: "2026-12-24T00:00:00Z", a: "2026-12-30T00:00:00Z" });
    expect(r).toEqual({ ok: true, valore: { stato: expect.any(String), codiceTariffa: "N001", importi: ["Importo tariffa: 26,40 €", "Importo bollo: 16,00 €", "Totale: 42,40 €"] } });
    expect(JSON.stringify(r)).not.toMatch(/ROSSI|AUTOSCUOLA FINTA/);
    expect(f.scritture).toEqual([]);
  });

  it("[piano 022] coda: lettura «pratica» con il solo id: P6 + P3 + P4, dati dal DB, niente nomi né codici nei passi", async () => {
    const { f, s } = await setup();
    const ID = "11111111-2222-4333-8444-555555555555";
    const chiesti: string[] = [];
    const datiPratica = async (caseId: string) => (chiesti.push(caseId), caseId === ID ? { marcaOperativa: "99XX000001", cognome: "ESEMPIO" } : null);
    const log: string[] = [];
    const r = await eseguiLettura(s, "pratica", { caseId: ID }, { datiPratica, log: (l) => log.push(l) });
    expect(r).toEqual({
      ok: true,
      valore: {
        trovata: true,
        statoRichiesta: "ATTIVO",
        foglioRosa: { codice: "FR0000001", emissione: "10/11/2026", scadenza: "10/11/2027" },
        prenotazione: { stato: "APPROVATA", prenotabile: false },
        esercitazioni: 0,
      },
    });
    expect(chiesti).toEqual([ID]);
    expect(JSON.stringify(log)).not.toMatch(/ESEMPIO|99XX000001|FR0000001/);
    expect(f.scritture).toEqual([]);
    // Pratica di un'altra autoscuola o senza Marca: errore nostro, nessun clic sul Portale.
    const prima = f.hits.length;
    expect(await eseguiLettura(s, "pratica", { caseId: "99999999-2222-4333-8444-555555555555" }, { datiPratica })).toMatchObject({ ok: false, codice: "vietato" });
    expect(await eseguiLettura(s, "pratica", { caseId: ID }, { datiPratica: async () => ({ marcaOperativa: null, cognome: "X" }) })).toMatchObject({ ok: false, codice: "vietato" });
    expect(await eseguiLettura(s, "pratica", { caseId: "non-un-id" }, { datiPratica })).toMatchObject({ ok: false, codice: "vietato" });
    expect(await eseguiLettura(s, "pratica", { caseId: ID })).toMatchObject({ ok: false, codice: "vietato" });
    expect(f.hits.length).toBe(prima);
    // Marca che il Portale non conosce: «non trovata», senza P3 né P4.
    const n = await eseguiLettura(s, "pratica", { caseId: ID }, { datiPratica: async () => ({ marcaOperativa: "99XX999999", cognome: "ESEMPIO" }) });
    expect(n).toEqual({ ok: true, valore: { trovata: false, statoRichiesta: null, foglioRosa: null, prenotazione: null, esercitazioni: null } });
  });

  it("[31/12] coda: iscritti-sedute apre solo le sedute con prenotati (tetto `max`), dà Marca Operativa e turno dei nostri, mai nomi; log solo numeri; nessuna scrittura", async () => {
    const { f, s } = await setup({ bot: { seduteGuida: true } });
    const filtri = { tipoEsame: "GUIDA", da: "2026-12-30T10:00:00Z", a: "2027-01-05T10:00:00Z" };
    const log: string[] = [];
    const r = await eseguiLettura(s, "iscritti-sedute", filtri, { log: (l) => log.push(l) });
    expect(r.ok).toBe(true);
    const v = (r as { valore: { sedute: { data: string; nostri: { marcaOperativa: string; turno: string }[] }[]; aperte: number; fuori: number } }).valore;
    expect(v.aperte).toBe(2);
    expect(v.fuori).toBe(0);
    expect(v.sedute.map((x) => x.data)).toEqual(["02/01/2027", "04/01/2027"]);
    expect(v.sedute[0].nostri).toEqual([]);
    expect(v.sedute[1].nostri).toEqual([{ marcaOperativa: "99XX000001", turno: "1" }]);
    expect(JSON.stringify(v)).not.toMatch(/ESEMPIO|ALFA|ALTRA|SCUOLA/);
    expect(log.join("\n")).not.toMatch(/ESEMPIO|ALFA|99XX/);
    expect(log).toContain("2: iscritti, 2 sedute aperte, nostri per seduta 0,1");
    // tetto: una sola seduta aperta, l'altra resta fuori
    const uno = await eseguiLettura(s, "iscritti-sedute", { ...filtri, max: 1 });
    expect((uno as { valore: { aperte: number; fuori: number } }).valore).toMatchObject({ aperte: 1, fuori: 1 });
    expect(await eseguiLettura(s, "iscritti-sedute", { ...filtri, max: 9 })).toEqual({ ok: false, codice: "vietato", errore: "parametro «max» non valido" });
    expect(f.scritture).toEqual([]);
    expect(altriPost(f).every((p) => /disponibilitaSessioneEsameEP\/(Read_initActionSessioniQuizApprovate|Read_paging)\.action$/.test(p))).toBe(true);
  });

  it("[29/12] coda: dettaglio-seduta e candidato-seduta con processo 4, per posizione, nessun dato di persona nei passi né nell'esito", async () => {
    const { f, s } = await setup();
    const filtri = { tipoEsame: "QUIZ", da: "2027-01-10T10:00:00Z", a: "2027-01-17T10:00:00Z" };
    const d = await eseguiLettura(s, "dettaglio-seduta", { ...filtri, indice: 0 });
    expect(d.ok).toBe(true);
    const log: string[] = [];
    const c = await eseguiLettura(s, "candidato-seduta", { ...filtri, seduta: 0, candidato: 0, processo4: true }, { log: (l) => log.push(l) });
    expect(c).toEqual({ ok: true, valore: { seduta: 0, nostri: 1, trovato: true, prenotazione: expect.objectContaining({ stato: "APPROVATA" }), esercitazioni: 0 } });
    expect(JSON.stringify([log, c])).not.toMatch(/ESEMPIO|ALFA|99XX000001|XMPLFA/);
    const nessuno = await eseguiLettura(s, "candidato-seduta", { ...filtri, seduta: 0, candidato: 3 });
    expect(nessuno).toEqual({ ok: true, valore: { seduta: 0, nostri: 1, trovato: false, prenotazione: null, esercitazioni: null } });
    const male = await eseguiLettura(s, "candidato-seduta", { ...filtri, seduta: "0", candidato: 0 });
    expect(male).toEqual({ ok: false, codice: "vietato", errore: "parametro «seduta» non valido" });
    expect(f.scritture).toEqual([]);
  });

  it("[31/12] coda: candidato-gruppo (DA PRENOTARE) → prenotazione e processo 4 del nostro candidato; Dettaglio in errore = stop; parametri controllati", async () => {
    const { f, s } = await setup();
    const log: string[] = [];
    const c = await eseguiLettura(s, "candidato-gruppo", { tipoEsame: "TEORIA", gruppo: 0, candidato: 0, processo4: true }, { log: (l) => log.push(l) });
    expect(c).toEqual({ ok: true, valore: { gruppo: 0, candidati: 2, trovato: true, prenotazione: expect.anything(), esercitazioni: 0 } });
    expect(log).toContain("2: nostro candidato trovato nel gruppo 1 (2 nel gruppo)");
    expect(log.some((l) => /^2: prenotazione /.test(l))).toBe(true);
    expect(JSON.stringify([log, c])).not.toMatch(/ESEMPIO|99XX|XMPBTE/);
    const nessuno = await eseguiLettura(s, "candidato-gruppo", { tipoEsame: "TEORIA", gruppo: 0, candidato: 5 });
    expect(nessuno).toEqual({ ok: true, valore: { gruppo: 0, candidati: 2, trovato: false, prenotazione: null, esercitazioni: null } });
    expect(await eseguiLettura(s, "candidato-gruppo", { tipoEsame: "QUIZ", gruppo: 0, candidato: 0 })).toEqual({ ok: false, codice: "vietato", errore: "parametro «tipoEsame» non valido" });
    expect(f.scritture).toEqual([]);
  });

  it("[31/12] coda: candidato-gruppo con il Dettaglio in errore (come sul vero il 24/12) = «dettaglio-non-aperto», senza P3/P4", async () => {
    const ko = await setup({ bot: { dettaglioSituazioneKo: true } });
    const r = await eseguiLettura(ko.s, "candidato-gruppo", { tipoEsame: "GUIDA", gruppo: 0, candidato: 0, processo4: true });
    expect(r).toEqual({ ok: false, codice: "dettaglio-non-aperto", errore: expect.any(String) });
  });

  it("[30/12] candidato-seduta «auto»: salta la seduta con 0 prenotati, apre quella con soli altri, si ferma alla prima con un nostro; processo 4; solo numeri nel log", async () => {
    const { f, s } = await setup({ bot: { seduteGuida: true } });
    const filtri = { tipoEsame: "GUIDA", da: "2026-12-30T10:00:00Z", a: "2027-01-05T10:00:00Z" };
    const log: string[] = [];
    const c = await eseguiLettura(s, "candidato-seduta", { ...filtri, seduta: "auto", candidato: 0, processo4: true }, { log: (l) => log.push(l) });
    expect(c).toEqual({ ok: true, valore: { seduta: 2, nostri: 1, trovato: true, prenotazione: expect.objectContaining({ stato: "APPROVATA" }), esercitazioni: 0 } });
    expect(log).toContain("2 sedute approvate: candidati prenotati per seduta 7,0,2");
    expect(log).toContain("2: sedute da aprire 2 (da 1, al massimo 4, saltate quelle con 0 prenotati)");
    // [VERO 30/12] turni GUIDA con «Durata (in min.)»: ora riconosciuti.
    expect(log).toContain("2: seduta con 1 turni, 0 nostri candidati, 7 di altre autoscuole");
    expect(log.some((l) => /tabella dei turni non riconosciuta/.test(l))).toBe(false);
    expect(log).toContain("2: nostro candidato trovato nella seduta 3 (1 nostri)");
    expect(log).toContain("2: prenotazione stato APPROVATA, esercitazioni 0");
    // Due dettagli aperti (la seduta con 0 prenotati no), ognuno dopo la sua ricerca.
    expect(f.hits.filter((h) => h.startsWith("POST ") && /approvateDettaglio|Read_paging\.action/.test(h)).length).toBeGreaterThan(0);
    expect(JSON.stringify([log, c])).not.toMatch(/ESEMPIO|ALFA|99XX000001|XMPLFA|ALTRA|SCUOLA/);
    // Nel limite nessuna seduta con nostri → dato, non escalation.
    const no = await eseguiLettura(s, "candidato-seduta", { ...filtri, seduta: "auto", maxSedute: 1, candidato: 0 });
    expect(no).toEqual({ ok: true, valore: { seduta: null, nostri: 0, trovato: false, prenotazione: null, esercitazioni: null } });
    const fuori = await eseguiLettura(s, "candidato-seduta", { ...filtri, seduta: "auto", maxSedute: 9, candidato: 0 });
    expect(fuori).toEqual({ ok: false, codice: "vietato", errore: "parametro «maxSedute» non valido" });
    expect(f.scritture).toEqual([]);
  });

  it("[29/12] Sessioni Approvate con più righe di quelle mostrate («45 elementi trovati, visualizzati da 1 a 30»): escalation, mai 30 dati per buoni", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "sedute", (ctx) => sessioniApprovate(ctx, { tipoEsame: "QUIZ", da: new Date("2027-02-01T10:00:00Z"), a: new Date("2027-02-08T10:00:00Z") }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.tipo).toBe("escalation");
      expect(r.errore).toMatch(/45 elementi.*lette 30 righe/);
    }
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
    if (!a.ok) expect([a.tipo, a.azione]).toEqual(["non-prenotabile", "nessuna"]);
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

  it("Dettaglio del verbale QUIZ: apre la pagina di sola lettura e ne legge la struttura; nessuna scrittura", async () => {
    const { f, s } = await setup();
    const a = new Date("2026-12-24T10:00:00Z");
    const da = new Date("2026-12-17T10:00:00Z");
    const d = await eseguiFlussoBot(s, "verbali-dettaglio", (ctx) => verbaliDettaglio(ctx, { tipoEsame: "QUIZ", da, a }));
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    expect(d.valore.aperto).toBe(true);
    expect(d.valore.verbaliTrovati).toBe(2);
    // La pagina del Dettaglio ha la tabella dei candidati (solo la forma: colonne + numero di righe).
    // Colonne viste sul vero il 28/12 (candidati dell'aula).
    expect(d.valore.tabelle).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ colonne: expect.arrayContaining(["Marca Operativa", "Esito Esame", "Stato Pres."]), righe: 2 }),
      ]),
    );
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

  it("[29/12] I Miei Pagamenti: campi data assenti anche dopo aver riaperto la pagina → escalation (caso dubbio), nessun'altra strada", async () => {
    const { f, s } = await setup();
    const a = new Date("2026-12-24T10:00:00Z");
    const ok = await eseguiFlussoBot(s, "miei", (ctx) => mieiPagamenti(ctx, { da: new Date("2026-12-11T10:00:00Z"), a }));
    expect(ok.ok).toBe(true);
    await fetch(`${f.origin}/__scenario`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bot: { pagamentiCampiPerAperture: 1 } }) });
    const r = await eseguiFlussoBot(s, "miei", (ctx) => mieiPagamenti(ctx, { da: new Date("2026-12-11T10:00:00Z"), a }));
    expect(!r.ok && r.tipo).toBe("escalation");
    if (!r.ok) expect(r.errore).toMatch(/finestra 2: campi data assenti anche dopo aver riaperto «I Miei Pagamenti» \(caso dubbio\)/);
    expect(altriPost(f).filter((p) => !p.includes("/__scenario"))).toEqual([]);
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
    // [VERO 29/12 14:04] dopo ogni ricerca i campi data spariscono: il bot riapre «I Miei Pagamenti» dal menu.
    expect(r.passi.filter((p) => /campi data assenti dopo la ricerca/.test(p))).toHaveLength(2);
    expect(new Set(r.valore.richieste.map((x) => x.stato))).toEqual(new Set(["PAGATA", "BRUCIATA"]));
    const lungo = await eseguiFlussoBot(s, "miei", (ctx) => mieiPagamenti(ctx, { da: new Date("2026-10-01T10:00:00Z"), a }));
    expect(lungo.ok).toBe(false);
    if (!lungo.ok) expect(lungo.tipo).toBe("vietato");
    expect(altriPost(f)).toEqual([]);
    expect(f.scritture).toEqual([]);
  });
});

describe("bot, esiti noti ed escalation all'agente (piano 016, fase 2)", () => {
  const NOMI = ["AUTOSCUOLA FINTA"];

  it.each([
    ["wrong", "credenziali", "stop-credenziali"],
    ["locked", "utenza-bloccata", "stop-credenziali"],
    ["expired", "password-scaduta", "stop-credenziali"],
    ["system-error", "sistema", "riprova-dopo"],
    ["down-500", "sistema", "riprova-dopo"],
    ["firewall", "blocco", "stop-tutto"],
  ] as const)("login %s → «%s» (%s), nessuna escalation", async (login, tipo, azione) => {
    const { s } = await setup({ login });
    const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect([r.tipo, r.azione]).toEqual([tipo, azione]);
      expect(r.escalation).toBeNull();
    }
  });

  it.each([
    ["wrong", "pin-errato"],
    ["locked", "pin-bloccato"],
  ] as const)("PIN %s → «%s», un solo invio del PIN", async (pin, tipo) => {
    const { f, s } = await setup({ pin });
    const r = await eseguiFlussoBot(s, "supe", (ctx) => entraInApp(ctx, "supe", "2"));
    expect(!r.ok && [r.tipo, r.azione]).toEqual([tipo, "stop-credenziali"]);
    expect(f.hits.filter((h) => h.startsWith("POST /SSO/SSOLogin/Pin_execute"))).toHaveLength(1);
  });

  it("messaggio del Portale mai visto → escalation con contesto e cattura mascherata (niente nomi, niente codice fiscale)", async () => {
    const { s } = await setup({ bot: { messaggioIgnoto: true } });
    const consegnate: unknown[] = [];
    const r = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "DA PRENOTARE", tipoEsame: "TEORIA" }), {
      nomiDaMascherare: NOMI,
      onEscalation: (e) => void consegnate.push(e),
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect([r.tipo, r.azione]).toEqual(["escalation", "agente"]);
    const e = r.escalation!;
    expect(consegnate).toEqual([e]);
    expect(e).toMatchObject({ esito: "escalation", flusso: "situazione", percorso: expect.stringContaining("/prenotazione/") });
    expect(e.struttura?.titoli).toEqual(expect.arrayContaining(["Situazione Candidati"]));
    expect(e.struttura?.bottoni.length).toBeGreaterThan(0);
    expect(e.catturaPng).toMatch(/^iVBOR/); // PNG
    const tutto = JSON.stringify({ ...e, catturaPng: null });
    expect(tutto).not.toMatch(/ESEMPIO|ALFA|XMPLFA90A01L219X|AUTOSCUOLA FINTA/);
    expect(tutto).toContain("[NOME]");
    expect(tutto).toContain("codice anomalia 77");
  });

  it("[come il VERO 30/12 12:47] PRENOTATI GUIDA con una pagina mai vista → escalation, testo della pagina salvato MASCHERATO", async () => {
    const { f, s } = await setup({ bot: { situazionePrenotatiIgnota: true } });
    const cartella = fs.mkdtempSync(path.join(os.tmpdir(), "esc-"));
    const oggi = new Date();
    const r = await eseguiFlussoBot(
      s,
      "situazione",
      (ctx) => situazioneCandidati(ctx, { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA", da: new Date(oggi.getTime() - 7 * 86_400_000), a: new Date(oggi.getTime() + 7 * 86_400_000) }),
      { nomiDaMascherare: NOMI, cartellaEscalation: cartella },
    );
    expect(!r.ok && r.tipo).toBe("escalation");
    if (r.ok) return;
    expect(r.errore).toBe("2: tabella di Situazione Candidati non trovata");
    const file = fs.readdirSync(cartella);
    expect(file).toHaveLength(1);
    expect(file[0]).toMatch(/^\d{4}-\d{2}-\d{2}T[\d-]+Z-situazione\.txt$/);
    expect(r.passi).toContain(`escalation: testo della pagina salvato in ${file[0]}`);
    const testo = fs.readFileSync(path.join(cartella, file[0]), "utf8");
    // Si vede cosa c'era: intestazioni, frase di conteggio, la forma delle celle, i passi.
    expect(testo).toContain("motivo: 2: tabella di Situazione Candidati non trovata");
    expect(testo).toContain("Marca Operativa | Cognome | Nome | Codice Fiscale | Data Sess.");
    expect(testo).toContain("Un solo elemento trovato.");
    expect(testo).toContain("xx9999999 | xxxxxxx | xxxx | [CF] | [DATA]");
    expect(testo).toContain("2 ricerca: «Ricerca»");
    // Niente dati di persone né il nome dell'autoscuola; niente cattura nel file.
    expect(testo).not.toMatch(/ESEMPIO|ALFA|XMPLFA90A01L219X|TO1234567|05\/01\/2027|AUTOSCUOLA FINTA|iVBOR/);
    expect(testo).toContain("[AUTOSCUOLA]");
    expect(r.escalation?.testo).toContain("Un solo elemento trovato.");
    // Solo le due ricerche (senza date, poi con le date): letture.
    expect(altriPost(f)).toEqual(Array(2).fill("POST /prenotazione/richiestaEmissioneDocumentoAbilitazioneEP/Read_initActionSituazioneCandidati.action"));
    expect(f.scritture).toEqual([]);
  });

  it("I Miei Pagamenti: né tabella né «nessun elemento…» noto → escalation, MAI «0 richieste»", async () => {
    const { f, s } = await setup({ bot: { pagamentiRispostaIgnota: true } });
    const cartella = fs.mkdtempSync(path.join(os.tmpdir(), "esc-"));
    const a = new Date("2026-12-24T10:00:00Z");
    const r = await eseguiFlussoBot(s, "pagamenti", (ctx) => mieiPagamenti(ctx, { da: new Date("2026-12-18T10:00:00Z"), a }), { cartellaEscalation: cartella });
    expect(!r.ok && r.tipo).toBe("escalation");
    if (!r.ok) expect(r.errore).toBe("1 ricerca 1: né la tabella dei pagamenti né una risposta «nessun risultato» nota");
    const [file] = fs.readdirSync(cartella);
    expect(fs.readFileSync(path.join(cartella, file), "utf8")).toContain("La ricerca non ha restituito richieste");
    expect(altriPost(f)).toEqual([]);
    expect(f.scritture).toEqual([]);
  });

  it("«nessun risultato» noto → esito normale, 0 righe, e il log dice quale frase", async () => {
    const { s } = await setup();
    const cartella = fs.mkdtempSync(path.join(os.tmpdir(), "esc-"));
    const oggi = new Date();
    const r = await eseguiFlussoBot(
      s,
      "situazione",
      (ctx) => situazioneCandidati(ctx, { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA", da: new Date(oggi.getTime() - 3 * 86_400_000), a: new Date(oggi.getTime() + 3 * 86_400_000) }),
      { cartellaEscalation: cartella },
    );
    expect(r.ok && r.valore).toEqual([]);
    expect(r.passi).toContain("2 ricerca: nessun risultato («Nessun elemento presente in archivio per il criterio di ricerca selezionato»)");
    expect(fs.readdirSync(cartella)).toEqual([]);
  });

  it("CAPTCHA del Tariffario → «captcha», passa all'agente, nessun POST", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(
      s,
      "tariffario",
      async (ctx) => {
        await entraInApp(ctx, "pagamenti", "1");
        await clicVoce(ctx, "Tariffario", "1 tariffario");
      },
      { nomiDaMascherare: NOMI },
    );
    expect(!r.ok && [r.tipo, r.azione]).toEqual(["captcha", "agente"]);
    if (!r.ok) expect(r.escalation?.percorso).toBe("/sistema-pagamenti/tariffario");
    expect(altriPost(f)).toEqual([]);
  });

  it("I miei pagamenti con 8 giorni → messaggio noto «finestra-troppo-lunga» (errore nostro), non escalation", async () => {
    const { s } = await setup();
    const r = await eseguiFlussoBot(s, "miei", async (ctx) => {
      await entraInApp(ctx, "pagamenti", "1");
      await clicVoce(ctx, "Pagamenti", "1 menu");
      await clicVoce(ctx, "I Miei Pagamenti", "1 miei");
      await scriviData(ctx, "Data Creazione Richiesta (Da)", "17/12/2026", "1");
      await scriviData(ctx, "Data Creazione Richiesta (A)", "24/12/2026", "1");
      await invia(ctx, "Avvia Ricerca", null, "1 ricerca", { senzaPagina: true });
      await esitoRicerca(ctx, "1 ricerca");
    });
    expect(!r.ok && [r.tipo, r.azione, r.escalation]).toEqual(["finestra-troppo-lunga", "errore-nostro", null]);
  });

  it("eccezione che il bot non conosce → escalation, nessun nuovo tentativo", async () => {
    const { s } = await setup();
    let volte = 0;
    const r = await eseguiFlussoBot(s, "rotto", async () => {
      volte++;
      throw new Error("selettore introvabile");
    });
    expect(volte).toBe(1);
    expect(!r.ok && [r.tipo, r.escalation?.motivo]).toEqual(["escalation", "eccezione: selettore introvabile"]);
  });
});

describe("bot, pagine e campi ricogniti che mancavano (piano 016, fase 3)", () => {
  const da = new Date("2026-12-25T10:00:00Z");
  const a = new Date("2027-01-01T10:00:00Z");

  it("Info collegamento nella mappa dei servizi", async () => {
    const { s } = await setup();
    const r = await eseguiFlussoBot(s, "servizi", leggiServizi);
    expect(r.ok && r.valore.ultimoCollegamento).toBe("24/12/2026 18:21");
  });

  it("Sessioni Quiz Interne e Guide - Orali - Scritti: «nessun dato» = []; righe mai viste → escalation", async () => {
    const { f, s } = await setup();
    const q = await eseguiFlussoBot(s, "quiz-interne", (ctx) => sessioniQuizInterne(ctx, { da, a }));
    expect(q.ok && q.valore).toEqual([]);
    const g = await eseguiFlussoBot(s, "guide-orali", (ctx) => sessioniGuideOraliScritti(ctx, { da, a, tipoEsame: "GUIDA", stato: "APERTA" }));
    expect(g.ok && g.valore).toEqual([]);
    expect(altriPost(f)).toEqual(["POST /prenotazione/disponibilitaSessioneEsameEP/Read_initActionSessioniQuizInterne.action", "POST /prenotazione/disponibilitaSessioneEsameEP/Read_initActionSessioniGuideOrali.action"]);
    await fetch(`${f.origin}/__scenario`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bot: { righeMaiViste: true } }) });
    const x = await eseguiFlussoBot(s, "quiz-interne", (ctx) => sessioniQuizInterne(ctx, { da, a }), { nomiDaMascherare: ["AUTOSCUOLA FINTA"] });
    expect(!x.ok && [x.tipo, x.azione]).toEqual(["escalation", "agente"]);
    if (!x.ok) expect(x.escalation?.motivo).toMatch(/colonne mai ricognite \(Sel\., Data Sess\., Colonna Nuova, Stato\)/);
    expect(f.scritture).toEqual([]);
  });

  it("Esercitazioni di Guida: «Nessun elemento» = []; righe mai viste → escalation; chiave incompleta → criteri-insufficienti senza invio", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "esercitazioni", (ctx) => esercitazioniGuida(ctx, { cognome: "ESEMPIO", marcaOperativa: "99XX000001" }));
    expect(r.ok && r.valore).toEqual([]);
    expect(JSON.stringify(r.passi)).not.toMatch(/ESEMPIO|99XX000001/);
    const vuota = await eseguiFlussoBot(s, "esercitazioni", (ctx) => esercitazioniGuida(ctx, { cognome: "", marcaOperativa: "99XX000001" }));
    expect(!vuota.ok && [vuota.tipo, vuota.azione, vuota.escalation]).toEqual(["criteri-insufficienti", "errore-nostro", null]);
    expect(altriPost(f)).toHaveLength(1);
    await fetch(`${f.origin}/__scenario`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bot: { righeMaiViste: true } }) });
    const x = await eseguiFlussoBot(s, "esercitazioni", (ctx) => esercitazioniGuida(ctx, { cognome: "ESEMPIO", marcaOperativa: "99XX000001" }));
    expect(!x.ok && x.tipo).toBe("escalation");
    if (!x.ok) expect(JSON.stringify({ ...x.escalation, catturaPng: null })).not.toMatch(/ISTRUTTORE UNO|99XX000001/);
  });

  it("Situazione Candidati: PRENOTATI con le date obbligatorie [VERO 28/12]; SCADUTA = nessun gruppo", async () => {
    const { s } = await setup();
    const oggi = new Date();
    // Una sola finestra di 7 giorni (−3 … +3).
    const da = new Date(oggi.getTime() - 3 * 86_400_000);
    const a = new Date(oggi.getTime() + 3 * 86_400_000);
    const p = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "PRENOTATI", tipoEsame: "QUIZ", da, a }));
    expect(p.ok && p.valore.map((g) => [g.abilitazione, g.candidati, g.stato])).toEqual([["B", 1, "PRENOTATI"]]);
    // Le date compaiono dopo una prima ricerca (testo «sono obbligatori»): due ricerche, entrambe letture.
    expect(p.postPassati.filter((x) => /pagingSituazioneCandidati/.test(x))).toHaveLength(2);
    const g = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA", da, a }));
    expect(g.ok && g.valore).toEqual([]);
    const sc = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "DA PRENOTARE", tipoEsame: "TEORIA", statoRichiesta: "SCADUTA" }));
    expect(sc.ok && sc.valore).toEqual([]);
  });

  it("[VERO 30/12 13:46] PRENOTATI ±7 giorni (15) → tre finestre di 7 giorni, una ricerca per finestra, righe con la loro finestra", async () => {
    const { f, s } = await setup();
    const oggi = new Date();
    const da = new Date(oggi.getTime() - 7 * 86_400_000);
    const a = new Date(oggi.getTime() + 7 * 86_400_000);
    const q = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "PRENOTATI", tipoEsame: "QUIZ", da, a }));
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    expect(q.valore).toHaveLength(3);
    expect(new Set(q.valore.map((g) => g.finestra)).size).toBe(3);
    expect(q.valore.every((g) => /^\d{2}\/\d{2}\/\d{4}–\d{2}\/\d{2}\/\d{4}$/.test(g.finestra ?? ""))).toBe(true);
    expect(q.passi).toContain("2: 3 gruppi in 3 finestre");
    // Mai la frase dei 7 giorni: ogni finestra sta nel limite.
    expect(q.passi.join("\n")).not.toMatch(/7 giorni/);
    // [VERO 30/12] GUIDA: un gruppo nella finestra futura, «nessun dato» nelle altre due; colonne vere nel log.
    const g = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA", da, a }));
    expect(g.ok && g.valore.map((x) => [x.tipoEsame, x.abilitazione, x.candidati, x.stato])).toEqual([["GUIDA", "B", 1, "PRENOTATI"]]);
    expect(g.passi.filter((p) => /nessun risultato/.test(p))).toHaveLength(2);
    expect(g.passi).toContain("2 ricerca: colonne «Sel. | Uff. Prov. | Autoscuola | Tipo Esame | Abilitazione Richiesta | Nr. Candidati | Stato Candidati»");
    expect(f.scritture).toEqual([]);
  });

  it("[VERO 30/12] la frase «il range… non può superare 7 giorni» → esito noto «finestra-troppo-lunga», niente escalation né file", async () => {
    const { s } = await setup({ bot: { situazioneRangeSempre: true } });
    const cartella = fs.mkdtempSync(path.join(os.tmpdir(), "esc-"));
    const oggi = new Date();
    const r = await eseguiFlussoBot(
      s,
      "situazione",
      (ctx) => situazioneCandidati(ctx, { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA", da: new Date(oggi.getTime() - 3 * 86_400_000), a: new Date(oggi.getTime() + 3 * 86_400_000) }),
      { cartellaEscalation: cartella },
    );
    expect(!r.ok && [r.tipo, r.azione, r.escalation]).toEqual(["finestra-troppo-lunga", "errore-nostro", null]);
    if (!r.ok) expect(r.errore).toMatch(/al massimo 7 giorni .*il range tra loro non può superare 7 giorni/);
    expect(fs.readdirSync(cartella)).toEqual([]);
  });

  it("candidati di un gruppo PRENOTATI su più di 7 giorni → «finestra-troppo-lunga» prima di ogni clic", async () => {
    const { f, s } = await setup();
    const oggi = new Date();
    const r = await eseguiFlussoBot(s, "situazione", (ctx) =>
      candidatiDelGruppo(ctx, { statoCandidati: "PRENOTATI", tipoEsame: "QUIZ", da: new Date(oggi.getTime() - 7 * 86_400_000), a: new Date(oggi.getTime() + 7 * 86_400_000) }, 0),
    );
    expect(!r.ok && r.tipo).toBe("finestra-troppo-lunga");
    expect(altriPost(f)).toEqual([]);
  });

  it.each([
    ["Codice Statino + Cognome", { codiceStatino: "FR0000002", cognome: "esempio" }],
    ["Numero Patente", { patente: "TO0000002X" }],
    ["Codice Fiscale", { codiceFiscale: "xmpbte90a01l219x" }],
    ["anagrafici", { cognome: "ESEMPIO", nome: "BETA", dataNascita: "01/01/1990" }],
  ] as const)("Pren. Esame da Candidato per %s: lo stesso candidato B", async (_n, chiave) => {
    const { s } = await setup();
    const r = await eseguiFlussoBot(s, "candidato", (ctx) => candidatoPrenotazione(ctx, chiave));
    expect(r.ok && r.valore?.riga["Marca Operativa"]).toBe("99XX000002");
    expect(r.ok && r.valore?.nuovaPrenotazione).toBe(true);
    expect(JSON.stringify(r.passi)).not.toMatch(/FR0000002|TO0000002X|XMPBTE|BETA/i);
  });

  it("Pren. Esame da Candidato con chiave incompleta: criteri-insufficienti, nessuna ricerca", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "candidato", (ctx) => candidatoPrenotazione(ctx, { cognome: "ESEMPIO", nome: "BETA", dataNascita: "1990-01-01" }));
    expect(!r.ok && r.tipo).toBe("criteri-insufficienti");
    expect(altriPost(f)).toEqual([]);
  });

  it("Richiesta Esame → Gestione per Patente e Codice Fiscale; con Stato Richiesta come filtro; solo stato → criteri-insufficienti PRIMA dell'invio", async () => {
    const { f, s } = await setup();
    const p = await eseguiFlussoBot(s, "pratica", (ctx) => cercaPratica(ctx, { patente: "TO0000001X" }));
    expect(p.ok && p.valore.esito === "dettaglio" && p.valore.pratica.marcaOperativa).toBe("99XX000001");
    const c = await eseguiFlussoBot(s, "pratica", (ctx) => cercaPratica(ctx, { codiceFiscale: "xmplfa90a01l219x" }));
    expect(c.ok && c.valore.esito).toBe("dettaglio");
    const st = await eseguiFlussoBot(s, "pratica", (ctx) => cercaPratica(ctx, { marcaOperativa: "99XX000001", statoRichiesta: "ATTESA CERTIFICATO MEDICO" }));
    expect(st.ok && st.valore).toEqual({ esito: "nessuna" });
    const prima = altriPost(f).length;
    const solo = await eseguiFlussoBot(s, "pratica", (ctx) => cercaPratica(ctx, { marcaOperativa: " ", statoRichiesta: "PAGAMENTO DA RIPETERE" }));
    expect(!solo.ok && [solo.tipo, solo.azione]).toEqual(["criteri-insufficienti", "errore-nostro"]);
    expect(altriPost(f)).toHaveLength(prima);
    expect(f.scritture).toEqual([]);
  });

  it("dettaglio seduta: testata completa", async () => {
    const { s } = await setup();
    const d = await eseguiFlussoBot(s, "seduta", (ctx) => dettaglioSeduta(ctx, { tipoEsame: "QUIZ", da, a }, 0));
    expect(d.ok).toBe(true);
    if (d.ok)
      expect(d.valore.testata).toMatchObject({ "Capienza Aula": "30", "Num. Esaminatori": "1", "Tipo Seduta": "Q", "Num. Domande": "30", "Orario Inizio Primo Turno": "08:30", "Giorni limite prenotazione": "7", "Indicatore Conto": "CONTO STATO" });
  });

  it("IUV Disaggregati: righe della tabella, nessun POST", async () => {
    const { f, s } = await setup();
    const r = await eseguiFlussoBot(s, "iuv", iuvDisaggregati);
    expect(r.ok && r.valore).toEqual({ iuv: [{ codiceIuv: "000000000000000001", tipoIncasso: "N001", importo: "16,00", dataPagamento: "20/12/2026" }], altrePagine: false });
    expect(altriPost(f)).toEqual([]);
  });
});

describe("bot, tabelle su più pagine (piano 016, fase 4)", () => {
  it("«Pagina 1 di N»: legge la prima pagina, avviso «paginazione-da-ricognire», nessun bottone di pagina premuto", async () => {
    const { f, s } = await setup({ bot: { piuPagine: true } });
    const v = await eseguiFlussoBot(s, "verifica", (ctx) => verificaPagamenti(ctx));
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.valore.altrePagine).toBe(true);
    expect(v.valore.tariffe).toHaveLength(2);
    expect(v.avvisi).toEqual([{ codice: "paginazione-da-ricognire", passo: "1 verifica pagamenti", motivo: expect.stringContaining("pagina 1 di 2") }]);
    const g = await eseguiFlussoBot(s, "situazione", (ctx) => situazioneCandidati(ctx, { statoCandidati: "DA PRENOTARE", tipoEsame: "TEORIA" }));
    expect(g.ok && g.valore).toHaveLength(2);
    expect(g.avvisi.map((a) => [a.codice, a.passo])).toEqual([["paginazione-da-ricognire", "2 situazione"]]);
    expect(f.scritture).toEqual([]);
  });

  it("una pagina sola: nessun avviso", async () => {
    const { s } = await setup();
    const v = await eseguiFlussoBot(s, "verifica", (ctx) => verificaPagamenti(ctx));
    expect(v.ok && v.avvisi).toEqual([]);
  });
});
