/**
 * REG-882 piano 020 fase 5 — le escalation del bot consegnate a NOI nel backoffice (agente v1, senza AI).
 * Prima finivano solo in un file sul Mac (`~/.reglo-portale/escalation/`): ora il worker le scrive anche
 * nella tabella `PortaleEscalation`, che il backoffice elenca e chiude. Il titolare non le vede (per lui
 * resta l'avviso della coda: «ci stiamo guardando noi»).
 *
 * Tutto arriva già mascherato dal bot (`preparaEscalation`): motivo, passi, testo della pagina. Qui si taglia
 * soltanto (tetti di misura) e non si aggiunge niente. La cattura PNG non si salva (peso; c'è il testo).
 */
import type { BotEscalation } from "@/lib/portale/bot/escalation";
import type { Operazione } from "@/lib/portale/coda/repo";

export const MAX_TESTO = 12_000;
export const MAX_PASSI = 30;
const MAX_RIGA = 500;

type PrismaLike = { portaleEscalation: { create(a: unknown): Promise<unknown> } };

const taglia = (s: string | null | undefined, max: number) => (s ? (s.length > max ? `${s.slice(0, max)}…` : s) : null);

/** I dati della riga da scrivere (puri, per le prove). */
export function rigaEscalation(op: Pick<Operazione, "id" | "companyId" | "tipo">, e: BotEscalation) {
  return {
    companyId: op.companyId,
    operazioneId: op.id,
    tipo: op.tipo,
    esito: e.esito,
    flusso: e.flusso,
    motivo: taglia(e.motivo, MAX_RIGA) ?? "",
    percorso: taglia(e.percorso, MAX_RIGA),
    titolo: taglia(e.titolo, MAX_RIGA),
    testo: taglia(e.testo, MAX_TESTO),
    passi: e.passi.slice(-MAX_PASSI).map((p) => taglia(p, MAX_RIGA) ?? ""),
  };
}

export function createEscalationBackoffice(prisma: PrismaLike, log: (l: string) => void = () => undefined) {
  return async (op: Operazione, e: BotEscalation) => {
    await prisma.portaleEscalation.create({ data: rigaEscalation(op, e) });
    log(`escalation di ${op.tipo} ${op.id.slice(-8)} consegnata al backoffice`);
  };
}
