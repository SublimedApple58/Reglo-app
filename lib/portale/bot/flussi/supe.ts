/**
 * REG-882 — BOT, processo 2: SUPE, candidati e prenotazione fino al riepilogo
 * (ricognizione `02-03-supe-prenotazioni-sedute.md`).
 *
 * Il bot NON prenota: si ferma sul riepilogo, dove c'è «Conferma» (`Create_saveNewElement`), che
 * non è tra i suoi invii e che la rete blocca comunque. Nel menu di SUPE l'intestazione arancione
 * ripete la prima voce di ogni sezione: per la voce vera si usa la seconda [VERO 24/12].
 */
import { voceApp } from "../ingresso";
import { BotStop, campiLetti, clicVoce, compila, esitoRicerca, invia, percorso, righe, scegli, scriviData, spuntaRiga, tabellaCon, tabelle, vociTendina, type BotCtx } from "../pagina";
import { dataPortale, INVII_DEL_BOT } from "../regole";

// ------------------------------------------------------------------ Situazione Candidati

export type FiltriSituazione = {
  statoCandidati: "DA PRENOTARE" | "PRENOTATI";
  /** Compare dopo la scelta dello stato [VERO 24/12 20:37]. */
  tipoEsame?: "TEORIA" | "GUIDA";
  conseguimento?: "PATENTE" | "CQC";
};

export type GruppoSituazione = { indice: number; ufficio: string; tipoEsame: string; abilitazione: string; candidati: number; stato: string };

const INTESTAZIONI_SITUAZIONE = ["Sel.", "Tipo Esame", "Abilitazione Richiesta", "Nr. Candidati"];

async function ricercaSituazione(ctx: BotCtx, f: FiltriSituazione): Promise<GruppoSituazione[]> {
  // [VERO 24/12 20:10 e 20:37] «Situazione Candidati» n. 2 → modulo; CONSEGUIMENTO + PATENTE + stato (+ tipo) → Ricerca.
  await voceApp(ctx, "supe", "Situazione Candidati", "2 situazione", { n: 2 });
  await scegli(ctx, "Tipo Sessione", "CONSEGUIMENTO", "2 filtri");
  await scegli(ctx, "Conseguimento Esame", f.conseguimento ?? "PATENTE", "2 filtri");
  await scegli(ctx, "Stato Candidati", f.statoCandidati, "2 filtri");
  if (f.tipoEsame) await scegli(ctx, "Tipo Esame", f.tipoEsame, "2 filtri");
  await invia(ctx, "Ricerca", INVII_DEL_BOT.situazioneRicerca, "2 ricerca");
  const e = await esitoRicerca(ctx, "2 ricerca");
  if (e.vuota) return [];
  const t = tabellaCon(await tabelle(ctx), INTESTAZIONI_SITUAZIONE);
  if (!t) throw new BotStop("pagina", "2: tabella di Situazione Candidati non trovata");
  return righe(t).map((r, indice) => ({
    indice,
    ufficio: r["Uff. Prov."] ?? "",
    tipoEsame: r["Tipo Esame"] ?? "",
    abilitazione: r["Abilitazione Richiesta"] ?? "",
    candidati: Number(r["Nr. Candidati"] ?? "0") || 0,
    stato: r["Stato Candidati"] ?? "",
  }));
}

/**
 * Situazione Candidati: righe aggregate per abilitazione (Tipo Esame, Abilitazione, Nr. Candidati).
 * [VERO 24/12 20:10] DA PRENOTARE, TEORIA: 5 righe; [VERO 24/12 20:37] GUIDA: 9 righe.
 */
export async function situazioneCandidati(ctx: BotCtx, f: FiltriSituazione): Promise<GruppoSituazione[]> {
  const out = await ricercaSituazione(ctx, f);
  ctx.log(`2: ${out.length} gruppi`);
  return out;
}

export type CandidatoDaPrenotare = {
  marcaOperativa: string;
  cognome: string;
  nome: string;
  codiceFiscale: string;
  emissioneStatino: string;
  scadenza: string;
  abilitazione: string;
  tipoEsame: string;
};

/**
 * Candidati di un gruppo: ricerca, riga del gruppo, «Dettaglio».
 * [VERO 24/12 20:16] TEORIA, riga 1 di 5 → `ReadSituazioneCandidati_pagingSituazioneCandidati.action`, elenco.
 * [VERO 24/12 20:43] GUIDA, riga di 9 → `…viewErrorSelectingElement…`: guasto IN SOSPESO (causa non
 * dimostrata). Il bot lo riconosce e si ferma con «portale», senza riprovare.
 */
export async function candidatiDelGruppo(ctx: BotCtx, f: FiltriSituazione, indice: number): Promise<CandidatoDaPrenotare[]> {
  const gruppi = await ricercaSituazione(ctx, f);
  if (!gruppi[indice]) throw new BotStop("pagina", `2: il gruppo ${indice + 1} non c'è (${gruppi.length} gruppi)`);
  await spuntaRiga(ctx, INTESTAZIONI_SITUAZIONE, indice, "2 riga");
  await invia(ctx, "Dettaglio", INVII_DEL_BOT.situazioneDettaglio, "2 dettaglio");
  if (/viewErrorSelectingElement/i.test(percorso(ctx.page))) throw new BotStop("portale", "2: il Dettaglio di Situazione Candidati non si è aperto (viewErrorSelectingElement), problema IN SOSPESO");
  const t = tabellaCon(await tabelle(ctx), ["Marca Operativa", "Cognome", "Nome", "Scadenza"]);
  if (!t) throw new BotStop("pagina", `2: elenco dei candidati non trovato (${percorso(ctx.page)})`);
  const out = righe(t).map((r) => {
    const k = Object.keys(r);
    // La 4ª colonna (codice fiscale) è coperta nelle strutture salvate: si prende per posizione.
    return {
      marcaOperativa: r["Marca Operativa"] ?? "",
      cognome: r["Cognome"] ?? "",
      nome: r["Nome"] ?? "",
      codiceFiscale: r["Codice Fiscale"] ?? r[k[3]] ?? "",
      emissioneStatino: r["DataEmissione Statino"] ?? r["Data Emissione Statino"] ?? "",
      scadenza: r["Scadenza"] ?? "",
      abilitazione: r["AbilitazioneRichiesta"] ?? r["Abilitazione Richiesta"] ?? "",
      tipoEsame: r["Tipo Esame"] ?? "",
    };
  });
  ctx.log(`2: ${out.length} candidati nel gruppo`);
  return out;
}

// ------------------------------------------------------------------ Sessioni Approvate

export type FiltriSedute = { tipoEsame: "QUIZ" | "GUIDA" | "ORALE" | "SCRITTO"; da: Date; a: Date };

export type SedutaApprovata = {
  indice: number;
  data: string;
  limitePrenotazione: string;
  esame: string;
  fascia: string;
  ufficio: string;
  localita: string;
  aula: string;
  turni: string;
  esaminatori: string;
  candidatiPossibili: string;
  candidatiPrenotati: string;
  descrizioneLocalita: string;
  stato: string;
};

const INTESTAZIONI_APPROVATE = ["Sel.", "Data Ses.", "Esame", "Cand. Pren.", "Stato"];

async function ricercaApprovate(ctx: BotCtx, f: FiltriSedute): Promise<SedutaApprovata[]> {
  // [VERO 24/12 13:12] «Sessioni Approvate - Cons.» → tipo, date da/a → Ricerca: 1 seduta QUIZ APPROVATA.
  await voceApp(ctx, "supe", "Sessioni Approvate - Cons.", "2 sedute approvate");
  await scegli(ctx, "Tipo Esame", f.tipoEsame, "2 filtri sedute");
  await scriviData(ctx, "Data Sess. (da)", dataPortale(f.da), "2 filtri sedute");
  await scriviData(ctx, "Data Sess. (a)", dataPortale(f.a), "2 filtri sedute");
  await invia(ctx, "Ricerca", INVII_DEL_BOT.approvateRicerca, "2 ricerca sedute");
  const e = await esitoRicerca(ctx, "2 ricerca sedute");
  if (e.vuota) return [];
  const t = tabellaCon(await tabelle(ctx), INTESTAZIONI_APPROVATE);
  if (!t) throw new BotStop("pagina", "2: tabella delle sedute approvate non trovata");
  return righe(t).map((r, indice) => ({
    indice,
    data: r["Data Ses."] ?? "",
    limitePrenotazione: r["Limite Pren."] ?? "",
    esame: r["Esame"] ?? "",
    fascia: r["F.O"] ?? "",
    ufficio: r["Ufficio Prov."] ?? "",
    localita: r["Loc."] ?? "",
    aula: r["Aula"] ?? "",
    turni: r["Turni"] ?? "",
    esaminatori: r["Esam."] ?? "",
    candidatiPossibili: r["Cand. Poss."] ?? "",
    candidatiPrenotati: r["Cand. Pren."] ?? "",
    descrizioneLocalita: r["Desc. Località"] ?? "",
    stato: r["Stato"] ?? "",
  }));
}

export async function sessioniApprovate(ctx: BotCtx, f: FiltriSedute): Promise<SedutaApprovata[]> {
  const out = await ricercaApprovate(ctx, f);
  ctx.log(`2: ${out.length} sedute approvate`);
  return out;
}

export type DettaglioSeduta = {
  testata: Record<string, string>;
  turni: { turno: string; esaminatore: string; orario: string; minuti: string }[];
  /** Solo i NOSTRI candidati: la Marca Operativa è piena solo per l'autoscuola che legge [VERO 24/12 13:48]. */
  candidati: { marcaOperativa: string; cognome: string; nome: string; abilitazione: string; lingua: string; turno: string; esaminatore: string }[];
  /** Righe di altre autoscuole (senza Marca Operativa): solo il numero. */
  altriCandidati: number;
};

/**
 * Dettaglio di una seduta approvata: testata, turni e candidati.
 * [VERO 24/12 13:48] riga → «Dettaglio» (`Select_listCandidati`) → `Read_paging.action`, 148 righe di candidati.
 * Nella pagina ci sono Stampa, Storia e Dettaglio del candidato: mai premuti.
 */
export async function dettaglioSeduta(ctx: BotCtx, f: FiltriSedute, indice: number): Promise<DettaglioSeduta> {
  const sedute = await ricercaApprovate(ctx, f);
  if (!sedute[indice]) throw new BotStop("pagina", `2: la seduta ${indice + 1} non c'è (${sedute.length} sedute)`);
  await spuntaRiga(ctx, INTESTAZIONI_APPROVATE, indice, "2 riga seduta");
  await invia(ctx, "Dettaglio", INVII_DEL_BOT.approvateDettaglio, "2 dettaglio seduta");
  if (/viewErrorSelectingElement/i.test(percorso(ctx.page))) throw new BotStop("portale", "2: il Dettaglio della seduta non si è aperto (viewErrorSelectingElement)");
  const tabs = await tabelle(ctx);
  const tt = tabellaCon(tabs, ["Turno", "Esaminatore", "Minuti turno"]);
  const tc = tabellaCon(tabs, ["Nr.", "Marca Operativa", "Cognome", "Turno"]);
  if (!tc) throw new BotStop("pagina", "2: elenco dei candidati della seduta non trovato");
  const tutti = righe(tc);
  const nostri = tutti.filter((r) => (r["Marca Operativa"] ?? "").trim());
  const c = await campiLetti(ctx);
  const testata: Record<string, string> = {};
  for (const k of ["Tipo Esame", "Ufficio Prov.", "Data Sess.", "Data Limite Pren.", "Fascia Oraria", "Località", "Aula", "Num. Turni"]) if (c[k]) testata[k] = c[k];
  const out: DettaglioSeduta = {
    testata,
    turni: (tt ? righe(tt) : []).map((r) => ({ turno: r["Turno"] ?? "", esaminatore: r["Esaminatore"] ?? "", orario: r["OrarioInizio Turno"] ?? r["Orario Inizio Turno"] ?? "", minuti: r["Minuti turno"] ?? "" })),
    candidati: nostri.map((r) => ({
      marcaOperativa: r["Marca Operativa"] ?? "",
      cognome: r["Cognome"] ?? "",
      nome: r["Nome"] ?? "",
      abilitazione: r["Abilitazione"] ?? "",
      lingua: r["Lingua"] ?? "",
      turno: r["Turno"] ?? "",
      esaminatore: r["Esaminatore"] ?? "",
    })),
    altriCandidati: tutti.length - nostri.length,
  };
  ctx.log(`2: seduta con ${out.turni.length} turni, ${out.candidati.length} nostri candidati, ${out.altriCandidati} di altre autoscuole`);
  return out;
}

// ------------------------------------------------------------------ Pren. Esame da Candidato

export type CandidatoPrenotazione = {
  riga: Record<string, string>;
  /** Stato della prenotazione esistente (es. APPROVATA), se il candidato ne ha una. */
  stato: string | null;
  /** Icona «Nuova Prenotazione» nella riga: il candidato si può prenotare [VERO 24/12 14:35]. */
  nuovaPrenotazione: boolean;
  dettaglioPrenotazione: boolean;
};

async function cercaCandidato(ctx: BotCtx, marcaOperativa: string): Promise<CandidatoPrenotazione | null> {
  if (!marcaOperativa.trim()) throw new BotStop("vietato", "2: Marca Operativa vuota");
  // [VERO 24/12 13:54 e 17:07] «Pren. Esame da Candidato» n. 2 → Marca Operativa → «Ricerca candidato».
  await voceApp(ctx, "supe", "Pren. Esame da Candidato", "2 pren. candidato", { n: 2 });
  await compila(ctx, "Marca Operativa", marcaOperativa.trim(), "2 marca");
  await invia(ctx, "Ricerca candidato", INVII_DEL_BOT.prenCandidatoRicerca, "2 ricerca candidato");
  const e = await esitoRicerca(ctx, "2 ricerca candidato");
  if (e.vuota) return null;
  const t = tabellaCon(await tabelle(ctx), ["Marca Operativa", "Cognome", "Nome", "Data di Nascita"]);
  if (!t || !t.rows.length) throw new BotStop("pagina", "2: riga del candidato non trovata");
  const r = righe(t)[0];
  const icone = await ctx.page.evaluate(() => {
    const alt = Array.from(document.querySelectorAll("table tbody a img")).map((i) => (i.getAttribute("alt") ?? i.getAttribute("title") ?? "").trim());
    const txt = Array.from(document.querySelectorAll("table tbody a")).map((a) => (a.getAttribute("title") ?? a.textContent ?? "").replace(/\s+/g, " ").trim());
    return [...alt, ...txt];
  });
  return { riga: r, stato: r["Stato"] || null, nuovaPrenotazione: icone.includes("Nuova Prenotazione"), dettaglioPrenotazione: icone.includes("Dettaglio Prenotazione") };
}

/** Il candidato in «Pren. Esame da Candidato»: prenotazione esistente o icona per una nuova. */
export async function candidatoPrenotazione(ctx: BotCtx, q: { marcaOperativa: string }): Promise<CandidatoPrenotazione | null> {
  const c = await cercaCandidato(ctx, q.marcaOperativa);
  ctx.log(`2: candidato ${c ? (c.nuovaPrenotazione ? "prenotabile" : `con prenotazione${c.stato ? ` ${c.stato}` : ""}`) : "non trovato"}`);
  return c;
}

export type VerbaleCandidato = { marcaOperativa: string; dataVerbale: string; numeroVerbale: string; tipoEsame: string; esito: string; statoPresenza: string; statoVerbale: string; turno: string };

/**
 * «Dettaglio Prenotazione» (icona nella riga): i verbali del candidato.
 * [VERO 24/12 14:06] candidato in seduta APPROVATA: una riga QUIZ; [VERO 24/12 17:07] candidato
 * senza sedute: «Non ci sono verbali associati al candidato.»
 */
export async function verbaliCandidato(ctx: BotCtx, q: { marcaOperativa: string }): Promise<VerbaleCandidato[] | null> {
  const c = await cercaCandidato(ctx, q.marcaOperativa);
  if (!c) return null;
  if (!c.dettaglioPrenotazione) throw new BotStop("pagina", "2: nella riga manca «Dettaglio Prenotazione»");
  await clicVoce(ctx, "Dettaglio Prenotazione", "2 dettaglio prenotazione");
  const t = tabellaCon(await tabelle(ctx), ["Data Verbale", "Tipo Esame", "Esito Esame"]);
  const out = (t ? righe(t) : []).map((r) => ({
    marcaOperativa: r["Marca Operativa"] ?? "",
    dataVerbale: r["Data Verbale"] ?? "",
    numeroVerbale: r["Numero Verbale"] ?? "",
    tipoEsame: r["Tipo Esame"] ?? "",
    esito: r["Esito Esame"] ?? "",
    statoPresenza: r["Desc. Stato Pres."] ?? "",
    statoVerbale: r["Stato Verb."] ?? "",
    turno: r["Turno"] ?? "",
  }));
  ctx.log(`2: ${out.length} verbali del candidato`);
  return out;
}

export type SessioneDisponibile = {
  indice: number;
  data: string;
  tipoEsame: string;
  fascia: string;
  ufficio: string;
  localita: string;
  indirizzo: string;
  turni: string;
  esaminatori: string;
  candidatiPossibili: string;
  candidatiPrenotati: string;
  stato: string;
};

export type RiepilogoPrenotazione = {
  /** Campi del riepilogo (data, tipo, fascia, indirizzo, posti…): bloccati, solo da leggere. */
  campi: Record<string, string>;
  lingue: string[];
  supportiAudio: string[];
  turni: string[];
  /** C'è «Conferma»: il passo che il bot NON fa (lo farà, se mai, la fase con il via del titolare). */
  confermaPresente: boolean;
};

export type AnteprimaPrenotazione = { sessioni: SessioneDisponibile[]; riepilogo: RiepilogoPrenotazione | null };

const INTESTAZIONI_SESSIONI = ["Sel.", "Data Sess.", "Tipo Esame", "Cand. Possibili", "Cand. Prenotati", "Stato"];

/**
 * Prenotazione FINO AL RIEPILOGO, senza prenotare.
 * [VERO 24/12 17:14] «Nuova Prenotazione» (GET `Select_viewNuovaPrenotazione.action`): 22 sessioni QUIZ
 * APERTE, nessun posto riservato. [VERO 24/12 17:4x] sessione → «Avanti»
 * (`SelectSessione_viewPrenotazioneToInsert`) → riepilogo con Lingua, Supporto Audio, Turno e
 * «Conferma» (`Create_saveNewElement`, MAI premuto). Nessun posto riservato né bozza.
 * `sessione`: quale sessione portare al riepilogo (indice in `sessioni`); null = solo l'elenco.
 */
export async function anteprimaPrenotazione(ctx: BotCtx, q: { marcaOperativa: string; sessione: ((s: SessioneDisponibile[]) => number | null) | null }): Promise<AnteprimaPrenotazione | null> {
  const c = await cercaCandidato(ctx, q.marcaOperativa);
  if (!c) return null;
  if (!c.nuovaPrenotazione) throw new BotStop("portale", `2: il candidato non è prenotabile da qui${c.stato ? ` (prenotazione ${c.stato})` : ""}`);
  await clicVoce(ctx, "Nuova Prenotazione", "2 nuova prenotazione");
  const t = tabellaCon(await tabelle(ctx), INTESTAZIONI_SESSIONI);
  const sessioni: SessioneDisponibile[] = (t ? righe(t) : []).map((r, indice) => ({
    indice,
    data: r["Data Sess."] ?? "",
    tipoEsame: r["Tipo Esame"] ?? "",
    fascia: r["F.O"] ?? "",
    ufficio: r["Ufficio Prov."] ?? "",
    localita: r["Località"] ?? "",
    indirizzo: r["Indirizzo"] ?? "",
    turni: r["Num. Turni"] ?? "",
    esaminatori: r["Num. Esaminatori"] ?? "",
    candidatiPossibili: r["Cand. Possibili"] ?? "",
    candidatiPrenotati: r["Cand. Prenotati"] ?? "",
    stato: r["Stato"] ?? "",
  }));
  ctx.log(`2: ${sessioni.length} sessioni disponibili`);
  const scelta = q.sessione ? q.sessione(sessioni) : null;
  if (scelta === null || scelta === undefined) return { sessioni, riepilogo: null };
  if (!sessioni[scelta]) throw new BotStop("pagina", `2: la sessione ${scelta + 1} non c'è`);
  await spuntaRiga(ctx, INTESTAZIONI_SESSIONI, scelta, "2 sessione");
  await invia(ctx, "Avanti", INVII_DEL_BOT.nuovaPrenotazioneAvanti, "2 avanti");
  if (/viewErrorSelectingElement/i.test(percorso(ctx.page))) throw new BotStop("portale", "2: «Avanti» non ha aperto il riepilogo (viewErrorSelectingElement)");
  const campi = await campiLetti(ctx);
  const leggi: Record<string, string> = {};
  for (const k of ["Codice Statino", "Marca Operativa", "Ufficio Prov.", "Data Sess.", "Tipo Esame", "F.O", "Indirizzo", "Num. Turni", "Cand. Possibili", "Cand. Prenotati", "Stato"]) if (campi[k]) leggi[k] = campi[k];
  const confermaPresente = await ctx.page.locator("input[type=submit][name='action:Create_saveNewElement'], button[name='action:Create_saveNewElement']").count().then((n) => n > 0);
  const riepilogo: RiepilogoPrenotazione = {
    campi: leggi,
    lingue: await vociTendina(ctx, "Lingua", "2 riepilogo"),
    supportiAudio: await vociTendina(ctx, "Supporto Audio", "2 riepilogo"),
    turni: await vociTendina(ctx, "Turno", "2 riepilogo"),
    confermaPresente,
  };
  ctx.log(`2: riepilogo letto (${riepilogo.turni.length} turni), «Conferma» non premuto`);
  return { sessioni, riepilogo };
}
