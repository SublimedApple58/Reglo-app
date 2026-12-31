/**
 * REG-882 — le LETTURE che la coda sa eseguire (piano 018, fase 2). Ognuna è un flusso del bot
 * (`bot/flussi/*`), quindi parla con i codici del catalogo `bot/esiti.ts` e rispetta tutte le regole
 * del bot: sola lettura, solo clic, ritmo da persona, escalation per ciò che non conosce.
 *
 * I parametri arrivano dal DB (JSON): le date sono stringhe ISO e si controllano qui. Niente dati di
 * persone nei parametri di queste letture (servono solo filtri: tipo esame, date, stato).
 *
 * Non ancora in coda:
 * - «Aggiorna dal Portale» (`runPercorsoSuSessione`, endpoint `/lavori` del worker): il percorso non
 *   dà ancora un codice del catalogo, va prima allineato;
 * La lettura `pratica` (piano 022) ha nei parametri solo l'id della pratica: Marca Operativa e cognome
 * arrivano dal DB (`datiPratica`, solo dentro l'autoscuola dell'operazione) PRIMA di toccare la sessione.
 */
import { eseguiFlussoBot, type OpzioniBot } from "@/lib/portale/bot/esegui";
import { dettaglioPagamento, iuvDisaggregati, mieiPagamenti } from "@/lib/portale/bot/flussi/pagamenti";
import { esercitazioniGuida } from "@/lib/portale/bot/flussi/pratica";
import { leggiServizi } from "@/lib/portale/bot/flussi/servizi";
import { candidatiDelGruppo, candidatoPrenotazione, dettaglioSeduta, iscrittiSedute, primaSedutaConNostri, sessioniApprovate, situazioneCandidati, type FiltriSituazione } from "@/lib/portale/bot/flussi/supe";
import { verbaliSvolti } from "@/lib/portale/bot/flussi/verbali";
import { BotStop, type BotCtx } from "@/lib/portale/bot/pagina";
import type { EsitoTentativo } from "@/lib/portale/coda/esecutore";
import { letturaPratica, UUID, type LeggiDatiPratica } from "@/lib/portale/coda/pratica";
import type { PortaleSession } from "@/lib/portale/session";

type Parametri = Record<string, unknown>;
/** `prepara` controlla i parametri PRIMA di toccare la sessione e dà il flusso da eseguire. */
type Flusso = (ctx: BotCtx) => Promise<unknown>;
type Dipendenze = { datiPratica?: LeggiDatiPratica };
type Lettura = { flusso: string; prepara: (p: Parametri, d?: Dipendenze) => Flusso | Promise<Flusso> };

const TIPI_ESAME = ["QUIZ", "GUIDA", "ORALE", "SCRITTO"] as const;
type TipoEsame = (typeof TIPI_ESAME)[number];

/** Parametro non valido: è un errore NOSTRO (famiglia D), non si riprova. */
export class ParametriNonValidi extends Error {}

const data = (p: Parametri, k: string) => {
  const v = p[k];
  const d = typeof v === "string" ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) throw new ParametriNonValidi(`parametro «${k}» non valido`);
  return d;
};
const posizione = (p: Parametri, k: string) => {
  const v = p[k];
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 200) throw new ParametriNonValidi(`parametro «${k}» non valido`);
  return v;
};
const tipoEsame = (p: Parametri): TipoEsame => {
  const v = p.tipoEsame;
  if (typeof v !== "string" || !(TIPI_ESAME as readonly string[]).includes(v)) throw new ParametriNonValidi("parametro «tipoEsame» non valido");
  return v as TipoEsame;
};

export const LETTURE: Record<string, Lettura> = {
  /** Mappa delle app di «Accesso ai servizi» (anche il controllo più leggero che fa qualcosa). */
  servizi: { flusso: "servizi", prepara: () => (ctx) => leggiServizi(ctx) },
  /** SUPE › Sessioni approvate. */
  sedute: {
    flusso: "sedute",
    prepara: (p) => {
      const f = { tipoEsame: tipoEsame(p), da: data(p, "da"), a: data(p, "a") };
      return (ctx) => sessioniApprovate(ctx, f);
    },
  },
  /**
   * SUPE › Sessioni approvate → riga `indice` → «Dettaglio»: testata, turni, i NOSTRI candidati (piano 017:
   * dettaglio della seduta GUIDA). Il risultato resta in memoria: il worker non lo salva.
   */
  "dettaglio-seduta": {
    flusso: "seduta",
    prepara: (p) => {
      const f = { tipoEsame: tipoEsame(p), da: data(p, "da"), a: data(p, "a") };
      const i = posizione(p, "indice");
      return (ctx) => dettaglioSeduta(ctx, f, i);
    },
  },
  /**
   * Piano 023: i NOSTRI iscritti delle sedute approvate (Marca Operativa e turno, mai nomi), per «Esame del
   * Portale non in agenda». `max` sedute aperte (1–6, predefinito 4): due ricerche ciascuna, dentro il tempo
   * massimo di un tentativo sul vero.
   */
  "iscritti-sedute": {
    flusso: "seduta",
    prepara: (p) => {
      const f = { tipoEsame: tipoEsame(p), da: data(p, "da"), a: data(p, "a") };
      const max = p.max !== undefined ? posizione(p, "max") : 4;
      if (max < 1 || max > 6) throw new ParametriNonValidi("parametro «max» non valido");
      return (ctx) => iscrittiSedute(ctx, f, { max });
    },
  },
  /**
   * Un NOSTRO candidato di una seduta approvata, scelto per posizione (`seduta`, `candidato`): niente nomi né
   * codici nei parametri, la chiave del candidato si legge nello stesso giro e resta in memoria.
   * Passi: Dettaglio della seduta → «Pren. Esame da Candidato» (prenotazione) → con `processo4`
   * Esercitazioni di Guida (piano 017: dettaglio di un candidato con GUIDA e processo 4).
   * Esito: solo stati e numeri.
   */
  "candidato-seduta": {
    flusso: "candidato",
    prepara: (p) => {
      const f = { tipoEsame: tipoEsame(p), da: data(p, "da"), a: data(p, "a") };
      // `seduta`: una posizione, oppure "auto" = la prima seduta con un nostro candidato da `daSeduta` in poi,
      // aprendo al massimo `maxSedute` dettagli (1–6: dentro il tempo massimo di un tentativo).
      const auto = p.seduta === "auto";
      const iSeduta = auto ? null : posizione(p, "seduta");
      const daSeduta = auto && p.daSeduta !== undefined ? posizione(p, "daSeduta") : 0;
      const maxSedute = auto && p.maxSedute !== undefined ? posizione(p, "maxSedute") : 4;
      if (auto && (maxSedute < 1 || maxSedute > 6)) throw new ParametriNonValidi("parametro «maxSedute» non valido");
      const iCandidato = posizione(p, "candidato");
      const processo4 = p.processo4 === true;
      return async (ctx) => {
        let d: Awaited<ReturnType<typeof dettaglioSeduta>>;
        let seduta: number | null = iSeduta;
        if (auto) {
          const t = await primaSedutaConNostri(ctx, f, { da: daSeduta, max: maxSedute });
          if (!t) return { seduta: null, nostri: 0, trovato: false, prenotazione: null, esercitazioni: null };
          d = t.seduta;
          seduta = t.indice;
        } else d = await dettaglioSeduta(ctx, f, iSeduta!);
        const c = d.candidati[iCandidato];
        if (!c) {
          ctx.log(`2: nessun nostro candidato in posizione ${iCandidato + 1} (${d.candidati.length} nostri)`);
          return { seduta, nostri: d.candidati.length, trovato: false, prenotazione: null, esercitazioni: null };
        }
        if (!c.marcaOperativa) throw new BotStop("escalation", "2: nostro candidato senza Marca Operativa (mai visto sul vero)");
        const pr = await candidatoPrenotazione(ctx, { marcaOperativa: c.marcaOperativa });
        const es = processo4 ? await esercitazioniGuida(ctx, { cognome: c.cognome, marcaOperativa: c.marcaOperativa }) : null;
        ctx.log(`2: prenotazione ${pr ? `stato ${pr.stato ?? "-"}` : "non trovata"}${es ? `, esercitazioni ${es.length}` : ""}`);
        return {
          seduta,
          nostri: d.candidati.length,
          trovato: true,
          prenotazione: pr ? { stato: pr.stato, nuovaPrenotazione: pr.nuovaPrenotazione, dettaglioPrenotazione: pr.dettaglioPrenotazione } : null,
          esercitazioni: es ? es.length : null,
        };
      };
    },
  },
  /**
   * Un NOSTRO candidato preso da un gruppo di SUPE › Situazione Candidati DA PRENOTARE (piano 020, per il
   * 31/12): i candidati del gruppo sono tutti dell'autoscuola, quindi la Marca Operativa c'è sempre. Gruppo e
   * candidato per posizione, niente nomi né codici nei parametri. Passi: ricerca → riga del gruppo →
   * «Dettaglio» → «Pren. Esame da Candidato» (prenotazione) → con `processo4` Esercitazioni di Guida.
   * [VERO 24/12 20:43] il Dettaglio di un gruppo GUIDA ha dato `viewErrorSelectingElement` (in sospeso):
   * il bot lo riconosce (`dettaglio-non-aperto`) e si ferma. Esito: solo stati e numeri.
   */
  "candidato-gruppo": {
    flusso: "candidato",
    prepara: (p) => {
      if (p.tipoEsame !== "TEORIA" && p.tipoEsame !== "GUIDA") throw new ParametriNonValidi("parametro «tipoEsame» non valido");
      const f: FiltriSituazione = { statoCandidati: "DA PRENOTARE", tipoEsame: p.tipoEsame };
      const iGruppo = posizione(p, "gruppo");
      const iCandidato = posizione(p, "candidato");
      const processo4 = p.processo4 === true;
      return async (ctx) => {
        const cc = await candidatiDelGruppo(ctx, f, iGruppo);
        const c = cc[iCandidato];
        if (!c) {
          ctx.log(`2: nessun candidato in posizione ${iCandidato + 1} (${cc.length} nel gruppo)`);
          return { gruppo: iGruppo, candidati: cc.length, trovato: false, prenotazione: null, esercitazioni: null };
        }
        if (!c.marcaOperativa) throw new BotStop("escalation", "2: candidato del gruppo senza Marca Operativa (mai visto sul vero)");
        ctx.log(`2: nostro candidato trovato nel gruppo ${iGruppo + 1} (${cc.length} nel gruppo)`);
        const pr = await candidatoPrenotazione(ctx, { marcaOperativa: c.marcaOperativa });
        const es = processo4 ? await esercitazioniGuida(ctx, { cognome: c.cognome, marcaOperativa: c.marcaOperativa }) : null;
        ctx.log(`2: prenotazione ${pr ? `stato ${pr.stato ?? "-"}` : "non trovata"}${es ? `, esercitazioni ${es.length}` : ""}`);
        return {
          gruppo: iGruppo,
          candidati: cc.length,
          trovato: true,
          prenotazione: pr ? { stato: pr.stato, nuovaPrenotazione: pr.nuovaPrenotazione, dettaglioPrenotazione: pr.dettaglioPrenotazione } : null,
          esercitazioni: es ? es.length : null,
        };
      };
    },
  },
  /** SUPE › Situazione Candidati (filtri come `FiltriSituazione`; con PRENOTATI le date sono obbligatorie). */
  "situazione-candidati": {
    flusso: "situazione",
    prepara: (p) => {
      let f: FiltriSituazione;
      if (p.statoCandidati === "DA PRENOTARE") {
        f = { statoCandidati: "DA PRENOTARE" };
        if (p.tipoEsame === "TEORIA" || p.tipoEsame === "GUIDA") f.tipoEsame = p.tipoEsame;
      } else if (p.statoCandidati === "PRENOTATI") {
        f = { statoCandidati: "PRENOTATI", tipoEsame: tipoEsame(p), da: data(p, "da"), a: data(p, "a") };
      } else throw new ParametriNonValidi("parametro «statoCandidati» non valido");
      return (ctx) => situazioneCandidati(ctx, f);
    },
  },
  /** SUPE › Verbali Svolti. */
  verbali: {
    flusso: "verbali",
    prepara: (p) => {
      const f = { tipoEsame: tipoEsame(p), da: data(p, "da"), a: data(p, "a") };
      return (ctx) => verbaliSvolti(ctx, f);
    },
  },
  /** PagoPA › I miei pagamenti (finestre di 7 giorni, come vuole il Portale). */
  pagamenti: {
    flusso: "pagamenti",
    prepara: (p) => {
      const q = { da: data(p, "da"), a: data(p, "a") };
      return (ctx) => mieiPagamenti(ctx, q);
    },
  },
  /**
   * Una pratica di Reglo (piano 022): P6 dettaglio, P3 prenotazione, P4 esercitazioni se il foglio rosa è
   * emesso. Pratica di un'altra autoscuola, inesistente o senza Marca Operativa = errore nostro (chi accoda
   * filtra prima): `vietato`, mai un tentativo.
   */
  pratica: {
    flusso: "pratica",
    prepara: async (p, d) => {
      const caseId = typeof p.caseId === "string" ? p.caseId : "";
      if (!UUID.test(caseId)) throw new ParametriNonValidi("parametro «caseId» non valido");
      if (!d?.datiPratica) throw new ParametriNonValidi("lettura «pratica» senza accesso ai dati delle pratiche");
      const dati = await d.datiPratica(caseId);
      if (!dati) throw new ParametriNonValidi("pratica non trovata in questa autoscuola");
      const marcaOperativa = dati.marcaOperativa;
      if (!marcaOperativa) throw new ParametriNonValidi("pratica senza Marca Operativa");
      return (ctx) => letturaPratica(ctx, { ...dati, marcaOperativa });
    },
  },
  /** PagoPA › I Miei Pagamenti › «+» della prima riga della finestra più recente: gli importi (ricognizione, 31/12). */
  "pagamento-dettaglio": {
    flusso: "pagamenti",
    prepara: (p) => {
      const q = { da: data(p, "da"), a: data(p, "a") };
      return (ctx) => dettaglioPagamento(ctx, q);
    },
  },
  /** PagoPA › IUV Disaggregati: solo la tabella che c'è subito (nessuna ricerca, nessun abbinamento). Hiro 31/12. */
  "iuv-disaggregati": { flusso: "pagamenti", prepara: () => (ctx) => iuvDisaggregati(ctx) },
};

export const tipiLettura = () => Object.keys(LETTURE);

/**
 * UN tentativo di una lettura sulla sessione dell'autoscuola. Il codice dell'esito è quello del bot;
 * parametri sbagliati o tipo sconosciuto = `vietato` (errore nostro, famiglia D: mai un nuovo tentativo).
 */
export async function eseguiLettura(session: PortaleSession, tipo: string, parametri: Parametri | null, o: OpzioniBot & Dipendenze = {}): Promise<EsitoTentativo> {
  const l = Object.prototype.hasOwnProperty.call(LETTURE, tipo) ? LETTURE[tipo] : null;
  if (!l) return { ok: false, codice: "vietato", errore: `lettura sconosciuta: ${tipo}` };
  let flusso: Flusso;
  try {
    flusso = await l.prepara(parametri ?? {}, { datiPratica: o.datiPratica });
  } catch (e) {
    if (e instanceof ParametriNonValidi) return { ok: false, codice: "vietato", errore: e.message };
    throw e;
  }
  const r = await eseguiFlussoBot(session, l.flusso, flusso, o);
  return r.ok ? { ok: true, valore: r.valore } : { ok: false, codice: r.tipo, errore: r.errore };
}
