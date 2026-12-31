/**
 * REG-882 piano 020 fase 3 — lato web: «Aggiorna dal Portale» mette in CODA le letture (prima passava dal
 * vecchio `/lavori` del worker). Nessun browser e nessuna attesa: la esegue il worker al suo giro, col ritmo
 * di sempre. Una lettura uguale già in coda si fonde (diventa urgente se il titolare l'ha chiesta).
 */
import { chiaveOperazione } from "@/lib/portale/coda/chiave";
import { lettureDellaFascia, romaOra } from "@/lib/portale/coda/pianificatore";
import { ChiaveOccupata, type CodaRepo, type Operazione, type StatoOperazione } from "@/lib/portale/coda/repo";

/** Le letture di «Aggiorna dal Portale» nella pagina Sedute d'esame: sedute GUIDA e QUIZ dei prossimi 7 giorni. */
export function lettureAggiornaSedute(ora: Date) {
  return lettureDellaFascia("pomeriggio", romaOra(ora).giorno).filter((v) => v.tipo === "sedute");
}

export type VistaPortale = "sedute" | "candidati" | "pagamenti";

/**
 * Piano 021: le letture di «Aggiorna dal Portale» per ogni pagina. Sedute: GUIDA e QUIZ +7; Candidati:
 * DA PRENOTARE e PRENOTATI GUIDA e QUIZ +7; Pagamenti: ultimi 7 giorni. Stessi parametri del giro del
 * mattino, così le letture uguali si fondono.
 */
export function lettureAggiorna(vista: VistaPortale, ora: Date) {
  const tipo = vista === "candidati" ? "situazione-candidati" : vista;
  return lettureDellaFascia("mattino", romaOra(ora).giorno).filter((v) => v.tipo === tipo);
}

export async function accodaLetturaWeb(
  repo: CodaRepo,
  r: { companyId: string; tipo: string; parametri: Record<string, unknown>; requestedById: string | null; urgente?: boolean },
  now = new Date(),
): Promise<Operazione> {
  const chiave = chiaveOperazione({ natura: "lettura", tipo: r.tipo, parametri: r.parametri });
  const urgente = async (op: Operazione) => (r.urgente && !op.urgente ? repo.aggiorna(op.id, { urgente: true }, now) : op);
  const gia = await repo.attivaConChiave(r.companyId, chiave);
  if (gia) return urgente(gia);
  try {
    return await repo.inserisci(
      { companyId: r.companyId, natura: "lettura", tipo: r.tipo, chiave, parametri: r.parametri, requestedById: r.requestedById, urgente: r.urgente ?? false },
      now,
    );
  } catch (e) {
    if (!(e instanceof ChiaveOccupata)) throw e;
    const vinta = await repo.attivaConChiave(r.companyId, chiave);
    if (!vinta) throw e;
    return urgente(vinta);
  }
}

/** Finita (bene o no) = non è più attiva: la pagina smette di aspettare e rilegge. */
export function letturaFinita(stato: StatoOperazione): boolean {
  return !["in-coda", "in-corso", "da-verificare"].includes(stato);
}
