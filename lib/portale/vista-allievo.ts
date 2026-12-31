/**
 * REG-882 piano 023, fase 1 — il MODELLO UNICO di ciò che Reglo sa dal Portale su un allievo.
 *
 * Direzione di Tiziano (31/12): il Portale non è una cosa a parte. I dati della lettura per pratica (piano 022:
 * stato della richiesta, foglio rosa, prenotazione, esercitazioni) non hanno un riquadro loro: arricchiscono gli
 * elementi che esistono già nella scheda (protagonista, Prossimi passi, percorso, Fascicolo) e la lista allievi.
 *
 * File PURO, due funzioni:
 * - `vistaPortaleAllievo`: lettura + pratica + esame in agenda → cosa si sa, già confrontato con l'agenda;
 * - `situazioneConPortale`: la situazione di oggi (`studentSituation`) arricchita. Con il modulo spento, o senza
 *   pratica, restituisce ESATTAMENTE la situazione ricevuta (stesso oggetto): la scheda resta identica a oggi.
 *
 * Reglo non scrive niente da solo dal Portale: dove le due cose non coincidono propone un'azione
 * («Mettilo in agenda», «Apri in agenda», «Vedi»).
 *
 * Limite del dato (31/12): la lettura per pratica dà lo STATO della prenotazione (P3), non la data né l'esito;
 * quindi «prenotato sul Portale» senza giorno, e nessun esito letto.
 */
import type { OpStato } from "@/lib/portale/coda/stato-lettura";
import { quando } from "@/lib/portale/coda/stato-lettura";
import { famigliaDi } from "@/lib/portale/coda/famiglie";
import type { ValorePratica } from "@/lib/portale/coda/pratica";
import { dataPortale } from "@/lib/portale/coda/pratica";
import { MINISTRY_STATUS_LABEL } from "@/lib/portale/reading/map";
import { ministryStatus, type MinistryStatus } from "@/lib/portale/reading/parse";
import type { Situation } from "@/components/students-v2/situation";


/** Foglio rosa «in scadenza» entro questi giorni (passo in Prossimi passi). */
export const FOGLIO_ROSA_AVVISO_GIORNI = 60;

export type PortaleAllievoInput = {
  /** Modulo Gestionale acceso: senza, niente vista. */
  gestionale: boolean;
  /** La pratica del percorso aperto (`findCurrentCase`), se c'è. */
  pratica: {
    marcaOperativa: string | null;
    /** Scritto dalla lettura applicata (`applicaPratica`) o da altre fonti: grezzo o codice del Ministero. */
    ministryStatus: string | null;
    /** Stessa fonte della riga «Foglio rosa» del percorso. */
    pinkSheetExpiresAt: Date | string | null;
  } | null;
  /** Ultima lettura `pratica` salvata per questa pratica. */
  lettura: { valore: ValorePratica; lettoAt: Date | string } | null;
  /** Ultime operazioni della coda per la lettura `pratica` di questa pratica. */
  ops: OpStato[];
  /** Il prossimo esame non annullato in agenda (guida o teoria), con quando è stato creato. */
  esameInAgenda: { startsAt: Date | string; creatoAt: Date | string } | null;
  /** Guide obbligatorie fatte in Reglo (per il confronto con le esercitazioni registrate). */
  guideObbligatorieFatte: number | null;
  ora: Date;
};

export type StatoLetturaPratica =
  /** Letta: si vede quando. */
  | "letta"
  | "mai"
  | "in-corso"
  /** Non riuscita: ci pensa Reglo (riprova o escalation), il titolare non deve fare niente. */
  | "non-riuscita"
  /** Il Portale non accetta le credenziali: serve il titolare (Impostazioni › Portale). */
  | "credenziali"
  /** Pratica senza Marca Operativa: non si legge. */
  | "senza-marca";

export type PortaleAllievo = {
  lettura: {
    stato: StatoLetturaPratica;
    /** «oggi alle 10:42», se c'è una lettura salvata. */
    letta: string | null;
    /** «Aggiorna dal Portale» ha senso solo così (non in lettura, non in escalation, non senza Marca). */
    puoAggiornare: boolean;
  };
  /** Esame: confronto fra prenotazione letta e agenda. null = niente da dire (o non letto). */
  esame: "coincide" | "solo-portale" | "solo-agenda" | null;
  /** La pratica si può prenotare e non ha prenotazione: per «Esame da prenotare» nella lista. */
  daPrenotare: boolean;
  foglioRosa: { scadenza: string; giorni: number; stato: "valido" | "in-scadenza" | "scaduto" } | null;
  /** Solo uno stato che chiede un gesto («Attiva» è la normalità e non si mostra). */
  statoPratica: { codice: MinistryStatus; testo: string } | null;
  /** Guide obbligatorie fatte in Reglo che non risultano sul Portale (>0), altrimenti null. */
  guideNonSulPortale: number | null;
};

const ATTIVE = ["in-coda", "in-corso", "da-verificare"];
const ms = (x: Date | string) => (x instanceof Date ? x : new Date(x)).getTime();
/** Prenotazione «non valida» (annullata, respinta…): come se non ci fosse. */
const PRENOTAZIONE_SPENTA = /annull|respint|rifiut|revoc|cancell/i;

function statoLettura(i: PortaleAllievoInput, letta: string | null): StatoLetturaPratica {
  if (!i.pratica?.marcaOperativa?.trim()) return "senza-marca";
  const ops = [...i.ops].sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt));
  const attiva = ops.find((o) => ATTIVE.includes(o.stato));
  if (attiva) {
    const f = attiva.ultimaFamiglia ?? (attiva.ultimoEsito ? famigliaDi(attiva.ultimoEsito) : null);
    // ha già provato e il Portale non rispondeva o ha fermato: riprova Reglo
    return attiva.tentativi > 0 && (f === "A" || f === "B") ? "non-riuscita" : "in-corso";
  }
  const ultima = ops[0];
  if (ultima && ultima.stato !== "fatta") {
    if (ultima.stato === "da-sistemare" || (ultima.ultimaFamiglia ?? famigliaDi(ultima.ultimoEsito)) === "C") return "credenziali";
    // una lettura salvata DOPO l'operazione fallita vale più del fallimento
    const dopo = i.lettura ? ms(i.lettura.lettoAt) >= ms(ultima.updatedAt) - 60_000 : false;
    if (!dopo) return "non-riuscita";
  }
  return letta ? "letta" : "mai";
}

function giorniTra(a: Date, b: Date): number {
  const ua = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const ub = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  return Math.round((ub - ua) / 86_400_000);
}

/** Cosa si sa dal Portale su questo allievo. null = modulo spento o nessuna pratica: niente cambia. */
export function vistaPortaleAllievo(i: PortaleAllievoInput): PortaleAllievo | null {
  if (!i.gestionale || !i.pratica) return null;
  const letta = i.lettura ? quando(i.lettura.lettoAt, i.ora) : null;
  const stato = statoLettura(i, letta);
  const v = i.lettura?.valore ?? null;
  const trovata = Boolean(v?.trovata);

  // Prenotazione (P3): «presente» se c'è uno stato non annullato; «da fare» se il Portale offre «Nuova prenotazione».
  const p = trovata ? v?.prenotazione ?? null : null;
  const prenotato = Boolean(p?.stato && !PRENOTAZIONE_SPENTA.test(p.stato));
  const prenotabile = Boolean(p && p.prenotabile && !prenotato);
  const futuro = i.esameInAgenda && ms(i.esameInAgenda.startsAt) >= i.ora.getTime() - 86_400_000 ? i.esameInAgenda : null;
  let esame: PortaleAllievo["esame"] = null;
  if (prenotato) esame = futuro ? "coincide" : "solo-portale";
  // solo se la lettura è DOPO la creazione dell'esame: prima il Portale non poteva saperlo
  else if (prenotabile && futuro && i.lettura && ms(i.lettura.lettoAt) > ms(futuro.creatoAt)) esame = "solo-agenda";

  // Foglio rosa: la stessa data della riga del percorso (la lettura applicata la scrive lì).
  let foglioRosa: PortaleAllievo["foglioRosa"] = null;
  const sc = i.pratica.pinkSheetExpiresAt ?? (trovata ? dataPortale(v?.foglioRosa?.scadenza) : null);
  if (sc) {
    const d = sc instanceof Date ? sc : new Date(sc);
    if (!Number.isNaN(d.getTime())) {
      const giorni = giorniTra(i.ora, d);
      foglioRosa = { scadenza: d.toISOString(), giorni, stato: giorni < 0 ? "scaduto" : giorni <= FOGLIO_ROSA_AVVISO_GIORNI ? "in-scadenza" : "valido" };
    }
  }

  const codice = ministryStatus(i.pratica.ministryStatus) ?? (trovata ? ministryStatus(v?.statoRichiesta ?? null) : null);
  const statoPratica = codice && codice !== "ATTIVO" ? { codice, testo: MINISTRY_STATUS_LABEL[codice] } : null;

  const es = trovata ? v?.esercitazioni ?? null : null;
  const mancanti = es !== null && i.guideObbligatorieFatte !== null ? i.guideObbligatorieFatte - es : 0;

  return {
    lettura: { stato, letta, puoAggiornare: stato === "letta" || stato === "mai" },
    esame,
    daPrenotare: prenotabile && !futuro,
    foglioRosa,
    statoPratica,
    guideNonSulPortale: mancanti > 0 ? mancanti : null,
  };
}

/* ── La situazione della scheda, arricchita ─────────────────────────────────────────────────────────── */

export type PortaleHeroKind = "exam-portale";
export type PortaleStepKind = "case-status" | "exam-portale" | "pink-expired" | "pink-expiring" | "exam-not-booked" | "guides-not-on-portale";
export type PortaleAction = "exam-to-agenda";

export type SituazioneConPortale = Omit<Situation, "hero" | "steps"> & {
  hero: { kind: NonNullable<Situation["hero"]>["kind"] | PortaleHeroKind; action: NonNullable<Situation["hero"]>["action"] | PortaleAction | null } | null;
  steps: Array<{ kind: Situation["steps"][number]["kind"] | PortaleStepKind; action: Situation["steps"][number]["action"] | PortaleAction | null }>;
};

/** Protagoniste che cedono il posto a «Esame prenotato sul Portale» (le altre chiedono un gesto più urgente). */
const CEDONO = new Set(["ready", "lesson", "no-lesson", "theory", "theory-date"]);

/**
 * Arricchisce la situazione di oggi. Con `portale` null restituisce LO STESSO oggetto `base`
 * (modulo spento = scheda identica a oggi, provato nei test).
 */
export function situazioneConPortale(base: Situation, portale: PortaleAllievo | null): Situation | SituazioneConPortale {
  if (!portale) return base;
  let hero: SituazioneConPortale["hero"] = base.hero;
  const extra: SituazioneConPortale["steps"] = [];

  // Uno stato della pratica che chiede un gesto viene prima di tutto il resto.
  if (portale.statoPratica) extra.push({ kind: "case-status", action: "dossier" });
  // Esame prenotato sul Portale ma non in agenda: la protagonista dell'esame con «Mettilo in agenda» (Tiziano 31/12);
  // se la protagonista chiede già un gesto più urgente (blocco, da pagare, via…), scende fra i passi.
  if (portale.esame === "solo-portale") {
    if (hero && CEDONO.has(hero.kind)) hero = { kind: "exam-portale", action: "exam-to-agenda" };
    else extra.push({ kind: "exam-portale", action: "exam-to-agenda" });
  }
  if (portale.foglioRosa?.stato === "scaduto") extra.push({ kind: "pink-expired", action: null });
  else if (portale.foglioRosa?.stato === "in-scadenza") extra.push({ kind: "pink-expiring", action: null });
  if (portale.esame === "solo-agenda") extra.push({ kind: "exam-not-booked", action: "agenda" });
  if (portale.guideNonSulPortale) extra.push({ kind: "guides-not-on-portale", action: "dossier" });

  if (!extra.length && hero === base.hero) return base;
  // «Pronto per l'esame» / «Prenota l'esame» non ha senso se l'esame è già prenotato sul Portale.
  const steps = portale.esame === "solo-portale" ? base.steps.filter((x) => x.kind !== "ready" && x.kind !== "book-exam") : base.steps;
  return { ...base, hero, steps: [...extra.filter((x) => x.kind === "case-status"), ...steps, ...extra.filter((x) => x.kind !== "case-status")] };
}

/** La colonna «Da fare» della lista allievi: «Esame da prenotare» quando il Portale lo dice e l'agenda non ha l'esame. */
export function daFarePortale(portale: PortaleAllievo | null): { label: string; strong: boolean } | null {
  return portale?.daPrenotare ? { label: "Esame da prenotare", strong: true } : null;
}
