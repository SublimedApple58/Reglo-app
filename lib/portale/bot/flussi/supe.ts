/**
 * REG-882 — BOT, processo 2: SUPE, candidati e prenotazione fino al riepilogo
 * (ricognizione `02-03-supe-prenotazioni-sedute.md`).
 *
 * Il bot NON prenota: si ferma sul riepilogo, dove c'è «Conferma» (`Create_saveNewElement`), che
 * non è tra i suoi invii e che la rete blocca comunque. Nel menu di SUPE l'intestazione arancione
 * ripete la prima voce di ogni sezione: per la voce vera si usa la seconda [VERO 24/12].
 */
import { voceApp } from "../ingresso";
import { altrePagine, BotStop, controllaConteggio, campiLetti, campoPresente, clicVoce, compila, esitoRicerca, invia, percorso, righe, risultatiMaiVisti, scegli, scriviData, spuntaRiga, tabellaCon, tabelle, vociTendina, type BotCtx } from "../pagina";
import { dataPortale, finestreDiSetteGiorni, INVII_DEL_BOT, RANGE_OLTRE_SETTE_GIORNI } from "../regole";

// ------------------------------------------------------------------ Situazione Candidati

export type FiltriSituazione =
  | {
      statoCandidati: "DA PRENOTARE";
      /** Compare dopo la scelta dello stato [VERO 24/12 20:37]. */
      tipoEsame?: "TEORIA" | "GUIDA";
      conseguimento?: "PATENTE" | "CQC";
      /**
       * Compare con Tipo Esame dopo la scelta dello stato [VERO 24/12 14:12: voce ATTIVA vista; SCADUTA è la
       * seconda voce della tendina]. Senza, il Portale tiene la sua predefinita.
       */
      statoRichiesta?: "ATTIVA" | "SCADUTA";
    }
  | {
      /**
       * [VERO 28/12 11:35–11:47] Con PRENOTATI il modulo è diverso: niente «Stato Richiesta», date
       * «Data Sess. (da)/(a)» OBBLIGATORIE («I campi ''Data Sess. (da)'' e ''Data Sess. (a)'' sono obbligatori»)
       * e «Tipo Esame» con QUIZ, GUIDA, ORALE, SCRITTO (`indicatoreTipoProvaEsame`). GUIDA ±7 e ±30 giorni:
       * «Non è presente nessun dato in archivio…». Le righe con PRENOTATI non si sono ancora viste.
       * [VERO 30/12 13:46] ±7 giorni (15) → «… il range tra loro non può superare 7 giorni.»: il bot cerca a
       * finestre di 7 giorni (`finestreDiSetteGiorni`, come I Miei Pagamenti), una ricerca per finestra.
       */
      statoCandidati: "PRENOTATI";
      tipoEsame?: "QUIZ" | "GUIDA" | "ORALE" | "SCRITTO";
      conseguimento?: "PATENTE" | "CQC";
      da: Date;
      a: Date;
    };

/** [VERO 28/12 11:35] Testo del Portale con PRENOTATI e senza date (testo semplice, non un riquadro d'errore). */
const DATE_SESSIONE_OBBLIGATORIE = /I campi\W+Data Sess\. \(da\)\W+e\W+Data Sess\. \(a\)\W+sono obbligatori/i;

export type GruppoSituazione = {
  indice: number;
  ufficio: string;
  tipoEsame: string;
  abilitazione: string;
  candidati: number;
  stato: string;
  /** Solo con PRENOTATI: la finestra di 7 giorni (gg/mm/aaaa–gg/mm/aaaa) in cui è uscita la riga; `indice` vale dentro la finestra. */
  finestra?: string;
};

const INTESTAZIONI_SITUAZIONE = ["Sel.", "Tipo Esame", "Abilitazione Richiesta", "Nr. Candidati"];

async function ricercaSituazione(ctx: BotCtx, f: FiltriSituazione): Promise<GruppoSituazione[]> {
  if (f.statoCandidati !== "PRENOTATI") return ricercaSituazioneUna(ctx, f);
  // Una ricerca per finestra di 7 giorni, sulla stessa pagina: si ricompilano solo le date.
  const finestre = finestreDiSetteGiorni(f.da, f.a);
  const out: GruppoSituazione[] = [];
  for (const [i, w] of finestre.entries()) {
    const etichetta = `${dataPortale(w.da)}–${dataPortale(w.a)}`;
    const gruppi = await ricercaSituazioneUna(ctx, { ...f, da: w.da, a: w.a }, i > 0 ? `2 finestra ${i + 1}` : undefined);
    out.push(...gruppi.map((g) => ({ ...g, finestra: etichetta })));
  }
  if (finestre.length > 1) ctx.log(`2: ${out.length} gruppi in ${finestre.length} finestre`);
  return out;
}

async function ricercaSituazioneUna(ctx: BotCtx, f: FiltriSituazione, finestra?: string): Promise<GruppoSituazione[]> {
  if (finestra) return ricercaPrenotatiAncora(ctx, f as Extract<FiltriSituazione, { statoCandidati: "PRENOTATI" }>, finestra);
  // [VERO 24/12 20:10 e 20:37] «Situazione Candidati» n. 2 → modulo; CONSEGUIMENTO + PATENTE + stato (+ tipo) → Ricerca.
  await voceApp(ctx, "supe", "Situazione Candidati", "2 situazione", { n: 2 });
  await scegli(ctx, "Tipo Sessione", "CONSEGUIMENTO", "2 filtri");
  await scegli(ctx, "Conseguimento Esame", f.conseguimento ?? "PATENTE", "2 filtri");
  await scegli(ctx, "Stato Candidati", f.statoCandidati, "2 filtri");
  if (f.statoCandidati === "PRENOTATI") {
    // [VERO 28/12 11:35] Le date si sono viste solo dopo una prima Ricerca, insieme al testo delle date
    // obbligatorie. Se non ci sono: UNA ricerca (lettura), si controlla quel testo, poi si compila.
    if (!(await campoPresente(ctx, "Data Sess. (da)"))) {
      await invia(ctx, "Ricerca", INVII_DEL_BOT.situazioneRicerca, "2 ricerca senza date");
      const testo = await ctx.page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
      if (!DATE_SESSIONE_OBBLIGATORIE.test(testo) || !(await campoPresente(ctx, "Data Sess. (da)")))
        throw new BotStop("escalation", "2: con PRENOTATI non compaiono le date della sessione");
    }
    await scriviData(ctx, "Data Sess. (da)", dataPortale(f.da), "2 filtri");
    await scriviData(ctx, "Data Sess. (a)", dataPortale(f.a), "2 filtri");
    if (f.tipoEsame) await scegli(ctx, "Tipo Esame", f.tipoEsame, "2 filtri");
  } else {
    if (f.statoRichiesta) await scegli(ctx, "Stato Richiesta", f.statoRichiesta, "2 filtri");
    if (f.tipoEsame) await scegli(ctx, "Tipo Esame", f.tipoEsame, "2 filtri");
  }
  await invia(ctx, "Ricerca", INVII_DEL_BOT.situazioneRicerca, "2 ricerca");
  return risultatiSituazione(ctx, "2 ricerca");
}

/**
 * Finestre dopo la prima (PRENOTATI): la pagina dei risultati ripresenta il modulo [FINTO; sul vero da vedere].
 * Se i campi data non ci sono si riapre «Situazione Candidati» dal menu e si rifanno i filtri (una volta).
 */
async function ricercaPrenotatiAncora(ctx: BotCtx, f: Extract<FiltriSituazione, { statoCandidati: "PRENOTATI" }>, passo: string): Promise<GruppoSituazione[]> {
  if (!(await campoPresente(ctx, "Data Sess. (da)"))) {
    ctx.log(`${passo}: campi data assenti dopo la ricerca, si riapre «Situazione Candidati»`);
    return ricercaSituazioneUna(ctx, f);
  }
  await scriviData(ctx, "Data Sess. (da)", dataPortale(f.da), `${passo} filtri`);
  await scriviData(ctx, "Data Sess. (a)", dataPortale(f.a), `${passo} filtri`);
  await invia(ctx, "Ricerca", INVII_DEL_BOT.situazioneRicerca, `${passo} ricerca`);
  return risultatiSituazione(ctx, `${passo} ricerca`);
}

async function risultatiSituazione(ctx: BotCtx, passo: string): Promise<GruppoSituazione[]> {
  const e = await esitoRicerca(ctx, passo);
  if (e.vuota) return [];
  const t = tabellaCon(await tabelle(ctx), INTESTAZIONI_SITUAZIONE);
  if (!t) {
    // [VERO 30/12 13:46] il limite dei 7 giorni è testo semplice, non un riquadro d'errore: esito noto, niente retry.
    const testo = await ctx.page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
    const range = RANGE_OLTRE_SETTE_GIORNI.exec(testo)?.[0];
    if (range) throw new BotStop("finestra-troppo-lunga", `${passo}: il Portale vuole al massimo 7 giorni («… ${range}»)`);
    throw new BotStop("escalation", "2: tabella di Situazione Candidati non trovata");
  }
  // Solo le intestazioni (mai i valori): servono a copiare nel finto le colonne viste sul vero [30/12].
  ctx.log(`${passo}: colonne «${t.headers.filter(Boolean).join(" | ")}»`);
  await altrePagine(ctx, "2 situazione");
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
  // Il gruppo si sceglie per posizione sulla pagina: con PRENOTATI serve UNA finestra di 7 giorni, prima di ogni clic.
  if (f.statoCandidati === "PRENOTATI" && finestreDiSetteGiorni(f.da, f.a).length > 1)
    throw new BotStop("finestra-troppo-lunga", "2: candidati di un gruppo PRENOTATI: al massimo 7 giorni");
  const gruppi = await ricercaSituazione(ctx, f);
  if (!gruppi[indice]) throw new BotStop("escalation", `2: il gruppo ${indice + 1} non c'è (${gruppi.length} gruppi)`);
  await spuntaRiga(ctx, INTESTAZIONI_SITUAZIONE, indice, "2 riga");
  await invia(ctx, "Dettaglio", INVII_DEL_BOT.situazioneDettaglio, "2 dettaglio");
  if (/viewErrorSelectingElement/i.test(percorso(ctx.page))) throw new BotStop("dettaglio-non-aperto", "2: il Dettaglio di Situazione Candidati non si è aperto (viewErrorSelectingElement), problema IN SOSPESO");
  const t = tabellaCon(await tabelle(ctx), ["Marca Operativa", "Cognome", "Nome", "Scadenza"]);
  if (!t) throw new BotStop("escalation", `2: elenco dei candidati non trovato (${percorso(ctx.page)})`);
  await altrePagine(ctx, "2 candidati del gruppo");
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
  if (!t) throw new BotStop("escalation", "2: tabella delle sedute approvate non trovata");
  await altrePagine(ctx, "2 sedute approvate");
  const rr = righe(t);
  await controllaConteggio(ctx, "2 sedute approvate", rr.length);
  // Solo numeri: candidati prenotati per seduta, nell'ordine della pagina (per scegliere dove guardare).
  ctx.log(`2 sedute approvate: candidati prenotati per seduta ${rr.map((r) => (/^\d+$/.test((r["Cand. Pren."] ?? "").trim()) ? (r["Cand. Pren."] ?? "").trim() : "?")).join(",")}`);
  return rr.map((r, indice) => ({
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
  /** `orario` c'è solo nelle sedute QUIZ [VERO 24/12]; `residui` solo nelle GUIDA [VERO 30/12]. */
  turni: { turno: string; esaminatore: string; orario: string; minuti: string; residui: string }[];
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
  if (!sedute[indice]) throw new BotStop("escalation", `2: la seduta ${indice + 1} non c'è (${sedute.length} sedute)`);
  await spuntaRiga(ctx, INTESTAZIONI_APPROVATE, indice, "2 riga seduta");
  await invia(ctx, "Dettaglio", INVII_DEL_BOT.approvateDettaglio, "2 dettaglio seduta");
  if (/viewErrorSelectingElement/i.test(percorso(ctx.page))) throw new BotStop("dettaglio-non-aperto", "2: il Dettaglio della seduta non si è aperto (viewErrorSelectingElement)");
  const tabs = await tabelle(ctx);
  // Turni: QUIZ [VERO 24/12 13:48] «… | OrarioInizio Turno | Minuti turno | …»; GUIDA [VERO 30/12 15:23]
  // «Turno | Esaminatore | Ufficio Operativo | Min. Residui | Durata (in min.) | Cod. CIA | Cod. Tipo Seduta |
  // Categorie Ammesse | Tipo Ciclomotore».
  const tt = tabellaCon(tabs, ["Turno", "Esaminatore", "Minuti turno"]) ?? tabellaCon(tabs, ["Turno", "Esaminatore", "Durata (in min.)"]);
  const tc = tabellaCon(tabs, ["Nr.", "Marca Operativa", "Cognome", "Turno"]);
  if (!tc) throw new BotStop("escalation", "2: elenco dei candidati della seduta non trovato");
  // Turni non riconosciuti (forma nuova): solo le intestazioni nel log, il resto va avanti.
  if (!tt) ctx.log(`2 dettaglio seduta: tabella dei turni non riconosciuta; intestazioni viste: ${tabs.map((x) => `«${x.headers.filter(Boolean).join(" | ")}»`).filter((x) => x !== "«»").join(" ")}`);
  await altrePagine(ctx, "2 candidati della seduta");
  const tutti = righe(tc);
  const nostri = tutti.filter((r) => (r["Marca Operativa"] ?? "").trim());
  const c = await campiLetti(ctx);
  // Testata: TUTTI i campi bloccati della pagina [VERO 24/12 13:48: Tipo Esame, Ufficio Prov., Data Sess.,
  // Data Limite Pren., Fascia Oraria, Località, Aula, Capienza Aula, Num. Esaminatori, Num. Turni, Tipo
  // Seduta, Num. Domande, Gruppo, Autoscuola, Orario Inizio Primo Turno, posti riservati U.P. per turno,
  // max posti Autoscuola per sessione e per turno, Giorni limite prenotazione, Indicatore Conto]. Le
  // etichette dei posti non sono state salvate parola per parola: si prendono come le scrive il Portale.
  const testata: Record<string, string> = {};
  for (const [k, v] of Object.entries(c)) if (v) testata[k] = v;
  const out: DettaglioSeduta = {
    testata,
    turni: (tt ? righe(tt) : []).map((r) => ({
      turno: r["Turno"] ?? "",
      esaminatore: r["Esaminatore"] ?? "",
      orario: r["OrarioInizio Turno"] ?? r["Orario Inizio Turno"] ?? "",
      minuti: r["Minuti turno"] ?? r["Durata (in min.)"] ?? "",
      residui: r["Min. Residui"] ?? "",
    })),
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

/**
 * La prima seduta (da `da` in poi) con almeno un NOSTRO candidato, aprendo al massimo `max` dettagli [30/12, per
 * il processo 4 sul vero]. Si saltano senza aprirle le sedute con «Cand. Pren.» = 0. Ogni dettaglio rifà la
 * ricerca (strada nota, come `dettaglioSeduta`). Null se nel limite non c'è: nessuna escalation, è un dato.
 */
export async function primaSedutaConNostri(ctx: BotCtx, f: FiltriSedute, o: { da: number; max: number }): Promise<{ indice: number; seduta: DettaglioSeduta; aperte: number } | null> {
  const sedute = await ricercaApprovate(ctx, f);
  const daAprire = sedute.filter((s) => s.indice >= o.da && s.candidatiPrenotati.trim() !== "0").map((s) => s.indice).slice(0, o.max);
  ctx.log(`2: sedute da aprire ${daAprire.length} (da ${o.da + 1}, al massimo ${o.max}, saltate quelle con 0 prenotati)`);
  let aperte = 0;
  for (const i of daAprire) {
    const d = await dettaglioSeduta(ctx, f, i);
    aperte++;
    if (d.candidati.length) {
      ctx.log(`2: nostro candidato trovato nella seduta ${i + 1} (${d.candidati.length} nostri)`);
      return { indice: i, seduta: d, aperte };
    }
  }
  ctx.log(`2: nessun nostro candidato nelle ${aperte} sedute aperte`);
  return null;
}

/** Una seduta approvata con i NOSTRI iscritti (piano 023): solo Marca Operativa e turno, mai nomi. */
export type IscrittiSeduta = {
  data: string;
  limitePrenotazione: string;
  esame: string;
  fascia: string;
  ufficio: string;
  localita: string;
  descrizioneLocalita: string;
  /** I nostri candidati della seduta (Marca Operativa piena [VERO 24/12 13:48]). */
  nostri: { marcaOperativa: string; turno: string }[];
};

/**
 * Piano 023 (via di Tiziano 31/12): gli ISCRITTI nostri delle sedute approvate, per sapere quali allievi sono
 * prenotati in quale seduta («Esame del Portale non in agenda»). Ricerca delle sedute → per ogni seduta con
 * «Cand. Pren.» > 0, nell'ordine della pagina e al massimo `max`, «Dettaglio» (`Select_listCandidati`, già
 * ammesso come lettura [VERO 24/12 13:48, 28/12 11:29]). Ogni Dettaglio rifà la ricerca (strada nota: «Indietro»
 * è `Read_backSearch`, non ammesso), quindi ogni seduta costa due ricerche, ciascuna dopo `pausaRicerca` (≥60 s).
 * Esito: le sedute aperte con i nostri (anche zero) e quante ne sono rimaste fuori dal tetto.
 * [VERO 31/12 14:30–14:34, lettura `iscritti-sedute` GUIDA oggi…+7, max 2] ricerca: 10 sedute, tutte con «Cand. Pren.»
 * > 0; prima seduta: ricerca rifatta (60 s dopo la prima), riga 1 spuntata, «Dettaglio» → `Read_paging.action`,
 * 1 turno, 0 nostri, 7 di altre autoscuole (Marca vuota per gli altri: confermato); seconda seduta: ricerca rifatta
 * e riga 2 spuntata, poi il worker è stato spento prima del «Dettaglio» (limite di 15 minuti della lista, ora
 * corretto). Nessun 403 con 60 s fra le ricerche. Il giro su più sedute fino in fondo e una seduta coi NOSTRI
 * candidati restano [FINTO].
 */
export async function iscrittiSedute(ctx: BotCtx, f: FiltriSedute, o: { max: number }): Promise<{ sedute: IscrittiSeduta[]; aperte: number; fuori: number }> {
  const sedute = await ricercaApprovate(ctx, f);
  const conPrenotati = sedute.filter((s) => s.candidatiPrenotati.trim() !== "0");
  const daAprire = conPrenotati.slice(0, o.max);
  ctx.log(`2: iscritti, sedute da aprire ${daAprire.length} su ${sedute.length} (saltate ${sedute.length - conPrenotati.length} con 0 prenotati, fuori dal tetto ${conPrenotati.length - daAprire.length})`);
  const out: IscrittiSeduta[] = [];
  for (const s of daAprire) {
    const d = await dettaglioSeduta(ctx, f, s.indice);
    out.push({
      data: s.data,
      limitePrenotazione: s.limitePrenotazione,
      esame: s.esame,
      fascia: s.fascia,
      ufficio: s.ufficio,
      localita: s.localita,
      descrizioneLocalita: s.descrizioneLocalita,
      nostri: d.candidati.filter((c) => c.marcaOperativa.trim()).map((c) => ({ marcaOperativa: c.marcaOperativa.trim(), turno: c.turno })),
    });
  }
  ctx.log(`2: iscritti, ${out.length} sedute aperte, nostri per seduta ${out.map((x) => x.nostri.length).join(",") || "-"}`);
  return { sedute: out, aperte: out.length, fuori: conPrenotati.length - daAprire.length };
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

/**
 * Chiavi di ricerca di «Pren. Esame da Candidato» [VERO 24/12 13:54, campi del modulo]: Marca Operativa;
 * Codice Statino con Cognome; Numero Patente; Codice Fiscale; Cognome esteso, Nome esteso e Data di Nascita.
 * Sul vero si è cercato solo per Marca Operativa [VERO]; le altre chiavi sono provate solo sul finto [FINTO].
 */
export type ChiaveCandidato =
  | { marcaOperativa: string }
  | { codiceStatino: string; cognome: string }
  | { patente: string }
  | { codiceFiscale: string }
  | { cognome: string; nome: string; dataNascita: string };

/** Etichetta → valore della chiave, o null se la chiave è incompleta (il bot non manda una ricerca vuota). */
export function campiChiaveCandidato(k: ChiaveCandidato): [string, string][] | null {
  const t = (v: string) => v.trim();
  const campi: [string, string][] =
    "marcaOperativa" in k
      ? [["Marca Operativa", t(k.marcaOperativa)]]
      : "codiceStatino" in k
        ? [
            ["Codice Statino", t(k.codiceStatino)],
            ["Cognome", t(k.cognome)],
          ]
        : "patente" in k
          ? [["Numero Patente, Patente CQC o CQC", t(k.patente)]]
          : "codiceFiscale" in k
            ? [["Codice Fiscale", t(k.codiceFiscale).toUpperCase()]]
            : [
                ["Cognome esteso", t(k.cognome)],
                ["Nome esteso", t(k.nome)],
                ["Data di Nascita", t(k.dataNascita)],
              ];
  if (campi.some(([, v]) => !v)) return null;
  if ("dataNascita" in k && !/^\d{2}\/\d{2}\/\d{4}$/.test(t(k.dataNascita))) return null;
  return campi;
}

async function cercaCandidato(ctx: BotCtx, chiave: ChiaveCandidato): Promise<CandidatoPrenotazione | null> {
  const campi = campiChiaveCandidato(chiave);
  if (!campi) throw new BotStop("criteri-insufficienti", "2: chiave di ricerca del candidato incompleta");
  // [VERO 24/12 13:54 e 17:07] «Pren. Esame da Candidato» n. 2 → chiave → «Ricerca candidato».
  await voceApp(ctx, "supe", "Pren. Esame da Candidato", "2 pren. candidato", { n: 2 });
  for (const [etichetta, valore] of campi) await compila(ctx, etichetta, valore, "2 chiave");
  await invia(ctx, "Ricerca candidato", INVII_DEL_BOT.prenCandidatoRicerca, "2 ricerca candidato");
  const e = await esitoRicerca(ctx, "2 ricerca candidato");
  if (e.vuota) return null;
  const t = tabellaCon(await tabelle(ctx), ["Marca Operativa", "Cognome", "Nome", "Data di Nascita"]);
  if (!t || !t.rows.length) throw new BotStop("escalation", "2: riga del candidato non trovata");
  // Più candidati per la stessa chiave non si sono mai visti [VERO: sempre «Un solo elemento trovato»].
  if (t.rows.length > 1) throw new BotStop("escalation", `2: ${t.rows.length} candidati per la stessa chiave (mai visto sul vero)`);
  const r = righe(t)[0];
  const icone = await ctx.page.evaluate(() => {
    const alt = Array.from(document.querySelectorAll("table tbody a img")).map((i) => (i.getAttribute("alt") ?? i.getAttribute("title") ?? "").trim());
    const txt = Array.from(document.querySelectorAll("table tbody a")).map((a) => (a.getAttribute("title") ?? a.textContent ?? "").replace(/\s+/g, " ").trim());
    return [...alt, ...txt];
  });
  return { riga: r, stato: r["Stato"] || null, nuovaPrenotazione: icone.includes("Nuova Prenotazione"), dettaglioPrenotazione: icone.includes("Dettaglio Prenotazione") };
}

/** Il candidato in «Pren. Esame da Candidato»: prenotazione esistente o icona per una nuova. */
export async function candidatoPrenotazione(ctx: BotCtx, q: ChiaveCandidato): Promise<CandidatoPrenotazione | null> {
  const c = await cercaCandidato(ctx, q);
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
  const c = await cercaCandidato(ctx, { marcaOperativa: q.marcaOperativa });
  if (!c) return null;
  if (!c.dettaglioPrenotazione) throw new BotStop("escalation", "2: nella riga manca «Dettaglio Prenotazione»");
  await clicVoce(ctx, "Dettaglio Prenotazione", "2 dettaglio prenotazione");
  const t = tabellaCon(await tabelle(ctx), ["Data Verbale", "Tipo Esame", "Esito Esame"]);
  await altrePagine(ctx, "2 verbali del candidato");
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
  const c = await cercaCandidato(ctx, { marcaOperativa: q.marcaOperativa });
  if (!c) return null;
  if (!c.nuovaPrenotazione) throw new BotStop("non-prenotabile", `2: il candidato non è prenotabile da qui${c.stato ? ` (prenotazione ${c.stato})` : ""}`);
  await clicVoce(ctx, "Nuova Prenotazione", "2 nuova prenotazione");
  const t = tabellaCon(await tabelle(ctx), INTESTAZIONI_SESSIONI);
  await altrePagine(ctx, "2 sessioni disponibili");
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
  if (!sessioni[scelta]) throw new BotStop("escalation", `2: la sessione ${scelta + 1} non c'è`);
  await spuntaRiga(ctx, INTESTAZIONI_SESSIONI, scelta, "2 sessione");
  await invia(ctx, "Avanti", INVII_DEL_BOT.nuovaPrenotazioneAvanti, "2 avanti");
  if (/viewErrorSelectingElement/i.test(percorso(ctx.page))) throw new BotStop("dettaglio-non-aperto", "2: «Avanti» non ha aperto il riepilogo (viewErrorSelectingElement)");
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

// ------------------------------------------------------------------ Sessioni Quiz Interne, Guide - Orali - Scritti

export type FiltriSessioni = {
  da: Date;
  a: Date;
  /** [VERO 24/12] APERTA è la predefinita; BLOCCATA e ANNULLATA le altre voci. */
  stato?: "APERTA" | "BLOCCATA" | "ANNULLATA";
  fascia?: "Mattutina" | "Pomeridiana";
};

/**
 * Le due pagine delle sedute dell'Ufficio, prima dell'approvazione [VERO 24/12, ricognizione 02-03]:
 * filtri Stato, Data Sess. da/a, Fascia Oraria (Ufficio Prov. bloccato, Località e le due caselle CIA
 * lasciate come sono). Sul vero, da oggi a +7, solo «Non è presente nessun dato…»: le COLONNE dei
 * risultati non si sono mai viste. Quindi: nessun dato → []; una tabella → escalation all'agente.
 */
async function ricercaSessioni(ctx: BotCtx, voce: string, passo: string, f: FiltriSessioni, tipoEsame?: string): Promise<never[]> {
  await voceApp(ctx, "supe", voce, `${passo} menu`);
  if (tipoEsame) await scegli(ctx, "Tipo Esame", tipoEsame, `${passo} filtri`);
  if (f.stato) await scegli(ctx, "Stato", f.stato, `${passo} filtri`);
  await scriviData(ctx, "Data Sess. (da)", dataPortale(f.da), `${passo} filtri`);
  await scriviData(ctx, "Data Sess. (a)", dataPortale(f.a), `${passo} filtri`);
  if (f.fascia) await scegli(ctx, "Fascia Oraria", f.fascia, `${passo} filtri`);
  await invia(ctx, "Ricerca", tipoEsame ? INVII_DEL_BOT.guideOraliRicerca : INVII_DEL_BOT.quizInterneRicerca, `${passo} ricerca`);
  const e = await esitoRicerca(ctx, `${passo} ricerca`);
  if (e.vuota) {
    ctx.log(`${passo}: nessuna seduta`);
    return [];
  }
  return risultatiMaiVisti(ctx, passo, voce);
}

/** Sessioni Quiz Interne (`Read_initActionSessioniQuizInterne`). */
export function sessioniQuizInterne(ctx: BotCtx, f: FiltriSessioni) {
  return ricercaSessioni(ctx, "Sessioni Quiz Interne", "3 quiz interne", f);
}

/** Sessioni Guide - Orali - Scritti (`Read_initActionSessioniGuideOrali`), con Tipo Esame GUIDA / ORALE / SCRITTO. */
export function sessioniGuideOraliScritti(ctx: BotCtx, f: FiltriSessioni & { tipoEsame: "GUIDA" | "ORALE" | "SCRITTO" }) {
  return ricercaSessioni(ctx, "Sessioni Guide - Orali - Scritti", "3 guide orali", f, f.tipoEsame);
}
