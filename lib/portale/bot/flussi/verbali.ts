/**
 * REG-882 — BOT, processo 7: esiti e verbali, SOLO la ricerca (ricognizione `07-esiti-verbali.md`).
 *
 * [VERO 24/12 18:56 e 20:5x] SUPE → «Verbali Svolti - Cons.» → Tipo Esame + Data Verbale da/a →
 * «Ricerca» (`ReadConseguimento_pagingConseguimento`): QUIZ negli ultimi 7 giorni, 2–3 verbali.
 * Il «Dettaglio» del verbale (`Select_viewDetailVerbale`) NON è nel bot: sul vero non si è aperto
 * (24/12 19:15, `viewErrorSelectingElement`). Gli esiti per candidato si leggono, per ora, dal
 * «Dettaglio Prenotazione» del candidato (`verbaliCandidato` in `supe.ts`).
 */
import { voceApp } from "../ingresso";
import { altrePagine, BotStop, esitoRicerca, invia, righe, scegli, scriviData, tabellaCon, tabelle, type BotCtx } from "../pagina";
import { dataPortale, INVII_DEL_BOT } from "../regole";

export type VerbaleSvolto = {
  data: string;
  esame: string;
  fascia: string;
  numero: string;
  candidatiPrenotati: string;
  stato: string;
  ufficio: string;
  localita: string;
  aula: string;
  descrizioneLocalita: string;
  indirizzo: string;
};

export async function verbaliSvolti(ctx: BotCtx, f: { tipoEsame: "QUIZ" | "GUIDA" | "ORALE" | "SCRITTO"; da: Date; a: Date }): Promise<VerbaleSvolto[]> {
  await voceApp(ctx, "supe", "Verbali Svolti - Cons.", "7 verbali svolti");
  await scegli(ctx, "Tipo Esame", f.tipoEsame, "7 filtri");
  await scriviData(ctx, "Data Verbale (da)", dataPortale(f.da), "7 filtri");
  await scriviData(ctx, "Data Verbale (a)", dataPortale(f.a), "7 filtri");
  await invia(ctx, "Ricerca", INVII_DEL_BOT.verbaliRicerca, "7 ricerca");
  const e = await esitoRicerca(ctx, "7 ricerca");
  if (e.vuota) return [];
  // La prima colonna è «Sel.» (nelle strutture salvate è coperta): si riconosce dalle altre.
  const t = tabellaCon(await tabelle(ctx), ["Data Verb.", "Esame", "Verb.", "Stato Verb."]);
  if (!t) throw new BotStop("escalation", "7: tabella dei verbali non trovata");
  await altrePagine(ctx, "7 verbali");
  const out = righe(t).map((r) => ({
    data: r["Data Verb."] ?? "",
    esame: r["Esame"] ?? "",
    fascia: r["F.O"] ?? "",
    numero: r["Verb."] ?? "",
    candidatiPrenotati: r["Cand. Pren."] ?? "",
    stato: r["Stato Verb."] ?? "",
    ufficio: r["Uff. Prov."] ?? "",
    localita: r["Loc."] ?? "",
    aula: r["Aula"] ?? "",
    descrizioneLocalita: r["Desc. Località"] ?? "",
    indirizzo: r["Indirizzo"] ?? "",
  }));
  ctx.log(`7: ${out.length} verbali`);
  return out;
}
