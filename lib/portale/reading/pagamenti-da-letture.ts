/**
 * REG-882 piano 021 — dalle letture `pagamenti` salvate (PagoPA › I miei pagamenti) alla pagina «Pagamenti».
 * [VERO 24/12, ricognizione 01-pagopa] Stato PAGATA = pagata e non ancora usata; BRUCIATA = già usata per una
 * pratica. Altri stati (mai visti) restano a parte con il loro nome. File puro. Una richiesta uscita in più
 * letture tiene la riga della lettura più recente.
 */
import type { MieiPagamenti } from "@/lib/portale/bot/flussi/pagamenti";

/**
 * A cosa serve una tariffa del tariffario NAZIONALE (codice di «Cod. Tariffa»). Il tariffario del Portale sta
 * dietro un captcha (ricognizione 01-pagopa) e non si è letto: questi codici vengono da fonti pubbliche
 * raccolte in `plans/gestionale/fonti/ricerca-3-motorizzazione-obblighi.md` §A.3–A.4 (scheda UMC 05/2023,
 * AUSL Modena 04/2026), DA RIVERIFICARE sul tariffario. Un codice che non è qui resta col suo nome.
 * Gli importi non si usano: «I miei pagamenti» non li mostra e quelli delle fonti sono datati.
 */
export const TARIFFE: Record<string, string> = {
  N067: "Diritti per il conseguimento della patente",
  N019: "Bollo per la patente",
  N004: "Rinnovo della patente",
  N003: "Duplicato o variazione della patente",
};

export type PagamentoView = {
  id: string;
  /** Giorno di creazione, ISO. */
  giorno: string | null;
  titolo: string;
  dettaglio: string;
  /** Codice tariffa («N067»), vuoto se il Portale non lo dà: chiave del gruppo in «Da usare». */
  codice: string;
  /** La riga sotto in «Da usare», dove la tariffa è già nel titolo del gruppo: «Richiesta 30418877 · urgente». */
  richiesta: string;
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
      // Titolo = a cosa serve il pagamento; sotto una sola riga con la richiesta (il carrello non serve a chi legge).
      const codice = (r.codiceTariffa ?? "").trim().toUpperCase();
      const nota = TARIFFE[codice];
      const pezzi = [`Richiesta ${id}`, !nota && codice ? `tariffa ${codice}` : null, si(r.urgente) ? "urgente" : null, si(r.cumulativa) ? "cumulativa" : null, gruppo === "altri" && stato ? stato.toLowerCase() : null];
      visti.set(id, {
        id,
        giorno: iso(r.dataCreazione),
        titolo: nota ?? "Pagamento sul Portale",
        dettaglio: pezzi.filter(Boolean).join(" · "),
        codice,
        richiesta: [`Richiesta ${id}`, si(r.urgente) ? "urgente" : null, si(r.cumulativa) ? "cumulativa" : null].filter(Boolean).join(" · "),
        gruppo,
      });
    }
  }
  const pagamenti = [...visti.values()].sort((a, b) => (b.giorno ?? "").localeCompare(a.giorno ?? "") || b.id.localeCompare(a.id, undefined, { numeric: true }));
  return { readAt: ordinate[0] ? new Date(ordinate[0].lettoAt).toISOString() : null, pagamenti: pagamenti.slice(0, 500), incompleto };
}

/**
 * REG-882 piano 024 — «Da usare» per tariffa (anteprima approvata il 31/12): «Diritti per il conseguimento
 * della patente 3». Prima la tariffa con più pagamenti, poi il nome; dentro, i più recenti in alto (come arrivano).
 */
export function perTariffa(l: PagamentoView[]): { codice: string; titolo: string; righe: PagamentoView[] }[] {
  const m = new Map<string, { codice: string; titolo: string; righe: PagamentoView[] }>();
  for (const p of l) {
    const k = p.codice || p.titolo;
    if (!m.has(k)) m.set(k, { codice: p.codice, titolo: TARIFFE[p.codice] ?? (p.codice ? `Tariffa ${p.codice}` : p.titolo), righe: [] });
    m.get(k)!.righe.push(p);
  }
  return [...m.values()].sort((a, b) => b.righe.length - a.righe.length || a.titolo.localeCompare(b.titolo, "it"));
}
