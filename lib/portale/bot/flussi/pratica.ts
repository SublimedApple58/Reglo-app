/**
 * REG-882 — BOT, processo 6: stato della pratica e foglio rosa (ricognizione `06-pratica-foglio-rosa-tt2112.md`).
 *
 * Richiesta patenti (PIN) → menu:
 * - «Gestione» n. 2 = Richiesta Esame → Gestione, «Ricerca Richiesta per Esame» [VERO 24/12 17:54];
 * - «Gestione» n. 1 = Prenotazione → Gestione, «Ricerca Prenotazione» [VERO 24/12 18:4x].
 *
 * Mai (anche nel finto c'è la trappola): Foglio Rosa «Stampa» (ha chiuso la sessione [VERO 24/12 18:21])
 * e «Ristampa», «Modifica», «Anteprima Patente», «Visualizza» (TT2112, serve un via), «Nuovo rec. credito».
 */
import { voceApp } from "../ingresso";
import { BotStop, campiLetti, compila, esitoRicerca, invia, percorso, righe, scegli, scriviData, tabellaCon, tabelle, type BotCtx } from "../pagina";
import { dataPortale, INVII_DEL_BOT } from "../regole";

export type PraticaLetta = {
  marcaOperativa: string;
  statoRichiesta: string;
  tipologiaPagamento: string | null;
  estremoPagamento: string | null;
  foglioRosa: { codice: string | null; emissione: string | null; scadenza: string | null };
  /** Durata delle esercitazioni di guida (minuti), se compilata. */
  durataEsercitazioni: string | null;
};

export type RicercaPratica = { esito: "dettaglio"; pratica: PraticaLetta } | { esito: "nessuna" } | { esito: "elenco"; righe: Record<string, string>[] };

const v = (c: Record<string, string>, k: string) => {
  const x = c[k]?.trim();
  return x && !/^selezionare/i.test(x) ? x : null;
};

/**
 * Cerca la pratica per Marca Operativa. Con un solo risultato il Portale apre subito il
 * «Dettaglio Richiesta per Esame» [VERO 24/12 18:0x]; senza risultati «Nessun elemento…» [VERO];
 * con più risultati un elenco [FINTO: mai visto sul vero].
 * La ricerca per sole date è rifiutata dal Portale [VERO 24/12 18:0x]: il bot non la fa.
 */
export async function cercaPratica(ctx: BotCtx, q: { marcaOperativa: string }): Promise<RicercaPratica> {
  if (!q.marcaOperativa.trim()) throw new BotStop("vietato", "6: Marca Operativa vuota (il Portale rifiuta la ricerca senza criteri)");
  await voceApp(ctx, "patenti", "Gestione", "6 richiesta esame", { n: 2 });
  if (!percorso(ctx.page).endsWith("/richiestaEsame/Read_initAction.action")) throw new BotStop("pagina", `6: «Gestione» n. 2 non è Richiesta Esame (${percorso(ctx.page)})`);
  await compila(ctx, "Marca Operativa/Protocollo Richiesta", q.marcaOperativa.trim(), "6 marca");
  await invia(ctx, "Ricerca", INVII_DEL_BOT.praticaRicerca, "6 ricerca");
  const e = await esitoRicerca(ctx, "6 ricerca");
  if (e.vuota) return { esito: "nessuna" };
  const c = await campiLetti(ctx);
  // Il modulo di ricerca ha anche lui «Stato Richiesta»: il dettaglio si riconosce dal titolo o dal foglio rosa.
  const titolo = await ctx.page.evaluate(() => /Dettaglio Richiesta per Esame/i.test(document.body?.innerText ?? ""));
  if (titolo || "Codice Statino" in c) {
    const pratica: PraticaLetta = {
      marcaOperativa: v(c, "Marca Operativa") ?? q.marcaOperativa.trim(),
      statoRichiesta: v(c, "Stato Richiesta") ?? "",
      tipologiaPagamento: v(c, "Tipologia pagamento"),
      estremoPagamento: v(c, "Estremo pagamento"),
      foglioRosa: { codice: v(c, "Codice Statino"), emissione: v(c, "Data Emissione Statino"), scadenza: v(c, "Data Scadenza Statino") },
      durataEsercitazioni: v(c, "Durata (minuti)"),
    };
    ctx.log(`6: dettaglio letto (foglio rosa ${pratica.foglioRosa.codice ? "presente" : "assente"})`);
    return { esito: "dettaglio", pratica };
  }
  const t = tabellaCon(await tabelle(ctx), ["Marca Operativa"]);
  if (t && t.rows.length) return { esito: "elenco", righe: righe(t) };
  throw new BotStop("pagina", `6: dopo la ricerca né dettaglio né elenco (${percorso(ctx.page)})`);
}

/** Stati cercabili in Prenotazione → Gestione [VERO 24/12, voci della tendina]. */
export const STATI_PRENOTAZIONE = [
  "ANNULLATO AG-AU CON CREDITO",
  "APPROVATA",
  "BLOCCATA DA RICHIESTA",
  "BLOCCATA DA U.P.",
  "BLOCCATO IRREVERSIBILE",
  "DA RIPETERE",
  "DA RIVEDERE",
  "INSERITA",
  "RIFIUTATA",
  "RILASCIATA",
] as const;

export type PrenotazionePatente = {
  marcaOperativa: string;
  stato: string;
  estremoPagamento: string;
  dataVariazioneStato: string;
  nome: string;
  cognome: string;
  presenzaAnagrafica: string;
  presenzaFoto: string;
  presenzaFirma: string;
};

/**
 * Prenotazione → Gestione: ricerca per stato e per data di variazione dello stato.
 * [VERO 24/12 18:4x] RILASCIATA negli ultimi 30 giorni: 3 pratiche; APPROVATA negli ultimi 7: nessun dato.
 * Sotto la tabella ci sono «Visualizza», «Anteprima Patente» e «Nuovo rec. credito»: mai premuti.
 */
export async function cercaPrenotazioniPatente(ctx: BotCtx, q: { stato: (typeof STATI_PRENOTAZIONE)[number]; da: Date; a: Date }): Promise<PrenotazionePatente[]> {
  await voceApp(ctx, "patenti", "Gestione", "6 prenotazioni", { n: 1 });
  if (!percorso(ctx.page).endsWith("/prenotazionePatente/Read_initAction.action")) throw new BotStop("pagina", `6: «Gestione» n. 1 non è Prenotazione (${percorso(ctx.page)})`);
  await scegli(ctx, "Stato Prenotazione", q.stato, "6 stato");
  await scriviData(ctx, "Data Variazione Stato (da)", dataPortale(q.da), "6 da");
  await scriviData(ctx, "Data Variazione Stato (a)", dataPortale(q.a), "6 a");
  await invia(ctx, "Ricerca", INVII_DEL_BOT.prenotazioniPatenteRicerca, "6 ricerca prenotazioni");
  const e = await esitoRicerca(ctx, "6 ricerca prenotazioni");
  if (e.vuota) return [];
  const t = tabellaCon(await tabelle(ctx), ["Marca Operativa", "Stato Prenotazione", "Data Variazione Stato"]);
  if (!t) throw new BotStop("pagina", "6: tabella delle prenotazioni non trovata");
  const out = righe(t).map((r) => ({
    marcaOperativa: r["Marca Operativa"] ?? "",
    stato: r["Stato Prenotazione"] ?? "",
    estremoPagamento: r["Estremo pagamento"] ?? "",
    dataVariazioneStato: r["Data Variazione Stato"] ?? "",
    nome: r["Nome"] ?? "",
    cognome: r["Cognome"] ?? "",
    presenzaAnagrafica: r["Pres. An."] ?? "",
    presenzaFoto: r["Pres. Foto"] ?? "",
    presenzaFirma: r["Pres. Firma"] ?? "",
  }));
  ctx.log(`6: ${out.length} prenotazioni`);
  return out;
}
