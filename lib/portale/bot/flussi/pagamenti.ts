/**
 * REG-882 — BOT, processo 1: Portale dei pagamenti, SOLO lettura (ricognizione `01-pagopa.md`).
 *
 * «Accesso ai servizi» → «Pagamento pratiche online PagoPA» → `/sistema-pagamenti/`, stessa scheda,
 * niente PIN [VERO 24/12 12:04]. Il bot legge:
 * - Verifiche → Verifica Pagamenti: richieste PAGATE pronte da abbinare, per tariffa, e (a scelta)
 *   gli estremi di pagamento dietro ai numeri [VERO 24/12 pomeriggio];
 * - Pagamenti → I Miei Pagamenti: ricerca per data di creazione, al massimo 7 giorni compresi
 *   [VERO 24/12: 18→24 ok con 23 richieste, 17→24 rifiutato].
 * Mai: carrello, «Aggiungi», «Crea avviso di pagamento», «Procedi con il pagamento», voucher,
 * Tariffario (chiede un CAPTCHA [VERO 24/12]).
 * Solo la PRIMA pagina delle tabelle: i bottoni di pagina non sono ancora stati provati sul vero.
 */
import { entraInApp, visibile } from "../ingresso";
import { altrePagine, BotStop, campoPresente, chiudiFinestra, clicCella, clicVoce, esitoRicerca, invia, righe, scriviData, tabellaCon, tabelle, type BotCtx } from "../pagina";
import { dataPortale, finestreDiSetteGiorni } from "../regole";

export type TariffaDaAbbinare = {
  ambito: string;
  tariffa: string;
  automatico: number;
  manuale: number;
  /** Estremi di pagamento (solo se chiesti), dalla finestra che si apre col numero. */
  estremiAutomatico?: string[];
  estremiManuale?: string[];
};

export type VerificaPagamenti = { tariffe: TariffaDaAbbinare[]; altrePagine: boolean };

const INTESTAZIONI_SALDO = ["Ambito", "Tariffa", "Abbinamento Automatico", "Abbinamento Manuale"];

async function leggiFinestraEstremi(ctx: BotCtx): Promise<string[]> {
  return ctx.page.evaluate(() => {
    const t = Array.from(document.querySelectorAll("table")).find(
      (x) => (x as HTMLElement).getClientRects().length > 0 && Array.from(x.querySelectorAll("th")).some((th) => (th.textContent ?? "").trim() === "Estremi di Pagamento") && x.closest("[role=dialog], .modal, .swal2-popup"),
    );
    if (!t) return [] as string[];
    return Array.from(t.querySelectorAll("tbody tr td"))
      .map((td) => (td.textContent ?? "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
  });
}

export async function verificaPagamenti(ctx: BotCtx, o: { estremi?: boolean } = {}): Promise<VerificaPagamenti> {
  await entraInApp(ctx, "pagamenti", "1");
  await clicVoce(ctx, "Verifiche", "1 menu verifiche");
  await clicVoce(ctx, "Verifica Pagamenti", "1 verifica pagamenti");
  const t = tabellaCon(await tabelle(ctx), INTESTAZIONI_SALDO);
  if (!t) throw new BotStop("escalation", "1: tabella di Verifica Pagamenti non trovata");
  const tariffe: TariffaDaAbbinare[] = righe(t).map((r) => ({
    ambito: r["Ambito"] ?? "",
    tariffa: r["Tariffa"] ?? "",
    automatico: Number(r["Abbinamento Automatico"] ?? "0") || 0,
    manuale: Number(r["Abbinamento Manuale"] ?? "0") || 0,
  }));
  if (o.estremi) {
    for (const [i, x] of tariffe.entries()) {
      for (const [col, n, key] of [
        ["Abbinamento Automatico", x.automatico, "estremiAutomatico"],
        ["Abbinamento Manuale", x.manuale, "estremiManuale"],
      ] as const) {
        if (!n) continue;
        await clicCella(ctx, INTESTAZIONI_SALDO, i, col, `1 estremi ${i + 1}`);
        x[key] = await leggiFinestraEstremi(ctx);
        await chiudiFinestra(ctx, `1 estremi ${i + 1}`);
      }
    }
  }
  const p = await altrePagine(ctx, "1 verifica pagamenti");
  ctx.log(`1: ${tariffe.length} tariffe da abbinare`);
  return { tariffe, altrePagine: Boolean(p && p.di > 1) };
}

export type RichiestaPagamento = { idCarrello: string; idRichiesta: string; codiceTariffa: string; ambito: string; urgente: string; cumulativa: string; stato: string; dataCreazione: string };

export type MieiPagamenti = { richieste: RichiestaPagamento[]; finestre: number; pagineNonLette: number };

/**
 * Menu Pagamenti → «I Miei Pagamenti» [VERO 24/12, 29/12]. Se la voce si vede già (menu aperto) non si
 * riclicca «Pagamenti», che potrebbe richiuderlo (come «Accesso ai servizi» [VERO 29/12 11:49]).
 */
async function apriMieiPagamenti(ctx: BotCtx, passo: string) {
  if (!(await visibile(ctx, "I Miei Pagamenti"))) await clicVoce(ctx, "Pagamenti", `${passo} menu pagamenti`);
  await clicVoce(ctx, "I Miei Pagamenti", `${passo} miei pagamenti`);
}

/**
 * I Miei Pagamenti tra `da` e `a`, a finestre di 7 giorni (dalla più recente), al massimo
 * `maxFinestre` ricerche per flusso (predefinito 5: più passi in un giro, ma non a raffica).
 */
export async function mieiPagamenti(ctx: BotCtx, q: { da: Date; a: Date; maxFinestre?: number }): Promise<MieiPagamenti> {
  const finestre = finestreDiSetteGiorni(q.da, q.a);
  const max = q.maxFinestre ?? 5;
  if (finestre.length > max) throw new BotStop("vietato", `1: ${finestre.length} finestre di 7 giorni, il massimo per flusso è ${max}`);
  await entraInApp(ctx, "pagamenti", "1");
  await apriMieiPagamenti(ctx, "1");
  const viste = new Map<string, RichiestaPagamento>();
  let pagineNonLette = 0;
  for (const [i, w] of finestre.entries()) {
    // [VERO 30/12 14:04 del 29/12] dopo la prima «Avvia Ricerca» la pagina dei risultati NON ha più i campi
    // data. Strada nota: si riapre «I Miei Pagamenti» dal menu, come all'inizio. Se i campi mancano ancora,
    // caso dubbio all'agente: niente altre strade.
    if (i > 0 && !(await campoPresente(ctx, "Data Creazione Richiesta (Da)"))) {
      ctx.log(`1 finestra ${i + 1}: campi data assenti dopo la ricerca, si riapre «I Miei Pagamenti» dal menu`);
      await apriMieiPagamenti(ctx, `1 finestra ${i + 1}`);
      if (!(await campoPresente(ctx, "Data Creazione Richiesta (Da)")))
        throw new BotStop("escalation", `1 finestra ${i + 1}: campi data assenti anche dopo aver riaperto «I Miei Pagamenti» (caso dubbio)`);
    }
    await scriviData(ctx, "Data Creazione Richiesta (Da)", dataPortale(w.da), `1 finestra ${i + 1}`);
    await scriviData(ctx, "Data Creazione Richiesta (A)", dataPortale(w.a), `1 finestra ${i + 1}`);
    // Ricerca senza POST [VERO 24/12]: è un modulo in GET, il bot lo controlla prima di premere.
    await invia(ctx, "Avvia Ricerca", null, `1 ricerca ${i + 1}`, { senzaPagina: true });
    const e = await esitoRicerca(ctx, `1 ricerca ${i + 1}`);
    if (e.vuota) continue;
    const t = tabellaCon(await tabelle(ctx), ["Id. Carrello", "Id. Richiesta", "Cod. Tariffa", "Stato", "Data Creazione"]);
    // [VERO 30/12 12:30] «0 richieste in 2 finestre» senza sapere quale risposta abbia dato il Portale: né una
    // frase «nessun risultato» nota né la tabella → escalation (testo della pagina salvato), mai zero a caso.
    if (!t) throw new BotStop("escalation", `1 ricerca ${i + 1}: né la tabella dei pagamenti né una risposta «nessun risultato» nota`);
    for (const r of righe(t)) {
      const x: RichiestaPagamento = {
        idCarrello: r["Id. Carrello"] ?? "",
        idRichiesta: r["Id. Richiesta"] ?? "",
        codiceTariffa: r["Cod. Tariffa"] ?? "",
        ambito: r["Ambito"] ?? "",
        urgente: r["Urgente"] ?? "",
        cumulativa: r["Cumulativa"] ?? "",
        stato: r["Stato"] ?? "",
        dataCreazione: r["Data Creazione"] ?? "",
      };
      if (x.idRichiesta) viste.set(x.idRichiesta, x);
    }
    const p = await altrePagine(ctx, `1 ricerca ${i + 1}`);
    if (p && p.di > 1) pagineNonLette += p.di - 1;
  }
  ctx.log(`1: ${viste.size} richieste in ${finestre.length} finestre${pagineNonLette ? `, ${pagineNonLette} pagine non lette` : ""}`);
  return { richieste: [...viste.values()], finestre: finestre.length, pagineNonLette };
}

// ------------------------------------------------------------------ IUV Disaggregati

export type IuvDisaggregato = { codiceIuv: string; tipoIncasso: string; importo: string; dataPagamento: string };

const INTESTAZIONI_IUV = ["Codice Iuv", "Tipo di Incasso", "Importo", "Data Pagamento"];

/**
 * Pagamenti → IUV Disaggregati: gli IUV disaggregati ancora disponibili. Nessuna ricerca da inviare: la
 * tabella c'è subito [VERO 24/12: colonne Codice Iuv, Tipo di Incasso, Importo, Data Pagamento; 0
 * elementi, «Pagina0 di 0»]. Righe piene mai viste sul vero [FINTO]. Solo la prima pagina.
 */
export async function iuvDisaggregati(ctx: BotCtx): Promise<{ iuv: IuvDisaggregato[]; altrePagine: boolean }> {
  await entraInApp(ctx, "pagamenti", "1");
  await clicVoce(ctx, "Pagamenti", "1 menu pagamenti");
  await clicVoce(ctx, "IUV Disaggregati", "1 iuv");
  const t = tabellaCon(await tabelle(ctx), INTESTAZIONI_IUV);
  if (!t) throw new BotStop("escalation", "1: tabella degli IUV disaggregati non trovata");
  const iuv = righe(t)
    .filter((r) => (r["Codice Iuv"] ?? "").trim())
    .map((r) => ({ codiceIuv: r["Codice Iuv"] ?? "", tipoIncasso: r["Tipo di Incasso"] ?? "", importo: r["Importo"] ?? "", dataPagamento: r["Data Pagamento"] ?? "" }));
  const p = await altrePagine(ctx, "1 iuv");
  ctx.log(`1: ${iuv.length} IUV disaggregati`);
  return { iuv, altrePagine: Boolean(p && p.di > 1) };
}

// ------------------------------------------------------------------ Dettaglio di una richiesta (importo)

export type DettaglioPagamento = { stato: string; codiceTariffa: string; importi: string[] };

/** Righe che parlano di importi: «Importo …», «Totale …», cifre in euro. Mai la causale (può avere un nome). */
const RIGA_IMPORTO = /importo|totale|€|\beur\b|\d+,\d{2}\b/i;

/**
 * I Miei Pagamenti → ricerca della finestra di 7 giorni più recente → «+» della PRIMA riga (piano 021, importi
 * chiesti da Tiziano il 31/12). [VERO 24/12] ogni riga ha un «+» per il dettaglio, MAI aperto: cosa mostri non
 * si sa. È una lettura di ricognizione: si apre il «+» con le regole di sempre (niente link vietati, niente
 * uscite dal Portale, niente invii) e si tengono solo le righe con un importo. Nessun importo = escalation,
 * così la pagina (mascherata) arriva all'agente e si impara com'è fatta.
 */
export async function dettaglioPagamento(ctx: BotCtx, q: { da: Date; a: Date }): Promise<DettaglioPagamento | null> {
  const [w] = finestreDiSetteGiorni(q.da, q.a).slice(-1);
  if (!w) throw new BotStop("vietato", "1: finestra di date vuota");
  await entraInApp(ctx, "pagamenti", "1");
  await apriMieiPagamenti(ctx, "1 dettaglio");
  await scriviData(ctx, "Data Creazione Richiesta (Da)", dataPortale(w.da), "1 dettaglio");
  await scriviData(ctx, "Data Creazione Richiesta (A)", dataPortale(w.a), "1 dettaglio");
  await invia(ctx, "Avvia Ricerca", null, "1 dettaglio ricerca", { senzaPagina: true });
  const e = await esitoRicerca(ctx, "1 dettaglio ricerca");
  if (e.vuota) {
    ctx.log("1 dettaglio: nessuna richiesta nella finestra");
    return null;
  }
  const t = tabellaCon(await tabelle(ctx), ["Id. Carrello", "Id. Richiesta", "Cod. Tariffa", "Stato", "Data Creazione"]);
  if (!t || !t.rows.length) throw new BotStop("escalation", "1 dettaglio: tabella dei pagamenti assente");
  const r = righe(t)[0];
  await clicVoce(ctx, "+", "1 dettaglio +");
  const testo = await ctx.page.evaluate(() => (document.body?.innerText ?? "").slice(0, 20000)).catch(() => "");
  const importi = [
    ...new Set(
      testo
        .split("\n")
        .map((x) => x.replace(/\s+/g, " ").trim())
        .filter((x) => x.length > 0 && x.length < 120 && RIGA_IMPORTO.test(x) && !/causale/i.test(x)),
    ),
  ].slice(0, 12);
  if (!importi.length) throw new BotStop("escalation", "1 dettaglio: aperto il «+» ma nessun importo nella pagina (da ricognire)");
  ctx.log(`1 dettaglio: ${importi.length} righe con un importo`);
  return { stato: r["Stato"] ?? "", codiceTariffa: r["Cod. Tariffa"] ?? "", importi };
}
