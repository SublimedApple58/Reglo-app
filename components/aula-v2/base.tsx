"use client";

import { createContext, useContext, type ReactNode } from "react";

const AulaBaseContext = createContext("/it/aula");

/** Percorso di base di Aula (`/<lingua>/aula`), dato dal layout. */
export function AulaBase({ base, children }: { base: string; children: ReactNode }) {
  return <AulaBaseContext.Provider value={base}>{children}</AulaBaseContext.Provider>;
}

export const useAulaBase = () => useContext(AulaBaseContext);
