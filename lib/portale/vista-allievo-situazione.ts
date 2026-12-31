/**
 * REG-882 piano 023 — la parte della vista del Portale che serve al browser (scheda allievo, lista):
 * pura e SENZA import di valori dal resto di `lib/portale` (che porta dentro il bot e Playwright).
 */
import type { Situation } from "@/components/students-v2/situation";
import type { PortaleAllievo } from "@/lib/portale/vista-allievo";

export type PortaleHeroKind = "exam-portale";
export type PortaleStepKind = "case-status" | "exam-portale" | "pink-expired" | "pink-expiring" | "exam-not-booked" | "guides-not-on-portale";
export type PortaleAction = "exam-to-agenda";

export type SituazioneConPortale = Omit<Situation, "hero" | "steps"> & {
  hero: { kind: NonNullable<Situation["hero"]>["kind"] | PortaleHeroKind; action: NonNullable<Situation["hero"]>["action"] | PortaleAction | null } | null;
  steps: Array<{ kind: Situation["steps"][number]["kind"] | PortaleStepKind; action: Situation["steps"][number]["action"] | PortaleAction | null }>;
};

/** Protagoniste che cedono il posto a «Esame prenotato sul Portale» (le altre chiedono un gesto più urgente). */
const CEDONO = new Set(["ready", "lesson", "no-lesson", "theory", "theory-date"]);

/**
 * Arricchisce la situazione di oggi. Con `portale` null restituisce LO STESSO oggetto `base`
 * (modulo spento = scheda identica a oggi, provato nei test).
 */
export function situazioneConPortale(base: Situation, portale: PortaleAllievo | null): Situation | SituazioneConPortale {
  if (!portale) return base;
  let hero: SituazioneConPortale["hero"] = base.hero;
  const extra: SituazioneConPortale["steps"] = [];

  // Uno stato della pratica che chiede un gesto viene prima di tutto il resto.
  if (portale.statoPratica) extra.push({ kind: "case-status", action: "dossier" });
  // Esame prenotato sul Portale ma non in agenda: la protagonista dell'esame con «Mettilo in agenda» (Tiziano 31/12);
  // se la protagonista chiede già un gesto più urgente (blocco, da pagare, via…), scende fra i passi.
  if (portale.esame === "solo-portale") {
    if (hero && CEDONO.has(hero.kind)) hero = { kind: "exam-portale", action: "exam-to-agenda" };
    else extra.push({ kind: "exam-portale", action: "exam-to-agenda" });
  }
  if (portale.foglioRosa?.stato === "scaduto") extra.push({ kind: "pink-expired", action: null });
  else if (portale.foglioRosa?.stato === "in-scadenza") extra.push({ kind: "pink-expiring", action: null });
  if (portale.esame === "solo-agenda") extra.push({ kind: "exam-not-booked", action: "agenda" });
  if (portale.guideNonSulPortale) extra.push({ kind: "guides-not-on-portale", action: "dossier" });

  if (!extra.length && hero === base.hero) return base;
  // «Pronto per l'esame» / «Prenota l'esame» non ha senso se l'esame è già prenotato sul Portale.
  const steps = portale.esame === "solo-portale" ? base.steps.filter((x) => x.kind !== "ready" && x.kind !== "ready-on" && x.kind !== "book-exam") : base.steps;
  return { ...base, hero, steps: [...extra.filter((x) => x.kind === "case-status"), ...steps, ...extra.filter((x) => x.kind !== "case-status")] };
}

/** La colonna «Da fare» della lista allievi: «Esame da prenotare» quando il Portale lo dice e l'agenda non ha l'esame. */
export function daFarePortale(portale: PortaleAllievo | null): { label: string; strong: boolean } | null {
  return portale?.daPrenotare ? { label: "Esame da prenotare", strong: true } : null;
}
