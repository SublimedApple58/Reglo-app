/**
 * REG-882 — BOT, processo 0: mappa dei servizi (ricognizione `00-mappa-servizi.md`).
 *
 * Area riservata → «Accesso ai servizi»: l'elenco delle app si apre nella stessa pagina, senza PIN
 * [VERO 24/12 12:02]. Il bot legge i nomi delle app e controlla che ci siano quelle che usa.
 */
import { apriServizi, BOT_APPS, vaiAreaRiservata } from "../ingresso";
import { BotStop, type BotCtx } from "../pagina";

export type MappaServizi = {
  /** Nomi delle app nell'ordine del Portale. */
  app: string[];
  /** App che il bot usa e che mancano dall'elenco (un'utenza senza abilitazione, o un menu cambiato). */
  mancanti: string[];
  /**
   * «Info collegamento»: data e ora dell'ultimo collegamento registrato dal Portale [VERO 24/12 12:02: il
   * riquadro c'è e mostrava il giro precedente; FINTO: il formato «gg/mm/aaaa hh:mm»]. Serve a vedere
   * accessi che non sono del bot. Null se il riquadro non c'è o non ha una data.
   */
  ultimoCollegamento: string | null;
};

export async function leggiServizi(ctx: BotCtx): Promise<MappaServizi> {
  await vaiAreaRiservata(ctx, "0");
  // Elenco già aperto (es. lasciato aperto dalla lettura prima): un altro clic lo richiuderebbe [VERO 29/12 11:49].
  await apriServizi(ctx, BOT_APPS.patenti.voce, "0 servizi");
  // Le app sono i link che seguono «Accesso ai servizi», nello stesso elenco del primo [VERO 24/12 12:02:
  // da «Invio Permessi UCO» a «Rettifica Dati Anagrafici per Rinnovo Patente», poi «Modulistica»].
  const app = await ctx.page.evaluate(() => {
    const norm = (t: string | null) => (t ?? "").replace(/\s+/g, " ").trim();
    const vis = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
    const links = Array.from(document.querySelectorAll("a")).filter(vis);
    const i = links.findIndex((a) => norm(a.textContent) === "Accesso ai servizi");
    const primo = links[i + 1];
    if (i < 0 || !primo) return [] as string[];
    const elenco = primo.closest("ul, ol") ?? primo.parentElement?.parentElement ?? null;
    if (!elenco || elenco.contains(links[i])) return [] as string[];
    return Array.from(elenco.querySelectorAll("a"))
      .filter(vis)
      .map((a) => norm(a.textContent))
      .filter(Boolean);
  });
  if (!app.length) throw new BotStop("escalation", "0: l'elenco delle app in «Accesso ai servizi» non si trova");
  const mancanti = Object.values(BOT_APPS)
    .map((a) => a.voce)
    .filter((v) => !app.includes(v));
  const ultimoCollegamento = await ctx.page.evaluate(() => {
    const t = (document.body?.innerText ?? "").replace(/\s+/g, " ");
    const m = /Info collegamento\D{0,80}?(\d{2}\/\d{2}\/\d{4})(?:\D{1,12}(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?))?/i.exec(t);
    return m ? [m[1], m[2]].filter(Boolean).join(" ") : null;
  });
  ctx.log(`0: ${app.length} app, mancanti ${mancanti.length}, info collegamento ${ultimoCollegamento ? "letta" : "assente"}`);
  return { app, mancanti, ultimoCollegamento };
}
