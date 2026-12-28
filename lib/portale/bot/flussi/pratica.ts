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
import { altrePagine, BotStop, campiLetti, compila, esitoRicerca, invia, percorso, righe, risultatiMaiVisti, scegli, scriviData, spunta, tabellaCon, tabelle, type BotCtx } from "../pagina";
import { dataPortale, INVII_DEL_BOT } from "../regole";

export type PraticaLetta = {
  marcaOperativa: string;
  statoRichiesta: string;
  tipologiaPagamento: string | null;
  estremoPagamento: string | null;
  foglioRosa: { codice: string | null; emissione: string | null; scadenza: string | null };
  /** Durata delle esercitazioni di guida (minuti), se compilata. */
  durataEsercitazioni: string | null;
  /** Sezione «Dati Richiesta» [VERO 24/12 18:0x: etichette; FINTO: valori]. */
  datiRichiesta: { ufficioOperativo: string | null; codiceOperatore: string | null; codiceCia: string | null; dataIscrizione: string | null; marcaOperativaPrecedente: string | null };
  /**
   * Tabella «Abilitazioni» (possedute/richieste, da eliminare, Indicatore Esame Teoria, Annotazioni, Data
   * abilitazione) [VERO 24/12: le colonne; le intestazioni esatte non sono state salvate, si tengono come
   * le scrive il Portale]. Dati medici, foto e firma restano fuori dal bot (privacy).
   */
  abilitazioni: Record<string, string>[];
};

/**
 * Chiavi della ricerca in Richiesta Esame → Gestione. [VERO 24/12] Il Portale vuole «in alternativa o la
 * Marca Operativa, o la Patente, o il CodiceFiscale, o i DatiAnagrafici (Cognome, DataNascita, Luogo di
 * nascita)». I dati anagrafici chiedono provincia e comune di nascita da tendine che si caricano a
 * vicenda (mai provate): il bot non li usa. Lo Stato Richiesta è solo un filtro in più, mai da solo.
 */
export type ChiavePratica = ({ marcaOperativa: string } | { patente: string } | { codiceFiscale: string }) & {
  statoRichiesta?: (typeof STATI_RICHIESTA)[number];
};

/** Stati cercabili in Richiesta Esame → Gestione [VERO 24/12, voci della tendina]. */
export const STATI_RICHIESTA = ["ANNULLATO AG-AU CON CREDITO", "ANNULLATO UP CON CREDITO", "PAGAMENTO DA RIPETERE", "ATTESA CERTIFICATO MEDICO"] as const;

/**
 * Controllo dei criteri PRIMA dell'invio (così il Portale non rifiuta): etichetta → valore della chiave,
 * o null se manca una chiave che il Portale accetta (es. solo Stato Richiesta, sole date).
 */
export function campiChiavePratica(q: Partial<{ marcaOperativa: string; patente: string; codiceFiscale: string }>): [string, string][] | null {
  if (q.marcaOperativa?.trim()) return [["Marca Operativa/Protocollo Richiesta", q.marcaOperativa.trim()]];
  if (q.patente?.trim()) return [["Patente", q.patente.trim()]];
  if (q.codiceFiscale?.trim()) return [["Codice Fiscale", q.codiceFiscale.trim().toUpperCase()]];
  return null;
}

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
export const CASELLA_NON_98 = "Estensione Ricerca Unita' Contabile Non 98";

export async function cercaPratica(ctx: BotCtx, q: ChiavePratica): Promise<RicercaPratica> {
  const campi = campiChiavePratica(q as Partial<{ marcaOperativa: string; patente: string; codiceFiscale: string }>);
  if (!campi) throw new BotStop("criteri-insufficienti", "6: manca Marca Operativa, Patente o Codice Fiscale (il Portale rifiuta la ricerca)");
  await voceApp(ctx, "patenti", "Gestione", "6 richiesta esame", { n: 2 });
  if (!percorso(ctx.page).endsWith("/richiestaEsame/Read_initAction.action")) throw new BotStop("escalation", `6: «Gestione» n. 2 non è Richiesta Esame (${percorso(ctx.page)})`);
  for (const [etichetta, valore] of campi) await compila(ctx, etichetta, valore, "6 chiave");
  if (q.statoRichiesta) await scegli(ctx, "Stato Richiesta", q.statoRichiesta, "6 stato");
  await invia(ctx, "Ricerca", INVII_DEL_BOT.praticaRicerca, "6 ricerca");
  let e: Awaited<ReturnType<typeof esitoRicerca>>;
  try {
    e = await esitoRicerca(ctx, "6 ricerca");
  } catch (err) {
    // [VERO 28/12 14:54] Marca Operativa presa da Prenotazione → Gestione (RILASCIATA): il Portale
    // risponde «L'unita' contabile della marca operativa ricercata deve essere 98». Nel modulo c'è la
    // casella «Estensione Ricerca Unita' Contabile Non 98» [VERO 28/12 14:49, solo vista].
    // Una sola seconda ricerca con la casella spuntata: è un altro criterio, non un nuovo tentativo.
    // [FINTO] che con la casella il Portale apra il dettaglio: MAI provato sul vero.
    if (!(err instanceof BotStop) || err.tipo !== "unita-contabile-non-98" || !("marcaOperativa" in q)) throw err;
    for (const [etichetta, valore] of campi) await compila(ctx, etichetta, valore, "6 chiave");
    if (q.statoRichiesta) await scegli(ctx, "Stato Richiesta", q.statoRichiesta, "6 stato");
    await spunta(ctx, CASELLA_NON_98, "6 unità contabile");
    await invia(ctx, "Ricerca", INVII_DEL_BOT.praticaRicerca, "6 ricerca non 98");
    e = await esitoRicerca(ctx, "6 ricerca non 98");
  }
  if (e.vuota) return { esito: "nessuna" };
  const c = await campiLetti(ctx);
  // Il modulo di ricerca ha anche lui «Stato Richiesta»: il dettaglio si riconosce dal titolo o dal foglio rosa.
  const titolo = await ctx.page.evaluate(() => /Dettaglio Richiesta per Esame/i.test(document.body?.innerText ?? ""));
  if (titolo || "Codice Statino" in c) {
    const pratica: PraticaLetta = {
      marcaOperativa: v(c, "Marca Operativa") ?? ("marcaOperativa" in q ? q.marcaOperativa.trim() : ""),
      statoRichiesta: v(c, "Stato Richiesta") ?? "",
      tipologiaPagamento: v(c, "Tipologia pagamento"),
      estremoPagamento: v(c, "Estremo pagamento"),
      foglioRosa: { codice: v(c, "Codice Statino"), emissione: v(c, "Data Emissione Statino"), scadenza: v(c, "Data Scadenza Statino") },
      durataEsercitazioni: v(c, "Durata (minuti)"),
      datiRichiesta: {
        ufficioOperativo: v(c, "Uff. Operativo"),
        codiceOperatore: v(c, "Codice Operatore"),
        codiceCia: v(c, "Prov./Codice CIA"),
        dataIscrizione: v(c, "Data Iscrizione"),
        marcaOperativaPrecedente: v(c, "Marca Operativa Precedente"),
      },
      abilitazioni: [],
    };
    const ta = (await tabelle(ctx)).find((t) => t.headers.some((h) => /data abilitazione/i.test(h)) && t.headers.some((h) => /esame teoria/i.test(h)));
    pratica.abilitazioni = ta ? righe(ta) : [];
    ctx.log(`6: dettaglio letto (foglio rosa ${pratica.foglioRosa.codice ? "presente" : "assente"})`);
    return { esito: "dettaglio", pratica };
  }
  const t = tabellaCon(await tabelle(ctx), ["Marca Operativa"]);
  if (t && t.rows.length) return { esito: "elenco", righe: righe(t) };
  throw new BotStop("escalation", `6: dopo la ricerca né dettaglio né elenco (${percorso(ctx.page)})`);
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
  if (!percorso(ctx.page).endsWith("/prenotazionePatente/Read_initAction.action")) throw new BotStop("escalation", `6: «Gestione» n. 1 non è Prenotazione (${percorso(ctx.page)})`);
  await scegli(ctx, "Stato Prenotazione", q.stato, "6 stato");
  await scriviData(ctx, "Data Variazione Stato (da)", dataPortale(q.da), "6 da");
  await scriviData(ctx, "Data Variazione Stato (a)", dataPortale(q.a), "6 a");
  await invia(ctx, "Ricerca", INVII_DEL_BOT.prenotazioniPatenteRicerca, "6 ricerca prenotazioni");
  const e = await esitoRicerca(ctx, "6 ricerca prenotazioni");
  if (e.vuota) return [];
  const t = tabellaCon(await tabelle(ctx), ["Marca Operativa", "Stato Prenotazione", "Data Variazione Stato"]);
  if (!t) throw new BotStop("escalation", "6: tabella delle prenotazioni non trovata");
  await altrePagine(ctx, "6 prenotazioni");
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

// ------------------------------------------------------------------ Esercitazioni di Guida (processo 4)

/**
 * Richiesta patenti → Esercitazioni di Guida: Cognome + Marca Operativa → «Ricerca»
 * (`action:SearchEsGuida_pagingEsercitazioniGuida`). [VERO 25/12 giro 53] l'unica risposta vista è
 * «Nessun elemento presente in archivio…». Le colonne dei risultati non si sono mai viste: una tabella
 * con righe va all'agente (escalation), il bot non la interpreta.
 */
export async function esercitazioniGuida(ctx: BotCtx, q: { cognome: string; marcaOperativa: string }): Promise<never[]> {
  if (!q.cognome.trim() || !q.marcaOperativa.trim()) throw new BotStop("criteri-insufficienti", "4: servono Cognome e Marca Operativa");
  await voceApp(ctx, "patenti", "Esercitazioni di Guida", "4 esercitazioni");
  await compila(ctx, "Cognome", q.cognome.trim(), "4 cognome");
  await compila(ctx, "Marca Operativa", q.marcaOperativa.trim(), "4 marca");
  await invia(ctx, "Ricerca", INVII_DEL_BOT.esercitazioniRicerca, "4 ricerca");
  const e = await esitoRicerca(ctx, "4 ricerca");
  if (e.vuota) {
    ctx.log("4: nessuna esercitazione registrata");
    return [];
  }
  return risultatiMaiVisti(ctx, "4", "Esercitazioni di Guida");
}
