/**
 * REG-882 piano 020 fase 1 — l'ultimo risultato di ogni LETTURA della coda, salvato per autoscuola e chiave
 * (`PortaleLettura`). Prima un'operazione «fatta» buttava il risultato: ora il gestionale lo può leggere.
 *
 * Regola di Tiziano (22/12): i dati veri dell'autoscuola pilota non finiscono nei DB dev o staging, quindi si
 * salva SOLO con `PORTALE_APPLY_READING=1` (`vero-locale` non lo accende). Spento = una riga nel log, niente DB.
 * Niente storico: la riga della stessa chiave si riscrive. Nei log mai il valore, solo tipo e numeri.
 */
import type { Operazione } from "@/lib/portale/coda/repo";

/** Oltre questa misura (JSON) il risultato non si salva: una lettura normale sta molto sotto. */
export const MAX_BYTE_RISULTATO = 512 * 1024;

type PrismaLike = {
  portaleLettura: {
    upsert(a: unknown): Promise<unknown>;
    findFirst(a: unknown): Promise<unknown>;
    findMany(a: unknown): Promise<unknown[]>;
  };
};

export type LetturaSalvata = {
  tipo: string;
  chiave: string;
  parametri: Record<string, unknown> | null;
  valore: unknown;
  operazioneId: string | null;
  lettoAt: Date;
};

/** Quante righe ha un risultato, per il log (mai il contenuto). */
export function contaRighe(valore: unknown): number | null {
  if (Array.isArray(valore)) return valore.length;
  if (valore && typeof valore === "object") {
    for (const k of ["richieste", "righe", "sedute", "candidati", "iuv", "tariffe"]) {
      const v = (valore as Record<string, unknown>)[k];
      if (Array.isArray(v)) return v.length;
    }
  }
  return null;
}

/** Il valore come JSON puro (le date diventano stringhe ISO); null se non si può salvare. */
export function valoreSalvabile(valore: unknown): { json: unknown; byte: number } | null {
  if (valore === undefined) return null;
  let testo: string;
  try {
    testo = JSON.stringify(valore);
  } catch {
    return null;
  }
  if (testo === undefined) return null;
  const byte = Buffer.byteLength(testo, "utf8");
  return { json: JSON.parse(testo), byte };
}

export function createRisultatiLetture(prisma: PrismaLike, o: { attivo: boolean; log?: (l: string) => void; ora?: () => Date }) {
  const log = o.log ?? (() => undefined);
  const ora = o.ora ?? (() => new Date());

  return {
    attivo: o.attivo,
    /** Dopo una lettura «fatta». Le scritture e i valori vuoti non si salvano; un errore qui non ferma la coda. */
    async salva(op: Pick<Operazione, "id" | "companyId" | "natura" | "tipo" | "chiave" | "parametri">, valore: unknown): Promise<"salvata" | "spento" | "saltata"> {
      if (op.natura !== "lettura") return "saltata";
      const id = op.id.slice(-8);
      if (!o.attivo) {
        log(`risultato di ${op.tipo} ${id} NON salvato (PORTALE_APPLY_READING spento)`);
        return "spento";
      }
      const v = valoreSalvabile(valore);
      if (!v) {
        log(`risultato di ${op.tipo} ${id} NON salvato (valore non serializzabile)`);
        return "saltata";
      }
      if (v.byte > MAX_BYTE_RISULTATO) {
        log(`risultato di ${op.tipo} ${id} NON salvato (${Math.round(v.byte / 1024)} KB, oltre il tetto)`);
        return "saltata";
      }
      const lettoAt = ora();
      const dati = { tipo: op.tipo, parametri: (op.parametri ?? undefined) as never, valore: v.json as never, operazioneId: op.id, lettoAt };
      await prisma.portaleLettura.upsert({
        where: { companyId_chiave: { companyId: op.companyId, chiave: op.chiave } },
        create: { companyId: op.companyId, chiave: op.chiave, ...dati },
        update: dati,
      });
      const n = contaRighe(valore);
      log(`risultato di ${op.tipo} ${id} salvato${n === null ? "" : ` (${n} righe)`}`);
      return "salvata";
    },
  };
}

const SELECT = { tipo: true, chiave: true, parametri: true, valore: true, operazioneId: true, lettoAt: true } as const;

/** L'ultimo risultato salvato di un tipo per l'autoscuola (qualsiasi parametro), o null. */
export async function ultimaLettura(prisma: PrismaLike, companyId: string, tipo: string): Promise<LetturaSalvata | null> {
  return ((await prisma.portaleLettura.findFirst({ where: { companyId, tipo }, orderBy: { lettoAt: "desc" }, select: SELECT })) as LetturaSalvata | null) ?? null;
}

/** Tutti i risultati salvati di un tipo per l'autoscuola, dal più recente (es. una riga per finestra o tipo d'esame). */
export async function lettureDelTipo(prisma: PrismaLike, companyId: string, tipo: string, max = 50): Promise<LetturaSalvata[]> {
  return (await prisma.portaleLettura.findMany({ where: { companyId, tipo }, orderBy: { lettoAt: "desc" }, take: max, select: SELECT })) as LetturaSalvata[];
}
