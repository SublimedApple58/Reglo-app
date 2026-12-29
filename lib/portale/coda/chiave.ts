/**
 * REG-882 — chiave di unicità delle operazioni in coda (piano 018, fase 1).
 *
 * - Lettura: `lettura:tipo:parametri` → due letture uguali in coda si fondono.
 * - Scrittura: `scrittura:tipo:allievo:dataHash` → una scrittura in volo blocca i
 *   doppioni (mai due scritture della stessa pratica insieme).
 *
 * L'indice unico parziale del DB (stati attivi) usa la stessa chiave: vedi la
 * migration `…_reg882_portale_operazione`.
 */

export type NaturaOperazione = "lettura" | "scrittura";

export type ChiaveInput = {
  natura: NaturaOperazione;
  tipo: string;
  studentId?: string | null;
  dataHash?: string | null;
  parametri?: Record<string, unknown> | null;
};

/** Serializza i parametri in modo stabile (chiavi ordinate, vuoti scartati), così due letture uguali danno la stessa chiave a prescindere dall'ordine. */
export function parametriStabili(parametri: Record<string, unknown> | null | undefined): string {
  if (!parametri) return "";
  return Object.entries(parametri)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : String(v)] as const)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
}

/** Chiave di unicità di un'operazione in coda. */
export function chiaveOperazione(op: ChiaveInput): string {
  if (op.natura === "scrittura") {
    return ["scrittura", op.tipo, op.studentId ?? "", op.dataHash ?? ""].join(":");
  }
  return ["lettura", op.tipo, parametriStabili(op.parametri)].join(":");
}
