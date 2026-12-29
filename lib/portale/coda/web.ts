/**
 * REG-882 — la coda vista dalla web app (piano 018 §5, fase 5). Solo letture e «Annulla»: chi esegue le
 * operazioni è il worker. Lo stato si legge dalla stessa tabella (`PortaleOperazione`) e dall'interruttore.
 * Niente dati di persone oltre al nome dell'allievo, che la segreteria vede già nel Gestionale.
 */
import "server-only";

import { prisma } from "@/db/prisma";
import { STATI_ATTIVI } from "@/lib/portale/coda/famiglie";
import { prismaInterruttore } from "@/lib/portale/coda/interruttore";
import type { Operazione } from "@/lib/portale/coda/repo";
import { cosaE, rigaDiStato, type RigaDiStato, type StatoInterruttoreVista } from "@/lib/portale/coda/vista";

/** Cosa resta in vista: le attive e quelle ferme sulle credenziali (la sola cosa da fare). */
const IN_VISTA = [...STATI_ATTIVI, "da-sistemare"];

export type OperazioneVista = {
  id: string;
  cosa: string;
  perChi: string | null;
  studentId: string | null;
  submissionId: string | null;
  daQuando: string;
  riga: RigaDiStato;
  annullabile: boolean;
};

export async function statoInterruttoreVista(): Promise<StatoInterruttoreVista> {
  const s = await prismaInterruttore(prisma as never).leggi();
  return { stato: s.stato, finoA: s.finoA };
}

const nome = (u: { firstName: string | null; lastName: string | null } | undefined) => {
  const cap = (v: string | null | undefined) => (v ? v.toLowerCase().replace(/(^|[\s'-])\S/g, (c) => c.toUpperCase()) : "");
  return [cap(u?.firstName), cap(u?.lastName)].filter(Boolean).join(" ") || null;
};

/**
 * Operazioni in vista per l'autoscuola. Il titolare (e chi lavora col suo ruolo) le vede tutte e le può
 * annullare tutte; gli altri vedono e annullano solo le proprie (piano 018 §5, Tiziano #6).
 */
export async function operazioniInVista(companyId: string, chi: { userId: string; titolare: boolean }, now = new Date()): Promise<{ interruttore: StatoInterruttoreVista; operazioni: OperazioneVista[] }> {
  const [righe, sw] = await Promise.all([
    prisma.portaleOperazione.findMany({
      where: { companyId, stato: { in: IN_VISTA }, ...(chi.titolare ? {} : { requestedById: chi.userId }) },
      orderBy: [{ urgente: "desc" }, { createdAt: "asc" }],
      take: 50,
    }),
    statoInterruttoreVista(),
  ]);
  const ids = [...new Set(righe.map((r) => r.studentId).filter((x): x is string => Boolean(x)))];
  const allievi = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }) : [];
  const perId = new Map(allievi.map((a) => [a.id, a]));
  return {
    interruttore: sw,
    operazioni: righe.map((r) => {
      const riga = rigaDiStato(r as unknown as Operazione, sw, now);
      return {
        id: r.id,
        cosa: cosaE(r.tipo),
        perChi: r.studentId ? nome(perId.get(r.studentId)) : null,
        studentId: r.studentId,
        submissionId: r.submissionId,
        daQuando: r.createdAt.toISOString(),
        riga,
        annullabile: riga.tipo === "calma" && riga.annullabile && (chi.titolare || r.requestedById === chi.userId),
      };
    }),
  };
}

/** La riga dell'operazione legata a un invio (fascicolo dell'allievo). */
export async function rigaPerInvii(companyId: string, submissionIds: string[], now = new Date()): Promise<Map<string, { id: string; riga: RigaDiStato }>> {
  if (!submissionIds.length) return new Map();
  const [righe, sw] = await Promise.all([
    prisma.portaleOperazione.findMany({ where: { companyId, submissionId: { in: submissionIds }, stato: { in: IN_VISTA } }, orderBy: { createdAt: "desc" } }),
    statoInterruttoreVista(),
  ]);
  const out = new Map<string, { id: string; riga: RigaDiStato }>();
  for (const r of righe) if (r.submissionId && !out.has(r.submissionId)) out.set(r.submissionId, { id: r.id, riga: rigaDiStato(r as unknown as Operazione, sw, now) });
  return out;
}

/**
 * «Annulla»: solo prima che parta (in coda), passaggio condizionale come `prendi` del worker, così non
 * si annulla mai un'operazione che il worker ha appena preso. `false` = non più annullabile.
 */
export async function annullaOperazione(companyId: string, id: string, chi: { userId: string; titolare: boolean }): Promise<boolean> {
  const { count } = await prisma.portaleOperazione.updateMany({
    where: { id, companyId, stato: "in-coda", ...(chi.titolare ? {} : { requestedById: chi.userId }) },
    data: { stato: "annullata", prossimoTentativo: null },
  });
  if (count !== 1) return false;
  // Un invio annullato in coda non è mai partito (gli incerti stanno in «da verificare», non annullabili):
  // la pratica torna come prima dell'invio.
  const op = await prisma.portaleOperazione.findUnique({ where: { id }, select: { submissionId: true } });
  if (op?.submissionId) await prisma.portaleSubmission.updateMany({ where: { id: op.submissionId, companyId, status: "pending" }, data: { status: "void", finishedAt: new Date() } });
  return true;
}
