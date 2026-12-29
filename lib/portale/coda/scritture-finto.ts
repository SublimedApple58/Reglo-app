/**
 * REG-882 — INVIO e VERIFICA di una scrittura sulla sessione dell'autoscuola (piano 018, fase 3).
 * [FINTO] SOLO verso il Portale finto in locale: il modulo generico `inserimento.jsp` e la ricerca
 * `ricerca-cf.jsp` esistono solo lì, e `armSubmit` rifiuta per costruzione il dominio del Portale vero
 * (nessun POST d'invio può uscire verso il vero). Le pagine vere degli invii si mappano più avanti (W1).
 *
 * Dentro un tentativo, come il resto del bot: stessa sessione, nessun retry, un solo POST d'invio.
 * - Tutto ciò che si ferma PRIMA del clic su «Conferma» è `non-partita` con il codice del catalogo
 *   (login, PIN, app, pagina, modulo che non mostra i valori attesi).
 * - Dopo il clic, qualunque cosa che non sia una ricevuta chiara o un rifiuto chiaro è `incerta`.
 *
 * Niente dati della pratica nei passi né nei log: solo percorsi e numeri.
 */
import { eseguiFlussoBot, type OpzioniBot } from "@/lib/portale/bot/esegui";
import { entraInApp } from "@/lib/portale/bot/ingresso";
import { BotStop } from "@/lib/portale/bot/pagina";
import type { EsitoInvio, EsitoVerifica } from "@/lib/portale/coda/esecutore";
import { TABLE_EXTRACTOR, parseExamRequests, type PortaleTable } from "@/lib/portale/reading/parse";
import type { PortaleSession } from "@/lib/portale/session";

/** Dati di una scrittura com'è oggi in Reglo (dal `PortaleSubmission` confermato). */
export type DatiScrittura = {
  /** Tipo di pratica sul modulo (`exam_request`, …). */
  tipoPratica: string;
  campi: { name: string; label: string; value: string }[];
  /** Per la verifica «Cerca sul Portale». */
  codiceFiscale: string;
  dataHash: string;
};

export type OpzioniScrittura = OpzioniBot & {
  /** Attesa della ricevuta dopo «Conferma» (predefinita 12 s). */
  attesaConfermaMs?: number;
};

/** Area riservata (dove c'è «Accesso ai servizi»). */
const AREA_RISERVATA = "/web/portale-automobilista/homepage-professionista";

/**
 * [FINTO] Alla fine di un invio o di una verifica si torna all'area riservata: le pagine del modulo e
 * della ricerca del finto non hanno il logo per uscire a clic, e dopo un esito incerto la pagina può
 * restare appesa alla «Conferma» che non torna. Così il tentativo dopo riparte da una pagina ferma.
 * Nessun POST: è una GET, e la «Conferma» appesa non si ripete.
 */
async function tornaAreaRiservata(page: import("@playwright/test").Page, origin: string) {
  await page.goto(`${origin}${AREA_RISERVATA}`, { waitUntil: "load", timeout: 15_000 }).catch(() => null);
}

const breve = (e: unknown) => (e instanceof Error ? e.message.split("\n")[0].slice(0, 200) : "errore");

export async function inviaSuSessione(session: PortaleSession, dati: DatiScrittura, o: OpzioniScrittura = {}): Promise<EsitoInvio> {
  let dopoConferma: EsitoInvio | null = null;
  const r = await eseguiFlussoBot(
    session,
    "invio",
    async (ctx) => {
      await entraInApp(ctx, "patenti", "invio 1 app");
      const campi = dati.campi.map((f) => `${f.name}|${f.label.replace(/[,|]/g, " ")}`).join(",");
      const resp = await ctx.page.goto(`${ctx.origin}/RichiestaPatenti/inserimento.jsp?tipo=${encodeURIComponent(dati.tipoPratica)}&campi=${encodeURIComponent(campi)}`, { waitUntil: "load" });
      if (!resp || resp.status() >= 400) throw new BotStop("escalation", `modulo d'invio non aperto (${resp?.status() ?? "nessuna risposta"})`);
      ctx.log("invio 2 modulo");
      for (const f of dati.campi) await ctx.page.fill(`#ins [name="${f.name}"]`, f.value);
      // Il modulo deve mostrare esattamente i valori confermati, sennò non si conferma.
      const mostrati = await ctx.page.$$eval("#ins input:not([type=hidden]):not([type=submit])", (els) =>
        Object.fromEntries(els.map((e) => [(e as HTMLInputElement).name, (e as HTMLInputElement).value])),
      );
      if (dati.campi.some((f) => mostrati[f.name] !== f.value)) throw new BotStop("escalation", "il modulo non mostra i valori confermati");
      ctx.log("invio 3 controllo");
      const action = await ctx.page.$eval("#ins", (f) => (f as HTMLFormElement).action);
      if (!ctx.helpers.armSubmit(action)) throw new BotStop("vietato", "invio non ammesso verso questo Portale");

      // Da qui in poi l'invio può essere partito: qualunque cosa non sia chiara è INCERTA.
      try {
        const nav = ctx.page.waitForNavigation({ waitUntil: "load", timeout: o.attesaConfermaMs ?? 12_000 }).catch(() => null);
        await ctx.page.click("#ins input[type=submit]", { noWaitAfter: true });
        ctx.log("invio 4 conferma");
        if (!(await nav)) {
          dopoConferma = { esito: "incerta", errore: "nessuna risposta dopo «Conferma»" };
          await tornaAreaRiservata(ctx.page, ctx.origin);
          return;
        }
        const err = await ctx.page.$eval(".errorMessage", (e) => (e.textContent ?? "").trim()).catch(() => null);
        if (err) {
          // Rifiuto con codice EP…: il testo va al titolare tramite il PortaleSubmission, non nei log.
          dopoConferma = { esito: "rifiutata", errore: /^([A-Z]{2}\d{3,5})\b/.exec(err)?.[1] ?? "rifiuto del Portale" };
          await tornaAreaRiservata(ctx.page, ctx.origin);
          return;
        }
        const righe = ((await ctx.page.evaluate(TABLE_EXTRACTOR)) as PortaleTable[]).flatMap((t) => parseExamRequests(t));
        const riga = righe[0];
        dopoConferma = riga
          ? { esito: "inviata", valore: { marcaOperativa: riga.marcaOperativa, protocollo: riga.protocollo, stato: riga.status } }
          : { esito: "incerta", errore: "pagina dopo «Conferma» senza ricevuta" };
        await tornaAreaRiservata(ctx.page, ctx.origin);
      } catch (e) {
        dopoConferma = { esito: "incerta", errore: `dopo «Conferma»: ${breve(e)}` };
        await tornaAreaRiservata(ctx.page, ctx.origin);
      }
    },
    o,
  );
  if (dopoConferma) return dopoConferma;
  if (r.ok) return { esito: "incerta", errore: "flusso finito senza esito" }; // non dovrebbe succedere: nel dubbio, incerta
  return { esito: "non-partita", codice: r.tipo, errore: r.errore };
}

/**
 * Verifica «Cerca sul Portale» per codice fiscale: c'è una richiesta registrata? Sola lettura.
 * [FINTO] Sul finto la ricerca elenca le richieste ricevute per quel codice fiscale.
 */
export async function verificaSuSessione(session: PortaleSession, dati: DatiScrittura, o: OpzioniBot = {}): Promise<EsitoVerifica> {
  const r = await eseguiFlussoBot(
    session,
    "verifica-invio",
    async (ctx) => {
      await entraInApp(ctx, "patenti", "verifica 1 app");
      const resp = await ctx.page.goto(`${ctx.origin}/RichiestaPatenti/ricerca-cf.jsp?cf=${encodeURIComponent(dati.codiceFiscale)}`, { waitUntil: "load" });
      if (!resp || resp.status() >= 400) throw new BotStop("escalation", `ricerca non aperta (${resp?.status() ?? "nessuna risposta"})`);
      const righe = ((await ctx.page.evaluate(TABLE_EXTRACTOR)) as PortaleTable[]).flatMap((t) => parseExamRequests(t));
      ctx.log(`verifica 2 righe ${righe.length}`);
      await tornaAreaRiservata(ctx.page, ctx.origin);
      return righe.at(-1) ?? null;
    },
    o,
  );
  if (!r.ok) return { esito: "non-verificabile", codice: r.tipo, errore: r.errore };
  return r.valore ? { esito: "fatta", valore: { marcaOperativa: r.valore.marcaOperativa, protocollo: r.valore.protocollo, stato: r.valore.status } } : { esito: "non-fatta" };
}
