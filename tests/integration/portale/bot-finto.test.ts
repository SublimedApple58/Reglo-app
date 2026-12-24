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
import { cercaPratica, cercaPrenotazioniPatente } from "@/lib/portale/bot/flussi/pratica";
import { entraInApp } from "@/lib/portale/bot/ingresso";
import { clicVoce } from "@/lib/portale/bot/pagina";
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { closeAllPortaleSessions, memoryStore, PortaleSession } from "@/lib/portale/session";

import { FINTO_PIN, startPortaleFinto, type FintoScenario, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(180_000);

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

beforeAll(() => {
  // Mai sulla HOME vera: il file del blocco al login lì c'è e deve restare.
  if (fs.existsSync(path.join(os.homedir(), ".reglo-portale", "niente-login"))) throw new Error("Lanciare con HOME temporanea (HOME=$(mktemp -d))");
});

const LOGIN = "POST /SSO/SSOLogin/Login_initAction.action";
const SEMPRE_AMMESSI = [LOGIN, "POST /SSO/SSOLogin/DispatcherEntry_executeDispatch.action", "POST /SSO/SSOLogin/Pin_executePinValidation.action"];

async function setup(extra: Partial<FintoScenario> = {}) {
  finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu", bot: true, ...extra });
  session = new PortaleSession({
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

  it("SUPE chiusa (pagina di servizio): errore di sistema, nessun altro passo", async () => {
    const { f, s } = await setup({ bot: { supeChiusa: true } });
    const r = await eseguiFlussoBot(s, "supe", (ctx) => entraInApp(ctx, "supe", "2"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.tipo).toBe("sistema");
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
