/**
 * REG-882 — INTERRUTTORE GENERALE del Portale (piano 018 §4, fase 4).
 *
 * Se più autoscuole falliscono insieme per la stessa causa, il problema è il Portale (o il nostro IP), non
 * le autoscuole: insistere per ognuna moltiplica login e 403. Regole fisse (Tiziano #2, 29/12):
 * - nella finestra di 15 min, con almeno 2 autoscuole attive, se TUTTE chiudono il loro ultimo tentativo
 *   con un guasto o un blocco (famiglia A/B) → pausa di tutto il Portale per 15 min; una sola (o non
 *   tutte) → si ferma solo quella (regole per account, già nell'esecutore);
 * - «attive» = le autoscuole che hanno fatto almeno un tentativo nella finestra;
 * - in pausa nessun tentativo per nessuno, scritture comprese; il «riproviamo alle» si sposta alla fine
 *   della pausa;
 * - alla fine della pausa UN controllo leggero su UNA autoscuola, a turno fra le colpite: se va bene si
 *   riapre a poco a poco (una autoscuola ogni 2 min, le urgenti prima); se va male la pausa raddoppia
 *   (fino a 60 min);
 * - a mano (backoffice): pausa che dura finché una persona non riapre; riapertura graduale.
 * Il 403 resta per account: l'interruttore si aggiunge, non lo sostituisce.
 */
import { INTERRUTTORE, interruttoreScatta } from "@/lib/portale/coda/famiglie";

export type StatoInterruttore = {
  stato: "chiuso" | "pausa" | "riapertura";
  manuale: boolean;
  finoA: Date | null;
  motivo: string | null;
  daQuando: Date | null;
  colpite: string[];
  riaperte: string[];
  pauseDiFila: number;
  turno: number;
  ultimaRiapertura: Date | null;
  aggiornatoDa: string | null;
  /** Versione letta (per scrivere solo se nessuno l'ha cambiato nel frattempo). */
  versione: string | null;
};

export const CHIUSO: StatoInterruttore = {
  stato: "chiuso",
  manuale: false,
  finoA: null,
  motivo: null,
  daQuando: null,
  colpite: [],
  riaperte: [],
  pauseDiFila: 0,
  turno: 0,
  ultimaRiapertura: null,
  aggiornatoDa: null,
  versione: null,
};

/** Una autoscuola riaperta ogni 2 min durante la riapertura. */
export const RIAPERTURA_OGNI_MS = 2 * 60_000;
/** La pausa automatica raddoppia a ogni ricaduta, fino a qui. */
export const PAUSA_MAX_MS = 60 * 60_000;

export function durataPausa(pauseDiFila: number): number {
  return Math.min(PAUSA_MAX_MS, INTERRUTTORE.pausaMs * 2 ** Math.max(0, pauseDiFila - 1));
}

/** Un tentativo chiuso (o la prova leggera): `famiglia` null = riuscito o esito che non è un guasto. */
export type EventoTentativo = { companyId: string; at: Date; famiglia: string | null };

/**
 * Finestra di 15 min: per autoscuola conta l'ULTIMO tentativo. Scatta se tutte le attive (≥ 2) hanno
 * l'ultimo tentativo in famiglia A o B.
 */
export function valutaFinestra(eventi: EventoTentativo[], t: Date): { attive: string[]; fallite: string[]; scatta: boolean } {
  const da = t.getTime() - INTERRUTTORE.finestraMs;
  const ultimo = new Map<string, EventoTentativo>();
  for (const e of eventi) {
    if (e.at.getTime() < da) continue;
    const p = ultimo.get(e.companyId);
    if (!p || p.at <= e.at) ultimo.set(e.companyId, e);
  }
  const attive = [...ultimo.keys()];
  const fallite = attive.filter((c) => ["A", "B"].includes(ultimo.get(c)!.famiglia ?? ""));
  return { attive, fallite, scatta: interruttoreScatta(attive.length, fallite.length) };
}

/** Dove sta lo stato (una riga): in memoria per le prove, la tabella `PortaleInterruttore` nel worker. */
export interface InterruttoreStore {
  leggi(): Promise<StatoInterruttore>;
  /** Scrive solo se la versione è ancora quella letta (una pausa a mano non si perde). `false` = cambiato da altri. */
  scrivi(s: StatoInterruttore): Promise<boolean>;
}

export function memoryInterruttore(iniziale: Partial<StatoInterruttore> = {}): InterruttoreStore & { stato: () => StatoInterruttore } {
  let cur: StatoInterruttore = { ...CHIUSO, ...iniziale };
  let n = 0;
  return {
    stato: () => cur,
    async leggi() {
      return { ...cur, colpite: [...cur.colpite], riaperte: [...cur.riaperte], versione: String(n) };
    },
    async scrivi(s) {
      if (s.versione !== null && s.versione !== String(n)) return false;
      n++;
      cur = { ...s, versione: null };
      return true;
    },
  };
}

type PrismaLike = {
  portaleInterruttore: {
    findUnique(a: unknown): Promise<unknown>;
    create(a: unknown): Promise<unknown>;
    updateMany(a: unknown): Promise<{ count: number }>;
  };
};

const ID = "portale";

export function prismaInterruttore(prisma: PrismaLike): InterruttoreStore {
  const t = prisma.portaleInterruttore;
  return {
    async leggi() {
      const r = (await t.findUnique({ where: { id: ID } })) as (Omit<StatoInterruttore, "versione" | "colpite" | "riaperte"> & { colpite: unknown; riaperte: unknown; updatedAt: Date; stato: string }) | null;
      if (!r) return { ...CHIUSO };
      return {
        stato: (["chiuso", "pausa", "riapertura"].includes(r.stato) ? r.stato : "chiuso") as StatoInterruttore["stato"],
        manuale: r.manuale,
        finoA: r.finoA,
        motivo: r.motivo,
        daQuando: r.daQuando,
        colpite: Array.isArray(r.colpite) ? (r.colpite as string[]) : [],
        riaperte: Array.isArray(r.riaperte) ? (r.riaperte as string[]) : [],
        pauseDiFila: r.pauseDiFila,
        turno: r.turno,
        ultimaRiapertura: r.ultimaRiapertura,
        aggiornatoDa: r.aggiornatoDa,
        versione: r.updatedAt.toISOString(),
      };
    },
    async scrivi(s) {
      const { versione, ...dati } = s;
      if (versione === null) {
        // Riga assente quando l'abbiamo letta: si crea; se nel frattempo l'ha creata qualcun altro, vince la sua.
        try {
          await t.create({ data: { id: ID, ...dati } });
          return true;
        } catch (e) {
          if ((e as { code?: string })?.code === "P2002") return false;
          throw e;
        }
      }
      const { count } = await t.updateMany({ where: { id: ID, updatedAt: new Date(versione) }, data: dati });
      return count === 1;
    },
  };
}

// ———————————————————————————————————————————————————————————————————————
// Comandi a mano (backoffice, endpoint del worker)
// ———————————————————————————————————————————————————————————————————————

/** Pausa a mano: niente tentativi per nessuno finché una persona non riapre. */
export async function pausaAMano(store: InterruttoreStore, o: { motivo: string; chi: string | null; now: Date }) {
  const s = await store.leggi();
  return store.scrivi({
    ...s,
    stato: "pausa",
    manuale: true,
    finoA: null,
    motivo: o.motivo.slice(0, 300) || "Pausa a mano",
    daQuando: s.stato === "pausa" ? s.daQuando : o.now,
    aggiornatoDa: o.chi,
  });
}

/** Riapertura a mano: graduale sulle colpite (senza colpite si torna subito a lavorare). Senza prova leggera: lo decide una persona. */
export async function riapriAMano(store: InterruttoreStore, o: { chi: string | null; now: Date }) {
  const s = await store.leggi();
  if (s.stato === "chiuso") return true;
  if (!s.colpite.length) return store.scrivi({ ...CHIUSO, aggiornatoDa: o.chi, versione: s.versione });
  return store.scrivi({ ...s, stato: "riapertura", manuale: false, finoA: null, riaperte: [], ultimaRiapertura: null, aggiornatoDa: o.chi, motivo: s.motivo });
}

/** Lo stato per il cruscotto (niente dati di persone: solo id delle autoscuole, istanti, motivo). */
export function vistaInterruttore(s: StatoInterruttore) {
  return {
    stato: s.stato,
    manuale: s.manuale,
    finoA: s.finoA?.toISOString() ?? null,
    motivo: s.motivo,
    daQuando: s.daQuando?.toISOString() ?? null,
    colpite: s.colpite,
    riaperte: s.riaperte,
    pauseDiFila: s.pauseDiFila,
    aggiornatoDa: s.aggiornatoDa,
  };
}
