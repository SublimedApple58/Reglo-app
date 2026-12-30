/**
 * REG-882 — BOT del Portale: esecuzione di un flusso sulla sessione persistente dell'autoscuola
 * (piano 015, fase 1).
 *
 * - Una sessione per autoscuola (`PortaleSession`), con la sua coda: mai due flussi insieme.
 * - Nessun controllo che apra indirizzi a mano (`noProbe`): il flusso naviga a clic da dove si trova.
 * - Login solo se serve e solo se non c'è il blocco `~/.reglo-portale/niente-login` (il file che
 *   ferma i login automatici durante la ricognizione, Hiro 24/12 18:23).
 * - Esito tipizzato: chi chiama sa se riprovare più tardi (errore di sistema), se la sessione è
 *   scaduta, se c'è un blocco (stop di tutto) o se deve guardare una persona.
 */
import fs from "fs";
import os from "os";
import path from "path";

import type { Page } from "@playwright/test";

import type { PortaleSession } from "@/lib/portale/session";

import { preparaEscalation, type BotEscalation } from "./escalation";
import { daAgente, ESITI, esitoDelLogin, type AzioneEsito } from "./esiti";
import { BotStop, frasiDiConteggio, righeDellEsito, type AvvisoBot, type BotCtx, type BotStopTipo } from "./pagina";

type Comune = {
  login: "riusata" | "fatto" | "nessuno";
  passi: string[];
  postPassati: string[];
  bloccate: string[];
  /** Escalation leggere: il flusso è andato avanti ma qualcosa resta da ricognire (es. altre pagine non lette). */
  avvisi: AvvisoBot[];
};

export type EsitoBot<T> =
  | ({ ok: true; valore: T } & Comune)
  | ({
      ok: false;
      tipo: BotStopTipo;
      /** Cosa fa chi chiama (dal catalogo `esiti.ts`). */
      azione: AzioneEsito;
      errore: string;
      /** Solo per gli esiti che passano all'agente: contesto e cattura mascherata. */
      escalation: BotEscalation | null;
    } & Comune);

export type FlussoBot<T> = (ctx: BotCtx) => Promise<T>;

export function nienteLoginAttivo(home = os.homedir()) {
  return fs.existsSync(path.join(home, ".reglo-portale", "niente-login"));
}

export type OpzioniBot = {
  noLogin?: boolean;
  log?: (l: string) => void;
  /** Nomi dell'autoscuola da coprire nelle catture dell'escalation (Portachiavi, mai in file). */
  nomiDaMascherare?: string[];
  /** Dove consegnare l'escalation (l'agente supervisore, fase 4 del piano 015). Oggi nessuno: torna a chi chiama. */
  onEscalation?: (e: BotEscalation) => void | Promise<void>;
  /**
   * Cartella dove si salva, a ogni escalation, un file di testo con motivo, passi e testo della pagina,
   * tutto mascherato (Hiro 30/12). Predefinita `~/.reglo-portale/escalation`; `null` = non salvare.
   */
  cartellaEscalation?: string | null;
};

/** Nome del file: ora UTC e flusso, niente dati. */
function nomeFileEscalation(e: BotEscalation) {
  return `${e.quando.replace(/[:.]/g, "-")}-${e.flusso.replace(/[^a-z0-9-]+/gi, "_")}.txt`;
}

/** Il file dell'escalation: solo campi già mascherati (motivo, passi, titolo, messaggi, testo). Mai la cattura. */
export function testoFileEscalation(e: BotEscalation): string {
  return [
    `quando: ${e.quando}`,
    `flusso: ${e.flusso}`,
    `esito: ${e.esito}`,
    `motivo: ${e.motivo}`,
    `percorso: ${e.percorso ?? "-"}`,
    `titolo: ${e.titolo ?? "-"}`,
    `messaggi: ${e.struttura?.messaggi.length ? e.struttura.messaggi.join(" · ") : "-"}`,
    "",
    "--- passi ---",
    ...e.passi,
    "",
    "--- testo della pagina (mascherato) ---",
    e.testo ?? "(nessuna pagina)",
    "",
  ].join("\n");
}

export function salvaEscalation(e: BotEscalation, cartella: string): string {
  fs.mkdirSync(cartella, { recursive: true, mode: 0o700 });
  const file = path.join(cartella, nomeFileEscalation(e));
  fs.writeFileSync(file, testoFileEscalation(e), { mode: 0o600 });
  return file;
}

export async function eseguiFlussoBot<T>(session: PortaleSession, nome: string, flusso: FlussoBot<T>, o: OpzioniBot = {}): Promise<EsitoBot<T>> {
  const passi: string[] = [];
  const log = (l: string) => {
    passi.push(l);
    o.log?.(l);
  };
  const avvisi: AvvisoBot[] = [];
  const avviso = (a: AvvisoBot) => {
    if (!avvisi.some((x) => x.codice === a.codice && x.passo === a.passo)) avvisi.push(a);
  };
  const prima = session.traffic;
  let fermo: BotStop | null = null;
  let escalation: BotEscalation | null = null;
  const escala = async (page: Page | null, esito: BotStopTipo, motivo: string) => {
    escalation = await preparaEscalation({ page, esito, flusso: nome, motivo, passi, nomiDaMascherare: o.nomiDaMascherare });
  };
  const r = await session.run(
    `bot-${nome}`,
    async (page, helpers) => {
      try {
        const valore = await flusso({ page, origin: session.origin, helpers, log, avviso });
        // Nel log di ogni lettura: la frase di conteggio del Portale e le righe lette (solo numeri, niente dati).
        const testo = await page.evaluate(() => (document.body?.innerText ?? "").slice(0, 20000)).catch(() => "");
        const frasi = frasiDiConteggio(testo);
        const n = righeDellEsito(valore);
        log(`conteggio: Portale ${frasi.length ? frasi.map((f) => `«${f}»`).join(" ") : "nessuna frase di conteggio"} · righe lette ${n ?? "-"}`);
        return valore;
      } catch (e) {
        // Il blocco ferma la sessione (lo fa `session.run` vedendo 403/firewall nel messaggio): si rilancia.
        if (e instanceof BotStop && e.tipo !== "blocco") {
          fermo = e;
          // La cattura si prende ORA, con la pagina ancora quella del problema.
          if (daAgente(e.tipo)) await escala(page, e.tipo, e.message);
          return undefined as T;
        }
        // Eccezione che il bot non conosce (timeout, selettore…): anche questa è un'escalation, mai un nuovo tentativo.
        if (!(e instanceof BotStop) && !/firewall|403|429/i.test(e instanceof Error ? e.message : String(e))) {
          const msg = e instanceof Error ? e.message.split("\n")[0].slice(0, 300) : String(e);
          fermo = new BotStop("escalation", `eccezione: ${msg}`);
          await escala(page, "escalation", fermo.message);
          return undefined as T;
        }
        throw e;
      }
    },
    { noProbe: true, noLogin: o.noLogin || nienteLoginAttivo() },
  );
  const dopo = session.traffic;
  const comune = {
    login: r.login,
    passi,
    postPassati: dopo.allowedPosts.slice(prima.allowedPosts.length),
    bloccate: dopo.blockedRequests.filter((x) => !prima.blockedRequests.includes(x)),
    avvisi,
  };
  const stop = fermo as BotStop | null;
  const fine = async (tipo: BotStopTipo, errore: string): Promise<EsitoBot<T>> => {
    log(`STOP ${tipo}: ${errore}`);
    if (daAgente(tipo) && !escalation) await escala(null, tipo, errore);
    const esc = escalation as BotEscalation | null;
    if (esc) {
      const cartella = o.cartellaEscalation === undefined ? path.join(os.homedir(), ".reglo-portale", "escalation") : o.cartellaEscalation;
      if (cartella) {
        try {
          log(`escalation: testo della pagina salvato in ${path.basename(salvaEscalation(esc, cartella))}`);
        } catch (err) {
          log(`escalation: testo della pagina NON salvato (${err instanceof Error ? err.message.split("\n")[0] : String(err)})`);
        }
      }
      await o.onEscalation?.(esc);
    }
    return { ok: false, tipo, azione: ESITI[tipo].azione, errore, escalation: esc, ...comune };
  };
  if (stop) {
    // Login ricomparso durante il flusso: il prossimo flusso farà UN login (regole di `PortaleSession`).
    if (stop.tipo === "sessione") await session.forget();
    return fine(stop.tipo, stop.message);
  }
  if (!r.ok) {
    const err = r.error ?? "errore";
    const tipo: BotStopTipo = /firewall|403|429/i.test(err)
      ? "blocco"
      : r.loginOutcome
        ? esitoDelLogin(r.loginOutcome, err)
        : r.login === "nessuno"
          ? // Niente login (blocco `niente-login`, sessione assente o ferma): l'operazione dopo potrà farlo.
            "sessione"
          : "escalation";
    return fine(tipo, err);
  }
  return { ok: true, valore: r.value as T, ...comune };
}
