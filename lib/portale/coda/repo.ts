/**
 * REG-882 — registro della coda delle operazioni sul Portale (piano 018, fase 2).
 *
 * Un'interfaccia sola (`CodaRepo`), due implementazioni:
 * - `memoryCodaRepo()`: in memoria, per le prove (stesse regole del DB, indice unico parziale compreso);
 * - `prismaCodaRepo(prisma)`: la tabella `PortaleOperazione`.
 *
 * Il registro non decide niente: le regole stanno in `famiglie.ts`, le decisioni in `esecutore.ts`.
 */
import type { NaturaOperazione } from "@/lib/portale/coda/chiave";
import { STATI_ATTIVI, statoAttivo } from "@/lib/portale/coda/famiglie";

export type StatoOperazione = "in-coda" | "in-corso" | "fatta" | "da-verificare" | "da-sistemare" | "da-correggere" | "ferma" | "scaduta" | "annullata";

export type Operazione = {
  id: string;
  companyId: string;
  natura: NaturaOperazione;
  tipo: string;
  stato: StatoOperazione;
  chiave: string;
  parametri: Record<string, unknown> | null;
  dataHash: string | null;
  studentId: string | null;
  submissionId: string | null;
  requestedById: string | null;
  urgente: boolean;
  scadenza: Date | null;
  tentativi: number;
  prossimoTentativo: Date | null;
  primoTentativoAt: Date | null;
  ultimoTentativoAt: Date | null;
  ultimoEsito: string | null;
  ultimaFamiglia: string | null;
  avvisatoAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type NuovaOperazione = Pick<Operazione, "companyId" | "natura" | "tipo" | "chiave"> &
  Partial<Pick<Operazione, "parametri" | "dataHash" | "studentId" | "submissionId" | "requestedById" | "urgente" | "scadenza" | "prossimoTentativo">>;

export type ModificaOperazione = Partial<
  Pick<Operazione, "stato" | "prossimoTentativo" | "ultimoEsito" | "ultimaFamiglia" | "avvisatoAt" | "urgente" | "tentativi">
>;

/** Una seconda riga ATTIVA con la stessa chiave per la stessa autoscuola (indice unico parziale). */
export class ChiaveOccupata extends Error {
  constructor() {
    super("Operazione già in coda con la stessa chiave.");
  }
}

export interface CodaRepo {
  /** Inserisce; con la chiave già occupata da una riga attiva lancia `ChiaveOccupata`. */
  inserisci(d: NuovaOperazione, now: Date): Promise<Operazione>;
  trova(id: string): Promise<Operazione | null>;
  attivaConChiave(companyId: string, chiave: string): Promise<Operazione | null>;
  /** `in-coda` o `da-verificare` (scritture dall'esito incerto) con `prossimoTentativo` nullo o già passato. */
  pronte(now: Date, limite: number): Promise<Operazione[]>;
  /** Scritture ATTIVE della stessa pratica (autoscuola + tipo + allievo), con qualunque `dataHash`. */
  scrittureAttive(companyId: string, tipo: string, studentId: string): Promise<Operazione[]>;
  /** Righe in uno stato, per autoscuola (o tutte). */
  conStato(stato: StatoOperazione, companyId?: string): Promise<Operazione[]>;
  /** Attive senza avviso al titolare. */
  attiveNonAvvisate(): Promise<Operazione[]>;
  inCorso(companyId: string): Promise<boolean>;
  /**
   * Passaggio ATOMICO `daStato` (`in-coda` o `da-verificare`) → `in-corso` (tentativi +1, istanti).
   * `null` = l'ha già presa qualcun altro o non è più in quello stato.
   */
  prendi(id: string, now: Date, daStato?: PrendibileDa): Promise<Operazione | null>;
  /** Con `stato` attivo e la chiave occupata lancia `ChiaveOccupata`. */
  aggiorna(id: string, m: ModificaOperazione, now: Date): Promise<Operazione>;
  /** Le altre operazioni `in-coda` dell'autoscuola non partono prima di `finoA` (403 sull'account). */
  spostaAzienda(companyId: string, finoA: Date, tranneId: string, now: Date): Promise<number>;
  /** Ultimo tentativo partito per l'autoscuola (ritmo fra due operazioni). */
  ultimoTentativoAzienda(companyId: string): Promise<Date | null>;
}

const SOLO_ATTIVI = STATI_ATTIVI as readonly string[];
export type PrendibileDa = "in-coda" | "da-verificare";
const PRENDIBILI: readonly string[] = ["in-coda", "da-verificare"];

// ———————————————————————————————————————————————————————————————————————
// In memoria (prove)
// ———————————————————————————————————————————————————————————————————————
export function memoryCodaRepo(): CodaRepo & { righe: Map<string, Operazione> } {
  const righe = new Map<string, Operazione>();
  let seq = 0;
  const copia = (o: Operazione): Operazione => ({ ...o, parametri: o.parametri ? structuredClone(o.parametri) : null });
  const occupata = (companyId: string, chiave: string, tranne?: string) =>
    [...righe.values()].some((r) => r.id !== tranne && r.companyId === companyId && r.chiave === chiave && statoAttivo(r.stato));
  const tutte = () => [...righe.values()];
  return {
    righe,
    async inserisci(d, now) {
      if (occupata(d.companyId, d.chiave)) throw new ChiaveOccupata();
      seq++;
      const op: Operazione = {
        id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
        companyId: d.companyId,
        natura: d.natura,
        tipo: d.tipo,
        stato: "in-coda",
        chiave: d.chiave,
        parametri: d.parametri ?? null,
        dataHash: d.dataHash ?? null,
        studentId: d.studentId ?? null,
        submissionId: d.submissionId ?? null,
        requestedById: d.requestedById ?? null,
        urgente: d.urgente ?? false,
        scadenza: d.scadenza ?? null,
        tentativi: 0,
        prossimoTentativo: d.prossimoTentativo ?? null,
        primoTentativoAt: null,
        ultimoTentativoAt: null,
        ultimoEsito: null,
        ultimaFamiglia: null,
        avvisatoAt: null,
        createdAt: now,
        updatedAt: now,
      };
      righe.set(op.id, op);
      return copia(op);
    },
    async trova(id) {
      const r = righe.get(id);
      return r ? copia(r) : null;
    },
    async attivaConChiave(companyId, chiave) {
      const r = tutte().find((x) => x.companyId === companyId && x.chiave === chiave && statoAttivo(x.stato));
      return r ? copia(r) : null;
    },
    async pronte(now, limite) {
      return tutte()
        .filter((r) => PRENDIBILI.includes(r.stato) && (!r.prossimoTentativo || r.prossimoTentativo <= now))
        .slice(0, limite)
        .map(copia);
    },
    async scrittureAttive(companyId, tipo, studentId) {
      return tutte()
        .filter((r) => r.companyId === companyId && r.natura === "scrittura" && r.tipo === tipo && r.studentId === studentId && statoAttivo(r.stato))
        .map(copia);
    },
    async conStato(stato, companyId) {
      return tutte()
        .filter((r) => r.stato === stato && (!companyId || r.companyId === companyId))
        .map(copia);
    },
    async attiveNonAvvisate() {
      return tutte()
        .filter((r) => SOLO_ATTIVI.includes(r.stato) && !r.avvisatoAt)
        .map(copia);
    },
    async inCorso(companyId) {
      return tutte().some((r) => r.companyId === companyId && r.stato === "in-corso");
    },
    async prendi(id, now, daStato = "in-coda") {
      const r = righe.get(id);
      if (!r || r.stato !== daStato) return null;
      r.stato = "in-corso";
      r.tentativi++;
      r.primoTentativoAt ??= now;
      r.ultimoTentativoAt = now;
      r.updatedAt = now;
      return copia(r);
    },
    async aggiorna(id, m, now) {
      const r = righe.get(id);
      if (!r) throw new Error("Operazione non trovata.");
      if (m.stato && statoAttivo(m.stato) && !statoAttivo(r.stato) && occupata(r.companyId, r.chiave, r.id)) throw new ChiaveOccupata();
      Object.assign(r, m, { updatedAt: now });
      return copia(r);
    },
    async spostaAzienda(companyId, finoA, tranneId, now) {
      let n = 0;
      for (const r of righe.values()) {
        if (r.companyId !== companyId || r.id === tranneId || r.stato !== "in-coda") continue;
        if (r.prossimoTentativo && r.prossimoTentativo >= finoA) continue;
        r.prossimoTentativo = finoA;
        r.updatedAt = now;
        n++;
      }
      return n;
    },
    async ultimoTentativoAzienda(companyId) {
      const t = tutte()
        .filter((r) => r.companyId === companyId && r.ultimoTentativoAt)
        .map((r) => r.ultimoTentativoAt!.getTime());
      return t.length ? new Date(Math.max(...t)) : null;
    },
  };
}

// ———————————————————————————————————————————————————————————————————————
// Tabella PortaleOperazione
// ———————————————————————————————————————————————————————————————————————

/** Il minimo del client Prisma che serve qui (così le prove non si portano dietro il DB). */
type PrismaLike = {
  portaleOperazione: {
    create(a: unknown): Promise<unknown>;
    findUnique(a: unknown): Promise<unknown>;
    findFirst(a: unknown): Promise<unknown>;
    findMany(a: unknown): Promise<unknown[]>;
    count(a: unknown): Promise<number>;
    updateMany(a: unknown): Promise<{ count: number }>;
    update(a: unknown): Promise<unknown>;
    aggregate(a: unknown): Promise<unknown>;
  };
};

const daRiga = (r: unknown): Operazione => {
  const x = r as Operazione & { parametri: unknown };
  return { ...x, parametri: (x.parametri as Record<string, unknown> | null) ?? null };
};

/** Violazione di unicità (indice unico parziale `PortaleOperazione_attiva_unica`). */
const eUnicita = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";

export function prismaCodaRepo(prisma: PrismaLike): CodaRepo {
  const t = prisma.portaleOperazione;
  return {
    async inserisci(d, now) {
      try {
        return daRiga(
          await t.create({
            data: {
              companyId: d.companyId,
              natura: d.natura,
              tipo: d.tipo,
              chiave: d.chiave,
              parametri: d.parametri ?? undefined,
              dataHash: d.dataHash ?? null,
              studentId: d.studentId ?? null,
              submissionId: d.submissionId ?? null,
              requestedById: d.requestedById ?? null,
              urgente: d.urgente ?? false,
              scadenza: d.scadenza ?? null,
              prossimoTentativo: d.prossimoTentativo ?? null,
              createdAt: now,
            },
          }),
        );
      } catch (e) {
        if (eUnicita(e)) throw new ChiaveOccupata();
        throw e;
      }
    },
    async trova(id) {
      const r = await t.findUnique({ where: { id } });
      return r ? daRiga(r) : null;
    },
    async attivaConChiave(companyId, chiave) {
      const r = await t.findFirst({ where: { companyId, chiave, stato: { in: SOLO_ATTIVI } } });
      return r ? daRiga(r) : null;
    },
    async pronte(now, limite) {
      const r = await t.findMany({
        where: { stato: { in: PRENDIBILI }, OR: [{ prossimoTentativo: null }, { prossimoTentativo: { lte: now } }] },
        orderBy: [{ urgente: "desc" }, { createdAt: "asc" }],
        take: limite,
      });
      return r.map(daRiga);
    },
    async scrittureAttive(companyId, tipo, studentId) {
      return (await t.findMany({ where: { companyId, natura: "scrittura", tipo, studentId, stato: { in: SOLO_ATTIVI } } })).map(daRiga);
    },
    async conStato(stato, companyId) {
      return (await t.findMany({ where: { stato, ...(companyId ? { companyId } : {}) } })).map(daRiga);
    },
    async attiveNonAvvisate() {
      return (await t.findMany({ where: { stato: { in: SOLO_ATTIVI }, avvisatoAt: null }, take: 500 })).map(daRiga);
    },
    async inCorso(companyId) {
      return (await t.count({ where: { companyId, stato: "in-corso" } })) > 0;
    },
    async prendi(id, now, daStato = "in-coda") {
      // Condizionale sullo stato: due giri (o due worker) non prendono mai la stessa riga.
      const { count } = await t.updateMany({
        where: { id, stato: daStato },
        data: { stato: "in-corso", tentativi: { increment: 1 }, ultimoTentativoAt: now },
      });
      if (count === 0) return null;
      await t.updateMany({ where: { id, primoTentativoAt: null }, data: { primoTentativoAt: now } });
      const r = await t.findUnique({ where: { id } });
      return r ? daRiga(r) : null;
    },
    async aggiorna(id, m, _now) {
      try {
        return daRiga(await t.update({ where: { id }, data: m }));
      } catch (e) {
        if (eUnicita(e)) throw new ChiaveOccupata();
        throw e;
      }
    },
    async spostaAzienda(companyId, finoA, tranneId) {
      const { count } = await t.updateMany({
        where: { companyId, stato: "in-coda", id: { not: tranneId }, OR: [{ prossimoTentativo: null }, { prossimoTentativo: { lt: finoA } }] },
        data: { prossimoTentativo: finoA },
      });
      return count;
    },
    async ultimoTentativoAzienda(companyId) {
      const r = (await t.aggregate({ where: { companyId }, _max: { ultimoTentativoAt: true } })) as { _max: { ultimoTentativoAt: Date | null } };
      return r._max.ultimoTentativoAt ?? null;
    },
  };
}
