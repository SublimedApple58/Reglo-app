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
import { entraInApp } from "../ingresso";
import { BotStop, chiudiFinestra, clicCella, clicVoce, esitoRicerca, invia, righe, scriviData, tabellaCon, tabelle, type BotCtx } from "../pagina";
import { dataPortale, finestreDiSetteGiorni } from "../regole";

const paginaDi = (ctx: BotCtx) =>
  ctx.page.evaluate(() => {
    const m = /Pagina\s*(\d+)\s*di\s*(\d+)/i.exec(document.body?.innerText ?? "");
    return m ? { pagina: Number(m[1]), di: Number(m[2]) } : null;
  });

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
  if (!t) throw new BotStop("pagina", "1: tabella di Verifica Pagamenti non trovata");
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
  const p = await paginaDi(ctx);
  ctx.log(`1: ${tariffe.length} tariffe da abbinare${p && p.di > 1 ? ` (pagina 1 di ${p.di}, le altre non lette)` : ""}`);
  return { tariffe, altrePagine: Boolean(p && p.di > 1) };
}

export type RichiestaPagamento = { idCarrello: string; idRichiesta: string; codiceTariffa: string; ambito: string; urgente: string; cumulativa: string; stato: string; dataCreazione: string };

export type MieiPagamenti = { richieste: RichiestaPagamento[]; finestre: number; pagineNonLette: number };

/**
 * I Miei Pagamenti tra `da` e `a`, a finestre di 7 giorni (dalla più recente), al massimo
 * `maxFinestre` ricerche per flusso (predefinito 5: più passi in un giro, ma non a raffica).
 */
export async function mieiPagamenti(ctx: BotCtx, q: { da: Date; a: Date; maxFinestre?: number }): Promise<MieiPagamenti> {
  const finestre = finestreDiSetteGiorni(q.da, q.a);
  const max = q.maxFinestre ?? 5;
  if (finestre.length > max) throw new BotStop("vietato", `1: ${finestre.length} finestre di 7 giorni, il massimo per flusso è ${max}`);
  await entraInApp(ctx, "pagamenti", "1");
  await clicVoce(ctx, "Pagamenti", "1 menu pagamenti");
  await clicVoce(ctx, "I Miei Pagamenti", "1 miei pagamenti");
  const viste = new Map<string, RichiestaPagamento>();
  let pagineNonLette = 0;
  for (const [i, w] of finestre.entries()) {
    await scriviData(ctx, "Data Creazione Richiesta (Da)", dataPortale(w.da), `1 finestra ${i + 1}`);
    await scriviData(ctx, "Data Creazione Richiesta (A)", dataPortale(w.a), `1 finestra ${i + 1}`);
    // Ricerca senza POST [VERO 24/12]: è un modulo in GET, il bot lo controlla prima di premere.
    await invia(ctx, "Avvia Ricerca", null, `1 ricerca ${i + 1}`, { senzaPagina: true });
    const e = await esitoRicerca(ctx, `1 ricerca ${i + 1}`);
    if (e.vuota) continue;
    const t = tabellaCon(await tabelle(ctx), ["Id. Carrello", "Id. Richiesta", "Cod. Tariffa", "Stato", "Data Creazione"]);
    for (const r of t ? righe(t) : []) {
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
    const p = await paginaDi(ctx);
    if (p && p.di > 1) pagineNonLette += p.di - 1;
  }
  ctx.log(`1: ${viste.size} richieste in ${finestre.length} finestre${pagineNonLette ? `, ${pagineNonLette} pagine non lette` : ""}`);
  return { richieste: [...viste.values()], finestre: finestre.length, pagineNonLette };
}
