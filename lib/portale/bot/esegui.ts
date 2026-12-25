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

import type { PortaleSession } from "@/lib/portale/session";

import { BotStop, type BotCtx, type BotStopTipo } from "./pagina";
import { PORTALE_NON_DISPONIBILE } from "./regole";

export type EsitoBot<T> =
  | { ok: true; valore: T; login: "riusata" | "fatto" | "nessuno"; passi: string[]; postPassati: string[]; bloccate: string[] }
  | { ok: false; tipo: BotStopTipo | "login" | "errore"; errore: string; login: "riusata" | "fatto" | "nessuno"; passi: string[]; postPassati: string[]; bloccate: string[] };

export type FlussoBot<T> = (ctx: BotCtx) => Promise<T>;

export function nienteLoginAttivo(home = os.homedir()) {
  return fs.existsSync(path.join(home, ".reglo-portale", "niente-login"));
}

export async function eseguiFlussoBot<T>(session: PortaleSession, nome: string, flusso: FlussoBot<T>, o: { noLogin?: boolean; log?: (l: string) => void } = {}): Promise<EsitoBot<T>> {
  const passi: string[] = [];
  const log = (l: string) => {
    passi.push(l);
    o.log?.(l);
  };
  const prima = session.traffic;
  let fermo: BotStop | null = null;
  const r = await session.run(
    `bot-${nome}`,
    async (page, helpers) => {
      try {
        return await flusso({ page, origin: session.origin, helpers, log });
      } catch (e) {
        // Il blocco ferma la sessione (lo fa `session.run` vedendo 403/firewall nel messaggio): si rilancia.
        if (e instanceof BotStop && e.tipo !== "blocco") {
          fermo = e;
          return undefined as T;
        }
        throw e;
      }
    },
    { noProbe: true, noLogin: o.noLogin || nienteLoginAttivo() },
  );
  const dopo = session.traffic;
  const traffico = { postPassati: dopo.allowedPosts.slice(prima.allowedPosts.length), bloccate: dopo.blockedRequests.filter((x) => !prima.blockedRequests.includes(x)) };
  const stop = fermo as BotStop | null;
  if (stop) {
    log(`STOP ${stop.tipo}: ${stop.message}`);
    // Login ricomparso durante il flusso: il prossimo flusso farà UN login (regole di `PortaleSession`).
    if (stop.tipo === "sessione") await session.forget();
    return { ok: false, tipo: stop.tipo, errore: stop.message, login: r.login, passi, ...traffico };
  }
  if (!r.ok) {
    const tipo = /firewall|403|429/i.test(r.error ?? "")
      ? "blocco"
      : r.loginOutcome === "portal-system-error"
        ? // Guasto del Portale al login: mai «login fallito» (Tiziano, 25/12).
          PORTALE_NON_DISPONIBILE.test(r.error ?? "") || /non disponibile/i.test(r.error ?? "")
          ? "portale-non-disponibile"
          : "sistema"
        : r.loginOutcome || r.login === "nessuno"
          ? "login"
          : "errore";
    log(`STOP ${tipo}: ${r.error ?? "?"}`);
    return { ok: false, tipo, errore: r.error ?? "errore", login: r.login, passi, ...traffico };
  }
  return { ok: true, valore: r.value as T, login: r.login, passi, ...traffico };
}
