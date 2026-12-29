/**
 * REG-882 — avvisi della coda nella campanella del Gestionale (piano 018 §5, Tiziano #5): niente mail,
 * niente WhatsApp, niente push. Una riga `AutoscuolaNotification` per operazione e motivo; si chiude da sola
 * (si toglie) quando l'operazione finisce bene. «Fatto dopo un'attesa» = UNA notifica se l'operazione ha
 * dovuto aspettare (più di un tentativo). Il nome dell'allievo è uno snapshot, come per le altre notifiche
 * della campanella; nei log non va mai.
 */
import { cosaE, testoAvviso } from "@/lib/portale/coda/vista";
import type { Operazione } from "@/lib/portale/coda/repo";

export const KIND_AVVISO = "portale_operazione";
export const KIND_FATTA = "portale_fatta";

type PrismaLike = {
  autoscuolaNotification: {
    create(a: unknown): Promise<unknown>;
    deleteMany(a: unknown): Promise<{ count: number }>;
    findFirst(a: unknown): Promise<unknown>;
  };
  user: { findUnique(a: unknown): Promise<unknown> };
};

/** Dove porta il tocco: la pratica dell'allievo, o Impostazioni › Portale per le credenziali e le letture. */
export function destinazione(op: Pick<Operazione, "studentId" | "stato">, motivo?: string): string {
  if (motivo === "da-sistemare" || op.stato === "da-sistemare" || !op.studentId) return "?tab=settings&pane=portale";
  return `?tab=students&student=${encodeURIComponent(op.studentId)}`;
}

const oraFmt = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function createAvvisiGestionale(prisma: PrismaLike) {
  async function nomeAllievo(studentId: string | null): Promise<string | null> {
    if (!studentId) return null;
    const u = (await prisma.user.findUnique({ where: { id: studentId }, select: { name: true } }).catch(() => null)) as { name?: string | null } | null;
    return u?.name?.trim().split(/\s+/)[0] ?? null;
  }

  return {
    async avvisa(op: Operazione, motivo: string) {
      // Uno per operazione e motivo, anche se il giro lo richiede due volte.
      const gia = await prisma.autoscuolaNotification.findFirst({ where: { companyId: op.companyId, kind: KIND_AVVISO, meta: { path: ["opId"], equals: op.id } }, select: { id: true } });
      if (gia) return;
      const nome = await nomeAllievo(op.studentId);
      await prisma.autoscuolaNotification.create({
        data: {
          companyId: op.companyId,
          kind: KIND_AVVISO,
          studentId: op.studentId,
          studentName: nome,
          meta: { opId: op.id, motivo, testo: testoAvviso(motivo, cosaE(op.tipo), nome), href: destinazione(op, motivo) },
        },
      });
    },
    async onFatta(op: Operazione) {
      // L'avviso si chiude da solo.
      await prisma.autoscuolaNotification.deleteMany({ where: { companyId: op.companyId, kind: KIND_AVVISO, meta: { path: ["opId"], equals: op.id } } });
      if (op.tentativi <= 1) return; // fatta subito: il risultato è già dove l'hanno chiesta
      const nome = await nomeAllievo(op.studentId);
      const cosa = cosaE(op.tipo);
      await prisma.autoscuolaNotification.create({
        data: {
          companyId: op.companyId,
          kind: KIND_FATTA,
          studentId: op.studentId,
          studentName: nome,
          meta: { opId: op.id, testo: `Fatto sul Portale alle ${oraFmt.format(new Date())}: ${cosa.charAt(0).toLowerCase()}${cosa.slice(1)}${nome ? ` di ${nome}` : ""}.`, href: destinazione(op) },
        },
      });
    },
  };
}
