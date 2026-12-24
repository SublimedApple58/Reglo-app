/**
 * REG-882 — BOT, processo 0: mappa dei servizi (ricognizione `00-mappa-servizi.md`).
 *
 * Area riservata → «Accesso ai servizi»: l'elenco delle app si apre nella stessa pagina, senza PIN
 * [VERO 24/12 12:02]. Il bot legge i nomi delle app e controlla che ci siano quelle che usa.
 */
import { BOT_APPS, vaiAreaRiservata } from "../ingresso";
import { BotStop, clicVoce, type BotCtx } from "../pagina";

export type MappaServizi = {
  /** Nomi delle app nell'ordine del Portale. */
  app: string[];
  /** App che il bot usa e che mancano dall'elenco (un'utenza senza abilitazione, o un menu cambiato). */
  mancanti: string[];
};

export async function leggiServizi(ctx: BotCtx): Promise<MappaServizi> {
  await vaiAreaRiservata(ctx, "0");
  await clicVoce(ctx, "Accesso ai servizi", "0 servizi");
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
  if (!app.length) throw new BotStop("pagina", "0: l'elenco delle app in «Accesso ai servizi» non si trova");
  const mancanti = Object.values(BOT_APPS)
    .map((a) => a.voce)
    .filter((v) => !app.includes(v));
  ctx.log(`0: ${app.length} app, mancanti ${mancanti.length}`);
  return { app, mancanti };
}
