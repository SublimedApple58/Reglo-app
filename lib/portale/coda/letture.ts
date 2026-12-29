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
 * - la ricerca della pratica (servono codice fiscale o Marca Operativa nei parametri).
 */
import { eseguiFlussoBot, type OpzioniBot } from "@/lib/portale/bot/esegui";
import { mieiPagamenti } from "@/lib/portale/bot/flussi/pagamenti";
import { leggiServizi } from "@/lib/portale/bot/flussi/servizi";
import { sessioniApprovate, situazioneCandidati, type FiltriSituazione } from "@/lib/portale/bot/flussi/supe";
import { verbaliSvolti } from "@/lib/portale/bot/flussi/verbali";
import type { BotCtx } from "@/lib/portale/bot/pagina";
import type { EsitoTentativo } from "@/lib/portale/coda/esecutore";
import type { PortaleSession } from "@/lib/portale/session";

type Parametri = Record<string, unknown>;
/** `prepara` controlla i parametri PRIMA di toccare la sessione e dà il flusso da eseguire. */
type Lettura = { flusso: string; prepara: (p: Parametri) => (ctx: BotCtx) => Promise<unknown> };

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
};

export const tipiLettura = () => Object.keys(LETTURE);

/**
 * UN tentativo di una lettura sulla sessione dell'autoscuola. Il codice dell'esito è quello del bot;
 * parametri sbagliati o tipo sconosciuto = `vietato` (errore nostro, famiglia D: mai un nuovo tentativo).
 */
export async function eseguiLettura(session: PortaleSession, tipo: string, parametri: Parametri | null, o: OpzioniBot = {}): Promise<EsitoTentativo> {
  const l = Object.prototype.hasOwnProperty.call(LETTURE, tipo) ? LETTURE[tipo] : null;
  if (!l) return { ok: false, codice: "vietato", errore: `lettura sconosciuta: ${tipo}` };
  let flusso: (ctx: BotCtx) => Promise<unknown>;
  try {
    flusso = l.prepara(parametri ?? {});
  } catch (e) {
    if (e instanceof ParametriNonValidi) return { ok: false, codice: "vietato", errore: e.message };
    throw e;
  }
  const r = await eseguiFlussoBot(session, l.flusso, flusso, o);
  return r.ok ? { ok: true, valore: r.valore } : { ok: false, codice: r.tipo, errore: r.errore };
}
