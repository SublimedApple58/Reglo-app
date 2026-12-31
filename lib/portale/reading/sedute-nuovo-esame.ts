/**
 * REG-882 piano 023, fase 3 — le «Sedute del Portale» in «Quando» di «Nuovo esame» (anteprima approvata il 31/12):
 * giorno, ufficio, posti liberi, prenoti entro. Solo sedute future del tipo d'esame scelto, con posti e ancora
 * prenotabili; le prime 3 (il calendario sotto resta per «Un altro giorno»). I posti si vedono SOLO qui.
 * File PURO.
 */
import type { SedutaView } from "./sedute-view";

export type SedutaNuovoEsame = {
  id: string;
  kind: "driving" | "theory";
  /** `aaaa-mm-gg`. */
  date: string;
  /** «Giovedì 14 gennaio». */
  title: string;
  /** «Torino Nord · 5 posti · prenoti entro venerdì 8». */
  sub: string;
  /** Sotto la riga «Quando» dopo la scelta: «Seduta del Portale · Torino Nord · 5 posti». */
  quando: string;
};

export const SEDUTE_NUOVO_ESAME = 3;

const WD = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MO = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const parti = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { w: new Date(Date.UTC(y, m - 1, d)).getUTCDay(), m: m - 1, d };
};
const posti = (n: number) => (n === 1 ? "1 posto" : `${n} posti`);
/** Nella riga «Quando» basta la città: «Motorizzazione di Torino» → «Torino». */
export const luogoBreve = (p: string | null) => (p ? p.replace(/^(motorizzazione|umc|ufficio motorizzazione)( civile)? di /i, "") : null);

export function seduteNuovoEsame(list: SedutaView[], oggi: string): SedutaNuovoEsame[] {
  return list
    .filter((s) => (s.kind === "driving" || s.kind === "theory") && s.date >= oggi && s.free > 0 && (!s.deadline || s.deadline >= oggi))
    .sort((a, b) => a.date.localeCompare(b.date) || b.free - a.free)
    .map((s) => {
      const g = parti(s.date);
      const title = `${WD[g.w].charAt(0).toUpperCase()}${WD[g.w].slice(1)} ${g.d} ${MO[g.m]}`;
      let entro: string | null = null;
      if (s.deadline) {
        const e = parti(s.deadline);
        entro = `prenoti entro ${WD[e.w]} ${e.d}${e.m !== g.m ? ` ${MO[e.m]}` : ""}`;
      }
      return {
        id: s.id,
        kind: s.kind as "driving" | "theory",
        date: s.date,
        title,
        sub: [s.place, posti(s.free), entro].filter(Boolean).join(" · "),
        quando: ["Seduta del Portale", luogoBreve(s.place), posti(s.free)].filter(Boolean).join(" · "),
      };
    });
}

/** Le prime `SEDUTE_NUOVO_ESAME` del tipo d'esame. */
export const seduteDelTipo = (all: SedutaNuovoEsame[], kind: "driving" | "theory") => all.filter((s) => s.kind === kind).slice(0, SEDUTE_NUOVO_ESAME);
