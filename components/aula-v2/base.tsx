"use client";

import { createContext, useContext, type ReactNode } from "react";

const AulaBaseContext = createContext("/it/aula");

/** Percorso di base di Aula: `/it/aula` sulle rotte vere, `/it/aula/anteprima` sulle anteprime. */
export function AulaBase({ base, children }: { base: string; children: ReactNode }) {
  return <AulaBaseContext.Provider value={base}>{children}</AulaBaseContext.Provider>;
}

export const useAulaBase = () => useContext(AulaBaseContext);
