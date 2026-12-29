"use client";

import type { ReactNode } from "react";
import { LoadingDots } from "@/components/ui/loading-dots";

/**
 * Per i bottoni di Aula fatti a mano (capsula, menu, comandi della presentazione): in attesa i tre puntini prendono il
 * posto del testo, che resta invisibile e tiene la misura, come `Button busy`. Il bottone deve essere posizionato
 * (`position: relative`), e in attesa non riceve clic (`useWait` blocca il secondo).
 */
export function BusyLabel({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <>
      <span style={{ display: "contents", visibility: "hidden" }}>{children}</span>
      <span
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "none",
        }}
      >
        <LoadingDots className="scale-[0.85]" />
      </span>
    </>
  );
}
