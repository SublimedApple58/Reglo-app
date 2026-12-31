/**
 * REG-882 piano 021 — dalle letture `situazione-candidati` salvate ai gruppi della pagina «Candidati».
 * Solo numeri per ufficio, tipo d'esame e abilitazione (`GruppoSituazione`): niente persone. File puro.
 * Per ogni ricerca (stato e tipo d'esame dei parametri) vale la lettura più recente.
 */
import type { GruppoSituazione } from "@/lib/portale/bot/flussi/supe";

export type GruppoView = {
  id: string;
  esame: string;
  patente: string;
  dove: string;
  candidati: number;
};
export type CandidatiData = {
  readAt: string | null;
  daPrenotare: GruppoView[];
  prenotati: GruppoView[];
};

type Lettura = { parametri: unknown; valore: unknown; lettoAt: Date | string };

const MO = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);

/** «TEORIA» → «Teoria»; «QUIZ» → «Teoria» (quiz = esame di teoria); vuoto → «Esame». */
export function nomeEsame(s: string): string {
  const t = (s ?? "").trim();
  if (!t) return "Esame";
  if (/^quiz$/i.test(t)) return "Teoria";
  return cap(t);
}

/** «B» → «Patente B»; un testo lungo resta com'è (con la maiuscola). */
export function nomePatente(s: string): string {
  const t = (s ?? "").trim();
  if (!t) return "Patente";
  return /^[A-Z0-9]{1,3}E?$/i.test(t) ? `Patente ${t.toUpperCase()}` : cap(t);
}

/** «31/12/2026–07/01/2027» → «sedute dal 31 dicembre al 7 gennaio». */
export function finestraLeggibile(f: string | undefined): string | null {
  const m = /(\d{2})\/(\d{2})\/\d{4}\D+(\d{2})\/(\d{2})\/\d{4}/.exec(f ?? "");
  if (!m) return null;
  return `sedute dal ${Number(m[1])} ${MO[Number(m[2]) - 1]} al ${Number(m[3])} ${MO[Number(m[4]) - 1]}`;
}

const ordineEsame = (e: string) => (e === "Teoria" ? 0 : e === "Guida" ? 1 : 2);

export function candidatiDaLetture(letture: Lettura[]): CandidatiData {
  const ordinate = [...letture].sort((a, b) => new Date(b.lettoAt).getTime() - new Date(a.lettoAt).getTime());
  const viste = new Set<string>();
  const out: CandidatiData = { readAt: ordinate[0] ? new Date(ordinate[0].lettoAt).toISOString() : null, daPrenotare: [], prenotati: [] };
  for (const l of ordinate) {
    const p = (l.parametri ?? {}) as Record<string, unknown>;
    const stato = p.statoCandidati === "PRENOTATI" ? "prenotati" : p.statoCandidati === "DA PRENOTARE" ? "daPrenotare" : null;
    if (!stato || !Array.isArray(l.valore)) continue;
    const ricerca = `${stato}|${String(p.tipoEsame ?? "")}|${String(p.statoRichiesta ?? "")}`;
    if (viste.has(ricerca)) continue;
    viste.add(ricerca);
    const attiva = stato === "daPrenotare" && (p.statoRichiesta ?? "ATTIVA") === "ATTIVA";
    for (const g of l.valore as GruppoSituazione[]) {
      if (!g || typeof g !== "object" || !Number.isFinite(g.candidati) || g.candidati <= 0) continue;
      const esame = nomeEsame(g.tipoEsame);
      const dove = [g.ufficio?.trim(), stato === "prenotati" ? finestraLeggibile(g.finestra) : attiva ? "richiesta attiva" : null].filter(Boolean).join(" · ");
      out[stato].push({ id: `${ricerca}|${g.finestra ?? ""}|${g.indice}`, esame, patente: nomePatente(g.abilitazione), dove, candidati: g.candidati });
    }
  }
  for (const k of ["daPrenotare", "prenotati"] as const) out[k].sort((a, b) => ordineEsame(a.esame) - ordineEsame(b.esame) || b.candidati - a.candidati);
  return out;
}
