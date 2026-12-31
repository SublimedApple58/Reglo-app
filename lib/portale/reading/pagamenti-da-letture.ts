/**
 * REG-882 piano 021 — dalle letture `pagamenti` salvate (PagoPA › I miei pagamenti) alla pagina «Pagamenti».
 * [VERO 24/12, ricognizione 01-pagopa] Stato PAGATA = pagata e non ancora usata; BRUCIATA = già usata per una
 * pratica. Altri stati (mai visti) restano a parte con il loro nome. File puro. Una richiesta uscita in più
 * letture tiene la riga della lettura più recente.
 */
import type { MieiPagamenti } from "@/lib/portale/bot/flussi/pagamenti";

export type PagamentoView = {
  id: string;
  /** Giorno di creazione, ISO. */
  giorno: string | null;
  titolo: string;
  dettaglio: string;
  gruppo: "da-usare" | "usati" | "altri";
};
export type PagamentiData = { readAt: string | null; pagamenti: PagamentoView[]; incompleto: boolean };

type Lettura = { valore: unknown; lettoAt: Date | string };

const iso = (s: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec((s ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const si = (s: string) => /^s[iì]$/i.test((s ?? "").trim());

export function pagamentiDaLetture(letture: Lettura[]): PagamentiData {
  const ordinate = [...letture].sort((a, b) => new Date(b.lettoAt).getTime() - new Date(a.lettoAt).getTime());
  const visti = new Map<string, PagamentoView>();
  let incompleto = false;
  for (const l of ordinate) {
    const v = l.valore as MieiPagamenti | null;
    if (!v || !Array.isArray(v.richieste)) continue;
    if (v.pagineNonLette > 0) incompleto = true;
    for (const r of v.richieste) {
      const id = (r.idRichiesta ?? "").trim();
      if (!id || visti.has(id)) continue;
      const stato = (r.stato ?? "").trim().toUpperCase();
      const gruppo = stato === "PAGATA" ? "da-usare" : stato === "BRUCIATA" ? "usati" : "altri";
      const ambito = (r.ambito ?? "").trim().toLowerCase();
      const pezzi = [`Richiesta ${id}`, r.idCarrello?.trim() ? `carrello ${r.idCarrello.trim()}` : null, si(r.urgente) ? "urgente" : null, si(r.cumulativa) ? "cumulativa" : null, gruppo === "altri" && stato ? stato.toLowerCase() : null];
      visti.set(id, {
        id,
        giorno: iso(r.dataCreazione),
        titolo: [`Tariffa ${(r.codiceTariffa ?? "").trim() || "—"}`, ambito || null].filter(Boolean).join(" · "),
        dettaglio: pezzi.filter(Boolean).join(" · "),
        gruppo,
      });
    }
  }
  const pagamenti = [...visti.values()].sort((a, b) => (b.giorno ?? "").localeCompare(a.giorno ?? "") || b.id.localeCompare(a.id, undefined, { numeric: true }));
  return { readAt: ordinate[0] ? new Date(ordinate[0].lettoAt).toISOString() : null, pagamenti: pagamenti.slice(0, 500), incompleto };
}
