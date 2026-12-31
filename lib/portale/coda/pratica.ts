/**
 * REG-882 piano 022 — lettura PER PRATICA (decisione di Tiziano del 31/12: a richiesta e per le scadenze vicine).
 *
 * Nei parametri c'è SOLO l'id della pratica di Reglo (`AutoscuolaCase.id`): Marca Operativa e cognome il worker
 * li prende dal DB al momento del tentativo, quindi niente codici né nomi in parametri, chiave o log.
 * Passi (tutti flussi del bot già esistenti, sola lettura):
 * - P6 `cercaPratica`: Richiesta Esame → Gestione → ricerca per Marca Operativa → dettaglio (stato, foglio rosa);
 * - P3 `candidatoPrenotazione`: SUPE › Pren. Esame da Candidato (c'è una prenotazione e in che stato);
 * - P4 `esercitazioniGuida`: solo se il foglio rosa è stato emesso (la pratica è nella fase delle guide).
 * Il risultato si salva in `PortaleLettura` e si applica alla pratica SOLO con `PORTALE_APPLY_READING=1`.
 */
import { cercaPratica, esercitazioniGuida } from "@/lib/portale/bot/flussi/pratica";
import { candidatoPrenotazione } from "@/lib/portale/bot/flussi/supe";
import { BotStop, type BotCtx } from "@/lib/portale/bot/pagina";

/** I dati della pratica che servono al bot: restano in memoria per il tempo del tentativo. */
export type DatiPratica = { marcaOperativa: string | null; cognome: string };
export type LeggiDatiPratica = (caseId: string) => Promise<DatiPratica | null>;

/** Il valore salvato: solo stati e date della pratica, niente nomi né codici della persona. */
export type ValorePratica = {
  trovata: boolean;
  statoRichiesta: string | null;
  foglioRosa: { codice: string | null; emissione: string | null; scadenza: string | null } | null;
  prenotazione: { stato: string | null; prenotabile: boolean } | null;
  /** Righe di Esercitazioni di Guida; null = non lette (foglio rosa non emesso). */
  esercitazioni: number | null;
};

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function letturaPratica(ctx: BotCtx, d: DatiPratica & { marcaOperativa: string }): Promise<ValorePratica> {
  const r = await cercaPratica(ctx, { marcaOperativa: d.marcaOperativa });
  if (r.esito === "nessuna") {
    ctx.log("6: pratica non trovata sul Portale");
    return { trovata: false, statoRichiesta: null, foglioRosa: null, prenotazione: null, esercitazioni: null };
  }
  // Più pratiche per la stessa Marca Operativa non si sono mai viste sul vero: all'agente.
  if (r.esito === "elenco") throw new BotStop("escalation", `6: ${r.righe.length} pratiche per la stessa Marca Operativa (mai visto sul vero)`);
  const p = r.pratica;
  if (p.marcaOperativa && p.marcaOperativa.trim() !== d.marcaOperativa.trim()) throw new BotStop("escalation", "6: il dettaglio aperto non è della pratica cercata");
  const pr = await candidatoPrenotazione(ctx, { marcaOperativa: d.marcaOperativa });
  const guide = Boolean(p.foglioRosa.emissione) && Boolean(d.cognome.trim());
  const es = guide ? await esercitazioniGuida(ctx, { cognome: d.cognome, marcaOperativa: d.marcaOperativa }) : null;
  ctx.log(`pratica: stato letto, foglio rosa ${p.foglioRosa.emissione ? "emesso" : "non emesso"}, prenotazione ${pr ? (pr.nuovaPrenotazione ? "da fare" : "presente") : "non trovata"}${es ? `, esercitazioni ${es.length}` : ""}`);
  return {
    trovata: true,
    statoRichiesta: p.statoRichiesta || null,
    foglioRosa: p.foglioRosa,
    prenotazione: pr ? { stato: pr.stato, prenotabile: pr.nuovaPrenotazione } : null,
    esercitazioni: es ? es.length : null,
  };
}

/** gg/mm/aaaa del Portale → Date (mezzanotte UTC), o null. */
export function dataPortale(s: string | null | undefined): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((s ?? "").trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  return Number.isNaN(d.getTime()) ? null : d;
}

type PrismaPratica = {
  autoscuolaCase: {
    findFirst: (a: unknown) => Promise<{ marcaOperativa: string | null; student: { lastName: string | null } | null } | null>;
    updateMany: (a: unknown) => Promise<{ count: number }>;
  };
};

/** I dati della pratica dal DB, SOLO dentro l'autoscuola dell'operazione. */
export const prismaDatiPratica =
  (prisma: PrismaPratica) =>
  async (companyId: string, caseId: string): Promise<DatiPratica | null> => {
    if (!UUID.test(caseId)) return null;
    const c = await prisma.autoscuolaCase.findFirst({ where: { id: caseId, companyId }, select: { marcaOperativa: true, student: { select: { lastName: true } } } });
    return c ? { marcaOperativa: c.marcaOperativa?.trim() || null, cognome: c.student?.lastName?.trim() ?? "" } : null;
  };

/**
 * Applica la lettura alla pratica: stato del Ministero, foglio rosa, `lastSyncedAt`. Le date d'esame NON si
 * toccano (P3 dà lo stato della prenotazione, non la data). Solo con `PORTALE_APPLY_READING=1` (regola del 22/12).
 */
export async function applicaPratica(prisma: PrismaPratica, o: { companyId: string; caseId: string; valore: ValorePratica; lettoAt: Date; attivo: boolean }): Promise<"applicata" | "spento" | "saltata"> {
  if (!o.attivo) return "spento";
  if (!o.valore.trovata || !UUID.test(o.caseId)) return "saltata";
  const f = o.valore.foglioRosa;
  const data: Record<string, unknown> = { lastSyncedAt: o.lettoAt };
  if (o.valore.statoRichiesta) data.ministryStatus = o.valore.statoRichiesta;
  if (f?.codice) data.pinkSheetStatino = f.codice;
  const em = dataPortale(f?.emissione);
  const sc = dataPortale(f?.scadenza);
  if (em) data.pinkSheetIssuedAt = em;
  if (sc) data.pinkSheetExpiresAt = sc;
  const r = await prisma.autoscuolaCase.updateMany({ where: { id: o.caseId, companyId: o.companyId }, data });
  return r.count ? "applicata" : "saltata";
}
