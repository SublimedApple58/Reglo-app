"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { crossfadeArrived } from "./navigation";

const AulaBaseContext = createContext("/it/aula");

/** Percorso di base di Aula (`/<lingua>/aula`), dato dal layout. */
export function AulaBase({ base, children }: { base: string; children: ReactNode }) {
  // Entrando dal menu della web app: Aula è montata, parte la dissolvenza.
  useEffect(() => {
    crossfadeArrived();
  }, []);
  return <AulaBaseContext.Provider value={base}>{children}</AulaBaseContext.Provider>;
}

export const useAulaBase = () => useContext(AulaBaseContext);
