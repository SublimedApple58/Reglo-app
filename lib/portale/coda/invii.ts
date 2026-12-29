/**
 * REG-882 piano 018 — «Invia» e «Verifica» della pratica passano dalla CODA (regola fissa di Tiziano,
 * 29/12: la coda non fa mai aspettare l'utente). La richiesta web scrive l'invio (`PortaleSubmission`)
 * e la sua operazione e risponde subito; il worker esegue, anche a Reglo chiuso.
 *
 * Qui il ponte fra i due registri:
 * - `accodaInvio` / `chiediVerifica`: lato web, solo scritture sul DB, nessun browser;
 * - `statoInvioDa` + `specchioInvii`: ogni cambio di stato dell'operazione si riflette sull'invio, così
 *   il fascicolo resta quello di sempre (inviata / da verificare / rifiutata / fermata);
 * - `datiScritturaDaInvio`: i dati che il worker mette sul modulo, presi dall'anteprima confermata.
 *
 * [FINTO] Le scritture le esegue solo il worker col Portale finto (`scrittore` solo con `origin`);
 * le pagine vere degli invii restano per W1. Sul worker del Portale vero le scritture restano ferme in coda.
 */
import { chiaveOperazione } from "@/lib/portale/coda/chiave";
import { ChiaveOccupata, type CodaRepo, type Operazione } from "@/lib/portale/coda/repo";
import type { DatiScrittura } from "@/lib/portale/coda/scritture-finto";
import type { PortalePreview } from "@/lib/portale/preview";
import { campiDelModulo, codiceFiscaleDi } from "@/lib/portale/submit/campi";

/** Gli stati di un invio (`PortaleSubmission.status`) che vengono dalla coda. */
export type StatoInvio = "pending" | "sent" | "unknown" | "rejected" | "stopped";

/** Lo stato dell'invio che corrisponde all'operazione. */
export function statoInvioDa(op: Pick<Operazione, "stato" | "ultimoEsito">): { status: StatoInvio; errorCode: string | null } {
  switch (op.stato) {
    case "in-coda":
    case "in-corso":
      return { status: "pending", errorCode: null };
    case "fatta":
      return { status: "sent", errorCode: null };
    case "da-verificare":
      return { status: "unknown", errorCode: null };
    case "da-correggere":
      return { status: "rejected", errorCode: op.ultimoEsito === "rifiutata" ? null : op.ultimoEsito };
    case "annullata":
      return { status: "stopped", errorCode: "annullata" };
    default:
      // ferma, scaduta, da-sistemare: fermo, col motivo dell'ultimo tentativo.
      return { status: "stopped", errorCode: op.ultimoEsito ?? op.stato };
  }
}

/** Il pezzo di Prisma che serve qui (prove con un finto). */
export type InviiDb = {
  portaleSubmission: {
    findUnique(a: { where: { id: string } }): Promise<{ id: string; status: string; preview: unknown; steps: unknown } | null>;
    update(a: { where: { id: string }; data: Record<string, unknown> }): Promise<unknown>;
  };
};

const FINALI = new Set<StatoInvio>(["sent", "rejected", "stopped"]);

/**
 * Riflette l'operazione sull'invio collegato. `valore` = la ricevuta dell'invio riuscito (marca, protocollo).
 * Non tocca un invio già chiuso a mano come «void» (verificato non arrivato e tornato pronto).
 */
export async function allineaInvio(db: InviiDb, op: Operazione, valore?: unknown) {
  if (!op.submissionId) return;
  const sub = await db.portaleSubmission.findUnique({ where: { id: op.submissionId } });
  if (!sub || sub.status === "void") return;
  const { status, errorCode } = statoInvioDa(op);
  const data: Record<string, unknown> = {};
  if (sub.status !== status) {
    data.status = status;
    data.errorCode = errorCode;
    data.finishedAt = FINALI.has(status) ? new Date() : null;
  }
  if (op.stato === "fatta" && op.ultimoEsito === "verificata") data.verifiedAt = new Date();
  const v = (valore ?? null) as { marcaOperativa?: unknown; protocollo?: unknown; stato?: unknown } | null;
  if (op.stato === "fatta" && v && typeof v === "object") {
    if (typeof v.marcaOperativa === "string") data.marcaOperativa = v.marcaOperativa;
    if (typeof v.protocollo === "string") data.protocollo = v.protocollo;
    if (typeof v.stato === "string") data.portaleStatus = v.stato;
    data.steps = [...(Array.isArray(sub.steps) ? sub.steps : []), { key: "confirm", at: new Date().toISOString() }];
  }
  if (Object.keys(data).length) await db.portaleSubmission.update({ where: { id: sub.id }, data });
}

/**
 * Il repo della coda che, a ogni cambio di stato di un'operazione legata a un invio, aggiorna l'invio.
 * Un errore qui non ferma la coda: l'invio si riallinea al cambio dopo.
 */
export function specchioInvii(repo: CodaRepo, db: InviiDb, log: (l: string) => void = () => undefined): CodaRepo {
  const rifletti = async (op: Operazione | null) => {
    if (op?.submissionId) await allineaInvio(db, op).catch(() => log(`invio dell'operazione ${op.id.slice(-8)} non riallineato`));
    return op;
  };
  return {
    ...repo,
    aggiorna: async (id, m, now) => (await rifletti(await repo.aggiorna(id, m, now)))!,
    prendi: async (id, now, daStato) => rifletti(await repo.prendi(id, now, daStato)),
  };
}

/** Il tipo di operazione di un invio: il tipo di pratica. */
export const tipoScrittura = (kind: string) => kind;

/**
 * Lato web: l'operazione dell'invio appena confermato. Nessun browser, nessuna attesa: la esegue il worker.
 * Una richiesta uguale già in coda (stessa pratica, stessi dati) si fonde.
 */
export async function accodaInvio(
  repo: CodaRepo,
  sub: { id: string; companyId: string; studentId: string; kind: string; dataHash: string; requestedById: string | null },
  now = new Date(),
): Promise<Operazione> {
  const chiave = chiaveOperazione({ natura: "scrittura", tipo: tipoScrittura(sub.kind), parametri: null, studentId: sub.studentId, dataHash: sub.dataHash });
  const gia = await repo.attivaConChiave(sub.companyId, chiave);
  if (gia) return gia;
  try {
    return await repo.inserisci(
      {
        companyId: sub.companyId,
        natura: "scrittura",
        tipo: tipoScrittura(sub.kind),
        chiave,
        studentId: sub.studentId,
        dataHash: sub.dataHash,
        submissionId: sub.id,
        requestedById: sub.requestedById,
      },
      now,
    );
  } catch (e) {
    if (!(e instanceof ChiaveOccupata)) throw e;
    const vinta = await repo.attivaConChiave(sub.companyId, chiave);
    if (!vinta) throw e;
    return vinta;
  }
}

/**
 * Lato web: «Cerca sul Portale» per un invio dall'esito incerto. Non cerca niente adesso: l'operazione
 * passa in cima alla coda e il suo primo passo è la verifica (mai un nuovo invio senza). Un invio incerto
 * di prima della coda, senza operazione, ne riceve una che parte da «da verificare».
 */
export async function chiediVerifica(
  repo: CodaRepo,
  sub: { id: string; companyId: string; studentId: string; kind: string; dataHash: string; requestedById: string | null },
  operazioneEsistente: Operazione | null,
  now = new Date(),
): Promise<Operazione> {
  if (operazioneEsistente) return repo.aggiorna(operazioneEsistente.id, { urgente: true, prossimoTentativo: now }, now);
  const op = await accodaInvio(repo, sub, now);
  // Solo l'operazione appena nata per questo invio parte da «da verificare»; una già in volo resta com'è.
  const nuova = op.submissionId === sub.id && op.stato === "in-coda" && op.tentativi === 0;
  return repo.aggiorna(op.id, nuova ? { stato: "da-verificare", urgente: true, prossimoTentativo: now } : { urgente: true }, now);
}

/** Lato worker: i dati del modulo, dall'anteprima confermata nell'invio. `null` = invio sparito. */
export async function datiScritturaDaInvio(db: InviiDb, op: Operazione): Promise<Omit<DatiScrittura, "dataHash"> | null> {
  if (!op.submissionId) return null;
  const sub = await db.portaleSubmission.findUnique({ where: { id: op.submissionId } });
  if (!sub) return null;
  const preview = sub.preview as PortalePreview;
  return { tipoPratica: preview.kind, campi: campiDelModulo(preview), codiceFiscale: codiceFiscaleDi(preview) };
}
