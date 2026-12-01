"use client";

import * as React from "react";

import type { ConsorzioStudentPhase } from "@/lib/actions/consorzio.actions";

/**
 * Fase percorso nella scheda autoscuola del consorzio: testo di riga e filtri.
 *
 * Il dato esiste da sempre (`CompanyMember.studentPhase`), ma fino a oggi il
 * consorzio non aveva né un modo per leggerlo né uno per impostarlo: in
 * produzione tutti e 12 gli allievi erano `PRATICA` — il default dello schema —
 * con `phaseClassifiedAt` nullo. Per questo il comando di cambio fase nel
 * drawer e questi filtri nascono insieme: separati, uno mostra sempre lo stesso
 * numero e l'altro non ha dove mostrarsi.
 */

const PHASE_STYLE: Record<ConsorzioStudentPhase, { label: string; strong: boolean }> = {
  // Niente pastiglie (REG-768): la fase è testo. Lo stato normale è in grigio,
  // perché è quello di quasi tutti; in nero resta l'eccezione che si sta
  // cercando — chi ha finito.
  PRATICA: { label: "In pratica", strong: false },
  PATENTATO: { label: "Patentato", strong: true },
  // Sul consorzio non sono raggiungibili (updateStudentPhase le rifiuta senza
  // la fase teoria attiva). Restano qui perché il dato del database le ammette
  // e una riga non deve mai restare senza etichetta.
  AWAITING: { label: "In attesa", strong: false },
  TEORIA: { label: "Teoria", strong: false },
};

export function studentPhaseLabel(phase: ConsorzioStudentPhase): string {
  return PHASE_STYLE[phase].label;
}

/** Fase della riga, in testo: stessa misura della patente accanto. */
export function StudentPhaseBadge({
  phase,
  className,
}: {
  phase: ConsorzioStudentPhase;
  className?: string;
}) {
  const style = PHASE_STYLE[phase];
  return (
    <span
      className={`whitespace-nowrap text-[13.5px] ${
        style.strong ? "font-semibold text-[#222222]" : "font-medium text-[#929292]"
      } ${className ?? ""}`}
    >
      {style.label}
    </span>
  );
}

/**
 * Tre voci e non quattro: "In attesa" e "Teoria" non sono vuote, sono
 * irraggiungibili su un account consorzio. Una pastiglia che non potrà mai
 * popolarsi è peggio di una assente.
 */
export type PhaseFilter = "all" | "pratica" | "patentati";

export function matchesPhaseFilter(
  phase: ConsorzioStudentPhase,
  filter: PhaseFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "patentati") return phase === "PATENTATO";
  // "In pratica" raccoglie tutto ciò che non è concluso: se un allievo si
  // trovasse in una fase teoria ereditata, sparirebbe da entrambi i filtri.
  return phase !== "PATENTATO";
}
