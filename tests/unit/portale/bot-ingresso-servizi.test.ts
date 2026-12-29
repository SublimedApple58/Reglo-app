/**
 * REG-882 — l'elenco di «Accesso ai servizi» si apre SOLO se non è già aperto.
 * [VERO 29/12 11:49] la lettura prima aveva lasciato l'elenco aperto; il clic del giro dopo l'ha richiuso
 * e la voce di SUPE non si vedeva più (escalation). Pagina finta: si dice solo quali voci si vedono.
 */
const clic = jest.fn(async () => undefined);
jest.mock("@/lib/portale/bot/pagina", () => ({
  ...jest.requireActual("@/lib/portale/bot/pagina"),
  clicVoce: (...a: unknown[]) => (clic as unknown as (...x: unknown[]) => Promise<void>)(...a),
}));

import { apriServizi } from "@/lib/portale/bot/ingresso";
import type { BotCtx } from "@/lib/portale/bot/pagina";

function ctx(visibili: string[]) {
  const log: string[] = [];
  const c = {
    page: { evaluate: async (_fn: unknown, testo: string) => visibili.includes(testo) },
    log: (l: string) => void log.push(l),
  } as unknown as BotCtx;
  return { c, log };
}

beforeEach(() => clic.mockClear());

describe("apriServizi", () => {
  it("elenco già aperto (la voce dell'app si vede): nessun clic su «Accesso ai servizi»", async () => {
    const { c, log } = ctx(["Accesso ai servizi", "Sistema Unico Prenotazione Esame"]);
    await apriServizi(c, "Sistema Unico Prenotazione Esame", "2 servizi");
    expect(clic).not.toHaveBeenCalled();
    expect(log).toEqual(["2 servizi: elenco delle app già aperto"]);
  });

  it("elenco chiuso: UN clic su «Accesso ai servizi»", async () => {
    const { c } = ctx(["Accesso ai servizi"]);
    await apriServizi(c, "Sistema Unico Prenotazione Esame", "2 servizi");
    expect(clic).toHaveBeenCalledTimes(1);
    expect(clic).toHaveBeenCalledWith(c, "Accesso ai servizi", "2 servizi");
  });
});
